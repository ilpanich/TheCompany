---
phase: 01-tauri-shell-and-graphics-gate
plan: 04
subsystem: identity
tags: [identity, product-constants, data-dir, shell-mode, node-test]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: "src-tauri shell (tauri.conf.json, Cargo.toml, lib.rs consts) and server/shell-mode.ts from plan 01-01"
provides:
  - "shared/product.ts: PRODUCT_NAME, APP_ID, DATA_DIR_NAME, PACKAGE_NAME, the single TS source of the app identity"
  - "shared/product.test.ts: byte-exact, case-sensitive mirror test against tauri.conf.json, Cargo.toml and lib.rs, plus the window-background single-source check"
  - "server/config.ts default data dir: THECOMPANY_DIR (non-empty) else ~/.thecompany, never ~/.open-space"
  - "server/shell-mode.test.ts: ready line and stdin watchdog unit tests"
affects: [01-05 capability baseline, 01-07 cargo compile of lib.rs, 01-22 mods port removal, Phase 5 keyring prefix]

actuals:
  tokens: 2500
  tasks: 1
  commits: 2

plan_head_before: 73994b27c736361f8b0bfd3a03bdaf515b9cc55a
plan_head_after: 69226a2e68a16e72397024ebf7d7cccd22a8730a

tech-stack:
  added: []
  patterns:
    - "Identity constants single-sourced in shared/product.ts and mirrored by a test that reads the non-importable copies (JSON, TOML, Rust) with node:fs"
    - "Window colour has one source (--color-bg in src/design/tokens.css); a test scans shell and shared sources for quoted hex colours"

key-files:
  created:
    - shared/product.ts
    - shared/product.test.ts
    - server/shell-mode.test.ts
  modified:
    - server/config.ts
    - server/config.test.ts

key-decisions:
  - "lib.rs consts were already pub from plan 01-01, so lib.rs is untouched; the mirror test regex matches as is"
  - "OFFICE_DIR still wins over THECOMPANY_DIR; an empty THECOMPANY_DIR counts as unset (same rule as the Rust shell's resolve_data_dir)"
  - "Ports' defaults left alone (mods port goes away with mods in plan 01-22)"

requirements-completed: [SHELL-06]

coverage:
  - id: D1
    description: "PRODUCT_NAME, APP_ID, DATA_DIR_NAME defined once in shared/product.ts and mirrored byte-exact in tauri.conf.json, Cargo.toml and lib.rs; APP_ID lowercase"
    requirement: SHELL-06
    verification:
      - kind: unit
        ref: "shared/product.test.ts#product identity (6 tests)"
        status: pass
    human_judgment: false
  - id: D2
    description: "No colour literal for the window background outside src/design/: --color-bg is read from tokens.css by the shell, no quoted hex in shared/product.ts, src-tauri/src/*.rs, build.rs or tauri.conf.json"
    requirement: SHELL-06
    verification:
      - kind: unit
        ref: "shared/product.test.ts#window background has a single source (3 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Server default data dir is ~/.thecompany (or non-empty THECOMPANY_DIR), never ~/.open-space; OFFICE_DIR wins; hooks port stays PORT+1"
    requirement: SHELL-06
    verification:
      - kind: unit
        ref: "server/config.test.ts#loadConfig (7 tests)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Shell-mode ready line and stdin watchdog covered by unit tests"
    requirement: SHELL-06
    verification:
      - kind: unit
        ref: "server/shell-mode.test.ts (7 tests)"
        status: pass
    human_judgment: false

duration: 2min
completed: 2026-12-03
status: complete
---

# Phase 1 Plan 04: Identity constants and server data dir Summary

**App identity (name, lowercase app id, data dir, package name) defined once in `shared/product.ts` and locked byte-for-byte to tauri.conf.json, Cargo.toml and lib.rs by a test; the server now defaults to `~/.thecompany` and never `~/.open-space`; shell-mode ready line and stdin watchdog are unit-tested.**

## Performance

- **Duration:** 2 min
- **Started:** 2026-12-03T20:38:57Z
- **Completed:** 2026-12-03T20:40:06Z
- **Tasks:** 1
- **Files modified:** 5 (3 created, 2 modified)

## Accomplishments

