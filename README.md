# dsh-toolbox

个人 DeepSeek Harness（DSH）工具箱，收藏第三方插件并维护少量兼容性改造。

**[浏览插件收藏](bookmarks/plugins.md)** · 按用途查找 GitHub 上游、npm 包名、本机版本和已知兼容性问题。

## 改造插件

- [Desktop Notify](adapted/dsh-plugin-desktop-notify/README.md) · 修复 DSH `0.3.0-rc.1` 上客户端读取会话状态时的依赖注入错误。见[上游基线与验证记录](adapted/dsh-plugin-desktop-notify/UPSTREAM.md)。

## 收录方式

- **直接使用**：在收藏页记录链接，不克隆或镜像上游。
- **自己开发**：有第一个自研插件时，再建立 `plugins/`。
- **改造第三方插件**：确认许可后放入 `adapted/`，记录上游基线和本地差异。

通用 Agent 技能和 MCP 收藏见 [agent-toolbox](https://github.com/cecilylove/agent-toolbox)。
