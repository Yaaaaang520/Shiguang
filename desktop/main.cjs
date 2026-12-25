'use strict';

const { app, BrowserWindow, Menu, Tray, Notification, dialog, ipcMain, net, screen, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const bundledSite = 'https://shiguang.localhost';
const share = bundledSite === 'https://shiguang.localhost';
const updater = require('./updates.cjs')(app.getPath('userData'), share, app.getVersion(),
  (url, options) => net.fetch(url, { ...options, bypassCustomProtocolHandlers: true }));
const spaceFile = path.join(app.getPath('userData'), 'cloud-domain.txt');
const validSpace = domain => typeof domain === 'string' && /^[a-z0-9][a-z0-9-]{1,54}-\d{5,20}\.tcloudbaseapp\.com$/.test(domain);
let site = bundledSite;
if (share && fs.existsSync(spaceFile)) {
  const domain = fs.readFileSync(spaceFile, 'utf8').trim();
  if (validSpace(domain)) site = 'https://' + domain;
}
const icon = path.join(__dirname, 'shiguang.ico');
const launch = { path: process.execPath, args: ['--tray'] };
let win, tray;
let quitting = false;
let busy = false;
let preparing = false;
let pendingUpdate;
let installing = false;
const remoteProcesses = new Map();
let remoteReminder;

// Only the bundled Flutter child receives the address of this per-launch inbox.
async function codexInbox() {
  const socket = require('node:dgram').createSocket('udp4');
  const marker = require('node:crypto').randomUUID();
  await new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(0, '127.0.0.1', resolve);
  });
  socket.on('message', packet => {
    if (packet.length > 2048) return;
    try {
      const [id, title] = JSON.parse(packet.toString());
      if (id === marker && typeof title === 'string') remoteReminder('codex', title);
    } catch { /* Ignore incomplete messages. */ }
  });
  socket.unref();
  return { port: String(socket.address().port), marker, close: () => socket.close() };
}

async function launchRemoteModule(name, port) {
  const programs = new Map([
    ['dsh', 'dsh-remote-win-x64.exe'],
    ['codex-host', 'codex-remote.exe'],
    ['codex-client', 'codex-remote-client-windows-x64/codex_remote_client.exe']
  ]);
  if (!programs.has(name)) return { error: '无法识别远程组件。' };
  const gateway = name === 'dsh';
  if (gateway) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return { error: '网关端口无效。' };
    const current = await require('./dsh-remote.cjs')(port, false, icon);
    if (!current.error) return { running: true };
  }
  // The bundled Codex host forwards a second launch to its tray window.
  const restoreHost = name === 'codex-host' && remoteProcesses.has(name);
  if (remoteProcesses.has(name) && !restoreHost) return { running: true };
  const folder = app.isPackaged ? path.join(process.resourcesPath, 'remotes')
    : path.join(__dirname, '../../remote-dist/windows');
  const program = path.join(folder, programs.get(name));
  if (!fs.existsSync(program)) return { error: '缺少内置组件，请覆盖安装当前版本的拾光。' };
  const args = name === 'codex-client' && ['sessions', 'local', 'remote', 'hosts'].includes(port)
    ? ['--' + port] : [];
  const inbox = name === 'codex-client' ? await codexInbox().catch(() => null) : null;
  const env = { ...process.env };
  if (gateway) env.PORT = String(port);
  if (inbox) {
    env.SHIGUANG_NOTICE_PORT = inbox.port;
    env.SHIGUANG_NOTICE_ID = inbox.marker;
  }
  const child = require('node:child_process').spawn(program, args, {
    cwd: path.dirname(program), stdio: 'ignore', windowsHide: false,
    env
  });
  if (inbox) child.once('close', inbox.close);
  if (!restoreHost) {
    remoteProcesses.set(name, child);
    child.once('close', () => remoteProcesses.delete(name));
  }
  return new Promise(resolve => {
    child.once('error', () => resolve({ error: '组件启动失败，请检查安装目录。' }));
    child.once('spawn', () => resolve({ started: true }));
  });
}

async function offerInstaller() {
  if (!pendingUpdate || busy || quitting || installing) return;
  const update = pendingUpdate;
  installing = true;
  try {
    await confirmInstaller(update);
  } finally { installing = false; }
}

