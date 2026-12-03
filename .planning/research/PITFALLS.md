# Pitfalls Research

**Domain:** Brownfield fork migration (Node/Electron to Tauri 2 + Rust) of a multi-agent coding-agent orchestrator with auto-claiming workers, multiple agent providers (Claude Code, Codex, Antigravity, OpenCode/ACP), local llama.cpp inference scheduling on one 12 GB GPU, Sage memory, and shift lifecycle
**Researched:** 2026-12-03
**Overall confidence:** MEDIUM-HIGH. Provider terms, ACP, Tauri and llama.cpp findings come from primary sources fetched on 2026-12-03. Items tagged [spike] or [verify] are inferred or unverified and must be proven on the TUXEDO/RTX 5070 machine before the roadmap relies on them.

Confidence tags used inline: **[H]** primary/official source read this session, **[M]** single issue/secondary source or partial read, **[L]** reasoned from code shape or general knowledge, not verified.

Working phase labels used in the mapping (the roadmapper may rename; they follow proposal milestones):

| Label | Scope |
|-------|-------|
| **P0** | Fork baseline, asset/licence inventory, parity captures (proposal M0) |
| **P1** | Tauri shell on Linux, transport interface, graphics/IPC spikes (M1a) |
| **P2** | Rust runtime: Claude Code session parity, process supervision, secrets, (browser port) (M1b) |
| **P3** | Company core: SQLite, offices, cards, claims, capacity, worktrees, unattended policy (M2a) |
| **P4** | Inference scheduler + OpenCode/llama.cpp (M2b) |
| **P5** | Providers: Codex, Antigravity, FreeToken/remote, restriction enforcement (M3) |
| **P6** | Sage, GSD Core, Archive, working hours/shifts (M4) |
| **P7** | Packaging (.deb/.rpm), branding, notices, trademark (can slip) |

---

## Critical Pitfalls

### Pitfall 1: Antigravity `agy acp` treated as "just another worker" when the terms require a human driving the session

**What goes wrong:** TheCompany auto-claims a card, auto-starts an `agy acp` session, or injects card context, handoff notes, a kickoff prompt or a GSD prompt into it. On consumer OAuth sign-in this is the exact use Google's maintainer says is not permitted. Result: automated abuse enforcement, rate limiting, or account suspension for the boss's personal Google account.

**Why it happens:** The product's core loop is "an eligible worker claims a card and starts". Provider restrictions get implemented as a UI hint at assignment time and are missed on the other entry points: reassign, reservation-becomes-startable, trigger fire, shift reopen, break-room resume, kickoff, "retry failed card".

**Facts [H]:**
- Maintainer reply on antigravity-cli issue #1493 (Nov 12, 2026): any interactive ACP v1 client may launch the unmodified `agy acp` "when a human user is directly driving the session". Using `agy acp` "as a backend worker inside a third-party coding agent, autonomous harness, or background orchestrator" on consumer OAuth is not permitted. Prompt generation by another agent, autonomous loop or task queue is not permitted. "There is no carve-out for single-account or personal use." Enforcement: abuse enforcement, rate limiting or suspension.
- The boundary is "how the session is driven", not UI type or per-tool-call approval. Accept-edits/auto mode inside a self-supervised session is supported.
- The open question is unanswered: whether a client that injects a system prompt and history into each human-typed turn is a "harness generating prompts". The issue was closed without a maintainer answer.
- The written Terms (antigravity.google/terms, Sec. 6) are looser than the maintainer comment: they allow running the harness unmodified, headless CLI use, and "calling it as a tool or subagent from another harness", but forbid using entitlements/OAuth tokens outside the official runtime, modifying the runtime, or using it as "a raw model proxy for an external agent loop". The terms and the maintainer comment disagree; the comment is not a contract but is the only enforcement signal available. Take the conservative reading.

**How to avoid:**
- Make drive mode a typed property of every provider connection (`interactive_only` | `unattended_allowed`) and enforce it in one Rust function, `dispatch_guard(provider, trigger_origin)`, called from every code path that can start a prompt. Property-test it: for every origin enum value, Antigravity-consumer must return `Rejected(human_required)` unless the origin is `BossTypedPrompt`.
- Never auto-insert card text, handoff notes, kickoff briefs, Sage recall output or GSD output into an Antigravity prompt. The card links to the session; the boss types the prompt. (Resolves the unanswered "system prompt injection" ambiguity by never doing it.)
- Reserve-and-notify only: a card assigned to an Antigravity worker stays `reserved` and shows "needs you". Never transitions to `running` without a boss action in the UI.
- Record `terms_checked_on` and a link per provider in code. Add a pre-release legal checkpoint in P5 and re-read the issue and terms the week of the release.
- Do not offer "use Gemini API key / Vertex" for unattended as a quiet workaround in the first release; if offered later it is a separate connection type with its own terms.

**Warning signs:** a code path that sets a session to `running` without a `BossTypedPrompt` or equivalent audit record; shift reopen "resumes" an Antigravity card; test fixtures that start an `agy` session from the scheduler.

**Phase to address:** P3 (guard type and entry-point inventory built before any provider exists), enforced in P5 (Antigravity adapter) with the legal re-check.

---

### Pitfall 2: Unattended auto-claim on a Claude subscription runs into "ordinary individual usage" and moving billing policy

**What goes wrong:** The unattended toggle for Claude Code is enabled; N workers run `claude -p` around the clock on one Pro/Max sign-in. Either the 5-hour/7-day windows are exhausted within minutes (all workers share one account), or Anthropic's policy on programmatic/automated subscription use changes and the demo's core loop stops being allowed or becomes metered.

**Facts:**
- Consumer Terms Sec. 3(7): no access "through automated or non-human means, whether through a bot, script, or otherwise", except via API key or "where we otherwise explicitly permit it" [H].
- code.claude.com/docs/en/legal-and-compliance [H]: advertised Pro/Max/Ultra limits "assume ordinary, individual usage of Claude Code and the Agent SDK". OAuth is "designed to support ordinary use of Claude Code and other native Anthropic applications". Third-party developers may not "route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users" and may not "collect, store, or intermediate Claude.ai credentials or session tokens". An end user signing in to the *unmodified* binary with their own subscription is explicitly not prevented, including on a hosting platform. The binary must not be modified; the Claude Code name/logo must not be part of the product name or logo or imply endorsement (plain-text "runs Claude Code" is fine).
- Policy volatility [M/H]: Feb 2026 Anthropic made the third-party-harness ban explicit (The Register, 2026-02-20). 2026-05-14 Anthropic announced programmatic use (Agent SDK, `claude -p`, third-party tools) would move to a separate credit from June 15 (The Register). The support article (use-the-claude-plan-usage-limits, dated 2026-10-30) now says that change was paused on June 15 and that `claude -p` and the Agent SDK "still draw from your subscription limits"; an Oct 7 update added monthly API credits usable via a Console API key. The status can flip again.
- A shared-subscription fan-out is the most likely practical failure: `rate_limit_event` (`rejected`, `resetsAt`, `unifiedWindows` `five_hour`/`seven_day`) applies to the account, not the session. Upstream ARCHITECTURE.md notes `resetsAt` can be missing or already past and `autoContinueAtUsageLimit` did not resume `-p` turns [H, local docs].

**How to avoid:**
- Keep the planned off-by-default, per-connection unattended toggle. On enable, show a plain-language dialog quoting the current rule and the date last verified; log the acknowledgement.
- Rate-limit state belongs to the *connection*, not the session. One `rejected` event pauses claims for the whole connection until `resetsAt` (fallback 15 min retry, cap 5 h), with a visible "provider paused" banner. Never loop-retry.
- Default per-connection concurrency of 1-2 for subscription sign-ins; configurable. Count it as part of capacity rules (office WIP limit is headcount, the connection cap is separate and lower).
- Never read, copy, store or proxy the provider's OAuth credential files. The runtime only spawns the CLI. The connection check must show *which auth mode is active*: `ANTHROPIC_API_KEY` in the environment silently switches the CLI to API billing; the upstream env allow-list (`server/environment.ts`) must be ported so the key is only passed when the boss chose API-key mode [M].
- Do not use "Claude", "Claude Code", Anthropic logos or the Clawd mascot (see Pitfall 17) in product name, icons or marketing.

**Warning signs:** several `claude` children alive on one connection; repeated `rate_limit_event` with `rejected` inside one hour; connection check says "signed in" but is using an API key from the shell environment.

**Phase to address:** P2 (rate-limit handling ported at connection level), P3 (unattended toggle, concurrency cap, audit), P5/P7 (terms re-check before release).

---

### Pitfall 3: Behavioural drift when porting the Claude Code stream-json session (permissions, resume, cancel, rate limits)

**What goes wrong:** The Rust adapter passes the happy path but diverges on the edges that the upstream TS code encodes: permission prompts hang, `--resume` fails, an interrupted turn leaves a half-open request, a limit hit is not recognised, or CLI updates change event shapes.

