// A cheap pre-parse check on the text mdToHtml is about to hand to marked. Agent output is untrusted: a few KB of nested
// quotes overflow marked's stack, a deeply indented list or a block full of unmatched delimiters takes it seconds
// (marked is quadratic there; measured, see 01-RESEARCH.md), and either freezes or crashes the page. Text over a limit is
// shown as plain escaped text instead. Pure: no DOM, no marked, so it is tested alone.

/** The limits. Each is far above what a person's message needs and far below what hurts marked. */
export const LIMITS = {
  /** Characters in all. */
  total: 2_000_000,
  /** Columns of leading whitespace on a line (a tab counts four): one nested list level takes two. */
  indent: 64,
  /** Quote and list markers opening one line (`> > > `, `- - - `, `1. 1. `). */
  markers: 32,
  /** The same `*` or `_` in a row. */
  run: 1000,
  /** Lines in all: marked spends about a microsecond on each, and a megabyte of newlines is no message. */
  lines: 250_000,
  /** Blocks in all (runs of lines between blank ones): the same, for paragraphs. */
  blocks: 50_000,
  /** Characters in one block (a run of lines up to a blank one). */
  block: 200_000,
  /** Emphasis, strikethrough and mention characters (`*`, `_`, `~`, `@`) in one block. */
  delimiters: 1000,
} as const;

export interface GuardVerdict {
  readonly exceeded: boolean;
  /** Which limit the text broke, for logs and tests; never shown. */
  readonly reason?: string;
}

const OK: GuardVerdict = { exceeded: false };
const over = (reason: string): GuardVerdict => ({ exceeded: true, reason });

const isSpace = (c: number) => c === 32 || c === 9 || c === 13;
const isDigit = (c: number) => c >= 48 && c <= 57;

/** How many quote and list markers open the line `text[from, end)`, and where its content starts. */
function leadingMarkers(text: string, from: number, end: number): number {
  let markers = 0;
  let i = from;
  while (i < end) {
    const c = text.charCodeAt(i);
    if (isSpace(c)) { i++; continue; }
    // `>` opens a quote wherever it stands in the run; a bullet or a number only when a space (or the end) follows
    if (c === 62) { markers++; i++; continue; }
    const next = i + 1 >= end || isSpace(text.charCodeAt(i + 1));
    if ((c === 45 || c === 42 || c === 43) && next) { markers++; i++; continue; }
    if (isDigit(c)) {
      let j = i;
      while (j < end && j - i < 10 && isDigit(text.charCodeAt(j))) j++;
      const mark = text.charCodeAt(j);
      if ((mark === 46 || mark === 41) && (j + 1 >= end || isSpace(text.charCodeAt(j + 1)))) { markers++; i = j + 1; continue; }
    }
    break;
  }
  return markers;
}

/**
 * Whether `text` is safe to give to marked. One pass over the lines; nothing is skipped for being "code", because a
 * fence marked does not honour (one inside an HTML block, say) would then hide what follows from this scan.
 */
export function guard(text: string): GuardVerdict {
  if (text.length > LIMITS.total) return over('length');
  let blockLength = 0;
  let delimiters = 0;
  let lines = 0;
  let blocks = 0;
  for (let from = 0; from <= text.length;) {
    let end = text.indexOf('\n', from);
    if (end < 0) end = text.length;
    if (++lines > LIMITS.lines) return over('lines');

    let columns = 0;
    let at = from;
    for (; at < end; at++) {
      const c = text.charCodeAt(at);
      if (c === 32) columns++;
      else if (c === 9) columns += 4;
      else break;
    }
    let blank = true;
    let run = 0;
    let previous = -1;
    for (let i = at; i < end; i++) {
      const c = text.charCodeAt(i);
      if (!isSpace(c)) blank = false;
      if (c === 42 || c === 95) {
        run = c === previous ? run + 1 : 1;
        if (run > LIMITS.run) return over('run');
      } else run = 0;
      if (c === 42 || c === 95 || c === 126 || c === 64) delimiters++;
      previous = c;
    }
    if (blank) { blockLength = 0; delimiters = 0; from = end + 1; continue; }
    if (blockLength === 0 && ++blocks > LIMITS.blocks) return over('blocks');
    if (columns > LIMITS.indent) return over('indent');

    if (leadingMarkers(text, at, end) > LIMITS.markers) return over('markers');
    blockLength += end - from + 1;
    if (blockLength > LIMITS.block) return over('block');
    if (delimiters > LIMITS.delimiters) return over('delimiters');
    from = end + 1;
  }
  return OK;
}
