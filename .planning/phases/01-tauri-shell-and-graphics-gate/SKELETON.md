# Walking Skeleton — TheCompany

**Phase:** 1
**Generated:** 2026-12-03

## Capability Proven End-to-End

The boss starts `thecompany` and the inherited office opens in a Tauri 2 window, served by a Node child that the shell spawned on a free loopback port and paired with through the server's own secret file.

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Framework | Tauri 2.13 thin shell (`src-tauri/`, crate `thecompany`), React/TS UI unchanged | Locked by PROJECT.md; the shell stays thin until the Rust runtime lands (Phase 2) |
| Bridge | Node child `node server/index.ts`, `THECOMPANY_SHELL=1`: one JSON ready line on stdout, exits on stdin EOF | The shell trusts only its own child (no attach to a stray `npm start`, D-11) and never orphans Node |
| Data layer | Existing JSON files written by the Node server under `~/.thecompany` (`THECOMPANY_DIR` overrides); SQLite arrives in Phase 2 | D-03, D-13; no import of `~/.open-space` |
| Auth | Unchanged pairing cookie: the shell reads `<dataDir>/secret` and navigates once to `/pair?secret=…`; Host and Origin checks untouched | D-12; the secret is never in args, env or logs |
| IPC | Zero: one capability `main-local` for the local splash window, empty permissions, empty command manifest, no remote origin | D-22; typed commands arrive in Phase 2 |
| Identity | `PRODUCT_NAME` TheCompany, `APP_ID` io.github.ilpanich.thecompany, `DATA_DIR_NAME` .thecompany in `shared/product.ts`, mirrored and tested in `tauri.conf.json`, `Cargo.toml`, `lib.rs` | D-01, D-02; drives Wayland app id and, in Phase 5, the keyring prefix |
| Deployment target | Local run: `cargo build --release -p thecompany --features custom-protocol` then `target/release/thecompany` from a terminal; `npm run tauri:dev` for the dev loop; packaging (.deb/.rpm) is Phase 5 | D-14; Node on PATH assumed (SHELL-07 is Phase 2) |
| Directory layout | Root Cargo workspace (`Cargo.toml`, `rust-toolchain.toml` 1.100.0), `src-tauri/` shell, `crates/tc-*` created only when a phase needs them; npm stays at the root | D-23, D-25 |

## Stack Touched in Phase 1

- [x] Project scaffold: Cargo workspace, toolchain pin, clippy/fmt, cargo tests next to the existing npm check/lint/test/build
- [x] Routing: the window loads the local splash, then the bridge origin `/` after `/pair`
- [x] Database: real reads and writes of the server's JSON state in the new data dir (secret, sessions, settings)
- [x] UI: the full inherited office, interactive, through the Node WebSocket
- [x] Deployment: documented local run command plus `scripts/shell-smoke.sh` as the end-to-end check

## Out of Scope (Deferred to Later Slices)

- Rust runtime, SQLite, typed Tauri commands and the Node bridge removal (Phases 2 and 5)
- GUI-launch PATH resolution for `node` (SHELL-07, Phase 2)
- OS keyring for credentials (Phase 5); trigger keys stay in 0600 files meanwhile
- Desktop notifications, tray, saved window bounds, .deb/.rpm packaging
- Importing Open Space data

## Subsequent Slice Plan

- Phase 2: the Rust runtime owns sessions behind typed commands, with the Node normalizer goldens as parity oracle
- Phase 3: offices, Kanban board, claims and handoffs
- Phase 4: local inference scheduling and the room for the company
- Phase 5: browser port, Node removal, keyring, packaging
- Phase 6: memory and release polish
