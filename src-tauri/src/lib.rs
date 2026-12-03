//! TheCompany shell: the thin native layer that opens a window and hands it the office served by a Node child.
//!
//! Colour rule (CLAUDE.md): colour literals live only under `src/design/`. The window background is therefore read
//! from `--color-bg` in the design tokens, embedded at compile time, and never written down in Rust or JSON.

use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tauri::webview::PageLoadEvent;
use tauri::window::Color;
use tauri::{RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// Product name shown in the window title.
pub const PRODUCT_NAME: &str = "TheCompany";
/// Application identifier (GTK application id on Wayland, `WM_CLASS` on X11). Fixed by D-02.
pub const APP_ID: &str = "io.github.ilpanich.thecompany";
/// Name of the data directory under the user's home when `THECOMPANY_DIR` is not set. Fixed by D-03.
pub const DATA_DIR_NAME: &str = ".thecompany";
/// The design tokens of the office, embedded so the native window matches the page without a second copy of the colour.
/// `include_str!` makes cargo rebuild when the file changes.
pub const DESIGN_TOKENS: &str = include_str!("../../src/design/tokens.css");

/// How long the shell waits for the server's ready line before it gives up and leaves the splash up.
const READY_TIMEOUT: Duration = Duration::from_secs(30);
/// How long the shell waits for the server to stop after its stdin closed. The server's own hard deadline is 10 s
/// (`shutdown()` in `server/index.ts`), so two more seconds before the process group is killed.
const QUIT_GRACE: Duration = Duration::from_secs(12);

/// The data directory could not be resolved from `THECOMPANY_DIR`.
#[derive(Debug, PartialEq, Eq)]
pub struct DataDirError(pub String);

impl std::fmt::Display for DataDirError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for DataDirError {}

/// Resolves the data directory: `THECOMPANY_DIR` when set and absolute, else `<home>/.thecompany`.
/// An empty value counts as unset; a relative value is refused so the data never lands in an unexpected working directory.
pub fn resolve_data_dir(
    thecompany_dir: Option<&str>,
    home: &Path,
) -> Result<PathBuf, DataDirError> {
    match thecompany_dir {
        None | Some("") => Ok(home.join(DATA_DIR_NAME)),
        Some(raw) => {
            let path = Path::new(raw);
            if path.is_absolute() {
                Ok(path.to_path_buf())
            } else {
                Err(DataDirError(format!(
                    "THECOMPANY_DIR must be an absolute path, got \"{raw}\""
                )))
            }
        }
    }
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

/// Copy of `css` with every comment replaced by spaces, byte for byte, so offsets still line up with `css`.
fn blank_comments(css: &str) -> String {
    let mut bytes = css.as_bytes().to_vec();
    let mut i = 0;
    while i + 1 < bytes.len() {
        if bytes[i] == b'/' && bytes[i + 1] == b'*' {
            let end = css[i + 2..]
                .find("*/")
                .map_or(bytes.len(), |found| i + 2 + found + 2);
            bytes[i..end].fill(b' ');
            i = end;
        } else {
            i += 1;
        }
    }
    String::from_utf8(bytes).unwrap_or_else(|_| css.to_string())
}

/// Offset of the `}` that closes the `{` at `open`, or `None` when the block never closes.
fn matching_brace(scan: &str, open: usize) -> Option<usize> {
    let mut depth = 0usize;
    for (offset, byte) in scan.bytes().enumerate().skip(open) {
        match byte {
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return Some(offset);
                }
            }
            _ => {}
        }
    }
    None
}

/// The value of the custom property `name` in the first block whose selector is exactly `:root`, trimmed.
/// A name outside that block, or in a block with any other selector (`:root[data-x]`), gives `None`.
pub fn css_root_token<'a>(css: &'a str, name: &str) -> Option<&'a str> {
    let blanked = blank_comments(css);
    let scan = blanked.as_str();
    let mut selector_start = 0;
    while let Some(found) = scan[selector_start..].find('{') {
        let open = selector_start + found;
        // An at-statement ending in `;` (`@import ...;`) can sit in front of the selector.
        let selector = scan[selector_start..open]
            .rsplit(';')
            .next()
            .unwrap_or("")
            .trim();
        let close = matching_brace(scan, open)?;
        if selector == ":root" {
            let mut start = open + 1;
            while start < close {
                let end = scan[start..close].find(';').map_or(close, |at| start + at);
                if let Some(colon) = scan[start..end].find(':')
                    && scan[start..start + colon].trim() == name
                {
                    return Some(css[start + colon + 1..end].trim());
                }
                start = end + 1;
            }
            return None;
        }
        selector_start = close + 1;
    }
    None
}

