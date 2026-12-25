"use strict";

// Diagnostic data never participates in backup, sync or model context.
const memoryTrace = (() => {
  const key = deviceScope + "shiji:recall-log:v1:" + account;
  const list = chatById("recall-list");
  const read = () => {
    try {
      const log = JSON.parse(localStorage.getItem(key));
      return Array.isArray(log) ? log.slice(0, 50) : [];
    } catch { return []; }
  };
  function sourceButton(hit, detail) {
    const button = chatButton("查看原文", async () => {
      if (!detail.hidden) {
        detail.hidden = true;
        detail.textContent = "";
        button.textContent = "查看原文";
        button.setAttribute("aria-expanded", "false");
        return;
      }
      button.disabled = true;
      try {
        // Resolve the live record in this library. Never store a second copy in the trace.
        const source = await assistantMemory.getMemoryById(hit.id);
        detail.textContent = !assistantMemory.enabled() ? "记忆功能已关闭。" :
          source ? "当前原文 · " + source.value : "原文已删除或不可用。";
      } catch { detail.textContent = "暂时无法读取原文，请重试。"; }
      button.disabled = false;
      detail.hidden = false;
      button.textContent = "收起原文";
      button.setAttribute("aria-expanded", "true");
    });
    button.setAttribute("aria-expanded", "false");
    return button;
  }
  function render() {
    list.replaceChildren();
    for (const entry of read()) {
      const item = createElement("details");
      item.append(createElement("summary", "", entry.time + " · " + entry.state + " · " + entry.query));
      item.append(createElement("p", "", "画像 " + entry.profile + " 字符 · 召回 " + entry.hits.length +
        " 条 · 注入 " + entry.used.length + " 条 / " + entry.size + " 字符"));
      for (const hit of entry.hits) {
        const row = createElement("p", "", (entry.used.includes(hit.id) ? "已用 " : "候选 ") +
          hit.id.slice(0, 10) + " · " + (memoryActions.names[hit.category] || "日常") + " · " + hit.score.toFixed(3));
        row.title = hit.id;
        const detail = createElement("p", "recall-source");
        detail.hidden = true;
        row.append(sourceButton(hit, detail));
        item.append(row, detail);
      }
      list.append(item);
    }
    if (!list.childElementCount) list.append(createElement("p", "field-hint", "暂无检索记录"));
  }
  function record(query, state, hits = [], used = [], profile = "") {
    const masked = assistantMemory.sensitive(query) ? "已隐藏敏感提问" :
      query.replace(/https?:\/\/\S+|\b[\w.+-]+@[\w.-]+\b|\d{6,}/gi, "…").slice(0, 120);
    const entry = { time: new Date().toLocaleString("zh-CN"), state, query: masked,
      hits: hits.map(({ id, category, score }) => ({ id, category, score })),
      used: used.map(item => item.id), size: used.reduce((sum, item) => sum + Array.from(item.text).length, 0),
      profile: Array.from(profile).length };
    try {
      localStorage.setItem(key, JSON.stringify([entry, ...read()].slice(0, 50)));
      if (memoryDialog.open) render();
    } catch { /* Diagnostics must not prevent an answer. */ }
  }
  chatById("recall-clear").onclick = () => { localStorage.removeItem(key); render(); };
  chatById("recall-history").addEventListener("toggle", render);
  memoryDialog.addEventListener("close", () => list.replaceChildren());
  // Migrate existing records separately from the first inference request.
  if (assistantMemory.enabled()) assistantMemory.ready().catch(() => {});
  return { record, render };
})();
