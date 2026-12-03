# Claude Code CLI contract (FORK-04)

This document records what the bridge expects from the `claude` command-line program: how it is found, how it is started, what is written to its standard input, what it writes back, and how the bridge reacts. It is written from the source of the Open Space 1.37.6 bridge (commit `e8078aa`) and is the reference for the Rust runtime port: the port must speak the same protocol.

Source files, all under `server/`:

- `claude-process.ts`: binary lookup, command line, spawn, stdin writers, stop sequence.
- `normalizer.ts`: reads every stdout line and turns it into events and callbacks.
- `session.ts`: owns one process per session, answers permission requests, sends control requests.
- `environment.ts`: the environment handed to the process.

References have the form `path:line`, taken from the commit above. Identifiers and flags are quoted exactly as in the source.

## CLI versions checked

| Version | Where it comes from |
|---------|---------------------|
| 2.1.301 | oldest version named in the source comments (`server/claude-process.ts:164`, "Notes verified against Claude Code 2.1.301") |
| 2.1.301 to 2.1.329 | range of the version tags quoted in the source comments of `claude-process.ts`, `normalizer.ts` and `docs/ARCHITECTURE.md` (for example 2.1.302 Remote Control, 2.1.318 `--chrome`, 2.1.319 `--prompt-suggestions` and the rate limit capture, 2.1.325 `switch_browser`, 2.1.329 trigger restrictions) |
| 2.1.335 | the version on the development machine of this fork, printed by `claude --version` ("2.1.335 (Claude Code)") |

2.1.335 is newer than anything the upstream authors verified. Treat behaviour on 2.1.335 as unverified until the fixtures and the golden tests of the port pass against it.

Several flags below are undocumented in `claude --help` (`--permission-prompt-tool stdio` in particular, `server/claude-process.ts:165`). They must be re-checked at every CLI update.

## Locating the binary

`findClaude(env)` (`server/claude-process.ts:97`) returns `{ path, version }` or `null`.

1. Candidate list, in order (`server/claude-process.ts:103`): `env.CLAUDE_BIN` first, then `claude` in every `PATH` entry, then `~/.local/bin`, then `~/.claude/local`, then `/opt/homebrew/bin` and `/usr/local/bin` (non-Windows).
2. Only absolute paths are kept: relative `PATH` entries are ignored, and a `CLAUDE_BIN` that is not absolute is skipped (`server/claude-process.ts:105`).
3. A candidate must exist, then answer a version probe: `readVersion(file)` runs `<file> --version` with a 15 s timeout and takes the first whitespace-separated word of the output (`server/claude-process.ts:38`). A candidate that does not answer is skipped. The first one that answers wins.
4. Terminal aliases are never consulted.

The server resolves the binary once at start (`server/index.ts:87`) and asks `claude --version` again every 10 minutes and whenever a page connects, so that a background auto-update of the CLI is noticed (`docs/ARCHITECTURE.md`, table row for `readVersion`). A session whose running process reports a different `claude_code_version` in its `system/init` message is flagged as outdated.

Other commands the bridge runs, each as a short-lived child with the whitelisted environment:

| Command | Purpose | Timeout | Source |
|---------|---------|---------|--------|
| `claude update` | update Claude Code on request of the user | 300 s | `server/claude-process.ts:51` |
| `claude auth login` | browser sign-in | 5 min | `server/claude-process.ts:56`, `:63` |
| `claude auth logout` | sign out | 30 s | `server/claude-process.ts:63` |
| `claude auth status --json` | who is signed in; signed out prints the same JSON with exit code 1 | 15 s | `server/claude-process.ts:79` |

## Spawn command

Each session runs one process, started on the first message and not before: the CLI emits its `system/init` message only after the first user message (`docs/ARCHITECTURE.md`, "Processus claude"). The command line is built by `buildClaudeArgs(options)` (`server/claude-process.ts:191`) and executed by the `ClaudeProcess` constructor (`server/claude-process.ts:402`):

