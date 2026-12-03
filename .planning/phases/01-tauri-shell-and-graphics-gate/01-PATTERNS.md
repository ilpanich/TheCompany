# Phase 1: Tauri Shell and Graphics Gate - Pattern Map

**Mapped:** 2026-12-03
**Files analyzed:** 30 new/modified (grouped)
**Analogs found:** 21 / 30 (9 have no analog: all Rust and Tauri config, plus docs)

All analog paths below were checked as git-tracked (`git ls-files`). No Rust, Cargo or Tauri file exists in the repo yet (`git ls-files | grep Cargo` is empty), so the Rust shell uses RESEARCH.md sketches plus the Electron `desktop/main.ts` behaviour as the semantic reference.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `server/golden.ts` (extract `replay`) | utility | transform | `server/normalizer.test.ts` lines 8-39 | exact (extraction) |
| `scripts/golden.ts` (`npm run fixtures:golden`) | script | batch/file-I/O | `scripts/dev.ts` (script shape) + `server/normalizer.test.ts` `replay` | role-match |
| `server/golden.test.ts` (drift test) | test | transform | `server/normalizer.test.ts` | exact |
| `server/fixtures/golden/*.events.jsonl` | fixture | file-I/O | `server/fixtures/*.jsonl` | partial |
| `scripts/fake-claude.mjs` | script (CLI emulator) | streaming | RESEARCH Pattern 6 sketch; consumer is `server/claude-process.ts:103` | no analog (sketch) |
| `scripts/gate-load.mjs` | script | event-driven (WS) | `scripts/dev.ts` (script style) | partial |
| `scripts/capture-flows.mjs` | script | request-response | RESEARCH Playwright sketch | no analog |
| `src/room/frame-probe.ts` + `frame-probe.test.ts` | utility (pure) | transform | `src/room/room.test.ts` pure-logic modules | role-match |
| `src/room/RoomView.tsx` (modify `frame()`, lines 207-244) | component | event-driven | itself | exact |
| `shared/protocol.ts`, `server/messages.ts`, `server/index.ts` (probe `hello` field, `frameReport` msg, report write) | protocol/controller | request-response | existing optional-field messages in `shared/protocol.ts` | role-match |
| `server/index.ts` (ready line, stdin watchdog) | controller | event-driven | `server/index.ts:921-939` listen callback, `:962-977` shutdown | exact (self) |
| `server/config.ts` + `server/config.test.ts` (data dir default) | config | request-response | itself | exact (self) |
| `shared/product.ts` + consistency test | utility/config | transform | `server/config.test.ts` assertion style | role-match |
| `src/lib/markdown-guard.ts` | utility (pure) | transform | `src/lib/markdown.ts` | role-match |
| `src/lib/markdown.adversarial.test.ts` | test | transform | `server/http.test.ts` (security assertions) + `server/normalizer.test.ts` (describe/it) | role-match |
| `src/command/DiffBlock.tsx` (`visibleControls`) | component | transform | itself, `escapeHtml` in `src/lib/markdown.ts:11` | role-match |
| `server/http.adversarial.test.ts` | test | request-response | `server/http.test.ts` lines 135-160 | exact |
| `scripts/capabilities.test.ts` | test | file-I/O | `server/config.test.ts` | role-match |
| `package.json` (scripts, devDeps, test glob) | config | - | itself (`test` line 33, `check` line 31) | exact (self) |
| `.github/workflows/ci.yml` | config | batch | itself | exact (self) |
| `biome.jsonc`, `.gitignore`, `tsconfig` includes | config | - | themselves | exact (self) |
| `scripts/check-node.mjs` (translate) | script | request-response | itself | exact (self) |
| `scripts/tauri-dev.mjs` | script | process-spawn | `scripts/dev.ts` | exact |
| `src/i18n/index.ts`, `src/i18n/en/index.ts`, `server/i18n/index.ts`, `shared/i18n.ts` (flip to English reference) | config | transform | themselves | exact (self) |
| Feature deletions (Telegram, Tailscale, music, mods, whats-new, app-update, claude-desktop, out windows, Electron) | removal | - | compiler-driven; table in RESEARCH "Removal inventory" | n/a |
| `Cargo.toml`, `rust-toolchain.toml`, `src-tauri/**` (`main.rs`, `node.rs`, `gpu.rs`, `lib.rs`, `tauri.conf.json`, `capabilities/main.json`, `splash/index.html`) | Rust shell | process-spawn/event | `desktop/main.ts` (semantic only) | no analog (Rust) |
| `docs/graphics-gate.md`, `docs/baseline.md`, `docs/cli-contract.md`, `docs/ASSETS.md` | docs | - | `docs/ARCHITECTURE.md` lines 64-139 (source of cli-contract) | no analog |

