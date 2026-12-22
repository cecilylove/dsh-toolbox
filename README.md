# dsh-toolbox

个人 DeepSeek Harness（DSH）工具箱，集中维护自己的插件和第三方插件收藏。

**[浏览插件收藏](bookmarks/plugins.md)** · 按用途查找 GitHub 上游、npm 包名、使用状态和已知兼容性问题（纯收藏不追踪版本号，安装以最新为准；二开基线记录在各自 `UPSTREAM.md`）。

## 独立维护的插件

- [桌面通知](adapted/dsh-plugin-desktop-notify/README.md) · `@cecilylove/dsh-plugin-desktop-notify` · 任务结束、等待确认或失败时通知，点击返回对应会话。

## 收录方式

- **直接使用**：在收藏页记录链接，不克隆或镜像上游。
- **自己开发**：有第一个自研插件时，再建立 `plugins/`。
- **基于第三方开发**：保留许可和来源记录，放入 `adapted/`，独立命名、维护和发布版本。仅按需手动同步上游变更。

通用 Agent 技能和 MCP 收藏见 [agent-toolbox](https://github.com/cecilylove/agent-toolbox)。