```
claude -p --input-format stream-json --output-format stream-json --verbose \
  --include-partial-messages --forward-subagent-text \
  --permission-prompt-tool stdio --permission-mode <mode> \
  (--session-id <uuid> | --resume <uuid> | --resume <source> --fork-session --session-id <uuid>) \
  --name <session name> \
  [--model <m>] [--effort <e>] [--settings <json>] [--add-dir <dir>]... \
  [--mcp-config <json>...] [--agent <role>] [--allowedTools <a,b>] [--disallowedTools <rules>] \
  [--agents <json>] [--chrome] [--prompt-suggestions] [--setting-sources user] \
  [--append-system-prompt <text>]
```

The process is spawned with `cwd` set to the session folder, `stdio: ['pipe', 'pipe', 'pipe']`, `detached: true` on POSIX so that it leads its own process group, and `windowsHide: true` (`server/claude-process.ts:402`).

### Flags, in the order the bridge adds them

Always present (`server/claude-process.ts:193` to `:198`):

| Flag | Meaning |
|------|---------|
| `-p` | non-interactive (print) mode |
| `--input-format stream-json` | stdin carries one JSON object per line |
| `--output-format stream-json` | stdout carries one JSON object per line |
| `--verbose` | required by stream-json output; also yields the `system` messages |
| `--include-partial-messages` | text arrives as `stream_event` deltas, then whole as an `assistant` message |
| `--forward-subagent-text` | adds what sub-agents write to the stream under their `parent_tool_use_id` (`server/claude-process.ts:172`) |
| `--permission-prompt-tool stdio` | makes permission requests arrive as `control_request` messages. `--permission-prompts host` alone does not: the tool call is denied and a `system/permission_denied` message is sent (`server/claude-process.ts:165`) |
| `--permission-mode <mode>` | one of `auto`, `acceptEdits`, `manual`, `plan` (see below) |
| `--session-id <uuid>` | a new conversation, created with this id |
| `--resume <uuid>` | an existing conversation (`options.resume` true) |
| `--resume <source> --fork-session --session-id <uuid>` | a duplicate: copies the source conversation under a new id (`server/claude-process.ts:196`) |
| `--name <name>` | the session name; how other Claude Code sessions of the machine see this one; given at every launch so a rename shows from the next one (`server/claude-process.ts:176`) |

Conditional:

| Flag | When | Source |
|------|------|--------|
| `--model <m>` | a model was chosen | `server/claude-process.ts:199` |
| `--effort <e>` | an effort level was chosen (`EFFORTS` in `shared/protocol.ts`) | `:200` |
| `--settings <json>` | the merged settings object is not empty: the user's Claude Code settings for sessions, trigger restrictions, the `permissions.ask` rule for `switch_browser`, `ultracode: true`, `fastMode: true`. In `-p`, `fastMode` is also the opt-in for fast mode | `:208` |
| `--add-dir <dir>` | once per extra readable folder (where uploaded files are kept) | `:209` |
| `--mcp-config <json>...` | the session's Playwright server and the `open-space` MCP server; the flag takes several values after it | `:213` |
| `--agent <role>` | the session runs as a role of Claude Code (`.claude/agents/<role>.md`) | `:214` |
| `--allowedTools <a,b,...>` | rules usable without asking; includes `mcp__<server>__set_pending` and, for a run, `rename_session`, `finish_run`, `set_pending` | `:217` |
| `--disallowedTools <rules>` | `Read(//<abs>)` and `Edit(//<abs>)` for files hidden from the agent | `:218` |
| `--agents <json>` | sub-agents with a browser of their own | `:219` |
| `--chrome` | connects the claude-in-chrome server to the Claude in Chrome extension | `:220` |
| `--prompt-suggestions` | asks for `prompt_suggestion` messages after a turn | `:221` |
| `--setting-sources user` | the folder is untrusted: use the user's settings only, so the folder's hooks and `.mcp.json` servers do not start (they do with `-p` otherwise) | `:223` |
| `--append-system-prompt <text>` | only when the conversation starts (neither resume nor fork): it is recorded with a new conversation and kept as is by every later `--resume` | `:224` |

### Flags never passed

