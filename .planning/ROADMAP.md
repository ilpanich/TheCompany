# Roadmap: TheCompany

## Overview

TheCompany starts as a fork of Open Space 1.37.6 and ends as a Linux desktop company of coding agents. The work runs in three arcs. First, the inherited office moves into a Tauri 2 window and passes a WebKitGTK graphics go/no-go on the RTX 5070 (Phase 1), then Claude Code sessions move from the Node bridge to the Rust runtime with golden-fixture parity (Phase 2). Second, the company layer lands on top: onboarding, offices, hiring and a Kanban board where Claude workers claim and hand off cards across projects without double claims or exceeding headcount (Phase 3), then OpenCode workers share the local GPU through an inference scheduler and loopback gateway, and the break room and automation room return on Rust (Phase 4). Third, after the demo: the remaining providers plus the release gate (browser port, Node removal, keyring, .deb/.rpm, original branding), then kickoff, memory and working-hours shifts.

Every phase is a vertical MVP slice that ends in something the boss can run and see.

**January 2027 cut line.** Phases 1-4 (FORK, SHELL, SESS, ONB, ORG, WORK, INF, ROOM) must be done by end of January 2027. Local-GPU scheduling is part of the demo; a Claude-only demo does not count. Release work (the REL requirements in Phase 5) is the first thing allowed to slip. Until Phase 5 the Node server stays as a dev-only parity oracle and keeps the unported features (built-in browser, secrets vault) behind the Rust router's legacy bridge. If the schedule tightens, the headless company rules for Phase 3 (schema, claim transactions, eligibility) can start alongside Phase 2, since they need neither the UI nor a real provider.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Tauri Shell and Graphics Gate** - The English-only inherited office opens in a Tauri 2 window on Linux, with a written WebKitGTK go/no-go
- [ ] **Phase 2: Claude Sessions on Rust** - Claude Code sessions start, stream, ask permission, cancel and resume through the Rust runtime
- [ ] **Phase 3: Company Workflow on Claude** - Boss onboarding, offices, hiring and a Kanban board where Claude workers claim and hand off cards across projects
- [ ] **Phase 4: Local GPU Scheduling and January Demo** - OpenCode workers share the RTX 5070 through the inference scheduler and gateway; rooms return; the full demo runs

**January 2027 demo cut line:** Phases 1-4 above are the end-of-January demo. Phases 5-6 follow it.

- [ ] **Phase 5: Providers and Release Gate** - Codex, Antigravity and remote endpoints under the same dispatch rules; browser port, no Node, keyring, .deb/.rpm and original branding
- [ ] **Phase 6: Kickoff, Memory and Shifts** - Project kickoffs, scoped Sage memory with a read-only Archive, and working hours with checkpointed shifts

## Phase Details

### Phase 1: Tauri Shell and Graphics Gate
**Goal**: As the boss, I want the inherited office in a Tauri window on my Linux box, so that the fork is proven before the Rust port.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: FORK-01, FORK-02, FORK-03, FORK-04, FORK-05, FORK-06, FORK-07, FORK-08, SHELL-01, SHELL-03, SHELL-04, SHELL-06
**Success Criteria** (what must be TRUE):
  1. The boss launches the app and the inherited office opens in a Tauri 2 window on the RTX 5070 workstation, under both X11 and Wayland, talking to the existing local Node server; one fixed app identifier and product name drive the data directory and the Wayland app id.
  2. A written go/no-go, with pass criteria fixed before measuring, shows the room at about 15 fps with 20 sessions on Wayland and records the measured X11 result, where an X11 failure is a known limitation rather than a no-go; any NVIDIA env mitigations it needs are recorded and applied only when their conditions match. A Wayland no-go stops the roadmap for a WebKit-vs-Chromium decision before Phase 2.
  3. Every screen, doc and project instruction is in English (French tables removed, i18n layer kept); Telegram/messengers, Tailscale, music, mods, What's New, Mac auto-update, the Claude Desktop link and detached out windows are gone; and `npm run check`, `lint`, `test` and `build` still pass from the recorded e8078aa baseline.
  4. The repo holds an asset and licence inventory with no unknowns, captured room and session flows for parity comparison, an English `docs/cli-contract.md`, and golden fixtures produced by the Node normalizer from `server/fixtures/*.jsonl`.
  5. Adversarial markdown, diff and HTML rendering tests pass, and the webview's capability file has no wildcard and no fs, shell, http or sql plugin.
