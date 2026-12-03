---
last_mapped_commit: e6b9551d3a9588ea1a4244dce7579d04b62f829d
last_mapped_at: 2026-12-03
---
<!-- refreshed: 2026-12-03 -->
# Architecture

**Analysis Date:** 2026-12-03

## System Overview

```text
┌──────────────────────────────────────────────────────────────────────┐
│  Browser UI (React 19, Vite build)  `src/`                           │
│  App.tsx · command/ (panels) · room/ (pixel-art office) · state/     │
│  net/connection.ts  ── WebSocket /ws ──┐                             │
└─────────────────────────────────────────┼────────────────────────────┘
                                          │ JSON (shared/protocol.ts)
┌─────────────────────────────────────────▼────────────────────────────┐
│  Bridge server (Node 22.18+, runs .ts directly)  `server/`           │
│  index.ts (wiring) · http.ts · security.ts · messages.ts             │
│  sessions.ts (SessionManager) ── session.ts (one Claude Code proc)   │
│  browser.ts · secrets.ts · triggers.ts · mcp.ts · mods.ts · ...      │
└──────┬───────────────────────┬──────────────────────┬────────────────┘
       │ spawn stdin/stdout    │ files (OFFICE_DIR)    │ git / osascript
       ▼                       ▼                      ▼
┌──────────────────┐  ┌────────────────────┐  ┌───────────────────────┐
│ `claude -p`      │  │ ~/.open-space      │  │ Worktrees, Chrome,    │
│ stream-json      │  │ sessions.json,     │  │ Playwright, Music,    │
│ (per session)    │  │ logs/, crew.json…  │  │ Tailscale, Telegram   │
└──────────────────┘  └────────────────────┘  └───────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│  Electron Mac/Win app  `desktop/`                                    │
│  main.ts runs the bridge as a utilityProcess, opens a BrowserWindow, │
│  holds the safeStorage vault cipher (app-port.ts ↔ vault.ts)         │
└──────────────────────────────────────────────────────────────────────┘
```

The system is one local process (the bridge) that owns all state and child processes, plus a browser UI that is a pure view over the bridge's event stream. Nothing leaves the machine except calls made by Claude Code itself and the optional Telegram bot.

## Pattern Overview

**Overall:** Client/server split inside one repo, with a process-per-session event bridge. The server is an event-sourced-style relay: it converts `claude` stream-json output into `OfficeEvent`s, keeps per-session state in a pure state machine, and streams events to browsers over one WebSocket.

**Key Characteristics:**
- Two TypeScript runtimes share `shared/`: the server (`server/`, executed directly by Node with `.ts` import extensions) and the browser bundle (`src/`, built by Vite). `shared/` holds wire types, pure helpers, and the validation-relevant constants.
- Pure logic is isolated from I/O and tested without DOM or processes: `server/session-state.ts`, `server/normalizer.ts`, `shared/*.ts`, `src/state/*.ts`, `src/room/*.ts` (see `src/room/room.test.ts`).
- The browser keeps no secret: authentication is a cookie set once by a `/pair?secret=` link, verified together with Host and Origin headers (`server/security.ts`, `server/http.ts`).
- One process per active session: `claude -p --input-format stream-json --output-format stream-json` is spawned on first message and released after idle (`OFFICE_IDLE_MINUTES`) (`server/claude-process.ts`, `server/session.ts`).
- The UI is rendered two ways from the same state: a list/detail/panel interface (`src/command/`) and a canvas room (`src/room/`). Both read the same stores.
- No outbound network calls from the server, except `api.telegram.org` when a bot is configured (`server/telegram.ts`) and whatever Claude Code itself does (`claude update`, `claude auth`).

## Layers

**Wire protocol (shared):**
- Purpose: typed messages between browser and bridge; validation constants.
- Location: `shared/protocol.ts`, `shared/paths.ts`, `shared/look.ts`
- Contains: `ClientMessage`, `ServerMessage`, `SessionOptions`, `SessionInfo`-adjacent types, `MAX_TEXT`, `PERMISSION_MODES`.
- Depends on: nothing runtime-specific.
- Used by: `server/messages.ts` (parses client input), `src/net/connection.ts` (sends/receives), every feature module on both sides.

