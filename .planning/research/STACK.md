# Stack Research

**Domain:** Local-first Linux desktop app: Tauri 2 shell + Rust runtime supervising coding-agent CLIs (Claude Code stream-json, ACP agents, Codex App Server), SQLite state, local inference scheduling, CDP browser
**Researched:** 2026-12-03
**Confidence:** MEDIUM-HIGH overall (versions and crate facts HIGH, verified against the crates.io registry API and official repos on 2026-12-03; Linux/WebKitGTK runtime behaviour and a few API details MEDIUM, flagged per row and in "Spikes before commit")

Scope: the Rust/Tauri half only. React 19, Vite, Zustand, CodeMirror and Lucide stay as they are and are not re-researched.

## Environment facts (this dev machine, checked 2026-12-03)

| Fact | Value | Why it matters |
|------|-------|----------------|
| OS / session | TUXEDO OS 24.04.5 (Ubuntu 24.04 base), Wayland | Reference target; WebKitGTK behaves differently on Wayland vs X11 |
| GPU | RTX 5070 Laptop, NVIDIA driver 620.70.06 | WebKitGTK + NVIDIA is the single biggest Tauri-on-Linux rendering risk (see Pitfalls below) |
| Toolchain | rustc/cargo 1.100.0 | Above every MSRV in this document (Tauri 2.13 needs 1.92, sqlx 0.9 needs 1.94) |
| `webkit2gtk-4.1` dev package | NOT installed (`pkg-config` miss) | First task of the shell phase: install Tauri's Linux prerequisites |
| Agent CLIs | `claude`, `codex` in `/mnt/ai/npm-global/bin`; `opencode` in `~/.opencode/bin`; `agy` in `~/.local/bin`; `google-chrome` in `/usr/bin` | None is in a default GUI-launch PATH. Binary discovery is a first-class feature, not a detail (see Pitfalls) |
| Installed cargo tools | cargo-deny, cargo-audit, cargo-llvm-cov, cargo-cyclonedx, just, cargo-binstall | Supply-chain and coverage gates are free to adopt; `cargo-nextest` and `cargo tauri` are not installed |

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Rust (edition 2024) | stable, `rust-version = "1.92"` | Runtime language | Floor is set by `tauri 2.13.0` (MSRV 1.92). Pin with `rust-toolchain.toml`; dev box already has 1.100 | HIGH |
| `tauri` | **2.13.0** (2026-11-28) | Desktop shell, IPC (commands + channels), bundler | Current stable 2.x. Tauri **3.0.0-alpha.6** exists (2026-11-06): do not adopt; it only matters later because 3.x makes the webview runtime pluggable (wry vs CEF), a possible escape hatch if WebKitGTK is unacceptable | HIGH |
| `tauri-build` | 2.8.0 | build.rs, app manifest so custom commands are permission-gated | Required to restrict app-defined commands via `AppManifest::commands(...)` | HIGH |
| `@tauri-apps/api` + `@tauri-apps/cli` | 2.13.0 (npm, matches crate) | Frontend IPC (`invoke`, `Channel`) and `tauri build` | Versions are aligned with the crate on npm today; keep them in lockstep | HIGH |
| `tokio` | **1.54.1** | Async runtime for everything in the runtime crate | De-facto standard; Tauri, reqwest, axum, rusqlite wrappers and the ACP SDK all work with it. Features: `rt-multi-thread, macros, process, io-util, sync, time, signal, fs, net` | HIGH |
| `tokio-util` | 0.7.20 | `CancellationToken`, `TaskTracker`, `FramedRead`/`LinesCodec` with a max line length, `compat` (tokio <-> futures IO) | Graceful shutdown pattern from tokio.rs; bounded line framing is the defence against untrusted streams that never emit a newline | HIGH |
| `process-wrap` | **11.0.0** (2026-11-24; features `tokio1`, `process-group`/`process-session`, `kill-on-drop`) | Spawn agent CLIs as their own process group/session, kill whole trees | Maintained successor of `command-group` (last release 2023). Wrappers are chainable. `ProcessSession` is its documented replacement for the old `ProcessGroup::leader()` behaviour | HIGH (crate), MEDIUM (exact wrapper choice: confirm in the supervisor spike) |
| `rustix` | 1.1.6 | `kill_process_group`, `pidfd_open`, `/proc` helpers, pipe fds | Safe wrappers, already in the dependency graph via the ACP SDK; use instead of raw `libc` unless an unsafe `pre_exec` is unavoidable | HIGH |
| `agent-client-protocol` | **5.6.1** (2026-11-25; MSRV 1.88; Apache-2.0) | ACP client for `opencode acp` and `agy acp` | The official Rust SDK (`agentclientprotocol/rust-sdk`, ~7M downloads). Stable v1 API follows semver; `v2` and all `unstable_*` features can change in minor releases, so do not enable them. Use `Client.v1()` and `agent_client_protocol::v1::schema` types, never `agent-client-protocol-schema` directly (it is pinned with `=`) | HIGH (exists, current), MEDIUM (API ergonomics for our supervisor, see below) |
| `rusqlite` | **0.43.0** (feature `bundled`) | SQLite access | Synchronous, thin, predictable transactions. Bundled SQLite avoids distro version drift between .deb and .rpm targets | HIGH |
| `tokio-rusqlite` | 0.10.0 | One dedicated thread per connection, async handle | Exactly the single-writer actor we want for atomic claims; depends on `rusqlite ^0.43` | HIGH |
| `rusqlite_migration` | 2.9.0 | Embedded, ordered, `user_version`-based migrations | Small, no macros, no offline metadata, works with `include_dir` | HIGH |
| `keyring-core` + `zbus-secret-service-keyring-store` | 1.1.0 + 1.0.1 (feature `rt-tokio-crypto-rust`) | OS credential store (Secret Service: GNOME Keyring / KWallet) | `keyring` 4.x split into `keyring-core` plus per-platform store crates; the maintained Linux Secret Service store is the zbus one (pure Rust, tokio runtime feature, no libdbus) | MEDIUM (the new split API is young; confirm `Entry` calls inside `spawn_blocking`) |
| `reqwest` | 0.13.5 | HTTP client for llama.cpp router, OpenAI-compatible endpoints, health checks | Standard client; streaming bodies via the `stream` feature | HIGH |
| `axum` | 0.8.9 (features `ws`, `http1`, `tokio`, `json`) | Loopback-only servers: inference gateway, CDP proxy, optional MCP HTTP | Tower-based, hyper 1.x underneath; same stack the ACP SDK's HTTP crate uses | HIGH |
| `hyper` | 1.13.0 (transitive) | HTTP engine | Do not depend directly unless the gateway needs raw upgrade control | HIGH |
| `rmcp` | **3.12.1** (2026-12-02; `modelcontextprotocol/rust-sdk`) | Card-scoped MCP server for agents (publish diffs, artifacts, comments to a card) | Official MCP Rust SDK, very active. Features: `server`, `macros`, `transport-io`; add `transport-streamable-http-server` only for the HTTP fallback | MEDIUM-HIGH |
| `jiff` | **1.1.0** (2026-12-02) | Time zones, DST-correct working hours | Reads the system tz database on Linux, so tz rule updates arrive via the OS `tzdata` package. `chrono-tz` embeds a database frozen at build time and has had no release since 2025-07-11 | HIGH |
| `croner` | 5.0.1 (`default-features = false`, features `std`, `jiff`) | Cron expression evaluation | Supports `jiff::ZonedDateTime` directly, documented DST gap/overlap behaviour, `L`/`#`/`W` extensions. No `chrono` dependency | MEDIUM-HIGH (jiff feature documented in README; verify in first scheduler test) |

