import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { raiseDesktop } from "./desktop.js"

// Compile the packaged source once per helper lifetime, not once per toast.
// No user content is ever interpolated into a command, path, or script.
const bootstrap = String.raw`
$ErrorActionPreference = 'Stop'
$opts = New-Object System.CodeDom.Compiler.CompilerParameters
$opts.GenerateInMemory = $true
foreach ($name in 'System.Runtime','System.Runtime.InteropServices.WindowsRuntime') {
  $null = $opts.ReferencedAssemblies.Add([Reflection.Assembly]::Load("$name, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a").Location)
}
$rt = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
$meta = "$env:SystemRoot\System32\WinMetadata"
$opts.ReferencedAssemblies.AddRange([string[]]@("$rt\System.Runtime.WindowsRuntime.dll", "$meta\Windows.UI.winmd", "$meta\Windows.Foundation.winmd", "$meta\Windows.Data.winmd", 'System.dll', 'System.Core.dll'))
$compiler = New-Object Microsoft.CSharp.CSharpCodeProvider
$result = $compiler.CompileAssemblyFromSource($opts, [IO.File]::ReadAllText($env:DSH_NOTIFY_SOURCE))
if ($result.Errors.HasErrors) { throw ($result.Errors -join '; ') }
$result.CompiledAssembly.GetType('DesktopToast')::Run()`

export function startHelper() {
  return spawn(join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", bootstrap], {
      windowsHide: true,
      env: { ...process.env, DSH_NOTIFY_SOURCE: fileURLToPath(new URL("Toast.cs", import.meta.url)) },
    })
}

export function createWindowsBridge(onClick, start = startHelper, raise = raiseDesktop, audioReport = () => {}) {
  let worker
  const pending = new Map()
  function forget(id, result) {
    const entry = pending.get(id)
    if (!entry) return
    clearTimeout(entry.timer)
    pending.delete(id)
    entry.resolve(result)
    if (result === "clicked") {
      onClick(entry.target)
      raise()
    }
  }
  function disconnect(child) {
    if (child !== worker) return
    worker = undefined
    for (const id of pending.keys()) forget(id, "failed")
    child.stdin.end()
    setTimeout(() => { if (child.exitCode === null) child.kill() }, 2000).unref()
  }
  function connect() {
    const child = start()
    worker = child
    child.stderr.resume()
    child.on("error", () => disconnect(child))
    child.stdin.on("error", () => disconnect(child))
    child.on("close", () => disconnect(child))
    createInterface({ input: child.stdout }).on("line", line => {
      const [event, id] = line.split(" ")
      if (child === worker && (event === "audio-ended" || event === "audio-failed")) {
        audioReport(event)
        return
      }
      const entry = pending.get(id)
      if (!entry || child !== worker) return
      if (event === "posted") {
        clearTimeout(entry.timer)
        entry.timer = setTimeout(() => drop(id), 3600000).unref()
        entry.resolve(event)
      } else if (["clicked", "closed", "disabled", "failed"].includes(event)) forget(id, event)
    })
    return child
  }
  function drop(id) {
    worker?.stdin.write(`drop ${id}\n`)
    forget(id, "closed")
  }
  return {
    post({ title, body, sound, ...target }) {
      const cue = target.kind === "pending" ? 2 : target.kind === "error" || target.kind?.startsWith("complete:") ? 3 : 1
      const child = worker ?? connect()
      const id = randomBytes(8).toString("hex")
      const encode = text => Buffer.from(text, "utf8").toString("base64")
      if (pending.size >= 64) drop(pending.keys().next().value)
      return new Promise(resolve => {
        const timer = setTimeout(() => disconnect(child), 8000).unref()
        pending.set(id, { resolve, timer, target })
        child.stdin.write(`post ${id} ${sound ? cue : 0} ${encode(title)} ${encode(body)}\n`)
      })
    },
    dispose() { if (worker) disconnect(worker) },
  }
}
