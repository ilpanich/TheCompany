---
phase: 01-tauri-shell-and-graphics-gate
plan: 03
subsystem: testing
tags: [golden-fixtures, normalizer, parity, node-test, jsonl]

requires: []
provides:
  - "server/golden.ts: canonicalJson, normalizeVolatile, replayLines/replayFixture, goldenFor, fixtureNames, readFixture, FIXTURE_OPTIONS"
  - "server/fixtures/golden/<name>.events.jsonl and <name>.stream.jsonl for the 17 fixtures (34 files) plus README.md"
  - "npm run fixtures:golden (scripts/golden.ts), deterministic, deletes goldens whose fixture is gone"
  - "server/golden.test.ts: drift, missing-golden, orphan-golden and determinism checks inside npm test"
affects: [Phase 2 Rust normalizer parity, any deliberate normalizer change, CLI-format fixture refresh]

actuals:
  tokens: 22807
  tasks: 2
  commits: 4
plan_head_before: cd3bfffe134b17f8409f021eda6c9ec2288064f3
plan_head_after: cc1ac00b276a74ae4a4caaf36d085ca8d0fb9dfe

tech-stack:
  added: []
  patterns: ["goldens regenerated in memory and compared byte for byte, first differing line reported", "one placeholder map per fixture shared by both golden files"]

key-files:
  created: [server/golden.ts, server/golden.test.ts, scripts/golden.ts, server/fixtures/golden/README.md, "server/fixtures/golden/*.events.jsonl (17, generated)", "server/fixtures/golden/*.stream.jsonl (17, generated)"]
  modified: [server/normalizer.test.ts, package.json]

key-decisions:
  - "The stream golden holds every envelope including emit; the events golden is exactly its emit lines, so Phase 2 can check event/request/result interleaving and the events file stays D-26-clean"
  - "goldenFor normalizes the whole stream once and derives events from it, so id-N placeholders mean the same in both files"
  - "normalizeVolatile leaves null alone under time keys (resetsAt null stays distinguishable from a reset time) and rewrites only strings under id keys"
  - "canonicalJson is hand-written, not a rebuilt object, because JS reorders integer-like keys ahead of string keys"
  - "Every optional Normalizer callback is recorded, including onElicitation, so no channel is silent (no fixture carries an elicitation today)"

requirements-completed: [FORK-05]

coverage:
  - id: D1
    description: "A golden .events.jsonl and .stream.jsonl exist for each of the 17 fixtures and npm test fails on drift, a missing golden or an orphan golden"
    requirement: FORK-05
    verification:
      - kind: unit
        ref: "server/golden.test.ts#committed goldens"
        status: pass
    human_judgment: false
  - id: D2
    description: "npm run fixtures:golden regenerates all goldens and two runs are byte-identical (same sha256 over all golden files)"
    requirement: FORK-05
    verification:
      - kind: other
        ref: "npm run fixtures:golden twice, sha256sum of server/fixtures/golden/*.jsonl equal"
        status: pass
    human_judgment: false
  - id: D3
    description: "Goldens are made with the English server dictionary, never the French default"
    requirement: FORK-05
    verification:
      - kind: unit
        ref: "server/golden.test.ts#is made with the English dictionary, whatever the language was before"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-03
status: complete
---

# Phase 01 Plan 03: Golden fixtures Summary

**Deterministic golden files (17 events + 17 full-stream) from the Node normalizer, with a regeneration script and a drift test, ready for line-by-line Rust parity in Phase 2.**

## Performance

- **Duration:** about 25 min (start time not recorded precisely)
- **Completed:** 2026-12-03T20:37Z
- **Tasks:** 2 (Task 1 TDD: RED, GREEN, one follow-up fix; Task 2 generator and goldens)
- **Files modified:** 40 (6 hand-written plus 34 generated)

## Accomplishments

- `server/golden.ts`: canonical JSON (sorted keys, no spaces), volatile-value placeholders (`id-N`, `<time>`), a replay that records every Normalizer callback plus `handle()` refusals, and `goldenFor(name)` run under `setServerLanguage('en')`.
- 34 committed goldens. Counts per fixture are 1 to 22 events; the whole stream carries 137 `emit` lines across 14 channels (`context`, `spend`, `fastMode`, `result`, `init`, `quota`, `background`, `partial`, `request`, `chrome`, `limit`, `suggestion`, `emit`, and so on). No fixture produces a `refused`, `files` or `artifact` line today.
- `npm run fixtures:golden` is idempotent (identical sha256 over all golden files on two consecutive runs) and removes goldens whose fixture disappeared.
- `server/golden.test.ts` (48 tests): unit cases, determinism, English-dictionary check, a per-fixture, per-file byte comparison reporting the first differing line, and orphan detection. Mutation-checked by hand: editing one character of a golden, deleting a golden, and adding an orphan each fail the suite; all reverted.

