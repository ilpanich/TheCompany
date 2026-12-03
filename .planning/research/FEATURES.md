# Feature Research

**Domain:** Multi-agent coding orchestration with an "AI company" layer (offices, roles, Kanban, handoffs, capacity, local inference), local-first, single operator, Linux desktop
**Researched:** 2026-12-03
**Confidence:** MEDIUM overall. HIGH for Claude Code agent teams (official docs), the ACP protocol and the Open Space baseline. MEDIUM for Paperclip, Vibe Kanban, Claude Squad, Conductor and Devin (official READMEs or docs, but shallow pages). LOW for llama.cpp router behaviour and the Paperclip internals (third-party mirrors and issue threads). Tiers were assigned by judgement from source type; the `classify-confidence` seam was not run.

Scope note: the already-validated Open Space features (room, looks, sessions, permission modes, worktrees and diffs, break room, automation room, built-in browser) are not re-researched. This file covers only the NEW company-of-agents layer. Requirement-ready IDs (for example `ONB-1`) are given so the roadmapper and requirements step can cite them.

## What the landscape looks like (one paragraph per family)

- **Worktree session managers** (Claude Squad, Crystal, Conductor, Superset, Nimbalyst): one human, N parallel agent sessions, each in its own git worktree, with diff review and PR or merge. There is no org model, no routing between teams and no capacity model beyond "how many tabs you opened". Crystal was deprecated in Feb 2026 in favour of Nimbalyst. Table stakes for this family are already inherited from Open Space.
- **Kanban-for-agents** (Vibe Kanban, Bloop): issues on a board, each issue spawns a workspace (branch, terminal, dev server) for a chosen agent, and inline diff comments are sent back to the agent. Bloop shut down on 2026-04-10 and the board became export-only. The lesson for TheCompany is to stay local-first and never depend on a hosted service. The board here is a single-agent-per-card launcher, with no skills routing, no claims and no WIP model.
- **Company control planes** (Paperclip): org chart, reporting lines, goals, atomic task checkout, a heartbeat or wakeup queue (timer, assignment, on-demand, automation), budgets, approvals including hire approvals, run history, a skill studio and a versioned team catalog. This is the closest conceptual match, and the proposal already adopts it as a design reference only. It targets a server and database deployment and cloud API budgets. TheCompany's differentiators are local GPU residency, subscription-CLI provider eligibility and the pixel-art office.
- **Agent-native team features** (Claude Code agent teams, experimental): a lead plus teammates, a shared task list with pending, in progress and completed states, dependencies that unblock automatically, file-locked self-claiming, a mailbox and hooks (`TaskCreated`, `TaskCompleted`, `TeammateIdle`) as quality gates. Its known weaknesses are no session resume, task status that lags because agents forget to mark tasks complete, one team per session, and teammates inheriting the lead's permission mode. These are exactly what an external runtime-owned control plane should fix.
- **Autonomous engineer platforms** (Devin, OpenHands): ticket-triggered sessions (Linear, Slack, GitHub), playbooks, machine snapshots, schedule and webhook automations, parallel sessions, sub-agent delegation. They are cloud-first and sandbox-centric, so they offer no per-office capacity or local inference scheduling.
- **Role frameworks** (CrewAI, AutoGen): role, goal and backstory prompts, a manager agent in a hierarchical process, and delegation. These are library abstractions for LLM calls, not coding-agent supervision. They are useful for the vocabulary of role profiles, but they are not a model for dispatch.

---

## Feature Landscape

### Category 1. Onboarding and connections

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| ONB-1 | Boss profile and avatar as first-run step | Proposal "boss-first"; reuses `self` crew member and avatar editor | LOW | Reuses Open Space looks and `crew.json` self member. Must land before offices, because the boss owns the company |
| ONB-2 | Agent CLI discovery (`claude`, `codex`, `agy`, `opencode`) on PATH with manual path override | Every orchestrator (Conductor, Vibe Kanban, Claude Squad) detects installed agents | LOW | Runtime runs `which` plus `--version`. Manual override is required because GUI-launched apps often get a stripped PATH on Linux |
| ONB-3 | Per-connection readiness state: missing, incompatible, unauthenticated, ready, with next action text | Users abandon setup when a failure has no remedy | MEDIUM | A state machine per connection with an explicit "next action" string. Dispatch is blocked unless the connection is ready |
| ONB-4 | Auth check without handling credentials | Providers own sign-in; TheCompany must never store tokens | MEDIUM | Per-provider probes. ACP exposes `authMethods` in the `initialize` response and an `authenticate` call, so `agy` and `opencode` can be probed uniformly. Claude Code and Codex need CLI or App Server specific probes. Verify each per provider |
| ONB-5 | Model-server reachability and "selected model exists" check | llama.cpp, FreeToken and remote endpoints fail silently otherwise | MEDIUM | Hit `/v1/models` or the router's model list on loopback or configured hosts. The only outbound call permitted besides provider CLIs |
| ONB-6 | Skip unused connections and revisit later | Proposal requirement; most users have 1 or 2 providers | LOW | Connection list is a first-class settings screen, not a one-shot wizard |
| ONB-7 | Re-check connection health before dispatch, not only at setup | Auth expires and servers go down; stale "ready" causes failed unattended runs | LOW | Cache with TTL, plus a forced recheck on dispatch and reassignment |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| ONB-8 | Capability matrix per connection (interactive only, unattended allowed, resume supported, MCP injectable, plan mode) | Drives provider eligibility everywhere else; no competitor models this | MEDIUM | Static from the adapter contract plus dynamic from probes (for example ACP `loadSession` capability). Foundation for the AUT category |
| ONB-9 | Model-server and runtime linked as two separate objects (OpenCode runtime + llama.cpp endpoint) | Matches the real topology and the scheduler's "host" notion | MEDIUM | Endpoint carries host id for capacity sharing. Two endpoints on the same GPU must share one limit |
| ONB-10 | Unattended-run toggle shown at connection level, off by default, with terms note | Encodes subscription terms in the product | LOW | Source of truth for the reserve-and-notify behaviour in WRK-12 |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Store API keys or tokens in the app to "simplify login" | Convenience | Violates the credentials constraint; risk of leaking into SQLite, checkpoints and the Archive | Provider-owned sign-in; OS credential store only for TheCompany's own secrets |
| Auto-install missing agent CLIs | One-click setup | Redistribution and trust problems, and the terms require user-installed, unmodified official CLIs | Show the official install link as the "next action" |
| Mandatory connect-everything wizard | Looks complete | Blocks users with one provider | Skippable connections (ONB-6) |
| Cloud account or telemetry sign-up | Common in competitors | Out of scope: local only, no outbound calls | None |

