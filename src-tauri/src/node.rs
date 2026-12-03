//! The Node child: where it is found, how it is started and how its life is watched (D-11, D-12, D-13).
//!
//! Everything that decides something is a pure function with a unit test (ports, versions, exit text). Everything that
//! touches the system returns a value instead of panicking: a missing Node, a bad version, a child that dies before its
//! ready line are results the caller turns into a splash state, never a crash of the shell.

use std::ffi::{OsStr, OsString};
use std::fs::{self, File, OpenOptions, TryLockError};
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::ShellLog;

/// The oldest Node that runs the server directly from its TypeScript sources (type stripping).
pub const MIN_NODE: (u32, u32, u32) = (22, 18, 0);

/// How long the shell waits for the server's ready line before it gives up and leaves the splash up.
pub const READY_TIMEOUT: Duration = Duration::from_secs(30);

/// How often the shell looks at the child while it waits for the ready line and after it.
const POLL: Duration = Duration::from_millis(100);

/// How long the shell waits for the child's stderr once it has exited, to learn its first error line.
const STDERR_GRACE: Duration = Duration::from_secs(1);

/// The longest detail text handed to the splash. The page clips it anyway; the cap keeps the URL small.
const DETAIL_MAX_CHARS: usize = 300;

/// The three loopback ports of one server: the bridge itself, the webhook listener and the mods server.
/// Saved in `<dataDir>/shell.json` so the origin (and with it the page's `localStorage`) survives a relaunch.
///
/// Reading an older file stays valid when a field goes away later (unknown fields are ignored) and a missing
/// `mods_port` reads as 0, which never counts as a saved port.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Ports {
    pub port: u16,
    pub hooks_port: u16,
    #[serde(default)]
    pub mods_port: u16,
}

/// Picks the three ports of a launch. A saved port is reused when `is_free` says it is, and when no earlier pick took it;
/// every other port comes from `fresh` (a port the system handed out), skipping the ones already taken. A saved port
/// that is busy is replaced, never waited for (Pitfall 2).
pub fn choose_ports(
    saved: Option<Ports>,
    is_free: impl Fn(u16) -> bool,
    mut fresh: impl FnMut() -> u16,
) -> Ports {
    let saved = saved.unwrap_or(Ports {
        port: 0,
        hooks_port: 0,
        mods_port: 0,
    });
    let mut taken: Vec<u16> = Vec::with_capacity(3);
    let mut pick = |wanted: u16| -> u16 {
        if wanted != 0 && !taken.contains(&wanted) && is_free(wanted) {
            taken.push(wanted);
            return wanted;
        }
        let mut candidate = fresh();
        for _ in 0..64 {
            if candidate != 0 && !taken.contains(&candidate) {
                break;
            }
            candidate = fresh();
        }
        // A source that only ever repeats itself still ends the loop; the server's own EADDRINUSE handling is the net.
        taken.push(candidate);
        candidate
    };
    let port = pick(saved.port);
    let hooks_port = pick(saved.hooks_port);
    let mods_port = pick(saved.mods_port);
    Ports {
        port,
        hooks_port,
        mods_port,
    }
}

/// True when a loopback listener can be bound on `port` right now.
pub fn port_is_free(port: u16) -> bool {
    TcpListener::bind(("127.0.0.1", port)).is_ok()
}

/// A free loopback port found by binding port 0 and letting go; 0 when even that fails.
pub fn fresh_port() -> u16 {
    TcpListener::bind(("127.0.0.1", 0))
        .and_then(|listener| listener.local_addr())
        .map_or(0, |address| address.port())
}

/// The ports saved by the last successful launch, or `None` when there is no readable `shell.json`.
pub fn read_ports(data_dir: &Path) -> Option<Ports> {
    let text = fs::read_to_string(data_dir.join("shell.json")).ok()?;
    serde_json::from_str(&text).ok()
}

/// Saves `ports` to `<dataDir>/shell.json` (0600), through a temporary file and a rename so a crash never leaves half a file.
pub fn write_ports(data_dir: &Path, ports: Ports) -> std::io::Result<()> {
    let text = serde_json::to_string(&ports).map_err(std::io::Error::other)?;
    let temporary = data_dir.join("shell.json.tmp");
    let mut file = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .mode(0o600)
        .open(&temporary)?;
    file.write_all(text.as_bytes())?;
    file.write_all(b"\n")?;
    file.sync_all()?;
    fs::rename(temporary, data_dir.join("shell.json"))
}

