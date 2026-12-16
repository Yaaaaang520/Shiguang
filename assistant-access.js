"use strict";

const assistantAccess = (() => {
  const settingsKey = scope + "shiji:assistant-access:v1";
  const dialog = chatById("access-dialog");
  const form = chatById("access-form");
  const labels = { calendar: "日历（个人、生日）", tasks: "待办（含已完成）", courses: "课表", journals: "日志" };
  const sources = Object.keys(labels);
  const trigger = chatById("assistant-access");
  const error = chatById("access-error");
  const temporary = new Set();

  function settings() {
    const raw = localStorage.getItem(settingsKey);
    try {
      const saved = raw && JSON.parse(raw);
      if (saved && [saved.enabled, saved.tags, saved.exclude].every(Array.isArray) &&
          (!saved.start || validDate(saved.start)) && (!saved.end || validDate(saved.end))) return saved;
    } catch { /* Invalid local settings grant no access. */ }
    return { enabled: [], tags: [], exclude: ["私密"], start: "", end: "" };
  }

  function refresh() {
    const active = settings().enabled.length + temporary.size;
    trigger.textContent = active ? "授权 · " + active : "授权";
    window.updateBriefNotices?.();
  }

  for (const key of sources) {
    const label = createElement("label", "access-source", labels[key]);
    const select = document.createElement("select");
    select.name = key;
    select.add(new Option("关闭", "off"));
    select.add(new Option("本次对话", "thread"));
    select.add(new Option("始终允许", "always"));
    label.append(select);
    chatById("access-sources").append(label);
  }

  trigger.onclick = () => {
    const saved = settings();
    for (const key of sources) {
      form.elements[key].value = temporary.has(key) ? "thread" : saved.enabled.includes(key) ? "always" : "off";
    }
    for (const key of ["start", "end"]) form.elements[key].value = saved[key];
    for (const key of ["tags", "exclude"]) form.elements[key].value = saved[key].join("，");
    error.textContent = "";
    dialog.showModal();
  };

  function save(enabled, once) {
    const fields = form.elements;
    try {
      const tags = parseTags(fields.tags.value);
      const exclude = parseTags(fields.exclude.value);
      const start = fields.start.value, end = fields.end.value;
      if (start && end && end < start && (enabled.length || once.length)) {
        error.textContent = "最晚日期应晚于或等于最早日期。";
        return;
      }
      localStorage.setItem(settingsKey, JSON.stringify({ enabled, start, end, tags, exclude }));
      temporary.clear();
      for (const key of once) temporary.add(key);
      refresh();
      dialog.close();
    } catch {
      error.textContent = "无法保存授权设置，请检查设备存储。";
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    const chosen = mode => sources.filter(key => form.elements[key].value === mode);
    save(chosen("always"), chosen("thread"));
  };
  chatById("access-clear").onclick = () => save([], []);

  function clearSession() {
    temporary.clear();
    refresh();
  }
  window.addEventListener("storage", event => {
    if (event.key === settingsKey || event.key === null) {
      chatJob?.abort();
      assistantActions.stop();
      clearSession();
    }
  });
  refresh();

  function permitted(kind, date) {
    const access = settings();
    return (temporary.has(kind) || access.enabled.includes(kind)) &&
      (!access.start || date >= access.start) && (!access.end || date <= access.end);
  }

  function collect(kind, start, end, term, access, records) {
    const inRange = date => (!start || date >= start) && (!end || date <= end);
    const matches = text => !term || text.toLowerCase().includes(term);
    const items = [];
    let clipped = false;
    function add(data) {
      if (items.length < 60) items.push(data);
      else clipped = true;
    }
    if (kind === "journals") {
      for (const entry of readEntries()) {
        const date = dateKey(new Date(entry.createdAt));
        if (!inRange(date) || entry.tags.some(tag => access.exclude.some(parent => matchesTag(tag, parent))) ||
            (access.tags.length && !entry.tags.some(tag => access.tags.some(parent => matchesTag(tag, parent))))) continue;
        if (!matches([entry.title, ...entry.tags, entry.body].join(" "))) continue;
        const offset = Math.max(0, entry.body.toLowerCase().indexOf(term) - 250);
        if (entry.body.length > 1400) clipped = true;
        add({ date, title: entry.title, tags: entry.tags, body: entry.body.slice(offset, offset + 1400) });
        if (items.length === 12) { clipped = true; break; }
      }
    } else if (kind === "courses") {
      for (const table of readTimetables()) {
        for (const course of table.courses) {
          const { name, room, teacher, day, first, last } = course;
          if (!matches([name, teacher, room].join(" "))) continue;
          for (let week = course.from; week <= course.to; week++) {
            if (!occursInWeek(course, week)) continue;
            const date = shiftDay(table.monday, (week - 1) * 7 + day - 1);
            if (inRange(date)) add({ date, name, room, teacher, startTime: table.periods[first - 1].start,
              endTime: table.periods[last - 1].end });
          }
        }
      }
    } else {
      for (const task of readTasks()) {
        const { category, date, startTime, endTime, text, completed } = task;
        if ((category === "task") !== (kind === "tasks") || !inRange(date) || !matches(text)) continue;
        let id;
        if (records && kind === "tasks" && items.length < 60) {
          id = "T" + (records.size + 1);
          records.set(id, task);
        }
        add({ id, date, startTime, endTime, text, completed, category: categories[category] });
      }
    }
    const range = [start, end].filter(Boolean).join(" 至 ");
    const label = [labels[kind], range, term, items.length + " 条", clipped ? "部分内容" : ""].filter(Boolean).join(" · ");
    return { label, items, clipped };
  }

  function validDate(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(dateFromKey(value)) === value;
  }

  async function retrieve(key, question, signal, output, records) {
    const access = settings();
    const allowed = sources.filter(kind => access.enabled.includes(kind) || temporary.has(kind));
    if (!allowed.length) return [];
    output.textContent = "正在查找已授权的资料…";
    const today = new Date();
    const prompt = "你是拾光资料查询器。今天是 " + dateKey(today) + " " + weekdayFormatter.format(today) +
      "。仅按用户本轮的明确需求选取相关资料，普通聊天或单纯处理附件返回空数组。返回 JSON " +
      '{"queries":[{"kind":"tasks","start":"YYYY-MM-DD","end":"YYYY-MM-DD","term":""}]}。' +
      "可用来源 " + allowed.map(k => k + "=" + labels[k]).join("，") +
      "。每种最多一个查询。空闲时间、时间冲突或安排规划应同时查询相关日历、待办和课表。日期均含当日，日期不明确可留空。" +
      "term 仅用于明确的原文关键词搜索，概括、完成状态和时间查询请留空。";
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST", credentials: "omit", redirect: "error", signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: structuredRequest(prompt, question)
    });
    if (!response.ok) throw new Error("助手查询失败（" + response.status + "），请检查密钥和网络或关闭自动授权后重试。");
    const plan = JSON.parse((await response.json()).choices[0].message.content);
    if (!Array.isArray(plan?.queries)) throw new Error("无法识别查询范围，请改用「引用资料」。");
    signal.throwIfAborted();
    const result = [];
    const used = new Set();
    for (const query of plan.queries) {
      if (!allowed.includes(query?.kind) || used.has(query.kind)) continue;
      used.add(query.kind);
      if ((query.start && !validDate(query.start)) || (query.end && !validDate(query.end))) continue;
      const start = [query.start, access.start].filter(Boolean).sort().at(-1) || "";
      const end = [query.end, access.end].filter(Boolean).sort()[0] || "";
      if (start && end && end < start) continue;
      const term = typeof query.term === "string" ? query.term.trim().toLowerCase() : "";
      result.push(collect(query.kind, start, end, term, access, records));
    }
    return result;
  }

  function persistent() {
    const access = settings();
    return (kind, date) => access.enabled.includes(kind) && (!access.start || date >= access.start) &&
      (!access.end || date <= access.end);
  }

  function summary(start, end) {
    const access = settings();
    if (access.start && start < access.start) start = access.start;
    if (access.end && end > access.end) end = access.end;
    if (start > end) return [];
    return sources.filter(kind => temporary.has(kind) || access.enabled.includes(kind)).map(kind => {
      const group = collect(kind, start, end, "", access);
      return { ...group, kind, label: labels[kind] + " · " + group.items.length + " 条" };
    });
  }

  return { clearSession, retrieve, permitted, persistent, summary };
})();
