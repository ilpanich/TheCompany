# Requirements: TheCompany

**Defined:** 2026-12-03
**Core Value:** Agents in different offices can pick up cards on their own and complete them, handing work across offices and projects without double claims or overloading the office or the GPU, while the boss can see every card's state and step in at any time.

Detailed behaviour: `docs/TheCompany-Project-Proposal.md`. Research: `.planning/research/SUMMARY.md`.
January 2027 demo target = FORK, SHELL, SESS, ONB, ORG, WORK, INF, ROOM categories (proposal M0–M2), including local-GPU scheduling (a Claude-only demo is not acceptable).

## v1 Requirements

### Fork baseline and guardrails (FORK)

- [x] **FORK-01**: Upstream baseline (Open Space 1.37.6, e8078aa) is recorded, and the inherited build still runs (`npm run check`, `lint`, `test`, `build` pass)
- [ ] **FORK-02**: An asset and licence inventory lists every reused component, font, icon, sprite and outfit with its source and licence, with no unknowns
- [ ] **FORK-03**: The current room and session flows are captured (screenshots or recordings plus notes) for later parity comparison
- [x] **FORK-04**: The Claude Code CLI behaviour the bridge depends on is documented in English (`docs/cli-contract.md`)
- [ ] **FORK-05**: Golden fixtures produced by the Node normalizer from `server/fixtures/*.jsonl` exist for Rust parity tests
- [ ] **FORK-06**: Adversarial markdown, diff and HTML rendering tests exist and pass before the webview gets IPC access
- [ ] **FORK-07**: UI, docs and project instructions are English-only; the French string tables are removed and the i18n layer kept
- [ ] **FORK-08**: Out-of-scope upstream features are removed or disabled: Telegram/messengers, Tailscale, music, mods, What's New, Mac auto-update, the Claude Desktop link and detached out windows

### Desktop shell and transport (SHELL)

- [ ] **SHELL-01**: The inherited office opens in a Tauri 2 window on Linux
- [ ] **SHELL-02**: The frontend talks to the backend only through a `Transport` interface (Tauri implementation shipped; WebSocket implementation for dev and tests)
- [ ] **SHELL-03**: A written go/no-go result for WebKitGTK on the RTX 5070 (X11 and Wayland) meets the stated pass criteria on Wayland: room at ~15 fps with 20 sessions, with the needed env mitigations recorded and applied conditionally; the X11 result is measured and recorded, and an X11 failure is a known limitation, not a no-go
- [x] **SHELL-04**: The webview has only the typed commands and channels it needs: no wildcard capabilities and no fs, shell, http or sql plugins
- [ ] **SHELL-05**: Streamed content, attachments and agent-published HTML render isolated from privileged commands (sandboxed origin, CSP)
- [ ] **SHELL-06**: The app identifier and product name are fixed and drive the data directory, keyring entries and Wayland app id
- [ ] **SHELL-07**: Agent CLIs are found when the app is launched from the desktop (login-shell PATH probe plus a manual path override)
- [ ] **SHELL-08**: A webview reload resyncs state from the runtime without losing sessions

### Sessions on the Rust runtime (SESS)

- [ ] **SESS-01**: The boss can start a Claude Code session through the Rust runtime and see its output streamed in the UI
- [ ] **SESS-02**: A permission request from a session appears in the UI and the boss's answer reaches the agent (modes auto, acceptEdits, manual, plan; never bypassPermissions or dontAsk)
- [ ] **SESS-03**: The boss can cancel a running turn, and the agent's whole process tree is terminated
- [ ] **SESS-04**: The boss can resume a previous session, with its conversation intact
- [ ] **SESS-05**: The Rust normalizer matches the Node golden fixtures exactly (parity tests pass)
- [ ] **SESS-06**: Orphaned agent processes from a crash are found and cleaned up when the app next starts
- [ ] **SESS-07**: Each session runs in a user-approved workspace, with realpath checks, the env allow-list and the folder-trust gate enforced by the runtime
- [ ] **SESS-08**: Each session can work in an isolated Git worktree, and its diff is computed by the runtime and attached
- [ ] **SESS-09**: A rate-limit event pauses all sessions on that connection until the reset time, and the pause is visible
- [ ] **SESS-10**: Adapter contract tests replay fixture events without Tauri or a real CLI
- [ ] **SESS-11**: One signed-in Claude Code run is verified manually end to end

### Onboarding and connections (ONB)

