# DSH 插件收藏

[返回首页](../README.md) · 2026-12-22 核对 · Windows Desktop

第三方插件 **9 个已启用，2 个停用/备选，1 个上游兼容性跟踪（已二开）**。按安装包计数，同一包的多个组件只记一次。插件名指向 GitHub，包名指向 npm。纯收藏不追踪版本号，安装与更新以最新为准；二开插件的上游基线记录在各自目录的 `UPSTREAM.md`。

## 已启用 · 模型与上下文

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [Subscriptions](https://github.com/V1ki/dsh-plugin-subscriptions) | 在 DSH 中接入 ChatGPT、Claude、Grok 等订阅 | [`dsh-plugin-subscriptions`](https://www.npmjs.com/package/dsh-plugin-subscriptions) |
| [Mnemon](https://github.com/omdsh-dev/dsh-mnemon) | 管理跨会话记忆、项目文档和技能 | [`dsh-mnemon`](https://www.npmjs.com/package/dsh-mnemon) |
| [Context](https://github.com/bowenliang123/dsh-context) | 查看会话上下文由哪些内容组成、占用如何变化 | [`dsh-context`](https://www.npmjs.com/package/dsh-context) |

## 已启用 · 搜索与浏览器

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [Free Search](https://github.com/DDDMUC/dsh-free-search) | 跨搜索引擎检索、按平台查找资料、抓取网页正文 | [`dsh-free-search`](https://www.npmjs.com/package/dsh-free-search) |
| [BrowserSkill](https://github.com/Tencent/BrowserSkill) | 通过 `bsk` 操作浏览器；DSH 插件位于 `packages/dsh-plugin-browserskill` | [`@wxg-prc-cpg/browser-skill-dsh-plugin`](https://www.npmjs.com/package/@wxg-prc-cpg/browser-skill-dsh-plugin) |

## 已启用 · 数据库与远程访问

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [DBHub Live](https://github.com/mr-mihu/dsh-dbhub-live) | 在对话中查询 MySQL、PostgreSQL、MariaDB、SQLite 和 SQL Server | [`dsh-dbhub-live`](https://www.npmjs.com/package/dsh-dbhub-live) |
| [DSH SSH Ops](https://github.com/caoyiwei850/dsh-ssh-ops) | 在 DSH 中通过 SSH 终端、SFTP 和端口转发运维远程主机，并连接 MySQL、PostgreSQL、Redis 和 MongoDB 数据库 | [`dsh-ssh-ops`](https://www.npmjs.com/package/dsh-ssh-ops) |
| [DS Harness Remote](https://github.com/liguobao/ds-harness-remote) | 从手机或浏览器远程访问 DSH 工作区；插件位于 `packages/plugin` | [`ds-harness-remote`](https://www.npmjs.com/package/ds-harness-remote) |

## 已启用 · 扩展管理

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [Armory](https://github.com/2026heshao/dsh-armory) | 集中管理 Skills、MCP、专家和社区插件 | [`dsh-armory`](https://www.npmjs.com/package/dsh-armory) |

## 已停用 / 备选

| 插件 / GitHub | 用途 | npm 包名 | 状态 |
|---|---|---|---|
| [Wallpaper Engine](https://github.com/elysia395/dsh-wallpaper-engine) | 在聊天界面使用本地动态壁纸，调整透明度、模糊和字体 | [`dsh-plugin-wallpaper-engine`](https://www.npmjs.com/package/dsh-plugin-wallpaper-engine) | 已安装，当前停用 |
| [DSH SSH](https://github.com/lemoncat7/dsh-ssh) | 从 DSH 连接远程主机，使用终端、文件传输和端口转发 | [`@lemoncat7/dsh-ssh`](https://www.npmjs.com/package/@lemoncat7/dsh-ssh) | 备选（已卸载，当前改用 DSH SSH Ops） |

## 兼容性跟踪 · 已二开上游

**[Desktop Notify](https://github.com/chendaleiQ/dsh-plugin-desktop-notify)** · [`dsh-plugin-desktop-notify`](https://www.npmjs.com/package/dsh-plugin-desktop-notify) · 任务完成、等待确认或失败时发送桌面通知并更新角标。

上游 `0.6.5` 曾复现页面同步报错：`cannot get property "uiSession.sessionStatus" without inject`，见 [上游 Issue #1](https://github.com/chendaleiQ/dsh-plugin-desktop-notify/issues/1)。已基于该基线独立二开维护 [桌面通知](../adapted/dsh-plugin-desktop-notify/README.md)（来源、基线 commit 与同步记录见 [UPSTREAM.md](../adapted/dsh-plugin-desktop-notify/UPSTREAM.md)），不计入此处的第三方插件统计。

## 附：已启用的官方可选功能

随 DSH 提供，不计入第三方插件：自动授权审查、自定义插件索引。未列出宿主及内置基础组件。