/// Parses `#rrggbb` (a hash and exactly six hex digits) into its channels.
pub fn parse_hex_color(value: &str) -> Option<(u8, u8, u8)> {
    let digits = value.strip_prefix('#')?;
    if digits.len() != 6 || !digits.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let channel = |at: usize| u8::from_str_radix(&digits[at..at + 2], 16).ok();
    Some((channel(0)?, channel(2)?, channel(4)?))
}

/// The window background: `--color-bg` of the embedded design tokens.
pub fn window_background() -> Option<(u8, u8, u8)> {
    css_root_token(DESIGN_TOKENS, "--color-bg").and_then(parse_hex_color)
}

/// The URL without its query string or fragment, safe to write to a log (the pairing secret travels in the query).
pub fn strip_query(url: &str) -> String {
    url.split(['?', '#']).next().unwrap_or("").to_string()
}

/// Environment variables that the webview side may set (graphics workarounds) and the Node child has no use for.
fn is_webview_env(name: &str) -> bool {
    ["WEBKIT_", "GDK_", "__NV_"]
        .iter()
        .any(|prefix| name.starts_with(prefix))
}

/// The pairing URL for the bridge on `port`: the one place the secret enters a URL, percent-encoded as a query value.
/// Never log the result; log it through `strip_query`.
fn pair_url(port: u16, secret: &str) -> Option<tauri::Url> {
    let mut url = tauri::Url::parse(&format!("http://127.0.0.1:{port}/pair")).ok()?;
    url.query_pairs_mut().append_pair("secret", secret);
    Some(url)
}

/// The data directory from `THECOMPANY_DIR` and `HOME`, or the reason it cannot be used.
fn data_dir_from_env() -> Result<PathBuf, DataDirError> {
    let requested = match std::env::var("THECOMPANY_DIR") {
        Ok(value) => Some(value),
        Err(std::env::VarError::NotPresent) => None,
        Err(std::env::VarError::NotUnicode(_)) => {
            return Err(DataDirError("THECOMPANY_DIR is not valid text".into()));
        }
    };
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_default();
    if requested.as_deref().is_none_or(str::is_empty) && !home.is_absolute() {
        return Err(DataDirError(
            "HOME is not set to an absolute path and THECOMPANY_DIR is not set".into(),
        ));
    }
    resolve_data_dir(requested.as_deref(), &home)
}

/// Append-only `shell.log` in the data directory (0600). Failures to write are ignored: the log is a convenience, and
/// it must never be the reason the shell stops. It never receives the pairing secret.
#[derive(Clone)]
struct ShellLog(Arc<Mutex<Option<File>>>);

impl ShellLog {
    fn open(data_dir: &Path) -> ShellLog {
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .mode(0o600)
            .open(data_dir.join("shell.log"))
            .ok();
        ShellLog(Arc::new(Mutex::new(file)))
    }

    fn line(&self, message: &str) {
        let seconds = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_secs());
        if let Ok(mut guard) = self.0.lock()
            && let Some(file) = guard.as_mut()
        {
            let _ = writeln!(file, "{seconds} {message}");
        }
    }
}

/// The Node child: its handle, the stdin pipe the shell keeps open (the server stops when it closes) and its process group.
struct Bridge {
    child: Child,
    stdin: Option<ChildStdin>,
    pgid: u32,
}

type SharedBridge = Arc<Mutex<Option<Bridge>>>;

/// What the pairing step needs once the child is running.
struct Started {
    port: u16,
    pid: u32,
    /// Receives one message when the child's own ready line arrived.
    ready: Receiver<()>,
}

/// `N` distinct free loopback ports, found by binding port 0 and letting go. The server's own `EADDRINUSE` handling
/// covers the short gap before it binds them.
fn free_ports<const N: usize>() -> std::io::Result<[u16; N]> {
    let mut held = Vec::with_capacity(N);
    let mut ports = [0u16; N];
    for port in &mut ports {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        *port = listener.local_addr()?.port();
        held.push(listener);
    }
    Ok(ports)
}