**Plans**: 10/42 plans executed

Plans:
**Wave 1**
- [x] 01-01-PLAN.md — Walking skeleton: Tauri window over a spawned Node child, zero-IPC capability
- [x] 01-02-PLAN.md — Baseline (e8078aa), English CLI contract, graphics gate criteria before measuring
- [x] 01-03-PLAN.md — Golden fixtures from the Node normalizer, regeneration and drift test

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-04-PLAN.md — App identity constants, data dir default, shell ready-line tests
- [x] 01-05-PLAN.md — Zero-IPC capability baseline enforced by a test
- [x] 01-06-PLAN.md — Package legitimacy check, fake claude CLI, parity flow captures on upstream

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 01-07-PLAN.md — Shell lifecycle: single instance, data-dir lock, stable ports, navigation guard
- [x] 01-08-PLAN.md — Adversarial markdown tests and guard, Prose component sinks
- [x] 01-09-PLAN.md — Remove the messenger UI and the Claude Desktop link

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 01-10-PLAN.md — Splash states driven by the shell
- [ ] 01-11-PLAN.md — Remove Telegram and messengers on the server

**Wave 5** *(blocked on Wave 4 completion)*
- [ ] 01-12-PLAN.md — Conditional NVIDIA mitigations and machine evidence
- [ ] 01-13-PLAN.md — Remove Tailscale phone access

**Wave 6** *(blocked on Wave 5 completion)*
- [ ] 01-14-PLAN.md — Remove music

**Wave 7** *(blocked on Wave 6 completion)*
- [ ] 01-15-PLAN.md — Remove What's New and Mac auto-update

**Wave 8** *(blocked on Wave 7 completion)*
- [ ] 01-16-PLAN.md — Remove detached out windows
- [ ] 01-42-PLAN.md — Dashboards hold sessions instead of mods (D-29)

**Wave 9** *(blocked on Wave 8 completion)*
- [ ] 01-17-PLAN.md — Remove the mods UI (dashboards kept, D-29)

**Wave 10** *(blocked on Wave 9 completion)*
- [ ] 01-18-PLAN.md — Remove the room mods badge, client mods store and mod docking
- [ ] 01-19-PLAN.md — Remove mod MCP tools; old-settings test with legacy dashboards

**Wave 11** *(blocked on Wave 10 completion)*
- [ ] 01-20-PLAN.md — Remove the room mods object

**Wave 12** *(blocked on Wave 11 completion)*
- [ ] 01-21-PLAN.md — Remove the mods server and core

**Wave 13** *(blocked on Wave 12 completion)*
- [ ] 01-22-PLAN.md — Remove the mod key kind, mod kit and mods port
- [ ] 01-23-PLAN.md — Adversarial diff (DiffBlock component) and served-HTML tests

**Wave 14** *(blocked on Wave 13 completion)*
- [ ] 01-24-PLAN.md — Remove Electron; Linux-only CI

**Wave 15** *(blocked on Wave 14 completion)*
- [ ] 01-25-PLAN.md — Tauri dev and build loop, Linux icons

**Wave 16** *(blocked on Wave 15 completion)*
- [ ] 01-26-PLAN.md — Language-neutral server tests
- [ ] 01-27-PLAN.md — English dictionaries group A, language-neutral client tests
- [ ] 01-28-PLAN.md — English dictionaries group B and server dictionary
- [ ] 01-29-PLAN.md — English and product name outside the dictionaries
- [ ] 01-30-PLAN.md — Sweep dead styles, tokens, icons, art and stale comments
- [ ] 01-31-PLAN.md — English ARCHITECTURE.md with Tauri shell and Known limits

**Wave 17** *(blocked on Wave 16 completion)*
- [ ] 01-32-PLAN.md — English flip: en reference, fr deleted, language pickers removed
- [ ] 01-33-PLAN.md — Frame probe, server half

**Wave 18** *(blocked on Wave 17 completion)*
- [ ] 01-34-PLAN.md — Relocate dashboard strings; sweep removed-feature dictionary keys and Mac wording
- [ ] 01-35-PLAN.md — Frame probe, page half, and gate scripts

**Wave 19** *(blocked on Wave 18 completion)*
- [ ] 01-36-PLAN.md — English-only guard and golden regeneration

**Wave 20** *(blocked on Wave 19 completion)*
- [ ] 01-37-PLAN.md — README images from the cleaned build

