'use strict';

const assert = require('node:assert/strict');
const { createHash, verify } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { version } = require('../package.json');

const folder = process.argv[2];
const read = name => readFileSync(path.join(folder, name));
const key = { key: readFileSync(path.join(__dirname, '../updates/public.der')), format: 'der', type: 'spki' };

function check(record, kind, platform, installer) {
  const parts = record.info.split(':');
  assert.deepEqual(parts.slice(0, 3), [kind, platform + '-share', version]);
  assert.equal(parts.length, 4);
  assert.match(parts[3], /^[0-9a-f]{64}$/);
  assert(verify('sha256', Buffer.from(record.info), key, Buffer.from(record.signature, 'base64')),
    'Invalid signature for ' + platform + ' ' + kind);
  const data = read(installer || 'sg-' + parts[3] + '.bin');
  assert.equal(createHash('sha256').update(data).digest('hex'), parts[3]);
  if (!installer) {
    const page = gunzipSync(data, { maxOutputLength: 4194304 }).toString('utf8');
    assert(page.includes('data-edition="share"') && page.includes('id="desktop-version">' + version + '<'));
  }
}

for (const [platform, installer] of [['win', 'Shiguang-Share-Windows-x64.exe'], ['android', 'Shiguang-Share-Android.apk']]) {
  const record = JSON.parse(read('sg-' + platform + '-share.json'));
  check(record, 'sg1', platform);
  check(record.native, 'sgpkg1', platform, installer);
}
assert.deepEqual(read('CloudBase-Setup.txt'), readFileSync(path.join(__dirname, '../sharing/自行配置云空间.txt')));
console.log('Both installers and both UI updates verified. Setup guide matches.');
