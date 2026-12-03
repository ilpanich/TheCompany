// FORK-06 (D-20, D-21), the component level: the two places Prose.tsx writes agent output into the DOM are driven with the
// XSS corpus and with hostile code blocks. Node cannot strip JSX, so the component is loaded through Vite's SSR loader
// (project config, no listener) and rendered with react-dom/server; `highlightBlocks` takes a duck-typed root.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { allowListViolations, HIGHLIGHT_ALLOW, MARKDOWN_ALLOW, XSS_CORPUS } from '../lib/html-allow-list.ts';
import { SAFE_URL } from '../lib/links.ts';

type ProseModule = {
  Prose: (props: { text: string; className: string }) => ReturnType<typeof createElement>;
  highlightBlocks: (root: HTMLElement) => void;
};
type SessionsModule = { useSessions: { setState: (state: unknown) => void } };

/** What Prose renders: the markdown allow-list, plus the wrapper div it adds around the rendered message. */
const PROSE_ALLOW = { ...MARKDOWN_ALLOW, div: { class: /^(cp-code|cp-test cp-prose)$/ } };

let server: ViteDevServer;
let prose: ProseModule;
let sessions: SessionsModule;

before(async () => {
  server = await createServer({
    root: new URL('../../', import.meta.url).pathname,
    configFile: new URL('../../vite.config.ts', import.meta.url).pathname,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
  });
  prose = (await server.ssrLoadModule('/src/command/Prose.tsx')) as unknown as ProseModule;
  sessions = (await server.ssrLoadModule('/src/state/sessions.ts')) as unknown as SessionsModule;
});

after(async () => { await server?.close(); });

const render = (text: string, names: readonly string[] = []) => {
  // the sessions Prose reads its "@" names from; a name is all a mention needs
  sessions.useSessions.setState({ sessions: Object.fromEntries(names.map((name, i) => [`s${i}`, { name, tags: [] }])) });
  return renderToStaticMarkup(createElement(prose.Prose, { text, className: 'cp-test' }));
};

describe('Prose, the dangerouslySetInnerHTML sink', () => {
  for (const payload of XSS_CORPUS) {
    it(`renders "${payload.name}" inside the allow-list`, () => {
      const html = render(payload.text, payload.mentions);
      assert.deepEqual(allowListViolations(html, PROSE_ALLOW), [], html);
      for (const href of [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1])) assert.match(href, SAFE_URL, html);
    });
  }

  it('wraps the message in one div carrying the class it was given', () => {
    assert.match(render('hello'), /^<div class="cp-test cp-prose"><p>hello<\/p>\n<\/div>$/);
  });

  it('renders 3000 nested quote markers without throwing, in under a second', () => {
    const started = performance.now();
    const html = render('>'.repeat(3000));
    assert.ok(performance.now() - started < 1000);
    assert.deepEqual(allowListViolations(html, PROSE_ALLOW), []);
    assert.match(html, /<pre><code>(&gt;){3000}/);
  });

  it('renders every payload of the corpus as one message', () => {
    const html = render(XSS_CORPUS.filter((payload) => !payload.mentions).map((payload) => payload.text).join('\n\n'));
    assert.deepEqual(allowListViolations(html, PROSE_ALLOW), [], html);
  });
});

/** A code block as `highlightBlocks` sees it: its class, its text, and the HTML assigned to it, recorded. */
function fakeBlock(language: string, code: string, state: { connected?: boolean; text?: () => string } = {}) {
  const assigned: string[] = [];
  const block = {
    className: `language-${language}`,
    get textContent() { return state.text ? state.text() : code; },
    get isConnected() { return state.connected ?? true; },
    set innerHTML(html: string) { assigned.push(html); },
  };
  return { block, assigned };
}

/** Waits up to `ms` for `done`, polling; the highlighter loads each language's parser on first use. */
async function until(done: () => boolean, ms = 2000) {
  const deadline = Date.now() + ms;
  while (!done() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
}

const rootOf = (blocks: unknown[]) => ({ querySelectorAll: () => blocks }) as unknown as HTMLElement;

describe('Prose, the highlightBlocks innerHTML sink', () => {
  const hostile: Record<string, string> = {
    html: '</code></pre><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">x</a>',
    javascript: 'const s = "</span><script>alert(1)</script>"; // <img src=x onerror=alert(1)>\nlocation = "javascript:alert(1)";',
    svg: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><foreignObject><iframe srcdoc="x"/></foreignObject></svg>',
    css: 'a { background: url("javascript:alert(1)") } </style><script>alert(1)</script>',
    json: '{"</script><script>alert(1)</script>": "\\u003cimg src=x onerror=alert(1)\\u003e"}',
    python: 'x = "</span><img src=x onerror=alert(1)>"',
  };

  it('assigns only escaped text in span[class=tok-*], and keeps the code text', async () => {
    const fakes = Object.entries(hostile).map(([language, code]) => ({ language, code, ...fakeBlock(language, code) }));
    prose.highlightBlocks(rootOf(fakes.map((fake) => fake.block)));
    await until(() => fakes.filter((fake) => fake.assigned.length > 0).length >= 3);
    const known = fakes.filter((fake) => fake.assigned.length > 0);
    assert.ok(known.some((fake) => fake.language === 'html'), 'html was highlighted');
    assert.ok(known.some((fake) => fake.language === 'javascript'), 'javascript was highlighted');
    for (const { language, code, assigned } of known) {
      assert.equal(assigned.length, 1, `${language} is assigned once`);
      assert.deepEqual(allowListViolations(assigned[0], HIGHLIGHT_ALLOW), [], `${language}: ${assigned[0]}`);
      const text = assigned[0].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
      assert.equal(text, code, `${language}: the text survives, only escaped`);
    }
  });

  it('leaves a block alone once it was replaced or its text changed (the message still streaming)', async () => {
    // the block's text changes between the highlighter reading it and the highlighted HTML coming back
    let reads = 0;
    const gone = fakeBlock('javascript', 'const a = 1;', { connected: false });
    const changed = fakeBlock('javascript', 'const a = 1;', { text: () => (reads++ === 0 ? 'const a = 1;' : 'const a = 2;') });
    const kept = fakeBlock('javascript', 'const a = 1;');
    prose.highlightBlocks(rootOf([gone.block, changed.block, kept.block]));
    await until(() => kept.assigned.length > 0);
    assert.equal(kept.assigned.length, 1);
    assert.equal(gone.assigned.length, 0);
    assert.equal(changed.assigned.length, 0);
  });

  it('does nothing for a root without a language block', () => {
    assert.doesNotThrow(() => prose.highlightBlocks(rootOf([])));
  });
});
