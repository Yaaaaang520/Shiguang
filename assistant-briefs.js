"use strict";

const assistantBriefs = (() => {
  const dialog = chatById("brief-dialog");
  const output = chatById("brief-content");
  const key = scope + "shiji:briefs:v1";
  const fields = ["daily", "weekly", "upcoming"];
  const settings = chatById("brief-settings");
  let weekly = false;
  let lastSchedule;

  function preferences() {
    try { return JSON.parse(localStorage.getItem(key)) || {}; }
    catch { return {}; }
  }

  function show(week = false) {
    weekly = week;
    const now = new Date();
    const today = dateKey(now);
    const start = weekly ? shiftDay(today, -((now.getDay() + 6) % 7)) : today;
    const end = weekly ? shiftDay(start, 6) : today;
    const reports = assistantAccess.summary(start, end);
    chatById("brief-date").textContent = weekly ? start + " 至 " + end : today;
    chatById("brief-day").setAttribute("aria-pressed", String(!weekly));
    chatById("brief-week").setAttribute("aria-pressed", String(weekly));
    output.replaceChildren();
    if (!reports.length) output.append(createElement("p", "field-hint", "请先在「授权」中允许读取这段时间的资料。"));
    for (const { kind, items, clipped, label } of reports) {
      const section = createElement("section", "brief-section");
      const complete = kind === "tasks" ? " · 已完成 " + items.filter(item => item.completed).length : "";
      section.append(createElement("strong", "", label + complete));
      items.sort((a, b) => (a.date + (a.startTime || "24")).localeCompare(b.date + (b.startTime || "24")));
      for (const item of items) {
        const day = weekly ? item.date.slice(5) : "";
        const time = formatTimeRange(item.startTime || "", item.endTime || "");
        const row = createElement("div", "brief-row");
        row.append(createElement("small", "", [day, item.startTime ? time : ""].filter(Boolean).join(" ")),
          createElement("span", "", [item.completed ? "已完成" : "", item.text || item.name || item.title, item.room].filter(Boolean).join(" · ")));
        section.append(row);
      }
      if (clipped) section.append(createElement("small", "", "仅列出部分内容，可缩小日期范围。"));
      output.append(section);
    }
    chatById("brief-ask").disabled = !reports.length || Boolean(chatJob || draftAnswer);
    if (!dialog.open) {
      const saved = preferences();
      for (const name of fields) settings.elements[name].checked = Boolean(saved[name]);
      chatById("brief-feedback").textContent = "";
      dialog.showModal();
    }
  }

  function schedule(requestPermission = false) {
    const saved = preferences();
    const notices = [];
    const now = Date.now();
    const today = dateKey(new Date(now));
    const add = (at, kind) => {
      if (at > now) notices.push([at, kind]);
    };
    if (saved.daily || saved.weekly) {
      for (let offset = 0; offset < 32; offset++) {
        const day = shiftDay(today, offset);
        if (saved.daily) add(Date.parse(day + "T08:00"), "day");
        if (saved.weekly && dateFromKey(day).getDay() === 0) add(Date.parse(day + "T20:00"), "week");
      }
    }
    const defaults = reminderDefaults();
    const allowed = assistantAccess.persistent();
    function addEvent(item, kind) {
      const course = kind === "course";
      const lead = validLead(item.reminder, course) || validLead(defaults[kind], course);
      if (lead === "off") return;
      if (!lead) {
        if (saved.upcoming && item.startTime && allowed(course ? "courses" : "tasks", item.date)) {
          add(reminderTime(item.date, item.startTime, "m10"), "event");
        }
        return;
      }
      const at = reminderTime(item.date, item.startTime, lead);
      if (at > now) {
        const when = item.date.replaceAll("-", "/") + " " + (item.startTime || "09:00");
        const name = item.text.trim().replace(/\s+/g, " ").slice(0, 100);
        const room = item.room ? " · " + item.room.slice(0, 60) : "";
        notices.push([at, kind, name + room, when]);
      }
    }
    for (const task of readTasks()) {
      if (task.completed) continue;
      if (task.category === "task") addEvent(task, "task");
      else if (saved.upcoming && task.startTime && allowed("calendar", task.date)) {
        add(reminderTime(task.date, task.startTime, "m10"), "event");
      }
    }
    for (const course of assistantActions.coursesOn()) addEvent(course, "course");
    notices.sort((a, b) => a[0] - b[0]);
    const snapshot = JSON.stringify(notices);
    if (!requestPermission && lastSchedule === snapshot) return;
    if (window.schedulePhoneNotices) window.schedulePhoneNotices(snapshot, requestPermission);
    else if (window.shiguang?.notices) window.shiguang.notices(snapshot);
    else return;
    lastSchedule = snapshot;
  }

  settings.onsubmit = event => {
    event.preventDefault();
    const saved = Object.fromEntries(fields.map(name => [name, settings.elements[name].checked]));
    const feedback = chatById("brief-feedback");
    try {
      localStorage.setItem(key, JSON.stringify(saved));
      schedule(Object.values(saved).some(Boolean));
      feedback.textContent = "提醒设置已保存。";
    } catch { feedback.textContent = "无法保存提醒设置，请重试。"; }
  };
  chatById("open-brief").onclick = () => show();
  chatById("brief-day").onclick = () => show();
  chatById("brief-week").onclick = () => show(true);
  chatById("brief-access").onclick = () => {
    dialog.close();
    chatById("assistant-access").click();
  };
  chatById("brief-ask").onclick = () => {
    if (chatJob || draftAnswer) return;
    const prompt = weekly ? "根据已授权的本周待办、日历、课表和日志，总结本周进度与未完成事项，建议下一步安排。" :
      "根据已授权的今日日历、待办、课表和日志，生成今日简报，列出时间冲突和优先事项。";
    questionBox.value = [questionBox.value.trim(), prompt].filter(Boolean).join("\n");
    dialog.close();
    questionBox.focus();
  };
  function openNotice(kind) {
    if (kind === "task" || kind === "course") {
      if (document.querySelector("dialog[open]") || currentView === "detail") return;
      if (kind === "task") todoPeriod = "all";
      switchView(kind === "task" ? "todo" : "timetable");
      return;
    }
    if (document.querySelector("dialog[open]") || currentView === "detail") {
      announce("请完成当前操作后，在 AI 聊天中打开简报。");
      return;
    }
    switchView("assistant");
    show(kind === "week");
  }
  window.addEventListener("storage", event => {
    if (!event.key || event.key === key || event.key === remindersKey) schedule();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(); });
  setInterval(() => schedule(), 3600000);
  window.updateBriefNotices = schedule;
  schedule();
  return { schedule, openNotice };
})();
