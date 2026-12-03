# Architecture Research

**Domain:** Local-first desktop control plane for coding agents (Tauri 2 + Rust runtime + reused React room UI), brownfield migration from a Node bridge
**Researched:** 2026-12-03
**Confidence:** MEDIUM overall. HIGH on the migration shape, the domain/claim design and the trust model (derived from the actual code and the proposal). MEDIUM on provider protocols (ACP, Codex App Server: official docs read, SDK APIs churn). LOW-MEDIUM on llama.cpp router endpoints and WebKitGTK behaviour on NVIDIA (must be spiked).

## Decisions at a Glance

| # | Decision | Why (one line) |
|---|----------|----------------|
| D1 | Frontend talks to **one** `Transport` interface; the shipped implementation is `TauriTransport` (commands + one `Channel`), the dev/test implementation is `WsTransport` | The UI never learns which engine is behind it |
| D2 | Strangler facade lives **in Rust** (`Router` + `LegacyBridge` that is a WS client to the Node server holding the pairing cookie). The bundled UI never talks to Node directly | `SameSite=Strict` cookie + Origin check make a `tauri://` page unable to use the Node `/ws` directly; the Rust side already must own the secret |
| D3 | Keep `OfficeEvent` / `ServerMessage` (`shared/protocol.ts`) as the single UI vocabulary. Provider adapters map **into** it. Company-level data uses **new** message variants in a separate module, never new fields on `OfficeEvent` | One vocabulary, zero UI rewrite for sessions |
| D4 | One owner per piece of state at any time. No dual-write between Node and Rust. Ownership flips by **module**, and sessions flip by **engine flag per new session** (fresh data dir, so no data migration) | Dual-write is the classic strangler failure |
| D5 | `runtime` crate has no Tauri dependency. Time, process spawning, HTTP and fs are injected traits. A headless `runtime-dev` binary exposes it over loopback WS for UI e2e (never packaged) | Headless tests, deterministic scheduler/shift tests |
| D6 | SQLite via **rusqlite** with one dedicated writer thread (`BEGIN IMMEDIATE`) plus read connections, WAL. Partial unique indexes are the DB-level backstop for "no double claim" and "one active job per worker" | Atomicity is structural, not just a mutex |
| D7 | Claim/start is **one transaction**; the process spawn happens **after commit** (outbox style) and boot-time reconciliation repairs crash gaps | Never hold a DB transaction across a process spawn |
| D8 | One `DispatchPolicy::admit()` choke point for provider rules (unattended toggle, interactive-only, capabilities) used by auto-claim, manual assign, reassign, trigger fire, shift reopen | Provider restrictions "at dispatch, reassignment and trigger time" can't drift apart |
| D9 | Inference admission = **pure scheduler core** (`SchedInput -> Vec<SchedOutput>`), fed by **turn-level tickets** from the adapter layer (long, visible waits) **and** a **request-level loopback gateway** (enforcement, no bypass, concurrency accounting) | Gateway-only makes agents time out during model switches; adapter-only can be bypassed |
| D10 | Card-scoped interface = **per-run loopback MCP server** (Streamable HTTP, bearer token minted per launch, held in memory, tools filtered by role) with a stdio shim for agents lacking HTTP MCP | Upstream already has a per-session token-scoped MCP server (`server/mcp.ts`); same pattern, narrower tools |
| D11 | No `tauri-plugin-sql`, `fs`, `shell`, `http` plugins exposed to the webview. Privileged surface = 3-4 typed custom commands registered in `AppManifest` | Webview XSS must not equal code execution |
| D12 | Demo (M0-M2) may run with **LegacyBridge still serving non-critical modules** (browser, vault, mods-free); Node removal is a gate before packaging (M3) | The Node-free requirement is a release property, not a demo property; it protects the January date |

---

## Standard Architecture

### System Overview (target state)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ WEBVIEW (WebKitGTK) — trusted bundled UI, origin tauri://localhost           │
│  src/room (canvas)  src/command (panels)  src/company (board, offices, hire) │
│  src/state (Zustand)  ── Transport interface ──┐                             │
│  agent output is rendered as DATA (sanitised markdown/diff, CSP, no eval)    │
└────────────────────────────────────────────────┼─────────────────────────────┘
          invoke(rt_send) / Channel<ServerMessage> │  (typed, validated; no ACL on channel)
┌────────────────────────────────────────────────▼─────────────────────────────┐
│ src-tauri (thin shell, ~500 lines): commands, capability manifest, window,   │
│ tray, folder picker, custom URI scheme for media, keyring bridge             │
└────────────────────────────────────────────────┬─────────────────────────────┘
                                                 │ Rust API: Runtime::handle(cmd) / subscribe(cursor)
┌────────────────────────────────────────────────▼─────────────────────────────┐
│ runtime crate (no Tauri, tokio)                                              │
│  Router ─┬─ SessionSupervisor ── SessionActor × N ── ProviderAdapter          │
│          ├─ Dispatcher (claims, reservations, handoffs, wakeups)              │
│          ├─ ShiftController (hours, close/open, checkpoints)   [M4]           │
│          ├─ Automations (cron, manual runs)                                   │
│          ├─ ConnectionProbe (discovery, version, auth, reachability)          │
│          ├─ InferenceScheduler (pure core) ◄── TurnTickets (adapters)         │
│          │                                  ◄── RequestLeases (Gateway)       │
│          └─ EventBus (per-run seq log + company stream) ──► Transport         │
│  Local edge (127.0.0.1 only): InferenceGateway :gw  ·  CardMcp :mcp           │
└───────┬───────────────┬────────────────────┬────────────────┬────────────────┘
        │ spawn+stdio   │ SQLite (WAL)       │ HTTP           │ git, keyring
        ▼               ▼                    ▼                ▼
  claude -p / opencode acp /     company.db (+ logs/<run>.jsonl)   llama.cpp router,
  agy acp / codex app-server     checkpoints, claims, cards        FreeToken, remote
        │                                                            ▲
        └──── model traffic via InferenceGateway (token = run) ──────┘
        └──── card tools via CardMcp (token = run+card+role) ──► Dispatcher/Store
