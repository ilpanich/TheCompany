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
