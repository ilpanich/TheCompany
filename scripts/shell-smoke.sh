#!/usr/bin/env bash
# End-to-end check of the native shell: launch the binary, wait until its window has loaded the office from its own Node
# child, check that the pairing secret appears nowhere it should not, then SIGTERM the shell and check the child stops.
#
#   bash scripts/shell-smoke.sh [path/to/thecompany]     (default: target/release/thecompany)
#   SMOKE_DISPLAY=native bash scripts/shell-smoke.sh     use the current display instead of xvfb-run
#
# The binary must be a production-mode build (cargo build --release --features custom-protocol) and the repo root must hold
# a built dist/ (the script runs `npm run build` when it is missing, so that / serves the office and not an error page).
set -euo pipefail

BIN="${1:-target/release/thecompany}"
fail() { echo "FAIL tracer: $*" >&2; exit 1; }

cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -x "$BIN" ] || fail "binary not found or not executable: $BIN"
BIN=$(readlink -f "$BIN")
if [ ! -f dist/index.html ]; then npm run build --silent || fail "npm run build failed"; fi

WORK=$(mktemp -d)
SHELL_PID=""
NODE_PID=""

# The process is alive and not a zombie (an orphan can wait for its reaper a moment).
alive() {
  [ -r "/proc/$1/stat" ] || return 1
  [ "$(sed 's/.*) //' "/proc/$1/stat" | cut -c1)" != "Z" ]
}

cleanup() {
  if [ -n "$NODE_PID" ] && alive "$NODE_PID"; then kill -KILL -- "-$NODE_PID" 2>/dev/null || kill -KILL "$NODE_PID" 2>/dev/null || true; fi
  if [ -n "$SHELL_PID" ] && alive "$SHELL_PID"; then kill -KILL "$SHELL_PID" 2>/dev/null || true; fi
  wait 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# The shell creates the data directory itself (mode 0700), so a fresh path exercises that too.
export THECOMPANY_DIR="$WORK/data"
LOG="$THECOMPANY_DIR/shell.log"

# exec keeps the recorded pid the shell's own, under xvfb-run or not.
LAUNCH='echo $$ > "$1/shell.pid"; exec "$2"'
if [ "${SMOKE_DISPLAY:-xvfb}" = "native" ]; then
  bash -c "$LAUNCH" _ "$WORK" "$BIN" >"$WORK/shell.out" 2>&1 &
else
  # GTK prefers Wayland when WAYLAND_DISPLAY is set, which would open the window on the real session instead of the virtual one
  env -u WAYLAND_DISPLAY GDK_BACKEND=x11 xvfb-run -a bash -c "$LAUNCH" _ "$WORK" "$BIN" >"$WORK/shell.out" 2>&1 &
fi
LAUNCHER_PID=$!

for _ in $(seq 1 100); do [ -s "$WORK/shell.pid" ] && break; sleep 0.1; done
[ -s "$WORK/shell.pid" ] || fail "the shell did not start; output: $(tail -n 5 "$WORK/shell.out" 2>/dev/null)"
SHELL_PID=$(cat "$WORK/shell.pid")

# 1. the window loaded the office from the child (the final URL after /pair redirects to /, without a query string)
loaded=""
for _ in $(seq 1 180); do
  if [ -f "$LOG" ] && grep -Eq 'page-loaded http://127\.0\.0\.1:[0-9]+/$' "$LOG"; then loaded=1; break; fi
  kill -0 "$LAUNCHER_PID" 2>/dev/null || fail "the shell exited before the office loaded; output: $(tail -n 5 "$WORK/shell.out" 2>/dev/null)"
  sleep 0.5
done
[ -n "$loaded" ] || fail "no 'page-loaded http://127.0.0.1:PORT/' line in shell.log after 90 s; log: $(cat "$LOG" 2>/dev/null)"

# 2. the secret is the server's own file, and it is nowhere else
[ -s "$THECOMPANY_DIR/secret" ] || fail "the secret file is missing under the data directory"
SECRET=$(tr -d '[:space:]' < "$THECOMPANY_DIR/secret")
[ -n "$SECRET" ] || fail "the secret file is empty"
if grep -qF "$SECRET" "$LOG"; then fail "the pairing secret appears in shell.log"; fi
if grep -qF "$SECRET" "$WORK/shell.out"; then fail "the pairing secret appears in the shell's output"; fi

NODE_PID=$(sed -n 's/.*node-ready port=[0-9]* pid=\([0-9][0-9]*\).*/\1/p' "$LOG" | tail -n 1)
[ -n "$NODE_PID" ] || fail "no node-ready line with a pid in shell.log"
alive "$NODE_PID" || fail "the node child $NODE_PID is not running"

for pid in "$SHELL_PID" "$NODE_PID"; do
  for file in cmdline environ; do
    if tr '\0' '\n' < "/proc/$pid/$file" | grep -qF "$SECRET"; then fail "the pairing secret appears in /proc/$pid/$file"; fi
  done
done

# 3. SIGTERM to the shell: the stdin pipe closes and the child's watchdog stops the server
kill -TERM "$SHELL_PID"
for _ in $(seq 1 150); do alive "$NODE_PID" || break; sleep 0.1; done
if alive "$NODE_PID"; then fail "the node child $NODE_PID survived SIGTERM of the shell for 15 s"; fi

echo "PASS tracer"
