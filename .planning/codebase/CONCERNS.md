---
last_mapped_commit: e6b9551d3a9588ea1a4244dce7579d04b62f829d
last_mapped_at: 2026-12-03
---
# Codebase Concerns

**Analysis Date:** 2026-12-03

<!-- refreshed: 2026-12-03 -->

Scope note: this audit sampled the largest modules, the security-sensitive paths (`server/security.ts`, `server/http.ts`, `server/claude-process.ts`, `server/browser.ts`, `server/secrets.ts`, `server/telegram.ts`, `desktop/main.ts`), the rendering paths (`src/command/Prose.tsx`, `src/command/DiffBlock.tsx`, `src/lib/markdown.ts`), and the test layout. It did not run the test suite, the build, or the linter (read-only analysis). Items marked "unverified" were inferred from code shape and need a check before they become work items.

## Tech Debt

**Oversized modules that concentrate most of the server logic:**
- Issue: a handful of files hold most of the behaviour and are hard to change without side effects.
- Files: `server/sessions.ts` (~1438 lines), `server/session.ts` (~1355 lines), `src/state/sessions.ts` (~1161 lines), `server/browser.ts` (~1072 lines), `server/index.ts` (~977 lines), `shared/protocol.ts` (~927 lines), `server/normalizer.ts` (~667 lines), `server/messengers.ts` (~640 lines).
- Impact: changes to session lifecycle (queueing, pause on usage limit, relaunch, browser switch, remote control) touch several of these files at once. Review cost is high and regressions are likely in the interactions between them.
- Fix approach: split by concern before adding features there. Candidates: move the usage-limit pause and relaunch logic out of `server/session.ts` into its own module (the logic is already described as a pure state machine in `server/session-state.ts`); split `server/browser.ts` into the CDP filter (`Target`/`Browser` domain rules), the screencast/view server, and lifecycle; split `shared/protocol.ts` into client and server message modules.

**Duplicated documentation of the same behaviour in several languages and places:**
- Issue: `docs/ARCHITECTURE.md` (~355 lines, French), `docs/guide/*.md` and `docs/guide/*.fr.md`, `README.md`, `README.fr.md`, and `CHANGELOG.md` all describe the same features. The i18n strings live in three places: `server/i18n/{en,fr,index}.ts`, `shared/i18n.ts`, and `src/i18n/`.
- Files: `docs/ARCHITECTURE.md`, `docs/guide/`, `server/i18n/`, `shared/i18n.ts`, `src/i18n/`.
- Impact: drift between languages and between code and docs. `docs/ARCHITECTURE.md` is the only place that documents the Claude Code CLI behaviour the server depends on (see Fragile Areas), and its table cells are very long, which makes single-entry edits error-prone.
- Fix approach: keep behavioural facts in `ARCHITECTURE.md` in one language and link the other; add a test that checks key parity between the `fr` and `en` string tables; decide whether `shared/i18n.ts` is redundant with `src/i18n/`.

**Manual multi-file release process:**
- Issue: a minor release requires coordinated edits to `package.json` `version`, `CHANGELOG.md`, `RELEASES` in `src/state/whats-new.ts`, `showcase.whatsNew.releases` in `src/i18n/fr` and `en`, and `LOOKS` in `src/command/WhatsNewDialog.tsx`, then manual `npm run app:publish` and `gh release edit`. The only guard is that `npm test` fails when the What's New entries are missing (per `CLAUDE.md`).
- Files: `CLAUDE.md` (section "L'app Mac"), `src/state/whats-new.ts`, `src/command/WhatsNewDialog.tsx`, `package.json`.
- Impact: a release can be partially done (changelog written, publish step skipped, draft left unpublished). Auto-update reads `latest-mac.yml` only from published releases.
- Fix approach: a single release script that checks all five locations and fails fast; a CI check that `version` in `package.json` has a matching `CHANGELOG.md` heading.

