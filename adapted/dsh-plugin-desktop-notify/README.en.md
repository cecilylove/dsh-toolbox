# Desktop notifications

`@cecilylove/dsh-plugin-desktop-notify` · [中文](README.md)

Desktop notifications and an app-icon badge for DSH: a finished turn, a pending approval or question, and a failure, with click-through back to that session.

## What it does

- **Turn finished** — one timed banner per observed background run. Focus and unread changes update the badge without replaying a completion.
- **You are needed** — a tool approval, a question, or a plan waiting for confirmation
- **Turn failed** — the error is summarised in the body
- **Badge** — the app icon carries the number of sessions that need you, cleared once you have looked
- **Click a notification** — it switches to that session instead of only raising the app

Subagent sessions are skipped by default.

## Install

In **Plugins → Add plugin**, paste this Git spec with `<SHA>` replaced by a full 40-character commit from this private repository:

```
git+https://github.com/cecilylove/dsh-toolbox.git#<SHA>&path:/adapted/dsh-plugin-desktop-notify
```

Enable Desktop notifications and follow the manager's reload instructions. Keep other notification plugins disabled to avoid duplicate banners and contention for the app badge or session order.

## Preferences

Stored in localStorage under `@cecilylove/dsh-plugin-desktop-notify:preferences`:

| Field | Default | Meaning |
| --- | --- | --- |
| `notifications` | `true` | Master switch |
| `notifyComplete` | `true` | Notify when a turn finishes |
| `notifyPending` | `true` | Notify for an approval / question / plan |
| `notifyError` | `true` | Notify when a turn fails |
| `notifyViewed` | `false` | Also notify for the session you are looking at |
| `badge` | `true` | Show the badge |
| `orderAttention` | `true` | seat what needs you below your pins (writes the view's order, never the pin state) |
| `excludeSubagents` | `true` | Ignore subagent sessions |
| `titleComplete` / `titlePending` / `titleError` | empty | Custom titles; empty keeps the built-in copy |
| `maxBodyChars` | `140` | Body length limit |

## Language

The copy follows DSH's language setting (Settings → General → Language): Chinese
by default, English once the app is switched.

## Self-check

From the renderer console:

```js
__CECILYLOVE_DESKTOP_NOTIFY__.capabilities()
__CECILYLOVE_DESKTOP_NOTIFY__.state()
__CECILYLOVE_DESKTOP_NOTIFY__.report()
```


## Notification interface for other tools

Scripts and cron jobs should only use the POST route. The renderer uses the two GET routes.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/cecilylove-desktop-notify/request` | Post one notification: `{"title": "...", "body": "...", "sessionId": "optional"}` |
| `GET` | `/cecilylove-desktop-notify/turn?sessionId=...` | the renderer asks how the last turn ended (callers do not need it) |
| `GET` | `/cecilylove-desktop-notify/pending` | The renderer drains what is waiting (scripts do not call it) |

The address is written to `~/.dsh/cecilylove-desktop-notify.endpoint`, so callers never guess
the port:

```bash
curl -s "$(cat ~/.dsh/cecilylove-desktop-notify.endpoint)" \
  -H 'content-type: application/json' \
  -d '{"title":"BrowserOS needs you","body":"A takeover request is waiting"}'
```

Python:

```python
import json, pathlib, urllib.request

url = pathlib.Path.home().joinpath(".dsh/cecilylove-desktop-notify.endpoint").read_text().strip()
request = urllib.request.Request(
    url,
    data=json.dumps({"title": "BrowserOS needs you", "body": "A takeover request is waiting"}).encode(),
    headers={"content-type": "application/json"},
)
urllib.request.urlopen(request, timeout=3).read()
```

Notes:

- The banner is posted by **DSH itself** (attributed to DeepSeek Harness), not by
  a script host
- Clicking it raises the window; with `sessionId` it also switches to that session
- The endpoint URL carries a random token; post to the whole URL as printed, and
  requests without it (or cross-site ones) are refused. The renderer's `/pending`
  uses the Host's own login instead
- Reopening or reloading the window restores the badge but does not re-post
  banners for facts that were already there
- The interface binds loopback only; `enabled: false` switches
  off the osascript fallback, not the interface

## Known limits

- **Windows**: clicking a notification switches the session, but the window does
  not always come to the front — the AppUserModelID and a main-process focus
  channel are the desktop app's to provide
- **Attribution**: the notification centre shows DeepSeek Harness, because the
  banner is a renderer-side native notification
- **Host half** (`index.js`, an osascript fallback) is off by default; switch it on
  only when a renderer cannot post notifications

## Development

```bash
node test/client.test.mjs
node test/host.test.mjs
```

## License

[MIT](LICENSE) · [Attribution and sync history](UPSTREAM.md) · [Repository](https://github.com/cecilylove/dsh-toolbox)