### Database

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| SQLite (bundled via rusqlite) | bundled by `rusqlite 0.43.0` | All durable company state (offices, cards, claims, leases, checkpoints) | One file, one process. Source of truth stays here; Sage is memory only | HIGH |
| Schema conventions | n/a | Integrity enforced by the database, not only by code | `STRICT` tables, `PRAGMA journal_mode=WAL`, `foreign_keys=ON`, `synchronous=NORMAL`, `busy_timeout`. Store times as UTC epoch milliseconds plus the IANA zone name where a zone matters. IDs: UUIDv7 (`uuid` 1.29.3, feature `v7`) | HIGH |
| Atomic claim | n/a | "No double claims, WIP limit = headcount, one active job per worker" | (1) All writes go through ONE writer connection (`tokio-rusqlite` actor). (2) Each claim is a `TransactionBehavior::Immediate` transaction that re-checks eligibility, office WIP count and worker activity, then updates. (3) Back it with partial unique indexes, for example `CREATE UNIQUE INDEX one_active_job_per_worker ON jobs(worker_id) WHERE state IN ('reserved','running')` and one active claim per card, so a logic bug cannot produce a double claim. Readers use separate read-only WAL connections | HIGH (pattern), MEDIUM (index design finalised in the schema phase) |

### Infrastructure

| Technology | Version | Purpose | Why | Confidence |
|------------|---------|---------|-----|------------|
| `tauri-bundler` via `cargo tauri build` | 2.13.0 | `.deb` and `.rpm` (no AppImage/Flatpak, per PROJECT.md) | `bundle.linux.deb` and `bundle.linux.rpm` support `depends`, `files`, `desktopTemplate`, install/remove scripts, GPG signing for rpm (`TAURI_SIGNING_RPM_KEY`). Tauri sets the WebKitGTK dependency automatically (`libwebkit2gtk-4.1-0`, `libgtk-3-0` for deb) | HIGH (docs), MEDIUM (rpm built on a Debian-family host: test install in a Fedora container before promising it) |
| System `git` | >= 2.38 (Ubuntu 24.04 ships 2.43) | Worktrees, status, diff | See Git decision below. Declare `Recommends: git` in packaging | HIGH |
| `tzdata` | OS package | tz rules for `jiff` | Add as a package dependency so working-hours maths follows OS updates | HIGH |
| Chrome/Chromium | user-installed (`google-chrome` at `/usr/bin` here) | Built-in browser | Never bundle (licence and size); discover and allow override (`OFFICE_CHROME` equivalent) | HIGH |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `serde` 1 / `serde_json` 1.0.154 (feature `raw_value`) | current | All wire formats | Never `deny_unknown_fields` on provider events. Keep the original line as `RawValue` next to the parsed form so new CLI fields survive and fixtures can be replayed byte-exact |
| `schemars` 1.2.3 | current | JSON Schema for MCP tool inputs (needed by `rmcp` macros) | Only for the card MCP tools |
| `ts-rs` 12.0.1 | 2026-01-31 | Generate TypeScript types for the Rust wire protocol (`#[ts(export)]`) into `src/generated/` | Replaces hand-maintained `shared/protocol.ts` for new types; CI fails on a dirty diff. Do NOT use `tauri-specta`: on GitHub it is still `2.0.0-rc.29` for Tauri 2 (the `1.0.2` on crates.io targets Tauri 1) |
| `typify` 0.10.2 | current | Optional: generate Rust types from the JSON Schema that `codex app-server generate-json-schema` emits | Only if hand-written serde structs for the Codex subset prove too costly; default is hand-written subset plus the schema as a test oracle |
| `tokio-tungstenite` 0.30.0 | 2026-07-11 | WebSocket client to Chrome's DevTools endpoint when not using the pipe | Fallback transport for the CDP client |
| `tower-http` 0.7.1 / `tower` 0.5.3 / `http-body-util` 0.1.5 | current | Body size limits, header validation, stream-wrapping in the gateway | Gateway and loopback servers |
| `uuid` 1.29.3 | current | IDs (v7) | Cards, jobs, leases |
| `thiserror` 2.0.21 / `anyhow` 1.0.105 | current | Errors | `thiserror` in libraries, `anyhow` only at binary edges |
| `tracing` 0.1.44, `tracing-subscriber` 0.3.23, `tracing-appender` 0.2.5 | current | Structured logs with a redaction layer | Runtime and Tauri shell; never log prompts, env or secrets |
| `dirs` 7.0.0 | 2026-09-05 | XDG data/config/runtime dirs inside the Tauri-free runtime crate | Data dir, socket dir (`XDG_RUNTIME_DIR`) |
| `which` 8.0.6 | current | Resolve agent CLIs against a caller-supplied search path | Connection checks; see PATH discovery |
| `zeroize` 1.9.2 (+ `secrecy` 0.10.3) | current | Wipe secrets in memory | Credential handling in the keyring wrapper |
| `tauri-plugin-single-instance` | 2.5.5 | Exactly one app instance | Mandatory: one process owns the SQLite writer and child processes |
| `tauri-plugin-dialog` | 2.9.0 | Folder picker for workspace roots | Scope to directory selection only |
| `tauri-plugin-notification` | 2.8.1 | Notify the boss (reservation waiting, permission prompt) | Needs D-Bus notification daemon, present on GNOME/KDE |
| `tauri-plugin-window-state` | 2.5.1 | Remember window geometry | Optional polish |
| `tauri-plugin-opener` | 2.7.3 | Open URLs in the default browser | Only with an explicit URL scope; otherwise implement as one narrow Rust command |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| `cargo-nextest` 0.9.152 | Test runner (parallel, per-test process isolation, retries, JUnit) | Per-test processes matter for tests that spawn process groups and signals |
| `insta` 1.49.0 | Snapshot the normalised event stream produced from each fixture | Review snapshots in PRs; replaces hand-written expected arrays |
| `proptest` 1.12.0 | Property tests for claim/WIP/lease state machines | Model: N workers racing for M cards; invariant "no double claim, WIP <= headcount" |
| `tempfile` 3.27.0, `rstest` 0.29.1 | Fixtures, parameterised contract tests | n/a |
| `cargo-deny` + `cargo-audit` (installed) | Licence allow-list (MIT-compatible only), advisories | Wire into CI now; the SDK crates are Apache-2.0, which is compatible with an MIT app |
| `cargo-llvm-cov` (installed) | Coverage of the runtime crate | Runtime crate has no Tauri dependency, so coverage works headless |
| `cargo-cyclonedx` (installed) | SBOM for the public release | Supports the NOTICE/licence work in PROJECT.md |

