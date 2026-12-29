/**
 * Renderer-half smoke test: loads the real `lib/client.js` inside a `node:vm`
 * sandbox with stubbed browser globals, then drives `uiSession.sessionStatus`,
 * focus/visibility, and `api-session/error` through the transitions the plugin
 * watches.
 *
 * It verifies wiring and decisions (one banner per edge, badge counts every
 * session that needs attention, backgrounded window counts as "not watching",
 * failures clear on the next turn or on view), not how macOS renders a banner.
 *
 * Usage: node test/client.test.mjs
 */

import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, "..", "lib", "client.js"), "utf8")
const pkg = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8"))

const failures = []
const check = (name, condition, detail) => {
  if (condition) {
    console.log(`  ok   ${name}`)
    return
  }
  failures.push(name)
  console.log(`  FAIL ${name}${detail === undefined ? "" : ` — ${detail}`}`)
}

/** Build one isolated renderer world, so module state never leaks between scenarios. */
function createWorld({ preferences, fetch, windows = false, platform = windows ? "win32" : null, AudioContext } = {}) {
  const disposers = []
  const notifications = []
  const badgeWrites = []
  const opened = []
  const windowListeners = new Map()
  const documentListeners = new Map()
  let focusCalls = 0
  let loader
  let errorHandler
  const orderWrites = []
  const orderByKey = new Map()
  let workspaceItems = []
  let focused = true
  let visible = true

  class FakeNotification {
    static permission = "granted"
    constructor(title, options) {
      this.title = title
      this.options = options
      this.onclick = undefined
      this.closed = false
      notifications.push(this)
    }
    static async requestPermission() {
      return "granted"
    }
    close() {
      this.closed = true
    }
  }

  // If the client accidentally reads the upstream settings, notifications will stop.
  const store = new Map([["dsh-plugin-desktop-notify:preferences", '{"notifications":false}']])
  if (preferences !== undefined) {
    store.set(`${pkg.name}:preferences`, JSON.stringify(preferences))
  }

  const fire = (table, names) => {
    for (const name of names) for (const handler of table.get(name) ?? []) handler()
  }

  const sandbox = {
    fetch,
    console,
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
    window: {
      location: { protocol: platform ? "dsh-app:" : "https:" },
      AudioContext,
      __DSH_DESKTOP_NOTIFY__: "upstream",
      __ModuleLoader__: {
        load(definition) {
          loader = definition
        },
      },
      focus() {
        focusCalls += 1
      },
      addEventListener(name, handler) {
        if (!windowListeners.has(name)) windowListeners.set(name, new Set())
        windowListeners.get(name).add(handler)
      },
      removeEventListener(name, handler) {
        windowListeners.get(name)?.delete(handler)
      },
    },
    navigator: {
      setAppBadge(value) {
        badgeWrites.push(value)
        return Promise.resolve()
      },
      clearAppBadge() {
        badgeWrites.push(0)
        return Promise.resolve()
      },
    },
    Notification: FakeNotification,
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => {
        store.set(key, String(value))
      },
      removeItem: (key) => {
        store.delete(key)
      },
    },
    document: {
      documentElement: { lang: "zh-CN", dataset: { platform } },
      get visibilityState() {
        return visible ? "visible" : "hidden"
      },
      hasFocus: () => focused,
      addEventListener(name, handler) {
        if (!documentListeners.has(name)) documentListeners.set(name, new Set())
        documentListeners.get(name).add(handler)
      },
      removeEventListener(name, handler) {
        documentListeners.get(name)?.delete(handler)
      },
    },
  }
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox, { filename: "lib/client.js" })

  const statusListeners = new Set()
  const listListeners = new Set()
  let statuses = new Map()
  let summaries = {}

  const publish = () => {
    for (const listener of [...statusListeners]) listener()
    for (const listener of [...listListeners]) listener()
  }

  const ctx = {
    effect(register) {
      const dispose = register()
      if (typeof dispose === "function") disposers.push(dispose)
      return typeof dispose === "function" ? dispose : undefined
    },
    get(name) {
      if (name !== "remote") return undefined
      return {
        $on(event, handler) {
          if (event === "api-session/error") errorHandler = handler
          return () => {
            errorHandler = undefined
          }
        },
      }
    },
    uiSession: {
      sessionStatus: {
        getSnapshot: () => statuses,
        subscribe(listener) {
          statusListeners.add(listener)
          return () => statusListeners.delete(listener)
        },
      },
    },
    sessions: {
      list: {
        getSnapshot: () => ({ phase: "ready", ids: Object.keys(summaries), byId: summaries }),
        subscribe(listener) {
          listListeners.add(listener)
          return () => listListeners.delete(listener)
        },
      },
    },
    uiWorkspace: {
      openSession: (sessionId) => opened.push(sessionId),
      view: {
        setSessionOrder(key, order) {
          orderByKey.set(key, [...order])
          orderWrites.push([key, [...order]])
        },
      },
      workspaces: {
        list: {
          getSnapshot: () => ({ items: workspaceItems, pinnedSessionIds: [], archivedSessionIds: [], phase: "ready", state: "ready" }),
        },
      },
    },
  }

  const plugin = loader.factory(() => {
    throw new Error("the client half must not require anything")
  })
  plugin.apply(ctx)

  return {
    inject: plugin.inject,
    notifications,
    badgeWrites,
    opened,
    focusCalls: () => focusCalls,
    errorHandlerIsWired: () => typeof errorHandler === "function",
    emitError: (sessionId, message) => errorHandler?.(sessionId, message),
    setState(nextStatuses, nextSummaries) {
      statuses = nextStatuses
      if (nextSummaries !== undefined) summaries = nextSummaries
      publish()
    },
    setLanguage(lang) {
      sandbox.document.documentElement.lang = lang
    },
    setFocus(nextFocused, nextVisible = nextFocused) {
      const wasFocused = focused
      focused = nextFocused
      visible = nextVisible
      if (wasFocused !== nextFocused) fire(windowListeners, [nextFocused ? "focus" : "blur"])
      fire(documentListeners, ["visibilitychange"])
    },
    latestBadge: () => badgeWrites.at(-1),
    moduleId: loader.id,
    diagnostics: () => sandbox.window.__CECILYLOVE_DESKTOP_NOTIFY__,
    upstreamDiagnostics: () => sandbox.window.__DSH_DESKTOP_NOTIFY__,
    dispose: () => { while (disposers.length) disposers.pop()() },
    orderWrites: () => orderWrites,
    setWorkspaces: (items) => {
      workspaceItems = items
    },
    settle: (ms = 750) => new Promise((resolve) => setTimeout(resolve, ms)),
    orderFor: (key) => orderByKey.get(key) ?? [],
  }
}

