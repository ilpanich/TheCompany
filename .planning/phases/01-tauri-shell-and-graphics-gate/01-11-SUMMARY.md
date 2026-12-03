---
phase: 01-tauri-shell-and-graphics-gate
plan: 11
subsystem: fork-removal
tags: [fork-08, removal, telegram, messengers, mcp, triggers]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: 01-09 removed the client side of the messenger UI, leaving the server side and trigger fields for this plan
provides:
  - Telegram client, messengers, messenger agent and their shared types deleted
  - trigger `messengers` and `notifyDone` fields, messenger protocol messages, MCP messenger caller, send_file tool and /mcp/messenger route removed
  - old triggers.json entries with a messengers field still load, field dropped
affects: [01-30 and 01-38 comment/dictionary/guide sweeps]

actuals:
  tokens: 32650
  tasks: 1
  commits: 1
plan_head_before: 99f958ca5cda69813f978c9562da2930b982f685
plan_head_after: 2eab3626e70b75d75ffb97ff8a73a960d0cec0e4

tech-stack:
  added: []
  patterns: ["compile-safe removal slice: delete seeds, follow tsc, then lint/test/build"]

key-files:
  created: []
  modified:
    - server/index.ts
    - server/messages.ts
    - server/mcp.ts
    - server/mcp.test.ts
    - server/http.ts
    - server/http.test.ts
    - shared/protocol.ts
    - shared/triggers.ts
    - server/triggers.test.ts
  deleted:
    - server/telegram.ts
    - server/messengers.ts
    - server/messenger-agent.ts
    - server/messengers.test.ts
    - shared/messengers.ts

key-decisions:
  - "send_file (MCP tool and OpenSpaceApi.sendFile) was removed with the messengers: its only target was a chat bot, so it had no meaning left"
  - "notifyDone was removed along with messengers: it only controlled whether the bots were told a run finished; an old file carrying it still loads (not read)"
  - "finish_run keeps its `quiet` argument and SessionManager.finishesQuietly stays (session.ts comment sweep is plan 01-30); only the MCP wording about bots changed"
  - "messengers.json is no longer in HIDDEN_FILES (no code reads it any more); an old file left in the data folder is not deleted by the runtime"

requirements-completed: [FORK-08]

coverage:
  - id: D1
    description: "An old triggers.json entry carrying messengers/notifyDone still loads; the field is neither read nor written back"
    requirement: FORK-08
    verification:
      - kind: unit
        ref: "server/triggers.test.ts#still loads a trigger saved with the chat bots it once told, and drops that field"
        status: pass
    human_judgment: false
  - id: D2
    description: "Messenger server side gone; MCP server, triggers and webhook server unchanged and tested; no api.telegram.org left in code"
    requirement: FORK-08
    verification:
      - kind: other
        ref: "node --test server/triggers.test.ts server/mcp.test.ts server/http.test.ts; npm run check && npm run lint && npm test && npm run build; acceptance greps (0, 0, 0)"
        status: pass
    human_judgment: false

duration: 20min
completed: 2026-12-03
status: complete
---

# Phase 01 Plan 11: Messenger server-side removal Summary

**Second FORK-08 removal slice: the Telegram client, messenger modules, trigger bot fields, MCP messenger caller, send_file tool and /mcp/messenger route are deleted, so the runtime no longer has any outbound host of its own; MCP, triggers and webhooks keep passing their tests.**

## Performance

- **Duration:** ~20 min
- **Completed:** 2026-12-03T21:59Z
- **Tasks:** 1
- **Files:** 9 modified, 5 deleted (53 insertions, 1570 deletions)

## Accomplishments

- RED first: a case in `server/triggers.test.ts` loads a stored trigger carrying `messengers` and `notifyDone`, then asserts the loaded and re-saved forms have no such key. It failed before the change and passes after.
- Deleted `server/telegram.ts`, `server/messengers.ts`, `server/messenger-agent.ts`, `server/messengers.test.ts`, `shared/messengers.ts`.
- `shared/protocol.ts` / `server/messages.ts` / `server/index.ts`: the four messenger client messages and their handlers, the messenger list in `TriggersState`, and the messenger wiring in the composition root are gone. `server/index.ts` also dropped two imports that became unused.
- `server/mcp.ts` / `server/http.ts`: the `messenger` caller and audience, `messengerMcpKey`, `bots`/`sendFile` API members, the `send_file` tool and the `/mcp/messenger/<bot>/<key>` route are removed; the session and external callers, keys and audience checks are untouched. A three-part MCP address still returns 404.
- `server/mcp.test.ts`: only the messenger cases went (one `it`, the BOT caller lines, the bot assertions); `rest_session` / `set_remote` coverage was kept on the external caller, and the tool count assertion went from `TOOLS.length - 5` to `- 4`.

