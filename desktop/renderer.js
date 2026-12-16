"use strict";

const desktopSettings = chatById("desktop-dialog");
const historyDialog = chatById("history-dialog");
const startupBox = chatById("desktop-startup");
const releaseList = chatById("release-list");
function desktopView(view) {
  if (document.querySelector("dialog[open]") && !desktopSettings.open && !historyDialog.open) return;
  desktopSettings.close();
  historyDialog.close();
  if (view?.startsWith("brief-")) {
    assistantBriefs.openNotice(view.slice(6));
  } else if (view === "settings") {
    settingsButton.click();
  } else if (view === "desktop") {
    desktopSettings.showModal();
  } else if (view === "history") {
    historyDialog.showModal();
    releaseList.scrollTop = 0;
  } else if (view === "data") {
    syncButton.click();
  } else {
    switchView("assistant");
  }
}

for (const [id, view] of Object.entries({
  "open-history": "history", "open-desktop": "desktop", "desktop-data": "data",
  "desktop-chat": "chat"
})) {
  chatById(id).addEventListener("click", () => desktopView(view));
}
window.shiguang.onOpen(desktopView);
const gatewaySettings = chatById("dsh-open").onclick;
chatById("desktop-dsh").onclick = () => {
  desktopSettings.close();
  gatewaySettings();
};
if (window.shiguang.remoteModule) {
  const hostsDialog = chatById("dsh-hosts");
  const hostList = chatById("dsh-host-list");
  const hostForm = chatById("dsh-host-form");
  const hostName = chatById("dsh-host-name");
  const hostUrl = chatById("dsh-host-url");
  const hostStatus = chatById("dsh-host-status");
  const cancelEdit = chatById("dsh-cancel-edit");
  const hostsKey = scope + "shiji:dsh-hosts";
  let editing = "";
  let connecting = false;

  function readGateways() {
    try {
      const { hosts, selected, lastRemote } = JSON.parse(localStorage.getItem(hostsKey)) || {};
      const valid = (Array.isArray(hosts) ? hosts : []).filter(host => typeof host?.url === "string" &&
        host.url === dshOrigin(host.url) && host.url && typeof host.name === "string");
      const saved = url => valid.some(host => host.url === url) ? url : "";
      return { hosts: valid, selected: saved(selected), lastRemote: saved(lastRemote || selected) };
    } catch {
      return { hosts: [], selected: "" };
    }
  }

  function saveGateways(data) {
    try {
      localStorage.setItem(hostsKey, JSON.stringify(data));
      return true;
    } catch {
      hostStatus.textContent = "无法保存主机，请检查本机存储空间。";
      return false;
    }
  }

  function editGateway(host) {
    editing = host?.url || "";
    hostName.value = host?.name || "";
    hostUrl.value = editing;
    cancelEdit.hidden = !editing;
    hostStatus.textContent = "";
    hostUrl.setCustomValidity("");
    if (host) hostName.focus();
  }
  cancelEdit.onclick = () => editGateway();
  hostUrl.oninput = () => hostUrl.setCustomValidity("");

  function renderGateways() {
    const { hosts, selected } = readGateways();
    hostList.replaceChildren();
    for (const host of hosts) {
      const row = createElement("div", "host-row");
      const connect = createElement("button", "host-connect");
      connect.append(createElement("strong", "", host.name || host.url));
      const active = selected === host.url;
      connect.setAttribute("aria-current", String(active));
      connect.append(createElement("small", "", (active ? "上次打开 · " : "") + (host.name ? host.url : "打开会话")));
      connect.onclick = () => openGateway(host.url);
      const edit = createElement("button", "ai-link", "编辑");
      edit.onclick = () => editGateway(host);
      const remove = createElement("button", "ai-link", "删除");
      remove.onclick = () => {
        if (connecting || !confirm("从列表删除「" + (host.name || host.url) + "」？")) return;
        const data = readGateways();
        data.hosts = data.hosts.filter(item => item.url !== host.url);
        if (data.selected === host.url) data.selected = "";
        if (data.lastRemote === host.url) data.lastRemote = "";
        if (saveGateways(data)) {
          if (editing === host.url) editGateway();
          renderGateways();
        }
      };
      row.append(connect, edit, remove);
      hostList.append(row);
    }
  }

  function manageGateways(message = "") {
    remoteTools.close();
    editGateway();
    renderGateways();
    hostStatus.textContent = message;
    if (!hostsDialog.open) hostsDialog.showModal();
  }

  async function openGateway(url) {
    if (connecting) return;
    connecting = true;
    const fromList = hostsDialog.open;
    hostStatus.textContent = "正在连接…";
    if (remoteTools.open) chatById("remote-feedback").textContent = "正在连接…";
    hostList.inert = hostForm.inert = true;
    try {
      const target = url || Number(localStorage.getItem(dshKey) || 8787);
      const result = await window.shiguang.dshRemote(target, "sessions");
      if (result.error) throw new Error(result.error);
      const data = readGateways();
      data.selected = url;
      if (url) data.lastRemote = url;
      if (!saveGateways(data)) {
        announce("已打开会话，当前主机选择未能保存。");
      }
      hostsDialog.close();
      remoteTools.close();
    } catch (error) {
      if (fromList && !hostsDialog.open) return;
      if (url) manageGateways(error.message || "连接失败，请核对网关地址。");
      else {
        remoteTools.close();
        gatewaySettings();
      }
    } finally {
      connecting = false;
      hostList.inert = hostForm.inert = false;
    }
  }

  hostForm.onsubmit = event => {
    event.preventDefault();
    if (connecting) return;
    const url = dshOrigin(hostUrl.value);
    if (!url || ["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
      hostUrl.setCustomValidity("请填写另一台电脑的局域网或 Tailscale 地址和端口。");
      hostUrl.reportValidity();
      return;
    }
    const data = readGateways();
    const existing = data.hosts.find(host => host.url === url);
    if (existing && url !== editing) {
      hostStatus.textContent = "该地址已保存，点击主机名称即可连接。";
      return;
    }
    const host = { url, name: hostName.value.trim() };
    if (editing) {
      data.hosts = data.hosts.map(item => item.url === editing ? host : item);
      if (data.selected === editing && editing !== url) data.selected = "";
      if (data.lastRemote === editing && editing !== url) data.lastRemote = "";
    } else data.hosts.push(host);
    if (!saveGateways(data)) return;
    editGateway();
    renderGateways();
    if (event.submitter?.value === "connect") openGateway(url);
    else hostStatus.textContent = "已保存，点击主机名称即可连接。";
  };

  chatById("dsh-open").onclick = () => openGateway(readGateways().selected);
  chatById("dsh-local").hidden = false;
  chatById("dsh-local").onclick = () => openGateway("");
  chatById("dsh-remote").onclick = () => {
    const { lastRemote } = readGateways();
    if (lastRemote) openGateway(lastRemote);
    else manageGateways();
  };
  chatById("dsh-manage").onclick = () => manageGateways();
  const codexRemote = chatById("codex-remote-dialog");
  const codexPair = chatById("codex-pair-open");
  codexPair.hidden = false;
  codexPair.onclick = () => {
    chatById("codex-tools").click();
    chatById("codex-host-start").focus();
  };
  for (const id of ["desktop-codex-remote", "codex-tools"]) {
    const button = chatById(id);
    button.hidden = false;
    button.onclick = () => {
      desktopSettings.close();
      remoteTools.close();
      codexRemote.showModal();
    };
  }
  for (const kind of ["host", "client"]) {
    const button = chatById("codex-" + kind + "-start");
    button.onclick = async () => {
      const message = chatById("codex-module-status");
      button.disabled = true;
      try {
        const response = await window.shiguang.remoteModule("codex-" + kind);
        message.textContent = response.error || (response.running ? "已运行，请查看任务栏或系统托盘。" :
          kind === "host" ? "主机启动中，请在主机窗口查看配对二维码。" : "正在打开 Codex Remote 客户端。");
      } catch { message.textContent = "无法启动 Codex Remote，请重新打开拾光。"; }
      finally { button.disabled = false; }
    };
  }
  chatById("client-tools").hidden = false;
  chatById("dsh-tools").onclick = () => {
    remoteTools.close();
    chatById("desktop-dsh").click();
  };
  chatById("codex-local").hidden = false;
  chatById("codex-remote-open").hidden = false;
  for (const [id, mode] of [["codex-remote-open", "sessions"], ["codex-local", "local"],
      ["codex-remote", "remote"], ["codex-manage", "hosts"]]) {
    const button = chatById(id);
    button.onclick = async () => {
      button.disabled = true;
      const feedback = chatById("remote-feedback");
      feedback.textContent = "";
      try {
        const result = await window.shiguang.remoteModule("codex-client", mode);
        if (result.error) throw new Error(result.error);
        if (result.running) throw new Error("Codex 客户端已运行。请在该窗口点击顶部主机名切换电脑。");
        remoteTools.close();
      } catch (error) {
        const message = error.message || "无法打开 Codex 会话。";
        if (remoteTools.open) feedback.textContent = message;
        else announce(message);
      } finally {
        button.disabled = false;
      }
    };
  }
  const startGateway = chatById("dsh-start");
  const pairGateway = chatById("dsh-pair");
  const pairShortcut = chatById("dsh-pair-open");
  pairShortcut.hidden = pairGateway.hidden = false;
  pairShortcut.onclick = () => {
    remoteTools.close();
    dshAddress.value = localStorage.getItem(dshKey) || "8787";
    dshDialog.showModal();
    pairGateway.click();
  };
  pairGateway.onclick = async () => {
    if (!dshAddress.reportValidity() || dshAddress.readOnly) return;
    pairGateway.disabled = dshAddress.readOnly = dshProbe.disabled = startGateway.disabled = true;
    const port = Number(dshAddress.value);
    dshStatus.textContent = "正在打开本机配对页…";
    chatById("dsh-addresses").textContent = "";
    try {
      const result = await window.shiguang.dshRemote(port, "pair");
      if (result.error) throw new Error(result.error);
      localStorage.setItem(dshKey, String(port));
      startGateway.hidden = true;
      dshStatus.dataset.error = "false";
      dshStatus.textContent = "配对页已打开，请在管理页查看二维码。";
      chatById("dsh-addresses").textContent = result.addresses.join("\n");
      chatById("dsh-guide").textContent = "在另一台设备上打开拾光，进入 DSH Remote 的主机管理，扫码或输入主机地址。";
    } catch (error) {
      startGateway.hidden = false;
      dshStatus.dataset.error = "true";
      dshStatus.textContent = error.message || "无法打开配对页。";
      chatById("dsh-guide").textContent = "请先打开 DeepSeek Harness，核对端口，或点击「启动内置网关」后再打开配对页。";
    } finally {
      pairGateway.disabled = dshAddress.readOnly = dshProbe.disabled = startGateway.disabled = false;
    }
  };
  startGateway.onclick = async () => {
    if (!dshAddress.reportValidity()) return;
    const port = Number(dshAddress.value);
    startGateway.disabled = dshAddress.readOnly = dshProbe.disabled = chatById("dsh-launch").disabled = true;
    dshStatus.textContent = "正在启动内置网关…";
    try {
      const result = await window.shiguang.remoteModule("dsh", port);
      if (result.error) throw new Error(result.error);
      for (let i = 0; i < 15; i++) {
        await new Promise(resolve => setTimeout(resolve, 400));
        const info = await window.shiguang.dshRemote(port, false);
        if (!info.error) break;
      }
    } catch (error) {
      dshStatus.textContent = error.message;
      return;
    } finally {
      startGateway.disabled = dshAddress.readOnly = dshProbe.disabled = chatById("dsh-launch").disabled = false;
    }
    await connectDsh(false);
  };
}
window.shiguang.settings().then(settings => {
  startupBox.checked = settings.autoStart;
  chatById("desktop-version").textContent = settings.version;
});

startupBox.addEventListener("change", async () => {
  const wanted = startupBox.checked;
  startupBox.disabled = true;
  try { startupBox.checked = await window.shiguang.autoStart(wanted); }
  catch { startupBox.checked = !wanted; }
  startupBox.disabled = false;
  chatById("desktop-startup-error").textContent = startupBox.checked === wanted ? "" : "Windows 未保存开机启动设置。";
});
chatById("history-order").addEventListener("click", event => {
  releaseList.replaceChildren(...Array.from(releaseList.children).reverse());
  const oldestFirst = releaseList.firstElementChild.textContent.includes("第一版");
  event.currentTarget.textContent = oldestFirst ? "最新版本在前" : "从第一版看起";
  releaseList.scrollTop = 0;
});

let lastBusy;
setInterval(() => {
  const busy = Boolean(chatJob);
  if (busy !== lastBusy) {
    lastBusy = busy;
    window.shiguang.report({ busy });
  }
}, 1000);
