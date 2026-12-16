# 从源码构建拾光分享版

## 获取 1.8.10

```sh
git clone --branch v1.8.10 https://github.com/Yaaaaang520/Shiguang.git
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

安装 Git、Python 3.11+、Node.js 22.12+ 和 npm。命令行应能找到 `python`、`node.exe`、`curl.exe` 和 `tar.exe`。首次构建需要访问 npm、GitHub、Flutter 和 pub.dev 等下载源。

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run dist
```

脚本会显式安装 Electron 45.7.0，校验网页依赖，准备 DSH Remote 与 Codex Remote，并用 electron-builder 26.18.0 生成安装程序。产物在 `output/win-share`，可直接运行 `win-unpacked` 下的程序。开发时可用 `npm.cmd start`。

如果 Electron 的 GitHub 下载超时，可在当前 PowerShell 窗口指定镜像再构建。安装器会使用 npm 包自带的校验值。

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
npm.cmd run dist
```

镜像设置只影响 Electron。其余上游组件的下载地址及摘要见 [remote_deps.py](android/remote_deps.py)。网络受限时，可预先将其中 `releases` 表列出的对应上游文件按原名放在 `tmp/remote-dist` 下，构建会复核 SHA-256。

## Android ARM64

在 Windows 上准备上述基础工具、JDK 21、Android SDK Platform 36 和 Build Tools 36.0.0。在当前 PowerShell 会话设置 JDK 与 SDK 安装目录，下列路径为示例。

```powershell
$env:JAVA_HOME = 'C:\Dev\jdk-21'
$env:ANDROID_HOME = 'C:\Dev\Android\Sdk'
python -m pip install Pillow
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\android\build.ps1 -ShareOnly
```

脚本下载 Gradle 8.14.3、Flutter 3.47.0 和固定版本的上游项目。相关缓存位于 `%LOCALAPPDATA%\ShiguangBuild\modules`。Gradle 还会从 Google Maven、Maven Central 和 Flutter 下载依赖。首次运行需要为 Android SDK 接受相应许可。构建完成后检查 `output/android` 下的 APK 和签名验证输出。

- 应用 ID 为 `com.shiji.shiguang.share`，1.8.10 对应 versionCode 28，最低 API 26。
- 首次构建在 `%LOCALAPPDATA%\ShiguangBuild\share-local-signing` 生成本地签名材料。签名密码通过 Windows DPAPI 保存在当前账户下。请妥善保存密钥和恢复所需的信息。
- Android 覆盖安装要求签名一致。自行构建的 APK 与已发布的分享版使用不同签名。切换前导出备份，建议用独立测试设备验证。
- 两端默认检查现有分享版的签名更新。`updates/public.der` 是验证公钥。维护独立发行版时请自行配置应用 ID、更新源和验证公钥，避免官方更新覆盖自己的改动。

## 验证

1. 用新浏览器配置打开网页，确认进入本机空间。添加纯标题日志，编辑正文，刷新后用关键词查找。添加附件，检查正文和附件能分别打开。
2. 建立多级标签。长按拖动、删除父标签、选择删除整组，再测试上移后同名的情况。刷新后核对日志和附件。
3. 打开待办，新增带时间段的任务，切换课表、AI 聊天和日志。用窄屏检查操作区和滚动。
4. 在独立测试配置中启动 Windows 应用，进入「设置 → 账号与备份 → 配置自己的云空间」，检查域名识别和模板生成。安卓可用 SDK 的 `apksigner verify --verbose` 检查 APK 签名，用 `aapt2 dump badging` 核对包名和版本。

源码构建包含对外发布所需的许可文件和独立签名设置。已发布的安装包及其摘要见 [README](README.md)。
