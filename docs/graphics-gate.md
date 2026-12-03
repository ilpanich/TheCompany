# Graphics gate (SHELL-03)

TheCompany shows its pixel-art office in a Tauri 2 window, which on Linux renders through WebKitGTK. Before the Rust port starts, this gate decides whether WebKitGTK is fast enough on the target hardware (a hybrid AMD plus NVIDIA RTX 5070 laptop) or whether the project must move to another web engine.

This file is written criteria first. The sections up to and including "Procedure" are fixed before any measurement exists. The sections after it ("Machine and driver", "Results", "Mitigations applied", "Observations", "Decision") start empty and are filled by later plans. The criteria are committed in their own commit, before any result, so the git history shows that the criteria came first (decisions D-04 and D-10).

## Criteria

A run passes when all of the following hold:

- Measured over 60 seconds, starting after a 10 second warm-up (the first 10 seconds are discarded).
- The frame interval p95 is at most 80 ms.
- The median frame rate is at least 14 fps. Median fps is `1000 / p50`, where p50 is the median frame interval in milliseconds.
- The room shows 20 sessions, as defined below.

The frame interval is the time between two consecutive calls of the room's `frame()` function, measured with `performance.now()` (`src/room/RoomView.tsx`). The room targets about 15 frames per second, so 14 fps leaves a small margin and 80 ms is the p95 ceiling for stalls.

### What "20 sessions" means

The office has 12 seats and the break room has 24 seats. A single number of sessions would therefore mean different things in each view, so both views are measured:

- Office view: 20 live sessions, of which 12 are seated and the remaining 8 are in the overflow ("hidden") state.
- Break room view: 20 resting sessions.

Both are measured on every matrix cell. The lower result of the two views is the gate number for that cell.

`OFFICE_MAX_LIVE` defaults to 12 and would cap the live processes below 20, so every gate run sets `OFFICE_MAX_LIVE=24`.

## Load

The load is simulated, never real. No real Claude sessions are used for the gate (D-05).

- A fake `claude` executable, selected through `CLAUDE_BIN` (an absolute path, which `findClaude` accepts first), answers `--version` and replays the captured `server/fixtures/*.jsonl` streams on each user message.
- The Node server runs with the fake binary and creates 20 fake sessions. The replay runs at 20x speed (`FAKE_SPEED`).
- A load script connects over the authenticated WebSocket (pairing first for the cookie, then an `Origin` header matching the server), sends 20 `create` messages, and sends another message whenever a session returns to `wait`, so the load is continuous for the whole run.
- Fixtures are mixed across sessions (turns with edits, permission prompts, sub-agents and workflows) so the room shows a realistic range of activity.
- Environment for the run: `OFFICE_ROOTS` set to a temporary folder, `OFFICE_MAX_LIVE=24`, `OFFICE_IDLE_MINUTES` high enough that no process is released during the run.

## Matrix

Results are recorded per desktop backend and per GPU path (D-06):

| Axis | Values |
|------|--------|
| Desktop backend | KDE Plasma on Wayland; KDE Plasma on X11 |
| GPU path | default path (the integrated GPU unless the system says otherwise); forced NVIDIA PRIME offload |

Rules for the cells:

- The X11 cells must be run in a real Plasma X11 login session. Starting the app with `GDK_BACKEND=x11` under a Wayland session runs it through XWayland, which is not native X11, and NVIDIA behaviour differs. If only the XWayland variant is available, it is labelled "XWayland proxy" in the table and does not count as an X11 result.
- Forced NVIDIA PRIME offload means starting the app with `__NV_PRIME_RENDER_OFFLOAD=1`, `__GLX_VENDOR_LIBRARY_NAME=nvidia` and `__VK_LAYER_NV_optimus=NVIDIA_only`.
- Each cell is measured in both views (office and break room), giving up to 8 measured runs.
- Which GPU actually rendered is recorded as ground truth, from which `/dev/dri/renderD*` and `/dev/nvidia*` nodes the app's processes hold open. The mere presence of the NVIDIA kernel module is not evidence that NVIDIA rendered.

## Go/no-go

The decision rule is fixed in advance (D-07):

