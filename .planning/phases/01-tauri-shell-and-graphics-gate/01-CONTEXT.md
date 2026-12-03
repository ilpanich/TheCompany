# Phase 1: Tauri Shell and Graphics Gate - Context

**Gathered:** 2026-12-03
**Status:** Ready for planning

<domain>
## Phase Boundary

The inherited Open Space office, made English-only and stripped of the out-of-scope upstream features, opens in a Tauri 2 window on the Linux dev laptop (KDE Plasma, RTX 5070 Laptop GPU, driver 620.70.06), talking to a Node server that the Tauri app spawns. The phase also delivers the parity and safety groundwork later phases depend on: recorded e8078aa baseline, asset and licence inventory, scripted flow captures, English `docs/cli-contract.md`, golden fixtures from the Node normalizer, adversarial rendering tests, a no-wildcard capability baseline, and a written WebKitGTK go/no-go (`docs/graphics-gate.md`).

Requirements: FORK-01..08, SHELL-01, SHELL-03, SHELL-04, SHELL-06. Not in this phase: the `Transport` interface (SHELL-02), sandboxed rendering origin (SHELL-05), PATH probe (SHELL-07), reload resync (SHELL-08), any Rust session runtime (Phase 2).

</domain>

<decisions>
## Implementation Decisions

### App identity (SHELL-06)
- **D-01:** Product name `TheCompany`; package and binary name `thecompany`. The name is one constant used for the window title, the .desktop entry and packages. — **Reversibility:** costly — appears in packaging, docs and UI strings.
- **D-02:** App identifier `io.github.ilpanich.thecompany` (lowercase). It drives the Wayland app id and the keyring service prefix (keyring lands in Phase 5). — **Reversibility:** one-way — once published, changing it orphans keyring entries and breaks desktop integration for installed users.
- **D-03:** Data directory is `~/.thecompany` (a dotdir, deliberately not XDG `$XDG_DATA_HOME/<id>`), overridable by `THECOMPANY_DIR` for tests, the graphics spike and parallel instances. Never read or write `~/.open-space`. — **Reversibility:** one-way — after release, moving it needs a data migration for users.

### Graphics gate (SHELL-03)
- **D-04:** Pass criteria, written into `docs/graphics-gate.md` before any measurement: over a 60 s run after a 10 s warm-up, frame-interval p95 ≤ 80 ms and median ≥ 14 fps, with the room showing 20 sessions.
- **D-05:** Load is simulated by replaying `server/fixtures/*.jsonl` through the Node server into 20 fake sessions at 20x. No real Claude sessions are used for the gate.
- **D-06:** Desktops: KDE Plasma on Wayland (daily driver) and on X11. GPU paths: the default path (likely the integrated GPU) and forced NVIDIA PRIME offload (`__NV_PRIME_RENDER_OFFLOAD=1` and related). Results are recorded per backend × GPU path.
- **D-07:** Go/no-go rule: **Wayland must pass** (with conditional mitigations allowed). An X11 failure is recorded as a known limitation, not a no-go. A Wayland failure stops the roadmap for a WebKit vs Chromium (Tauri 3/CEF) decision before Phase 2.
- **D-08:** The NVIDIA mitigations (`__NV_DISABLE_EXPLICIT_SYNC=1`, `WEBKIT_DISABLE_DMABUF_RENDERER=1`, `WEBKIT_DISABLE_COMPOSITING_MODE=1`, in that order, set first in `main()`) are auto-detected: they apply only when NVIDIA is actually rendering and the backend matches, and only the ones the gate proved necessary. An override setting (env var or config key: `auto` / `force-on` / `off`) is the documented compatibility escape hatch.
- **D-09:** Measured with a dev-only in-app frame probe in the room render loop. It writes a JSON report (p50, p95, max, frame count) that the go/no-go doc cites. The probe is off in normal runs.
- **D-10:** The report lives at `docs/graphics-gate.md` (public engineering doc): criteria first, then the machine/driver/WebKitGTK version, a results table, the mitigations applied and the decision.

### Tauri ↔ Node wiring (SHELL-01)
- **D-11:** The Tauri app always spawns its own Node child (`node server/index.ts`) on a free `127.0.0.1` port chosen at launch and passed as `PORT`, and stops it on quit. It never attaches to an external server, so a leftover `npm start` on 4848 doesn't matter.
- **D-12:** Authentication: the Rust shell reads the server secret from the data dir and navigates the window to `/pair?secret=…` once, as Electron does today. Server security (`server/security.ts`: cookie, Host, Origin) is not relaxed or changed.
- **D-13:** The Node child runs with `OFFICE_DIR=~/.thecompany` (or `$THECOMPANY_DIR`).
- **D-14:** Dev loop: `cargo tauri dev` loads Vite (5174, proxying to the spawned Node). Release builds load the built `dist/` served by the Node server.
- **D-15:** Delete Electron entirely in Phase 1: `desktop/`, `electron-builder.yml`, `vite.desktop.config.ts`, the electron/electron-updater/electron-builder deps and the related npm scripts. The keys vault falls back to its existing no-safeStorage behaviour until the OS keyring lands in Phase 5 (acceptable: Node is dev-only until then). — **Reversibility:** reversible — recoverable from git history.

