# 拾光 · 分享版

拾光把日志、待办、日历和课表放在一起。可以离线记录，也可以用自己的腾讯云 CloudBase 在多台设备间同步。AI 聊天、排程和远程助手按需使用。

**v1.9.5**　[下载 Windows x64](https://github.com/Yaaaaang520/shiguang-releases/releases/download/v1.9.5/Shiguang-Share-Windows-x64.exe) · [下载 Android ARM64](https://github.com/Yaaaaang520/shiguang-releases/releases/download/v1.9.5/Shiguang-Share-Android.apk) · [浏览源码](https://github.com/Yaaaaang520/Shiguang/tree/v1.9.5) · [从源码构建](BUILD.md)

## 开始使用

Windows 运行安装程序。安卓 8.0 及以上的 ARM64 设备可用文件管理器打开 APK。首次启动进入本机空间，可以直接写日志。

| 想做的事 | 操作 |
| --- | --- |
| 记录和查找日志 | 点击「添加日志」，只填标题也可以保存。正文支持关键词搜索。用标签筛选，常用日志可置顶。 |
| 管理文件 | 在编辑页选「附件」，电脑端也可拖入图片或文档。点击文件单独查看。支持 Word、PDF、Excel、Markdown、HTML 等格式，预览效果取决于文件内容和格式。 |
| 整理待办 | 打开「待办」，选中日历日期，填写任务、时间段和提醒。可按一天、一周、一月、三月或全部查看。 |
| 安排课程 | 在「课表」设置学期、添加课程或导入课表，核对识别出的周次和节次后保存。 |
| 使用 AI | 在「AI 聊天」或「AI 排程」填写自己的 DeepSeek API Key。选择引用资料，核对助手提出的变更并确认。 |
| 连接电脑 | 在 Windows 端准备好 DeepSeek Harness 或 Codex。通过右上角「…」进入相应的 Remote，在自己的设备之间完成配对。 |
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

## 1.9.5 更新

- 在日志和待办里粘贴图片，打开预览后可复制图片。内置 Codex Remote 支持拖入文件、粘贴截图，Android 还可通过支持图片的输入法添加图片。
- 在「设置 → 回收站」恢复过去 15 天内删除的日志和待办。选中日志文字可加粗、高亮、调整字号或创建待办。日志和待办都支持多级列表。
- 筛选日志时可展开子标签下的记录。长按或右键点击 AI 历史对话可改名、删除。DSH Remote 和 Codex Remote 收到任务完成消息后可发出提醒。
- 在「设置 → 账号与备份」查看按登录账号备份到本机的云端附件原件。已备份的文件可离线另存。

本次包含原生组件更新。请在「设置 → 更新日志」检查更新，按提示完成应用升级。使用同一云空间的设备请一起升级，旧版可能忽略回收站和文字样式。

安装包和签名更新清单由 [分享版分发仓库](https://github.com/Yaaaaang520/shiguang-releases/releases/tag/v1.9.5) 提供。

<details>
<summary>核对 v1.9.5 已发布安装包的 SHA-256</summary>

```text
304fa93a679dfff79be2514577872b80b6ec5cdf7bd17e48e59522f77d9c7d6f  Shiguang-Share-Windows-x64.exe
95515e680fcd1a44cabceb86f26f313ab79e08ea55700842a9d60533ca332996  Shiguang-Share-Android.apk
```

Windows 安装包未使用 Authenticode 签名。安卓 APK 通过 v2 和 v3 签名验证，沿用 1.8.11 的发布证书。应用更新清单另有独立签名。

在 PowerShell 中运行 `Get-FileHash -Algorithm SHA256 .\Shiguang-Share-Android.apk`，或替换为 Windows 安装包文件名。自行构建的产物使用本地签名和构建环境，摘要会有差异。

</details>

## 开发与许可

[构建与验证](BUILD.md) · [数据与隐私](PRIVACY.md) · [反馈与贡献](CONTRIBUTING.md) · [私密报告](SECURITY.md) · [社区约定](CODE_OF_CONDUCT.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

拾光分享版的原创代码采用 **GNU GPL 第 3 版（GPL-3.0-only）**。你可以使用、研究、修改和再分发。分发修改版时请保留许可和版权声明，标明修改，并按 GPLv3 提供相应源码。详见 [LICENSE](LICENSE)。
