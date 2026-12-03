#!/usr/bin/env bash
# End-to-end checks of the native shell. Each case launches the binary on its own temporary data directory (THECOMPANY_DIR)
# and prints `PASS <name>`:
#
#   tracer           the window loads the office from its own Node child, the pairing secret appears nowhere it should not,
#                    SIGTERM of the shell stops the child
#   kill-9           SIGKILL of the shell leaves no Node child behind (stdin watchdog), within 15 s
#   lock             a second shell on a data directory in use exits with code 2 and starts no Node child
#   port-reuse       after a quit and relaunch on the same data directory the bridge listens on the same port
#   server-failed    a Node that dies before its ready line is retried once, then the window shows the splash
#   node-missing     a Node that cannot run: the window shows the node-missing splash and no server is started
#   node-old         a Node older than 22.18: the window shows the node-old splash with the version it reported
#   data-dir         a relative THECOMPANY_DIR and a data directory that cannot be created: the window shows the data-dir
#                    splash with the path, no lock and no server, nothing is created in the working directory
#   navigation-guard a page on the bridge origin that tries to leave it (location change, new window) stays where it is and
#                    the attempt is logged as blocked; clicks on a new-window link hand https and mailto URLs to xdg-open
#                    (a stand-in that records its arguments) and drop an ftp URL
#   single-instance  a second launch of the default instance (no THECOMPANY_DIR) exits 0 and leaves the first running
#   wayland-app-id   (only when WAYLAND_DISPLAY is set) the window's Wayland app id is io.github.ilpanich.thecompany;
#                    prints `SKIP wayland-app-id` otherwise. Plan 01-41 is the binding measurement.
#
#   bash scripts/shell-smoke.sh [path/to/thecompany]     (default: target/release/thecompany)
#   SMOKE_DISPLAY=native bash scripts/shell-smoke.sh     use the current display instead of xvfb-run
#   SMOKE_CASES="lock kill-9" bash scripts/shell-smoke.sh   run only some cases
#
# The binary must be a production-mode build (cargo build --release --features custom-protocol) and the repo root must hold
# a built dist/ (the script runs `npm run build` when it is missing, so that / serves the office and not an error page).
# Windows open on a virtual display (xvfb-run) with WAYLAND_DISPLAY removed, except in the wayland-app-id case, which has to
# talk to a Wayland compositor: point WAYLAND_DISPLAY at a nested or virtual one to keep it off your own screen.
set -euo pipefail

BIN="${1:-target/release/thecompany}"
CASE="setup"
fail() { echo "FAIL $CASE: $*" >&2; exit 1; }

cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -x "$BIN" ] || fail "binary not found or not executable: $BIN"
BIN=$(readlink -f "$BIN")
if [ ! -f dist/index.html ]; then npm run build --silent || fail "npm run build failed"; fi

WORK=$(mktemp -d)
BUS_PID=""
# Every process this script started and has not yet seen end, so that a failure never leaves a shell or a server behind.
TRACKED_SHELLS=()
TRACKED_NODES=()

# The process is alive and not a zombie (an orphan can wait for its reaper a moment).
alive() {
  [ -r "/proc/$1/stat" ] || return 1
  [ "$(sed 's/.*) //' "/proc/$1/stat" 2>/dev/null | cut -c1)" != "Z" ]
}

reap() {
  local pid
  for pid in ${TRACKED_NODES[@]+"${TRACKED_NODES[@]}"}; do
    if alive "$pid"; then kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true; fi
  done
  for pid in ${TRACKED_SHELLS[@]+"${TRACKED_SHELLS[@]}"}; do
    if alive "$pid"; then kill -KILL "$pid" 2>/dev/null || true; fi
  done
  TRACKED_SHELLS=()
  TRACKED_NODES=()
}

