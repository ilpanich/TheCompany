---
last_mapped_commit: e6b9551d3a9588ea1a4244dce7579d04b62f829d
last_mapped_at: 2026-12-03
---
# Testing Patterns

**Analysis Date:** 2026-12-03

## Test Framework

**Runner:**
- Node.js built-in test runner `node:test` (no third-party test dependency).
- Node 22.18+ runs the `.ts` test files directly (`package.json` `engines.node >=22.18`; CI uses Node 24, `.github/workflows/ci.yml`).
- Config: none. The runner is driven by the `test` script in `package.json`.

**Assertion Library:**
- `node:assert/strict`, imported as `import assert from 'node:assert/strict';`. Use `assert.equal`, `assert.deepEqual`, `assert.notEqual`, `assert.ok`, `assert.throws`, and so on.

**Run Commands:**
```bash
npm test                                              # Run all tests: node --test "server/**/*.test.ts" "shared/**/*.test.ts" "src/**/*.test.ts"
node --test server/security.test.ts                   # Run one file
npm run check                                         # Type-check (tests in server/ are type-checked by server/tsconfig.json)
npm run lint                                          # Biome lint (covers test files; src/zz-* excluded)
```
- Watch mode: Not configured (`node --test --watch` is not in scripts).
- Coverage: Not configured. No coverage script or threshold.

## Test File Organization

