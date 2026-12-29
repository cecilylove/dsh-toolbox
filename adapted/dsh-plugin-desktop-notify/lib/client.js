/**
 * @cecilylove/dsh-plugin-desktop-notify — renderer half.
 *
 * Mirrors what the Codex desktop app does for "something needs you":
 *
 *  - a native desktop banner for a finished turn, a pending approval / question /
 *    plan review, or a turn that failed;
 *  - a Dock badge whose number is the count of sessions currently needing you,
 *    i.e. every banner also leaves a persistent red dot until you open that
 *    session (the user's rule: a notification always implies the badge);
 *  - clicking the banner opens the session and raises the window.
 *
 * The renderer owns notification policy and badges. Windows posts through
 * WinRT; macOS and Linux use Electron's Notification and Web Audio APIs.
 *
 * Facts, not bookkeeping: the completion and waiting facts come from the
 * harness's own `uiSession.sessionStatus` (the same ones the sidebar dots read),
 * so "read" means "opened that session in the main view", exactly like the
 * official UI. Failures are event-sourced from `api-session/error`.
 *
 * Diagnostics: `window.__CECILYLOVE_DESKTOP_NOTIFY__` in DevTools (⌘⌥I) reports the
 * capabilities and the live attention state, and can drive each surface by
 * hand.
 */

