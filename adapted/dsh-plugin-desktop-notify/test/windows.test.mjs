import assert from "node:assert/strict"
import { EventEmitter, once } from "node:events"
import { PassThrough } from "node:stream"
import { createWindowsBridge, startHelper } from "../lib/windows.js"

const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() })
const clicks = []
let raises = 0
const bridge = createWindowsBridge(target => clicks.push(target.sessionId), () => child, () => raises++)
const send = (sessionId, sound = true) => bridge.post({ title: "任务", body: "中文\n<&>", sessionId, sound, kind: "complete" })
const a = send("first")
const [, first, sound] = child.stdin.read().toString().split(" ")
const b = send("second", false)
const [, second, muted] = child.stdin.read().toString().split(" ")
assert.equal(sound, "1")
assert.equal(muted, "0")
assert.notEqual(first, second)
child.stdout.write(`posted ${first}\nposted ${second}\n`)
assert.equal(await a, "posted")
assert.equal(await b, "posted")
assert.equal(raises, 0)
child.stdout.write(`clicked ${second}\nclicked ${second}\nclicked ${first}\n`)
assert.deepEqual(clicks, ["second", "first"])
assert.equal(raises, 2)
const c = send("third")
child.emit("close")
assert.equal(await c, "failed")
bridge.dispose()

if (process.platform === "win32") {
  const worker = startHelper()
  const timer = setTimeout(() => worker.kill(), 10000)
  const encoded = Buffer.from("中文<&>测试").toString("base64")
  let output = ""
  worker.stdout.on("data", buf => { output += buf })
  worker.stderr.pipe(process.stderr)
  worker.stdin.end(`probe abc 0 ${encoded} ${encoded}\n`)
  const [code] = await once(worker, "close")
  clearTimeout(timer)
  assert.equal(code, 0)
  const [type, id, setting, payload] = output.trim().split(" ")
  assert.equal(type, "probe")
  assert.equal(id, "abc")
  const xml = Buffer.from(payload, "base64").toString()
  assert.match(xml, /中文&lt;&amp;&gt;测试/)
  assert.match(xml, /audio silent="true"/)
  console.log("WinRT probe (no popup):", setting)
}
console.log("Windows bridge: ok")