- `shared/product.ts` exports `PRODUCT_NAME = 'TheCompany'`, `APP_ID = 'io.github.ilpanich.thecompany'`, `DATA_DIR_NAME = '.thecompany'`, `PACKAGE_NAME = 'thecompany'`, with no colour constant.
- `shared/product.test.ts` compares the values with `strictEqual` (no trimming, no case folding) against `productName`, `identifier` and `mainBinaryName` in tauri.conf.json, the `[package]` name in Cargo.toml and the three `pub const` lines of lib.rs; it also asserts `APP_ID` is lowercase, lib.rs embeds `tokens.css` and reads `--color-bg`, the first `:root` `--color-bg` is a six-digit hex, and no quoted hex colour appears in shared/product.ts, any `src-tauri/src/*.rs` (listed with readdir), build.rs or tauri.conf.json.
- `server/config.ts` takes the default data dir from `DATA_DIR_NAME` and honours `THECOMPANY_DIR` (empty ignored, `~` expanded) below `OFFICE_DIR`. `grep -c open-space server/config.ts` is 0.
- `server/shell-mode.test.ts`: `shellModeEnabled` on only for `1` (false for unset, `''`, `0`, `true`); `readyLine(4848)` parses to `{ready:true,port:4848}` with nothing else in it; the watchdog calls `onEnd` once for end-then-close and once for an error, and keeps stdin flowing.

## Task Commits

1. **Task 1: identity constants, server default data dir, shell-mode tests (TDD)**
   - `5112590` test: RED, 8 of 24 new/updated tests fail on their assertions (stub `shared/product.ts` with empty strings, config still `.open-space`)
   - `69226a2` feat: GREEN, 24 of 24 pass; `npm run check`, biome lint and `npm test` pass (1134 pass, 0 fail, 3 skipped; 1137 total)

**Plan metadata:** the docs commit that follows this file.

## TDD Gate Compliance

RED (`5112590`) precedes GREEN (`69226a2`). RED evidence is `node --test` output with 8 `AssertionError` failures (7 `strictEqual`, 1 falsy `assert.ok`), none on a load or compile fault, because the RED commit carries an empty-string stub of `shared/product.ts` so the test module imports. The shell-mode tests and the window-background checks pass at RED by design: they characterise code that plan 01-01 already shipped and verified, so they guard against regression rather than drive new code. No REFACTOR commit (nothing to change).

## Decisions Made

- No edit to `src-tauri/src/lib.rs`: its consts were already `pub` and its values match, so touching it would only add noise (and a cargo rebuild later).
- Colour single-sourcing is enforced by test, not by a constant: the window background has no TS constant at all.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- `npm ci --ignore-scripts` was needed again (no `node_modules` at HEAD) to run `npm run check|lint|test`; the lockfile was not changed and `node_modules/` was removed afterwards.
- `npm run lint` prints an `ESLint output (JSON parse failed ...)` line through the output filter (same as plan 01-01); `./node_modules/.bin/biome lint` run directly exits 0 on 484 files.

## Open items recorded, not fixed (out of this plan's scope)

- **X11 `WM_CLASS` is still `thecompany`/`Thecompany`, not the app id** `io.github.ilpanich.thecompany` (finding from plan 01-01). This plan only locks the constants and the data dir; making the window carry the app id needs a shell code change in `src-tauri` (a GTK program/application-name call or a Tauri window setting) verified with a cargo build and an X11 `xprop` check. The plan forbids a cargo build here (parallel with 01-05's cargo work) and 01-07 compiles lib.rs, so it belongs to the plan that next builds the shell with the identity (01-07 or the graphics-gate plans 01-40/01-41, which already run the window). `APP_ID` is now in one place for that plan to read.
- `server/notifier.ts:14` still has `APP_ID = 'local.open-space'` (an upstream notification identifier, unrelated to the data dir). Not part of SHELL-06's data-dir scope; to be handled with the rebranding of the inherited server surface.

## Disk hygiene

`df -h /home /` before the test runs: 1.6T free, 8% used. `node_modules/` (created for this plan) removed; no `dist/`, `out/` or cargo build output was created (no cargo build in this plan).

## User Setup Required

None - no external service configuration required.

## Known Stubs

None.

## Next Phase Readiness

The identity has one TS source and a test that blocks drift; the server default data dir matches the shell's. Plan 01-07 compiles lib.rs; the WM_CLASS/app-id wiring is open (above).

## Self-Check: PASSED

Created files `shared/product.ts`, `shared/product.test.ts`, `server/shell-mode.test.ts` exist; commits `5112590` and `69226a2` are ancestors of HEAD, RED precedes GREEN; acceptance criteria re-run: `grep -c open-space server/config.ts` = 0, `grep -c DATA_DIR_NAME server/config.ts` = 2 (>=1), hex in shared/product.ts = 0, `npm test` 1134 pass 0 fail.

---
*Phase: 01-tauri-shell-and-graphics-gate*
*Completed: 2026-12-03*
