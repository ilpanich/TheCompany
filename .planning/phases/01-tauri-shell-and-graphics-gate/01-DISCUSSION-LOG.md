# Phase 1: Tauri Shell and Graphics Gate - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-03
**Phase:** 01-tauri-shell-and-graphics-gate
**Areas discussed:** App identity, Graphics gate criteria, Tauri ↔ Node wiring, Cleanup & English pass, Adversarial rendering tests, Webview capability baseline, Repo & CI layout, Golden fixtures format

---

## App identity

| Question | Options | Selected |
|----------|---------|----------|
| Product name | TheCompany (rec) / The Company / Placeholder | TheCompany |
| Identifier | io.github.<user>.thecompany / dev.thecompany.app / own domain | io.github.ilpanich.thecompany (confirmed from the git remote) |
| Data dir | XDG from identifier (rec) / ~/.thecompany | ~/.thecompany |
| Env override | THECOMPANY_DIR (rec) / none | THECOMPANY_DIR |

**Notes:** The user chose a dotdir over the recommended XDG path.

## Graphics gate criteria

| Question | Options | Selected |
|----------|---------|----------|
| Pass bar | p95 ≤ 80 ms + median ≥ 14 fps (rec) / strict p95 ≤ 66 ms / median only | p95 ≤ 80 ms + median ≥ 14 fps |
| Load | fixture replay (rec) / real sessions / both | fixture replay |
| Desktops | daily (X11 + Wayland) / GNOME + KDE | daily: KDE Plasma (detected), X11 + Wayland |
| GPU path | both default + NVIDIA offload (rec) / NVIDIA only / dGPU-only mode | both |
| Borderline rule | Wayland must pass (rec) / either backend | Wayland must pass |
| Mitigations | auto-detect + override (rec) / auto only / manual | auto-detect + override |
| Measurement | in-app frame probe (rec) / external tool | in-app frame probe |
| Report | docs/graphics-gate.md (rec) / phase dir | docs/graphics-gate.md |

**Notes:** Environment check found an RTX 5070 **Laptop** GPU (hybrid graphics), driver 620.70.06, KDE Plasma on Wayland, and webkit2gtk-4.1 not installed.

## Tauri ↔ Node wiring

| Question | Options | Selected |
|----------|---------|----------|
| Node start | attach-or-spawn (rec) / attach only / always spawn | always spawn |
| Port clash | free loopback port (rec) / fail with error | free loopback port |
| Pairing | Rust reads secret, loads /pair (rec) / relax Origin checks | Rust reads secret, loads /pair |
| Electron | delete in Phase 1 (rec) / keep until Phase 5 | delete |
| Node data | ~/.thecompany (rec) / legacy-node subdir | ~/.thecompany |
| Dev loop | Vite in dev, dist in release (rec) / always dist | Vite in dev, dist in release |

## Cleanup & English pass

| Question | Options | Selected |
|----------|---------|----------|
| Removal | delete code (rec) / flags | delete code |
| English scope | everything user/contributor-facing (rec) / also translate CHANGELOG history / UI only | everything user/contributor-facing |
| Flow capture | scripted Playwright screenshots + notes (rec) / manual recordings | scripted |
| Order | baseline → capture → cleanup → Tauri (rec) / gate first | baseline → capture → cleanup → Tauri |

## Adversarial rendering tests

| Question | Options | Selected |
|----------|---------|----------|
| Corpus | OWASP XSS + resource abuse (rec) / XSS only | OWASP XSS + resource abuse |
| On failure | fix in Phase 1 (rec) / known-failing | fix in Phase 1 |

## Webview capability baseline

| Question | Options | Selected |
|----------|---------|----------|
| IPC for remote origin | none (rec) / minimal commands | none |

## Repo & CI layout

| Question | Options | Selected |
|----------|---------|----------|
| Layout | Cargo workspace at root (rec) / rust/ subfolder | workspace at root |
| CI | Linux-only npm + cargo (rec) / keep old matrix for npm | Linux-only |
| Toolchain | pinned stable via rust-toolchain.toml (rec) / floating | pinned |

## Golden fixtures format

| Question | Options | Selected |
|----------|---------|----------|
| Format | one golden JSONL per fixture (rec) / single JSON | one golden JSONL per fixture |

## Claude's Discretion

- Toolchain version, probe internals, how NVIDIA rendering is detected, free-port selection, name of the mitigation override key
- Sanitizer choice, extra Playwright flows, golden normalization rules, how Node is located for the dev sidecar

## Deferred Ideas

None.