/// Spawns `node server/index.ts` in its own process group with the ports and data directory it needs, keeps its stdin
/// piped (parent-death watchdog) and reads its stdout on a thread. The pairing secret is never put in args or env.
fn start_bridge(data_dir: &Path, log: &ShellLog, shared: &SharedBridge) -> Result<Started, String> {
    let [port, hooks_port, mods_port] =
        free_ports::<3>().map_err(|error| format!("no free port: {error}"))?;
    let node = std::env::var_os("THECOMPANY_NODE")
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "node".into());
    // Dev-only sidecar: the repo root this crate was built from. Locating the server for an installed app is Phase 2.
    let server_dir = std::env::var_os("THECOMPANY_SERVER_DIR")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .map(Path::to_path_buf)
        })
        .ok_or("cannot locate the server directory")?;

    let mut command = Command::new(&node);
    command.arg("server/index.ts").current_dir(&server_dir);
    for (name, _) in std::env::vars_os() {
        if name.to_str().is_some_and(is_webview_env) {
            command.env_remove(&name);
        }
    }
    command
        .env("PORT", port.to_string())
        .env("OFFICE_HOOKS_PORT", hooks_port.to_string())
        .env("OFFICE_MODS_PORT", mods_port.to_string())
        .env("OFFICE_DIR", data_dir)
        .env("THECOMPANY_SHELL", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .process_group(0);
    let mut child = command
        .spawn()
        .map_err(|error| format!("cannot start {}: {error}", Path::new(&node).display()))?;
    let pid = child.id();
    let stdout = child
        .stdout
        .take()
        .ok_or("the server's stdout is not piped")?;
    let stdin = child.stdin.take();
    *shared.lock().map_err(|_| "bridge state poisoned")? = Some(Bridge {
        child,
        stdin,
        pgid: pid,
    });

    let (announce, ready) = mpsc::channel();
    let reader_log = log.clone();
    std::thread::spawn(move || {
        let mut announced = false;
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if !announced && parse_ready_line(&line, port) {
                announced = true;
                let _ = announce.send(());
                continue;
            }
            // Drain for as long as the child lives, so a full pipe never stalls it; a closed stdout is not an error.
            let _ = writeln!(std::io::stdout(), "{line}");
        }
        reader_log.line("node-stdout-closed");
    });
    Ok(Started { port, pid, ready })
}

/// Waits for this child's own ready line, then reads the secret the server wrote and navigates the window to `/pair`.
/// Only after the ready line, so a foreign listener on the port never receives the secret.
fn pair_when_ready(window: WebviewWindow, started: Started, data_dir: PathBuf, log: ShellLog) {
    if started.ready.recv_timeout(READY_TIMEOUT).is_err() {
        log.line("node-not-ready");
        eprintln!("{PRODUCT_NAME}: the server did not become ready");
        return;
    }
    log.line(&format!(
        "node-ready port={} pid={}",
        started.port, started.pid
    ));
    let secret = fs::read_to_string(data_dir.join("secret"))
        .map(|text| text.trim().to_string())
        .unwrap_or_default();
    if secret.is_empty() {
        log.line("secret-unreadable");
        return;
    }
    let Some(url) = pair_url(started.port, &secret) else {
        log.line("pair-url-invalid");
        return;
    };
    if let Err(error) = window.navigate(url) {
        log.line(&format!("navigate-failed {error}"));
    }
}

/// Stops the child: closes its stdin (the server's watchdog starts its shutdown), waits up to `grace`, then kills the
/// whole process group if it is still there.
fn stop_bridge(shared: &SharedBridge, log: &ShellLog, grace: Duration) {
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
    let _ = Command::new("kill")
        .args(["-s", "KILL", "--", &format!("-{}", bridge.pgid)])
        .status();
    let _ = bridge.child.wait();
}

