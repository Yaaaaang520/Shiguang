"use strict";

(() => {
  const get = id => document.getElementById(id);
  get("delivery-hint").textContent = "开启提醒后，请允许拾光发送系统通知。";
  const history = get("history-dialog");
  const releases = get("release-list");
  const openHistory = () => {
    history.showModal();
    releases.scrollTop = 0;
  };
  get("phone-history").addEventListener("click", openHistory);
  get("history-order").addEventListener("click", event => {
    releases.replaceChildren(...Array.from(releases.children).reverse());
    event.currentTarget.textContent = releases.firstElementChild.textContent.includes("第一版")
      ? "最新版本在前" : "从第一版看起";
    releases.scrollTop = 0;
  });
  for (const tab of document.querySelectorAll(".module-tab[data-view]")) {
    tab.addEventListener("click", () => window.scrollTo(0, 0));
  }

  // Close the topmost modal first. A nested preview must return to its editor.
  const modalStack = [];
  const originalShow = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function() {
    originalShow.call(this);
    if (!modalStack.includes(this)) modalStack.push(this);
  };
  document.addEventListener("close", event => {
    const index = modalStack.indexOf(event.target);
    if (index >= 0) modalStack.splice(index, 1);
  }, true);
  window.phoneBack = () => {
    const dialog = [...modalStack].reverse().find(item => item.open) || document.querySelector("dialog[open]");
    if (dialog) {
      if (dialog.requestClose) dialog.requestClose();
      else if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
      return true;
    }
    if (currentView === "detail") get("back-to-journal").click();
    else if (currentView !== visibleHome()) switchView(visibleHome());
    else return false;
    return true;
  };

  let port;
  let transfer;
  let pictureTarget;
  let incoming;
  const sources = get("file-sources");
  const sourceHint = get("file-source-hint");
  const appName = document.documentElement.dataset.edition === "share" ? "拾光分享版" : "拾光";
  let destination;
  window.pickPhoneFile = input => {
    destination = input;
    sourceHint.textContent = "在聊天里选择文件，通过系统分享选择「" + appName + "」。也可以先保存文件，再从手机选择。";
    sources.showModal();
  };
  get("file-local").onclick = () => {
    sources.close();
    destination.click();
  };
  for (const button of sources.querySelectorAll("[data-file-app]")) {
    button.onclick = () => {
      if (!window.openPhoneChat) {
        sourceHint.textContent = "请先打开聊天应用保存文件，再从手机选择。";
        return;
      }
      sourceHint.textContent = "选择文件后，通过「分享」或「用其他应用打开」选择「" + appName + "」。若只有转发选项，请先保存到手机。";
      window.openPhoneChat(button.dataset.fileApp);
    };
  }
  sources.addEventListener("close", () => { if (!sources.open) destination = null; });

  function deliverSelectedFiles(input, received, failed) {
    if (!sources.open || destination !== input) return;
    const accepted = input.accept.split(",").filter(Boolean);
    const files = received.filter(file => !accepted.length || accepted.includes("." + fileExtension(file.name)));
    if (failed.length || incoming.skipped || !files.length || files.length !== received.length) {
      sourceHint.textContent = "请分享此处支持的文件，或保存后从手机选择。" +
        (accepted.length <= 4 ? "支持 " + accepted.join("、") : "");
      return;
    }
    if (!input.multiple && files.length > 1) {
      sourceHint.textContent = "此处每次只能读取一个文件，请重新选择。";
      return;
    }
    if ((input === migrationInput || input === archiveFile) &&
        !confirm("要将「" + files[0].name + "」用于" + (input === archiveFile ? "核验并清理" : "导入备份") + "吗？")) return;
    const selection = new DataTransfer();
    for (const file of files) selection.items.add(file);
    input.files = selection.files;
    sources.close();
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  window.phoneTransferActive = () => Boolean(transfer || incoming);
  async function importSharedItems() {
    if (!incoming || incoming.reading) return;
    if (incoming.clipboard) {
      const batch = incoming;
      batch.reading = true;
      const target = pictureTarget;
      try {
        if (!target) return;
        const files = [];
        for (const item of batch.files) {
          const response = await fetch("/" + item.path, { cache: "no-store" });
          if (!response.ok) throw new Error();
          const image = await response.blob();
          files.push(new File([image], item.name, { type: image.type }));
        }
        pasteAttachments(target.field, files, target.draft);
      } catch { announce("图片读取失败，请重新复制后粘贴"); }
      finally {
        pictureTarget = incoming = null;
        port.postMessage("import-done:" + batch.id);
      }
      return;
    }
    const toAssistant = incoming.assistant === true;
    if (toAssistant && (chatJob || draftAnswer || editor.open || document.querySelector("dialog[open]") || currentView === "detail")) {
      announce("已收到 Remote 文件，完成当前操作后将加入 AI 对话。");
      return;
    }
    const input = sources.open ? destination : null;
    if (!input && ((editor.open && chatTools.hidden) || document.querySelector("dialog[open]:not(#editor):not(#sync-dialog)") ||
        currentView === "detail" || entrySubmit.disabled)) {
      announce("已收到分享，完成当前编辑后将打开导入草稿。");
      return;
    }
    const batch = incoming;
    batch.reading = true;
    if (toAssistant) {
      switchView("assistant");
      chatFeedback.textContent = "正在添加 Remote 文件…";
    } else if (input) sourceHint.textContent = "正在读取分享的文件…";
    else {
      if (!editor.open) openChatImport();
      chatResult.textContent = "正在读取分享内容…";
      entrySubmit.disabled = true;
    }
    const received = [];
    const failed = [];
    try {
      for (const item of batch.files) {
        try {
          const response = await fetch("/" + item.path, { cache: "no-store" });
          if (!response.ok) throw new Error();
          const data = await response.blob();
          received.push(new File([data], item.name, { type: data.type }));
        } catch { failed.push(item.name); }
      }
      if (toAssistant) {
        if (failed.length || !received.length) chatFeedback.textContent = "文件读取失败，请从 Remote 重新分享。";
        else {
          const before = chatSources.length;
          attachmentHandlers.get(chatFiles)(received);
          if (!chatFeedback.textContent) chatFeedback.textContent = chatSources.length > before
            ? "文件已添加，输入问题后发送。" : "同名同大小的文件已在输入框中。";
        }
        return;
      }
      if (input) {
        if (batch.text && !received.length && input === textImport) {
          received.push(new File([batch.text], "聊天记录.txt", { type: "text/plain" }));
        }
        deliverSelectedFiles(input, received, failed);
        return;
      }
      if (!editor.open || chatTools.hidden) return;
      appendChatText(batch.text);
      if (received.length) attachmentHandlers.get(entryFile)(received);
      if (failed.length || batch.skipped || (!batch.text && !received.length)) {
        chatResult.textContent = "部分内容无法读取，请先保存到手机，再选择文件。" + failed.join("、");
      } else {
        chatResult.textContent = "分享内容已加入草稿，确认后保存日志。";
      }
    } finally {
      if (!input && !toAssistant) entrySubmit.disabled = false;
      incoming = null;
      port.postMessage("import-done:" + batch.id);
    }
  }
  window.resumePhoneImport = () => { if (incoming?.assistant) setTimeout(importSharedItems, 0); };
  document.addEventListener("close", () => setTimeout(importSharedItems, 0), true);
  let lastSnapshot;
  window.refreshPhoneWidget = () => {
    if (!port) return;
    const days = {};
    const date = new Date();
    for (let i = 0; i < 7; i++, date.setDate(date.getDate() + 1)) {
      const day = dateKey(date);
      const pending = tasks.filter(t => t.date === day && t.category === "task" && !t.completed)
        .sort((a, b) => (a.startTime || "25:00").localeCompare(b.startTime || "25:00"));
      const lines = pending.slice(0, 3).map(t =>
        (t.startTime || "○") + "  " + t.text.replace(/\s+/g, " ").slice(0, 24)).join("\n");
      days[day] = { count: pending.length, lines };
    }
    const snapshot = JSON.stringify(days);
    if (snapshot !== lastSnapshot) port.postMessage("widget:" + snapshot);
    lastSnapshot = snapshot;
  };
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) window.refreshPhoneWidget();
  });
  window.choosePhoneSpace = domain => {
    if (!port || transfer) return false;
    port.postMessage("space:" + domain);
    return true;
  };
  function saveStatus(message) {
    announce(message);
    if (syncDialog.open) migrationResult.textContent = message;
    if (fileViewerDialog.open) fileViewerStatus.textContent = message;
  }
  window.addEventListener("message", event => {
    if (event.data !== "shiguang-files" || event.ports.length !== 1 || event.source) return;
    port = event.ports[0];
    port.onmessage = async event => {
      if (event.data === "picture-clipboard-ready") {
        window.pastePhoneImage = field => {
          if (pictureTarget || incoming) return announce("正在添加文件，请稍后重试");
          pictureTarget = { field, draft: pasteTarget(field) };
          port.postMessage("paste-picture");
        };
        return;
      }
      if (event.data === "no-picture") {
        pictureTarget = null;
        return announce("剪贴板中没有可读取的图片");
      }
      if (event.data === "chat-import-ready") {
        window.openPhoneChat = key => port.postMessage("open-chat:" + key);
        window.schedulePhoneNotices = (snapshot, enable) => port.postMessage((enable ? "enable-notices:" : "notices:") + snapshot);
        window.phoneNoticeStatus = () => port.postMessage("notice-status");
        get("phone-permissions").hidden = false;
        get("notice-permission").onclick = () => port.postMessage("notice-settings");
        get("alarm-permission").onclick = () => port.postMessage("alarm-settings");
        window.phoneNoticeStatus();
        window.updateBriefNotices?.();
        return;
      }
      if (event.data.startsWith("notice-status:")) {
        const [, enabled, exact] = event.data.split(":");
        get("delivery-hint").textContent = (enabled === "true" ? "系统通知已开启。" : "请允许拾光发送系统通知。") +
          (exact === "true" ? "" : "系统可能延迟提醒，可开启准时提醒权限。");
        get("alarm-permission").hidden = exact === "true";
        return;
      }
      if (event.data.startsWith("shiguang.brief.")) {
        assistantBriefs.openNotice(event.data.split(".").pop());
        return;
      }
      if (event.data.startsWith("chat-unavailable:")) {
        const source = event.data.endsWith(":wx") ? "微信" : "QQ";
        if (sources.open) sourceHint.textContent = "未能打开" + source + "，请检查安装情况，或从手机选择文件。";
        else chatResult.textContent = "未能打开" + source + "，请检查安装情况，也可直接粘贴文字或选择文件。";
        return;
      }
      if (event.data.startsWith("incoming:")) {
        incoming = JSON.parse(event.data.slice(9));
        await importSharedItems();
        return;
      }
      if (event.data === "sharing-ready") {
        const sharePreview = async platform => {
          if (transfer) return saveStatus("有文件正在处理，请稍后再试。");
          transfer = { offset: 0, sharing: true };
          try {
            saveStatus("正在准备分享文件…");
            const name = fileViewerDownload.download;
            transfer.blob = await fetch(fileViewerDownload.href).then(response => response.blob());
            port.postMessage("share:" + platform + ":" + name);
          } catch (error) {
            transfer = null;
            saveStatus(error.message || "无法读取文件，请重试。");
          }
        };
        window.copyPhoneImage = () => sharePreview("picture");
        if (!get("phone-share-wx")) {
          for (const [platform, label] of [["wx", "发微信"], ["qq", "发 QQ"]]) {
            const button = document.createElement("button");
            button.id = "phone-share-" + platform;
            button.type = "button";
            button.className = "ai-link phone-share";
            button.textContent = label;
            button.onclick = () => sharePreview(platform);
            fileViewerDownload.before(button);
          }
        }
        return;
      }
      if (event.data === "dsh-ready") {
        window.openPhoneDsh = origin => {
          port.postMessage("dsh:" + origin);
          return true;
        };
        return;
      }
      if (event.data === "clients-ready") {
        get("dsh-open").removeAttribute("aria-haspopup");
        get("client-tools").hidden = false;
        get("codex-remote-open").hidden = false;
        for (const [client, id] of [["dsh", "dsh-open"], ["codex", "codex-remote-open"]]) {
          get(id).onclick = () => port.postMessage("sessions:" + client);
          for (const [action, mode] of [["remote", "sessions"], ["manage", "hosts"], ["tools", "client"]]) {
            get(client + "-" + action).onclick = () => {
              remoteTools.close();
              port.postMessage(mode + ":" + client);
            };
          }
        }
        return;
      }
      if (event.data.startsWith("update:")) {
        reportUpdate(event.data.slice(7));
        return;
      }
      if (event.data === "shiguang.todo" || event.data === "shiguang.journal") {
        if (document.querySelector("dialog[open]") || currentView === "detail") {
          return announce("请先完成当前编辑");
        }
        if (event.data === "shiguang.journal") openEntryEditor();
        else {
          todoPeriod = "day";
          switchView("todo");
          window.scrollTo(0, 0);
        }
        return;
      }
      if (!transfer) return;
      if (event.data === "next") {
        const { blob, offset } = transfer;
        if (offset >= blob.size) return port.postMessage("finish");
        try {
          const block = blob.slice(offset, offset + 192 * 1024);
          const bytes = new Uint8Array(await block.arrayBuffer());
          transfer.offset += bytes.length;
          port.postMessage(encodeBytes(bytes));
        } catch { port.postMessage("abort"); }
        return;
      }
      const status = { done: "文件已保存", cancel: "已取消保存", busy: "正在保存其他文件",
        shared: "请在分享窗口选择接收人并确认发送。",
        "copied-picture": "图片已复制",
        "no-wx": "微信无法接收此文件，请检查微信安装情况或选择保存。",
        "no-qq": "QQ 无法接收此文件，请检查 QQ 安装情况或选择保存。" };
      saveStatus(status[event.data] || (transfer.sharing ? "分享失败，请重试或先保存文件。" : "保存失败，请检查可用空间后重试。"));
      transfer = null;
    };
    lastSnapshot = null;
    window.refreshPhoneWidget();
    window.checkPhoneUpdate = () => port.postMessage("check-update");
    window.installPhoneUpdate = () => port.postMessage("install-update");
    checkForUpdates();
  });
  window.saveToPhone = async link => {
    if (transfer) return saveStatus("有文件正在处理，请稍后再试。");
    if (!port) return saveStatus("文件服务正在启动，请稍后重试。");
    transfer = { offset: 0 };
    try {
      const response = await fetch(link.href);
      if (!response.ok) throw new Error();
      transfer.blob = await response.blob();
      port.postMessage("save:" + (link.download || "拾光附件"));
    } catch {
      transfer = null;
      saveStatus("无法读取文件，请重试。");
    }
  };
  fileViewerDownload.addEventListener("click", event => {
    event.preventDefault();
    window.saveToPhone(fileViewerDownload);
  });
})();