### Category 2. Offices, teams, roles, hiring, skills, seniority

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| ORG-1 | Create, rename and archive offices with name and responsibilities | Basic company model; Paperclip has org units, Open Space has rooms | LOW | Office = Kanban column = capacity unit. Persist in SQLite |
| ORG-2 | Office membership and a designated leader | Proposal; Paperclip reporting lines; leaders create cards and assign within the office | LOW | Flat membership plus one leader per office. A full org chart tree is not needed |
| ORG-3 | Hire from a catalog: CV preview before hiring (responsibilities, skills with sources, supported providers, required tools and permissions, setup needed) | Paperclip team catalog does preview then install; unseen hires are a trust problem for subscription and tool access | MEDIUM | Preview must be side-effect free, as in Paperclip's "preview shows the plan without writing". Tools preview does not grant them |
| ORG-4 | Custom agent hire (from scratch) | Catalog will never cover everything; CrewAI, Paperclip and Devin all allow custom roles | LOW | Same record shape as a catalog hire; source = custom |
| ORG-5 | Provider and model chosen at hire time, validated against connection readiness | Paperclip lets you "pick model and harness per agent" | LOW | Reject if the connection is missing or incompatible, with next action |
| ORG-6 | Versioned profile snapshot per hire | Proposal; Paperclip tracks installed team versions and flags newer ones | MEDIUM | Immutable snapshot row. Catalog updates produce a "review changes" prompt, never an auto-upgrade |
| ORG-7 | Explicit seniority on the CV, independent of the model | Proposal decision | LOW | Enum or ordered label (junior, mid, senior, lead). Not used for automated ranking in v1. May be a soft preference for dispatch ordering only |
| ORG-8 | Skills as dispatch criteria: required skills on cards, skills on workers | The self-claim rule depends on it | MEDIUM | Skills are tags in v1 (matching), with source, version and license metadata. Matching is set inclusion, deliberately dumb |
| ORG-9 | Developer and QA catalog profiles (seed) | Needed for the first cross-office handoff demo | MEDIUM | Original content, with licenses checked for any bundled third-party skill. Authoring tested skills is the real cost, not the schema |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| ORG-10 | Skill provenance record: source URL, pinned version, license, runtime compatibility, required access | Competitors install skills blind; this makes the catalog auditable and license-safe for a public OSS release | MEDIUM | Paperclip optional teams can pull skills from GitHub, URLs or skills.sh with explicit opt-in; the same opt-in idea applies |
| ORG-11 | Seniority separate from model, with a documented rule that a model change never changes authority or tools | Prevents the "swap the model, silently gain power" failure | LOW | Mostly a data-model decision plus UI copy |
| ORG-12 | Skill smoke evaluations (small eval task per catalog skill) | Proposal wants curated, tested skills; Paperclip skill studio runs skills against saved inputs | HIGH | Defer the harness. Start with a manual checklist per catalog entry; automate later |
| ORG-13 | Team templates (install a pre-wired office with members) | Paperclip team catalog (core executive, product-engineering) | MEDIUM | v1.x. Per-office hiring from the catalog covers the demo |
| ORG-14 | Office character in the room: each office a visible area with its workers seated and its WIP shown | Differentiates on the pixel-art identity; no competitor has it | MEDIUM | Reuse room logic (`seats`, `cast`, `scene`). Offices map to zones or desks |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Automated model-based seniority ranking | Looks smart | No role-specific evals exist yet; false authority | Explicit seniority now (proposal decision) |
| Deep org-chart trees, multi-level CEO, CTO, VP hierarchies | Paperclip, CrewAI hierarchical process | Single operator has no need; hierarchy adds delegation loops (CrewAI turned delegation off by default for this reason) | Boss, office leaders, workers: two levels |
| Agent-to-agent free-form delegation or chat | CrewAI, AutoGen, agent teams | Token cost, coordination overhead and permission-bypass risk; agent-teams docs recommend against it for sequential or file-overlapping work | Handoff through cards with recorded notes |
| Hire approval gates (Paperclip board approval) | Governance | The boss is the only approver, so the gate is redundant | The CV preview and the hire action itself are the approval |
| Catalog of 30 role families up front | Looks complete | Untested skills are worse than none; skill curation is the bottleneck | Developer and QA only, grown as skills are tested |
| Auto-importing third-party team packs | Quick start | License and prompt-injection risk (skills are prompts) | Provenance record plus explicit opt-in (ORG-10) |