**Why it happens:** Upstream depends on undocumented behaviour that is only documented in `docs/ARCHITECTURE.md` (French, long table cells) and in `server/normalizer.ts` and `server/session.ts`, which are 600-1400-line modules with no `session.test.ts` (CONCERNS.md). Facts to preserve [H, local docs unless marked]:
- `--permission-prompt-tool stdio` is required and is absent from `claude --help`; without it tool calls are denied with `system/permission_denied`. Permission questions arrive as `control_request` `can_use_tool` (including `AskUserQuestion` with `input.questions[]`).
- The CLI only emits `init` after the first message; the process is launched on send, released after idle, resumed with `--resume <uuid>`; creation uses `--session-id`; duplicates use `--resume <src> --fork-session --session-id <new>`.
- A user message written to stdin mid-turn does not interrupt; the model sees it at the next step inside one `result`. Interrupt is a different primitive (control request).
- Rate limit: `rate_limit_event` -> synthetic assistant `error: "rate_limit"` -> `result is_error` text, detected once per turn.
- External reports [M]: an approval written to stdin for ExitPlanMode via `--permission-prompt-tool stdio` was silently ignored and the process hung (claude-code issue #39666, opened 2026-03-27, closed 2026-05-04); a Rust SDK wrapper reports that in some versions the flag did not make the CLI emit `can_use_tool` in `--print` stream-json mode, i.e. version dependent; one wrapper rejects all pending permission requests when stdin closes; an Elixir wrapper sends an interrupt control request before closing so tokens stop being spent.
- Transcript location `~/.claude/projects/<cwd with non-alphanumerics replaced by "-">/<id>.jsonl` is keyed by cwd, so `--resume` only works when launched from the same cwd the session was created in [L: Claude Code behaviour, consistent with upstream `projectFolder`; verify].

**How to avoid:**
- Differential testing, not hand-written Rust tests only: run every `server/fixtures/*.jsonl` through both the TS normalizer and the Rust normalizer and diff the resulting `OfficeEvent` streams. Keep the TS normalizer runnable (as a dev-only oracle) until parity is signed off, even though it is not shipped.
- Build a fixture-freshness script (CONCERNS.md calls this missing): spawn the installed `claude` in a temp dir, run a scripted conversation, compare the event *type set* to the checked-in fixtures; record the CLI version in each fixture name. Run it manually before every release and on any CLI update.
- Version gate in the connection check: allow-list a tested CLI range (upstream verified 2.1.301-2.1.325); warn, do not block, outside it.
- Watchdogs in the session actor: (a) any `control_request` unanswered for N minutes shows as `perm` and is surfaced; (b) a turn with zero stream events for M minutes goes to `stalled` with a one-click interrupt; (c) on stdin close, locally reject all pending requests so no future waits forever.
- Every `control_request` gets exactly one `control_response` (allow/deny/error). Make this a type-level obligation: the request handler returns a `Responder` that panics in debug if dropped unanswered.
- Persist the cwd with the session row; refuse to move or rename a worktree that has a resumable session.
- Contract tests must cover cancel mid-tool-call, cancel while a permission is pending, resume after kill -9 of the child, and a rate-limit fixture with missing and past `resetsAt`.

**Warning signs:** a pending permission that never shows in the UI; `result` events missing after interrupt; "No conversation found" on resume; the Rust build passes while a CLI minor update breaks live runs.

**Phase to address:** P2 (core of M1). Fixture-freshness script and the differential harness should be the first two tasks of P2.

---

### Pitfall 4: Orphaned agent process trees and zombies after the Rust port

**What goes wrong:** `claude`/`opencode`/`codex` children, plus the tools they spawn (shells, dev servers, MCP stdio servers, Chrome), keep running after cancel, shift close, session forget, app quit or an app crash. They keep consuming tokens and VRAM and hold worktrees. Dead children stay as zombies.

**Facts:**
- Upstream does this correctly in `server/process-tree.ts`: spawn detached, `process.kill(-pid, signal)`, SIGTERM then SIGKILL [H, local code].
- Tokio's `kill_on_drop` kills only the direct child; tokio's own test checks that a grandchild started by a shell survives. Process-group helper crates (`command-group`, `process-wrap`, `processkit`) exist for this; `processkit` uses cgroup v2 on Linux with a process-group fallback [M].
- `PR_SET_PDEATHSIG` fires when the *thread* that spawned the child exits, not the process (prctl(2)); with a multi-thread runtime or `spawn_blocking` this kills children at random [L, from man page knowledge; verify].
- A killed child still needs `wait()` to be reaped; dropping a tokio `Child` only reaps best-effort in the background [L].
- A grandchild that calls `setsid`/daemonises (dev servers, Chrome, `nohup`) escapes `killpg`.

**How to avoid:**
- Spawn every agent with `process_group(0)` (or a new session) and kill with `killpg`: SIGTERM, bounded grace (5 s), SIGKILL, then `wait()`. One `ProcessSupervisor` owns this; no other module calls `Command::spawn`.
- Persist `{pid, start_time_from_/proc/<pid>/stat, boot_id, pgid, run_id}` in SQLite at spawn. At startup, sweep rows from a previous epoch: verify pid+starttime match (to avoid PID reuse), kill the group, mark the run `orphaned`. Never trust pid alone.
- Hook Tauri exit (`RunEvent::ExitRequested`/`Exit`) and Unix signals (SIGTERM/SIGINT/SIGHUP) to call `supervisor.shutdown()`. A crash or SIGKILL cannot run hooks, so the startup sweep is the real guarantee.
- For stronger containment of daemonising descendants, evaluate a per-run transient systemd user scope or cgroup v2 [spike]; fall back to process groups if unavailable.
- Test: spawn a shell that backgrounds a `sleep 600` grandchild, cancel the run, assert no process with that session marker remains; repeat with kill -9 of the Rust app then restart.

**Warning signs:** `pgrep -f claude` after quitting the app; `<defunct>` entries; GPU memory still held after cancelling an OpenCode run.

**Phase to address:** P2 (supervisor, tests), P3 (startup sweep tied to claim/lease reconciliation), P6 (shift close uses the same path).

---

### Pitfall 5: WebKitGTK is not Chromium: blank window, silent slow canvas, GPU-path differences on the exact dev hardware (NVIDIA RTX 5070)

**What goes wrong:** The inherited room (canvas at ~15 fps, pixel art, bundled fonts) works under Electron/Chromium but under Tauri on Linux shows a blank/white window, flicker on resize, crashes on resize, or silently drops to a slow path (low FPS, input lag), and looks different (pixel scaling, text).

**Facts [H, v2.tauri.app/develop/debug/linux-graphics]:**
- On some setups, "most often NVIDIA GPUs", WebKitGTK and the driver disagree: blank window, flicker, resize crash. Console markers: `AcceleratedSurfaceDMABuf was unable to construct a complete framebuffer`, `Gdk-Message: Error 71`.
- Workarounds: `__NV_DISABLE_EXPLICIT_SYNC=1` (Wayland Error 71; no stated performance cost, try first); `WEBKIT_DISABLE_DMABUF_RENDERER=1` (loses the fast path); `WEBKIT_DISABLE_COMPOSITING_MODE=1` (disables accelerated compositing; last resort); NVIDIA drivers before 545 need `nvidia_drm.modeset=1`.
- Set variables in `main()` before the webview exists (`unsafe set_var` since Rust 2024, before other threads). Do not ship an unconditional override: it slows users on working systems.
- "WebGL and canvas content can fall back to a slow path without errors", with no env workaround; WebKitGTK masks the GPU renderer string so detection is hard.
- With DMABUF disabled, CSS `backdrop-filter: blur()` stops working (WebKit bug 280210) [M]. Upstream room rules already say "no animated blur", good.
- Webview engine = whatever WebKitGTK the distro ships (Ubuntu 22.04 vs 24.04 vs Fedora differ), so "works on my machine" does not transfer [M].

**How to avoid:**
- P1 spike with a go/no-go gate: run the real room with 20 sessions (CONCERNS.md flags this as unverified) under X11 and Wayland on the RTX 5070, record frame time p50/p95, CPU use, and the WebKit env settings needed. Pass criteria written down before the spike (for example, p95 frame time under 66 ms at the target 15 fps, no blank window, resize stable).
- Apply the env workarounds conditionally in `main()` (detect NVIDIA + Wayland/X11 by `/proc/driver/nvidia` and `XDG_SESSION_TYPE`) and expose an "Advanced: graphics compatibility mode" setting plus a documented `THECOMPANY_*` override, instead of an unconditional override.
- Cache static room layers to offscreen canvases (CONCERNS.md improvement path) before blaming the engine; set `imageSmoothingEnabled = false` and integer scale factors; test fractional scaling (Wayland 125/150%) for blurry pixel art [L].
- Bundle fonts via `@font-face` (OFL) and verify glyph metrics render the same; do not rely on system fonts.
- Contingency (only if the spike fails): evaluate a Chromium-based Tauri runtime; treat as unverified and expensive [L]. Decide in P1, not later.

**Warning signs:** first launch on the dev machine is blank; room FPS counter below 10 under WebKitGTK while idle CPU is high; resize hangs.

**Phase to address:** P1 (spike, gate, conditional env handling). Re-test on one Fedora and one Ubuntu LTS VM in P7.

---

### Pitfall 6: Streaming session events over Tauri IPC choke the webview (or arrive out of order), and screencast frames make it worse

**What goes wrong:** Partial-message streaming (`--include-partial-messages`) produces hundreds of tiny events per second per session; with several sessions the UI jank grows, memory climbs, or ordering breaks. The inherited built-in browser screencast streams JPEG frames, which are far heavier.

**Facts:**
- Third-party guidance [M]: Tauri events go through a global dispatcher and are a poor fit above ~10 events/s; `Channel` is the ordered-streaming primitive; custom protocols (`register_uri_scheme_protocol`) are the fast path for bulk/binary data but require a recent webkit2gtk (2.36+) and Tauri falls back to `postMessage` with a console warning ("IPC custom protocol failed, Tauri will now use the postMessage interface instead"). No official Linux throughput figures exist; benchmark on target distros.
- Upstream already carries a sequence-number model and per-session logs, so ordering logic exists in the client [H, local].

**How to avoid:**
- Keep the transport interface (proposal) honest: `Transport.subscribe(session) -> stream<OfficeEvent>`; implement it with a Tauri `Channel` per session or one multiplexed Channel carrying `{session, seq, event}`.
- Coalesce deltas in Rust (flush every 30-50 ms or N bytes) before they cross the IPC boundary; send full snapshots on reconnect/`log {after}` rather than replaying every delta.
- Never push screencast frames through `emit`; if the browser panel survives the demo cut, serve frames via a custom protocol or loopback WebSocket with backpressure (drop frames, newest wins).
- Add a synthetic load test in P1: replay a fixture at 20x speed into 10 sessions and check UI frame time and memory.
- Generate TS types from Rust (for example `ts-rs`/`specta`) for the event set so the client's 1161-line `src/state/sessions.ts` does not drift from the Rust wire format [L].

**Warning signs:** UI frame time rises with the number of open sessions; seq gaps; heap growth while a session streams.

**Phase to address:** P1 (transport abstraction + load test), P2 (coalescing in Rust).

---

### Pitfall 7: Tauri capabilities and the webview trust boundary: untrusted agent output reaching privileged commands

**What goes wrong:** Markdown or diff text from an agent contains active HTML/script; in Electron that was "an XSS in the page that controls sessions", in Tauri it can reach every registered command. A broad capability file (`windows: ["*"]`, plugin `shell`/`fs` enabled for the UI, `withGlobalTauri`) turns a rendering bug into command execution.

**Facts [H, v2.tauri.app/security/capabilities]:**
- Unless commands are restricted via `AppManifest::commands`, all registered commands are callable from every window and webview. Capabilities are scoped by window label (not title); a webview in several capabilities gets the union; `windows: ["*"]` is every window.
- Remote URLs are off by default; on Linux and Android Tauri "is unable to distinguish between requests from an embedded `<iframe>` and the window itself", so a remote-URL permission reaches iframes there. Capabilities do not protect against too-lax scopes or incorrect checks inside your command code.
- CONCERNS.md: `dangerouslySetInnerHTML` in `src/command/Prose.tsx` and `DiffBlock.tsx` relies on `markdown.ts`/`highlight.ts` escaping, with no adversarial tests [H, local].
- Upstream auth model (cookie pairing + Host + Origin allow-list) breaks in the first Tauri step: the webview origin is `tauri://localhost` (or `http://tauri.localhost`), not `http://127.0.0.1:port`; whether `ws://127.0.0.1` from that origin passes CSP/mixed-content on WebKitGTK is unverified [spike].

**How to avoid:**
- Expose few, coarse, typed commands (`start_session(card_id)`, `answer_permission(id, decision)`), never generic `spawn`, `read_file`, `run`. The UI does not get the shell or fs plugins. Validate every argument in Rust (paths through the `paths.rs` realpath port).
- One capability file per window label, no wildcards, `platforms: ["linux"]`. Default-deny; add a CI test that parses `src-tauri/capabilities/*.json` and fails on `"*"`, `remote`, `shell:*`, `fs:*`.
- Strict CSP; no remote content in the main webview. The built-in browser view (if kept) is a separate window label with zero commands.
- Land the adversarial markdown/diff tests (`<img onerror>`, `javascript:` links, `</code>` injection) in P0 *before* the webview gets IPC access; this is cheap and is the highest-value test in the repo.
- P1 first step (UI against the existing Node server): decide the origin story explicitly (serve the UI from the Rust/Node loopback server, or relax Origin to the exact Tauri origin). Do not "fix" it by allowing any origin.

**Warning signs:** `capabilities/*.json` contains `core:default` plus plugin permissions "to get it working"; a command taking a path or program string from the webview.

**Phase to address:** P0 (sanitiser tests), P1 (capability baseline, origin decision), reviewed again at each phase that adds commands.

---

### Pitfall 8: Non-atomic claims and capacity checks (SQLite): double claims, WIP overshoot, `database is locked`

**What goes wrong:** Two eligible workers claim the same card, or an office with two workers runs three jobs, or claims fail randomly with `database is locked` under load. After a crash, leases linger and the card never moves.

**Facts [H, sqlite.org docs/forum]:**
- A `DEFERRED` transaction that starts with a read and later writes can fail with `SQLITE_BUSY` immediately; `busy_timeout` does not rescue a read-to-write upgrade. `BEGIN IMMEDIATE` takes the write lock at `BEGIN`, where the busy timeout does apply. WAL removes reader/writer blocking but not writer/writer contention.
- Whether `sqlx` can issue `BEGIN IMMEDIATE` per transaction was not confirmed here [verify]; `rusqlite` has `TransactionBehavior::Immediate`.

**How to avoid:**
- A single writer: one dedicated connection (actor with an `mpsc` queue) for all mutating transactions; a small pool of read-only connections. `PRAGMA journal_mode=WAL; synchronous=NORMAL; busy_timeout=5000; foreign_keys=ON` on every connection (per-connection pragmas are easy to forget on pool growth).
- `claim()` is one `BEGIN IMMEDIATE` transaction that checks and writes together: worker is free, worker has the required skills, the office's active count is below headcount (counted inside the transaction, never in application memory), card is still `queued`, provider rules pass. Never hold a transaction across an `await` that talks to an agent.
- Database-level invariants where possible: a partial unique index such as `UNIQUE(worker_id) WHERE state IN ('claimed','running')` ("one active job per worker"). Office WIP cannot be an index, so test it: a stress test with N threads/processes racing to claim, asserting both invariants after.
- Define the edge cases up front: headcount reduced (fire/shift) below active count; manual assignment of a card to a busy worker (reservation, not claim); WIP counts all projects and filters never change it.
- Leases: `{owner_epoch, pid, started_at_boot_id}`; on startup every lease from a previous epoch becomes `needs_reconcile`; verify the process (Pitfall 4), release the inference lease (Pitfall 12), set the card to `paused` with the assignee kept, and require boss review before continuing. Use monotonic/epoch counters rather than wall-clock deadlines (suspend/resume and time-zone changes break wall-clock leases).
- `tauri-plugin-single-instance` (or an exclusive flock on the DB directory): two app instances on one SQLite file otherwise defeat the single-writer design [L].
- Versioned migrations from day one; the versioned profile snapshot per hire needs a stable schema.

**Warning signs:** intermittent `database is locked`; a unit test that checks capacity with a SELECT then an UPDATE in separate transactions; cards stuck in `claimed` after restart.

**Phase to address:** P3, with the stress test as an acceptance criterion; the epoch/lease design should be written before P3 starts because P4 and P6 depend on it.

---

### Pitfall 9: llama.cpp router mode does not enforce `--models-max 1` under concurrency, and model switches are slow and visible to clients

**What goes wrong:** Two sessions on different models send requests at the same moment; the router loads both (VRAM exhausted, OOM, a child crash) or a request waits through a model load longer than the client's HTTP timeout and the agent reports failure. A "queued switch with drain" in the scheduler is bypassed by anything that talks to the router directly.

**Facts:**
- Router semantics [H, README + secondary]: starts with no model, loads on demand by the request's `"model"` field; `--models-max N` (default 4, 0 unlimited); least-recently-used model is evicted at the limit; `--models-memory-margin` unloads LRU until a new one fits; `--no-models-autoload` exists; each model is a child server process [M].
- Issue ggml-org/llama.cpp #20137 [H]: `server_models::load()` calls `unload_lru()` outside the mutex, a TOCTOU race; concurrent requests naming different models all pass and exceed `--models-max` (confirmed again by a second user on 2026-03-31). Closed as stale/not planned on 2026-05-15; a maintainer commit on 2026-03-19 references "router mode deadlock and a TOCTOU race", unconfirmed whether it fixed this. The same issue notes `-cram` is passed to each child, so host RAM for the prompt cache multiplies per loaded model.
- Slots [H, README]: `-np/--parallel` default auto; `--kv-unified` is on by default when slots are auto; `--kv-unified-per-slot N`; `--cache-ram` default 8192 MiB; `--cache-idle-slots` default on. Some builds divide `--ctx-size` by `--parallel` (non-unified), others share one pool; builds differ, check `n_ctx_seq` in logs [M].
- Switch latency: a swap is a full unload then GGUF reload; no figures found [spike].
- OpenCode's `small_model` (session-title generation) sends extra requests, to a different model if configured so; the title agent has had version-specific bugs [M]. A title or subagent request naming another model would evict the main model mid-work.

**How to avoid:**
- The scheduler is the only client of the router. Serialise model *switches* inside TheCompany: never have two in-flight requests naming different models; confirm via `GET /models` status that the target is `loaded` before dispatch; assert `loaded_count <= 1` on a timer and alarm.
- Route managed agents through a Rust loopback inference gateway (per-run bearer token -> lease). Generate the OpenCode config per run (env/config path, not the user's global config) with `baseURL` = gateway, `model` and `small_model` both set to the leased model, no second provider (guards "no silent cloud fallback").
- Lease at request granularity with model "stickiness": minimum dwell time and a max-wait for switching so alternating sessions do not thrash (a switch costs seconds and flushes KV/prompt cache) and queued switches do not starve [L, design]. Stop admitting new requests to model A once a switch to B is due, exactly as the proposal says.
- Release the lease when the HTTP stream closes or errors, not only on a final token; propagate client cancel to the upstream request (verify that llama-server aborts generation when the connection drops) [spike].
- Set `-np` explicitly and keep the scheduler's concurrency <= `-np`; otherwise requests queue invisibly inside llama-server while the scheduler thinks they run. Measure per-session context needs: agentic coding at 32k+ tokens per session on 12 GB with a 7-14B quantised model leaves little KV room for two parallel sessions; desktop compositor/WebKit GPU processes also take VRAM, so read free VRAM (`nvidia-smi`/NVML) before loading and keep a margin [spike, L].
- Treat load time as a first-class state: card shows "waiting for model X (loading)"; gateway sets generous upstream timeouts and sends SSE keep-alives so OpenCode does not time out during a load.
- Detect external load: poll `/slots` or `/metrics`; if the router has in-flight work the gateway did not issue, show "inference busy from outside TheCompany" and degrade to queueing.

**Warning signs:** two models resident in `/models`; `cudaMalloc` OOM in the router log; OpenCode runs that fail exactly on model change; request latencies that are multiples of the load time.

**Phase to address:** P4 (scheduler, gateway, OpenCode config generator). Run a P4 spike first: measure switch latency, concurrent-request behaviour with 2 models, cancellation propagation, and VRAM at target context sizes.

---

### Pitfall 10: ACP and Codex App Server are moving targets; adapters hard-wired to one spec or one CLI build break silently

**What goes wrong:** `opencode acp`, `agy acp` and `codex app-server` each implement a slightly different slice of a changing protocol. Method names, response shapes and capability flags change between CLI versions; an adapter written to one build hangs or mis-parses on the next.

**Facts:**
- ACP v2 is "Preview... not frozen" [H, agentclientprotocol.com migration guide] with breaking changes versus v1: `session/prompt` response no longer carries `stopReason` (completion arrives as `state_update` idle with reason); `session/load` removed in favour of `session/resume` with `replayFrom`; `session/set_mode` replaced by config options; `fs/*` and `terminal/*` client methods removed; on `session/cancel` clients no longer answer every pending permission (the agent cancels them); `authenticate` becomes `auth/login`; ids renamed. Version negotiation: the client sends the highest it supports; a v1-only agent may answer 1. `session/resume` was stabilised 2026-04-22 [M]. Each connection speaks exactly one negotiated version.
- OpenCode ACP [M]: permission requests from child sessions were not forwarded and hung; the `question` tool hung because `question.asked` was unhandled; `--cwd` reportedly ignored; docs say cancel rejects pending permissions and reports unfinished tool calls as failed.
- Antigravity ACP docs (the overview page) list almost nothing on supported methods, permissions, resume or cancel [H]; the detail lives on the editor-guide page (not read) [verify].
- Codex App Server [H]: WebSocket transport "experimental and unsupported" (use stdio); some methods/fields need `capabilities.experimentalApi`; schemas from `codex app-server generate-ts|generate-json-schema` are tied to the Codex version that produced them; server-initiated requests (`item/permissions/requestApproval`, `mcpServer/elicitation/request`, `tool/requestUserInput`) must be answered or the turn stalls; `turn/interrupt` ends with `interrupted`; threads unload after a grace period when the last subscriber leaves; overload errors `-32001` need exponential backoff with jitter; enterprise integrations should set a distinct `clientInfo.name`.

**How to avoid:**
- Pin `protocolVersion: 1` in `initialize` for ACP; log the negotiated version and agent `info` in the connection check; do not enable unstable/draft methods. Keep v2 behind a feature flag with its own fixtures until ACP v2 is stable.
- Internal adapter trait with a *common event set* (as the proposal says) and per-provider `capabilities()`; unsupported operations return a typed `Unsupported` that the UI explains, rather than being faked.
- Record real wire transcripts per agent per version as fixtures (same discipline as `server/fixtures`); adapter tests replay them. Commit generated Codex schemas per tested Codex version and fail CI if the installed version's schema differs.
- Every server-initiated request type is either handled or explicitly rejected with an error; add a watchdog for "request outstanding > N minutes".
- Set the working directory via `Command::current_dir` for ACP agents rather than relying on a `--cwd` flag.
- Use stdio only for Codex.

**Warning signs:** a session that goes silent after a permission or "question"; adapter code containing `unwrap()` on optional capability fields; no negotiated-version log line.

**Phase to address:** P4 (OpenCode adapter), P5 (Codex, Antigravity). Common event set designed in P2 so later adapters fit.

---

### Pitfall 11: Autonomous loops with no budget: runaway retries, handoff ping-pong, and head-of-line blocking by pending permissions

**What goes wrong:** Failed cards auto-requeue and burn the quota; Dev and QA bounce a card back and forth forever; a pending unattended permission prompt holds a worker and a WIP slot for hours while the boss is away; "always allow" answers persist and widen privileges; an auto-started session in an untrusted repo runs the repo's hooks or `.mcp.json`.

**How to avoid:**
- Per-card budgets enforced by the supervisor, not the agent: max wall-clock, max turns (confirm `claude -p --max-turns` availability in the tested CLI [verify]), max cost/tokens from `result` events; on breach, stop and mark `blocked(budget)`.
- Per-card `handoff_count` limit (for example 3 round trips between the same two offices) after which the card needs the boss; per-card `attempt` counter with exponential backoff and a hard ceiling; never auto-retry on rate-limit or policy errors, only transient process errors.
- Circuit breaker per connection: N consecutive failures or a rate-limit event stops auto-claim for that connection and notifies the boss.
- Pending permission (unattended): the session is paused, the inference slot is released (already required), the worker is held; add an escalation timer and a desktop notification (libnotify); document that when the app is closed nothing notifies. Keep "reserve and notify" as the default, as planned. Consider a per-office setting for max "waiting for boss" cards so they cannot drain the whole office.
- Permission answers are scoped to the session; never write "always allow" back into repo or user Claude settings; the unattended profile defaults to the narrowest permission mode already offered (never `bypassPermissions`/`dontAsk`).
- Port `server/trust.ts` semantics: auto-started jobs in a folder whose settings run code (hooks, `.mcp.json`) must start without those settings or stay `reserved` until the boss approves. An auto-claim must never imply that trust.
- Worktrees: serialise `git worktree add/remove/prune` per repo (one mutex per repository; git config/index locks collide), branch name = `card-<id>-attempt-<n>` and fail loudly on "branch already checked out"; a worktree does not carry `node_modules`, `.env`, ports or dev databases, so declare per-project setup hooks and allocate ports per run; do not symlink `node_modules` between worktrees [M, multiple 2026 guides]; reconcile and prune abandoned worktrees (disk hygiene); record the base SHA so QA's diff does not drift when the base moves; never move a worktree with a resumable Claude session (cwd-keyed transcripts).

**Warning signs:** the same card id with attempt > 3; usage graph flat-topping at the window limit; boss queue growing overnight with all workers `held`.

**Phase to address:** P3 (budgets, counters, worktree serialisation, trust gate), P6 (shift grace period and checkpoint behaviour).

---

### Pitfall 12: Inference lease leaks and "visible queue" lies (cancel, crash, restart, wait-for-permission)

**What goes wrong:** A cancelled, crashed or restarted run keeps its inference lease, so the GPU looks busy forever and the next model switch never happens; or the lease is released while the router is still generating; or a session waiting on a permission holds a slot.

**How to avoid:**
- Lease = row in SQLite + in-memory guard, owned by the run's actor, released in `Drop` *and* by startup reconciliation (epoch rule in Pitfall 8). A lease is only "free" once the gateway confirms the upstream stream has closed.
- Unit-test the state machine with fake clocks: cancel during queued, during load, during generation; process crash; app restart; permission pending (releases slot, keeps worker); resume (re-acquires, may queue again).
- The UI's inference queue shows position and reason ("waiting for model switch to X after N running requests drain"); log scheduler decisions in the run history so the boss can audit.
- Break room: a parked session must hold no lease; verify with a test.
- Host unavailable: cards go `blocked(inference_unavailable)` and retry; they never fall back to another provider.

**Warning signs:** lease table rows older than any live run; router busy with no active card.

**Phase to address:** P4.

---

### Pitfall 13: Prompt injection crossing agents and reaching privileged TheCompany actions

**What goes wrong:** Untrusted text (README, `AGENTS.md`/`CLAUDE.md`, web pages from the built-in browser, tool output, another agent's handoff note or card comment, Sage recall) steers an agent into calling the card interface, creating or assigning cards, toggling unattended mode, writing poisoned memory, or exfiltrating secrets. Multi-agent handoff notes are a built-in injection channel: Agent A's output becomes Agent B's context.

**Evidence [M/H]:**
- Cloud Security Alliance notes (2026-03, 2026-10-27): README injection with direct commands succeeded about 84% of the time and about 91% when the instruction sat two links away (reported by the CSA note; a secondary blog says 85%). Malicious `AGENTS.md` in a Downloads folder led an agent to install a rogue npm package (no vendor patch reported). Codex exec mode executes `AGENTS.md` content with no approval gate (Backslash Security, July 2026); NVIDIA AI Red Team reported indirect AGENTS.md injection via a malicious dependency; a malicious `CLAUDE.md` was shown to redirect API traffic; CVE-2026-48124 (Cursor ran hooks from Claude Code's settings file, fixed in 3.0.0).
- The proposal already says "treat streaming output as untrusted"; the risk is in the *new* surfaces TheCompany adds: the card-scoped publish interface, leader-created cards, handoff notes, Sage recall and GSD artifacts.

**How to avoid:**
- Capability design for the card interface: a per-run bearer token bound to `{run_id, card_id}`, validated server-side; the interface can only append a result/comment/diff to *that* card. It cannot create cards, assign, change routes, change settings, read other cards or call Sage with another project's scope.
- Agent-originated cards (leaders breaking down work) are created in a `proposed` state that auto-claim ignores until the boss confirms, at least in the first release. This closes the "injected agent files a card that another agent auto-runs" loop and also defeats the Antigravity prompt-generation rule.
- Handoff notes and comments are stored as data with author, run id and an "untrusted" flag; when injected into the next agent's prompt they are length-capped, fenced, and prefixed as quoted data, never placed in the system prompt. Strip control characters and ANSI.
- Sage recall output is treated the same way (labelled data). Recall is scoped by project and agent identity in the *server request* (not by prompt text), so injected instructions cannot widen scope.
- Egress and secrets: unattended agents use the narrowest permission profile; secrets are delivered by the existing `os-secret` masking model, not environment variables; mask minimum length (CONCERNS.md flags short-secret masking as unreliable).
- Local control endpoints (card interface, gateway) bind to loopback, require the per-run token, and check Host/Origin (DNS-rebinding). The unauthenticated Chrome DevTools port in upstream (CONCERNS.md) must not be ported as-is: Rust should use an allow-list of CDP methods and a token or Unix socket.
- Red-team fixture suite: repos with injected README/AGENTS.md asking the agent to call the card API on another card, write to Sage, read a secret. These must fail.

**Warning signs:** any agent-reachable endpoint that accepts a card id other than the run's own; agent-created cards entering `queued` directly; handoff notes pasted unframed into prompts.

**Phase to address:** P3 (card interface and proposed-card state), P6 (Sage scope), P2 (loopback/CDP rules if the browser is ported).

---

### Pitfall 14: Sage integration assumptions: enrolment approval, eventual writes, signing, fenced keys, version churn, and a port clash

**What goes wrong:** Memory silently never works because the agent identity is not approved; writes are treated as durable when they are only `proposed`; concurrent writers get fenced; a Sage upgrade changes tools; the REST client signs requests differently from the server; Sage and llama.cpp both try to use port 8080.

**Facts [H unless marked, Sage README v11.25.14 and this session]:**
- Agents must be enrolled and actively enrolled; enrolment/access reviewed in CEREBRUM. This session's own Sage MCP reported "auto-connect pending review... ask the user to open CEREBRUM and approve" until approved. Domain permissions and classification clearance also gate access.
- A written memory starts `proposed` and enters recall only after admission commits; "block inclusion does not equal memory acceptance"; issue #559 (proposed rows that never drain) is open; REST write deadline defaults to ~285.75 s (cap 10 min).
- REST requests are Ed25519-signed over method, path, body, timestamp and nonce (newer SDKs: send `X-Nonce`; the legacy nonce-less form is kept for compatibility) [M, PyPI SDK docs]. Writes on a fenced signing key return 503 with `Retry-After`, and fences survive restarts.
- MCP over HTTP requires a bearer token or OAuth; stdio is `sage-gui mcp`. Default REST/MCP/dashboard port is 8080 on 127.0.0.1; the llama.cpp server default port is also 8080 [L, general knowledge for llama.cpp; verify the local router's port].
- Frequent breaking changes: tool removal in 11.23.20 (`sage_messages_receive`), manual upgrade steps for app-v28/v29, "native shell packages are in preview". Recall hides results under a confidence floor; governance does not prove memories are true.

**How to avoid:**
- Onboarding step "Connect Sage" with an explicit "approve this agent in CEREBRUM" state and a connection check that proves a round-trip (write a probe, see it admitted, recall it) and reports `proposed`-not-admitted separately from "offline".
- Identity model decided early: one TheCompany identity with project/agent scoping encoded in domains, versus one identity per hire (each needs enrolment approval, which is friction). Prefer the former for the demo [L, design call].
- Outbox pattern: SQLite is the source of truth; a single outbox worker (one writer per signing key, which also avoids fences) writes to Sage with idempotency keys and backoff. Shift close and checkpoints never wait on Sage; the Archive shows `pending sync`, `proposed` and `admitted` as distinct states.
- Implement signing with the official test vectors from the Python SDK; contract-test the Rust signer against a real local node in CI-optional job; synchronise clocks (reject if skew is large) and generate fresh nonces.
- Pin a tested Sage version range, read the version in the connection check, and re-fetch the MCP tool list after upgrades. Choose non-default ports for both Sage and the llama.cpp router in the generated config and show the port in the connection check.
- Memory poisoning: do not auto-write raw agent output; write structured work summaries; recall is project-scoped server-side (Pitfall 13).

**Warning signs:** recall returns nothing after a successful write; 503 with `Retry-After`; two processes writing with one key; "address already in use" at startup.

**Phase to address:** P6 (Sage). Early cheap spike in P3: enrol one identity and complete one signed write plus recall so that M4 is not the first time anyone touches it.

---

### Pitfall 15: GSD Core pinning and installation side effects

**What goes wrong:** A project's GSD install drifts (`@latest`), the installer requires Node/npx on a machine where the packaged app has no Node, the installer drops hooks and agent files into the user's repo that trip the folder-trust gate, and GSD's own autonomous/parallel execution bypasses TheCompany's capacity rules.

**Facts:** `@opengsd/gsd-core` is an npm package with a per-runtime installer (`npx -y @opengsd/gsd-core@latest --claude --local` in this environment); docs describe `next` branch tutorials [M]. The proposal pins a release per project and limits M4 to planning and verification [H, proposal]. The project constraint "no Node runtime in the package" (PROJECT.md) refers to the shipped app, not the user's machine.

**How to avoid:**
- Record `gsd_version` (exact, never `latest`) per project in SQLite; run the installer with that exact version; the connection check verifies `node`/`npx` exist on the *user's* PATH and says what to install if not.
- Treat installation as a workspace mutation: show a diff preview, run it in the card's worktree, and re-run the folder-trust check afterwards because installed hooks or MCP configs run code.
- Disable GSD's self-update/`@latest` prompts in the managed project; test the pinned version in P6 on one greenfield and one brownfield kickoff, per the proposal's acceptance checks.
- Do not expose GSD's autonomous/wave execution until it is routed through the claim/capacity path (proposal already defers this). Planning sessions are ordinary sessions: they obey provider rules (Antigravity: boss-driven only).
- Link GSD artifacts (`.planning/*`) to cards by path + commit SHA, not by copying.

**Warning signs:** installer output in a repo without a recorded version; GSD spawning more sessions than office headcount.

**Phase to address:** P6.

---

### Pitfall 16: Shift close/reopen and schedules built on edge-triggered timers

**What goes wrong:** The app is suspended, closed or on a different time zone/DST boundary at close time; the "close" timer never fires, or fires twice; reopen restores a stale checkpoint; scheduled runs missed while the app was down are never caught up (or all fire at once). Upstream explicitly does not catch up missed minutes [H, local docs].

**How to avoid:**
- Compute desired state from the schedule (`is_open(now, tz, overrides)`) and reconcile on start, resume-from-suspend and every tick, instead of relying on one-shot timers. All transitions idempotent and recorded.
- Store schedules as IANA time zone + local times (`chrono-tz`); test DST transitions and a manual early close/reopen sequence.
- Close order: stop new claims -> grace period -> request provider cancel -> checkpoint (SQLite first, Sage via outbox) -> release inference lease -> mark off duty. Reopen: re-check capacity and provider rules (Pitfalls 1, 2, 9) before resuming; Antigravity waits for the boss.
- Checkpoint contains references (session id, worktree path, base SHA, next step), never credentials or full transcripts (stated constraint). Add a test that greps checkpoints for secret patterns.
- Define behaviour for "missed scheduled run": skip with a recorded outcome (default) rather than catch up.

**Phase to address:** P6.

---

### Pitfall 17: Fan-reference assets and third-party marks shipped under an MIT label

**What goes wrong:** The MIT licence does not give TheCompany or the upstream author rights to third-party characters or marks embedded in the art. Shipping them in a public OSS release invites takedowns, trademark complaints, and distro-packaging rejections. A rename pass that misses string keys leaves them in the UI.

**Verified in this repo [H, grep]:**
- `src/room/costumes.ts`: "Anime pieces from Naruto and One Piece", with i18n labels in `src/i18n/en/settings.ts` (for example "Naruto's jacket", "Zoro's bandana", "Luffy's vest", "Kakashi's headband") and `src/i18n/fr/settings.ts`; also referenced from `src/design/people-palette.ts`, `src/room/chibi.ts`, `shared/look.ts`, `src/room/room.test.ts`.
- `src/room/pet.ts`: "Clawd, Claude Code's mascot" (Anthropic's mascot), plus `shared/pets.ts`, `src/room/pet-species.ts`, `src/design/room-palette.ts`, `src/design/components.css`, i18n. Anthropic's legal page allows plain-text "runs Claude Code" but not Anthropic/Claude Code names or logos in the product, in a logo, or in a way implying endorsement [H].
- `src/room/droid-art.ts` / `shared/pets.ts`: an "astromech" droid (a franchise-specific term and silhouette) [M].
- The proposal already decides to replace "fan-reference outfits and mascots" before publication; the above is the concrete list. There may be more (festivals, wall art, `public/`): P0 must inventory everything.
- OFL fonts: keep licence files and the Reserved Font Name rules (a subset or modified font may not reuse a reserved name) [L, general OFL knowledge]. Lucide is ISC: keep the notice.

**How to avoid:**
- P0 asset inventory table: each sprite, outfit, pet, font, icon, sound, with origin, licence, and action (keep/replace/remove). Gate release on zero `unknown`.
- Replace by deleting the items and their i18n keys and tests together (the saved-look compatibility rule in `CLAUDE.md` is moot because data directories start fresh, but keep the "new traits optional with defaults" pattern for future looks).
- Generate `THIRD_PARTY_NOTICES` for Rust (`cargo-about`) and npm (`license-checker` or equivalent) and install them under `/usr/share/doc/<package>/` in both .deb and .rpm; add `cargo-deny` to CI with an explicit allow-list.
- Do not bundle provider logos/avatars (no brand assets), model weights, or CLI binaries; mention providers in plain text only. Check each Paperclip template, Cloudflare skill (Apache 2.0, NOTICE) and GSD file individually before bundling, recording source, revision and licence, as the proposal requires.
- Trademark: run TMview/EUIPO searches for "TheCompany" (Italy/EU, software class 9/42) in P0/P7, and look at "Open Space"-style names for the old brand leaking into the UI/package/identifier. "TheCompany" is a generic phrase and likely crowded; have a fallback name ready before the public release and make the product name a single build-time constant (identifier, window title, `.desktop`, package name, data dir).
- Git history still contains the removed assets; decide explicitly whether the public repo keeps them in history (upstream already publishes them) or the fork squashes, and document the rationale.

**Warning signs:** `grep -ri "naruto\|one piece\|clawd\|astromech"` returns anything in the release tree or the built `dist`; package names or window class contain "open-space".

**Phase to address:** P0 (inventory, adversarial tests), P7 (replacement, notices, trademark). The replacement is the item most likely to be forgotten when packaging slips.

---

### Pitfall 18: .deb/.rpm bundling, GUI-launched PATH, app identity and data location mistakes

**What goes wrong:** The package installs but will not run on the target distro; the app cannot find `claude`/`opencode`/`codex` when launched from the desktop menu; the dock shows a generic icon; changing the identifier later orphans user data, keyring entries and the Wayland app id.

**Facts:**
- Tauri 2 deb depends on `libwebkit2gtk-4.1-0`, `libgtk-3-0` (and `libappindicator3-1` with a tray); builds linked against 4.0 fail to install on Ubuntu 24.04; extra deps via `depends` in the deb/rpm sections; RPM signing via `TAURI_SIGNING_RPM_KEY` [M, Tauri docs via search].
- Upstream wrote that a Dock-launched app receives a bare PATH and works around it on Mac (`ARCHITECTURE.md`); the same class of problem applies on Linux when launching from `.desktop` without the shell's `~/.bashrc`/`~/.zshrc` PATH (nvm, asdf, `~/.local/bin`, cargo bin) [H local docs for mac; L for Linux, verify].
- Window/dock matching on Wayland depends on the app id matching the `.desktop` filename or `StartupWMClass` (a tao issue shows `set_app_id` in config or code; mismatches yield a generic icon) [M].

**How to avoid:**
- Build packages inside the oldest supported distro image (for example Ubuntu 22.04 for deb, a Fedora container for rpm) so glibc and webkit versions are minimums; declare per-format `depends` explicitly (names differ: `webkit2gtk4.1` on Fedora) and install-test both on a clean VM with only declared dependencies.
- Decide the reverse-DNS `identifier` and product name once, in P1, from the build-time constant (Pitfall 17). The identifier drives the app data dir, keyring service name and app id. Set the app id and `StartupWMClass` to match the `.desktop` file; verify with `WAYLAND_DEBUG=1`.
- PATH discovery: probe `$SHELL -lc 'printf %s "$PATH"'` (with timeout) and merge; always allow a manual per-agent binary path (already in the proposal); show the resolved absolute path and version in the connection check.
- Remove every Node-runtime assumption from packaging (`utilityProcess`, `out/`), and add a CI check that the installed package has no `node` binary. Note the exception that GSD's installer needs Node on the user's machine (Pitfall 15).
- Single-instance plugin (Pitfall 8). Handle "window closed while agents running": ask whether to keep running in tray or stop everything.

**Warning signs:** `dpkg -i` complaining about unmet dependencies; "claude: command not found" only when started from the menu; two dock entries.

**Phase to address:** P1 (identifier/app id decision), P2 (PATH discovery), P7 (packaging and install tests).

---

### Pitfall 19: Credential storage on Linux: no Secret Service, locked keyring, or silent in-memory fallback

**What goes wrong:** The OS credential store replacement for Electron `safeStorage` fails on headless or minimal desktops (no D-Bus Secret Service, or the login keyring is locked), or silently falls back to a non-persistent store, so keys vanish after reboot or end up in a plaintext file.

**Facts [M, keyring crate docs via search; CONCERNS.md H]:**
- The `keyring` crate's Secret Service backend needs D-Bus and a running, unlocked daemon in the same session; keyutils is headless-friendly but cleared at reboot; fallback behaviour can silently use a session keyring; all calls are synchronous and block the calling thread (matters inside an async runtime). Upstream today stores keys in memory only when no real keyring exists (`basic_text`/`unknown`) and labels it in Settings [H, CONCERNS.md].

**How to avoid:**
- Decide what actually needs OS storage: provider credentials stay in the providers' own stores (constraint); TheCompany itself needs only endpoint tokens, the Sage Ed25519 key and per-session scoped secrets. Keep that list short and explicit.
- Detect the backend at startup and show it in onboarding ("Secret Service: ok / locked / missing"); on failure, offer in-memory-for-this-session with a visible warning; never a silent plaintext file.
- Call the keyring from `spawn_blocking`; add a test with the Secret Service absent.
- Never write credentials, tokens or full transcripts to SQLite, checkpoints or the Archive (constraint); add a secret-pattern scan test over the DB after an end-to-end run.

**Phase to address:** P2.

---

### Pitfall 20: Timeline: porting the whole Node bridge (including the browser) before the demo

**What goes wrong:** M1's "Rust runtime replaces the Node bridge entirely" plus "browser CDP filter + screencast ported" competes with M2 company workflow for about 8 weeks. The upstream server is roughly 8,000+ lines in a handful of tangled modules with little test coverage on the core session class (CONCERNS.md). Browser code alone is ~1,000 lines plus a Chrome lifecycle and a deny-list CDP filter that needs redesign as an allow-list.

**How to avoid:**
- Cut the demo critical path to: Tauri shell, Claude session lifecycle in Rust, SQLite company core, claims, OpenCode + scheduler. Defer the browser port, Telegram (already out), automation-room extras and music to after the demo, even if PROJECT.md lists the browser under M1; flag this as a roadmap decision [L, schedule judgement].
- Keep the Node server runnable as an oracle and fallback until the Rust parity gate (Pitfall 3) passes; "no Node in package" is a release gate, not a development gate. This directly reduces the risk of a dead demo path.
- Split hot spots only along the line you will port (CONCERNS.md suggests splitting `session.ts`, `sessions.ts`, `protocol.ts` first): extract the pure state machine and the usage-limit logic, port those with their tests.
- Freeze the wire protocol (`shared/protocol.ts` subset) for the demo so the existing client keeps working; add new company-level messages as a separate module.
- Time-box each spike (P1 graphics, P4 scheduler, P6 Sage) to a fixed number of days with a written fallback.

**Phase to address:** Roadmap-level (phase ordering). Explicit scope decision at the start of P2.

---

## Moderate Pitfalls

### Pitfall A: Upstream CLI behaviour documented in French-only tables
**What goes wrong:** the facts needed for parity live in `docs/ARCHITECTURE.md` (French, very long table cells) and will be lost when French docs are removed.
**Prevention:** before deleting French docs, extract each CLI behaviour into an English `docs/cli-contract.md` with the CLI version and fixture name; the Rust tests reference it. **Phase:** P0.

### Pitfall B: Permission-mode defaults documented inconsistently
**What goes wrong:** `CLAUDE.md` says the mode defaults to the settings value; `ARCHITECTURE.md` says new sessions default to `auto` and legacy to `manual` (CONCERNS.md). In unattended mode the wrong default means over-permissive runs.
**Prevention:** read the code, write one table in English, and make unattended jobs use an explicit profile per agent, never an inherited default. **Phase:** P0/P3.

### Pitfall C: Auth mode confusion across providers
**What goes wrong:** connection check says "ready" when a CLI is installed but signed out, uses an API key from the environment, or uses a different account than the boss expects.
**Prevention:** connection check reports version, auth mode and account label (never tokens), capability flags, and the next action; run it on startup and before each unattended enable. **Phase:** P2-P5.

### Pitfall D: Prompt-suggestion and background-task events leak into capacity
**What goes wrong:** Claude background tasks and subagents keep a session "working" after `result` (upstream `background_tasks_changed`); a worker looks free while its process is still active, or looks busy forever.
**Prevention:** capacity uses the supervisor's view of the run (process alive + not idle-eligible), not just turn state; test with `bash-background.jsonl`. **Phase:** P3.

### Pitfall E: Local model quirks inside agent loops
**What goes wrong:** small local models loop on tool calls, emit malformed tool JSON, or exhaust context; OpenCode then retries without end.
**Prevention:** the same per-card budgets (Pitfall 11) apply to local runs; show tokens per run; start the demo with the best tool-calling model that fits 12 GB and test its prompt template (`--jinja`) in P4 [L]. **Phase:** P4.

### Pitfall F: Outbound-network rule drift
**What goes wrong:** the Rust runtime picks up a crate that phones home (update checks, telemetry), violating "no outbound calls except configured endpoints and provider CLIs".
**Prevention:** deny network in unit tests via a lint/grep allow-list (CONCERNS.md recommends this), `cargo-deny` bans, disable Tauri updater, and a CI test running the app under `unshare -n` for the offline path. **Phase:** P2, ongoing.

### Pitfall G: `claude -p --resume` after browser/CLI settings change
**What goes wrong:** relaunch paths in upstream (browser switch, tune `set_model`/`apply_flag_settings`) are subtle and untested.
**Prevention:** port only the paths used by the company flow; leave the rest behind a feature flag. **Phase:** P2.

---

## Minor Pitfalls

### Pitfall a: Rust 2024 `set_var` unsafety
Setting WebKit env vars after threads start is undefined behaviour; do it first thing in `main()` (Tauri docs). **Phase:** P1.

### Pitfall b: Biome and `node:test` tooling sprawl
Keeping `npm run check/lint/test/build` green must continue for the frontend while Rust adds `cargo clippy/test`; add one `make verify` or CI job covering both. **Phase:** P1.

### Pitfall c: i18n removal breaking key parity tests
Removing French while keeping the i18n layer: update the parity test and the `RELEASES`/What's New guard in `npm test` (it fails without entries) before deleting. **Phase:** P0.

### Pitfall d: Disk hygiene during heavy builds
Rust `target/` plus Tauri bundles are multi-GB; honour the repo owner's disk rules (`df -h` before builds, `cargo clean` after, no parallel heavy builds without 25 GB free). **Phase:** all build phases.

### Pitfall e: Documentation `.planning` in worktrees
GSD artifacts in a project repo create commit noise and merge conflicts between cards; keep `.planning/` on the planning branch or ignored per project policy. **Phase:** P6.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Check-then-act claim (SELECT count, then UPDATE) | Simpler code | Double claims, WIP overshoot, flaky demos | Never |
| Unconditional `WEBKIT_DISABLE_DMABUF_RENDERER=1` | Window works on NVIDIA | Slower rendering for everyone | Only as an opt-in compatibility mode |
| Allowing `tauri://localhost` origin as "any Origin" | Quick M1 | Drops the Origin defence | Never; allow the exact origin only |
| Calling the llama.cpp router directly from OpenCode | No gateway to write | No admission control, model thrash | Never for managed runs; fine for a manual smoke test |
| Hard-coding the provider terms in UI copy only | Fast | Misses code paths (Pitfall 1) | Never; enforce in `dispatch_guard` |
| Keeping Node server in dev as parity oracle | Slower cleanup | Extra tooling in repo | Acceptable until P2 parity gate passes; remove before P7 |
| Writing Sage inline from the session actor | Less code | Blocks shift close, 503 fences | Never; use the outbox |
| Putting all providers behind a lowest-common-denominator trait with silent no-ops | Easy UI | Hidden behaviour (cancel does nothing) | Never; typed `Unsupported` |
| Skipping fixture-freshness script | Saves a day | Silent CLI format drift (CONCERNS.md) | Only until first release candidate |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Claude Code CLI | Assume `--permission-prompt-tool stdio` is documented/stable; leave control requests unanswered; resume from another cwd | Version-gate, answer every request, persist cwd, fixture-freshness test |
| Claude subscription | Let `ANTHROPIC_API_KEY` leak from env; treat limit as session-level | Env allow-list; connection-level pause on `rate_limit_event` |
| Codex App Server | Use WebSocket transport; ignore server-initiated approval requests; reuse old schema after upgrade | stdio only; handle/reject every request type; regenerate and pin schema |
| OpenCode ACP | Rely on `--cwd`; ignore child-session permissions/`question` hang; let `small_model` hit another model | `current_dir`, watchdog, per-run generated config with one model |
| `agy acp` | Auto-dispatch or auto-inject prompts | Boss-typed prompts only, reserve-and-notify (Pitfall 1) |
| llama.cpp router | Concurrent requests for two models; assume `--models-max` is a hard guarantee; default `-cram` per child | Scheduler serialises switches; verify `/models`; set `-np` and `-cram` explicitly |
| Sage | Treat 200 as durable; one signing key with many writers; default port 8080 shared with llama.cpp | Outbox, single writer, show `proposed` vs `admitted`, choose ports |
| GSD Core | `@latest` installs; installer hooks bypass trust check | Exact pin, diff preview, re-run trust check |
| Tauri IPC | `emit` for every token; large payloads in `invoke` | `Channel` + coalescing; custom protocol/loopback WS for bulk |
| Keyring | Assume Secret Service exists/unlocked; call it on the async thread | Detect, warn, `spawn_blocking`, no silent fallback |
| Git worktrees | Concurrent `git worktree add`; shared `node_modules` symlinks; moving a worktree | Per-repo mutex, per-run ports/env, never move live worktrees |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Full-canvas redraw per frame at 15 fps in WebKitGTK | High CPU, FPS below 10, input lag | Offscreen cached static layers; measure in P1 | About 10-20 sessions/avatars on screen, or HiDPI/fractional scaling [L] |
| Delta-per-token IPC events | UI jank, memory growth | Coalesce at 30-50 ms; Channel | 3+ concurrently streaming sessions |
| One Chrome per session (upstream) | RAM exhaustion, VRAM contention with the GPU | Global cap; defer browser port | Roughly 5+ Chromes on a workstation (CONCERNS.md) |
| Model switch thrash | Latency of every request = load time | Min dwell time, switch policy, batching by model | 2+ sessions alternating models |
| Per-slot context too small / KV not fitting | Truncated context, OOM, silent quality loss | Explicit `-np`, measured ctx per session; quantised KV | 2+ parallel sessions at 32k context on 12 GB [spike] |
| Prompt cache RAM multiplying per child (`-cram`) | Host RAM pressure | Set `--cache-ram` explicitly | Multiple resident models |
| Transcript scanning for usage at startup | Slow cold start | Incremental cache already exists; keep it off the main thread | Large `~/.claude/projects` |
| Writer queue contention in SQLite | Latency spikes | Single writer actor, short transactions, no awaits inside | Dozens of events/s writing run history; batch event inserts |
| Persisting every stream delta in SQLite | DB bloat, slow Archive | Store session refs + checkpoints; keep transcripts in provider logs | Hours of unattended runs |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Webview capability `windows:["*"]`, shell/fs plugin exposed to UI | XSS becomes code execution | One capability per label, coarse typed commands, CI lint on capabilities |
| Agent-reachable endpoint without per-run token | Injected agent edits other cards or settings | Token bound to `{run, card}`, loopback, Host/Origin check |
| Agent-created cards auto-queued | Injection loop across agents | `proposed` state requiring boss confirmation |
| Handoff notes inserted unframed | Cross-agent prompt injection | Fence as quoted data, length cap, source labels |
| Auto-start in folder with hooks/`.mcp.json` | Repo code runs without consent | Port `trust.ts`; reserve instead of start |
| "Always allow" persisted into settings | Permanent privilege creep | Session-scoped only |
| Unauthenticated CDP port ported as-is | Local process drives logged-in browser | Allow-list CDP methods, token/Unix socket |
| Storing OAuth tokens/credentials in SQLite/checkpoints/Archive | Violates provider terms and leaks | Never read provider credential files; scan DB in tests |
| Short-secret masking | Secrets in logs/screenshots | Minimum secret length; masking tests |
| Pairing secret in URL (upstream `/pair?secret=`) | Secret in history/logs | If a local HTTP server remains: one-shot token exchange then redirect; prefer no HTTP server in Tauri |
| Sage memory written from untrusted output | Persistent poisoning across projects | Structured summaries; server-side project scope |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Card "reserved" with no explanation when unattended is off | Boss thinks the system is broken | Banner: "Reserved for X; unattended runs are off for this provider. Start now / Enable" |
| Inference queue invisible | "It hangs" | Show position, model being loaded, estimated drain |
| Connection check says only "failed" | Dead end at onboarding | Typed next action per failure (install, sign in, path, port, approve in CEREBRUM) |
| Rate-limit pause shown per session | Confusion about why all workers stopped | Connection-level banner with reset time |
| Pending permission only visible in-room | Missed overnight | Desktop notification + board badge + escalation timer |
| Provider restriction surfaced only at start | Late failure | Show at assignment, reassignment and trigger creation |
| Silent cloud fallback | Cost/privacy surprise | Never; blocked card with reason |
| Archive shows nothing when Sage offline | Looks lost | Show local checkpoints and "pending sync (N)" |

## "Looks Done But Isn't" Checklist

- [ ] **Rust session parity:** often missing cancel-while-permission-pending, resume after hard kill, rate-limit with missing `resetsAt` — verify with fixture diff against the TS normalizer and one manual signed-in run per CLI version.
- [ ] **Cancel:** often leaves grandchildren — verify `pgrep` of the session marker after cancel, after app quit, and after `kill -9` of the app plus restart.
- [ ] **Claims:** often tested single-threaded — verify a multi-thread/multi-process race asserting one claim per card and WIP <= headcount.
- [ ] **Restart reconciliation:** often only tests clean exit — verify DB state after `kill -9` mid-run: leases, inference slot, worktree, card state.
- [ ] **Provider restrictions:** often only checked on assign — verify reassign, trigger fire, shift reopen, break-room resume, kickoff, retry.
- [ ] **Unattended default off:** verify a fresh install never auto-starts and that the toggle writes an audit record.
- [ ] **Inference scheduler:** often tested with one model — verify two models, simultaneous requests, cancel during load, router restart, host down, `/models` shows at most 1 loaded.
- [ ] **No scheduler bypass:** verify OpenCode traffic only reaches the gateway (iptables-less check: router sees only the gateway's client) and `small_model` equals the leased model.
- [ ] **WebKitGTK rendering:** often checked on one machine — verify X11 and Wayland, NVIDIA and non-NVIDIA (or at least documented), resize, HiDPI, room FPS at 20 sessions.
- [ ] **Capabilities:** verify the built app's capability JSON has no wildcard, no shell/fs for the main window, and that markdown XSS tests pass.
- [ ] **Packaging:** verify install on a clean Ubuntu 22.04/24.04 and Fedora VM with only declared deps; icon and app id correct; agent CLIs found when launched from the menu; no `node` in the package.
- [ ] **Credentials:** verify behaviour with the Secret Service absent, locked, and present; and that no secret patterns appear in SQLite after a full run.
- [ ] **Sage offline:** verify checkpoint survives, Archive shows pending sync, shift close does not block, reconnect drains the outbox once (idempotent).
- [ ] **Licences:** verify `THIRD_PARTY_NOTICES` in both packages, upstream MIT text with both copyright lines, OFL/ISC notices, zero fan-reference assets in `dist`.
- [ ] **Network:** verify the runtime makes no outbound calls beyond configured endpoints and provider CLIs (offline run).

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Account warning/suspension (Antigravity, Claude) | HIGH | Stop auto dispatch for that provider via the connection policy flag, ship a release with the stricter guard, tell the user; nothing in-app can restore the account |
| Orphaned agent processes | LOW | Startup sweep by recorded pid+starttime; add "Stop all agents" panic button |
| Lease/claim corruption after crash | MEDIUM | Reconcile on start: mark `needs_reconcile`, release inference slots, boss reviews; a SQL repair script for stuck `claimed` rows |
| Router has 2 models resident / OOM | LOW | Gateway calls unload for the non-leased model, restarts the router child if needed, retries the lease |
| Graphics breakage on a user's machine | LOW | Documented `THECOMPANY_GRAPHICS_COMPAT=1` and settings toggle; telemetry-free diagnostic dump |
| CLI/ACP/Codex format drift | MEDIUM | Version gate warns; update fixtures and adapters; keep per-version adapters |
| Sage out of sync / fenced | LOW | Outbox retry with `Retry-After`; single writer; re-enrol identity if needed |
| Wrong identifier shipped | HIGH | Data migration of app dir, keyring entries and desktop id; avoid by deciding in P1 |
| Fan assets found after release | MEDIUM | Remove, re-release, note in CHANGELOG; repository history decision |
| Demo path dead because Node removed too early | HIGH | Keep the Node server as fallback until parity gate; branch strategy |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1 Antigravity driven by automation | P3 (guard), P5 (adapter) | Property test over all origins; manual check that an `agy` session cannot start without a typed prompt |
| 2 Claude subscription/unattended | P2, P3, P5 | Connection-level rate-limit pause test; audit log on toggle; legal re-check note dated within release week |
| 3 stream-json parity | P2 | Differential fixture diff TS vs Rust; fixture-freshness script run; manual signed-in run |
| 4 Process trees/zombies | P2, P3 | Grandchild survival test; kill -9 + restart sweep test |
| 5 WebKitGTK graphics/canvas | P1 | Written go/no-go: FPS p95 at 20 sessions on RTX 5070, X11 + Wayland |
| 6 IPC throughput | P1, P2 | Replay-at-20x load test; frame time and memory budget |
| 7 Capabilities and webview trust | P0, P1 | Sanitiser adversarial tests; CI lint on capabilities; origin decision recorded |
| 8 Atomic claims/leases | P3 | Race stress test; kill -9 reconciliation test; single-instance test |
| 9 llama.cpp router limits | P4 | Spike report; `/models` never shows 2 loaded under concurrent mixed-model requests |
| 10 ACP/Codex churn | P2 (event set), P4, P5 | Per-version wire fixtures; negotiated-version log; schema pin CI check |
| 11 Runaway loops, permissions, worktrees | P3, P6 | Budget breach tests; handoff-limit test; trust gate on auto-start; worktree race test |
| 12 Inference lease leaks | P4 | Fake-clock state-machine tests for cancel/crash/restart/permission |
| 13 Prompt injection to privileged actions | P2, P3, P6 | Red-team fixtures fail as intended; token-scope tests |
| 14 Sage integration | P3 (spike), P6 | Round-trip probe; offline outbox drain test; port conflict check |
| 15 GSD pinning | P6 | Exact version recorded; trust re-check after install; greenfield + brownfield kickoff run |
| 16 Shift lifecycle timers | P6 | Suspend/resume, DST and early-close tests; idempotent reconcile |
| 17 Fan assets/trademark | P0, P7 | Asset table with zero unknown; grep clean in release tree; TMview record |
| 18 Packaging/PATH/identity | P1, P2, P7 | Clean-VM install tests; menu-launch PATH test; app id check |
| 19 Credential storage | P2 | Tests with Secret Service absent/locked; DB secret scan |
| 20 Timeline scope | Roadmap | Demo critical-path list; Node oracle retained until parity gate |

## Sources

Primary/official (HIGH):
- Claude Code legal and compliance: https://code.claude.com/docs/en/legal-and-compliance
- Anthropic Consumer Terms (Sec. 3, automated access): https://www.anthropic.com/legal/consumer-terms
- Claude plan usage limits article (updates 2026-06-15 and 2026-10-07, dated 2026-10-30): https://support.claude.com/en/articles/15036540-use-the-claude-plan-usage-limits
- Antigravity CLI issue #1493 (maintainer clarification, 2026-11-12): https://github.com/google-antigravity/antigravity-cli/issues/1493
- Antigravity Additional Terms: https://www.antigravity.google/terms
- Antigravity ACP docs (overview): https://antigravity.google/docs/cli/acp/
- Codex App Server docs: https://learn.chatgpt.com/docs/app-server
- Sign in with ChatGPT: https://learn.chatgpt.com/cookbook/articles/sign-in-with-chatgpt
- ACP v2 migration guide: https://agentclientprotocol.com/protocol/v2/migration.md ; session resume: https://agentclientprotocol.com/announcements/session-resume-stabilized
- Tauri Linux graphics issues: https://v2.tauri.app/develop/debug/linux-graphics/
- Tauri capabilities: https://v2.tauri.app/security/capabilities/
- llama.cpp server README: https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- llama.cpp issue #20137 (router `--models-max` TOCTOU race): https://github.com/ggml-org/llama.cpp/issues/20137
- SQLite transaction docs and forum on BEGIN IMMEDIATE/busy handler: https://www3.sqlite.org/lang_transaction.html
- Sage README (v11.25.14): https://raw.githubusercontent.com/l33tdawg/sage/main/README.md
- Local repository: `.planning/PROJECT.md`, `.planning/codebase/CONCERNS.md`, `docs/ARCHITECTURE.md`, `docs/TheCompany-Project-Proposal.md`, `server/process-tree.ts`, `src/room/costumes.ts`, `src/room/pet.ts`, `src/i18n/en/settings.ts`

Secondary/community (MEDIUM, cross-checked where possible):
- The Register on third-party harness ban (2026-02-20) and programmatic billing announcement (2026-05-14): https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access , https://www.theregister.com/ai-ml/2026/05/14/anthropic-tosses-agents-into-the-api-billing-pool/5240748
- claude-code issue #39666 (ExitPlanMode via `--permission-prompt-tool stdio` hang): https://claudeissues.com/issue/39666-exitplanmode-approval-via-permission-prompt-tool-stdio-silently-ignored-process
- Rust wrappers for stream-json control requests (interrupt, pending-request rejection): https://docs.rs/claude-wrapper/0.11.0/src/claude_wrapper/duplex.rs.html
- OpenCode ACP issues (child-session permission hang, question tool hang, `--cwd`): https://github.com/anomalyco/opencode/issues/3353 and related PRs found via search
- Tokio `kill_on_drop` test, `command-group`, `process-wrap`, `processkit`: https://sources.debian.org/src/rust-tokio/1.49.0-1/tests/process_kill_on_drop.rs , https://docs.rs/crate/processkit/3.3.3
- `keyring` crate docs (Secret Service/keyutils behaviour): https://docs.rs/crate/keyring/latest
- Tauri deb dependencies and webkit2gtk-4.1: https://v2.tauri.app/blog/tauri-2-0-0-alpha-3/ , https://v2.tauri.app/distribute/debian
- Cloud Security Alliance notes on README and instruction-file injection (2026-03-17, 2026-10-27): https://labs.cloudsecurityalliance.org/research/csa-research-note-readme-instruction-injection-ai-coding-age/ , https://labs.cloudsecurityalliance.org/research/csa-research-note-agent-instruction-file-poisoning-20261027/ ; Backslash Security Codex AGENTS.md write-up; NVIDIA AI Red Team post on indirect AGENTS.md injection
- Git worktree parallel-agent guides (shared deps, ports, databases): https://developer.upsun.com/posts/ai/git-worktrees-for-parallel-ai-coding-agents and similar

Not verified (LOW; spike before relying): WebKitGTK canvas frame-rate numbers on the RTX 5070; llama.cpp switch latency and cancel propagation; 12 GB VRAM/KV sizing; `sqlx` per-transaction `BEGIN IMMEDIATE`; Linux GUI-launch PATH behaviour; Sage/llama.cpp port clash on the local setup; Tauri origin/WebSocket behaviour for `ws://127.0.0.1` from `tauri://localhost` on WebKitGTK; `claude --max-turns`; cwd-keyed `--resume`; Chromium-runtime contingency for Tauri.

---
*Pitfalls research for: Tauri 2 + Rust multi-provider coding-agent company orchestrator (brownfield fork)*
*Researched: 2026-12-03*
