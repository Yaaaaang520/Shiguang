# 第三方组件与许可

拾光分享版的原创代码采用 [GPL-3.0-only](LICENSE)。第三方作品保留各自的版权与许可。可在 [LICENSES](LICENSES/) 查阅随源码提供的许可文本。下表对应拾光 1.9.8。

日历中的二十四节气和农历节日日期依据[香港天文台公历与农历日期对照表](https://www.hko.gov.hk/tc/gts/time/conversion.htm)整理。中国大陆的放假和补班日期取自国务院办公厅 2024–2027 年各年度通知，链接见 [calendar-days.js](calendar-days.js)。后续年份的放假调休以正式公布的安排为准。

## 远程客户端与服务端

| 上游 | 许可与作者 | 拾光中的使用和改动 |
| --- | --- | --- |
| [DSH Remote v0.9.3](https://github.com/Blank-not-black/dsh-Remote/tree/v0.9.3) | [MIT](LICENSES/dsh-remote-MIT.txt) © 2026 Blank | Windows 调用独立服务端，适配会话列表。Android 合入客户端，在构建副本上接入文件分享、会话手势并转换皮肤图片。 |
| [Codex Remote v1.0.2](https://github.com/lunix1024/codex-remote/tree/v1.0.2) | [MIT](LICENSES/codex-remote-MIT.txt) © 2026 lunix1024 | Windows 调用独立服务端。两端使用 Flutter 客户端，重新编译界面，适配导航和会话操作。Android 加入文件分享。 |

上游源码与发布文件的版本、下载地址和校验值见 [remote_deps.py](android/remote_deps.py)。Flutter 补丁和新界面位于 [android/remote](android/remote/)，Android 构建时的改动见 [remote_build.py](android/remote_build.py)。上游程序的 MIT 声明随安装包构建。用户自行安装的命令行工具和接入的模型服务各有使用条款。

自 1.9.5 起，DSH Remote 接入 Windows 和 Android 任务完成提醒。Codex Remote 的 Flutter 界面及原生窗口增加任务完成提醒、剪贴板图片和文件拖放。Windows 窗口使用上游 1.0.2 的源码和 Windows Imaging Component 重新编译，沿用原版 Flutter 运行时与插件。Android 在构建副本应用输入法图片和拖放补丁。变更及构建文件见 [远程客户端补丁目录](android/remote/)。

## Android 远程界面与扫码

DSH Remote 0.9.3 的 APK 提供以下两个本地浏览器运行库。拾光在 `assets/public/vendor/` 保留原发行文件与声明。两项组件也随 v1.8.10 的 DSH 界面提供。

| 组件及上游 | 用途与许可 |
| --- | --- |
| [GSAP 3.15.0](https://github.com/greensock/GSAP/tree/3.15.0) | 界面过渡动画，适用 [GSAP 标准许可](https://gsap.com/standard-license/)。保留 [上游 NOTICE](LICENSES/GSAP-NOTICE.md)。该许可对与 Webflow 竞争的可视化动画制作工具设有限制。 |
| [Morphicons 1.7.0](https://github.com/guillermolg00/morphicons) | Web Component 图标动画，入口为 `element.js`，© 2026 Guillermo，[MIT](LICENSES/morphicons-MIT.txt)。 |

Codex Remote 使用 mobile_scanner 和 Google ML Kit Barcode Scanning 17.3.0 读取配对二维码。扫码输入及识别结果在设备上处理。SDK 可能联系 Google 获取更新，并发送设备、应用、使用和性能指标。分发 Android 应用时需遵守 [ML Kit 条款](https://developers.google.com/ml-kit/terms) 并按适用要求披露[数据处理情况](https://developers.google.com/ml-kit/android-data-disclosure)。

## 网页与文档处理

以下组件随源码和离线应用分发。

- [Marked 18.4.4](https://registry.npmjs.org/marked/-/marked-18.4.4.tgz) 用于 AI 消息排版，正文渲染和链接处理见 [chat-markdown.js](chat-markdown.js)。[本地副本](vendor/marked.js) 保留了许可头，[许可全文](LICENSES/marked-LICENSE.txt) 包含 MIT 和 Markdown 原始声明。
- [fflate 0.8.4](https://registry.npmjs.org/fflate/-/fflate-0.8.4.tgz) 用于读取用户选定的墨笺笔记 ZIP。[UMD 副本](vendor/fflate.js) 采用原版 umd/index.js，保留 [MIT 许可](LICENSES/fflate-MIT.txt)。
- 面板动画和同步调度由本项目实现，交互参考 Vaul、MUI SwipeableDrawer，调度参考 SWR 和 Firebase JS SDK。未打包这些框架。

浏览器按需加载组件，原生构建使用 [vendor.cjs](desktop/vendor.cjs) 下载并校验本地副本。

| 组件 | 版本 | 许可 |
| --- | --- | --- |
| [CloudBase JS SDK](https://www.npmjs.com/package/@cloudbase/js-sdk/v/3.11.3) | 3.11.3 | [Apache-2.0](LICENSES/js-sdk-LICENSE.txt) |
| [SheetJS xlsx](https://www.npmjs.com/package/xlsx/v/0.18.5) | 0.18.5 | [Apache-2.0](LICENSES/xlsx-LICENSE.txt) |
| [Mammoth](https://www.npmjs.com/package/mammoth/v/1.9.1) | 1.9.1 | [BSD-2-Clause](LICENSES/mammoth-LICENSE.txt) |
| [PDF.js](https://github.com/mozilla/pdf.js/tree/v3.11.174) | 3.11.174 | [Apache-2.0](LICENSES/pdfjs-dist-LICENSE.txt) |

PDF.js 的资源另有声明，见 [CMaps](LICENSES/pdfjs-cmaps.txt)、[Foxit](LICENSES/pdfjs-Foxit.txt) 和 [Liberation](LICENSES/pdfjs-Liberation.txt)。

## 运行时与构建工具

- Windows 使用 [Electron 45.7.0](https://github.com/electron/electron/tree/v45.7.0)（[MIT](LICENSES/Electron.txt)）和 [electron-builder 26.18.0](https://github.com/electron-userland/electron-builder)（MIT）。Chromium 等组件的许可见运行时附带的 `LICENSES.chromium.html`。开发依赖明细见 [package-lock.json](package-lock.json)。
- Codex Remote 客户端使用 [Flutter 3.47.0](https://github.com/flutter/flutter/tree/3.47.0)（[BSD-3-Clause](LICENSES/Flutter.txt)）。Dart 依赖版本取自上游 [pubspec.lock](https://github.com/lunix1024/codex-remote/blob/v1.0.2/APP/pubspec.lock)，Flutter 资源包含 `NOTICES.Z`。插件声明见 [flutter_secure_storage](LICENSES/flutter_secure_storage.txt)、[jni](LICENSES/jni.txt)、[jni_flutter](LICENSES/jni_flutter.txt)、[mobile_scanner](LICENSES/mobile_scanner.txt)、[shared_preferences_android](LICENSES/shared_preferences_android.txt)、[url_launcher_android](LICENSES/url_launcher_android.txt)。
- DSH Remote 的 Capacitor 版本由上游 [package-lock.json](https://github.com/Blank-not-black/dsh-Remote/blob/v0.9.3/package-lock.json) 固定。MIT 声明见 [Android](LICENSES/cap-android.txt)、[App](LICENSES/cap-app.txt)、[Camera](LICENSES/cap-camera.txt)、[Local Notifications](LICENSES/cap-local-notifications.txt)。
- Android 构建还会从 Maven 仓库获取 AndroidX、Cordova、Tink、Kotlin、Material、Ionic 摄像头库及扫码组件等。版本和来源见 [remote.gradle](android/remote.gradle)。Google ML Kit Barcode Scanning 17.3.0 受 [ML Kit 条款](https://developers.google.com/ml-kit/terms) 约束。分发包含这些组件的 APK 前，请按实际依赖和用途核对各自的许可及分发条件。

重新分发时请随附适用的版权、许可和修改声明，并按 GPLv3 要求提供相应源码。构建过程中从上游下载的文件还可能带有组件自己的声明，应一并保留。