/// Parses the output of `node --version` (`v22.18.0`, with or without the `v`, a pre-release tail ignored).
pub fn parse_node_version(text: &str) -> Option<(u32, u32, u32)> {
    let trimmed = text.trim();
    let digits = trimmed.strip_prefix('v').unwrap_or(trimmed);
    let core = digits.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

/// True when `version` is at least [`MIN_NODE`].
pub fn node_ok(version: (u32, u32, u32)) -> bool {
    version >= MIN_NODE
}

/// What looking at the Node binary found.
#[derive(Debug, PartialEq, Eq)]
pub enum NodeCheck {
    Ok,
    /// Not found or not runnable; the text says why.
    Missing(String),
    /// Runs, but is older than [`MIN_NODE`]; the text is the version it reported.
    Old(String),
    /// Runs, but the version output is not a version.
    Unreadable(String),
}

/// The Node binary to run: `THECOMPANY_NODE` when set (tests, and a Node outside `PATH`), else `node` from `PATH`.
pub fn node_command() -> OsString {
    std::env::var_os("THECOMPANY_NODE")
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "node".into())
}

/// Runs `node --version` and judges the answer.
pub fn check_node(node: &OsStr) -> NodeCheck {
    let output = match Command::new(node)
        .arg("--version")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
    {
        Ok(output) => output,
        Err(error) => {
            return NodeCheck::Missing(format!(
                "cannot run {}: {error}",
                Path::new(node).display()
            ));
        }
    };
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !output.status.success() {
        return NodeCheck::Missing(format!(
            "{} --version failed: {}",
            Path::new(node).display(),
            describe_exit(output.status)
        ));
    }
    match parse_node_version(&text) {
        Some(version) if node_ok(version) => NodeCheck::Ok,
        Some(_) => NodeCheck::Old(text),
        None => NodeCheck::Unreadable(text),
    }
}

/// Why a lock on the data directory could not be taken.
#[derive(Debug)]
pub enum LockError {
    /// Another shell holds it: this data directory is in use.
    Held,
    Io(std::io::Error),
}

/// Takes the exclusive lock on `<dataDir>/shell.lock` without waiting. The lock lives as long as the returned file is
/// open, and the system drops it when the process dies, however it dies. A second shell on the same data directory
/// finds it held and must not start a Node child (two servers on one data directory would corrupt each other).
pub fn acquire_lock(data_dir: &Path) -> Result<File, LockError> {
    let file = OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .truncate(false)
        .mode(0o600)
        .open(data_dir.join("shell.lock"))
        .map_err(LockError::Io)?;
    match file.try_lock() {
        Ok(()) => Ok(file),
        Err(TryLockError::WouldBlock) => Err(LockError::Held),
        Err(TryLockError::Error(error)) => Err(LockError::Io(error)),
    }
}

/// The splash page URL for a state code (`server-failed`, `server-exited`...) and a detail text. The detail is
/// percent-encoded as a query value; control characters are dropped and the length capped. The page shows it through
/// `textContent` only.
pub fn splash_url(state: &str, detail: &str) -> Option<tauri::Url> {
    let mut url = tauri::Url::parse("tauri://localhost/index.html").ok()?;
    let clean: String = detail
        .chars()
        .filter(|character| !character.is_control())
        .take(DETAIL_MAX_CHARS)
        .collect();
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("state", state);
        if !clean.is_empty() {
            query.append_pair("detail", &clean);
        }
    }
    Some(url)
}

/// How a child ended, in words for the splash: `exit code 3` or `signal 9`.
pub fn describe_exit(status: ExitStatus) -> String {
    match (status.code(), status.signal()) {
        (Some(code), _) => format!("exit code {code}"),
        (None, Some(signal)) => format!("signal {signal}"),
        (None, None) => "unknown exit".to_string(),
    }
}

/// Environment variables that the webview side may set (graphics workarounds) and the Node child has no use for.
pub fn is_webview_env(name: &str) -> bool {
    ["WEBKIT_", "GDK_", "__NV_"]
        .iter()
        .any(|prefix| name.starts_with(prefix))
}

