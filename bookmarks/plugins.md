# DSH 插件收藏

[返回首页](../README.md)

按用途浏览第三方插件。点击插件名查看 GitHub 仓库，点击包名打开 npm。各插件支持的平台和使用要求以上游说明为准。

## 模型与上下文

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [Subscriptions](https://github.com/V1ki/dsh-plugin-subscriptions) | 在 DSH 中接入 ChatGPT、Claude、Grok 等订阅 | [`dsh-plugin-subscriptions`](https://www.npmjs.com/package/dsh-plugin-subscriptions) |
| [Mnemon](https://github.com/omdsh-dev/dsh-mnemon) | 管理跨会话记忆、项目文档和技能 | [`dsh-mnemon`](https://www.npmjs.com/package/dsh-mnemon) |
| [Context](https://github.com/bowenliang123/dsh-context) | 查看会话上下文由哪些内容组成、占用如何变化 | [`dsh-context`](https://www.npmjs.com/package/dsh-context) |

## 搜索与浏览器

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [Free Search](https://github.com/DDDMUC/dsh-free-search) | 跨搜索引擎检索、按平台查找资料、抓取网页正文 | [`dsh-free-search`](https://www.npmjs.com/package/dsh-free-search) |
| [BrowserSkill](https://github.com/Tencent/BrowserSkill) | 通过 `bsk` 操作浏览器；DSH 插件位于 `packages/dsh-plugin-browserskill` | [`@wxg-prc-cpg/browser-skill-dsh-plugin`](https://www.npmjs.com/package/@wxg-prc-cpg/browser-skill-dsh-plugin) |

## 数据库与远程访问

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [DBHub Live](https://github.com/mr-mihu/dsh-dbhub-live) | 在对话中查询 MySQL、PostgreSQL、MariaDB、SQLite 和 SQL Server | [`dsh-dbhub-live`](https://www.npmjs.com/package/dsh-dbhub-live) |
| [DSH SSH Ops](https://github.com/caoyiwei850/dsh-ssh-ops) | 在 DSH 中通过 SSH 终端、SFTP 和端口转发运维远程主机，并连接 MySQL、PostgreSQL、Redis 和 MongoDB 数据库 | [`dsh-ssh-ops`](https://www.npmjs.com/package/dsh-ssh-ops) |
| [DS Harness Remote](https://github.com/liguobao/ds-harness-remote) | 从手机或浏览器远程访问 DSH 工作区；插件位于 `packages/plugin` | [`ds-harness-remote`](https://www.npmjs.com/package/ds-harness-remote) |

## 扩展管理

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [Armory](https://github.com/2026heshao/dsh-armory) | 集中管理 Skills、MCP、专家和社区插件 | [`dsh-armory`](https://www.npmjs.com/package/dsh-armory) |

## 界面与通知

| 插件 / GitHub | 用途 | npm 包名 |
|---|---|---|
| [Wallpaper Engine](https://github.com/elysia395/dsh-wallpaper-engine) | 在聊天界面使用本地动态壁纸，调整透明度、模糊和字体 | [`dsh-plugin-wallpaper-engine`](https://www.npmjs.com/package/dsh-plugin-wallpaper-engine) |
| [Desktop Notify](https://github.com/chendaleiQ/dsh-plugin-desktop-notify) | 任务完成、等待确认或失败时发送桌面通知并更新角标 | [`dsh-plugin-desktop-notify`](https://www.npmjs.com/package/dsh-plugin-desktop-notify) |

Desktop Notify 的会话状态注入问题见 [上游 Issue #1](https://github.com/chendaleiQ/dsh-plugin-desktop-notify/issues/1)。本仓库另有独立维护的[桌面通知](../adapted/dsh-plugin-desktop-notify/README.md)。