cleanup() {
  reap
  if [ -n "$BUS_PID" ] && alive "$BUS_PID"; then kill "$BUS_PID" 2>/dev/null || true; fi
  wait 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# exec keeps the recorded pid the shell's own, under xvfb-run or not.
LAUNCH='echo $$ > "$1/shell.pid"; echo "$DISPLAY" > "$1/shell.display"; echo "${XAUTHORITY:-}" > "$1/shell.xauth"; exec "$2"'

# start_shell DIR [VAR=value ...]: launches the shell in the background with THECOMPANY_DIR=DIR/data and the extra
# variables, on a virtual display unless SMOKE_DISPLAY=native. Sets SHELL_PID (the shell's own pid) and LAUNCHER_PID.
start_shell() {
  local dir=$1
  shift
  mkdir -p "$dir"
  rm -f "$dir/shell.pid"
  if [ "${SMOKE_DISPLAY:-xvfb}" = "native" ]; then
    env THECOMPANY_DIR="$dir/data" "$@" bash -c "$LAUNCH" _ "$dir" "$BIN" >>"$dir/shell.out" 2>&1 &
  else
    # GTK prefers Wayland when WAYLAND_DISPLAY is set, which would open the window on the real session instead of the virtual one
    env -u WAYLAND_DISPLAY GDK_BACKEND=x11 THECOMPANY_DIR="$dir/data" "$@" xvfb-run -a bash -c "$LAUNCH" _ "$dir" "$BIN" >>"$dir/shell.out" 2>&1 &
  fi
  LAUNCHER_PID=$!
  for _ in $(seq 1 100); do [ -s "$dir/shell.pid" ] && break; sleep 0.1; done
  [ -s "$dir/shell.pid" ] || fail "the shell did not start; output: $(tail -n 5 "$dir/shell.out" 2>/dev/null)"
  SHELL_PID=$(cat "$dir/shell.pid")
  TRACKED_SHELLS+=("$SHELL_PID")
}

# wait_for DIR PATTERN SECONDS: waits for an extended-regex match in DIR/data/shell.log; fails if the launcher exits first.
wait_for() {
  local dir=$1 pattern=$2 seconds=$3
  for _ in $(seq 1 $((seconds * 2))); do
    if [ -f "$dir/data/shell.log" ] && grep -Eq "$pattern" "$dir/data/shell.log"; then return 0; fi
    kill -0 "$LAUNCHER_PID" 2>/dev/null || fail "the shell exited before '$pattern' appeared; output: $(tail -n 5 "$dir/shell.out" 2>/dev/null)"
    sleep 0.5
  done
  fail "no '$pattern' line in shell.log after $seconds s; log: $(cat "$dir/data/shell.log" 2>/dev/null)"
}

# wait_out DIR PATTERN SECONDS: waits for an extended-regex match in DIR/shell.out (the shell's stdout and stderr), for the
# cases that have no data directory and so no shell.log; fails if the launcher exits first.
wait_out() {
  local dir=$1 pattern=$2 seconds=$3
  for _ in $(seq 1 $((seconds * 2))); do
    if grep -Eq "$pattern" "$dir/shell.out" 2>/dev/null; then return 0; fi
    kill -0 "$LAUNCHER_PID" 2>/dev/null || fail "the shell exited before '$pattern' appeared; output: $(tail -n 5 "$dir/shell.out" 2>/dev/null)"
    sleep 0.5
  done
  fail "no '$pattern' line in the shell's output after $seconds s; output: $(tail -n 5 "$dir/shell.out" 2>/dev/null)"
}

# node_pid_of DIR: the last node pid the shell logged as ready.
node_pid_of() {
  local pid
  pid=$(sed -n 's/.*node-ready port=[0-9]* pid=\([0-9][0-9]*\).*/\1/p' "$1/data/shell.log" | tail -n 1)
  [ -n "$pid" ] || fail "no node-ready line with a pid in shell.log"
  TRACKED_NODES+=("$pid")
  echo "$pid"
}

# wait_gone PID SECONDS: true when the process is gone (or a zombie) within the time.
wait_gone() {
  for _ in $(seq 1 $(($2 * 10))); do alive "$1" || return 0; sleep 0.1; done
  return 1
}

want_case() { [ -z "${SMOKE_CASES:-}" ] || [[ " $SMOKE_CASES " == *" $1 "* ]]; }

case_tracer() {
  CASE=tracer
  local dir="$WORK/tracer" data="$WORK/tracer/data"
  start_shell "$dir"
  # 1. the window loaded the office from the child (the final URL after /pair redirects to /, without a query string)
  wait_for "$dir" 'page-loaded http://127\.0\.0\.1:[0-9]+/$' 90
  # 2. the secret is the server's own file, and it is nowhere else
  [ -s "$data/secret" ] || fail "the secret file is missing under the data directory"
  local secret
  secret=$(tr -d '[:space:]' < "$data/secret")
  [ -n "$secret" ] || fail "the secret file is empty"
  if grep -qF "$secret" "$data/shell.log"; then fail "the pairing secret appears in shell.log"; fi
  if grep -qF "$secret" "$dir/shell.out"; then fail "the pairing secret appears in the shell's output"; fi
  local node
  node=$(node_pid_of "$dir")
  alive "$node" || fail "the node child $node is not running"
  local pid file
  for pid in "$SHELL_PID" "$node"; do
    for file in cmdline environ; do
      if tr '\0' '\n' < "/proc/$pid/$file" | grep -qF "$secret"; then fail "the pairing secret appears in /proc/$pid/$file"; fi
    done
  done
  # WebKit keeps its storage in the data directory, not under the user's own XDG folders
  [ -d "$data/webview" ] || fail "no webview directory under the data directory"
  find "$data/webview" -mindepth 1 | grep -q . || fail "the webview directory under the data directory is empty"
  # 3. SIGTERM to the shell: the stdin pipe closes and the child's watchdog stops the server
  kill -TERM "$SHELL_PID"
  wait_gone "$node" 15 || fail "the node child $node survived SIGTERM of the shell for 15 s"
  echo "PASS tracer"
}

case_kill9() {
  CASE=kill-9
  local dir="$WORK/kill9"
  start_shell "$dir"
  wait_for "$dir" 'node-ready port=' 90
  local node
  node=$(node_pid_of "$dir")
  alive "$node" || fail "the node child $node is not running"
  # no chance to run any cleanup: the child must notice by itself that its parent is gone
  kill -KILL "$SHELL_PID"
  wait_gone "$node" 15 || fail "the node child $node survived SIGKILL of the shell for 15 s"
  echo "PASS kill-9"
}

case_lock() {
  CASE=lock
  local dir="$WORK/lock" rc=0
  start_shell "$dir"
  wait_for "$dir" 'node-ready port=' 90
  local node
  node=$(node_pid_of "$dir")
  # a second shell on the same data directory, in the foreground: it must give up by itself
  if [ "${SMOKE_DISPLAY:-xvfb}" = "native" ]; then
    timeout 15 env THECOMPANY_DIR="$dir/data" "$BIN" >"$dir/second.out" 2>&1 || rc=$?
  else
    timeout 15 env -u WAYLAND_DISPLAY GDK_BACKEND=x11 THECOMPANY_DIR="$dir/data" xvfb-run -a "$BIN" >"$dir/second.out" 2>&1 || rc=$?
  fi
  [ "$rc" = "2" ] || fail "the second shell exited with code $rc, expected 2 within 10 s; output: $(tail -n 5 "$dir/second.out")"
  [ "$(grep -c 'node-ready port=' "$dir/data/shell.log")" = "1" ] || fail "the second shell started a node child; log: $(cat "$dir/data/shell.log")"
  alive "$SHELL_PID" || fail "the first shell stopped"
  alive "$node" || fail "the first node child stopped"
  kill -TERM "$SHELL_PID"
  wait_gone "$node" 15 || fail "the node child $node survived SIGTERM of the shell for 15 s"
  echo "PASS lock"
}

case_port_reuse() {
  CASE=port-reuse
  local dir="$WORK/ports"
  start_shell "$dir"
  wait_for "$dir" 'node-ready port=' 90
  local node first
  node=$(node_pid_of "$dir")
  first=$(sed -n 's/.*node-ready port=\([0-9]*\) .*/\1/p' "$dir/data/shell.log" | tail -n 1)
  kill -TERM "$SHELL_PID"
  wait_gone "$node" 15 || fail "the node child $node survived SIGTERM of the shell for 15 s"
  [ -s "$dir/data/shell.json" ] || fail "shell.json was not written"
  # the same data directory again: the saved port is free once the first server is gone. The first run's log is set aside
  # so that the wait below sees only the second run's lines.
  mv "$dir/data/shell.log" "$dir/data/shell.log.first"
  start_shell "$dir"
  wait_for "$dir" 'node-ready port=' 90
  local second
  second=$(sed -n 's/.*node-ready port=\([0-9]*\) .*/\1/p' "$dir/data/shell.log" | tail -n 1)
  node=$(node_pid_of "$dir")
  [ "$first" = "$second" ] || fail "the port changed across a relaunch: $first, then $second"
  kill -TERM "$SHELL_PID"
  wait_gone "$node" 15 || fail "the node child $node survived SIGTERM of the shell for 15 s"
  echo "PASS port-reuse"
}

case_server_failed() {
  CASE=server-failed
  local dir="$WORK/failed"
  # a Node that reports a good version and then dies at once with an error line
  cat > "$WORK/dying-node" <<'EOF'
#!/bin/sh
if [ "$1" = "--version" ]; then echo v22.18.0; exit 0; fi
echo "smoke: the server cannot start" >&2
exit 1
EOF
  chmod +x "$WORK/dying-node"
  start_shell "$dir" THECOMPANY_NODE="$WORK/dying-node"
  wait_for "$dir" 'node-failed' 60
  local log="$dir/data/shell.log"
  grep -q 'node-exited-early attempt=1' "$log" || fail "no first attempt in shell.log: $(cat "$log")"
  grep -q 'node-exited-early attempt=2' "$log" || fail "no retry in shell.log: $(cat "$log")"
  # the window was sent to the splash in the failure state, with the server's first error line as detail
  local loaded=""
  for _ in $(seq 1 40); do
    if grep -Eq 'page-loaded tauri://localhost/index\.html\?state=server-failed&detail=smoke' "$log"; then loaded=1; break; fi
    sleep 0.5
  done
  [ -n "$loaded" ] || fail "the window did not show the server-failed splash; log: $(cat "$log")"
  grep -q 'smoke: the server cannot start' "$dir/shell.out" || fail "the server's stderr was not echoed"
  kill -TERM "$SHELL_PID"
  echo "PASS server-failed"
}

case_node_missing() {
  CASE=node-missing
  local dir="$WORK/node-missing"
  start_shell "$dir" THECOMPANY_NODE="$WORK/no-such-node"
  wait_for "$dir" 'page-loaded tauri://localhost/index\.html\?state=node-missing' 30
  local log="$dir/data/shell.log"
  grep -q 'node-unusable' "$log" || fail "no node-unusable line in shell.log: $(cat "$log")"
  ! grep -q 'node-ready' "$log" || fail "a server was started without Node: $(cat "$log")"
  kill -TERM "$SHELL_PID"
  echo "PASS node-missing"
}

case_node_old() {
  CASE=node-old
  local dir="$WORK/node-old"
  # a Node that reports 20.1.0 and leaves a marker if anything ever runs it as a server
  printf '#!/bin/sh\nif [ "$1" = "--version" ]; then echo v20.1.0; exit 0; fi\ntouch "%s/old-node-started"\nexit 1\n' "$WORK" > "$WORK/old-node"
  chmod +x "$WORK/old-node"
  start_shell "$dir" THECOMPANY_NODE="$WORK/old-node"
  wait_for "$dir" 'page-loaded tauri://localhost/index\.html\?state=node-old&detail=v20\.1\.0' 30
  [ ! -e "$WORK/old-node-started" ] || fail "the server was started with a Node that is too old"
  kill -TERM "$SHELL_PID"
  echo "PASS node-old"
}

case_data_dir() {
  CASE=data-dir
  local relative="smoke-relative-data-dir-$$"
  # a relative THECOMPANY_DIR is refused: the path is shown as typed, nothing is created, nothing is started
  local dir="$WORK/data-dir-relative"
  start_shell "$dir" THECOMPANY_DIR="$relative/data"
  wait_out "$dir" "page-loaded tauri://localhost/index\\.html\\?state=data-dir&detail=$relative%2Fdata" 30
  [ ! -e "$relative" ] || { rm -rf "$relative"; fail "a relative THECOMPANY_DIR created $relative in the working directory"; }
  ! grep -q 'node-ready' "$dir/shell.out" || fail "a server was started without a data directory"
  kill -TERM "$SHELL_PID"
  # a data directory that cannot be created: its path is the detail
  dir="$WORK/data-dir-unwritable"
  start_shell "$dir" THECOMPANY_DIR="/proc/thecompany-smoke/data"
  wait_out "$dir" 'page-loaded tauri://localhost/index\.html\?state=data-dir&detail=%2Fproc%2Fthecompany-smoke%2Fdata' 30
  ! grep -q 'node-ready' "$dir/shell.out" || fail "a server was started without a data directory"
  kill -TERM "$SHELL_PID"
  echo "PASS data-dir"
}

case_navigation_guard() {
  CASE=navigation-guard
  local dir="$WORK/guard"
  # A stand-in for the server: answers --version, then serves one page on PORT that (1) tries to leave the bridge origin by a
  # location change, which is safe to attempt because the shell must refuse it, and (2) is one big link that opens a new window
  # and takes a different target on each click: an https URL, an ftp URL and a mailto URL. It writes the secret file the shell
  # reads, and stops when its stdin closes. A stand-in xdg-open records what the shell would have handed to the system.
  cat > "$WORK/guard-server.py" <<'PY'
import http.server, os, sys, threading
port = int(os.environ["PORT"])
office = os.environ["OFFICE_DIR"]
os.makedirs(office, exist_ok=True)
with open(os.path.join(office, "secret"), "w") as f:
    f.write("guard-smoke-secret\n")
PAGE = b"""<!doctype html><title>guard</title>
<a id="l" target="_blank" href="https://example.com/smoke-link" style="position:fixed;inset:0;display:block">link</a>
<script>
var urls = ["https://example.com/smoke-link", "ftp://example.com/smoke-ftp", "mailto:boss@example.com"], i = 0;
document.getElementById("l").addEventListener("click", function () {
  setTimeout(function () { i = (i + 1) % urls.length; document.getElementById("l").href = urls[i]; }, 50);
});
setTimeout(function () { location.href = "http://127.0.0.1:54321/blocked"; }, 900);
</script>"""
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(PAGE)))
        self.end_headers()
        self.wfile.write(PAGE)
    def log_message(self, *args):
        pass
