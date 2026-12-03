import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { resolveState, STARTUP_TIMEOUT_MS, STATES, viewFor, watchStartup } from '../../src-tauri/splash/splash.js';

const root = path.resolve(import.meta.dirname, '..', '..');
const splashDir = path.join(root, 'src-tauri', 'splash');
const read = (file: string) => readFileSync(path.join(splashDir, file), 'utf8');
const exists = (file: string) => existsSync(path.join(splashDir, file));

/** The copy of the UI-SPEC "Splash and in-app error copy" table: title and body per state code. */
const COPY: Record<string, { title: string; body: string }> = {
  starting: { title: 'TheCompany', body: 'Starting the server…' },
  'node-missing': {
    title: 'Node.js not found',
    body: 'TheCompany needs Node.js 22.18 or newer to run its server. Install it, or set THECOMPANY_NODE to its path, then start TheCompany again.',
  },
  'node-old': {
    title: 'Node.js is too old',
    body: 'TheCompany needs Node.js 22.18 or newer. Update Node.js, then start TheCompany again.',
  },
  'data-dir': {
    title: 'TheCompany can’t use its data folder',
    body: 'Check that the folder exists and that you can write to it, then start TheCompany again.',
  },
  'server-failed': {
    title: 'The server did not start',
    body: 'TheCompany could not start its server. Quit and start it again. If it keeps happening, start it from a terminal to see the error.',
  },
  'startup-timeout': {
    title: 'The server is taking too long',
    body: 'No answer after 30 seconds. Quit and start TheCompany again. If it keeps happening, start it from a terminal to see the error.',
  },
  'server-exited': {
    title: 'The server stopped',
    body: 'The server exited unexpectedly. Quit and start TheCompany again. Conversations are saved on disk; a turn that was running may need to be sent again.',
  },
};

/** CSS named colours (CSS Color 4) plus `transparent`: none may appear as a value in the splash stylesheet. */
const NAMED_COLOURS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue ' +
    'chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey ' +
    'darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray ' +
    'darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen ' +
    'fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender ' +
    'lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey ' +
    'lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen ' +
    'magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen ' +
    'mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange ' +
    'orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue ' +
    'slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow ' +
    'yellowgreen transparent'
  ).split(' '),
);

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const FUNCTIONAL = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;

/** The declaration values of a stylesheet, with comments and `var(...)` references removed. */
const cssValues = (css: string) => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...bare.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)(?=[;}])/gi)].map((match) => ({
    property: match[1].toLowerCase(),
    value: match[2].replace(/var\([^)]*\)/g, ' '),
  }));
};

describe('splash states', () => {
  it('has exactly the seven UI-SPEC states with their titles and bodies', () => {
    assert.deepEqual(Object.keys(STATES).sort(), Object.keys(COPY).sort());
    for (const [code, copy] of Object.entries(COPY)) {
      assert.equal(STATES[code]?.title, copy.title, `${code} title`);
      assert.equal(STATES[code]?.body, copy.body, `${code} body`);
    }
  });

  it('resolves a known code to its own entry', () => {
    assert.ok(STATES['node-old'], 'node-old is a state');
    assert.equal(resolveState('node-old'), STATES['node-old']);
    assert.equal(resolveState('starting'), STATES.starting);
  });

  it('shows server-failed for an unknown code, a missing code and prototype names', () => {
    assert.ok(STATES['server-failed'], 'server-failed is a state');
    assert.equal(resolveState('nope'), STATES['server-failed']);
    assert.equal(resolveState(null), STATES['server-failed']);
    assert.equal(resolveState(undefined), STATES['server-failed']);
    assert.equal(resolveState(''), STATES['server-failed']);
    assert.equal(resolveState('constructor'), STATES['server-failed']);
    assert.equal(resolveState('__proto__'), STATES['server-failed']);
  });
});

describe('splash view', () => {
  it('starts in the starting state, as a polite status, when the page has no query', () => {
    const view = viewFor('');
    assert.equal(view.code, 'starting');
    assert.equal(view.title, 'TheCompany');
    assert.equal(view.body, 'Starting the server…');
    assert.equal(view.role, 'status');
    assert.equal(view.ariaLive, 'polite');
    assert.equal(view.detail, '');
  });

  it('shows every error state as an alert', () => {
    for (const code of Object.keys(COPY).filter((name) => name !== 'starting')) {
      const view = viewFor(`?state=${code}`);
      assert.equal(view.code, code);
      assert.equal(view.role, 'alert', code);
      assert.equal(view.ariaLive, 'assertive', code);
    }
  });

  it('falls back to server-failed for an unknown state code', () => {
    const view = viewFor('?state=nope&detail=x');
    assert.equal(view.code, 'server-failed');
    assert.equal(view.title, COPY['server-failed'].title);
    assert.equal(view.role, 'alert');
  });

  it('fills the detail line from the form-encoded detail, spaces as +', () => {
    assert.equal(viewFor('?state=node-old&detail=v20.1.0').detail, 'Found Node.js v20.1.0');
    assert.equal(viewFor('?state=data-dir&detail=%2Fhome%2Fa+b%2F.thecompany').detail, '/home/a b/.thecompany');
    assert.equal(viewFor('?state=server-failed&detail=boom%3A+cannot+bind').detail, 'boom: cannot bind');
    assert.equal(viewFor('?state=server-exited&detail=exit+code+3').detail, 'exit code 3');
  });

  it('shows no detail line where the UI-SPEC has none, or when the shell sent nothing', () => {
    assert.equal(viewFor('?state=node-missing&detail=whatever').detail, '');
    assert.equal(viewFor('?state=startup-timeout&detail=whatever').detail, '');
    assert.equal(viewFor('?state=server-failed').detail, '');
    assert.equal(viewFor('?state=node-old').detail, '');
  });

  it('passes markup in the detail through as plain text, untouched', () => {
    const view = viewFor(`?state=server-failed&detail=${encodeURIComponent('<img src=x onerror=alert(1)> & "q"')}`);
    assert.equal(view.detail, '<img src=x onerror=alert(1)> & "q"');
  });
});