**Generated runtime code embedded as strings:**
- Issue: `os-secret` (`server/secrets.ts`, written to `OFFICE_DIR/bin`) and `playwright-filter.mjs` (`server/playwright-filter.ts`) are shell and Node scripts produced at runtime, because "the app's code is not in any file node can read". They are generated from TypeScript string templates, so their logic is not type-checked or linted, and their tests are indirect.
- Files: `server/secrets.ts` (around line 484, `mktemp -t os-secret.XXXXXX`), `server/playwright-filter.ts`.
- Impact: a bug in a generated script only shows up at run time, in a child process, on the user's machine. It also runs on Windows CI, where a bash script can behave differently.
- Fix approach: ship these as real files under `scripts/` or `server/bin/` and copy them at build time, so they get linted and tested directly.

**Dependencies on very new major versions:**
- Issue: `package.json` pins `typescript` `^7.0.2`, `vite` `^8.3.4`, `electron` `44.5.1`, `@types/node` `^26.6.5`, `react` `^19.3.0`, `@biomejs/biome` `2.5.15`. The server runs TypeScript directly on Node's native type stripping (Node 22.18+, `engines` in `package.json`).
- Files: `package.json`, `package-lock.json`, `scripts/check-node.mjs`.
- Impact: upgrades of Node, TypeScript 7, or Vite 8 may change type-stripping rules (for example `enum`, `namespace`, parameter properties, which `CLAUDE.md` forbids) and break `npm start` without a compile error.
- Fix approach: keep the lockfile authoritative in CI (`npm ci` is already used); add a CI job that runs `node --test` on the minimum supported Node version (22.18) as well as the CI version (24); document the forbidden TypeScript constructs in a lint rule rather than only in `CLAUDE.md`.

## Known Bugs

Note: no confirmed reproducible bugs were found during this read-only pass. The items below are behaviours documented as fragile or unverified.

**Usage-limit auto-resume depends on an unverified CLI behaviour:**
- Symptoms: the `autoContinueAtUsageLimit` setting in Claude Code is shown in Settings but, according to `docs/ARCHITECTURE.md`, "n'a pas repris les tours en `-p` observés le 10/11". The server pauses sessions on the `resetsAt` value of a `rate_limit_event`, and falls back to 5 hours or a 15-minute retry when the value is missing or already past.
- Files: `server/session.ts`, `server/sessions.ts` (`SessionManager` single timer, `LIMIT_RESUME_DELAY_MS`), `server/normalizer.ts` (`onLimitHit`), `docs/ARCHITECTURE.md`.
- Trigger: a rate-limit response whose `rejected` event has no `resetsAt`, or a `resetsAt` in the past.
- Workaround: "Reprendre maintenant" (`resumeNow`) in the UI.

**Two prompt-suggestion paths may leave a stale suggestion visible:**
- Symptoms: a suggestion is kept in memory (`SessionInfo.suggestion`) until a message is sent. The ARCHITECTURE doc says a suggestion arriving while the session works, queues, or compacts is ignored, but a suggestion that arrived before the session went to `work` and is not cleared on a `/clear` is not described.
- Files: `server/normalizer.ts` (the `!` filter), `server/session.ts`.
- Trigger: `/clear` or a relaunch after a browser switch while a suggestion is pending. Unverified.

**Permission default is described differently in two documents:**
- Symptoms: `CLAUDE.md` says the permission mode is "celui des réglages" by default. `docs/ARCHITECTURE.md` says new sessions default to `auto` and legacy sessions to `manual`.
- Files: `CLAUDE.md`, `docs/ARCHITECTURE.md`, `server/claude-process.ts`, `server/sessions.ts`.
- Impact: a contributor who trusts one doc will change the wrong default. Verify which one the code implements before editing either.

## Security Considerations

**Session secret travels in a URL during pairing:**
- Risk: `/pair?secret=…` puts the long-lived secret (the same value for every launch, valid through a 400-day cookie) in the URL. URLs end up in browser history, shell history, screenshots, and any logs that record request lines.
- Files: `server/http.ts` (`/pair` handler), `server/security.ts` (`sessionCookie`, `COOKIE_MAX_AGE_S`, `readOrCreateSecret`), `docs/ARCHITECTURE.md` (section "Retrouver ses sessions").
- Current mitigation: the cookie is `HttpOnly; SameSite=Strict`, the Host and Origin are checked on upgrades, the secret is 0600 in `OFFICE_DIR`, and comparisons are constant-time (`secretsMatch`).
- Recommendations: exchange the URL secret for the cookie once and then redirect to a URL without the query string; consider rotating the secret on demand from Settings; make the pairing link single-use with a short expiry. `Secure` is not set on the cookie because the local server is plain HTTP on 127.0.0.1, which is acceptable for loopback only; the phone path goes through `tailscale serve` over https.

