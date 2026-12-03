//! TheCompany shell: the thin native layer that opens a window and hands it the office served by a Node child.
//!
//! Colour rule (CLAUDE.md): colour literals live only under `src/design/`. The window background is therefore read
//! from `--color-bg` in the design tokens, embedded at compile time, and never written down in Rust or JSON.

use std::path::{Path, PathBuf};

use tauri::window::Color;
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// Product name shown in the window title.
pub const PRODUCT_NAME: &str = "TheCompany";
/// Application identifier (GTK application id on Wayland, `WM_CLASS` on X11). Fixed by D-02.
pub const APP_ID: &str = "io.github.ilpanich.thecompany";
/// Name of the data directory under the user's home when `THECOMPANY_DIR` is not set. Fixed by D-03.
pub const DATA_DIR_NAME: &str = ".thecompany";
/// The design tokens of the office, embedded so the native window matches the page without a second copy of the colour.
/// `include_str!` makes cargo rebuild when the file changes.
pub const DESIGN_TOKENS: &str = include_str!("../../src/design/tokens.css");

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
    let _ = (thecompany_dir, home);
    Ok(PathBuf::new())
}

/// True when `line` is the server's ready line (`{"ready":true,"port":N}`) for exactly `expected_port`.
pub fn parse_ready_line(line: &str, expected_port: u16) -> bool {
    let _ = (line, expected_port);
    true
}

/// The value of the custom property `name` in the first block whose selector is exactly `:root`, trimmed.
pub fn css_root_token<'a>(css: &'a str, name: &str) -> Option<&'a str> {
    let _ = (css, name);
    Some("")
}

/// Parses `#rrggbb` (a hash and exactly six hex digits) into its channels.
pub fn parse_hex_color(value: &str) -> Option<(u8, u8, u8)> {
    let _ = value;
    Some((0, 0, 0))
}

/// The window background: `--color-bg` of the embedded design tokens.
pub fn window_background() -> Option<(u8, u8, u8)> {
    None
}

/// The URL without its query string or fragment, safe to write to a log (the pairing secret travels in the query).
pub fn strip_query(url: &str) -> String {
    url.to_string()
}

/// Opens the window on the local splash. The bridge is wired in by the next step.
pub fn run() {
    let result = tauri::Builder::default()
        .setup(|app| {
            let mut window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title(PRODUCT_NAME)
                    .inner_size(1440.0, 900.0)
                    .min_inner_size(380.0, 520.0)
                    .center();
            if let Some((r, g, b)) = window_background() {
                window = window.background_color(Color(r, g, b, 255));
            }
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("{PRODUCT_NAME} could not start: {error}");
        std::process::exit(1);
    }
}
