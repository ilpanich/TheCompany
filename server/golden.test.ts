import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { en } from './i18n/en.ts';
import { fr } from './i18n/fr.ts';
import { setServerLanguage, st } from './i18n/index.ts';
import { canonicalJson, fixtureNames, goldenFor, normalizeVolatile, replayLines } from './golden.ts';

const GOLDEN_DIR = new URL('./fixtures/golden/', import.meta.url);

/** The 1-based number of the first line where two texts differ (0 when they are equal). */
function firstDifference(actual: string, expected: string): number {
  if (actual === expected) return 0;
  const a = actual.split('\n');
  const b = expected.split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return i + 1;
  return 0;
}

describe('canonicalJson', () => {
  it('sorts object keys recursively and keeps array order', () => {
    assert.equal(canonicalJson({ b: 1, a: { d: 1, c: 2 } }), '{"a":{"c":2,"d":1},"b":1}');
    assert.equal(canonicalJson([{ z: 1, y: 2 }, 3, [{ b: 1, a: 2 }]]), '[{"y":2,"z":1},3,[{"a":2,"b":1}]]');
  });

  it('writes no spaces, drops undefined object values and keeps null', () => {
    assert.equal(canonicalJson({ a: undefined, b: null, c: 'x y' }), '{"b":null,"c":"x y"}');
  });

  it('orders integer-like keys as strings, not as numbers', () => {
    assert.equal(canonicalJson({ 10: 'a', 9: 'b', a: 'c' }), '{"10":"a","9":"b","a":"c"}');
  });
});

describe('normalizeVolatile', () => {
  it('replaces id and *Id string values with id-1, id-2 in first-seen order, reusing a placeholder for the same value', () => {
    const out = normalizeVolatile([
      { k: 'hire', id: 'toolu_a', who: 'chef' },
      { k: 'ask', requestId: 'req_9', nested: { agentId: 'toolu_a' } },
      { k: 'leave', id: 'toolu_b' },
    ]);
    assert.deepEqual(out, [
      { k: 'hire', id: 'id-1', who: 'chef' },
      { k: 'ask', requestId: 'id-2', nested: { agentId: 'id-1' } },
      { k: 'leave', id: 'id-3' },
    ]);
  });

  it('replaces at, ts, time and *At values with <time> and leaves null alone', () => {
    const out = normalizeVolatile([{ at: 5, ts: '2026-01-01', time: 1, resetsAt: 1780000000000, startedAt: null, attach: 'x' }]);
    assert.deepEqual(out, [{ at: '<time>', ts: '<time>', time: '<time>', resetsAt: '<time>', startedAt: null, attach: 'x' }]);
  });

  it('does not touch values of other keys and does not change its input', () => {
    const input = [{ k: 'say', text: 'toolu_a at noon', id: 'toolu_a' }];
    const out = normalizeVolatile(input);
    assert.deepEqual(out, [{ k: 'say', text: 'toolu_a at noon', id: 'id-1' }]);
    assert.equal(input[0].id, 'toolu_a');
  });
});

describe('goldenFor', () => {
  it('gives the same text when run twice', () => {
    assert.deepEqual(goldenFor('simple-turn'), goldenFor('simple-turn'));
    assert.deepEqual(goldenFor('subagent-revived'), goldenFor('subagent-revived'));
  });

  it('writes one parsable OfficeEvent per line, ending with a newline', () => {
    const { events } = goldenFor('simple-turn');
    assert.ok(events.endsWith('\n'));
    const lines = events.split('\n').filter(Boolean);
    assert.ok(lines.length > 0);
    for (const line of lines) assert.equal(typeof JSON.parse(line).k, 'string');
  });

  it('writes the stream as {"o":channel,"v":value} lines in emission order', () => {
    const { stream } = goldenFor('permission-allowed');
    assert.ok(stream.endsWith('\n'));
    const lines = stream.split('\n').filter(Boolean).map((line) => JSON.parse(line));
    for (const line of lines) assert.deepEqual(Object.keys(line).sort(), ['o', 'v']);
    const channels = lines.map((line) => line.o);
    assert.ok(channels.includes('request') && channels.includes('result') && channels.includes('emit'));
    assert.ok(channels.indexOf('init') < channels.indexOf('request'));
  });

  it('keeps the events as the emit lines of the stream, with the same placeholders', () => {
    const { events, stream } = goldenFor('subagent-background');
    const emitted = stream.split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((line) => line.o === 'emit').map((line) => canonicalJson(line.v));
    assert.deepEqual(events.split('\n').filter(Boolean), emitted);
  });

  it('records a refusal of handle() as an "refused" line, after what came before it', () => {
    const { stream } = replayLines([
      { type: 'system', subtype: 'init', model: 'm', slash_commands: [], session_id: 'c' },
      { type: 'control_request', request_id: 'req-x', request: { subtype: 'hook_callback' } },
    ]);
    const lines = stream.map((line) => line.o);
    assert.deepEqual(lines.slice(-1), ['refused']);
    assert.deepEqual(stream.at(-1), { o: 'refused', v: 'req-x' });
    assert.ok(lines.includes('init'));
  });

  it('is made with the English dictionary, whatever the language was before', () => {
    setServerLanguage('fr');
    assert.equal(st, fr);
    goldenFor('permission-denied');
    assert.equal(st, en);
    // the French default would put these notes in French
    assert.notEqual(st.normalizer.peerUnknown, fr.normalizer.peerUnknown);
  });
});

describe('committed goldens', () => {
  const names = fixtureNames();

  it('cover the 17 captured fixtures', () => {
    assert.equal(names.length, 17);
  });

  for (const name of names) {
    for (const kind of ['events', 'stream'] as const) {
      it(`${name}.${kind}.jsonl matches the normalizer`, () => {
        const file = new URL(`${name}.${kind}.jsonl`, GOLDEN_DIR);
        assert.ok(existsSync(file), `server/fixtures/golden/${name}.${kind}.jsonl is missing (npm run fixtures:golden)`);
        const line = firstDifference(goldenFor(name)[kind], readFileSync(file, 'utf8'));
        assert.equal(line, 0, `${name}.${kind}.jsonl drifts from the normalizer at line ${line} (npm run fixtures:golden, then review the diff)`);
      });
    }
  }

  it('have a fixture each', () => {
    const known = new Set(names);
    const orphans = readdirSync(GOLDEN_DIR).filter((file) => file.endsWith('.jsonl')).filter((file) => !known.has(file.replace(/\.(events|stream)\.jsonl$/, '')));
    assert.deepEqual(orphans, []);
  });
});