## Decisions by research area

### 1. Tauri 2 shell on Linux

- **IPC shape:** commands for requests; one `tauri::ipc::Channel<…>` per subscribed window for streamed session events. Channels are ordered (the frontend re-sequences by message index), cheap to clone, and can be stored in app state and used outside the originating command. Events (`emit`) are documented as not built for low latency or throughput and carry JSON strings only: do not use them for session streams. HIGH (official docs, verified).
- **Backpressure:** coalesce token deltas in the runtime (flush every ~30-50 ms) before `Channel::send`; one IPC message per token will flood WebKitGTK's JS bridge. MEDIUM (engineering judgement, measure in the shell spike).
- **Screencast frames:** send JPEG bytes through a `Channel<InvokeResponseBody>` with `InvokeResponseBody::Raw`; the frontend receives an `ArrayBuffer`. A `Channel<Vec<u8>>` serialises to a JSON number array, so do not use that. Cap at ~5-10 fps and draw to a canvas/`<img>` via `Blob`. Do not rely on the old `multipart/x-mixed-replace` approach (custom URI schemes on WebKitGTK are poor at streaming). HIGH (Raw behaviour documented), MEDIUM (fps ceiling).
- **Capabilities:** one capability file for the main window label only; no `remote.urls` (the webview loads only bundled assets). List every app command in `tauri_build::AppManifest::commands(...)`, otherwise registered commands are callable from every window and webview. The docs warn that on Linux Tauri cannot distinguish an embedded `<iframe>` from the window, so never rely on iframe origin for authorisation. HIGH (official docs).
- **Command surface:** narrow, typed, intent-level commands only (`start_session`, `answer_permission`, `claim_card`). Never expose a generic spawn, shell, or filesystem command. Do NOT install `tauri-plugin-shell` (2.6.0) or `tauri-plugin-fs`; the runtime owns subprocesses and path checks (`paths.rs` equivalent, realpath).
- **Untrusted content:** agent markdown/HTML renders in the main webview today (`marked`). A single XSS there reaches every permitted command. Required: strict CSP in `tauri.conf.json` (`default-src 'self'; img-src 'self' blob: data:; connect-src ipc: http://ipc.localhost`), HTML sanitisation of rendered Markdown, and artifact/HTML previews in a separate unprivileged webview with no capability at all. Evaluate Tauri's `isolation` pattern (feature exists in 2.13.0) in the shell spike. MEDIUM.
- **Single instance + data dir lock:** `tauri-plugin-single-instance` plus an `flock` on the data dir; the second launch focuses the first window.
- **Packaging:** `bundle.targets = ["deb","rpm"]`. Build on the oldest supported distro image (glibc floor). Runtime floor should be WebKitGTK >= 2.46 (Skia replaced Cairo for 2D with GPU rendering on by default, offscreen canvas enabled; Cairo-era 2.44 and older make a 15 fps canvas room much slower). Verify with `apt policy libwebkit2gtk-4.1-0` on each supported target. MEDIUM.
- **Environment:** GUI-launched apps do not inherit shell-dotfile PATH. Tauri's own docs point to `fix-path-env-rs`, which is a git-only crate (not on crates.io); implement discovery in the runtime instead (see below).

### 2. WebKitGTK constraints for the canvas pixel-art room

- Skia + GPU canvas is the default from WebKitGTK 2.46; `image-rendering: pixelated` and `OffscreenCanvas` are available. The room's ~15 fps budget is comfortable on that engine. MEDIUM-HIGH.
- **NVIDIA/Blackwell risk (this machine):** Tauri's own Linux graphics page documents blank windows, DMABUF framebuffer errors and Wayland "Error 71" crashes on NVIDIA. Ordered mitigations from the docs: `__NV_DISABLE_EXPLICIT_SYNC=1` (keeps acceleration), then `WEBKIT_DISABLE_DMABUF_RENDERER=1` (costs speed), then `WEBKIT_DISABLE_COMPOSITING_MODE=1` (last resort). A WebKit bug report from an RTX 5070 user says the DMABUF workaround renders but breaks CSS `backdrop-filter: blur()`. Do not ship an unconditional override; ship detection plus documented env toggles, and benchmark the room with and without. HIGH (docs), MEDIUM (applicability to driver 620.70).
- Setting env vars at start requires `unsafe { std::env::set_var(...) }` (Rust 2024) before any thread is spawned: do it first thing in `main()`.
- **Visibility:** do not trust `visibilitychange` alone for "pause when hidden" on Wayland (Tauri issue 9524: does not fire on focus loss; minimize behaviour varies by compositor). Pause the room from Tauri window events (minimize, focus, occlusion) as well as `visibilitychange`. LOW-MEDIUM; verify on this machine.

### 3. Subprocess supervision (tokio, process groups, killing trees, PTY vs pipes)

