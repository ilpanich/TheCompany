---
phase: 01-tauri-shell-and-graphics-gate
plan: 02
subsystem: docs
tags: [baseline, claude-cli, stream-json, graphics-gate, webkitgtk]

requires: []
provides:
  - "docs/baseline.md: e8078aa upstream baseline with pinned identity statement (e8078aa vs 49ee144) and measured check/lint/test/build results"
  - "docs/cli-contract.md: English, source-referenced contract of the claude CLI as the bridge uses it"
  - "docs/graphics-gate.md: SHELL-03 criteria, load, matrix, go/no-go rule, procedure, and empty result sections"
affects: [01-31 ARCHITECTURE translation, graphics gate measurement plans, Rust session runtime]

actuals:
  tokens: 9026
  tasks: 3
  commits: 3
plan_head_before: 146b9cea33abbd0e7535faa172e6fb32b4d68034
plan_head_after: 3f690f25860b9d764fad0e8b8892cd20e4af9147

tech-stack:
  added: []
  patterns: ["criteria committed in their own commit before any measurement"]

key-files:
  created: [docs/baseline.md, docs/cli-contract.md, docs/graphics-gate.md]
  modified: []

key-decisions:
  - "Baseline identity is measured between two pinned commits (e8078aa and 49ee144), never against HEAD, because plan 01-01 edits server/index.ts in the same wave"
  - "CLI contract records 2.1.301 to 2.1.329 as the upstream-verified range and treats the dev box version 2.1.335 as unverified"

requirements-completed: [FORK-01, FORK-04, SHELL-03]

coverage:
  - id: D1
    description: "Baseline recorded from untouched upstream: runtime files identical between e8078aa and 49ee144, check/lint/test/build pass (1068 tests, 1065 pass, 3 skipped)"
    requirement: FORK-01
    verification:
      - kind: other
        ref: "git diff --stat e8078aa 49ee144 -- server shared src scripts package.json (empty) and the task 1 automated verify"
        status: pass
    human_judgment: false
  - id: D2
    description: "English CLI contract covering every spawn flag, env whitelist, stdin and stdout shapes and control requests"
    requirement: FORK-04
    verification:
      - kind: other
        ref: "task 2 automated verify plus a grep that every '--flag' in server/claude-process.ts appears in the doc"
        status: pass
    human_judgment: true
    rationale: "Accuracy of the prose against the CLI behaviour needs a reviewer; the check only proves coverage of flags and key terms"
  - id: D3
    description: "Graphics gate criteria committed before any measurement, results table empty"
    requirement: SHELL-03
    verification:
      - kind: other
        ref: "task 3 automated verify; criteria commit precedes any measurement"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-03
status: complete
---

# Phase 1 Plan 02: Reference documents Summary

**Three reference docs: the e8078aa baseline measured in a scratch worktree, an English source-referenced CLI contract for the Rust port, and the graphics gate criteria committed before any measurement.**

## Performance

- **Duration:** about 25 min
- **Tasks:** 3 of 3
- **Files created:** 3 (docs only)

## Accomplishments

- `docs/baseline.md`: Open Space 1.37.6 at `e8078aa`. The `git diff --stat e8078aa 49ee144` over runtime paths is empty. In a scratch worktree (Node v26.13.0, npm 11.20.0): check passes, lint "Checked 477 files", tests 1068 / 1065 pass / 0 fail / 3 skipped, build passes with `dist/` 3.9 MB. CI Node 24. Worktree removed afterwards.
- `docs/cli-contract.md`: spawn flags, never-passed `--tools`, the four permission modes, `findClaude` order with `CLAUDE_BIN`, env whitelist, stdin shapes, our control request subtypes, stdout types mapped to normalizer callbacks, limit pause, idle release, fixtures.
- `docs/graphics-gate.md`: D-04 criteria, the 20-session definition for both views (lower result is the gate), fake-claude load, the matrix, Wayland-must-pass rule, mitigation order and `THECOMPANY_GRAPHICS`, procedure and report fields, empty "Results" table.

## Task Commits

1. Task 1 baseline: `cba6524`
2. Task 2 CLI contract: `22a3a36`
3. Task 3 graphics gate criteria: `3f690f2` (its own commit, per T-01-07)

## Deviations from Plan

None - plan executed exactly as written.

One process note, not a deviation from content: the executor commit guard refused commits on `main` (protected). The docs were written first, the user moved HEAD to `gsd/phase-01-tauri-shell-and-graphics-gate`, and the three commits were then made there with no change to the files.

## Issues Encountered

None.

## Known Stubs

None. The empty "Machine and driver", "Results", "Mitigations applied", "Observations" and "Decision" sections of `docs/graphics-gate.md` are intentional and are filled by the later measurement plans.

## Next Phase Readiness

The CLI contract exists, so `docs/ARCHITECTURE.md` can be translated (plan 01-31). The graphics gate criteria are committed, so measurement plans may now add results. Note for later: Claude Code 2.1.335 on the dev box is outside the upstream-verified range.

## Self-Check: PASSED

- `docs/baseline.md`, `docs/cli-contract.md`, `docs/graphics-gate.md` exist.
- Commits `cba6524`, `22a3a36`, `3f690f2` are ancestors of HEAD; `git worktree list` shows the main worktree only.
