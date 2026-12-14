# DSH 插件收藏

[返回首页](../README.md) · 2026-12-14 核对 · Windows Desktop · DSH `0.3.0-rc.1`

第三方插件 **10 个已启用，1 个已停用、跟踪兼容性**。按安装包计数，同一包的多个组件只记一次。插件名指向 GitHub，包名指向 npm；版本为本机安装版本，不代表最新版或已通过功能测试。

## 已启用 · 模型与上下文

| 插件 / GitHub | 用途 | npm 包名 | 版本 |
|---|---|---|---|
| [Subscriptions](https://github.com/V1ki/dsh-plugin-subscriptions) | 在 DSH 中接入 ChatGPT、Claude、Grok 等订阅 | [`dsh-plugin-subscriptions`](https://www.npmjs.com/package/dsh-plugin-subscriptions) | `0.10.0` |
| [Mnemon](https://github.com/omdsh-dev/dsh-mnemon) | 管理跨会话记忆、项目文档和技能 | [`dsh-mnemon`](https://www.npmjs.com/package/dsh-mnemon) | `0.5.68` |
| [Context](https://github.com/bowenliang123/dsh-context) | 查看会话上下文由哪些内容组成、占用如何变化 | [`dsh-context`](https://www.npmjs.com/package/dsh-context) | `0.95.0` |

## 已启用 · 搜索与浏览器

| 插件 / GitHub | 用途 | npm 包名 | 版本 |
|---|---|---|---|
| [Free Search](https://github.com/DDDMUC/dsh-free-search) | 跨搜索引擎检索、按平台查找资料、抓取网页正文 | [`dsh-free-search`](https://www.npmjs.com/package/dsh-free-search) | `1.1.2` |
| [BrowserSkill](https://github.com/Tencent/BrowserSkill) | 通过 `bsk` 操作浏览器；DSH 插件位于 `packages/dsh-plugin-browserskill` | [`@wxg-prc-cpg/browser-skill-dsh-plugin`](https://www.npmjs.com/package/@wxg-prc-cpg/browser-skill-dsh-plugin) | `0.6.0` |

## 已启用 · 数据库与远程访问

| 插件 / GitHub | 用途 | npm 包名 | 版本 |
|---|---|---|---|
| [DBHub Live](https://github.com/mr-mihu/dsh-dbhub-live) | 在对话中查询 MySQL、PostgreSQL、MariaDB、SQLite 和 SQL Server | [`dsh-dbhub-live`](https://www.npmjs.com/package/dsh-dbhub-live) | `6.2.0` |
| [DSH SSH](https://github.com/lemoncat7/dsh-ssh) | 从 DSH 连接远程主机，使用终端、文件传输和端口转发 | [`@lemoncat7/dsh-ssh`](https://www.npmjs.com/package/@lemoncat7/dsh-ssh) | `1.21.4` |
| [DS Harness Remote](https://github.com/liguobao/ds-harness-remote) | 从手机或浏览器远程访问 DSH 工作区；插件位于 `packages/plugin` | [`ds-harness-remote`](https://www.npmjs.com/package/ds-harness-remote) | `0.6.11` |

## 已启用 · 扩展管理与外观

| 插件 / GitHub | 用途 | npm 包名 | 版本 |
|---|---|---|---|
| [Armory](https://github.com/2026heshao/dsh-armory) | 集中管理 Skills、MCP、专家和社区插件 | [`dsh-armory`](https://www.npmjs.com/package/dsh-armory) | `2.5.19` |
| [Wallpaper Engine](https://github.com/elysia395/dsh-wallpaper-engine) | 在聊天界面使用本地动态壁纸，调整透明度、模糊和字体 | [`dsh-plugin-wallpaper-engine`](https://www.npmjs.com/package/dsh-plugin-wallpaper-engine) | `1.5.4` |

## 已停用 · 兼容性跟踪

**[Desktop Notify](https://github.com/chendaleiQ/dsh-plugin-desktop-notify)** · [`dsh-plugin-desktop-notify`](https://www.npmjs.com/package/dsh-plugin-desktop-notify) · `0.6.5` · 任务完成、等待确认或失败时发送桌面通知并更新角标。

原版页面同步曾报错：`cannot get property "uiSession.sessionStatus" without inject`。见 [上游 Issue #1](https://github.com/chendaleiQ/dsh-plugin-desktop-notify/issues/1)。[本地改造版](../adapted/dsh-plugin-desktop-notify/UPSTREAM.md) `0.6.5-cecilylove.1` 已通过隔离测试，尚未替换已停用的原版。

## 附：已启用的官方可选功能

随 DSH 提供，不计入第三方插件：自动授权审查、变更请求与工作树、自定义插件索引。未列出宿主及内置基础组件。
