// Golden fixtures: the normalizer's output on every captured `claude -p` stream, in a form a Rust port can diff line by line.
// (stub: the real module follows in the GREEN commit)
export function canonicalJson(_value: unknown): string { return ''; }
export function normalizeVolatile(_lines: readonly unknown[]): unknown[] { return []; }
export function fixtureNames(): string[] { return []; }
export function goldenFor(_name: string): { events: string; stream: string } { return { events: '', stream: '' }; }
export function replayLines(_lines: readonly unknown[]): { stream: { o: string; v: unknown }[] } { return { stream: [] }; }
