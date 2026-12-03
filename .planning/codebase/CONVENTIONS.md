---
last_mapped_commit: e6b9551d3a9588ea1a4244dce7579d04b62f829d
last_mapped_at: 2026-12-03
---
# Coding Conventions

**Analysis Date:** 2026-12-03

## Naming Patterns

**Files:**
- Lowercase kebab-case for every module: `server/session-state.ts`, `shared/dashboard-grid.ts`, `src/room/pet-trip.ts`, `server/claude-process.ts`.
- React components are PascalCase `.tsx` files named after the component: `src/command/Modal.tsx`, `src/command/SessionList.tsx`, `src/room/RoomView.tsx`.
- Hooks live in camelCase `use*.ts(x)` files: `src/command/useAutosave.ts`, `src/room/useRoomFrame.ts`, `src/command/useMenuBelow.ts`.
- Test files are co-located and named `<module>.test.ts`: `server/security.ts` is tested by `server/security.test.ts`, `shared/tags.ts` by `shared/tags.test.ts`.
- Localisation dictionaries are per-language folders: `server/i18n/fr.ts`, `server/i18n/en.ts`, `src/i18n/fr/`, `src/i18n/en/`, with `index.ts` as the entry point.
- Theme and palette modules carry a prefix: `src/design/theme-forest.ts`, `src/design/theme-space.ts`, `src/design/room-palette.ts`, `src/design/people-palette.ts`.

**Functions:**
- camelCase verbs for behaviour: `parseRequestUrl`, `readOrCreateSecret`, `checkUpgrade`, `hostAllowed` (`server/security.ts`), `tidy` and `sameTag` (`shared/tags.ts`).
- Small pure helpers are often arrow functions bound to `const`: `const sameTag = (a: string, b: string) => ...` (`shared/tags.ts`). Named top-level logic uses `function` declarations: `function tidy(...)`, `function run(...)` (`server/worktrees.ts`).
- React components are named function exports: `export function Modal({ ... })` (`src/command/Modal.tsx`).

**Variables and constants:**
- Module-level constants use SCREAMING_SNAKE_CASE: `MAX_TAG`, `MAX_TAGS`, `ROOM_TAGS` (`shared/tags.ts`), `GIT_TIMEOUT_MS`, `NOTE` (`server/worktrees.ts`), `DICTIONARIES` (`src/i18n/index.ts`).
- Numeric literals use underscore separators for large values: `60_000`, `3_600_000` (`server/worktrees.ts`, `server/sessions.test.ts`).
- Units are part of the name when they matter (`GIT_TIMEOUT_MS`).

**Types:**
- Interfaces describe object shapes; `interface GitResult { code: number; stdout: string; stderr: string }` (`server/worktrees.ts`), `export interface AccessPolicy` (`server/security.ts`).
- Shared wire types live in `shared/protocol.ts` (`BranchRow`, `BranchStatus`, `MergeProblem`, `FolderRepo` are imported from there by `server/worktrees.ts`). Put new client/server message shapes there.
- Type-only imports use `import type` (required by `verbatimModuleSyntax`).
- Prefer `readonly` arrays in parameters: `tidy(tags: readonly string[])`.

## Language and Comments

- Code identifiers are English. Doc comments and explanatory comments in source are English (`server/security.ts`, `server/worktrees.ts`, `shared/tags.ts`). Product-facing text is French or English through the i18n dictionaries (see below), never hard-coded.
- Project documentation (`CLAUDE.md`, `docs/ARCHITECTURE.md`, `README.fr.md`, `CHANGELOG.md`) is written in French.
- Comments explain *why* (a constraint, a past failure mode, a security reason), and are often several sentences. Examples: `server/worktrees.ts` (the `core.fsmonitor=false` note), `src/command/Modal.tsx` (why the autofocus element is set manually).
- Exported functions and types get a `/** ... */` JSDoc block describing behaviour, e.g. `/** Runs git in \`cwd\`; never throws (the code says how it went). */` (`server/worktrees.ts`).
- Do not use emoji as markers in code, UI, or docs (project rule in `CLAUDE.md`).

## Code Style

**Formatting:**
- Biome formatter is **disabled** (`biome.jsonc`: `"formatter": { "enabled": false }`). Layout is hand-kept.
- Observed style: 2-space indent, single quotes for strings, semicolons, trailing commas in multi-line literals.
- Lines are long (often 120 characters or more) and short one-line blocks are common: `try { result = JSON.parse(output); } catch { return null; }` (`server/messenger-agent.ts`), `if (e.target === dialog.current) onClose();` (`src/command/Modal.tsx`).
- Match the surrounding file's layout rather than reformatting.