## Task Commits

1. **Task 1 (RED):** `bbf0349` test(01-03): failing tests, with a stub `golden.ts` so they fail on assertions, not on import
2. **Task 1 (GREEN):** `150ce68` feat(01-03): golden module, `normalizer.test.ts` now reads fixtures through `readFixture`
3. **Task 1 (fix):** `ce03d6b` fix(01-03): type cast needed by `npm run check` after the `readFixture` refactor
4. **Task 2:** `cc1ac00` feat(01-03): generator script, npm script, README and the 34 goldens

**Plan metadata:** committed after this summary (docs: complete plan)

## Files Created/Modified

- `server/golden.ts`, `server/golden.test.ts`, `scripts/golden.ts` - module, test, generator
- `server/fixtures/golden/README.md` - line shapes, canonical JSON, volatile rule, English-dictionary rule, per-fixture options, when to regenerate
- `server/fixtures/golden/*.events.jsonl`, `*.stream.jsonl` - generated
- `server/normalizer.test.ts` - fixture reading shared with golden.ts; no assertion changed, test count unchanged (64 before and after)
- `package.json` - only the `fixtures:golden` script

## "Untouched upstream" check (reported, not assumed)

`git diff --name-only e8078aa -- server shared`, run before generating, listed exactly: `server/index.ts` and `server/shell-mode.ts` (plan 01-01, D-27 tracer), plus this plan's `server/golden.ts`, `server/golden.test.ts` and `server/normalizer.test.ts`. That is the plan's own definition of untouched, so the task's verify gate passed. `normalizer.ts` and everything it imports are byte-identical to e8078aa; the generated output is therefore the upstream normalizer's output. Note that `server/index.ts` has changed since e8078aa, but the normalizer does not import it.

## Decisions Made

See `key-decisions`. In short: the stream file is the complete ordered log (including `emit`), the events file is derived from it, placeholders are shared per fixture, and canonical JSON is serialized by hand.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Type error after the readFixture refactor**
- **Found during:** Task 2 (`npm run check`, first time `node_modules` existed)
- **Issue:** `readFixture` returns `unknown[]`; the fast-mode helper in `normalizer.test.ts` takes `Record<string, unknown>[]`. Node's type stripping ran the test fine, so Task 1's verify did not catch it.
- **Fix:** explicit cast at the call site.
- **Files modified:** server/normalizer.test.ts
- **Commit:** `ce03d6b`

### Other departures (not rule-based)

- **RED needed a stub.** The plan has no stub step; a bare missing import would be an invalid RED (import failure), so `golden.ts` started as a stub whose functions return empty values. 9 of the 12 name-filtered tests then failed on their assertions and 3 passed vacuously against the stub (the drift suite needs the generated files, so it was not part of this RED run); see `bbf0349`.
- **Interpretation of D-28.** "Every other channel" in the stream was read as "all channels in order, `emit` included" (the plan's `replayFixture` text lists `emit` among the recorded callbacks). The events file stays OfficeEvents only, as D-26 says.
- **`npm ci --ignore-scripts`** was run to get `tsc` and Biome for `npm run check` and `lint` (lockfile install, nothing added to the lockfile). `node_modules/` was removed afterwards (disk-hygiene rule).
- `rtk` condenses `npm run lint` output into an error-looking line; verification used `rtk bypass npm run lint`, which reports `Checked 481 files ... No fixes applied`.

**Total deviations:** 1 auto-fixed (Rule 1), 3 documented departures. **Impact:** none on scope or outputs.

## Verification

- `node --test server/normalizer.test.ts`: 64 tests pass (unchanged count)
- `node --test server/golden.test.ts`: 48 pass
- Task 2 automated verify (untouched check, generate twice with equal sha256, golden test, `npm run check`, `npm run lint`): all pass
- `npm test`: 1116 tests, 1113 pass, 0 fail (3 skipped, as in the 01-02 baseline)
- Acceptance: 17 events + 17 stream goldens; `comm -3` of fixture and golden names is empty for both kinds

## Known Stubs

None. (`server/golden.ts` began as a stub in the RED commit and was replaced in the GREEN commit.)

## Threat Flags

None. Goldens derive only from the already-cleaned committed fixtures (T-01-08); drift is test-enforced and regeneration needs a reviewed diff per the README (T-01-09); no package was added (T-01-SC).

## Issues Encountered

None.

## Self-Check: PASSED

- Files present: server/golden.ts, server/golden.test.ts, scripts/golden.ts, server/fixtures/golden/README.md, 17 events + 17 stream goldens
- Commits present on the phase branch: bbf0349, 150ce68, ce03d6b, cc1ac00