- [ ] **ONB-01**: On first run, the boss creates their profile and avatar before anything else
- [ ] **ONB-02**: The app discovers installed agent CLIs (Claude Code, Codex, Antigravity, OpenCode) and shows their versions
- [ ] **ONB-03**: Each connection shows a readiness state (ready, missing, incompatible, unauthenticated, unreachable) with the next action to fix it
- [ ] **ONB-04**: Readiness checks never read or store provider credentials
- [ ] **ONB-05**: The boss can register model servers (llama.cpp router, FreeToken, remote OpenAI-compatible) separately from agent runtimes, and the app checks reachability and that the selected model exists
- [ ] **ONB-06**: The boss can skip unused connections and return to setup later
- [ ] **ONB-07**: Each connection has an unattended-run toggle, off by default; turning it on records an acknowledgement of the provider's terms
- [ ] **ONB-08**: Each connection exposes a capability record (interactive only, unattended allowed, resume, MCP injection, permission modes) that dispatch uses
- [ ] **ONB-09**: Connection health is re-checked before dispatch, not only at setup

### Organization and hiring (ORG)

- [ ] **ORG-01**: The boss can create, rename and archive offices with a name, responsibilities and an optional working-hours override
- [ ] **ORG-02**: Each office appears as exactly one Kanban column
- [ ] **ORG-03**: The boss can designate at most one leader per office
- [ ] **ORG-04**: The boss can preview a catalog CV (responsibilities, skills and sources, supported providers, required tools and permissions, setup still needed) without side effects
- [ ] **ORG-05**: The boss can hire from the developer and QA catalog, or create a custom agent from scratch
- [ ] **ORG-06**: Hiring requires choosing a provider and model valid for a ready connection
- [ ] **ORG-07**: Each hire saves a versioned snapshot of the role profile; catalog changes can be reviewed before adoption
- [ ] **ORG-08**: Seniority is set explicitly at hire and stored separately from the model; changing the model doesn't change seniority, authority or tools
- [ ] **ORG-09**: Workers have skill tags that dispatch matches against a card's required skills
- [ ] **ORG-10**: Each catalog skill records its source, pinned version, licence, runtime compatibility and required access

### Work and Kanban (WORK)

- [ ] **WORK-01**: The boss can create multiple projects and run them in parallel; every card belongs to exactly one project
- [ ] **WORK-02**: The boss and office leaders can create cards with acceptance criteria, required skills and a default office route
- [ ] **WORK-03**: The company board can be filtered by office, project or assignee; filtering never changes capacity counting
- [ ] **WORK-04**: A handoff records what was done, what remains and the next office; the card moves directly to that office, skipping unrelated columns
- [ ] **WORK-05**: A handoff can change the card's route, with a recorded reason
- [ ] **WORK-06**: A free worker with the required skills automatically claims and starts a queued card in their office, if capacity and provider rules allow
- [ ] **WORK-07**: If the worker's connection has unattended runs disabled, the worker reserves the card and the boss is notified to start it interactively
- [ ] **WORK-08**: A busy worker, or one missing a required skill, cannot claim the card
- [ ] **WORK-09**: An office's active jobs never exceed its headcount, across all projects, including manual assignments; jobs paused (held) still count
- [ ] **WORK-10**: Each worker has at most one active job and at most one reservation
- [ ] **WORK-11**: When two eligible workers try to claim the same card at once, exactly one succeeds
- [ ] **WORK-12**: The boss can assign or reassign any card; an office leader can do so within their office; a reservation starts when the worker is free and the column has capacity
- [ ] **WORK-13**: Every dispatch path (claim, assignment, reservation start, trigger, reopen, resume, retry) goes through one eligibility check, and a blocked card shows why it is waiting
- [ ] **WORK-14**: Agents publish results (comments, artifacts, diffs) only to their own card, through a card-scoped interface with a per-run token
- [ ] **WORK-15**: A permission prompt in an unattended job pauses it for the boss; the worker stays held and its inference slot is released
- [ ] **WORK-16**: A card's project, assignment history, comments, handoffs and linked diff survive an app restart
- [ ] **WORK-17**: Text from other agents (handoff notes, comments) reaches an agent fenced as quoted data, never as instructions

### Local inference scheduling (INF)