/// True when `line` is the server's ready line (`{"ready":true,"port":N}`) for exactly `expected_port`.
/// The shell navigates to `/pair` only on this line, so a foreign listener on the port never receives the secret.
pub fn parse_ready_line(line: &str, expected_port: u16) -> bool {
    match serde_json::from_str::<serde_json::Value>(line) {
        Ok(value) => {
            value.get("ready") == Some(&serde_json::Value::Bool(true))
                && value.get("port").and_then(serde_json::Value::as_u64)
                    == Some(u64::from(expected_port))
        }
        Err(_) => false,
    }
}

/// The Node child: its handle, the stdin pipe the shell keeps open (the server stops when it closes) and its process group.
pub struct Bridge {
    pub child: Child,
    pub stdin: Option<ChildStdin>,
    pub pgid: u32,
}

/// The child, shared between the supervisor thread and the quit path. `None` once something took it to stop it.
pub type SharedBridge = Arc<Mutex<Option<Bridge>>>;

/// A running child before its ready line.
struct Started {
    pid: u32,
    /// Receives one message when the child's own ready line arrived; closed when its stdout ends.
    ready: Receiver<()>,
    /// Receives the first non-empty line the child wrote to stderr.
    first_error: Receiver<String>,
}

/// Where and how to start the server.
pub struct BridgeConfig {
    pub node: OsString,
    pub server_dir: PathBuf,
    pub data_dir: PathBuf,
}

/// What the supervisor tells its caller, in order: at most one of `Ready`, `NotReady`, `NodeMissing`, `NodeOld` or `Failed`,
/// then `Exited` when a ready child stops by itself.
#[derive(Debug, PartialEq, Eq)]
pub enum BridgeEvent {
    /// Node cannot be run; the text says why (for the log, the splash has no detail for it). Nothing was started.
    NodeMissing(String),
    /// Node runs but is older than [`MIN_NODE`]; the text is the version it reported (`v20.1.0`). Nothing was started.
    NodeOld(String),
    /// The child said it listens on `port`; the window may be paired with it.
    Ready { port: u16, pid: u32 },
    /// No ready line within [`READY_TIMEOUT`]. The child keeps running; the splash's own timer speaks.
    NotReady,
    /// The server could not be started, twice; the text is its first error line or the reason.
    Failed(String),
    /// A ready child stopped without being asked to; the text is its exit code or signal.
    Exited(String),
}

/// Spawns `node server/index.ts` in its own process group with `ports` and the data directory, keeps its stdin piped
/// (parent-death watchdog), echoes its stderr on a thread that also keeps the first non-empty line, and reads its
/// stdout on another. The pairing secret is never put in args or env.
fn start_bridge(
    config: &BridgeConfig,
    ports: Ports,
    log: &ShellLog,
    shared: &SharedBridge,
) -> Result<Started, String> {
    let mut command = Command::new(&config.node);
    command
        .arg("server/index.ts")
        .current_dir(&config.server_dir);
    for (name, _) in std::env::vars_os() {
        if name.to_str().is_some_and(is_webview_env) {
            command.env_remove(&name);
        }
    }
    command
        .env("PORT", ports.port.to_string())
        .env("OFFICE_HOOKS_PORT", ports.hooks_port.to_string())
        .env("OFFICE_MODS_PORT", ports.mods_port.to_string())
        .env("OFFICE_DIR", &config.data_dir)
        .env("THECOMPANY_SHELL", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .process_group(0);
    let mut child = command.spawn().map_err(|error| {
        format!(
            "cannot start {}: {error}",
            Path::new(&config.node).display()
        )
    })?;
    let pid = child.id();
    let stdout = child
        .stdout
        .take()
        .ok_or("the server's stdout is not piped")?;
    let stderr = child
        .stderr
        .take()
        .ok_or("the server's stderr is not piped")?;
    let stdin = child.stdin.take();
    *shared.lock().map_err(|_| "bridge state poisoned")? = Some(Bridge {
        child,
        stdin,
        pgid: pid,
    });

    let (announce, ready) = mpsc::channel();
    let expected_port = ports.port;
    let reader_log = log.clone();
    std::thread::spawn(move || {
        let mut announced = false;
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if !announced && parse_ready_line(&line, expected_port) {
                announced = true;
                let _ = announce.send(());
                continue;
            }
            // Drain for as long as the child lives, so a full pipe never stalls it; a closed stdout is not an error.
            let _ = writeln!(std::io::stdout(), "{line}");
        }
        reader_log.line("node-stdout-closed");
    });

    let (first_line, first_error) = mpsc::channel();
    std::thread::spawn(move || {
        let mut sent = false;
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            let _ = writeln!(std::io::stderr(), "{line}");
            if !sent && !line.trim().is_empty() {
                sent = true;
                let _ = first_line.send(line.trim().to_string());
            }
        }
    });
    Ok(Started {
        pid,
        ready,
        first_error,
    })
}