- **Pipes, not PTY, for every provider in scope.** `claude -p --input-format stream-json --output-format stream-json`, `opencode acp`, `agy acp` (ACP over stdin/stdout, newline-delimited JSON-RPC) and `codex app-server` (default stdio, JSONL) are all structured-stdio protocols. Do not add `portable-pty` (0.9.0, last release 2025-02) now; add it only if a human-facing terminal pane is ever scoped.
- **Spawn ourselves, even for ACP.** The SDK's `AcpAgent` helper (feature `process`) already uses `process_group(0)` and SIGTERM-then-SIGKILL on the group, but it does `envs(...)` WITHOUT `env_clear()` (verified in its source), so it would leak the parent environment and bypass the allow-list required by PROJECT.md. Use `process-wrap` + `Command::env_clear()` + the explicit allow-list, then hand the child's stdin/stdout to the SDK as a `ByteStreams` transport (via `tokio_util::compat`). The SDK itself is runtime-agnostic (`async-io`/`async-process` behind its `process` feature); we do not enable that feature. MEDIUM-HIGH (source-verified; confirm `ByteStreams` wiring in the first ACP test).
- **Kill escalation:** cooperative cancel first (provider-level: Claude control request / ACP `session/cancel` / Codex `turn/interrupt`), then SIGTERM to the group, 2-5 s grace, then SIGKILL to the group (`rustix::process::kill_process_group`). Always `wait()` to reap. Agents are often wrapper scripts (`npx`, node shims), which is why signalling the group, not the pid, matters.
- **Do not use `PR_SET_PDEATHSIG`.** Linux ties it to the *thread* that created the child, and tokio parks and reaps worker/blocking threads, which kills healthy children (documented HyperQueue and recall.ai incidents). Instead: record `(pid, pgid, /proc starttime, session_id)` in SQLite at spawn, and on app start reconcile orphans (check starttime to avoid PID reuse, then kill the group). HIGH.
- **Bounded input:** frame provider stdout with `FramedRead<_, LinesCodec::new_with_max_length(N)>` (N around 8-16 MiB) so a hostile or buggy stream cannot grow memory without limit; drain stderr into a ring buffer (ACP SDK also truncates long stderr lines).
- **Allow-listed child environment:** build from `PATH` (resolved), `HOME`, `USER`, `LANG`, `TERM`, `XDG_*`, `TMPDIR`, plus per-provider homes (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `OPENCODE_*`). Also forward `DBUS_SESSION_BUS_ADDRESS` and `XDG_RUNTIME_DIR` when present: CLIs that keep their sign-in in the Secret Service need them or appear signed out. Refuse `ANTHROPIC_*`/API-key variables as upstream does. MEDIUM (verify per CLI in the connection-check phase).
- **PATH discovery:** probe, in order: user override per connection, the login-shell PATH (`$SHELL -lc 'printf %s "$PATH"'` with a short timeout, cached), well-known dirs (`~/.local/bin`, `~/.opencode/bin`, `~/.cargo/bin`, `npm config get prefix`/bin), then `which`. On this machine none of the four CLIs is in a default desktop PATH.

### 4. Provider protocol layers

| Provider | Transport | Rust approach | Confidence |
|----------|-----------|---------------|------------|
| Claude Code | stream-json NDJSON on pipes, `--permission-prompt-tool stdio` control requests | Hand-written serde types driven by the 17 real fixtures in `server/fixtures/*.jsonl`; port `server/normalizer.ts` logic. No third-party SDK: `claude-agent-sdk` on crates.io (0.1.1, 2025-09) points at an `anthropics/...` repo that returns 404, and `anthropic-agent-sdk` is a community wrapper | HIGH |
| OpenCode | `opencode acp`, ACP v1 over stdio; `session/load`, permissions (allow once / always / reject), cancellation, token usage, `provider/model` selection, stdio+HTTP MCP servers per session; one prompt at a time per session; exits when stdin closes | `agent-client-protocol` 5.6.x, `Client.v1()`, own transport | HIGH (docs) |
| Antigravity | `agy acp`, JSON-RPC over stdio, reuses cached sign-in (`agy acp --login`) | Same ACP client. The public ACP page does not state the protocol version or capability list: probe via `initialize` response, show it in the connection check | MEDIUM |
| Codex | `codex app-server`: JSON-RPC 2.0 with the `"jsonrpc":"2.0"` field OMITTED, JSONL over stdio, `initialize` then `initialized`, `thread/*`, `turn/start|steer|interrupt`, server-initiated approval requests; schema is version-specific (`codex app-server generate-json-schema --out`); `capabilities.experimentalApi` gates unstable methods | A small in-house JSON-RPC peer (request-id correlation, notifications, server-initiated requests, ~300 lines). The ACP SDK's JSON-RPC layer is not a fit because of the missing header and different method set. Record the Codex version and generated schema per fixture; do not depend on `codex-app-server-protocol` from crates.io (0.63.0, Dec 2025, from a third-party fork; the real one lives in `openai/codex`) | MEDIUM-HIGH |

**ACP SDK caveat (important for planning):** release cadence is fast (5.3.0 on 2026-11-14 to 5.6.1 on 2026-11-25), the crate depends on an exactly pinned schema crate, and the v2 protocol is in Preview. Pin `agent-client-protocol = "~5.6"`, commit `Cargo.lock`, keep every SDK type behind our own `AcpSession` wrapper so a future 6.x or a hand-rolled fallback (NDJSON JSON-RPC is small) is a one-module change. MEDIUM.

### 5. SQLite: rusqlite, not sqlx

| Criterion | rusqlite 0.43 + tokio-rusqlite 0.10 | sqlx 0.9.1 |
|-----------|-------------------------------------|------------|
| Transaction control | Explicit `Immediate` behaviour, one writer thread | Pool of connections; default deferred transactions that read-then-write can fail with `SQLITE_BUSY`/`BUSY_SNAPSHOT` (sqlx issue 853; fix is `begin_with("BEGIN IMMEDIATE")`) |
| Build friction | None | Compile-time macros need a live DB or committed `.sqlx` metadata; MSRV 1.94 |
| Fit | Single process, local file, modest write rate | Designed for networked pools; no benefit here |
| Linking | Can use the same bundled SQLite as anything else | `libsqlite3-sys` `links = "sqlite3"` forbids mixing with rusqlite, so the choice must be made once |

Decision: rusqlite. Use `tokio-rusqlite` for the writer and a small read-connection pool. Backups through rusqlite's `backup` feature for restart-safe snapshots. HIGH.

### 6. Credentials on Linux

