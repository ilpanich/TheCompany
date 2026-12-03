# Phase 1: Tauri Shell and Graphics Gate - Research

**Researched:** 2026-12-03
**Domain:** Tauri 2 shell over a spawned Node bridge (WebKitGTK, Linux, hybrid AMD+NVIDIA laptop); fork cleanup (feature removal, English-only); parity and safety groundwork (goldens, flow capture, adversarial render tests, capability baseline)
**Confidence:** MEDIUM-HIGH (repo facts, baseline run, load-generator prototype and sanitizer experiments were executed this session; Tauri ACL edge behaviour and WebKitGTK-on-NVIDIA performance are unmeasured and need the spike)
**Mode:** mvp (Phase 1 is a Walking Skeleton candidate, see "Thinnest end-to-end slice")

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**App identity (SHELL-06)**
- **D-01:** Product name `TheCompany`; package and binary name `thecompany`. The name is one constant used for the window title, the .desktop entry and packages. Reversibility: costly (appears in packaging, docs and UI strings).
- **D-02:** App identifier `io.github.ilpanich.thecompany` (lowercase). It drives the Wayland app id and the keyring service prefix (keyring lands in Phase 5). Reversibility: one-way (once published, changing it orphans keyring entries and breaks desktop integration for installed users).
- **D-03:** Data directory is `~/.thecompany` (a dotdir, deliberately not XDG `$XDG_DATA_HOME/<id>`), overridable by `THECOMPANY_DIR` for tests, the graphics spike and parallel instances. Never read or write `~/.open-space`. Reversibility: one-way (after release, moving it needs a data migration for users).

**Graphics gate (SHELL-03)**
- **D-04:** Pass criteria, written into `docs/graphics-gate.md` before any measurement: over a 60 s run after a 10 s warm-up, frame-interval p95 <= 80 ms and median >= 14 fps, with the room showing 20 sessions.
- **D-05:** Load is simulated by replaying `server/fixtures/*.jsonl` through the Node server into 20 fake sessions at 20x. No real Claude sessions are used for the gate.
- **D-06:** Desktops: KDE Plasma on Wayland (daily driver) and on X11. GPU paths: the default path (likely the integrated GPU) and forced NVIDIA PRIME offload (`__NV_PRIME_RENDER_OFFLOAD=1` and related). Results are recorded per backend x GPU path.
- **D-07:** Go/no-go rule: **Wayland must pass** (with conditional mitigations allowed). An X11 failure is recorded as a known limitation, not a no-go. A Wayland failure stops the roadmap for a WebKit vs Chromium (Tauri 3/CEF) decision before Phase 2.
- **D-08:** The NVIDIA mitigations (`__NV_DISABLE_EXPLICIT_SYNC=1`, `WEBKIT_DISABLE_DMABUF_RENDERER=1`, `WEBKIT_DISABLE_COMPOSITING_MODE=1`, in that order, set first in `main()`) are auto-detected: they apply only when NVIDIA is actually rendering and the backend matches, and only the ones the gate proved necessary. An override setting (env var or config key: `auto` / `force-on` / `off`) is the documented compatibility escape hatch.
- **D-09:** Measured with a dev-only in-app frame probe in the room render loop. It writes a JSON report (p50, p95, max, frame count) that the go/no-go doc cites. The probe is off in normal runs.
- **D-10:** The report lives at `docs/graphics-gate.md` (public engineering doc): criteria first, then the machine/driver/WebKitGTK version, a results table, the mitigations applied and the decision.

**Tauri <-> Node wiring (SHELL-01)**
- **D-11:** The Tauri app always spawns its own Node child (`node server/index.ts`) on a free `127.0.0.1` port chosen at launch and passed as `PORT`, and stops it on quit. It never attaches to an external server, so a leftover `npm start` on 4848 doesn't matter.
- **D-12:** Authentication: the Rust shell reads the server secret from the data dir and navigates the window to `/pair?secret=...` once, as Electron does today. Server security (`server/security.ts`: cookie, Host, Origin) is not relaxed or changed.
- **D-13:** The Node child runs with `OFFICE_DIR=~/.thecompany` (or `$THECOMPANY_DIR`).
- **D-14:** Dev loop: `cargo tauri dev` loads Vite (5174, proxying to the spawned Node). Release builds load the built `dist/` served by the Node server.
- **D-15:** Delete Electron entirely in Phase 1: `desktop/`, `electron-builder.yml`, `vite.desktop.config.ts`, the electron/electron-updater/electron-builder deps and the related npm scripts. The keys vault falls back to its existing no-safeStorage behaviour until the OS keyring lands in Phase 5 (acceptable: Node is dev-only until then). Reversibility: reversible (recoverable from git history).

**Cleanup and English pass (FORK-01, FORK-03, FORK-07, FORK-08)**
- **D-16:** Order: record the baseline (e8078aa, check/lint/test/build passing), then capture flows and generate the golden fixtures on the untouched upstream, then remove the dropped features and do the English pass, then wrap the result in Tauri and run the gate.
- **D-17:** The out-of-scope features are deleted, not flagged: Telegram/messengers, Tailscale, music, mods, What's New (including its `npm test` release gate and `RELEASES`/`LOOKS`), Mac auto-update, the Claude Desktop link and detached out windows. That means modules, UI, protocol messages, settings fields and tests. Old settings files that still carry removed fields must parse (unknown fields ignored).
- **D-18:** The English pass covers everything user- and contributor-facing: delete the `fr` dictionaries (client and server) and make `en` the reference shape while keeping the i18n layer; translate the server console text, `CLAUDE.md`, `docs/ARCHITECTURE.md` and `README.md`; delete `README.fr.md`; replace the French CHANGELOG with a new English one that starts at the fork and links to upstream for earlier history. Rewrite the Mac release instructions in `CLAUDE.md`, since the Electron flow no longer exists.
- **D-19:** Flow capture (FORK-03): a Playwright script drives the current Node build through a fixed flow list (room idle and busy, session start, permission prompt, cancel, break room, automation room, plus anything else the planner finds in the room/session flows) and saves screenshots plus a markdown checklist. The script must be re-runnable later against the Tauri/Rust build for parity.

**Adversarial rendering tests (FORK-06)**
- **D-20:** The corpus is an OWASP-style XSS set plus resource abuse: script tags, event handlers, iframe/object/embed, `javascript:`/`data:`/`vbscript:` URLs, SVG/MathML payloads, CSS injection, mXSS tricks, raw HTML in markdown, ANSI/control characters in diffs, huge or deeply nested input, and lines with no newline. The tests are node:test cases against the real render functions (`src/lib/markdown.ts`, `src/command/Prose.tsx`, `src/command/DiffBlock.tsx`).
- **D-21:** A failing case is fixed in Phase 1 by hardening the renderer (for example with a sanitizer pass). Failures are never skipped or deferred, since this must hold before the webview gets any IPC.

**Webview capability baseline (SHELL-04)**
- **D-22:** The Node-served remote origin (`http://127.0.0.1:<port>`) gets **zero** Tauri IPC in Phase 1. A single capability file covers only the local app window, with no wildcard permissions and no fs, shell, http or sql plugins. An automated test fails on any `*` permission or forbidden plugin. Typed commands arrive in Phase 2.

**Repo and CI layout**
- **D-23:** Cargo workspace at the repo root: a root `Cargo.toml`, `src-tauri/` as the thin shell, and `crates/` for later `tc-*` crates (created only when a phase needs them). npm stays at the root. `target/` goes in `.gitignore`.
- **D-24:** CI is Linux-only (drop the macOS/Windows matrix). Ubuntu runs npm check/lint/test/build plus `cargo fmt --check`, `clippy`, `cargo test` and a `cargo tauri build --no-bundle` smoke build with `libwebkit2gtk-4.1-dev` installed. Cache cargo and clean build dirs.
- **D-25:** `rust-toolchain.toml` pins a specific stable release with clippy and rustfmt; `rust-version` is set in the workspace Cargo.toml.

**Golden fixtures (FORK-05)**
- **D-26:** One golden file per fixture: `server/fixtures/golden/<name>.events.jsonl`, one normalized `OfficeEvent` per line, keys sorted, volatile values (timestamps, ids) normalized. `npm run fixtures:golden` regenerates them, and a node:test fails if the normalizer output drifts from the committed goldens. Rust parity (Phase 2) diffs line by line.

### Claude's Discretion
- The exact `rust-toolchain.toml` version, the probe's implementation details, how NVIDIA rendering is detected, the free-port selection, and the env var/config key name for the mitigation override.
- Which sanitizer to use (if one is needed) and its configuration.
- The exact Playwright flow list beyond the named flows, and the naming and normalization rules for goldens.
- How Tauri locates `node` for the dev-only sidecar (the GUI-launch PATH problem is SHELL-07, Phase 2; Phase 1 may assume a terminal launch or a configured path).

### Deferred Ideas (OUT OF SCOPE)
None. The discussion stayed within the phase scope. Not in this phase: the `Transport` interface (SHELL-02), sandboxed rendering origin (SHELL-05), PATH probe (SHELL-07), reload resync (SHELL-08), any Rust session runtime (Phase 2).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| FORK-01 | Baseline e8078aa recorded; check/lint/test/build pass | Baseline executed this session (see "Baseline facts"): all four pass on Node 26.13 / Linux; test count 1068 (1065 pass, 3 skipped). Record in `docs/baseline.md`. |
| FORK-02 | Asset and licence inventory, no unknowns | "Asset and licence inventory sources": tracked binaries, fonts (OFL via fontsource), Lucide (ISC), fan-reference code, unknown-provenance icons (Open Question 4). A generator script is recommended. |
| FORK-03 | Room and session flows captured for parity | Verified: `playwright-core` + system Chrome renders the UI headless; fake-`claude` fixture driver makes flows deterministic. Flow table below. |
| FORK-04 | English `docs/cli-contract.md` | Source is `docs/ARCHITECTURE.md` lines 64-139 (French) plus header comments of `server/claude-process.ts` and `server/normalizer.ts`; write it before translating ARCHITECTURE.md. |
| FORK-05 | Golden fixtures from the Node normalizer | Normalizer has no clock/random (grep) but uses `st` i18n (27 sites): goldens must be generated with the English dictionary. Side-channel callbacks need capturing too. |
| FORK-06 | Adversarial markdown/diff/HTML tests pass | Experiment run: current escape-by-construction passes an XSS corpus; DoS gaps found (stack overflow, quadratic nested lists). parse5 structural validator recommended; HTML sinks are `server/http.ts` CSP headers. |
| FORK-07 | English-only, `fr` removed, i18n layer kept | Flip mechanics, measured test fallout (65 failing tests in 12 files when default language flips), non-dictionary French list. |
| FORK-08 | Out-of-scope features removed | Per-feature deletion/edit inventory built from the import graph; method: delete seeds then let `npm run check` enumerate the rest. |
| SHELL-01 | Office opens in a Tauri 2 window on Linux | Rust shell design (spawn, ready line, pairing, quit), dev loop, workspace layout, prerequisites. |
| SHELL-03 | Written go/no-go for WebKitGTK on RTX 5070 | Probe design, load generator, GPU detection design, run matrix, evidence script. Machine facts verified. |
| SHELL-04 | No wildcard capabilities, no fs/shell/http/sql | Capability file shape, config invariants and the node:test that enforces them. |
| SHELL-06 | Fixed identifier and product name | One-constant plus consistency test; identifier drives GTK app id (cited); data dir and WebKit data dir. |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

