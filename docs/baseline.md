# Upstream baseline (FORK-01)

This file records the state of the upstream code that TheCompany was forked from, measured before any phase-1 change touched it. Later work (the removal pass, the English pass, the Rust port) is compared against these numbers.

## Upstream

| Field | Value |
|-------|-------|
| Project | Open Space |
| Version | 1.37.6 |
| Commit | `e8078aa` ("Open Space 1.37.6") |
| Licence | MIT (upstream text kept) |

## Identity statement

The runtime files of the fork before phase-1 execution are identical to `e8078aa`. This is measured between two pinned commits, never against `HEAD`: `49ee144` ("docs(01): UI design contract approved") is the last planning commit before any phase-1 execution, and every plan gate cites it. `HEAD` is not a stable reference, because plan 01-01 runs in the same wave (D-27) and edits `server/index.ts`.

Command run:

```bash
git diff --stat e8078aa 49ee144 -- server shared src scripts package.json
```

Result: empty output (no file under `server/`, `shared/`, `src/`, `scripts/`, nor `package.json`, differs between the two commits).

## Environment

| Field | Value |
|-------|-------|
| OS | Linux (TUXEDO OS), kernel 7.0.0-114044-tuxedo |
| Node | v26.13.0 |
| npm | 11.20.0 |
| Claude Code | 2.1.335 (`claude --version`) |
| CI Node version | 24 (`.github/workflows/ci.yml`, `actions/setup-node@v4`) |

The development machine runs a newer Node than CI. CI stays on Node 24; the code needs Node 22.18 or newer (`engines` in `package.json`).

## Method

A scratch git worktree of `e8078aa` was created outside the repository (`git worktree add --detach <scratch>/e8078aa e8078aa`). In it, `npm ci --ignore-scripts` installed the committed lockfile only (about 2 s), then the four project commands ran in this order. The worktree and its `node_modules` and `dist` were removed afterwards (`git worktree list` shows the main worktree only).

## Results

| Command | Result | Wall time | Key numbers |
|---------|--------|-----------|-------------|
| `npm run check` | pass | about 1.0 s | `tsc` for the client, server and desktop projects, no error |
| `npm run lint` | pass | about 0.4 s | Biome: "Checked 477 files", no fixes applied |
| `npm test` | pass | about 7.5 s | 1068 tests, 1065 pass, 0 fail, 3 skipped (Windows-only), 0 cancelled, 0 todo |
| `npm run build` | pass | about 0.7 s | `dist/` is 3.9 MB; main chunk `index-*.js` 1,440.71 kB (468.94 kB gzip) |

Test total line: `tests 1068, pass 1065, fail 0, skipped 3`.

The existing chunk-size warning limit in `vite.config.ts` is raised to 1500 kB upstream, so the main chunk does not warn.

## How to reproduce

```bash
git worktree add --detach "$(mktemp -d)/e8078aa" e8078aa
cd <that worktree>
npm ci --ignore-scripts
npm run check && npm run lint && npm test && npm run build
```

Remove the worktree when done (`git worktree remove --force <path>`).
