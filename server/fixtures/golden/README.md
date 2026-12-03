# Golden files of the normalizer

For each captured stream `server/fixtures/<name>.jsonl` (real `claude -p` output, cleaned) there are two files here:

- `<name>.events.jsonl`: the `OfficeEvent`s the Node `Normalizer` (`server/normalizer.ts`) emits for it, one per line, in order.
- `<name>.stream.jsonl`: everything the Normalizer produced, in emission order, so permission, result and quota behaviour can be checked as well as the events. The `emit` lines of it are exactly the lines of the `.events.jsonl` file.

Phase 2 (the Rust normalizer) compares its own output with these files line by line. `server/golden.ts` makes them, `server/golden.test.ts` fails when the normalizer drifts from them, when a fixture has no golden, or when a golden has no fixture.

## Line shapes

`.events.jsonl`: one JSON object per line, an `OfficeEvent` (`shared/protocol.ts`), for example `{"k":"say","text":"pong","who":"chef"}`.

`.stream.jsonl`: one `{"o":<channel>,"v":<value>}` object per line. `o` is the channel:

| `o` | `v` |
| --- | --- |
| `emit` | the `OfficeEvent` (the same value as the line of `.events.jsonl`) |
| `init`, `commands`, `quota`, `spend`, `result`, `request`, `elicitation`, `cancel`, `context`, `remoteState`, `background`, `schedule`, `chrome`, `suggestion`, `limit` | the single argument of the callback of that name (`onInit`, `onCommands`…); `limit` is `onLimitHit` |
| `fastMode` | the reason (`onFastMode`), or `null` when Claude Code serves fast mode |
| `compacting` | `null` |
| `partial` | `{"who","text"}` |
| `files` | `{"who","caption","files","display"}` |
| `artifact` | `{"who","artifact"}` |
| `refused` | the request id `handle()` returned for a control request that must be refused |

Every optional callback is given when replaying, so an elicitation is recorded as `elicitation`, not refused.

## Canonical JSON

Each line is canonical JSON: object keys sorted (by UTF-16 code unit, so `"10"` comes before `"9"`), no spaces, array order kept, an undefined object value left out, a final newline at the end of the file. A number is written as JavaScript writes it (shortest form that reads back the same); a port must write the same digits (`spend` lines carry such doubles).

## Volatile values

The Normalizer has no clock and no randomness, so only values a capture carries are rewritten, with one placeholder map per fixture (the same for both files, so `id-3` means the same thing in each):

- a string under a key named `id` or ending in `Id` (`requestId`, `conversationId`, `agentId`…) becomes `id-1`, `id-2`… in first-seen order; the same original value keeps its placeholder. First-seen order is line by line, depth first inside a line, object keys visited in sorted order;
- a string or number under a key `at`, `ts`, `time` or ending in `At` (`resetsAt`) becomes `"<time>"`; `null` stays `null`.

Other values are left as captured: tool call ids written under other keys (`who`, `call`…) keep their value, and the `refused` value is the raw request id. A port applies the same rule to its own output before comparing.

## English dictionary

The goldens are made with the English server dictionary (`setServerLanguage('en')`), never the French default, because notes the normalizer writes into the thread (the unknown sender of a peer message, for one) come from it.

## Per-fixture options

Replayed as in `server/normalizer.test.ts`: no option for most fixtures; `subagent-revived` gets an `agentLaunch` that maps the sub-agent `a7aee1b457a5fc39d` to `{ call: 'toolu_011wextvJCeHP1eMLv9u8B19', type: 'general-purpose' }` (the launch record an earlier process of that conversation would have kept). See `FIXTURE_OPTIONS` in `server/golden.ts`.

## Regenerating

```
npm run fixtures:golden
```

Run it when the CLI format changes (new fixtures, regenerated fixtures) or when the normalizer is changed on purpose, then review the diff of these files in the same commit: a golden changes only because the behaviour changed. Running it twice leaves the files byte-identical. `server/fixtures` is excluded from Biome, so these files are not linted.