### Category 3. Kanban and work items: routing, handoffs, claims, WIP, reservations, card-scoped tools

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| WRK-1 | Company board with one column per office, filter by office, project, assignee | Vibe Kanban, Paperclip; the proposal's primary UI | MEDIUM | Reuses nothing from Open Space UI directly (new surface). Filter changes visibility only, never capacity counts |
| WRK-2 | Cards belong to exactly one project and keep it across handoffs | Proposal; Paperclip has project and goal links | LOW | Project is an immutable FK on the card |
| WRK-3 | Card fields: title, description, required skills, acceptance criteria, current office, assignee, status, comments, links to sessions, worktrees, diffs, artifacts | Every tracker; acceptance criteria drives QA review | MEDIUM | SQLite-backed, survives restart (a v1 check) |
| WRK-4 | Default route set at creation, a route is an ordered list of offices, skipping allowed | Proposal ("skip Design") | MEDIUM | Route is data on the card. Handoff pops the next office or overrides it |
| WRK-5 | Handoff with recorded notes: done, remaining, next office, plus a reason when the route changes | Proposal; Paperclip activity log; agent teams have no equivalent audit | MEDIUM | Structured handoff record rather than free text. Append-only history |
| WRK-6 | Atomic claim and start, no double claims | Paperclip atomic checkout (a conflicting checkout returns 409); agent teams use file locks | HIGH | One SQLite transaction (`BEGIN IMMEDIATE`) that checks card state, worker idle, skills, column capacity and provider eligibility, then writes the claim. Concurrency tests are mandatory. This is the heart of the core value |
| WRK-7 | One active job per worker | Proposal | LOW | Unique constraint on the active assignment |
| WRK-8 | Office WIP limit = headcount, counted across all projects | Proposal | MEDIUM | Computed from live members, not stored. Changing headcount while jobs run must not evict jobs |
| WRK-9 | Manual assignment: boss company-wide, leaders within their office | Proposal | LOW | Authority check at the runtime, not only in the UI |
| WRK-10 | Reservation: assigning to a busy worker or full column holds the card, and it starts when both are free | Proposal | MEDIUM | A state `reserved` with a promoter that re-evaluates on worker idle, capacity freed and shift open events. Same atomic path as claims |
| WRK-11 | Card creation by the boss and by office leaders | Proposal decision | LOW | Authority check. Workers cannot create cards in v1 |
| WRK-12 | Auto-claim of queued cards by a free, skilled worker, gated by the per-connection unattended toggle (off: reserve and notify the boss) | Paperclip assignment wakeups; Devin Linear ticket triggers | HIGH | The wake source is "card enters queue, worker goes idle, shift opens, capacity freed". Needs a dispatcher loop on the runtime with event-driven wakeups plus a coalescing rule, so ten events do not cause ten scans |
| WRK-13 | Card-scoped interface for agents to publish results (comment, attach diff or artifact, propose handoff) | Proposal; agent teams rely on agents self-updating tasks and suffer lag; Paperclip exposes a skill or API | HIGH | See the differentiator below for the safe design |
| WRK-14 | Persisted assignment history and linked diff | Proposal check | LOW | Append-only table |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| WRK-15 | Card-scoped MCP server on loopback, one capability token per session and card, exposing a deliberately small tool set (`get_card`, `add_comment`, `attach_diff`, `attach_artifact`, `propose_handoff`, `request_input`) | Lets Claude Code, OpenCode and Codex act on exactly one card without touching the board; the runtime, not the agent, performs state transitions | HIGH | Agents should propose; the runtime commits. This fixes agent-teams task-status lag (agents forget to mark done) by deriving "done" from the run ending plus a handoff proposal. Per-provider injection differs: OpenCode and ACP take `mcpServers` in `session/new`; Claude Code takes `--mcp-config`; Codex App Server has its own config. Antigravity (interactive only) may not be injectable. Needs per-adapter verification |
| WRK-16 | Capacity shown as data: column WIP bar with counts for active, reserved, queued, plus "waiting for GPU" as a distinct visible state | No competitor shows why a card is waiting | MEDIUM | Card status reasons: no free worker, missing skill, column full, provider not eligible, model switch pending, shift closed, awaiting boss |
| WRK-17 | Cross-project shared queue per office (two projects compete for the same Quality workers) | Core value; Vibe Kanban boards are single-project | MEDIUM | Natural outcome of WRK-8, but dispatch fairness needs a policy: FIFO with explicit priority, no starvation |
| WRK-18 | Reviewer isolation: a QA card's worker cannot be the card's previous implementer | Avoids self-review in the handoff loop | LOW | Simple constraint in the claim transaction |
| WRK-19 | Blocker dependencies between cards (blocked until another card completes), with auto-unblock | Paperclip blockers; agent teams auto-unblock dependents | MEDIUM | v1.x. The route covers sequencing across offices for v1 |
| WRK-20 | Quality gate hook on card completion (build, lint, tests must pass before handoff or done) | Agent teams `TaskCompleted` hook | MEDIUM | Runtime runs the project's configured check command in the worktree. v1.x |
| WRK-21 | Inline diff review with comments sent back to the agent as a follow-up turn | Vibe Kanban's most-praised feature | MEDIUM | Open Space already shows diffs. Sending review comments to the card's session is a small increment. v1.x |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Agents moving cards freely across the board (full board API for agents) | "True autonomy" | Bypasses claim, capacity and provider rules; prompt injection can reroute work | Card-scoped tool set only (WRK-15); the runtime owns transitions |
| Workers create and claim their own new cards (self-generating backlog) | Agent-teams style, Paperclip goals | Runaway work creation and token spend with no budget model | Only boss and leaders create cards (decided) |
| Per-project WIP limits as the primary limit | Natural Kanban | Contradicts "office headcount across all projects" and the shared-Quality scenario | Office WIP across projects, with the project filter as a view only |
| Drag-and-drop to start work | Familiar Kanban gesture | Bypasses claim checks; "dragging to Doing" would not be atomic | Dragging proposes an assignment or reservation, and the runtime validates |
| Multiple agents on the same card or same worktree | "Pair" mode | Merge conflicts (a study found a 19.8% textual conflict rate between identical parallel agents), the one-job-per-worker rule | One worker per card at a time; handoffs for collaboration |
| Hosted or shared board, multi-user roles, SSO | Paperclip, Vibe Kanban Cloud | Out of scope. Vibe Kanban's remote services were shut down | Local single-operator only; JSON or markdown export of cards |
| Drag a card back into an earlier office freely without a reason | Flexibility | Loses the audit trail | Route change allowed only with a recorded reason (decided) |
| Auto-merge or auto-PR on card completion | Full autonomy | Merge is a boss decision; not in the proposal | Diff attached; boss merges |

