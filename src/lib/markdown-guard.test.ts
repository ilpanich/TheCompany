import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { guard, LIMITS } from './markdown-guard.ts';

describe('the markdown guard', () => {
  it('lets an ordinary answer through', () => {
    const answer = [
      '# Plan', '', 'First, read the **config** and the `_private` helper.', '',
      '- one', '  - two', '    - three', '', '> a quoted line', '> > a nested one', '',
      '```python', 'def snake_case_name(a_b, c_d):', '    return a_b * c_d', '```', '',
      '| a | b |', '|---|---|', '| 1 | 2 |',
    ].join('\n');
    assert.deepEqual(guard(answer), { exceeded: false });
    assert.equal(guard('').exceeded, false);
    assert.equal(guard(Array.from({ length: 30 }, (_, i) => `line ${i}: some words and a [link](https://a.example)`).join('\n')).exceeded, false);
  });

  it('refuses 3000 quote markers, spaced or not', () => {
    assert.equal(guard('>'.repeat(3000)).exceeded, true);
    assert.equal(guard('> '.repeat(3000)).exceeded, true);
    assert.equal(guard(`${'>'.repeat(LIMITS.markers)} fine`).exceeded, false);
    assert.equal(guard(`${'>'.repeat(LIMITS.markers + 1)} too deep`).exceeded, true);
  });

  it('refuses a 1000-level nested list (indent over 64 columns)', () => {
    const nested = Array.from({ length: 1000 }, (_, i) => `${' '.repeat(i * 2)}- item`).join('\n');
    const verdict = guard(nested);
    assert.equal(verdict.exceeded, true);
    assert.match(verdict.reason ?? '', /indent/);
    assert.equal(guard(`${' '.repeat(LIMITS.indent)}- at the limit`).exceeded, false);
    assert.equal(guard(`${'\t'.repeat(17)}- tabs count four columns`).exceeded, true);
  });

  it('refuses a run of more than 1000 stars or underscores', () => {
    assert.equal(guard(`${'*'.repeat(3000)}x${'*'.repeat(3000)}`).exceeded, true);
    assert.equal(guard('_'.repeat(LIMITS.run + 1)).exceeded, true);
    assert.equal(guard('*'.repeat(LIMITS.run)).exceeded, false);
  });

  it('refuses a text over 2 MB, and one big paragraph', () => {
    assert.equal(guard('a'.repeat(2 * 1024 * 1024)).exceeded, true);
    assert.equal(guard(`${'a'.repeat(1000)}\n\n`.repeat(900)).exceeded, false, 'many short paragraphs under the total are fine');
    assert.equal(guard('lorem ipsum '.repeat(30_000)).exceeded, true, '360 kB in one block is not a message');
  });

  it('refuses a text of too many lines or too many blocks, where marked costs a little each', () => {
    assert.equal(guard('\n'.repeat(LIMITS.lines + 1)).exceeded, true);
    assert.equal(guard('a\n\n'.repeat(LIMITS.blocks + 1)).exceeded, true);
    assert.equal(guard('a\n\n'.repeat(LIMITS.blocks)).exceeded, false);
    assert.equal(guard('a\n'.repeat(5000)).exceeded, false, 'a long block is counted once');
  });

  it('refuses a block thick with delimiters, where marked is quadratic', () => {
    for (const unit of ['*a ', '**a ', '~a ', '@a ', '_a ']) assert.equal(guard(unit.repeat(5000)).exceeded, true, unit);
    assert.equal(guard('*a '.repeat(100)).exceeded, false);
  });

  it('counts delimiters per block, so a long answer made of ordinary blocks passes', () => {
    const listing = Array.from({ length: 40 }, () => ['def snake_case_name(a_b, c_d):', '    return a_b * c_d * __e__', ''].join('\n')).join('\n');
    assert.equal(guard(`\`\`\`python\n${listing}\n\`\`\``).exceeded, false, 'code with blank lines between its functions');
    const blocks = Array.from({ length: 50 }, () => '*a '.repeat(50)).join('\n\n');
    assert.equal(guard(blocks).exceeded, false, 'each block is under the budget');
  });

  it('cannot be desynchronised from marked by a fence it does not honour', () => {
    // an HTML block swallows a fence line for marked, so a guard that skipped "fenced" text would be blind to what follows
    const hidden = `<div>\n\`\`\`\n\n${'*a '.repeat(5000)}`;
    assert.equal(guard(hidden).exceeded, true);
  });

  it('refuses nested list and quote markers that share one line', () => {
    assert.equal(guard('- '.repeat(3000)).exceeded, true);
    assert.equal(guard('1. '.repeat(3000)).exceeded, true);
    assert.equal(guard('- > '.repeat(500)).exceeded, true);
    assert.equal(guard('- one\n  - two\n    - three').exceeded, false);
  });
});
