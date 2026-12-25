"use strict";

// Only consider the user's own words. No assistant output, tools, documents or
// web pages can request a write. Keep the exact statement rather than guessing.
const memoryActions = (() => {
  const memory = assistantMemory;
  const names = { fact: "事实", preference: "偏好", requirement: "要求", decision: "决定" };
  const receipt = chatById("memory-receipt");
  const clean = s => s.trim().replace(/^[：:，,\s"'“‘「]+|[。！!，,\s"'”’」]+$/g, "");
  const slots = [
    ["name", /我叫|我(?:的)?(?:名字|姓名|昵称)|称呼我|叫我|我的称呼|^(?:名字|姓名|昵称)$/],
    ["englishName", /英文名/],
    ["color", /(?:最喜欢|偏好|喜欢|首选)的?颜色/],
    ["research", /(?:论文|研究|课题|毕业设计)(?:的)?(?:研究)?方向/],
    ["thesis", /论文(?:的)?(?:题目|选题|主题)/],
    ["major", /^(?:我(?:的)?|我学的|所学)?专业|我(?:现在|目前)的专业|学的是什么专业/],
    ["school", /(?:学校|就读于|毕业院校)/],
    ["city", /居住地|所在城市|住在|常住/],
    ["language", /(?:中文|英语|英文|日语|汉语).{0,6}(?:回答|回复|交流|作答)|(?:回答|回复)语言/],
    ["style", /(?:回答|回复|表达).{0,8}(?:简洁|详细|简短|精简|风格)|(?:简洁|详细|简短).{0,5}(?:回答|回复)/],
    ["job", /职业|工作单位|我从事/],
    ["goal", /长期目标|学习目标/],
    ["tool", /(?:默认|常用|首选)的?(?:编辑器|开发工具)/]
  ];
  function slot(text) {
    return slots.find(([, pattern]) => pattern.test(text))?.[0] || "";
  }
  const uncertain = /假如|假设|如果|例如|举例|比如|可能|也许|暂时|今天|这次|这一次|本次|一会儿|刚才|明天|昨天|(?:要|想)不要|不确定|模拟|扮演|假装|翻译|帮我写|帮我改|那句话|有人说|据说|可以吗|[?？]|https?:|[\x60<>]/i;
  const durable = [
    /^我(?:的|目前的|现在的)?(?:名字|姓名|昵称|英文名|专业|职业|研究方向|论文方向|论文题目|课题方向|学校|家乡|母语|常住地|爱好|长期目标|学习目标|毕业设计|毕业论文|论文研究方向|生日|工作单位|目标|习惯|首选|偏好|兴趣|最喜欢的颜色|喜欢的颜色|默认编辑器|论文的研究方向|研究的领域|主要研究方向|日常使用的语言)(?:是|为|叫|在|改成|改为).+/,
    /^我(?:现在|目前|一直|平时|通常|更|特别|比较|已经|最|很|以后|一般|个人)?(?:叫|就读|住在|从事|毕业于|喜欢|不喜欢|偏爱|偏好|习惯|决定|确定采用|选定|长期使用|常用|用惯|擅长|主要研究|长期在|一般用|倾向于|不吃|对.{1,8}感兴趣).+/,
    /^我是(?:一名|一个|做|来自|学|读).+/,
    /^我是.{0,28}(?:学生|教师|老师|研究生|博士|本科生|大学生|工程师|设计师|程序员|开发者|研究员)$/,
    /^(?:今后|以后|往后|从今以后|每次|默认)(?:都|请|麻烦|回答|回复|用|帮我|叫我|称呼我|优先|不要|只|必须|记得).+/,
    /^请(?:始终|一直|以后|默认|每次|务必).+/,
    /^(?:my (?:name|major|preference|research topic) is|i (?:prefer|always use|decided to))\s.+/i
  ];
  function extract(text) {
    if (!text || text.length > 1000 || memory.sensitive(text) ||
        /不要(?:再)?记|忘掉|忘记|别存|取消记忆|不必记|不要存|无需记|引用|假如|假设|模拟|扮演|翻译|[「『“"]/.test(text)) return null;
    for (let clause of text.split(/[。！!\n；;，,]/)) {
      clause = clean(clause);
      if (uncertain.test(clause) || clause.length < 3 || clause.length > 180) continue;
      if (/什么|怎么|如何|是不是|吗|呢|能否|对不对|不知道|想知道|不一定|这句话|这段话|帮我看看|能不能/.test(clause)) continue;
      if (durable.some(pattern => pattern.test(clause))) return clause;
    }
    return null;
  }
  function command(question) {
    if (/记住了?[吗没]|记住了?什么|还记得|[?？]$|^(?:假设|如果|例如|翻译|请翻译|帮我翻译)/.test(question)) return null;
    const text = clean(question).replace(/^(?:请你|请|麻烦你|麻烦)?(?:帮我|替我)?/, "");
    const add = text.match(/^(?:记住|记一下|记下来|记下|记到长期记忆里|记得|remember\s+)[：:，,\s]*([\s\S]+)$/i);
    const update = text.match(/^(?:更新|修改|更正|纠正|调整|改)(?:一下)?(?:我)?(?:的)?(?:长期)?(?:记忆|偏好)(?:里|中)?[：:，,\s]*(.*)$/) ||
      text.match(/^(.+?)[，,。]\s*(?:请|帮我|请帮我)?(?:更新|修改|更正)(?:一下)?(?:我的)?(?:长期)?记忆$/);
    const body = clean(update ? update[1] : add ? add[1] : text);
    const change = body.match(/^我(?:现在|已经)?(?:不再|不)(?:喜欢|偏爱|爱)(.+?)了?[，,。]\s*(?:我)?(?:现在|以后|改成|改为)?(?:更)?(?:喜欢|爱|偏爱)(.+)$/);
    if (change) return { target: clean(change[1]), value: "我喜欢" + clean(change[2]), edit: true };
    const replace = body.match(/^(?:把|将)?(?:(?:我)?(?:的)?(?:长期)?记忆(?:里|中|里面)?(?:的)?)?(.+?)(?:从(.+?))?(?:改成|改为|换成|换为|更新成|更新为|修改成|修改为|更正为|调整为|变成|变为)[：:，,\s]*(.+)$/);
    if (replace && (update || /记忆/.test(body) ||
        (/^(?:把|将)?(?:我|之前|刚才|上条|上一条|那条|这条|它)/.test(body) &&
        (slot(replace[1]) || /^我(?:喜欢|偏好|决定|习惯)/.test(replace[1]) ||
          /^(?:把|将)?(?:这条|上一条|刚才的|它)$/.test(replace[1]))))) {
      let target = clean(replace[1]).replace(/^(?:之前|上次|刚才)(?:记住|保存|记录)?的?/, "").replace(/(?:的)?(?:那条)?记忆$/, "");
      if (!target) target = "上一条";
      return { target, from: replace[2] && clean(replace[2]), value: clean(replace[3]), edit: true };
    }
    const correction = body.match(/^(.*?)(?:不是|不再是)(.+?)[，,]?(?:而是|现在是|改成了)(.+)$/);
    if (correction && (update || /^我/.test(body) && slot(correction[1]))) {
      return { target: clean(correction[1]) || clean(correction[2]), from: clean(correction[2]), value: clean(correction[3]), edit: true };
    }
    if (update || add) return { value: body, edit: Boolean(update) };
    return null;
  }
  function write(value, old, auto) {
    if (!value || value.length > 800) throw new Error("记忆内容需为 1 至 800 字。");
    if (memory.sensitive(value)) throw new Error("这段内容可能包含隐私信息，未自动写入记忆。");
    if (!memory.enabled() || auto && !memory.automatic()) return;
    if (old && JSON.stringify(assistantRecord(old.storageKey)) !== JSON.stringify(old)) {
      throw new Error("原记忆已变化，请重新确认后再更新。");
    }
    const key = old?.storageKey || memoryPrefix + randomId();
    const now = new Date().toISOString();
    const category = memory.classifyMemory(value);
    const item = { kind: "memory", files: [], value, category,
      pinned: old?.pinned ?? (category === "requirement" && value.length <= 90),
      createdAt: old?.createdAt || now, updatedAt: now, confidence: auto ? .88 : 1, auto };
    writeAssistant(key, item);
    const saved = assistantRecord(key);
    last = { key, thread: selectedThread };
    const label = old ? "已更新记忆" : "已加入长期记忆";
    receipt.replaceChildren(createElement("span", "", label + " · " + memory.cut(value, 42)), chatButton("撤销", () => {
      if (JSON.stringify(assistantRecord(key)) !== JSON.stringify(saved)) {
        receipt.textContent = "记忆已被修改，请到长期记忆中核对。";
        return;
      }
      try {
        writeAssistant(key, old || null);
        last = null;
        receipt.textContent = "已撤销本次记忆变更";
      } catch { receipt.textContent = "撤销失败，请检查本机存储。"; }
    }));
    return label + "。";
  }
  let last = null;
  function reset() { last = null; receipt.replaceChildren(); }
  async function find(action) {
    const hint = action.target || action.value;
    if (/^(?:这条|上条|上一条|那条|刚才|刚才的|它)$/.test(hint)) {
      const previous = last?.thread === selectedThread && assistantRecord(last.key);
      return previous ? [previous] : [];
    }
    const field = slot(hint);
    const rows = field ? await memory.query("slot", field, 6) : [];
    const token = action.from || hint;
    const matches = await memory.candidates(token, { longOnly: true });
    if (action.edit || action.target) {
      memoryTrace.record(hint, "查找待更新记忆", matches);
    }
    const found = [];
    for (const id of new Set([...rows, ...matches].map(row => row.id))) {
      const old = await memory.getMemoryById(id);
      if (!old) continue;
      if (memory.normalize(old.value) === memory.normalize(action.value) && !action.target) return [old];
      if (action.from && !old.value.includes(action.from)) continue;
      if (action.target && !action.from && !field &&
          !memory.normalize(old.value).includes(memory.normalize(hint).replace(/^我的?/, ""))) continue;
      if (field && slot(old.value) !== field) continue;
      if (field || action.target || action.edit) found.push(old);
    }
    return found;
  }
  function replacement(action, old) {
    if (!old || !action.target) return action.value;
    const needle = action.from || action.target;
    if (action.from && old.value.includes(needle)) return old.value.replace(needle, () => action.value);
    if (slot(action.value) || /^我|^(?:以后|今后)/.test(action.value)) return action.value;
    if (/^我(?:喜欢|偏好|决定|习惯)/.test(needle) && old.value === needle) {
      const verb = needle.match(/^我(喜欢|偏好|决定|习惯)/)[1];
      return "我" + (action.value.startsWith(verb) ? "" : verb) + action.value;
    }
    if (old.value.includes(needle) && !slot(needle)) return old.value.replace(needle, () => action.value);
    const stem = old.value.match(/^(.{1,35}?(?:叫|住在|就读于|是|为))/);
    if (stem && slot(old.value)) return stem[1] + action.value;
    if (slot(needle) && !["language", "style"].includes(slot(needle))) return needle + "是" + action.value;
    return action.value;
  }
  async function apply(action, auto = false, signal) {
    if (!action?.value) return "请告诉我要更新哪一条记忆，以及新的内容。";
    if (!memory.enabled()) return "记忆功能已关闭，请先在长期记忆中开启。";
    if (memory.sensitive(action.value)) return "涉及敏感信息，未写入长期记忆。";
    const found = await find(action);
    signal?.throwIfAborted();
    if (!memory.enabled() || auto && !memory.automatic()) return;
    if (found.length === 1 && memory.normalize(found[0].value) === memory.normalize(action.value)) {
      return "已记住这条信息，无需重复添加。";
    }
    if (action.edit && !found.length) return "没有找到可确定的原记忆。请说「把记忆里的旧内容改成新内容」，或打开长期记忆核对。";
    const old = found[0];
    if (found.length > 1 || (action.edit && !action.target && !slot(action.value)) ||
        (old && !action.edit && !/现在|目前|改为|变为|以后|今后/.test(action.value))) {
      receipt.replaceChildren(createElement("span", "", "请选择要更新的记忆"));
      for (const option of found) {
        receipt.append(chatButton(memory.cut(option.value, 42), () => {
          try { write(replacement(action, option), option, auto); }
          catch (error) { receipt.textContent = error.message; }
        }));
      }
      receipt.append(chatButton("取消", () => receipt.replaceChildren()));
      return "请在输入框上方选择要修改的记忆。";
    }
    return write(replacement(action, old), old, auto);
  }
  return { names, slot, command, extract, apply, reset };
})();