const user = (id, title, extra = {}) => ({ [id]: { id, title, origin: "user", ...extra } })
const viewed = (id, title) => user(id, title, { retainedBy: { mainView: 1 } })

console.log("client-half harness")
for (const platform of ["darwin", "linux"]) {
  let sounds = 0
  let closed = false
  const raises = []
  class AudioContext {
    state = "running"
    currentTime = 0
    async decodeAudioData(bytes) { return bytes }
    createBufferSource() { return { connect() {}, start() { sounds++ }, disconnect() {} } }
    async close() { closed = true }
  }
  const fetch = async (path, options) => {
    if (path.includes("/sound?")) return { ok: true, arrayBuffer: async () => new ArrayBuffer(32) }
    if (path.endsWith("/raise")) raises.push(options)
    const value = path.includes("/turn?") ? { turn: 9, kind: "completed", desktopActive: true } : []
    return { ok: true, json: async () => value }
  }
  const world = createWorld({ platform, AudioContext, fetch })
  world.setFocus(false)
  for (const running of [true, false, true, false]) {
    world.setState(new Map([["a", { running }]]), { ...user("a", "完成的会话"), ...viewed("b", "另一个会话") })
  }
  await world.settle(5)
  const banner = world.notifications[0]
  check(`${platform}: one silent native banner; do not raise before click`, world.notifications.length === 1 && banner.options.silent && !raises.length && !sounds)
  banner.onshow?.()
  banner.onshow?.()
  check(`${platform}: one chime after the banner is shown`, sounds === 1 && world.diagnostics().state().lastNotify.sound === "started")
  await world.diagnostics().testNotifyPath("b")
  banner.onclick()
  check(`${platform}: clicking an earlier banner opens its own session and requests desktop focus`, world.opened.join() === "a" && raises.length === 1 && raises[0].method === "POST" && raises[0].headers["x-dsh-notify-desktop"] === "1")
  world.setState(new Map(), viewed("a", "完成的会话"))
  world.setFocus(true)
  await world.settle(190)
  const click = world.diagnostics().state().lastClick
  check(`${platform}: verifies window focus and session independently`, click.focused && click.verified && click.raise === "accepted" && world.opened.length === 1)
  world.dispose()
  world.notifications[1].onclick()
  check(`${platform}: unload releases banners/audio and ignores stale clicks`, closed && world.notifications[1].closed && raises.length === 1)
  const muted = createWorld({ platform, AudioContext, preferences: { sound: false } })
  await muted.diagnostics().testNotifyPath("x")
  muted.notifications[0].onshow()
  check(`${platform}: mute disables both audio paths`, muted.notifications[0].options.silent && sounds === 1)
  muted.dispose()
  const fallback = createWorld({ platform })
  await fallback.diagnostics().testNotifyPath("x")
  check(`${platform}: missing Web Audio leaves system sound enabled`, !fallback.notifications[0].options.silent && fallback.diagnostics().state().lastNotify.sound === "system")
  fallback.dispose()
  const suspended = createWorld({ platform, fetch, AudioContext: class extends AudioContext {
    state = "suspended"
    resume() { return new Promise(() => {}) }
  } })
  await suspended.diagnostics().testNotifyPath("x")
  check(`${platform}: blocked audio cannot hold the banner indefinitely`, !suspended.notifications[0].options.silent && sounds === 1)
  suspended.dispose()
}
{
  const played = []
  const loaded = []
  let status = "posted"
  let renderer = false
  const world = createWorld({ windows: true, AudioContext: class {
    state = "running"
    async decodeAudioData(bytes) { return bytes }
    createBufferSource() { return { connect() {}, start() { played.push(this.buffer) }, disconnect() {} } }
    async close() {}
  }, fetch: async (path, options) => {
    if (path.includes("/sound?")) {
      const cue = path.split("=").pop()
      loaded.push(cue)
      return { ok: true, arrayBuffer: async () => cue }
    }
    if (options.method === "POST") {
      renderer = JSON.parse(options.body).rendererAudio
      return { ok: true, json: async () => ({ result: status, audio: "renderer" }) }
    }
    return { ok: true, json: async () => ({}) }
  } })
  await world.diagnostics().testNotifyPath("b")
  check("Windows: requests renderer-only playback, uses built-in completion WAV", renderer && played.join() === "complete" && !world.notifications.length)
  for (status of ["disabled", "duplicate"]) await world.diagnostics().testNotifyPath("b")
  check("Windows: rejected or duplicate banners never play; cache reuse", played.length === 1 && loaded.length === 1)
  status = "posted"
  world.setState(new Map([["a", { running: true }]]), user("a", "task"))
  world.setState(new Map([["a", { running: true, pendingInteraction: {kind:"approval"} }]]))
  await world.settle(10)
  world.emitError("a", "oops")
  await world.settle(10)
  check("Windows: waiting and failure use distinct bundled WAVs", played.join() === "complete,pending,error", played)
  world.dispose()
}
{
  const posted = []
  let activation = {}
  const world = createWorld({ windows: true, fetch: async (path, options) => {
    let value = path.includes("/turn?") ? { turn: 8, kind: "completed" } : []
    if (path.endsWith("/windows")) {
      if (options.method === "POST") {
        posted.push(JSON.parse(options.body))
        value = { result: "posted" }
      } else {
        value = activation
        activation = {}
      }
    }
    return { ok: true, json: async () => value }
  } })
  world.setFocus(false)
  const list = { ...viewed("a", "原会话"), ...user("b", "目标会话") }
  for (const running of [true, false, true, false]) world.setState(new Map([["b", { running }]]), list)
  await world.settle(15)
  check("Windows: one native banner, sound and correct target per turn", posted.length === 1 && posted[0].sound && posted[0].sessionId === "b" && posted[0].body.includes("目标会话"))
  check("Windows: no double notification or focus theft", !world.notifications.length && !world.opened.length && !world.focusCalls())
  activation = { kind: "complete", sessionId: "b", sequence: 1 }
  world.setFocus(true)
  await world.settle(200)
  check("Windows: silent navigation miss is retried", world.opened.join() === "b,b")
  world.setState(new Map(), { ...user("a", "原会话"), ...viewed("b", "目标会话") })
  await world.settle(400)
  check("Windows: verifies mainView without another open", world.diagnostics().state().lastClick.verified && world.opened.length === 2)
  world.dispose()
}
{
  const world = createWorld({ windows: true, preferences: { sound: false }, fetch: async () => ({ ok: false }) })
  await world.diagnostics().testNotifyPath("a")
  await world.diagnostics().testNotifyPath("b")
  check("Windows: unavailable bridge falls back once per notification and honors mute", world.notifications.length === 2 && world.notifications[0].options.silent)
  world.notifications[0].onclick()
  world.notifications[1].onclick()
  await world.settle(200)
  check("Windows: latest click cancels an older retry", world.opened.join() === "a,b,b")
  world.dispose()
  await world.settle(400)
  check("Windows: unloading cancels pending navigation", world.opened.length === 3)
}
{
  const paths = []
  const world = createWorld({ fetch: async (url) => { paths.push(url); return { ok: false } } })
  const patch = readFileSync(join(here, "..", pkg.dsh.bundle.patch), "utf8")
  check("package has an independent identity", pkg.name === "@cecilylove/dsh-plugin-desktop-notify")
  check("module and patch match package", world.moduleId === pkg.name && patch.includes(`name: '${pkg.name}'`))
  check("patch has its own row", patch.includes("id: cecilylove-desktop-notify"))
  check("diagnostics coexist", world.upstreamDiagnostics() === "upstream" && world.diagnostics()?.version === pkg.version)
  world.setState(new Map([["a", { running: true }]]), user("a", "task"))
  world.setState(new Map([["a", { running: false, completionUnread: true }]]))
  check("poll and turn requests use the dedicated routes", paths.join(",") === "/cecilylove-desktop-notify/pending,/cecilylove-desktop-notify/turn?sessionId=a", paths)
  world.dispose()
  check("unload only clears our diagnostics", world.upstreamDiagnostics() === "upstream" && world.diagnostics() === undefined)
}
for (const provider of ["@deepseek-ai/dsh-client-ui-session", "@deepseek-ai/dsh-client-ui-session-status"]) {
  check(`manifest injects ${provider}`, pkg.dsh.client.inject.includes(provider))
}