**Linting:**
- Biome 2.x (`@biomejs/biome` in `devDependencies`), run as `npm run lint` (`biome lint`).
- Rule set: `"preset": "recommended"` in `biome.jsonc`, with these deliberate overrides and the reason stated in the config:
  - `style.noNonNullAssertion`: off (canvas, dialog and element refs "exist by construction").
  - `correctness.useExhaustiveDependencies`: **error**, with `reportUnnecessaryDependencies: false` (extra deps are intentional triggers; missing deps fail).
  - Several a11y rules off: `noAutofocus`, `useFocusableInteractive`, `useKeyWithClickEvents`, `noStaticElementInteractions`, `noNoninteractiveTabindex`, `useSemanticElements`, `noNoninteractiveElementToInteractiveRole`.
  - CSS: `noDescendingSpecificity` off for `src/design/*.css` and `src/room/*.css` (stylesheets ordered by component).
- Lint scope: `server/**`, `shared/**`, `src/**`, `desktop/**/*.ts`, `scripts/**/*.{ts,mjs}`. Excluded: `src/zz-*` and `server/fixtures`.
- Type checking: `npm run check` runs `tsc --noEmit` for `tsconfig.json` (client, includes `src` and `shared`), `server/tsconfig.json`, and `desktop/tsconfig.json`.

**TypeScript settings (`tsconfig.json`, `server/tsconfig.json`):**
- `"strict": true`, `"noUnusedLocals": true` (client), `"noFallthroughCasesInSwitch": true`, `"verbatimModuleSyntax": true`, `"isolatedModules": true`.
- `"allowImportingTsExtensions": true`: imports carry the `.ts` / `.tsx` extension.
- Server uses `"module": "NodeNext"` and `"erasableSyntaxOnly": true`.

**Erasable-only TypeScript (server and shared):**
Node runs `.ts` directly (Node 22.18+), so the server and `shared/` must avoid non-erasable syntax. `CLAUDE.md` forbids:
- `enum` (use `as const` objects or string-literal unions),
- `namespace`,
- constructor parameter properties (`constructor(private x: number)`). Declare the field and assign it in the body.

## Import Organization

**Order (observed):**
1. Node built-ins with the `node:` prefix (`import { execFile } from 'node:child_process';`, `import path from 'node:path';`). Bare `'fs'` or `'path'` is not used (0 occurrences in `server/`).
2. Third-party packages (`react`, `zustand`, `ws`, `marked`).
3. Relative imports to project modules, sibling-first then parent (`'../shared/worktrees.ts'`, `'./conversations.ts'`, `'./i18n/index.ts'`).

Type-only imports are written with `import type { ... }` in the same block.

**Path Aliases:**
- None configured. No `paths` in `tsconfig*.json`. All imports are relative and include the file extension (`'../i18n/index.ts'`). Importing without an extension is not used in `server/` or `shared/` (497 relative `.ts` imports, 0 extensionless).

## Error Handling

**Patterns:**
- **Ignored failures use an empty optional catch**: `catch { return null; }` or `catch { ... }` (about 144 occurrences). Use this only when the failure is expected and the fallback is a value (`server/journal.ts`, `server/messenger-agent.ts`).
- **Errors that matter are named**: `catch (error)` (about 50 occurrences), then branch on `error.code` or `instanceof Error`. Example: `if (error.code === 'EADDRINUSE') ...` (`server/index.ts`).
- **Domain errors are small `Error` subclasses** with no body, named after the failure: `class GitError extends Error {}` (`server/worktrees.ts`), `class Denied extends Error {}` (`server/music.ts`), `export class TrustNeeded extends Error` (`server/sessions.ts`), `export class TelegramError extends Error` with extra fields (`server/telegram.ts`). Throw these and catch by `instanceof`.
- **Non-throwing wrappers return a result object**: the git helper `run(cwd, args)` in `server/worktrees.ts` returns `{ code, stdout, stderr }` and never throws; callers read `code`. Use this pattern for subprocess calls that can fail routinely.
- **Request parsing never throws**: `parseRequestUrl` returns `null` for malformed targets (`server/security.ts`). Any code that touches untrusted input at the HTTP/WebSocket boundary should follow this.
- **Client render errors** are caught by `src/command/ErrorBoundary.tsx`.

