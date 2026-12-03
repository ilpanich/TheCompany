//! TheCompany shell: the thin native layer that opens a window and hands it the office served by a Node child.
//!
//! Colour rule (CLAUDE.md): colour literals live only under `src/design/`. The window background is therefore read
//! from `--color-bg` in the design tokens, embedded at compile time, and never written down in Rust or JSON.

mod navigation;
mod node;

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::window::Color;
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use navigation::{allowed, open_external, origins_for};
use node::{
    BridgeConfig, BridgeEvent, LockError, SharedBridge, acquire_lock, node_command, run_bridge,
    splash_url, stop_bridge,
};

/// Product name shown in the window title.
pub const PRODUCT_NAME: &str = "TheCompany";
/// Application identifier (GTK application id on Wayland, `WM_CLASS` on X11). Fixed by D-02.
pub const APP_ID: &str = "io.github.ilpanich.thecompany";
/// Name of the data directory under the user's home when `THECOMPANY_DIR` is not set. Fixed by D-03.
pub const DATA_DIR_NAME: &str = ".thecompany";
/// The design tokens of the office, embedded so the native window matches the page without a second copy of the colour.
/// `include_str!` makes cargo rebuild when the file changes.
pub const DESIGN_TOKENS: &str = include_str!("../../src/design/tokens.css");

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

/// The page URL as it may appear in `shell.log`: the shell's own splash pages keep their query (it holds only the state
/// code and the server's first error line, so the log shows which state the window was sent to), every other URL loses it,
/// because the pairing secret travels in the query of `/pair`.
fn loggable_url(url: &str) -> String {
    if url.starts_with("tauri://localhost/") {
        url.split('#').next().unwrap_or("").to_string()
    } else {
        strip_query(url)
    }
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
///
/// Without a usable data directory there is no file to write to; [`ShellLog::to_stderr`] then says the same lines on stderr.
#[derive(Clone)]
pub(crate) struct ShellLog {
    file: Arc<Mutex<Option<File>>>,
    echo: bool,
}

impl ShellLog {
    pub(crate) fn open(data_dir: &Path) -> ShellLog {
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .mode(0o600)
            .open(data_dir.join("shell.log"))
            .ok();
        ShellLog {
            file: Arc::new(Mutex::new(file)),
            echo: false,
        }
    }

    /// A log with no file: every line goes to stderr, prefixed with the product name.
    fn to_stderr() -> ShellLog {
        ShellLog {
            file: Arc::new(Mutex::new(None)),
            echo: true,
        }
    }

    pub(crate) fn line(&self, message: &str) {
        if self.echo {
            eprintln!("{PRODUCT_NAME}: {message}");
        }
        let seconds = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |elapsed| elapsed.as_secs());
        if let Ok(mut guard) = self.file.lock()
            && let Some(file) = guard.as_mut()
        {
            let _ = writeln!(file, "{seconds} {message}");
        }
    }
}

/// The directory holding `server/index.ts`: `THECOMPANY_SERVER_DIR`, else the repo root this crate was built from.
/// A dev-only sidecar; locating the server for an installed app is Phase 2.
fn server_dir_from_env() -> Option<PathBuf> {
    std::env::var_os("THECOMPANY_SERVER_DIR")
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .map(Path::to_path_buf)
        })
}

/// True when this shell must register as the single instance of the app: a data directory chosen by the user's
/// environment is a test or a second office, and those must not talk to the shell of the default one.
fn is_default_instance(thecompany_dir: Option<&std::ffi::OsStr>) -> bool {
    thecompany_dir.is_none_or(|value| value.is_empty())
}

/// Brings the main window forward: a second launch of the app lands here, in the first one.
fn focus_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Sends the window to the splash page in `state`, with `detail` as the text under the message.
fn show_splash(window: &WebviewWindow, log: &ShellLog, state: &str, detail: &str) {
    let Some(url) = splash_url(state, detail) else {
        log.line("splash-url-invalid");
        return;
    };
    if let Err(error) = window.navigate(url) {
        log.line(&format!("navigate-failed {error}"));
    }
}

/// The origins the main window may navigate to, shared between the navigation guard and the code that learns the bridge port.
type Origins = Arc<Mutex<Vec<String>>>;

