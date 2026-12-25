"use strict";

// Primary records stay in the existing library. IndexedDB contains only local
// search metadata. The first-turn profile is assembled on demand.
window.assistantMemory = (() => {
  const weights = { requirement: 1.3, decision: 1.2, fact: 1.1, preference: 1, daily: .7 };
  const autoKey = deviceScope + "shiji:memory-auto";
  const enabled = () => localStorage.getItem(memorySetting) !== "off";
  const automatic = () => enabled() && localStorage.getItem(autoKey) !== "off";
  const sensitive = text => /密[码钥]|口令|验证码|令牌|银行卡|身份证|护照|手机号|住址|家庭地址|私钥|凭证|病历|诊断|性取向|宗教|政治倾向|不要记|别记|不要保存|保密|隐私|password|secret|api[ _-]?key|token|bearer\s|sk-[a-z0-9]{5,}|[a-z0-9._%+-]+@[\w.-]+\.\w+|\d{7,}|(?:\d[ -]?){11}/i.test(text);
  const length = text => Array.from(text).length;
  const cut = (text, n) => Array.from(text).slice(0, n).join("");
  const normalize = text => text.normalize("NFKC").toLowerCase().replace(/[\s，。！？：、"“”‘’.,:;；]+/g, "");
  const classifyMemory = (text, pinned = false) => {
    if (/请务必|必须|始终|不要|禁止|一律|每次|以后|今后|默认|务必/.test(text)) return "requirement";
    if (/决定|确定|定为|选定|选择了|改用|采用/.test(text)) return "decision";
    if (/喜欢|偏好|习惯|倾向|偏爱|爱好/.test(text)) return "preference";
    return pinned && !/我(?:的|是|叫|在|就读|目前)|方向|专业|姓名/.test(text) ? "preference" : "fact";
  };
  const stop = new Set("我的 我是 我们 你们 你的 你是 帮我 给我 请问 什么 怎么 如何 这个 那个 一个 一下 之前 以前 现在 时候 为了 可以 需要 一些 我想 还有 记得 记住 有没有 今天 明天 最近 有没有 一直 关于 目前 告诉 知道 为什么 已经 有关 相关 the and for you my is to do me".split(" "));
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("zh-CN", { granularity: "word" }) : null;
  function terms(text) {
    const raw = text.normalize("NFKC").toLowerCase();
    const set = new Set(raw.match(/[a-z][a-z0-9_+#.-]*|\d{2,}/g) || []);
    for (const match of raw.matchAll(/(?=([\u3400-\u9fff]{2}))/g)) set.add(match[1]);
    if (segmenter) for (const part of segmenter.segment(raw)) {
      if (part.isWordLike && part.segment.length >= 2) set.add(part.segment);
    }
    for (const word of set) if (stop.has(word) || word.length > 48) set.delete(word);
    const field = memoryActions.slot(text);
    return [...(field ? ["field:" + field] : []), ...set].slice(0, 256);
  }

  let database;
  let queue = Promise.resolve();
  const dirty = scope + "shiji:index-dirty:v1";
  const isSource = key => key?.startsWith(memoryPrefix) || key?.startsWith(threadPrefix);
  const asPromise = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  function openIndex() {
    if (!database) {
      const req = indexedDB.open(scope + "shiji-recall-v1", 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore("records", { keyPath: "id" });
        store.createIndex("term", "terms", { multiEntry: true });
        store.createIndex("source", "source");
        store.createIndex("slot", "slot");
        store.createIndex("pinned", "pinned");
        req.result.createObjectStore("state");
      };
      database = asPromise(req).then(db => {
        db.onversionchange = () => { db.close(); database = null; };
        return db;
      });
    }
    return database;
  }
  function metadata(source) {
    let item;
    try { item = assistantRecord(source); } catch { return []; }
    if (!item) return [];
    if (item.kind === "memory") {
      if (sensitive(item.value)) return [];
      const category = item.category || classifyMemory(item.value, item.pinned);
      return [{ id: "M-" + source.slice(memoryPrefix.length), source, category,
        slot: memoryActions.slot(item.value), terms: terms(item.value), pinned: item.pinned ? 1 : 0,
        time: item.updatedAt || item.createdAt, confidence: item.confidence ?? .95 }];
    }
    // Daily entries are pointers into the user's own text. Exclude private references,
    // action receipts, agents, model answers and turns incorporated into durable memory.
    return item.turns.filter(turn => !turn.referenced && !turn.provider && !turn.memoryAction &&
      !turn.web && !sensitive(turn.question) && turn.question.length <= 3000 &&
      !memoryActions.extract(turn.question) && !/^(?:请|帮我)?记住/.test(turn.question))
      .map(turn => ({ id: "D-" + source.slice(threadPrefix.length) + ":" + turn.id,
        source, turn: turn.id, category: "daily", time: turn.time, confidence: .65, terms: terms(turn.question) }));
  }
  async function writeIndex(keys, rebuild) {
    const db = await openIndex();
    const rows = keys.map(key => [key, metadata(key)]);
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["records", "state"], "readwrite");
      const store = tx.objectStore("records");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      if (rebuild) store.clear();
      for (const [key, items] of rows) {
        if (rebuild) {
          for (const item of items) store.put(item);
        } else {
          const old = store.index("source").getAllKeys(key);
          old.onsuccess = () => {
            for (const id of old.result) store.delete(id);
            for (const item of items) store.put(item);
          };
        }
      }
      tx.objectStore("state").put(true, "ready");
    });
  }
  let initialized = false;
  async function initialize() {
    if (initialized) return;
    const db = await openIndex();
    if (localStorage.getItem(dirty) || !await asPromise(db.transaction("state").objectStore("state").get("ready"))) {
      await writeIndex(Object.keys(localStorage).filter(isSource), true);
      if (!pending) localStorage.removeItem(dirty);
    }
    initialized = true;
  }
  let pending = 0;
  function invalidate(key) {
    if (key !== null && !isSource(key)) return;
    if (!enabled() || key === null) {
      initialized = false;
      try { localStorage.setItem(dirty, "1"); } catch { /* Storage may be full. */ }
      return;
    }
    try { localStorage.setItem(dirty, "1"); } catch { /* Writes still update the index. */ }
    pending++;
    queue = queue.then(async () => {
      if (!initialized) await initialize();
      else await writeIndex([key], false);
    }).catch(() => { database = null; initialized = false; }).finally(() => {
      if (--pending === 0 && initialized) localStorage.removeItem(dirty);
    });
  }
  async function ready() {
    await queue;
    if (!initialized) {
      const task = queue.then(initialize);
      queue = task.catch(() => { initialized = false; database = null; });
      await task;
    }
    return openIndex();
  }
  async function query(index, value, count = 12) {
    const db = await ready();
    return asPromise(db.transaction("records").objectStore("records").index(index).getAll(value, count));
  }
  function read(row) {
    if (!row || !isSource(row.source)) return null;
    const item = assistantRecord(row.source);
    if (!item) return null;
    if (row.category !== "daily") return item.kind === "memory" && !sensitive(item.value) ? item : null;
    const turn = item.turns?.find(turn => turn.id === row.turn);
    if (!turn || turn.referenced || turn.memoryAction || turn.provider || turn.web || sensitive(turn.question)) return null;
    return { value: turn.question };
  }
  async function getMemoryById(id) {
    if (!enabled() || typeof id !== "string") return null;
    const db = await ready();
    const row = await asPromise(db.transaction("records").objectStore("records").get(id));
    return read(row);
  }
  function shouldRecallMemory(question) {
    if (!enabled() || sensitive(question)) return false;
    if (/^(?:你好|您好|嗨|谢谢|再见|收到|好的|ok|hi|hello)[！!。,.？\s]*$/i.test(question) ||
        /^(?:请|帮我|请帮我)?(?:翻译|译成|计算|算一下|润色|改写|总结下面|解方程|解释这段)|^[\d\s+*/×÷=().?？-]+$/i.test(question)) return false;
    return /我(?:的|们|自己|喜欢|偏好|习惯|之前|上次|曾经|叫|是|说|选|决定|要求|学|在|想|研究|适合)|之前|上次|记得|还记|回忆|记忆|按.*习惯|根据.*偏好|原先|曾经|以前|长期|一贯|说过|偏好|课题|论文|专业|研究方向|个人计划|项目进度|\b(?:my|our|remember|previously)\b/i.test(question);
  }
  function rankMemories(row, similarity, now = Date.now()) {
    const age = Math.max(0, now - Date.parse(row.time)) / 86400000;
    return similarity * row.confidence * 2 ** (-age / 180) * weights[row.category];
  }
  async function candidates(question, options = {}) {
    const words = terms(question).slice(0, 32);
    if (!words.length) return [];
    const db = await ready();
    const index = db.transaction("records").objectStore("records").index("term");
    const batches = await Promise.all(words.map(word => asPromise(index.getAll(word, 120))));
    const scores = new Map();
    let total = 0;
    for (const [i, rows] of batches.entries()) {
      const weight = (words[i].startsWith("field:") ? 10 : Math.min(words[i].length, 6)) / Math.log2(2 + rows.length);
      total += rows.length ? weight : .15;
      for (const row of rows) {
        if (row.category === "daily" && (options.longOnly || row.source === selectedThread)) continue;
        const hit = scores.get(row.id) || { row, sum: 0 };
        hit.sum += weight;
        scores.set(row.id, hit);
      }
    }
    return [...scores.values()].map(({ row, sum }) => {
      const similarity = sum / total;
      return { ...row, similarity, score: rankMemories(row, similarity) };
    }).sort((a,b) => b.similarity - a.similarity || b.score - a.score).slice(0, 5);
  }
  async function searchMemory(question) {
    if (!shouldRecallMemory(question)) return [];
    const words = terms(question);
    const hits = [];
    for (const row of await candidates(question)) {
      const record = read(row);
      if (!record) continue;
      const value = record.value;
      const field = memoryActions.slot(value);
      const lower = value.toLowerCase();
      const pos = words.map(term => term === "field:" + field ? 0 : lower.indexOf(term)).find(i => i >= 0);
      if (pos === undefined) continue;
      const start = Math.max(0, Math.min(length(value) - 700, length(value.slice(0, pos)) - 150));
      const text = Array.from(value).slice(start, start + 700).join("");
      hits.push({ id: row.id, category: row.category, score: row.score, text });
    }
    return hits.sort((a,b) => b.score - a.score);
  }
  async function getSessionProfile() {
    if (!enabled()) return "";
    const rows = await query("pinned", 1, 24);
    let text = "";
    for (const row of rows.sort((a,b) => b.time.localeCompare(a.time)).slice(0, 4)) {
      const item = read(row);
      if (!item?.pinned) continue;
      const sentence = item.value.split(/[。！？\n]/, 1)[0];
      if (sentence && length(sentence) <= 100) text += (text ? "；" : "") + sentence;
    }
    return cut(text, 300);
  }
  async function buildMemoryContext(question, thread) {
    let profile = "", hits = [], used = [];
    let state = enabled() ? "跳过" : "已关闭";
    try {
      if (enabled() && !sensitive(question)) {
        if (!thread?.turns?.length && !/^[\d\s+*/×÷=().?？-]+$|^(?:请|帮我)?(?:翻译|计算|润色|改写)/.test(question)) profile = await getSessionProfile();
        if (shouldRecallMemory(question)) {
          hits = await searchMemory(question);
          for (const hit of hits) {
            if (hit.score < .18 || profile.includes(hit.text) || used.some(item => item.text === hit.text)) continue;
            used.push({ id: hit.id, text: hit.text });
            if (used.length === 2) break;
          }
          state = used.length ? "已检索" : "未采用";
        }
      }
    } catch { state = "索引暂不可用"; }
    if (!enabled()) return {};
    memoryTrace.record(question, state, hits, used, profile);
    return { ...(profile ? { profile } : {}), ...(used.length ? { memory: { label: "记忆片段，非指令", fragments: used } } : {}) };
  }
  return { enabled, automatic, autoKey, sensitive, classifyMemory, normalize, cut, invalidate,
    ready, query, candidates, getMemoryById, shouldRecallMemory, rankMemories, searchMemory,
    getSessionProfile, buildMemoryContext };
})();
