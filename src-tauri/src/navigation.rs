//! What the main window may load and what a link in it may open (SHELL-01, D-12, threats T-01-13 and T-01-14).
//!
//! The window shows content the shell does not control: agent output rendered by the office can carry a link or script that
//! tries to move the privileged window somewhere else. Both decisions here are pure functions over a URL string, so the
//! lookalike cases are unit tests and not a hope.

use std::process::{Command, Stdio};

use tauri::Url;

/// What to do with a link that asks for a new window.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExternalAction {
    /// Hand the URL to the system's default handler.
    Open,
    /// Do nothing.
    Ignore,
}

/// The origins the window may navigate to: the local splash, and the bridge when there is a ready one.
pub fn origins_for(bridge_port: Option<u16>) -> Vec<String> {
    let mut origins = vec!["tauri://localhost".to_string()];
    if let Some(port) = bridge_port {
        origins.push(format!("http://127.0.0.1:{port}"));
    }
    origins
}

/// True when `url` has exactly the scheme, host and port of `origin`, and carries no userinfo.
fn same_origin(url: &Url, origin: &Url) -> bool {
    let (Some(host), Some(origin_host)) = (url.host_str(), origin.host_str()) else {
        return false;
    };
    url.scheme() == origin.scheme()
        && host.eq_ignore_ascii_case(origin_host)
        && url.port_or_known_default() == origin.port_or_known_default()
        && url.username().is_empty()
        && url.password().is_none()
}

/// True when `url` has exactly the scheme, host and port of one of `origins`. No prefix or substring match: a different
/// port, `localhost` for `127.0.0.1`, a userinfo trick (`http://127.0.0.1:1@evil`), `file:`, `javascript:` and `data:` are
/// all refused, and so is anything that does not parse.
pub fn allowed(url: &str, origins: &[String]) -> bool {
    let Ok(url) = Url::parse(url) else {
        return false;
    };
    origins
        .iter()
        .filter_map(|origin| Url::parse(origin).ok())
        .any(|origin| same_origin(&url, &origin))
}

/// Whether a link that wants a new window is opened outside the app: only `http`, `https` and `mailto`.
pub fn external_action(url: &str) -> ExternalAction {
    let Ok(parsed) = Url::parse(url) else {
        return ExternalAction::Ignore;
    };
    match parsed.scheme() {
        "http" | "https" if parsed.host_str().is_some() => ExternalAction::Open,
        "mailto" => ExternalAction::Open,
        _ => ExternalAction::Ignore,
    }
}

/// Hands `url` to the system's default handler through `xdg-open`, when `external_action` says it may be opened. The URL
/// is one argument of the child, never a shell string. True when the handler was started. The child is reaped on a thread.
pub fn open_external(url: &str) -> bool {
    if external_action(url) != ExternalAction::Open {
        return false;
    }
    match Command::new("xdg-open")
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(mut child) => {
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            true
        }
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn guarded(port: u16) -> Vec<String> {
        origins_for(Some(port))
    }

    #[test]
    fn the_splash_and_the_bridge_are_allowed() {
        let origins = guarded(4321);
        assert!(allowed("tauri://localhost/index.html", &origins));
        assert!(allowed(
            "tauri://localhost/index.html?state=server-failed&detail=x",
            &origins
        ));
        assert!(allowed("http://127.0.0.1:4321/", &origins));
        assert!(allowed("http://127.0.0.1:4321/pair?secret=abc", &origins));
        assert!(allowed("http://127.0.0.1:4321/pair", &origins));
        assert!(allowed(
            "http://127.0.0.1:4321/pages/x/index.html",
            &origins
        ));
    }

    #[test]
    fn lookalike_origins_are_refused() {
        let origins = guarded(4321);
        for url in [
            "http://127.0.0.1:4322/",
            "http://127.0.0.1/",
            "http://127.0.0.1:43210/",
            "http://localhost:4321/",
            "http://127.0.0.2:4321/",
            "https://127.0.0.1:4321/",
            "https://example.com/",
            "http://example.com:4321/",
            "http://127.0.0.1:4321.evil.com/",
            "http://127.0.0.1:4321@evil.com/",
            "http://evil.com@127.0.0.1:4321/",
            "http://127.0.0.1.evil.com:4321/",
            "tauri://localhost.evil/index.html",
            "tauri://evil/index.html",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,x",
            "blob:http://127.0.0.1:4321/abc",
            "about:blank",
            "ftp://127.0.0.1:4321/",
            "",
            "not a url",
        ] {
            assert!(!allowed(url, &origins), "{url} must be refused");
        }
    }

    #[test]
    fn the_bridge_is_refused_until_there_is_one() {
        let splash_only = origins_for(None);
        assert!(allowed("tauri://localhost/index.html", &splash_only));
        assert!(!allowed("http://127.0.0.1:4321/", &splash_only));
    }

    #[test]
    fn matching_ignores_case_in_scheme_and_host_only() {
        let origins = guarded(4321);
        assert!(allowed("HTTP://127.0.0.1:4321/", &origins));
        assert!(allowed("TAURI://LOCALHOST/index.html", &origins));
    }

    #[test]
    fn a_malformed_origin_never_matches() {
        let broken = vec![
            "not an origin".to_string(),
            "http://".to_string(),
            String::new(),
        ];
        assert!(!allowed("http://127.0.0.1:4321/", &broken));
        assert!(!allowed("", &broken));
        assert!(!allowed("tauri://localhost/", &[]));
    }

    #[test]
    fn web_and_mail_links_open_outside_the_app() {
        for url in [
            "http://example.com/",
            "https://example.com/a?b=c#d",
            "HTTPS://EXAMPLE.COM/",
            "mailto:someone@example.com",
            "mailto:someone@example.com?subject=hi",
        ] {
            assert_eq!(external_action(url), ExternalAction::Open, "{url}");
        }
    }

    #[test]
    fn every_other_link_is_ignored() {
        for url in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,x",
            "vbscript:msgbox(1)",
            "tauri://localhost/index.html",
            "ftp://example.com/",
            "ssh://example.com/",
            "x-custom://thing",
            "-oProxyCommand=evil",
            "http:",
            "https://",
            "",
            "not a url",
        ] {
            assert_eq!(external_action(url), ExternalAction::Ignore, "{url}");
        }
    }
}