## Task Commits

1. **Task 1: Remove the messenger modules, messages, trigger field, MCP caller and HTTP route** - `2eab362` (refactor)

**Plan metadata:** the docs commit that follows this file.

## Verification

- `node --test server/triggers.test.ts server/mcp.test.ts server/http.test.ts`: 68 pass, 0 fail.
- `npm run check`, `npm run lint`: clean. `npm test`: 1407 tests, 1404 pass, 0 fail, 3 skipped (was 1401 pass at 01-09; the difference is the removed messenger test file plus the new compatibility case). `npm run build` passes; `dist` and `out` removed.
- Acceptance greps: `Messenger` in `shared/protocol.ts` and `shared/triggers.ts` 0; `api.telegram.org` in server/shared/src (excluding i18n) 0; telegram/messenger files in server and shared outside the comment-only list 0.

## Decisions Made

See `key-decisions`. In short: `send_file` and `notifyDone` went with the messengers because they only existed for them; `finish_run`'s `quiet` argument stays because `session.ts` still honours it.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Removal extended to send_file and notifyDone**
- **Found during:** Task 1
- **Issue:** The `send_file` MCP tool (audience `session`/`messenger`) and `OpenSpaceApi.sendFile` could only target a bot, so removing the messenger caller left a tool that cannot work. `notifyDone` only meant "tell the bots when a run finishes".
- **Fix:** Removed both, all inside the plan's listed files. `chosenBot`, `botIds` and the `whichBot`/`noBot`/`unknownBot` strings' only users went; the strings stay for the dictionary sweep.
- **Files modified:** server/mcp.ts, server/index.ts, shared/triggers.ts
- **Verification:** check, lint, tests, build, acceptance greps.
- **Committed in:** 2eab362

**2. [Rule 1 - Test hygiene] Messenger word kept out of mcp/http tests**
- **Found during:** acceptance-grep check
- **Issue:** The plan's third acceptance grep allows only `server/session.ts`, `server/claude-process.ts`, `server/triggers.ts` and `server/triggers.test.ts` to mention the words, so the compatibility assertions live only in `server/triggers.test.ts`; the MCP/HTTP tests now assert `send_file` is unknown and a three-part address is a 404.
- **Committed in:** 2eab362

**Total deviations:** 2 (1 Rule 3, 1 Rule 1). **Impact:** within the listed files; no scope creep beyond messenger-only features.

## Issues Encountered

- `node_modules` was absent; `npm ci --ignore-scripts` (lockfile only, no package added) was run, then `dist`/`out` removed after the build. `node_modules` is removed at the end of the plan.
- `rtk` condensed the first lint output; `rtk bypass npm run lint` showed the two unused imports.

## Deferred / Left for Sweep Plans

- Unused dictionary keys (`st.messengers.*`, `st.triggers.mcp.whichBot/noBot/unknownBot`, `finishingQuietly` wording about bots, `automata.*.messengers*` in `src/i18n`) and the CSS/icon leftovers (`telegram` icon, `--brand-telegram`, `cp-brand[data-brand='telegram']`, `ShowcaseArt` Telegram bubble) belong to plans 01-30 and 01-34.
- Comment mentions in `server/session.ts`, `server/claude-process.ts`, `server/triggers.ts`, `docs/` guides (`docs/guide/telegram*.md`, `docs/ARCHITECTURE.md`, `docs/parity/CHECKLIST.md`) and the `messengers: []` seed in `scripts/capture-flows.mjs` (still a valid old-format trigger): plans 01-30 and 01-38.
- `SessionManager.finishesQuietly` now has no production caller (only its test); leave for a later cleanup.

## Known Stubs

None.

## Threat Flags

None. T-01-18 mitigated: no `api.telegram.org` and no Telegram code remain in the runtime. T-01-44 mitigated: only the messenger audience and route were removed; the remaining MCP key, audience and Origin checks and their tests pass unchanged.

## Self-Check: PASSED

- The five deleted files are absent; commit `2eab362` is on the branch.
- `server/triggers.test.ts` contains the old-field case and passes.
