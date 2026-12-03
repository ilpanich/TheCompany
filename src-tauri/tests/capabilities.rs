//! Capability audit (SHELL-04, D-22, threat T-01-03).
//!
//! In Phase 1 the Node-served page in window `main` is untrusted from Tauri's point of view: it gets no IPC.
//! These tests read the same files the build reads (`CARGO_MANIFEST_DIR`) and fail when a capability gains a
//! wildcard, a remote URL, a forbidden plugin permission, or when `withGlobalTauri` turns on. Every rule is a
//! small function over a JSON value so the audit can be checked against deliberately bad input as well.

use serde_json::{Value, json};
use std::fs;
use std::path::PathBuf;

/// Permission prefixes that Phase 1 never grants: they reach the filesystem, processes, the network or the host UI.
const FORBIDDEN_PREFIXES: [&str; 7] = [
    "fs:", "shell:", "http:", "sql:", "process:", "opener:", "dialog:",
];

/// Plugin crates that must not be a dependency of the shell in Phase 1.
const FORBIDDEN_CRATES: [&str; 4] = [
    "tauri-plugin-fs",
    "tauri-plugin-shell",
    "tauri-plugin-http",
    "tauri-plugin-sql",
];

/// The only plugin registrations the shell may carry. The single-instance plugin has no command and no permission, so it
/// reaches the webview with nothing. Any other plugin must be added here deliberately, in the same commit.
const ALLOWED_PLUGIN_REGISTRATIONS: [&str; 1] = ["tauri_plugin_single_instance::init("];

fn manifest_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn read_json(path: &PathBuf) -> Value {
    let text =
        fs::read_to_string(path).unwrap_or_else(|e| panic!("cannot read {}: {e}", path.display()));
    serde_json::from_str(&text)
        .unwrap_or_else(|e| panic!("{} is not valid JSON: {e}", path.display()))
}

/// Every capability file as (file name, parsed JSON), sorted by name.
fn capability_files() -> Vec<(String, Value)> {
    let dir = manifest_dir().join("capabilities");
    let mut files: Vec<(String, Value)> = fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("cannot read {}: {e}", dir.display()))
        .map(|entry| entry.expect("directory entry").path())
        .filter(|path| path.extension().is_some_and(|ext| ext == "json"))
        .map(|path| {
            let name = path
                .file_name()
                .expect("file name")
                .to_string_lossy()
                .into_owned();
            (name, read_json(&path))
        })
        .collect();
    files.sort_by(|a, b| a.0.cmp(&b.0));
    files
}

/// The identifier of a permission entry, which is a string or an object with an `identifier` key.
fn permission_identifier(entry: &Value) -> String {
    match entry {
        Value::String(id) => id.clone(),
        Value::Object(map) => map
            .get("identifier")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_owned(),
        other => other.to_string(),
    }
}

/// Every problem found in one capability file; empty when the file is acceptable.
fn audit_capability(name: &str, capability: &Value) -> Vec<String> {
    let mut problems = Vec::new();
    if capability.get("remote").is_some() {
        problems.push(format!(
            "{name}: has a `remote` key, the Node-served origin must not be granted IPC"
        ));
    }
    if capability.get("windows") != Some(&json!(["main"])) {
        problems.push(format!(
            "{name}: `windows` is {}, expected [\"main\"]",
            capability
                .get("windows")
                .map_or("absent".to_owned(), Value::to_string)
        ));
    }
    if capability.get("webviews").is_some() {
        problems.push(format!(
            "{name}: has a `webviews` key, only the `windows` list is allowed"
        ));
    }
    let permissions = capability
        .get("permissions")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_else(|| {
            problems.push(format!("{name}: `permissions` is absent or not an array"));
            Vec::new()
        });
    for entry in &permissions {
        let id = permission_identifier(entry);
        if id.contains('*') {
            problems.push(format!("{name}: permission `{id}` contains a wildcard"));
        }
        if let Some(prefix) = FORBIDDEN_PREFIXES.iter().find(|p| id.starts_with(**p)) {
            problems.push(format!(
                "{name}: permission `{id}` uses the forbidden `{prefix}` plugin namespace"
            ));
        }
    }
    problems
}

/// Every problem found in the app configuration against the capability identifiers on disk.
fn audit_config(config: &Value, identifiers: &[String]) -> Vec<String> {
    let mut problems = Vec::new();
    let app = config.get("app");
    if app.and_then(|a| a.get("withGlobalTauri")) != Some(&json!(false)) {
        problems.push("tauri.conf.json: app.withGlobalTauri must be false".to_owned());
    }
    let listed: Option<Vec<String>> = app
        .and_then(|a| a.get("security"))
        .and_then(|s| s.get("capabilities"))
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .map(|v| v.as_str().unwrap_or("").to_owned())
                .collect()
        });
    match listed {
        None => problems.push(
            "tauri.conf.json: app.security.capabilities is absent, so every file in capabilities/ would be enabled implicitly"
                .to_owned(),
        ),
        Some(mut listed) => {
            let mut expected = identifiers.to_vec();
            listed.sort();
            expected.sort();
            if listed != expected {
                problems.push(format!(
                    "tauri.conf.json: app.security.capabilities is {listed:?}, capability files declare {expected:?}"
                ));
            }
        }
    }
    problems
}