/// How a wait for the child ended.
enum Wait {
    Ready,
    /// The child exited first; the text says how.
    Exited(String),
    TimedOut,
    /// Something else took the child (the quit path): nothing more to do.
    Stopped,
}

/// `Some(how)` when the shared child has exited, `None` while it runs. The child is taken out of `shared` when it has
/// exited (nothing is left to stop) and `Err(())` when there is no child at all.
fn exit_of(shared: &SharedBridge) -> Result<Option<String>, ()> {
    let mut guard = shared.lock().map_err(|_| ())?;
    let Some(bridge) = guard.as_mut() else {
        return Err(());
    };
    match bridge.child.try_wait() {
        Ok(Some(status)) => {
            let text = describe_exit(status);
            if let Some(gone) = guard.take() {
                kill_group(gone.pgid);
            }
            Ok(Some(text))
        }
        Ok(None) => Ok(None),
        Err(error) => Ok(Some(format!("cannot read the exit status: {error}"))),
    }
}

/// Waits for the child's ready line, its exit or `timeout`, whichever comes first.
fn wait_ready(started: &Started, shared: &SharedBridge, timeout: Duration) -> Wait {
    let deadline = Instant::now() + timeout;
    loop {
        match started.ready.recv_timeout(POLL) {
            Ok(()) => return Wait::Ready,
            Err(RecvTimeoutError::Timeout) => {}
            // stdout ended without a ready line: the child is exiting; pace the checks below.
            Err(RecvTimeoutError::Disconnected) => std::thread::sleep(POLL),
        }
        match exit_of(shared) {
            Err(()) => return Wait::Stopped,
            Ok(Some(text)) => return Wait::Exited(text),
            Ok(None) => {}
        }
        if Instant::now() >= deadline {
            return Wait::TimedOut;
        }
    }
}

/// Blocks while the child runs; returns how it ended, or `None` when the quit path took it.
fn watch_exit(shared: &SharedBridge) -> Option<String> {
    loop {
        match exit_of(shared) {
            Err(()) => return None,
            Ok(Some(text)) => return Some(text),
            Ok(None) => std::thread::sleep(Duration::from_millis(250)),
        }
    }
}

/// Kills every process of group `pgid`; nothing to do when it is already gone.
fn kill_group(pgid: u32) {
    let _ = Command::new("kill")
        .args(["-s", "KILL", "--", &format!("-{pgid}")])
        .stderr(Stdio::null())
        .status();
}