- Wayland must pass. Mitigations (below) are allowed to make it pass.
- An X11 failure is recorded as a known limitation. It is not a no-go.
- A Wayland failure, after mitigations, stops the roadmap. A decision between staying on WebKitGTK and moving to a Chromium-based engine is taken before Phase 2 starts.

## Mitigations

Three environment variables are known workarounds for WebKitGTK on NVIDIA (D-08). Their order is fixed:

1. `__NV_DISABLE_EXPLICIT_SYNC=1`
2. `WEBKIT_DISABLE_DMABUF_RENDERER=1`
3. `WEBKIT_DISABLE_COMPOSITING_MODE=1`

Rules:

- They are applied first thing in `main()`, before any GTK or WebKit initialisation, because the libraries read them at load time.
- They are applied only when NVIDIA is actually rendering and the display backend matches the one the variable addresses. They are never applied by mere presence of an NVIDIA driver, because the driver is loaded even when the integrated GPU renders, and an unconditional mitigation would slow working setups.
- Only the mitigations the gate proved necessary ship. A variable that no measurement shows to be needed is not applied.

Override. The documented compatibility escape hatch is the environment variable `THECOMPANY_GRAPHICS`, with three values:

| Value | Behaviour |
|-------|-----------|
| `auto` | detect and apply only the proven mitigations (the default) |
| `force-on` | apply the proven mitigations whatever the detection says |
| `off` | apply none |

The variable is an environment variable or configuration key only. It has no user interface in Phase 1.

## Procedure

For each matrix cell and each view:

1. Make sure the window is visible, focused and not minimised for the whole run. Browsers throttle timers in hidden windows, which would corrupt the numbers.
2. Start the Node server through the shell with the probe enabled: `THECOMPANY_FRAME_PROBE=<label>`, with a label that names the cell (backend, GPU path, view). The probe is off in normal runs and invisible: it draws nothing on screen, because any overlay would perturb the measurement.
3. Start the load (see "Load") and bring the room to the requested view with 20 sessions.
4. Let the probe discard the first 10 seconds, then record 60 seconds. At the end the page sends one report over the existing WebSocket and the server writes it as `<data dir>/graphics-gate/<label>.json` with owner-only permissions.
5. Record the report values in the "Results" table and keep the raw JSON files with the evidence.

Report fields:

| Field | Meaning |
|-------|---------|
| count | number of frame intervals in the window |
| p50, p95, p99, max | frame interval percentiles and maximum, in ms |
| median fps | `1000 / p50` |
| long intervals | number of intervals longer than twice the nominal interval |
| paint p50, p95 | duration of one paint, in ms |
| rAF gap series | gaps between `requestAnimationFrame` callbacks, recorded in parallel |
| devicePixelRatio, canvas size | rendering scale and size of the canvas |
| view | office or break room |
| session count | sessions shown |

The criteria cite the `frame()` interval. The `requestAnimationFrame` series is recorded alongside because a timer-driven loop can look healthy while the compositor drops presentation; a stall of the compositor shows only in the rAF series, so it is kept as supporting evidence and does not change the pass or fail rule.

The shell adds to the evidence the WebKitGTK version, the GTK backend (`XDG_SESSION_TYPE`, `GDK_BACKEND`), the driver version, the mitigations applied and the detection verdict.

## Machine and driver

To be filled by the measurement plan: machine model, CPU, GPUs, kernel, desktop session type, NVIDIA driver version, Mesa version, WebKitGTK version, GTK version, Tauri and WRY versions.

## Results

One row per matrix cell and view, added by the measurement plan.

| Backend | GPU path | View | Mitigations | p50 ms | p95 ms | median fps | Verdict |
|---------|----------|------|-------------|--------|--------|------------|---------|

## Mitigations applied

To be filled: which of the three variables were needed, on which cell, with the measurement that justifies each.

## Observations

To be filled. Two observations are requested explicitly:

- Whether `visibilitychange` fires on Wayland when the window is minimised or loses focus. The room pauses on `document.hidden`, and on Wayland the event may not fire; the behaviour is recorded, not fixed, in Phase 1.
- Whether a white flash appears between the `/pair` navigation and the first paint of the office.

## Decision

To be filled after the measurements: go or no-go according to the rule in "Go/no-go", with the known limitations (for example an X11 failure) listed.