- Use `keyring-core` 1.1.0 with `zbus-secret-service-keyring-store` 1.0.1, features `rt-tokio-crypto-rust`. At startup `keyring_core::set_default_store(...)`. The store requires a running Secret Service (GNOME Keyring or KWallet); KWallet stores UTF-8 only, so base64 binary secrets. Run entry calls inside `tokio::task::spawn_blocking` (synchronous API over an async store). MEDIUM.
- Alternative if the split API proves awkward: `oo7` 0.7.3 (pure Rust, async-native, file-backend support for sandboxes).
- **No Secret Service present (headless, minimal WM):** surface a blocking "credential store unavailable" state with a next action. Never fall back to SQLite or a plaintext file (PROJECT.md constraint). A passphrase-encrypted file is a possible later opt-in, not v1.
- Provider tokens normally stay in the provider's own store; this crate holds only app-level secrets (scoped keys handed to sessions, memory endpoint tokens).

### 7. Git worktrees: shell out to `git`

- Use the user's `git` through `tokio::process` (argument vectors, never a shell string) for `worktree add/remove/list/prune`, `status --porcelain=v2 -z`, `diff`, `rev-parse`. It honours the user's config, includes, LFS, hooks and credential helpers, and matches what the agents themselves will see.
- `git2` 0.21.0: C dependency (libgit2 1.9.x), `Worktree` is `!Send`/`!Sync`, and libgit2 does not run hooks or fully mirror CLI semantics. Not worth it for creation/removal.
- `gix` 0.91.0: strong for read paths (status, tree diff, blob diff) but its own status page does not clearly mark `git worktree add` as done and lists `merge`, `rebase`, `stash` as incomplete. Optional later for fast read-only status; not v1.
- **Hardening (untrusted repos):** run git with `-c core.fsmonitor=false -c core.hooksPath=/dev/null` for runtime-initiated read operations, `GIT_TERMINAL_PROMPT=0`, a cleaned environment, and always with `-C <realpath-checked dir>`. Folder-trust (upstream `trust.ts`) still gates repos whose config runs code. HIGH (pattern), MEDIUM (exact flag set; verify against `git worktree add` hooks such as `post-checkout`).

### 8. CDP client and screencast: small in-house client, not chromiumoxide

- Upstream already drives Chrome with its own minimal CDP client (`chrome.cdp.send`, `Target.attachToTarget` flat sessions, `Fetch.*`, `Page.startScreencast`): `server/browser.ts` is ~1,070 lines and is a direct porting template.
- `chromiumoxide` 0.9.1 (2026-02-25; repo last pushed 2026-04-03; tokio only; can send custom commands) is capable, but: ~10 months since the last release in a domain where Chrome ships every ~4 weeks (typed protocol drift can break event deserialisation), its typed API is the wrong shape for a pass-through filtering proxy for Playwright MCP, and its launcher parses the debugging port from English-language Chrome output. Keep it as a fallback only.
- Build: `serde_json::Value`/`RawValue` CDP messages, a request-id correlation map, flat-session routing, and a method allow-list on the proxy path. About 500-800 lines, fully fixture-testable.
- **Transport preference:** launch Chrome with `--remote-debugging-pipe` (NUL-delimited JSON over fds 3 and 4) so no unauthenticated debug port ever exists; expose a token-guarded, loopback-only WebSocket (axum `ws`) *to the agent's Playwright MCP* and filter there. Fallback: `--remote-debugging-port=0` plus reading the `DevToolsActivePort` file in the profile dir (as upstream does), connecting with `tokio-tungstenite`. The pipe route needs an `unsafe` `pre_exec` `dup2` and is the main item for the browser spike. MEDIUM.
- Screencast: `Page.startScreencast` (JPEG, `everyNthFrame`), ack every `Page.screencastFrame`, forward raw bytes over a Tauri raw Channel.
- Decision to surface: upstream launches `@playwright/mcp` through `npx`. That needs Node on the user's machine and a network fetch, which conflicts with "no Node runtime in the package" and "no outbound network". Either require a user-installed Playwright MCP (Node already required by the npm-installed agent CLIs here) or expose browser tools through our own MCP server later. Defer, but record it as a roadmap decision.

### 9. HTTP client, inference gateway and llama.cpp router

- `reqwest` 0.13.5 with `default-features = false, features = ["json","stream","rustls"]`; call `.no_proxy()` on every client that targets loopback (the default `system-proxy` feature would route loopback calls through `HTTP_PROXY`). The `rustls` feature uses aws-lc-rs, which needs a C toolchain at build time (cmake may be needed); fallback `rustls-no-provider` plus `ring`. MEDIUM.
- **llama.cpp router (verified in the upstream server README):** router mode when `llama-server` starts without a model; `--models-max N` (default 4; set 1), `--models-memory-margin`, `--models-autoload/--no-models-autoload` (default on, also `?autoload=true|false` per request); requests route by the `model` field in the JSON body (POST) or `model` query param (GET); `GET /models` returns `status.value` (`loaded`, `loading`, `unloaded`, `sleeping`; `failed` flag and `exit_code` after a failed load), `POST /models/load` and `POST /models/unload` with `{"model": ...}`, `GET /models/sse` streams `model_status` events, `GET /health` is 503 while loading, `GET /slots` and `-np/--parallel` for concurrency. A model that is serving requests is not unloaded by memory-pressure eviction. HIGH.
- **Gateway design (axum + reqwest):** Because autoload is on by default, any client pointing straight at the router can trigger a model switch and defeat admission control. Start the router with `--no-models-autoload`, give agents ONLY the gateway URL (OpenCode provider `baseURL` = gateway), and let the gateway call `POST /models/load` explicitly after the previous model drains and `GET /models`/SSE confirms readiness. Admission = `tokio::sync::Semaphore` per host (concurrency) plus a per-host "resident model" state machine (idle, draining, switching, ready). Hold the permit as an owned guard inside the response body stream wrapper so the lease is released when generation ends OR when the client disconnects/cancels (dropping the connection also stops generation on the server side; verify in the GPU spike). Persist lease rows in SQLite and reconcile them on start. Stream SSE through unmodified (`Body::from_stream`); do not parse it. Bind `127.0.0.1` only, bearer token per session, Host header check. HIGH (router API), MEDIUM (drain/cancel semantics on the real RTX 5070).
- No `eventsource-stream` or `reqwest-eventsource` (last releases 2022 and 2024) unless we must parse SSE; for passthrough they are unnecessary.

### 10. Scheduling and time zones

