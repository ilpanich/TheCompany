---
gsd_state_version: "1.0"
current_phase: 01
current_phase_name: Tauri Shell and Graphics Gate
status: executing
stopped_at: Completed 01-11-PLAN.md
last_updated: "2026-12-03T22:00:19.352Z"
last_activity: 2026-12-03
last_activity_desc: Phase 01 execution started
state_head: 1f3b5fe6f03c30e6258a7a41e2d98279dc0afa61
progress:
  total_phases: 6
  completed_phases: 0
  total_plans: 42
  completed_plans: 11
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-03)

**Core value:** Agents in different offices pick up cards on their own and complete them, handing work across offices and projects without double claims or overloading the office or the GPU, while the boss sees every card's state and can step in at any time.
**Current focus:** Phase 01 — Tauri Shell and Graphics Gate

## Current Position

Phase: 01 (Tauri Shell and Graphics Gate) — EXECUTING
Plan: 12 of 42
Status: Ready to execute
Last activity: 2026-12-03 — Phase 01 execution started

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**
- Total plans completed: 0
- Average duration: -
- Total execution time: 0.0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**
- Last 5 plans: -
- Trend: -

*Updated after each plan completion*
**Per-Plan Metrics:**

| Plan | Duration | Tasks | Files |
|------|----------|-------|-------|
| Phase 01 P02 | 25 min | 3 tasks | 3 files |
| Phase 01 P01 | 10 min | 2 tasks | 14 files |
| Phase 01 P03 | 25 min | 2 tasks | 40 files |
| Phase 01 P04 | 2 min | 1 tasks | 5 files |
| Phase 01 P05 | 14 min | 1 tasks | 5 files |
| Phase 01 P06 | 75 min | 3 tasks | 22 files |
| Phase 01 P07 | 21 min | 2 tasks | 7 files |
| Phase 01 P08 | 50 min | 2 tasks | 7 files |
| Phase 01 P09 | 25 min | 2 tasks | 12 files |
| Phase 01 P10 | 35min | 1 tasks | 9 files |
| Phase 01 P11 | 20 min | 1 tasks | 14 files |

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: January 2027 demo = Phases 1-4 (FORK, SHELL, SESS, ONB, ORG, WORK, INF, ROOM). Local-GPU scheduling is required; a Claude-only demo is not acceptable.
- [Roadmap]: Built-in browser port, Node removal and the keyring move to Phase 5. The Node server stays as a dev-only parity oracle (and hosts the unported browser and vault) until then. REL requirements slip first.
- [Roadmap]: Every phase is a vertical MVP slice (`**Mode:** mvp`); detached out windows are dropped (FORK-08).
- [Phase 3]: One reservation per worker, one leader per office, held jobs count toward WIP; the schema for held claims, checkpoints and shifts lands in Phase 3.
- [Phase 5]: Conservative Antigravity reading: never inject card, handoff, kickoff, memory or plan text.
- [Phase 01]: Baseline identity pinned between e8078aa and 49ee144, never HEAD (plan 01-01 edits server/index.ts in the same wave)
- [Phase 01]: CLI contract: upstream-verified range 2.1.301-2.1.329; dev box 2.1.335 treated as unverified
- [Phase 01]: 01-01: shell trusts only the child's own JSON ready line before navigating to /pair; the secret is read from the 0600 file, never placed in args, env or shell.log
- [Phase 01]: 01-01: the process group is killed only if the Node child outlives the 12 s grace after its stdin closed; webview WEBKIT_/GDK_/__NV_ env stays out of the child; src-tauri/gen/ is gitignored
- [Phase 01]: 01-03: stream golden holds every normalizer envelope including emit; events golden is its emit lines; one placeholder map per fixture shared by both files
- [Phase 01]: 01-03: canonicalJson is hand-written (JS reorders integer-like keys), null stays null under time keys, goldens always made with the English server dictionary
- [Phase 01]: 01-04: OFFICE_DIR wins over THECOMPANY_DIR, empty THECOMPANY_DIR counts as unset; default data dir ~/.thecompany; identity mirrored by test, no colour constant
- [Phase 01]: 01-05: capability audit is a Rust integration test (cargo test); main-local has zero permissions, commands(&[]) in build.rs, CSP closed for the splash
- [Phase 01]: 01-06: fresh server and data dir per capture flow; festivals seeded off and detailedActions on for edit-diff; upstream header at 380px measured with search and settings past the edge (baseline for the backstop)
- [Phase 01]: 01-07: data-dir lock taken in setup (after plugins) so default-instance second launch is handled by single-instance plugin and explicit data dirs exit 2 on the lock
- [Phase 01]: 01-07: window identity via glib::set_prgname(APP_ID); enableGTKAppId and gdk program class rejected after measurement; X11 WM_CLASS class part stays capitalised (open item for 01-40/01-41)
- [Phase 01]: 01-07: bridge origin allowed only while a ready server is behind it; capability audit now allow-lists exactly the single-instance plugin
- [Phase 01]: Markdown guard does not skip fenced code and counts delimiters per blank-line block (marked ignores fences inside HTML blocks); added line, block, size and delimiter limits beyond the plan after measuring quadratic marked inputs
- [Phase 01]: escapedFallback lives in markdown.ts beside the code renderer so markdown-guard stays pure with no import cycle
- [Phase 01]: 01-09: Desktop link removal limited to Desktop-record reads (archived, source branch) and the borrowed flag; transcript-adoption path kept for a later sweep
- [Phase 01]: 01-10: the shell sends a splash state code and a raw detail; the splash templates the wording (Found Node.js {detail}) from one STATES table
- [Phase 01]: 01-10: an unusable data directory opens the data-dir splash in an incognito window with no lock and no server, instead of exiting
- [Phase 01]: 01-11: send_file MCP tool and trigger notifyDone removed with the messengers (they only served chat bots); old triggers.json fields are ignored on load

### Pending Todos

None yet.

### Blockers/Concerns

- [Phase 1]: WebKitGTK on NVIDIA/Wayland (driver 620.70) is unmeasured; a no-go forces a WebKit-vs-Chromium decision before Phase 2. `libwebkit2gtk-4.1-dev` is not installed on the dev box.
- [Schedule]: Research sized the pre-demo work well beyond the ~8 weeks left before end of January 2027, and no pre-demo requirement is marked slippable. Decide early what could move if Phase 3 runs long; the headless company rules can start alongside Phase 2.
- [Phase 3]: OPEN decisions: one office per agent; whether a manual assignee must belong to the card's current office.
- [Phase 4]: llama.cpp `--models-max` is not enforced under concurrency (issue #20137); the gateway must be the router's only client.
- [Phase 6]: Sage and the llama.cpp router both default to port 8080.

## Deferred Items

Items acknowledged and deferred at milestone close, most recent first:

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| *(none)* | | | | |

## Session Continuity

Last session: 2026-12-03T22:00:19.317Z
Stopped at: Completed 01-11-PLAN.md
Resume file: None
