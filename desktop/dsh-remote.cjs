'use strict';

const { BrowserWindow } = require('electron');
const { networkInterfaces } = require('node:os');

/*
 * Public gateway check adapted from dsh-remote-plugin 0.9.3, public/network.js
 * https://github.com/Blank-not-black/dsh-Remote
 * MIT License
 * Copyright (c) 2026 Blank
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
async function probeGateway(origin) {
  const started = performance.now();
  const response = await fetch(origin + '/health?probe=live&t=' + Date.now(), {
    signal: AbortSignal.timeout(3500), cache: 'no-store', redirect: 'error'
  });
  if (!response.ok) throw new Error();
  const health = await response.json();
  if (health?.service !== 'dsh-remote') throw new Error();
  return {
    ready: health.ok === true && health.status === 'ready',
    version: String(health.version || '').slice(0, 32),
    latency: Math.round(performance.now() - started)
  };
}

function phoneAddresses(port) {
  const addresses = [];
  for (const item of Object.values(networkInterfaces()).flat()) {
    if (item.internal || item.family !== 'IPv4') continue;
    const [first, second] = item.address.split('.').map(Number);
    const tailscale = first === 100 && second >= 64 && second <= 127;
    if (tailscale || first === 10 || (first === 192 && second === 168) ||
        (first === 172 && second >= 16 && second <= 31)) {
      addresses.push((tailscale ? 'Tailscale' : '局域网') + '  ' + item.address + ':' + port);
    }
  }
  return addresses;
}

const consoles = new Map();
function gatewayOrigin(target) {
  if (Number.isInteger(target) && target >= 1024 && target <= 65535) return 'http://127.0.0.1:' + target;
  if (typeof target !== 'string') return null;
  let url;
  try { url = new URL(target); } catch { return null; }
  if (url.origin !== target || !['http:', 'https:'].includes(url.protocol) || url.port === '0') return null;
  const host = url.hostname;
  if (host.endsWith('.ts.net')) return url.origin;
  if (require('node:net').isIPv4(host) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(host)) {
    return url.origin;
  }
  return null;
}

async function showConsole(origin, icon, mode, notify) {
  const sessions = mode === 'sessions';
  const pairing = mode === 'pair';
  const url = origin + (pairing ? '/admin/' : sessions ? '/?layout=mobile&shiguang=sessions' : '/desktop/desktop.html');
  const existing = consoles.get(url);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return;
  }
  // The upstream client owns pairing and storage in its own browser partition.
  const view = new BrowserWindow({
    icon, width: sessions ? 640 : 1220, height: 860, minWidth: 400, minHeight: 540, show: false,
    title: pairing ? '拾光 · DSH 电脑配对' : '拾光 · DSH Remote',
    webPreferences: { partition: 'persist:dsh-remote', sandbox: true, contextIsolation: true,
      preload: pairing ? undefined : require('node:path').join(__dirname, 'dsh-notice.cjs'),
      nodeIntegration: false, webviewTag: false }
  });
  consoles.set(url, view);
  view.on('closed', () => consoles.delete(url));
  const contents = view.webContents;
  const restrict = (event, url) => {
    if (!url.startsWith(origin + '/')) event.preventDefault();
  };
  contents.on('will-navigate', restrict);
  contents.on('will-redirect', restrict);
  contents.setWindowOpenHandler(({ url }) => {
    if (origin.startsWith('http://127.0.0.1:') && url === origin + '/admin/') {
      showConsole(origin, icon, 'pair').catch(() => {});
    }
    return { action: 'deny' };
  });
  contents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  if (notify && !pairing) {
    contents.ipc.on('dsh:completed', (event, title) => {
      if (event.senderFrame !== contents.mainFrame || contents.getURL() !== url || typeof title !== 'string') return;
      notify('dsh', title, () => {
        if (view.isDestroyed()) return false;
        if (view.isMinimized()) view.restore();
        view.show();
        view.focus();
        return true;
      });
    });
  }
  try {
    if (!pairing) {
      const files = sessions ? ['list-swipe.js', 'dsh-sessions.js'] : ['dsh-sessions.js'];
      const script = files.map(name =>
        require('node:fs').readFileSync(require('node:path').join(__dirname, name), 'utf8')
      ).join('\n');
      contents.on('dom-ready', () => {
        if (contents.getURL() === url) contents.executeJavaScript(script).catch(() => {});
      });
    }
    await view.loadURL(url);
    if (view.isDestroyed() || new URL(contents.getURL()).origin !== origin) throw new Error();
    if (!view.isDestroyed()) view.show();
  } catch (error) {
    if (!view.isDestroyed()) view.destroy();
    throw error;
  }
}

module.exports = async function dshRemote(target, open, icon, notify) {
  const origin = gatewayOrigin(target);
  if (!origin) return { error: '请输入有效的本机端口或局域网、Tailscale 网关地址。' };
  const local = typeof target === 'number';
  if (open === 'pair' && !local) return { error: '请在运行 DSH 的电脑上打开配对页。' };
  try {
    const info = await probeGateway(origin);
    if (open) await showConsole(origin, icon, open, notify);
    return { ...info, addresses: local ? phoneAddresses(target) : [] };
  } catch {
    return { error: local ? '无法连接本机网关。请确认 Harness 已启动、DSH Remote 插件已启用，并核对端口。'
      : '无法连接这台电脑。请检查主机的 DSH 网关、地址和网络。' };
  }
};
