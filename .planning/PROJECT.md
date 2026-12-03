# TheCompany

## What This Is

TheCompany is a Linux desktop app, forked from Open Space 1.37.6, that turns Open Space's pixel-art office into a company of coding agents. The human operator is the boss. The boss creates offices, hires agents with roles, skills, seniority and a chosen provider and model, and follows work across parallel projects on a company Kanban board where each office is a column. The React/TypeScript room UI is reused, Electron is replaced by Tauri 2, and the Node bridge is replaced by a Rust runtime that owns sessions, routing, claims, capacity and local inference scheduling. It is built as a public open-source release for single-operator, local-first use.

## Core Value

Agents in different offices can pick up cards on their own and complete them, handing work across offices and projects without double claims or overloading the office or the GPU, while the boss can see every card's state and step in at any time.

## Requirements

### Validated

<!-- Inferred from the inherited Open Space codebase (.planning/codebase/). Behaviour exists today in the Node/Electron implementation; the migration must preserve the parts kept below. -->

- ✓ Pixel-art office room rendered from pure, DOM-free logic (scene, seats, paths, cast, bubbles, outfits) at about 15 fps, paused when hidden: existing
- ✓ Crew members with customizable looks, plus the `self` member, persisted with backward-compatible optional traits: existing
- ✓ Multiple concurrent Claude Code sessions (`claude -p` stream-json), each with a per-session state machine, streamed to the UI as `OfficeEvent`s: existing
- ✓ Permission requests surfaced to the UI per session, with modes auto, acceptEdits, manual and plan (never bypassPermissions or dontAsk): existing
- ✓ Cancel, idle release and resume of sessions; break room parking of a session that keeps its conversation: existing
- ✓ Git worktree branching per session and diff display: existing
- ✓ Automation room: triggers, queued runs and outcomes: existing
- ✓ Built-in browser: CDP-filtered Chrome with a screencast panel for agent web work: existing
- ✓ Workspace boundaries: user-chosen roots, realpath checks on client paths, allowlisted child environment, folder-trust check before running repo hooks or `.mcp.json`: existing
- ✓ Loopback-only server with pairing cookie plus Host and Origin checks; no outbound network from the bridge: existing
- ✓ Scoped secrets handed to sessions without exposing their values to the agent: existing (sealed by Electron safeStorage today)

### Active

<!-- Scope for this milestone = proposal milestones 0–4. Priority for end of January 2027 = proposal milestones 0–2 (company demo). -->

**Fork and migration (proposal M0–M1)**
- [ ] Upstream baseline recorded; reused components, fonts, icons and sprites inventoried; current room and session flows captured for comparison
- [ ] Inherited office opens in a Tauri 2 window on Linux, first against the existing local server, then with frontend transport behind an interface
- [ ] The Rust runtime runs a full Claude Code session lifecycle (start, stream, permissions, cancel, resume) using a common event set; adapter contract tests use fixture events; one signed-in run is verified manually
- [ ] The Rust runtime replaces the Node bridge entirely for the shipped app (no Node runtime in the package)
- [ ] Built-in browser (CDP filter and screencast) ported to the Rust runtime
- [ ] Secrets move from Electron safeStorage to the OS credential store
- [ ] English-only UI and docs (French tables and docs removed; i18n layer kept)

**Company workflow (proposal M2)**
- [ ] Boss-first onboarding; agent runtime discovery and connection checks (version, auth, capabilities, model-server reachability) with the next action shown; unused connections can be skipped
- [ ] Offices with responsibilities and leaders; each office is one Kanban column
- [ ] Hiring from developer and QA catalog CVs, or a custom agent; versioned profile snapshot per hire; explicit seniority; provider and model chosen at hire time
- [ ] Multiple projects in parallel; every card belongs to one project; board filter by office, project or assignee
- [ ] Cards: default office route set at creation; a handoff can change the route with a recorded reason; handoff notes record what was done, what remains and the next office
- [ ] Cards created by the boss or office leaders
- [ ] Auto-claim and start: a free worker with the required skills automatically claims and starts a queued card in its office, subject to capacity and provider rules
- [ ] Unattended-run toggle per provider connection, off by default. If it is off, an eligible worker reserves the card and notifies the boss instead of starting
- [ ] Manual assignment: the boss company-wide, leaders within their office; a reservation starts when the worker is free and the column has capacity
- [ ] Office WIP limit = headcount, across all projects; one active job per worker; claim or start is atomic (no double claims)
- [ ] A permission prompt in an unattended job pauses the session for the boss, keeps the worker held and releases its inference slot
- [ ] Card-scoped interface for agents to publish results (diffs, artifacts, comments) to their card
- [ ] Card project, assignment history, comments and linked diff survive a restart (SQLite)
- [ ] OpenCode (ACP) adapter against the local llama.cpp router
- [ ] Inference scheduler: per-host capacity, resident-model limit 1 on the RTX 5070, configurable concurrency, visible queued model switch with drain, lease reconciliation on cancel, failure or restart; no silent cloud fallback
- [ ] Break room and automation room preserved on the Rust runtime

**Providers (proposal M3)**
- [ ] Codex via the official App Server with ChatGPT sign-in; Antigravity via `agy acp`, interactive only (scheduled or automated dispatch rejected before dispatch)
- [ ] FreeToken and a remote OpenAI-compatible endpoint validated through OpenCode
- [ ] Provider restrictions enforced at dispatch, reassignment and trigger time; a scheduled run for an eligible agent