async function confirmInstaller(update) {
  const answer = await dialog.showMessageBox(win, {
    type: 'question', title: '拾光 · 应用更新', message: '应用更新 ' + update.version + ' 已下载',
    detail: '更新会退出拾光并重新启动。可以稍后在「更新日志」中安装。',
    buttons: ['稍后', '更新并重启'], defaultId: 0, cancelId: 0
  });
  if (answer.response !== 1 || quitting) return;
  if (!await update.verify()) {
    pendingUpdate = null;
    win.webContents.send('desktop:download', 'offline');
    dialog.showErrorBox('暂时无法更新', '安装包校验失败，请重新检查更新。');
    return;
  }
  const ready = await win.webContents.executeJavaScript('window.canApplyUpdate?.() === true');
  if (remoteProcesses.has('codex-host') || remoteProcesses.has('codex-client')) {
    dialog.showErrorBox('暂时无法更新', '请退出 Codex Remote 主机和客户端，再安装更新。');
    return;
  }
  if (!ready || busy || quitting) {
    dialog.showErrorBox('暂时无法更新', '请先完成编辑、账号操作或正在运行的任务，再点安装更新。');
    return;
  }
  const storage = win.webContents.session;
  storage.flushStorageData();
  await storage.cookies.flushStore();
  app.once('will-quit', () => {
    const installer = require('node:child_process').spawn(update.installer, ['/S', '--updated', '--force-run'],
      { detached: true, stdio: 'ignore', windowsHide: true });
    installer.on('error', () => dialog.showErrorBox('应用更新失败', '请重新打开拾光并检查更新。'));
    installer.unref();
  });
  app.quit();
}

async function prepareInstaller() {
  if (!app.isPackaged || preparing) return;
  preparing = true;
  try {
    const update = await updater.prepareInstaller(bundledSite);
    if (quitting || win.isDestroyed()) return;
    pendingUpdate = update;
    if (update) win.webContents.send('desktop:download', 'installer:' + update.version);
  } catch {
    if (!quitting && !win.isDestroyed()) win.webContents.send('desktop:download', 'offline');
  }
  finally { preparing = false; }
}

function openWindow(view) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (view) win.webContents.send('desktop:open', view);
}

function startupEnabled() {
  return app.getLoginItemSettings(launch).openAtLogin;
}

function updateTray() {
  const status = busy ? '任务执行中' : '正在后台运行';
  tray.setToolTip('拾光分享版 · ' + status);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开拾光分享版', click: () => openWindow() },
    { label: 'AI 聊天', click: () => openWindow('chat') },
    { type: 'separator' },
    { label: '设置', click: () => openWindow('settings') },
    { label: '退出拾光', click: () => app.quit() }
  ]));
}