### Cleanup and English pass (FORK-01, FORK-03, FORK-07, FORK-08)
- **D-16:** Order: record the baseline (e8078aa, check/lint/test/build passing), then capture flows and generate the golden fixtures on the untouched upstream, then remove the dropped features and do the English pass, then wrap the result in Tauri and run the gate.
- **D-17:** The out-of-scope features are deleted, not flagged: Telegram/messengers, Tailscale, music, mods, What's New (including its `npm test` release gate and `RELEASES`/`LOOKS`), Mac auto-update, the Claude Desktop link and detached out windows. That means modules, UI, protocol messages, settings fields and tests. Old settings files that still carry removed fields must parse (unknown fields ignored).
- **D-18:** The English pass covers everything user- and contributor-facing: delete the `fr` dictionaries (client and server) and make `en` the reference shape while keeping the i18n layer; translate the server console text, `CLAUDE.md`, `docs/ARCHITECTURE.md` and `README.md`; delete `README.fr.md`; replace the French CHANGELOG with a new English one that starts at the fork and links to upstream for earlier history. Rewrite the Mac release instructions in `CLAUDE.md`, since the Electron flow no longer exists.
- **D-19:** Flow capture (FORK-03): a Playwright script drives the current Node build through a fixed flow list (room idle and busy, session start, permission prompt, cancel, break room, automation room, plus anything else the planner finds in the room/session flows) and saves screenshots plus a markdown checklist. The script must be re-runnable later against the Tauri/Rust build for parity.

### Adversarial rendering tests (FORK-06)
- **D-20:** The corpus is an OWASP-style XSS set plus resource abuse: script tags, event handlers, iframe/object/embed, `javascript:`/`data:`/`vbscript:` URLs, SVG/MathML payloads, CSS injection, mXSS tricks, raw HTML in markdown, ANSI/control characters in diffs, huge or deeply nested input, and lines with no newline. The tests are node:test cases against the real render functions (`src/lib/markdown.ts`, `src/command/Prose.tsx`, `src/command/DiffBlock.tsx`).
- **D-21:** A failing case is fixed in Phase 1 by hardening the renderer (for example with a sanitizer pass). Failures are never skipped or deferred, since this must hold before the webview gets any IPC.

### Webview capability baseline (SHELL-04)
- **D-22:** The Node-served remote origin (`http://127.0.0.1:<port>`) gets **zero** Tauri IPC in Phase 1. A single capability file covers only the local app window, with no wildcard permissions and no fs, shell, http or sql plugins. An automated test fails on any `*` permission or forbidden plugin. Typed commands arrive in Phase 2.

### Repo and CI layout
- **D-23:** Cargo workspace at the repo root: a root `Cargo.toml`, `src-tauri/` as the thin shell, and `crates/` for later `tc-*` crates (created only when a phase needs them). npm stays at the root. `target/` goes in `.gitignore`.
- **D-24:** CI is Linux-only (drop the macOS/Windows matrix). Ubuntu runs npm check/lint/test/build plus `cargo fmt --check`, `clippy`, `cargo test` and a `cargo tauri build --no-bundle` smoke build with `libwebkit2gtk-4.1-dev` installed. Cache cargo and clean build dirs.
- **D-25:** `rust-toolchain.toml` pins a specific stable release with clippy and rustfmt; `rust-version` is set in the workspace Cargo.toml.

### Golden fixtures (FORK-05)
- **D-26:** One golden file per fixture: `server/fixtures/golden/<name>.events.jsonl`, one normalized `OfficeEvent` per line, keys sorted, volatile values (timestamps, ids) normalized. `npm run fixtures:golden` regenerates them, and a node:test fails if the normalizer output drifts from the committed goldens. Rust parity (Phase 2) diffs line by line.

### Amendments made during planning (2026-12-03, approved by the user)
- **D-27 (amends D-16 order):** A Tauri tracer runs in wave 1 on the untouched upstream UI, as an early informational check. The rest of D-16 holds: the baseline and captures come from e8078aa, goldens are generated before the English pass, removals come before the English pass, and the binding graphics gate runs on the cleaned build at the end of the phase.
- **D-28 (extends D-26):** Each fixture keeps exactly one `server/fixtures/golden/<name>.events.jsonl` (one normalized `OfficeEvent` per line, as D-26 says) plus a sibling `server/fixtures/golden/<name>.stream.jsonl` recording every other normalizer channel (requests, results, quotas, files, artifacts, refusals) for Phase 2 parity. Both are regenerated by `npm run fixtures:golden` and both are drift-tested.
- **D-29 (scopes D-17):** Dashboards are KEPT. Removing mods must not delete the dashboards feature: the parts of dashboards that depend on mods are replaced or cut back so dashboards keep working without the mods subsystem. Only the mods-specific parts go.
- **D-31 (amends D-16/D-27 for goldens):** The goldens are first generated on the untouched upstream (plan 01-03, server language English). After the English pass, plan 01-36 may regenerate them exactly once, so the drift test and the Phase 2 Rust parity target the English product that ships. The regeneration diff is reviewed and limited to reworded strings and the product name, the captured inputs `server/fixtures/*.jsonl` stay byte-identical, and no other plan rewrites the goldens.
- **D-30 (probe protocol):** The frame probe may add an optional `hello` field (server to client), sent only when the probe env var is set, and one new client message carrying frame stats. Both are inert in normal runs.

