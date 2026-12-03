//! What the main window may load and what a link in it may open (SHELL-01, D-12, threats T-01-13 and T-01-14).
//!
//! The window shows content the shell does not control: agent output rendered by the office can carry a link or script that
//! tries to move the privileged window somewhere else. Both decisions here are pure functions over a URL string, so the
//! lookalike cases are unit tests and not a hope.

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
    let _ = bridge_port;
    Vec::new()
}

/// True when `url` has exactly the scheme, host and port of one of `origins`. No prefix or substring match: a different
/// port, `localhost` for `127.0.0.1`, a userinfo trick (`http://127.0.0.1:1@evil`), `file:`, `javascript:` and `data:` are
/// all refused.
pub fn allowed(url: &str, origins: &[String]) -> bool {
    let _ = (url, origins);
    false
}

/// Whether a link that wants a new window is opened outside the app: only `http`, `https` and `mailto`.
pub fn external_action(url: &str) -> ExternalAction {
    let _ = url;
    ExternalAction::Ignore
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
