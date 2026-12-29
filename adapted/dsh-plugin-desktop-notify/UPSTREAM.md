# 桌面通知 · 来源与同步记录

`@cecilylove/dsh-plugin-desktop-notify` 在 [dsh-toolbox](https://github.com/cecilylove/dsh-toolbox) 独立维护。版本号从 `0.1.0` 开始，与上游版本无对应关系。

## 来源

- 原作者：[chendaleiQ](https://github.com/chendaleiQ/dsh-plugin-desktop-notify) · [MIT 许可及原版权声明](LICENSE)。
- 引入基线：上游 `v0.6.5`，[626148f05ee8a9de818e9f9e59b59f51faa2cfcf](https://github.com/chendaleiQ/dsh-plugin-desktop-notify/commit/626148f05ee8a9de818e9f9e59b59f51faa2cfcf)。本仓库 `736eced` 原样导入，子树哈希与该提交一致。
- 兼容性修复：本仓库 `988e5e2` 补齐 `uiSession.sessionStatus` 和客户端提供方依赖，参见[上游 Issue #1](https://github.com/chendaleiQ/dsh-plugin-desktop-notify/issues/1)。此前的同名包仅为历史基线，不是独立插件的发布版本。

## 同步方式

仅在需要时人工选取上游变更，审查许可和差异，在本仓库移植并运行测试。记录日期、上游完整提交、实际采纳的内容和验证结果。保留本插件的包名、版本、配置、接口及安装路径；不自动跟随上游发布。

| 日期 | 来源 | 采纳范围 | 验证 |
|---|---|---|---|
| 2026-12-14 | 上述引入基线 | 首次引入通知、角标、会话排序和外部通知接口 | 同名历史基线在 DSH Desktop `0.3.0-rc.1` 的隔离 Cordis 上复现注入失败，修复后订阅成功 |

## 独立版本 0.1.5

- 本仓库兼容性修复，未同步上游。扩展 `engines.dsh` 至 `^0.3.0-rc.1 || ^0.4.0-rc.1`，修复 DSH `0.4.0-rc.1` 在加载前拒绝 `0.1.4` 的问题。
- 保留 `0.3` 所需的 `uiSession.sessionStatus` 注入键。`0.4.0-rc.1` 的 Cordis 将其规范化为 `uiSession:sessionStatus`，属性访问不变。后续扩展支持范围前需复核此兼容层。
- Windows 宿主从包清单读取握手版本，客户端测试核对版本和两种服务键规则。

## 独立版本 0.1.0

- 独立注册插件、存储偏好、提供 HTTP 路由、写入日志与端点文件。不读取上游偏好，也不复用其外部通知地址。脚本切换时请参见[接口说明](README.md#给其它工具用的通知接口)。
- 支持范围声明：`^0.3.0-rc.1`。在 Windows、Node `24.23.0` 下运行 `npm test`，客户端和宿主模拟测试通过，覆盖标识隔离、状态依赖、后台通知、重复抑制、审批、错误、角标和点击返回。
- 尚未在真实 DSH 页面及 Windows 通知中心验收。两个通知插件仍会操作同一应用角标和会话排序，建议一次只启用一个。
