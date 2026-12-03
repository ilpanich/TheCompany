---
phase: 01-tauri-shell-and-graphics-gate
plan: 06
subsystem: testing
tags: [playwright-core, fake-claude, fixtures, parity-capture, tauri-cli, parse5]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: "01-03 golden fixtures and server/fixtures replay contract"
provides:
  - "scripts/fake-claude.mjs: fixture-driven fake claude for CLAUDE_BIN (session id substitution, permission pause, interrupt)"
  - "scripts/capture-flows.mjs: re-runnable parity capture (--server-dir or --base-url/--secret-file) with an --images preset"
  - "docs/parity: 15 PNG baselines of untouched upstream e8078aa (fr-FR) and CHECKLIST.md"
  - "@tauri-apps/cli 2.13.0, playwright-core 1.65.2, parse5 8.1.1 as exact devDependencies"
affects: [01-35 graphics gate load, 01-37 README images, 01-42 parity review, Phase 2 Rust runtime tests]

actuals:
  tokens: 17000
  tasks: 3
  commits: 4

plan_head_before: ac974e8f814885d7950dc540161f055d0d8fb351
plan_head_after: c1530e9c87b664a6a6c8ce91d07334457a78cad3

tech-stack:
  added: ["@tauri-apps/cli 2.13.0", "playwright-core 1.65.2", "parse5 8.1.1"]
  patterns:
    - "CLAUDE_BIN pointing at a Node script replays server/fixtures/*.jsonl, so no production code path changes"
    - "Capture script starts one clean server per flow with a throw-away data dir, HOME and project folder, and discards the server stdout (it prints the pairing link)"
    - "Server messages from the capture script go over the page's own same-origin WebSocket"

