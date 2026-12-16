'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');

const dir = path.join(__dirname, 'vendor');
fs.mkdirSync(dir, { recursive: true });
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const manifest = {};
const pdfAssets = path.join(dir, 'pdfjs');
const pdfArchive = path.join(dir, 'pdfjs.tgz');
if (!fs.existsSync(path.join(pdfAssets, 'LICENSE'))) {
  execFileSync('curl.exe', ['-fsSL', '--retry', '2', '--max-time', '90', '-o', pdfArchive,
    'https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-3.11.174.tgz'], { windowsHide: true });
  const hash = createHash('sha512').update(fs.readFileSync(pdfArchive)).digest('base64');
  if (hash !== 'TdTZPf1trZ8/UFu5Cx/GXB7GZM30LT+wWUNfsi6Bq8ePLnb+woNKtDymI2mxZYBpMbonNFqKmiz684DIfnd8dA==') {
    throw new Error('PDF 字库校验失败');
  }
  fs.mkdirSync(pdfAssets, { recursive: true });
  execFileSync('tar.exe', ['-xzf', pdfArchive, '-C', pdfAssets, '--strip-components', '1',
    'package/cmaps', 'package/standard_fonts', 'package/LICENSE'], { windowsHide: true });
  fs.unlinkSync(pdfArchive);
}
for (const folder of ['cmaps', 'standard_fonts']) {
  for (const name of fs.readdirSync(path.join(pdfAssets, folder))) {
    manifest['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/' + folder + '/' + name] = 'pdfjs/' + folder + '/' + name;
  }
}
const assets = [
  'https://static.cloudbase.net/cloudbase-js-sdk/3.11.3/cloudbase.full.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/mammoth@1.9.1/mammoth.browser.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];
for (const url of assets) {
  const name = path.basename(url);
  const dest = path.join(dir, name);
  if (!fs.existsSync(dest)) {
    execFileSync('curl.exe', ['--fail', '--silent', '--show-error', '--location', '--retry', '2',
      '--max-time', '45', '-o', dest + '.part', url], { windowsHide: true });
    fs.renameSync(dest + '.part', dest);
  }
  const hash = createHash('sha384').update(fs.readFileSync(dest)).digest('base64');
  const verified = name === 'pdf.worker.min.js'
    ? hash === 'SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2'
    : html.includes('sha384-' + hash);
  if (!verified) {
    throw new Error('文档组件校验失败 ' + name);
  }
  manifest[url] = name;
  console.log(name, 'OK');
}
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
