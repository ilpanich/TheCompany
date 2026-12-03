import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

const SCRIPT = path.join(import.meta.dirname, 'fake-claude.mjs');
/** The session id inside server/fixtures/simple-turn.jsonl and permission-allowed.jsonl. */
const SIMPLE_TURN_ID = 'b40531d7-8ea6-4c7f-875e-058a07dcfee9';
const PERMISSION_ID = '4fa64d0d-95f7-4105-a053-a521e22fefa7';
const PERMISSION_REQUEST = '024ff683-f1dd-4301-b969-5cc79c553503';
const TIMEOUT_MS = 5000;

type Line = Record<string, unknown>;

/** A running fake CLI with its stdout lines collected as they arrive. */
interface Fake {
  child: ChildProcessWithoutNullStreams;
  lines: Line[];
  /** Resolves with the first collected line (already seen or still to come) that satisfies the predicate. */
  next: (predicate: (line: Line) => boolean, ms?: number) => Promise<Line>;
  send: (message: unknown) => void;
}

const running: ChildProcessWithoutNullStreams[] = [];
afterEach(() => { for (const child of running.splice(0)) child.kill('SIGKILL'); });

function start(sessionId = 'sess-under-test', env: NodeJS.ProcessEnv = {}): Fake {
  const child = spawn(process.execPath, [SCRIPT, '--session-id', sessionId], { stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH, ...env } });
  running.push(child);
  const lines: Line[] = [];
  const waiting: { predicate: (line: Line) => boolean; resolve: (line: Line) => void }[] = [];
  readline.createInterface({ input: child.stdout }).on('line', (raw) => {
    const line = JSON.parse(raw) as Line;
    lines.push(line);
    for (const waiter of [...waiting]) if (waiter.predicate(line)) { waiting.splice(waiting.indexOf(waiter), 1); waiter.resolve(line); }
  });
  child.stdin.on('error', () => { /* the process ended: the test reports what it saw */ });
  return {
    child, lines,
    next: (predicate, ms = TIMEOUT_MS) => new Promise((resolve, reject) => {
      const seen = lines.find(predicate);
      if (seen) return resolve(seen);
      const timer = setTimeout(() => reject(new Error(`no matching line within ${ms} ms; saw ${lines.map((l) => l.type).join(',')}`)), ms);
      waiting.push({ predicate, resolve: (line) => { clearTimeout(timer); resolve(line); } });
    }),
    send: (message) => { child.stdin.write(`${JSON.stringify(message)}\n`); },
  };
}

const userMessage = (text: string) => ({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } });
const isResult = (line: Line) => line.type === 'result';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('fake claude', () => {
  it('prints a version line for --version and exits 0', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--version'], { encoding: 'utf8', timeout: TIMEOUT_MS });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^\d+\.\d+\.\d+/);
  });

  it('replays a named fixture with the session id replaced by the one it was started with', async () => {
    const fake = start('my-session');
    fake.send(userMessage('fixture:simple-turn@100'));
    const result = await fake.next(isResult);
    assert.equal(result.session_id, 'my-session');
    assert.equal(result.is_error, false);
    assert.ok(fake.lines.length >= 5, 'the whole turn is replayed');
    assert.ok(fake.lines.some((line) => line.type === 'system' && line.subtype === 'init'));
    assert.ok(fake.lines.every((line) => line.session_id === undefined || line.session_id === 'my-session'));
    assert.ok(!JSON.stringify(fake.lines).includes(SIMPLE_TURN_ID));
  });

  it('takes the session id from --resume as well', async () => {
    const child = spawn(process.execPath, [SCRIPT, '--resume', 'resumed-id'], { stdio: ['pipe', 'pipe', 'pipe'] });
    running.push(child);
    const lines: Line[] = [];
    readline.createInterface({ input: child.stdout }).on('line', (raw) => lines.push(JSON.parse(raw) as Line));
    child.stdin.write(`${JSON.stringify(userMessage('fixture:simple-turn@100'))}\n`);
    await sleep(800);
    assert.ok(lines.some(isResult));
    assert.ok(lines.filter((line) => line.session_id !== undefined).every((line) => line.session_id === 'resumed-id'));
  });

  it('answers a control_request from the bridge with a success control_response carrying the same request_id', async () => {
    const fake = start();
    fake.send({ type: 'control_request', request_id: 'catalog', request: { subtype: 'initialize' } });
    const reply = await fake.next((line) => line.type === 'control_response');
    const response = reply.response as Line;
    assert.equal(response.subtype, 'success');
    assert.equal(response.request_id, 'catalog');
  });

  it('pauses at a fixture permission request until the bridge answers it', async () => {
    const fake = start('perm-session');
    fake.send(userMessage('fixture:permission-allowed@100'));
    const request = await fake.next((line) => line.type === 'control_request');
    assert.equal(request.request_id, PERMISSION_REQUEST);
    assert.ok(!JSON.stringify(fake.lines).includes(PERMISSION_ID));
    await sleep(400);
    assert.ok(!fake.lines.some(isResult), 'the replay waits for the answer');
    fake.send({ type: 'control_response', response: { subtype: 'success', request_id: PERMISSION_REQUEST, response: { behavior: 'allow', updatedInput: {} } } });
    const result = await fake.next(isResult);
    assert.equal(result.session_id, 'perm-session');
  });

  it('stops the replay on interrupt and ends the turn with a result line', async () => {
    const fake = start('cancel-session');
    fake.send(userMessage('fixture:simple-turn@1'));
    await fake.next((line) => line.type === 'system');
    fake.send({ type: 'control_request', request_id: 'interrupt-1', request: { subtype: 'interrupt' } });
    const reply = await fake.next((line) => line.type === 'control_response');
    assert.equal((reply.response as Line).request_id, 'interrupt-1');
    const result = await fake.next(isResult);
    assert.equal(result.session_id, 'cancel-session');
    const count = fake.lines.length;
    await sleep(900);
    assert.equal(fake.lines.length, count, 'nothing more is written once interrupted');
    assert.ok(count < 12, 'the rest of the fixture was not replayed');
  });

  it('answers an unknown fixture name with an error result and keeps running', async () => {
    const fake = start('err-session');
    fake.send(userMessage('fixture:no-such-fixture'));
    const result = await fake.next(isResult);
    assert.equal(result.is_error, true);
    assert.equal(result.session_id, 'err-session');
    fake.send({ type: 'control_request', request_id: 'still-alive', request: { subtype: 'initialize' } });
    await fake.next((line) => line.type === 'control_response');
  });

  it('refuses a fixture name that is not plain lowercase letters, digits and dashes', async () => {
    const fake = start();
    fake.send(userMessage('fixture:../../package'));
    const result = await fake.next(isResult);
    assert.equal(result.is_error, true);
  });

  it('replays simple-turn for any other text, at the pace FAKE_SPEED gives', async () => {
    const fake = start('plain', { FAKE_SPEED: '100' });
    fake.send(userMessage('hello there'));
    const result = await fake.next(isResult);
    assert.equal(result.result, 'pong');
  });
});
