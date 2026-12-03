// Hooks for the native shell (src-tauri) that spawns this server as a child, switched on by THECOMPANY_SHELL=1:
// a machine-readable ready line, and a watchdog on stdin so the server never outlives the shell.

/** True only for THECOMPANY_SHELL=1. The environment is passed in, so tests never touch process.env. */
export const shellModeEnabled = (env: NodeJS.ProcessEnv) => env.THECOMPANY_SHELL === '1';

/**
 * The line the shell waits for once the server is listening. It names the port so the shell can tell its own child from a
 * foreign listener before it hands over the pairing secret. It never carries the secret, and it is not the localized banner.
 */
export const readyLine = (port: number) => JSON.stringify({ ready: true, port });

/**
 * Calls `onEnd` once when stdin ends or breaks. The shell holds our stdin pipe open for as long as it lives, so end-of-file
 * means the shell is gone (closed, crashed or killed) and the server should stop instead of running on, orphaned.
 */
export function installStdinWatchdog(stdin: NodeJS.ReadableStream, onEnd: () => void) {
  let called = false;
  const end = () => {
    if (called) return;
    called = true;
    onEnd();
  };
  stdin.on('end', end);
  stdin.on('close', end);
  stdin.on('error', end);
  stdin.resume();
}