**Location:**
- Co-located with the module under test, same directory, same basename: `server/sessions.ts` and `server/sessions.test.ts`, `shared/cron.ts` and `shared/cron.test.ts`, `src/room/room.test.ts` (covers the room's pure modules), `src/design/tag-colors.test.ts`.
- Tests are excluded from the client `tsconfig.json` (`"exclude": ["**/*.test.ts"]`) and included in `server/tsconfig.json`.

**Counts (approximate, from the repo at analysis time):**
- 91 test files in total.
- `server/`: about 52 test files (the largest area: `sessions`, `worktrees`, `claude-process`, `automata`, `security`, `browser`, `normalizer`, and more).
- `src/state/`: about 19 test files.
- `shared/`: about 13 test files.
- `src/design/`: 3; `src/lib/`: 3; `src/room/`: 1 (`room.test.ts`).

**Naming:**
- `<module>.test.ts`. No `.spec.ts` files. No `__tests__` folders.

**Structure:**
```
server/
  security.ts
  security.test.ts
  sessions.ts
  sessions.test.ts
  fixtures/
    actions-turn.jsonl
    bash-background.jsonl
    permission-allowed.jsonl
    inspect.json
    ...
shared/
  tags.ts
  tags.test.ts
src/room/
  geometry.ts ...
  room.test.ts
```

## Test Structure

**Suite Organization:**
```typescript
// server/security.test.ts
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { describe, it } from 'node:test';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { allowPhone, checkUpgrade, /* ... */ } from './security.ts';

const fakeRequest = (headers: Record<string, string>) => ({ headers }) as unknown as IncomingMessage;
const policy = loopbackPolicy([4848], 'secret-value');

describe('parseRequestUrl', () => {
  it('parses a normal target', () => {
    const url = parseRequestUrl('/pair?secret=abc');
    assert.equal(url?.pathname, '/pair');
    assert.equal(url?.searchParams.get('secret'), 'abc');
  });
});
```

**Patterns:**
- One `describe` per exported function or behaviour (`describe('parseRequestUrl', ...)`, `describe('secret and cookie', ...)`).
- `it` titles are plain-language sentences describing the behaviour: `it('creates distinct, long secrets')`, `it('matches only the exact secret')`, `it('normalises dot segments instead of passing them through')`.
- Data-driven cases are generated in a loop with the value in the title:
  ```typescript
  for (const target of ['//', '/\\', '//evil.example/ws', undefined, '', 'relative']) {
    it(`rejects ${JSON.stringify(target)} without throwing`, () => {
      assert.equal(parseRequestUrl(target), null);
    });
  }
  ```
- A comment above a regression-style case states the original failure: "These targets used to make `new URL(target, base)` throw ... and kill the bridge" (`server/security.test.ts`). Keep this style when adding a regression test.
- Top-level setup uses `before` / `after` for shared fixtures and temp dirs (`server/sessions.test.ts`), and `after` for cleanup.

**Setup and teardown:**
- Temp directories are created with `mkdtempSync(path.join(os.tmpdir(), ...))` and removed with `rmSync(dir, { recursive: true, force: true })`.
- Per-test configuration is built by a helper that accepts overrides: `setup(overrides: Partial<Config> = {}, dataDir = ..., now?: () => number, home?: ...)` (`server/sessions.test.ts`). Each call gets a fresh data directory via a counter (`data-${++counter}`).
- Shared project directories are helper functions: `const projectA = () => path.join(root, 'project-a');` (`server/sessions.test.ts`).
- The Windows CI runner uses a short 8.3 temp path; CI sets `TEMP` and `TMP` to `runner.temp` (`.github/workflows/ci.yml`). Tests that build paths must not assume `os.tmpdir()` is already a long path.

## Mocking

**Framework:** No mocking library. Use hand-built fakes and the built-in `mock` from `node:test`.

**Patterns:**
- **Fake request objects** are cast from plain data:
  ```typescript
  const fakeRequest = (headers: Record<string, string>) => ({ headers }) as unknown as IncomingMessage;
  ```
- **Fake time** with `node:test` timers (`server/sessions.test.ts`):
  ```typescript
  mock.timers.enable({ apis: ['setTimeout'] });
  // ... start the thing under test
  mock.timers.tick(2 * 3_600_000 + 59_000);
  mock.timers.reset();
  ```
  Always call `mock.timers.reset()` when done. Only `mock` in the codebase is for timers.
- **Injected clocks and dependencies:** modules accept a `now` function or config object rather than reaching for globals, so tests pass a fixed clock: `setup(overrides, dataDir, now?, home?)`.
- **Fake external CLIs:** tests do not call the real `claude`, `git` into a real remote, `open`, or Chrome. They use a fake executable that replays recorded output (`server/fixtures/*.jsonl`), and a fake `open` (see `docs/ARCHITECTURE.md`, section on verification notes).

**What to Mock:**
- The Claude Code CLI: replay captured `stream-json` output from `server/fixtures/`.
- Time: inject `now` or use `mock.timers` for scheduled behaviour (cron, usage windows, the 20 s schedule clock described in `docs/ARCHITECTURE.md`).
- Network and browser launchers: not called in tests; represent them as values or fakes.

**What NOT to Mock:**
- Pure logic (`shared/*.ts`, `src/room/*.ts`, `src/state/*.ts`). Test it directly with real values.
- The file system when the code under test is about file behaviour (`server/security.test.ts` writes and checks the 0600 secret file with real temp files, `statSync`).
- Git: worktree and branch tests run real `git` in temporary repositories.

## Fixtures and Factories

**Recorded output fixtures:**
- Location: `server/fixtures/`.
- Format: `*.jsonl` (one JSON event per line) for Claude Code `stream-json` turns, and `inspect.json` for the inspector. These are real `claude -p` outputs with personal data removed.
- Loader pattern (`server/sessions.test.ts`):
  ```typescript
  const fixtureLines = (fixture: string) =>
    readFileSync(new URL(`./fixtures/${fixture}.jsonl`, import.meta.url), 'utf8').split('\n')...;
  ```
- Read fixtures through `import.meta.url`, never a relative cwd path.
- When the Claude CLI output format changes, regenerate fixtures (rule in `CLAUDE.md`).

**Inline test data:**
- Small objects and literal strings are defined in the test file near their use (for example `const goodHeaders = { host: '127.0.0.1:4848', origin: 'http://127.0.0.1:4848', cookie: '...' }` in `server/security.test.ts`).
- Shared test constants go at the top of the file.

**Location:**
- Recorded fixtures: `server/fixtures/`.
- Factories: none as a separate module. Helpers are local to each test file.

## Coverage

**Requirements:** None enforced. No coverage tool in `package.json` and no threshold in CI.

**View Coverage:**
```bash
# Not configured. Node's built-in coverage can be used ad hoc:
node --test --experimental-test-coverage "server/**/*.test.ts" "shared/**/*.test.ts" "src/**/*.test.ts"
```

## Test Types

**Unit Tests:**
- Most of the suite. Covers pure functions (parsers, tidy-ups, grid layout, cron matching, path rules, state machines) and small server modules with injected dependencies.
- Example scope: `shared/tags.test.ts` for tidy, de-duplication, and length limits; `shared/dashboard-grid.test.ts` for layout.

**Integration Tests:**
- Server-level tests with a real temp data directory and replayed CLI output: `server/sessions.test.ts`, `server/sessions-worktrees.test.ts`, `server/worktrees.test.ts` (real `git` in temp repos), `server/http.test.ts`, `server/browser-recovery.test.ts`, `server/mcp.test.ts`.
- Desktop shell: `server/desktop.test.ts`.

**Type checks as tests:**
- `npm run check` type-checks client, server, and desktop code. It runs in CI on Ubuntu, macOS, and Windows.

**E2E Tests:**
- Not used. No Playwright, Cypress, or browser-driven test runs in `package.json` or CI. Browser-automation code in `server/browser.ts` and `server/shared-browser.ts` is product functionality, not test tooling.

## CI Pipeline

`.github/workflows/ci.yml` runs on every `push` and `pull_request`, on a matrix of `ubuntu-latest`, `macos-latest`, `windows-latest` (fail-fast off), Node 24, `npm ci --ignore-scripts`:
1. `npm run check`
2. `npm run lint`
3. `npm test` (with `TEMP` / `TMP` set to `runner.temp`)
4. `npm run build`
5. Windows only: `npm run app:build` and `electron-builder --win`, artifacts uploaded.

## Common Patterns

**Async Testing:**
Use `async` functions with `await` in `it`. Assertions stay in the test body:
```typescript
it('reads the session log', async () => {
  const result = await someAsyncCall(...);
  assert.equal(result.code, 0);
});
```

**Error Testing:**
Use `assert.throws` for synchronous throws, and `assert.equal(result, null)` or `assert.equal(result.code, ...)` for the non-throwing contracts used across the codebase:
```typescript
assert.equal(parseRequestUrl(target), null); // never throws
```
For domain error classes, assert the class with `assert.throws(() => fn(), TrustNeeded)` or check `instanceof`.

**Timers:**
```typescript
mock.timers.enable({ apis: ['setTimeout'] });
// ... run code that schedules work
mock.timers.tick(ms);
mock.timers.reset();
```

**Temp repos and files:**
```typescript
const base = mkdtempSync(path.join(os.tmpdir(), 'openspace-'));
after(() => rmSync(base, { recursive: true, force: true }));
```

## Where to Add a New Test

- Pure logic in `shared/`: `shared/<name>.test.ts`, next to the module.
- Server module: `server/<name>.test.ts`, next to it. Use `setup()`-style helpers and a temp directory.
- Client pure logic: `src/state/<name>.test.ts` or `src/room/<name>.test.ts`. Keep it free of DOM.
- Add new recorded CLI output to `server/fixtures/` (cleaned of personal data).
- Run `npm test`, `npm run check`, and `npm run lint` before committing.

---

*Testing analysis: 2026-12-03*
