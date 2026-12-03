---
phase: 01-tauri-shell-and-graphics-gate
plan: 05
subsystem: security
tags: [tauri, capabilities, ipc, csp, rust, cargo-test]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: "01-01 Tauri shell crate (src-tauri, tauri =2.13.0, tauri-build =2.8.0)"
provides:
  - "src-tauri/capabilities/main.json: capability main-local, window main, zero permissions, no remote key"
  - "tauri.conf.json: explicit app.security.capabilities [main-local] and a closed CSP for the local splash"
  - "build.rs: empty app command manifest (commands(&[]))"
  - "src-tauri/tests/capabilities.rs: capability audit run by cargo test (14 tests, including negative self-tests of the audit)"
affects: [01-10 splash states, later plans adding a plugin or command (must update the audit deliberately), Phase 2 iframe/IPC work]

actuals:
  tokens: 3200
  tasks: 1
  commits: 1

plan_head_before: f365ad979f6567ba87cdcf39e439cdcdb58bd5fc
plan_head_after: 51092153130fb7a5beca60ede96e146520d02bd1

tech-stack:
  added: [serde_json under dev-dependencies (already a normal dependency, no new crate)]
  patterns:
    - "Each audit rule is a pure function over a serde_json Value, with tests feeding it deliberately bad input so a green run proves the audit can fail"
    - "Capabilities listed explicitly in tauri.conf.json so nothing in capabilities/ is enabled implicitly"

key-files:
  created:
    - src-tauri/capabilities/main.json
    - src-tauri/tests/capabilities.rs
  modified:
    - src-tauri/tauri.conf.json
    - src-tauri/build.rs
    - src-tauri/Cargo.toml

key-decisions:
  - "The audit is a Rust integration test (cargo test), not a node script, so it reads the same CARGO_MANIFEST_DIR as the build"
  - "Permission entries are audited in both shapes (string and object with identifier); forbidden namespaces are fs, shell, http, sql, process, opener, dialog"
  - "The audit also asserts lib.rs registers no invoke_handler and no plugin, and that build.rs keeps the empty command list"

patterns-established:
  - "Security baseline as a failing test: any new capability, plugin crate or command must change the audit in the same commit"

requirements-completed: [SHELL-04]

coverage:
  - id: D1
    description: "One zero-permission capability for window main, no remote key, listed explicitly in tauri.conf.json, with withGlobalTauri false"
    requirement: SHELL-04
    verification:
      - kind: unit
        ref: "cargo test -p thecompany --test capabilities (14 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "The audit fails on wildcards, remote URLs, forbidden plugin namespaces and crates, withGlobalTauri true, mismatched capability lists"
    requirement: SHELL-04
    verification:
      - kind: unit
        ref: "src-tauri/tests/capabilities.rs#audit_rejects_* and config_audit_rejects_global_tauri_and_mismatched_lists"
        status: pass
    human_judgment: false
  - id: D3
    description: "The Node-served origin really has no IPC at runtime in a release build"
    requirement: SHELL-04
    verification: []
    human_judgment: true
    rationale: "Research Pattern 8 asks for one manual DevTools check on the remote origin (A4); this plan proves the configuration, not the runtime behaviour, and it is recorded for the gate document"

duration: 14min
completed: 2026-12-03
status: complete
---

# Phase 1 Plan 05: Zero-IPC capability baseline Summary

**One zero-permission `main-local` capability for window `main`, an empty command manifest and a closed CSP, all guarded by a 14-test `cargo test` audit that fails on any wildcard, remote URL, forbidden plugin namespace or crate, or `withGlobalTauri: true`.**

## Performance

- **Duration:** 14 min
- **Completed:** 2026-12-03T20:43Z
- **Tasks:** 1
- **Files modified:** 5 (2 created, 3 modified)

## Accomplishments
- The main window has a capability with `permissions: []`, no `remote` key, `windows: ["main"]`, `platforms: ["linux"]`; `tauri-build` accepts the empty list (research assumption A3 holds).
- `app.security.capabilities` lists `main-local` explicitly, `withGlobalTauri` stays false, CSP `default-src 'self'; ... connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'` for the local splash.
- `build.rs` uses `try_build` with `AppManifest::new().commands(&[])`.
- `src-tauri/tests/capabilities.rs` audits the files on disk and the audit functions themselves against bad input.

## Task Commits

1. **Task 1: Zero-IPC capability baseline and its test** - `5109215` (feat)

**Plan metadata:** recorded in the docs commit that follows this summary.

## Files Created/Modified
- `src-tauri/capabilities/main.json` - zero-permission capability for window main
- `src-tauri/tauri.conf.json` - explicit capability list and CSP
- `src-tauri/build.rs` - empty application command manifest
- `src-tauri/Cargo.toml` - `serde_json` also under `[dev-dependencies]`
- `src-tauri/tests/capabilities.rs` - capability audit

## Decisions Made
See key-decisions. One note on the acceptance check "adding `fs:default` makes `cargo test` fail": it does fail, but earlier than the audit, because `tauri-build` rejects an unknown permission (`Permission fs:default not found`) while compiling the crate. The audit's own handling of the `fs:` prefix is covered by `audit_rejects_every_forbidden_prefix_in_both_entry_shapes`, which does not need the plugin installed.

## Deviations from Plan

None - plan executed exactly as written. The test file also covers the CSP, the empty command list in `build.rs` and the absence of `invoke_handler` and `.plugin(` in `lib.rs`, which the plan's must-haves ("app manifest exposes no application command") implied.

## Issues Encountered
None. `cargo clippy --all-targets -D warnings` and `cargo fmt --check` pass; `cargo clean` removed 3.3 GiB of build output (/home at 8% used before and after).

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
The baseline is in place for 01-10 (splash states). The one-off manual check that a remote origin cannot call `window.__TAURI_INTERNALS__.invoke` in a release build (research A4) is still owed to the gate document.

## Self-Check: PASSED

- FOUND: src-tauri/capabilities/main.json, src-tauri/tests/capabilities.rs
- FOUND commit 5109215 (ancestor of HEAD)
- `cargo test -p thecompany`: 20 unit + 14 capability tests pass; clippy and fmt clean

---
*Phase: 01-tauri-shell-and-graphics-gate*
*Completed: 2026-12-03*