- `--tools` is never passed (`server/claude-process.ts:168`: "`--tools` is deliberately not passed"). The set of tools is whatever Claude Code offers.
- `bypassPermissions` and `dontAsk` are never offered as permission modes. The only values are the four in `PERMISSION_MODES` (`shared/protocol.ts:153`). The former `--restricted` option was removed because it removes Bash.

### Permission modes

`PERMISSION_MODES = ['auto', 'acceptEdits', 'manual', 'plan']` (`shared/protocol.ts:153`). The mode is chosen per session, `auto` by default, and is passed through `--permission-mode`. A saved session without a mode restarts as `manual` (`docs/ARCHITECTURE.md`). Whatever still needs a yes arrives as a `control_request`. A running process takes a mode change through the `set_permission_mode` control request (`server/session.ts:1153`); Claude Code takes "manual" as its "default" mode (`server/session.ts:1152`).

### Environment

The child environment is `environment` (from `buildClaudeEnvironment`, `server/environment.ts:41`), then `launch.env` (variables of this session only, for example the address of the `os-secret` helper), then fixed additions (`server/claude-process.ts:401`):

- `CLAUDE_CODE_ATTACHMENTS_BY_PATH=1`: gives Claude its `SendUserFile` tool and has it hand over file paths instead of uploading (checked with 2.1.302).
- `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION=1`, only with prompt suggestions: skips Anthropic's rollout check (checked with 2.1.311).
- `DISABLE_AUTO_COMPACT=1`, only when the settings say `autoCompactEnabled === false`: the user's own `/config` choice lives in `~/.claude.json` and wins over `--settings`.

The whitelist in `server/environment.ts:6` is an allow-list. Names passed through when set:

```
PATH HOME USER LOGNAME SHELL TMPDIR TZ
USERPROFILE HOMEDRIVE HOMEPATH USERNAME SystemRoot WINDIR ComSpec PATHEXT
APPDATA LOCALAPPDATA TEMP TMP ProgramFiles ProgramFiles(x86) ProgramW6432
CLAUDE_CODE_GIT_BASH_PATH
LANG LC_ALL LC_CTYPE TERM COLORTERM
SSH_AUTH_SOCK
XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME XDG_STATE_HOME
CLAUDE_CONFIG_DIR CLAUDE_CODE_OAUTH_TOKEN
HTTPS_PROXY HTTP_PROXY NO_PROXY https_proxy http_proxy no_proxy NODE_EXTRA_CA_CERTS SSL_CERT_FILE
```

Further rules:

- API keys are deliberately absent so the CLI always uses the signed-in subscription. Extra names come only from `OFFICE_ENV_PASSTHROUGH` (comma-separated, valid identifiers only), and any `ANTHROPIC_*` name is refused (`server/environment.ts:22`).
- `CLAUDE_CODE_ARTIFACT=1` is set for every session (`server/environment.ts:39`): `claude -p` leaves out the Artifact tools unless it is 1. It is undocumented (checked on 2.1.301), so it may be renamed or dropped.
- `PATH` loses the entries `npm start` adds: any `*/node_modules/.bin` and `node-gyp-bin` (`server/environment.ts:30`).

## Standard input

One JSON object per line, written by `write()` (`server/claude-process.ts:434`). Nothing is written once the process has exited.

### User message

`send(text, images)` (`server/claude-process.ts:440`):

```json
{ "type": "user", "message": { "role": "user", "content": [
  { "type": "text", "text": "..." },
  { "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": "..." } } ] } }
```

The text block is left out when empty (pictures may go alone). Image blocks are base64, as in the Messages API (checked with a real run). A user message written during a turn does not interrupt it: Claude Code gives it to the model at the next step of the same turn, with a single `result` and without echoing it (checked with 2.1.302). Slash commands run only between turns, so the bridge queues them.

### Interrupt

`interrupt()` (`server/claude-process.ts:464`):

```json
{ "type": "control_request", "request_id": "interrupt-<epoch ms>", "request": { "subtype": "interrupt" } }
```

### Permission answer (control_response to a `can_use_tool` request)