### Category 4. Session lifecycle: permissions and approvals, pause and resume, parking

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| SES-1 | Permission requests surfaced per session with approve or deny (existing) | Inherited | LOW | Must be re-implemented on the Rust adapters. ACP `session/request_permission` and the Claude stream-json permission flow both map to one common event |
| SES-2 | Central approvals queue across all sessions and cards | With N parallel workers, per-session dialogs do not scale. Agent-teams permission prompts bubble up to the lead for this reason | MEDIUM | A list view of pending approvals with card, worker, tool and a preview. The room can show a speech bubble per worker (existing bubbles logic) |
| SES-3 | Cancel, resume and idle release (existing) | Inherited | MEDIUM | Port to Rust per proposal M1. Cancellation must treat pending permission requests as not approved (ACP rule) |
| SES-4 | Session pause that keeps conversation and releases scarce resources (inference slot, column capacity optional) | Proposal break room semantics | MEDIUM | Break room already parks a session. New: a parked session never holds an inference lease |
| SES-5 | Permission modes per session; never `bypassPermissions` or `dontAsk` (existing rule) | Inherited security rule | LOW | Keep the allowlist in the adapter contract. Agent teams' own pitfall is that teammates inherit `bypassPermissions` from the lead |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| SES-6 | Unattended permission prompt pauses the session for the boss, keeps the worker held on the card, releases the inference slot | Decided behaviour. It avoids both a hung GPU and silently approving | HIGH | Cross-cutting: session state machine, scheduler lease release, card status "awaiting boss", notification. On approve, the job must re-acquire an inference slot (a queued re-admission, possibly behind a model switch) |
| SES-7 | Approval with remembered scope ("allow this tool pattern for this card or worktree") | Reduces prompt fatigue, the most common complaint with parallel agents | MEDIUM | Only within existing permission modes. v1.x. Needs care so it never widens beyond what the provider itself supports |
| SES-8 | Desktop notification and room cue when a worker is blocked on the boss | The boss must find out without watching the board | LOW | Tauri notification plus the room bubble. Honour the loopback and no-outbound rule (no push services) |
| SES-9 | Wake on "boss answered" instead of polling | Paperclip wake on assignment or follow-up message | MEDIUM | Event-driven resume via the dispatcher (WRK-12) |
| SES-10 | Per-provider resume capability honoured (resume vs start new with checkpoint) | ACP `loadSession` is optional, agent-teams cannot resume in-process teammates | MEDIUM | The adapter capability matrix (ONB-8) decides. Fall back to a checkpoint-seeded new session when resume is not supported |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Auto-yes or auto-accept all prompts (Claude Squad `--autoyes`) | Unattended throughput | Violates the security constraints; one prompt injection becomes shell access | Pre-set permission mode per session (existing: auto, acceptEdits, manual, plan) plus pause-for-boss |
| Agents approving other agents' prompts | Autonomous teams | Agent-teams docs explicitly treat relayed approvals as untrusted | Only the boss (or an explicitly configured policy) approves |
| Letting a prompt stall hold the GPU | Simplest implementation | Starves the whole host | Release the lease on pause (SES-6) |
| Tmux-based session management | Claude Squad's approach | Linux-only ok, but terminal scraping is brittle and defeats structured events | Structured protocols (stream-json, ACP, App Server) |

### Category 5. Automations, schedules, provider eligibility

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| AUT-1 | Automation room kept: triggers, queued runs, outcomes (existing) | Inherited | MEDIUM | Port to Rust. Runs now carry a card, a worker and a connection |
| AUT-2 | Manual run | Universal | LOW | Goes through the same eligibility gate as scheduled runs |
| AUT-3 | Scheduled trigger (cron or interval) for an eligible provider | Paperclip routines, Devin and OpenHands automations | MEDIUM | Schedules run only while the app is open (decided). Catch-up policy must be explicit: skip missed runs by default, as no background service exists |
| AUT-4 | Provider eligibility enforced at trigger, dispatch and reassignment, with the rejection visible and recorded | Proposal; Antigravity consumer sign-in is interactive only | MEDIUM | One pure function `eligible(provider, mode, trigger_kind)` called from every dispatch path (claim, reassignment, schedule, resume). Single place, heavy unit tests |
| AUT-5 | Run outcome history with status, duration and the card or session link | Paperclip run records; Open Space already keeps outcomes | LOW | Extend the existing run list |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| AUT-6 | Eligibility is a computed property with a reason string ("Antigravity consumer sign-in is interactive only") shown on cards, workers and schedules | Makes the subscription-terms rule legible, not mysterious | LOW | Same function as AUT-4, returning a reason |
| AUT-7 | Unattended toggle per connection feeding auto-claim (reserve and notify when off) | Task-driven wakeups that respect subscription terms; no competitor is subscription-aware | MEDIUM | Shared with ONB-10, WRK-12 |
| AUT-8 | Trigger concurrency and overlap policy (skip if the previous run is still active, queue, allow) | Paperclip routines have concurrency and catch-up policy; prevents pile-ups on a single GPU | MEDIUM | Default: skip-if-running |
| AUT-9 | "Dry run" or "why wouldn't this start" explainer | Debuggability for the dispatcher | LOW | Reuses the card status reasons in WRK-16 |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Webhook triggers in v1 | Parity with Devin and OpenHands | Needs an exposed listener and an auth story; out of scope (decided) | Manual and scheduled triggers; webhooks after the core runtime |
| Background service that runs schedules while the app is closed | Reliability | A second privileged process and service packaging; out of scope (decided) | Document "schedules require the app to be running" and show missed runs |
| Event triggers from GitHub, Linear or Slack | Devin does it | Outbound network and credentials; breaks the local-only constraint | Cards created by the boss; import later if ever |
| Scheduled runs on interactive-only providers | Convenience | Terms violation | Reject before dispatch (AUT-4) |
| Heartbeat polling agents "check if there is work" | Paperclip optional timer heartbeats | Burns tokens and subscription quota doing nothing | Event-driven wakeups only; the runtime dispatcher decides who starts |