## Pattern Assignments

### `server/golden.ts` and `server/golden.test.ts` (utility/test, transform)

**Analog:** `server/normalizer.test.ts` (lines 8-39). Extract `createNormalizer` and `replay` verbatim into `server/golden.ts`, import them back in `normalizer.test.ts`.

**Imports pattern** (lines 1-7):
```typescript
import path from 'node:path';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { BackgroundTask, OfficeEvent, Quota, SlashCommand } from '../shared/protocol.ts';
import { asJson } from './json.ts';
import { Normalizer, describeRequest, ruleText, type AgentLaunch, type ChromeSight, type InitInfo, type LimitHit, type ScheduleChange, type ToolRequest, type TurnResult } from './normalizer.ts';
```
Note `.ts` extensions, `node:` prefix, `import type` for types, `assert/strict`.

**Core pattern** (lines 26-39): `replay(fixture, agentLaunch?)` reads `./fixtures/<name>.jsonl` with `new URL(..., import.meta.url)`, splits on `\n`, filters empty, calls `normalizer.handle(asJson(JSON.parse(line)))`, collects `refusedId`.

**Callback channels to capture for the golden envelope** (lines 10-23): `emit`, `onInit`, `onCommands`, `onQuota`, `onResult`, `onRequest`, `onCancel`, `onPartial`, `onBackground`, `onSchedule`, `onChrome`, `onSuggestion`, `onLimitHit`, `onFiles`. Envelope per RESEARCH Open Question 2: `{"o":"<channel>","v":{...}}`, sorted keys.

**Language:** call `setServerLanguage('en')` (from `server/i18n/index.ts`) in generator and test (Pitfall 1). Fixtures needing options (`agentLaunch` for `subagent-revived`, lines ~413, `peerName` for `peer-message`, line 443) must reuse the options the existing test passes.

**Test style:** `describe`/`it` from `node:test`, `assert.deepEqual`. Drift test regenerates in memory and compares to committed files under `server/fixtures/golden/`. `server/fixtures` is excluded from Biome.

---

### `scripts/tauri-dev.mjs` and `scripts/gate-load.mjs` (script, process-spawn)

**Analog:** `scripts/dev.ts` (whole file, 12 lines)
```typescript
import { spawn } from 'node:child_process';

const procs = [
  spawn(process.execPath, ['--watch-path=server', '--watch-path=shared', 'server/index.ts', '--dev'], { stdio: 'inherit' }),
  spawn('npx', ['vite'], { stdio: 'inherit', shell: process.platform === 'win32' }),
];
const stop = () => { for (const p of procs) p.kill('SIGINT'); setTimeout(() => process.exit(0), 800); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code) stop(); });
```
Copy: one-line header comment, `spawn` with `stdio: 'inherit'`, shared `stop` on SIGINT/SIGTERM, exit propagation. `tauri-dev.mjs` adds: pick free port, set `PORT` (read by `vite.config.ts:8` as `process.env.PORT ?? 4848`), spawn `npx tauri dev`. Drop the Windows `shell` branch (Linux only).

---

### `scripts/fake-claude.mjs` (script, streaming)

**Analog:** none in repo; use RESEARCH "Fake `claude` skeleton" (verified prototype). Contract consumer: `server/claude-process.ts:103`:
```typescript
const candidates = [env.CLAUDE_BIN, ...fromPath];
```
`CLAUDE_BIN` must be an absolute existing path; server runs `<bin> --version`. Fake must: print version on `--version`; replay a fixture on each stdin `user` line; answer `control_request` with `control_response` success (and handle `interrupt`); replace the fixture session id with the `--session-id`/`--resume` arg. Shebang `#!/usr/bin/env node`, chmod +x. Fixtures source: `server/fixtures/{simple-turn,edit-turn,permission-allowed,permission-denied,subagent-*,workflow,rate-limit-hit}.jsonl`.

---

### `src/room/frame-probe.ts` + `frame-probe.test.ts` (utility pure, transform)

**Analog:** pure room modules tested in `src/room/room.test.ts` (project rule: pure logic without DOM). Use the RESEARCH "Probe statistics" sketch (`percentile`, `summarize`) as the body. Named exports, `.ts` extension imports, SCREAMING_SNAKE constants (`FRAME_MS`-style), JSDoc on exports.

### `src/room/RoomView.tsx` (modify, event-driven)