server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
def watch_stdin():
    sys.stdin.read()
    os._exit(0)
threading.Thread(target=watch_stdin, daemon=True).start()
print('{"ready":true,"port":%d}' % port, flush=True)
server.serve_forever()
PY
  cat > "$WORK/guard-node" <<GUARD
#!/bin/sh
if [ "\$1" = "--version" ]; then echo v22.18.0; exit 0; fi
exec python3 "$WORK/guard-server.py"
GUARD
  chmod +x "$WORK/guard-node"
  mkdir -p "$WORK/guard-bin"
  cat > "$WORK/guard-bin/xdg-open" <<XDG
#!/bin/sh
printf '%s\n' "\$@" >> "$WORK/xdg-open-calls"
XDG
  chmod +x "$WORK/guard-bin/xdg-open"
  : > "$WORK/xdg-open-calls"
  start_shell "$dir" THECOMPANY_NODE="$WORK/guard-node" PATH="$WORK/guard-bin:$PATH"
  wait_for "$dir" 'page-loaded http://127\.0\.0\.1:[0-9]+/pair$' 60
  local node log="$dir/data/shell.log"
  node=$(node_pid_of "$dir")
  wait_for "$dir" 'navigation-blocked http://127\.0\.0\.1:54321/blocked$' 20
  if grep -q 'page-loaded http://127.0.0.1:54321/' "$log"; then fail "the window left the bridge origin; log: $(cat "$log")"; fi
  grep -q 'navigation blocked: http://127.0.0.1:54321/blocked' "$dir/shell.out" || fail "the blocked navigation is not on the shell's stderr"
  if [ "${SMOKE_DISPLAY:-xvfb}" = "native" ]; then
    echo "SKIP navigation-guard links (clicks are sent only to the virtual display)"
  else
    # real clicks on the virtual display (XTEST), one per link target
    local display xauth
    display=$(cat "$dir/shell.display" 2>/dev/null || true)
    xauth=$(cat "$dir/shell.xauth" 2>/dev/null || true)
    [ -n "$display" ] || fail "the virtual display name was not recorded"
    for _ in 1 2 3; do
      DISPLAY="$display" XAUTHORITY="$xauth" python3 -I - <<'PY' || fail "could not send a click to the virtual display"