### Category 6. Local inference scheduling

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| INF-1 | Host registry: capacity tracked per inference host or GPU pool, with endpoints that share a host sharing one limit | Proposal; an RTX 5070 with a router at `--models-max 1` | MEDIUM | Endpoint to host mapping in config. A wrong mapping means GPU oversubscription |
| INF-2 | Two independent settings: resident-model limit and inference concurrency | Proposal | MEDIUM | Do not conflate them. Several sessions on one model share the slot pool |
| INF-3 | Lease-based admission: acquire before a request, release when generation ends | Proposal; the basis for reconciliation | HIGH | Lease per running turn or request, with an owner (session id) and a heartbeat or deadline |
| INF-4 | Queue for requests that exceed concurrency or need a different model, with visible state | Proposal; llama.cpp router mode has been reported not to serialize model loads reliably (issue thread), so TheCompany must gate itself | HIGH | FIFO per host with a drain-then-switch policy |
| INF-5 | Lease reconciliation on cancel, failure, restart | Proposal; a leaked lease deadlocks the GPU | HIGH | On startup, treat all persisted leases as void, then re-derive from live sessions. Crash tests are mandatory |
| INF-6 | No silent cloud fallback | Proposal constraint | LOW | A failed local run fails visibly; the provider is bound to the endpoint at hire time |
| INF-7 | Host unavailable: cards stay queued or blocked, retryable | Proposal | LOW | Status reason "host down" |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| INF-8 | Drain-then-switch with admission stop: when a switch is due, stop admitting to the resident model so the queue cannot starve | No orchestrator schedules local model residency; llama-swap does a FIFO swap queue at the proxy level, not across agent sessions | HIGH | Needs a gateway or admission control in front of managed traffic. Verify that OpenCode can be pointed at a TheCompany loopback gateway rather than the router directly |
| INF-9 | Routing managed traffic through a local gateway so sessions cannot bypass admission | Proposal: "route managed traffic through the scheduler or an inference gateway" | HIGH | A choice between a thin loopback reverse proxy owned by the runtime and a cooperative lease only. A proxy is more robust and also gives per-request accounting. Early spike needed |
| INF-10 | Model-ready confirmation before dispatch (loaded model matches) | Avoids first-token timeouts after a swap | MEDIUM | Poll the router's model status. Needs llama.cpp router API verification |
| INF-11 | Scheduler visualisation in the room (a "GPU" object showing the resident model, queue and who holds slots) | Makes an invisible resource tangible; fits the pixel-art identity | MEDIUM | Reads scheduler state only. v1.x |
| INF-12 | Same-model batching preference: when choosing the next queued request, prefer the resident model up to a fairness bound | Throughput | MEDIUM | Interacts with INF-8; keep a starvation bound |
| INF-13 | Externally managed servers: limit TheCompany's own traffic only and report that residency is not controlled | Proposal honesty | LOW | Config flag "managed" vs "external" |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Automatic fallback to a cloud model when local is busy or down | Throughput | Violates "no silent fallback"; leaks code and costs money | Queue, retry or fail visibly |
| TheCompany starting and stopping llama.cpp itself | Simplicity | Process management of a GPU server is a separate product; the router already manages models | Treat the router as external; send requests and read its model state |
| Preemption of a running generation for a higher-priority request | Fair scheduling | Wastes tokens, complicates leases | Drain then switch; priority only affects queue ordering |
| Multi-GPU placement and tensor split planning | Power users | Needs hardware and testing the project lacks | One host = one limit, configurable |
| Dollar-based budget engine (Paperclip) | Cost control | Subscription CLIs and local GPUs have no per-token price; fake numbers mislead | Concurrency and usage visibility; optionally a per-run token counter later |

### Category 7. Memory, checkpoints, archive, working hours and shifts

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| MEM-1 | Restart checkpoint per worker: project, card, session reference, worktree, completed work, pending approvals or blockers, next step, in SQLite | Proposal; required for "close the office, reopen later" | MEDIUM | Structured, small, and never contains credentials or transcripts |
| MEM-2 | Company working-hours schedule with time zone; office overrides | Proposal | MEDIUM | IANA time zone with DST handling is the pitfall area. Use a tested time library in Rust |
| MEM-3 | Close stops new claims and automated starts for the affected offices | Proposal | MEDIUM | A gate in the same atomic claim path (WRK-6) |
| MEM-4 | Bounded grace period, then provider-level cancellation preserving the worktree and last confirmed state | Proposal | HIGH | Reuses the cancel flow. Ambiguity on interrupted turns must flag "review required" instead of resuming blindly |
| MEM-5 | Manual early close and reopen, same lifecycle as scheduled | Proposal | LOW | One state machine, two initiators |
| MEM-6 | Reopen re-checks capacity and provider rules before resuming | Proposal | MEDIUM | Re-enters the dispatcher; interactive-only workers wait for the boss |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| MEM-7 | Read-only Archive room: checkpoints and Sage entries with source and timestamp, per project and agent | Inspectable agent memory; no competitor offers a memory room | MEDIUM | Reuse the room shell. Shows "pending sync" when Sage is offline |
| MEM-8 | Sage scoped memory via MCP for sessions (project plus agent identity), summaries only | Cross-session recall without SQLite being the memory store | HIGH | Sage is an integration, not a dependency. SQLite stays the source of truth. REST for Rust-managed writes is an open evaluation |
| MEM-9 | Offline-tolerant sync: local checkpoint always written, a sync queue to Sage with visible pending state | Resilience | MEDIUM | Outbox table with retry |
| MEM-10 | Project-scoped recall isolation (recall for project A never returns project B without explicit access) | Proposal verify check; privacy between projects | MEDIUM | Enforce in the integration layer, not only by prompt |
| MEM-11 | Off-duty state visible in the room (a worker leaves the desk at shift end) | Makes shift lifecycle visible and charming | LOW | Reuse the visitor and seat logic. v1.x |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Full transcript storage in checkpoints or Archive | "Never lose context" | Credentials and secrets leak; large, slow; violates the stated rule | Structured summary and a reference to the provider session |
| Agent-writable Archive | Self-improving agents | Poisoning and cross-project leakage | Read-only for the boss; writes only via the scoped memory interface |
| Semantic recall as the source of truth for card ownership or schedule state | Simplicity | Recall is lossy; a reopen must not depend on it | SQLite is the truth, Sage is advisory |
| Background shift service while the app is closed | Realism | Same as the automation anti-feature | Shift lifecycle runs in the app; missed closes are reconciled on launch |
| Per-agent long-term "personality memory" | Role-play value | Expensive and unverifiable | Role profile snapshot and checkpoints |
| Auto-resume of an interrupted turn when state is ambiguous | Convenience | Can duplicate or corrupt work | Show last confirmed state and require review |

### Category 8. Project kickoff and planning integration

#### Table Stakes

| ID | Feature | Why Expected | Complexity | Notes |
|----|---------|--------------|------------|-------|
| KIC-1 | Project creation with a confirmed workspace path (existing path validation) | Every orchestrator | LOW | Uses `server/paths.ts` logic (realpath) ported to Rust |
| KIC-2 | Boss selects kickoff participants; ordinary sessions, queued per availability and provider rules | Proposal | MEDIUM | Each participant is one session; interactive-only providers require the boss to drive |
| KIC-3 | Greenfield kickoff: goal, constraints, open questions, draft first-milestone scope | Proposal | MEDIUM | Output is a brief document linked to the project |
| KIC-4 | Brownfield kickoff: read-only exploration producing architecture, test and build baseline, migration constraints | Proposal; same shape as `gsd-map-codebase` | MEDIUM | Read-only is enforced via permission mode `plan` or a read-only tool set, not by trusting the prompt |
| KIC-5 | Output reviewed by the boss before any work is queued | Proposal | LOW | Cards created as a draft until accepted |