/// Opens the window on the local splash, starts the Node child and, once it says it is ready, pairs the window with it.
pub fn run() {
    let data_dir = match data_dir_from_env() {
        Ok(dir) => dir,
        Err(error) => {
            eprintln!("{PRODUCT_NAME}: data directory refused: {error}");
            std::process::exit(2);
        }
    };
    if let Err(error) = fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(&data_dir)
    {
        eprintln!(
            "{PRODUCT_NAME}: cannot create the data directory {}: {error}",
            data_dir.display()
        );
        std::process::exit(1);
    }
    let log = ShellLog::open(&data_dir);
    let shared: SharedBridge = Arc::new(Mutex::new(None));

    let setup_log = log.clone();
    let setup_shared = Arc::clone(&shared);
    let built = tauri::Builder::default()
        .setup(move |app| {
            let page_log = setup_log.clone();
            let mut builder =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title(PRODUCT_NAME)
                    .inner_size(1440.0, 900.0)
                    .min_inner_size(380.0, 520.0)
                    .center()
                    .on_page_load(move |_webview, payload| {
                        if payload.event() == PageLoadEvent::Finished {
                            page_log.line(&format!(
                                "page-loaded {}",
                                strip_query(payload.url().as_str())
                            ));
                        }
                    });
            if let Some((r, g, b)) = window_background() {
                builder = builder.background_color(Color(r, g, b, 255));
            }
            let window = builder.build()?;
            match start_bridge(&data_dir, &setup_log, &setup_shared) {
                Ok(started) => {
                    let pair_dir = data_dir.clone();
                    let pair_log = setup_log.clone();
                    std::thread::spawn(move || {
                        pair_when_ready(window, started, pair_dir, pair_log)
                    });
                }
                Err(message) => {
                    setup_log.line(&format!("node-start-failed {message}"));
                    eprintln!("{PRODUCT_NAME}: {message}");
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!());
    match built {
        Ok(app) => app.run(move |_handle, event| {
            if let RunEvent::Exit = event {
                stop_bridge(&shared, &log, QUIT_GRACE);
            }
        }),
        Err(error) => {
            eprintln!("{PRODUCT_NAME} could not start: {error}");
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOME: &str = "/home/someone";

    #[test]
    fn data_dir_defaults_to_home_thecompany() {
        let dir = resolve_data_dir(None, Path::new(HOME)).unwrap();
        assert_eq!(dir, Path::new(HOME).join(".thecompany"));
    }

    #[test]
    fn data_dir_treats_empty_as_unset() {
        let dir = resolve_data_dir(Some(""), Path::new(HOME)).unwrap();
        assert_eq!(dir, Path::new(HOME).join(".thecompany"));
    }

    #[test]
    fn data_dir_refuses_a_relative_path() {
        assert!(resolve_data_dir(Some("relative/dir"), Path::new(HOME)).is_err());
    }

    #[test]
    fn data_dir_accepts_an_absolute_path() {
        let dir = resolve_data_dir(Some("/abs/dir"), Path::new(HOME)).unwrap();
        assert_eq!(dir, PathBuf::from("/abs/dir"));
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
    fn css_token_is_read_from_the_root_block() {
        assert_eq!(css_root_token(":root {\n  --a: b;\n}\n", "--a"), Some("b"));
    }

    #[test]
    fn css_token_ignores_a_name_outside_the_first_root_block() {
        let css = ":root {\n  --a: b;\n}\n:root {\n  --c: d;\n}\n";
        assert_eq!(css_root_token(css, "--c"), None);
        assert_eq!(css_root_token(":root {\n  --a: b;\n}\n", "--missing"), None);
    }

    #[test]
    fn css_token_needs_the_selector_to_be_exactly_root() {
        assert_eq!(
            css_root_token(":root[data-x='y'] {\n  --a: b;\n}\n", "--a"),
            None
        );
        assert_eq!(css_root_token("html :root {\n  --a: b;\n}\n", "--a"), None);
        // the first block is not :root, so a later :root block is not "the first"
        assert_eq!(
            css_root_token("body {\n  --z: 1;\n}\n:root {\n  --a: b;\n}\n", "--a"),
            Some("b")
        );
    }

    #[test]
    fn css_token_skips_comments_and_matches_names_exactly() {
        let css = "/* :root { --a: no; } */\n:root {\n  /* --a: no; */\n  --a-long: x;\n  --a: yes ;\n}\n";
        assert_eq!(css_root_token(css, "--a"), Some("yes"));
    }

    #[test]
    fn hex_color_accepts_a_hash_and_six_hex_digits() {
        let value = format!("#{:02x}{:02X}{:02x}", 1, 171, 35);
        assert_eq!(parse_hex_color(&value), Some((1, 171, 35)));
    }

    #[test]
    fn hex_color_refuses_anything_else() {
        assert_eq!(parse_hex_color("#zzzzzz"), None);
        assert_eq!(parse_hex_color("red"), None);
        assert_eq!(parse_hex_color("#12"), None);
        assert_eq!(parse_hex_color(""), None);
    }

    #[test]
    fn window_background_comes_from_the_embedded_design_tokens() {
        assert!(window_background().is_some());
    }

    #[test]
    fn webview_graphics_variables_stay_out_of_the_node_child() {
        assert!(is_webview_env("WEBKIT_DISABLE_COMPOSITING_MODE"));
        assert!(is_webview_env("GDK_BACKEND"));
        assert!(is_webview_env("__NV_PRIME_RENDER_OFFLOAD"));
        assert!(!is_webview_env("PATH"));
        assert!(!is_webview_env("THECOMPANY_DIR"));
    }

    #[test]
    fn pair_url_carries_the_secret_as_an_encoded_query_value() {
        let url = pair_url(4321, "a b&c").unwrap();
        assert_eq!(url.as_str(), "http://127.0.0.1:4321/pair?secret=a+b%26c");
        assert_eq!(strip_query(url.as_str()), "http://127.0.0.1:4321/pair");
    }

    /// A scratch data directory, a log in it and a shared bridge around `script` run by `sh` in its own process group.
    fn bridge_running(script: &str, name: &str) -> (PathBuf, ShellLog, SharedBridge, u32) {
        let dir =
            std::env::temp_dir().join(format!("thecompany-test-{name}-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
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

    #[test]
    fn strip_query_drops_the_pairing_secret() {
        assert_eq!(
            strip_query("http://127.0.0.1:1234/pair?secret=x"),
            "http://127.0.0.1:1234/pair"
        );
        assert_eq!(
            strip_query("http://127.0.0.1:1234/"),
            "http://127.0.0.1:1234/"
        );
    }
}
