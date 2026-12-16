"use strict";
(() => {
  if (!desktopApp && !androidApp) return;
  const get = id => document.getElementById(id);
  const dialog = get("space-dialog");
  const domain = get("space-domain");
  const hint = get("space-hint");
  const status = get("space-status");
  const owner = get("space-owner");
  const sql = get("space-sql");
  const sqlTemplate = __INIT_SQL__;
  const domainPattern = /^([a-z0-9][a-z0-9-]{1,54})-\d{5,20}\.tcloudbaseapp\.com$/;
  const inputHost = () => domain.value.trim().toLowerCase().replace(/^https:\/\//, "").replace(/\/$/, "");
  get("space-summary").textContent = cloudEnv ? "分享版 · " + cloudEnv : "分享版 · 当前使用本机空间";
  get("space-open").textContent = cloudEnv ? "管理我的云空间" : "配置自己的云空间";
  get("space-reset").hidden = !cloudEnv;
  get("space-open").addEventListener("click", () => {
    domain.value = cloudEnv ? location.hostname : "";
    get("space-form").hidden = Boolean(account);
    status.textContent = account ? "切换空间前，请先完成同步并退出登录。" : "";
    hint.textContent = "切换后会重新打开应用。各空间分别保存数据，迁移记录请先导出备份。";
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  domain.addEventListener("input", () => {
    status.textContent = "";
    const match = inputHost().match(domainPattern);
    hint.textContent = match ? "环境 ID · " + match[1] : "请粘贴原始默认域名，可带 https://，无需路径。";
  });
  owner.addEventListener("input", () => {
    sql.value = "";
    sql.hidden = true;
    get("copy-feedback").textContent = "";
  });
  get("space-copy").addEventListener("click", async () => {
    const uid = owner.value.trim();
    const feedback = get("copy-feedback");
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{3,127}$/.test(uid)) {
      feedback.textContent = "请核对用户管理中的用户 ID。";
      return owner.focus();
    }
    sql.value = sqlTemplate.replaceAll("__OWNER_UID__", uid);
    try {
      await navigator.clipboard.writeText(sql.value);
      feedback.textContent = "已复制，请粘贴至所选环境的 SQL 编辑器执行。";
    } catch {
      sql.hidden = false;
      sql.select();
      feedback.textContent = "请全选并复制下方脚本。";
    }
  });

  async function switchSpace(host) {
    if (account || chatJob || syncing || draftAnswer) {
      status.textContent = "请先完成当前任务并退出云账号。";
      return;
    }
    if (host === location.hostname) return dialog.close();
    const target = host ? "云环境 " + host : "本机空间";
    if (!confirm("将重新打开拾光并切换到" + target + "。当前空间的记录会留在原处。继续吗？")) return;
    try {
      const ok = androidApp ? window.choosePhoneSpace(host) : await window.shiguang.chooseSpace(host);
      if (!ok) throw new Error();
    } catch {
      status.textContent = "请等待文件保存或当前任务完成后重试。";
    }
  }
  get("space-form").addEventListener("submit", event => {
    event.preventDefault();
    const host = inputHost();
    if (!domainPattern.test(host)) {
      status.textContent = "请输入完整的 CloudBase 默认域名，例如 example-1234567890.tcloudbaseapp.com。";
      return;
    }
    switchSpace(host);
  });
  get("space-reset").addEventListener("click", () => switchSpace(""));
})();
