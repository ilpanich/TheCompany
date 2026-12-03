---
phase: 01-tauri-shell-and-graphics-gate
plan: 07
subsystem: infra
tags: [tauri, rust, single-instance, flock, wry, navigation-guard, xdg-open, xvfb, wayland]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: "01-01 walking skeleton and smoke script, 01-04 identity constants and stdin watchdog, 01-05 zero-IPC capability audit"
provides:
  - "src-tauri/src/node.rs: Node check, port choice and persistence, spawn with one retry, exit watch, data-dir lock, splash URLs"
  - "src-tauri/src/navigation.rs: pure exact origin allow-list and http/https/mailto external-link decision, xdg-open launcher"
  - "Lifecycle: one shell per data dir (shell.lock), single-instance for the default instance, stable bridge port in shell.json, no orphan Node on SIGKILL"
  - "Window identity: Wayland app id and X11 WM_CLASS name equal APP_ID"
  - "scripts/shell-smoke.sh with cases tracer, kill-9, lock, port-reuse, server-failed, navigation-guard, single-instance, wayland-app-id"
affects: [01-10 splash states, 01-22 drop mods_port, 01-25 dev origin, 01-40 and 01-41 graphics gate]

actuals:
  tokens: 25100
  tasks: 2
  commits: 3
plan_head_before: ff1710fc40e7d833ebe6b97f74d6bafaa94068e9
plan_head_after: 7aa36d1fff592d5ae50028836909308354e0cdbc

tech-stack:
  added: ["tauri-plugin-single-instance =2.5.5", "glib 0.22 as a direct Linux dependency (already in the tree)", "serde derive (already in the tree)"]
  patterns:
    - "Failures are values: node.rs returns NodeCheck, LockError, Wait and BridgeEvent, never panics"
    - "Supervisor takes an emit closure, so the Node lifecycle is unit-tested with a fake node script, no Tauri"
    - "Allowed origins live in a shared list updated only when a ready server is behind the bridge port"

key-files:
  created: [src-tauri/src/node.rs, src-tauri/src/navigation.rs]
  modified: [src-tauri/src/lib.rs, src-tauri/Cargo.toml, Cargo.lock, src-tauri/tests/capabilities.rs, scripts/shell-smoke.sh]

key-decisions:
  - "Data-dir lock is taken in the setup hook, after plugins run, so a second default-instance launch is handled by the single-instance plugin (exit 0, focus) and a second launch on an explicit data dir exits 2 on the lock"
  - "Bridge origin is allowed only from the ready line until the server fails or exits; the splash origin is always allowed"
  - "Window identity is glib::set_prgname(APP_ID) before GTK starts; enableGTKAppId and gdk::set_program_class were measured and rejected"
  - "page-loaded log lines keep the query for tauri://localhost/ splash URLs only, so the smoke can prove which splash state was shown"

patterns-established:
  - "Smoke cases each use their own temp THECOMPANY_DIR and print PASS <name>; SMOKE_CASES selects a subset"
  - "Live navigation tests use a stand-in server and a stand-in xdg-open on PATH, and real XTEST clicks on the virtual display only"

requirements-completed: [SHELL-01, SHELL-06]

coverage:
  - id: D1
    description: "Second launch of the default instance focuses the existing window; a second launch on a data dir in use exits 2 without starting Node"
    requirement: SHELL-06
    verification:
      - kind: e2e
        ref: "bash scripts/shell-smoke.sh (single-instance, lock)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Stable bridge port across relaunch via shell.json; retry once on new ports; server-failed and server-exited splash navigation; SIGKILL leaves no Node within 15 s"
    requirement: SHELL-01
    verification:
      - kind: e2e
        ref: "bash scripts/shell-smoke.sh (port-reuse, server-failed, kill-9)"
        status: pass
      - kind: unit
        ref: "src-tauri/src/node.rs tests (choose_ports, retry, exit watch, lock)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Main window confined to the splash and the bridge origin; target=_blank http, https, mailto open via xdg-open, everything else dropped; WebKit data under <dataDir>/webview"
    requirement: SHELL-01
    verification:
      - kind: unit
        ref: "src-tauri/src/navigation.rs tests (lookalike origins, external_action)"
        status: pass
      - kind: e2e
        ref: "bash scripts/shell-smoke.sh (navigation-guard, tracer webview check)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Window carries APP_ID as Wayland app id and X11 WM_CLASS name"
    requirement: SHELL-06
    verification:
      - kind: e2e
        ref: "bash scripts/shell-smoke.sh (wayland-app-id on a nested kwin_wayland 6.6.6); xprop WM_CLASS under Xvfb"
        status: pass
    human_judgment: true
    rationale: "Measured on a nested virtual compositor and Xvfb, not in the user's own Plasma session, and the X11 class part is GTK's capitalised form; plan 01-41 is the binding measurement"