// Running and unread arrive separately. Each pair is [running, completionUnread].
for (const [sequence, expected] of [
  ["10 01 01", 1], ["10 00 01", 1], ["10 11 01", 1],
  ["10 01 00 01 00 01", 1], ["00 01", 0], ["10 01 11 01", 2],
]) {
  const world = createWorld()
  for (const [running, unread] of sequence.split(" ")) {
    world.setState(new Map([["s", { running: running === "1", completionUnread: unread === "1" }]]), user("s", "任务"))
    if (running === "1" && unread === "1") check(`unread does not finish a running task: ${sequence}`, world.notifications.length === expected - 1)
  }
  check(`${sequence}: ${expected} timed completion(s)`, world.notifications.length === expected &&
    world.notifications.every(item => item.options.body.includes("用时")), world.notifications.length)
  check(`${sequence}: unread still badges the session`, world.latestBadge() === 1)
  world.dispose()
}
{
  const world = createWorld()
  world.setState(new Map([["s", { running: true }]]), viewed("s", "当前会话"))
  world.setState(new Map([["s", { running: false }]]))
  world.setFocus(false)
  world.setState(new Map([["s", { running: false, completionUnread: true }]]))
  world.setFocus(true)
  check("leaving a viewed completion does not replay it", world.notifications.length === 0)
  world.dispose()
}
{
  const world = createWorld()
  world.setState(new Map([["s", { running: true }]]), user("s", "失败任务"))
  world.emitError("s", "boom")
  world.setState(new Map([["s", { running: true, completionUnread: true }]]))
  world.setState(new Map([["s", { running: false }]]))
  check("status refresh after failure does not send success", world.notifications.length === 1 && world.notifications[0].title === "任务执行失败")
  world.dispose()
}
{
  let turn = 7
  let kind = "completed"
  const world = createWorld({ fetch: async url => {
    const payload = url.includes("/turn?") ? { turn, kind } : []
    return { ok: true, json: async () => payload }
  } })
  const finish = async (...ids) => {
    for (const running of [true, false]) world.setState(new Map(ids.map(id => [id, { running }])), { ...user("a", "A"), ...user("b", "B") })
    await world.settle(0)
  }
  await finish("a", "b")
  check("equal turn numbers in separate sessions both notify", world.notifications.length === 2)
  await finish("a", "b")
  check("replayed running edges for the same host turns stay silent", world.notifications.length === 2)
  turn++
  await finish("a")
  check("a distinct turn is not throttled", world.notifications.length === 3)
  turn++
  kind = "error"
  await finish("a")
  check("a committed failure does not look like success", world.notifications.length === 4 && world.notifications.at(-1).title === "任务执行失败")
  world.dispose()
}
{
  const world = createWorld({ fetch: async () => ({ ok: false }) })
  world.setState(new Map([["s", { running: true }]]), user("s", "失败任务"))
  world.setState(new Map([["s", { running: false }]]))
  world.emitError("s", "boom")
  await world.settle(0)
  check("failure during host lookup cancels the pending success", world.notifications.length === 1 && world.notifications[0].title === "任务执行失败")
  world.dispose()
}
{
  const replies = []
  const world = createWorld({ fetch: url => url.includes("/turn?")
    ? new Promise(resolve => replies.push(turn => resolve({ ok: true, json: async () => ({ turn, kind: "completed" }) })))
    : Promise.resolve({ ok: false }) })
  for (let i = 0; i < 3; i++) {
    world.setState(new Map([["s", { running: true }]]), user("s", "快速连续任务"))
    world.setState(new Map([["s", { running: false }]]))
  }
  replies[1](2)
  replies[0](1)
  replies[2](2)
  await world.settle(0)
  check("out-of-order replies keep both distinct turns without replaying the second", world.notifications.length === 2)
  world.dispose()
}

