# Project Research Summary

**Project:** TheCompany (Open Space fork: Tauri 2 shell + Rust runtime + company-of-agents layer)
**Domain:** Local-first Linux desktop control plane for coding-agent CLIs (Claude Code, OpenCode/ACP, Antigravity `agy acp`, Codex App Server) with Kanban, offices, claims, and local GPU inference scheduling
**Researched:** 2026-12-03
**Confidence:** MEDIUM overall (HIGH on stack versions, domain/claim design, and trust model; MEDIUM on provider protocols; LOW-MEDIUM on llama.cpp router behaviour and WebKitGTK on the RTX 5070, both must be spiked)

## Executive Summary

TheCompany is a single-operator, local-only desktop app that wraps user-installed agent CLIs in a supervised "company". Offices are Kanban columns and capacity units. Workers are hired agents bound to a provider and model. Cards move between offices with recorded handoffs. The inherited Open Space room UI (React/TS, pixel-art canvas, ~15 fps) is reused; Electron and the Node bridge are replaced by a Tauri 2 shell over a Rust runtime that owns subprocesses, SQLite state, claims, and inference admission. Existing orchestrators either lack an org/capacity model or lack local-first, subscription-aware dispatch. The niche TheCompany can own is local GPU residency scheduling across agent sessions, plus provider eligibility as a computed, legible rule.

The recommended approach is to build in four steps:
1. A headless, testable Rust core: `company-domain` for pure rules, and `company-store` for SQLite with one writer thread and `BEGIN IMMEDIATE` claim transactions backed by partial unique indexes.
2. A Claude Code adapter, proven by golden-fixture parity against the existing Node normalizer.
3. The company workflow: offices, cards, claims, reservations and handoffs.
4. OpenCode plus an inference scheduler with a loopback gateway.

The Node server stays runnable as a parity oracle and demo fallback until the release gate.

Key risks are policy and platform, not novelty:
1. **Antigravity `agy acp` on consumer sign-in must be human-driven.** The maintainer's reading is stricter than the written terms, so one `dispatch_guard` must gate every path that can start a prompt.
2. **Claude subscription use via `claude -p` is volatile in policy.** The account-wide rate limit makes unattended fan-out fragile, so rate-limit state belongs to the connection.
3. **WebKitGTK on NVIDIA/Wayland is the biggest rendering risk.** On the RTX 5070 with driver 620.70, it needs a written go/no-go spike in phase 1.

## Key Findings

### Recommended Stack

- **Toolchain:**
  - Rust floor 1.92 (tauri 2.13); the dev box has 1.100.
  - Keep React 19, Vite, Zustand, CodeMirror and Lucide.
- **Shell:** `tauri` 2.13.0 + `tauri-build` 2.8.0 (`.deb`/`.rpm`). Do not adopt the Tauri 3 alpha.
- **Processes:** `tokio` 1.54, `tokio-util` 0.7, `process-wrap` 11 (process groups), `rustix` 1.1. Avoid `PR_SET_PDEATHSIG`.
- **SQLite:** `rusqlite` 0.43 (bundled) + `tokio-rusqlite` 0.10 + `rusqlite_migration` 2.9. Use a single writer, WAL, STRICT tables and partial unique indexes. Not `sqlx`.
- **Provider adapters:**
  - `agent-client-protocol` ~5.6 (v1 only) behind our own `AcpSession` wrapper, for OpenCode and Antigravity.
  - Claude and Codex use in-house fixture-driven adapters.
- **Card-scoped MCP server:** `rmcp` 3.12, as a stdio shim that re-uses the app binary over a 0600 Unix socket.
- **Gateway:** `reqwest` 0.13 (`.no_proxy()` for loopback) + `axum` 0.8.
- **Time and cron:** `jiff` 1.1 + `croner` 5.0. Not `chrono-tz`, not `tokio-cron-scheduler`.
- **Credentials:** `keyring-core` 1.1 + `zbus-secret-service-keyring-store` 1.0 (`rt-tokio-crypto-rust`), with calls inside `spawn_blocking`.
- **Wire types:** `ts-rs` 12 for new company wire types, with a CI dirty-diff check. Not `tauri-specta` (RC).
- **Tests:** `cargo nextest`, `insta`, `proptest` (claim/WIP invariants), `tokio::time::pause()`, `cargo deny`/`cargo audit`.

