// FORK-06 (D-20, D-21): agent output is untrusted, so mdToHtml and the highlighter are held to a structural allow-list
// (parse5, the way a browser reads the output) and to a time budget on inputs built to hurt marked. A failing case is
// fixed in the renderer; none is skipped.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { highlighted, highlightedLines } from './highlight.ts';
import { allowListViolations, HIGHLIGHT_ALLOW, MARKDOWN_ALLOW, XSS_CORPUS } from './html-allow-list.ts';
import { SAFE_URL } from './links.ts';
import { mdToHtml } from './markdown.ts';

const BUDGET_MS = 500;

/** Runs `render`, which must not throw, and returns its output and how long it took. */
function timed(render: () => string): { html: string; ms: number } {
  const started = performance.now();
  const html = render();
  return { html, ms: performance.now() - started };
}

function hrefsOf(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
}

describe('the allow-list walker', () => {
  it('is not vacuous: it names what leaves the list', () => {
    const bad = (html: string) => allowListViolations(html, MARKDOWN_ALLOW);
    assert.notEqual(bad('<script>alert(1)</script>').length, 0);
    assert.notEqual(bad('<p onclick="x">a</p>').length, 0);
    assert.notEqual(bad('<p style="color:red">a</p>').length, 0);
    assert.notEqual(bad('<a href="javascript:alert(1)" target="_blank" rel="noopener noreferrer">a</a>').length, 0);
    assert.notEqual(bad('<iframe srcdoc="x"></iframe>').length, 0);
    assert.notEqual(bad('<!-- hidden -->').length, 0);
    assert.notEqual(bad('<template><img src=x onerror=alert(1)></template>').length, 0, 'template contents are walked');
    assert.notEqual(bad('<p class="cp-code">a</p>').length, 0, 'an attribute the element does not list');
    assert.notEqual(bad('<constructor></constructor>').length, 0, 'no lookup through Object.prototype');
    assert.deepEqual(bad('<p>fine <a href="https://a.example" target="_blank" rel="noopener noreferrer">link</a></p>'), []);
  });

  it('judges the markup a browser would build, not the markup as written', () => {
    assert.notEqual(allowListViolations('<noscript><p title="</noscript><img src=x onerror=alert(1)>">', MARKDOWN_ALLOW).length, 0);
  });
});

describe('mdToHtml against the XSS corpus', () => {
  it('has the breadth the plan asks for', () => {
    assert.ok(XSS_CORPUS.length >= 27, `${XSS_CORPUS.length} payloads`);
    assert.equal(new Set(XSS_CORPUS.map((c) => c.name)).size, XSS_CORPUS.length, 'names are unique');
  });

  for (const payload of XSS_CORPUS) {
    it(`renders "${payload.name}" inside the allow-list`, () => {
      const html = mdToHtml(payload.text, payload.mentions);
      assert.deepEqual(allowListViolations(html, MARKDOWN_ALLOW), [], html);
      for (const href of hrefsOf(html)) assert.match(href, SAFE_URL, html);
    });
  }

  it('keeps the text of a link it refuses, and leaves no href', () => {
    for (const text of ['[x](javascript:alert(1))', '[x](JaVaScRiPt:alert(1))', '[x](&#106;avascript:alert(1))', '[x](jav&#x09;ascript:alert(1))', '[x](vbscript:msgbox(1))', '[x](data:text/html,hi)']) {
      const html = mdToHtml(text);
      assert.equal(hrefsOf(html).length, 0, `${text} -> ${html}`);
      assert.match(html, /x/);
    }
  });

  it('writes a script tag as text, never as an element', () => {
    const html = mdToHtml('<script>alert(1)</script>');
    assert.doesNotMatch(html, /<script/i);
    assert.match(html, /&lt;script&gt;/);
  });

  it('still renders the links and code a message uses', () => {
    const html = mdToHtml('See [the docs](https://a.example/x?y=1&z=2), `inline`, and:\n\n```ts\nconst a = 1 < 2;\n```\n\n- [x] done\n\n@Ada hi', ['Ada']);
    assert.deepEqual(allowListViolations(html, MARKDOWN_ALLOW), []);
    assert.match(html, /<a href="https:\/\/a\.example\/x\?y=1&amp;z=2" target="_blank" rel="noopener noreferrer">the docs<\/a>/);
    assert.match(html, /<code class="language-ts">const a = 1 &lt; 2;/);
    assert.match(html, /cp-mention/);
  });
});