// 1. A background session finishes: one banner, Dock badge 1, click returns to it.
{
  const world = createWorld()
  world.setState(new Map([["s1", { running: true, completionUnread: false }]]), user("s1", "修桌面通知插件"))
  check("running session posts nothing", world.notifications.length === 0)
  check("startup clears any stale Dock badge exactly once", world.badgeWrites.length === 1 && world.latestBadge() === 0)

  world.setState(new Map([["s1", { running: false, completionUnread: true }]]))
  check("finished background session posts one banner", world.notifications.length === 1, `got ${world.notifications.length}`)
  check("banner carries the session title", world.notifications[0]?.options?.body?.includes("修桌面通知插件") === true)
  check("banner title reads like the product", world.notifications[0]?.title === "任务已完成", world.notifications[0]?.title)
  check(
    "banner sets no tag (Windows 11 drops tags longer than ~34 chars)",
    world.notifications[0]?.options?.tag === undefined && world.notifications[0]?.options?.silent === undefined,
    JSON.stringify(world.notifications[0]?.options),
  )
  check("completion body reports the turn duration", /用时/u.test(world.notifications[0]?.options?.body ?? ""), world.notifications[0]?.options?.body)
  check("Dock badge shows 1 unread", world.latestBadge() === 1, String(world.latestBadge()))

  world.setState(new Map([["s1", { running: false, completionUnread: true }]]))
  check("an unchanged status does not re-notify", world.notifications.length === 1)

  world.notifications[0].onclick()
  const clickTrace = world.diagnostics()?.state?.().lastClick
  check("click opens the finished session", world.opened[0] === "s1", JSON.stringify(world.opened))
  check("click trace records a successful open", clickTrace?.opened?.ok === true, JSON.stringify(clickTrace))
  check("click raises the window", world.focusCalls() === 1)
  check("click closes the banner", world.notifications[0].closed === true)

  world.setState(new Map([["s1", { running: false, completionUnread: false }]]))
  check("the badge outlives the harness unread flag until you look", world.latestBadge() === 1, String(world.latestBadge()))
  world.setState(new Map([["s1", { running: false, completionUnread: false }]]), viewed("s1", "修桌面通知插件"))
  check("opening the session clears the Dock badge", world.latestBadge() === 0, String(world.latestBadge()))
}

