#!/usr/bin/env node
// A fake `claude` for tests and screenshots: point CLAUDE_BIN at this file (absolute path) and the bridge launches it
// like the real CLI (`claude -p --input-format stream-json --output-format stream-json ...`).
//
//   --version                   prints a version line, exits 0 (what findClaude in server/claude-process.ts checks)
//   --session-id <id> / --resume <id>
//                               the session id every replayed line carries
//   user message "fixture:<name>[@<speed>]"
//                               replays server/fixtures/<name>.jsonl, one line every 400 ms / speed
//                               (speed defaults to FAKE_SPEED, then 1). Any other text replays simple-turn.
//   control_request from the bridge
//                               answered with a success control_response (same request_id);
//                               `interrupt` also stops the running replay and ends the turn with a result line.
//   control_request inside a fixture (a permission prompt)
//                               written, then the replay waits for the control_response with that request_id.
//
// It reads no environment variable besides FAKE_SPEED and makes no network call. The fixture name is limited to
// [a-z0-9-]+ and resolved inside server/fixtures, so the text of a message can never reach another file.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const VERSION = '2.1.301 (Claude Code)';
const BASE_INTERVAL_MS = 400;
const FIXTURE_NAME = /^[a-z0-9-]+$/;
const FIXTURE_REQUEST = /^fixture:(\S*?)(?:@(\d+(?:\.\d+)?))?(?:\s|$)/;
const DEFAULT_FIXTURE = 'simple-turn';
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'fixtures');

const args = process.argv.slice(2);
if (args.includes('--version')) {
  console.log(VERSION);
  process.exit(0);
}

const flagValue = (flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const sessionId = flagValue('--session-id') ?? flagValue('--resume') ?? 'fake-session';
const defaultSpeed = Number(process.env.FAKE_SPEED) > 0 ? Number(process.env.FAKE_SPEED) : 1;

const write = (value) => process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value)}\n`);

/** What the bridge reads for a turn that could not be replayed: an error result, never a crash. */
const errorResult = (message, subtype = 'error_during_execution') => ({
  type: 'result', subtype, is_error: true, result: message, stop_reason: null, session_id: sessionId,
  num_turns: 0, total_cost_usd: 0, usage: {}, permission_denials: [], uuid: `fake-${Date.now()}`,
});

const cache = new Map();
/** A fixture's lines with the id of the session it was recorded in, or null when the name is not allowed or unknown. */
function loadFixture(name) {
  if (!FIXTURE_NAME.test(name)) return null;
  if (cache.has(name)) return cache.get(name);
  let loaded = null;
  try {
    const lines = readFileSync(path.join(FIXTURES, `${name}.jsonl`), 'utf8').split('\n').filter(Boolean);
    let recordedId = null;
    for (const line of lines) {
      try {
        const id = JSON.parse(line).session_id;
        if (typeof id === 'string') { recordedId = id; break; }
      } catch { /* a line that is not JSON is replayed as it is */ }
    }
    loaded = { lines, recordedId };
  } catch { /* unknown fixture */ }
  cache.set(name, loaded);
  return loaded;
}

/** The turn being replayed: `stop` ends it early, `waitFor` holds it at a permission request. */
let turn = null;
/** Answers still awaited by the replay, by request id. */
const awaited = new Map();
const queue = [];

function pause(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    turn.wake = () => { clearTimeout(timer); resolve(); };
  });
}

function waitForAnswer(requestId) {
  return new Promise((resolve) => {
    awaited.set(requestId, resolve);
    turn.wake = () => { awaited.delete(requestId); resolve(); };
  });
}

async function replay(name, speed) {
  const fixture = loadFixture(name);
  if (!fixture) {
    write(errorResult(`fake-claude: no fixture named ${JSON.stringify(name)}`));
    return;
  }
  const interval = BASE_INTERVAL_MS / speed;
  turn = { stopped: false, wake: () => {} };
  const current = turn;
  let resultSeen = false;
  for (const [index, raw] of fixture.lines.entries()) {
    if (current.stopped) break;
    const line = fixture.recordedId ? raw.split(fixture.recordedId).join(sessionId) : raw;
    let parsed = null;
    try { parsed = JSON.parse(line); } catch { /* replayed as it is */ }
    write(line);
    if (parsed?.type === 'result') resultSeen = true;
    if (parsed?.type === 'control_request' && typeof parsed.request_id === 'string') await waitForAnswer(parsed.request_id);
    if (!current.stopped && index < fixture.lines.length - 1) await pause(interval);
  }
  if (current.stopped && !resultSeen) write(errorResult('', 'error_during_execution'));
  turn = null;
}

function textOf(message) {
  const content = message?.message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((part) => part?.type === 'text' && typeof part.text === 'string').map((part) => part.text).join('\n');
}

let draining = false;
async function drain() {
  if (draining) return;
  draining = true;
  while (queue.length) {
    const text = queue.shift();
    const asked = FIXTURE_REQUEST.exec(`${text.trim()} `);
    if (asked) await replay(asked[1], Number(asked[2]) > 0 ? Number(asked[2]) : defaultSpeed);
    else await replay(DEFAULT_FIXTURE, defaultSpeed);
  }
  draining = false;
}

function handle(message) {
  if (message?.type === 'control_request') {
    write({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: {} } });
    if (message.request?.subtype === 'interrupt' && turn) {
      turn.stopped = true;
      turn.wake();
    }
    return;
  }
  if (message?.type === 'control_response') {
    const requestId = message.response?.request_id;
    const release = awaited.get(requestId);
    if (release) {
      awaited.delete(requestId);
      release();
    }
    return;
  }
  if (message?.type === 'user') {
    queue.push(textOf(message));
    void drain();
  }
}

const input = readline.createInterface({ input: process.stdin });
input.on('line', (raw) => {
  let message;
  try { message = JSON.parse(raw); } catch { return; }
  handle(message);
});
input.on('close', () => {
  if (turn) { turn.stopped = true; turn.wake(); }
  queue.length = 0;
  setImmediate(() => process.exit(0));
});