**Bridge core (server):**
- Purpose: own sessions, processes, persistence, and the HTTP/WebSocket surface.
- Location: `server/index.ts` (composition root), `server/sessions.ts` (`SessionManager`, 1438 lines), `server/session.ts` (`Session`, 1355 lines), `server/http.ts`.
- Contains: process lifecycle, permission table, limit-pause timer, persistence to `sessions.json`.
- Depends on: `server/claude-process.ts`, `server/normalizer.ts`, `server/session-log.ts`, `server/session-state.ts`, `server/worktrees.ts`, `server/secrets.ts`.
- Used by: `server/index.ts` builds one `SessionManager` and passes its callbacks to the WebSocket handler.

**Stream adapters and state (server, pure):**
- Purpose: translate Claude Code output into events and derive session status without side effects.
- Location: `server/normalizer.ts` (stream-json to `OfficeEvent`; keeps no pending requests), `server/session-state.ts` (pure state machine: `starting`, `work`, `perm`, `wait`, `done`, `closed`, `error`).
- Depends on: `shared/protocol.ts`.
- Used by: `server/session.ts`.

**Feature services (server):**
- Purpose: one module per external capability or user-visible feature. Each exports a small factory or class consumed by `server/index.ts`.
- Location: `server/*.ts` (about 90 modules, co-located `*.test.ts`). Examples: `server/browser.ts` and `server/shared-browser.ts` (Chrome CDP relay), `server/secrets.ts` + `server/vault.ts` (key scoping, Electron-encrypted vault), `server/triggers.ts` + `server/mcp.ts` (automations and the `open-space` MCP server), `server/worktrees.ts` (one git worktree per session), `server/mods.ts` (floating mini-apps), `server/usage.ts` (token ledger from Claude Code transcripts).
- Depends on: Node built-ins, `shared/*`, and the core above.

**Persistence (server):**
- Purpose: JSON files under `OFFICE_DIR` (default `~/.open-space`), written atomically with 0600 mode.
- Location: `server/session-log.ts` (`logs/<id>.jsonl`), `server/settings.ts`, `server/crew.ts`, `server/key-file.ts`, `server/vault.ts`, `server/journal.ts` (reads `.md` notes from the user's journal folder).
- Used by: sessions, settings, triggers, usage.

**Browser state (client, pure):**
- Purpose: stores and derived logic for the UI, with no DOM.
- Location: `src/state/*.ts` (57 files; Zustand stores such as `src/state/sessions.ts`, `src/state/files.ts`; pure queue logic in `src/state/queue.ts`; docking in `src/state/docking.ts`).
- Depends on: `shared/*`.
- Used by: `src/command/*` and `src/room/*`.

**Transport (client):**
- Purpose: the single WebSocket, reconnect logic, and the distinction between "server stopped" and "browser not paired".
- Location: `src/net/connection.ts` (1 WebSocket, retry capped at 2 s), `src/net/out.ts` (`BroadcastChannel` for detached windows).
- Used by: `src/main.tsx` calls `connect()` once at startup.

**Presentation (client):**
- Purpose: panels, dialogs, and the office room.
- Location: `src/command/` (98 files: `Feed.tsx`, `Composer.tsx`, `Detail.tsx`, `SettingsDialog.tsx`, `CrewDialog.tsx`, `Launcher.tsx`, ...), `src/room/` (80 files: `RoomView.tsx`, `Sky.tsx`, `scene.ts`, `seats.ts`, `sprites.ts`), `src/design/` (tokens, palettes, themes, glass window style).
- Depends on: `src/state/`, `src/design/`, `src/i18n/`.

**Desktop shell (Electron):**
- Purpose: native window, tray/badge, auto-update, vault encryption, Mac terminal and window-out.
- Location: `desktop/main.ts`, `desktop/preload.cjs`, `desktop/badge.ts`, `desktop/build/`.
- Depends on: the bridge (forked as `utilityProcess` from the packaged `out/` build), `server/app-port.ts` as the message channel.

## Data Flow

### Primary Request Path (user sends a message)

1. The composer emits a `send` message (`src/command/Composer.tsx` → `src/net/connection.ts` `send()`). The client rejects text above `MAX_TEXT` before sending.
2. The WebSocket handler validates the payload with `parseClientMessage` (`server/messages.ts`), then routes it to `SessionManager` (`server/index.ts`, `server/sessions.ts`).
3. `Session.send` (`server/session.ts`) writes a stream-json user message to the child's stdin if the session is idle or mid-turn (mid-turn messages are delivered at Claude Code's next step). Slash commands wait in the queue until the turn ends.
4. Claude Code writes stream-json lines to stdout. `server/normalizer.ts` turns them into `OfficeEvent`s without retaining permission requests.
5. `Session` appends each event to `logs/<id>.jsonl` (`server/session-log.ts`, ordered sequence numbers), and updates status through `server/session-state.ts`.
6. The server broadcasts `ev {sessionId, seq, at, ev}` and `session` messages over `/ws`. The client applies them to `src/state/sessions.ts`, and the feed (`src/command/Feed.tsx`) and room (`src/room/RoomView.tsx`) re-render.

