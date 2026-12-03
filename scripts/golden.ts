// npm run fixtures:golden: rewrites server/fixtures/golden/ from the normalizer's output on every captured fixture.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fixtureNames, goldenFor } from '../server/golden.ts';

const dir = new URL('../server/fixtures/golden/', import.meta.url);
mkdirSync(dir, { recursive: true });

const names = fixtureNames();
const wanted = new Set<string>();
for (const name of names) {
  const { events, stream } = goldenFor(name);
  for (const [kind, text] of [['events', events], ['stream', stream]] as const) {
    const file = `${name}.${kind}.jsonl`;
    wanted.add(file);
    writeFileSync(new URL(file, dir), text);
    console.log(`wrote ${file} (${text.split('\n').length - 1} lines)`);
  }
}

for (const file of readdirSync(dir)) {
  if (file.endsWith('.jsonl') && !wanted.has(file)) {
    rmSync(new URL(file, dir));
    console.log(`removed ${file} (no fixture)`);
  }
}
