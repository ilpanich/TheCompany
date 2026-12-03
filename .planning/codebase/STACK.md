---
last_mapped_commit: e6b9551d3a9588ea1a4244dce7579d04b62f829d
last_mapped_at: 2026-12-03
---
# Technology Stack

**Analysis Date:** 2026-12-03

## Languages

**Primary:**
- TypeScript (ES2022+ target in client, ESNext/NodeNext in server) - all application code: `server/`, `shared/`, `src/`, `desktop/`, `scripts/`
- TSX - React UI in `src/` (e.g. `src/App.tsx`, `src/command/*.tsx`, `src/room/*.tsx`)

**Secondary:**
- JavaScript (ES modules / CJS) - Electron preload `desktop/preload.cjs`, the generated kit `public/mod-kit/kit.js`, `scripts/*.mjs`
- Python - helper scripts only: `scripts/app-icon.py`, `scripts/macos-app.py`
- AppleScript - `scripts/open-in-arc.applescript`; runtime AppleScript driven via `osascript` from `server/music.ts`
- CSS - `public/mod-kit/kit.css`, design tokens under `src/design/`

## Runtime

**Environment:**
- Node.js `>=22.18` (declared in `package.json` `engines`; enforced at start by `scripts/check-node.mjs`, which rejects anything below 22.18)
- Node runs the server TypeScript directly via type stripping: `node server/index.ts` (no transpile step, so the server sources must avoid `enum`, `namespace`, and parameter properties; see `CLAUDE.md`)
- CI uses Node 24 (`.github/workflows/ci.yml`); Electron build targets `node24` (`vite.desktop.config.ts`)
- Electron 44.5.1 (dev dependency) for the macOS/Windows desktop app; main process at `desktop/main.ts`, runs the server in a `utilityProcess`

**Package Manager:**
- npm (lockfile `package-lock.json` present, ~425 resolved entries)
- Install in CI: `npm ci --ignore-scripts` (`.github/workflows/ci.yml`)

## Frameworks

**Core (UI):**
- React `^19.3.0` and React DOM `^19.3.0` - UI in `src/` (entry `src/main.tsx`, root `src/App.tsx`)
- Zustand `^5.0.15` - client state stores (`src/state/*.ts`)
- `@codemirror/*` 6.x (`view`, `state`, `commands`, `language`, `language-data`, `search`, `autocomplete`) plus `@lezer/highlight` - code editor in `src/command/CodeEditor.tsx`
- `marked` `^18.1.1` - Markdown rendering
- `lucide-react` `1.50.0` (pinned) - icons; all icons go through `src/command/Icons.tsx`

**Core (server):**
- No web framework. Plain `node:http` server in `server/http.ts`, WebSocket via `ws` `^8.22.0` (`server/` WebSocket endpoint `/ws`)
- Custom JSON-RPC Streamable HTTP for the MCP server in `server/mcp.ts`

**Core (desktop):**
- Electron 44.5.1 (`desktop/main.ts`, `desktop/badge.ts`, `desktop/preload.cjs`)
- `electron-updater` 6.8.9 (dev dependency) - auto-update from GitHub releases

**Testing:**
- Node built-in test runner `node:test` with `node:assert/strict` - no test dependency. Test files: `server/**/*.test.ts`, `shared/**/*.test.ts`, `src/**/*.test.ts`
- Run via `npm test` (`node --test` glob)

**Build/Dev:**
- Vite `^8.3.4` - client bundle (`vite.config.ts`, output `dist/`, dev server port 5174 with proxy to the bridge on `PORT`, default 4848)
- `@vitejs/plugin-react` `^6.1.2` - React transform
- Vite SSR build for server and desktop (`vite.desktop.config.ts`, output `out/`, `ssr.noExternal`, `external: ['electron']`)
- electron-builder 26.15.3 (dev dependency) - packaging (`electron-builder.yml`): macOS dmg/zip (arm64, x64, hardened runtime), Windows NSIS x64 installer; publishes to GitHub (`Fantomiald/open-space`)
- TypeScript `^7.0.2` (resolved 7.0.2) - type checking only (`noEmit`); three projects: `tsconfig.json` (client, `src` + `shared`), `server/tsconfig.json` (NodeNext, `erasableSyntaxOnly`), `desktop/tsconfig.json`
- Biome `2.5.15` - linting only (`biome.jsonc`, script `npm run lint` runs `biome lint`); no formatter script
- `@types/node` `^26.6.5`, `@types/react` / `@types/react-dom` `^19.3.0`, `@types/ws` `^8.18.2`

## Key Dependencies