### Permission Request Path

1. Claude Code sends a `control_request` `can_use_tool` on stdout (`--permission-prompt-tool stdio` is mandatory, see `server/claude-process.ts`).
2. `Session` stores the pending request in its single table and sets state `perm`.
3. The client shows `src/command/PermissionPrompt.tsx`; the answer returns as `answer` (`allow|deny|always`) and the session writes `control_response` to stdin.
4. Pending requests are cleared at turn end and at process exit.

### Limit Pause Path

1. A `rate_limit_event` with `rejected` plus a synthetic `error: "rate_limit"` message is detected once per turn by `normalizer.ts` (`onLimitHit`).
2. `SessionManager` sets `pausedUntil` on the session (persisted in `sessions.json`) and keeps one timer, set to the nearest pause plus one minute (`LIMIT_RESUME_DELAY_MS`).
3. On resume, `resumeAfterLimit` places a continuation message at the head of the queue.

### Automation (triggers) Path

1. Cron (`shared/cron.ts`) or webhook (`POST /hooks/<id>/<token>` in `server/http.ts`) fires a trigger in `server/triggers.ts`.
2. The trigger spawns a session via the same `SessionManager` path, marked as an automated run (no vault access by scope, only the trigger's own keys).
3. An external MCP client may call the `open-space` MCP server (`server/mcp.ts`, Streamable HTTP JSON-RPC at `/mcp/<session>/<key>` or `/mcp/external/<key>`).

### State Management

- Server: authoritative state lives in `SessionManager` and `Session` objects in memory, mirrored to `sessions.json` (atomic write). Event history lives in `logs/<id>.jsonl`, which is the replay source for `log {after}` requests.
- Client: Zustand stores in `src/state/`. "Seen" markers for the "À toi" queue are kept per browser in `localStorage` (`src/state/queue.ts`).
- Per-session browser windows, mods, and out-windows are keyed (`session:<id>`, `mod:<id>`, `browser:<id>:<lane>`) in `src/state/out.ts`.

## Key Abstractions

**`Session` (`server/session.ts`):**
- Purpose: one Claude Code conversation (process, state machine, log, pending requests).
- Examples: `server/session.ts`, `server/session-state.ts`.
- Pattern: stateful wrapper around a pure transition function; all side effects in the class.

**`SessionManager` (`server/sessions.ts`):**
- Purpose: collection of sessions, persistence, slash commands, shutdown, limit-resume timer, worktree branching, duplication (`forkOf`), idle compaction.
- Pattern: single orchestrator object created in `server/index.ts` with callbacks.

**`OfficeEvent` / `ServerMessage` (`shared/protocol.ts`):**
- Purpose: the single wire vocabulary between bridge and UI.
- Pattern: discriminated unions on a `t` field (client) and `t`/`ev` fields (server).

**`SecretStore` and `Vault` (`server/secrets.ts`, `server/vault.ts`):**
- Purpose: keys handed to sessions by scope (`session`, `project`, `all`) without exposing values to the agent. Values at rest are sealed by Electron `safeStorage` through `server/app-port.ts`.
- Pattern: capability-style access via `os-secret`, a generated bash helper placed first on the session's `PATH`.

**`Preferences` / `Settings` (`server/settings.ts`, `shared/protocol.ts`):**
- Purpose: user settings; parsed by `parsePreferences`, persisted in `settings.json`. New fields must be optional with defaults (`LATER_TRAITS` in `shared/look.ts` for looks).

**Room scene (`src/room/scene.ts`, `seats.ts`, `paths.ts`, `cast.ts`):**
- Purpose: pure drawing and layout model for the office; drawing of people passes through `SpriteSource` (`src/room/sprites.ts`).
- Pattern: logic tested without DOM; rendering at about 15 frames per second, paused when the tab is hidden.

**Theme registry (`src/design/theme-*.ts`, `src/room/themes/`):**
- Purpose: per-theme palette and room objects.

## Entry Points

**Bridge (server):**
- Location: `server/index.ts`
- Triggers: `npm start` (runs `vite build` then `node server/index.ts --open`), `npm run serve`, `npm run dev` (via `scripts/dev.ts`, bridge plus Vite on 5174).
- Responsibilities: loads config (`server/config.ts`), secret, `Crew`, `Settings`, `SessionManager`, HTTP and WebSocket (`createWebServer` in `server/http.ts`), mods server, graceful shutdown on SIGINT/SIGTERM/HUP, and `unhandledRejection`/`uncaughtException` guards.

**Browser UI:**
- Location: `index.html` → `src/main.tsx`
- Triggers: browser load of `http://127.0.0.1:4848` (or the `?out=` key for detached windows).
- Responsibilities: fonts, CSS (`src/design/tokens.css`, `components.css`, `src/room/room.css`), `connect()`, mounts `App` or `OutApp` under an `ErrorBoundary`. `App` is `src/App.tsx`.

**Desktop app:**
- Location: `desktop/main.ts` (compiled to `out/desktop/main.js`, `package.json` `main`).
- Triggers: launching the installed app or `npm run app:dev`.
- Responsibilities: runs the bridge in a `utilityProcess` (or attaches to an existing server on the port), opens the window, handles safeStorage requests, auto-update (`latest-mac.yml`), and "out" windows.

**Mods server:**
- Location: `server/http.ts` (`modsServer`), mods data in `OFFICE_DIR/mods/<id>/`.
- Triggers: `http://<id>.localhost:<port>/mods/<key>/<id>/<file>`, served on `PORT + 2` by default.

**Hooks server:**
- Location: `server/http.ts` (`hooksServer`).
- Triggers: `POST /hooks/<id>/<token>` from external services through a user-run tunnel.

## Architectural Constraints

- **Threading:** Single-threaded Node event loop for the bridge. Child processes (`claude`, Chrome, `osascript`, `git`) are separate OS processes; each `claude` child runs in its own process group so the whole tree can be killed (`server/process-tree.ts`).
- **Global state:** Module-level singletons are avoided in favour of objects created in `server/index.ts`. Exceptions: the `st` i18n accessor (`server/i18n/index.ts`, set by `setServerLanguage`) and the client Zustand store singletons (`src/state/sessions.ts`, `src/state/files.ts`).
- **Process limit:** `OFFICE_MAX_LIVE` caps concurrent `claude` processes.
- **Circular imports:** Not documented in the repo. `shared/` must not import from `server/` or `src/`.
- **Server runtime rules (from `CLAUDE.md`):** TypeScript runs directly under Node 22.18+. Imports carry the `.ts` extension, and `enum`, `namespace`, and parameter properties are forbidden, so the code stays type-stripping compatible.
- **Design boundary:** Components in `src/command/` carry no inline styles and no literal colors; colors live under `src/design/`. The room (`src/room/`) takes its colors from `room-palette.ts` and `people-palette.ts` and does not follow the light/dark theme.
- **Network boundary:** Bridge listens on `127.0.0.1` only. Phone access is opt-in through Tailscale Serve (`server/tailscale.ts`) and keeps the cookie requirement.
- **Permission modes:** chosen per session among `auto` (default), `acceptEdits`, `manual`, `plan`. `bypassPermissions` and `dontAsk` are never offered (`CLAUDE.md`).
- **Tools flag:** the bridge never passes `--tools` to `claude`.

## Anti-Patterns

### Editing the room palette through theme tokens

**What happens:** Room colors are sometimes set in `src/design/tokens.css` or inline in room components.
**Why it's wrong:** The room is deliberately excluded from the light/dark theme and reads `--room-*` variables set by `RoomView`; token edits do not reach it, and literal colors outside `src/design/` break the project rule.
**Do this instead:** Change `src/design/room-palette.ts` or `src/design/people-palette.ts`, then let `src/room/room.css` and `RoomView` consume them (see `docs/ARCHITECTURE.md` "Changer le design").

### Making new settings or look fields mandatory

**What happens:** A new field in `Preferences`, `SessionInfo`, or a look is added without a default.
**Why it's wrong:** Saved `settings.json`, `crew.json`, and `sessions.json` written by an older version would fail validation and reset the user's data.
**Do this instead:** Add the field as optional with a default, and register later-added look traits in `LATER_TRAITS` in `shared/look.ts`.

### Sending client paths without realpath

**What happens:** A path from a WebSocket message is used directly with `fs`.
**Why it's wrong:** Symlinks or `..` can reach outside the allowed roots.
**Do this instead:** Route every client-supplied path through `server/paths.ts` (`resolveInside`, `resolveAllowedDirectory`), which applies realpath.

## Error Handling

**Strategy:** Errors become session state or user-visible toasts; the process never dies on a single failed operation.

**Patterns:**
- A session process error sets state `error` and the error turn stays in the "À toi" queue until seen (`src/state/queue.ts`).
- Message validation failures are dropped with a bounded log entry (`server/messages.ts`).
- Write errors in `server/session-log.ts` reopen the file and retry.
- Process-level `unhandledRejection` and `uncaughtException` are logged in `server/index.ts`.
- Client WebSocket failures are shown as "Serveur arrêté" or "pas encore autorisé", as described in `docs/ARCHITECTURE.md`.

## Cross-Cutting Concerns

**Logging:** Server writes through a `log` function passed from `server/index.ts` into the HTTP layer and sessions; per-session history is JSONL (`logs/<id>.jsonl`), not a general log file. Client uses toasts (`src/state/sessions.ts` `toast`).

**Validation:** Client-to-server messages are validated by `server/messages.ts` against `shared/protocol.ts`. Settings are validated by `parsePreferences` in `server/settings.ts`.

**Authentication:** A 400-day session cookie (HttpOnly, SameSite=Strict) whose value is the persistent secret in `OFFICE_DIR/secret`. The WebSocket requires Host, Origin, and cookie (`server/security.ts`). Session-scoped tokens for the browser and MCP are HMACs of the secret (`server/security.ts`, `sessionMcpKey` in `server/mcp.ts`). Claude Code's own auth is delegated to `claude auth` (`server/claude-process.ts`).

**Internationalization:** Server strings in `server/i18n/fr.ts` (reference) and `en.ts`, selected by `Preferences.language`. Client strings in `src/i18n/` (27 files, `fr` and `en`). The client remounts on language change (`src/main.tsx` keys the root by `language`).

---

*Architecture analysis: 2026-12-03*