describe('splash startup timer', () => {
  it('switches the starting state to startup-timeout after 30 s', () => {
    assert.equal(STARTUP_TIMEOUT_MS, 30_000);
    const scheduled: { run: () => void; ms: number }[] = [];
    const fired: string[] = [];
    watchStartup(
      'starting',
      (run: () => void, ms: number) => scheduled.push({ run, ms }),
      () => fired.push('timeout'),
    );
    assert.equal(scheduled.length, 1);
    assert.equal(scheduled[0].ms, 30_000);
    assert.deepEqual(fired, []);
    scheduled[0].run();
    assert.deepEqual(fired, ['timeout']);
  });

  it('starts no timer in an error state', () => {
    const scheduled: unknown[] = [];
    for (const code of Object.keys(COPY).filter((name) => name !== 'starting')) {
      assert.ok(STATES[code], `${code} is a state`);
      watchStartup(code, (run: () => void, ms: number) => scheduled.push({ run, ms }), () => {});
    }
    assert.equal(scheduled.length, 0);
  });
});

describe('splash files', () => {
  it('writes text with textContent only, never through an HTML sink', () => {
    assert.ok(exists('splash.js'), 'splash.js exists');
    const script = read('splash.js');
    assert.match(script, /textContent/);
    for (const sink of ['inner' + 'HTML', 'outer' + 'HTML', 'insertAdjacent' + 'HTML', 'document.' + 'write', 'DOM' + 'Parser', 'eval(', 'new Function']) {
      assert.ok(!script.includes(sink), `splash.js must not use ${sink}`);
    }
  });

  it('keeps colour literals out of splash.css and splash.js', () => {
    assert.ok(exists('splash.css'), 'splash.css exists');
    const css = read('splash.css');
    const script = read('splash.js');
    for (const [name, text] of [['splash.css', css], ['splash.js', script]] as const) {
      assert.ok(!HEX.test(text), `${name} has a hex colour`);
      assert.ok(!FUNCTIONAL.test(text), `${name} has a functional colour`);
    }
    for (const { property, value } of cssValues(css)) {
      for (const word of value.toLowerCase().match(/[a-z]+/g) ?? []) {
        assert.ok(!NAMED_COLOURS.has(word), `splash.css ${property} uses the colour name ${word}`);
      }
    }
    assert.ok(!/\.style\b|setAttribute\(\s*['"]style/.test(script), 'splash.js sets no inline style');
  });

  it('uses the design tokens for the colours it needs', () => {
    const css = read('splash.css');
    for (const token of ['--color-bg', '--color-surface', '--color-border', '--color-accent', '--color-text', '--color-text-muted', '--tone-error']) {
      assert.ok(css.includes(`var(${token})`), `splash.css uses ${token}`);
    }
  });

  it('keeps the layout rules of the UI-SPEC', () => {
    const css = read('splash.css');
    assert.match(css, /max-width:\s*28rem/);
    assert.match(css, /overflow-wrap:\s*anywhere/);
    assert.match(css, /-webkit-line-clamp:\s*3/);
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /1\.2s\s+linear/);
    assert.ok(!/overflow-x:\s*(?:auto|scroll)/.test(css), 'no horizontal scroll');
  });

  it('is an English page with one heading, local files only and no inline code or style', () => {
    assert.ok(exists('index.html'), 'index.html exists');
    const html = read('index.html');
    assert.match(html, /<html lang="en"[\s>]/);
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
    assert.match(html, /href="tokens\.css"/);
    assert.match(html, /href="splash\.css"/);
    assert.match(html, /<script type="module" src="splash\.js"><\/script>/);
    assert.ok(!/<script(?![^>]*\bsrc=)/.test(html), 'no inline script');
    assert.ok(!/<style[\s>]/.test(html), 'no style element');
    assert.ok(!/\sstyle=/.test(html), 'no style attribute');
    assert.ok(!/\son[a-z]+=/i.test(html), 'no event handler attribute');
    assert.ok(!/https?:\/\//.test(html), 'no remote URL');
  });

  it('keeps its token copy equal to src/design/tokens.css, byte for byte', () => {
    assert.ok(exists('tokens.css'), 'tokens.css exists in the splash');
    const source = readFileSync(path.join(root, 'src', 'design', 'tokens.css'));
    assert.ok(readFileSync(path.join(splashDir, 'tokens.css')).equals(source), 'run: node scripts/sync-splash-tokens.mjs');
  });

  it('makes the copy with scripts/sync-splash-tokens.mjs', () => {
    const scratch = mkdtempSync(path.join(tmpdir(), 'splash-tokens-'));
    try {
      const target = path.join(scratch, 'tokens.css');
      execFileSync(process.execPath, [path.join(root, 'scripts', 'sync-splash-tokens.mjs'), target], { stdio: 'pipe' });
      assert.ok(readFileSync(target).equals(readFileSync(path.join(root, 'src', 'design', 'tokens.css'))));
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
});
