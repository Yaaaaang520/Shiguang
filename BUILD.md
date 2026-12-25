# 从源码构建拾光分享版

## 获取 2.0.0

```sh
git clone --branch v2.0.0 https://github.com/Yaaaaang520/Shiguang.git
cd Shiguang
```

网页使用 Python 3.11 或更高版本即可生成。以下命令在 Windows PowerShell 中运行。原生构建脚本使用 Windows 路径、可执行文件和签名工具。

## Web

```powershell
python -X utf8 editions.py web
python -m http.server 8000 --bind 127.0.0.1 --directory output/web
```

访问 [http://127.0.0.1:8000/](http://127.0.0.1:8000/)。发布静态网页时部署整个 `output/web` 目录，并提供相应源码链接。HTTPS 或本机安全上下文可使用 Web Crypto。普通本机地址默认使用本机存储，部署在 CloudBase 默认 HTTPS 域名时页面从域名识别环境。

如需独立的数据库初始化模板，运行 `python -X utf8 editions.py sql`。输出位于 `output/云空间初始化模板.sql`，请按[配置说明](sharing/自行配置云空间.txt)填写用户 ID，再在专用环境执行。

## Windows x64

安装 Git、Python 3.11+、Node.js 22.12+ 和 npm。命令行应能找到 `python`、`node.exe`、`curl.exe` 和 `tar.exe`。安装 Visual Studio 2022 或其 Build Tools，勾选「使用 C++ 的桌面开发」、MSVC v143、Windows SDK 和适用于 Windows 的 C++ CMake 工具。确保终端可运行 `cmake`。首次构建需要访问 npm、GitHub、Flutter 和 pub.dev 等下载源。

```powershell
python -m pip install Pillow==13.0.0
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run dist
```

脚本会显式安装 Electron 45.7.0，校验网页依赖，准备 DSH Remote 与 Codex Remote，用 CMake 重新编译支持拖放和剪贴板的 Codex Remote Windows 窗口程序，再用 electron-builder 26.18.0 生成安装程序。产物在 `output/win-share`，可直接运行 `win-unpacked` 下的程序。开发时可用 `npm.cmd start`。

如果 Electron 的 GitHub 下载超时，可在当前 PowerShell 窗口指定镜像再构建。安装器会使用 npm 包自带的校验值。

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
npm.cmd run dist
```

镜像设置只影响 Electron。其余上游组件的下载地址及摘要见 [remote_deps.py](android/remote_deps.py)。网络受限时，可预先将其中 `releases` 表列出的对应上游文件按原名放在 `tmp/remote-dist` 下，构建会复核 SHA-256。

## Android ARM64

在 Windows 上准备 Git、Python 3.11+、Node.js、JDK 21、Android SDK Platform 36 和 Build Tools 36.0.0。在当前 PowerShell 会话设置 JDK 与 SDK 安装目录，下列路径为示例。

```powershell
$env:JAVA_HOME = 'C:\Dev\jdk-21'
$env:ANDROID_HOME = 'C:\Dev\Android\Sdk'
python -m pip install Pillow==13.0.0
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 -ShareOnly
```

脚本下载 Gradle 8.14.3、Flutter 3.47.0 和固定版本的上游项目。相关缓存位于 `%LOCALAPPDATA%\ShiguangBuild\modules`。Gradle 还会从 Google Maven、Maven Central 和 Flutter 下载依赖。首次运行需要为 Android SDK 接受相应许可。构建完成后检查 `output/android` 下的 APK 和签名验证输出。

- 应用 ID 为 `com.shiji.shiguang.share`，2.0.0 对应 versionCode 49，最低 API 26。
- 首次构建在 `%LOCALAPPDATA%\ShiguangBuild\share-local-signing` 生成本地签名材料。签名密码通过 Windows DPAPI 保存在当前账户下。请妥善保存密钥和恢复所需的信息。
- Android 覆盖安装要求签名一致。自行构建的 APK 与已发布的分享版使用不同签名。切换前导出备份，建议用独立测试设备验证。
- 两端默认检查现有分享版的签名更新。`updates/public.der` 是验证公钥。维护独立发行版时请自行配置应用 ID、更新源和验证公钥，避免官方更新覆盖自己的改动。

## 验证

在项目根目录运行 `python -X utf8 scripts/check_release.py` 可检查版本、Web 和 SQL 生成结果，以及源码和分发文档链接。每次推送或提交 Pull Request 时 GitHub Actions 会执行这项检查。

要核对已下载的完整发布文件，请先按 Windows 步骤安装 npm 开发依赖，并准备能读取 NSIS 的 7-Zip。将分发页的七个附件保存在同一目录，运行以下命令。它会验证两份清单的四个签名、文件摘要、配置指引，解包两端安装包并比对许可文件和验证公钥。

```powershell
python -X utf8 scripts/check_release.py --assets .\downloads --seven-zip 'C:\Program Files\7-Zip\7z.exe'
```

### 2.0.0 发布记录

在独立分享版工作树构建，对应 [5bf059e](https://github.com/Yaaaaang520/Shiguang/commit/5bf059e)。使用原 npm 锁文件和 Android SDK 36。发布 APK 使用正式证书签署同一份 Gradle 输出。请用匹配标签核对应用包和组件许可。Web、Windows 和安卓页面在 Edge 隔离环境验证了墨笺导出文件的选择和异常处理、日历完成标记、设置、AI 对话和文件预览。安卓使用触摸模拟，未做真机覆盖安装。

### 1.9.8 发布记录

从 [81fd141](https://github.com/Yaaaaang520/Shiguang/commit/81fd141) 的独立源码归档构建，使用 Windows x64、Python 3.12.14、Node.js 26.15.0 和 Android SDK 36。依赖锁文件中的组件版本保持不变。正式 APK 由同一份 Gradle 产物签名，应用标识和证书与 1.9.5 一致。更新页面分别来自 APK 的 `assets/index.html` 和 Windows 的 `desktop/page.cjs` 与对应资源。

已核验两端安装包、签名更新清单、许可文件与更新公钥。Web 和两端签名页面在隔离浏览器中通过待办筛选、删除确认、取消、恢复、记录变更保护及窄屏布局测试。安卓触摸使用模拟环境。真机覆盖升级及真实云空间的跨设备删除与恢复仍待验证。

### 1.9.5 发布记录

本版从提交 [c8bd33a](https://github.com/Yaaaaang520/Shiguang/commit/c8bd33a) 的独立检出构建。后续提交更新了发布说明和构建文档。使用 Windows x64、Python 3.12.10、Pillow 13.0.0、Node.js 26.15.0、npm 11.21.3、JDK 21、Android SDK 36 和 Build Tools 36.0.0。构建复用了经摘要核验的 Remote 下载缓存。依赖版本及来源见[第三方声明](THIRD_PARTY_NOTICES.md)和锁文件。

正式 APK 从同一份 Gradle 输出用发布证书签名。更新页面从 APK 的 `assets/index.html` 和 Windows 的 `desktop/page.cjs` 及对应界面资源生成。发布签名在维护环境执行。安装包摘要见 [README](README.md)。

已验证最终 EXE 的 `resources/app.asar` 和 APK 的 `assets/` 都包含项目许可、集中声明和 23 份组件文件。Web、Android 签名页面的 390 像素窄屏模拟和 Windows 实际应用通过了 AI 聊天焦点与草稿测试。Web 和 Android 模拟还验证了文字加粗、图片粘贴、子标签展开、回收站恢复与到期清理、历史对话改名和删除。用模拟云存储验证了附件的分页备份、重复核验和切换账号时停止备份。Android 真机输入与拖放、覆盖升级、真实云同步、在线 AI 及 Remote 配对、发送和通知仍待实测。

### 手动检查

1. 用新浏览器配置打开网页，确认进入本机空间。添加纯标题日志，编辑正文，刷新后用关键词查找。添加附件，检查正文和附件能分别打开。
2. 建立多级标签。长按拖动、删除父标签、选择删除整组，再测试上移后同名的情况。刷新后核对日志和附件。
3. 打开待办，新增带时间段的任务，切换课表、AI 聊天和日志。用窄屏检查操作区和滚动。
4. 在独立测试配置中启动 Windows 应用，进入「设置 → 账号与备份 → 配置自己的云空间」，检查域名识别和模板生成。安卓可用 SDK 的 `apksigner verify --verbose` 检查 APK 签名，用 `aapt2 dump badging` 核对包名和版本。

源码构建包含对外发布所需的许可文件和独立签名设置。已发布的安装包及其摘要见 [README](README.md)。