**Analog:** itself. The loop to hook (lines 207-244; NOT `useRoomFrame.ts`):
```typescript
const frame = () => {
  const now = performance.now();
  const elapsed = Math.min(100, now - last);
  scene.step(elapsed);
  last = now;
  ...
  paintFrame(context, backdrop, scene, sprites, furniture, { ... });
};
const start = () => {
  if (timer !== undefined || document.hidden) return;
  last = performance.now();
  frame();
  timer = window.setInterval(frame, FRAME_MS);
};
const stop = () => { window.clearInterval(timer); timer = undefined; };
```
Record `now - last` (before `last = now`) and the `paintFrame` duration; keep the hook a single guarded call so the off path costs nothing. Cleanup stays in the effect return (`stop(); removeEventListener`). Edit minimally: this file also changes for mods removal (line 226 `metricsBadge: showsMetricsBadge(modsNews(state), state.modsOpen)`).

---

### `server/index.ts` ready line and parent watchdog (controller, event-driven)

**Analog:** itself. Replace the dead Electron call at the end of the listen callback (`server/index.ts` ~ line 937):
```typescript
console.log(st.console.stopHint);
console.log('');
appPort?.postMessage({ t: 'ready', link: pairLink });
```
with a machine-readable stdout line (do not parse the localized banner), emitted only when `THECOMPANY_SHELL=1`: `console.log(JSON.stringify({ ready: true, port: config.port }))`. Never print the secret in this line.

**Shutdown to reuse for stdin-EOF watchdog** (lines ~962-977):
```typescript
async function shutdown() {
  if (stopping) return;
  stopping = true;
  const deadline = setTimeout(() => process.exit(1), 10_000);
  deadline.unref();
  browsers.shutdown();
  automata.stop();
  triggers.stop();
  await sessions.shutdown();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => { void shutdown(); });
```
Add `if (process.env.THECOMPANY_SHELL === '1') { process.stdin.on('end', () => { void shutdown(); }); process.stdin.resume(); }` next to the signal loop. Also pass `OFFICE_HOOKS_PORT` explicitly from Rust (`server/config.ts:41`).

---

### `server/config.ts` / `server/config.test.ts` (config)

**Analog:** itself.
`server/config.ts:45`: `dataDir: path.resolve(expandHomePath(env.OFFICE_DIR ?? '~/.open-space', home)),` change default to `~/.thecompany` (and honour `THECOMPANY_DIR` per D-03).
Test pattern (`server/config.test.ts:5-17`): `loadConfig({}, '/home/max')` then `assert.equal(config.dataDir, path.resolve('/home/max/.open-space'))`; update to `.thecompany`. Keep `loadConfig(env, home, exists)` injection style for new env keys.

---

### `shared/product.ts` + consistency test (config, transform)

**Analog:** `server/config.test.ts` style (pure assertions on config output). `shared/` rules: named exports, no imports from `server/` or `src/`. Test reads `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` with `readFileSync(new URL(..., import.meta.url))` as in `replay`, asserts `productName`, `identifier`, package name and the `server/config.ts` default agree.

---

### `src/lib/markdown-guard.ts` (utility pure, transform) and `src/lib/markdown.adversarial.test.ts`

**Analog:** `src/lib/markdown.ts` (sink). Conventions to copy (lines 1-24): header comment explaining safety model, `import { Marked } from 'marked'`, `.ts` imports, `escapeHtml` at line 11:
```typescript
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
```
Guard fallback should reuse `escapeHtml` to render an escaped `<pre>`. Renderer overrides to keep (lines 28-39): `html` escapes, `link` gated by `SAFE_URL` (`src/lib/links.ts`) with `target="_blank" rel="noopener noreferrer"`, `image` becomes alt text. Wrap `marked.parse` in try/catch with the guard fallback.

**Test analog:** `server/http.test.ts` lines 135-160 for security-case loops:
```typescript
for (const target of ['//', '/\\', '//evil.example/x']) {
  it(`answers 400 to the target ${JSON.stringify(target)} and stays alive`, async () => { ... });
}
```
Use the same data-driven `for ... it(...)` loop over the corpus, `node:test` + `assert/strict`, parse5 `parseFragment` allow-list walk, time budget `< 500 ms`. `mdToHtml` imports `t` from `../i18n/index.ts` and is importable in Node.

### `server/http.adversarial.test.ts` (test, request-response)

