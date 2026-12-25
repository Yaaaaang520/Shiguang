"use strict";

// Marked only tokenizes. Build a fixed set of DOM nodes so neither model output
// nor synced history can insert markup, custom attributes or remote resources.
const renderChatMarkdown = (() => {
  const tags = new Map(Object.entries({
    paragraph: "p", strong: "strong", em: "em", del: "del", blockquote: "blockquote",
    list_item: "li", hr: "hr", br: "br"
  }));
  const entities = document.createElement("textarea");
  function decode(text) {
    return text.replace(/&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][\da-z]{1,32});/gi, entity => {
      // Only one character reference, never raw message text.
      entities.innerHTML = entity;
      return entities.value;
    });
  }

  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      announce("已复制" + label);
    } catch {
      announce("请选中内容复制");
    }
  }

  function link(token) {
    let url;
    try { url = new URL(decode(token.href)); } catch { /* Keep only the label. */ }
    const image = token.type === "image";
    const label = image ? "图片 · " + (token.text || "查看链接") : token.text;
    if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password) {
      return document.createTextNode(label || token.raw);
    }
    const anchor = createElement("a");
    anchor.href = url.href;
    anchor.rel = "noopener noreferrer";
    anchor.target = "_blank";
    anchor.title = url.href;
    if (image || !token.tokens?.length) anchor.textContent = label || url.href;
    else append(anchor, token.tokens);
    // Native shells deliberately block external navigation.
    if (desktopApp || androidApp) {
      anchor.title = "复制链接 · " + url.href;
      anchor.addEventListener("click", event => {
        event.preventDefault();
        copy(url.href, "链接");
      });
    }
    return anchor;
  }

  function table(token) {
    const scroller = createElement("div", "md-table");
    const grid = document.createElement("table");
    const head = grid.createTHead();
    const body = grid.createTBody();
    for (const cells of [token.header, ...token.rows]) {
      const header = cells === token.header;
      const row = (header ? head : body).insertRow();
      cells.forEach((cell, i) => {
        const td = document.createElement(header ? "th" : "td");
        if (header) td.scope = "col";
        td.style.textAlign = token.align[i] || "left";
        append(td, cell.tokens);
        row.append(td);
      });
    }
    scroller.append(grid);
    return scroller;
  }

  function codeBlock(token) {
    const block = createElement("div", "md-code");
    const bar = createElement("div", "md-code-bar");
    const lang = token.lang?.split(/\s/)[0] || "代码";
    bar.append(createElement("span", "", lang), chatButton("复制代码", () => copy(token.text, "代码")));
    const pre = document.createElement("pre");
    pre.append(createElement("code", "", token.text));
    block.append(bar, pre);
    return block;
  }

  function append(parent, tokens) {
    for (const token of tokens) {
      switch (token.type) {
        case "space": break;
        case "text":
          if (token.tokens) append(parent, token.tokens);
          else parent.append(decode(token.text));
          break;
        case "html":
          if (/^<br\s*\/?>$/i.test(token.raw.trim())) parent.append(document.createElement("br"));
          else parent.append(token.raw);
          break;
        case "escape": parent.append(token.text); break;
        case "codespan": parent.append(createElement("code", "", token.text)); break;
        case "code": parent.append(codeBlock(token)); break;
        case "table": parent.append(table(token)); break;
        case "image":
        case "link": parent.append(link(token)); break;
        case "checkbox":
          parent.append(createElement("span", "md-check", token.checked ? "☑ " : "☐ "));
          break;
        case "list": {
          const list = document.createElement(token.ordered ? "ol" : "ul");
          if (token.ordered) list.start = token.start;
          append(list, token.items);
          parent.append(list);
          break;
        }
        default: {
          const tag = token.type === "heading" ? "h" + token.depth : tags.get(token.type);
          if (!tag) { parent.append(token.raw); break; }
          const node = document.createElement(tag);
          if (token.task) node.className = "md-task";
          if (token.tokens) append(node, token.tokens);
          parent.append(node);
        }
      }
    }
  }

  const render = (target, source) => {
    const fragment = document.createDocumentFragment();
    try {
      append(fragment, window.marked.lexer(source, { gfm: true, breaks: true }));
      target.replaceChildren(fragment);
      target.classList.add("markdown");
    } catch {
      target.classList.remove("markdown");
      target.textContent = source;
    }
  };
  render.sourceLink = (href, text) => link({ type: "link", href, text });
  return render;
})();
