'use strict';

const { createHash, verify } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const publicReleases = 'https://github.com/Yaaaaang520/shiguang-releases/releases';

function makeUpdater(dir, shared, baseVersion, request = fetch) {
  const target = shared ? 'win-share' : 'win-personal';
  const cache = path.join(dir, 'signed-ui-v1.json');
  const keyPath = fs.existsSync(path.join(__dirname, 'public.der')) ? path.join(__dirname, 'public.der')
    : path.join(__dirname, '../updates/public.der');
  const key = { key: fs.readFileSync(keyPath), format: 'der', type: 'spki' };
  const number = version => version.split('.').reduce((n, part) => n * 1000 + Number(part), 0);
  let installed = baseVersion;
  let checking;
  let pendingInstaller;
  let staging;
  function inspect(record, format = 'sg1') {
    const parts = record.info.split(':');
    const [api, platform, version, hash] = parts;
    if (parts.length !== 4 || api !== format || platform !== target ||
        !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version) || !/^[a-f0-9]{64}$/.test(hash) ||
        !verify('sha256', Buffer.from(record.info), key, Buffer.from(record.signature, 'base64'))) {
      throw new Error('Invalid update');
    }
    return { version, hash };
  }

  function decode(record) {
    const release = inspect(record);
    const payload = Buffer.from(record.data, 'base64');
    if (createHash('sha256').update(payload).digest('hex') !== release.hash) throw new Error('Invalid payload');
    const page = gunzipSync(payload, { maxOutputLength: 4194304 }).toString('utf8');
    if (!page.includes('id="history-dialog"') || !page.includes('id="journal-tab"')) throw new Error('Invalid page');
    return { ...release, page };
  }

  function load(fallback) {
    try {
      const release = decode(JSON.parse(fs.readFileSync(cache, 'utf8')));
      if (number(release.version) > number(baseVersion)) {
        installed = release.version;
        return release.page;
      }
    } catch { /* A missing or damaged update falls back to the installed release. */ }
    installed = baseVersion;
    return fallback;
  }

  function asset(site, name, version, signal = AbortSignal.timeout(18000), headers = {}) {
    const release = version ? 'download/v' + version : 'latest/download';
    const base = shared ? publicReleases + '/' + release : site;
    return request(base + '/' + name, {
      redirect: shared ? 'follow' : 'error', credentials: 'omit',
      headers, signal, cache: 'no-store'
    });
  }

  async function download(site, name, limit, version) {
    const response = await asset(site, name, version);
    if (!response.ok) throw new Error('Unavailable');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw new Error('Oversize');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async function matches(file, hash) {
    if (!fs.existsSync(file)) return false;
    const digest = createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) digest.update(chunk);
    return digest.digest('hex') === hash;
  }

  async function downloadInstaller(site, installer, version, hash) {
    const part = installer + '.part';
    const limit = 300 * 1024 * 1024;
    const existing = fs.statSync(part, { throwIfNoEntry: false })?.size || 0;
    if (existing && existing <= limit && await matches(part, hash)) {
      fs.renameSync(part, installer);
      return;
    }
    const resume = existing > 0 && existing < limit;
    const headers = resume ? { Range: 'bytes=' + existing + '-' } : {};
    const name = shared ? 'Shiguang-Share-Windows-x64.exe' : 'sg-' + hash + '.bin';
    const controller = new AbortController();
    const idle = setTimeout(() => controller.abort(), 90000);
    try {
      const response = await asset(site, name, version, controller.signal, headers);
      const append = response.status === 206;
      if (response.status === 416 || (append && (!resume ||
          !response.headers.get('content-range')?.startsWith('bytes ' + existing + '-')))) {
        fs.rmSync(part, { force: true });
        throw new Error('Unexpected installer range');
      }
      if (!append && response.status !== 200) throw new Error('Installer unavailable');
      // A server may ignore Range and return the whole file. Replace the partial in that case.
      let size = append ? existing : 0;
      await pipeline(response.body, async function* (source) {
        for await (const chunk of source) {
          idle.refresh();
          size += chunk.length;
          if (size > limit) throw new Error('Installer too large');
          yield chunk;
        }
      }, fs.createWriteStream(part, { flags: append ? 'a' : 'w' }), { signal: controller.signal });
      if (!await matches(part, hash)) {
        fs.rmSync(part, { force: true });
        throw new Error('Invalid installer');
      }
      fs.renameSync(part, installer);
    } finally {
      clearTimeout(idle);
    }
  }

  async function stageInstaller(site, record) {
    const { version, hash } = inspect(record, 'sgpkg1');
    if (number(version) <= number(baseVersion)) return null;
    const installer = path.join(dir, 'update-' + version + '.exe');
    if (!await matches(installer, hash)) await downloadInstaller(site, installer, version, hash);
    return { version, installer, verify: () => matches(installer, hash) };
  }

  function prepareInstaller(site) {
    if (!pendingInstaller || pendingInstaller.site !== site) return Promise.resolve(null);
    if (!staging) {
      staging = stageInstaller(site, pendingInstaller.record).finally(() => { staging = null; });
    }
    return staging;
  }

  async function check(site) {
    pendingInstaller = null;
    const header = await download(site, 'sg-' + target + '.json', 8192);
    const record = JSON.parse(header.toString('utf8'));
    const { version, hash } = inspect(record);
    if (record.native) {
      const native = inspect(record.native, 'sgpkg1');
      if (number(native.version) > number(baseVersion)) {
        pendingInstaller = { site, record: record.native };
        return 'downloading:' + native.version;
      }
      delete record.native;
    }
    if (number(version) <= number(installed)) return 'current';
    if (fs.existsSync(cache)) {
      try {
        const staged = decode(JSON.parse(fs.readFileSync(cache, 'utf8')));
        if (number(staged.version) >= number(version)) return staged.version;
      } catch { /* Restore a damaged cache from a verified release. */ }
    }
    const data = await download(site, 'sg-' + hash + '.bin', 2097152, version);
    record.data = data.toString('base64');
    decode(record);
    fs.writeFileSync(cache + '.part', JSON.stringify(record));
    fs.renameSync(cache + '.part', cache);
    return version;
  }

  return { load, prepareInstaller, version: () => installed, check(site) {
    if (!checking) checking = check(site).catch(() => 'offline').finally(() => { checking = null; });
    return checking;
  } };
}

module.exports = makeUpdater;
