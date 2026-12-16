'use strict';

// The signed release includes the renderer so it works with the original native bridge.
module.exports = function renderDesktop(index, css, panel, renderer) {
  const script = renderer ? '<script>' + renderer + '</script>' : '<script src="/desktop.js"></script>';
  return index
    .replace('</head>', '<style>' + css + '</style></head>')
    .replace('账号与备份</button>', '账号与备份</button><button type="button" id="open-history">更新日志</button><button type="button" id="open-desktop">桌面设置</button>')
    .replace('        拾记\n', '        拾光\n')
    .replace('<div class="drop-message"', () => panel + '\n  <div class="drop-message"')
    .replace('</body>', () => script + '</body>');
};