**Planning, memory and shifts (proposal M4)**
- [ ] Project kickoff: greenfield discussion or brownfield read-only exploration with boss-selected crew; produces a brief and plan for review; optional pinned GSD Core per project, with artifacts linked to cards
- [ ] Sage integration (MCP for sessions, REST evaluated for Rust writes), scoped by project and agent; SQLite stays the source of truth for checkpoints
- [ ] Read-only Archive room: checkpoints and Sage entries, showing pending sync when Sage is offline
- [ ] Working hours: company schedule with time zone and office overrides; close stops new claims; bounded grace period; restart checkpoints; reopen re-checks capacity and provider rules

**Release (can slip past January first)**
- [ ] .deb and .rpm packages
- [ ] Original branding and assets replacing the fan-reference outfits and mascots; MIT, OFL and ISC notices; trademark check (IT/EU)

### Out of Scope

- Telegram and other messengers: not named in the proposal; dropped to reduce migration surface
- Tailscale remote access, music (osascript), mods, the What's New window, Mac auto-update and the Claude Desktop link: Mac-specific or not core to the company workflow
- macOS and Windows builds: Linux-first; revisit after the first end-to-end workflow
- Importing existing Open Space data (`~/.open-space`): fresh start; the old directory is left untouched
- Flatpak and AppImage: agents need host CLIs, git and filesystem access; .deb and .rpm only
- Automated model-based seniority ranking: needs role-specific evaluations first
- Live multi-agent kickoff meetings: after session and capacity rules are proven
- Webhook parity for automations: after the core runtime is in place
- Catalog roles beyond developer and QA: expanded only as roles gain tested skills
- A separate Paperclip server: Paperclip is a design reference only
- A background scheduler service that runs while the app is closed: schedules require the app to be running for now
- Hosted or multi-user offering: single operator, local only

## Context

- Brownfield fork of [Fantomiald/open-space](https://github.com/Fantomiald/open-space) at commit e8078aa (1.37.6). The codebase map is in `.planning/codebase/`. The full product proposal is `docs/TheCompany-Project-Proposal.md`, the authoritative product spec for detailed behaviour.
- Inherited stack: React 19, Zustand, Vite 8, TypeScript 7, CodeMirror 6 and Lucide in `src/`; a Node 22.18+ bridge running TS by type stripping in `server/`; shared wire types in `shared/protocol.ts`; Electron 44 in `desktop/`. Tests use `node:test`; lint uses Biome.
- Hot spots to split before porting: `server/sessions.ts`, `server/session.ts`, `server/browser.ts`, `server/index.ts`, `shared/protocol.ts` (see CONCERNS.md).
- Fixtures in `server/fixtures/*.jsonl` are real `claude -p` output and are the basis for adapter contract tests.
- Secrets today depend on Electron safeStorage via `server/app-port.ts`; Tauri needs an OS keyring replacement.
- Upstream docs, CLAUDE.md and i18n are French-first; the project moves to English.
- Development and verification machine: a Linux TUXEDO workstation with an RTX 5070, the llama.cpp router (`--models-max 1`) and the agent CLIs installed locally.
- Integrations: GSD Core (`@opengsd/gsd-core`, MIT), Sage (Apache 2.0, local node), Paperclip (MIT, reference only), Cloudflare skills (Apache 2.0).

## Constraints

- **Timeline**: a working company demo (proposal M0–M2) by end of January 2027. M3–M4 follow in the same roadmap. Packaging and branding slip first if needed.
- **Tech stack**: Tauri 2 plus a Rust runtime, with the React/TS frontend reused. The Rust runtime must be testable without the Tauri UI. SQLite for state.
- **Platform**: Linux only; .deb and .rpm.
- **Security**: the runtime owns subprocess launches and filesystem checks; streaming output, attachments and mods are untrusted and isolated from privileged Tauri commands; any local endpoint binds to loopback; Tauri capabilities are scoped to trusted UI contexts; bypassPermissions and dontAsk are never offered.
- **Provider terms**: user-installed, unmodified official CLIs with the user's own sign-in. Unattended dispatch is opt-in per connection. Antigravity on consumer sign-in is interactive only. No silent fallback from local to cloud.
- **Credentials**: stay in the provider's store or the OS credential store, never in SQLite, checkpoints or the Archive.
- **Licensing**: MIT. Keep the upstream MIT text and the VibesMoney and Fantomiald notices, OFL font notices and the ISC notice for Lucide. Check each third-party asset, skill or template before bundling it.
- **Network**: no outbound calls from the runtime except to configured inference and memory endpoints and provider CLIs.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| This milestone covers proposal M0–M4 | One roadmap through providers, memory and shifts | — Pending |
| January 2027 target = M0–M2 company demo | About 8 weeks; the migration plus the company workflow is the critical path | — Pending |
| Claude Code is the first Rust adapter | Upstream already has the stream-json normalizer and real fixtures, so parity can be proven first | — Pending |
| Keep only the upstream features the proposal names, plus the built-in browser | Smaller migration surface; the browser is valuable for agent web work | — Pending |
| Public OSS release, English only | Audience is public; French is dropped and the i18n layer kept | — Pending |
| Auto-claim and start, with a per-provider unattended toggle (off by default) | Task-driven wakeup while respecting subscription terms; a disabled provider reserves the card and notifies the boss | — Pending |
| Card route: a default at creation, editable at handoff with a reason | Flexible routing with an audit trail | — Pending |
| Cards are created by the boss and office leaders | Leaders can break down work in their office | — Pending |
| An unattended permission prompt pauses for the boss and releases the inference slot | Keeps the boss in control without blocking the GPU | — Pending |
| Fresh data directory; no Open Space import | Avoids compatibility work; the old data is untouched | — Pending |
| .deb and .rpm packaging | Agents need host access; sandboxed formats are a poor fit | — Pending |
| Packaging and branding slip first | The demo matters more than distribution polish by January | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-03 after initialization*
