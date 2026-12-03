---
last_mapped_commit: e6b9551d3a9588ea1a4244dce7579d04b62f829d
last_mapped_at: 2026-12-03
---
# External Integrations

**Analysis Date:** 2026-12-03

Open Space is local-first. Per `CLAUDE.md` and `docs/ARCHITECTURE.md`, the server makes no outbound network calls except to `api.telegram.org`, and only once the user has added a Telegram bot. The integrations below are therefore mostly local processes and local protocols.

## APIs & External Services

**Anthropic / Claude Code (core dependency):**
- Claude Code CLI (`claude`) - one process per session, spawned by `server/claude-process.ts` with `-p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --permission-prompt-tool stdio` (args built by `buildClaudeArgs`)
  - SDK/Client: none (no `@anthropic-ai/sdk` dependency); the stream-json protocol is parsed by `server/normalizer.ts`
  - Auth: the user's Claude Code login. `CLAUDE_CODE_OAUTH_TOKEN` is forwarded if set; `ANTHROPIC_*` variables are refused by `server/environment.ts`. No Anthropic API key is stored by Open Space.
  - Account status and login/logout: `claude auth status --json`, `claude auth login`, `claude auth logout` (`readAccount`, `runAuth` in `server/claude-process.ts`)
  - Version check: `claude --version` every 10 min; `claude update` on user request (`readVersion`, `runUpdate`)
  - Control requests over stdin: `mcp_status`, `mcp_reconnect`, `mcp_toggle`, `mcp_authenticate`, `get_context_usage`, `get_usage`, `set_model`, `apply_flag_settings`, remote control (`remote_control` with `session_url` at claude.ai/code) (`server/inspect.ts`, `server/sessions.ts`)
  - Reads Claude Code's own files without writing them: `~/.claude/settings.json`, `~/.claude.json`, `~/.claude/output-styles`, `~/.claude/projects/**/*.jsonl` transcripts (`server/usage.ts`, `server/changes.ts`, `server/claude-settings.ts`), `.claude/agents/*.md` (`server/agent-roles.ts`)
- Claude in Chrome extension - optional, via `--chrome` flag when the account browser is set to "Mon Chrome" (`Preferences.accountsBrowser`) (`server/browser.ts`)
- Claude.ai - Remote Control session links (`https://claude.ai/code/...`) and artifact URLs; opened only in the user's browser, not fetched by the server

**Telegram Bot API (optional, the only outbound HTTP call from the server):**
- `https://api.telegram.org` - defined as `API` in `server/telegram.ts`
  - Used only when the user adds a bot in messengers settings; bots stored in `OFFICE_DIR/messengers.json` (mode 0600, tokens never sent to the page)
  - Transport: long polling via `getUpdates`; no public inbound address required
  - Pairing: 6-digit code sent to bot (`/start <code>` or `t.me/<bot>?start=<code>`)
  - Module files: `shared/messengers.ts`, `server/messengers.ts`, `server/telegram.ts`, `server/messenger-agent.ts`
  - Auth: bot token (user-supplied)

**Radio streams (client-side only, loaded by the browser, not by the server):**
- `src/command/Radio.tsx` plays three public MP3 webradio streams directly from the browser:
  - `https://stream.zeno.fm/0r0xa792kwzuv` (Lofi Hip Hop Radio)
  - `https://streams.ilovemusic.de/iloveradio17.mp3` (I Love Chillhop)
  - `https://stream.laut.fm/lofi` (laut.fm Lofi)

**Playwright MCP (per-session browser automation):**
- `@playwright/mcp` launched via `npx` when the user has no Playwright MCP server (`server/browser.ts`); user's own `~/.claude.json` Playwright server is preferred and replaced by Open Space's endpoint
- Wrapped by `server/playwright-filter.ts` (script `OFFICE_DIR/bin/playwright-filter.mjs`) which redacts secret values from responses and written snapshot files
- Connects to Open Space CDP endpoints `/browser/<session>/cdp/<key>` and `/browser/<session>/shared/<key>[/lane/<n>]`

