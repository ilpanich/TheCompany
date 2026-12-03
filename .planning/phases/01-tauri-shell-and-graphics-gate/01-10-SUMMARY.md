---
phase: 01-tauri-shell-and-graphics-gate
plan: 10
subsystem: ui
tags: [tauri, splash, webkitgtk, design-tokens, csp, node-test, xvfb]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: "01-01 shell and smoke script, 01-05 CSP and zero-IPC capability, 01-07 node.rs supervisor, splash_url and navigation guard"
provides:
  - "src-tauri/splash: index.html, splash.css, splash.js (STATES, resolveState, viewFor, watchStartup) and a byte-equal tokens.css copy"
  - "scripts/sync-splash-tokens.mjs: copies src/design/tokens.css into the splash (optional destination argument)"
  - "src/design/splash.test.ts: 18 tests (state table, fallback, detail decoding, timer, no colour literal, no HTML sink, token copy equality)"
  - "Shell navigation to node-missing, node-old and data-dir splash states; BridgeEvent::NodeMissing and NodeOld"
  - "scripts/shell-smoke.sh cases node-missing, node-old and data-dir (11 cases in all)"
affects: [01-22 drop mods_port, 01-40 and 01-41 graphics gate (the window must be the office, not a splash), docs for the data-dir launch behaviour]

actuals:
  tokens: 13400
  tasks: 1
  commits: 3
plan_head_before: 9dcda840771e82d6144dba1de872ba520df6085d
plan_head_after: 1fa5b2dd907deb45d4be8ff7b76aded1f75f18d0

tech-stack:
  added: []
  patterns:
    - "The splash view is pure (viewFor, resolveState, watchStartup take their inputs) so node:test runs it without a DOM; only the last lines of splash.js touch document"
    - "Splash wording lives in one STATES table; the shell sends a state code and a raw detail, never display text"
    - "A launch with no usable data directory still opens a window (incognito, no lock, no server) and logs to stderr via ShellLog::to_stderr"

key-files:
  created: [src-tauri/splash/splash.css, src-tauri/splash/splash.js, src-tauri/splash/tokens.css, scripts/sync-splash-tokens.mjs, src/design/splash.test.ts]
  modified: [src-tauri/splash/index.html, src-tauri/src/lib.rs, src-tauri/src/node.rs, scripts/shell-smoke.sh]

key-decisions:
  - "The shell sends the raw value as detail (node-old: v20.1.0; data-dir: the path) and the splash templates the line (Found Node.js {detail}); the plan said the shell sends the whole line, the splash owning the wording keeps all copy in STATES"
  - "node-missing shows no detail line, as the UI-SPEC says; the reason (cannot run <path>) goes to shell.log and stderr"
  - "NodeCheck::Unreadable (a node that prints no version) stays the generic server-failed with its text, because the UI-SPEC has no state for it"
  - "An unusable data directory (relative THECOMPANY_DIR, create failure) now opens the data-dir splash instead of exiting 1 or 2; the window is incognito and takes no lock, so nothing is written anywhere"
  - "starting is the state when the page has no query; resolveState(null) and unknown codes give server-failed, as the plan requires"

patterns-established:
  - "Smoke cases without a data directory wait on shell.out (wait_out), because shell.log does not exist there"

requirements-completed: [SHELL-01]