Configuration requirements:
- **WebKitGTK >= 2.46.** Install `libwebkit2gtk-4.1-dev` first; it is missing on the dev box.
- **NVIDIA mitigations**, applied conditionally and in this order, set first in `main()`:
  1. `__NV_DISABLE_EXPLICIT_SYNC=1`
  2. `WEBKIT_DISABLE_DMABUF_RENDERER=1`
  3. `WEBKIT_DISABLE_COMPOSITING_MODE=1`
- **llama.cpp router:** start it with `--no-models-autoload --models-max 1`, an explicit `-np` and `--cache-ram`. The gateway is the only router client.
- **Agent CLI discovery:** the CLIs are not on a default GUI PATH on this machine, so binary discovery is a feature.

### Expected Features

**Must have (M0-M2 demo):**
- **Onboarding (ONB-1 to ONB-7, ONB-8, ONB-10):** readiness checks with next actions, the unattended toggle, and a minimal capability matrix.
- **Organization (ORG-1 to ORG-9):**
  - offices and leaders;
  - catalog hiring with a side-effect-free CV preview, plus custom hire;
  - a versioned snapshot, a seniority label and skill tags per hire;
  - a developer/QA seed catalog.
- **Work (WRK-1 to WRK-14, WRK-16):**
  - board, routes, and handoffs with notes;
  - atomic claims, headcount WIP across projects, and one active job per worker;
  - manual assignment and reservations;
  - auto-claim gated by the unattended toggle;
  - card-scoped publishing, persistence, and waiting reasons.
- **Sessions on Rust (SES-1 to SES-6, SES-8):** the permission queue, pause-for-boss that releases the lease, cancel and resume, and the break room.
- **Inference (INF-1 to INF-7):**
  - a host registry with shared pools;
  - resident-model and concurrency limits, and leases;
  - a queued switch with drain, and reconciliation;
  - no silent cloud fallback.
- **Eligibility (AUT-4, AUT-6):** one pure function with a visible reason, used by claim, assignment, schedule and reopen.

**Should have (M3-M4 or v1.x):**
- Scheduled triggers and an overlap policy.
- Codex and Antigravity adapters.
- Kickoff with pinned GSD Core.
- Working hours, shifts, checkpoints, the Archive, and Sage MCP with an outbox.
- Blockers, a quality-gate hook, review comments and remembered approvals.
- GPU visualisation and team templates.

**Defer (v2+):**
- Plan-to-cards import.
- Skill evals and model-based seniority.
- Webhooks.
- A background scheduler that runs while the app is closed.
- Live multi-agent kickoff.
- A catalog beyond developer/QA.
- macOS and Windows.

**Anti-features (do not build):**
- Storing provider tokens, or auto-installing CLIs.
- Agents moving cards freely, or agent-to-agent chat.
- Auto-yes, `bypassPermissions` or `dontAsk`, or "always allow" written to settings.
- Cloud fallback, or TheCompany starting llama.cpp itself.
- Drag-to-start that skips claim checks.
- Webhook and Linear/Slack/GitHub triggers in v1.

### Architecture Approach

**Strangler migration with a Rust facade:**
- The webview talks to one `Transport`: `TauriTransport` ships, and `WsTransport` is for dev and tests.
- A Rust `Router` forwards unported messages to a `LegacyBridge`, a WebSocket client to Node that holds the pairing cookie. Ownership flips module by module and is never dual-written.
- Sessions flip by an engine flag per new session, with a fresh data dir.

**One UI vocabulary:**
- `OfficeEvent`/`ServerMessage` stays the single UI vocabulary.
- Company data uses new namespaced messages: a `CompanySnapshot` with `rev`, then `CompanyDelta`s.
- Never extend `OfficeEvent` or the wire `SessionState`.