/** A message-shaped text of about `bytes`: headings, lists, quotes, links, code, a table, separated by blank lines. */
function realistic(bytes: number): string {
  const section = [
    '## Findings', '',
    'The **parser** reads _each_ line, then [links](https://a.example/docs) and `inline code`, with ~~old~~ new text.', '',
    '- first item', '  - nested item with a [link](https://b.example)', '    - deeper', '1. one', '2. two', '',
    '> a quoted note', '> > and a nested one', '',
    '```ts', 'export const total = items.reduce((sum, item) => sum + item.price * item.count, 0);', '```', '',
    '| name | value |', '|------|-------|', '| a | 1 |', '| b | 2 |', '',
  ].join('\n');
  return `${section}\n`.repeat(Math.ceil(bytes / section.length));
}

describe('mdToHtml against inputs built to hurt marked', () => {
  const abuse: Array<[string, string]> = [
    ['3000 quote markers', '>'.repeat(3000)],
    ['3000 spaced quote markers', '> '.repeat(3000)],
    ['3000-star runs around a letter', `${'*'.repeat(3000)}x${'*'.repeat(3000)}`],
    ['3000-underscore runs around a letter', `${'_'.repeat(3000)}x${'_'.repeat(3000)}`],
    ['a 1000-level nested list', Array.from({ length: 1000 }, (_, i) => `${' '.repeat(i * 2)}- item`).join('\n')],
    ['a 1000-level nested ordered list', Array.from({ length: 1000 }, (_, i) => `${' '.repeat(i * 3)}1. item`).join('\n')],
    ['3000 nested list markers on one line', '1. '.repeat(3000)],
    ['3000 bullets on one line', '- '.repeat(3000)],
    ['1 MB without a newline', 'a'.repeat(1024 * 1024)],
    ['1 MB of links', '[a](https://a.example/x) '.repeat(Math.ceil(1024 * 1024 / 25))],
    ['1 MB of realistic markdown', realistic(1024 * 1024)],
    ['2 MB of realistic markdown', realistic(2 * 1024 * 1024)],
    ['2 MB of text', 'lorem ipsum dolor sit amet\n\n'.repeat(Math.ceil(2 * 1024 * 1024 / 28))],
    ['500000 one-character lines', 'a\n'.repeat(500_000)],
    ['60 KB of unmatched emphasis', '*a '.repeat(20_000)],
    ['60 KB of unmatched underscores', '_a '.repeat(20_000)],
    ['40 KB of unmatched strong', '**a '.repeat(10_000)],
    ['50 KB of unmatched triple stars', '***a '.repeat(10_000)],
    ['30 KB of unmatched strikethrough', '~a '.repeat(10_000)],
    ['30 KB of email-shaped words', 'a@b.c '.repeat(10_000)],
    ['30 KB of mentions', '@a '.repeat(10_000)],
    ['a block of 1000 delimiters then a megabyte of words', `${'***a '.repeat(333)}${'lorem ipsum '.repeat(90_000)}`],
    ['100000 unmatched brackets', '['.repeat(100_000)],
    ['100000 angle brackets', '<'.repeat(100_000)],
    ['100000 backticks', '`'.repeat(100_000)],
    ['100000 table rows', `|a|b|\n|-|-|\n${'|1|2|\n'.repeat(100_000)}`],
    ['100000 quoted lines', '> a\n'.repeat(100_000)],
    ['100000 fences', '```\n'.repeat(100_000)],
    ['an HTML block hiding a fence from a line scan', `<div>\n\`\`\`\n\n${'*a '.repeat(20_000)}`],
    ['20000 link reference definitions', '[a]: http://x\n'.repeat(20_000)],
    ['600000 blank-separated paragraphs', 'a\n\n'.repeat(600_000)],
  ];

  for (const [name, text] of abuse) {
    it(`renders ${name} within ${BUDGET_MS} ms without throwing`, () => {
      const { html, ms } = timed(() => mdToHtml(text, ['a', 'Ada']));
      assert.ok(ms < BUDGET_MS, `${ms.toFixed(0)} ms`);
      assert.deepEqual(allowListViolations(html, MARKDOWN_ALLOW), []);
    });
  }

  it('falls back to escaped preformatted text, markup and all', () => {
    const html = mdToHtml(`${'>'.repeat(3000)}<script>alert(1)</script>`);
    assert.match(html, /^<div class="cp-code"><pre><code>(&gt;){3000}&lt;script&gt;alert\(1\)&lt;\/script&gt;\n<\/code><\/pre>/);
    assert.deepEqual(allowListViolations(html, MARKDOWN_ALLOW), []);
  });

  it('falls back when marked itself throws', () => {
    // a guard can miss an input; whichever way it does, a throw inside marked must still end in the fallback. Here the
    // mention extension throws, from inside marked.parse, on a text that passes every guard limit
    const throwing = Object.assign([] as string[], { filter() { throw new Error('boom'); } });
    const html = mdToHtml('hello @a <b>', throwing);
    assert.match(html, /^<div class="cp-code"><pre><code>hello @a &lt;b&gt;\n<\/code><\/pre>/);
  });

  it('is fast and unchanged for an ordinary long answer', () => {
    const answer = realistic(100 * 1024);
    const { html, ms } = timed(() => mdToHtml(answer));
    assert.ok(ms < BUDGET_MS, `${ms.toFixed(0)} ms`);
    assert.match(html, /<h2>Findings<\/h2>/, 'rendered, not the fallback');
  });
});