coverage:
  - id: D1
    description: "The splash renders the starting state and the six error states with the exact UI-SPEC titles and bodies; an unknown or missing code shows server-failed; starting switches to startup-timeout after 30 s"
    requirement: SHELL-01
    verification:
      - kind: unit
        ref: "src/design/splash.test.ts#splash states, splash view, splash startup timer"
        status: pass
    human_judgment: false
  - id: D2
    description: "Detail text is set with textContent only and decoded from the form-encoded query; splash.css and splash.js hold no colour literal; the token copy equals src/design/tokens.css byte for byte"
    requirement: SHELL-01
    verification:
      - kind: unit
        ref: "src/design/splash.test.ts#splash files"
        status: pass
      - kind: other
        ref: "cmp src/design/tokens.css src-tauri/splash/tokens.css; grep -c innerHTML src-tauri/splash/splash.js (0)"
        status: pass
    human_judgment: false
  - id: D3
    description: "The shell navigates to node-missing, node-old (with the version) and data-dir (with the path) and starts no server in those cases"
    requirement: SHELL-01
    verification:
      - kind: e2e
        ref: "bash scripts/shell-smoke.sh (node-missing, node-old, data-dir; the 8 earlier cases still pass)"
        status: pass
      - kind: unit
        ref: "src-tauri/src/node.rs and lib.rs tests (NodeMissing, NodeOld, data_dir_detail, ensure_data_dir)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Layout at 380 x 520 in WebKitGTK: dark flat window, red-edged error card, no horizontal scrollbar"
    requirement: SHELL-01
    verification: []
    human_judgment: true
    rationale: "Visual layout and colour rendering in WebKitGTK; one node-missing screenshot under Xvfb (800x600) looked right, but the 380 x 520 resize was not exercised"

duration: 35min
completed: 2026-12-03
status: complete
---

# Phase 1 Plan 10: Splash states Summary

**The UI-SPEC splash (starting ring, six error cards with a red left edge) built from design tokens only, with a byte-equal token copy, and the shell now sends node-missing, node-old and data-dir splashes, including a window for an unusable data folder.**

## Performance

- **Duration:** about 35 min
- **Completed:** 2026-12-03T21:56Z
- **Tasks:** 1 (TDD: 3 commits, test then two feat)
- **Files modified:** 9 (plus the SUMMARY)

## Accomplishments
- `splash.js` holds the seven states in `STATES`; `viewFor` reads `?state=&detail=` with URLSearchParams (so `+` is a space) and returns title, body, detail line and live-region role; only the last lines touch the DOM and only through `textContent`.
- `splash.css` uses `var(--...)` only (test checks hex, functional colours and all CSS named colours), 28rem column, 20 px ring with 1.2 s rotation switched off under `prefers-reduced-motion`, error card with a 3 px `--tone-error` edge, detail clipped at 3 lines with `overflow-wrap: anywhere`.
- `lib.rs` splits the window builder out of `run` and adds `run_without_data_dir`: a relative `THECOMPANY_DIR` or a folder that cannot be created now shows the `data-dir` splash with the path instead of exiting.
- Smoke: `node-missing`, `node-old` and `data-dir` pass, and all earlier cases (tracer, kill-9, lock, port-reuse, server-failed, navigation-guard, single-instance) still pass on Xvfb with `WAYLAND_DISPLAY` unset.

## Task Commits

1. **Task 1: Splash states, token sync and splash test (TDD)**
   - `5588304` (test, RED): 18 failing tests against a skeleton `splash.js`
   - `00a7513` (feat, GREEN): splash page, token copy, sync script
   - `1fa5b2d` (feat): node-missing, node-old and data-dir navigation in the shell, smoke cases

**Plan metadata:** committed with this SUMMARY (docs).

## RED evidence
- Command: `node --test --test-reporter=tap src/design/splash.test.ts`, exit 1, 18 of 18 tests failing; `gsd_run check tdd-red-evidence` returned `RED_EVIDENCE_OK` (target "falls back to server-failed for an unknown state code").
- Semantic assessment: the tests ran against a skeleton `splash.js` with empty `STATES` and stub functions, and failed on assertions about missing behaviour. A first run had two tests passing vacuously (`undefined === undefined`); they were strengthened with an existence assertion before the RED commit. The Rust events (`NodeMissing`, `NodeOld`) have no separate RED: their tests need the new variants to compile, so they arrived with the implementation.