/// Replaces the allowed origins: the splash, plus the bridge on `bridge_port` when there is one.
fn set_origins(origins: &Origins, bridge_port: Option<u16>) {
    if let Ok(mut guard) = origins.lock() {
        *guard = origins_for(bridge_port);
    }
}

/// Acts on what the supervisor of the Node child reports: pairs the window once the server is ready, and moves it to the
/// splash when the server cannot start or stops by itself. The bridge origin is allowed only while a ready server is behind it.
fn on_bridge_event(
    window: &WebviewWindow,
    data_dir: &Path,
    log: &ShellLog,
    origins: &Origins,
    event: BridgeEvent,
) {
    match event {
        BridgeEvent::Ready { port, .. } => {
            // Only after the ready line, so a foreign listener on the port never receives the secret.
            let secret = fs::read_to_string(data_dir.join("secret"))
                .map(|text| text.trim().to_string())
                .unwrap_or_default();
            if secret.is_empty() {
                log.line("secret-unreadable");
                return;
            }
            let Some(url) = pair_url(port, &secret) else {
                log.line("pair-url-invalid");
                return;
            };
            set_origins(origins, Some(port));
            if let Err(error) = window.navigate(url) {
                log.line(&format!("navigate-failed {error}"));
            }
        }
        BridgeEvent::NotReady => {
            eprintln!("{PRODUCT_NAME}: the server did not become ready");
        }
        BridgeEvent::NodeMissing(why) => {
            eprintln!("{PRODUCT_NAME}: Node.js not found: {why}");
            set_origins(origins, None);
            show_splash(window, log, "node-missing", "");
        }
        BridgeEvent::NodeOld(version) => {
            eprintln!("{PRODUCT_NAME}: Node.js is too old: found {version}");
            set_origins(origins, None);
            show_splash(window, log, "node-old", &version);
        }
        BridgeEvent::Failed(detail) => {
            eprintln!("{PRODUCT_NAME}: the server could not start: {detail}");
            set_origins(origins, None);
            show_splash(window, log, "server-failed", &detail);
        }
        BridgeEvent::Exited(how) => {
            eprintln!("{PRODUCT_NAME}: the server stopped: {how}");
            set_origins(origins, None);
            show_splash(window, log, "server-exited", &how);
        }
    }
}

/// Gives the window `APP_ID` as its identity before GTK starts. GTK takes the Wayland application id and the instance part
/// of the X11 `WM_CLASS` from the program name, which defaults to the binary name (`thecompany`), so a desktop entry named
/// after `APP_ID` would not match the window. The class part of `WM_CLASS` stays GTK's capitalised form of the same name
/// (`Io.github.ilpanich.thecompany`): GTK offers no earlier hook for it than the window's own realisation.
/// Must run before the first GTK call, which is why it is the first thing `run` does.
fn set_window_identity() {
    glib::set_prgname(Some(APP_ID));
}

/// What the splash shows under "can't use its data folder": the folder the user asked for when there is one (a relative
/// `THECOMPANY_DIR` is shown as typed), else the reason.
fn data_dir_detail(requested: Option<&str>, reason: &str) -> String {
    requested
        .filter(|value| !value.is_empty())
        .unwrap_or(reason)
        .to_string()
}

/// Makes sure `dir` exists (0700). The error is the path, as the splash shows it.
fn ensure_data_dir(dir: &Path) -> Result<(), String> {
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(dir)
        .map_err(|error| {
            eprintln!(
                "{PRODUCT_NAME}: cannot create the data directory {}: {error}",
                dir.display()
            );
            dir.display().to_string()
        })
}

/// Resolves the data directory and makes sure it exists. The error is the text for the splash.
fn prepare_data_dir() -> Result<PathBuf, String> {
    let requested = std::env::var("THECOMPANY_DIR").ok();
    let data_dir = data_dir_from_env().map_err(|error| {
        eprintln!("{PRODUCT_NAME}: data directory refused: {error}");
        data_dir_detail(requested.as_deref(), &error.0)
    })?;
    ensure_data_dir(&data_dir)?;
    Ok(data_dir)
}