#### Differentiators

| ID | Feature | Value Proposition | Complexity | Notes |
|----|---------|-------------------|------------|-------|
| KIC-6 | Optional pinned GSD Core per project, with planning and verification artifacts linked to cards | Opinionated planning workflow that the project itself uses | HIGH | Install via the official installer for the selected runtime. TheCompany keeps card assignment and capacity ownership. Linking is the new work |
| KIC-7 | Plan to cards: turning a plan or roadmap into draft cards with required skills and a default route | The missing link from "plan" to "company work"; Vibe Kanban and Devin require manual ticket entry | HIGH | Start with a structured import (a file the planning session writes), not free-text parsing. v1.x |
| KIC-8 | Kickoff only with boss-selected crew (a visible roster) | Prevents surprise token spend | LOW | Natural from KIC-2 |

#### Anti-Features

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Live multi-agent kickoff meeting | Looks impressive and matches the "company" metaphor | Needs proven session and capacity rules, and agent-teams docs note high token cost and coordination overhead; deferred (decided) | Independent sessions merged into one brief |
| Auto-executing the plan on acceptance | Full autonomy | Skips the boss review gate | Draft cards require explicit release |
| Reimplementing a planning engine inside TheCompany | Control | Duplicates GSD Core | Integrate; own only linkage and capacity |
| GSD execution waves bypassing TheCompany capacity | Parallelism | Would break WIP and eligibility rules | Any admitted work goes through the normal claim path |

---

## Feature Dependencies

```
ONB-2 discovery ──> ONB-3 readiness ──> ONB-8 capability matrix ──> AUT-4 eligibility ──> WRK-12 auto-claim
                                  └──> ORG-5 provider/model at hire
ONB-5 model-server reachability ──> INF-1 host registry ──> INF-2 limits ──> INF-3 leases ──> INF-4 queue ──> INF-8 drain-then-switch
                                                                      └──> INF-5 reconciliation (also needs SES-3 cancel)

ONB-1 boss ──> ORG-1 offices ──> ORG-2 members/leaders ──> ORG-3/4 hiring ──> ORG-6 snapshot
                           └──> WRK-1 board columns
ORG-8 skills ──> WRK-3 required skills on cards ──> WRK-6 atomic claim
WRK-6 atomic claim ──requires──> WRK-7 one-job-per-worker + WRK-8 WIP + AUT-4 eligibility + (MEM-3 shift gate)
WRK-6 ──enables──> WRK-10 reservations ──> WRK-12 auto-claim
WRK-4 route ──> WRK-5 handoff ──> WRK-14 history
WRK-13/15 card-scoped tools ──requires──> session adapters (M1) + per-session capability token
WRK-15 ──enhances──> WRK-5 (agents propose handoffs; runtime commits)

SES-1 permission events ──> SES-2 approvals queue ──> SES-6 pause-for-boss ──requires──> INF-3 lease release
SES-3 cancel/resume ──> SES-10 resume capability ──> MEM-1 checkpoint ──> MEM-4 shift close ──> MEM-6 reopen
MEM-1 ──> MEM-7 Archive ──enhances with──> MEM-8 Sage
KIC-2 sessions ──> KIC-3/4 kickoff ──> KIC-6 GSD linkage ──> KIC-7 plan to cards ──> WRK-3

AUT-3 schedules ──requires──> AUT-4 eligibility + WRK-6
MEM-2 working hours ──gates──> WRK-12 / AUT-3

WRK-12 auto-claim ──conflicts with──> interactive-only providers (must reserve and notify instead)
INF-6 no cloud fallback ──conflicts with──> any "retry on another provider" convenience
```

### Dependency Notes

- **The atomic claim (WRK-6) is the join point.** Worker idle, skills, column capacity, provider eligibility, shift open and (eventually) inference admission all feed one transaction. Design it once, early, as a pure function plus a SQLite transaction, and call it from every dispatch path (auto-claim, manual assignment, reservation promotion, schedule trigger, reopen). Do not let any path start a session without it.
- **Eligibility (AUT-4) needs the capability matrix (ONB-8).** The matrix is a data structure in the adapter contract, so it must be defined during the Rust adapter work (M1), not retrofitted in M3.
- **Pause-for-boss (SES-6) depends on inference leases (INF-3).** The M2 order should be: session lifecycle, then the lease API (even with a trivial single-host implementation), then pause-for-boss.
- **Card-scoped tools (WRK-13/15) depend on adapters** and on a capability token mechanism. They do not depend on the board UI, so they can be built against a minimal card store early.
- **Checkpoints (MEM-1) need resume semantics (SES-10)**, which differ per provider; for interactive-only providers the checkpoint only informs the boss.
- **Reservations (WRK-10) and auto-claim (WRK-12) share one promoter loop**, with the same transaction. Build once.
- **Kickoff (KIC) depends on the whole dispatch path** because its sessions are ordinary queued sessions; hence M4.
- **Seniority (ORG-7) does not depend on anything** and does not drive dispatch in v1, so keep it a label.

---

## MVP Definition

### Launch With (v1: proposal M0 to M2, the end-of-January company demo)

- [ ] ONB-1 to ONB-7: boss, discovery, readiness with next action, model-server check, skip. These are the first-run experience and a verify check
- [ ] ONB-8 (capability matrix, minimal) and ONB-10 (unattended toggle): needed early because the dispatcher reads them
- [ ] ORG-1 to ORG-9: offices, leaders, CV preview, hire, custom hire, snapshot, seniority label, skill tags, developer and QA seed
- [ ] WRK-1 to WRK-14: board, project on card, route, handoff notes, atomic claim, WIP, one job per worker, manual assign, reservation, auto-claim with unattended toggle, card-scoped publish interface, persistence
- [ ] WRK-15 (card-scoped MCP server): choose it as the implementation of WRK-13 for the adapters that support it. It is on the critical path of "agents publish to a card"
- [ ] WRK-16 (visible waiting reasons): very cheap, and it makes the demo explainable
- [ ] SES-1 to SES-6, SES-8: the inherited lifecycle on Rust, the approvals queue, pause-for-boss, notification
- [ ] INF-1 to INF-7 (for the llama.cpp router with OpenCode): same-model sharing, queued switch, cancel releasing capacity
- [ ] AUT-1 to AUT-2, AUT-4 (eligibility function, at least for Claude Code, OpenCode and the "interactive only" flag): the room is preserved and dispatch rules are in place
- [ ] Break room preserved (SES-4)