import ctypes, time
x11 = ctypes.CDLL("libX11.so.6")
xtst = ctypes.CDLL("libXtst.so.6")
x11.XOpenDisplay.restype = ctypes.c_void_p
x11.XOpenDisplay.argtypes = [ctypes.c_char_p]
x11.XFlush.argtypes = [ctypes.c_void_p]
x11.XCloseDisplay.argtypes = [ctypes.c_void_p]
xtst.XTestFakeMotionEvent.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_ulong]
xtst.XTestFakeButtonEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_int, ctypes.c_ulong]
display = x11.XOpenDisplay(None)
if not display:
    raise SystemExit("no display")
xtst.XTestFakeMotionEvent(display, -1, 200, 200, 0)
x11.XFlush(display)
time.sleep(0.3)
xtst.XTestFakeButtonEvent(display, 1, 1, 0)
xtst.XTestFakeButtonEvent(display, 1, 0, 0)
x11.XFlush(display)
x11.XCloseDisplay(display)
PY
      sleep 1.5
    done
    wait_for "$dir" 'new-window-external https://example\.com/smoke-link$' 20
    wait_for "$dir" 'new-window-external mailto:boss@example\.com$' 20
    wait_for "$dir" 'new-window-denied ftp://example\.com/smoke-ftp$' 20
    # the stand-in opener got exactly the two safe URLs, each as one argument, and nothing else
    for _ in $(seq 1 20); do [ "$(wc -l < "$WORK/xdg-open-calls")" -ge 2 ] && break; sleep 0.25; done
    [ "$(cat "$WORK/xdg-open-calls")" = "$(printf 'https://example.com/smoke-link\nmailto:boss@example.com')" ] || fail "xdg-open was called with: $(cat "$WORK/xdg-open-calls")"
  fi
  kill -TERM "$SHELL_PID"
  wait_gone "$node" 15 || fail "the stand-in server $node survived SIGTERM of the shell for 15 s"
  echo "PASS navigation-guard"
}

