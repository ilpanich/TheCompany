import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { loadConfig } from './config.ts';

describe('loadConfig', () => {
  it('has safe defaults: no root until the user chooses some, data outside Documents', () => {
    const config = loadConfig({}, '/home/max');
    assert.deepEqual(config.roots, []);
    assert.equal(config.rootsLocked, false);
    assert.equal(config.dataDir, path.resolve('/home/max/.thecompany'));
    assert.equal(config.port, 4848);
    assert.equal(config.hooksPort, 4849);
    assert.equal(config.modsPort, 4850);
    assert.equal(config.maxLive, 12);
    assert.equal(config.idleMs, 30 * 60_000);
    assert.deepEqual(config.passthrough, []);
  });

  it('reads roots like PATH, expands ~, makes them absolute, keeps those that exist, and locks them', () => {
    const config = loadConfig({ OFFICE_ROOTS: ['~/a', '/srv/b', '/gone', ' '].join(path.delimiter) }, '/home/max', (folder) => folder !== path.resolve('/gone'));
    assert.deepEqual(config.roots, [path.resolve('/home/max/a'), path.resolve('/srv/b')]);
    assert.equal(config.rootsLocked, true);
  });

  it('never defaults to the Open Space data folder', () => {
    assert.ok(!loadConfig({}, '/home/max').dataDir.includes('open-space'));
  });

  it('lets OFFICE_DIR win over THECOMPANY_DIR', () => {
    const config = loadConfig({ OFFICE_DIR: '/srv/office', THECOMPANY_DIR: '/srv/company' }, '/home/max');
    assert.equal(config.dataDir, path.resolve('/srv/office'));
  });

  it('uses THECOMPANY_DIR when OFFICE_DIR is unset, expanding ~', () => {
    assert.equal(loadConfig({ THECOMPANY_DIR: '/srv/company' }, '/home/max').dataDir, path.resolve('/srv/company'));
    assert.equal(loadConfig({ THECOMPANY_DIR: '~/co' }, '/home/max').dataDir, path.resolve('/home/max/co'));
  });

  it('ignores an empty THECOMPANY_DIR', () => {
    assert.equal(loadConfig({ THECOMPANY_DIR: '' }, '/home/max').dataDir, path.resolve('/home/max/.thecompany'));
  });

  it('keeps the hooks port at PORT + 1', () => {
    assert.equal(loadConfig({ PORT: '5000' }, '/h').hooksPort, 5001);
    assert.equal(loadConfig({}, '/h').hooksPort, 4849);
  });

  it('ignores invalid numbers', () => {
    const config = loadConfig({ PORT: 'abc', OFFICE_MAX_LIVE: '-3', OFFICE_IDLE_MINUTES: '1.5' }, '/h');
    assert.deepEqual([config.port, config.maxLive, config.idleMs], [4848, 12, 30 * 60_000]);
  });

});
