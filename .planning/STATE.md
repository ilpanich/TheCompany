---
gsd_state_version: "1.0"
current_phase: 01
current_phase_name: Tauri Shell and Graphics Gate
status: executing
stopped_at: Phase 1 UI-SPEC approved
last_updated: "2026-12-03T18:02:33.651Z"
last_activity: 2026-12-03
last_activity_desc: Roadmap created (6 phases, 107/107 v1 requirements mapped)
state_head: 5403841294a6294b41a07fc382768374b908f452
progress:
  total_phases: 6
  completed_phases: 0
  total_plans: 42
  completed_plans: 0
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-03)

**Core value:** Agents in different offices pick up cards on their own and complete them, handing work across offices and projects without double claims or overloading the office or the GPU, while the boss sees every card's state and can step in at any time.
**Current focus:** Phase 1: Tauri Shell and Graphics Gate

## Current Position

Phase: 01 (Tauri Shell and Graphics Gate) — READY TO EXECUTE
Plan: 0 of TBD in current phase
Status: Ready to execute
Last activity: 2026-12-03 — Roadmap created (6 phases, 107/107 v1 requirements mapped)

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

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Roadmap]: January 2027 demo = Phases 1-4 (FORK, SHELL, SESS, ONB, ORG, WORK, INF, ROOM). Local-GPU scheduling is required; a Claude-only demo is not acceptable.
- [Roadmap]: Built-in browser port, Node removal and the keyring move to Phase 5. The Node server stays as a dev-only parity oracle (and hosts the unported browser and vault) until then. REL requirements slip first.
- [Roadmap]: Every phase is a vertical MVP slice (`**Mode:** mvp`); detached out windows are dropped (FORK-08).
- [Phase 3]: One reservation per worker, one leader per office, held jobs count toward WIP; the schema for held claims, checkpoints and shifts lands in Phase 3.
- [Phase 5]: Conservative Antigravity reading: never inject card, handoff, kickoff, memory or plan text.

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

Last session: 2026-12-03T14:43:15.321Z
Stopped at: Phase 1 UI-SPEC approved
Resume file: .planning/phases/01-tauri-shell-and-graphics-gate/01-UI-SPEC.md