`answerPermission(requestId, answer)` (`server/claude-process.ts:448`):

```json
{ "type": "control_response", "response": { "subtype": "success", "request_id": "<id>",
  "response": { "behavior": "allow", "updatedInput": { }, "updatedPermissions": [ ] } } }
```

- Allow: `behavior: "allow"` and `updatedInput` (the original input, or for `AskUserQuestion` the input plus `answers`). `updatedPermissions` is present only when non-empty.
- Deny: `behavior: "deny"` with the fixed message "The user denied this action. Do something else, or ask them."
- "Always" is an allow that returns the `addRules` suggestions Claude Code proposed, with `destination` forced to `session` (`server/session.ts:1099`). Nothing is written to the user's settings files.

### Elicitation answer

`answerElicitation(requestId, answer)` (`server/claude-process.ts:455`): a `control_response` with `subtype: "success"` whose `response` is `{ "action": "accept", "content": { ... } }` or `{ "action": "decline" }`.

### Refusal of an unknown control request

`refuseControl(requestId)` (`server/claude-process.ts:460`): `{ "type": "control_response", "response": { "subtype": "error", "request_id": "<id>", "error": "Not supported by Open Space" } }`. It is sent at once for any `control_request` whose subtype is neither `can_use_tool` nor a handled `elicitation`, so that Claude Code does not wait for nothing (`server/normalizer.ts:257`, `server/session.ts:584`).

### Our own control requests

`control(request)` (`server/claude-process.ts:468`) numbers each request `<subtype>-<n>`, writes `{ "type": "control_request", "request_id": "<subtype>-<n>", "request": { ... } }` and resolves when a `control_response` with that `request_id` arrives (`subtype: "success"` resolves with `response.response`, anything else rejects with `response.error`). Such replies are intercepted before the normalizer sees them (`server/claude-process.ts:409`). On process exit every pending reply is rejected.

Subtypes the bridge sends:

| `request.subtype` | Extra fields | Used for | Source |
|-------------------|--------------|----------|--------|
| `initialize` | none | catalog probe (below) | `server/claude-process.ts:324` |
| `interrupt` | none | stop the current turn | `server/claude-process.ts:465` |
| `remote_control` | `enabled`, `name`, `keep_session_on_exit`, `reattach_session_id` | Remote Control on claude.ai/code (answer carries `session_url` and `bridge_session_id`) | `server/session.ts:660` |
| `stop_task` | `task_id` | stop a background task | `server/session.ts:723` |
| `mcp_status` | none | MCP view | `server/session.ts:739` |
| `mcp_reconnect` | `serverName` | MCP view | `server/session.ts:773` |
| `mcp_toggle` | `serverName`, `enabled` | MCP view | `server/session.ts:774` |
| `mcp_authenticate` | `serverName` (answer carries `authUrl`) | MCP view | `server/session.ts:775` |
| `get_context_usage` | `detail: "summary"` | context fill view | `server/session.ts:741` |
| `get_usage` | none | usage report | `server/session.ts:743`, `:758` |
| `set_model` | `model` (`"default"` for none) | change model on a running process | `server/session.ts:1150` |
| `apply_flag_settings` | `settings` (`effortLevel`, `fastMode`, `ultracode`, ...) | change settings on a running process | `server/session.ts:1151`, `:1162` |
| `set_permission_mode` | `mode` | change permission mode on a running process | `server/session.ts:1153` |

The binary describes every request (zod schemas with `.describe`), which is the place to look before concluding that a capability is missing in `-p` (`docs/ARCHITECTURE.md`).

### Catalog probe

`createCatalogProbe` (`server/claude-process.ts:306`) starts a process only to learn the commands and models of a folder: `claude -p --input-format stream-json --output-format stream-json --verbose --permission-prompt-tool stdio --strict-mcp-config [--setting-sources user]`, writes `{ "type": "control_request", "request_id": "catalog", "request": { "subtype": "initialize" } }`, waits for the first `control_response` (20 s timeout), reads `commands` (`name`, `description`, `argumentHint`, `aliases`) and `models` (`value`, `displayName`, `description`, `supportsEffort`, `supportedEffortLevels`, `supportsFastMode`), then terminates the process tree. Checked with 2.1.303: about 0.6 s, no API call, no conversation written. `--strict-mcp-config` keeps MCP servers from starting.