**Runtime design:**
- The runtime crate has no Tauri dependency. It takes injected clock, spawner, HTTP and keyring traits.
- Each run is a `SessionActor`, and only the `Dispatcher` calls `claim_and_start`.
- Provider rules live in `DispatchPolicy::admit()`, fed by `Capabilities` data.
- Processes spawn after the claim commits (outbox style), and boot reconciliation repairs gaps.
- Inference admission has two parts: turn tickets (visible waits before sending) and a loopback request gateway (enforcement). The scheduler core is pure: `step(pool, input) -> outputs`.

**Major components:**
1. `company-domain` (pure): claim/route/WIP rules, `DispatchPolicy::admit`, the scheduler core and shift math.
2. `company-store` (rusqlite): schema, `user_version` migrations, `claim_and_start` on the writer thread, and partial unique indexes.
3. `provider-claude` / `provider-acp` / `provider-codex`: adapters that emit `AdapterEvent::{Ui, Control}` and declare `Capabilities`.
4. `runtime`: Router, SessionSupervisor, Dispatcher, InferenceScheduler, EventBus (seq, JSONL, cursor replay), ConnectionProbe, Automations, and ShiftController (M4).
5. `workspace`: realpath checks, worktrees, the folder-trust gate, the env allow-list, process-tree kill and the keyring trait.
6. `inference` + `card-mcp`: the loopback gateway and the card MCP, with per-run bearer tokens.
7. `src-tauri`: a thin shell (~500 lines) with 3-4 typed commands, one capability file for `main`, and a media URI scheme. No fs/shell/http/sql plugins are exposed to the webview.

### Critical Pitfalls

1. **Antigravity `agy acp` run automatically.**
   - Make `interactive_only` a typed property.
   - One `dispatch_guard(provider, origin)` sits on every prompt path: claim, reassign, reservation promotion, trigger, reopen, break-room resume, kickoff and retry.
   - Never inject card, handoff, kickoff, Sage or GSD text, and take the conservative reading of the terms.
   - Property-test all origins. The guard lands in P3 and the adapter in P5.
2. **Claude subscription fan-out and policy volatility.**
   - All workers share the account's 5-hour and 7-day windows, and programmatic-use billing changed twice in 2026.
   - Mitigations:
     - an off-by-default per-connection toggle, with acknowledgement and an audit record;
     - a rate-limit pause at connection level until `resetsAt`;
     - concurrency of 1-2 per subscription connection;
     - never read or proxy OAuth credentials;
     - the env allow-list blocks `ANTHROPIC_API_KEY` unless API mode is chosen;
     - re-check the terms at each release.
3. **Stream-json parity drift.**
   - Each `control_request` must get exactly one `control_response`. `--permission-prompt-tool stdio` is version-dependent, and resume is keyed by cwd.
   - Mitigations: differential testing against `server/fixtures/*.jsonl`, a fixture-freshness script per CLI version, watchdogs, persisting the cwd, and a version gate (upstream verified 2.1.301-2.1.325).
4. **Orphaned process trees.**
   - tokio `kill_on_drop` only kills the direct child.
   - Mitigations:
     - `process-wrap` process groups;
     - SIGTERM, then SIGKILL, with `wait()`;
     - pid, start time and pgid recorded in SQLite;
     - a boot-time orphan sweep;
     - tests that grandchildren don't survive, including after `kill -9`.
5. **WebKitGTK on NVIDIA/Wayland.**
   - Symptoms: blank windows, DMABUF errors and a silently slow canvas.
   - Phase-1 go/no-go measures frame p95 with 20 sessions, on X11 and Wayland, on the RTX 5070.
   - Mitigations: conditional env workarounds with a documented compatibility setting, cached static layers, and bundled OFL fonts.
6. **Claims and capacity under concurrency.**
   - Use a single writer, and `BEGIN IMMEDIATE` re-reads the card, agent, office and policy inside the transaction.
   - Partial unique indexes back the rules.
   - A multi-threaded race test asserts one claim per card and WIP <= headcount.
