import { spawn } from "node:child_process"

// Only the packaged shell has the single-instance handler that restores the
// primary window. Never start a Node CLI or choose an app from request data.
export function activationCommand({ platform, execPath, versions } = process) {
  if (platform === "win32" && /[\\/]DeepSeek Harness\.exe$/i.test(execPath)) {
    return [execPath, ["dsh://open"]]
  }
  if (!versions?.electron) return
  if (platform === "darwin") {
    const bundle = execPath.match(/^(\/.*?\.app)\/Contents\//)?.[1]
    if (bundle) return ["/usr/bin/open", ["-a", bundle, "dsh://open"]]
  }
  if (platform === "linux" && execPath.startsWith("/") && !/\/(node|electron)$/i.test(execPath)) {
    return [execPath, ["dsh://open"]]
  }
}

export function raiseDesktop(runtime = process, launch = spawn) {
  const command = activationCommand(runtime)
  if (!command) return false
  const env = { ...runtime.env }
  delete env.ELECTRON_RUN_AS_NODE
  try {
    const child = launch(...command, { env, stdio: "ignore" })
    child.on("error", () => {})
    child.unref()
    return true
  } catch {
    return false
  }
}