window.__ModuleLoader__.load({
  id: "@cecilylove/dsh-plugin-desktop-notify",
  factory: (require) => {
    const NS = "@cecilylove/dsh-plugin-desktop-notify"
    /** Reported by capabilities(); keep in step with package.json (cross-machine support). */
    const VERSION = "0.1.5"
    const PREFERENCES_KEY = `${NS}:preferences`

    /** Defaults; override per field with the localStorage JSON described in README. */
    const DEFAULTS = {
      notifications: true,
      sound: true,
      notifyComplete: true,
      notifyPending: true,
      notifyError: true,
      notifyViewed: false,
      badge: true,
      excludeSubagents: true,
      // Seat what needs you directly below the manual pins in its group.
      orderAttention: true,
      // Empty means "use the built-in copy for the active UI language".
      titleComplete: "",
      titlePending: "",
      titleError: "",
      maxBodyChars: 140,
    }

    /**
     * Notification copy. Terse product language, mirroring how the app itself
     * words things; the language follows the UI (`<html lang>`), not the OS.
     */
    const COPY = {
      zh: {
        completeTitle: "任务已完成",
        complete: (name, duration) => withName(name, duration === "" ? "已完成" : `已完成，用时 ${duration}`),
        blockedTitle: "任务被拦截",
        blocked: (name) => withName(name, "本轮被拦截结束"),
        maxTokensTitle: "输出达到上限",
        maxTokens: (name) => withName(name, "本轮达到输出上限"),
        abortedTitle: "任务已中止",
        aborted: (name) => withName(name, "本轮已中止"),
        approvalTitle: "等待你的批准",
        approval: (name, tool) => withName(name, tool === "" ? "有一项操作等待你批准" : `请求使用 ${tool}，等待你的批准`),
        questionTitle: "等待你的回答",
        question: (name) => withName(name, "有提问等待你回复"),
        planTitle: "等待你的确认",
        plan: (name) => withName(name, "执行计划等待你确认"),
        errorTitle: "任务执行失败",
        error: (name, message) => withName(name, message === "" ? "执行中断" : message),
        seconds: (value) => `${value} 秒`,
        minutes: (minutes, seconds) => (seconds === 0 ? `${minutes} 分` : `${minutes} 分 ${seconds} 秒`),
        hours: (hours, minutes) => (minutes === 0 ? `${hours} 小时` : `${hours} 小时 ${minutes} 分`),
      },
      en: {
        completeTitle: "Task completed",
        complete: (name, duration) => withName(name, duration === "" ? "Completed" : `Completed in ${duration}`),
        blockedTitle: "Task blocked",
        blocked: (name) => withName(name, "the turn ended blocked"),
        maxTokensTitle: "Output limit reached",
        maxTokens: (name) => withName(name, "the turn hit the output limit"),
        abortedTitle: "Turn stopped",
        aborted: (name) => withName(name, "the turn was stopped"),
        approvalTitle: "Approval needed",
        approval: (name, tool) => withName(name, tool === "" ? "A tool is waiting for your approval" : `${tool} is waiting for your approval`),
        questionTitle: "Your reply is needed",
        question: (name) => withName(name, "A question is waiting for your reply"),
        planTitle: "Plan review needed",
        plan: (name) => withName(name, "The execution plan is waiting for your review"),
        errorTitle: "Task failed",
        error: (name, message) => withName(name, message === "" ? "The run was interrupted" : message),
        seconds: (value) => `${value}s`,
        minutes: (minutes, seconds) => (seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`),
        hours: (hours, minutes) => (minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`),
      },
    }

    /** Prefix the state sentence with the session name, when the session has one. */
    function withName(name, text) {
      return name === "" ? text : `「${name}」${text}`
    }

    /** The UI language before the app's locale service answers: `<html lang>`, then the browser. */
    function activeLanguage() {
      try {
        const html = typeof document === "undefined" ? "" : document.documentElement?.lang ?? ""
        const declared = String(html !== "" ? html : (typeof navigator === "undefined" ? "" : navigator.language) ?? "").toLowerCase()
        if (declared.startsWith("zh")) return "zh"
        if (declared !== "") return "en"
      } catch {
        /* fall through to the default */
      }
      return "zh"
    }

    /** The copy table for one UI language. */
    function copy(language) {
      return COPY[language] ?? COPY.zh
    }

    /** Compact elapsed time: "42 秒" / "3 分 12 秒" / "1 小时 5 分". */
    function durationText(milliseconds, language) {
      const table = copy(language)
      const total = Math.max(1, Math.round(milliseconds / 1000))
      if (total < 60) return table.seconds(total)
      const minutes = Math.floor(total / 60)
      if (minutes < 60) return table.minutes(minutes, total % 60)
      return table.hours(Math.floor(minutes / 60), minutes % 60)
    }

    /** Pending-interaction kinds the plugin reports. */
    const PENDING_KINDS = ["approval", "question", "plan-review"]

    /**
     * The local route that answers how a session's newest turn ended, and how
     * long the banner waits for it. Session status only carries `running` and
     * `completionUnread`, so without this ask every ending reads as "completed".
     */
    const TURN_KIND_PATH = "/cecilylove-desktop-notify/turn"
    const TURN_LOOKUP_TIMEOUT_MS = 800
    /** The sidebar's flat-list order key, and how long a tier change waits before it is written. */
    const FLAT_ORDER_KEY = "__flat_session_order__"
    const ORDER_SETTLE_MS = 600

    /** Ask for the committed turn number and outcome; fall back to the observed run. */
    function lookupTurnEnd(sessionId) {
      const lookup = fetch(`${TURN_KIND_PATH}?sessionId=${encodeURIComponent(sessionId)}`, {
        headers: { accept: "application/json" },
        cache: "no-store",
      })
        .then((response) => (response.ok ? response.json() : undefined))
        .catch(() => undefined)
      const timeout = new Promise((resolve) => {
        setTimeout(() => resolve(undefined), TURN_LOOKUP_TIMEOUT_MS)
      })
      return Promise.race([lookup, timeout])
    }

    /** Read the browser storage when this renderer has one. */
    function storage() {
      try {
        return typeof localStorage === "undefined" ? undefined : localStorage
      } catch {
        return undefined
      }
    }

    /** Normalize one stored section; malformed or unknown fields fall back to defaults. */
    function readPreferences() {
      const preferences = { ...DEFAULTS }
      let raw
      try {
        raw = storage()?.getItem(PREFERENCES_KEY)
      } catch {
        raw = undefined
      }
      if (typeof raw !== "string" || raw === "") return preferences
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch {
        return preferences
      }
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return preferences
      for (const [key, fallback] of Object.entries(DEFAULTS)) {
        const value = parsed[key]
        if (value === undefined) continue
        if (typeof value !== typeof fallback) continue
        preferences[key] = value
      }
      return preferences
    }

    /** Collapse whitespace and cut to the body budget. */
    function bodyText(text, maxChars) {
      const collapsed = String(text).replace(/\s+/gu, " ").trim()
      if (collapsed.length <= maxChars) return collapsed
      return `${collapsed.slice(0, Math.max(0, maxChars - 1))}…`
    }

    /** Whether one status is waiting for a human answer or approval. */
    function pendingKindOf(status) {
      const kind = status?.pendingInteraction?.kind
      return typeof kind === "string" && kind !== "" ? kind : undefined
    }

    /** The tool a pending approval names, when the interaction carries one. */
    function pendingToolName(status) {
      const tool = status?.pendingInteraction?.toolName
      return typeof tool === "string" ? tool.trim() : ""
    }

    /** Whether the main view is currently showing this session. */
    function isViewed(summary) {
      const retained = summary?.retainedBy?.mainView
      return typeof retained === "number" && retained > 0
    }

    /** A session row that belongs to a subagent never gets a banner or a badge. */
    function isSubagent(summary) {
      return summary?.origin === "subagent"
    }

    /** The session title as the body prefix, or a neutral fallback. */
    function sessionName(summary, maxChars) {
      const title = typeof summary?.title === "string" ? summary.title.trim() : ""
      return title === "" ? "" : bodyText(title, maxChars)
    }

    /** Whether this renderer can post a native notification. */
    function canNotify() {
      return typeof Notification !== "undefined" && Notification.permission !== "denied"
    }

    /** Whether this renderer can write the Dock badge. */
    function canBadge() {
      return typeof navigator !== "undefined" && typeof navigator.setAppBadge === "function"
    }

    /** Whether the application window currently has keyboard focus. */
    function windowFocused() {
      try {
        return typeof document === "undefined" || typeof document.hasFocus !== "function" ? true : document.hasFocus()
      } catch {
        return true
      }
    }

    /** Whether the application window is visible (not hidden or minimized). */
    function windowVisible() {
      try {
        return typeof document === "undefined" || document.visibilityState === undefined
          ? true
          : document.visibilityState === "visible"
      } catch {
        return true
      }
    }

    /**
     * "Watching this session" = it is the main view AND the window has focus and
     * is visible. The harness's own `completionUnread` only covers "another
     * session is in the main view"; a backgrounded or hidden window is invisible
     * to the host, so this plugin adds the focus/visibility half itself.
     */
    function isLooking(summary) {
      return isViewed(summary) && windowFocused() && windowVisible()
    }

    /** Ask once for notification permission; Electron normally already granted it. */
    function askPermission() {
      if (typeof Notification === "undefined") return
      try {
        if (Notification.permission === "default") void Notification.requestPermission()
      } catch {
        /* a denied or unavailable permission surface simply leaves banners off */
      }
    }

    // DSH 0.3 needs the dotted key. Cordis in 0.4 normalizes it to uiSession:sessionStatus.
    // Do not require both spellings: all injected services must exist before activation.
    const inject = ["sessions", "uiSession", "uiSession.sessionStatus", "uiWorkspace", "locale"]

    /**
     * @param ctx - Client root context.
     */
    function apply(ctx) {
      /**
       * The app's own language, in the order DSH resolves it: the locale service
       * (Settings → General), then `<html lang>`, then the browser. Chinese is
       * the default; English is the only other language this plugin ships.
       */
      const languageOf = () => {
        try {
          const active = String(ctx.locale?.getSnapshot?.().active ?? "").toLowerCase()
          if (active.startsWith("zh")) return "zh"
          if (active.startsWith("en")) return "en"
        } catch {
          /* an older host without the locale service falls back below */
        }
        return activeLanguage()
      }

      const preferences = readPreferences()
      const desktop = window.location?.protocol === "dsh-app:"
      const platform = desktop ? document.documentElement?.dataset?.platform : undefined
      const windowsDesktop = platform === "win32"
      const windowsPath = "/cecilylove-desktop-notify/windows"
      const desktopHeaders = { "x-dsh-notify-desktop": "1" }
      askPermission()

      /** sessionId -> { completed?: true, pendingKind?: string, error?: string } */
      const attention = new Map()
      /** Per-session run and recent committed turns, independent of transient badge state. */
      const previous = new Map()
      let lastBadge
      /**
       * The sessions that need you, in the order they started needing you.
       * FIFO on purpose: a new arrival joins the bottom of the tier instead of
       * displacing whoever was already in it, so a few running turns can never
       * shuffle the sidebar under the cursor.
       */
      let tier = []
      /** One coalesced write per settled tier, never one per status tick. */
      let tierTimer
      /** Whether an order was ever written, so an empty tier can clear it once and then stay quiet. */
      let hasWrittenOrder = false
      /** The last order written per account key; an unchanged tier touches nothing. */
      const lastOrderByKey = new Map()

      /** The sidebar's workspace snapshot, or undefined on a build without the service. */
      function workspaceSnapshot() {
        try {
          return ctx.uiWorkspace?.workspaces?.list?.getSnapshot?.()
        } catch {
          return undefined
        }
      }

      /** True when two id arrays are identical, so a no-op sync never reorders anything. */
      function sameOrder(left, right) {
        if (left.length !== right.length) return false
        for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false
        return true
      }

      /** Recompute the tier; only a membership change schedules a write. */
      function updateTier(wanted) {
        const next = tier.filter((sessionId) => wanted.has(sessionId))
        for (const sessionId of wanted) if (!next.includes(sessionId)) next.push(sessionId)
        if (sameOrder(next, tier)) return
        tier = next
        scheduleOrderWrite()
      }

      /** Coalesce a burst of status ticks into one write. */
      function scheduleOrderWrite() {
        if (tierTimer !== undefined) return
        tierTimer = setTimeout(() => {
          tierTimer = undefined
          writeOrder()
        }, ORDER_SETTLE_MS)
      }

      /**
       * Seat the tier directly below the manual pins in every group. Only the
       * tier ids are written, so everything else keeps falling back to recency:
       * the result reads like the "most recent" sort with a needs-you band.
       */
      function writeOrder() {
        const view = ctx.uiWorkspace?.view
        if (typeof view?.setSessionOrder !== "function") return
        const snapshot = workspaceSnapshot()
        const list = ctx.sessions.list.getSnapshot()
        if (snapshot === undefined || list?.phase !== "ready") return
        // The workspace registry hydrates separately; writing before it is ready
        // would file every session under "" and then rewrite them a moment later.
        if (snapshot.phase !== "ready" || snapshot.state === "loading") return
        const archived = new Set(Array.isArray(snapshot.archivedSessionIds) ? snapshot.archivedSessionIds : [])
        const live = tier.filter((sessionId) => !archived.has(sessionId))
        const active = preferences.orderAttention && live.length > 0
        if (!active && !hasWrittenOrder) return
        const accounted = new Set()
        const groups = []
        for (const item of Array.isArray(snapshot.items) ? snapshot.items : []) {
          const memberIds = Array.isArray(item?.sessionIds) ? item.sessionIds : []
          for (const sessionId of memberIds) accounted.add(sessionId)
          groups.push([item?.workspaceId ?? "", memberIds])
        }
        const ids = Array.isArray(list.ids) ? list.ids : []
        const known = (sessionId) => list.byId?.[sessionId] !== undefined
        groups.push(["", ids.filter((sessionId) => known(sessionId) && !accounted.has(sessionId))])
        groups.push([FLAT_ORDER_KEY, ids.filter(known)])
        for (const [key, memberIds] of groups) {
          const members = new Set(memberIds)
          const order = active ? live.filter((sessionId) => members.has(sessionId)) : []
          const signature = order.join("\n")
          // Never touch a group this plugin has not seated before: writing an
          // empty order there would wipe the user's own drag arrangement.
          if (lastOrderByKey.get(key) === signature) continue
          if (signature === "" && !lastOrderByKey.has(key)) continue
          try {
            view.setSessionOrder(key, order, {})
            lastOrderByKey.set(key, signature)
          } catch {
            /* a view store that refuses the write keeps its own order */
          }
        }
        hasWrittenOrder = active
      }

      /** The last banner attempt and its outcome — Windows has several ways to swallow it. */
      let lastNotify
      /** The last banner click and what it managed to do — Windows/macOS differ here. */
      let lastClick
      let retryTimer
      let checking = false
      let acknowledged = 0
      let nativeStatus = windowsDesktop ? "starting" : desktop ? "electron" : "browser"
      let audio
      const banners = new Set()
      const buffers = new Map()
      const reports = []
      const cueFor = kind => kind === "pending" ? "pending" : kind === "error" || kind.startsWith("complete:") ? "error" : "complete"

      function loadCue(cue) {
        if (!buffers.has(cue)) {
          const request = fetch(`/cecilylove-desktop-notify/sound?cue=${cue}`).then(async response => {
            if (!response.ok) throw new Error("missing cue")
            return audio.decodeAudioData(await response.arrayBuffer())
          }).catch(() => { buffers.delete(cue); return undefined })
          buffers.set(cue, request)
        }
        return buffers.get(cue)
      }

      // Prepare but never start audio before the chosen banner path accepts it.
      async function makeChime(kind) {
        if (!desktop || !preferences.sound || typeof window.AudioContext !== "function" || typeof fetch !== "function") return
        const cue = cueFor(kind)
        let timer
        try {
          audio ??= new window.AudioContext()
          const [buffer] = await Promise.race([
            Promise.all([loadCue(cue), audio.state === "suspended" ? audio.resume() : undefined]),
            new Promise(resolve => { timer = setTimeout(() => resolve([]), 350) }),
          ])
          if (!buffer || externalStopped || audio.state !== "running") return
          return trace => {
            const mark = status => {
              trace.sound = status
              if (windowsDesktop && !externalStopped) {
                reports.push(`${cue}:${status}`)
                if (reports.length > 12) reports.shift()
              }
            }
            if (audio.state !== "running" || externalStopped) return mark("unavailable")
            try {
              const source = audio.createBufferSource()
              source.buffer = buffer
              source.connect(audio.destination)
              source.onended = () => { source.disconnect(); mark("ended") }
              source.start()
              mark("started")
            } catch { mark("failed") }
          }
        } catch { return undefined } finally { clearTimeout(timer) }
      }

      async function requestRaise(click) {
        if (!desktop || externalStopped) return
        click.raise = "requested"
        try {
          const response = await fetch("/cecilylove-desktop-notify/raise", { method: "POST", headers: desktopHeaders })
          click.raise = response.ok ? "accepted" : `HTTP ${response.status}`
        } catch { click.raise = "unavailable" }
      }

      function activate(kind, sessionId, raise = false) {
        if (externalStopped) return
        clearTimeout(retryTimer)
        const click = lastClick = { kind, sessionId, at: new Date().toISOString(), focused: windowFocused() && windowVisible() }
        if (raise && !click.focused) void requestRaise(click)
        try { window.focus() } catch { /* Desktop also raises its own native window. */ }
        const selected = () => Object.values(ctx.sessions.list.getSnapshot().byId ?? {}).find(isViewed)?.id
        const before = selected()
        if (sessionId) click.opened = openSessionTarget(sessionId)
        const verify = (attempt) => {
          if (externalStopped || lastClick !== click) return
          const current = selected()
          click.focused = windowFocused() && windowVisible()
          if (sessionId) click.verified = current === sessionId
          if (attempt === 3 || (click.focused && (!sessionId || click.verified)) ||
              (current && current !== before && current !== sessionId)) return
          retryTimer = setTimeout(() => {
            if (externalStopped || lastClick !== click) return
            const active = selected()
            if (sessionId && !click.verified && active !== sessionId && (!active || active === before)) click.retried = openSessionTarget(sessionId)
            if (click.verified && active && active !== sessionId) return
            verify(attempt + 1)
          }, [150, 350, 700][attempt])
        }
        verify(0)
      }

      async function checkActivation() {
        if (!windowsDesktop || checking || externalStopped || !preferences.notifications) return
        checking = true
        try {
          const headers = { ...desktopHeaders, "x-dsh-notify-ack": String(acknowledged), "x-dsh-notify-version": VERSION }
          if (reports.length) headers["x-dsh-notify-audio"] = reports.shift()
          const response = await fetch(windowsPath, { headers, cache: "no-store" })
          nativeStatus = response.ok ? "connected" : `HTTP ${response.status}`
          if (!response.ok) return
          const target = await response.json()
          if (target?.sequence && target.sequence !== acknowledged) {
            activate(target.kind, target.sessionId)
            acknowledged = target.sequence
          }
        } catch { nativeStatus = "unavailable" } finally { checking = false }
      }

      /** Record why a banner did or did not reach the OS. */
      function recordNotify(entry) {
        lastNotify = {
          at: new Date().toISOString(),
          permission: typeof Notification === "undefined" ? "unavailable" : Notification.permission,
          ...entry,
        }
      }

      /** Write the Dock badge only when the number actually changes. */
      function applyBadge() {
        if (!canBadge()) return
        const value = preferences.badge && attention.size > 0 ? attention.size : 0
        if (value === lastBadge) return
        lastBadge = value
        try {
          if (value > 0) void navigator.setAppBadge(value)
          else void navigator.clearAppBadge()
        } catch {
          /* a renderer without badge support keeps running without one */
        }
      }

      /**
       * Open one session in the main view. `uiWorkspace` is the service the sidebar
       * uses; older builds may only expose it through `ctx.get`, so try both and
       * report what happened instead of swallowing a failure.
       */
      function openSessionTarget(sessionId) {
        if (typeof sessionId !== "string" || sessionId === "") return { ok: false, attempts: ["empty session id"] }
        const candidates = []
        try {
          if (typeof ctx.uiWorkspace?.openSession === "function") candidates.push(["ctx.uiWorkspace (injected)", ctx.uiWorkspace])
        } catch (error) {
          candidates.push(["ctx.uiWorkspace", `unavailable: ${String(error)}`])
        }
        try {
          if (ctx.uiWorkspace !== undefined) candidates.push(["ctx.uiWorkspace", ctx.uiWorkspace])
        } catch {
          candidates.push(["ctx.uiWorkspace", "unavailable"])
        }
        try {
          const resolved = typeof ctx.get === "function" ? ctx.get("uiWorkspace") : undefined
          if (resolved !== undefined) candidates.push(["ctx.get('uiWorkspace')", resolved])
        } catch {
          candidates.push(["ctx.get('uiWorkspace')", "unavailable"])
        }
        const attempts = []
        for (const [name, service] of candidates) {
          if (typeof service?.openSession !== "function") {
            attempts.push(`${name}: no openSession`)
            continue
          }
          try {
            service.openSession(sessionId)
            return { ok: true, via: name, attempts }
          } catch (error) {
            attempts.push(`${name}: ${String(error)}`)
          }
        }
        if (candidates.length === 0) attempts.push("uiWorkspace service is not reachable")
        return { ok: false, attempts }
      }

      /**
       * Banners requested by other tools: the Host half accepts POSTs on a
       * loopback route and this half drains them over the app protocol, so the
       * banner is a real DeepSeek Harness notification rather than a script
       * host's.
       */
      const EXTERNAL_PENDING_PATH = "/cecilylove-desktop-notify/pending"
      let externalTimer
      let externalStopped = false
      // Initialize Web Audio inside a real user gesture, while the window is
      // active. Decode the local files silently; never play a preview on input.
      ctx.effect(() => {
        if (!desktop || !preferences.notifications || !preferences.sound || typeof window.AudioContext !== "function" || typeof fetch !== "function") return
        const detach = () => {
          window.removeEventListener("pointerdown", prepare, true)
          window.removeEventListener("keydown", prepare, true)
        }
        const prepare = () => {
          try {
            audio ??= new window.AudioContext()
            if (audio.state === "suspended") void audio.resume().catch(() => {})
            if (audio.state === "running") detach()
            for (const cue of ["complete", "pending", "error"]) void loadCue(cue)
          } catch { /* No usable audio device; retain the fallback path. */ }
        }
        window.addEventListener("pointerdown", prepare, true)
        window.addEventListener("keydown", prepare, true)
        return detach
      }, `${NS}: prepare audio`)
      const showExternal = (item) => {
        const title = typeof item?.title === "string" && item.title !== "" ? item.title : "DeepSeek Harness"
        const body = typeof item?.body === "string" ? item.body.slice(0, 200) : ""
        notify("external", typeof item?.sessionId === "string" && item.sessionId ? item.sessionId : null, title, body)
      }
      const pollExternal = async () => {
        if (externalStopped || typeof fetch !== "function") return
        void checkActivation()
        try {
          const response = await fetch(EXTERNAL_PENDING_PATH, {
            headers: { accept: "application/json", ...(desktop ? desktopHeaders : {}) },
            cache: "no-store",
          })
          if (!response.ok) return
          const items = await response.json()
          for (const item of Array.isArray(items) ? items : []) showExternal(item)
        } catch {
          /* no Host half, or this build does not proxy the path */
        }
      }
      if (preferences.notifications) {
        externalTimer = setInterval(() => { void pollExternal() }, 2500)
        // Node-style timers can hold a process open; the renderer's cannot.
        externalTimer?.unref?.()
        void pollExternal()
      }

      /**
       * Post the completion banner, worded by the turn's real ending when the
       * Host can still answer for it. A blocked, max-tokens or aborted turn is
       * not "finished", and calling it that is what makes the banner wrong.
       */
      function deliverCompletion(sessionId, state, table, name, failed) {
        const run = state.run
        const duration = durationText(Date.now() - run.startedAt, languageOf())
        const deliver = (end) => {
          if (previous.get(sessionId) !== state || run.failed) return
          if (Number.isSafeInteger(end?.turn)) {
            // Lookups from back-to-back runs can resolve out of order.
            const recent = (state.recentTurns ??= [])
            if (recent.includes(end.turn)) return
            recent.push(end.turn)
            if (recent.length > 8) recent.shift()
          }
          const kind = end?.kind
          if (kind === "error" || (!kind && failed)) {
            if (state.run === run) onAgentError(sessionId, "")
            return
          }
          if (!preferences.notifyComplete || kind === "forked" || kind === "interrupted") return
          if (!desktop && end?.desktopActive && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(window.location?.hostname)) return
          const post = (type, title, text) => notify(type, sessionId, title, bodyText(text, preferences.maxBodyChars), end?.turn)
          if (kind === "blocked") return post("complete:blocked", table.blockedTitle, table.blocked(name))
          if (kind === "max-tokens") return post("complete:max-tokens", table.maxTokensTitle, table.maxTokens(name))
          if (kind === "aborted") return post("complete:aborted", table.abortedTitle, table.aborted(name))
          post("complete", preferences.titleComplete || table.completeTitle, table.complete(name, duration))
        }
        if (typeof fetch !== "function") return deliver()
        void lookupTurnEnd(sessionId).then(deliver)
      }

      /** Post one banner; clicking it opens the session and raises the window. */
      async function notify(kind, sessionId, title, body, turn) {
        if (externalStopped) return
        if (!preferences.notifications) {
          recordNotify({ kind, sessionId, result: "skipped: preferences.notifications=false" })
          return
        }
        const chime = desktop && preferences.sound && canNotify() ? await makeChime(kind) : undefined
        if (externalStopped) return
        if (windowsDesktop && typeof fetch === "function" && (typeof Notification === "undefined" || Notification.permission !== "denied")) {
          try {
            const response = await fetch(windowsPath, {
              method: "POST", headers: { ...desktopHeaders, "content-type": "application/json" },
              body: JSON.stringify({ kind, sessionId, title, body, sound: preferences.sound, rendererAudio: !!chime, turn }),
            })
            const { result, audio: owner } = response.ok ? await response.json() : { result: "failed" }
            if (["posted", "clicked", "closed", "disabled", "duplicate"].includes(result)) {
              recordNotify({ kind, sessionId, title, body, via: "windows", result, cue: cueFor(kind), sound: owner })
              if (!externalStopped && result === "posted" && owner === "renderer") chime?.(lastNotify)
              return
            }
          } catch {
            // A dropped response is not evidence that a native post failed.
            if (nativeStatus === "connected") {
              recordNotify({ kind, sessionId, result: "unknown: lost native response" })
              return
            }
          }
          if (externalStopped) return
        }
        if (!canNotify()) {
          const permission = typeof Notification === "undefined" ? "unavailable" : Notification.permission
          recordNotify({ kind, sessionId, result: `skipped: Notification permission=${permission}` })
          return
        }
        let notification
        try {
          // No `tag`: Windows 11 silently drops web notifications
          // whose tag is longer than ~34 characters (electron/electron#40433), and
          // a long per-session tag was exactly what this used to pass. Deduplicate
          // before delivery instead of relying on the OS to replace a banner.
          notification = new Notification(title, !preferences.sound || chime ? { body, silent: true } : { body })
        } catch (error) {
          recordNotify({ kind, sessionId, result: `threw: ${String(error)}` })
          return
        }
        const via = desktop ? "electron" : "browser"
        recordNotify({ kind, sessionId, title, body, via, result: "requested", cue: cueFor(kind), sound: !preferences.sound ? "muted" : chime ? "pending" : "system" })
        const trace = lastNotify
        banners.add(notification)
        if (banners.size > 64) {
          const oldest = banners.values().next().value
          banners.delete(oldest)
          try { oldest.close() } catch { /* already dismissed */ }
        }
        notification.onshow = () => {
          notification.onshow = null
          if (externalStopped || !banners.has(notification)) return
          trace.result = "shown"
          chime?.(trace)
        }
        notification.onerror = () => {
          trace.result = "failed"
          banners.delete(notification)
        }
        notification.onclose = () => banners.delete(notification)
        notification.onclick = () => {
          if (externalStopped || !banners.delete(notification)) return
          activate(kind, sessionId, true)
          try {
            notification.close()
          } catch {
            /* already gone */
          }
        }
      }

      /** Record one attention fact and drop the session's badge entry when it empties. */
      function setAttention(sessionId, patch) {
        const entry = { ...(attention.get(sessionId) ?? {}), ...patch }
        for (const key of Object.keys(entry)) {
          if (entry[key] === undefined) delete entry[key]
        }
        if (Object.keys(entry).length === 0) attention.delete(sessionId)
        else attention.set(sessionId, entry)
      }

      /** Recompute notifications, attention entries, and the badge from live status. */
      function sync() {
        const statuses = ctx.uiSession.sessionStatus.getSnapshot()
        const summaries = ctx.sessions.list.getSnapshot().byId ?? {}
        const seen = new Set()
        /** Sessions that should sit at the top of their group. */
        const wanted = new Set()

        for (const [sessionId, status] of statuses) {
          const summary = summaries[sessionId]
          if (preferences.excludeSubagents && isSubagent(summary)) {
            attention.delete(sessionId)
            previous.delete(sessionId)
            continue
          }
          seen.add(sessionId)
          // The first sighting of a session only records the baseline: every
          // unread completion and every waiting approval that already existed
          // when the window (re)loaded would otherwise fire as a fresh edge,
          // one burst of banners per launch.
          const observed = previous.has(sessionId)
          const state = previous.get(sessionId) ?? {}
          const entry = attention.get(sessionId) ?? {}
          const looking = isLooking(summary)
          const completed = status?.completionUnread === true
          const pendingKind = pendingKindOf(status)
          // Only an explicit stop ends an observed run. Reading, blurring and
          // manual unread changes must never synthesize a completion.
          const running = status?.running ?? state.running ?? false
          const started = running && !state.running
          if (started) state.run = { startedAt: Date.now(), failed: false }
          const completionEdge = state.running === true && !running && !state.run.failed
          const pendingEdge = observed && pendingKind !== undefined && pendingKind !== state.pendingKind
          state.running = running
          state.pendingKind = pendingKind
          previous.set(sessionId, state)

          const table = copy(languageOf())
          const name = sessionName(summary, preferences.maxBodyChars)

          if (looking) {
            // Reading the session drops every fact for it, so the badge falls back.
            attention.delete(sessionId)
          } else {
            if (preferences.notifyPending && pendingEdge) {
              const tool = pendingKind === "approval" ? pendingToolName(status) : ""
              const body = pendingKind === "approval"
                ? table.approval(name, tool)
                : pendingKind === "plan-review"
                  ? table.plan(name)
                  : table.question(name)
              const title = preferences.titlePending || (pendingKind === "approval" ? table.approvalTitle : pendingKind === "plan-review" ? table.planTitle : table.questionTitle)
              notify("pending", sessionId, title, bodyText(body, preferences.maxBodyChars))
            }
            setAttention(sessionId, {
              // Sticky until you look at the session: the edge is the trigger,
              // the unread fact is what keeps the red dot alive.
              completed: completionEdge || completed || entry.completed === true ? true : undefined,
              pendingKind,
              // A new turn clears the failure recorded for the previous one.
              error: started ? undefined : entry.error,
            })
          }

          // Only what is still in flight is seated: a running turn, a question
          // waiting on you, or a failure. An unread completion stays in the
          // badge instead — promoting it would move the list every time you
          // read a session, and it is exactly what made the band churn.
          // Focus is deliberately not part of this: a running turn keeps its
          // seat while you tab away, so the band never reshuffles on blur.
          const current = attention.get(sessionId) ?? {}
          if (running || pendingKind !== undefined || current.error !== undefined) {
            wanted.add(sessionId)
          }

          if (completionEdge && (!looking || preferences.notifyViewed) && (preferences.notifyComplete || preferences.notifyError)) {
            deliverCompletion(sessionId, state, table, name, status?.completionFailed === true)
          }
        }

        for (const sessionId of [...attention.keys()]) if (!seen.has(sessionId)) attention.delete(sessionId)
        for (const sessionId of [...previous.keys()]) if (!seen.has(sessionId)) {
          previous.delete(sessionId)
        }
        updateTier(wanted)
        applyBadge()
      }

      /** A live agent failure: same banner + badge treatment as the three status facts. */
      function onAgentError(sessionId, message) {
        if (typeof sessionId !== "string" || sessionId === "") return
        const summaries = ctx.sessions.list.getSnapshot().byId ?? {}
        const summary = summaries[sessionId]
        if (preferences.excludeSubagents && isSubagent(summary)) return
        const run = previous.get(sessionId)?.run
        if (run?.failed) return
        if (run) run.failed = true
        if (isLooking(summary)) return
        const table = copy(languageOf())
        const raw = typeof message === "string" ? message.trim() : ""
        const text = bodyText(raw, preferences.maxBodyChars)
        const before = attention.get(sessionId) ?? {}
        setAttention(sessionId, { error: text === "" ? "中断" : text })
        if (preferences.notifyError && before.error !== text) {
          const title = preferences.titleError || table.errorTitle
          const body = bodyText(table.error(sessionName(summary, preferences.maxBodyChars), text), preferences.maxBodyChars)
          notify("error", sessionId, title, body)
        }
        applyBadge()
      }

      ctx.effect(() => {
        const offStatus = ctx.uiSession.sessionStatus.subscribe(sync)
        const offList = ctx.sessions.list.subscribe(sync)
        sync()
        return () => {
          offStatus()
          offList()
          previous.clear()
        }
      }, `${NS}: status watch`)

      /*
       * Focus and visibility changes can update the unread flag. Re-evaluate
       * the badge without treating that flag as a new turn ending.
       */
      ctx.effect(() => {
        const reevaluate = () => {
          sync()
          if (windowFocused() && windowVisible()) void checkActivation()
        }
        const bindings = []
        const bind = (target, names) => {
          try {
            for (const name of names) target.addEventListener(name, reevaluate)
            bindings.push([target, names])
          } catch {
            /* a target without listeners simply keeps the last known state */
          }
        }
        bind(window, ["focus", "blur"])
        bind(document, ["visibilitychange"])
        return () => {
          for (const [target, names] of bindings) {
            try {
              for (const name of names) target.removeEventListener(name, reevaluate)
            } catch {
              /* already detached */
            }
          }
        }
      }, `${NS}: focus watch`)

      ctx.effect(() => {
        let remote
        try {
          remote = ctx.get === undefined ? ctx.remote : ctx.get("remote")
        } catch {
          remote = undefined
        }
        if (remote === undefined || typeof remote.$on !== "function") return
        const off = remote.$on("api-session/error", onAgentError)
        return () => {
          if (typeof off === "function") off()
        }
      }, `${NS}: failure watch`)

      ctx.effect(() => () => {
        externalStopped = true
        clearInterval(externalTimer)
        clearTimeout(retryTimer)
        for (const banner of banners) {
          try { banner.close() } catch { /* already dismissed */ }
        }
        banners.clear()
        buffers.clear()
        void audio?.close().catch(() => {})
      }, `${NS}: external interface release`)

      ctx.effect(() => () => {
        try {
          if (canBadge()) void navigator.clearAppBadge()
        } catch {
          /* nothing to clear */
        }
      }, `${NS}: badge release`)

      /* Give the sidebar back the order this plugin took when it unloads. */
      ctx.effect(() => () => {
        clearTimeout(tierTimer)
        const view = ctx.uiWorkspace?.view
        if (typeof view?.setSessionOrder !== "function") return
        for (const [key, signature] of lastOrderByKey) {
          if (signature === "") continue
          try {
            view.setSessionOrder(key, [], {})
          } catch {
            /* a torn-down view keeps whatever it had */
          }
        }
        lastOrderByKey.clear()
      }, `${NS}: order release`)

      /*
       * Diagnostic surface for DevTools (⌘⌥I):
       *   __CECILYLOVE_DESKTOP_NOTIFY__.capabilities()      — what this renderer supports
       *   __CECILYLOVE_DESKTOP_NOTIFY__.state()             — live attention + badge
       *   __CECILYLOVE_DESKTOP_NOTIFY__.simulateComplete()  — banner + badge, end to end
       *   __CECILYLOVE_DESKTOP_NOTIFY__.reset()             — undo the simulation
       */
      const diagnostics = {
        version: VERSION,
        capabilities() {
          return {
            platform: (() => {
              try {
                return navigator.userAgentData?.platform ?? navigator.platform ?? "unknown"
              } catch {
                return "unknown"
              }
            })(),
            notification: typeof Notification === "undefined" ? "unavailable" : Notification.permission,
            nativeStatus,
            badge: canBadge(),
            remote: (() => {
              try {
                return ctx.get === undefined ? typeof ctx.remote : typeof ctx.get("remote")
              } catch {
                return "unavailable"
              }
            })(),
            workspace: (() => {
              try {
                if (typeof ctx.uiWorkspace?.openSession === "function") return "available"
                return "missing"
              } catch (error) {
                return `unavailable: ${String(error)}`
              }
            })(),
            preferences,
          }
        },
        state() {
          return {
            badge: lastBadge ?? 0,
            attention: [...attention.entries()].map(([sessionId, entry]) => ({ sessionId, ...entry })),
            tracked: [...previous.keys()],
            order: [...tier],
            lastNotify: lastNotify ?? null,
            lastClick: lastClick ?? null,
          }
        },
        /** Which sessions the plugin seats under the pins, and in what order. */
        orderState() {
          return {
            enabled: preferences.orderAttention,
            tier: [...tier],
            written: Object.fromEntries([...lastOrderByKey].map(([key, value]) => [key, value === "" ? 0 : value.split("\n").length])),
          }
        },
        /** Drop the whole tier; the next settle clears it from the sidebar. */
        clearOrder() {
          tier = []
          scheduleOrderWrite()
          return this.orderState()
        },
        simulateComplete(sessionId = "cecilylove-desktop-notify-simulation") {
          const table = copy(languageOf())
          setAttention(sessionId, { completed: true })
          notify("complete", sessionId, preferences.titleComplete || table.completeTitle, table.complete("", durationText(12000, languageOf())))
          applyBadge()
          return this.state()
        },
        reset() {
          attention.clear()
          lastBadge = undefined
          applyBadge()
          return this.state()
        },
        testBadge(count = 3) {
          if (!canBadge()) return "navigator.setAppBadge 不可用"
          try {
            void navigator.setAppBadge(count)
            return `ok: ${count}`
          } catch (error) {
            return String(error)
          }
        },
        testNotification() {
          if (!canNotify()) {
            return `Notification 不可用（${typeof Notification === "undefined" ? "undefined" : Notification.permission}）`
          }
          try {
            const probe = new Notification("DSH 通知自检", { body: "这条来自插件自检，不是任务通知" })
            probe.onclick = () => window.focus()
            return "ok"
          } catch (error) {
            return String(error)
          }
        },
        /**
         * One-line support report: version, capabilities, live state, and what the
         * last banner click actually did. Copied to the clipboard when possible.
         */
        report() {
          const payload = {
            version: VERSION,
            capabilities: this.capabilities(),
            state: this.state(),
            window: { focus: windowFocused(), visible: windowVisible(), visibility: (() => {
              try {
                return typeof document === "undefined" ? "unknown" : document.visibilityState ?? "unknown"
              } catch {
                return "unknown"
              }
            })() },
          }
          const text = JSON.stringify(payload, null, 2)
          try {
            navigator.clipboard?.writeText?.(text)?.catch?.(() => {})
          } catch {
            /* clipboard is optional */
          }
          return text
        },
        /** Try to open a session directly, the same way a banner click does. */
        openSession(sessionId) {
          const result = openSessionTarget(String(sessionId ?? ""))
          try {
            window.focus()
          } catch {
            /* focus is best effort */
          }
          return result
        },
        /** Test the actual notification path against a real session. */
        async testNotifyPath(sessionId = Object.values(ctx.sessions.list.getSnapshot().byId ?? {}).find(isViewed)?.id ?? null) {
          await notify("probe", sessionId, "DSH 通知自检", sessionId ? "点击返回测试会话" : "点击返回 DSH")
          return lastNotify ?? null
        },
      }
      ctx.effect(() => {
        try {
          window.__CECILYLOVE_DESKTOP_NOTIFY__ = diagnostics
          console.info(`[${NS}] loaded — ${JSON.stringify(diagnostics.capabilities())}`)
        } catch {
          /* a locked-down window simply leaves the diagnostics unset */
        }
        return () => {
          if (window.__CECILYLOVE_DESKTOP_NOTIFY__ === diagnostics) delete window.__CECILYLOVE_DESKTOP_NOTIFY__
        }
      }, `${NS}: diagnostics`)
    }

    return { inject, apply }
  },
})
