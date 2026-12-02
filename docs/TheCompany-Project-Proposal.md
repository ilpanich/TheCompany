# TheCompany

## Project proposal

**Status** · Draft for kickoff  
**Upstream** · [Fantomiald/open-space](https://github.com/Fantomiald/open-space)  
**Initial target** · Linux desktop, local-first, single operator  
**Proposed license** · MIT, with upstream and third-party notices preserved  
**Last reviewed** · 2026-12-02, against the fork at Open Space 1.37.6 (see [Inherited baseline](#inherited-baseline))

## Purpose

TheCompany is a fork of Open Space that turns its pixel-art office into a company of coding agents. The operator, represented as the boss, creates offices, assigns crew members roles and competencies, and follows work across teams and parallel projects on a shared Kanban board. Crew members can use different coding agents or models, while one host-level scheduler manages access to local inference capacity.

The fork retains the recognizable office, crew avatars, break room, and automation room. It reuses the React/TypeScript frontend where practical, replaces Electron with Tauri 2, and moves backend responsibilities into Rust. The [GitHub fork](https://github.com/ilpanich/TheCompany) starts from [Open Space 1.37.6](https://github.com/Fantomiald/open-space/commit/e8078aa6678021e993fb06afdb1c37ff1a5c49fa).

## Inherited baseline

This section records what the fork contains today, so that planning starts from the code and not from assumptions. Details are in [ARCHITECTURE.md](ARCHITECTURE.md) (inherited, in French).

- **Size and health.** About 61,000 lines of TypeScript excluding tests: the room renderer (`src/room`, ~18k), the Node server (`server`, ~16k), the session and settings UI (`src/command`, ~12k), plus `shared`, `src/state`, `src/i18n`, and a 600-line Electron shell (`desktop`). On Linux with Node 22, `npm run check`, `npm run lint`, `npm test` (1,068 tests, 3 skipped), and `npm run build` all pass. CI already runs the same four commands on Ubuntu, macOS, and Windows. Keep this green through the migration.
- **One transport seam.** The page talks to the server through a single WebSocket (`src/net/socket.ts`, under 100 lines) carrying the typed `ClientMessage` and `ServerMessage` unions of `shared/protocol.ts`. Session events carry a per-session sequence number and the client resynchronises with `log {after}`. This is the boundary the Rust backend must honor.
- **A provider-neutral event layer already exists, with one provider behind it.** `server/normalizer.ts` turns Claude Code's stream-json into `OfficeEvent`; `server/session-state.ts` is a pure state machine. Everything upstream of that (`claude-process.ts`, control requests, permissions over stdio, Remote Control, slash-command probing, usage and quota reading) is specific to Claude Code. The recorded outputs in `server/fixtures/*.jsonl` are real CLI captures and can be replayed against a Rust adapter.
- **Features the proposal builds on are partly there.** Isolated Git worktrees per session (`server/worktrees.ts`), cron and webhook triggers with a run history and queueing (`server/triggers.ts`), a crew with names, looks and jobs (`crew.json`, `shared/jobs.ts`), Claude Code agent roles read from `.claude/agents/*.md` (`server/agent-roles.ts`), a folder trust gate (`server/trust.ts`), and a local MCP server through which a session can create sessions, triggers and crew members (`server/mcp.ts`).
- **The room has fixed capacity.** One room seats 12 at desks and 23 in the break room, with eight room themes. Multiple offices need a decision on how rooms map to offices (see [Open decisions](#open-decisions-for-the-first-phases)).
- **Couplings to remove or replace.** Electron `safeStorage` encrypts the keys vault and the server reaches it through the app process. `electron-updater` and `electron-builder.yml` still publish to and update from the **upstream** repository, under the upstream app id. Data lives in `~/.open-space`. The UI has been exercised in Chromium only. The interface and server texts are French-first with English translations, and `CLAUDE.md` describes Open Space rules for Claude Code only.

### Disposition of inherited features

A proposed starting point, to be confirmed during onboarding. "Port" means reimplemented in Rust; "Keep" means frontend code that stays as is.

| Inherited feature | Proposal | Note |
| --- | --- | --- |
| Room renderer, crew looks, themes, break room, automation room | Keep | Pure logic is already tested without a DOM. Rendering under WebKitGTK must be checked early. |
| WebSocket protocol and `OfficeEvent` | Keep as the contract | Extend with company messages. Generate or check the Rust types against `shared/protocol.ts`. |
| Claude Code session lifecycle | Port first | The first Rust adapter, validated against the existing fixtures. |
| Worktrees, pending Git state, changes and diffs | Port in milestone 2 | Required by the Engineering to Quality handoff. |
| Triggers (cron, webhook, manual) | Port in milestones 2 and 3 | The inherited behavior is the parity target for the automation room. |
| Open Space MCP server | Port and extend | The natural home for the narrow, card-scoped interface that lets crew publish results. |
| Folder trust, path checks, environment allow-list | Port with the first adapter | Security controls. They must not regress during the migration. |
| Keys vault and secrets | Replace | Use the Linux Secret Service through a Rust keyring crate, with a clear message when no keyring is available. |
| Per-session and shared browser (headless Chrome, Playwright MCP) | Defer | Useful for QA roles. Decide after milestone 2. |
| Telegram, phone access through Tailscale, Remote Control | Defer | Each widens the trust boundary. Reintroduce deliberately. |
| Mods and dashboards | Defer | Untrusted content with its own origin and port. Keep isolated from Tauri commands if retained. |
| Usage and cost views, notes journal, session search | Defer | Usage becomes per provider. |
| Music remote, macOS terminal launcher, macOS and Windows packaging, auto-update | Drop for the MVP | Platform-specific. Disable the updater before any build is distributed. |

## Initial setup and hiring

1. **Create the boss.** First-run setup creates the human operator’s profile and avatar. The boss can create offices and projects, designate office leaders, and set company working hours.
2. **Connect agent runtimes and model servers.** Discover installed agent CLIs such as Codex, Claude Code, Antigravity, and OpenCode, with a manual path override. Configure inference endpoints such as FreeToken, llama.cpp, or a remote server separately, then link them through a compatible runtime. Check CLI version, authentication, and supported capabilities where the runtime exposes them. For model servers, check reachability and confirm that the selected model is available. Report missing, incompatible, or unready connections with the next action. The boss can skip unused connections and return to setup later. Starting a job requires a ready connection for the selected agent.
3. **Create offices.** Name each office, define its responsibilities, and add an optional working-hours override. Each office becomes a column on the company Kanban board.
4. **Hire agents.** For each office, choose a role from the built-in catalog or create an agent from scratch. Review the agent’s CV before hiring. Show its responsibilities, skills and sources, supported providers, required tools and permissions, and any setup still needed. Choose a provider and model at hire time. Save a versioned copy of the role profile with each hire so catalog changes can be reviewed before adoption.

The catalog can cover backend, frontend, embedded and microcontroller development across Rust, Java, Python, TypeScript, and C/C++. Other role families include software and enterprise architecture, DevOps (including system and database administration), design, marketing, quality assurance, planning, and defensive security. Start with developer and QA profiles for the first cross-office handoff, then expand the catalog as each role gains tested skills.

Curate skills by role against maintained official sources and small evaluation tasks. Record each skill’s source, pinned version, license, runtime compatibility, and required access. For example, a Cloudflare-focused security reviewer can use relevant [Cloudflare skills](https://github.com/cloudflare/skills), where applicable, together with [official WAF guidance](https://developers.cloudflare.com/waf/managed-rules/) for reviewing configurations and suggesting hardening. Hiring previews tool requirements. Credentials and write access are configured separately.
Agents can have different seniority levels. Keep role seniority on the CV and record the selected model separately. Model capability can inform which tasks an agent is eligible for once the model has been evaluated for that role. A model change does not change seniority, authority, or tools automatically. For the first release, set seniority explicitly when hiring and keep skill and tool checks as the dispatch criteria. Defer automated model-based ranking until there are role-specific evaluations.

## Project kickoff

The boss selects the participants and confirms the project workspace before starting. The first release can collect each selected agent’s input through ordinary sessions, queued according to availability and provider rules. Interactive-only providers require the boss to drive the session directly.

- **Greenfield.** Start with a discussion among the selected crew. Capture the goal, constraints, open questions, and a draft scope for the first milestone.
- **Brownfield.** Start with read-only exploration of the existing code and docs. Record the architecture, test/build baseline, and migration constraints. Use those findings to scope the next phase and preserve the inherited behavior the boss wants to keep.

Both flows produce a project brief and an initial plan for the boss to review before work is queued. Where enabled, GSD Core provides the planning workflow and its artifacts are linked to the project. A live multi-agent meeting can follow once the session and capacity rules are proven.

## What to reuse from Paperclip

Use Paperclip as a design reference for organization charts and reporting lines, reusable team and skill templates, agent adapter boundaries, and auditable run history. Its task-driven wakeups are also a useful reference for making eligible workers available when work arrives. TheCompany’s Rust runtime owns office routing, claims, schedules, and capacity. A separate Paperclip server adds little to the MVP. Prefer a Rust implementation of these patterns. If a concrete snippet, test, or template is worth copying, record its exact source, revision, and license first. Verify third-party templates and their included skills individually. [Paperclip](https://github.com/paperclipai/paperclip) · [Team catalog](https://docs.paperclip.ing/guides/org/team-catalog/)

## How work moves through the company

- **Company and offices.** The boss creates named offices, assigns crew members, designates office leaders, and associates projects with each office. The company board can be filtered by office, project or assignee.
- **Projects.** The boss can create multiple projects and run them in parallel. Every card belongs to one project and keeps that association during office handoffs. Each project can involve a different set of offices. Show all active projects on the company board, or filter the same office columns to a single project.
- **Crew.** A crew profile defines its role, competencies, preferred agent and model, working directories, and permission profile. A worker can claim a queued job in their office when they are free and have the required skills. The boss can assign or reassign jobs across the company, and each office leader can do so within their own office.
- **Kanban.** Each office has its own column. A request visits only the offices involved in its workflow and can skip any intervening columns. Each card records the current office, required skills, acceptance criteria, assignee, status, comments, and links to sessions, worktrees, diffs or artifacts. A handoff records what was completed, what remains, and which office takes over. Crew can publish results to cards through a narrow, card-scoped interface where provider rules allow it.
- **Office capacity.** Each column's work-in-progress limit equals the number of workers in that office and applies across all projects. A project filter changes the cards shown. The office still counts all active jobs toward its limit. Queued cards can wait in the column. Each worker can have one active job at a time. Manual assignment can reserve a queued card for a worker, and the job starts when the worker is free and the column has capacity. The runtime checks and updates the claim or start atomically to prevent double claims and enforce the limit.
- **Break room.** Keep the visual room and the existing idea of parking a session. A parked session retains its conversation and can resume without holding an inference slot.
- **Automation room.** Keep the room as the place to inspect triggers, queued runs, and outcomes. Start with manual runs and a scheduled trigger for an eligible provider. Add webhook parity after the core runtime is in place. Provider eligibility is enforced for each run.
- **Archive.** A visual room for inspecting agent memory by project and agent. Show SQLite restart checkpoints and Sage memory entries with their source and timestamp. Start with a read-only view over authorized records. If Sage is offline, show local checkpoints and any pending sync. The Archive follows the same project access rules as recall and keeps credentials and full transcripts out of the view.

A first demonstration uses Engineering, Design, and Quality. A free developer with the required skills claims a card in Engineering, works in an isolated Git worktree, and attaches the diff. The card moves directly to Quality, skipping Design. A free, qualified reviewer can claim it, or the boss or Quality lead can assign it. The reviewer returns findings on the same card. In parallel, a second project can progress in Design while the first is in Quality. If both need Quality at once, its workers and queue are shared across the two projects.

## Proposed architecture

| Component | Responsibility |
| --- | --- |
| React, TypeScript and Vite | Pixel-art room renderer, crew customization, session views, company navigation, and Kanban UI. Keep useful upstream components and layouts. |
| Tauri 2 | Desktop lifecycle and a typed bridge. Use commands for requests and channels for streamed session updates. Scope capabilities to trusted UI contexts. |
| Rust runtime | Session supervision, provider adapters, workspace boundaries, Git worktrees, office routing, atomic job claims and capacity checks, inference scheduling, and automation. Run the runtime independently of the Tauri UI in tests. |
| SQLite | Persist projects, offices, memberships, leaders, hired profiles, working hours, restart checkpoints, project-linked cards, required skills, assignments, handoff history, run state, model-host settings, and references to provider sessions. Keep provider credentials in the provider's own store or an OS credential store where applicable. |
| Inference servers | Serve model requests independently of the UI. Use the existing llama.cpp router first, then validate FreeToken and a remote OpenAI-compatible endpoint. |

Start by opening the existing UI in Tauri against the upstream local server. Put frontend transport behind an interface so Rust can replace the server incrementally. Port one full session lifecycle first: start, stream, handle permissions, cancel, and resume. Use a common set of events for the UI and expose provider-specific capabilities explicitly. Keep imported upstream data intact and decide migration compatibility after inspecting its formats.

The packaged MVP uses the Rust backend and the user's installed agent CLIs. If automations need to continue after the desktop app exits, run the Rust scheduler as a separate per-user service. Until then, document that schedules require the app to be running.

**Transport.** The inherited server refuses any request without its exact Host, Origin, and pairing cookie, so the Tauri window cannot reach it from the `tauri://` origin. For the first step, load the server's own `/pair` link in the window, as the Electron shell does today, and grant that remote page no Tauri capabilities. For the Rust backend, the recommended path is to serve the same WebSocket protocol from Rust on loopback and reserve Tauri commands for native concerns such as the folder picker, the keyring, and window management. Webhooks, the MCP endpoint, attachments, and detached windows need a loopback HTTP server in any case, and a stable protocol lets Node and Rust handlers coexist while features move one at a time. Moving to Tauri channels later remains possible behind the transport interface. This choice is listed under [Open decisions](#open-decisions-for-the-first-phases).

**Crate layout.** Keep the domain rules free of I/O so they can be tested in a cloud session without a display: a pure core crate (offices, cards, claims, capacity, schedules, leases), a runtime crate (SQLite, subprocess supervision, adapters, loopback server), and a thin `src-tauri` crate. Only the last one needs WebKitGTK to build.

**Domain invariants.** The core crate should prove these before any UI depends on them. A card has exactly one project and one current office. A worker has at most one active card. Active cards in an office never exceed its on-duty headcount. A claim, a reservation, and a start each succeed or fail as one SQLite write transaction. Every transition appends to a history that survives restart. An inference lease is always released or reconciled.

Treat streaming output, attachments, and upstream mods as untrusted content. Keep them isolated from privileged Tauri commands. Rust owns subprocess launches and filesystem checks. Bind any local control endpoint to loopback by default. See [Tauri commands and channels](https://v2.tauri.app/develop/calling-rust/) and [Tauri capabilities](https://v2.tauri.app/security/capabilities/).

## Agent and subscription support

| Agent | Proposed integration | First-release boundary |
| --- | --- | --- |
| Claude Code | Use the official, unmodified local CLI. Users sign in through Claude Code with their own subscription. | Preserve interactive sessions. TheCompany never handles Claude credentials or offers Claude sign-in itself: the guidance allows a user to sign in to the unmodified binary with their own subscription, and directs products to API keys otherwise. Subscription limits assume ordinary individual usage, so confirm applicable terms before enabling scheduled subscription-backed runs. [Anthropic guidance](https://code.claude.com/docs/en/legal-and-compliance) |
| Codex | Launch the official Codex App Server locally and use Codex-managed ChatGPT sign-in. | Subscription access is a requirement. Recheck eligibility and use the approved integration path before any commercial or hosted offering. [Codex App Server](https://learn.chatgpt.com/docs/app-server) · [Sign in with ChatGPT](https://learn.chatgpt.com/cookbook/articles/sign-in-with-chatgpt) |
| Google Antigravity | Launch the official `agy acp` subprocess and let it manage Google sign-in. | Consumer subscriptions are for sessions the user drives directly. Keep scheduled jobs, automated dispatch, and prompts generated by other agents out of this mode. A Kanban card can hold context and link to the interactive session. The maintainer's reply of 12 November 2026 excludes using `agy acp` as a backend worker inside another agent under consumer sign-in, with no exception for personal single-account use, and names a Gemini API key or Google Cloud authentication as the route for automated use. Treat that as a second, separately configured connection mode. [Google ACP docs](https://antigravity.google/docs/cli/acp/) · [Terms](https://www.antigravity.google/terms) · [Maintainer clarification](https://github.com/google-antigravity/antigravity-cli/issues/1493) |
| OpenCode | Launch `opencode acp` and configure it to use llama.cpp, FreeToken, or a remote OpenAI-compatible endpoint. | Treat OpenCode as the coding agent and the inference server as its backend. Preserve local, offline execution when the model and required tools are installed locally. [OpenCode ACP](https://opencode.ai/docs/cli/acp/) · [Provider configuration](https://opencode.ai/docs/providers/) · [FreeToken quick start](https://github.com/FlashML-org/FreeToken/blob/main/docs/quickstart.md) |

Model accounts, provider credentials and limits remain per user. Provider capability checks apply at dispatch time, including when a card is reassigned or a trigger fires. A failed local run must never silently fall back to a cloud model.

Each adapter declares its capabilities, and the UI and dispatcher read them instead of assuming Claude Code's behavior: streaming, permission prompts, cancellation, resume, model switching, subagent reporting, usage or quota reporting, and whether automated dispatch is allowed under the current sign-in. `OfficeEvent` is the common event set. A capability an adapter lacks is shown as unavailable, never emulated silently. Two of the four agents speak ACP, so one ACP client in Rust serves both OpenCode and Antigravity.

## Planning and memory integrations

**GSD Core.** Let each project opt in to a pinned release of `@opengsd/gsd-core` through its official installer for the selected agent runtime. Begin with planning and verification. Keep GSD artifacts in the project workspace and link them to the relevant cards. TheCompany owns card assignment and office capacity. If execution waves are added later, any work admitted by TheCompany must use its normal capacity checks and provider eligibility rules. [GSD Core](https://github.com/open-gsd/gsd-core)

**Sage.** Connect to a configured local Sage node. Use MCP for compatible agent sessions and evaluate the signed REST API for Rust-managed writes and recall. Scope memory by project and agent identity. Store work summaries and recall references in Sage. Keep card ownership, schedule state and restart checkpoints in SQLite so closing or reopening an office does not depend on semantic recall. Keep credentials and full transcripts out of checkpoints. A local node serves on port 8080 by default, answers `GET /health`, and exposes MCP over stdio through `sage-gui mcp`; the connection check in setup can rely on these. [Sage](https://github.com/l33tdawg/sage)

## Working hours and shift changes

Use a company schedule with an explicit time zone and optional office overrides. The boss can end a shift early and reopen it manually. At close, stop new claims and automated starts for the affected offices. Scheduled work waits for the next eligible opening. Allow active turns to reach a safe stopping point within a bounded grace period. If a turn cannot finish in time, request cancellation through the provider and preserve its worktree and last known state.

Before an agent leaves, save a restart checkpoint with its project, card, session reference, worktree, completed work, pending approvals or blockers, and next step. Persist it locally and sync a scoped summary to Sage. If Sage is unavailable, retain the checkpoint locally and show that sync is pending. Mark the agent off duty after its run ends, release its inference capacity, and keep the card paused with its assignee. Reopening restores the saved context and checks capacity and provider rules before work resumes. Interactive-only providers still require the user to drive the next session. For an interrupted turn, show the last confirmed state and require review if continuation is ambiguous.

## Local model scheduling

Track capacity per inference host or shared GPU pool. Two endpoints on the same RTX 5070 must share the same limit. Inference capacity is shared across projects. Define two independent settings:

- **Resident-model limit.** How many distinct model instances may be loaded at once. Set this to **one** on the initial RTX 5070 setup. Keep the existing llama.cpp router's `--models-max 1` as the runtime limit.
- **Inference concurrency.** How many requests may run concurrently on that host or model. Allow several open sessions on the same model. They can generate concurrently up to the configured capacity, and queue when it is exhausted.

Grant capacity to running inference requests and release it when generation ends. A request for another model waits visibly until the active model drains. Stop admitting new requests to that model when a switch is due, so repeated work cannot starve the queue. Confirm the next model is ready before dispatch, and reconcile leases on cancellation, failure, or restart. Keep queued work blocked or retryable when the host is unavailable.

Use server-side residency controls where available, and route managed traffic through the scheduler or an inference gateway so independent sessions cannot bypass admission control. For an externally managed server, TheCompany can limit its own traffic. Actual residency and eviction depend on that server's controls.

An agent such as OpenCode calls its inference endpoint directly, so TheCompany does not see individual requests unless a gateway sits in between. Start with a lease per agent turn, granted when the turn starts and released when it ends, fails, or is cancelled. This is coarser than per-request admission and needs no proxy. Add the gateway only if turn-level leases prove too conservative. On llama.cpp, `--models-max` bounds resident models in router mode (the default is 4, so set it explicitly) and `-np` / `--parallel` sets the number of server slots. Read the configured slot count as the concurrency limit instead of duplicating it, and check how the context window is divided among slots before raising it. FreeToken serves OpenAI-compatible and Anthropic-compatible APIs on `127.0.0.1:1919`; confirm its license before depending on it. [llama.cpp server reference](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

## Delivery milestones

| Milestone | Outcome |
| --- | --- |
| **0 · Establish the fork** | The GitHub fork is in place and its upstream baseline is recorded. Keep the existing build runnable. Inventory reused components, fonts, icons, and sprites. Capture the current room and session flows for comparison. Point packaging and updates away from upstream (`electron-builder.yml` publish target and app id) or disable them. Add an `AGENTS.md` so that non-Claude agents receive the commands and rules now in `CLAUDE.md`, and update both for TheCompany. Confirm the feature disposition table. |
| **1 · Validate the Rust migration** | Open the inherited office in Tauri on Linux and confirm that the room, dialogs, and session panel render and perform acceptably under WebKitGTK, since the UI has only been used in Chromium. Complete a session through the Rust backend, including cancellation and resume. Add adapter contract tests using fixture events and verify one signed-in run manually. |
| **2 · Prove the company workflow** | Ship boss-first onboarding, connection checks, office columns, developer and QA CVs, custom hiring, skill-based claims, manual assignment, and headcount-based capacity. Demonstrate two projects progressing in parallel and a cross-office handoff that skips an unrelated column. Run OpenCode against the existing llama.cpp router. Demonstrate same-model sharing, queued switching, and cancellation on the RTX 5070. Preserve the break room and automation room. |
| **3 · Complete the initial provider set** | Validate subscription-backed Codex and interactive Antigravity, FreeToken, and a remote inference endpoint. Test provider restrictions at dispatch and add a scheduled run for an eligible agent. Build the Linux package and verify notices and credentials handling before release. |
| **4 · Plan, remember, and resume work** | Validate GSD Core planning and verification, including both kickoff paths. Connect Sage and demonstrate scoped recall and the read-only Archive after a shift ends. Exercise the local checkpoint fallback with Sage offline and verify that interactive-only agents resume with operator input. |

The first usable version should pass these checks:

- A fresh Linux install creates the boss first. The boss can verify a ready connection, see why a broken one is unavailable, skip unused connections, and continue to office setup. The boss can preview a catalog CV, hire or create an agent, and appoint an office leader. Each office has one Kanban column.
- Two projects progress concurrently through different sets of offices. The project filter keeps each project's cards and handoffs together.
- A card moves directly between the offices it needs, skipping unrelated columns. Its project, assignment history, comments, and linked diff survive a restart.
- A free member with the required skills can claim a queued job in their office. Busy members and members missing a required skill cannot self-claim it. The boss can assign jobs company-wide, and an office leader can assign jobs within their own office.
- An office with two workers can run at most two jobs across all projects. If each worker is active on a different project, a third job stays queued even if manually assigned or the board is filtered to one project. If two eligible workers try to claim the same job at once, only one succeeds.
- Two sessions can use the same loaded model. A request for another model queues at the one-model limit. Cancelling or failing a run releases capacity and permits the next eligible request.
- Codex and Antigravity each complete an interactive run under a signed-in subscription without an API key. A scheduled Antigravity run under consumer sign-in is rejected before dispatch.
- A parked session resumes from the break room. An eligible scheduled run and its outcome are visible in the automation room.

Verify the integrations and shift lifecycle separately:

- GSD Core links planning and verification artifacts to the correct project and cards. A greenfield kickoff yields a draft brief, and a brownfield kickoff records the existing baseline before planning the next phase. Only the boss-selected crew participates.
- The Archive shows an authorized checkpoint and its Sage entry when available. With Sage offline, it still shows the local checkpoint and reports the pending sync.
- Closing an office stops fresh work. A worker leaving mid-card can resume from the saved checkpoint after reopening, including when Sage was offline at close. Recall for one project does not supply another project’s memory without explicit access.
- Manual early close follows the same lifecycle as scheduled close. An interactive-only agent awaits user input on reopening.

## GSD kickoff for TheCompany itself

TheCompany is a brownfield kickoff because it starts from the Open Space fork. In the Codex Cloud environment, use the installed GSD onboarding skill (look for `gsd-onboard` in the Codex skills picker). Follow its handoff to map the codebase and ingest this proposal, then review the resulting requirements and roadmap before executing a phase. The proposal describes product requirements. The codebase map records what the inherited app already does.

The sequence below follows the GSD brownfield tutorial as of this review. Skill names are shown without a prefix because Codex lists them in its `/skills` picker.

1. **Install.** `npx @opengsd/gsd-core@latest --codex --global` places the skills under `~/.codex/skills/gsd-*`. It needs Codex CLI 0.130.0 or later (0.137.0 for hook events) and a restart of Codex afterwards. Pin the version actually used instead of `@latest`, since the repository's default branch is `next`. A cloud container is ephemeral, so the install belongs in the environment's setup script; confirm that a global install is visible to the cloud agent.
2. **Onboard and map.** Run `gsd-onboard`, then `gsd-map-codebase`. The mapper writes `.planning/codebase/` (`STACK`, `ARCHITECTURE`, `STRUCTURE`, `CONVENTIONS`, `TESTING`, `INTEGRATIONS`, `CONCERNS`). Point it at `docs/ARCHITECTURE.md` and `CLAUDE.md`, which already hold the inherited rules, and at the baseline section above.
3. **Ingest this proposal.** Run `gsd-onboard` again in a fresh context. When it detects this document as a requirements source, take the recommended docs-ingest handoff, then rerun `gsd-onboard`.
4. **Create the project.** `gsd-new-project` produces `.planning/PROJECT.md`, `REQUIREMENTS.md`, `ROADMAP.md`, and `STATE.md`. A final `gsd-onboard` writes `.planning/onboarding/SUMMARY.md`. Review the requirements and roadmap against the milestones and acceptance checks here before going further.
5. **Run the first phase.** `gsd-discuss-phase 1`, `gsd-plan-phase 1`, then `gsd-execute-phase 1`, `gsd-verify-work 1`, and `gsd-ship 1`, each in a fresh context.

Commit `.planning/` to the repository: it is the only state that survives between cloud sessions, and `.gitignore` does not exclude it. The roadmap GSD generates should keep milestone 0 as its own first phase, because it is small, verifiable in the cloud, and removes the upstream publishing risk before anything is built.

What a cloud session can and cannot verify shapes the first phases. The Node checks and all Rust tests of the core and runtime crates run headless. Building the Tauri shell needs the WebKitGTK 4.1 development packages in the environment, and judging rendering, sign-in flows, and GPU scheduling needs the Linux desktop. Plan each phase so that its cloud-verifiable part has automated checks and its desktop part has a short written manual checklist.

For the first implementation phase, keep the slice small: open the inherited UI in Tauri against the local server and identify the transport boundary for a single Rust-backed session. Confirm how to verify Linux desktop behavior outside the cloud session. Then decide which adapter to use for the first live lifecycle test and record how streaming, approvals, cancellation, and resume will be checked. Catalog expansion, automatic model ranking, and live kickoff meetings belong to later phases. [GSD brownfield onboarding](https://github.com/open-gsd/gsd-core/blob/next/docs/tutorials/onboarding-an-existing-codebase.md) · [GSD setup for Codex](https://github.com/open-gsd/gsd-core/blob/next/docs/how-to/install-on-your-runtime.md#codex)

## Open decisions for the first phases

These are not settled by the text above. Each has a recommendation so that planning is not blocked; record the outcome as a short decision note when it is taken.

| Decision | Recommendation | Needed by |
| --- | --- | --- |
| Frontend transport to the Rust backend | Serve the existing WebSocket protocol from Rust on loopback; use Tauri commands for native concerns only. | Milestone 1 |
| Keeping Rust and TypeScript protocol types in step | Generate TypeScript from the Rust types once Rust owns a message, and replay the existing fixtures as contract tests until then. | Milestone 1 |
| How offices map to rooms | One room per office with a switcher, reusing the inherited themes to tell offices apart. Cap an office at the 12 desks of a room for the MVP. | Milestone 2 |
| Membership | One office per agent for the MVP. The boss is not a worker and does not count toward capacity. | Milestone 2 |
| Card status model | Keep status separate from the office column: queued, reserved, active, paused, blocked, done. A handoff moves the card to the next office as queued. | Milestone 2 |
| Capacity outside working hours | Count on-duty workers only. A paused card keeps its assignee but frees the slot, and resumes ahead of new claims when its worker returns. | Milestone 2, revisited in 4 |
| Inherited data in `~/.open-space` | Use a new data directory and offer a one-time import of crew and looks. Leave the Open Space directory untouched. | Milestone 2 |
| Interface language | English as the reference with French kept as a translation; new strings in both. | Milestone 0 |
| Fate of the Node server | Remove each module once its Rust replacement passes the same fixtures. Do not ship Node in the packaged MVP. | Milestone 3 |

## Risks to watch

- **WebKitGTK.** The canvas room at about 15 frames per second, native `<dialog>` elements, container queries, and video attachments have only been exercised in Chromium. A rendering or performance gap here affects every later milestone, which is why milestone 1 checks it first.
- **Undocumented CLI surfaces.** The Claude Code integration relies on an unversioned stream-json format and on `--permission-prompt-tool stdio`, which does not appear in the CLI help. The Rust adapter inherits this fragility. Keep the fixtures current and fail loudly on an unknown event.
- **Scope of the port.** The server is about 16,000 lines with broad feature coverage. Porting by feature parity would consume the schedule. The disposition table exists to keep the port limited to what the company workflow needs.
- **Provider terms.** Three of the four integrations depend on subscription terms that can change. Eligibility is therefore data checked at dispatch, not a constant in code.
- **Upstream drift.** Open Space releases frequently. Decide whether the fork tracks upstream for the frontend during the migration or freezes at 1.37.6. Freezing is simpler once the Rust protocol diverges.

## Licensing and release decisions

Retain the upstream MIT text and both copyright notices for **VibesMoney** and **Fantomiald** in source and distributed copies containing upstream code. Credit Open Space and its predecessor, `bureau-des-agents`. Carry the applicable OFL notices for the bundled fonts and ISC notice for Lucide. Replace the upstream fan-reference outfits and mascots with original assets before publication unless their rights are confirmed. Verify redistribution rights separately before bundling any executable or model weights. [Upstream license](https://github.com/Fantomiald/open-space/blob/main/LICENSE) · [Upstream credits](https://github.com/Fantomiald/open-space#credits)

Paperclip and GSD Core use MIT. Include their original copyright and permission notices if their code or other covered material is redistributed. Sage and the Cloudflare skills repository use Apache 2.0. If their covered material is bundled or adapted, preserve applicable notices, include Apache 2.0, mark modified files, and carry required NOTICE attributions when supplied. Check the exact release, asset, skill, template, and dependency before bundling it. TheCompany’s own code can remain MIT while reused files retain their applicable terms. Start with external integrations and original catalog content. [Paperclip license](https://github.com/paperclipai/paperclip/blob/master/LICENSE) · [GSD Core license](https://github.com/open-gsd/gsd-core/blob/next/LICENSE) · [Sage license](https://github.com/l33tdawg/sage/blob/main/LICENSE) · [Cloudflare skills license](https://github.com/cloudflare/skills/blob/main/LICENSE) · [Apache 2.0 terms](https://www.apache.org/licenses/LICENSE-2.0.html)

Use **TheCompany** as the working title and develop original branding. The name has no trademark clearance yet. Before public release, check similar marks in Italy and the EU, starting with downloadable software and extending to hosted services if those enter scope. [EUIPO availability guidance](https://www.euipo.europa.eu/en/trade-marks/before-applying/availability) · [TMview](https://www.tmdn.org/tmview/)

The proposed defaults for kickoff are **MIT, Linux-first, local and single-operator, and user-installed provider CLIs**. Revisit cross-platform packaging, compatibility with existing Open Space data, and service startup after the first end-to-end workflow is proven.