## Files Created/Modified
- `src-tauri/splash/index.html` - one `h1`, live region with body and detail, ring; tokens and splash styles, module script, nothing inline
- `src-tauri/splash/splash.js` - `STATES`, `resolveState`, `viewFor`, `watchStartup`, DOM glue
- `src-tauri/splash/splash.css` - token-only styles
- `src-tauri/splash/tokens.css` - copy of `src/design/tokens.css`
- `scripts/sync-splash-tokens.mjs` - the copy script (`[destination]` argument for the test)
- `src/design/splash.test.ts` - the 18 tests
- `src-tauri/src/node.rs` - `BridgeEvent::{NodeMissing, NodeOld}`, three new tests
- `src-tauri/src/lib.rs` - `build_main_window`, `prepare_data_dir`, `run_without_data_dir`, `ShellLog::to_stderr`, two events handled, `data_dir_detail` and `ensure_data_dir` tests
- `scripts/shell-smoke.sh` - three cases and `wait_out`

## Decisions Made
See key-decisions. The window for an unusable data folder is incognito (wry on Linux uses an ephemeral WebKit data manager), so even that path writes nothing to the user's home.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] An unusable data directory had no window to show a splash in**
- **Found during:** Task 1 (the plan asks for a `data-dir` navigation, but `run` exited with code 1 or 2 before any window existed)
- **Fix:** extracted `build_main_window`, added `run_without_data_dir` (window, no lock, no server, stderr log) and `prepare_data_dir`; process exit codes 1 and 2 for these two cases are gone (the lock-held exit 2 is unchanged)
- **Files modified:** src-tauri/src/lib.rs
- **Verification:** smoke `data-dir` (relative path and `/proc/...` path), cargo tests, clippy `-D warnings`
- **Committed in:** 1fa5b2d

**2. [Rule 1 - Bug] Test regex too strict for the page's `<html>` tag**
- **Found during:** Task 1 GREEN (`/<html lang="en">/` did not match `<html lang="en" data-state="starting">`)
- **Fix:** the test now accepts further attributes (`/<html lang="en"[\s>]/`); the page keeps its `data-state` hook for the CSS
- **Committed in:** 00a7513

**3. [Rule 2 - Missing critical] Smoke cases for the new states**
- **Issue:** the plan's verify has no live proof that the shell sends the new codes; added `node-missing`, `node-old`, `data-dir` to `scripts/shell-smoke.sh` as the carried-over note asked (extend, not replace)
- **Committed in:** 1fa5b2d

### Plan item changed
The plan says `lib.rs` sends `detail` `Found Node.js <v>`; the shell sends `v20.1.0` and the splash adds `Found Node.js ` (UI-SPEC `{version}` placeholder, one place for the wording).

**Total deviations:** 3 auto-fixed (1 bug, 2 missing-critical), 1 plan item reworded. **Impact:** the data-dir splash is a small behaviour change to the launch path (window instead of exit); no scope creep beyond it.

## Issues Encountered
- A heredoc nested inside the first scripted edit of the smoke script ended the outer heredoc early and nothing was written; redone with the edit tool.
- The sandbox screenshot is the 800x600 Xvfb root, so the 380 x 520 minimum-size check is left to the human check.

## Known Stubs
None.

## Threat Flags
None. T-01-15 is mitigated: the detail goes in through `textContent`, the test rejects every HTML sink and `eval`, and the CSP from plan 01-05 blocks inline script and style.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
Splash and failure states are done for SHELL-01. Build output (`target/`, `node_modules/`, `dist/`) removed; 1.6 TB free. The human check (resize to 380 x 520 on a real window) remains for the graphics-gate plans.

## Self-Check: PASSED
- Files: splash.css, splash.js, splash.html, tokens.css, sync script, splash.test.ts, node.rs, lib.rs present.
- Commits 5588304, 00a7513, 1fa5b2d are ancestors of HEAD.
- Acceptance: `cmp` exits 0; `grep -c innerHTML splash.js` is 0.
- Verification: `node scripts/sync-splash-tokens.mjs`, `node --test src/design/splash.test.ts` (18 pass), `npm test` (0 fail), `npm run check`, `npm run lint`, `cargo fmt --check`, `cargo clippy --all-targets -D warnings`, `cargo test -p thecompany` (49 + 15), `bash scripts/shell-smoke.sh` all PASS; `cargo clean` done.

## TDD Gate Compliance
RED `5588304` (test) precedes GREEN `00a7513` and `1fa5b2d` (feat); no refactor commit.