/// Names of forbidden plugin crates mentioned on a non-comment line of a Cargo manifest.
fn forbidden_crates_in(manifest: &str) -> Vec<&'static str> {
    FORBIDDEN_CRATES
        .iter()
        .copied()
        .filter(|krate| {
            manifest
                .lines()
                .map(str::trim)
                .filter(|line| !line.starts_with('#'))
                .any(|line| line.starts_with(krate) || line.contains(&format!("\"{krate}\"")))
        })
        .collect()
}

/// The `.plugin(...)` registrations on non-comment lines of Rust source that are not in the allow-list, each shown
/// with the start of what follows the call.
fn unexpected_plugin_registrations(source: &str) -> Vec<String> {
    let code: String = source
        .lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n");
    let mut found = Vec::new();
    for (at, _) in code.match_indices(".plugin(") {
        let rest = code[at + ".plugin(".len()..].trim_start();
        if !ALLOWED_PLUGIN_REGISTRATIONS
            .iter()
            .any(|allowed| rest.starts_with(allowed))
        {
            found.push(rest.chars().take(48).collect());
        }
    }
    found
}

#[test]
fn exactly_one_capability_file() {
    let files = capability_files();
    let names: Vec<&str> = files.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(
        names,
        ["main.json"],
        "capabilities/ must hold exactly main.json, found {names:?}"
    );
}

#[test]
fn capability_files_pass_the_audit() {
    for (name, capability) in capability_files() {
        let problems = audit_capability(&name, &capability);
        assert!(problems.is_empty(), "{}", problems.join("\n"));
    }
}

#[test]
fn main_capability_has_no_permission_at_all() {
    let (_, main) = capability_files().into_iter().next().expect("main.json");
    assert_eq!(main["identifier"], "main-local");
    assert_eq!(
        main["permissions"],
        json!([]),
        "the Node-served origin gets zero permissions in Phase 1"
    );
}

#[test]
fn app_config_lists_the_capabilities_and_has_no_global_tauri() {
    let config = read_json(&manifest_dir().join("tauri.conf.json"));
    let identifiers: Vec<String> = capability_files()
        .iter()
        .map(|(name, capability)| {
            capability["identifier"]
                .as_str()
                .unwrap_or_else(|| panic!("{name}: `identifier` is not a string"))
                .to_owned()
        })
        .collect();
    let problems = audit_config(&config, &identifiers);
    assert!(problems.is_empty(), "{}", problems.join("\n"));
}

#[test]
fn csp_for_the_local_splash_is_closed() {
    let config = read_json(&manifest_dir().join("tauri.conf.json"));
    let csp = config["app"]["security"]["csp"]
        .as_str()
        .expect("app.security.csp is set");
    for directive in [
        "default-src 'self'",
        "connect-src 'none'",
        "object-src 'none'",
        "frame-ancestors 'none'",
    ] {
        assert!(csp.contains(directive), "csp lacks `{directive}`: {csp}");
    }
}

#[test]
fn no_forbidden_plugin_crate_is_a_dependency() {
    let shell_manifest =
        fs::read_to_string(manifest_dir().join("Cargo.toml")).expect("src-tauri/Cargo.toml");
    let root_manifest =
        fs::read_to_string(manifest_dir().join("..").join("Cargo.toml")).expect("Cargo.toml");
    for (label, text) in [
        ("src-tauri/Cargo.toml", shell_manifest),
        ("Cargo.toml", root_manifest),
    ] {
        let found = forbidden_crates_in(&text);
        assert!(
            found.is_empty(),
            "{label} depends on forbidden plugin crates: {found:?}"
        );
    }
}

#[test]
fn the_app_manifest_exposes_no_command() {
    let build_rs = fs::read_to_string(manifest_dir().join("build.rs")).expect("src-tauri/build.rs");
    assert!(
        build_rs.contains(".commands(&[])"),
        "build.rs must declare an empty command list"
    );
    let lib_rs = fs::read_to_string(manifest_dir().join("src").join("lib.rs"))
        .expect("src-tauri/src/lib.rs");
    assert!(
        !lib_rs.contains("invoke_handler"),
        "lib.rs registers an invoke handler, no command may be exposed"
    );
    assert_eq!(
        unexpected_plugin_registrations(&lib_rs),
        Vec::<String>::new(),
        "lib.rs registers a plugin that is not in ALLOWED_PLUGIN_REGISTRATIONS"
    );
}