**Unauthenticated local Chrome DevTools port:**
- Risk: each session's Chrome (`server/browser.ts`), and the shared Chrome (`server/shared-browser.ts`), expose a CDP port on loopback with no authentication. Any local process can attach, read cookies from the profile, and drive logged-in accounts, including the shared Google account. The shared profile holds the user's Google sign-in.
- Files: `server/browser.ts`, `server/shared-browser.ts`, `server/browser-recovery.ts`, `server/playwright-filter.ts`.
- Current mitigation: `OFFICE_DIR/browsers` profiles, per-session HMAC keys in the CDP URL (`/browser/<session>/cdp/<key>`), a method filter that refuses cookie reads and writes on guarded Google sites, and the documented statement that this port is open "comme tout Chrome lancé pour Playwright".
- Recommendations: confirm that the raw Chrome `--remote-debugging-port` is bound to 127.0.0.1 and not reachable through the proxy; add a per-launch random token that Chrome itself requires (Chrome does not provide one natively, so the proxy must be the only path); keep the proxy as the only documented entry point.

**CDP filtering is a deny-list:**
- Risk: `server/shared-browser.ts` and `server/browser.ts` block specific CDP methods (`Storage.getCookies`, `Network.getAllCookies`, `Browser.setDownloadBehavior`, `Target.*` rules, and so on). A method that is not listed is allowed. New CDP methods in future Chrome versions will pass through silently.
- Files: `server/shared-browser.ts`, `server/browser.ts`, `docs/ARCHITECTURE.md` (the shared-browser paragraph).
- Current mitigation: explicit refusals for cookie read/write, contexts, permissions, `Browser.close`, `Page.crash`, and `chrome://` / `file://` pages.
- Recommendations: invert to an allow-list for the domains Playwright needs, with the deny-list kept as a second check; add a test that fails when the CDP domain list changes after a Chrome upgrade.

**Secret masking is string replacement:**
- Risk: `server/playwright-filter.ts` replaces secret values with `<secret>NAME</secret>` in server replies and in files the server writes. Short values are hard to mask reliably (the ARCHITECTURE doc only masks multi-line values line by line when each line is 8 characters or more). Values typed into a page are present in Playwright snapshots before the filter sees them, and a screenshot shows them.
- Files: `server/playwright-filter.ts`, `server/secrets.ts`, `shared/secrets.ts`.
- Current mitigation: the filter, `os-secret run` masking in `OPEN_SPACE_SECRETS`, and keys never written to the session log.
- Recommendations: refuse to store or mask secrets shorter than a minimum length, with an explicit error to the user; test masking against a snapshot fixture that contains typed passwords.

**Credential storage differs by platform:**
- Risk: on Windows (DPAPI) and Linux, any program running as the user can decrypt `keys-vault.json`. On Linux without a real keyring (`basic_text` / `unknown`), there is no vault and keys stay in memory only. The UI label in Settings > Clés says this, but the Linux case is easy to miss.
- Files: `server/vault.ts`, `server/key-file.ts`, `docs/ARCHITECTURE.md`.
- Current mitigation: `safeStorage` encryption on macOS, a UI label, and in-memory fallback.
- Recommendations: keep the label; add a startup warning on Linux when the storage backend is `basic_text`.

**Telegram bot token in request URLs:**
- Risk: the Bot API places the token in the request path (`${API}/bot${token}/${method}` in `server/telegram.ts`, lines 53, 77, 94). If a thrown error or debug log prints the URL, the token leaks. Unverified: this pass did not confirm that `answer()` and the error path strip the URL.
- Files: `server/telegram.ts`, `server/messengers.ts`.
- Recommendations: check that no error message or log includes the request URL; redact the token in any error that is stored in `sessions.json` or sent to the page.