- `jiff` 1.1.0 for all time-zone arithmetic (explicit handling of DST gaps and folds; system tzdb). `croner` 5.0.1 with the `jiff` feature for cron expressions on triggers. Working hours (company schedule + office overrides) are rules over `jiff::civil` times in an IANA zone, evaluated with `Zoned` arithmetic, not cron.
- Do NOT use `tokio-cron-scheduler` (0.15.1, last release 2025-10-28): it brings its own job store and lifecycle that duplicate SQLite as the source of truth. Do NOT use `cron` 0.17.0 (chrono-only, no `L`/`#`) or `chrono-tz` 0.10.4 (embedded tz data frozen at 2025-07).
- Implementation: a single scheduler task computes next-fire from SQLite state and wakes on a coarse tick (e.g. every 15-30 s), comparing **wall-clock** time; do not `sleep_until` the exact instant. Tokio timers use a monotonic clock that does not advance while the laptop is suspended, so a long sleep can fire late after resume. On wake, recompute and apply a missed-run policy (skip or run-once) per trigger. HIGH (tokio semantics), MEDIUM (suspend behaviour to be confirmed on the TUXEDO laptop).
- Test with `tokio::time::pause()` and an injectable clock trait.

### 11. Card-scoped agent interface (MCP)

- Use `rmcp` 3.12.1 (official Rust MCP SDK). Preferred shape: ship NO extra binary; the app binary re-executes itself in `--mcp-shim` mode as a stdio MCP server that forwards to the runtime over a `0600` Unix socket in `$XDG_RUNTIME_DIR`, authenticated by a per-session token passed in the child env. Stdio MCP is the lowest common denominator across Claude `--mcp-config`, ACP `session/new` `mcpServers`, and Codex config, and creates no TCP listener at all.
- Fallback: `rmcp` Streamable HTTP server on axum, loopback only, per-session bearer token, strict `Host`/`Origin` checks (DNS-rebinding defence; `rmcp` docs I could fetch do not describe host validation, so enforce it in an axum layer).
- Tools stay narrow: `publish_diff`, `attach_artifact`, `add_comment`, `report_handoff` bound to the caller's card id; the server derives the card from the token, never from tool arguments. MEDIUM (shape chosen by analysis; confirm each provider accepts stdio MCP in the provider spikes).

### 12. Testing the runtime without Tauri

- **Workspace layout:** `crates/tc-protocol` (wire types, `ts-rs`), `crates/tc-store` (SQLite), `crates/tc-runtime` (supervisor, adapters, scheduler, gateway), `crates/tc-fake-agent` (test-only binary), and `src-tauri` as a thin shell that only maps commands/channels to the runtime. `tc-runtime` must not depend on `tauri`. This directly satisfies "runtime runs independently of the Tauri UI in tests".
- **Fixture-driven adapter contract tests:** a generic suite `adapter_contract::<A: Adapter>(fixture_set)` that checks the common event set (session started, text delta, tool call, permission requested, turn completed, cancelled, failed) for each adapter. `tc-fake-agent` replays a recorded JSONL script over REAL pipes, so spawn, process-group kill, stderr capture, and line-limit code run for real. Normalised output is snapshotted with `insta`. Reuse `server/fixtures/*.jsonl` verbatim for Claude; record equivalent transcripts (with the CLI version in the header) for ACP agents and Codex.
- **ACP without a real agent:** the SDK offers an in-process `Channel` transport and role types (`Agent.v1()`), so a test agent can be written in-process; the SDK's own `agent-client-protocol-test` utilities are not published on crates.io (lookup failed), so do not plan on them.
- **HTTP/inference:** write the fake llama.cpp router as a small `axum` app implementing `/models`, `/models/load|unload`, `/models/sse`, `/health`, and a slow streaming `/v1/chat/completions`. Prefer it over `wiremock` 0.6.5 (last release 2025-08; weak at long-lived streams). Test admission, drain, model switch, client-disconnect lease release, and restart reconciliation against it.
- **Concurrency:** `proptest` plus many-task races against the real SQLite writer for the claim invariants; `tokio::time::pause()` for scheduler, grace-period and lease-expiry tests.
- **Live tests:** real CLIs are `#[ignore]` and gated by `TC_LIVE=1`, one manual signed-in run per provider, as PROJECT.md requires.
- Run everything with `cargo nextest run`; gate CI with `cargo deny check`, `cargo audit`, `cargo clippy -D warnings`.

## Installation

```bash
# Linux prerequisites for Tauri 2 (Debian/Ubuntu names; webkit2gtk-4.1 dev is currently missing on the dev box)
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev \
  libssl-dev libayatana-appindicator3-dev librsvg2-dev pkg-config

# Tooling
cargo install tauri-cli --version "^2.13" --locked     # or: npm i -D @tauri-apps/cli@2.13.0
cargo install cargo-nextest --locked                   # 0.9.152 at time of research

# Core (src-tauri/Cargo.toml and workspace crates)
cargo add tauri@2.13.0 tauri-plugin-single-instance@2.5 tauri-plugin-dialog@2.9 tauri-plugin-notification@2.8
cargo add tokio@1.54 --features rt-multi-thread,macros,process,io-util,sync,time,signal,fs,net
cargo add tokio-util@0.7 --features codec,compat,rt
cargo add process-wrap@11 --features tokio1,kill-on-drop,process-session
cargo add rustix@1 --features process,fs,pipe
cargo add agent-client-protocol@~5.6           # stable v1 only; no unstable_* features, no `process` feature
cargo add rmcp@3.12 --features server,macros,transport-io
cargo add rusqlite@0.43 --features bundled,backup,serde_json
cargo add tokio-rusqlite@0.10 rusqlite_migration@2.9
cargo add keyring-core@1.1 zbus-secret-service-keyring-store@1.0 --features zbus-secret-service-keyring-store/rt-tokio-crypto-rust
cargo add reqwest@0.13 --no-default-features --features json,stream,rustls
cargo add axum@0.8 --features ws
cargo add jiff@1 croner@5 --no-default-features --features std,jiff   # apply features per crate when editing Cargo.toml
cargo add serde serde_json --features serde/derive,serde_json/raw_value
cargo add uuid@1 --features v7
cargo add thiserror@2 anyhow@1 tracing@0.1 tracing-subscriber@0.3 tracing-appender@0.2 dirs@7 which@8 zeroize@1
cargo add ts-rs@12 schemars@1

# Dev dependencies
cargo add --dev insta@1 proptest@1 tempfile@3 rstest@0.29

# Frontend
npm i @tauri-apps/api@2.13.0
```

