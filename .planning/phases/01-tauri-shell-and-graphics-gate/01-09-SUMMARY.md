---
phase: 01-tauri-shell-and-graphics-gate
plan: 09
subsystem: fork-removal
tags: [fork-08, removal, messenger-ui, claude-desktop, worktrees]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: goldens and parity captures (01-03, 01-06) that keep the removal safe
provides:
  - messenger management UI removed from the client (Connections page keeps the external MCP access group)
  - server/claude-desktop.ts deleted, with Conversation.archived and WorktreeInfo.borrowed
affects: [01-11 messenger server removal, 01-30 and 01-34 dictionary/CSS sweeps]

actuals:
  tokens: 9650
  tasks: 2
  commits: 2
plan_head_before: ea5a21d235cdee41f25fbcb7ba290027f779698e
plan_head_after: 9680da65b796c7d5fea6cba782eee295822fc5f4

tech-stack:
  added: []
  patterns: ["compile-safe removal slice: delete seeds, follow tsc, then lint/test/build"]

key-files:
  created: []
  modified:
    - src/command/ConnectionsPage.tsx
    - src/command/SettingsDialog.tsx
    - src/command/AutomataDialog.tsx
    - src/state/sessions.ts
    - server/sessions.ts
    - server/sessions-worktrees.test.ts
    - shared/protocol.ts
    - src/command/BranchCard.tsx
    - src/command/SwitchOffDialog.tsx
    - src/command/Detail.tsx
    - src/command/Launcher.tsx
  deleted:
    - server/claude-desktop.ts

key-decisions:
  - "Only Desktop's own data (records read from its data folder: source branch, archived flag) and the borrowed flag were removed; the transcript-adoption path in SessionManager (borrowedPlace, borrowWorktree, settleWorktree borrowed param) and its i18n strings stay, because they read Claude Code's own project folder and the plan limits the slice to the named flags"
  - "The notifyDone row in AutomataDialog was removed with the messenger picker (it only showed when a messenger was selected); the trigger draft values are untouched until plan 01-11"

requirements-completed: [FORK-08]

coverage:
  - id: D1
    description: "Messenger management UI gone; AccessGroup (external MCP access) still rendered in the connections section"
    requirement: FORK-08
    verification:
      - kind: other
        ref: "npm run check && npm run lint && npm test && npm run build; grep AccessGroup src/command/SettingsDialog.tsx"
        status: pass
    human_judgment: false
  - id: D2
    description: "Claude Desktop link deleted; worktree isolation cases pass"
    requirement: FORK-08
    verification:
      - kind: unit
        ref: "server/sessions-worktrees.test.ts (33 pass)"
        status: pass
    human_judgment: false

duration: 25min
completed: 2026-12-03
status: complete
---

# Phase 01 Plan 09: Messenger UI and Claude Desktop link removal Summary

**First FORK-08 removal slice: the client-side Telegram/messenger management UI and the whole Claude Desktop link are gone, with worktree isolation and the external MCP access group untouched.**

## Performance

- **Duration:** ~25 min
- **Completed:** 2026-12-03T21:47Z
- **Tasks:** 2
- **Files modified:** 11 (+1 deleted)

## Accomplishments

- `ConnectionsPage.tsx` is reduced to `AccessGroup`; `SettingsDialog.tsx` renders only that in the connections section. `ConnectionsGroups`, `AddBot`, `BotCard`, `LinkPhone`, `ReplaceToken` removed.
- `AutomataDialog.tsx` lost the messenger picker and the dependent "reply to" (notifyDone) row; `src/state/sessions.ts` lost `saveMessenger` and `deleteMessenger` (the relink/test sends lived in the removed card).
- `server/claude-desktop.ts` deleted; `desktopArchived` / `desktopSourceBranch` removed from `SessionManager`; `Conversation.archived` and `WorktreeInfo.borrowed` removed from the protocol and from `Launcher`, `Detail`, `BranchCard`, `SwitchOffDialog`. An old `sessions.json` carrying `borrowed` still loads (the field is no longer read).

## Task Commits

1. **Task 1: Remove the messenger management UI** - `fe4eb2a` (refactor)
2. **Task 2: Remove the Claude Desktop link, keep worktree isolation** - `9680da6` (refactor)

## Test cases removed (Task 2)

`server/sessions-worktrees.test.ts` went from 35 to 33 `it(` cases. Removed (both read Desktop's own records, now deleted):
- "merges back into the branch its Desktop session started from, whatever the main checkout is on"
- "lists a conversation whose Desktop session is archived as archived, and only that one"

Two `borrowed` flag assertions were dropped from remaining cases; every worktree isolation case is unchanged and passes.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Compiler-followed edits outside the listed files**
- **Found during:** Task 2
- **Issue:** Removing `Conversation.archived` and `WorktreeInfo.borrowed` from `shared/protocol.ts` broke `src/command/Launcher.tsx` and `src/command/Detail.tsx`, not in the plan's file list.
- **Fix:** removed the archived badge and the borrowed note there (plan method: follow the compiler). 8 files in the slice, within the nine-file cap.
- **Commit:** 9680da6

**Total deviations:** 1 auto-fixed (Rule 3). **Impact:** none beyond scope of the removal.

## Issues Encountered

- A first `git add` for Task 2 aborted on the already-staged deleted path, so the first commit held only the deletion; amended the unpushed commit to include the rest. Final history is two commits, one per task.
- `node_modules` did not exist; `npm ci --ignore-scripts` (lockfile only, no package added) was used to run the checks, then `node_modules`, `dist` and `out` were removed.

## Deferred / Left for Sweep Plans

- Unused dictionary keys (`t.automata.connections`, `branches.*.desktop`, `composer.archived*`, `server st.worktree.borrowed` still used) and CSS (`cp-connections__*`, `cp-resume__archived`) are left for plans 01-30 and 01-34.
- The Desktop-transcript adoption mechanism (`worktreeTranscript`, `borrowedPlace`, `borrowWorktree`, `settleWorktree`'s `borrowed` parameter and the "a Claude Desktop conversation" test group) remains; it is outside the plan's named flags and files.
- Server-side messenger code and `triggers.messengers` / `draft.messengers` fields: plan 01-11.

## Known Stubs

None.

## Threat Flags

None. T-01-42 mitigated: only the two Desktop-record cases were removed; all isolation cases stay green (33/33 in the file; full suite 1401 pass, 0 fail, 3 skipped).

## Self-Check: PASSED

- `server/claude-desktop.ts` absent; commits `fe4eb2a` and `9680da6` on branch.
- Acceptance greps: ConnectionsGroups 0, messengers in AutomataDialog 0, saveMessenger/deleteMessenger 0, telegram|messenger files 0, claude-desktop files 0, desktop* identifiers 0.
