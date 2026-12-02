# TheCompany

## Project proposal

**Status** · Draft for kickoff  
**Upstream** · [Fantomiald/open-space](https://github.com/Fantomiald/open-space)  
**Initial target** · Linux desktop, local-first, single operator  
**Proposed license** · MIT, with upstream and third-party notices preserved

## Purpose

TheCompany is a fork of Open Space that turns its pixel-art office into a company of coding agents. The operator, represented as the boss, creates offices, assigns crew members roles and competencies, and follows work across teams and parallel projects on a shared Kanban board. Crew members can use different coding agents or models, while one host-level scheduler manages access to local inference capacity.

The fork retains the recognizable office, crew avatars, break room, and automation room. It reuses the React/TypeScript frontend where practical, replaces Electron with Tauri 2, and moves backend responsibilities into Rust. The [GitHub fork](https://github.com/ilpanich/TheCompany) starts from [Open Space 1.37.6](https://github.com/Fantomiald/open-space/commit/e8078aa6678021e993fb06afdb1c37ff1a5c49fa).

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

Treat streaming output, attachments, and upstream mods as untrusted content. Keep them isolated from privileged Tauri commands. Rust owns subprocess launches and filesystem checks. Bind any local control endpoint to loopback by default. See [Tauri commands and channels](https://v2.tauri.app/develop/calling-rust/) and [Tauri capabilities](https://v2.tauri.app/security/capabilities/).

## Agent and subscription support

| Agent | Proposed integration | First-release boundary |
| --- | --- | --- |
| Claude Code | Use the official, unmodified local CLI. Users sign in through Claude Code with their own subscription. | Preserve interactive sessions. Confirm applicable terms before enabling scheduled subscription-backed runs. [Anthropic guidance](https://code.claude.com/docs/en/legal-and-compliance) |
| Codex | Launch the official Codex App Server locally and use Codex-managed ChatGPT sign-in. | Subscription access is a requirement. Recheck eligibility and use the approved integration path before any commercial or hosted offering. [Codex App Server](https://learn.chatgpt.com/docs/app-server) · [Sign in with ChatGPT](https://learn.chatgpt.com/cookbook/articles/sign-in-with-chatgpt) |
| Google Antigravity | Launch the official `agy acp` subprocess and let it manage Google sign-in. | Consumer subscriptions are for sessions the user drives directly. Keep scheduled jobs, automated dispatch, and prompts generated by other agents out of this mode. A Kanban card can hold context and link to the interactive session. [Google ACP docs](https://antigravity.google/docs/cli/acp/) · [Terms](https://www.antigravity.google/terms) · [Maintainer clarification](https://github.com/google-antigravity/antigravity-cli/issues/1493) |
| OpenCode | Launch `opencode acp` and configure it to use llama.cpp, FreeToken, or a remote OpenAI-compatible endpoint. | Treat OpenCode as the coding agent and the inference server as its backend. Preserve local, offline execution when the model and required tools are installed locally. [OpenCode ACP](https://opencode.ai/docs/cli/acp/) · [Provider configuration](https://opencode.ai/docs/providers/) · [FreeToken quick start](https://github.com/FlashML-org/FreeToken/blob/main/docs/quickstart.md) |

Model accounts, provider credentials and limits remain per user. Provider capability checks apply at dispatch time, including when a card is reassigned or a trigger fires. A failed local run must never silently fall back to a cloud model.

## Planning and memory integrations

**GSD Core.** Let each project opt in to a pinned release of `@opengsd/gsd-core` through its official installer for the selected agent runtime. Begin with planning and verification. Keep GSD artifacts in the project workspace and link them to the relevant cards. TheCompany owns card assignment and office capacity. If execution waves are added later, any work admitted by TheCompany must use its normal capacity checks and provider eligibility rules. [GSD Core](https://github.com/open-gsd/gsd-core)

**Sage.** Connect to a configured local Sage node. Use MCP for compatible agent sessions and evaluate the signed REST API for Rust-managed writes and recall. Scope memory by project and agent identity. Store work summaries and recall references in Sage. Keep card ownership, schedule state and restart checkpoints in SQLite so closing or reopening an office does not depend on semantic recall. Keep credentials and full transcripts out of checkpoints. [Sage](https://github.com/l33tdawg/sage)

## Working hours and shift changes

Use a company schedule with an explicit time zone and optional office overrides. The boss can end a shift early and reopen it manually. At close, stop new claims and automated starts for the affected offices. Scheduled work waits for the next eligible opening. Allow active turns to reach a safe stopping point within a bounded grace period. If a turn cannot finish in time, request cancellation through the provider and preserve its worktree and last known state.

Before an agent leaves, save a restart checkpoint with its project, card, session reference, worktree, completed work, pending approvals or blockers, and next step. Persist it locally and sync a scoped summary to Sage. If Sage is unavailable, retain the checkpoint locally and show that sync is pending. Mark the agent off duty after its run ends, release its inference capacity, and keep the card paused with its assignee. Reopening restores the saved context and checks capacity and provider rules before work resumes. Interactive-only providers still require the user to drive the next session. For an interrupted turn, show the last confirmed state and require review if continuation is ambiguous.

## Local model scheduling

Track capacity per inference host or shared GPU pool. Two endpoints on the same RTX 5070 must share the same limit. Inference capacity is shared across projects. Define two independent settings:

- **Resident-model limit.** How many distinct model instances may be loaded at once. Set this to **one** on the initial RTX 5070 setup. Keep the existing llama.cpp router's `--models-max 1` as the runtime limit.
- **Inference concurrency.** How many requests may run concurrently on that host or model. Allow several open sessions on the same model. They can generate concurrently up to the configured capacity, and queue when it is exhausted.

Grant capacity to running inference requests and release it when generation ends. A request for another model waits visibly until the active model drains. Stop admitting new requests to that model when a switch is due, so repeated work cannot starve the queue. Confirm the next model is ready before dispatch, and reconcile leases on cancellation, failure, or restart. Keep queued work blocked or retryable when the host is unavailable.

Use server-side residency controls where available, and route managed traffic through the scheduler or an inference gateway so independent sessions cannot bypass admission control. For an externally managed server, TheCompany can limit its own traffic. Actual residency and eviction depend on that server's controls. [llama.cpp server reference](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md)

## Delivery milestones

| Milestone | Outcome |
| --- | --- |
| **0 · Establish the fork** | The GitHub fork is in place and its upstream baseline is recorded. Keep the existing build runnable. Inventory reused components, fonts, icons, and sprites. Capture the current room and session flows for comparison. |
| **1 · Validate the Rust migration** | Open the inherited office in Tauri on Linux. Complete a session through the Rust backend, including cancellation and resume. Add adapter contract tests using fixture events and verify one signed-in run manually. |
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

For the first implementation phase, keep the slice small: open the inherited UI in Tauri against the local server and identify the transport boundary for a single Rust-backed session. Confirm how to verify Linux desktop behavior outside the cloud session. Then decide which adapter to use for the first live lifecycle test and record how streaming, approvals, cancellation, and resume will be checked. Catalog expansion, automatic model ranking, and live kickoff meetings belong to later phases. [GSD brownfield onboarding](https://github.com/open-gsd/gsd-core/blob/next/docs/tutorials/onboarding-an-existing-codebase.md) · [GSD setup for Codex](https://github.com/open-gsd/gsd-core/blob/next/docs/how-to/install-on-your-runtime.md#codex)

## Licensing and release decisions

Retain the upstream MIT text and both copyright notices for **VibesMoney** and **Fantomiald** in source and distributed copies containing upstream code. Credit Open Space and its predecessor, `bureau-des-agents`. Carry the applicable OFL notices for the bundled fonts and ISC notice for Lucide. Replace the upstream fan-reference outfits and mascots with original assets before publication unless their rights are confirmed. Verify redistribution rights separately before bundling any executable or model weights. [Upstream license](https://github.com/Fantomiald/open-space/blob/main/LICENSE) · [Upstream credits](https://github.com/Fantomiald/open-space#credits)

Paperclip and GSD Core use MIT. Include their original copyright and permission notices if their code or other covered material is redistributed. Sage and the Cloudflare skills repository use Apache 2.0. If their covered material is bundled or adapted, preserve applicable notices, include Apache 2.0, mark modified files, and carry required NOTICE attributions when supplied. Check the exact release, asset, skill, template, and dependency before bundling it. TheCompany’s own code can remain MIT while reused files retain their applicable terms. Start with external integrations and original catalog content. [Paperclip license](https://github.com/paperclipai/paperclip/blob/master/LICENSE) · [GSD Core license](https://github.com/open-gsd/gsd-core/blob/next/LICENSE) · [Sage license](https://github.com/l33tdawg/sage/blob/main/LICENSE) · [Cloudflare skills license](https://github.com/cloudflare/skills/blob/main/LICENSE) · [Apache 2.0 terms](https://www.apache.org/licenses/LICENSE-2.0.html)

Use **TheCompany** as the working title and develop original branding. The name has no trademark clearance yet. Before public release, check similar marks in Italy and the EU, starting with downloadable software and extending to hosted services if those enter scope. [EUIPO availability guidance](https://www.euipo.europa.eu/en/trade-marks/before-applying/availability) · [TMview](https://www.tmdn.org/tmview/)

The proposed defaults for kickoff are **MIT, Linux-first, local and single-operator, and user-installed provider CLIs**. Revisit cross-platform packaging, compatibility with existing Open Space data, and service startup after the first end-to-end workflow is proven.