// The audit itself must fail on bad input, otherwise a green run proves nothing.

fn good_capability() -> Value {
    json!({ "identifier": "main-local", "windows": ["main"], "permissions": [] })
}

#[test]
fn audit_rejects_a_remote_key() {
    let mut capability = good_capability();
    capability["remote"] = json!({ "urls": ["http://127.0.0.1:*"] });
    assert!(!audit_capability("x.json", &capability).is_empty());
}

#[test]
fn audit_rejects_wildcards() {
    let mut capability = good_capability();
    capability["windows"] = json!(["*"]);
    assert!(!audit_capability("x.json", &capability).is_empty());
    let mut capability = good_capability();
    capability["permissions"] = json!(["core:window:*"]);
    assert!(!audit_capability("x.json", &capability).is_empty());
}

#[test]
fn audit_rejects_every_forbidden_prefix_in_both_entry_shapes() {
    for prefix in FORBIDDEN_PREFIXES {
        let id = format!("{prefix}default");
        let mut capability = good_capability();
        capability["permissions"] = json!([id]);
        assert!(
            !audit_capability("x.json", &capability).is_empty(),
            "string entry {id} accepted"
        );
        capability["permissions"] = json!([{ "identifier": id, "allow": [] }]);
        assert!(
            !audit_capability("x.json", &capability).is_empty(),
            "object entry {id} accepted"
        );
    }
}

#[test]
fn audit_rejects_other_windows_and_missing_permissions() {
    let mut capability = good_capability();
    capability["windows"] = json!(["main", "other"]);
    assert!(!audit_capability("x.json", &capability).is_empty());
    let mut capability = good_capability();
    capability
        .as_object_mut()
        .expect("object")
        .remove("permissions");
    assert!(!audit_capability("x.json", &capability).is_empty());
}

#[test]
fn audit_accepts_the_good_capability() {
    assert!(audit_capability("x.json", &good_capability()).is_empty());
}

#[test]
fn config_audit_rejects_global_tauri_and_mismatched_lists() {
    let ids = vec!["main-local".to_owned()];
    let good = json!({ "app": { "withGlobalTauri": false, "security": { "capabilities": ["main-local"] } } });
    assert!(audit_config(&good, &ids).is_empty());
    let global = json!({ "app": { "withGlobalTauri": true, "security": { "capabilities": ["main-local"] } } });
    assert!(!audit_config(&global, &ids).is_empty());
    let unlisted = json!({ "app": { "withGlobalTauri": false } });
    assert!(!audit_config(&unlisted, &ids).is_empty());
    let extra = json!({ "app": { "withGlobalTauri": false, "security": { "capabilities": ["main-local", "other"] } } });
    assert!(!audit_config(&extra, &ids).is_empty());
}

#[test]
fn crate_scan_finds_forbidden_plugins_and_ignores_comments() {
    assert_eq!(
        forbidden_crates_in("[dependencies]\ntauri-plugin-fs = \"2\"\n"),
        ["tauri-plugin-fs"]
    );
    assert_eq!(
        forbidden_crates_in(
            "[dependencies]\nfs = { package = \"tauri-plugin-shell\", version = \"2\" }\n"
        ),
        ["tauri-plugin-shell"]
    );
    assert!(
        forbidden_crates_in("# tauri-plugin-http would be wrong\n[dependencies]\ntauri = \"2\"\n")
            .is_empty()
    );
}

#[test]
fn plugin_scan_allows_only_the_listed_registrations() {
    let single = "builder = builder.plugin(tauri_plugin_single_instance::init(|a, _, _| {}));";
    assert!(unexpected_plugin_registrations(single).is_empty());
    let wrapped =
        "builder\n    .plugin(\n        tauri_plugin_single_instance::init(|a, _, _| {}),\n    )";
    assert!(unexpected_plugin_registrations(wrapped).is_empty());
    let other = "builder.plugin(tauri_plugin_fs::init())";
    assert_eq!(
        unexpected_plugin_registrations(other),
        ["tauri_plugin_fs::init())"]
    );
    // a lookalike prefix and a second registration next to an allowed one are both caught
    let lookalike = "b.plugin(tauri_plugin_single_instance_evil::init())";
    assert_eq!(unexpected_plugin_registrations(lookalike).len(), 1);
    let mixed =
        "b.plugin(tauri_plugin_single_instance::init(f)).plugin(tauri_plugin_shell::init())";
    assert_eq!(unexpected_plugin_registrations(mixed).len(), 1);
    assert!(
        unexpected_plugin_registrations("// .plugin(tauri_plugin_fs::init())\nfn x() {}")
            .is_empty()
    );
}
