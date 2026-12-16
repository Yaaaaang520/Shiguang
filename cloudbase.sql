-- 在「拾记」的 CloudBase PostgreSQL 环境中执行。按登录用户隔离记录和附件。
begin;

create table if not exists public.shiji_items (
  owner_id text not null,
  item_key text not null check (item_key ~ '^shiji:(entry|task):v1:[a-zA-Z0-9_-]+$'),
  version bigint not null check (version > 0),
  change_id text not null,
  body jsonb,
  primary key (owner_id, item_key),
  unique (owner_id, version)
);

alter table public.shiji_items enable row level security;
revoke all on public.shiji_items from public, anon, authenticated;
grant select, insert, update on public.shiji_items to authenticated;
drop policy if exists shiji_private on public.shiji_items;
create policy shiji_private on public.shiji_items for all to authenticated
  using (owner_id = (current_setting('request.jwt.claims', true)::json ->> 'sub'))
  with check (owner_id = (current_setting('request.jwt.claims', true)::json ->> 'sub'));

-- 每个账号按提交顺序递增版本号。空正文保留删除标记，供离线设备追赶。
create or replace function public.shiji_save(
  p_owner text, p_key text, p_base bigint, p_change text, p_body jsonb
) returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  latest public.shiji_items%rowtype;
  next_version bigint;
begin
  if p_owner is null or p_owner is distinct from (current_setting('request.jwt.claims', true)::json ->> 'sub') then
    raise exception 'Account changed' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_owner, 0));
  select * into latest from public.shiji_items where owner_id = p_owner and item_key = p_key;
  if latest.change_id = p_change or coalesce(latest.version, 0) <> p_base then
    return to_jsonb(latest);
  end if;
  select coalesce(max(version), 0) + 1 into next_version from public.shiji_items where owner_id = p_owner;
  insert into public.shiji_items(owner_id, item_key, version, change_id, body)
    values (p_owner, p_key, next_version, p_change, nullif(p_body, 'null'::jsonb))
    on conflict (owner_id, item_key) do update set
      version = excluded.version, change_id = excluded.change_id, body = excluded.body
    returning * into latest;
  return to_jsonb(latest);
end;
$$;
revoke all on function public.shiji_save(text, text, bigint, text, jsonb) from public, anon;
grant execute on function public.shiji_save(text, text, bigint, text, jsonb) to authenticated;

insert into storage.buckets(id, name, public) values ('shiji-files', 'shiji-files', false)
  on conflict (id) do update set public = false;
drop policy if exists shiji_attachments on storage.objects;
create policy shiji_attachments on storage.objects for all to authenticated
  using (
    bucket_id = 'shiji-files' and owner_id::text = auth.uid()::text
    and split_part(name, '/', 1) = auth.uid()::text
  )
  with check (
    bucket_id = 'shiji-files' and owner_id::text = auth.uid()::text
    and split_part(name, '/', 1) = auth.uid()::text
  );
commit;