**Chrome DevTools Protocol (local):**
- Headless Chrome per session (`server/browser.ts`, profile in `OFFICE_DIR/browsers/<session>`), one shared Chrome (`server/shared-browser.ts`, profile `OFFICE_DIR/browsers/_shared`)
- Open Space queries `http://127.0.0.1:<port>/json/version` on the Chrome debug port
- Screencast frames served as `multipart/x-mixed-replace` on `/browser/<session>/view`
- Chrome debug ports are local and unauthenticated, as with any Chrome launched for Playwright

**macOS system integrations (local, macOS only):**
- Music / Spotify remote control via AppleScript through `osascript`, arguments passed in `argv` (`server/music.ts`); an app that is not running is never launched to be queried
- Album art reduced with `sips` (`server/music.ts`)
- Terminal opened from the room via `desktop.ts`; Notifications via the native notification center (bell feature, `src/command/Notices.tsx`)
- Arc / Chrome opening helper: `scripts/open-in-arc.applescript`

**Electron platform services:**
- `safeStorage` (OS keychain: macOS Keychain, Windows DPAPI, Linux session keyring) used by `server/vault.ts` through the Electron main process via `appPort` messages `seal` / `open`
- `electron-updater` checks GitHub releases for updates (`latest-mac.yml` / `latest.yml` plus zip or NSIS installer)

## Data Storage

**Databases:**
- None. No SQL or NoSQL database. Persistence is JSON files and JSONL logs.

**Local files (all under `OFFICE_DIR`, default `~/.open-space`, mode 0600 unless noted):**
- `secret` - server secret used for the session cookie and HMAC keys (`server/security.ts`)
- `sessions.json` - session registry, written atomically (`server/sessions.ts`)
- `logs/<id>.jsonl` - per-session event log (`server/session-log.ts`)
- `crew.json` - team names and looks (`server/crew.ts`)
- `usage-cache.json` - cached usage from Claude transcripts (`server/usage.ts`)
- `triggers.json` - triggers, their tokens, last 100 runs (`server/triggers.ts`)
- `mcp-key` - external MCP access key, absent until enabled (`server/mcp.ts`)
- `messengers.json` - Telegram bots and tokens (`server/messengers.ts`)
- `trigger-keys.json`, `mods-env.json` - only when no keys vault (`server/key-file.ts`)
- `uploads/<hash>/<name>` - user-uploaded files (`server/uploads.ts`)
- `attachments/` - copies of files and artifacts sent by sessions (`SendUserFile`, `Artifact`)
- `browsers/<session>`, `browsers/_shared` - Chrome profiles
- `bin/` - generated `os-secret` and `playwright-filter.mjs` scripts
- `vault-keys.json` - names only of trigger and mod keys (`VaultOwners`)
- `open-space-sites.json` - visited sites for shared-browser cleanup

**Electron userData:**
- `keys-vault.json` - encrypted values via `safeStorage` (`server/vault.ts`). Outside `OFFICE_DIR`.

**User folders (read/write by sessions, within allowed roots):**
- Working directories chosen in onboarding/settings or set by `OFFICE_ROOTS` (`server/paths.ts`, realpath-checked)
- Notes folder `~/Journal` by default, configurable via `journalFolder` (`server/journal.ts`)
- Automata folder `Preferences.automataFolder` (empty by default, nothing read) (`server/automata.ts`)

**File Storage:**
- Local filesystem only. No cloud object storage.

**Caching:**
- None external. In-memory state plus `usage-cache.json`.

## Authentication & Identity

**Auth Provider:**
- Custom, local only.
  - Implementation: a persistent random secret (`OFFICE_DIR/secret`) exchanged for a 400-day session cookie through `/pair?secret=...` (`server/http.ts`, `server/security.ts`). Constant-time comparison. Host and Origin checks on every request.
  - WebSocket `/ws` authenticated by cookie only.
  - Per-session HMAC keys derived from the secret for `/browser/...`, `/secrets/...` endpoints (no cookie, refused when Origin is present).
  - Trigger webhooks `POST /hooks/<id>/<token>` use a 32-byte random token compared in constant time; webhook port bound to 127.0.0.1 and exposed only if the user runs a tunnel (cloudflared, ngrok).
  - External MCP access (for a local program such as a Telegram bot) uses `mcp-key`, disabled by default.

**Claude account:**
- Managed by Claude Code (`claude auth ...`); surfaced in Settings > About > Compte Claude (`server/claude-process.ts`).

