---
last_mapped_commit: e6b9551d3a9588ea1a4244dce7579d04b62f829d
last_mapped_at: 2026-12-03
---
# Codebase Structure

**Analysis Date:** 2026-12-03

## Directory Layout

```
TheCompany/                       # repo root (npm package "open-space" 1.37.6)
├── server/                       # Bridge: Node TS, runs .ts directly (141 files incl. tests, fixtures)
│   ├── fixtures/                 # Real claude -p stream-json transcripts (*.jsonl), inspect.json
│   └── i18n/                     # Server strings: fr.ts (reference), en.ts, index.ts
├── shared/                       # Types and pure helpers used by server AND client (45 files)
├── src/                          # Browser UI: React 19 + Vite (~380 TS/TSX files incl. tests)
│   ├── command/                  # Panels, dialogs, composer, feed, settings (98 files)
│   ├── room/                     # Pixel-art office canvas, sprites, themes/ (80 files)
│   │   └── themes/               # Per-theme room objects
│   ├── state/                    # Zustand stores and pure UI logic (57 files)
│   ├── design/                   # Tokens, palettes, themes, glass style, tooltip (20 files)
│   ├── i18n/                     # Client strings: fr, en (27 files)
│   ├── lib/                      # Browser helpers: preferences, chime, etc. (15 files)
│   ├── net/                      # WebSocket connection, BroadcastChannel for out windows (2 files)
│   ├── App.tsx                   # Root layout component
│   ├── main.tsx                  # Browser entry: fonts, CSS, connect(), mount
│   └── env.d.ts                  # Vite/global type declarations
├── desktop/                      # Electron main process (9 files)
│   ├── main.ts                   # App entry, utilityProcess bridge, windows, updater
│   ├── preload.cjs               # Preload bridge for renderer (putBack, keepOnTop)
│   ├── badge.ts                  # Dock/taskbar badge
│   └── build/                    # Icons, entitlements, installer script (packaging assets)
├── public/                       # Static assets served as-is
│   └── mod-kit/                  # Mod kit: kit.css, kit.js, gallery.html, starter.html, GUIDE.md, fonts/
├── scripts/                      # Node/Python helpers (dev runner, app build, icon generation)
├── docs/                         # Project docs (French and English)
│   ├── ARCHITECTURE.md           # Authoritative design doc (in French)
│   ├── guide/                    # User guides (*.md and *.fr.md pairs)
│   ├── superpowers/              # Dated plans and specs (specs/, plans/)
│   └── images/                   # Screenshots used by README
├── index.html                    # Vite HTML entry (mounts #root)
├── vite.config.ts                # Web build and dev proxy to bridge (port 5174 → 4848)
├── vite.desktop.config.ts        # Electron main/preload build into out/
├── electron-builder.yml          # Desktop packaging config
├── biome.jsonc                   # Lint rules (npm run lint)
├── package.json                  # Scripts, deps; "main": out/desktop/main.js
├── tsconfig.json                 # Client type-check config
├── server/tsconfig.json          # Server type-check config
├── desktop/tsconfig.json         # Desktop type-check config
├── CLAUDE.md                     # Project instructions for Claude Code
├── README.md, README.fr.md       # User-facing readme
└── CHANGELOG.md                  # Release notes (sections per version)
```

Generated and ignored (not in the tree above): `dist/` (web build, `vite build` default outDir), `out/` (desktop build, `app:build`), `node_modules/`.

## Directory Purposes

**`server/`:**
- Purpose: everything that runs in the bridge process.
- Contains: one feature per module, co-located `*.test.ts`, and `fixtures/` used by normalizer and inspect tests.
- Key files: `server/index.ts` (composition root, 977 lines), `server/sessions.ts` (SessionManager), `server/session.ts` (Session), `server/http.ts` (HTTP/WebSocket/mods/hooks servers), `server/normalizer.ts` (stream-json adapter), `server/claude-process.ts` (binary discovery, `buildClaudeArgs`), `server/security.ts`, `server/paths.ts`, `server/messages.ts`.

**`shared/`:**
- Purpose: code both runtimes import. Must stay free of Node-only and DOM-only APIs.
- Contains: `protocol.ts` (wire types), `look.ts` (crew looks and `LATER_TRAITS`), `claude-settings.ts`, `browser.ts` (`FORMATS`), `triggers.ts`, `cron.ts`, `mods.ts`, `usage.ts`, `activity.ts`, `festivals.ts`, `i18n.ts`, and their tests.
- Key files: `shared/protocol.ts`, `shared/look.ts`, `shared/pending.ts`.

**`src/command/`:**
- Purpose: the interface chrome: header, session list, feed, composer, detail panel, settings, crew, mods, dashboards, browser panel, files, branches, automata.
- Contains: React components (`*.tsx`) and a few non-component helpers (`boxes.ts`, `dock.ts`, `copyCode.ts`, `copyLinks.ts`).
- Key files: `src/command/Feed.tsx`, `src/command/Composer.tsx`, `src/command/Detail.tsx`, `src/command/SettingsDialog.tsx`, `src/command/CrewDialog.tsx`, `src/command/Launcher.tsx`, `src/command/Icons.tsx` (the only Lucide import point), `src/command/PermissionPrompt.tsx`, `src/command/OutApp.tsx`.
- Rules: no inline styles and no literal colors; use `className` and `data-*` only.

