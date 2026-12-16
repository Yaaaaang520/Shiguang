# 拾光 · 分享版

拾光把日志、待办、日历和课表放在一起。可以离线记录，也可以用自己的腾讯云 CloudBase 在多台设备间同步。AI 聊天、排程和远程助手按需使用。

**v1.8.10**　[下载 Windows x64](https://github.com/Yaaaaang520/shiguang-releases/releases/download/v1.8.10/Shiguang-Share-Windows-x64.exe) · [下载 Android ARM64](https://github.com/Yaaaaang520/shiguang-releases/releases/download/v1.8.10/Shiguang-Share-Android.apk) · [浏览源码](https://github.com/Yaaaaang520/Shiguang/tree/v1.8.10) · [从源码构建](BUILD.md)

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

## 1.8.10 更新

- 退出日志编辑时，页面向右收拢。编辑已有日志或待办时，停顿或返回会触发自动保存。
- 待办页用箭头展开和折叠区域，滑动浏览内容。
- 长按标签后松手可确认删除，继续拖动可调整层级。删除父标签时可上移子标签或删除整组，关联的日志和附件会保留。

安装包和签名更新清单由 [分享版分发仓库](https://github.com/Yaaaaang520/shiguang-releases/releases) 提供。安装版可从「设置 → 更新日志」检查更新。源码发布与安装包发布分别管理。

<details>
<summary>核对 v1.8.10 已发布安装包的 SHA-256</summary>

```text
9a425d680d4895487ed27aabced9e151dc0cdc0b474439bab61c0746eed622c7  Shiguang-Share-Windows-x64.exe
a67e12e4276ced131fad6944957d801922269e327eebcbb29adbd8e100cf7856  Shiguang-Share-Android.apk
```

在 PowerShell 中运行 `Get-FileHash -Algorithm SHA256 .\Shiguang-Share-Android.apk`，或替换为 Windows 安装包文件名。自行构建的产物使用本地签名和构建环境，摘要会有差异。

</details>

## 开发与许可

[构建与验证](BUILD.md) · [数据与隐私](PRIVACY.md) · [反馈与贡献](CONTRIBUTING.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

拾光分享版的原创代码采用 **GNU GPL 第 3 版（GPL-3.0-only）**。你可以使用、研究、修改和再分发。分发修改版时请保留许可和版权声明，标明修改，并按 GPLv3 提供相应源码。详见 [LICENSE](LICENSE)。
