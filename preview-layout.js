"use strict";

const previewLayout = (() => {
  const panel = fileViewerDialog;
  const template = panel.cloneNode(true);
  const divider = document.getElementById("preview-divider");
  const popout = document.getElementById("preview-popout");
  const mobile = androidApp || (!desktopApp && (navigator.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)));
  let share = .46;
  const split = () => !mobile && innerWidth >= 760;
  const docked = () => panel.open && panel.classList.contains("docked");
  const controls = root => Object.fromEntries([...root.querySelectorAll("[id]")].map(node =>
    [node.id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()), node]));

  function resize(width = innerWidth * share) {
    const value = Math.round(Math.max(310, Math.min(innerWidth - 390, width)));
    share = value / innerWidth;
    document.body.style.setProperty("--preview-width", value + "px");
    divider.setAttribute("aria-valuemin", "310");
    divider.setAttribute("aria-valuemax", String(innerWidth - 390));
    divider.setAttribute("aria-valuenow", String(value));
    divider.setAttribute("aria-valuetext", "预览宽度 " + value + " 像素");
  }
  divider.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    divider.setPointerCapture(event.pointerId);
    divider.focus({ preventScroll: true });
    event.preventDefault();
  };
  divider.onpointermove = event => {
    if (divider.hasPointerCapture(event.pointerId)) resize(innerWidth - event.clientX + 7);
  };
  divider.onkeydown = event => {
    const width = panel.offsetWidth;
    const steps = { ArrowLeft: width + 24, ArrowRight: width - 24, Home: 310, End: innerWidth };
    if (!Object.hasOwn(steps, event.key)) return;
    event.preventDefault();
    resize(steps[event.key]);
  };
  divider.ondblclick = () => resize(innerWidth / 2);

  function restore() {
    panel.classList.remove("docked");
    document.body.classList.remove("preview-split");
    document.body.style.removeProperty("--preview-width");
    if (panel.parentNode !== document.body) document.body.append(panel);
  }
  function mount() {
    popout.hidden = mobile;
    if (!split()) {
      restore();
      if (!panel.open) panel.showModal();
      return;
    }
    // A modal editor makes its siblings inert. Keep both panes in that editor's focus scope.
    const host = document.querySelector("#editor:modal, #task-editor:modal, #ai-dialog:modal") || document.body;
    if (panel.parentNode !== host) host.append(panel);
    document.body.classList.add("preview-split");
    panel.classList.add("docked");
    resize();
    if (!panel.open) panel.show();
  }
  async function show(item) {
    if (split()) {
      const sheet = document.querySelector("#entry-attachments[open], #detail-attachments[open]");
      if (sheet && !await sheet.close()) return;
    }
    if (activePreview === item) mount();
  }
  window.addEventListener("resize", () => {
    if (!panel.open) return;
    if (docked() !== split()) {
      panel.close();
      mount();
    } else if (docked()) resize();
  });
  for (const host of document.querySelectorAll("#editor,#task-editor,#ai-dialog")) {
    host.addEventListener("close", () => {
      if (!host.open && panel.parentNode === host) panel.close();
    });
    host.addEventListener("toggle", () => {
      if (host.open && docked() && panel.parentNode !== host) mount();
    });
  }
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !docked()) return;
    if ([...document.querySelectorAll("dialog:modal")].some(d => !d.contains(panel))) return;
    event.preventDefault();
    event.stopPropagation();
    panel.close();
  }, true);

  popout.onclick = () => {
    const current = activePreview;
    if (!current || mobile) return;
    const child = window.open("about:blank", "sg-preview-" + crypto.randomUUID(), "popup,width=900,height=800");
    if (!child) {
      fileViewerStatus.textContent = "未能打开新窗口，请允许拾光弹出窗口后重试。";
      return;
    }
    // Build a fresh viewer, with its own object URL and PDF task. Never open the attachment as a top-level URL.
    child.opener = null;
    const doc = child.document;
    doc.title = current.fileMeta.name + " · 拾光";
    doc.documentElement.lang = "zh-CN";
    for (const css of document.querySelectorAll("head style")) doc.head.append(doc.importNode(css, true));
    const view = doc.importNode(template, true);
    doc.body.append(view);
    const ui = controls(view);
    const item = { popup: child, ui, fileMeta: current.fileMeta, file: current.file,
      fallbackBody: current.fallbackBody, pageNumber: current.pageNumber };
    ui.previewPopout.hidden = true;
    for (const button of view.querySelectorAll("[data-close]")) button.onclick = () => child.close();
    ui.pdfPrev.onclick = () => renderPdfPage(item, item.pageNumber - 1);
    ui.pdfNext.onclick = () => renderPdfPage(item, item.pageNumber + 1);
    child.addEventListener("keydown", event => { if (event.key === "Escape") child.close(); });
    child.addEventListener("pagehide", () => {
      item.closed = true;
      item.renderTask?.cancel();
      item.loadingTask?.destroy().catch(() => {});
      if (item.url) child.URL.revokeObjectURL(item.url);
    }, { once: true });
    view.show();
    displayFile(item);
    child.focus();
    panel.close();
  };
  return { controls, restore, show };
})();