case_single_instance() {
  CASE=single-instance
  if ! command -v dbus-daemon >/dev/null 2>&1; then echo "SKIP single-instance (no dbus-daemon)"; return 0; fi
  local dir="$WORK/single" rc=0
  mkdir -p "$dir/home"
  # a private session bus, so that the plugin's D-Bus name never meets the user's own
  dbus-daemon --session --nofork --print-address=3 3>"$WORK/bus-address" >/dev/null 2>&1 &
  BUS_PID=$!
  for _ in $(seq 1 50); do [ -s "$WORK/bus-address" ] && break; sleep 0.1; done
  [ -s "$WORK/bus-address" ] || fail "the private session bus did not start"
  local bus
  bus=$(head -n 1 "$WORK/bus-address")
  # THECOMPANY_DIR unset: the data directory is $HOME/.thecompany, here under the scratch dir. start_shell sets it, so
  # launch by hand.
  mkdir -p "$dir"
  rm -f "$dir/shell.pid"
  if [ "${SMOKE_DISPLAY:-xvfb}" = "native" ]; then
    env -u THECOMPANY_DIR HOME="$dir/home" DBUS_SESSION_BUS_ADDRESS="$bus" bash -c "$LAUNCH" _ "$dir" "$BIN" >>"$dir/shell.out" 2>&1 &
  else
    env -u WAYLAND_DISPLAY -u THECOMPANY_DIR GDK_BACKEND=x11 HOME="$dir/home" DBUS_SESSION_BUS_ADDRESS="$bus" xvfb-run -a bash -c "$LAUNCH" _ "$dir" "$BIN" >>"$dir/shell.out" 2>&1 &
  fi
  LAUNCHER_PID=$!
  for _ in $(seq 1 100); do [ -s "$dir/shell.pid" ] && break; sleep 0.1; done
  [ -s "$dir/shell.pid" ] || fail "the shell did not start; output: $(tail -n 5 "$dir/shell.out" 2>/dev/null)"
  SHELL_PID=$(cat "$dir/shell.pid")
  TRACKED_SHELLS+=("$SHELL_PID")
  local log="$dir/home/.thecompany/shell.log"
  for _ in $(seq 1 180); do [ -f "$log" ] && grep -q 'node-ready port=' "$log" && break; sleep 0.5; done
  grep -q 'node-ready port=' "$log" || fail "the first shell did not get ready; log: $(cat "$log" 2>/dev/null)"
  local node
  node=$(sed -n 's/.*node-ready port=[0-9]* pid=\([0-9][0-9]*\).*/\1/p' "$log" | tail -n 1)
  TRACKED_NODES+=("$node")
  # the second launch of the same app: it hands over to the first and exits at once
  if [ "${SMOKE_DISPLAY:-xvfb}" = "native" ]; then
    timeout 15 env -u THECOMPANY_DIR HOME="$dir/home" DBUS_SESSION_BUS_ADDRESS="$bus" "$BIN" >"$dir/second.out" 2>&1 || rc=$?
  else
    timeout 15 env -u WAYLAND_DISPLAY -u THECOMPANY_DIR GDK_BACKEND=x11 HOME="$dir/home" DBUS_SESSION_BUS_ADDRESS="$bus" xvfb-run -a "$BIN" >"$dir/second.out" 2>&1 || rc=$?
  fi
  [ "$rc" = "0" ] || fail "the second launch exited with code $rc, expected 0 (handed over to the first); output: $(tail -n 5 "$dir/second.out")"
  [ "$(grep -c 'node-ready port=' "$log")" = "1" ] || fail "the second launch started a node child; log: $(cat "$log")"
  alive "$SHELL_PID" || fail "the first shell stopped"
  alive "$node" || fail "the first node child stopped"
  kill -TERM "$SHELL_PID"
  wait_gone "$node" 15 || fail "the node child $node survived SIGTERM of the shell for 15 s"
  kill "$BUS_PID" 2>/dev/null || true
  BUS_PID=""
  echo "PASS single-instance"
}