## Standard output

One JSON object per line. `readline` splits lines; blank lines, lines that are not JSON, and JSON that is not an object are dropped silently (`server/claude-process.ts:405`). A `control_response` whose `response.request_id` matches one of our pending control requests settles that request; every other message goes to `onMessage`, and `Session` passes it to `Normalizer.handle(message)` (`server/session.ts:582`). Messages from a previous process of the same session are ignored.

`Normalizer.handle` (`server/normalizer.ts:194`) switches on `message.type`:

| `type` | Handling | Callback or event |
|--------|----------|-------------------|
| `system` | by `subtype`, table below | see below |
| `assistant` | text, thinking and `tool_use` blocks become events; `usage` feeds the context counter; `message.error === "rate_limit"` with a matching text triggers the limit path | `emit`, `onContext`, `onSpend`, `onLimitHit` |
| `user` | `tool_result` blocks of known tool calls: diffs of edits, files sent, artifacts, tool output | `emit`, `onFiles`, `onArtifact`, `onChrome` |
| `stream_event` | only `content_block_delta` with a `text_delta` is passed on, as the text written so far; `content_block_start` resets it; thinking is not shown | `onPartial(who, text)` |
| `result` | end of a turn: `ok` is `!is_error && subtype === "success"`, `text` is `result`, `ms` is `duration_ms`; also `origin` (peer messages), `modelUsage[...].contextWindow`, `fast_mode_state` | `onResult`, `onContext`, `onFastMode`, `emit` (peer) |
| `rate_limit_event` | `rate_limit_info`: `status`, `resetsAt` (seconds, converted to ms when below 1e12), `rateLimitType`, `unifiedWindows` | `onQuota`, remembered for `onLimitHit` |
| `prompt_suggestion` | `suggestion` text; a suggestion starting with `!` is dropped (it would put the input in shell mode) | `onSuggestion` |
| `control_request` | see "Control requests" | `onRequest`, `onElicitation`, or returned for refusal |
| `control_cancel_request` | `request_id`: Claude Code withdrew a request | `onCancel(requestId)` |

Every message of a sub-agent carries `parent_tool_use_id`; `who` is `"chef"` for the main agent and that id for a sub-agent (`server/normalizer.ts:1`).

### `system` subtypes consumed

| `subtype` | Fields read | Effect | Source |
|-----------|-------------|--------|--------|
| `init` | `model`, `slash_commands`, `messaging_socket_path`, `session_id`, `claude_code_version`, `fast_mode_state` | `onInit({ model, commands, socket, conversationId, version })`, `onFastMode`, emits event `init` | `server/normalizer.ts:289` |
| `status` | `status === "compacting"` | `onCompacting` | `:300` |
| `compact_boundary` | `compact_metadata.trigger`, `pre_tokens`, `post_tokens` | emits `compact`, `onContext({ used })` | `:303` |
| `bridge_state` | `state` (`ready`, `connected`, `failed`, ...) | `onRemoteState` | `:310` |
| `background_tasks_changed` | `tasks[]` (the whole list each time) | `onBackground` | `:313` |
| `commands_changed` | `commands[]` | `onCommands` | `:318` |
| `task_started` | `task_type`, `task_id`, `tool_use_id` | a sub-agent woken again by `SendMessage`; also workflow agents | `:323` |
| `task_progress` | `workflow_progress[]` (`workflow_agent` rows) | workflow agents appear and leave | `:338` |
| `task_notification` | `status`, `tool_use_id`, `summary`, `handback_report`, `usage` | end of a task, sub-agents included | `:347` |
| `permission_denied` | not consumed | what Claude Code sends when `--permission-prompt-tool stdio` is missing | `server/claude-process.ts:165` |

### Control requests (Claude Code asks the bridge)

`Normalizer.controlRequest` (`server/normalizer.ts:250`):