```

### Component Responsibilities

| Component | Responsibility | Notes |
|-----------|----------------|-------|
| `Router` | Maps `ClientMessage.t` to a native handler or to `LegacyBridge`; merges `hello` snapshots during migration | Disappears when Node is removed; the handler table is the migration progress meter |
| `SessionSupervisor` | Collection of live sessions, live-process cap (`OFFICE_MAX_LIVE` equivalent), idle release, shutdown | Replaces `SessionManager`; **limit-pause, relaunch, worktree prep are separate modules** (CONCERNS: `sessions.ts` 1438 lines) |
| `SessionActor` | One tokio task per run: owns the adapter session, pending-permission table, state reducer, log appender, inbox queue | Replaces `Session`; single writer of its state, so no lock ordering bugs |
| `ProviderAdapter` | Spawn, handshake, translate provider stream to common events, answer permissions, interrupt, report capabilities | Claude, ACP (OpenCode, Antigravity), Codex |
| `Dispatcher` | Auto-claim, manual assignment, reservations, start-when-free, handoff routing, WIP check | Only component allowed to call `Store::claim_*` |
| `InferenceScheduler` | Per-pool residency, concurrency, FIFO queue, switch/drain, lease reconciliation | Pure state machine + thin async shell |
| `CardMcp` | The only agent-facing write path to cards | Narrow tools, per-run token |
| `Store` | SQLite repositories, migrations, the claim transaction | Writer thread + read pool |
| `EventBus` | Assigns `seq`, appends to JSONL log, fans out to subscribers, replays from a cursor | Keeps the Node `log {after}` contract so a webview reload resyncs |
| `Workspace` | realpath checks, worktrees, trust check, child env allowlist, secrets | Ports `server/paths.ts`, `worktrees.ts`, `trust.ts`, `environment.ts` |

---

## 1. Strangler Migration

### 1.1 Topology during migration

```
                      WEBVIEW (bundled UI, tauri://)
                            │  Transport interface
                            ▼
                  TauriTransport  (invoke + Channel)
                            │
 ┌──────────────────────────▼──────────────────────────────────────────┐
 │ Rust: Router                                                         │
 │   ClientMessage.t ──► handler table                                  │
 │      'create' (engine=rust)  ─► SessionSupervisor (Claude adapter)   │
 │      company.*               ─► Dispatcher / Store      (Rust only)  │
 │      everything else         ─► LegacyBridge ──ws+cookie──► Node     │
 │   ServerMessage merge: native events + legacy events, one stream     │
 └──────────────────────────────────────────────────────────────────────┘
                            │ (media URLs)
         custom scheme company://media/<kind>/<name> ─► native file or
                                  LegacyBridge GET /attachments|/uploads|/pages|/sounds
```

The first Tauri window (step S0) is only a smoke test: a window navigating to the Node server's `/pair?secret=...` URL (the Electron main does exactly this, `desktop/main.ts` lines 55 and 519). A remote origin gets **no IPC** by default in Tauri 2, which is the safe default. It proves WebKitGTK renders the room and the WS works. It is thrown away at S1.

### 1.2 Steps and exit criteria

| Step | What | Exit criterion |
|------|------|----------------|
| **S0** Window over Node | `src-tauri` opens `http://127.0.0.1:4848/pair?...`; Rust spawns `node server/index.ts` for dev | Room runs at ~15 fps on the RTX 5070 box in WebKitGTK (see Pitfall W1); a session streams |
| **S1** Transport seam | Add `src/net/transport.ts` (`send`, `onMessage`, `status`, `resubscribe(cursors)`) and `mediaUrl(kind, name)` / `upload(file)` helpers. `connection.ts` becomes `WsTransport`. Replace the 5 raw `fetch`/`src=/attachments...` users (`Feed.tsx`, `BrowserView.tsx`, `Viewer.tsx`, `useAttachments.ts`, `chime.ts`) | `npm test` and the UI behave identically; no component imports `WebSocket` or builds `/attachments/` URLs |
| **S2** Rust facade | `TauriTransport` + `Router` + `LegacyBridge` (Rust WS client with cookie) + media custom scheme. Bundled UI now runs in `tauri://` and Node is a Rust-internal backend | The unmodified Open Space feature set works through the facade; reload of the webview resyncs from `lastSeq` |
| **S3** Claude lifecycle native | `office-protocol` + `provider-claude` + `SessionActor`; new sessions carry `engine: 'rust'`. Differential tests vs Node normalizer on `server/fixtures/*.jsonl` | M1 gate: start, stream, permission, cancel, resume on Rust; one signed-in manual run |
| **S4** Company on Rust only | Offices, cards, claims, inference: Rust-first, Node never knows them. Company messages are new `t` variants handled natively | Demo scenarios pass in the headless harness and in the UI |
| **S5** Remaining modules | Triggers/automata, settings/crew persistence, secrets to keyring, browser (CDP filter + screencast), worktree diff panels. Then delete `LegacyBridge` and `server/` from the package | `cargo tree`/package contents show no Node; Router handler table has no `Legacy` entries |

Port order inside S5 follows demo value, not code size: crew/settings (needed by hiring) -> automation room (M2 requirement) -> secrets -> browser (largest, ~1070 lines, lowest demo value).

### 1.3 Keeping one event vocabulary

Rules:

1. `OfficeEvent` (k-tagged, 31 variants today) and `ServerMessage` / `ClientMessage` (t-tagged, 142 `t:` literals) remain the only things the UI consumes. Rust mirrors them in `office-protocol` with serde internal tagging (`#[serde(tag = "k")]`, `#[serde(tag = "t")]`).
2. **Split `shared/protocol.ts` first** (CONCERNS asks for it; 927 lines): `events.ts`, `client-messages.ts`, `server-messages.ts`. Cheap, mechanical, done in M0 before any Rust mirrors it.
3. **Golden-fixture parity**: a one-off Node script runs `Normalizer` over every `server/fixtures/*.jsonl` and commits `*.events.golden.json`. The Rust normalizer test must reproduce them (JSON value equality, timestamps masked). The same goldens double as the adapter contract tests the proposal asks for. This is the main safety net for S3.
4. **Unknown-tolerant reads**: Rust `OfficeEvent` has an `Unknown(Value)` catch-all for log replay (logs outlive versions). `ClientMessage` parsing stays strict (port `server/messages.ts` limits, `MAX_TEXT`).
5. **New fields optional with defaults** (existing rule, `LATER_TRAITS` spirit): `#[serde(default, skip_serializing_if = "Option::is_none")]` everywhere.
6. **Company messages are additive and namespaced**: `CompanySnapshot { rev, offices, agents, projects, cards, ... }` on subscribe, then `CompanyDelta { rev, ops[] }`. The client detects a `rev` gap and re-requests a snapshot. Never put card or claim data in `OfficeEvent` (that is session-scoped and replayed per session).
7. **Do not extend the wire `SessionState`** (`starting|work|perm|wait|done|closed|error`). It is defined on both sides and mirrored in `src/state/queue.ts` (CONCERNS "Fragile Areas"). Company state (card state, claim state, "held for boss") is a separate vocabulary.
8. **Type generation direction**: TS-first for the inherited vocabulary until S5; Rust-first (`specta` or `ts-rs`, output committed + CI diff check) for the new company vocabulary. Flip the old vocabulary to generated only after Node is gone.
9. **Provider-specific capabilities are explicit**, not new events: `SessionInfo.capabilities` (a serialisable subset of the adapter's `Capabilities`) tells the UI which controls to show (mid-turn send, model switch, permission modes).

### 1.4 HTTP side channels the transport interface must cover

Found by grep in `src/`: `/attachments/*` (images, diffs' stored pictures), `/uploads/*` (download), `/pages/*` (agent-published HTML bundles), `POST /upload`, `/sounds/error.wav`, `/browser/<id>/view` (screencast), `/pair`. They are not WebSocket traffic, so a transport swap that only replaces `connection.ts` breaks images, uploads and the browser panel. Cover them in S1 via `mediaUrl()` and `upload()`; implement in Rust as a **Tauri custom URI scheme** (no network listener) that resolves names through `Workspace` (realpath inside the data dir) and, during migration, proxies to Node.

### 1.5 State ownership during migration (no dual-write)

| State | Owner until | Owner after | Note |
|-------|-------------|-------------|------|
| Sessions created with `engine:'rust'` | - | Rust from creation | New data dir, nothing to import |
| Sessions created with `engine:'node'` | S3 | deleted at S3 | Dev-only; remove the flag when S3 passes |
| `crew.json`, `settings.json` | Node | Rust at S5-a (before hiring UI needs them) | Hiring needs agents in SQLite, so crew moves **early** in S4 |
| Offices, cards, claims, runs, hosts, leases | Rust only | Rust | Never exist in Node |
| Triggers | Node | Rust at S5-b | Automation room must keep working in M2: add a thin native `triggers` handler or keep Legacy until then |
| Secrets vault | Node (Electron safeStorage) | Rust keyring at S5-c | Electron is gone, so the Node vault has **no working backend under Tauri**: in the Tauri build it falls back to in-memory (acceptable for demo, a documented warning) |
| Browser CDP | Node | Rust at S5-d | Last |

---

## 2. Rust Workspace Layout

```
Cargo.toml                    # [workspace], resolver 2, pinned versions, `cargo deny`
crates/
├── office-protocol/          # serde types only: OfficeEvent, Client/ServerMessage, Company*; ts export. No IO, no tokio
├── company-domain/           # pure: SessionState reducer (port of session-state.ts), card/claim/route rules,
│                             #   DispatchPolicy, capacity math, scheduler core (SchedInput/SchedOutput), shift math
├── company-store/            # rusqlite, migrations (PRAGMA user_version + embedded .sql), repositories,
│                             #   claim_and_start tx, writer thread. Depends on domain+protocol
├── provider-api/             # trait ProviderAdapter / AgentSession, Capabilities, AdapterEvent, ProbeReport, errors
├── provider-claude/          # argv builder (port of claude-process.ts), stream-json framing, Normalizer port
├── provider-acp/             # generic ACP client + profiles: opencode, antigravity
├── provider-codex/           # App Server JSON-RPC over stdio JSONL (M3)
├── workspace/                # paths (realpath/resolve_inside), git worktrees, trust check, env allowlist,
│                             #   secrets (keyring trait + os-secret helper), process-tree kill (setsid/pgid)
├── inference/                # InferenceScheduler shell, HostRegistry, llama.cpp probe, Gateway (axum/hyper)
├── card-mcp/                 # loopback MCP server, token registry, tool handlers (calls a CardService trait)
├── runtime/                  # composition root: Runtime, Router, SessionSupervisor, Dispatcher, ShiftController,
│                             #   Automations, ConnectionProbe, EventBus; traits Clock/Spawner/Fs/Http for injection
├── runtime-dev/              # bin: runtime over loopback WS + pairing, for UI e2e (not packaged)
└── test-support/             # FakeProvider (replays *.jsonl), VirtualClock, scenario DSL, fixtures loader
src-tauri/                    # Tauri app: commands, capabilities/, tauri.conf.json, media scheme, keyring impl, tray
```

Dependency rule (enforced by `cargo deny` / a workspace test that parses `cargo metadata`):

```
office-protocol  <-  company-domain  <-  company-store
        ^                  ^                  ^
        |                  |                  |
   provider-api  <-  provider-{claude,acp,codex}
        ^
   inference, card-mcp, workspace   (each depends on domain traits, never on runtime)
        ^
     runtime   <-  src-tauri, runtime-dev        (nothing depends on src-tauri)
```

Why this shape:

- `company-domain` has no IO, so the three riskiest rule sets (claims, scheduler, shifts) are unit- and property-testable with a virtual clock in milliseconds.
- `runtime` takes `RuntimeConfig { data_dir, clock, spawner, http, keyring }`. Tests pass `VirtualClock` + `FakeProvider`; production passes real ones. This is what satisfies "testable without the Tauri UI".
- Provider crates cannot depend on `runtime`, so an adapter cannot reach into scheduling or the store. They receive what they need in `SessionSpec`.
- Many small crates cost compile time. Start with 6 real crates (`office-protocol`, `company-domain`, `company-store`, `provider-api`+`provider-claude` merged as `providers` if needed, `runtime`, `src-tauri`) and split when a boundary is first violated; the dependency rule above is what matters, not the crate count. Watch the disk-hygiene rule: `cargo clean` after each repo build, one workspace `target/` only.

### Runtime concurrency model

- tokio multi-thread runtime. **Actor per session** (`SessionActor`, inbox `mpsc<SessionCmd>`), one **Dispatcher** task (serial decisions, event-driven wakeups), one **Store writer thread** (sync rusqlite, `mpsc` of closures + `oneshot` replies), one **InferenceScheduler** task per pool or one for all pools.
- Never block the async executor on SQLite: all `Store` calls are `async fn` that hop to the writer/reader threads.
- `EventBus`: `broadcast` for live fan-out plus the JSONL append (single writer per run, `seq` assigned at append). Subscribers pass a cursor map `{run_id: lastSeq}`; replay precedes live. Coalesce streaming text deltas (<= ~30 ms) before pushing into the Tauri `Channel`.

---

## 3. Provider Adapter Contract

```rust
#[async_trait]
pub trait ProviderAdapter: Send + Sync {
    fn kind(&self) -> ProviderKind;                       // Claude | OpenCode | Antigravity | Codex
    async fn probe(&self, conn: &ConnectionConfig) -> ProbeReport;   // version, auth, caps, next_action
    fn capabilities(&self, probe: &ProbeReport) -> Capabilities;     // may depend on detected version
    async fn open(&self, spec: SessionSpec) -> Result<Box<dyn AgentSession>, OpenError>;
}

#[async_trait]
pub trait AgentSession: Send {
    async fn send(&mut self, input: TurnInput) -> Result<(), SendError>;          // errors if !caps.mid_turn_input and busy
    async fn answer(&mut self, req: RequestId, d: Decision) -> Result<(), SendError>;
    async fn interrupt(&mut self) -> Result<(), SendError>;                       // cancel current turn
    async fn close(&mut self, how: CloseMode) -> ExitInfo;                        // Graceful | Kill(process group)
    fn events(&mut self) -> mpsc::Receiver<AdapterEvent>;
    fn provider_ref(&self) -> Option<String>;             // claude session id / ACP sessionId / codex threadId
}

pub enum AdapterEvent {
    Ui(OfficeEvent),                                      // goes to the log and the UI verbatim
    Control(ControlSignal),                               // never shown raw: drives the state machine
}
pub enum ControlSignal {
    Ready { provider_ref: String, model: String },
    PermissionRequested { id: RequestId, who: String, tool: String, input: Value, can_always: bool },
    PermissionWithdrawn { id: RequestId },
    TurnEnded { ok: bool, ms: u64 },
    UsageLimit { resets_at: Option<i64>, kind: LimitKind },
    Exited(ExitInfo),
}
```

`Capabilities` (explicit, serialisable, drives UI and `DispatchPolicy`):

| Field | Claude (stream-json) | OpenCode (ACP) | Antigravity (ACP) | Codex (App Server) |
|-------|----------------------|----------------|-------------------|--------------------|
| `resume` | by session id (`--resume`) | `session/load` replays history if `loadSession`; `session/resume` if advertised | same, per advertisement | `thread/resume` by id |
| `mid_turn_input` | yes (queued at next step) | no (queue in the actor) | no | `turn/steer` (verify stable) |
| `permission_prompts` | yes (`control_request can_use_tool`, `--permission-prompt-tool stdio`) | `session/request_permission` | same | `item/*/requestApproval` server requests |
| `mcp_http` / `mcp_stdio` | http + stdio via `--mcp-config` | from `mcpCapabilities` (stdio mandatory, http optional) | from `mcpCapabilities` | via `config.toml` / config override |
| `base_url_override` | n/a (Anthropic) | yes (OpenCode provider config, apiKey = run token) | no | n/a |
| `interactive_only` | no (unattended is opt-in) | no | **yes** (consumer sign-in) | no (opt-in) |
| `unattended` | `RequiresOptIn` | `Allowed` (local) / `RequiresOptIn` (cloud) | `Forbidden` | `RequiresOptIn` |
| `structured_diff` | yes (`tool_use_result`) | tool_call content diffs (varies) | varies | `fileChange` items |
| `usage_limits` | yes (`rate_limit_event`) | no | maybe | via rate-limit notifications |
| `card_interface` | yes | yes | **boss-confirmed only** (no agent-generated prompts into this mode) | yes |

### Mapping into the common vocabulary (D3)

| ACP `session/update` / Codex notification | `OfficeEvent` |
|---|---|
| `agent_message_chunk` / `item/agentMessage/delta` | `say` (coalesced) |
| `agent_thought_chunk` | `think` |
| `tool_call` (start) / `item/started` | `act` |
| `tool_call_update` (completed) / `item/completed` | `act_done` (+ `diff` when content is a diff) |
| `plan` | `plan` |
| `session/request_permission` / `requestApproval` | `ask` + `Control::PermissionRequested` |
| `stopReason` / `turn/completed` | `end` + `Control::TurnEnded` |
| process exit, JSON-RPC error | `error` + `Control::Exited` |

Claude-only variants (`hire`, `peer`, `compact`, `cleared`, `artifact`, `files`, `shell`, `branch`) simply never appear from other providers; the UI already renders per event.

### Adapter notes

- **Claude**: port `buildClaudeArgs`, the stream-json framing and the `Normalizer` (667 lines, stateful but pure). Keep the CLI-coupling facts in a `docs/claude-cli-contract.md` (CONCERNS "Claude Code CLI coupling") and add a manual `scripts/refresh-fixtures` step. Process group kill via `setsid` + `killpg` (port of `process-tree.ts`).
- **ACP**: the official `agent-client-protocol` Rust crate is at 5.x today and has been through 0.x, 2.x, 3.x, 5.x in a short time with an unstable `v2` draft. **Pin an exact version** behind a thin `AcpConnection` wrapper owned by `provider-acp`; if the ergonomics fight the actor model, hand-roll the ~8 JSON-RPC methods on top of the schema crate. One generic client, per-agent `AcpProfile { binary, args: ["acp"], env, quirks, capability_overrides }`. Cancellation is the `session/cancel` notification. MCP servers are passed in `session/new.mcpServers`; use `http` only if `mcpCapabilities.http` was advertised, else stdio shim (D10).
- **Codex**: spawn `codex app-server` (stdio JSONL, default). Handshake `initialize` then `initialized`. Flow `thread/start` -> `turn/start` -> `item/*` + `turn/completed`; `turn/interrupt` cancels. **Do not use the WebSocket transport (documented experimental/unsupported) and avoid `experimentalApi`.** Generate the JSON schema with `codex app-server generate-json-schema` and check it in per tested CLI version; gate behaviour on the probed version. M3, so only the trait shape matters now.
- **Contract tests**: each adapter ships a replay test using recorded provider output through `FakeProcess`, asserting the `AdapterEvent` sequence. Claude reuses the existing fixtures. ACP/Codex fixtures are recorded from real runs during their phase.

---

## 4. Domain Model and SQLite Schema

### 4.1 Entity overview

```
company(1) ──< offices ──< memberships >── agents ──> profile_snapshots ──> profile_templates (catalog, versioned)
                │  │                         │  └──> provider_connections
                │  │                         └─────> model_ref (host_id + model)  ──> model_hosts ──> gpu_pools
                │  └──< project_offices >── projects
                │
                └──< cards >── project_id
                      │  ├──< card_skills
                      │  ├──< card_route (ordered office stops)
                      │  ├──< handoffs (done/remaining/reason)
                      │  ├──< card_events (append-only audit: comments, assignments, state changes)
                      │  └──< card_artifacts (diff refs, files, links)
                      └──< claims (reserved | active | held | released) ──> agents
                              └──> runs ──< checkpoints
                                      └──< inference_leases (journal)
shifts, triggers, trigger_runs, notifications (boss attention queue)
```

### 4.2 DDL sketch (core; types abbreviated)

```sql
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000;

CREATE TABLE company(
  id INTEGER PRIMARY KEY CHECK(id=1), name TEXT, boss_name TEXT, boss_look_json TEXT,   -- look stays JSON: optional traits + defaults
  tz TEXT NOT NULL, hours_json TEXT, settings_json TEXT NOT NULL DEFAULT '{}',
  boot_epoch INTEGER NOT NULL DEFAULT 0);                                            -- ++ at every runtime start

CREATE TABLE offices(
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, responsibilities TEXT, position INTEGER NOT NULL,
  hours_override_json TEXT, shift_state TEXT NOT NULL DEFAULT 'open' CHECK(shift_state IN ('open','closing','closed')));

CREATE TABLE profile_templates(                    -- the catalog; read-only inputs, versioned
  id TEXT, version INTEGER, body_json TEXT NOT NULL, source TEXT, license TEXT, PRIMARY KEY(id, version));
CREATE TABLE profile_snapshots(                    -- immutable copy taken at hire; adopting a catalog update inserts a new row
  id TEXT PRIMARY KEY, template_id TEXT, template_version INTEGER, body_json TEXT NOT NULL,
  content_hash TEXT NOT NULL, seniority TEXT NOT NULL, created_at INTEGER NOT NULL);

CREATE TABLE provider_connections(                 -- never credentials
  id TEXT PRIMARY KEY, provider TEXT NOT NULL, binary_path TEXT, version TEXT, auth_state TEXT,
  capabilities_json TEXT, unattended_ok INTEGER NOT NULL DEFAULT 0,     -- the per-connection opt-in toggle, default OFF
  status TEXT NOT NULL, next_action TEXT, checked_at INTEGER);
CREATE TABLE gpu_pools(id TEXT PRIMARY KEY, name TEXT, resident_limit INTEGER NOT NULL DEFAULT 1, concurrency INTEGER NOT NULL DEFAULT 2);
CREATE TABLE model_hosts(                          -- two endpoints on one GPU share a pool => share the limits
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, base_url TEXT NOT NULL, pool_id TEXT NOT NULL REFERENCES gpu_pools,
  managed INTEGER NOT NULL DEFAULT 0, status TEXT, last_probe_json TEXT);

CREATE TABLE agents(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, look_json TEXT, snapshot_id TEXT NOT NULL REFERENCES profile_snapshots,
  connection_id TEXT REFERENCES provider_connections, host_id TEXT REFERENCES model_hosts, model TEXT,  -- model is NOT seniority
  status TEXT NOT NULL DEFAULT 'active', on_duty INTEGER NOT NULL DEFAULT 1);
CREATE TABLE memberships(                          -- history-capable; one live office per agent for now
  agent_id TEXT NOT NULL REFERENCES agents, office_id TEXT NOT NULL REFERENCES offices,
  is_leader INTEGER NOT NULL DEFAULT 0, since INTEGER NOT NULL, until INTEGER);
CREATE UNIQUE INDEX one_live_office_per_agent ON memberships(agent_id) WHERE until IS NULL;   -- drop this index to allow multi-office
CREATE UNIQUE INDEX one_leader_per_office  ON memberships(office_id) WHERE is_leader=1 AND until IS NULL;

CREATE TABLE projects(id TEXT PRIMARY KEY, name TEXT NOT NULL, workspace TEXT NOT NULL, repo_root TEXT,
  gsd_pin TEXT, status TEXT NOT NULL DEFAULT 'active');
CREATE TABLE project_offices(project_id TEXT, office_id TEXT, PRIMARY KEY(project_id, office_id));

CREATE TABLE cards(
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects, title TEXT NOT NULL, body TEXT, acceptance TEXT,
  priority INTEGER NOT NULL DEFAULT 0, current_office_id TEXT REFERENCES offices,
  state TEXT NOT NULL CHECK(state IN ('queued','reserved','active','paused','blocked','done','cancelled')),
  rev INTEGER NOT NULL DEFAULT 0,                  -- optimistic version, bumped on every change; client deltas carry it
  created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE card_skills(card_id TEXT, skill TEXT, PRIMARY KEY(card_id, skill));
CREATE TABLE card_route(card_id TEXT, seq INTEGER, office_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','current','done','skipped')), PRIMARY KEY(card_id, seq));
CREATE TABLE handoffs(id TEXT PRIMARY KEY, card_id TEXT NOT NULL, from_office_id TEXT, to_office_id TEXT,  -- NULL = finished
  run_id TEXT, done_notes TEXT, remaining_notes TEXT, route_changed INTEGER NOT NULL DEFAULT 0, reason TEXT,
  actor TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE card_events(id INTEGER PRIMARY KEY AUTOINCREMENT, card_id TEXT NOT NULL, kind TEXT NOT NULL,  -- comment|assign|state|route|...
  actor TEXT NOT NULL, payload_json TEXT NOT NULL, at INTEGER NOT NULL);                                   -- actor: 'boss'|'agent:<id>'|'system'
CREATE TABLE card_artifacts(id TEXT PRIMARY KEY, card_id TEXT NOT NULL, run_id TEXT, kind TEXT NOT NULL CHECK(kind IN ('diff','file','link')),
  ref TEXT NOT NULL, summary TEXT, at INTEGER NOT NULL);       -- diff = (worktree, base, head) computed by the runtime, not text pasted by the agent

CREATE TABLE claims(
  id TEXT PRIMARY KEY, card_id TEXT NOT NULL REFERENCES cards, agent_id TEXT NOT NULL REFERENCES agents,
  office_id TEXT NOT NULL REFERENCES offices,
  state TEXT NOT NULL CHECK(state IN ('reserved','active','held','released')),   -- held = paused with assignee kept (permission, shift, interruption)
  hold_reason TEXT, origin TEXT NOT NULL,          -- auto | boss | leader | auto_reserved_unattended_off | interactive_only
  assigned_by TEXT, run_id TEXT, created_at INTEGER NOT NULL, started_at INTEGER, released_at INTEGER, release_reason TEXT);
CREATE UNIQUE INDEX claim_one_live_per_card  ON claims(card_id)  WHERE state IN ('reserved','active','held');
CREATE UNIQUE INDEX claim_one_job_per_agent  ON claims(agent_id) WHERE state IN ('active','held');
CREATE UNIQUE INDEX claim_one_reserve_per_agent ON claims(agent_id) WHERE state = 'reserved';   -- product decision, see Open Questions

CREATE TABLE runs(                                 -- one provider session; card_id NULL for boss-driven/kickoff/automation sessions
  id TEXT PRIMARY KEY, card_id TEXT, claim_id TEXT, agent_id TEXT NOT NULL, project_id TEXT,
  provider TEXT NOT NULL, provider_ref TEXT, cwd TEXT NOT NULL, worktree TEXT, branch TEXT,
  session_state TEXT NOT NULL,                     -- mirrors wire SessionState
  status TEXT NOT NULL CHECK(status IN ('starting','running','paused','parked','ended','interrupted')),
  trigger TEXT NOT NULL,                           -- auto | boss | schedule | kickoff
  epoch INTEGER NOT NULL, log_path TEXT NOT NULL, started_at INTEGER, ended_at INTEGER, exit_reason TEXT);

CREATE TABLE checkpoints(id TEXT PRIMARY KEY, run_id TEXT, agent_id TEXT NOT NULL, project_id TEXT, card_id TEXT,
  provider_ref TEXT, worktree TEXT, completed TEXT, pending_json TEXT, next_step TEXT, reason TEXT NOT NULL,   -- shift_close|restart|permission
  sage_state TEXT NOT NULL DEFAULT 'pending' CHECK(sage_state IN ('pending','synced','na')), sage_ref TEXT, at INTEGER NOT NULL);  -- no credentials, no transcripts

CREATE TABLE inference_leases(id TEXT PRIMARY KEY, pool_id TEXT NOT NULL, host_id TEXT NOT NULL, model TEXT NOT NULL, run_id TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('turn','request')), state TEXT NOT NULL CHECK(state IN ('queued','granted','released')),
  epoch INTEGER NOT NULL, requested_at INTEGER NOT NULL, granted_at INTEGER, released_at INTEGER, release_reason TEXT);  -- journal, not authority

CREATE TABLE shifts(office_id TEXT, opened_at INTEGER, close_deadline INTEGER, closed_at INTEGER, manual INTEGER NOT NULL DEFAULT 0);
CREATE TABLE triggers(...); CREATE TABLE trigger_runs(...);          -- port of server/triggers.ts shapes, run_id nullable on rejection
CREATE TABLE notifications(id TEXT PRIMARY KEY, kind TEXT, card_id TEXT, run_id TEXT, payload_json TEXT, created_at INTEGER, seen_at INTEGER);
```

Id format: UUIDv7 or ULID text (sortable, no coordination). Migrations: embedded `NNN_name.sql` files applied under `PRAGMA user_version`, each in its own transaction, plus a test that applies all migrations to an empty DB and diff-checks the result against a `schema.snap.sql`.

Notes on the schema:

- **Headcount** = live memberships of the office whose agent is `status='active'`. Because every claim's agent must be a live member of `card.current_office_id` and `claim_one_job_per_agent` holds, `COUNT(active|held)` per office can never exceed headcount in normal operation. The explicit count check in the claim transaction still matters when headcount **shrinks** (agent fired, set off duty) while jobs run: the office is then over capacity and admits nothing until it drops.
- **Why `held` exists as a claim state**: "a permission prompt pauses the session for the boss, keeps the worker held and releases its inference slot" and "card paused with its assignee" at shift close are the same mechanism: the claim is retained (worker still busy, WIP still counted) while the run holds no process and no lease. One concept for permission pause, shift close, crash-interrupted and usage-limit pause.
- **`cards.state` vs `claims.state`**: the card state is the board column's sub-state; the claim is the concurrency primitive. They are updated in the same transaction and a test asserts the invariant `card.state='active' <=> exists claim(active) for card`.
- **Seniority** lives on `profile_snapshots`, **model** on `agents`, per the proposal ("a model change does not change seniority, authority, or tools").
- **Transcripts** live in `logs/<run>.jsonl` (replay source, 0600), not in SQLite. SQLite holds metadata and pointers, so checkpoints and the Archive cannot leak transcripts by construction.
- Do **not** expose SQL to the webview (see D11).

### 4.3 State machines

```
CARD                                           CLAIM
 queued ──reserve──► reserved                   (none) ──► reserved ──start──► active ◄──resume── held
   │                    │ start                              │                   │ hold(permission|shift|crash|limit)
   │──auto-claim────────┼──────────► active ──hold──► paused │                   ▼
   │                                   │ handoff              └──release(cancel|reassign)──► released
   │                                   ▼
   │                 queued (next office)  or  done
   └── boss cancel ──► cancelled          blocked = needs boss input (no claim change)
```

---

## 5. Atomic Claim/Start, WIP and Reservations

Invariants (all enforced in the transaction **and** by partial unique indexes):

1. At most one live claim per card.
2. At most one active/held job per worker.
3. `COUNT(active|held in office) < headcount(office)` at the moment a claim becomes active, across **all projects** (the query has no project predicate).
4. A reservation does not count toward WIP; it only blocks the worker from auto-claiming something else (one reservation per worker, product decision).
5. Provider rules are evaluated inside the same transaction from rows read in it, never from a cache.

```rust
// company-store: runs on the writer thread, inside BEGIN IMMEDIATE
pub fn claim_and_start(&mut self, req: ClaimReq) -> Result<Started, ClaimError> {
    let tx = self.conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let card  = tx.card(req.card_id)?;                       // re-read under the write lock
    let agent = tx.agent_with_office(req.agent_id)?;
    ensure!(card.rev == req.expected_rev, ClaimError::Stale);
    ensure!(card.state == Queued || (card.state == Reserved && tx.reservation_owner(card.id)? == agent.id), ClaimError::NotClaimable);
    ensure!(agent.office_id == card.current_office_id && agent.on_duty && office.shift_open, ClaimError::NotInOffice);
    ensure!(skills_cover(&card.skills, &agent.skills), ClaimError::MissingSkill);
    match DispatchPolicy::admit(&req.trigger, &agent.connection, &agent.capabilities) {   // pure fn from company-domain
        Admit::Start => {}
        Admit::ReserveOnly(why) => return tx.upsert_reservation(..., why),                // unattended off, interactive-only
        Admit::Reject(why) => return Err(ClaimError::Policy(why)),
    }
    ensure!(tx.count_active_in_office(agent.office_id)? < tx.headcount(agent.office_id)?, ClaimError::OfficeFull);
    let claim = tx.insert_or_promote_claim(...)?;            // unique indexes backstop: second racer gets Constraint -> AlreadyClaimed
    let run   = tx.insert_run(Starting, claim.id, ...)?;
    tx.update_card(card.id, Active, rev + 1)?; tx.append_card_event(...)?;
    tx.commit()?;
    Ok(Started { claim, run })                               // caller spawns the process AFTER commit
}
```

After commit the `Dispatcher` asks `SessionSupervisor` to launch the run. If the process fails to start, the supervisor reports `LaunchFailed`, and the Dispatcher runs `release_claim(reason)` which returns the card to `queued` (or `blocked` after N failures) in a second transaction. **Boot reconciliation** (runs once, before the Dispatcher accepts work): every run in `starting|running` whose epoch != current boot epoch becomes `interrupted`, its claim becomes `held(reason=crash)`, its leases are voided, and a checkpoint with reason `restart` is written. The boss sees the card paused with its assignee, consistent with the proposal's shift/restart rules.

### Dispatcher

```
events that wake it:  card created/queued · handoff arrives · worker freed (run ended, claim released)
                      · headcount/duty change · connection becomes ready · shift opens · boss assigns · lease granted
                      ─────────────────────────────────────────────────────────────────────────
for each office with queued cards (order: priority desc, created asc):
   for each free, on-duty, eligible worker (skills ⊇ required, connection ready):
        r = store.claim_and_start(auto)        # the transaction decides, not this loop
        Started        -> supervisor.launch(run)
        ReserveOnly    -> store reservation + notifications.push("card X reserved for Ana, approve to start")
        OfficeFull|AlreadyClaimed|Stale -> next
```

"Workers claim" is implemented as **one central dispatcher that offers cards to workers**, not as N independent worker loops racing. The partial unique indexes still make a stray second writer (manual assign, leader action, MCP tool) safe. The manual path calls the same `claim_and_start`/`reserve` with `origin=boss|leader`; a reservation promotes to `active` the moment worker is free and the office has capacity (a wakeup event, not polling).

`DispatchPolicy::admit(trigger, connection, caps)` in `company-domain`:

| Trigger | Condition | Result |
|---|---|---|
| `auto` / `schedule` | `caps.interactive_only` | `Reject` for schedule; `ReserveOnly("interactive")` for auto |
| `auto` / `schedule` | `caps.unattended == Forbidden` | same as above |
| `auto` | `RequiresOptIn` and `!connection.unattended_ok` | `ReserveOnly("unattended off")` + boss notification |
| `boss` (interactive start) | connection `ready` | `Start` |
| any | connection not ready | `Reject("connection not ready: <next action>")` |
| any | host of `agent.model` unreachable | `Reject`/queue with reason; **never** substitute another host or provider |

Interactive-only providers: the card carries context and links to the session the boss drives; the runtime never injects agent-authored text as a prompt into those sessions (provider terms).

### Permission pause in an unattended run

```
SessionActor: Control::PermissionRequested (run.trigger != boss-interactive)
  -> reducer: work -> perm              -> notification "needs you"      (UI: ask event as today)
  -> claim.state active -> held(permission); run.status = paused
  -> release turn ticket + any request leases (scheduler frees the slot, queue advances)
boss answers -> actor resumes; must re-acquire a TurnTicket (may queue visibly: "waiting for model")
             -> claim.held -> active ; the process was never killed unless the provider cannot wait (check per adapter)
```

---

## 6. Inference Scheduler

### 6.1 Model

- **Pool** (`gpu_pools`): `resident_limit` (1 on the RTX 5070) and `concurrency`. Hosts reference a pool, so two endpoints on one GPU share limits. Default `concurrency` = probed llama.cpp slot count (`-np`/`/props` total slots, verify), user-overridable.
- **Model identity** = `(host_id, model)`. There is no fallback edge in the code path: a run's model is bound at hire; if its host is down the run's tickets stay queued/blocked. "No silent cloud fallback" holds by construction, not by policy.

### 6.2 Pure core

```rust
pub enum SchedInput {
    Want   { ticket: Ticket, pool: PoolId, model: ModelId, run: RunId, kind: TicketKind },   // Turn | Request
    Done   { ticket: Ticket },                       // generation ended, cancelled, run exited, permission pause
    Probe  { pool: PoolId, resident: Vec<ModelId>, healthy: bool },
    Loaded { pool: PoolId, model: ModelId, ok: bool },
    Tick(Instant),
}
pub enum SchedOutput {
    Grant { ticket }, Queued { ticket, position, reason: QueueReason },     // reason: Concurrency | SwitchPending{from,to} | HostDown | Loading
    BeginSwitch { pool, from, to },  Load { pool, model },  Revoke { ticket, why },
}
pub fn step(pool: &mut PoolState, input: SchedInput, now: Instant) -> Vec<SchedOutput>;
```

Policy (all property-testable with a virtual clock):

1. Grant when `model` is resident (or `resident.len() < limit`), the pool is not draining that model, and `granted < concurrency`.
2. If the head-of-queue wants a different model and the pool is full, mark **switch pending**: from then on **no new tickets are admitted for the resident model** (no barging, prevents starvation), existing tickets drain.
3. When the resident model has zero granted tickets: `BeginSwitch` -> `Load` -> wait for `Loaded{ok}` (probe confirms the model is actually resident) -> grant waiters for the new model in FIFO order up to `concurrency`.
4. Fairness cap: after `max_consecutive_grants` or `max_dwell` on one model with a different model waiting, force a switch-pending even if more same-model waiters exist.
5. `Done` is idempotent (RAII drops, run exit, cancel and watchdog may all fire).
6. **Reconciliation**: on boot, all journal leases with `epoch != current` are marked `released(restart)`, and pool state is seeded from a live probe of the host, not from memory. A watchdog revokes a granted ticket whose owner run is gone. `Probe` showing a different resident model than the scheduler believes (an external client loaded one) marks the pool `external_change`, surfaced in the UI, and re-plans.
7. `Probe{healthy:false}`: no new grants, queued tickets keep waiting (visible "host unavailable"), granted tickets are left to fail naturally.

### 6.3 Where admission happens: tickets + gateway (D9)

```
SessionActor wants to send a turn to a run bound to (host, model):
   1. TurnTicket: scheduler.Want(kind=Turn)         <-- long waits happen HERE, before the prompt is sent,
        queued? UI shows "waiting for <model> (switch pending: <other> draining)"           cancellable, no HTTP timeout
        granted -> adapter.send(turn)
   2. During the turn the agent calls the model through the Gateway, Authorization: Bearer <run token>
        Gateway: token -> run -> (host, model); require the run holds a granted TurnTicket for that model
                 acquire RequestLease (kind=Request) -> proxy (stream passthrough) -> release on body end/drop/abort
                 over-concurrency requests wait briefly (hold the connection); unknown/foreign token -> 401; wrong model -> 409
   3. Turn ends / is interrupted / permission-paused / run exits  -> Done(TurnTicket)
```

Why both: gateway-only puts the long wait inside an agent's HTTP request and agent clients (OpenCode) time out or retry mid-switch; adapter-only cannot see mid-turn request concurrency and can be bypassed by anything holding the base URL. The drain unit is therefore the **turn**: a model switch waits for in-flight turns on the old model to finish (their requests keep being admitted while draining), and no new turns are admitted. Trade-off: switch latency is bounded by the longest turn; the boss can interrupt it from the board. For providers without `base_url_override` (Claude, Codex, Antigravity are cloud) the scheduler is not involved at all; the inference scheduler applies to local/OpenAI-compatible hosts reached through OpenCode. For an **externally managed** host (existing llama.cpp router), TheCompany only limits its own traffic; recommend (and detect in the connection check) the router's `--no-models-autoload` so a bypassing client fails instead of evicting a model mid-generation (reported LRU/mutex race in router eviction). The gateway is the only endpoint handed to agents; the real host URL never reaches agent config.

Gateway implementation: `axum`/`hyper` on `127.0.0.1:0`, `reqwest`/`hyper` client **only to configured host URLs** (the single place outbound inference traffic originates, which keeps the "no outbound calls except configured endpoints" rule checkable), SSE passthrough, per-token request logging without bodies.

### 6.4 Host probing (LOW-MEDIUM, spike required)

`/models` and `/v1/models` list models and status, `/props` and `/slots` expose slots, router mode adds explicit load/unload routes (`POST /models/load`, `POST /models/unload` per community sources). `--models-max` defaults to 4 (0 unlimited), `--no-models-autoload`, `--models-memory-margin` exist in the official option table. Exact status values and load semantics were **not** confirmed from the official page (it truncates); verify against the installed build in the inference phase before committing the `Loaded` contract.

---

## 7. Card-Scoped Agent Interface (D10)

```
 launch of run R (card C, agent A, role worker|leader)
   token = random 256-bit, kept in an in-memory map { token -> (R, C, A, role, claim_epoch) }   (never in SQLite/logs)
   MCP config handed to the provider at launch:
     Claude  : --mcp-config '{"mcpServers":{"company":{"type":"http","url":"http://127.0.0.1:P/mcp","headers":{"Authorization":"Bearer <t>"}}}}'
     ACP     : session/new.mcpServers=[{type:"http",...}] if mcpCapabilities.http, else {command:"company-runtime",args:["card-mcp-stdio"],env:{COMPANY_TOKEN:...}}
     Codex   : config override / config.toml entry (M3)
 agent ──JSON-RPC/HTTP──► CardMcp (127.0.0.1 only; Host+token checked) ──► CardService trait ──► Dispatcher/Store
```

Tools (worker): `card_get` (own card, route, acceptance, last handoff notes), `card_comment`, `card_attach_result` (link or file under the worktree; **diffs are computed by the runtime from the worktree/branch**, not trusted from the agent), `card_request_handoff {done, remaining, next_office?, reason?}` (validated against `card_route`; a route change requires `reason` and is audited), `card_block {question}` (raises a boss notification). Leader adds `card_create` (own office/project scope, rate-limited). **Not exposed**: claims, WIP, other cards, hosts, connections, secrets, filesystem, settings, permission answers.

Properties: token is bound to run, card and claim epoch (`revoked` at run end, claim release, shift close, reassign); it is minted again at every (re)launch; the server rejects any request whose Host is not `127.0.0.1:<port>`; handlers validate sizes and enums with the same limits as `server/messages.ts`; everything written is stored as untrusted text and rendered through the sanitising renderer. Tool results returned **to** agents wrap prior agents' notes in explicit untrusted-data delimiters (a handoff note is a cross-agent prompt-injection channel).

Upstream precedent: `server/mcp.ts` already serves per-session scoped tools over Streamable HTTP with `sessionMcpKey` = HMAC(secret, `mcp:<session>`) and `for: ['session'|'external'|'messenger']` tool gating. Port the **pattern** (scope tags per tool, key per principal) but switch to revocable random tokens in the `Authorization` header so URLs/logs never carry them. The existing tools (`create_session`, `create_trigger`, `answer_permission` ...) are **not** ported to the agent surface; the boss-facing equivalents are typed Tauri commands.

---

## 8. Trust Boundaries

```
 ZONE A  Rust runtime (trusted, owns spawn/fs/db/keyring)
   ▲ typed commands (validated like server/messages.ts)         ▲ loopback + bearer token
 ZONE B  Bundled webview (trusted code, but displays untrusted data)      ZONE D  Agent CLIs (user's own, semi-trusted)
   ▲ renders as data: sanitised markdown, escaped diffs, CSP                │ stdout/stderr = untrusted bytes
 ZONE C  Untrusted content: agent output, repo files, web pages, handoff notes, attachments, published HTML bundles
```

| Boundary | Rule |
|---|---|
| Webview -> Rust | Only typed custom commands: `rt_send(ClientMessage)`, `rt_subscribe(cursors, Channel)`, `rt_unsubscribe`, `pick_folder`. Listed in `AppManifest` so `allow-*` permissions exist and only `capabilities/main.json` (window `main`) grants them. **No** `fs`, `shell`, `http`, `sql`, `opener`-with-arbitrary-URL permissions. Every `ClientMessage` is validated (length caps, enums, paths through `Workspace`). |
| Channels/events have no ACL | Tauri docs: events and channels lack capability control. So never put secrets on them; `rt_subscribe` checks the calling `Webview` label is `main`; payloads are those the boss may see anyway |
| Webview XSS | Treat as boss-level compromise of **the app's own commands only**: hence the tiny command surface, strict CSP (`script-src 'self'`, no `unsafe-eval`, no inline), adversarial tests for `mdToHtml`/`highlighted` (CONCERNS: `dangerouslySetInnerHTML` in `Prose.tsx`, `DiffBlock.tsx`) become **release-blocking** |
| Agent-published HTML (`/pages`, artifacts) | Render in a sandboxed iframe (`sandbox` without `allow-same-origin`/`allow-top-navigation`) on a distinct custom-scheme origin that matches **no** capability; never in the main webview DOM |
| Remote origins | None are given capabilities. S0's Node-URL window has no IPC by default; keep it that way |
| Agent -> Rust | Only through the gateway (model traffic) and CardMcp (card tools), both on `127.0.0.1`, bearer token per run, Host check. Process output: cap line length and event rate; ids from the provider (`requestId`, tool ids) are only looked up in the actor's own pending tables; paths in events (diff paths, stored files) are resolved with `resolve_inside` before being served |
| Subprocess launch | Runtime-only. Argv built in Rust from typed fields, **never `--tools`**, no `bypassPermissions`/`dontAsk` modes (constant set, tested), env from an allowlist (`environment.ts` port), folder-trust check before hooks/`.mcp.json` (`trust.ts` port, enforced server-side), process group kill |
| Secrets | OS keyring via a `Keyring` trait (Secret Service on Linux; if none, memory-only with a startup warning as upstream). Handed to a session only through the `os-secret` helper pattern; never in SQLite, logs, checkpoints, Archive |
| Network | Outbound only from: `inference` (configured hosts), `memory` (Sage endpoint, M4), and the provider CLIs themselves. Enforce with a CI grep/`cargo deny` rule on `reqwest`/`hyper-client` use outside those crates (upstream suggested the same lint for `fetch(`) |
| Cross-agent prompt injection | Card text from other agents is data, delimited and attributed; unattended is opt-in per connection; interactive-only providers never receive agent-authored prompts; a handoff cannot raise a worker's permissions or tools |
| Boss-only actions | Permission answers, unattended toggles, trust grants, hire/fire, route overrides outside a handoff: reachable only through Zone B commands, never through CardMcp |

---

## Architectural Patterns

### Pattern 1: Strangler facade in the host
**What:** the new host owns the front door (`Router`), forwards unported message types to the old backend, and ports handlers one at a time.
**When:** the old backend's auth model cannot be used by the new frontend origin (true here: `SameSite=Strict` cookie + Origin check).
**Trade-offs:** + UI changes once; + the old Node server stays a dev oracle for differential tests. - merged `hello` snapshot and merged session list during the overlap; - the Rust WS client must replicate pairing.

### Pattern 2: Pure core, thin async shell
**What:** reducers/schedulers/policies are plain functions over data (`reduce`, `DispatchPolicy::admit`, `step`), with time as an input; shells do IO.
**When:** anything that is hard to test with real processes (claims, scheduler, shifts, limit pause).
**Trade-offs:** + the existing `session-state.ts` already proves this works for the team; - some boilerplate converting results to side effects.
```rust
pub fn reduce(ctx: MachineContext, input: MachineInput) -> MachineContext { /* port of session-state.ts, 66 lines, same tests */ }
```

### Pattern 3: Single writer + DB-level invariants
**What:** all mutations go through one writer thread with `BEGIN IMMEDIATE`; invariants also exist as partial unique indexes.
**When:** SQLite, many async tasks, rules like "no double claim".
**Trade-offs:** + correctness doesn't depend on every caller being careful; - writes serialise (irrelevant at this scale).

### Pattern 4: Outbox for side effects
**What:** commit intent (run `starting`) then perform the effect (spawn); reconcile at boot.
**When:** a DB change must be followed by an irreversible action (spawn, kill, send).
**Trade-offs:** needs the reconciliation pass; it removes the "held transaction across spawn" and "spawned but not recorded" failure modes.

### Pattern 5: Capabilities as data
**What:** adapters declare `Capabilities`; UI and `DispatchPolicy` branch on data, never on `provider == Claude`.
**When:** more than two providers with different rules.
**Trade-offs:** capability probing and per-version overrides are real work; it keeps provider quirks out of the Dispatcher and UI.

### Pattern 6: Differential testing against the legacy oracle
**What:** run the same recorded input through Node and Rust, compare normalised JSON.
**When:** S3 normalizer port and any later ported module with a Node twin.

---

## Data Flow

### Request flow (boss sends a message to a Rust-engine session)

```
Composer ─► transport.send({t:'send',...}) ─► invoke rt_send ─► Router ─► SessionSupervisor ─► SessionActor
   (MAX_TEXT checked)        (typed, validated)                                   │ adapter.send(turn)
                                                                                  ▼
UI store ◄─ Channel<ServerMessage> ◄─ EventBus (seq, JSONL append) ◄─ AdapterEvent::Ui ◄─ provider stdout
Feed/Room re-render                  ▲ coalesced deltas                  │ Control(...) ─► reducer ─► SessionInfo/state
```

### Company flow (card claimed, worked, handed off)

```
Boss/leader creates card ─► Store(card queued, route [Eng, Quality]) ─► Dispatcher wake
Dispatcher ─► claim_and_start (tx) ─► Started{claim, run} ─► Supervisor.launch ─► TurnTicket? (local model) ─► adapter.send
Agent works in worktree ─► CardMcp.card_attach_result / request_handoff ─► Store: artifact(diff by runtime), handoff, card -> queued@Quality
                                                       └► claim released (worker free) ─► Dispatcher wake ─► next worker in Quality claims
Board delta (CompanyDelta rev n) ─► UI
```

### State management (client)

```
CompanySnapshot(rev) ─► useCompany store ─► CompanyDelta(rev+1..) ; gap => request snapshot
OfficeEvent per run  ─► useSessions (existing) with lastSeq cursor ; reconnect => resubscribe(cursors) replays from the JSONL log
```

---

## Scaling Considerations

Single operator, one machine. "Scale" means concurrent runs and board size, not users.

| Scale | Adjustment |
|-------|------------|
| 1-10 live runs, 1 GPU | Defaults hold. Live-process cap (`OFFICE_MAX_LIVE` equivalent) and a global cap on browsers |
| 10-30 live runs, 100s of cards | Coalesce streaming deltas harder; paginate board snapshot; index `cards(current_office_id,state)`, `claims` partial indexes already cover hot queries |
| Many projects/hosts | Per-pool scheduler tasks; probe loops with jitter; separate read connections |

First bottleneck is webview rendering of the room plus streaming deltas in WebKitGTK, not the runtime. Second is disk (JSONL logs, worktrees, `target/`): apply the disk-hygiene rules to worktrees too (reclaim on card done).

---

## Anti-Patterns

### Anti-Pattern 1: Dual-write during the strangler
**What people do:** write crew/settings/sessions to both Node files and SQLite "temporarily".
**Why it's wrong:** divergence bugs that only show after the cut-over.
**Do this instead:** one owner per state (table in 1.5); fresh data dir means no import path is needed.

### Anti-Pattern 2: Claim check in memory, write later
**What people do:** check `free && capacity` under a Rust mutex, then `UPDATE`.
**Why it's wrong:** a second writer (manual assign, MCP tool, crash recovery) bypasses the mutex.
**Do this instead:** transaction + partial unique indexes (D6, section 5).

### Anti-Pattern 3: Holding a lease or claim across a permission prompt or shift close
**What people do:** keep the inference slot while waiting for the boss.
**Why it's wrong:** starves the GPU queue; violates the proposal.
**Do this instead:** `held` claim + released tickets; re-acquire on resume.

### Anti-Pattern 4: Gateway-only admission
**What people do:** hold HTTP requests during a model switch.
**Why it's wrong:** agent HTTP client timeouts/retries during a long load or other-model drain.
**Do this instead:** turn tickets before sending the prompt, gateway for enforcement (D9).

### Anti-Pattern 5: Provider checks scattered in call sites (`if provider == "antigravity"`)
**Why it's wrong:** the proposal requires the same rule at dispatch, reassign and trigger time.
**Do this instead:** `Capabilities` + `DispatchPolicy::admit()` only.

### Anti-Pattern 6: Re-creating `sessions.ts` in Rust
**What people do:** one `Runtime` module with sessions, limits, worktrees, queue, browser, persistence.
**Why it's wrong:** it is the stated top tech debt (1438 + 1355 lines).
**Do this instead:** actor per session; separate `limit_pause`, `worktree_prep`, `relaunch`, `idle_reaper` modules; a ~600-line soft cap per file in review.

### Anti-Pattern 7: Exposing generic plugins to the webview (`tauri-plugin-sql`, `fs`, `shell`)
**Why it's wrong:** webview XSS (agent output is untrusted) becomes arbitrary SQL/file/exec.
**Do this instead:** typed commands only (section 8).

### Anti-Pattern 8: Extending wire `SessionState` or `OfficeEvent` for company concepts
**Why it's wrong:** both ends and the "À toi" queue must change in lockstep; replayed logs get polluted.
**Do this instead:** separate company vocabulary (1.3 rule 6, 7).

### Anti-Pattern 9: Trusting agent-reported diffs or card state
**Do this instead:** the runtime computes diffs from the worktree and applies state transitions itself; the agent only *requests*.

### Anti-Pattern 10: Using Sage/semantic memory as state of record
**Do this instead:** SQLite checkpoints are authoritative; Sage is a synced, best-effort summary with `sage_state` (M4).

---

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Claude Code CLI | stdio stream-json, `--permission-prompt-tool stdio`, `--mcp-config` | Undocumented flags; versions 2.1.301-2.1.325 verified upstream; refresh fixtures when it changes |
| OpenCode / Antigravity | `opencode acp` / `agy acp`, ACP over stdio | Pin the Rust ACP crate; Antigravity interactive-only |
| Codex | `codex app-server` stdio JSONL | Version-matched generated schema; no WS transport; M3 |
| llama.cpp router | HTTP via Gateway; probe `/models`,`/props`,`/slots` | `--models-max 1` is a second line of defence, not the scheduler |
| FreeToken / remote OpenAI-compatible | Same Gateway path via OpenCode config | Each is a `model_host` with its own pool |
| Sage (M4) | MCP for sessions, REST evaluated for Rust writes; outbox with `sage_state` | Offline-tolerant |
| GSD Core (M4) | Per-project pinned install in workspace; artifacts linked to cards | TheCompany still owns claims/capacity |
| OS keyring | `Keyring` trait, Secret Service implementation | Fallback: memory-only + warning |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| UI <-> runtime | `Transport` (commands + one Channel) | Cursor-based resubscribe |
| Router <-> LegacyBridge | WS client with pairing cookie | Temporary, deleted at S5 |
| Dispatcher <-> Store | async API over writer thread | Only the Dispatcher claims |
| Dispatcher <-> Supervisor | `launch(run)` / `RunEnded` events | Outbox pattern |
| SessionActor <-> Scheduler | `Want/Done` tickets over mpsc | Visible queue state emitted as events |
| Gateway <-> Scheduler | request leases keyed by run token | Requires a granted turn ticket |
| CardMcp <-> Dispatcher/Store | `CardService` trait | Role-filtered tool set |

---

## Build Order and Suggested Phases

### Dependency graph

```
protocol split + Transport seam (S1) ───────────────────────────────┐
Tauri shell over Node (S0) ──► WebKitGTK/NVIDIA spike (gate)        │
office-protocol ──► provider-claude + normalizer parity (goldens) ──┼─► SessionActor/Supervisor ─► Router+TauriTransport (S2/S3) ═ M1 gate
company-domain ──► company-store (claim tx, schema, tests) ─────────┤
                                  │                                  ▼
                                  └──► Dispatcher + DispatchPolicy ─► Company UI (board, hire, onboarding) ─► CardMcp + worktree diff ═ demo path
provider-acp (OpenCode) ──┐                                          │
inference scheduler core ─┴─► Gateway + tickets ─► permission-pause/lease release ─► capacity UI ═ M2 GPU demo
crew/settings native ─► (needed by hiring)      triggers native ─► automation room          Node removal ◄─ browser, keyring (M3 gate before packaging)
```

Hard dependencies: schema ids and claim semantics precede everything company-facing; the Dispatcher needs a session launcher but can use `FakeProvider` until the Claude adapter lands; the scheduler core is independent of adapters (pure) but its integration needs `SessionActor` tickets and the permission-pause mechanism; hiring UI needs crew/settings ownership moved to SQLite.

### Suggested phase order (about 8 weeks to the M0-M2 demo, starting early December 2026)

| Phase | Weeks | Scope | Gate / exit |
|-------|-------|-------|-------------|
| **1. Baseline, shell, seams** (M0 + start of M1) | 1 | Record upstream baseline; split `shared/protocol.ts`; `Transport` + `mediaUrl`/`upload` seam (S1); `src-tauri` window over Node (S0); Cargo workspace + CI (`check`, `clippy`, `cargo test`, existing 4 npm gates); golden fixtures from the Node normalizer | Room renders in WebKitGTK at target fps on the NVIDIA box (else decide env flags/renderer fallback now); UI behaves identically behind `WsTransport` |
| **2. Rust session runtime** (M1) | 2-3 | `office-protocol`, `provider-claude` (+ parity with goldens), `SessionActor`, EventBus + JSONL, `Router` + `LegacyBridge` + `TauriTransport`, worktrees/paths/env/trust ports, limit-pause, boss-interactive Claude session lifecycle | M1: start/stream/permission/cancel/resume on Rust; goldens green; one signed-in manual run; webview reload resyncs |
| **3. Company core (headless)** | 3-4 (parallel to 2 if possible) | Schema + migrations, `company-domain` (policy, rules), claim/reserve/handoff/WIP transactions, boot reconciliation, `FakeProvider` + scenario harness, concurrency/property tests | The proposal's acceptance bullets (2 workers -> max 2 jobs across projects, double-claim race, skip-column handoff, restart survival) pass **without any UI** |
| **4. Company UI + workflow** | 4-6 | Crew/settings to SQLite, boss-first onboarding, `ConnectionProbe`, offices/board/filters, hire (catalog CVs, snapshots, custom), cards, manual assignment, handoff UI, CardMcp + runtime-computed diffs, Claude as Engineering/Quality workers | Demo A: Engineering -> Quality skipping Design, two projects in parallel, restart survival |
| **5. OpenCode + inference scheduling** | 5-7 | `provider-acp` (OpenCode), `InferenceScheduler` core + tickets + Gateway, probe, capacity/queue UI, permission-pause with lease release, reconciliation | Demo B on the RTX 5070: same-model sharing, visible queued switch with drain, cancel releases capacity |
| **6. Rooms, hardening, demo** | 7-8 | Break room + automation room on Rust (triggers native), minimal secrets story (memory-only + warning if keyring not done), CSP/adversarial render tests, demo script as automated scenario, buffer | M0-M2 demo; Node still present only for browser/vault if not yet ported |
| **7. Providers, release gate** (M3) | after demo | Codex adapter, Antigravity ACP + interactive-only policy, FreeToken/remote via OpenCode, scheduled run + restriction tests, keyring, **browser port**, **Node removal**, .deb/.rpm, notices | No Node in package; provider restriction tests at dispatch/reassign/trigger |
| **8. Plan, remember, resume** (M4) | after M3 | Kickoff + GSD, Sage client + outbox, Archive room, ShiftController + checkpoints (tables exist since phase 3) | Shift close/reopen with Sage offline |

Ordering rationale:

- Phase 3 is deliberately **independent of the UI and of real providers**: it is the highest-risk new logic and the heart of the "core value" (no double claims, no overload). It can overlap phase 2 if work is parallelised; if serial, do phase 2 first because it unblocks real sessions and the M1 gate.
- Checkpoints, `held` claims and shift tables are in the **phase 3 schema** even though shifts ship in M4: permission pause in phase 5 reuses the same hold mechanism, so late schema change is avoided.
- Browser and Node removal are scheduled after the demo on purpose (D12). If the January date is at risk, cut in this order: browser port, keyring, automation-room parity details, then catalog breadth. Do **not** cut the headless claim tests or the Claude normalizer parity.

---

## Research Flags for Phases

| Phase | Flag | Reason |
|-------|------|--------|
| 1 | Needs a **spike** | WebKitGTK (not Chromium) on NVIDIA/Wayland: known blank/slow rendering reports exist (e.g. dmabuf renderer workarounds); canvas room fps, fonts, CSP. LOW-MEDIUM confidence, unverified here |
| 2 | Standard + goldens | Port is mechanical with the oracle; the risk is unknown CLI drift: record fresh fixtures from the installed `claude` first |
| 3 | Standard patterns | SQLite concurrency is well understood; use the test plan (proptest with N concurrent claimers) |
| 4 | UI design | Board/hiring UX not researched here; CV catalog content/licensing needs its own pass |
| 5 | **Deeper research** | OpenCode via ACP against the local router: how it sets `base_url`/`apiKey`, its HTTP timeouts and retry on 5xx, tool-wait behaviour; llama.cpp router load/unload endpoints, status values, slots per model; whether turn-level drain is acceptable in practice |
| 5 | ACP crate | Pin version, check `request_permission`, `session/cancel`, `loadSession` handling in the pinned release (docs page did not show them) |
| 7 | Deeper research | Codex approval method names (`item/commandExecution/requestApproval`, `item/fileChange/requestApproval` seen in third-party summaries only), `account/login/start`, Antigravity `agy acp` capabilities and terms |
| 8 | Deeper research | Sage REST signing vs MCP, offline outbox semantics |

## Open Questions (decide before or during phase 3)

1. **One office per agent?** Recommended yes (unique index). It makes "WIP = headcount" structural. Multi-office agents would need shared-worker accounting.
2. **Reservations per worker**: recommended max one, not counted in WIP. A leader assigning a second card to a worker with a reservation should be rejected or explicitly replace.
3. **Manual assignment target**: recommended that assignee must belong to the card's current office; "boss company-wide" = may assign any card in any office, not lend workers across offices.
4. **Leader count per office**: one (unique index) vs several.
5. **Does `held` for shift close count toward WIP?** Recommended yes while the claim exists (the worker is not free), but the office is closed so it admits nothing anyway.
6. **Detached "out windows"** (`src/net/out.ts`, BroadcastChannel, Electron preload `putBack`): not named in the proposal's scope; decide keep (needs Tauri multi-window + same-capability scoping) or drop.
7. **Is `runtime-dev` (loopback WS) acceptable as an unshipped dev/e2e tool**, or must UI e2e use the Tauri driver only? Recommended: keep it unshipped; it keeps a second IPC surface out of the package.

## Sources

- Project: `.planning/PROJECT.md`, `docs/TheCompany-Project-Proposal.md`, `.planning/codebase/{ARCHITECTURE,STRUCTURE,CONCERNS}.md`; code read: `server/session-state.ts`, `server/session-log.ts`, `server/mcp.ts`, `server/claude-process.ts`, `server/normalizer.ts`, `shared/protocol.ts`, `src/net/connection.ts`, `desktop/main.ts` (HIGH, primary)
- Tauri 2 calling the frontend, channels vs events (ordered, typed, no capability control): https://v2.tauri.app/develop/calling-frontend/ (HIGH)
- Tauri 2 capabilities (remote origins need explicit `remote` blocks; custom commands scoped via `AppManifest`): https://v2.tauri.app/security/capabilities/ (HIGH for the base rule; release-note detail about remote-origin ACL via search snippet, MEDIUM)
- ACP overview and session setup (`session/new` with `cwd`+`mcpServers`; stdio MCP mandatory, http/sse gated by `mcpCapabilities`; `session/load` needs `loadSession`; `session/resume` needs `sessionCapabilities.resume`): https://agentclientprotocol.com/protocol/overview , https://agentclientprotocol.com/protocol/session-setup (HIGH)
- ACP Rust SDK `agent-client-protocol` 5.6.1 docs (v1 stable, `unstable_*` features, `process` feature): https://docs.rs/agent-client-protocol/latest/agent_client_protocol/ (MEDIUM; permission/cancel API not shown on the page)
- Codex App Server (stdio JSONL default, WebSocket experimental, `initialize`/`initialized`, `thread/*`, `turn/*`, `item/*`, schema generation per version): https://learn.chatgpt.com/docs/app-server (HIGH for the documented parts; approvals/auth sections not read)
- llama.cpp server README options (`--models-max`, `--no-models-autoload`, `--models-memory-margin`, `/slots`, `/props`, `-np`): https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md (MEDIUM; router endpoints truncated) ; router load/unload routes and eviction race reports from community posts and issues (LOW)
- SQLite WAL + `BEGIN IMMEDIATE` guidance and rusqlite `TransactionBehavior::Immediate`: https://www.sqlite.org/wal.html , https://www2.sqlite.org/lang_transaction.html , https://docs.rs/crate/rusqlite/latest (MEDIUM-HIGH)

---
*Architecture research for: TheCompany (Open Space fork -> Tauri 2 + Rust runtime + company workflow)*
*Researched: 2026-12-03*
