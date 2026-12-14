# Desktop Notify 兼容性改造

## 上游基线

- 作者：[chendaleiQ](https://github.com/chendaleiQ/dsh-plugin-desktop-notify) · [MIT 许可及原版权声明](LICENSE)。
- 上游 `v0.6.5` → [626148f05ee8a9de818e9f9e59b59f51faa2cfcf](https://github.com/chendaleiQ/dsh-plugin-desktop-notify/commit/626148f05ee8a9de818e9f9e59b59f51faa2cfcf)。导入提交 `736eced` 的插件子树与上游 Git 树相同。
- [上游 Issue #1](https://github.com/chendaleiQ/dsh-plugin-desktop-notify/issues/1) 报告了相同错误。上游的重现环境与本机不同，本地以 DSH Desktop `0.3.0-rc.1` 的状态服务文档和运行结果为准。

## 本地差异

`0.6.5-cecilylove.1` 保留上游包名、配置及通知逻辑，标记为私有包，不发布到 npm。原版没有声明 DSH 版本范围，本版声明 `^0.3.0-rc.1`，并非所有匹配版本都经过测试。

1. [客户端入口](lib/client.js) 同时注入 `uiSession` 和 `uiSession.sessionStatus`。Cordis 将它们视为独立服务，访问父服务的权限不涵盖子服务。
2. [插件清单](package.json) 的 `dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-session-status`，让加载器识别状态服务的提供方。
3. 客户端回归测试检查两层依赖。宿主测试改用系统临时目录，避免在 Windows 上写固定的 `/tmp` 路径。

## 验证记录 · 2026-12-14

- Windows、Node `24.23.0`，在本目录运行 `node --check index.js`、`node --check lib/client.js` 和 `npm test` 均通过。测试包含后台完成、等待审批、错误、点击回到会话、角标、重复通知抑制及宿主接口。浏览器和宿主外部接口为模拟对象。
- DSH Desktop `0.3.0-rc.1` 自带的 Cordis：在隔离上下文中分别注册父、子服务，装载真实的插件客户端入口。原版在订阅时抛出 `cannot get property "uiSession.sessionStatus" without inject`；改造版成功订阅。模拟后台任务结束并重复发布同一状态，只产生一次通知，角标从 0 变为 1。
- 未安装到当前配置。安装后的验收：确认页面同步无报错，在窗口失焦时完成任务，检查 Windows 实际横幅、任务栏角标及点击返回会话。系统权限和窗口能否置前不在隔离测试覆盖范围内。

切换和恢复步骤见[安装说明](README.md#安装)。上游发布修复后，先对比两层声明，再决定是否恢复使用原版。