**Path safety:** every client-supplied path passes through `server/paths.ts` (realpath), per `CLAUDE.md`. Do not call `fs` on raw client strings.

## Logging

**Framework:** `console` only. No logging library is in `package.json`.

**Patterns:**
- The server prints startup and fatal messages with `console.log` / `console.error` in `server/index.ts`. A local helper `const log = (message: string, error?: unknown) => console.error(...)` prefixes lines with `  !  `.
- Console text comes from the server dictionary: `console.error(st.console.portTaken(config.port))`, `st.console.cannotStart` (`server/i18n/index.ts`). Do not hard-code console strings.
- Do not log secrets. The session secret and cookie values stay out of logs (`server/security.ts`).

## Internationalisation (required for user-visible text)

- **Client:** `import { t } from '../i18n/index.ts'` (`src/i18n/index.ts`). Read keys at render time: `t.session.rename`, `t.session.waitingFor(name)`. `t` is a live binding; `fr` is the reference shape and `en` is typed against it (`type Dictionary = typeof fr`). Add every key to both `fr` and `en`.
- **Server:** `import { st } from './i18n/index.ts'` (`server/i18n/index.ts`), with `fr.ts` and `en.ts`.
- Language helpers live in `shared/i18n.ts` (`languageOf`, `localeOf`, `Language`).

## Design and UI Rules

- Colour literals exist only under `src/design/` (tokens, palettes, themes). Components in `src/command/` do not use inline style objects and do not contain colour literals. The room (`src/room/`) takes its colours from `src/design/room-palette.ts` and `src/design/people-palette.ts`.
- Icons come from `src/command/Icons.tsx` (Lucide). Do not import `lucide-react` icons directly in feature components.
- CSS classes use the `cp-` prefix with BEM-like separators: `cp-modal`, `cp-modal__body`, `cp-modal__title`, `cp-feed__item`, `cp-main`, `cp-icon`, `cp-code`. Variants and state are expressed with data attributes: `data-wide`, `data-look` on `cp-modal` (`src/command/Modal.tsx`).
- Dialogs use the native `<dialog>` element (`src/command/Modal.tsx`); the element marked `data-autofocus` receives focus on open.

## Pure Logic Separation

- Logic that does not need the DOM or the network lives in plain modules and is tested directly:
  - `shared/*.ts` (tags, dashboards grid, cron, paths, usage, jobs, pending, and more),
  - `server/session-state.ts`, `server/security.ts`, and similar,
  - `src/state/*.ts` (`whats-new.ts` and others),
  - `src/room/*.ts` (`geometry.ts`, `floor.ts`, `paths.ts`, `seats.ts`, `scene.ts`, `bubbles.ts`, `pet.ts`, `outfits.ts`, ...).
- Keep React components thin: they call these functions and render the result.
- The drawing of people in the room goes through `SpriteSource` (`src/room/sprites.ts`).

## Function Design

- Functions are small and single-purpose; long files are split by concern (`server/` has about 60 modules, `shared/` holds types and pure rules shared by client and server).
- Options objects for functions with several optional inputs: `function setup(overrides: Partial<Config> = {}, ...)`, `Modal({ title, onClose, children, wide, look })`.
- Default values are provided in the signature or the destructuring, not inside the body.

## Module Design

- **Named exports everywhere.** Modules export what they use: `export function`, `export const`, `export class`. Default imports are used only for Node built-ins (`import path from 'node:path'`).
- **Barrel files** are not used. Import from the module that defines the symbol.
- Shared constants are exported next to the logic that uses them (`MAX_TAG`, `MAX_TAGS` in `shared/tags.ts`).

## Persisted Data Compatibility

- A saved look or setting must stay valid when a new option is added. New fields are optional in the stored file and have a default value. See `LATER_TRAITS` in `shared/look.ts` and the rule in `CLAUDE.md`.

## Git and Release Conventions

- Commit message convention for version bumps: `Open Space x.y.z` (`CLAUDE.md`).
- Release notes go in `CHANGELOG.md` with a section per version. Minor releases also update `RELEASES` in `src/state/whats-new.ts`, `showcase.whatsNew.releases` in `src/i18n/fr` and `en`, and `LOOKS` in `src/command/WhatsNewDialog.tsx`. `npm test` fails until they are present.

## Before Committing

All four must pass (from `CLAUDE.md` and `.github/workflows/ci.yml`):

```bash
npm run check   # tsc for client, server, desktop
npm run lint    # Biome
npm test        # node:test
npm run build   # vite build
```

---

*Convention analysis: 2026-12-03*