**Critical (runtime, shipped):**
- `react` / `react-dom` `^19.3.0` - entire UI
- `ws` `^8.22.0` - WebSocket bridge between server and browser pages (`server/` and `src/net/`)
- `zustand` `^5.0.15` - client state
- `@fontsource-variable/plus-jakarta-sans` `^5.3.0`, `@fontsource/fredoka` `^5.3.0`, `@fontsource/kalam` `^5.3.0`, `@fontsource/pixelify-sans` `^5.3.0` - bundled fonts (no CDN)
- `lucide-react` `1.50.0` - icons
- `marked` `^18.1.1` - Markdown

**Critical (dev / packaging):**
- `electron` `44.5.1` - desktop shell and `safeStorage` for the keys vault (`server/vault.ts` talks to the main process through `appPort`)
- `electron-updater` `6.8.9` - in-app update channel
- `electron-builder` `26.15.3` - signing/notarization/publish pipeline

**Infrastructure / external binaries (not npm packages, used at runtime):**
- `claude` (Claude Code CLI) - the core runtime dependency; spawned per session by `server/claude-process.ts` with `-p --input-format stream-json --output-format stream-json`. Discovered on PATH (`scripts/check-node.mjs` checks `claude --version`)
- Google Chrome / Chromium - headless browsers spawned with CDP by `server/browser.ts` and `server/shared-browser.ts` (`OFFICE_CHROME` overrides the binary)
- `@playwright/mcp` - fetched through `npx` when the user has no Playwright MCP server (`server/browser.ts`)
- `git` - worktrees and status (`server/worktrees.ts`, `server/pending-git.ts`, `server/changes.ts`)
- `osascript`, `sips`, `pgrep`, `open` - macOS-only helpers (`server/music.ts`, `server/desktop.ts`, `server/claude-process.ts`)

## Configuration

**Environment (server):**
- `PORT` - HTTP/WebSocket bridge port, default `4848` (also used by Vite dev proxy)
- `OFFICE_DIR` - data directory, default `~/.open-space` (must be outside `~/Documents`)
- `OFFICE_ROOTS` - allowed working-directory roots (`server/paths.ts`)
- `OFFICE_IDLE_MINUTES` - idle minutes before a `claude` process is released
- `OFFICE_HOOKS_PORT` - webhook listener port (default PORT + 1, bound to 127.0.0.1)
- `OFFICE_CHROME` - alternate Chrome binary
- `OFFICE_ENV_PASSTHROUGH` - extra env var names passed to `claude` (`ANTHROPIC_*` refused)
- `OPEN_SPACE_SECRETS`, `OPEN_SPACE_KNOWN_FOLDERS`, `PLAYWRIGHT_MCP_OUTPUT_DIR` - internal variables set by the server for child processes
- Child-process environment is a whitelist in `server/environment.ts` (PATH, HOME, USER, LANG, TERM, TMPDIR, XDG_*, SSH_AUTH_SOCK, CLAUDE_CONFIG_DIR, CLAUDE_CODE_OAUTH_TOKEN, proxy vars); no API keys are forwarded
- Env var names are read from code only; no `.env` loader is used. Secret values are never read into this document.

**Persistent configuration files (under `OFFICE_DIR`, mode 0600):**
- `secret`, `sessions.json`, `crew.json`, `usage-cache.json`, `triggers.json`, `mcp-key`, `messengers.json`, `logs/<id>.jsonl`, plus `trigger-keys.json` / `mods-env.json` when no keys vault is available
- Keys vault `keys-vault.json` lives in the Electron `userData` folder (`server/vault.ts`)

**Build/Type configuration:**
- `tsconfig.json` (client), `server/tsconfig.json`, `desktop/tsconfig.json`
- `vite.config.ts`, `vite.desktop.config.ts`
- `biome.jsonc`
- `electron-builder.yml` (includes Electron fuses: `runAsNode: false`, `onlyLoadAppFromAsar: true`, embedded ASAR integrity validation)
- `desktop/build/entitlements.mac.plist`, `desktop/build/entitlements.adhoc.plist`
- `.github/workflows/ci.yml` (matrix: ubuntu, macos, windows; runs check, lint, test, build)

## Platform Requirements

**Development:**
- Node.js 22.18+ (24 recommended, matches CI)
- Claude Code CLI installed and logged in (`claude`)
- For tests and checks: `npm run check`, `npm run lint`, `npm test`, `npm run build` must all pass
- macOS extras (optional features): `osascript` for Music/Spotify radio control, `sips` for album art, Notification permissions

**Production:**
- Desktop app distributed as:
  - macOS: DMG/ZIP, arm64 and x64, notarized via App Store Connect API key (`npm run app:publish`), or ad-hoc signed (`npm run app`)
  - Windows: NSIS one-click per-user installer, x64 (`npm run app:win`, `app:win:arm64`)
- Also runnable as a local Node server (`npm start`, `npm run serve`) opened in a browser at `http://127.0.0.1:4848`
- Server binds to `127.0.0.1` only

---

*Stack analysis: 2026-12-03*