key-files:
  created: [scripts/fake-claude.mjs, scripts/fake-claude.test.ts, scripts/capture-flows.mjs, docs/parity/CHECKLIST.md, docs/parity/*.png]
  modified: [package.json, package-lock.json]

key-decisions:
  - "Fresh server and data dir per flow in --server-dir mode: flows cannot contaminate each other; --base-url mode shares one running build and documents that"
  - "Festival decoration seeded off (festivals:false) so the room does not depend on the capture date; edit-diff seeds detailedActions:true because the diff only appears in the feed with it"
  - "Selectors are structural (cp- classes, data-kind, aria-pressed) with a small per-language table (fr/en) for the few labels that must be read (interrupt, rest, crew query)"
  - "Room-stable wait compares sampled canvas pixels between 500 ms samples instead of a fixed sleep"

requirements-completed: [FORK-03]

coverage:
  - id: D1
    description: "Three packages installed only after the blocking-human legitimacy approval, exact versions, --ignore-scripts, lockfile integrity equal to the approved hashes"
    requirement: FORK-03
    verification:
      - kind: other
        ref: "node -e check of package-lock.json integrity for the three packages (all three equal the approved sha512 values)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Fake claude replays fixtures, substitutes the session id, pauses at permission requests, stops on interrupt, rejects bad fixture names"
    requirement: FORK-03
    verification:
      - kind: unit
        ref: "scripts/fake-claude.test.ts (9 tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Capture script plus 15 upstream captures and checklist; each image shows the state its name says"
    requirement: FORK-03
    verification:
      - kind: other
        ref: "ls of the 15 PNGs, CHECKLIST.md grep for 'Expected differences' and commit e8078aa, no scratch worktree left"
        status: pass
    human_judgment: true
    rationale: "Whether each PNG shows the intended state is visual; the executor viewed all but session-start, a person should open docs/parity before the later parity review"

duration: 75min
completed: 2026-12-03
status: complete
---

# Phase 1 Plan 06: Fake claude and parity capture Summary

**Fixture-driven fake `claude` (CLAUDE_BIN) plus a re-runnable Playwright capture script and 15 French upstream baselines of e8078aa with a per-flow checklist.**

## Performance

- **Duration:** about 75 min
- **Completed:** 2026-12-03T21:09Z
- **Tasks:** 3 (Task 1 was the legitimacy checkpoint, approved before this run)
- **Files modified:** 6 hand-written or npm-written, plus 16 generated under docs/parity

## Accomplishments

- Package legitimacy approval recorded below; the three packages are exact devDependencies and the lockfile integrity matches the approved hashes.
- `scripts/fake-claude.mjs` handles `--version`, `--session-id`/`--resume`, `fixture:<name>[@speed]` (decimal speeds allowed, 400 ms base interval), control_request replies, pause at fixture permission requests, interrupt with a result line, `[a-z0-9-]+` fixture names resolved inside `server/fixtures`.
- `scripts/capture-flows.mjs` captured all 15 flows from a scratch worktree of `e8078aa` (npm ci --ignore-scripts, npm run build) with `--locale fr-FR`; the worktree and its node_modules/dist were removed afterwards. The `--images` preset writes the nine README images; it was smoke-tested on upstream (all nine produced), the outputs were discarded, and it is to be run by plan 01-37.
- No pairing secret in the capture log (grep for `secret=` and `pair?` gave 0); the server's stdout is never read.

## Package legitimacy approval (T-01-10, T-01-SC)

Task 1 blocking-human checkpoint answered "approved" by the user. Approved scope: `@tauri-apps/cli@2.13.0`, `playwright-core@1.65.2`, `parse5@8.1.1` (repos tauri-apps/tauri, microsoft/playwright, inikulin/parse5). Installed with `--save-dev --save-exact --ignore-scripts`. Lockfile integrity after install, equal to the approved values:

- @tauri-apps/cli 2.13.0 sha512-NhPUU24BnPfofhfPlPCJFPHVG9sVq7B4V9zGCRXFEhXFeNnLtjwnHSDoiR3IXoJUumsKd/q6sNLsMr/rr88GBQ==
- playwright-core 1.65.2 sha512-aHu9F46Mx5ha9iiB+VLZMUUtex3PBw4am9MHptc0IXaJhz++6YXsH96eEyThwCwMkIUiB8TdZcwXqnb3xKDzmA==
- parse5 8.1.1 sha512-EcR/6WDcU7b2N3vQSxKALCk9lXGtUMQxXio008OEMBE0kavu/7JLfBEeFPzi43nMqVDSbEn3QCK+BMCc9zO//w==

The lockfile also gained transitive entries that are dependencies of these packages, not separately chosen: the 11 platform-specific `@tauri-apps/cli-*` optional packages and `entities` (parse5). None has an install script (`--ignore-scripts` was used regardless).

## Task Commits

1. **Task 1: legitimacy approval** - no commit (approval only)
2. **Task 2 (TDD):** `3e2a412` chore (deps), `0355181` test (RED), `cba63cc` feat (GREEN, includes the test glob)
3. **Task 3:** `c1530e9` feat (script, 15 PNGs, checklist)

**Plan metadata:** commit follows this summary (docs: complete plan)

## TDD Gate Compliance

- RED: `scripts/fake-claude.test.ts` run before the script existed: 9 of 9 tests failed, the target assertion `assert.equal(result.status, 0)` reporting expected 0, actual 1 (the script file is missing, so every spawned process exits with an error). Semantic assessment: failure is the intended one (feature absent), not a syntax or discovery error. `gsd_run check tdd-red-evidence` was not run (workflow.tdd_mode is not enabled for this execute plan); the TAP output was kept in the ignored `.gsd/tdd-evidence/01-06/red.tap`.
- GREEN: `cba63cc`, 9 of 9 pass. REFACTOR: none.

## Files Created/Modified

- `scripts/fake-claude.mjs` - fixture-replaying CLI emulator, executable
- `scripts/fake-claude.test.ts` - 9 node:test cases
- `scripts/capture-flows.mjs` - flow capture, checklist writer, `--images` preset
- `docs/parity/*.png`, `docs/parity/CHECKLIST.md` - upstream baselines and checklist (commit e8078aa recorded)
- `package.json`, `package-lock.json` - three devDependencies, `scripts/**/*.test.ts` in the test glob

## Decisions Made

See key-decisions. The checklist records locale fr-FR, Chrome 158.0.8127.107 headless, 1400x900, and the seeding rules.

## Deviations from Plan

**1. [Rule 2 - Missing critical] Seeded `festivals: false` for all flows**
- **Found during:** Task 3. The room's festival decoration depends on the date (Christmas tree in December), which would make baselines unrepeatable and fail later comparisons for no real reason. Plan seeded settings listed only onboarding, root, classic, office, reduceMotion. Documented in the checklist metadata.

**2. [Rule 3 - Blocking] edit-diff seeds `detailedActions: true`**
- **Found during:** Task 3. The diff block is only in the feed with detailed actions on; without it the flow showed a folded "3 actions" row. Documented in the checklist.

**3. [Rule 3 - Blocking] Selectors and waits adapted to the real DOM**
- Permission and room-busy waits use the room counter instead of `.cp-permission` (only the selected window shows its card); onboarding is a `main.cp-onboarding`, not a dialog; the interrupt button is found by its per-language label because an icon button of the same style exists in the composer.

**4. [Rule 2 - Test glob] The plan's own `scripts/**/*.test.ts` glob also runs on the Task 2 test** - no deviation, noted for completeness: `npm test` now 1143 pass, 3 skipped (pre-existing), 0 fail.

**Total deviations:** 3 auto-fixed. **Impact:** none on scope; baselines are more repeatable.

## Issues Encountered

- **Upstream header overflow at 380 px (finding for the backstop `At 380 x 700 the header ... without clipping`).** On untouched upstream the measured right edges are quota 335, search 405, settings 439 against a 380 px viewport, so search and settings are pushed past the edge (the radio and mods controls still take room). The header-380 PNG and the checklist record this as the baseline; the later layout (radio and mods removed) must be re-measured with `node scripts/capture-flows.mjs --flows header-380`.
- The server prints the pairing link on stdout; the capture script discards it and redacts known secrets from any error text.
- The `rtk` output filter mangled `npm run lint` output once; re-run with `rtk bypass` showed a clean lint.

## Known Stubs

None.

## User Setup Required

None.

## Next Phase Readiness

Plan 01-35 (graphics gate load) can use `CLAUDE_BIN=<repo>/scripts/fake-claude.mjs` with `fixture:<name>@<speed>` messages. Plan 01-37 runs `node scripts/capture-flows.mjs --images --server-dir <cleaned checkout>`. The later Tauri parity run uses `--base-url` and `--secret-file` and must start the build clean per flow. Build output cleanup: node_modules created in the main tree for this plan was removed at the end.

## Self-Check: PASSED

- Files exist: scripts/fake-claude.mjs, scripts/fake-claude.test.ts, scripts/capture-flows.mjs, docs/parity/CHECKLIST.md, 15 PNGs.
- Commits exist: 3e2a412, 0355181, cba63cc, c1530e9.
- Acceptance: `"playwright-core": "1.65.2"` count 1, test glob count 1, `test -x scripts/fake-claude.mjs` ok, 15 PNGs, checklist records e8078aa, no `e8078aa` worktree left, `npm test`, `npm run check`, `npm run lint` pass.