**Wave 21** *(blocked on Wave 20 completion)*
- [ ] 01-38-PLAN.md — English CLAUDE.md, README, CHANGELOG and guides

**Wave 22** *(blocked on Wave 21 completion)*
- [ ] 01-39-PLAN.md — Asset and licence inventory

**Wave 23** *(blocked on Wave 22 completion)*
- [ ] 01-40-PLAN.md — Wayland gate cells and mitigation bisect

**Wave 24** *(blocked on Wave 23 completion)*
- [ ] 01-41-PLAN.md — X11 gate cells, proven mitigations, measured identity, go/no-go

**Cross-cutting constraints:** <!-- gsd:generated -->
- Every report's ipc field is absent or rejected (zero IPC from the Node origin)

**UI hint**: yes
**Research flag**: NEEDS SPIKE. WebKitGTK on NVIDIA/Wayland (driver 620.70, RTX 5070): write the pass criteria before the spike, install `libwebkit2gtk-4.1-dev` first (missing on the dev box), and decide WebKit vs a Chromium contingency at phase end.

### Phase 2: Claude Sessions on Rust
**Goal**: As the boss, I want to run, approve, cancel and resume Claude sessions on the Rust runtime, so that sessions no longer need Node.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: SESS-01, SESS-02, SESS-03, SESS-04, SESS-05, SESS-06, SESS-07, SESS-08, SESS-09, SESS-10, SESS-11, SHELL-02, SHELL-05, SHELL-07, SHELL-08
**Success Criteria** (what must be TRUE):
  1. Launched from the desktop menu rather than a terminal, the app finds the Claude Code CLI (login-shell PATH probe, with a manual path override), and the boss starts a session in an approved workspace, optionally in its own Git worktree, and watches its output stream in the UI with the runtime-computed diff attached.
  2. A permission request appears in the UI and the boss's answer reaches the agent in auto, acceptEdits, manual and plan modes; bypassPermissions and dontAsk are never offered; realpath checks, the env allow-list and the folder-trust gate are enforced by the Rust runtime.
  3. Cancelling a turn ends the agent's whole process tree; after the app is killed, the next start finds and cleans up the orphaned agent processes; and the boss resumes a previous session with its conversation intact.
  4. A rate-limit event visibly pauses every session on that connection until its reset time; reloading the webview resyncs every session without losing any; streamed content and attachments render isolated from privileged commands (sandboxed origin, CSP).
  5. The Rust normalizer matches the Node golden fixtures exactly, adapter contract tests replay fixture events without Tauri or a real CLI, the frontend reaches the backend only through the `Transport` interface (Tauri implementation shipped, WebSocket for dev and tests), and one signed-in Claude Code run is verified manually end to end.
**Plans**: TBD
**UI hint**: yes
**Research flag**: Standard patterns (golden-fixture parity); no research phase. Verify during planning against the installed CLI: whether `--permission-prompt-tool stdio` emits `can_use_tool`, whether `--resume` is keyed by cwd, and whether `--max-turns` is available.

### Phase 3: Company Workflow on Claude
**Goal**: As the boss, I want hired Claude workers to claim and hand off cards across offices, so that projects move while I stay in charge.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: ONB-01, ONB-02, ONB-03, ONB-04, ONB-06, ONB-07, ONB-08, ONB-09, ORG-01, ORG-02, ORG-03, ORG-04, ORG-05, ORG-06, ORG-07, ORG-08, ORG-09, ORG-10, WORK-01, WORK-02, WORK-03, WORK-04, WORK-05, WORK-06, WORK-07, WORK-08, WORK-09, WORK-10, WORK-11, WORK-12, WORK-13, WORK-14, WORK-16, WORK-17, ROOM-03
**Success Criteria** (what must be TRUE):
  1. On a fresh install the boss creates a profile and avatar before anything else, then sees every discovered agent CLI with its version, readiness state (ready, missing, incompatible, unauthenticated, unreachable), next action and capability record; the boss can skip unused connections and return later, and turns on unattended runs per connection only by acknowledging the provider's terms. No readiness check reads or stores a provider credential.
  2. The boss creates, renames and archives offices with responsibilities and at most one leader, each shown as exactly one Kanban column; previews a developer or QA catalog CV (skills with source, pinned version and licence) with no side effects; hires from the catalog or creates a custom agent with explicit seniority, skill tags and a provider and model from a ready connection, keeping a versioned profile snapshot; and each hire appears in the room in their office with their look. Changing a hire's model leaves seniority, authority and tools unchanged.
  3. Two projects progress in parallel: the boss or an office leader creates cards with acceptance criteria, required skills and a default route; a free Claude worker with those skills claims and starts a queued card on its own (or, with unattended runs off, reserves it and the boss is notified); and a handoff that records what was done, what remains and the next office sends the card from Engineering straight to Quality, skipping Design, with any route change carrying a reason.
  4. An office with two workers never runs more than two jobs across all projects, even with manual assignments or a board filtered by office, project or assignee; when two eligible workers race for one card exactly one wins; busy workers and workers missing a skill cannot claim; each worker has at most one active job and one reservation; leaders assign only within their office; and every dispatch re-checks connection health through one eligibility check, so a blocked card shows why it is waiting.
  5. After an app restart every card keeps its project, assignment history, comments, handoffs and linked diff; agents publish comments, artifacts and diffs only to their own card through a per-run token; and handoff notes and comments from other agents reach an agent fenced as quoted data, never as instructions.