duration: 21min
completed: 2026-12-03
status: complete
---

# Phase 1 Plan 07: Lifecycle and Navigation Hardening Summary

**One shell per data dir (flock plus single-instance plugin), stable bridge port, retry-once and exit-watch of the Node child with splash navigation, a navigation guard that allows only the splash and the ready bridge origin, and xdg-open for web and mail links, all proved by an 8-case Xvfb smoke script.**

## Performance

- **Duration:** about 21 min (start taken from the previous plan's last commit)
- **Completed:** 2026-12-03T21:31Z
- **Tasks:** 2 (3 commits: feat, test, feat)
- **Files modified:** 7

## Accomplishments
- `node.rs` holds every decision as a tested pure function (`choose_ports`, `parse_node_version`, `node_ok`, `splash_url`, `describe_exit`) and a supervisor `run_bridge` tested against a fake node script: retry once on new ports, first stderr line as failure detail, ports saved only after the ready line, exit watch after ready.
- The lock (`File::try_lock` on `shell.lock`) and the single-instance plugin (default instance only) give the two second-launch behaviours; SIGKILL of the shell leaves no Node (stdin watchdog) within 15 s.
- `navigation.rs` compares scheme, host and port exactly (22 lookalike and scheme cases); live smoke proved a page's location change is blocked and logged, and real clicks hand `https` and `mailto` URLs to a stand-in `xdg-open` as single arguments while an `ftp` URL is dropped.
- The window now reports `io.github.ilpanich.thecompany` as its Wayland app id (measured, `PASS wayland-app-id` on a nested kwin) and as the X11 `WM_CLASS` name.

## Task Commits

1. **Task 1: Lifecycle** - `e3b9d18` (feat)
2. **Task 2: Navigation guard (TDD)** - `b024522` (test, RED: 4 behaviour tests failing) then `7aa36d1` (feat, GREEN)

**Plan metadata:** committed with this SUMMARY (docs).

## Files Created/Modified
- `src-tauri/src/node.rs` - Node check, ports, lock, spawn and supervise, stop, splash URLs, 29 unit tests
- `src-tauri/src/navigation.rs` - `allowed`, `external_action`, `origins_for`, `open_external`, 7 unit tests
- `src-tauri/src/lib.rs` - single-instance registration, lock in setup, event handling, guard, new-window handler, `data_directory`, `set_window_identity`
- `src-tauri/Cargo.toml`, `Cargo.lock` - single-instance 2.5.5 (exact), serde derive, glib on Linux
- `src-tauri/tests/capabilities.rs` - the plugin rule became an allow-list of exactly one registration
- `scripts/shell-smoke.sh` - eight cases, `SMOKE_CASES` selector, safe on the user's display

## Decisions Made
See key-decisions. The enableGTKAppId setting only added `_GTK_APPLICATION_ID` and left the Wayland app id at `thecompany`; the program name is what GTK reads for both Wayland and the X11 name.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Capability audit forbade every `.plugin(` in lib.rs**
- **Found during:** Task 1 (`cargo test`, `the_app_manifest_exposes_no_command` failed)
- **Issue:** the 01-05 audit asserted no plugin at all; this plan requires the single-instance plugin, which has no command or permission.
- **Fix:** replaced the blanket rule with `ALLOWED_PLUGIN_REGISTRATIONS` (exactly `tauri_plugin_single_instance::init(`) and added a test that rejects other plugins, lookalike prefixes and a second registration. The 01-05 summary said a new plugin must change the audit deliberately; this is that change.
- **Files modified:** src-tauri/tests/capabilities.rs
- **Committed in:** e3b9d18

**2. [Rule 1 - Bug] Flaky tests from fork and file-descriptor inheritance**
- **Found during:** Task 1
- **Issue:** parallel tests that fork hold copies of a freshly written script (ETXTBSY), the lock file and a bound listener until they exec, so lock and port checks failed intermittently.
- **Fix:** fake node scripts get unique names and are probed until executable; the lock and port release assertions poll briefly. Production code is unaffected (descriptors are close-on-exec).
- **Committed in:** e3b9d18

**3. [Rule 2 - Missing critical] Window identity (carried-over open item, SHELL-06)**
- **Found during:** Task 1 (baseline measured: Wayland app id `thecompany`, WM_CLASS `thecompany`/`Thecompany`)
- **Fix:** `glib::set_prgname(Some(APP_ID))` first thing in `run`; glib added as a direct Linux dependency (no new crate). Measured after: Wayland `set_app_id("io.github.ilpanich.thecompany")`, X11 `WM_CLASS = "io.github.ilpanich.thecompany", "Io.github.ilpanich.thecompany"`. APP_ID unchanged.
- **Files modified:** src-tauri/src/lib.rs, src-tauri/Cargo.toml
- **Committed in:** e3b9d18

**4. [Rule 2 - Missing critical] Extra smoke cases and a log change to prove the must-haves live**
- **Issue:** the plan's four cases do not prove the splash navigation, the single-instance behaviour or the guard.
- **Fix:** added `server-failed`, `single-instance` (private D-Bus session bus) and `navigation-guard` (stand-in server, stand-in `xdg-open`, XTEST clicks on the virtual display only). `page-loaded` log lines keep the query for `tauri://localhost/` splash URLs (state and server error line, no secret).
- **Committed in:** e3b9d18, 7aa36d1

### Plan item verified differently
The `wayland-app-id` acceptance says to run inside the Plasma Wayland session. The run instructions for this execution forbid touching the user's real display, so it was measured on a nested virtual `kwin_wayland` 6.6.6 (private runtime dir and D-Bus). Result `PASS wayland-app-id`. The script still only runs the case when `WAYLAND_DISPLAY` is set and prints `SKIP wayland-app-id` otherwise.

**Total deviations:** 4 auto-fixed (1 blocking, 1 bug, 2 missing-critical). **Impact:** no scope creep beyond verification and the carried-over identity item.

## Issues Encountered
- WebKit refuses navigations to its restricted ports (port 1) before asking the policy handler, so the first guard test showed nothing; the smoke uses 54321.
- `window.open` and scripted `target=_blank` clicks without a user gesture never reach the new-window handler (WebKit popup blocking); the live test uses real XTEST clicks.
- The Xvfb screen is 640x480 and the window is larger; clicks at (200,200) land inside it.

## Open items for later plans
- **X11 WM_CLASS class part** is GTK's capitalised `Io.github.ilpanich.thecompany` (instance part and Wayland app id are exact). `gdk::set_program_class` after `gdk::init` did not change it. KDE and GNOME match desktop entries case-insensitively, but plans 01-40/01-41 should confirm in a real X11 session and packaging should use a matching `StartupWMClass`.
- **Wayland app id** was measured on a nested compositor, not the user's Plasma session; 01-41 remains the binding measurement.
- **01-10** maps `node-missing`, `node-old` and `data-dir` to their own splash codes; today `NodeCheck::{Missing, Old, Unreadable}` reach the splash as `server-failed` with the reason as detail.
- **01-22** drops `mods_port` (old `shell.json` stays readable); **01-25** adds the dev origin by extending `origins_for`.
- Subframe navigations (iframes to other origins or `about:blank`) go through the same handler in wry; not exercised here, relevant to Phase 2 iframe work.

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: local-ipc | src-tauri/src/lib.rs | The single-instance plugin owns the session-bus name `io.github.ilpanich.thecompany.SingleInstance`; any local process on the user's session bus can trigger the focus callback (it ignores the arguments and only shows the window) |

## Known Stubs
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
Shell lifecycle and confinement are ready for the splash page (01-10) and the gate plans. Build output (`target/`, `node_modules/`, `dist/`) removed; 1.6 TB free.

## Self-Check: PASSED
- Files: node.rs, navigation.rs, lib.rs, shell-smoke.sh, Cargo.toml, capabilities.rs present.
- Commits e3b9d18, b024522, 7aa36d1 are ancestors of HEAD.
- Acceptance: `try_lock` 1 (node.rs), `tauri-plugin-single-instance = "=2.5.5"` 1, `Command::new("xdg-open")` 1 (navigation.rs), `data_directory` present in lib.rs; smoke printed PASS for tracer, kill-9, lock, port-reuse, server-failed, navigation-guard, single-instance, wayland-app-id.
- Verification: `cargo fmt --check`, `cargo clippy --all-targets -D warnings`, `cargo test` (45 + 15) green; `node --test shared/product.test.ts` 9 pass.