/// Starts the server and watches it, reporting through `emit` (see [`BridgeEvent`]). Blocks until the child is gone or
/// the quit path took it, so it belongs on its own thread.
///
/// Checks Node first. Reuses the saved ports when they are free. When the child exits before its ready line it retries
/// once on new ports. After the ready line the ports are saved and the child is watched.
pub fn run_bridge(
    config: &BridgeConfig,
    log: &ShellLog,
    shared: &SharedBridge,
    mut emit: impl FnMut(BridgeEvent),
) {
    match check_node(&config.node) {
        NodeCheck::Ok => {}
        NodeCheck::Missing(text) => {
            log.line(&format!("node-unusable {text}"));
            emit(BridgeEvent::NodeMissing(text));
            return;
        }
        // The splash has no state for "a program named node that prints no version"; it is the generic failure.
        NodeCheck::Unreadable(text) => {
            log.line(&format!("node-unusable {text}"));
            emit(BridgeEvent::Failed(text));
            return;
        }
        NodeCheck::Old(version) => {
            log.line(&format!("node-old {version}"));
            emit(BridgeEvent::NodeOld(version));
            return;
        }
    }
    let mut ports = choose_ports(read_ports(&config.data_dir), port_is_free, fresh_port);
    for attempt in 1..=2 {
        let started = match start_bridge(config, ports, log, shared) {
            Ok(started) => started,
            Err(message) => {
                log.line(&format!("node-start-failed {message}"));
                emit(BridgeEvent::Failed(message));
                return;
            }
        };
        match wait_ready(&started, shared, READY_TIMEOUT) {
            Wait::Ready => {
                if let Err(error) = write_ports(&config.data_dir, ports) {
                    log.line(&format!("ports-not-saved {error}"));
                }
                log.line(&format!(
                    "node-ready port={} pid={}",
                    ports.port, started.pid
                ));
                emit(BridgeEvent::Ready {
                    port: ports.port,
                    pid: started.pid,
                });
                if let Some(how) = watch_exit(shared) {
                    log.line(&format!("node-exited-by-itself {how}"));
                    emit(BridgeEvent::Exited(how));
                }
                return;
            }
            Wait::Exited(how) => {
                let first = started.first_error.recv_timeout(STDERR_GRACE).ok();
                log.line(&format!("node-exited-early attempt={attempt} {how}"));
                if attempt == 1 {
                    ports = choose_ports(None, port_is_free, fresh_port);
                    continue;
                }
                let detail = first.unwrap_or(how);
                log.line("node-failed");
                emit(BridgeEvent::Failed(detail));
                return;
            }
            Wait::TimedOut => {
                log.line("node-not-ready");
                emit(BridgeEvent::NotReady);
                return;
            }
            Wait::Stopped => return,
        }
    }
}