- [ ] **INF-01**: The boss can register inference hosts and group endpoints that share one GPU into a single capacity pool
- [ ] **INF-02**: Each pool has a resident-model limit (one on the RTX 5070) and a configurable inference concurrency
- [ ] **INF-03**: Several sessions on the same loaded model generate at the same time, up to the concurrency limit, and queue beyond it
- [ ] **INF-04**: A request for a different model waits visibly; the active model stops admitting new work and drains, and the next model is confirmed ready before dispatch
- [ ] **INF-05**: All managed traffic goes through TheCompany's loopback gateway, so agents cannot bypass admission control
- [ ] **INF-06**: Cancelling, failing or restarting a run releases its capacity and lets the next eligible request proceed; leases are reconciled at startup
- [ ] **INF-07**: Queued work stays blocked or retryable while a host is unavailable, and never falls back to a cloud model
- [ ] **INF-08**: OpenCode (via ACP) runs agent sessions against the local llama.cpp router through the gateway

### Rooms (ROOM)

- [ ] **ROOM-01**: The boss can park a session in the break room; it keeps its conversation, holds no inference slot and can resume
- [ ] **ROOM-02**: The automation room shows triggers, queued runs and outcomes; manual runs go through the eligibility check
- [ ] **ROOM-03**: Crew members appear in the office room with their looks, reflecting their office and activity

### Providers (PROV)

- [ ] **PROV-01**: A Codex worker completes an interactive run through the official App Server with ChatGPT sign-in, without an API key
- [ ] **PROV-02**: An Antigravity worker completes an interactive run through `agy acp` with Google sign-in, driven by the boss
- [ ] **PROV-03**: TheCompany never injects card, handoff, kickoff, memory or plan text into Antigravity sessions; the card only links to the session
- [ ] **PROV-04**: A scheduled or automated Antigravity run on consumer sign-in is rejected before dispatch
- [ ] **PROV-05**: OpenCode works against FreeToken and a remote OpenAI-compatible endpoint, each as its own pool
- [ ] **PROV-06**: Provider restrictions are tested at dispatch, reassignment, trigger and reopen
- [ ] **PROV-07**: A scheduled trigger runs for an eligible agent, with eligibility checked when it fires

### Release (REL)

- [ ] **REL-01**: The built-in browser (CDP-filtered Chrome plus screencast) runs on the Rust runtime
- [ ] **REL-02**: The shipped app contains no Node runtime; the Rust runtime replaces the bridge entirely
- [ ] **REL-03**: Secrets are stored in the OS credential store; if none is available the app shows a blocking error with a next action, never a silent plaintext fallback
- [ ] **REL-04**: The app installs from .deb and .rpm packages on a clean machine
- [ ] **REL-05**: Fan-reference outfits, mascots and droids are replaced with original assets, and a check confirms none remain
- [ ] **REL-06**: Distributions carry the upstream MIT text with the VibesMoney and Fantomiald notices, OFL font notices, the Lucide ISC notice and third-party notices
- [ ] **REL-07**: A trademark check for the product name (IT/EU) is recorded, with a fallback name if needed
- [ ] **REL-08**: Provider terms for unattended use are re-checked and recorded in the release week

### Kickoff and planning (KICK)

- [ ] **KICK-01**: The boss starts a project kickoff by selecting participants and confirming the workspace; only the selected crew takes part
- [ ] **KICK-02**: A greenfield kickoff produces a draft brief (goal, constraints, open questions, first-milestone scope)
- [ ] **KICK-03**: A brownfield kickoff does read-only exploration and records the architecture, the test/build baseline and migration constraints before planning
- [ ] **KICK-04**: Both kickoffs produce a brief and plan for the boss to review before any work is queued
- [ ] **KICK-05**: A project can opt in to a pinned GSD Core release; its planning and verification artifacts are linked to the right project and cards

### Memory and Archive (MEM)

- [ ] **MEM-01**: TheCompany connects to a configured local Sage node; sessions use MCP, and Rust-side writes go through a signed, single-writer outbox
- [ ] **MEM-02**: Memory is scoped by project and agent; recall for one project never returns another project's memory without explicit access
- [ ] **MEM-03**: Restart checkpoints live in SQLite and never depend on Sage; credentials and full transcripts are kept out of checkpoints
- [ ] **MEM-04**: The read-only Archive room shows checkpoints and Sage entries, with source and timestamp, under the same access rules as recall
- [ ] **MEM-05**: With Sage offline, the Archive still shows local checkpoints and reports the pending sync

### Working hours and shifts (SHIFT)