// 2. Backgrounded window still counts as "not watching" — the core Codex case.
{
  const world = createWorld()
  world.setState(new Map([["s1", { running: true }]]), viewed("s1", "被盯着跑的会话"))
  world.setFocus(false, false)
  world.setState(new Map([["s1", { running: false, completionUnread: false }]]))
  check("finished while the window is in the background posts a banner", world.notifications.length === 1, `got ${world.notifications.length}`)
  check("it also leaves the badge", world.latestBadge() === 1, String(world.latestBadge()))

  world.setFocus(true, true)
  check("coming back to the window clears the badge", world.latestBadge() === 0, String(world.latestBadge()))
  check("coming back does not add a banner", world.notifications.length === 1)
}

// 3. Watching it in the foreground is silent by default; notifyViewed opts in.
{
  const world = createWorld()
  world.setState(new Map([["s1", { running: true }]]), viewed("s1", "盯着的会话"))
  world.setState(new Map([["s1", { running: false }]]))
  check("finished while you watch it: no banner", world.notifications.length === 0)
  check("finished while you watch it: no badge", world.latestBadge() === 0, String(world.latestBadge()))

  const chatting = createWorld({ preferences: { notifyViewed: true } })
  chatting.setState(new Map([["s1", { running: true }]]), viewed("s1", "盯着的会话"))
  chatting.setState(new Map([["s1", { running: false }]]))
  check("notifyViewed:true posts the watching banner", chatting.notifications.length === 1)
  check("notifyViewed:true still leaves no badge", chatting.latestBadge() === 0, String(chatting.latestBadge()))
}