**`src/room/`:**
- Purpose: the pixel-art office. Logic is pure and tested; rendering draws to canvas.
- Contains: layout and simulation modules (`geometry.ts`, `floor.ts`, `paths.ts`, `seats.ts`, `cast.ts`, `scene.ts`, `bubbles.ts`, `pet.ts`, `visitors.ts`, `outfits.ts`), drawing (`draw.ts`, `pixel-art.ts`, `sprites.ts`, `sky.ts`, `lighting.ts`, `wardrobe.ts`), React wrappers (`RoomView.tsx`, `Sky.tsx`, `ArrangeHint.tsx`), festivals (`festivals.ts`, `halloween.ts`), and `room.test.ts`.
- Key files: `src/room/RoomView.tsx`, `src/room/scene.ts`, `src/room/room.css`, `src/room/room.test.ts`, `src/room/sprites.ts`.

**`src/state/`:**
- Purpose: stores and pure logic. Each feature has its logic here and a test next to it.
- Contains: Zustand stores (`sessions.ts`, `files.ts`, `browser.ts`, `automata.ts`, `triggers.ts`, `usage.ts`, `mods.ts`, `projects.ts`, `out.ts`), pure logic (`queue.ts`, `docking.ts`, `pending.ts`, `keys.ts`, `layout.ts`, `list-groups.ts`, `edit-diff.ts`), and `settings-index.ts`.
- Key files: `src/state/sessions.ts`, `src/state/queue.ts`, `src/state/out.ts`, `src/state/keys.ts`.

**`src/design/`:**
- Purpose: visual system: CSS tokens, component CSS, palettes, theme definitions, glass window style, tooltip positioning.
- Contains: `tokens.css`, `components.css`, `room-palette.ts`, `people-palette.ts`, `theme-*.ts` (beach, cellar, dungeon, forest, pirate, servers, space, tokyo), `glass.ts`, `window-style.ts`, `tooltip-position.ts`, `Tooltip.tsx`, plus tests.
- Rule: literal colors exist only under `src/design/` (and room colors only in its palette files).

**`src/i18n/`:**
- Purpose: client strings in French and English.
- Contains: `fr` and `en` modules plus an index (`src/i18n/index.ts` exports `t`).

**`src/net/`:**
- Purpose: transport only.
- Contains: `connection.ts` (WebSocket, reconnect, `send()` with length guard), `out.ts` (BroadcastChannel sync for detached windows).

**`src/lib/`:**
- Purpose: small browser helpers with no store or view dependency (preferences, sounds, chime, formatting).

**`desktop/`:**
- Purpose: Electron shell. Has its own `tsconfig.json`; compiled by `vite.desktop.config.ts`.
- Contains: `main.ts` (559 lines), `preload.cjs` (CommonJS because preload runs without ESM), `badge.ts`, `build/`.

**`public/mod-kit/`:**
- Purpose: static kit that user mods load (`kit.css`, `kit.js` defining `os-*` elements and `window.OpenSpace`). Served from `dist/mod-kit`.
- Contains: `GUIDE.md` for mod authors, `gallery.html` (all components), `starter.html` (template copied for new mods), bundled woff2 fonts.

**`scripts/`:**
- Purpose: developer and packaging scripts run by npm: `dev.ts` (`npm run dev`), `check-node.mjs` (Node version guard for `npm start`), `clean-app.mjs`, `copy-desktop-assets.mjs`, `app-icon.py`, `macos-app.py`, `open-in-arc.applescript`.

**`docs/`:**
- Purpose: documentation. `ARCHITECTURE.md` is the design source of truth; `guide/` holds feature guides in pairs (`name.md`, `name.fr.md`); `superpowers/` holds dated design specs and implementation plans.

## Key File Locations

**Entry Points:**
- `server/index.ts`: bridge composition root (`npm run serve`, `npm start`).
- `src/main.tsx`: browser entry (served from `index.html`).
- `src/App.tsx`: root component tree.
- `desktop/main.ts`: Electron entry (`package.json` `main` → `out/desktop/main.js`).

**Configuration:**
- `package.json`: scripts and dependency versions (`lucide-react` pinned to `1.50.0`).
- `vite.config.ts`: dev proxy routes `/ws`, `/pair`, `/sounds`, `/attachments`, `/upload`, `/browser` to the bridge.
- `vite.desktop.config.ts`: Electron build.
- `biome.jsonc`: lint rules.
- `electron-builder.yml`: packaging and publish targets.
- `server/config.ts`: reads `OFFICE_*` and `PORT` variables.
- `server/tsconfig.json`, `tsconfig.json`, `desktop/tsconfig.json`: separate type-check roots (`npm run check`).

