-- 把本文件中所有 __OWNER_UID__ 替换成 CloudBase 身份认证中本人的用户 ID。
-- 叠加在已有的按用户隔离策略之上，同时限制应用记录表和拾光附件桶。
begin;
do $$
begin
  if '__OWNER_UID__' !~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{3,127}$' then
    raise exception '请填写用户 ID 后再运行';
  end if;
end;
$$;

drop policy if exists shiji_one_owner on public.shiji_items;
create policy shiji_one_owner on public.shiji_items as restrictive for all to public
  using (owner_id = '__OWNER_UID__' and (current_setting('request.jwt.claims',true)::json ->> 'sub') = '__OWNER_UID__');

drop policy if exists shiji_one_owner on storage.objects;
create policy shiji_one_owner on storage.objects as restrictive for all to public
  using (bucket_id <> 'shiji-files' or (auth.uid()::text = '__OWNER_UID__' and owner_id::text = '__OWNER_UID__'));

commit;