**Plans**: TBD
**UI hint**: yes
**Research flag**: UI and catalog content (developer and QA CVs, licence-checked skills) need their own pass. Claim and WIP rules use standard patterns (single SQLite writer, `BEGIN IMMEDIATE`, partial unique indexes, proptest and an N-racer test).
**Phase decisions**: Accepted: one reservation per worker, one leader per office, held jobs count toward WIP. The schema for held claims, checkpoints and shifts lands in this phase. OPEN, to settle in discuss-phase: one office per agent (research default: yes), and research's default that a manual assignee must belong to the card's current office.

### Phase 4: Local GPU Scheduling and January Demo
**Goal**: As the boss, I want OpenCode workers to share the RTX 5070 under a visible scheduler, so that the GPU is never overloaded.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: ONB-05, INF-01, INF-02, INF-03, INF-04, INF-05, INF-06, INF-07, INF-08, WORK-15, ROOM-01, ROOM-02
**Success Criteria** (what must be TRUE):
  1. The boss registers model servers separately from agent runtimes (here the llama.cpp router, with reachability and the selected model checked), groups the endpoints sharing the RTX 5070 into one pool with a resident-model limit of 1 and a set concurrency, and hires an OpenCode worker whose ACP sessions reach the router only through TheCompany's loopback gateway.
  2. Two sessions on the same loaded model generate at once up to the concurrency limit and queue beyond it; a request for another model waits visibly while the active model stops admitting work and drains, and dispatch resumes only once the next model is confirmed ready.
  3. Cancelling, failing or restarting a run frees its capacity so the next eligible request proceeds; leases are reconciled at startup; and while the host is down, queued work stays blocked or retryable and never falls back to a cloud model.
  4. A permission prompt in an unattended job pauses it for the boss: the worker stays held and still counts toward WIP while its inference slot goes to the next request. A session parked in the break room keeps its conversation, holds no slot and resumes later.
  5. The automation room shows triggers, queued runs and outcomes, with manual runs passing the eligibility check, and the January demo runs end to end in the Tauri app: Claude and OpenCode workers move cards across offices for two projects while sharing the local GPU.
**Plans**: TBD
**UI hint**: yes
**Research flag**: NEEDS DEEP RESEARCH/SPIKE. llama.cpp router endpoints, `/models` status values, load/unload semantics and `--models-max` under concurrent mixed-model requests (run with `--no-models-autoload --models-max 1`, explicit `-np`, `--cache-ram`); OpenCode `baseURL` override, timeouts during model load and pinning `small_model` to the leased model; ACP crate permission, cancel and `session/load` over child pipes; switch latency and VRAM at the target context; whether turn-level drain is acceptable.