**Analog:** `server/http.test.ts` (setup with `base` temp dir, `port`, `rawRequest(target, host)` helper, `fetch(\`http://127.0.0.1:${port}/\`)`, teardown `rmSync(base, { recursive: true, force: true })`). Existing header asserts to extend: `assert.match(res.headers.get('content-security-policy') ?? '', /script-src 'self'/)`. Read the file's header (before line 130) when writing to copy the server bootstrap; it was not fully read here. Note mods server setup (`modsServer.close()`) disappears with mods removal.

---

### `scripts/capabilities.test.ts` (test, file-I/O)

**Analog:** `server/config.test.ts` (flat `describe`/`it`, `assert/strict`). Parse JSON from `src-tauri/capabilities/*.json` and `tauri.conf.json`, assert no `"*"`, no `remote`, no `shell:`/`fs:`/`http:`/`sql:` permissions, `withGlobalTauri` false, no forbidden plugin crates in Cargo manifests. Add `"scripts/**/*.test.ts"` to the `test` script in `package.json` (line 33):
```
"test": "node --test \"server/**/*.test.ts\" \"shared/**/*.test.ts\" \"src/**/*.test.ts\"",
```
`server/tsconfig.json` already includes `../scripts` for type checking.

---

### `.github/workflows/ci.yml` (config)

**Analog:** itself. Keep:
```yaml
permissions:
  contents: read
...
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci --ignore-scripts
      - run: npm run check
      - run: npm run lint
      - run: npm test
      - run: npm run build
```
Remove the OS matrix (`ubuntu-latest` only), the Windows `TEMP`/`TMP` env, the Windows installer build and artifact upload. Add apt install `libwebkit2gtk-4.1-dev` etc., `cargo fmt --check`, `cargo clippy`, `cargo test`, `npx tauri build --no-bundle`, cargo cache and cleanup. Rename the French workflow name (`Vérification`) to English.

---

### `scripts/check-node.mjs` (script)

**Analog:** itself (translate to English, product name via constant). Keep the version gate (`maj < 22 || (maj === 22 && min < 18)`) and `execFileSync('claude', ['--version'], { stdio: 'ignore', timeout: 15000 })` try/catch warning. Reuse this logic for the Rust-side `node --version >= 22.18` check (Pattern 2).

---

### `src-tauri/**`, `Cargo.toml`, `rust-toolchain.toml` (Rust shell) - NO ANALOG

Planner should use RESEARCH Patterns 1, 3, 4, 8, 9 and the GPU detection sketch. Semantic references in `desktop/main.ts` (read before deleting, D-15):
- Logging helper that swallows failure when the data folder is missing (lines 63-65): `try { appendFileSync(logFile, ...) } catch { /* no data folder yet */ }`. Rust: write to `<dataDir>/logs`, ignore errors the same way.
- `alreadyRunning()` (lines 79-86) is the behaviour D-11 FORBIDS; do not port it.
- `startBridge` (lines 117-142): child stdout/stderr piped to the log; resolves on `ready`; on exit while quitting call `app.quit()`; if it dies within `STEADY_AFTER_MS` of start treat as startup failure, otherwise restart. Port this lifecycle to Rust (spawn, ready line, restart-once, quit).
- Pairing: bridge sends `pairLink`; Rust instead builds `http://127.0.0.1:<port>/pair?secret=<file contents>` after the ready line, never logging it.
- Link handling (`desktop/main.ts:210-235`, `setWindowOpenHandler`, `will-navigate`): Rust `on_navigation` allow-list and `on_new_window` deny plus `xdg-open` (args array, scheme allow-list http/https/mailto).

Copy the quit protocol constants from `server/index.ts` shutdown: Node's own hard deadline is 10 s, so Rust waits 12 s after SIGTERM to the process group before SIGKILL.

Config shapes (capability, `tauri.conf.json`): RESEARCH Pattern 8 JSON verbatim.

---

### English flip files (`src/i18n/index.ts`, `src/i18n/en/index.ts`, `server/i18n/index.ts`, `shared/i18n.ts`)

**Analog:** themselves. Current shape (RESEARCH): `export type Dictionary = typeof fr;` (`src/i18n/index.ts:9`), `export let t: Dictionary = DICTIONARIES[language];` (line 18), `export type ServerDictionary = typeof fr;` and `export let st: ServerDictionary = fr;` (`server/i18n/index.ts:9,11`). Flip to `typeof en`, unannotated `export const en = {...}`. Keep `setServerLanguage` and `Language`/`isLanguage`. Tests failing after flip (65 in 12 files) should assert on `st.`/`t.` keys.

## Shared Patterns