**Outbound network surface:**
- Risk: `CLAUDE.md` says the server makes no outbound network call except `api.telegram.org`. The code agrees for `server/`, and the other `fetch` calls go to loopback (`server/browser.ts` `/json/version`, `desktop/main.ts` `/` health check). The Claude Code CLI itself makes network calls (`claude update`, `claude auth login`), which the server launches on user request.
- Files: `server/telegram.ts`, `server/browser.ts`, `desktop/main.ts`, `server/claude-process.ts` (`runUpdate`, `runAuth`).
- Current mitigation: no network call without an explicit user action.
- Recommendations: keep this rule enforced by a test or lint rule that flags `fetch(` and `http.request(` outside an allow-list of files.

**Phone access widens the attack surface:**
- Risk: `server/tailscale.ts` exposes the server through `tailscale serve` to the phone under `https://<name>` and `:8443` for mods. Host and Origin allow-lists are extended at runtime (`allowPhone` in `server/security.ts`).
- Files: `server/tailscale.ts`, `server/security.ts` (`allowPhone`, `forgetPhone`, `phoneModsHost`), `server/mods.ts`.
- Current mitigation: the cookie is still required, and the phone's Origin is an exact match.
- Recommendations: test that `forgetPhone` removes the origin from every route that uses it, and that the mods port does not serve the main application routes.

**Rendered HTML relies on escaping discipline:**
- Risk: two places use `dangerouslySetInnerHTML`: `src/command/Prose.tsx` (Markdown from Claude) and `src/command/DiffBlock.tsx` (highlighted diff lines). Safety depends on `src/lib/markdown.ts` escaping raw HTML and on `src/lib/highlight.ts` escaping code text. A future renderer change could break this silently.
- Files: `src/command/Prose.tsx`, `src/command/DiffBlock.tsx`, `src/lib/markdown.ts`, `src/lib/highlight.ts`.
- Current mitigation: `escapeHtml` on raw HTML tokens; links limited to http(s) and mailto by the custom renderer; `biome-ignore` comments document the decision.
- Recommendations: add unit tests in `src/lib/` that feed `<img src=x onerror=…>`, `javascript:` links, and `</code>` injections through `mdToHtml` and `highlighted` and assert the output has no live markup.

## Performance Bottlenecks

**Process and browser fan-out per session:**
- Problem: each session can start a `claude` process, its own headless Chrome, and four tester Chromes (`browser-tester-1` to `-4`), plus the shared Chrome. Screencast JPEG streaming runs while a page is watched.
- Files: `server/browser.ts`, `server/shared-browser.ts`, `server/claude-process.ts`, `server/sessions.ts`.
- Cause: the design gives each agent its own browser lane. Idle timeouts (10 minutes without a viewer or a Playwright client) bound this, but nothing caps the total number of concurrent Chromes.
- Improvement path: add a global cap on concurrent Chrome processes with a clear message when it is reached; measure memory per Chrome on the three platforms before raising the defaults.

**Full transcript scan for usage:**
- Problem: `server/usage.ts` reads `~/.claude/projects/**/*.jsonl` incrementally, with a first full read at startup in the background. Heavy users have large transcript folders.
- Files: `server/usage.ts`, `shared/usage.ts`, `server/search.ts` (in-memory search across all sessions).
- Cause: no index; the cache is per file offset (`usage-cache.json`). The 90-day report is computed from the cache each time.
- Improvement path: measure the cold start with a large synthetic transcript set; move the scan to a worker thread if it blocks the event loop; add an index for search when the in-memory set grows.

**Room rendering on the main thread:**
- Problem: the pixel-art room is redrawn about 15 times per second (`src/room/`, `src/room/draw.ts` ~977 lines, `src/room/pixel-furniture.ts` ~841 lines). `CLAUDE.md` requires pausing when the tab is hidden, which the room honours.
- Files: `src/room/draw.ts`, `src/room/pixel-furniture.ts`, `src/room/chibi.ts`, `src/room/themes/*.ts`.
- Cause: full redraw per frame, no dirty-rect tracking. Unverified on low-end hardware.
- Improvement path: profile with a 20-session room; cache static furniture to an offscreen canvas.

## Fragile Areas