### Phase 5: Providers and Release Gate
**Goal**: As the boss, I want Codex, Antigravity and remote models under the same rules in a Node-free package, so that I can publish TheCompany.
**Mode:** mvp
**Depends on**: Phase 4
**Requirements**: PROV-01, PROV-02, PROV-03, PROV-04, PROV-05, PROV-06, PROV-07, REL-01, REL-02, REL-03, REL-04, REL-05, REL-06, REL-07, REL-08
**Success Criteria** (what must be TRUE):
  1. A Codex worker completes an interactive run through the official App Server with ChatGPT sign-in and no API key, and an Antigravity worker completes a boss-driven run through `agy acp` with Google sign-in; no card, handoff, kickoff, memory or plan text is ever injected into Antigravity, and the card only links to the session.
  2. A scheduled or automated Antigravity run on consumer sign-in is rejected before dispatch; provider-restriction tests pass at dispatch, reassignment, trigger and reopen; and a scheduled trigger runs for an eligible agent, with eligibility checked when it fires.
  3. OpenCode works against FreeToken and against a remote OpenAI-compatible endpoint, each as its own capacity pool.
  4. The built-in browser (CDP-filtered Chrome plus screencast) runs on the Rust runtime, the shipped app contains no Node runtime, and secrets live in the OS credential store; with no credential store available the app shows a blocking error with a next action instead of falling back to plaintext.
  5. The app installs from .deb and .rpm on a clean machine; a check confirms no fan-reference outfits, mascots or droids remain; the packages carry the upstream MIT text with the VibesMoney and Fantomiald notices plus the OFL, Lucide ISC and third-party notices; and the IT/EU trademark check and the release-week re-check of provider terms are recorded.
**Plans**: TBD
**UI hint**: yes
**Research flag**: NEEDS RESEARCH. Codex App Server approval method names, login flow and schema pinning (stdio only); Antigravity capability list, `authMethods`, `session/load` and terms (re-read in release week); per-provider MCP injection; the Playwright MCP choice for the browser port (user-installed vs browser tools exposed through TheCompany's own MCP); the zbus keyring store called from `spawn_blocking`.
**Phase decisions**: Conservative Antigravity reading: the boss types every Antigravity prompt and TheCompany never injects context, not even as a system prompt. The REL requirements are the first to slip; the PROV requirements do not depend on them.

### Phase 6: Kickoff, Memory and Shifts
**Goal**: As the boss, I want kickoffs, working hours and scoped memory, so that agents resume work across shifts without losing context.
**Mode:** mvp
**Depends on**: Phase 5
**Requirements**: KICK-01, KICK-02, KICK-03, KICK-04, KICK-05, MEM-01, MEM-02, MEM-03, MEM-04, MEM-05, SHIFT-01, SHIFT-02, SHIFT-03, SHIFT-04, SHIFT-05, SHIFT-06, SHIFT-07, SHIFT-08
**Success Criteria** (what must be TRUE):
  1. The boss starts a kickoff by choosing participants and confirming the workspace, and only that crew takes part; a greenfield kickoff yields a draft brief, a brownfield kickoff records the architecture, test/build baseline and migration constraints from read-only exploration, and both produce a brief and plan for review before any card is queued; a project that opts in links its pinned GSD Core artifacts to the right project and cards.
  2. With company hours set in an explicit time zone (plus office overrides), closing an office stops new claims and automated starts, and scheduled work waits for the next opening; active turns get a bounded grace period and are otherwise cancelled with their worktree and last state kept; a restart checkpoint is saved and a scoped summary syncs to Sage; the agent goes off duty with its capacity released, leaving the card paused with its assignee.
  3. Reopening, on schedule or manually after an early close, restores context and re-checks capacity and provider rules; an ambiguous interrupted turn requires review, interactive-only agents wait for the boss, and shift state is correct after an app restart or a suspend.
  4. Sessions reach a local Sage node over MCP, Rust-side writes go through a signed single-writer outbox, and recall for one project never returns another project's memory without explicit access; checkpoints live in SQLite and hold no credentials or full transcripts.
  5. The read-only Archive room shows checkpoints and Sage entries with source and timestamp under recall's access rules; with Sage offline it still shows local checkpoints and reports the pending sync, and a worker that left mid-card resumes from its checkpoint after reopening.
**Plans**: TBD
**UI hint**: yes
**Research flag**: NEEDS RESEARCH. Sage REST signing (against the official test vectors) vs MCP for Rust writes, enrolment approval in CEREBRUM, the proposed-to-admitted lifecycle, outbox idempotency keys and the port 8080 clash with llama.cpp; GSD Core installer side effects and pinning; tokio timers and lease expiry across suspend (design shifts as reconciled state).

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → (January 2027 demo) → 5 → 6

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Tauri Shell and Graphics Gate | 10/42 | In Progress | - |
| 2. Claude Sessions on Rust | 0/0 | Not started | - |
| 3. Company Workflow on Claude | 0/0 | Not started | - |
| 4. Local GPU Scheduling and January Demo | 0/0 | Not started | - |
| 5. Providers and Release Gate | 0/0 | Not started | - |
| 6. Kickoff, Memory and Shifts | 0/0 | Not started | - |
