import assert from "node:assert/strict"
import { activationCommand, raiseDesktop } from "../lib/desktop.js"

const versions = { electron: "44.11.5" }
const env = { ELECTRON_RUN_AS_NODE: "1", DISPLAY: ":0" }
for (const [platform, execPath, expected] of [
  ["win32", "C:\\DSH\\DeepSeek Harness.exe", ["C:\\DSH\\DeepSeek Harness.exe", ["dsh://open"]]],
  ["darwin", "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness", ["/usr/bin/open", ["-a", "/Applications/DeepSeek Harness.app", "dsh://open"]]],
  ["linux", "/opt/DeepSeek Harness/deepseek-harness", ["/opt/DeepSeek Harness/deepseek-harness", ["dsh://open"]]],
]) {
  const runtime = { platform, execPath, versions, env }
  assert.deepEqual(activationCommand(runtime), expected)
  const calls = []
  assert.equal(raiseDesktop(runtime, (...args) => {
    calls.push(args)
    return { on() {}, unref() {} }
  }), true)
  assert.deepEqual(calls, [[...expected, { env: { DISPLAY: ":0" }, stdio: "ignore" }]])
  assert.equal(env.ELECTRON_RUN_AS_NODE, "1")
}
assert.equal(activationCommand({ platform: "linux", execPath: "/usr/bin/node", versions: {} }), undefined)
assert.equal(activationCommand({ platform: "darwin", execPath: "/usr/local/bin/node", versions }), undefined)
assert.equal(activationCommand({ platform: "freebsd", execPath: "/app", versions }), undefined)
assert.equal(activationCommand({ platform: "win32", execPath: "C:\\node.exe", versions }), undefined)
console.log("Desktop activation targets: ok")