Root `CLAUDE.md` (French upstream rules, kept in force until translated) and `.claude/CLAUDE.md` (project constraints):
- `npm run check`, `npm run lint`, `npm test`, `npm run build` must all pass. Server TypeScript runs by type stripping: imports carry `.ts`, no `enum`, `namespace` or parameter properties in `server/` and `shared/` (`erasableSyntaxOnly`).
- Server stays bound to `127.0.0.1`, requires the session cookie plus Host and Origin (`server/security.ts`). Never pass `--tools`. `bypassPermissions` and `dontAsk` are never offered.
- No hard-coded names, paths or settings of a person; everything comes from crew/settings.
- Design lives in `src/design/`; `src/command/` has no inline styles and no literal colours; icons only through `src/command/Icons.tsx`; no emoji as markers.
- New settings/look fields are optional with defaults (`LATER_TRAITS` in `shared/look.ts`); a saved look must stay valid.
- Pure logic is tested without DOM; room logic in `src/room/room.test.ts`; fixtures `server/fixtures/*.jsonl` are real `claude -p` outputs (regenerate if the CLI format changes).
- Server makes no outbound network calls (only Telegram, which this phase deletes).
- `.claude/CLAUDE.md` constraints relevant here: Tauri 2 + Rust runtime; Linux only; capabilities scoped to trusted UI contexts; any local endpoint binds loopback; credentials never in SQLite; MIT with upstream notices kept (VibesMoney, Fantomiald, OFL fonts, Lucide ISC).
- Disk hygiene (user global): run `df -h /home /` before builds; delete `target/`, `node_modules` you create; stop below 8 GB free; no parallel heavy builds below 25 GB free.
- GSD: file edits only through a GSD workflow.

## Summary

Phase 1 is mostly mechanical but has three real risks: (1) WebKitGTK on this hybrid AMD+NVIDIA laptop is unmeasured and a Wayland no-go halts the roadmap, (2) the removal and English pass touch hundreds of files and 12 test files assert French strings, and (3) the webview must reach "zero IPC" while the Node server stays the real backend. The repo is in a healthy starting state: on this machine, the unmodified baseline passes check, lint, test (1068 tests, 1065 pass, 3 Windows-only skips) and build in about 40 s total after a 2 s `npm ci --ignore-scripts`.

The recommended architecture is a thin Rust shell (about 200-300 lines, std-only process handling, no tokio, no shell/fs/http/sql plugins) that spawns `node server/index.ts` on a free loopback port with `OFFICE_DIR=~/.thecompany`, waits for a one-line machine-readable ready message from the server, reads the pairing secret from the data dir and navigates a local splash window to `/pair?secret=...`. The window is created at runtime from Rust, so its URL, navigation guard and new-window handling are code-controlled; the only capability file targets the local label and has no `remote` block, which means the Node-served origin has no IPC.