// 4. Every badge item is one session needing attention; subagents stay out.
{
  const world = createWorld()
  const summaries = { ...user("a", "会话 A"), ...user("b", "会话 B"), sub: { id: "sub", title: "子代理", origin: "subagent" } }
  world.setState(
    new Map([
      ["a", { completionUnread: true }],
      ["b", { completionUnread: true }],
      ["sub", { completionUnread: true }],
    ]),
    summaries,
  )
  check("two sessions needing attention give badge 2", world.latestBadge() === 2, String(world.latestBadge()))
  check("subagent gets no banner", world.notifications.every((one) => !one.options.body.includes("子代理")))
  world.setState(new Map([["a", { completionUnread: true }]]), { ...summaries })
  check("a session that disappears drops out of the badge", world.latestBadge() === 1, String(world.latestBadge()))
}

// 5. Pending approval: banner + badge on the edge only, cleared when handled.
{
  const world = createWorld()
  world.setState(new Map([["s2", { running: true }]]), user("s2", "部署网关"))
  world.setState(new Map([["s2", { running: true, pendingInteraction: { kind: "approval", toolName: "Bash" } }]]))
  check("pending approval posts one banner", world.notifications.length === 1, `got ${world.notifications.length}`)
  check("pending banner uses the approval title", world.notifications[0]?.title === "等待你的批准", world.notifications[0]?.title)
  check("pending banner names the tool", world.notifications[0]?.options?.body?.includes("Bash") === true && world.notifications[0]?.options?.body?.includes("等待你的批准") === true, world.notifications[0]?.options?.body)
  check("a waiting approval also badges the Dock", world.latestBadge() === 1, String(world.latestBadge()))
  world.setState(new Map([["s2", { running: true, pendingInteraction: { kind: "approval", toolName: "Bash" } }]]))
  check("the same approval does not re-notify or re-badge", world.notifications.length === 1 && world.latestBadge() === 1)
  world.setState(new Map([["s2", { running: true }]]))
  check("handled approval clears the badge", world.latestBadge() === 0, String(world.latestBadge()))
}