**Core Logic:**
- `server/session.ts`, `server/sessions.ts`, `server/session-state.ts`, `server/normalizer.ts`: session lifecycle.
- `server/claude-process.ts`: how `claude` is launched.
- `server/secrets.ts`, `server/vault.ts`, `server/key-file.ts`: key handling.
- `server/worktrees.ts`: per-session git worktrees.
- `server/browser.ts`, `server/shared-browser.ts`: Chrome per session and shared Chrome.
- `server/triggers.ts`, `server/mcp.ts`, `server/automata.ts`: automations.
- `src/state/queue.ts`: "À toi" logic.

**Testing:**
- Co-located `*.test.ts` beside the source file in `server/`, `shared/`, `src/state/`, `src/room/`, `src/design/`, `src/command/` where present.
- Run by `npm test`, which runs `node --test` on `server/**/*.test.ts`, `shared/**/*.test.ts`, and `src/**/*.test.ts`.
- Fixtures: `server/fixtures/*.jsonl`.

## Naming Conventions

**Files:**
- Server, shared, and state modules: kebab-case TypeScript, one concept per file. Examples: `server/session-log.ts`, `shared/claude-settings.ts`, `src/state/docking.ts`.
- React components: PascalCase `.tsx` matching the exported component. Examples: `src/command/PermissionPrompt.tsx`, `src/room/RoomView.tsx`.
- Tests: `<module>.test.ts` next to the module. Example: `server/normalizer.test.ts`.
- Theme files: `src/design/theme-<name>.ts`.
- Non-TS data: fixtures are `kebab-case.jsonl`; mods store data under `OFFICE_DIR/mods/<id>/`.

**Directories:**
- Lowercase, single word or kebab-case: `server/i18n/`, `src/room/themes/`, `public/mod-kit/`.

**Identifiers:**
- Functions and variables: camelCase (`buildClaudeArgs`, `resumeAfterLimit`).
- Types and components: PascalCase (`SessionManager`, `PermissionPrompt`).
- Wire message tags: short lowercase (`t: "send"`, `ev`, `log`), defined in `shared/protocol.ts`.
- Session and out-window keys: `session:<id>`, `mod:<id>`, `browser:<id>:<lane>`.

## Where to Add New Code

**New server feature (a capability the bridge exposes):**
- Implementation: `server/<feature>.ts`, exporting a factory or class; wire it in `server/index.ts`.
- Tests: `server/<feature>.test.ts` next to it.
- Protocol: add client and server message variants to `shared/protocol.ts`, and validation to `server/messages.ts`.
- Strings: add to both `server/i18n/fr.ts` and `server/i18n/en.ts`.

**New pure state logic (client):**
- Implementation: `src/state/<feature>.ts` (no DOM, no React imports).
- Tests: `src/state/<feature>.test.ts`.

**New UI panel or dialog:**
- Component: `src/command/<Name>.tsx`, styled with `className` only and CSS added to `src/design/components.css`.
- Mount it from `src/App.tsx` or the owning panel.
- Strings: `src/i18n/fr` and `src/i18n/en`.

**New room object, person trait, or animation:**
- Logic: `src/room/<name>.ts` (pure, tested in `src/room/room.test.ts`).
- Drawing: through `src/room/sprites.ts` (`SpriteSource`) for people; room objects use `src/room/pixel-furniture.ts` or `src/room/server-furniture.ts`.
- Colors: `src/design/room-palette.ts` or `src/design/people-palette.ts`.
- New look traits: optional, with a default and an entry in `LATER_TRAITS` (`shared/look.ts`).

**New theme:**
- Palette: `src/design/theme-<name>.ts`.
- Room objects: `src/room/themes/`.

**Shared types or helpers used by both sides:**
- `shared/<name>.ts`, with a `*.test.ts` alongside. Do not import from `server/` or `src/`.

**Utilities:**
- Server helpers: keep them in the feature module that owns them; `server/process-tree.ts`, `server/json.ts`, and `server/paths.ts` are the shared ones.
- Client helpers: `src/lib/`.

**Mod kit additions:**
- `public/mod-kit/kit.css`, `public/mod-kit/kit.js`, and a showcase in `public/mod-kit/gallery.html`.

## Special Directories

**`dist/`:**
- Purpose: browser build output from `vite build` (served by the bridge).
- Generated: Yes.
- Committed: No.

**`out/`:**
- Purpose: Electron main, preload, and bundled UI for `npm run app:build` (`out/dist`, `out/desktop`). Desktop code is built here, never into `dist/`.
- Generated: Yes.
- Committed: No.

**`node_modules/`:**
- Purpose: npm dependencies.
- Generated: Yes.
- Committed: No.

**`OFFICE_DIR` (runtime, outside the repo, default `~/.open-space`):**
- Purpose: state: `secret`, `sessions.json`, `logs/`, `crew.json`, `usage-cache.json`, `triggers.json`, `mcp-key`, `attachments/`, `uploads/`, `mods/`, `browsers/`, `bin/`.
- Generated: Yes, at runtime.
- Committed: Never; it holds secrets (0600).

**`.planning/`:**
- Purpose: GSD planning artifacts, including this `codebase/` map.
- Generated: Yes, by GSD commands.
- Committed: Per the project's GSD configuration.

---

*Structure analysis: 2026-12-03*