The thinnest end-to-end slice is "Tauri window over the untouched Node UI", plus the in-app frame probe and a fake-`claude` fixture driver. That slice answers the go/no-go early and also unblocks flow capture, so I recommend running it as an early spike alongside the baseline and golden work (this shifts the Tauri step earlier than D-16's narrative order and needs planner acceptance; the final gate is still measured after cleanup).

**Primary recommendation:** Build the fake-`claude` driver first (it serves FORK-03, FORK-05 and SHELL-03), generate goldens with the English dictionary, run the Tauri+probe spike early, then do removal and English pass feature by feature with `npm run check` as the guide, and keep the sanitizer decision test-driven with a parse5 structural validator plus a depth/size guard in `mdToHtml`.

### Corrections and discoveries that change the plan (read first)

1. **The "room render loop" is not `useRoomFrame.ts`.** `src/room/useRoomFrame.ts` and `src/state/room-frame.ts` are the Alt+drag pan/zoom frame. The real loop is in `src/room/RoomView.tsx:207-244`: `window.setInterval(frame, FRAME_MS)` with `FRAME_MS = 1000 / 15` (line 45), calling `scene.step` and `paintFrame`. The probe hooks `frame()` there. [VERIFIED: src/room/RoomView.tsx:233-236 `if (timer !== undefined || document.hidden) return;` ... `timer = window.setInterval(frame, FRAME_MS);`]
2. **Goldens are language-dependent.** The normalizer imports `st` (`server/normalizer.ts:11` `import { st } from './i18n/index.ts';`, 27 `st.` uses) and the default language in Node is French (`server/i18n/index.ts:11` `export let st: ServerDictionary = fr;`). D-16 generates goldens on the untouched upstream, before the English flip: generate them with `setServerLanguage('en')` or they will drift the moment the flip lands. [VERIFIED: flipping the defaults to English in a scratch copy made 4 normalizer tests fail.]
3. **A random port per launch resets browser-side state.** `localStorage` (view, `roomFrames`, seen markers; `src/lib/preferences.ts`) is origin-scoped and the origin includes the port. D-11 says "free port chosen at launch": prefer the last-used port (stored in the data dir) when it is free. [ASSUMED: WebKit localStorage is partitioned by full origin including port; standard web behaviour.]
4. **The server has no stdin or parent-death handling.** If the Rust shell is killed with SIGKILL the Node child keeps running. Add a parent-pipe watchdog (Node exits when stdin closes) plus Rust-side SIGTERM-then-SIGKILL on quit.
5. **The server derives two more ports from `PORT`.** `hooksPort` defaults to `port + 1` and `modsPort` to `port + 2` (`server/config.ts:41-42`). A free `PORT` does not guarantee `PORT+1` is free; pass `OFFICE_HOOKS_PORT` explicitly (mods server disappears with mods).
6. **`OFFICE_MAX_LIVE` defaults to 12** (`server/config.ts:46` `maxLive: positiveInteger(env.OFFICE_MAX_LIVE, 12),`), so a 20-session gate must set it (24+). The office has 12 seats and the break room 24 (measured by importing `shared/room-layout.ts`: `office seats 12 lounge seats 24`), so "20 sessions in the room" must be defined per view (see Pitfall 7).
7. **`marked` 18.4.0 with the repo's renderer overrides passes the XSS corpus but is a DoS vector**: about 3000 nested blockquotes or emphasis markers throw `Maximum call stack size exceeded` (uncaught in render = React error boundary), and a 1000-level nested list takes about 3 s (2000 levels about 23 s). See FORK-06 section.
8. **No `backdrop-filter` is used by the UI** (one grep hit, a comment at `src/design/tokens.css:77`), so the known DMABUF-disabled `backdrop-filter` WebKit bug does not apply. [VERIFIED: grep -n "backdrop-filter" src/design/*.css]

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Window, app identity, GTK app id | Tauri shell (Rust, `src-tauri`) | - | Window label, title, identifier belong to the native shell |
| Node child lifecycle (spawn, ready, quit) | Tauri shell (Rust) | Node server (parent-pipe watchdog) | The shell owns subprocess launch (project constraint); the server cooperates for cleanup |
| Pairing / session cookie | API/Backend (Node `server/http.ts`) | Tauri shell (navigates once with the secret) | Auth logic stays in Node, unchanged (D-12) |
| Room rendering (canvas, ~15 fps) | Browser/Client (React + canvas) | - | Unchanged; measured under WebKitGTK |
| Frame probe | Browser/Client | API/Backend (writes report file when enabled by env) | Zero-IPC webview cannot write files; report goes over the existing WebSocket to Node |
| Load generation (20 fake sessions) | API/Backend (Node + fake `claude` via `CLAUDE_BIN`) | Test driver script | Exercises the real session path with no production change |
| NVIDIA mitigation env | Tauri shell (Rust, first thing in `main()`) | - | Must be set before the webview exists |
| Markdown/diff/HTML rendering safety | Browser/Client (`src/lib/markdown.ts`, `Prose.tsx`, `DiffBlock.tsx`) | API/Backend (`server/http.ts` CSP for published pages) | Sinks are in the client; HTML artifacts are served with CSP sandbox headers |
| Capability baseline | Tauri shell config (`src-tauri/capabilities`) | CI test (node:test) | Declarative; enforced by test |
| Goldens / parity fixtures | API/Backend (Node normalizer) | Test (node:test) | Source of truth for Phase 2 Rust parity |
| Keys vault | API/Backend (`server/vault.ts`) | - | Falls back to memory-only without `appPort` until Phase 5 |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `tauri` (crate) | 2.13.0 | Window, webview, app lifecycle | [VERIFIED: crates.io API 2026-12-03, max_stable_version 2.13.0, updated 2026-11-28; legitimacy OK] pinned by project research |
| `tauri-build` (crate) | 2.8.0 | build.rs, capability/ACL codegen | [VERIFIED: crates.io, 2.8.0; legitimacy OK] |
| `tauri-plugin-single-instance` (crate) | 2.5.5 | One app instance | [VERIFIED: crates.io, 2.5.5; legitimacy OK]. Needed already in Phase 1: two shells would run two Node children on one `~/.thecompany` (`sessions.json` clash). Rust-side use only, grants the webview nothing. |
| `@tauri-apps/cli` (npm, devDependency) | 2.13.0 | `tauri dev` / `tauri build --no-bundle` | [VERIFIED: npm view 2.13.0, postinstall none, licence Apache-2.0 OR MIT]; avoids `cargo install tauri-cli` (long compile) and pins the CLI in `package-lock.json` |
| Rust toolchain | pin `1.100.0` | Compiler | [VERIFIED: `rustc 1.100.0 (0ef1bc386 2026-11-09)` on dev box; tauri 2.13 MSRV 1.92 per `.planning/research/STACK.md:26`] |
| WebKitGTK | >= 2.46 (installed runtime 2.52.6) | Webview engine | [VERIFIED: `dpkg -l` libwebkit2gtk-4.1-0 2.52.6-0ubuntu0.24.04.1] |
| Node | >= 22.18 (dev box 26.13.0) | Bridge runtime (dev-only until Phase 5) | [VERIFIED: `node --version` v26.13.0; `package.json` engines `>=22.18`] |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `playwright-core` (npm, devDependency) | 1.65.2 | Flow capture driving system Chrome | [VERIFIED: ran headless against `/usr/bin/google-chrome` 158 and screenshotted the UI]; `playwright-core` has no browser download, unlike `playwright` |
| `parse5` (npm, devDependency) | 8.1.1 | Spec-compliant HTML parser for the adversarial-test allow-list validator | [VERIFIED: ran it against `marked` output]; pure JS, no DOM, so it works in node:test; MIT |
| `dirs` (crate) | 7.0.0 | Resolve `~` | [VERIFIED legitimacy OK]; or just use `$HOME`, both fine |
| `serde_json`, `tempfile` (crates) | 1.0.154 / latest | Shell tests (ready-line parsing, GPU detection fixtures) | dev/test only |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `std::process` + a reader thread in the shell | `tokio` + `process-wrap` | Phase 2 adds them for the session runtime; Phase 1 needs one child and one stdout line, so std keeps the shell thin |
| Runtime DOMPurify pass in `Prose.tsx` | Escape-by-construction (current) + tests + guards | DOMPurify needs a DOM (jsdom/happy-dom) to test in node:test and re-sanitizes every streaming re-render. Keep the current design; add DOMPurify only if a parse5 test case cannot be fixed at the renderer. Decision deferred to SHELL-05 (Phase 2) |
| `playwright` | `playwright-core` + system Chrome | Avoids a ~150 MB browser download and network use; Chrome 158 is installed |
| `cargo install tauri-cli` | `@tauri-apps/cli` via npm | npm pins it in the lockfile and CI already runs `npm ci` |

**Installation (human step needed for apt):**
```bash
# needs sudo: Tauri 2 Linux prerequisites (Debian/Ubuntu)
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
# repo
npm i -D @tauri-apps/cli@2.13.0 playwright-core@1.65.2 parse5@8.1.1
```
Source of the apt list: [CITED: v2.tauri.app/start/prerequisites]. `libwebkit2gtk-4.1-dev` candidate version is 2.52.6-0ubuntu0.24.04.1 [VERIFIED: apt-cache policy].

**Version verification:** crate versions checked against the crates.io API on 2026-12-03; npm versions via `npm view`. `@tauri-apps/api` is deliberately not installed: the webview has zero IPC in Phase 1.

## Package Legitimacy Audit

Seam output (`gsd-tools query package-legitimacy check`), 2026-12-03:

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| tauri, tauri-build, tauri-cli, tauri-plugin-single-instance | crates.io | years (tauri 50M total downloads) | 50M / 50M / 2M / 14.6M total | github.com/tauri-apps/tauri | OK | Approved |
| dirs, tempfile, serde, serde_json | crates.io | years | very high | github | OK | Approved |
| @tauri-apps/cli | npm | years | 4.9M/wk | github.com/tauri-apps/tauri | SUS (`too-new`) | See note |
| playwright-core | npm | years | high | github.com/microsoft/playwright | SUS (`too-new`) | See note |
| parse5 | npm | years | 245M/wk | github.com/inikulin/parse5 | SUS (`too-new`) | See note |
| marked (already a dependency), dompurify (not recommended for install) | npm | years | 132M/wk, 102M/wk | github | SUS (`too-new`) | n/a / not installed |

**Note on the SUS verdicts:** every `too-new` flag is caused by the latest version having been published within days (e.g. parse5 8.1.1 on 2026-11-07, playwright 1.65.2 on 2026-12-01); these are long-established packages with 5M to 245M weekly downloads, an official source repo and no `postinstall` script (`npm view <pkg> scripts.postinstall` returned empty for all). Per the protocol they are flagged: **the planner should add one `checkpoint:human-verify` before the first `npm i -D` of `@tauri-apps/cli`, `playwright-core` and `parse5`**, install with exact versions, and commit the lockfile. Run installs with `--ignore-scripts` as CI does.

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** `@tauri-apps/cli`, `playwright-core`, `parse5` (all `too-new` only, see note)

Packages to remove from `package.json` (D-15): `electron` 44.5.1, `electron-builder` 26.15.3, `electron-updater` 6.8.9 [VERIFIED: package.json devDependencies]. Removing `electron` also drops the ~400 MB `node_modules` weight (`node_modules` measured 398 MB with Electron present).

## Baseline facts (FORK-01), measured this session

Run in a scratch copy of `HEAD` (code identical to e8078aa for runtime files), `npm ci --ignore-scripts` (2 s), Node v26.13.0, npm 11.20.0, Linux:

| Command | Result |
|---------|--------|
| `npm run check` | passes, about 1 s (`tsc` 7 native) |
| `npm run lint` | passes, "Checked 477 files" |
| `npm test` | 1068 tests, 1065 pass, 0 fail, 3 skipped (all Windows-only), about 7 s |
| `npm run build` | passes, `dist/` 3.9 MB, main chunk 1,440.71 kB (existing chunk-size warning limit raised to 1500 in `vite.config.ts`) |

`e8078aa` is an ancestor of `HEAD` and is the upstream commit "Open Space 1.37.6" (`git show --stat e8078aa`). Record these numbers, the Node/npm versions and the commit in `docs/baseline.md`. CI uses Node 24 (`.github/workflows/ci.yml`): keep it. Claude Code on the dev box is 2.1.335 (printed by the server), newer than the upstream-verified 2.1.301-2.1.325 range: note it in `docs/cli-contract.md`. [VERIFIED: server startup output]

## Thinnest end-to-end slice (Walking Skeleton) and wave shape

**Slice S0:** `cargo tauri dev` (or the `--no-bundle` release binary) opens a Tauri window; Rust spawns Node on a free port with `OFFICE_DIR` set; Node prints one ready line; Rust reads the secret, navigates to `/pair?secret=...`; the existing office renders; closing the window stops Node. Add the env-gated frame probe and the fake-`claude` driver and S0 can already produce a first graphics measurement on the untouched UI. S0 touches only new files (`src-tauri/`, `Cargo.toml`, `rust-toolchain.toml`, one small server patch for the ready line and parent watchdog, the probe) so it does not conflict with the removal/English work.

Suggested decomposition for the planner (dependency order):

| Wave | Content | Requirements | Notes |
|------|---------|--------------|-------|
| 0 | Human checkpoint: `apt install` prerequisites; criteria doc `docs/graphics-gate.md` (criteria first); record baseline | FORK-01, SHELL-03 | Criteria must exist before any measurement (D-04, D-10) |
| 1 (parallel) | (a) fake-`claude` driver + goldens (English) + flow capture on untouched upstream; (b) S0 Tauri spike + probe + first measurement; (c) adversarial renderer tests + hardening (independent of removal) | FORK-03/05/06, SHELL-01/03 | (b) is the early de-risk; it is a deviation in timing from D-16's narrative and needs acceptance. A no-go (D-07) is far cheaper to learn before the cleanup |
| 2 (feature-parallel, sequenced by file overlap) | Removal by feature, then English pass | FORK-07/08 | Mods and Out windows overlap in `src/state/sessions.ts`, `App.tsx`, `Header.tsx`: do not run them in parallel worktrees without a merge plan |
| 3 | Final shell wiring after cleanup: delete Electron (D-15), capability test, identity constants test, CI | SHELL-04/06, FORK-08 | Delete `desktop/` only after copying the icon source (Pitfall 9) |
| 4 | Final gate run on the cleaned build, X11 + Wayland, decision | SHELL-03 | Human checkpoints: X11 login, record decision |
| 5 | Docs: `docs/cli-contract.md` (write before translating ARCHITECTURE.md), asset inventory (after removal) | FORK-02/04 | Inventory last so removed assets are not listed |

## Architecture Patterns

### System Architecture Diagram

```
 boss launches `thecompany`
        |
        v
 src-tauri main(): [1] detect GPU/backend -> set NVIDIA env (unsafe set_var, before any thread)
        |            [2] single-instance guard
        v
 create window "main" (local splash, capability applies: zero permissions)
        |
        v
 pick port (last-used if free, else bind 127.0.0.1:0) + second port for hooks
        |
        v
 spawn  node server/index.ts   env: PORT, OFFICE_HOOKS_PORT, OFFICE_DIR=~/.thecompany|THECOMPANY_DIR,
        |                           THECOMPANY_SHELL=1 (ready line + parent-pipe watchdog), stdin = pipe
        |   stdout: {"ready":true,"port":N}  --(timeout 30 s)--> error page in splash on failure
        v
 read <dataDir>/secret ---> window.navigate(http://127.0.0.1:N/pair?secret=...)
        |                         |
        |                         +--> Node: 303 + Set-Cookie poste_session, Location "/"
        v
 webview (remote origin, NO capability => no IPC) <-- WebSocket /ws + HTTP --> Node bridge
        |                                                                      |
        | frame probe (only if env THECOMPANY_FRAME_PROBE) -- ws message --> report JSON in data dir
        |                                                                      |
        |                                                          spawns `claude -p` (or fake-claude via CLAUDE_BIN)
 quit / window close / SIGTERM: Rust SIGTERM -> Node group; wait <= 12 s; SIGKILL; (stdin EOF also stops Node)
```

### Recommended Project Structure
```
Cargo.toml                 # [workspace] members = ["src-tauri"], edition 2024, rust-version
rust-toolchain.toml        # channel = "1.100.0", components clippy + rustfmt
src-tauri/
  Cargo.toml, build.rs, tauri.conf.json
  capabilities/main.json   # the only capability file
  splash/index.html        # local page: "Starting TheCompany" / error text (frontendDist)
  src/main.rs, node.rs (spawn+ready), gpu.rs (detect), lib.rs (testable parts)
  icons/                   # generated with `npx tauri icon <source>`
shared/product.ts          # PRODUCT_NAME, APP_ID, BINARY_NAME (the "one constant" for TS side)
scripts/
  fake-claude.mjs          # fixture-replaying CLI (CLAUDE_BIN)
  gate-load.mjs            # creates N sessions over WS, keeps them busy
  capture-flows.mjs        # Playwright flow capture
  golden.ts                # npm run fixtures:golden
  tauri-dev.mjs            # picks a free port, sets PORT, runs `tauri dev`
  capabilities.test.ts     # node:test: capability/plugin/config invariants
  gate-gpu-evidence.sh     # lists /dev/dri + /dev/nvidia* fds of the app's processes
server/fixtures/golden/*.events.jsonl
docs/graphics-gate.md, docs/baseline.md, docs/cli-contract.md, docs/ASSETS.md (inventory)
```
`npm test` currently globs `server/**`, `shared/**`, `src/**` only (`package.json` `test` script). Add `scripts/**/*.test.ts` to the glob; `server/tsconfig.json` already includes `../scripts` for type-checking and Biome lints `scripts/**/*.{ts,mjs}`. [VERIFIED: package.json, server/tsconfig.json, biome.jsonc]

### Pattern 1: Spawn, ready line, pairing, quit (D-11/D-12/D-13)
**What:** std-only child management. **Details to follow:**
- Port: try the last-used port from `<dataDir>/shell.json` if it can be bound; else `TcpListener::bind("127.0.0.1:0")`, read the port, drop the listener. Same for the hooks port. Node's own `EADDRINUSE` handling then covers the TOCTOU gap (the server exits on a taken port, per `st.console.portTaken` in `server/index.ts`), and the shell retries once with new ports.
- Env for the child: inherit the shell's environment except `WEBKIT_*`, `__NV_*`, `GDK_*` set for the webview; add `PORT`, `OFFICE_HOOKS_PORT`, `OFFICE_DIR`, `THECOMPANY_SHELL=1`. Never put the pairing secret in env or logs.
- Ready detection: the server prints a machine-readable JSON line after `server.listen` succeeds (the existing `listen` callback at `server/index.ts:921-939` already runs `appPort?.postMessage({ t: 'ready', link: pairLink })`; replace that dead Electron call with a stdout line). This also proves the port belongs to the child (an impostor that grabbed the port could not have produced the line from our pid), which protects the secret from being navigated to the wrong listener. Do not parse the localized human banner.
- Secret: read `<dataDir>/secret` (0600; created by `readOrCreateSecret` before `listen`: `server/index.ts:85`).
- Pairing flow verified end to end with curl: `/pair?secret=...` returns 303 and `Location: /`; `GET /` returns 200; a wrong `Host` returns 403; ports `PORT`, `PORT+1`, `PORT+2` all bind on 127.0.0.1. [VERIFIED: run this session; server/http.ts:185-191 `res.writeHead(303, { ...headers, 'Set-Cookie': sessionCookie(policy.secret), Location: '/' }).end();`]
- Quit: handle `RunEvent::ExitRequested` and `Exit`; send SIGTERM to the child's process group (spawn with `std::os::unix::process::CommandExt::process_group(0)`), wait up to 12 s (the server's own hard deadline is 10 s: `server/index.ts:967` `const deadline = setTimeout(() => process.exit(1), 10_000);`), then SIGKILL the group. Also register a SIGTERM/SIGINT/SIGHUP handler that calls `app.exit(0)`, because Tauri does not document routing these signals through the run loop [CITED: stuffbucket.github.io tauri-sidecar-lifecycle notes; third-party, treat as MEDIUM]. Do not use `PR_SET_PDEATHSIG` (thread-bound, kills healthy children; `.planning/research/STACK.md:123`).
- Parent-death safety net: spawn with `stdin` piped and held open; under `THECOMPANY_SHELL=1` the server calls `shutdown()` on stdin `end`/`close`. Covers SIGKILL and crashes of the shell. [ASSUMED: Node reports `end` when the parent dies and the pipe closes; verify in the spike.]
- Idle server SIGTERM exit measured at 10 ms [VERIFIED]; with live sessions it must also reap `claude` groups (`sessions.shutdown()`), which is existing behaviour.

### Pattern 2: Locating `node` and the server (Claude's discretion)
Phase 1 is terminal-launch only: `THECOMPANY_NODE` env if set, else `node` on PATH; the server directory is the repo root embedded at compile time (`env!("CARGO_MANIFEST_DIR")/..`) or `THECOMPANY_SERVER_DIR`. Check `node --version` >= 22.18 before spawn and show the splash error otherwise (reuse the logic in `scripts/check-node.mjs`, which is French and must be translated). GUI-launch PATH discovery is SHELL-07 (Phase 2).

### Pattern 3: Dev loop (D-14)
`cargo tauri dev` starts `beforeDevCommand` (`npx vite`) and the Rust shell. Vite's proxy target is read at startup from `process.env.PORT ?? 4848` (`vite.config.ts:8`), while Rust wants a free port: use a wrapper `scripts/tauri-dev.mjs` that picks a free port, sets `PORT`, and runs `tauri dev`; the shell honours `PORT` from env in dev only. Rust spawns `node server/index.ts --dev` so the server also accepts Host/Origin `127.0.0.1:5174` (`loopbackPolicy(DEV ? [config.port, DEV_PORT] : [config.port], secret)` at `server/index.ts:86`). `devUrl` must be `http://127.0.0.1:5174` (not `localhost`) to keep cookie host and Origin consistent. The Vite proxy list is `/ws /pair /sounds /attachments /upload /browser` (`vite.config.ts:17`): `/pages` (published HTML artifacts) is not proxied, so artifacts do not work in the dev loop; add it if the planner wants dev parity. Release builds load the Node-served `dist/` (`DIST = ROOT/dist`, `server/index.ts:66`), so `beforeBuildCommand` is `npm run build`.

### Pattern 4: Webview navigation guard and links
Create the window from Rust (`app.windows: []` in config) so the guard is in code. Use `on_navigation` to allow only the splash scheme and the bridge origin, and `on_new_window` to deny and hand `http`/`https`/`mailto` URLs to `xdg-open` via `Command::new("xdg-open").arg(url)` (args array, no shell, scheme allow-list). Without this, `target="_blank"` links emitted by `markdown.ts` (`target="_blank" rel="noopener noreferrer"`) silently do nothing in WebKitGTK. Electron did this in `desktop/main.ts:210-235` (`contents.setWindowOpenHandler`, `will-navigate`). `navigate` exists: `pub fn navigate(&self, url: Url) -> Result<()>` [CITED: docs.rs/tauri/2.13.0 WebviewWindow]; `on_navigation` / `on_new_window` exist on `WebviewWindowBuilder` [CITED: docs.rs/tauri/2 WebviewWindowBuilder, via search result; exact closure signatures ASSUMED, check at compile time].

### Pattern 5: Frame probe (D-09)
- Hook in `RoomView.tsx` `frame()` (and its `start`/`stop`). Collect `performance.now()` deltas between consecutive `frame()` invocations (the number D-04 cites), the paint duration (`paintFrame` start to end), and a parallel `requestAnimationFrame` gap series as a presentation-stall proxy. Ignore the first 10 s, report the next 60 s: count, p50, p95, p99, max (ms), median fps = `1000 / p50`, number of intervals > 2x nominal, paint p50/p95, `devicePixelRatio`, canvas size, view, session count.
- Pure functions in `src/room/frame-probe.ts` (percentiles, window logic, report shape) with a node:test; DOM wiring thin.
- Enable only when the server tells the page: when env `THECOMPANY_FRAME_PROBE=<label>` is set on the Node child, the `hello` message carries `probe: { label }`; the page then starts the probe and sends one `frameReport` WebSocket message at the end of the window; the server writes `<dataDir>/graphics-gate/<label>.json` (0600). New protocol additions are optional fields/messages (`shared/protocol.ts`, `server/messages.ts`). Normal runs never set the env, so the probe is off. The zero-IPC webview cannot write files itself, which is why the report travels over the existing authenticated WebSocket.
- Rust adds to the report (or writes a sibling file): WebKitGTK version (`pkg-config --modversion webkit2gtk-4.1` or dpkg), GTK backend (`XDG_SESSION_TYPE`, `GDK_BACKEND`), driver version (`/proc/driver/nvidia/version`), mitigations applied, detection verdict.
- Timer note: `setInterval` jitter reflects main-thread contention, not compositor presentation; the rAF series catches compositor stalls. A hidden/minimized window throttles timers: keep the window visible and focused during runs. `visibilitychange` may not fire on Wayland focus loss (STACK.md:116, LOW-MEDIUM): record whether the loop pauses when minimized as a side observation.

### Pattern 6: Fake `claude` fixture driver (D-05, FORK-03, FORK-05 enabler)
`findClaude` accepts `CLAUDE_BIN` as the first candidate (`server/claude-process.ts:103` `const candidates = [env.CLAUDE_BIN, ...fromPath];`), requires an absolute existing path and runs `<bin> --version`. A Node script with a shebang that (a) prints a version for `--version`, (b) on each stdin `user` line replays a fixture's lines to stdout (paced by `FAKE_SPEED`), (c) answers any `control_request` with `{type:'control_response', response:{subtype:'success', request_id, response:{}}}` is enough. Prototype verified this session: server accepted it, three `create` messages produced 18 `session` and 21 `ev` messages in 4 s. Production code needs no change. To drive a permission prompt and cancel flows the fake must stop at a `control_request` line from the fixture, wait for the matching `control_response`, and handle `{subtype:'interrupt'}`.

Gate load script: connect over WS (`/pair` first for the cookie; send `Origin: http://127.0.0.1:<port>` because the upgrade checks Origin), send 20 `create` messages (`{ t: 'create', options: { cwd, name, text } }`, `shared/protocol.ts:669,486-496`), set `OFFICE_ROOTS` to a temp folder, `OFFICE_MAX_LIVE=24`, `OFFICE_IDLE_MINUTES` high, and re-send a message when a session returns to `wait` so load is continuous. Mix fixtures (`simple-turn`, `edit-turn`, `permission-allowed`, `subagent-*`, `workflow`) across sessions.

### Pattern 7: Golden fixtures (D-26)
- `server/normalizer.test.ts` already has `replay(fixture, agentLaunch?)` reading `./fixtures/<name>.jsonl` line by line into `Normalizer.handle` with a callback bag. Extract it into `server/golden.ts` used by both the test and `scripts/golden.ts`.
- The normalizer emits through many channels, not only `emit`: `onInit`, `onCommands`, `onQuota`, `onResult`, `onRequest`, `onCancel`, `onPartial`, `onBackground`, `onSchedule`, `onChrome`, `onSuggestion`, `onLimitHit`, `onFiles`, `onArtifact`, `onContext`, plus `handle()`'s return value (`refusedId`) (`server/normalizer.ts:94-143`). Rust parity (SESS-05) needs permission requests and results, so a golden of `OfficeEvent` lines alone is not enough. Recommended line shape: `{"o":"event","v":{...}}`, `{"o":"request","v":{...}}`, ... with canonical (sorted-key) JSON, keeping the filename `<name>.events.jsonl` (D-26). Flag this extension to the user (Open Question 2).
- No clock or randomness in the normalizer (`grep -n "Date.now\|randomUUID\|Math.random\|performance.now\|new Date" server/normalizer.ts` returned nothing), and sub-agent names are the first free of `SUBAGENT_NAMES`, so "normalizing volatile values" is mostly unnecessary except values the fixtures themselves carry.
- Generate with `setServerLanguage('en')` (Corrections item 2). Fixtures that need special options (`agentLaunch`, `peerName`) must reuse the options the existing tests pass.
- The test fails on drift: regenerate in memory, compare to committed files. `server/fixtures` is excluded from Biome (`biome.jsonc`: `"!server/fixtures"`), so goldens do not need lint-clean formatting.
- 17 `.jsonl` fixtures plus `inspect.json` (not a stream; used by `server/inspect.test.ts`). [VERIFIED: `ls server/fixtures`]

### Pattern 8: Capability baseline and its test (SHELL-04, D-22)
Files and invariants:
```json
// src-tauri/capabilities/main.json   (shape per v2.tauri.app/security/capabilities; empty permissions: see Assumption A3)
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "main-local",
  "description": "Local splash/error page only. The Node-served office origin has no capability and therefore no IPC.",
  "windows": ["main"],
  "platforms": ["linux"],
  "permissions": []
}
```
```jsonc
// src-tauri/tauri.conf.json (sketch)
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "TheCompany",
  "version": "0.1.0",
  "identifier": "io.github.ilpanich.thecompany",
  "build": { "frontendDist": "../src-tauri/splash", "devUrl": "http://127.0.0.1:5174",
             "beforeDevCommand": "npx vite", "beforeBuildCommand": "npm run build" },
  "app": { "withGlobalTauri": false, "windows": [], "security": { "capabilities": ["main-local"] } },
  "bundle": { "active": false }
}
```
Enforcement test (`scripts/capabilities.test.ts`, node:test, no dependencies): fail if any file in `src-tauri/capabilities/` has a `"*"` in `windows`, `webviews`, `permissions` or `remote.urls`, any `remote` key at all, any permission starting with `shell:`, `fs:`, `http:`, `sql:` (or `opener:`/`dialog:` in Phase 1), `windows` other than `["main"]`; fail if `tauri.conf.json` has `withGlobalTauri: true`, or lists capabilities that do not exist; fail if `src-tauri/Cargo.toml` or the root manifest depends on `tauri-plugin-shell`, `-fs`, `-http`, `-sql`; fail if no capability file exists but `app.security.capabilities` is absent (so it cannot silently become "all capabilities"). Because "all capabilities inside the capabilities directory are automatically enabled" and "once capabilities are explicitly enabled in tauri.conf.json, only these are used" [CITED: v2.tauri.app/security/capabilities], listing them explicitly in config narrows the surface.
Behaviour: a webview matching no capability has no IPC [CITED: v2.tauri.app capability reference, via search; and Tauri 2.11.1 changelog says remote origins are always ACL-resolved, MEDIUM]. In dev, `devUrl` is treated as local, so the dev webview matches `main`; its empty permission list still grants nothing. Verify the zero-IPC claim once manually on a release build (DevTools console on the remote origin: `window.__TAURI_INTERNALS__?.invoke('plugin:event|listen', ...)` must be rejected) and record it in the gate doc; also register no commands (`invoke_handler` absent) and set `tauri_build::AppManifest::new().commands(&[])` so a future command is not callable from every window by default (docs: unless restricted, "all commands that you registered ... are allowed to be used by all the windows and webviews").
Linux caveat to carry into Phase 2: Tauri "is unable to distinguish between requests from an embedded `<iframe>` and the window itself" [CITED: v2.tauri.app/security/capabilities], relevant to the sandboxed artifact iframes served by `server/http.ts`.

### Pattern 9: One constant for identity (D-01/D-02)
`shared/product.ts` exports `PRODUCT_NAME = 'TheCompany'`, `APP_ID = 'io.github.ilpanich.thecompany'`, `BINARY_NAME = 'thecompany'`, `DATA_DIR_NAME = '.thecompany'`. A node:test compares them to `src-tauri/tauri.conf.json` (`productName`, `identifier`), the `[package] name` in `src-tauri/Cargo.toml`, and `server/config.ts` default (`~/.thecompany`). Rust keeps its own `const PRODUCT_NAME`; the test keeps all four in sync. GTK app id comes from the identifier: "Tauri sets the app ID from the `identifier` in `tauri.conf.json`" [CITED: github.com/tauri-apps/tao/issues/910 summary; tao added `EventLoopBuilderExtUnix::with_app_id`]. Verify the effective Wayland app id on KDE (`kdotool`, a KWin script, or window rules UI) and X11 `WM_CLASS` (`xprop`) in the gate run; the `.desktop` filename and `StartupWMClass` must match for icon association (Phase 5 packaging). WebKit stores localStorage/cookies/cache under its own data dir: set it explicitly under the data dir via `WebviewWindowBuilder::data_directory(<dataDir>/webview)` so `THECOMPANY_DIR` isolates test instances [ASSUMED: API exists in 2.13 and WebKitGTK honours it].

### Anti-Patterns to Avoid
- **Attaching to an existing server** (Electron did, `desktop/main.ts:80-88` `alreadyRunning`): D-11 forbids it.
- **Unconditional NVIDIA env overrides** (they cost speed on working setups, Pitfall 5 in research).
- **Navigating the window to the pairing URL before proving the listener is the child** (secret leak to a local impostor).
- **Parsing the localized banner for readiness.**
- **Adding `tauri-plugin-opener`/`dialog` JS permissions "to get links working"** instead of the Rust-side navigation handler.
- **A runtime sanitizer that you cannot unit-test in node:test** (needs a DOM).

## Removal inventory (FORK-08, D-17)

Method: delete the seed files for one feature, run `npm run check`, follow the compiler (tsc 7 takes about 1 s), then `npm run lint` (Biome catches unused imports), then `npm test`. The tables below come from an import-graph scan and greps run this session; they list where to look, and the compiler is the completeness check. Wire-level names are quoted from `shared/protocol.ts` (read this session).

| Feature | Delete (seed files) | Edit sites (importers / references) | Wire + persisted names to remove |
|---------|--------------------|--------------------------------------|----------------------------------|
| **Telegram / messengers** | `server/telegram.ts`, `server/messengers.ts`, `server/messenger-agent.ts`, `server/messengers.test.ts`, `shared/messengers.ts`, `docs/guide/telegram.md`, `docs/guide/telegram.fr.md`; `src/command/ConnectionsPage.tsx` (imports `shared/messengers.ts`; docs section "Connexions (messageries)": confirm it is messenger-only) | `server/index.ts`, `server/messages.ts`, `shared/protocol.ts`, `shared/triggers.ts` (trigger field `messengers: string[]`, state `messengers: Messenger[]`, `parseMessengerIds`), `src/state/sessions.ts`, `src/command/AutomataDialog.tsx`, `server/mcp.ts` (`messengerMcpKey`, `Caller` variant `{ messenger }`, audience `'messenger'`, `send_file` audience) and its HTTP route `/mcp/messenger/<bot>/<key>` in `server/http.ts`, `server/session.ts` (messenger-quiet comment near `finish_run`), `server/claude-process.ts`, `server/triggers.ts`, `server/http.test.ts`, `server/mcp.test.ts`, strings in `src/i18n/*/{automata,search,showcase}.ts`, `server/i18n/*.ts`, `src/command/Icons.tsx` (Telegram icon), `src/command/ShowcaseArt.tsx`, `src/design/tokens.css` and `components.css` | client msgs `saveMessenger`, `deleteMessenger`, `testMessenger`, `relinkMessenger` (`shared/protocol.ts:814-819`, handlers `server/index.ts:830-833`); trigger field `messengers` |
| **Tailscale** | `server/tailscale.ts`, `server/tailscale.test.ts` | `server/index.ts` (`applyPhoneAccess`, `serveBridge`, `serveMods`, 30 s interval at line 919), `server/security.ts` (`allowPhone`, `forgetPhone`) + `server/security.test.ts`, `shared/protocol.ts`, `shared/triggers.ts` (state `phone`), `server/settings.ts` (`phoneAccess` in the boolean key list line 62 and default line 43), `src/command/Notices.tsx`, `src/command/SettingsDialog.tsx`, `src/i18n/*/settings.ts`. Keep `src/lib/phone.ts` (`usePhone` is a touch-screen media query, unrelated). | setting `phoneAccess: boolean` (`shared/protocol.ts:548`) |
| **Music** | `server/music.ts`, `server/windows-music.ts`, `server/windows-music.test.ts`, `shared/music.ts`, `src/command/Radio.tsx` | `server/http.ts`, `server/index.ts` (cases `music`, `musicLibrary` at 869-870; `musicApps` at connection), `server/messages.ts` + `messages.test.ts`, `shared/protocol.ts`, `src/command/Header.tsx`, `src/state/sessions.ts`, `src/command/Icons.tsx`, `src/design/components.css`, `src/i18n/*/{room,settings,common}.ts`; check `server/paths.ts`, `shared/room-layout.ts`, `shared/festivals.ts`, `src/room/{whiteboard,outfits,cast,festivals}.ts` (matches on "music" may be the word, not the feature) | client msgs `music`, `musicLibrary` (`shared/protocol.ts:835-838`); server msgs `musicApps`, `music`, `musicLibrary` (905-908); setting `radio?: boolean` (538) |
| **Mods** (largest) | `server/mods.ts`, `server/mods.test.ts`, `shared/mods.ts`, `shared/mods.test.ts`, `src/state/mods.ts`, `src/state/mods.test.ts`, `src/command/{ModsPanel,ModWindows}.tsx`, `src/command/useModPage.tsx`, `src/room/themes/mods-object.ts`, `public/mod-kit/` (10 files incl. 5 woff2 fonts), `docs/guide/mods.md`, `docs/guide/mods.fr.md`, `src/i18n/{en,fr}/mods.ts`. Not deleted: `shared/dashboards.ts`, `shared/dashboard-grid.ts`, `shared/dashboard-grid.test.ts` and `src/command/Dashboards.tsx` are kept and rebuilt around session tiles by plan 01-42 (amended 2026-12-03 per D-29) | `server/http.ts` (`modsServer`, `modCsp`, `MOD_HOST`, `framers`), `server/index.ts` (`modsFolder`, `config.ownRoots` lines 100-102, key shelf kind `'mod'`, cases `createMod`..`modStoreSet` at 801-814), `server/sessions.ts`, `server/mcp.ts` (+ `mcp.test.ts`: tools `list_mods`, `create_mod`, `update_mod`, `delete_mod`; the dashboard tools `list_dashboards`, `save_dashboard`, `delete_dashboard` stay and work on sessions, amended 2026-12-03 per D-29), `server/settings.ts` (`parseDashboards` lines 13 and 71 stays and drops legacy mod tiles, amended 2026-12-03 per D-29), `server/config.ts` (`modsPort`, `ownRoots`), `server/secrets.ts`, `server/vault.ts` (+test), `server/key-file.ts`, `shared/secrets.ts`, `shared/protocol.ts`, `src/App.tsx`, `src/command/{Header,Icons,SearchPalette,Stack,KeysPanel,Tour}.tsx`, `src/command/{boxes,dock}.ts`, `src/room/RoomView.tsx` (line 226 `metricsBadge: showsMetricsBadge(modsNews(state), state.modsOpen)`), `src/room/{metrics,festivals,halloween}.ts`, 7 theme files `src/room/themes/{beach,cellar,dungeon,forest,pirate,space,tokyo}.ts` (import `mods-object.ts`), `src/design/room-palette.ts`, `src/lib/preferences.ts`, `src/state/{docking,out,sessions}.ts` + `docking.test.ts`, `src/i18n/*/{showcase,room,search,settings,common,index}.ts`. The `View` union keeps `'dashboards'` (`src/state/sessions.ts:53`) (amended 2026-12-03 per D-29) | client msgs `createMod`, `deleteMod`, `modSeen`, `configureMod`, `modEnv`, `modStoreGet`, `modStoreSet` (`shared/protocol.ts:788-801`); server msgs `mods`, `modCreated`, `modEnv`, `modStore` (913-920). The setting `dashboards?: Dashboard[]` (600) stays, with session tiles (amended 2026-12-03 per D-29) |
| **What's New** | `src/command/WhatsNewDialog.tsx`, `src/state/whats-new.ts`, `src/state/whats-new.test.ts` (this is the `npm test` release gate) | `src/App.tsx`, `src/command/Onboarding.tsx`, `src/command/SettingsDialog.tsx`, `src/state/sessions.ts`, `src/i18n/*/showcase.ts` (`showcase.whatsNew.releases`; keep the rest of `showcase` only if still used), `src/design/components.css`, root `CLAUDE.md` release rule | none on the wire |
| **Mac auto-update** | `src/command/AppUpdateAction.tsx`, `shared/app-update.ts`, `shared/app-update.test.ts` | `src/command/Header.tsx`, `src/command/SettingsDialog.tsx` (`IN_APP` at line 40, `<AppUpdateAction />` at 500), `src/state/sessions.ts` + `sessions.test.ts`, `shared/protocol.ts` (`AppUpdate` line 113), `server/index.ts` (lines 106-112, 728-729), `server/app-port.ts`, `server/notifier.ts`, `src/design/components.css`, `src/i18n/*/common.ts` | client msgs `restartApp`, `checkApp` (738-741); server msg `appUpdate` (877) |
| **Claude Desktop link** | `server/claude-desktop.ts` | `server/sessions.ts` (import line 26; `desktopArchived` around 551; `desktopSourceBranch` around 742), `server/sessions-worktrees.test.ts`, `shared/protocol.ts` (comments at 240 and 511: worktree flag for a Desktop session; `archived`), `src/command/BranchCard.tsx`, `src/command/SwitchOffDialog.tsx`, docs. Keep worktree isolation itself (SESS-08 needs it). | conversation field `archived` (Desktop archive flag), borrowed/Desktop worktree flag |
| **Detached out windows** | `src/command/OutApp.tsx`, `src/command/OutControls.tsx`, `src/net/out.ts`, `src/state/out.ts`, `src/state/out.test.ts`, `docs/superpowers/*` (French plans: "fenetres-libres") | `src/App.tsx`, `src/command/{Detail,BrowserPip,Stack}.tsx`, `src/main.tsx` (the `?out=` route), `src/lib/preferences.ts`, `src/state/sessions.ts`, `src/env.d.ts` (`window.openSpaceDesktop`), `src/design/components.css` (`.cp-out`, `-webkit-app-region` at ~3175), `src/i18n/*/common.ts` (`putBack`) | none on the wire (BroadcastChannel, localStorage keys) |
| **Electron shell** (D-15) | `desktop/` (including `build/`), `electron-builder.yml`, `vite.desktop.config.ts`, `scripts/clean-app.mjs`, `scripts/copy-desktop-assets.mjs`, `scripts/macos-app.py`, `scripts/open-in-arc.applescript`, `scripts/app-icon.py` (copy `desktop/build/icon.png` and `scripts/icon-head.png` first, Pitfall 9) | `package.json` (`main`, scripts `check` desktop part, `app:*`, three devDependencies, name/description/repository/homepage), `biome.jsonc` (`desktop/**/*.ts` include), `.gitignore` (`out/`, `release/`), `server/app-port.ts` (keep only the seal/open cipher seam or delete; `appPort` is always undefined without Electron), `server/index.ts` (`openPage` Arc/osascript branch), `.github/workflows/ci.yml` | none |

Notes:
- `server/desktop.ts` (Mac/Windows terminal opener) is not in the FORK-08 list; leave it and flag it as dead weight on Linux for a later phase. `server/notifier.ts` delivers OS notifications only via the Electron app port or macOS `osascript`: on Linux the boss gets no desktop notification in Phase 1 (the page still rings). Record as a known regression, not a Phase 1 task.
- Settings parsing already ignores unknown keys: `parsePreferences` copies only recognised keys (`server/settings.ts:55-95`) and `save()` writes only known preferences, so "old files with removed fields must parse" holds by construction. Add one test that feeds a settings object carrying `phoneAccess`, `radio`, `hooksAddress` and `dashboards` holding upstream mod tiles, and checks that parse succeeds, removed keys are dropped on save, and each dashboard keeps its id and name while its mod tiles are dropped (amended 2026-12-03 per D-29).
- `hooksAddress` and the webhook server stay (webhook triggers are not in the removal list; PLAT-V2-01 only defers new webhook triggers).
- The keys vault falls back to memory-only without `appPort`: `const vault = vaultAt && appPort ? await Vault.open(...) : null;` [VERIFIED: server/index.ts:148-150]. But `KeyFile` (`trigger-keys.json`, `mods-env.json`) stores trigger keys in plaintext 0600 files when no vault exists (`server/index.ts:162-165`). Accepted interim state per D-15; document it in `docs/ARCHITECTURE.md` "Known limits".

## English pass (FORK-07, D-18)

- **Flip mechanics.** Today `fr` is the shape: `export type Dictionary = typeof fr;` and `export let t: Dictionary = DICTIONARIES[language];` (`src/i18n/index.ts:9,18`); server: `export type ServerDictionary = typeof fr;` / `export let st: ServerDictionary = fr;` (`server/i18n/index.ts:9,11`); `en` is annotated `: Dictionary` in `src/i18n/en/index.ts`. Flip: make `en` an unannotated `export const en = {...}`, `type Dictionary = typeof en`, `DICTIONARIES = { en }`, default language `'en'`, delete `src/i18n/fr/` (12 files) and `server/i18n/fr.ts`, set `LANGUAGES = ['en'] as const` and `localeOf` to `'en-US'` in `shared/i18n.ts:3,18`. The `Language`/`isLanguage` machinery stays so the layer is kept; `Preferences.language` stays optional (old `'fr'` values fail `isLanguage` and are ignored).
- **Remove the language pickers** (they offer a single choice now): `LANGUAGE_NAMES` in `src/command/PreferenceFields.tsx:237` and the "Language / Langue" selector in the onboarding (visible in the captured UI). Keep the layer, drop the UI.
- **Measured fallout.** Flipping only the two defaults to English in an unmodified copy: 65 of 1068 tests fail, in 12 files: `server/sessions.test.ts` (28), `server/sessions-worktrees.test.ts` (9), `src/state/logic.test.ts` (6), `server/claude-process.test.ts` (5), `server/normalizer.test.ts` (4), `src/state/pending.test.ts` (3), `src/room/room.test.ts` (3), `server/trust.test.ts` (2), `server/notifier.test.ts` (2), `server/worktrees.test.ts`, `server/mcp.test.ts`, `server/crew.test.ts` (1 each). Fix them by asserting on `st.`/`t.` keys or English literals. Cause: tests run outside a browser where the language defaults to French.
- **French outside the dictionaries** (accent grep, excluding `i18n/` and fixtures): `index.html:8` meta description; `scripts/check-node.mjs` (messages); `server/names.ts` (session first names such as 'Camille', 'Theo' with accents: given names, not language; keep, but decide in Open Question 5); doc comments in `src/state/labels.ts`; accent-folding tables in `server/conversations.ts:191` and `shared/search.ts` (legitimate, keep: they search French text people type); `src/command/PreferenceFields.tsx:237` (`Français`, removed with the picker); test literals (49 files with accented characters in total, including 5 fixtures that are captured real output and must stay as is). A "no French" CI check should grep accents plus a small denylist and allow-list the fixtures and the search accent tables.
- **Docs.** `docs/ARCHITECTURE.md` is 354 lines of French (134 KB): write `docs/cli-contract.md` from lines 64-139 first, then translate the rest while dropping sections for removed features (headings: "Connexions (messageries)" line 242, "Mods" 300, "Fenetres sorties" 312, plus Telegram/Tailscale/music mentions). `CHANGELOG.md` (675 lines, French) is replaced by a short English file starting at the fork and linking to upstream. Delete `README.fr.md` (226 lines) and every `docs/guide/*.fr.md` (8 pairs listed under `docs/guide`), plus `docs/guide/{telegram,mods}.md`. `docs/images/*` are upstream screenshots of the French UI and removed features: delete those for removed features and regenerate the rest with the capture script. Root `CLAUDE.md`: translate, remove the Electron/Mac release section, point to Tauri.
- **Product name in strings.** Upstream strings say "Open Space" (43 occurrences in `server/i18n/en.ts`, 23 in `src/i18n/en/settings.ts`, 7 in `automata.ts`, others fewer). D-01 puts the name "in UI strings". Recommendation: replace user-visible occurrences in the English dictionaries and docs with `PRODUCT_NAME`; leave internal identifiers (`open-space` MCP server key, `os-secret`, `OPEN_SPACE_*` env vars, cookie `poste_session` at `server/security.ts:21`) for the Phase 2 port. See Open Question 5.
- **Data dir default.** `server/config.ts:45` `dataDir: path.resolve(expandHomePath(env.OFFICE_DIR ?? '~/.open-space', home)),` and `server/config.test.ts:11` assert `.open-space`: change both to `~/.thecompany` so `npm start` also never touches `~/.open-space` (D-03). `.gitignore` carries `.open-space/`: add `.thecompany/`.

## Adversarial rendering tests (FORK-06, D-20/D-21)

**Sinks (read this session):** `mdToHtml` in `src/lib/markdown.ts` (marked 18 with `html` renderer escaping raw HTML, `link` restricted by `SAFE_URL = /^(https?:\/\/|mailto:)/i` in `src/lib/links.ts`, `image` replaced by alt text, `code` with `lang` restricted to `/^[\w+-]+$/`); `Prose.tsx` sets `dangerouslySetInnerHTML={{ __html: html }}` and later `block.innerHTML = html` for highlighted code (`highlight.ts` builds `<span class="${classes}">${escapeHtml(text)}</span>`); `DiffBlock.tsx` renders row text as React text and uses `dangerouslySetInnerHTML` only for `highlightedLines` output. HTML artifacts and sent files are not rendered by React: `server/http.ts` serves them with `PAGE_CSP` (sandbox without `allow-same-origin`), `bundledPageCsp`, `SVG_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"` and `text/plain` + `sandbox` for sources; `server/http.test.ts` already asserts several of these headers (lines 135-240).

**Experiment (run this session, scratch dir, marked 18.4.0 with the same overrides, parse5 8.1.1 structural allow-list):**
- 27 payloads (script tags, `onerror`, `javascript:` incl. case/entity/tab variants, `data:` links, SVG/MathML, mXSS `<noscript>` and `</p><img>` shapes, srcdoc iframe, reference-style `javascript:` links, attribute-breakout in link text/URLs/code-fence info strings, table cells, bidi RLO prefix, `<form formaction>`): zero violations. The existing escape-by-construction design holds against this corpus.
- Resource abuse: `1 MB` plain text 20 ms; `1 MB` without newline 19 ms; `1 MB` of links 88 ms; realistic 1 MB markdown 113 ms. **But:** `'>'.repeat(3000)` throws `RangeError: Maximum call stack size exceeded` (2000 passes); `'*'.repeat(3000) + 'x' + '*'.repeat(3000)` throws (1000 passes); nested list with 1000 levels takes 3.0 s, 2000 levels 23.2 s (roughly quadratic); ordered lists 400 levels 0.3 s.
- Consequence: an agent (or a file it reads) can freeze the UI for tens of seconds or crash the React tree (`ErrorBoundary`) with a few KB of text, exactly the pre-IPC risk D-21 wants closed.

**Prescription:**
1. Keep escape-by-construction. Add `src/lib/markdown-guard.ts` (pure): before `marked.parse`, scan lines once; if max leading-whitespace depth, run of `>` markers, nested-marker count or total length exceed fixed limits (suggest 64 columns of indent, 32 `>` per line, 1000 consecutive `*`/`_` per run, 2 MB total), render the text as an escaped `<pre>` with a short notice instead; wrap `marked.parse` in try/catch falling back to the same. Tests assert time budget (< 500 ms) and no throw for the abuse corpus.
2. Adversarial test file `src/lib/markdown.adversarial.test.ts` (node:test): corpus above, plus structural validation via `parse5.parseFragment` walking the output with an allow-list (`p br strong em del code pre div[class] a[href,target,rel] ul ol[start] li h1-h6 blockquote hr table thead tbody tr th[align] td[align] input[checked,disabled,type] span[class]` plus the copy-button `button`/`svg`/`g`/`rect`/`path` the code renderer emits) and asserting every `href` matches `SAFE_URL`. `mdToHtml` imports `t` from `src/i18n`, which is importable in Node (tests already do it). The same validator runs over `highlighted`/`highlightedLines` output (`@codemirror/language-data` loads in Node).
3. Diffs: add a pure `visibleControls(text)` helper (replace C0/C1 controls except tab/newline, and Unicode bidi overrides U+202A-202E, U+2066-2069, with visible escapes) applied to `row.text` in `DiffBlock`/`editRows`; test ANSI `\x1b[31m`, NUL, RLO (Trojan Source), a 5 MB single line (cap rows and line length with a notice), 100k-row diff (already capped at `SHOWN_ROWS = 40` before expand).
4. HTML: extend `server/http.test.ts` (or a new `server/http.adversarial.test.ts`) with abuse cases for the artifact/attachment routes: `.html` served without `?name=` gets `sandbox` and no `allow-same-origin`; `.svg` gets `SVG_CSP`; `text/html`-sniffing names (`.htm`, `.xhtml`, `.svg+xml`, double extensions, uppercase) are served `text/plain` + `sandbox` or as downloads; `X-Content-Type-Options: nosniff` everywhere (`serveFile` sets it at `server/http.ts:177`).
5. A failing case is fixed in the renderer, never skipped (D-21). Introduce DOMPurify only if a parse5 case cannot be fixed that way; then add `jsdom` or `happy-dom` (legitimacy OK) as a test devDependency. Not recommended now.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Spec-accurate HTML parsing in tests | A regex tag scanner | `parse5` `parseFragment` | Mirrors browser parsing, so mXSS-shaped inputs are judged the way a browser would parse them |
| Browser automation for flow capture | Custom CDP client | `playwright-core` + system Chrome | Screenshots, viewport, waits; the server already finds Chrome (`findChrome`) |
| Tauri CLI | `cargo install tauri-cli` compile | `@tauri-apps/cli` pinned in npm | Lockfile pinning, no long compile |
| Single-instance guard | PID file / port probe | `tauri-plugin-single-instance` | Handles focus-the-first-window and races |
| Capability JSON validation | Ad hoc string greps | Parse JSON in node:test and assert structure | Wildcards can hide in `windows`, `webviews`, `remote.urls` |
| Percentiles/frame statistics | Inline math in the render loop | Pure `frame-probe.ts` with tests | Keeps the loop thin; testable without DOM |
| Fixture-driven CLI emulation | A new fake process inside server code | `CLAUDE_BIN` + `scripts/fake-claude.mjs` | No production code path changes; reusable by the Rust runtime tests in Phase 2 |

**Key insight:** the repo already has the seams (`CLAUDE_BIN`, `OFFICE_*` env, injectable `spawnProcess` in `SessionManager`, `replay` helper, CSP headers, import-graph-driven type checking); Phase 1 is mostly wiring them, not building new machinery.

## Runtime State Inventory

Phase 1 renames identity (open-space to thecompany: data dir, app id, package name) and deletes features, so these categories were answered explicitly:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | `~/.open-space/` (upstream data: `secret`, `sessions.json`, `crew.json`, `usage-cache.json`, `triggers.json`, `logs/`, `attachments/`, `uploads/`, `mods/`). The new app uses `~/.thecompany`; nothing imports the old dir (D-03, "Importing Open Space data" is out of scope). | Code edit: default `OFFICE_DIR` in `server/config.ts:45` and its test; no data migration. Dev-box note: a first run creates `usage-cache.json` and `sessions.json` content from the real `~/.claude/projects` transcripts (observed: 32 KB `sessions.json` in a fresh dir), so conversation lists on a new data dir show existing Claude Code conversations; harmless but surprising in screenshots. |
| Live service config | None: no external service holds this app's name (Telegram bots, Tailscale serve config are removed, not migrated). Any `tailscale serve` set up by an old Open Space on the dev box would remain until the user runs `tailscale serve reset` (outside the repo). | none (document nothing) |
| OS-registered state | None for TheCompany yet (no .desktop entry until Phase 5). Electron/macOS artifacts do not exist on this Linux box. | none |
| Secrets / env vars | Env names `OFFICE_*`, `PORT`, `CLAUDE_BIN` are read by the server and stay (the shell sets them). `OPEN_SPACE_VAULT*` env names (`server/app-port.ts` `vaultPlace`) become unreachable without Electron. New: `THECOMPANY_DIR`, `THECOMPANY_SHELL`, `THECOMPANY_FRAME_PROBE`, graphics-override key. Cookie name `poste_session` unchanged. | Code edit only; keep internal names until Phase 2 |
| Build artifacts / installed packages | `node_modules/electron` etc. disappear after `npm ci` on the edited lockfile; `out/`, `release/` dirs are gitignored build outputs; Rust `target/` (new) must be gitignored and cleaned (user disk-hygiene rule). WebKit's own data dir (localStorage, cookies) is new and keyed by identifier unless `data_directory` is set. | Add `target/` and `.thecompany/` to `.gitignore`; regenerate lockfile after dependency removal |

## Common Pitfalls

### Pitfall 1: Goldens generated in the wrong language
**What goes wrong:** goldens committed from French defaults; the English flip makes the drift test fail or, worse, Rust parity targets French strings. **Why:** `st` defaults to `fr` in Node. **Avoid:** call `setServerLanguage('en')` in the generator and the test. **Warning sign:** accented characters in `server/fixtures/golden/*.jsonl` outside fixture-carried content.

### Pitfall 2: Random port erases UI state each launch
**What goes wrong:** layout/seen markers reset every start. **Avoid:** remember the last port in the data dir, set the WebKit data dir explicitly. **Warning sign:** room frame or "seen" markers reset after relaunch.

### Pitfall 3: Orphaned Node child
**What goes wrong:** shell SIGKILL or crash leaves a server (and sessions) running on `~/.thecompany`; the next launch then clashes on the data dir. **Avoid:** process group, SIGTERM/SIGKILL escalation, stdin-EOF watchdog, single-instance plugin. **Test:** `kill -9` the shell, assert the Node pid is gone within a few seconds.

### Pitfall 4: NVIDIA mitigations applied by presence instead of use
**What goes wrong:** `/proc/driver/nvidia/version` exists on this laptop even when the iGPU renders (verified: the NVIDIA module is loaded, `prime-select query` says `on-demand`), so "NVIDIA present" is true on the default path and an unconditional mitigation would slow it. **Avoid:** see GPU detection below; record the ground truth by checking which `/dev/dri/renderD*` and `/dev/nvidia*` nodes the app's processes hold open.

### Pitfall 5: Treating `GDK_BACKEND=x11` under Wayland as an X11 result
**What goes wrong:** XWayland is not a native X11 session; NVIDIA behaviour differs. **Avoid:** do the X11 cells in a real "Plasma (X11)" session (`/usr/share/xsessions/plasmax11.desktop` exists, so a logout/login is needed: human checkpoint). If skipped, label the result "XWayland proxy" in the table.

### Pitfall 6: Wayland `visibilitychange` not firing
The room pauses on `document.hidden` only (`RoomView.tsx:233,239`). On Wayland focus loss the event may not fire (STACK.md:116, LOW-MEDIUM). Record behaviour; do not fix in Phase 1.

### Pitfall 7: "20 sessions in the room" is ambiguous
The office has 12 seats and the break room 24 seats [VERIFIED by importing `shared/room-layout.ts`]; `OFFICE_MAX_LIVE` caps live processes at 12 by default. Define in `docs/graphics-gate.md` before measuring: 20 live sessions in the office view (12 seated, the rest in the "hidden" overflow) and 20 resting sessions in the break room (`repos`) view; measure both, treat the lower result as the gate number. Set `OFFICE_MAX_LIVE=24`.

### Pitfall 8: Probe measures the timer, not the screen
Report both the `frame()` interval and the rAF series; the criteria (D-04) cite the former, but a compositor stall shows only in the latter.

### Pitfall 9: Deleting `desktop/` before saving the icon source
`tauri build` needs `src-tauri/icons/`; the only icon sources are `desktop/build/icon.png`, `desktop/build/icon.ico`, `scripts/icon-head.png`, `public/favicon.svg` (tracked binaries listed by `git ls-files`). Their provenance is not recorded anywhere in the repo, which blocks FORK-02's "no unknowns" (Open Question 4). Copy the source into `src-tauri/icons/source/` and run `npx tauri icon` before deleting.

### Pitfall 10: Dev proxy misses routes
`vite.config.ts` proxies six prefixes; `/pages/` (published artifacts) is not among them. Not a Phase 1 blocker; do not mistake an artifact failure in `tauri dev` for a Tauri bug.

### Pitfall 11: `target/` and caches filling the disk
Rust debug builds of Tauri are multi-GB. Follow the user's disk rules: `df -h /home /` before each build, no parallel builds under 25 GB free, `cargo clean` or remove `target/` when done; CI caches cargo and cleans.

### Pitfall 12: Mods/out-window removal collisions
Both touch `src/state/sessions.ts` (1161 lines), `src/App.tsx`, `src/command/Header.tsx`, `src/lib/preferences.ts`. Sequence these removals instead of running them in parallel worktrees.

## Code Examples

### GPU detection (testable, injected roots) - sketch, not compiled [ASSUMED API shape]
```rust
// src-tauri/src/gpu.rs: pure, takes a sysfs root and an env map so fixtures can drive cargo test.
pub struct GpuVerdict { pub nvidia_present: bool, pub nvidia_renders: bool, pub backend: Backend }
pub enum Backend { Wayland, X11, Unknown }

pub fn detect(env: &impl Fn(&str) -> Option<String>, sys: &Path, proc_nvidia: &Path) -> GpuVerdict {
    let backend = match env("XDG_SESSION_TYPE").as_deref() {
        Some("wayland") if env("GDK_BACKEND").as_deref() != Some("x11") => Backend::Wayland,
        Some("x11") | Some("wayland") => Backend::X11, // XWayland/GDK_BACKEND=x11 counts as x11 for GTK
        _ => Backend::Unknown,
    };
    // cards: /sys/class/drm/card*/device/{vendor,driver}; vendor 0x10de + driver nvidia = NVIDIA
    let cards = read_cards(sys);
    let nvidia_present = proc_nvidia.exists() || cards.iter().any(|c| c.is_nvidia());
    let offload = env("__NV_PRIME_RENDER_OFFLOAD").as_deref() == Some("1")
        || env("__GLX_VENDOR_LIBRARY_NAME").as_deref() == Some("nvidia");
    let only_nvidia = !cards.is_empty() && cards.iter().all(|c| c.is_nvidia());
    GpuVerdict { nvidia_present, nvidia_renders: nvidia_present && (offload || only_nvidia), backend }
}
```
On this machine: `card1` amdgpu (vendor 0x1002), `card2` nvidia (0x10de, `boot_vga=0`), render nodes `renderD128` (AMD) and `renderD129` (NVIDIA) [VERIFIED: sysfs and `/dev/dri/by-path` this session]; no PRIME env set; `prime-select query` prints `on-demand`. So the default path should be `nvidia_renders = false` and forced offload `true`. Whether WebKitGTK on Wayland actually follows the PRIME offload variables is unverified: the evidence script (open `/dev/dri/renderD*` and `/dev/nvidia*` descriptors of the app's WebKit processes) is the ground truth and must be recorded per run cell. Apply mitigations with `unsafe { std::env::set_var(..) }` (Rust 2024) as the very first statements of `main()`, in the D-08 order, and only the ones the gate proved necessary for the matching (backend, nvidia_renders) cell. Override key suggestion: `THECOMPANY_GRAPHICS=auto|force-on|off` (default `auto`).

### Probe statistics (pure TypeScript) - sketch
```typescript
// src/room/frame-probe.ts
export interface FrameReport { frames: number; p50: number; p95: number; p99: number; max: number; medianFps: number; slow: number }
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}
export function summarize(intervalsMs: readonly number[], nominalMs = 1000 / 15): FrameReport {
  const sorted = [...intervalsMs].sort((a, b) => a - b);
  const p50 = percentile(sorted, 50);
  return { frames: sorted.length, p50, p95: percentile(sorted, 95), p99: percentile(sorted, 99), max: sorted.at(-1) ?? 0,
    medianFps: p50 > 0 ? 1000 / p50 : 0, slow: sorted.filter((ms) => ms > 2 * nominalMs).length };
}
```
Gate verdict per D-04: `p95 <= 80 && medianFps >= 14`.

### Fake `claude` skeleton - prototype verified against the server this session
```javascript
#!/usr/bin/env node
// scripts/fake-claude.mjs : CLAUDE_BIN=/abs/path/scripts/fake-claude.mjs
import { readFileSync } from 'node:fs';
import readline from 'node:readline';
const args = process.argv.slice(2);
if (args.includes('--version')) { console.log('2.1.335 (Claude Code)'); process.exit(0); }
const lines = readFileSync(process.env.FAKE_FIXTURE, 'utf8').split('\n').filter(Boolean);
const sessionId = args[args.indexOf('--session-id') + 1] ?? args[args.indexOf('--resume') + 1] ?? 'fake';
const out = (l) => process.stdout.write(l.replaceAll(FIXTURE_SESSION_ID, sessionId) + '\n');
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line);
  if (m.type === 'control_request') return out(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } }));
  if (m.type === 'user') for (const l of lines) { out(l); await new Promise((r) => setTimeout(r, 2)); }
});
```
(`FIXTURE_SESSION_ID` is the session id string inside the chosen fixture; for `simple-turn.jsonl` it is `b40531d7-8ea6-4c7f-875e-058a07dcfee9`.)

### Playwright capture (verified launch) 
```javascript
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto(`http://127.0.0.1:${port}/pair?secret=${secret}`); // cookie then redirect to /
await page.screenshot({ path: 'docs/parity/room-idle.png' });
```
A fresh data dir shows the onboarding dialog first (verified screenshot): seed `settings.json` (`onboarded: true`, `roots: [...]`) or script through it. Make the Chrome path configurable (`OFFICE_CHROME` is what the server already honours).

Flow list (the six named flows plus the ones the fixtures make cheap):

| Flow | Trigger | Fixture / setup |
|------|---------|-----------------|
| Room idle | open `/` with onboarded settings, no sessions | none |
| Room busy | 6-12 sessions streaming | fake-claude, several fixtures |
| Session start | launcher create | `simple-turn` |
| Permission prompt | session asks | `permission-allowed`, `permission-denied` |
| Cancel | stop button mid-turn | fake handles `interrupt` |
| Break room | view `repos`, a resting session | `View` value `'repos'` (`src/state/sessions.ts:53`) |
| Automation room | view `automates`, a trigger/automaton seeded | `automataFolder` setting or trigger file |
| Edit diff in feed | edit turn | `edit-turn` |
| Rate-limit pause | limit hit | `rate-limit-hit` |
| Sub-agents / workflow | feed with hires | `subagent-*`, `workflow` |
| Settings, crew dialog, search palette, usage | open each | none |

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Electron main + preload + `utilityProcess` | Tauri 2 shell spawning Node as a plain child | this phase | No `process.parentPort`; ready/quit protocol moves to stdout and signals |
| Electron `safeStorage` for the keys vault | memory-only vault until the OS keyring (Phase 5) | this phase | Trigger keys fall back to 0600 files; documented interim |
| Skia + GPU canvas in WebKitGTK | default from 2.46; installed runtime is 2.52.6 | 2.46+ | The 15 fps canvas should be comfortable; NVIDIA/Wayland is the open question (STACK.md:113-114) |
| Tauri 3 alpha (CEF option) | contingency only | 3.0.0-alpha.6 (2026-11-06) | Do not adopt; used only if the Wayland gate fails (D-07) |

**Deprecated/outdated:** `electron`, `electron-builder`, `electron-updater`, `desktop/`, French dictionaries, Mac `.dmg` release flow, What's New gate.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | WebKit `localStorage` is partitioned by origin including port, so a random port per launch resets UI state | Corrections 3, Pitfall 2 | Low: remembering the port is cheap either way |
| A2 | Node emits `end`/`close` on stdin when the parent dies, so the watchdog fires after a shell SIGKILL | Pattern 1 | Orphaned Node on crash; fallback is a PID check or heartbeat; verify in spike |
| A3 | A capability file with `"permissions": []` is accepted by `tauri-build` 2.8 and grants nothing | Pattern 8 | Build error; fallback is one harmless permission (e.g. an `allow-version` style app permission) or omitting the file and relying on `app.security.capabilities: []` |
| A4 | A webview matching no capability gets no IPC (the official doc says remote access needs `remote.urls`; the zero-IPC statement itself came from search snippets and a changelog note) | Pattern 8 | Remote origin would have IPC; mitigated by registering zero commands and verifying once in the release build |
| A5 | `WebviewWindowBuilder::data_directory`, `on_navigation` and `on_new_window` closure signatures match what the sketches assume | Patterns 4, 9 | Compile-time discovery; low |
| A6 | `__NV_PRIME_RENDER_OFFLOAD=1` + `__GLX_VENDOR_LIBRARY_NAME=nvidia` steer WebKitGTK's EGL path on Wayland to the NVIDIA GPU | GPU detection, D-06 | The "forced NVIDIA" cell might still render on the iGPU; the evidence script exposes this, then use `__EGL_VENDOR_LIBRARY_FILENAMES`/`DRI_PRIME` variants |
| A7 | On the default path WebKitGTK renders on the AMD iGPU (no offload env, `prime-select` on-demand) | GPU detection | Detection logic mis-keyed; evidence script settles it |
| A8 | Tauri does not route SIGTERM/SIGINT through the run loop on Linux (third-party sources) | Pattern 1 | Extra signal handler is harmless if unnecessary |
| A9 | Playwright flow capture needs no browser download when `executablePath` points at system Chrome | Standard stack | Verified for Chrome 158; CI would need Chrome installed |
| A10 | The 3 skipped baseline tests are Windows-only (test names mention Windows) | Baseline | Cosmetic |
| A11 | `ConnectionsPage.tsx` is messenger-only | Removal table | A MCP-connections feature could be deleted by mistake; read the file first |

## Open Questions (RESOLVED)

1. **Run the Tauri+probe spike before the cleanup (S0)?**
   - Known: D-16 orders deliverables baseline, goldens/captures, cleanup, Tauri, gate; research flag says install `libwebkit2gtk-4.1-dev` first; a Wayland no-go halts the roadmap (D-07).
   - Unclear: whether the user accepts an earlier, informational measurement.
   - Recommendation: yes, as a Wave-1 spike on the untouched UI; the binding gate result is still the one on the cleaned build.
   - **RESOLVED (2026-12-03, user):** yes, early tracer in wave 1; binding gate on the cleaned build. Recorded as D-27 in 01-CONTEXT.md.

2. **Golden line schema.** D-26 says "one normalized OfficeEvent per line". The normalizer also emits requests, results, quotas, files, artifacts, etc. through callbacks. Recommendation: keep the filename and one-JSON-per-line rule but add a `{"o": channel, "v": value}` envelope covering all channels; confirm with the user.
   - **RESOLVED (2026-12-03, user):** keep `<name>.events.jsonl` per D-26 and add a sibling `<name>.stream.jsonl` for all other channels. Recorded as D-28.

3. **Window-less "hello" probe flag.** The probe is enabled by a `hello` field from the server driven by an env var. Confirm this small protocol addition (optional field plus one new client message) is acceptable under "probe is off in normal runs".
   - **RESOLVED (2026-12-03, user):** accepted; optional `hello` field and one client message, inert unless the env var is set. Recorded as D-30.

4. **Icon and artwork provenance for FORK-02.** `desktop/build/icon.png`, `desktop/build/icon.ico`, `scripts/icon-head.png`, `public/favicon.svg` and `docs/images/*` have no recorded source or licence. Needs the boss's answer (own work, upstream MIT, or replace) before the inventory can claim "no unknowns". Code-drawn sprites and outfits are upstream MIT (`LICENSE`: VibesMoney, Fantomiald); fan-reference items must be listed for REL-05: `COSTUME_TOPS` etc. (`shared/look.ts:17-20`: `narutoJacket`, `zoroShirt`, `luffyVest`, `sanjiSuit`, `kakashiVest`, ... `strawHat`), pets `'rocky'` and `'clawd'` (`shared/pets.ts:8`), the astromech droid art (`src/room/droid-art.ts`).
   - **RESOLVED (deferred to a blocking checkpoint):** the boss chooses `upstream-mit`, `ask-upstream` or `replace` at the plan 01-39 checkpoint:decision, before the inventory is written; the inventory cannot claim "no unknowns" until then.

5. **How far does the "Open Space" to "TheCompany" rename go in Phase 1?** Recommendation: user-visible English strings and docs yes (via `PRODUCT_NAME`), internal identifiers (MCP key `open-space`, `os-secret`, `OPEN_SPACE_*`, cookie name) no. Also whether `server/names.ts` first names (French-accented, e.g. 'Theo', 'Lena') should be anglicized.
   - **RESOLVED (recommendation adopted):** user-visible strings and docs renamed via `PRODUCT_NAME`; internal identifiers unchanged in Phase 1.

6. **Does `npm start` (standalone Node) stay supported?** D-14/D-15 keep the Node server runnable (dev loop, parity oracle). Recommendation: yes; remove only Electron's entry points.
   - **RESOLVED (recommendation adopted):** yes, the standalone Node server stays supported; only Electron entry points are removed.

7. **X11 cell.** Real Plasma X11 session (logout) or XWayland proxy? Recommendation: real session for the binding result.
   - **RESOLVED (recommendation adopted):** a real Plasma X11 session for the binding X11 result (recorded, not a no-go, per D-07).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node | server, scripts, tests | yes | 26.13.0 (npm 11.20.0); repo needs >= 22.18 | - |
| Rust (rustup, cargo) | shell | yes | rustc/cargo 1.100.0 (stable); `1.89` also installed | pin `1.100.0` in `rust-toolchain.toml` (rustup downloads a named toolchain, about 1 GB) |
| `libwebkit2gtk-4.1-0` (runtime) | Tauri webview | yes | 2.52.6-0ubuntu0.24.04.1 | - |
| `libwebkit2gtk-4.1-dev` | building the shell | **no** (candidate 2.52.6) | - | none: `sudo apt install` is a human action (blocking for SHELL-01) |
| `libxdo-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `wget` | Tauri docs prerequisite list | not detected (`libayatana-appindicator3-1` runtime present) | - | install with the same apt command |
| `build-essential`, `libssl-dev`, `pkg-config`, `curl`, `file` | Rust build | yes | - | - |
| `@tauri-apps/cli` | `tauri dev/build` | no (to install via npm) | 2.13.0 | - |
| `cargo-nextest` | not needed in Phase 1 (D-24 uses `cargo test`) | no | - | `cargo test` |
| Google Chrome | flow capture | yes | 158.0.8127.107 at `/usr/bin/google-chrome` | `OFFICE_CHROME` |
| `claude` CLI | real runs (not needed for the gate) | yes | 2.1.335 at `/mnt/ai/npm-global/bin/claude` | fake `claude` |
| Xvfb / `xvfb-run` | optional headless X11 checks | yes | - | - |
| KDE Plasma 6.6.6, Wayland session; "Plasma (X11)" session installed | gate matrix | yes (`/usr/share/xsessions/plasmax11.desktop`) | Plasma 6.6.6 | XWayland proxy via `GDK_BACKEND=x11` (labelled as such) |
| GPUs | gate | AMD Radeon 880M/890M (amdgpu, card1/renderD128) + NVIDIA GB206M RTX 5070 Max-Q (nvidia open kernel module 620.70.06, card2/renderD129); `prime-select query` = `on-demand` | - | - |
| Disk | builds | yes, 1.6 TB free on `/` and `/home` | - | - |

**Missing dependencies with no fallback:** `libwebkit2gtk-4.1-dev` (and the other apt packages above): needs a human `sudo apt install` checkpoint.
**Missing dependencies with fallback:** `cargo-nextest` (not needed), X11 session (XWayland proxy, labelled).

Validation Architecture section omitted: `workflow.nyquist_validation` is `false` in `.planning/config.json` (read this session). Per-requirement verification hints are in the phase_requirements table and the pattern sections.

## Security Domain

`security_enforcement` is enabled (`.planning/config.json`, ASVS level 1, block on high).

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | Existing pairing secret + cookie (`server/security.ts`, unchanged, D-12); shell must prove the listener is its child before navigating with the secret |
| V3 Session Management | yes | Cookie `poste_session`, 400-day max age, set by `/pair` (unchanged) |
| V4 Access Control | yes | Tauri ACL: one capability file, no `remote`, zero commands; Host/Origin allow-list on the server |
| V5 Input Validation | yes | Escape-by-construction markdown, `SAFE_URL`, parse5 allow-list tests, depth/size guard, control/bidi character handling in diffs, CSP `sandbox` for artifacts |
| V6 Cryptography | no new use | Secret created with `randomBytes(32)` (`createSecret`); do not hand-roll anything new |
| V12/V14 Files and config | yes | Secret file 0600 in a 0700 folder; `THECOMPANY_DIR` validated as an absolute path by the shell; WebKit data dir under the data dir |

### Known Threat Patterns
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Agent output with active HTML/script rendered in the main webview | Tampering / Elevation | Escape raw HTML, allow-listed links, parse5 structural tests; webview has no IPC in Phase 1 |
| Resource exhaustion by deeply nested markdown (measured: stack overflow, 23 s freeze) | DoS | Pre-parse guard + try/catch fallback to escaped text |
| Trojan-Source bidi/ANSI characters in diffs | Spoofing | Visible-escape helper on diff text |
| Capability creep (`core:default`, `shell:*`, `fs:*`, `withGlobalTauri`) | Elevation | node:test over capabilities, config and Cargo manifests |
| Local port hijack between "free port" probe and bind, leading to the pairing secret being sent to an impostor | Information disclosure | Navigate only after the child's own ready line; Node already exits on `EADDRINUSE`; retry with new ports |
| Pairing secret exposure in process args, env or logs | Information disclosure | Read from the 0600 file at navigation time only; never log the URL; do not pass in env |
| Orphaned server on crash | DoS / stale authority | Process group kill, stdin watchdog, single-instance |
| Child env leaks GPU/webview variables or secrets | Information disclosure | Build the child env explicitly (inherit minus `WEBKIT_*`/`__NV_*`/`GDK_*`) |
| Navigation of the privileged window to an external site | Spoofing | `on_navigation` allow-list; `on_new_window` deny + `xdg-open` for http/https/mailto only |
| Plaintext trigger keys without a vault (interim) | Information disclosure | 0600 files, documented limitation until Phase 5 keyring |

## Sources

### Primary (HIGH confidence)
- Repo files read this session: `server/config.ts`, `server/security.ts`, `server/http.ts` (170-229), `server/index.ts` (60-170, 900-977), `server/claude-process.ts` (97-105), `server/settings.ts`, `server/normalizer.ts` (grep + 94-143), `shared/protocol.ts` (520-609 + greps), `shared/look.ts`, `shared/i18n.ts`, `src/i18n/index.ts`, `server/i18n/index.ts`, `src/room/RoomView.tsx` (150-270), `src/lib/markdown.ts`, `src/command/Prose.tsx`, `src/command/DiffBlock.tsx`, `src/lib/highlight.ts`, `src/lib/links.ts`, `desktop/main.ts` (1-140, 200-320), `desktop/preload.cjs`, `server/app-port.ts`, `vite.config.ts`, `package.json`, `.github/workflows/ci.yml`, `biome.jsonc`, tsconfigs, `.planning/research/{SUMMARY,STACK,PITFALLS}.md`, `.planning/codebase/{STRUCTURE,CONCERNS,TESTING}.md`.
- Executed this session: baseline (`npm ci --ignore-scripts`, check, lint, test, build) in a scratch copy; server run with `curl` pairing checks; fake-`claude` driver prototype against the server; Playwright-core launch against `/usr/bin/google-chrome`; marked/parse5 adversarial experiments; English-default flip test run; sysfs/dpkg/apt/prime-select probes; seat counts by importing `shared/room-layout.ts`.
- crates.io API and `npm view` registry data (2026-12-03); `gsd-tools query package-legitimacy check`.
- [v2.tauri.app/security/capabilities](https://v2.tauri.app/security/capabilities/), [v2.tauri.app/start/prerequisites](https://v2.tauri.app/start/prerequisites/), [v2.tauri.app/develop/debug/linux-graphics](https://v2.tauri.app/develop/debug/linux-graphics/), [docs.rs/tauri/2.13.0 WebviewWindow](https://docs.rs/tauri/2.13.0/tauri/webview/struct.WebviewWindow.html).

### Secondary (MEDIUM confidence)
- [github.com/tauri-apps/tao/issues/910](https://github.com/tauri-apps/tao/issues/910): Tauri sets the GTK app id from `identifier`.
- [docs.rs/tauri/2 WebviewWindowBuilder](https://docs.rs/tauri/2/tauri/webview/struct.WebviewWindowBuilder.html): `on_navigation`, `on_new_window` (via search result).
- Search results on Tauri ACL for remote origins and the 2.11.1 change (remote origins always ACL-resolved), and sidecar lifecycle notes (third-party blogs/skill pages).

### Tertiary (LOW confidence, validate in the spike)
- WebKitGTK behaviour under PRIME offload variables on Wayland; localStorage partitioning by port; stdin-EOF watchdog behaviour; empty-permission capability acceptance.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH (versions from registries; stack already researched)
- Architecture (shell, probe, driver, goldens): MEDIUM-HIGH (key pieces prototyped here; Tauri API signatures and ACL edge cases need compile-time/spike confirmation)
- Removal inventory: MEDIUM-HIGH (import-graph derived; compiler is the final authority)
- Pitfalls: MEDIUM-HIGH (several measured)
- Graphics outcome: LOW until measured (this is the point of the gate)

**Research date:** 2026-12-03
**Valid until:** 2026-12-17 for Tauri/crate versions (fast-moving), 30 days for the repo analysis unless e8078aa-derived code changes