### Add After Validation (v1.x: proposal M3 and M4)

- [ ] AUT-3, AUT-6, AUT-8: scheduled runs for eligible providers, reasons, overlap policy (M3)
- [ ] Codex App Server and Antigravity adapters with the eligibility matrix proven (M3)
- [ ] KIC-1 to KIC-5: both kickoff paths (M4), then KIC-6 GSD linkage
- [ ] MEM-1 to MEM-6: working hours, shift close, checkpoint and reopen (M4)
- [ ] MEM-7 to MEM-10: Archive room, Sage MCP, offline outbox (M4)
- [ ] SES-7 remembered approval scope, WRK-19 blockers, WRK-20 quality gate hook, WRK-21 review comments back to the agent, INF-11 GPU visualisation, MEM-11 off-duty visuals, ORG-13 team templates

### Future Consideration (v2+)

- [ ] KIC-7 plan to cards: after GSD artifacts are linked and stable
- [ ] ORG-12 skill evals and model-based seniority: needs role-specific evaluations
- [ ] Webhook triggers, background scheduler service, live kickoff meetings, catalog beyond developer and QA, macOS and Windows: all out of scope per PROJECT.md until the end-to-end workflow is proven

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| ONB-2/3 Discovery and readiness with next action | HIGH | MEDIUM | P1 |
| WRK-6 Atomic claim and start | HIGH | HIGH | P1 |
| WRK-8 Headcount WIP across projects | HIGH | MEDIUM | P1 |
| WRK-4/5 Route and handoff notes | HIGH | MEDIUM | P1 |
| WRK-12 Auto-claim with unattended toggle | HIGH | HIGH | P1 |
| WRK-10 Reservations | HIGH | MEDIUM | P1 |
| WRK-13/15 Card-scoped tools (MCP) | HIGH | HIGH | P1 |
| SES-2/6 Approvals queue and pause-for-boss | HIGH | HIGH | P1 |
| INF-3/4/5 Leases, queue, reconciliation | HIGH | HIGH | P1 |
| INF-8 Drain-then-switch | MEDIUM | HIGH | P1 (demo item: queued switching) |
| ORG-3/6 CV preview and versioned snapshot | HIGH | MEDIUM | P1 |
| ORG-9 Developer and QA seed profiles | HIGH | MEDIUM | P1 |
| AUT-4 Eligibility function | HIGH | MEDIUM | P1 |
| WRK-16 Waiting reasons | MEDIUM | LOW | P1 |
| ORG-14 Offices visible in the room | MEDIUM | MEDIUM | P2 |
| AUT-3 Scheduled trigger | MEDIUM | MEDIUM | P2 |
| MEM-1 to MEM-6 Shifts and checkpoints | MEDIUM | HIGH | P2 |
| MEM-7/8 Archive and Sage | MEDIUM | HIGH | P2 |
| KIC-3/4 Kickoff paths | MEDIUM | MEDIUM | P2 |
| KIC-6 GSD linkage | MEDIUM | HIGH | P2 |
| WRK-19/20/21 Blockers, quality gate, review comments | MEDIUM | MEDIUM | P2 |
| SES-7 Remembered approvals | MEDIUM | MEDIUM | P3 |
| ORG-13 Team templates | LOW | MEDIUM | P3 |
| KIC-7 Plan to cards | MEDIUM | HIGH | P3 |
| ORG-12 Skill evals | LOW | HIGH | P3 |

**Priority key:** P1 = must have for launch (M2 demo); P2 = should have (M3 and M4); P3 = future.

---

## Competitor Feature Analysis

| Feature | Claude Squad / Crystal / Conductor | Vibe Kanban | Paperclip | Claude Code agent teams | Devin / OpenHands | TheCompany approach |
|---------|------------------------------------|-------------|-----------|-------------------------|-------------------|---------------------|
| Parallel isolated sessions | tmux or app workspaces, one worktree each | Workspace per issue (branch, terminal, dev server) | Per-agent runtime sessions | Teammates in-process or tmux panes | Cloud VMs or sandboxes | Inherited Open Space worktrees, in-house Rust supervision |
| Agent choice | Claude, Codex, Gemini, Aider, OpenCode, Cursor | 10+ agents | claude_local, codex_local, process, http, many CLIs | Claude only | Claude Code or Codex via ACP (OpenHands Agent Canvas) | Claude Code, Codex, Antigravity, OpenCode, each with an explicit capability matrix |
| Org model | None | Issues and projects only | Org chart, reporting lines, goals | Lead plus teammates (one team per session) | None | Offices (columns), leaders, workers, boss |
| Work routing | Manual | Manual assignment | Assignment wakeups, goals, delegation | Lead assigns or self-claim | Ticket triggers (Linear, Slack) | Per-card ordered route across offices with recorded handoff notes |
| Claims | None | None | Atomic checkout, one owner per task, 409 on conflict | File-lock claim | Per session | SQLite atomic claim and start tied to capacity, skills and eligibility |
| Capacity or WIP | User opens tabs | None | Budgets (money) | None (team size by prompt) | Cloud quota | Office WIP = headcount across projects, one job per worker |
| Task dependencies | None | None | Blocker dependencies | Dependencies with auto-unblock | Playbooks | Route first; blockers in v1.x |
| Permission handling | Autoyes (Squad) or per-session prompt | Per-session | Tool-call approvals (allowed, ask first, off) | Prompts bubble to the lead; teammates inherit the lead's mode | Sandbox, security analyzer | Central approvals queue; never bypass modes; pause-for-boss releases the GPU |
| Wakeups and automation | None | None | Timer, assignment, on-demand, automation; routines with cron and webhook | Teammate poll | Schedules, webhooks, events | Event-driven dispatch; scheduler when app is open; eligibility at every path |
| Skills and catalog | None | None | Skill studio, versioned team catalog with preview and install | Subagent definitions | Playbooks, knowledge, skills | Curated developer and QA catalog, versioned snapshots, skill provenance |
| Review | Diff view, PR | Inline diff comments sent to the agent, PR | Review stages gate completion | Hooks (`TaskCompleted`) | PR review | Existing diff view, handoff to a QA office as review; review comments back to agent in v1.x |
| Memory | None | None | Session reuse across heartbeats, activity log | Per-session | Knowledge, machine snapshots | SQLite checkpoints plus Sage, read-only Archive room |
| Local inference | None | None | Via adapters only | None | None | Host-level scheduler with residency, drain-then-switch and leases (a unique feature) |
| Persistence of company state | Session list | Server DB (Cloud was shut down) | Server DB | Task files under `~/.claude/tasks` | Cloud | Local SQLite; survives restart |
| Status of project | Squad active, Crystal deprecated Feb 2026 | Company shut down Apr 2026; community-maintained | Active | Experimental | Commercial | Local-first and OSS; no hosted dependency |