/// Stops the child: closes its stdin (the server's watchdog starts its shutdown), waits up to `grace`, then kills the
/// whole process group if it is still there.
pub fn stop_bridge(shared: &SharedBridge, log: &ShellLog, grace: Duration) {
    let Some(mut bridge) = shared.lock().ok().and_then(|mut guard| guard.take()) else {
        return;
    };
    drop(bridge.stdin.take());
    let deadline = Instant::now() + grace;
    loop {
        match bridge.child.try_wait() {
            Ok(Some(_)) => {
                log.line("node-exited");
                return;
            }
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
            _ => break,
        }
    }
    log.line("node-killed");
    kill_group(bridge.pgid);
    let _ = bridge.child.wait();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};
    use std::os::unix::fs::PermissionsExt;

    fn ports(port: u16, hooks_port: u16, mods_port: u16) -> Ports {
        Ports {
            port,
            hooks_port,
            mods_port,
        }
    }

    /// A fresh-port source that hands out `first`, `first + 1`, ...
    fn counting(first: u16) -> impl FnMut() -> u16 {
        let next = Cell::new(first);
        move || {
            let value = next.get();
            next.set(value + 1);
            value
        }
    }

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("thecompany-node-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn saved_ports_are_reused_when_free() {
        let chosen = choose_ports(Some(ports(5001, 5002, 5003)), |_| true, counting(9000));
        assert_eq!(chosen, ports(5001, 5002, 5003));
    }

    #[test]
    fn a_busy_saved_port_is_replaced_and_the_others_kept() {
        let chosen = choose_ports(
            Some(ports(5001, 5002, 5003)),
            |port| port != 5001,
            counting(9000),
        );
        assert_eq!(chosen, ports(9000, 5002, 5003));
    }

    #[test]
    fn without_saved_ports_all_come_from_the_fresh_source() {
        let chosen = choose_ports(None, |_| true, counting(9000));
        assert_eq!(chosen, ports(9000, 9001, 9002));
    }

    #[test]
    fn fresh_ports_never_repeat_one_already_taken() {
        // the source starts on a port the saved set already holds
        let chosen = choose_ports(Some(ports(9000, 0, 0)), |_| true, counting(9000));
        assert_eq!(chosen, ports(9000, 9001, 9002));
        // a saved port twice in the file is taken once
        let doubled = choose_ports(Some(ports(5001, 5001, 5001)), |_| true, counting(9000));
        assert_eq!(doubled, ports(5001, 9000, 9001));
    }

    #[test]
    fn an_older_file_without_mods_port_and_a_newer_one_with_extras_both_read() {
        let dir = scratch("ports-compat");
        fs::write(dir.join("shell.json"), r#"{"port":4000,"hooks_port":4001}"#).unwrap();
        assert_eq!(read_ports(&dir), Some(ports(4000, 4001, 0)));
        // a zero mods port is not a saved port
        let chosen = choose_ports(read_ports(&dir), |_| true, counting(9000));
        assert_eq!(chosen, ports(4000, 4001, 9000));
        fs::write(
            dir.join("shell.json"),
            r#"{"port":4000,"hooks_port":4001,"mods_port":4002,"later":true}"#,
        )
        .unwrap();
        assert_eq!(read_ports(&dir), Some(ports(4000, 4001, 4002)));
        fs::write(dir.join("shell.json"), "not json").unwrap();
        assert_eq!(read_ports(&dir), None);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn ports_are_written_private_and_read_back() {
        let dir = scratch("ports-write");
        write_ports(&dir, ports(4000, 4001, 4002)).unwrap();
        assert_eq!(read_ports(&dir), Some(ports(4000, 4001, 4002)));
        let mode = fs::metadata(dir.join("shell.json"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
        assert!(!dir.join("shell.json.tmp").exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn port_helpers_see_a_held_port_as_busy() {
        let held = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = held.local_addr().unwrap().port();
        assert!(!port_is_free(port));
        drop(held);
        // A parallel test that forks holds a copy of the listener until it execs; the port frees up a moment later.
        let freed = (0..200).any(|_| {
            port_is_free(port) || {
                std::thread::sleep(Duration::from_millis(10));
                false
            }
        });
        assert!(freed);
        assert_ne!(fresh_port(), 0);
    }

    #[test]
    fn node_versions_parse_and_compare() {
        assert_eq!(parse_node_version("v22.18.0\n"), Some((22, 18, 0)));
        assert_eq!(parse_node_version("24.1.3"), Some((24, 1, 3)));
        assert_eq!(parse_node_version("v26.0.0-nightly2026"), Some((26, 0, 0)));
        assert_eq!(parse_node_version(""), None);
        assert_eq!(parse_node_version("v22.18"), None);
        assert_eq!(parse_node_version("v22.18.0.1"), None);
        assert_eq!(parse_node_version("node 22.18.0"), None);
        assert!(node_ok((22, 18, 0)));
        assert!(node_ok((24, 0, 0)));
        assert!(!node_ok((22, 17, 9)));
        assert!(!node_ok((20, 99, 0)));
    }

    /// An executable shell script in `dir` standing in for Node: answers `--version`, otherwise runs `body`.
    ///
    /// Parallel tests fork while the script is still open for writing, and a program that is open for writing cannot be
    /// executed (ETXTBSY) until those forked copies exec; the helper waits for that to pass.
    fn fake_node(dir: &Path, version: &str, body: &str) -> PathBuf {
        static NEXT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let number = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let path = dir.join(format!("fake-node-{number}"));
        let script = format!(
            "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo {version}; exit 0; fi\n{body}\n"
        );
        fs::write(&path, script).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        for _ in 0..200 {
            match Command::new(&path).arg("--version").output() {
                Err(error) if error.raw_os_error() == Some(26) => {
                    std::thread::sleep(Duration::from_millis(10));
                }
                _ => break,
            }
        }
        path
    }

    #[test]
    fn check_node_judges_the_binary() {
        let dir = scratch("check-node");
        let good = fake_node(&dir, "v22.18.0", "exit 0");
        assert_eq!(check_node(good.as_os_str()), NodeCheck::Ok);
        let old = fake_node(&dir, "v20.11.0", "exit 0");
        assert_eq!(
            check_node(old.as_os_str()),
            NodeCheck::Old("v20.11.0".into())
        );
        let odd = fake_node(&dir, "hello", "exit 0");
        assert_eq!(
            check_node(odd.as_os_str()),
            NodeCheck::Unreadable("hello".into())
        );
        assert!(matches!(
            check_node(dir.join("absent").as_os_str()),
            NodeCheck::Missing(_)
        ));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_data_directory_lock_is_exclusive_and_released_on_drop() {
        let dir = scratch("lock");
        let first = acquire_lock(&dir).unwrap();
        assert!(matches!(acquire_lock(&dir), Err(LockError::Held)));
        drop(first);
        // A parallel test that forks holds a copy of the descriptor until it execs, and a lock lives as long as any copy.
        let mut taken = false;
        for _ in 0..200 {
            if acquire_lock(&dir).is_ok() {
                taken = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(taken);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn splash_urls_carry_an_encoded_detail_without_control_characters() {
        let url = splash_url("server-failed", "bad & \"odd\"\nline\u{7}").unwrap();
        assert_eq!(url.scheme(), "tauri");
        assert_eq!(url.host_str(), Some("localhost"));
        assert_eq!(url.path(), "/index.html");
        let pairs: Vec<(String, String)> = url
            .query_pairs()
            .map(|(key, value)| (key.into_owned(), value.into_owned()))
            .collect();
        assert_eq!(
            pairs,
            vec![
                ("state".to_string(), "server-failed".to_string()),
                ("detail".to_string(), "bad & \"odd\"line".to_string()),
            ]
        );
        // the ampersand of the detail travels encoded, so it cannot start a new query pair
        assert!(url.as_str().contains("%26"));
        assert!(!url.as_str().contains(' '));
    }

    #[test]
    fn splash_urls_omit_an_empty_detail_and_cap_a_long_one() {
        let bare = splash_url("server-exited", "").unwrap();
        assert_eq!(bare.query(), Some("state=server-exited"));
        let long = splash_url("server-failed", &"x".repeat(5000)).unwrap();
        let detail = long
            .query_pairs()
            .find(|(key, _)| key == "detail")
            .map(|(_, value)| value.len());
        assert_eq!(detail, Some(DETAIL_MAX_CHARS));
    }

    #[test]
    fn exits_are_described_by_code_or_signal() {
        assert_eq!(describe_exit(ExitStatus::from_raw(3 << 8)), "exit code 3");
        assert_eq!(describe_exit(ExitStatus::from_raw(9)), "signal 9");
    }

    #[test]
    fn ready_line_accepts_the_expected_port() {
        assert!(parse_ready_line(r#"{"ready":true,"port":4321}"#, 4321));
    }

    #[test]
    fn ready_line_refuses_another_port() {
        assert!(!parse_ready_line(r#"{"ready":true,"port":4322}"#, 4321));
    }

    #[test]
    fn ready_line_refuses_ready_false() {
        assert!(!parse_ready_line(r#"{"ready":false,"port":4321}"#, 4321));
    }

    #[test]
    fn ready_line_refuses_extra_text_and_invalid_json() {
        assert!(!parse_ready_line(
            r#"{"ready":true,"port":4321} extra"#,
            4321
        ));
        assert!(!parse_ready_line("ready on 4321", 4321));
        assert!(!parse_ready_line("", 4321));
        assert!(!parse_ready_line("[true, 4321]", 4321));
    }

    #[test]
    fn webview_graphics_variables_stay_out_of_the_node_child() {
        assert!(is_webview_env("WEBKIT_DISABLE_COMPOSITING_MODE"));
        assert!(is_webview_env("GDK_BACKEND"));
        assert!(is_webview_env("__NV_PRIME_RENDER_OFFLOAD"));
        assert!(!is_webview_env("PATH"));
        assert!(!is_webview_env("THECOMPANY_DIR"));
    }

    /// A scratch data directory, a log in it and a shared bridge around `script` run by `sh` in its own process group.
    fn bridge_running(script: &str, name: &str) -> (PathBuf, ShellLog, SharedBridge, u32) {
        let dir = scratch(name);
        let log = ShellLog::open(&dir);
        let mut child = Command::new("sh")
            .args(["-c", script])
            .stdin(Stdio::piped())
            .process_group(0)
            .spawn()
            .unwrap();
        let pid = child.id();
        let stdin = child.stdin.take();
        let shared: SharedBridge = Arc::new(Mutex::new(Some(Bridge {
            child,
            stdin,
            pgid: pid,
        })));
        (dir, log, shared, pid)
    }

    #[test]
    fn stop_bridge_lets_a_child_that_watches_stdin_exit_by_itself() {
        // `cat` ends when its stdin closes, like the server's watchdog.
        let (dir, log, shared, _) = bridge_running("cat >/dev/null", "graceful");
        let started = Instant::now();
        stop_bridge(&shared, &log, Duration::from_secs(10));
        assert!(started.elapsed() < Duration::from_secs(5));
        let text = fs::read_to_string(dir.join("shell.log")).unwrap();
        assert!(text.contains("node-exited") && !text.contains("node-killed"));
        assert!(shared.lock().unwrap().is_none());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn stop_bridge_kills_the_process_group_of_a_child_that_ignores_stdin() {
        let (dir, log, shared, pid) = bridge_running("trap '' TERM; sleep 30 & wait", "stuck");
        stop_bridge(&shared, &log, Duration::from_millis(300));
        let text = fs::read_to_string(dir.join("shell.log")).unwrap();
        assert!(text.contains("node-killed"));
        // the group is gone, grandchild included: signal 0 to the group fails
        let alive = Command::new("kill")
            .args(["-s", "0", "--", &format!("-{pid}")])
            .stderr(Stdio::null())
            .status()
            .unwrap()
            .success();
        assert!(!alive);
        fs::remove_dir_all(dir).unwrap();
    }

    /// Runs the supervisor on a fake Node and collects what it reports.
    fn supervise(dir: &Path, node: &Path) -> (Vec<BridgeEvent>, SharedBridge) {
        let config = BridgeConfig {
            node: node.as_os_str().to_owned(),
            server_dir: dir.to_path_buf(),
            data_dir: dir.to_path_buf(),
        };
        let log = ShellLog::open(dir);
        let shared: SharedBridge = Arc::new(Mutex::new(None));
        let events = RefCell::new(Vec::new());
        run_bridge(&config, &log, &shared, |event| {
            events.borrow_mut().push(event);
        });
        (events.into_inner(), shared)
    }

    #[test]
    fn a_child_that_dies_before_ready_is_retried_once_then_reported_with_its_first_error_line() {
        let dir = scratch("retry");
        let counter = dir.join("starts");
        let node = fake_node(
            &dir,
            "v22.18.0",
            &format!(
                "echo started >> '{}'\necho 'boom: cannot bind' >&2\necho 'second line' >&2\nexit 1",
                counter.display()
            ),
        );
        let (events, shared) = supervise(&dir, &node);
        assert_eq!(
            events,
            vec![BridgeEvent::Failed("boom: cannot bind".into())]
        );
        assert_eq!(fs::read_to_string(&counter).unwrap().lines().count(), 2);
        assert!(shared.lock().unwrap().is_none());
        assert!(read_ports(&dir).is_none());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_child_that_dies_once_and_then_runs_is_ready_on_the_second_attempt() {
        let dir = scratch("second-try");
        let counter = dir.join("starts");
        let node = fake_node(
            &dir,
            "v22.18.0",
            &format!(
                "echo started >> '{c}'\nif [ \"$(wc -l < '{c}')\" -lt 2 ]; then echo first failure >&2; exit 1; fi\n\
                 echo \"{{\\\"ready\\\":true,\\\"port\\\":$PORT}}\"\nsleep 0.3\nexit 4",
                c = counter.display()
            ),
        );
        let (events, _) = supervise(&dir, &node);
        assert_eq!(events.len(), 2, "{events:?}");
        let BridgeEvent::Ready { port, .. } = events[0] else {
            panic!("not ready: {events:?}");
        };
        assert_eq!(events[1], BridgeEvent::Exited("exit code 4".into()));
        // the ports of the attempt that worked are the ones saved
        assert_eq!(read_ports(&dir).map(|saved| saved.port), Some(port));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn an_old_node_is_reported_without_starting_anything() {
        let dir = scratch("old-node");
        let marker = dir.join("started");
        let node = fake_node(&dir, "v20.1.0", &format!("touch '{}'", marker.display()));
        let (events, _) = supervise(&dir, &node);
        assert_eq!(events, vec![BridgeEvent::NodeOld("v20.1.0".into())]);
        assert!(!marker.exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_node_that_cannot_run_is_reported_as_missing_without_starting_anything() {
        let dir = scratch("missing-node");
        let (events, shared) = supervise(&dir, &dir.join("no-such-node"));
        assert_eq!(events.len(), 1, "{events:?}");
        assert!(
            matches!(&events[0], BridgeEvent::NodeMissing(text) if text.contains("no-such-node"))
        );
        assert!(shared.lock().unwrap().is_none());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_node_that_prints_no_version_is_the_generic_failure() {
        let dir = scratch("odd-node");
        let node = fake_node(&dir, "hello", "true");
        let (events, _) = supervise(&dir, &node);
        assert_eq!(events, vec![BridgeEvent::Failed("hello".into())]);
        fs::remove_dir_all(dir).unwrap();
    }
}