### Type-stripping and import rules
**Source:** root `CLAUDE.md`, `.claude/CLAUDE.md`
**Apply to:** every new `.ts` file under `server/`, `shared/`, `scripts/`
Imports carry `.ts`; `import type` for types; no `enum`, `namespace`, parameter properties; named exports only; no barrel files; `node:test` + `node:assert/strict`; 2-space indent, single quotes, semicolons, trailing commas; English comments explaining why; no emoji.

### Env-driven config with injected env
**Source:** `server/config.ts:34-48` (`loadConfig(env, home, exists)` plus `positiveInteger`)
**Apply to:** new env keys (`THECOMPANY_DIR`, `THECOMPANY_SHELL`, `THECOMPANY_FRAME_PROBE`, `THECOMPANY_GRAPHICS`)
```typescript
const positiveInteger = (raw: string | undefined, fallback: number) => {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
```
Read env through an injected object so tests never touch `process.env`.

### Never-throwing wrappers and domain errors
**Source:** `.claude/CLAUDE.md` Error Handling (`run(cwd,args)` in `server/worktrees.ts` returns `{code, stdout, stderr}`; empty `catch { return null; }` for expected failures; `class X extends Error {}` for domain errors)
**Apply to:** guard/fallback code in `markdown-guard.ts`, report writing in `server/index.ts`.

### Security boundary
**Source:** `server/security.ts`, `server/http.ts` (pairing 303 + cookie `poste_session`, Host/Origin checks)
**Apply to:** Rust shell navigation, `gate-load.mjs` (must call `/pair` first and send `Origin: http://127.0.0.1:<port>` on the WS upgrade). Do not relax server checks (D-12). Secret only read from `<dataDir>/secret` (0600) at navigation time.

### Pure logic separated from DOM/IO
**Source:** `server/session-state.ts`, `src/state/*.ts`, `src/room/room.test.ts`
**Apply to:** `frame-probe.ts`, `markdown-guard.ts`, `visibleControls`, golden serialization.

### Optional-with-default protocol additions
**Source:** project rule (`LATER_TRAITS` in `shared/look.ts`; `parsePreferences` ignores unknown keys, `server/settings.ts:55-95`)
**Apply to:** probe `hello.probe` field, `frameReport` client message in `shared/protocol.ts` and `server/messages.ts`; removed settings fields (`phoneAccess`, `radio`, `dashboards`) must still parse (add one test).

### Disk hygiene
**Source:** user global instructions
**Apply to:** all plans that build: `df -h /home /` before cargo builds, delete `target/` after, `.gitignore` gets `target/` and `.thecompany/`.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `Cargo.toml`, `rust-toolchain.toml`, `src-tauri/src/*.rs`, `tauri.conf.json`, `capabilities/main.json`, `splash/index.html` | Rust shell | process-spawn | No Rust in repo; use RESEARCH Patterns 1/3/4/8/9, `desktop/main.ts` for semantics |
| `src-tauri/src/gpu.rs` | utility | transform | Use RESEARCH GPU detection sketch; testable with injected sysfs root |
| `scripts/fake-claude.mjs` | script | streaming | Use RESEARCH skeleton; contract is `server/claude-process.ts:103` and fixtures |
| `scripts/capture-flows.mjs` | script | request-response | Use RESEARCH Playwright sketch and flow table; no browser-automation script exists |
| `scripts/gate-load.mjs` | script | event-driven | No WS client script exists; closest style is `scripts/dev.ts`; message shape `{ t: 'create', options: { cwd, name, text } }` from `shared/protocol.ts` |
| `docs/graphics-gate.md`, `docs/baseline.md`, `docs/ASSETS.md` | docs | - | New documents; criteria D-04 first |
| `docs/cli-contract.md` | docs | - | Derive from `docs/ARCHITECTURE.md` lines 64-139 and header comments of `server/claude-process.ts`, `server/normalizer.ts` |

## Metadata

**Analog search scope:** `server/`, `shared/`, `src/lib`, `src/room`, `scripts/`, `desktop/`, `.github/workflows/`, `package.json`
**Files read/scanned:** about 12 read directly (partial ranges), plus tracked-status check on 20
**Not read (planner must read before editing):** `server/http.test.ts` bootstrap (before line 130), `src/command/Prose.tsx`, `src/command/DiffBlock.tsx`, `src/lib/highlight.ts`, `shared/protocol.ts` message unions, `server/messages.ts`, `02-UI` spec (`01-UI-SPEC.md`, not opened; UI changes in this phase are language-picker removal and removed-feature UI only)
**Pattern extraction date:** 2026-12-03
