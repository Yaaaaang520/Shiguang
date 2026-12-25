# 拾光 · 分享版

拾光把日志、待办、日历和课表放在一起。可以离线记录，也可以用自己的腾讯云 CloudBase 在多台设备间同步。AI 聊天、排程和远程助手按需使用。

**v2.0.0**　[下载 Windows x64](https://github.com/Yaaaaang520/shiguang-releases/releases/download/v2.0.0/Shiguang-Share-Windows-x64.exe) · [下载 Android ARM64](https://github.com/Yaaaaang520/shiguang-releases/releases/download/v2.0.0/Shiguang-Share-Android.apk) · [浏览源码](https://github.com/Yaaaaang520/Shiguang/tree/v2.0.0) · [从源码构建](BUILD.md)

## 开始使用

Windows 运行安装程序。安卓 8.0 及以上的 ARM64 设备可用文件管理器打开 APK。首次启动进入本机空间，可以直接写日志。

| 想做的事 | 操作 |
| --- | --- |
| 记录和查找日志 | 点击「添加日志」，只填标题也可以保存。正文支持关键词搜索。用标签筛选，常用日志可置顶。 |
| 管理文件 | 在编辑页选「附件」，电脑端也可拖入图片或文档。点击文件单独查看。支持 Word、PDF、Excel、Markdown、HTML 等格式，预览效果取决于文件内容和格式。 |
| 整理待办 | 打开「待办」，选中日历日期，填写任务、时间段和提醒。可按一天、一周、一月、三月或全部查看。 |
| 安排课程 | 在「课表」设置学期、添加课程或导入课表，核对识别出的周次和节次后保存。 |
| 使用 AI | 在「AI 聊天」或「AI 排程」填写自己的 DeepSeek API Key。选择引用资料，核对助手提出的变更并确认。 |
| 连接电脑 | 在 Windows 端准备好 DeepSeek Harness 或 Codex。点左上角头像，打开「设置」中的连接功能，在自己的设备之间完成配对。 |
| 备份和迁移 | 打开「设置 → 账号与备份」，导出 `.shiji`，再到另一台设备导入。可单独导出 Markdown 或归档过期任务。 |

## 多设备同步

在 Windows 或 Android 端打开「设置 → 账号与备份 → 配置自己的云空间」。按指引创建 CloudBase 环境和用户，初始化数据库与附件存储，然后在各台设备填入相同的默认域名并登录。云资源用量计入创建环境的腾讯云账号。

本机空间与各云空间分别保存数据。切换前先导出备份，在新空间首次同步后导入。具体步骤见 [自行配置云空间](sharing/自行配置云空间.txt)。

## 在浏览器中运行

用 Python 3.11 及以上版本在项目根目录运行以下命令。Windows 可将 `python3` 换为 `python`。

```sh
python3 -X utf8 editions.py web
python3 -m http.server 8000 --bind 127.0.0.1 --directory output/web
```

打开 [本机网页版](http://127.0.0.1:8000/)。浏览器按站点保存记录，文档预览等功能会按需联网加载组件。原生应用另有云空间设置、系统提醒、内置远程客户端和应用更新，安卓还支持今日待办桌面小组件。

## 2.0.0 更新

- 在日志、待办或 AI 聊天添加附件时点「从墨笺选择」，可以从墨笺导出的笔记 ZIP 中勾选正文、图片和文档，也可以选择单独导出的文件。分享版在本机解析导出文件，不需要个人版账号。
- 手机支持拍照、相册、旋转与裁剪，电脑支持拖动分屏线和新窗口预览。
- 点左上角头像打开侧栏和设置。当天待办全部完成后，日历任务图标变灰。
- AI 聊天支持 Markdown、自动记忆、按需检索和可关闭的 DeepSeek 联网搜索。使用自己的 API Key，服务方可能按量收费。
- 自建云空间默认减少空闲检查。需要及时收到跨设备提醒时，可在「设置 → 账号与备份」开启空闲时仍每分钟同步。

已安装分享版的用户可在「设置 → 更新日志」检查更新。安卓安装包沿用 1.9.8 的发布证书。

安装包和签名更新清单由 [分享版分发仓库](https://github.com/Yaaaaang520/shiguang-releases/releases/tag/v2.0.0) 提供。

<details>
<summary>核对 v2.0.0 已发布安装包的 SHA-256</summary>

```text
5633b5e6ca52e859ae50f35efb60a1c6b814971b1298f5a96f546ddfe6c1cf4c  Shiguang-Share-Windows-x64.exe
cb4803e56eee4f2695125c6b6faaaf6310665102eca5d40ec3cf7580bd3e2de4  Shiguang-Share-Android.apk
```

Windows 安装包未使用 Authenticode 签名。安卓 APK 通过 v2 和 v3 签名验证，沿用 1.9.8 的发布证书。应用更新清单另有独立签名。

在 PowerShell 中运行 `Get-FileHash -Algorithm SHA256 .\Shiguang-Share-Android.apk`，或替换为 Windows 安装包文件名。自行构建的产物使用本地签名和构建环境，摘要会有差异。

</details>

## 开发与许可

[构建与验证](BUILD.md) · [数据与隐私](PRIVACY.md) · [反馈与贡献](CONTRIBUTING.md) · [私密报告](SECURITY.md) · [社区约定](CODE_OF_CONDUCT.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

拾光分享版的原创代码采用 **GNU GPL 第 3 版（GPL-3.0-only）**。你可以使用、研究、修改和再分发。分发修改版时请保留许可和版权声明，标明修改，并按 GPLv3 提供相应源码。详见 [LICENSE](LICENSE)。