// 6. Failure: banner + badge, cleared by the next turn or by opening the session.
{
  const world = createWorld()
  world.setState(new Map([["s3", { running: true }]]), user("s3", "长任务"))
  check("error channel is wired", world.errorHandlerIsWired())

  world.emitError("s3", "stream error: connection reset")
  check("failure posts one banner", world.notifications.length === 1, `got ${world.notifications.length}`)
  check("failure banner uses the error title", world.notifications[0]?.title === "任务执行失败", world.notifications[0]?.title)
  check("failure banner carries the message", world.notifications[0]?.options?.body?.includes("connection reset") === true)
  check("failure badges the Dock", world.latestBadge() === 1, String(world.latestBadge()))

  world.setState(new Map([["s3", { running: false }]]))
  check("failure keeps its badge until dealt with", world.latestBadge() === 1, String(world.latestBadge()))

  world.setState(new Map([["s3", { running: true }]]))
  check("a new turn clears the failure badge", world.latestBadge() === 0, String(world.latestBadge()))

  world.emitError("s3", "boom")
  check("second failure notifies again", world.notifications.length === 2)
  world.setState(new Map([["s3", { running: false, completionUnread: true }]]), viewed("s3", "长任务"))
  check("opening the session clears both facts", world.latestBadge() === 0, String(world.latestBadge()))
  check("watching a session never notifies for it", world.notifications.length === 2, `got ${world.notifications.length}`)
}

// 7. Copy follows the UI language, not the OS.
{
  const world = createWorld()
  world.setLanguage("en-US")
  world.setState(new Map([["s1", { running: true }]]), user("s1", "Fix the notifier"))
  world.setState(new Map([["s1", { running: false }]]))
  check("english completion title follows <html lang>", world.notifications[0]?.title === "Task completed", world.notifications[0]?.title)
  check("english body names the session", world.notifications[0]?.options?.body?.includes("Fix the notifier") === true, world.notifications[0]?.options?.body)
  check("english body reports the duration", /completed in/iu.test(world.notifications[0]?.options?.body ?? ""), world.notifications[0]?.options?.body)
}

// 8. Preferences: mute banners, keep the badge; mute the badge alone.
{
  const muted = createWorld({ preferences: { notifications: false } })
  muted.setState(new Map([["s4", { completionUnread: true }]]), user("s4", "静音"))
  check("notifications:false suppresses banners", muted.notifications.length === 0)
  check("notifications:false keeps the badge", muted.latestBadge() === 1, String(muted.latestBadge()))

  const noBadge = createWorld({ preferences: { badge: false } })
  noBadge.setState(new Map([["s5", { running: true }]]), user("s5", "无徽标"))
  noBadge.setState(new Map([["s5", { running: false, completionUnread: true }]]))
  check("badge:false still notifies", noBadge.notifications.length === 1)
  check("badge:false never writes a number", noBadge.latestBadge() === 0, String(noBadge.latestBadge()))
}

// 9. Reloading the window must not replay every unread fact as a new banner.
{
  const world = createWorld()
  world.setState(
    new Map([
      ["u1", { completionUnread: true }],
      ["u2", { running: true, pendingInteraction: { kind: "approval", toolName: "Bash" } }],
    ]),
    { ...user("u1", "旧的未读"), ...user("u2", "等审批") },
  )
  check("a reload posts no banner for facts that already existed", world.notifications.length === 0, `got ${world.notifications.length}`)
  check("a reload still restores the badge", world.latestBadge() === 2, String(world.latestBadge()))

  world.setState(new Map([["u1", { completionUnread: true }], ["u2", { running: false, completionUnread: true }]]))
  check("the next real edge still posts a banner", world.notifications.length === 1, `got ${world.notifications.length}`)
}