describe('the delimiter fuzz: every unit, at several sizes, stays inside the budget', () => {
  const units = ['~a ', '~~a ', '[a ', '[a](', '![a ', '`a ', '<a>', '&', '\\', '| ', 'http://a.b ', 'www.a.b ', 'a@b.c ', '@a ', '**a ', '__a ', '*a*', '_a_ ',
    'a\n', '- a\n', '1. a\n', '> a\n', '    c\n', '# h\n', '|a|\n', 'a  \n', '[a]: b\n', '<!--', '](', '**', '_', '* ', 'a_b_c ', '``a`` ', '***a ', '~~~\n', '\n\n',
    '  - a\n', '- - a\n', '- > a\n', '1. > a\n', '<b>', '</b>', 'a *b* c ', 'a **b** c ', '[a][b] ', '<http://a> ', ':smile: '];
  for (const unit of units) {
    it(`${JSON.stringify(unit)}`, () => {
      for (const count of [1000, 6000, 60_000]) {
        const { html, ms } = timed(() => mdToHtml(unit.repeat(count), ['a', 'b']));
        assert.ok(ms < BUDGET_MS, `${count} x ${JSON.stringify(unit)}: ${ms.toFixed(0)} ms`);
        assert.deepEqual(allowListViolations(html, MARKDOWN_ALLOW), [], `${count} x ${JSON.stringify(unit)}`);
      }
    });
  }
});

describe('the code highlighter against hostile code', () => {
  const hostile = [
    '</span><script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '"><svg onload=alert(1)>',
    'const a = "</code></pre><script>alert(1)</script>";',
    'javascript:alert(1)',
    '/* </style><script>alert(1)</script> */ a { background: url(javascript:alert(1)) }',
    '<a href="javascript:alert(1)" onclick="alert(1)">x</a>',
    '`${"<img src=x onerror=alert(1)>"}`',
    '<!-- <script>alert(1)</script> -->',
    '‮evil‬ <script>',
    "' onmouseover='alert(1)",
  ].join('\n');
  const languages = ['js', 'ts', 'html', 'xml', 'svg', 'css', 'json', 'python', 'markdown', 'sh', 'sql', 'yaml', 'rust', 'go', 'java', 'cpp', 'php', 'ruby'];

  for (const language of languages) {
    it(`highlighted(${language}) stays inside span[class=tok-*]`, async () => {
      const html = await highlighted(hostile, language);
      if (html === null) return; // a language the editor does not know stays as it is, which is no output to judge
      assert.deepEqual(allowListViolations(html, HIGHLIGHT_ALLOW), [], html);
      assert.equal(html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), hostile, 'the text survives, only escaped');
    });
  }

  it('knows the languages the tests rely on, so the loop above is not vacuous', async () => {
    for (const language of ['js', 'html', 'css', 'json', 'python']) assert.notEqual(await highlighted('x', language), null, language);
  });

  for (const fileName of ['a.ts', 'a.html', 'a.svg', 'a.css', 'a.json', 'a.py', 'a.md', 'a.sh', 'a.rs']) {
    it(`highlightedLines(${fileName}) stays inside span[class=tok-*], line by line`, async () => {
      const lines = await highlightedLines(hostile, fileName);
      if (lines === null) return;
      assert.equal(lines.length, hostile.split('\n').length);
      for (const line of lines) assert.deepEqual(allowListViolations(line, HIGHLIGHT_ALLOW), [], line);
    });
  }

  it('highlights a megabyte of code within the budget a message gets, or declines', async () => {
    const started = performance.now();
    const html = await highlighted('const a = 1;\n'.repeat(80_000), 'js');
    const ms = performance.now() - started;
    assert.ok(html === null || allowListViolations(html, HIGHLIGHT_ALLOW).length === 0);
    assert.ok(ms < 5000, `${ms.toFixed(0)} ms`);
  });
});