/// The one main window, on the local splash and confined to it and the bridge origin. `webview_dir` is where WebKit keeps
/// its storage; without one (no usable data directory) the window is incognito, so nothing is written anywhere.
fn build_main_window(
    app: &tauri::App,
    log: &ShellLog,
    origins: &Origins,
    webview_dir: Option<PathBuf>,
) -> tauri::Result<WebviewWindow> {
    let page_log = log.clone();
    let guard_origins = Arc::clone(origins);
    let guard_log = log.clone();
    let window_log = log.clone();
    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title(PRODUCT_NAME)
        .inner_size(1440.0, 900.0)
        .min_inner_size(380.0, 520.0)
        .center()
        // The window may only show the splash and the bridge: agent output rendered in it can try to move it.
        .on_navigation(move |url| {
            let permitted = guard_origins
                .lock()
                .is_ok_and(|current| allowed(url.as_str(), &current));
            if !permitted {
                let shown = strip_query(url.as_str());
                eprintln!("{PRODUCT_NAME}: navigation blocked: {shown}");
                guard_log.line(&format!("navigation-blocked {shown}"));
            }
            permitted
        })
        // Never a second window: web and mail links go to the system's handler, everything else is dropped.
        .on_new_window(move |url, _features| {
            let shown = strip_query(url.as_str());
            if open_external(url.as_str()) {
                window_log.line(&format!("new-window-external {shown}"));
            } else {
                eprintln!("{PRODUCT_NAME}: new window blocked: {shown}");
                window_log.line(&format!("new-window-denied {shown}"));
            }
            NewWindowResponse::Deny
        })
        .on_page_load(move |_webview, payload| {
            if payload.event() == PageLoadEvent::Finished {
                page_log.line(&format!(
                    "page-loaded {}",
                    loggable_url(payload.url().as_str())
                ));
            }
        });
    builder = match webview_dir {
        Some(dir) => builder.data_directory(dir),
        None => builder.incognito(true),
    };
    if let Some((r, g, b)) = window_background() {
        builder = builder.background_color(Color(r, g, b, 255));
    }
    builder.build()
}

/// The shell when the data directory cannot be used: no lock, no server and no log file, only the window with the
/// `data-dir` splash (and the lines of the log on stderr) until the user closes it.
fn run_without_data_dir(detail: String) {
    let log = ShellLog::to_stderr();
    let origins: Origins = Arc::new(Mutex::new(origins_for(None)));
    let built = tauri::Builder::default()
        .setup(move |app| {
            let window = build_main_window(app, &log, &origins, None)?;
            show_splash(&window, &log, "data-dir", &detail);
            Ok(())
        })
        .build(tauri::generate_context!());
    match built {
        Ok(app) => app.run(|_handle, _event| {}),
        Err(error) => {
            eprintln!("{PRODUCT_NAME} could not start: {error}");
            std::process::exit(1);
        }
    }
}