**Claude Code CLI coupling:**
- Files: `server/claude-process.ts` (`buildClaudeArgs`), `server/normalizer.ts`, `server/inspect.ts`, `server/claude-settings.ts`, `server/changes.ts`, `server/usage.ts`, `server/session.ts`.
- Why fragile: the server depends on undocumented or internal behaviour of the `claude` CLI, verified against specific versions (2.1.301 through 2.1.325, per `docs/ARCHITECTURE.md`). Examples: `--permission-prompt-tool stdio` (not in `claude --help`), `CLAUDE_CODE_ATTACHMENTS_BY_PATH`, `apply_flag_settings`, `set_model`, the `@internal` `set_prompt_suggestions_paused` request, the `tool_use_result` shapes, and the `~/.claude/projects` transcript layout. Any CLI update can change one of these.
- Safe modification: change one behaviour at a time, and always regenerate the affected fixture in `server/fixtures/*.jsonl` from a real `claude -p` run (the rule in `CLAUDE.md`).
- Test coverage: the normalizer and session state are tested against fixtures, but there is no automated check that the fixtures still match the installed CLI version. Regeneration is manual.

**Pure state machine split across files:**
- Files: `server/session-state.ts`, `server/session.ts`, `src/state/queue.ts`, `src/state/sessions.ts`.
- Why fragile: the server state machine (`starting`, `work`, `perm`, `wait`, `done`, `closed`, `error`) and the client "À toi" queue are defined separately. The client decides what needs attention from the same events. A new state or event must be added in both places.
- Safe modification: add the new state to `server/session-state.ts` first, extend the test in `server/session-state.test.ts`, then update `src/state/queue.ts` with its own test.
- Test coverage: `server/session.test.ts` does not exist; the session class's relaunch, browser switch, and limit-resume paths are covered only indirectly.

**Concurrency around the session file and queued messages:**
- Files: `server/sessions.ts` (`sessions.json` atomic write), `server/session-log.ts`, `server/session.ts` (queued messages, `sendNow`, interrupt).
- Why fragile: queued messages, `sendNow`, a relaunch on browser switch, and a limit resume can all act on the same session in quick succession. The `wait` state hides a background output that moves it to `work`. Ordering relies on sequence numbers, not locks.
- Safe modification: when adding a path that starts a process, go through the single relaunch helper in `server/session.ts`; do not write `sessions.json` directly.
- Test coverage: no race-condition tests for these orderings.

**Shared browser profile is a long-lived account store:**
- Files: `server/shared-browser.ts`, `server/browser.ts`, `OFFICE_DIR/browsers/_shared`.
- Why fragile: the profile is never deleted and is not shared between machines, and its cookie cleanup rules (per-owner sites, cleanup on owner exit, `open-space-sites.json`) are intricate. A small change to the owner-exit path can leave cookies behind or clear a Google sign-in.
- Safe modification: any change to cleanup must be tested against the owner-exit sequence (tester finished, session idle, session forgotten).
- Test coverage: `server/shared-browser.test.ts` exists but the cleanup on owner exit depends on live Chrome; it is not covered end to end.

**Electron main process and the local server:**
- Files: `desktop/main.ts`, `server/index.ts`, `server/app-port.ts`, `desktop/badge.ts`.
- Why fragile: the app either starts its own server in a `utilityProcess` or attaches to one already running on the port. Shutdown behaviour differs in the two cases (the app does not stop an attached server). `desktop/main.ts` has no test file.
- Safe modification: test both attach and own-server modes on a temporary `OFFICE_DIR` and `--user-data-dir`, as `CLAUDE.md` describes.
- Test coverage: `server/desktop.test.ts` covers `server/desktop.ts`, not `desktop/main.ts`.

## Scaling Limits

**Single local process, single user:**
- Current capacity: one `server/index.ts` process bound to 127.0.0.1 (default 4848), state in memory plus JSON files in `OFFICE_DIR`.
- Limit: `sessions.json` is rewritten as a whole on change; the in-memory search and usage scans grow with transcript volume; no multi-user model.
- Scaling path: keep the single-user design, but move persistence of session metadata to an append-only log if `sessions.json` writes become visible in latency; cap transcript scanning per launch.

## Dependencies at Risk