// 11. A running turn takes the seat, and tabbing away does not shuffle it.
{
  const world = createWorld()
  world.setState(new Map([["s1", { running: true }]]), user("s1", "跑着的会话"))
  await world.settle()
  check("a running session joins the tier", world.orderFor("").join(",") === "s1", JSON.stringify(world.orderWrites()))

  const writes = world.orderWrites().length
  world.setFocus(false, false)
  await world.settle()
  check("blurring the window does not reshuffle", world.orderWrites().length === writes, `${world.orderWrites().length} vs ${writes}`)
  world.setFocus(true, true)
  await world.settle()
  check("focusing it again does not reshuffle either", world.orderWrites().length === writes, `${world.orderWrites().length} vs ${writes}`)

  world.setState(new Map([["s1", { running: false, completionUnread: true }]]))
  await world.settle()
  check("an unread completion drops to the badge, not the band", world.orderFor("").length === 0, JSON.stringify(world.orderWrites()))
}

// 12. A waiting approval keeps its seat, and a newcomer joins the bottom.
{
  const world = createWorld()
  const summaries = { ...user("a", "A"), ...user("b", "B") }
  world.setState(new Map([["a", { running: true }]]), summaries)
  await world.settle()
  const afterFirst = world.orderWrites().length
  world.setState(new Map([["a", { running: true, pendingInteraction: { kind: "approval", toolName: "Bash" } }], ["b", { running: true }]]), summaries)
  await world.settle()
  check("the session that needed you first keeps the top seat", world.orderFor("").join(",") === "a,b", JSON.stringify(world.orderFor("")))
  check("joining the band is one write", world.orderWrites().length === afterFirst + 2, `${world.orderWrites().length} vs ${afterFirst + 2}`)
  const settle = world.orderWrites().length
  world.setState(new Map([["a", { running: true, pendingInteraction: { kind: "approval", toolName: "Bash" } }], ["b", { running: true }]]), summaries)
  await world.settle()
  check("a repeated status writes nothing", world.orderWrites().length === settle, `${world.orderWrites().length} vs ${settle}`)
}

// 13. Each group gets only its own members, and an untouched group keeps its own arrangement.
{
  const world = createWorld()
  const summaries = { ...user("in", "分组里的"), ...user("out", "散在外面的") }
  world.setWorkspaces([{ workspaceId: "w1", sessionIds: ["in"] }])
  world.setState(new Map([["in", { running: true }], ["out", { running: true }]]), summaries)
  await world.settle()
  check("a workspace group is seated on its own key", world.orderFor("w1").join(",") === "in", JSON.stringify(world.orderFor("w1")))
  check("ungrouped sessions keep their own key", world.orderFor("").join(",") === "out", JSON.stringify(world.orderFor("")))
  check("the flat list is seated too", world.orderFor("__flat_session_order__").join(",") === "in,out", JSON.stringify(world.orderFor("__flat_session_order__")))
}

// 14. The behaviour is a preference.
{
  const world = createWorld({ preferences: { orderAttention: false } })
  world.setState(new Map([["r", { running: true }]]), user("r", "运行中"))
  await world.settle()
  check("orderAttention:false never writes an order", world.orderWrites().length === 0, JSON.stringify(world.orderWrites()))
}

// 15. A missing service leaves the whole plugin inactive, even if the test double can read it.
{
  const world = createWorld()
  check("manifest keeps the 0.3 and 0.4 RC release lines", pkg.engines.dsh === "^0.3.0-rc.1 || ^0.4.0-rc.1")
  for (const [version, statusKey, normalize] of [
    ["0.3", "uiSession.sessionStatus", key => key],
    ["0.4", "uiSession:sessionStatus", key => key.replaceAll(".", ":")],
  ]) {
    const services = new Set(["sessions", "uiSession", statusKey, "uiWorkspace", "locale"])
    const keys = world.inject.map(normalize)
    check(`DSH ${version}: session status is declared and all dependencies resolve`,
      keys.includes("uiSession") && keys.includes(statusKey) && keys.every(key => services.has(key)))
  }
  check("client VERSION matches package.json", world.diagnostics()?.version === pkg.version, `${world.diagnostics()?.version} vs ${pkg.version}`)
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed: ${failures.join(", ")}`)
  process.exitCode = 1
} else {
  console.log("\nall checks passed")
}