---

## Cross-cutting findings that should shape requirements

1. **The runtime must own state transitions; agents propose.** Agent teams show the failure mode of letting agents self-update task state (status lags, stuck dependents). Paperclip solves it with atomic server-side checkout. TheCompany should derive "worker idle" from process and lease state and treat agent calls only as proposals.
2. **Provider capability is a first-class data type.** Interactive-only, unattended-allowed, resume support, MCP injectability, permission modes. Almost every table-stakes feature in categories 3, 4, 5 and 7 branches on it.
3. **The unattended toggle and reserve-and-notify behaviour is the product's novel interaction.** It turns "task-driven wakeups" into something compatible with subscription terms. Make the notification and the reserved-card state excellent.
4. **Parallelism has real integration costs.** Parallel agent PRs show high textual conflict rates, and humans become project managers for their agents. The QA handoff, one-worker-per-card and WIP limits are the mitigations; do not add features that raise concurrency without raising review capacity.
5. **Local inference is the empty niche.** No orchestrator schedules model residency across sessions. It is also the highest technical risk, because the router's own queueing has been reported unreliable and OpenCode's endpoint indirection must be verified.
6. **Do not inherit hosted-service risk.** Vibe Kanban's shutdown and Crystal's deprecation show the cost of tying the board to a service or a single vendor. Keep all state in local SQLite, add export, and keep the adapters thin.

## Open questions for phase-level research

- WRK-15: how each adapter accepts a per-session MCP server (Claude Code `--mcp-config` with the existing `.mcp.json` trust rule, OpenCode via ACP `session/new` `mcpServers`, Codex App Server config, Antigravity). Does injected MCP trigger the folder-trust prompt logic in `server/trust.ts`?
- INF-8/9/10: can OpenCode be pointed at a TheCompany loopback gateway, and what does the llama.cpp router expose for model load status and unload? Sources disagree on whether `--models-max` evicts by LRU, and a reported race lets requests exceed it. Spike before committing to the scheduler design.
- ONB-4: authentication probes per provider (Claude Code, Codex App Server) and whether Antigravity exposes `authMethods` over ACP.
- AUT-4: exact terms per provider for scheduled or unattended subscription use (the proposal already flags Claude Code as "confirm terms").
- MEM-8: Sage MCP versus REST for Rust-side writes.
- ORG-9: licenses and provenance of any third-party skills bundled for the developer and QA profiles.

## Sources

- Project context: `/home/ilpanich/git/priv/TheCompany/.planning/PROJECT.md`, `/home/ilpanich/git/priv/TheCompany/docs/TheCompany-Project-Proposal.md` (HIGH, authoritative)
- Paperclip README and features (org chart, adapters, wakeups, atomic checkout, budgets, approvals, skill studio, run history): https://github.com/paperclipai/paperclip (MEDIUM)
- Paperclip team catalog (preview then install, versioned teams, reporting lines, runtime per agent, secrets handling): https://docs.paperclip.ing/guides/org/team-catalog/ (MEDIUM)
- Paperclip heartbeats, adapters and architecture, atomic checkout with 409 on conflict, wake sources: https://mintlify.com/paperclipai/paperclip/concepts/heartbeats, https://docs.paperclip.ing/start/architecture, https://dev.to/truongpx396/paperclip-deep-dive-a-build-guide-for-an-ai-company-control-plane-dda (LOW to MEDIUM: mirrors and third-party analysis; wakeup coalescing was only in the README text)
- Vibe Kanban features and sunsetting: https://github.com/BloopAI/vibe-kanban, https://vibekanban.com/blog/shutdown (MEDIUM)
- Orchestrator landscape and categories (vendor-authored, treat with caution): https://nimbalyst.com/blog/vibe-kanban-after-bloop-whats-next/ (LOW)
- Claude Squad: https://github.com/smtg-ai/claude-squad (MEDIUM)
- Crystal deprecation and Nimbalyst: https://github.com/stravu/crystal (MEDIUM)
- Conductor: https://www.conductor.build/docs/ (MEDIUM; feature pages were thin)
- Claude Code agent teams (shared task list, file-locked claims, dependencies, hooks, permission inheritance, limitations): https://code.claude.com/docs/en/agent-teams (HIGH)
- OpenHands docs (skills, plugins, MCP, automations, Agent Canvas with ACP) and SDK paper (security analyzer, pause and resume, sub-agent delegation): https://docs.openhands.dev/, https://arxiv.org/html/2511.03690v1 (MEDIUM)
- Devin (playbooks, machine snapshots, parallel sessions, Slack and Linear triggers): https://docs.devin.ai/work-with-devin/advanced-capabilities (MEDIUM)
- CrewAI hierarchical process, manager delegation, role, goal and backstory: https://docs.crewai.com/en/learn/hierarchical-process.md (MEDIUM; AutoGen was not retrieved)
- Agent Client Protocol (authMethods, `session/request_permission`, `loadSession`, cancellation semantics): https://agentclientprotocol.com/protocol/v1/overview.md, https://agentclientprotocol.com/protocol/v2/draft/authentication (HIGH)
- llama.cpp router mode and queueing issues: https://github.com/ggml-org/llama.cpp/issues/20137, https://deepwiki.com/ggml-org/llama.cpp/6.3-router-mode-and-model-management, llama-swap FIFO scheduler (LOW; sources conflict)
- Parallel agent integration costs (19.8% textual conflict rate; semantic conflicts): https://arxiv.org/pdf/2607.04697, https://dev.to/helgesverre/agentic-drift-its-hard-to-be-multiple-developers-at-once-4872 (MEDIUM)

---
*Feature research for: multi-agent coding orchestration with an AI-company layer (TheCompany)*
*Researched: 2026-12-03*