7. **llama.cpp `--models-max` is not enforced under concurrency.** It is a TOCTOU race (issue #20137, closed as not planned), and autoload evicts models.
   - The scheduler and gateway are the only router clients, with `--no-models-autoload`.
   - Verify `/models` before dispatch.
   - Never allow two in-flight requests that name different models.
   - Match `-np` to the scheduler's concurrency.
   - Spike in phase 5.
8. **Prompt injection across agents.**
   - Channels: handoff notes, comments, README/AGENTS.md, Sage recall and web pages.
   - Mitigations:
     - per-run tokens bound to one card and role;
     - agent-created cards start in a `proposed` state;
     - handoff text fenced as quoted data;
     - diffs computed by the runtime;
     - red-team fixtures that must fail.
9. **Packaging, PATH and identity.**
   - GUI-launched apps miss the user's PATH, and the identifier drives the data dir, keyring entries and the Wayland app id.
   - Decide the identifier and product name in phase 1.
   - Probe a login-shell PATH, build on the oldest supported base, and test installs on clean VMs.
10. **Scope creep on the demo path.** The browser port (~1,070 lines plus a CDP redesign), Node removal and a full bridge port don't belong before January. Defer them (see Decisions).

Other MEDIUM items (in PITFALLS.md):
- ACP v2 has breaking changes; pin `protocolVersion` 1.
- Codex needs schema pinning and stdio only.
- OpenCode's `small_model` can hit another model.
- GSD `@latest` drifts, and installer hooks can bypass the trust check.
- Sage: enrolment approval, eventually-admitted writes, and a port 8080 clash.
- The keyring can be absent or locked; never fall back silently to plaintext.
- Edge-triggered shift timers.
- Fan-reference assets (Naruto/One Piece costumes, the "Clawd" mascot, an astromech droid) must be removed before release, with a grep-clean gate.

## Implications for Roadmap

Phases follow the dependency chain: contracts and pure rules, then Claude parity, then the company workflow, then inference, then providers and memory. January covers phases 0-6. Node removal and the browser port are a release gate, not a demo requirement.

### Phase 0: Baseline, inventory, guardrails (M0, ~1 week)
**Rationale:** Adversarial sanitiser tests must exist before the webview gets IPC, and the CLI behaviour is documented only in French.

**Delivers:**
- the upstream baseline;
- an English `docs/cli-contract.md`;
- a split `shared/protocol.ts`;
- an asset and licence inventory with zero unknowns;
- adversarial markdown and diff tests;
- golden fixtures from the Node normalizer;
- a decision on keeping the Node server as an oracle.

**Avoids:** Pitfalls 3, 7, 17, A, c.

### Phase 1: Shell, transport seam, graphics gate (M1 start, ~1 week)
**Rationale:** The WebKitGTK/NVIDIA question can change the architecture, so decide it first.

**Delivers:**
- the `Transport` seam, with `WsTransport` behind the existing UI;
- a Tauri window over Node (S0);
- the Cargo workspace and CI;
- the identifier and a product-name constant;
- a capability baseline with no wildcards;
- a written go/no-go: the room at 15 fps with 20 sessions, on Wayland and X11, with the env toggles recorded;
- an IPC replay load test at 20x.

**Research flag:** NEEDS SPIKE, with pass criteria written before the spike.

**Avoids:** Pitfalls 5, 6, 7 (origin decision), 18.

### Phase 2: Rust Claude session runtime (M1, ~2-3 weeks)
**Rationale:** Claude has the richest fixtures, parity de-risks the migration, and it unblocks real sessions. It can run in parallel with phase 3.

**Delivers:**
- `office-protocol`;
- `provider-claude`: argv, stream-json framing and the normalizer port;
- `SessionActor`, and a supervisor with a live cap and idle release;
- an EventBus with JSONL and cursor replay;
- a process-group supervisor with an orphan sweep;
- PATH discovery and the env allow-list;
- `workspace` ports (`paths`, `trust`, `worktrees`);
- a connection-level rate-limit pause;
- the keyring trait;
- `Router` + `LegacyBridge` + `TauriTransport`;
- a fixture-freshness script and a version gate.

**Avoids:** Pitfalls 2, 3, 4, 18, 19, F.

**Gate (M1):**
- start, stream, permission, cancel and resume work on Rust;
- the goldens are green;
- one signed-in run is verified manually;
- a webview reload resyncs.

### Phase 3: Company core, headless (M2a, ~3-4 weeks)
**Rationale:** This is the highest-risk new logic and carries the core value, and it is independent of the UI and real providers. The schema, including held claims, checkpoints and shift tables, is fixed here.

**Delivers:**
- **Schema and migrations:** STRICT tables, WAL and foreign keys, plus partial unique indexes for:
  - one live claim per card;
  - one job per agent;
  - one reservation per agent;
  - one leader per office;
  - one live office per agent.
- **`company-domain` rules:** `admit`, `dispatch_guard`, WIP, routes, handoff validation and reviewer isolation.
- **Transactions:** `claim_and_start`, reserve and promote.
- Boot reconciliation.
- A `FakeProvider` and a scenario harness.
- The `CardService` trait.
- Concurrency and property tests.
- A Sage enrolment spike.

**Avoids:** Pitfalls 1 (guard entry points), 8, 11, 13.

**Gate (all without UI):**
- two workers yield at most two jobs across projects;
- only one of two racing claims succeeds;
- a handoff can skip a column;
- state survives a restart.

### Phase 4: Company UI and workflow (M2b, ~4-6 weeks)
**Delivers:**
- crew and settings moved to SQLite;
- boss-first onboarding;
- a `ConnectionProbe` with next actions;
- offices and the board, with filters;
- catalog hiring (developer/QA, licence-checked), custom hire, snapshots and seniority;
- cards, manual assignment and the handoff UI;
- a `CardMcp` stdio shim, with diffs computed by the runtime;
- Claude as the Engineering and Quality workers;
- waiting-reason badges.

**Demo A:** a card goes from Engineering to Quality, skipping Design, with two projects running in parallel, and survives a restart.

**Research flag:** UI and catalog content need their own pass.

### Phase 5: OpenCode and inference scheduling (M2c, ~3-4 weeks)
**Rationale:** The local GPU is the niche and the highest technical risk. It needs turn tickets, permission-pause lease release and the claim path.

**Delivers:**
- **`provider-acp`:** a generic client and an OpenCode profile (`current_dir`, plus a watchdog for child-session permissions and the `question` tool).
- **Per-run OpenCode config:** `baseURL` points at the gateway, `model` and `small_model` are the leased model, and there is no second provider.
- **Scheduling:** the `InferenceScheduler` pure core and turn tickets.
- **Gateway:** a bearer token per run, SSE passthrough, and lease release when the body is dropped.
- A host registry and a llama.cpp probe.
- A queue and model-switch UI.
- Lease release on permission pause, and lease reconciliation on boot.

**Avoids:** Pitfalls 9, 10, 12, E.

**Research flag:** NEEDS DEEP RESEARCH/SPIKE:
- OpenCode base URL override and timeouts;
- router status values and load semantics;
- switch latency;
- cancel propagation;
- VRAM at the target context;
- whether turn-level drain is acceptable.

**Demo B:** two sessions share one model, a queued switch drains visibly, and a cancel releases capacity.

### Phase 6: Rooms, hardening, demo (~1-2 weeks, buffer)
**Delivers:**
- the break room (a parked session holds no lease) and the automation room on Rust, with manual runs going through `dispatch_guard`;
- minimal secrets: memory-only, with a visible warning when there is no Secret Service;
- CSP and adversarial render tests;
- the demo as an automated scenario;
- Node kept only for the browser and the vault, if they haven't been ported.

**Gate:** the M0-M2 demo works by end of January 2027.

### Phase 7: Providers and release gate (M3, after demo)
**Delivers:**
- a Codex adapter over stdio JSONL, with in-house JSON-RPC, a pinned schema and no WebSocket;
- Antigravity via `agy acp`, `interactive_only`, with reserve-and-notify only;
- FreeToken and remote endpoints via OpenCode, as separate pools;
- scheduled triggers, with eligibility checked at trigger time;
- the browser port: a CDP pipe transport, a method allow-list, and the screencast on a raw Channel;
- keyring finalisation;
- Node removal;
- `.deb`/`.rpm` packages and `THIRD_PARTY_NOTICES`;
- a trademark check and a terms re-check.

**Gate:**
- no Node in the package;
- provider restriction tests pass at dispatch, reassign, trigger and reopen.

### Phase 8: Plan, remember, resume (M4, after M3)
**Delivers:**
- working hours and the shift lifecycle (`jiff`, reconciled on start, resume and tick);
- checkpoints;
- a read-only Archive with pending, proposed and admitted states;
- Sage MCP and a single-writer outbox with idempotency keys;
- greenfield and brownfield kickoff (read-only via `plan` mode);
- GSD Core pinned per project, with artifacts linked by path and SHA.

**Avoids:** Pitfalls 14, 15, 16.

**Research flag:** Sage REST signing vs MCP for Rust writes; offline outbox semantics.

### Phase Ordering Rationale
- Contracts and pure rules come before adapters, because every provider and the dispatcher depend on `Capabilities`, `DispatchPolicy` and the claim transaction.
- The Claude adapter comes before the company UI because of its golden fixtures and the M1 gate.
- The company core is independent of providers and UI and carries the core value, so it gets the strongest tests.
- Inference follows the claim path and the permission-pause mechanism. It sits behind the gateway, so it can slip without blocking a Claude-only company demo.
- Providers and memory come after the demo because their terms and protocols are the most uncertain.

### Research Flags
Needs research or a spike during planning (`/gsd-plan-phase --research-phase`):
- **Phase 1:** WebKitGTK on NVIDIA/Wayland (driver 620.70).
- **Phase 5:** llama.cpp router endpoints and load semantics; OpenCode timeouts; ACP crate permission/cancel/`session/load` in the pinned release.
- **Phase 7:** Codex approval method names and login flow; Antigravity capability list and terms; per-provider MCP injection.
- **Phase 8:** Sage REST signing and enrolment; outbox idempotency; GSD installer side effects.

Standard patterns (skip research-phase):
- **Phase 0:** mechanical.
- **Phase 2:** golden fixtures; drift handled by the freshness script.
- **Phase 3:** SQLite single-writer, proptest and an N-racer stress test.
- **Phase 6:** checklist.

## Decisions to Confirm
1. **Built-in browser timing.** PROJECT.md lists it under M1. Architecture and Pitfalls recommend deferring the port and Node removal until after the January demo, keeping Node as a dev-only oracle. Recommendation: defer to phase 7.
2. **Office and worker rules (proposed defaults):**
   - one office per agent;
   - at most one reservation per worker, not counted in WIP;
   - a manual assignee must belong to the card's current office;
   - one leader per office;
   - `held` claims count toward WIP while the claim exists.
3. **Detached "out windows"** (`src/net/out.ts`, BroadcastChannel, Electron `putBack`): keep them (needs Tauri multi-window and capability scoping) or drop them. Recommendation: drop for v1.
4. **Playwright MCP** runs via `npx` upstream, which conflicts with "no Node in the package" and "no outbound calls". Options: require a user-installed Playwright MCP, or expose browser tools via our own MCP. Decide in phase 7.
5. **Conservative reading for Antigravity:** the boss types every Antigravity prompt, and TheCompany never injects card, handoff, kickoff, Sage or GSD text, even as a system prompt. Recommendation: yes.
6. **Claude subscription policy:** the unattended toggle is off by default, connection concurrency is capped at 1-2, and the terms are re-checked each release.
7. **`runtime-dev` loopback WS tool:** keep it unshipped; otherwise UI e2e goes through the Tauri driver. Recommendation: keep it unshipped.
8. **Demo fallback:** Demo A (company workflow on Claude) is acceptable if Demo B (local GPU) slips. Recommendation: yes.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM-HIGH | Versions and MSRVs verified on 2026-12-03; WebKitGTK runtime, the keyring split, ACP `ByteStreams` wiring and suspend behaviour are MEDIUM (spikes). |
| Features | MEDIUM | HIGH for Claude agent teams and ACP; MEDIUM for competitors; LOW for Paperclip internals and llama.cpp queueing. |
| Architecture | MEDIUM | HIGH on migration shape, domain model and trust model (from actual code); MEDIUM on provider protocols; LOW-MEDIUM on llama.cpp endpoints. |
| Pitfalls | MEDIUM-HIGH | Provider terms and ACP v2 from primary sources; [spike]/[verify] items unverified; policy is volatile and needs dated re-checks. |

**Overall:** MEDIUM. The technology choices and phase order are sound. Three items could change the plan: WebKitGTK on NVIDIA, the llama.cpp router under concurrency, and provider terms for unattended use.

### Gaps to Address
- **WebKitGTK/NVIDIA** (driver 620.70, RTX 5070, Wayland): a phase-1 spike with pass criteria; decide WebKit vs a Chromium contingency at the end of phase 1.
- **llama.cpp router:** `/models` status values, load/unload semantics, `--models-max` under concurrent mixed-model requests, `-np`/`-cram`, and the port clash with Sage's 8080. Spike in phase 5.
- **OpenCode through the gateway:** the `baseURL`/`apiKey` override, timeouts and retries during model load, and pinning `small_model` to the leased model.
- **Antigravity `agy acp`:** capabilities, `authMethods` and `session/load`, and whether card context may be injected (conservative answer: no). Re-read the maintainer comment and terms in release week.
- **Claude `-p`:**
  - how the subscription limits currently treat it;
  - whether `--permission-prompt-tool stdio` emits `can_use_tool` in each tested version;
  - whether `--resume` is keyed by cwd;
  - whether `--max-turns` is available.
- **Codex App Server:** approval method names and the login flow from the installed version's schema. Defer to phase 7.
- **ACP crate:** `request_permission`, `session/cancel` and `loadSession` with `ByteStreams` over child pipes (source-read only).
- **Keyring:** the zbus store from `spawn_blocking`, and which CLIs need `DBUS_SESSION_BUS_ADDRESS`.
- **Suspend/resume:** tokio timers and lease expiry; design shifts as reconciled state.
- **Sage:** enrolment in CEREBRUM, REST signing against the official test vectors, and the proposed-to-admitted lifecycle (issue #559). Enrolment spike in phase 3.
- **Trademark and asset licences:** a TMview/EUIPO check for "TheCompany" with a fallback name, and a per-file licence record for bundled catalog content.

## Sources

**Primary (HIGH):**
- crates.io and docs.rs registry data verified 2026-12-03 (see STACK.md).
- Tauri docs: calling the frontend, capabilities and `AppManifest`, Linux graphics, Debian/RPM distribution.
- Codex App Server docs.
- ACP: overview, session setup, v2 migration, and the session-resume announcement.
- llama.cpp server README.
- Anthropic: the Claude Code legal and compliance page, consumer terms Sec. 3, the Claude plan usage limits article, and the Claude Code agent teams docs.
- SQLite WAL and transaction docs.
- Local repo: `.planning/PROJECT.md`, `.planning/codebase/*`, `docs/TheCompany-Project-Proposal.md`, `server/session-state.ts`, `server/mcp.ts`, `server/claude-process.ts`, `server/normalizer.ts`, `server/process-tree.ts`, `shared/protocol.ts`, `src/room/costumes.ts`, `src/room/pet.ts`.

**Secondary (MEDIUM):**
- Antigravity: CLI issue #1493 and the additional terms; the ACP overview (the editor-guide page was not read).
- Paperclip: README, team catalog and heartbeat docs.
- Other tools: the Vibe Kanban shutdown notice, Claude Squad, Crystal, Conductor, Devin, OpenHands and CrewAI docs.
- llama.cpp issue #20137 and claude-code issue #39666.
- The Register on the third-party harness ban (2026-02-20) and programmatic billing (2026-05-14).
- Cloud Security Alliance notes on instruction-file injection.
- A parallel-agent conflict study (arXiv 2607.04697).

**Tertiary (LOW, validate):**
- Paperclip mirrors (wakeup coalescing, 409 semantics).
- llama-swap FIFO scheduling.
- llama.cpp switch latency (no figures).
- WebKitGTK frame rates on the RTX 5070 (none measured).
- Linux GUI-launch PATH behaviour (inferred from upstream macOS notes).
- processkit cgroup behaviour.

---
*Research completed: 2026-12-03*
*Ready for roadmap: yes, once the Decisions to Confirm are answered or explicitly deferred*