function serveDesktop() {
  const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
  const html = require('./page.cjs')(read('../index.html'), read('app.css'), read('panel.html'));
  const script = read('renderer.js');
  const assets = new Map(Object.entries(JSON.parse(read('vendor/manifest.json'))));

  // 顶层文档来自安装包或已验签的本机缓存，沿用已登记的 HTTPS 来源和原有账号。
  session.defaultSession.protocol.handle('https', async request => {
    const url = new URL(request.url);
    if (assets.has(request.url)) {
      const file = path.join(__dirname, 'vendor', assets.get(request.url));
      const assetTypes = { '.js': 'application/javascript', '.ttf': 'font/ttf', '.pfb': 'application/x-font-type1' };
      return new Response(fs.readFileSync(file), { headers: {
        'Content-Type': assetTypes[path.extname(file)] || 'application/octet-stream',
        'Access-Control-Allow-Origin': '*'
      } });
    }
    if (url.origin !== site) return net.fetch(request, { bypassCustomProtocolHandlers: true });
    if (request.method === 'GET' && url.pathname === '/') {
      return new Response(updater.load(html), { headers: {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' https://static.cloudbase.net https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
          "style-src 'self' 'unsafe-inline'",
          "font-src 'self' blob: data: https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/standard_fonts/",
          "img-src 'self' blob: data:", "frame-src 'self' blob:", "worker-src 'self' blob:",
          "connect-src 'self' https: wss: blob: data:", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"
        ].join('; ')
      } });
    }
    if (request.method === 'GET' && url.pathname === '/desktop.js') {
      return new Response(script, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
    }
    if (request.method === 'GET' && ['/desktop/list-swipe.js', '/panel-motion.js', '/calendar-days.js', '/course-reader.js', '/vendor/marked.js', '/chat-markdown.js',
        '/assistant-access.js', '/assistant-actions.js', '/assistant-briefs.js', '/attachment-tools.js', '/profile-drawer.js', '/preview-layout.js',
        '/assistant-memory.js', '/assistant-memory-actions.js', '/assistant-memory-trace.js', '/assistant-search.js',
        '/vendor/fflate.js', '/sync-schedule.js', '/mojian-picker.js'].includes(url.pathname) && !app.isPackaged) {
      return new Response(read('..' + url.pathname), { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
    }
    return new Response('', { status: 404 });
  });
}

async function start() {
  app.setAppUserModelId(share ? 'com.shiji.shiguang.share' : 'com.shiji.shiguang');
  Menu.setApplicationMenu(null);
  serveDesktop();
  win = new BrowserWindow({
    show: false, width: 1320, height: 890, minWidth: 860, minHeight: 640, icon,
    title: '拾光', backgroundColor: '#f8f7fc',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true,
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false }
  });
  tray = new Tray(icon);
  updateTray();
  tray.on('click', () => openWindow());
  const trusted = event => event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame;
  session.defaultSession.setPermissionRequestHandler((contents, permission, reply, details) => {
    if (contents !== win.webContents || contents.getURL() !== site + '/' || !details.isMainFrame) return reply(false);
    return reply(['clipboard-read', 'clipboard-sanitized-write', 'notifications',
      'fileSystem', 'local-network', 'local-network-access', 'loopback-network', 'fullscreen'].includes(permission));
  });
  let reminderTimer;
  const reminders = [];
  remoteReminder = (kind, title, focus) => {
    const label = kind === 'codex' ? 'Codex Remote' : 'DSH Remote';
    reminders.push([Date.now(), kind, title.trim().slice(0, 120) || label, label + ' · 任务已完成', focus]);
    showNextReminder();
  };
  let activePopup;
  function showNextReminder() {
    if (activePopup || !reminders.length || quitting) return;
    const [, kind, title, time, focus] = reminders.shift();
    const label = { task: '待办提醒', course: '课程提醒', dsh: 'DSH Remote', codex: 'Codex Remote' }[kind];
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const width = Math.min(440, workArea.width);
    const popup = new BrowserWindow({
      x: workArea.x + Math.floor((workArea.width - width) / 2), y: workArea.y + 12,
      width, height: 112, frame: false, show: false, skipTaskbar: true, alwaysOnTop: true,
      resizable: false, backgroundColor: '#ffffff',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
    });
    activePopup = popup;
    const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'"><style>
      body{margin:0;color:#272238;font:14px 'Microsoft YaHei',sans-serif}
      a{display:block;text-decoration:none;color:inherit;padding:16px 46px 16px 20px;height:80px;
        background:linear-gradient(45deg,#fff,#f2ecff);border-left:5px solid #8055dd}
      small{font-size:13px;color:#693abe}strong{display:block;font-size:17px;margin:7px 0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
      a.close{position:absolute;right:0;top:0;padding:6px 15px;background:none;font-size:22px;height:auto;border:0}
      </style><a href="https://reminder.invalid/open"><small>拾光 · ${label}</small>
      <strong>${escape(title)}</strong>${escape(time)}</a><a class="close" aria-label="关闭" href="https://reminder.invalid/close">×</a>`;
    popup.webContents.on('will-navigate', (event, url) => {
      event.preventDefault();
      if (url === 'https://reminder.invalid/open') {
        if (kind === 'dsh' || kind === 'codex') {
          if (!focus?.()) openWindow();
        } else openWindow('brief-' + kind);
      }
      popup.close();
    });
    const close = setTimeout(() => { if (!popup.isDestroyed()) popup.close(); }, 12000);
    popup.on('closed', () => {
      clearTimeout(close);
      activePopup = null;
      showNextReminder();
    });
    popup.once('ready-to-show', () => popup.showInactive());
    popup.loadURL('data:text/html;charset=UTF-8,' + encodeURIComponent(html)).catch(() => {
      if (!popup.isDestroyed()) popup.close();
    });
  }

  ipcMain.on('desktop:notices', (event, json) => {
    if (!trusted(event) || typeof json !== 'string') return;
    let items;
    try { items = JSON.parse(json); } catch { return; }
    const labels = { day: '查看今天的简报', week: '本周总结可以查看了', event: '你有即将开始的安排' };
    if (!Array.isArray(items) || !items.every(item => Array.isArray(item) && Number.isSafeInteger(item[0]) &&
        (Object.hasOwn(labels, item[1]) || (['task', 'course'].includes(item[1]) &&
          typeof item[2] === 'string' && typeof item[3] === 'string')))) return;
    clearTimeout(reminderTimer);
    let index = 0;
    function scheduleNext() {
      const now = Date.now();
      while (index < items.length && items[index][0] <= now) {
        const item = items[index++];
        const [at, type] = item;
        if (now - at >= 1800000) continue;
        if (type === 'task' || type === 'course') {
          reminders.push(item);
          showNextReminder();
        } else if (Notification.isSupported()) {
          const note = new Notification({ title: '拾光助手', body: labels[type], icon });
          note.on('click', () => openWindow('brief-' + type));
          note.show();
        }
      }
      if (index < items.length) reminderTimer = setTimeout(scheduleNext, Math.min(items[index][0] - now, 86400000));
    }
    scheduleNext();
  });
  ipcMain.handle('desktop:open-chat', async (event, platform) => {
    if (!trusted(event) || event.senderFrame.url !== site + '/') return false;
    const scheme = platform === 'wx' ? 'weixin' : platform === 'qq' ? 'tencent' : null;
    if (!scheme || !app.getApplicationNameForProtocol(scheme + '://')) return false;
    try {
      const application = await app.getApplicationInfoForProtocol(scheme + '://');
      let executable = application.path;
      // QQ NT registers a protocol helper under versions/<version>/resources/app.
      if (platform === 'qq' && /[\\/]versions[\\/][^\\/]+[\\/]resources[\\/]app[\\/]timwp\.exe$/i.test(executable)) {
        executable = path.resolve(path.dirname(executable), '../../../..', 'QQ.exe');
      }
      if (/^(QQ|Weixin|WeChat)\.exe$/i.test(path.basename(executable)) && fs.existsSync(executable)) {
        return !(await shell.openPath(executable));
      }
      await shell.openExternal(scheme + '://');
      return true;
    } catch { return false; }
  });
  ipcMain.handle('desktop:remote-module', (event, name, port) => {
    if (!trusted(event) || event.senderFrame.url !== site + '/' || quitting) {
      return { error: '请从拾光主窗口打开。' };
    }
    return launchRemoteModule(name, port);
  });
  ipcMain.handle('desktop:dsh-remote', (event, port, open) => {
    if (!trusted(event) || event.senderFrame.url !== site + '/') return { error: '请重新打开拾光。' };
    const mode = open === 'sessions' || open === 'pair' ? open : open === true;
    return require('./dsh-remote.cjs')(port, mode, icon, remoteReminder);
  });
  ipcMain.handle('desktop:space', (event, domain) => {
    if (!share || !trusted(event) || busy || (domain !== '' && !validSpace(domain))) return false;
    fs.writeFileSync(spaceFile, domain);
    site = domain ? 'https://' + domain : bundledSite;
    return win.loadURL(site + '/').then(() => true);
  });
  ipcMain.handle('desktop:settings', event => trusted(event) && {
    autoStart: startupEnabled(), version: updater.version()
  });
  ipcMain.handle('desktop:check-update', async event => {
    if (!trusted(event)) return 'offline';
    if (pendingUpdate) return 'installer:' + pendingUpdate.version;
    if (preparing) return 'downloading';
    const status = await updater.check(bundledSite);
    if (status.startsWith('downloading:')) prepareInstaller();
    return status;
  });
  ipcMain.handle('desktop:install-update', event => {
    if (trusted(event) && event.senderFrame.url === site + '/') return offerInstaller();
  });
  ipcMain.handle('desktop:startup', (event, enabled) => {
    if (!trusted(event)) return false;
    app.setLoginItemSettings({ ...launch, openAtLogin: enabled });
    return startupEnabled();
  });
  ipcMain.on('desktop:status', (event, state) => {
    if (!trusted(event)) return;
    busy = Boolean(state.busy);
    updateTray();
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== site + '/') event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url === 'about:blank' && /^sg-preview-[a-f0-9-]+$/.test(frameName)) {
      return { action: 'allow', overrideBrowserWindowOptions: {
        width: 900, height: 800, minWidth: 350, minHeight: 360, autoHideMenuBar: true, icon,
        webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, preload: '' }
      }};
    }
    if (!share && url === site + '/') shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', child => {
    child.webContents.on('will-navigate', event => event.preventDefault());
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });
  win.webContents.on('page-title-updated', (event, title) => {
    event.preventDefault();
    win.setTitle(title.replaceAll('拾记', '拾光分享版'));
  });
  win.on('close', event => {
    if (!quitting) { event.preventDefault(); win.hide(); }
  });
  win.on('session-end', () => { quitting = true; });
  win.webContents.on('render-process-gone', () => {
    if (!quitting) win.reload();
  });
  await win.loadURL(site + '/');
  if (!process.argv.includes('--tray')) openWindow();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => openWindow());
  app.on('before-quit', event => {
    if (quitting) return;
    if (busy && dialog.showMessageBoxSync({ type: 'question', message: '有任务正在执行，确定中断并退出拾光？',
      buttons: ['继续运行', '退出拾光'], cancelId: 0 }) !== 1) return event.preventDefault();
    quitting = true;
    remoteProcesses.get('dsh')?.kill();
    tray?.destroy();
  });
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox('拾光启动失败', error.message);
    app.quit();
  });
}