(The `cargo add` lines document intent; set features per crate in the manifests. Nothing was built during research.)

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| `rusqlite` + `tokio-rusqlite` | `sqlx` 0.9.1 | If the project ever needs Postgres or compile-time-checked queries across backends. Not the case for a single-operator local app |
| Official `agent-client-protocol` SDK behind our own wrapper | Hand-rolled ACP JSON-RPC over NDJSON | If SDK churn (5.x cadence, exact schema pin) starts costing time, or an agent deviates from the schema; keep the wrapper boundary so the swap is local |
| Own minimal CDP client | `chromiumoxide` 0.9.1 | If we only need high-level automation of a launched Chrome, not a pass-through proxy, and its maintenance resumes |
| Shell out to `git` | `gix` 0.91.0 for read paths | Later optimisation for fast status/diff polling across many worktrees |
| `jiff` + `croner` | `chrono` + `chrono-tz` + `cron` | Only if another dependency forces chrono; accept stale embedded tz data |
| `keyring-core` + zbus store | `oo7` 0.7.3 | If the keyring split API causes friction or file-backed secrets are wanted |
| In-process stdio MCP shim over Unix socket | `rmcp` Streamable HTTP on loopback | If a provider cannot launch stdio MCP servers or per-session sockets prove awkward |
| `ts-rs` generated types | `specta` + `tauri-specta` | When `tauri-specta` reaches a stable 2.0 (it is `2.0.0-rc.29` now) |
| Tauri 2.13 (WebKitGTK) | Tauri 3 alpha with CEF runtime | Only if WebKitGTK rendering on NVIDIA is proven unacceptable; adds a ~200 MB Chromium runtime to the package. Alpha today (3.0.0-alpha.6), do not plan on it |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `tauri-plugin-shell` (2.6.0), `tauri-plugin-fs` | Hands the webview spawn/file capabilities that the runtime must own; widens the blast radius of any XSS | Narrow runtime-owned commands |
| Tauri events (`emit`) for session streams | Documented as not designed for low latency/high throughput; JSON-string payloads; no capability control | `Channel<T>` (ordered) and raw `Channel<InvokeResponseBody>` for bytes |
| `AcpAgent` / SDK `process` feature for spawning | Does not `env_clear()`; inherits full parent environment | `process-wrap` spawn with allow-listed env, then `ByteStreams` |
| `PR_SET_PDEATHSIG` | Fires on spawning *thread* exit; tokio reaps threads, killing healthy agents | SQLite-recorded pgids plus boot-time orphan reconciliation |
| `command-group` 5.0.1 | Unmaintained since 2023 | `process-wrap` 11 |
| `portable-pty` | No provider needs a TTY; adds complexity and escape-sequence handling | Pipes |
| `tokio-cron-scheduler` | Own persistence/lifecycle conflicts with SQLite as source of truth; last release Oct 2025 | `croner` + own scheduler loop |
| `chrono-tz` for working hours | Embedded tz database frozen (last release 2025-07-11) | `jiff` with system tzdb |
| `tauri-specta` | Still a release candidate for Tauri 2 | `ts-rs` |
| `claude-agent-sdk` / `anthropic-agent-sdk` / `codex-app-server-protocol` / `opencode-sdk` crates | Unofficial, stale, or tied to a fork; wrap fast-moving CLIs | Fixture-driven in-house adapters |
| `git2` for worktree management | `!Send` handles, C dependency, diverges from CLI behaviour (hooks, config) | System `git` |
| Chrome `--remote-debugging-port` exposed to agents directly | Unauthenticated local port, any local process can drive the browser | Pipe transport plus filtering, token-guarded proxy |
| Unconditional `WEBKIT_DISABLE_DMABUF_RENDERER=1` | Costs rendering speed and breaks `backdrop-filter` on at least one RTX 5070 report | Detect and apply the ordered mitigations only when needed |
| AppImage / Flatpak | Agents need host CLIs, git, filesystem (PROJECT.md) | `.deb` and `.rpm` |
| Tauri 3.0 alpha | Pre-release API churn | Tauri 2.13.x |

## Stack Patterns by Variant

**If the Secret Service is unavailable (headless, minimal desktop):**
- Show a blocking connection-check error with the next action
- Because credentials must never land in SQLite, checkpoints or the Archive

**If WebKitGTK < 2.46 on a target distro:**
- Raise the documented minimum distro version rather than tuning the room
- Because the Cairo-era renderer makes the canvas room slower; Skia is the supported path

**If a provider cannot launch stdio MCP servers:**
- Use the loopback Streamable HTTP MCP server with a per-session bearer token
- Because stdio-over-socket then has no consumer

**If an agent stream stalls or floods:**
- Line-length cap, per-session bounded channel with drop-oldest for presentation events only (never for permission requests or terminal events), and a watchdog timeout
- Because the output is untrusted and the UI thread is the scarce resource

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `tauri 2.13.0` | `tauri-build 2.8.0`, `@tauri-apps/api 2.13.0`, `wry 0.58.x`, `tao 0.38.x` | Keep crate and npm majors/minors aligned; `tauri-runtime-wry 2.13.0` released with it |
| `tauri 2.13.0` | rustc >= 1.92 | Higher than the ACP SDK (1.88) and `rmcp` (1.88) floors |
| `tokio-rusqlite 0.10.0` | `rusqlite ^0.43` | Do not let another crate pull a second `rusqlite` or `libsqlite3-sys` (`links` conflict) |
| `rusqlite_migration 2.9.0` | `rusqlite ^0.43.0` | Same |
| `agent-client-protocol 5.6.x` | `agent-client-protocol-schema =1.22.0` (exact pin, transitive) | Import schema types only via `v1::schema` |
| `axum 0.8.9` | `hyper ^1.1`, `tower 0.5`, `tokio ^1.44` | `agent-client-protocol-http` would force a major bump on axum/reqwest changes; we do not use that crate |
| `reqwest 0.13.5` | hyper 1.x, rustls (aws-lc-rs) | `system-proxy` is a default feature: disable it or call `.no_proxy()` for loopback |
| `croner 5.0.1` + `jiff 1.x` | feature `jiff` | The jiff type is `ZonedDateTime` in jiff 1.1 |
| `keyring-core 1.1.0` | `zbus-secret-service-keyring-store 1.0.1` (`secret-service ^5`, `zbus ^5`) | Exactly one runtime feature (`rt-tokio-*`) must be enabled on the store |
| `process-wrap 11.0.0` | tokio 1.x | MSRV 1.88 |