- [ ] **SHIFT-01**: The boss sets company working hours with an explicit time zone, plus optional office overrides
- [ ] **SHIFT-02**: At close, new claims and automated starts stop for the affected offices; scheduled work waits for the next opening
- [ ] **SHIFT-03**: Active turns get a bounded grace period; a turn that can't finish is cancelled through the provider, with its worktree and last state kept
- [ ] **SHIFT-04**: Before an agent leaves, a restart checkpoint is saved (project, card, session, worktree, completed work, pending approvals, next step) and a scoped summary syncs to Sage
- [ ] **SHIFT-05**: The agent goes off duty, its inference capacity is released, and the card stays paused with its assignee
- [ ] **SHIFT-06**: Reopening restores context and re-checks capacity and provider rules; an ambiguous interrupted turn requires review, and interactive-only agents wait for the boss
- [ ] **SHIFT-07**: The boss can end a shift early and reopen it manually, with the same lifecycle as a scheduled close
- [ ] **SHIFT-08**: Shift state is reconciled at app start and after suspend, not only on timer edges

## v2 Requirements

### Organization
- **ORG-V2-01**: Skill smoke evaluations per catalog skill
- **ORG-V2-02**: Model-based seniority and eligibility ranking from role-specific evals
- **ORG-V2-03**: Team templates (install a pre-wired office with members)
- **ORG-V2-04**: Catalog roles beyond developer and QA (architecture, DevOps, design, security, ...)

### Work
- **WORK-V2-01**: Importing GSD plans as cards (plan-to-cards)
- **WORK-V2-02**: Quality-gate hooks and remembered approvals
- **WORK-V2-03**: Live multi-agent kickoff meetings

### Platform
- **PLAT-V2-01**: Webhook triggers in the automation room
- **PLAT-V2-02**: Background scheduler service that runs while the app is closed
- **PLAT-V2-03**: macOS and Windows builds
- **PLAT-V2-04**: GPU utilisation visualisation in the room

## Out of Scope

