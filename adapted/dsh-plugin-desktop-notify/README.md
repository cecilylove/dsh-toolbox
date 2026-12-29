# 桌面通知

`@cecilylove/dsh-plugin-desktop-notify` · [English](README.en.md)

给 DSH 加**桌面通知 + 应用图标小红点**：任务完成、等待你操作、任务失败时提醒你，点通知直接回到那个会话。

## 它做什么

- **任务完成**——在后台观察到任务从运行变为停止时提醒，保留用时。同一轮不重复提醒；切换窗口、重新标为未读只影响角标，不补发完成通知。
- **等待你操作**——工具审批、提问、执行计划确认
- **任务失败**——这一轮出错时提示
- **说清楚怎么结束的**——正常完成、被拦截、输出到上限、被中止，各自一句话，不把中断说成「已完成」
- **还在进行的排在前面**——正在跑、等你审批/回答、刚出错 的会话排到**手动置顶的下面、其余会话的上面**，处理完自动放回原位；完成未读只进小红点，不搬动列表
- **小红点**——应用图标上显示「需要你的会话数」，你看过之后才清零
- **点击通知**——切到对应会话，而不是只把应用叫到前面
- **桌面端**——Windows、macOS 和 Linux 默认弹出系统通知并播放一次提示音。点击时才请求唤起 DSH，恢复窗口并核对会话。连续点击以最后一条为准。

子智能体的会话默认不提醒（可在偏好里打开）。

### 内置提示音

三个桌面平台共用离线的玻璃琴音色。完成和普通外部通知用上扬双音（`complete.wav`），等待操作用两次轻敲（`pending.wav`），失败、拦截、停止和达到上限用下行双音（`error.wav`）。可直接打开 `sounds` 目录下的文件试听。开发时可用 `node scripts/chimes.mjs` 重新合成。

Windows 原生横幅静音。正常由 DSH 在收到投递回执后通过 Web Audio 播放；音频准备失败时由 Windows 助手播放同一个内置文件，两者不同时发声。`testNotifyPath()` 测试真实路径，`testNotification()` 只检查系统通知，不验证插件音效。

## 安装

`0.1.5` 支持 DSH `0.3.x`（从 `0.3.0-rc.1` 起）及 `0.4.x`（从 `0.4.0-rc.1` 起）。如果升级 DSH 后看到 `incompatible-version`，请更新插件，无需设置版本豁免。使用固定提交安装时，旧地址不会自动更新。

在 DSH「插件 → 添加插件」中粘贴下方 Git 地址，将 `<SHA>` 替换为本仓库已推送的 40 位提交号，无需发布到 npm。

```text
git+https://github.com/cecilylove/dsh-toolbox.git#<SHA>&path:/adapted/dsh-plugin-desktop-notify
```

安装后核对完整包名，启用「桌面通知」，按管理器提示刷新或重启。无需卸载其他通知插件，但建议只启用一个，避免重复提醒、覆盖应用角标或争用会话排序。不会读取其他插件的偏好设置。

## 偏好

存在浏览器 localStorage 的 `@cecilylove/dsh-plugin-desktop-notify:preferences`：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `notifications` | `true` | 总开关 |
| `sound` | `true` | 设为 `false` 保留横幅、关闭提示音，修改后刷新。独立音效受系统音量影响，不一定随通知中心的静音或勿扰关闭。 |
| `notifyComplete` | `true` | 任务完成时通知 |
| `notifyPending` | `true` | 等待审批 / 回答 / 计划确认时通知 |
| `notifyError` | `true` | 任务失败时通知 |
| `notifyViewed` | `false` | 正在看的会话也通知（默认跳过） |
| `badge` | `true` | 显示小红点 |
| `excludeSubagents` | `true` | 忽略子智能体会话 |
| `orderAttention` | `true` | 把仍在进行中的会话排到手动置顶下面（不改置顶状态；关掉后完全不碰排序） |
| `titleComplete` / `titlePending` / `titleError` | 空 | 自定义标题，空 = 用内置文案 |
| `maxBodyChars` | `140` | 正文长度上限 |

## 语言

跟随 DSH 的语言设置（设置 → 通用 → 语言）：默认中文，切成英文后通知文案同步变成英文。

## 自检

渲染层控制台：

```js
__CECILYLOVE_DESKTOP_NOTIFY__.capabilities()   // 平台、通知权限、小红点、服务可达性
__CECILYLOVE_DESKTOP_NOTIFY__.state()          // 小红点、待处理会话、最近一次通知/点击
__CECILYLOVE_DESKTOP_NOTIFY__.report()         // 上面全部 + 窗口焦点，便于排查
__CECILYLOVE_DESKTOP_NOTIFY__.orderState()     // 当前被排到前面的是哪几条、按什么顺序
await __CECILYLOVE_DESKTOP_NOTIFY__.testNotifyPath() // 发一条绑定当前会话的测试通知
```