### Claude's Discretion
- The exact `rust-toolchain.toml` version, the probe's implementation details, how NVIDIA rendering is detected, the free-port selection, and the env var/config key name for the mitigation override.
- Which sanitizer to use (if one is needed) and its configuration.
- The exact Playwright flow list beyond the named flows, and the naming and normalization rules for goldens.
- How Tauri locates `node` for the dev-only sidecar (the GUI-launch PATH problem is SHELL-07, Phase 2; Phase 1 may assume a terminal launch or a configured path).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Planning
- `.planning/ROADMAP.md` §Phase 1: goal, success criteria, research flag (spike; write the pass criteria first; install `libwebkit2gtk-4.1-dev`)
- `.planning/REQUIREMENTS.md`: FORK-01..08, SHELL-01, SHELL-03, SHELL-04, SHELL-06
- `.planning/PROJECT.md`: constraints (security, licensing, network), Out of Scope list (the features removed here)
- `.planning/STATE.md`: blockers (WebKitGTK unmeasured, webkit dev package missing)

### Research
- `.planning/research/SUMMARY.md` §Phase 0 and §Phase 1, plus pitfalls 5 (WebKitGTK/NVIDIA) and 9 (PATH, identity)
- `.planning/research/STACK.md`: Tauri 2.13 pins, allowed and forbidden plugins, workspace layout (`crates/tc-*`, thin `src-tauri`), NVIDIA env order, Tauri 3/CEF contingency
- `.planning/research/PITFALLS.md`: WebKitGTK/NVIDIA, capability scoping, sanitizer pitfalls
- `.planning/research/ARCHITECTURE.md`: transport seam and shell responsibilities (context for what Phase 1 must not preclude)

### Codebase maps
- `.planning/codebase/STRUCTURE.md`, `.planning/codebase/CONVENTIONS.md`, `.planning/codebase/STACK.md`
- `.planning/codebase/CONCERNS.md`: vault/safeStorage risk (affects D-15)
- `.planning/codebase/TESTING.md`: node:test conventions for the goldens and adversarial tests

### Project docs
- `docs/ARCHITECTURE.md`: currently French; to be translated (D-18); must be read before touching server, protocol or room
- `docs/TheCompany-Project-Proposal.md`: the authoritative product spec
- `CLAUDE.md` (root) and `.claude/CLAUDE.md`: project rules (security, design boundary, i18n)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `server/normalizer.ts` plus `server/fixtures/*.jsonl` (17 real `claude -p` fixtures): the source for the golden fixtures (D-26)
- `src/lib/markdown.ts`, `src/command/Prose.tsx`, `src/command/DiffBlock.tsx`: the rendering sinks the adversarial tests target (D-20)
- `desktop/main.ts`: the existing pairing flow (reads the secret, loads `/pair`) and attach logic, which shows how D-12 should behave in Rust before it is deleted (D-15)
- `src/room/useRoomFrame.ts`, `src/state/room-frame.ts`: the room render loop where the frame probe hooks in (D-09)
- `server/config.ts`: `PORT` / `OFFICE_DIR` handling used by the spawned child (D-11, D-13)

### Established Patterns
- Server TS runs by type stripping (no enum/namespace/parameter properties; `.ts` imports); tests are node:test with no dependency; Biome lint
- i18n: `fr` is the reference `Dictionary` type today and `en` is typed against it. D-18 flips this so `en` becomes the reference
- New settings fields are optional with defaults; removed fields must not break parsing of old files

### Integration Points
- `server/security.ts` and `server/http.ts`: the pairing cookie and Host/Origin checks, which the Tauri window must satisfy unchanged
- `.github/workflows/ci.yml`: replaced by the Linux-only npm + cargo pipeline (D-24)
- `package.json` scripts: Electron scripts removed; add `fixtures:golden` and Tauri dev/build scripts

</code_context>

<specifics>
## Specific Ideas

- The dev machine is a **laptop** with hybrid graphics (RTX 5070 Laptop GPU). The gate must cover both the default and the NVIDIA-offloaded path, and the mitigations must key on NVIDIA actually being in use, not merely present.
- Daily desktop: KDE Plasma on Wayland.
- WebKitGTK dev headers (`webkit2gtk-4.1`) are not installed yet. Installing them is the first step of the spike.

</specifics>

<deferred>
## Deferred Ideas

None. The discussion stayed within the phase scope.

</deferred>

---

*Phase: 01-tauri-shell-and-graphics-gate*
*Context gathered: 2026-12-03*