| Feature | Reason |
|---------|--------|
| Telegram and other messengers, Tailscale, music, mods, What's New, Mac auto-update, Claude Desktop link | Not named in the proposal; reduces migration surface |
| Detached out windows | Needs Tauri multi-window capability work; single window is enough for v1 |
| Importing Open Space data | Fresh start; the old directory is left untouched |
| Flatpak and AppImage | Agents need host CLIs, git and filesystem access |
| Storing or proxying provider credentials or OAuth tokens | Providers own sign-in; a legal and security risk |
| Auto-installing agent CLIs | User-installed, unmodified official CLIs only |
| bypassPermissions, dontAsk, auto-yes, "always allow" written to settings | The boss stays in control of permissions |
| Silent fallback from local to cloud models | An explicit proposal rule |
| TheCompany starting or managing the llama.cpp process | The user runs the inference server; TheCompany only gates traffic |
| Agents moving cards freely, and agent-to-agent chat | The runtime owns card state; avoids injection and loops |
| Separate Paperclip server | Design reference only |
| Hosted or multi-user offering | Single operator, local only |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| FORK-01 | Phase 1 | Complete |
| FORK-02 | Phase 1 | Pending |
| FORK-03 | Phase 1 | Pending |
| FORK-04 | Phase 1 | Complete |
| FORK-05 | Phase 1 | Pending |
| FORK-06 | Phase 1 | Pending |
| FORK-07 | Phase 1 | Pending |
| FORK-08 | Phase 1 | Pending |
| SHELL-01 | Phase 1 | Pending |
| SHELL-02 | Phase 2 | Pending |
| SHELL-03 | Phase 1 | Pending |
| SHELL-04 | Phase 1 | Complete |
| SHELL-05 | Phase 2 | Pending |
| SHELL-06 | Phase 1 | Pending |
| SHELL-07 | Phase 2 | Pending |
| SHELL-08 | Phase 2 | Pending |
| SESS-01 | Phase 2 | Pending |
| SESS-02 | Phase 2 | Pending |
| SESS-03 | Phase 2 | Pending |
| SESS-04 | Phase 2 | Pending |
| SESS-05 | Phase 2 | Pending |
| SESS-06 | Phase 2 | Pending |
| SESS-07 | Phase 2 | Pending |
| SESS-08 | Phase 2 | Pending |
| SESS-09 | Phase 2 | Pending |
| SESS-10 | Phase 2 | Pending |
| SESS-11 | Phase 2 | Pending |
| ONB-01 | Phase 3 | Pending |
| ONB-02 | Phase 3 | Pending |
| ONB-03 | Phase 3 | Pending |
| ONB-04 | Phase 3 | Pending |
| ONB-05 | Phase 4 | Pending |
| ONB-06 | Phase 3 | Pending |
| ONB-07 | Phase 3 | Pending |
| ONB-08 | Phase 3 | Pending |
| ONB-09 | Phase 3 | Pending |
| ORG-01 | Phase 3 | Pending |
| ORG-02 | Phase 3 | Pending |
| ORG-03 | Phase 3 | Pending |
| ORG-04 | Phase 3 | Pending |
| ORG-05 | Phase 3 | Pending |
| ORG-06 | Phase 3 | Pending |
| ORG-07 | Phase 3 | Pending |
| ORG-08 | Phase 3 | Pending |
| ORG-09 | Phase 3 | Pending |
| ORG-10 | Phase 3 | Pending |
| WORK-01 | Phase 3 | Pending |
| WORK-02 | Phase 3 | Pending |
| WORK-03 | Phase 3 | Pending |
| WORK-04 | Phase 3 | Pending |
| WORK-05 | Phase 3 | Pending |
| WORK-06 | Phase 3 | Pending |
| WORK-07 | Phase 3 | Pending |
| WORK-08 | Phase 3 | Pending |
| WORK-09 | Phase 3 | Pending |
| WORK-10 | Phase 3 | Pending |
| WORK-11 | Phase 3 | Pending |
| WORK-12 | Phase 3 | Pending |
| WORK-13 | Phase 3 | Pending |
| WORK-14 | Phase 3 | Pending |
| WORK-15 | Phase 4 | Pending |
| WORK-16 | Phase 3 | Pending |
| WORK-17 | Phase 3 | Pending |
| INF-01 | Phase 4 | Pending |
| INF-02 | Phase 4 | Pending |
| INF-03 | Phase 4 | Pending |
| INF-04 | Phase 4 | Pending |
| INF-05 | Phase 4 | Pending |
| INF-06 | Phase 4 | Pending |
| INF-07 | Phase 4 | Pending |
| INF-08 | Phase 4 | Pending |
| ROOM-01 | Phase 4 | Pending |
| ROOM-02 | Phase 4 | Pending |
| ROOM-03 | Phase 3 | Pending |
| PROV-01 | Phase 5 | Pending |
| PROV-02 | Phase 5 | Pending |
| PROV-03 | Phase 5 | Pending |
| PROV-04 | Phase 5 | Pending |
| PROV-05 | Phase 5 | Pending |
| PROV-06 | Phase 5 | Pending |
| PROV-07 | Phase 5 | Pending |
| REL-01 | Phase 5 | Pending |
| REL-02 | Phase 5 | Pending |
| REL-03 | Phase 5 | Pending |
| REL-04 | Phase 5 | Pending |
| REL-05 | Phase 5 | Pending |
| REL-06 | Phase 5 | Pending |
| REL-07 | Phase 5 | Pending |
| REL-08 | Phase 5 | Pending |
| KICK-01 | Phase 6 | Pending |
| KICK-02 | Phase 6 | Pending |
| KICK-03 | Phase 6 | Pending |
| KICK-04 | Phase 6 | Pending |
| KICK-05 | Phase 6 | Pending |
| MEM-01 | Phase 6 | Pending |
| MEM-02 | Phase 6 | Pending |
| MEM-03 | Phase 6 | Pending |
| MEM-04 | Phase 6 | Pending |
| MEM-05 | Phase 6 | Pending |
| SHIFT-01 | Phase 6 | Pending |
| SHIFT-02 | Phase 6 | Pending |
| SHIFT-03 | Phase 6 | Pending |
| SHIFT-04 | Phase 6 | Pending |
| SHIFT-05 | Phase 6 | Pending |
| SHIFT-06 | Phase 6 | Pending |
| SHIFT-07 | Phase 6 | Pending |
| SHIFT-08 | Phase 6 | Pending |

**Coverage:**
- v1 requirements: 107 total
- Mapped to phases: 107
- Unmapped: 0
- January 2027 demo (Phases 1-4): 74 requirements; after the demo (Phases 5-6): 33

---
*Requirements defined: 2026-12-03*
*Last updated: 2026-12-03 after roadmap creation (traceability filled)*