## 给其它工具用的通知接口

脚本、浏览器代理和定时任务只需向 `request` 接口发送通知；内部接口使用 DSH 登录态。Windows 桌面端另外通过 `/cecilylove-desktop-notify/windows` 发送原生通知和确认点击，不对外部 token 开放。

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `POST` | `/cecilylove-desktop-notify/request` | 发一条通知，body：`{"title": "...", "body": "...", "sessionId": "可选"}` |
| `GET` | `/cecilylove-desktop-notify/pending` | 渲染层取走待显示的通知（脚本不用调） |
| `GET` | `/cecilylove-desktop-notify/turn?sessionId=...` | 渲染层确认这一轮是怎么结束的（脚本不用调） |

地址写在 `~/.dsh/cecilylove-desktop-notify.endpoint`，所以调用方不用猜端口：

```bash
curl -s "$(cat ~/.dsh/cecilylove-desktop-notify.endpoint)" \
  -H 'content-type: application/json' \
  -d '{"title":"BrowserOS 需要你","body":"有一个接管请求"}'
```

Python（比如监听 neo 的守护脚本）：

```python
import json, pathlib, urllib.request

url = pathlib.Path.home().joinpath(".dsh/cecilylove-desktop-notify.endpoint").read_text().strip()
request = urllib.request.Request(
    url,
    data=json.dumps({"title": "BrowserOS 需要你", "body": "有一个接管请求"}).encode(),
    headers={"content-type": "application/json"},
)
urllib.request.urlopen(request, timeout=3).read()
```

要点：

- 通知由 **DSH 自己弹出**（归属 DeepSeek Harness），不是 Script Editor
- 点通知会把窗口叫到前面；带 `sessionId` 时会切到那个会话
- 接口只监听回环地址；地址里带一个随机 token，**照抄文件里的整条 URL** 就行。
  没有 token 的请求、以及其它网页发起的跨站请求都会被拒绝
- 渲染层那条 `/pending` 走的是 DSH 自己的登录态，不需要 token
- 窗口刷新或重开**不会**补发历史未读的横幅，但小红点还在；`enabled: false` 只关 osascript 兜底，不影响接口

## 已知限制

- 重启或刷新窗口时，已经存在的「未读 / 待审批」只恢复小红点，不再补弹横幅
- 这个排序是插件接管「手动排序」实现的：插件只写「需要你」那几条的顺序，其余会话仍然按最近更新往后排，
  所以视觉上和「最近更新」一样，只是多了一条仍在进行中的带状区域。切换窗口焦点不会触发重排。
  代价是侧栏的排序方式会显示成「手动」，
  而且你把会话拖动排序后，下一次有会话需要你时会被重排覆盖。不想要就 `orderAttention: false`

- **Windows**：正式版桌面端使用系统自带的 Windows PowerShell、.NET 和 WinRT；首次投递时启动一个无窗口进程，不安装服务。保留最近 64 条通知的点击映射，最长一小时，退出或重载宿主后失效。系统禁用通知时不强制弹窗。组件不可用时回退网页通知，声音及前台激活能力取决于系统。
- **macOS / Linux**：由 Electron 发系统横幅。Web Audio 可用时关闭横幅自带声音，收到显示事件后播放短音；不可用时交给系统决定是否发声。点击后若窗口仍未激活，macOS 通过系统 `open` 唤起当前应用包，Linux 请求 DSH 单实例恢复主窗口。需有 DSH 桌面版、允许系统通知；Linux 还需要支持通知点击操作的桌面通知服务，Wayland 或窗口管理器可能限制置前。非桌面浏览器只使用网页通知和页面聚焦。
- **验收**：在 A 会话启动任务，切到 B 并最小化 DSH。完成时检查一条通知、一声提示；点通知后应恢复 DSH 并显示 A。诊断中 `lastNotify.via` 区分 `windows`、`electron` 和 `browser`，`lastClick.verified` 表示是否选中目标会话，`lastClick.focused` 表示窗口是否可见并聚焦。`lastNotify.sound` 的 `started` / `ended` 为音频节点启动 / 结束，`helper` 为委托助手，`muted` 为静音，不代表实际扬声器音量。
- **宿主半边**（`index.js`，osascript 兜底）默认关闭；只有渲染层拿不到 `Notification` 时才需要打开

## 开发

```bash
node test/client.test.mjs      # 渲染层：文案、小红点、点击链路
node test/host.test.mjs        # 宿主兜底：dryRun 下的事件处理
node test/windows.test.mjs     # 回调隔离；Windows 还会创建通知模板，不实际弹窗
node test/desktop.test.mjs     # 三端窗口唤起参数与非桌面环境保护，不启动应用
```

## 协议

[MIT](LICENSE) · [来源与同步记录](UPSTREAM.md) · [项目仓库](https://github.com/cecilylove/dsh-toolbox)