/// Opens the window on the local splash, starts the Node child and, once it says it is ready, pairs the window with it.
pub fn run() {
    set_window_identity();
    let data_dir = match prepare_data_dir() {
        Ok(dir) => dir,
        Err(detail) => return run_without_data_dir(detail),
    };
    let log = ShellLog::open(&data_dir);
    let shared: SharedBridge = Arc::new(Mutex::new(None));

    let mut builder = tauri::Builder::default();
    // The single-instance plugin talks over the session bus under the app identifier, so it takes part only in the
    // default instance. It runs (and, in a second launch, exits) before `setup`, which is why the data directory lock is
    // taken there and not earlier: a second launch of the default instance focuses the first window and never reaches it.
    if is_default_instance(std::env::var_os("THECOMPANY_DIR").as_deref()) {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main(app);
        }));
    }

    let setup_log = log.clone();
    let setup_shared = Arc::clone(&shared);
    let origins: Origins = Arc::new(Mutex::new(origins_for(None)));
    let built = builder
        .setup(move |app| {
            // One shell per data directory, however the second one was started. The handle stays open (in the app state)
            // for the life of the process; the system drops the lock when the process ends, even by SIGKILL.
            match acquire_lock(&data_dir) {
                Ok(lock) => {
                    app.manage(lock);
                }
                Err(LockError::Held) => {
                    eprintln!(
                        "{PRODUCT_NAME}: another instance is already using {}; quit it first",
                        data_dir.display()
                    );
                    std::process::exit(2);
                }
                Err(LockError::Io(error)) => {
                    eprintln!(
                        "{PRODUCT_NAME}: cannot lock the data directory {}: {error}",
                        data_dir.display()
                    );
                    std::process::exit(1);
                }
            }
            // WebKit's own storage (localStorage, cookies, caches) lives in the data directory, so it stays with the data
            // and parallel instances on other data directories stay apart.
            let webview_dir = data_dir.join("webview");
            fs::DirBuilder::new()
                .recursive(true)
                .mode(0o700)
                .create(&webview_dir)?;
            let window = build_main_window(app, &setup_log, &origins, Some(webview_dir))?;
            let Some(server_dir) = server_dir_from_env() else {
                on_bridge_event(
                    &window,
                    &data_dir,
                    &setup_log,
                    &origins,
                    BridgeEvent::Failed("cannot locate the server directory".into()),
                );
                return Ok(());
            };
            let config = BridgeConfig {
                node: node_command(),
                server_dir,
                data_dir,
            };
            let supervisor_log = setup_log.clone();
            std::thread::spawn(move || {
                run_bridge(&config, &supervisor_log, &setup_shared, |event| {
                    on_bridge_event(&window, &config.data_dir, &supervisor_log, &origins, event);
                });
            });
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
    fn the_data_dir_splash_shows_the_requested_folder_as_typed_else_the_reason() {
        assert_eq!(
            data_dir_detail(Some("relative/dir"), "must be absolute"),
            "relative/dir"
        );
        assert_eq!(
            data_dir_detail(Some(""), "HOME is not set"),
            "HOME is not set"
        );
        assert_eq!(data_dir_detail(None, "HOME is not set"), "HOME is not set");
    }

    #[test]
    fn a_data_dir_that_cannot_be_made_is_reported_with_its_path() {
        let blocker =
            std::env::temp_dir().join(format!("thecompany-datadir-{}", std::process::id()));
        fs::write(&blocker, "a file, not a folder").unwrap();
        let below = blocker.join("data");
        assert_eq!(ensure_data_dir(&below), Err(below.display().to_string()));
        assert_eq!(ensure_data_dir(&std::env::temp_dir()), Ok(()));
        fs::remove_file(blocker).unwrap();
    }

    #[test]
    fn data_dir_accepts_an_absolute_path() {
        let dir = resolve_data_dir(Some("/abs/dir"), Path::new(HOME)).unwrap();
        assert_eq!(dir, PathBuf::from("/abs/dir"));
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
    fn pair_url_carries_the_secret_as_an_encoded_query_value() {
        let url = pair_url(4321, "a b&c").unwrap();
        assert_eq!(url.as_str(), "http://127.0.0.1:4321/pair?secret=a+b%26c");
        assert_eq!(strip_query(url.as_str()), "http://127.0.0.1:4321/pair");
    }

    #[test]
    fn the_log_keeps_the_splash_query_and_drops_every_other_query() {
        assert_eq!(
            loggable_url("tauri://localhost/index.html?state=server-failed&detail=boom"),
            "tauri://localhost/index.html?state=server-failed&detail=boom"
        );
        assert_eq!(
            loggable_url("tauri://localhost/index.html"),
            "tauri://localhost/index.html"
        );
        assert_eq!(
            loggable_url("http://127.0.0.1:1234/pair?secret=x"),
            "http://127.0.0.1:1234/pair"
        );
        // a lookalike host never keeps its query
        assert_eq!(
            loggable_url("tauri://localhost.evil/index.html?secret=x"),
            "tauri://localhost.evil/index.html"
        );
    }

    #[test]
    fn only_the_default_instance_registers_as_single_instance() {
        use std::ffi::OsStr;
        assert!(is_default_instance(None));
        assert!(is_default_instance(Some(OsStr::new(""))));
        assert!(!is_default_instance(Some(OsStr::new("/tmp/office"))));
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
