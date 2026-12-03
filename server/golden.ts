// Golden fixtures: what the Normalizer does with every captured `claude -p` stream (server/fixtures/*.jsonl), in a form a
// Rust port can diff line by line (server/fixtures/golden/README.md). Pure and deterministic: no clock, no randomness.
import { readdirSync, readFileSync } from 'node:fs';
import { setServerLanguage } from './i18n/index.ts';
import { asJson } from './json.ts';
import { Normalizer, type AgentLaunch, type NormalizerOptions } from './normalizer.ts';

/** One thing the Normalizer produced: `o` is the channel (its callback, or "refused"), `v` what it was given. */
export interface Envelope { o: string; v: unknown }

/** Options a fixture needs to replay as it did when it was captured, the same ones the normalizer tests pass. */
export interface ReplayOptions {
  peerName?: (address: string) => string;
  agentLaunch?: (agentId: string) => AgentLaunch | null;
}

const FIXTURES = new URL('./fixtures/', import.meta.url);

/**
 * Per-fixture options. `subagent-revived` was captured from a process that resumed a conversation whose sub-agent was
 * launched by an earlier process: the launch record the session would keep is given here (server/normalizer.test.ts).
 */
export const FIXTURE_OPTIONS: Readonly<Record<string, ReplayOptions>> = {
  'subagent-revived': {
    agentLaunch: (agentId) => (agentId === 'a7aee1b457a5fc39d' ? { call: 'toolu_011wextvJCeHP1eMLv9u8B19', type: 'general-purpose' } : null),
  },
};

/**
 * The JSON of a value with object keys sorted (by UTF-16 code unit, so "10" comes before "9"), no spaces, array order
 * kept. As JSON.stringify, an undefined object value is left out and an undefined array item is null.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item === undefined ? null : item)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const parts: string[] = [];
    for (const key of Object.keys(record).sort()) {
      if (record[key] !== undefined) parts.push(`${JSON.stringify(key)}:${canonicalJson(record[key])}`);
    }
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const isIdKey = (key: string) => key === 'id' || key.endsWith('Id');
const isTimeKey = (key: string) => key === 'at' || key === 'ts' || key === 'time' || key.endsWith('At');

/**
 * Replaces what changes from one capture to another by stable placeholders: a string under a key named `id` or ending in
 * `Id` becomes "id-1", "id-2"… in first-seen order (the same original value keeps its placeholder across all `lines`),
 * and a string or number under `at`, `ts`, `time` or a key ending in `At` becomes "<time>" (null stays null). First-seen
 * order is the order of `lines`, and inside one line depth first with object keys in sorted order. Returns copies.
 *
 * The Normalizer has no clock or randomness today, so this only rewrites values the fixtures carry (a tool call id, a
 * reset time); a Rust port must apply the same rule to its own output before comparing.
 */
export function normalizeVolatile(lines: readonly unknown[]): unknown[] {
  const placeholders = new Map<string, string>();
  const walk = (value: unknown, key: string): unknown => {
    if (Array.isArray(value)) return value.map((item) => walk(item, key));
    if (value !== null && typeof value === 'object') {
      const copy: Record<string, unknown> = {};
      const record = value as Record<string, unknown>;
      for (const name of Object.keys(record).sort()) copy[name] = walk(record[name], name);
      return copy;
    }
    if (typeof value === 'string' && isIdKey(key)) {
      let placeholder = placeholders.get(value);
      if (!placeholder) { placeholder = `id-${placeholders.size + 1}`; placeholders.set(value, placeholder); }
      return placeholder;
    }
    if ((typeof value === 'string' || typeof value === 'number') && isTimeKey(key)) return '<time>';
    return value;
  };
  return lines.map((line) => walk(line, ''));
}

/** The lines of fixtures/<name>.jsonl, parsed. */
export function readFixture(name: string): unknown[] {
  return readFileSync(new URL(`${name}.jsonl`, FIXTURES), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/** The basenames of the captured streams, sorted (`inspect.json` is not one). */
export function fixtureNames(): string[] {
  return readdirSync(FIXTURES).filter((file) => file.endsWith('.jsonl')).map((file) => file.slice(0, -'.jsonl'.length)).sort();
}

/**
 * Feeds `lines` to a Normalizer and records, in emission order, everything it produces: one envelope per callback it
 * calls, and a "refused" one with the id `handle()` returns for a control request to refuse. Every optional callback is
 * given (an elicitation is recorded, not refused), so no channel is silent.
 */
export function replayLines(lines: readonly unknown[], options: ReplayOptions = {}): { stream: Envelope[] } {
  const stream: Envelope[] = [];
  const tell = (o: string, v: unknown) => { stream.push({ o, v }); };
  const bag: NormalizerOptions = {
    emit: (event) => tell('emit', event),
    onInit: (info) => tell('init', info),
    onCommands: (commands) => tell('commands', commands),
    onQuota: (quota) => tell('quota', quota),
    onSpend: (dollars) => tell('spend', dollars),
    onCompacting: () => tell('compacting', null),
    onResult: (result) => tell('result', result),
    onFastMode: (blocked) => tell('fastMode', blocked ?? null),
    onRequest: (request) => tell('request', request),
    onElicitation: (request) => tell('elicitation', request),
    onCancel: (requestId) => tell('cancel', requestId),
    onPartial: (who, text) => tell('partial', { who, text }),
    onFiles: (who, caption, files, display) => tell('files', { who, caption, files, display }),
    onArtifact: (who, artifact) => tell('artifact', { who, artifact }),
    onContext: (context) => tell('context', context),
    onRemoteState: (state) => tell('remoteState', state),
    onBackground: (tasks) => tell('background', tasks),
    onSchedule: (change) => tell('schedule', change),
    onChrome: (sight) => tell('chrome', sight),
    onSuggestion: (suggestion) => tell('suggestion', suggestion),
    onLimitHit: (hit) => tell('limit', hit),
    names: new Set(),
    peerName: options.peerName,
    agentLaunch: options.agentLaunch,
  };
  const normalizer = new Normalizer(bag);
  for (const line of lines) {
    const refused = normalizer.handle(asJson(line));
    if (refused) tell('refused', refused);
  }
  return { stream };
}

/** Replays fixtures/<name>.jsonl with the options it was captured with (FIXTURE_OPTIONS). */
export function replayFixture(name: string, options: ReplayOptions = FIXTURE_OPTIONS[name] ?? {}): { stream: Envelope[] } {
  return replayLines(readFixture(name), options);
}

/**
 * The golden files of a fixture. `stream` is every envelope of the replay (`{"o":channel,"v":value}`), in emission
 * order; `events` is the `emit` payloads of it alone, one OfficeEvent per line. Both are canonical JSON, one value per
 * line with a final newline, and normalized together so a placeholder means the same in both. Made with the English
 * dictionary: the server's French default would put French notes in the thread, and the Rust port speaks English.
 */
export function goldenFor(name: string): { events: string; stream: string } {
  setServerLanguage('en');
  const envelopes = normalizeVolatile(replayFixture(name).stream) as Envelope[];
  const lines = (values: readonly unknown[]) => values.map((value) => `${canonicalJson(value)}\n`).join('');
  return { events: lines(envelopes.filter((envelope) => envelope.o === 'emit').map((envelope) => envelope.v)), stream: lines(envelopes) };
}