**Google accounts (shared browser):**
- Users log in manually in the shared Chrome profile for Google services (Tag Manager, Analytics). Open Space never types or stores passwords; cookies for Google domains are protected from copying or clearing (`server/shared-browser.ts`).

## Monitoring & Observability

**Error Tracking:**
- None. No Sentry or similar.

**Logs:**
- Per-session JSONL event logs in `OFFICE_DIR/logs/` (`server/session-log.ts`)
- Server logs to stdout/stderr; `unhandledRejection` and `uncaughtException` handlers in `server/index.ts`
- Usage/cost reporting from Claude transcripts (`server/usage.ts`, rendered in the settings page)

## CI/CD & Deployment

**Hosting:**
- No hosted service. Runs on the user's machine (`127.0.0.1`).
- Distribution through GitHub Releases on `Fantomiald/open-space` (`electron-builder.yml`, `publish.provider: github`)

**CI Pipeline:**
- GitHub Actions, workflow `.github/workflows/ci.yml` (named "Vérification")
  - Triggers: every push and pull request
  - Matrix: `ubuntu-latest`, `macos-latest`, `windows-latest`; Node 24 via `actions/setup-node@v4`
  - Steps: `npm ci --ignore-scripts`, `npm run check`, `npm run lint`, `npm test`, `npm run build`
  - Windows only: builds NSIS installers (`npm run app:build` plus `electron-builder --win --x64 --arm64 --publish never`) and uploads `release/*.exe`, `release/*.blockmap`, `release/latest*.yml` as artifact `windows-installers`
- Release (manual, local): `npm run app:publish` with `GH_TOKEN` (from `gh auth token`) and App Store Connect API key variables `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` for signing and notarization; then `gh release edit vx.y.z --draft=false --latest`. Not in CI.

## Environment Configuration

**Required env vars:**
- None are strictly required. Defaults: `PORT=4848`, `OFFICE_DIR=~/.open-space`.
- Optional: `OFFICE_ROOTS`, `OFFICE_CHROME`, `OFFICE_HOOKS_PORT`, `OFFICE_IDLE_MINUTES`, `OFFICE_ENV_PASSTHROUGH`
- Release only: `GH_TOKEN`, `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`
- Test isolation: `PORT`, `OFFICE_DIR`, `--user-data-dir` (see `CLAUDE.md`)

**Secrets location:**
- Session/project/global keys entered by the user: `keys-vault.json` (encrypted with Electron `safeStorage`) in the app data folder, or in-memory when no vault is available (Linux `basic_text` / `unknown` keyring).
- Telegram bot tokens: `OFFICE_DIR/messengers.json` (0600).
- Local MCP key: `OFFICE_DIR/mcp-key` (0600).
- Apple signing credentials and GitHub token: supplied at release time through environment variables, not stored in the repository. No `.env` file is read by the code.

## Webhooks & Callbacks

**Incoming:**
- `POST /hooks/<triggerId>/<token>` on the webhook listener (`OFFICE_HOOKS_PORT`, default PORT + 1, 127.0.0.1). Body limited to 64 KB, rejected when it carries a browser `Origin`. Only unauthenticated route besides static files. Used by external services such as Jira through a user-run tunnel.
- `/pair?secret=...` - browser pairing link (GET) on the main bridge.
- `/ws` - WebSocket for the UI.
- `/attachments/<name>`, `/sounds/...`, `/upload` (200 MB max), `/browser/<session>/view`, `/browser/<session>/cdp/<key>`, `/secrets/<session>/<key>` - local endpoints.
- `/mcp` - Streamable HTTP JSON-RPC MCP server `open-space` (`server/mcp.ts`), used by Claude sessions themselves (via `--mcp-config`) and optionally by an external program when `mcp-key` is enabled.

**Outgoing:**
- Telegram Bot API at `https://api.telegram.org` (only when a bot is configured; long polling and message sends)
- Playwright/Chrome: browsers the user drives may make any outbound web request; this is the user's browsing, not the server's calls
- Claude Code itself reaches `api.anthropic.com` and claude.ai (Remote Control) through the `claude` subprocess, outside Open Space's own code
- Radio stream audio fetched by the browser client (see APIs section above)

---

*Integration audit: 2026-12-03*