case_wayland_app_id() {
  CASE=wayland-app-id
  if [ -z "${WAYLAND_DISPLAY:-}" ]; then echo "SKIP wayland-app-id"; return 0; fi
  local dir="$WORK/wayland" expected="io.github.ilpanich.thecompany" got=""
  mkdir -p "$dir"
  rm -f "$dir/shell.pid"
  # the real Wayland display of this environment (nested or virtual compositors keep it off the user's screen)
  env GDK_BACKEND=wayland WAYLAND_DEBUG=client THECOMPANY_DIR="$dir/data" bash -c "$LAUNCH" _ "$dir" "$BIN" >"$dir/shell.out" 2>&1 &
  LAUNCHER_PID=$!
  for _ in $(seq 1 100); do [ -s "$dir/shell.pid" ] && break; sleep 0.1; done
  [ -s "$dir/shell.pid" ] || fail "the shell did not start"
  SHELL_PID=$(cat "$dir/shell.pid")
  TRACKED_SHELLS+=("$SHELL_PID")
  for _ in $(seq 1 40); do
    got=$(grep -m1 -o 'set_app_id("[^"]*")' "$dir/shell.out" 2>/dev/null | head -n 1 || true)
    [ -n "$got" ] && break
    kill -0 "$LAUNCHER_PID" 2>/dev/null || break
    sleep 0.5
  done
  local node=""
  node=$(sed -n 's/.*node-ready port=[0-9]* pid=\([0-9][0-9]*\).*/\1/p' "$dir/data/shell.log" 2>/dev/null | tail -n 1 || true)
  [ -n "$node" ] && TRACKED_NODES+=("$node")
  kill -TERM "$SHELL_PID" 2>/dev/null || true
  [ -n "$got" ] || fail "no set_app_id request within 20 s; is the window on Wayland? output: $(tail -n 3 "$dir/shell.out")"
  [ "$got" = "set_app_id(\"$expected\")" ] || fail "the Wayland app id is $got, expected set_app_id(\"$expected\") (SHELL-06 at risk; never change APP_ID to match, D-02 is one-way)"
  echo "PASS wayland-app-id"
}

for name in tracer kill-9 lock port-reuse server-failed node-missing node-old data-dir navigation-guard single-instance wayland-app-id; do
  want_case "$name" || continue
  case "$name" in
    tracer) case_tracer ;;
    kill-9) case_kill9 ;;
    lock) case_lock ;;
    port-reuse) case_port_reuse ;;
    server-failed) case_server_failed ;;
    node-missing) case_node_missing ;;
    node-old) case_node_old ;;
    data-dir) case_data_dir ;;
    navigation-guard) case_navigation_guard ;;
    single-instance) case_single_instance ;;
    wayland-app-id) case_wayland_app_id ;;
  esac
  reap
done
