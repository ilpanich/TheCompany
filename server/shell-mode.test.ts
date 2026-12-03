import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { describe, it } from 'node:test';
import { installStdinWatchdog, readyLine, shellModeEnabled } from './shell-mode.ts';

describe('shellModeEnabled', () => {
  it('is on only for THECOMPANY_SHELL=1', () => {
    assert.equal(shellModeEnabled({ THECOMPANY_SHELL: '1' }), true);
  });

  it('is off when the variable is unset, empty, 0 or anything but 1', () => {
    assert.equal(shellModeEnabled({}), false);
    for (const value of ['', '0', 'true']) assert.equal(shellModeEnabled({ THECOMPANY_SHELL: value }), false, `value ${JSON.stringify(value)}`);
  });
});

describe('readyLine', () => {
  it('is one JSON line naming the port, so the shell can tell its own child from a foreign listener', () => {
    const line = readyLine(4848);
    assert.equal(line.includes('\n'), false);
    assert.deepEqual(JSON.parse(line), { ready: true, port: 4848 });
  });

  it('carries nothing but the ready flag and the port (never the pairing secret)', () => {
    assert.deepEqual(Object.keys(JSON.parse(readyLine(1))).sort(), ['port', 'ready']);
  });
});

describe('installStdinWatchdog', () => {
  it('calls onEnd once when stdin ends, even though close follows end', async () => {
    const stdin = new PassThrough();
    let calls = 0;
    installStdinWatchdog(stdin, () => { calls += 1; });
    assert.equal(calls, 0);
    stdin.end();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 1);
  });

  it('calls onEnd once when stdin breaks', async () => {
    const stdin = new PassThrough();
    let calls = 0;
    installStdinWatchdog(stdin, () => { calls += 1; });
    stdin.destroy(new Error('broken pipe'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 1);
  });

  it('keeps stdin flowing so an open pipe never ends the server by itself', async () => {
    const stdin = new PassThrough();
    let calls = 0;
    installStdinWatchdog(stdin, () => { calls += 1; });
    stdin.write('ignored bytes');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(calls, 0);
    assert.equal(stdin.isPaused(), false);
    stdin.destroy();
  });
});