- `request.subtype === "can_use_tool"`: a tool call waiting for the user. Fields: `request_id`, `request.tool_name`, `request.tool_use_id`, `request.input`, `request.permission_suggestions` (only the entries with `type: "addRules"` are kept). Handed to `onRequest({ requestId, who, tool, input, suggestions })`; the session shows it and later calls `answerPermission`.
- `AskUserQuestion` arrives as a `can_use_tool` request with `tool_name: "AskUserQuestion"` and `input.questions[]` (`question`, `header`, `options[{label, description}]`, `multiSelect`), available in `-p` with `--permission-prompt-tool stdio`, also in `auto` mode (checked with 2.1.301). The answer is an allow with `updatedInput: { ...input, answers: { "<question text>": "<label>" } }`, several labels joined by ", ". Limits from the Agent SDK documentation: 1 to 4 questions, 2 to 4 options each, unavailable in sub-agents.
- `request.subtype === "elicitation"`: an MCP server asking the user to confirm, fill fields, or open a URL. Handed to `onElicitation`; if the callback is not set the request is refused, which Claude Code takes as a cancel.
- Any other subtype: `handle` returns the `request_id` and the session answers with `refuseControl`.

### Limit pause

A turn stopped by the usage limit looks like this (checked with 2.1.319, `server/fixtures/rate-limit-hit.jsonl`): a `rate_limit_event` with `status: "rejected"`, `resetsAt` and `rateLimitType`, then an `assistant` message marked `error: "rate_limit"` (synthetic model), then a `result` with `is_error` whose text matches `/hit your .*limit/i` (`server/normalizer.ts:81`). The normalizer reports it once per turn through `onLimitHit` (`server/normalizer.ts:405`). `Session.onLimitHit` (`server/session.ts:333`) pauses until the event's `resetsAt`, else the reset of the last known five-hour window, else five hours; a time already past gives 15 minutes. The pause is stored (`pausedUntil` in `sessions.json`). One timer in `SessionManager` fires at the earliest pause plus `LIMIT_RESUME_DELAY_MS = 60_000` (`server/sessions.ts:49`) and `resumeAfterLimit` queues a continue message first.

### Idle release and stop

A session left in `wait` releases its process after `idleMs` (`OFFICE_IDLE_MINUTES`, default 30, `server/config.ts:8`, `:47`), extended past a planned wake-up (`server/session.ts:1298`). The release is `stop(2000)`. The session stays `wait` and the next message starts a process again with `--resume`. A process is not released while a sub-agent, a background task or Remote Control is active (`keepsProcess`).

`stop(graceMs)` (`server/claude-process.ts:491`): end stdin, after `graceMs` send `SIGTERM` to the process group, 3 s later `SIGKILL` (`KILL_AFTER_TERM_MS`). On exit the bridge also sends `SIGTERM` to the group so whatever the Bash tool left running goes with its parent (`server/claude-process.ts:427`). `"close"` is the exit signal because it fires after the output is fully read. A spawn failure (binary removed, folder gone) is reported as an exit with code 1 and the error in stderr (`server/claude-process.ts:417`). Only the last 4000 characters of stderr are kept.

## Session identity

The session id is Claude Code's own conversation id: one random UUID, passed as `--session-id` at creation and as `--resume` afterwards. A `/clear` makes Claude Code continue with a new id, reported in `system/init` as `session_id` (`conversationId`).

## Fixtures

`server/fixtures/*.jsonl` hold real stdout captured from `claude -p` and cleaned. They are the input of the normalizer tests and must be regenerated if the CLI format changes:

`actions-turn`, `automaton-run`, `automaton-run-subagent`, `bash-background`, `bash-stop-task`, `chrome-turn`, `edit-turn`, `peer-message`, `permission-allowed`, `permission-denied`, `prompt-suggestion`, `rate-limit-hit`, `simple-turn`, `subagent-background`, `subagent-forwarded`, `subagent-revived`, `workflow` (all `.jsonl`), and `inspect.json`.

The port reuses them as golden input: the Rust normalizer must produce the same events as the Node one for each.