## Spikes before commit (feed phase research flags)

1. **WebKitGTK on NVIDIA/Wayland (shell phase, first):** install prerequisites, open the inherited UI, run the room at 15 fps with default settings, then with `__NV_DISABLE_EXPLICIT_SYNC=1`, then DMABUF off. Record fps and blank-window behaviour on driver 620.70. Also test minimize/occlusion pause behaviour.
2. **Supervisor + kill-tree:** spawn each real CLI through `process-wrap` with `env_clear()`; prove SIGTERM to the group reaches `node`/wrapper grandchildren; prove orphan reconciliation after `kill -9` of the app.
3. **ACP over our own transport:** SDK `ByteStreams` over a child's pipes against real `opencode acp` and `agy acp`; confirm `initialize` capabilities, permission round trip, cancel and `session/load` resume.
4. **Codex schema pinning:** generate the JSON schema from the installed Codex, decide hand-written subset vs `typify`; verify unattended approval flow and ChatGPT sign-in surfacing.
5. **Keyring on this machine:** confirm the zbus store with `rt-tokio-crypto-rust` works, including from `spawn_blocking`, and confirm which CLIs need `DBUS_SESSION_BUS_ADDRESS` to stay signed in.
6. **CDP pipe transport:** Chrome `--remote-debugging-pipe` with fd plumbing, flat-session filtering, screencast over raw Channel at 5-10 fps.
7. **Gateway on the RTX 5070:** `--models-max 1 --no-models-autoload`, drain-then-load switch, lease release on client abort, `/models/sse` readiness.
8. **Suspend/resume:** scheduler tick and lease expiry after laptop suspend.
9. **MCP shim:** confirm Claude, OpenCode and Codex all accept the stdio shim; confirm `agy` does.

## Sources

Registry and repository data (verified 2026-12-03 through the crates.io API, GitHub API and docs.rs; treated as primary evidence, HIGH for facts stated):
- crates.io API: tauri 2.13.0 (MSRV 1.92; 3.0.0-alpha.6 exists), tauri-build 2.8.0, tokio 1.54.1, rusqlite 0.43.0, tokio-rusqlite 0.10.0, rusqlite_migration 2.9.0, sqlx 0.9.1 (MSRV 1.94), agent-client-protocol 5.6.1, agent-client-protocol-schema 1.22.0, rmcp 3.12.1, keyring 4.2.0 / keyring-core 1.1.0 / zbus-secret-service-keyring-store 1.0.1, git2 0.21.0, gix 0.91.0, chromiumoxide 0.9.1, axum 0.8.9, hyper 1.13.0, reqwest 0.13.5, jiff 1.1.0, croner 5.0.1, chrono-tz 0.10.4, process-wrap 11.0.0, rustix 1.1.6, tokio-util 0.7.20, ts-rs 12.0.1, cargo-nextest 0.9.152, insta 1.49.0, proptest 1.12.0
- https://github.com/agentclientprotocol/rust-sdk (README, `md/versioning.md`, `md/migration-v5.md`, `src/agent-client-protocol/src/acp_agent.rs`, `examples/yolo_one_shot_client.rs`): stability policy, `Client.v1()`, AcpAgent env/process-group behaviour (source-read)
- https://docs.rs/agent-client-protocol/latest/agent_client_protocol/ : modules, features, transports (`ByteStreams`, `Lines`, `Channel`)
- https://github.com/specta-rs/tauri-specta releases: v2.0.0-rc.29 (2026-11-13)
- https://github.com/mattsse/chromiumoxide (last push 2026-04-03)
- https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md : router mode, `/models`, `/models/load`, `/models/unload`, `/models/sse`, `--models-max`, `--no-models-autoload`, `/slots`, `/health`

Official documentation (fetched, HIGH where quoted):
- https://v2.tauri.app/develop/calling-frontend/ (Channels, events caveats)
- https://docs.rs/tauri/2.13.0/tauri/ipc/struct.Channel.html (ordering, `InvokeResponseBody::Raw`)
- https://v2.tauri.app/security/capabilities/ (window scoping, remote URLs, AppManifest, iframe caveat on Linux)
- https://v2.tauri.app/develop/debug/linux-graphics/ (NVIDIA mitigations and their order)
- https://v2.tauri.app/distribute/debian/ and https://v2.tauri.app/distribute/rpm/ (bundle config, deps, base-system guidance, PATH note)
- https://learn.chatgpt.com/docs/app-server (Codex App Server: JSONL stdio, no `jsonrpc` header, `generate-json-schema`, `experimentalApi`)
- https://opencode.ai/docs/acp/ (OpenCode ACP features and limits)
- https://antigravity.google/docs/cli/acp/ (`agy acp` basics only; capability list not published there)
- https://github.com/hexagon/croner-rust (jiff support, DST behaviour)
- https://tokio.rs/tokio/topics/shutdown (CancellationToken, TaskTracker)

Secondary (web search, MEDIUM or LOW; used only for risk flags, each to be re-verified in a spike):
- https://kobzol.github.io/rust/2025/02/23/tokio-plus-prctl-equals-nasty-bug.html and https://www.recall.ai/blog/pdeathsig-is-almost-never-what-you-want and https://man7.org/linux/man-pages/man2/PR_SET_PDEATHSIG.2const.html (PDEATHSIG is per-thread)
- https://webkitgtk.org/2024/10/04/webkitgtk-2.46.html (Skia 2D, GPU rendering default)
- https://github.com/tauri-apps/tauri/issues/9524 (`visibilitychange` behaviour)
- https://bugs.webkit.org/show_bug.cgi?id=303811 and related (RTX 5070, DMABUF workaround and `backdrop-filter`)
- https://github.com/launchbadge/sqlx/issues/853 (deferred transaction `SQLITE_BUSY`)

Confidence note: the project's `classify-confidence` seam rates `websearch` and `webfetch` providers LOW and `context7` MEDIUM; no Context7 provider was available in this session. Claims above are therefore backed by registry/repository evidence or official docs wherever marked HIGH, and every web-search-derived behavioural claim is marked MEDIUM or LOW and listed under "Spikes before commit".

---
*Stack research for: Tauri 2 + Rust runtime for a local-first multi-agent coding company (Linux)*
*Researched: 2026-12-03*