**Electron and Electron Builder:**
- Risk: `electron` pinned at `44.5.1` and `electron-builder` `26.15.3`; `electron-updater` `6.8.9` drives auto-update from GitHub releases.
- Impact: a broken Electron release blocks the Mac and Windows installers; `safeStorage` behaviour changes would affect the vault (`server/vault.ts`).
- Migration plan: keep the exact pins in `package.json` for Electron; test `safeStorage` on each upgrade on macOS and Windows before publishing.

**Playwright MCP through `npx`:**
- Risk: when the user has no Playwright server, the server runs `npx @playwright/mcp` (`server/browser.ts`), which fetches the latest package at run time unless it is cached.
- Impact: a different Playwright version can change the CDP calls the filter depends on.
- Migration plan: pin the version used in the fallback command, and add a test that the filter still handles its request shapes.

## Missing Critical Features

**No dependency audit in CI:**
- Problem: `.github/workflows/ci.yml` runs `npm run check`, `npm run lint`, `npm test`, and `npm run build`, but no `npm audit`, no secret scanning, and no static security analysis.
- Blocks: detecting a vulnerable transitive dependency before a release.

**Lint covers rules only, not formatting:**
- Problem: `package.json` runs `biome lint`. There is no `biome format --check` in CI, so style drift is possible.
- Blocks: consistent formatting across the French and English documentation and code.

## Test Coverage Gaps

**Server modules with no test file:**
- What's not tested: `server/session.ts` (the session class: relaunch, browser switch, limit resume), `server/telegram.ts` (external API, token handling), `server/index.ts` (wiring, shutdown), `server/trash.ts`, `server/music.ts`, `server/windows.ts`, `server/json.ts`, `server/process-tree.ts`, `server/sounds.ts`, `server/names.ts`, `server/agent-roles.ts`, `server/automata-watch.ts`, `server/messenger-agent.ts`, `server/conversation-tags.ts`, `server/app-port.ts`, `server/claude-desktop.ts`.
- Files: the modules above under `server/`.
- Risk: `server/session.ts` is the most-changed core module and is covered only through `server/session-state.ts`; `server/telegram.ts` is the only outbound network path.
- Priority: High for `server/session.ts` and `server/telegram.ts`; Medium for the rest.

**Shared modules with no test file:**
- What's not tested: `shared/protocol.ts` (the client/server message contract, ~927 lines), `shared/secrets.ts` (key scopes and TTL), `shared/look.ts` (the validation of looks that `CLAUDE.md` says must stay backward compatible through `LATER_TRAITS`), `shared/triggers.ts`, `shared/journal.ts`, `shared/room-layout.ts`, `shared/room-themes.ts`, `shared/automata.ts`, `shared/terminal.ts`.
- Files: the modules above under `shared/`.
- Risk: a protocol change breaks the client silently; a `look.ts` change can invalidate saved looks, which `CLAUDE.md` forbids.
- Priority: High for `shared/protocol.ts` and `shared/look.ts`; Medium for the others.

**Desktop shell:**
- What's not tested: `desktop/main.ts` (window setup, attach-or-own server, quit behaviour), `desktop/badge.ts`, `desktop/preload.cjs`.
- Files: `desktop/main.ts`, `desktop/badge.ts`, `desktop/preload.cjs`.
- Risk: a regression in the quit path can stop a server the user did not start, or leave one running.
- Priority: Medium.

**Markdown and HTML rendering safety:**
- What's not tested: the escaping guarantees in `src/lib/markdown.ts` and `src/lib/highlight.ts` have no adversarial test cases.
- Files: `src/lib/markdown.ts`, `src/lib/highlight.ts`, `src/command/Prose.tsx`, `src/command/DiffBlock.tsx`.
- Risk: a raw-HTML or `javascript:` link regression would be an XSS in the page that controls the sessions.
- Priority: High.

**Fixture freshness:**
- What's not tested: nothing verifies that `server/fixtures/*.jsonl` still matches the installed `claude` CLI. The `inspect.json` fixture is also hand-maintained.
- Files: `server/fixtures/`.
- Risk: a silent format change in Claude Code passes the tests and breaks the live app.
- Priority: Medium. A script that runs the CLI in a temp folder and diffs the event types would close this, but it needs a valid Claude login and is not run in CI.

---

*Concerns audit: 2026-12-03*
