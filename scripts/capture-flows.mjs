#!/usr/bin/env node
// Re-runnable capture of the room and session flows, driven by a headless Chrome (playwright-core) against a server
// whose `claude` is scripts/fake-claude.mjs. The PNGs under docs/parity/ are the visual reference the later builds are
// compared with (FORK-03, D-19); the checklist beside them says what to look at and what is not a failure.
//
//   node scripts/capture-flows.mjs --server-dir <checkout> [--locale fr-FR] [--out docs/parity] [--flows a,b]
//       starts `node server/index.ts` in <checkout> (built: dist/ present) on a free port, with a throw-away data
//       folder, a throw-away HOME and a throw-away project folder, once per flow so every flow starts clean.
//   node scripts/capture-flows.mjs --base-url <url> --secret-file <path> [--locale en-US]
//       attaches to a build that is already running (the later Tauri/Rust parity run). Its data is not reset between
//       flows: start it clean for each flow you care about (--flows), or accept the sessions left by the one before.
//   --images
//       instead of the parity flows, writes the nine README images (office, automations, automations-runs, crew,
//       focus, secret-box, servers-room, sky, themes) at 1400x900. Run on the cleaned build (plan 01-37).
//   --chrome <path>   Chrome or Chromium (default: OFFICE_CHROME, then /usr/bin/google-chrome)
//
// The pairing secret is read from a file, used once in the /pair URL and never printed; the server's own output (which
// shows it) is discarded. The browser is cut off from everything but the server's address.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '..');
const FAKE_CLAUDE = path.join(HERE, 'fake-claude.mjs');
const VIEWPORT = { width: 1400, height: 900 };
const NARROW = { width: 380, height: 700 };
const STEP_TIMEOUT_MS = 20_000;
/** The version the What's New dialog of the capture target is told was already seen (it would cover every shot). */
const SEEN_RELEASE = '1.37.6';

const FLOW_NAMES = [
  'room-idle', 'room-busy', 'session-start', 'permission-prompt', 'cancel', 'break-room', 'automation-room', 'edit-diff',
  'rate-limit-pause', 'subagents-workflow', 'settings', 'crew', 'search-palette', 'onboarding', 'header-380',
];
const IMAGE_NAMES = ['office', 'automations', 'automations-runs', 'crew', 'focus', 'secret-box', 'servers-room', 'sky', 'themes'];

/** The few texts the capture has to read off the page, by interface language (the rest is found by structure). */
const WORDS = {
  fr: { interrupt: /^Interrompre/, rest: /^Repos/, crewQuery: 'Équipe' },
  en: { interrupt: /^Interrupt/, rest: /^Rest/, crewQuery: 'Crew' },
};

/** What each flow shows, what to check in it, and what is expected to differ in later builds. */
const CHECKLIST = {
  'room-idle': {
    shows: 'The office with nobody working and the launcher open beside it.',
    check: 'Room drawn (desks, door, window), header with the three room buttons, dashboards, focus, search, settings; launcher panel with its tabs, intro and field.',
    expected: 'Radio control, mods button and any update indicator gone from the header; English text; product name.',
  },
  'room-busy': {
    shows: 'Eight sessions on mixed fixtures: some at work, some waiting for an answer, some done.',
    check: 'People at desks with name tags and state badges, the status list with its groups, the room counter on the office button, the quota meter, a session window open.',
    expected: 'Same removals as room-idle; people may sit at other desks (placement is not seeded).',
  },
  'session-start': {
    shows: 'A session just started from the launcher, its first turn streaming.',
    check: 'User message and the streamed answer in the feed, interrupt button in the composer, session header with its state.',
    expected: 'English text; no pop-out button in the session header.',
  },
  'permission-prompt': {
    shows: 'A tool call waiting for yes, no or always.',
    check: 'Permission card with the tool, its exact detail and the three buttons; the session marked as waiting for the user.',
    expected: 'English text only.',
  },
  cancel: {
    shows: 'A turn interrupted from the composer.',
    check: 'Interrupt button gone, the turn closed, the session ready again.',
    expected: 'English text only.',
  },
  'break-room': {
    shows: 'The break room with a resting session.',
    check: 'Lounge furniture, the resting person on a sofa, the second room button pressed.',
    expected: 'Same header removals as room-idle.',
  },
  'automation-room': {
    shows: 'The server room with an automation running and the automations card.',
    check: 'Server room drawn, a robot at work, the card with the count and the next start.',
    expected: 'The messenger fields are gone from the automation dialog (not in this shot); English text.',
  },
  'edit-diff': {
    shows: 'A file edit shown as a diff in the feed.',
    check: 'Diff block with the path, removed and added lines, colours of both.',
    expected: 'English text only.',
  },
  'rate-limit-pause': {
    shows: 'A session paused by the usage limit.',
    check: 'Pause banner with the time it resumes and the resume-now button; the quota meter in the header.',
    expected: 'English text only.',
  },
  'subagents-workflow': {
    shows: 'A session that hired sub-agents and one running a workflow.',
    check: 'Sub-agent rows with their name, task and status in the feed; workflow progress; agents in the room.',
    expected: 'English text only.',
  },
  settings: {
    shows: 'The settings dialog on its first section.',
    check: 'Section menu on the left, rows with their hints, close button.',
    expected: 'Connections (messengers), phone access, radio, mods, What\'s New, app update, Claude Desktop and language rows are gone; sections renumbered accordingly; English text.',
  },
  crew: {
    shows: 'The crew dialog (people and pet).',
    check: 'People list on the left (an empty crew shows a new-person draft), the look editor with its tabs, the pet entry.',
    expected: 'English text only.',
  },
  'search-palette': {
    shows: 'The search palette opened with Ctrl+K.',
    check: 'Input, the list of actions and sessions, their keywords, the keyboard hints.',
    expected: 'Entries for mods, radio, phone access, What\'s New and language are gone; English text.',
  },
  onboarding: {
    shows: 'The first-start dialog on a fresh data folder.',
    check: 'First step with its copy, the step markers, the buttons.',
    expected: 'Language selector, the messenger and mods slides and their art are gone; the product name changes; English text.',
  },
  'header-380': {
    shows: 'The header at 380 x 700 with a session started so the quota meter is shown.',
    check: 'Room buttons, search, settings and the quota meter all visible, none clipped or overlapping.',
    expected: 'Radio and mods buttons gone, which leaves more room; no control may be clipped. Compare with the measured edges below: they are the baseline for the backstop on the later layout.',
  },
};

const { values: options } = parseArgs({
  options: {
    'server-dir': { type: 'string' },
    'base-url': { type: 'string' },
    'secret-file': { type: 'string' },
    out: { type: 'string', default: path.join(REPO, 'docs', 'parity') },
    chrome: { type: 'string' },
    flows: { type: 'string' },
    locale: { type: 'string', default: 'en-US' },
    images: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});

if (options.help || (!options['server-dir'] && !options['base-url'])) {
  console.log('usage: node scripts/capture-flows.mjs (--server-dir <checkout> | --base-url <url> --secret-file <path>) [--out dir] [--flows a,b] [--locale tag] [--chrome path] [--images]');
  process.exit(options.help ? 0 : 2);
}
if (options['base-url'] && !options['secret-file']) {
  console.error('--base-url needs --secret-file');
  process.exit(2);
}

const language = options.locale.toLowerCase().startsWith('fr') ? 'fr' : 'en';
const words = WORDS[language];
const outDir = path.resolve(options.out);
const chromePath = options.chrome ?? process.env.OFFICE_CHROME ?? '/usr/bin/google-chrome';
const secrets = new Set();
/** Text that may reach the console, with every secret this run knows taken out. */
const redact = (text) => [...secrets].reduce((shown, secret) => shown.split(secret).join('<secret>'), String(text));
const log = (message) => console.log(redact(message));

// ---------------------------------------------------------------------------------------------------------------
// The target: a server this script starts (fresh data per call), or one that is already running.

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Starts the checkout's server with its own data, home and project folders; `seed` says what the data holds. */
async function startServer(serverDir, seed) {
  const base = mkdtempSync(path.join(os.tmpdir(), 'capture-'));
  const data = path.join(base, 'data');
  const home = path.join(base, 'home');
  const root = path.join(base, 'work');
  const projects = ['lab1', 'lab2'];
  for (const directory of [data, home, root, ...projects.map((name) => path.join(root, name))]) mkdirSync(directory, { recursive: true });
  const port = await freePort();
  const hooksPort = await freePort();
  if (seed.settings) {
    // classic window style, the office theme, motion reduced so frames hold still; no festival decoration, so the
    // room does not depend on the date of the capture
    const settings = {
      onboarded: true, roots: [root], defaultFolder: path.join(root, 'lab1'), windowStyle: 'classic', theme: 'office', reduceMotion: true, festivals: false,
      ...seed.settings,
    };
    writeFileSync(path.join(data, 'settings.json'), JSON.stringify(settings, null, 2), { mode: 0o600 });
  }
  const webhook = { id: 'hook0001', token: 'capture-webhook-token-capture-webhook-0001' };
  if (seed.triggers) {
    const trigger = (extra) => ({
      cwd: path.join(root, 'lab1'), prompt: 'fixture:simple-turn@20', permissionMode: 'auto', enabled: true, role: '', model: '', remote: false, browser: '',
      allowedTools: [], messengers: [], notifyDone: false, maxCost: 0, maxMinutes: 0, createdAt: 1_700_000_000_000, ...extra,
    });
    const triggers = [
      trigger({ id: 'cron0001', token: 'capture-cron-token-capture-cron-token-0001', name: 'Morning review', kind: 'cron', cron: '0 8 * * 1-5' }),
      trigger({ id: webhook.id, token: webhook.token, name: 'Suggest fixes', kind: 'webhook', cron: '', prompt: 'fixture:subagent-background@0.3' }),
    ];
    writeFileSync(path.join(data, 'triggers.json'), JSON.stringify({ triggers, runs: [] }), { mode: 0o600 });
  }
  const environment = {
    PATH: process.env.PATH, HOME: home, PORT: String(port), OFFICE_HOOKS_PORT: String(hooksPort), OFFICE_DIR: data, OFFICE_ROOTS: root,
    CLAUDE_BIN: FAKE_CLAUDE, OFFICE_IDLE_MINUTES: '600', OFFICE_MAX_LIVE: '24', LANG: 'C.UTF-8', TZ: 'UTC',
  };
  // stdout shows the pairing link: it is never read
  const child = spawn(process.execPath, ['server/index.ts'], { cwd: serverDir, env: environment, stdio: ['ignore', 'ignore', 'pipe'] });
  let failure = '';
  child.stderr.on('data', (chunk) => { failure = (failure + chunk).slice(-2000); });
  const secretFile = path.join(data, 'secret');
  for (let waited = 0; !existsSync(secretFile) || readFileSync(secretFile, 'utf8').trim() === ''; waited += 100) {
    if (child.exitCode !== null || waited > 15_000) throw new Error(`the server did not start: ${redact(failure).trim() || 'no output'}`);
    await sleep(100);
  }
  const secret = readFileSync(secretFile, 'utf8').trim();
  secrets.add(secret);
  await waitForPort(port);
  return {
    baseUrl: `http://127.0.0.1:${port}`, secret, root, hooksPort, webhook,
    async stop() {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(3000)]);
      if (child.exitCode === null) child.kill('SIGKILL');
      rmSync(base, { recursive: true, force: true });
    },
  };
}

async function waitForPort(port) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const open = await new Promise((resolve) => {
      const socket = net.connect(port, '127.0.0.1', () => { socket.destroy(); resolve(true); });
      socket.once('error', () => resolve(false));
    });
    if (open) return;
    await sleep(100);
  }
  throw new Error(`nothing answers on port ${port}`);
}

/** A target for one flow. Attached builds are shared and left running. */
async function acquireTarget(seed) {
  if (options['base-url']) {
    const secret = readFileSync(options['secret-file'], 'utf8').trim();
    secrets.add(secret);
    return { baseUrl: options['base-url'].replace(/\/$/, ''), secret, root: null, hooksPort: null, webhook: null, async stop() {} };
  }
  return startServer(path.resolve(options['server-dir']), seed);
}

// ---------------------------------------------------------------------------------------------------------------
// The page.

async function openPage(browser, target, { viewport = VIEWPORT, fresh = false, clock } = {}) {
  const context = await browser.newContext({ viewport, locale: options.locale, deviceScaleFactor: 1, colorScheme: 'dark', timezoneId: 'UTC' });
  context.setDefaultTimeout(STEP_TIMEOUT_MS);
  const origin = new URL(target.baseUrl).origin;
  // nothing but the server's own address: no font, picture or stream from elsewhere
  await context.route((url) => url.origin !== origin && url.protocol !== 'data:' && url.protocol !== 'blob:', (route) => route.abort());
  if (!fresh) await context.addInitScript((release) => { try { localStorage.setItem('poste:whats-new', JSON.stringify(release)); } catch { /* storage blocked */ } }, SEEN_RELEASE);
  if (clock) await context.addInitScript(fixedClock, clock);
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  try {
    await page.goto(`${origin}/pair?secret=${encodeURIComponent(target.secret)}`);
  } catch (error) {
    throw new Error(redact(error instanceof Error ? error.message : error));
  }
  await page.locator('header.cp-header, .cp-onboarding').first().waitFor();
  return { page, context, target, close: () => context.close() };
}

/** Runs in the page before anything else: the clock stands at `time` (ms since the epoch) and keeps counting. */
function fixedClock(time) {
  const RealDate = Date;
  const offset = time - RealDate.now();
  class FakeDate extends RealDate {
    constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + offset); }
    static now() { return RealDate.now() + offset; }
  }
  globalThis.Date = FakeDate;
}

/** Waits until the room canvas changes little between samples: people have walked to their seats. */
async function waitForRoom(page, limitMs = 20_000) {
  const sample = () => page.evaluate(() => {
    const canvas = document.querySelector('.cp-room canvas');
    if (!(canvas instanceof HTMLCanvasElement) || !canvas.width) return null;
    const context = canvas.getContext('2d');
    if (!context) return null;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const picked = [];
    for (let at = 0; at < data.length; at += 4 * 97) picked.push(data[at], data[at + 1], data[at + 2]);
    return picked;
  });
  let before = await sample();
  let calm = 0;
  for (let waited = 0; waited < limitMs && calm < 3; waited += 500) {
    await sleep(500);
    const after = await sample();
    if (before && after && after.length === before.length) {
      let differing = 0;
      for (let at = 0; at < after.length; at += 1) if (after[at] !== before[at]) differing += 1;
      calm = differing / after.length < 0.004 ? calm + 1 : 0;
    }
    before = after;
  }
}

/** A screenshot once fonts are loaded and the room holds still. */
async function shoot(page, file, { room = true, clip, fullPage = false } = {}) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(2, 2);
  if (room) await waitForRoom(page);
  mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, ...(clip ? { clip } : {}), fullPage });
  log(`  wrote ${path.relative(process.cwd(), file) || file}`);
}

/** A message to the server over the page's own WebSocket (same origin, so the cookie and Origin are the page's). */
async function send(page, message) {
  await page.evaluate((payload) => new Promise((resolve, reject) => {
    const socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws`);
    socket.onopen = () => { socket.send(JSON.stringify(payload)); setTimeout(() => { socket.close(); resolve(null); }, 250); };
    socket.onerror = () => reject(new Error('websocket'));
  }), message);
}

const interruptButton = (page) => page.locator('.cp-composer__actions').getByRole('button', { name: words.interrupt });

/** Types a request into the launcher (opening it with N when it is not there) and starts it. */
async function startSession(page, text) {
  const field = page.locator('#launcher-field');
  if (!(await field.isVisible())) {
    await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
    await page.keyboard.press('n');
    await field.waitFor({ state: 'visible' });
  }
  await field.fill(text);
  await page.locator('.cp-launcher__send').click();
  await page.locator('.cp-feed__item[data-kind="user"]', { hasText: text }).first().waitFor();
}

/** Waits for the office button's counter to show `count` people in the room. */
async function waitForOfficeCount(page, count) {
  await page.waitForFunction((expected) => document.querySelector('.cp-header nav button .cp-header__room-count')?.textContent === String(expected), count);
}

async function openPalette(page) {
  await page.keyboard.press('Control+k');
  await page.locator('dialog[open]').waitFor();
}

// ---------------------------------------------------------------------------------------------------------------
// The flows. Each one gets a page on its own target and writes its PNG.

const png = (name) => path.join(outDir, `${name}.png`);
const COMMON_SEED = { settings: {} };
/** What a flow measured, by flow name: written into the checklist. */
const measured = {};

/** Starts every request, one after the other, returning once each one is in its window. */
async function startAll(page, requests) {
  for (const request of requests) await startSession(page, request);
}

const BUSY_REQUESTS = [
  'fixture:permission-allowed@20', 'fixture:permission-denied@20', 'fixture:edit-turn@20', 'fixture:subagent-background@0.25',
  'fixture:workflow@0.25', 'fixture:simple-turn@20', 'fixture:subagent-revived@0.25', 'fixture:bash-background@0.25',
];

const FLOWS = {
  'room-idle': {
    seed: COMMON_SEED,
    async run({ page }) {
      await page.locator('#launcher-field').waitFor();
      await shoot(page, png('room-idle'));
    },
  },
  'room-busy': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startAll(page, BUSY_REQUESTS);
      await waitForOfficeCount(page, BUSY_REQUESTS.length);
      await shoot(page, png('room-busy'));
    },
  },
  'session-start': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startSession(page, 'fixture:simple-turn@1');
      await interruptButton(page).first().waitFor();
      await shoot(page, png('session-start'));
    },
  },
  'permission-prompt': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startSession(page, 'fixture:permission-allowed@20');
      await page.locator('.cp-permission').first().waitFor();
      await shoot(page, png('permission-prompt'));
    },
  },
  cancel: {
    seed: COMMON_SEED,
    async run({ page }) {
      await startSession(page, 'fixture:workflow@0.5');
      const stop = interruptButton(page).first();
      await stop.waitFor();
      await page.locator('.cp-feed__item[data-kind="assistant"], .cp-feed__item[data-kind="tools"]').first().waitFor();
      await stop.click();
      await interruptButton(page).first().waitFor({ state: 'detached' });
      await page.locator('.cp-composer__actions button[type="submit"]').first().waitFor();
      await shoot(page, png('cancel'));
    },
  },
  'break-room': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startAll(page, ['fixture:simple-turn@20', 'fixture:edit-turn@20']);
      await page.locator('.cp-feed__item[data-kind="turn"]').first().waitFor();
      await page.locator('.cp-detail__more button[aria-haspopup="menu"]').first().click();
      await page.locator('.cp-detail__menu [role="menuitem"]', { hasText: words.rest }).first().click();
      await page.locator('.cp-header nav button').nth(1).click();
      await page.locator('.cp-header nav button[aria-pressed="true"]').nth(0).waitFor();
      await shoot(page, png('break-room'));
    },
  },
  'automation-room': {
    seed: { settings: {}, triggers: true },
    async run({ page, target }) {
      if (target.hooksPort && target.webhook) {
        const response = await fetch(`http://127.0.0.1:${target.hooksPort}/hooks/${target.webhook.id}/${target.webhook.token}`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
        if (!response.ok) log(`  webhook answered ${response.status}`);
      }
      await page.locator('.cp-header nav button').nth(2).click();
      await page.locator('.cp-server-card').waitFor();
      await shoot(page, png('automation-room'));
    },
  },
  'edit-diff': {
    // the diff is in the feed only with "detailed actions" on
    seed: { settings: { detailedActions: true } },
    async run({ page }) {
      await startSession(page, 'fixture:edit-turn@20');
      await page.locator('[data-kind="diff"]').first().waitFor();
      await page.locator('.cp-feed__item[data-kind="turn"]').first().waitFor();
      await shoot(page, png('edit-diff'));
    },
  },
  'rate-limit-pause': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startSession(page, 'fixture:rate-limit-hit@20');
      await page.locator('.cp-compact-hint[data-level="paused"]').waitFor();
      await shoot(page, png('rate-limit-pause'));
    },
  },
  'subagents-workflow': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startSession(page, 'fixture:subagent-forwarded@2');
      await startSession(page, 'fixture:workflow@1');
      await page.locator('.cp-feed__item[data-kind="subagent"], .cp-feed__item[data-kind="tools"]').first().waitFor();
      await sleep(1500);
      await shoot(page, png('subagents-workflow'));
    },
  },
  settings: {
    seed: COMMON_SEED,
    async run({ page }) {
      await page.locator('.cp-header__settings').click();
      await page.locator('dialog[open]').waitFor();
      await shoot(page, png('settings'));
    },
  },
  crew: {
    seed: COMMON_SEED,
    async run({ page }) {
      await openPalette(page);
      await page.locator('dialog[open] input').first().fill(words.crewQuery);
      await page.keyboard.press('Enter');
      await page.locator('dialog[open]').last().waitFor();
      await page.locator('dialog[open] .cp-face, dialog[open] img').first().waitFor();
      await shoot(page, png('crew'), { room: false });
    },
  },
  'search-palette': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startSession(page, 'fixture:simple-turn@20');
      await page.locator('.cp-feed__item[data-kind="turn"]').first().waitFor();
      await openPalette(page);
      await page.locator('dialog[open] [role="option"], dialog[open] li').first().waitFor();
      await shoot(page, png('search-palette'));
    },
  },
  onboarding: {
    seed: { settings: null },
    fresh: true,
    async run({ page }) {
      await page.locator('.cp-onboarding__card').waitFor();
      await shoot(page, png('onboarding'), { room: false });
    },
  },
  'header-380': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startSession(page, 'fixture:simple-turn@20');
      await page.locator('.cp-feed__item[data-kind="turn"]').first().waitFor();
      await page.locator('.cp-quota').first().waitFor();
      await page.setViewportSize(NARROW);
      await page.locator('header.cp-header').waitFor();
      await sleep(400);
      // where the right edge of each header control falls, against the 380 px viewport
      const edges = await page.evaluate(() => Object.fromEntries([['quota', '.cp-quota'], ['search', '.cp-header__search'], ['settings', '.cp-header__settings']]
        .map(([name, selector]) => [name, Math.round(document.querySelector(selector)?.getBoundingClientRect().right ?? -1)])));
      const clipped = Object.entries(edges).filter(([, right]) => right > NARROW.width || right < 0).map(([name]) => name);
      measured['header-380'] = `right edges (px, viewport ${NARROW.width}): quota ${edges.quota}, search ${edges.search}, settings ${edges.settings}; ${clipped.length ? `past the edge or missing: ${clipped.join(', ')}` : 'all inside the viewport'}`;
      log(`  ${measured['header-380']}`);
      const box = await page.locator('header.cp-header').boundingBox();
      const height = Math.min(NARROW.height, Math.ceil((box?.y ?? 0) + (box?.height ?? 120)) + 16);
      await shoot(page, png('header-380'), { room: false, clip: { x: 0, y: 0, width: NARROW.width, height } });
    },
  },
};

// ---------------------------------------------------------------------------------------------------------------
// The README images (--images): the same rig, richer scenes.

/** Several scenes composed side by side in one picture, drawn in the page (no image library). */
async function composeSideBySide(browser, shots, file) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const urls = shots.map((buffer) => `data:image/png;base64,${buffer.toString('base64')}`);
  await page.setContent('<canvas id="c"></canvas>');
  await page.evaluate(async (list) => {
    const images = await Promise.all(list.map((src) => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = src; })));
    const canvas = document.getElementById('c');
    // the room itself: the part of the page where it is drawn
    const slice = 780;
    canvas.width = slice * images.length;
    canvas.height = 560;
    const draw = canvas.getContext('2d');
    for (const [index, image] of images.entries()) draw.drawImage(image, 60, 200, slice, 560, index * slice, 0, slice, 560);
  }, urls);
  const element = await page.locator('#c').screenshot();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, element);
  log(`  wrote ${path.relative(process.cwd(), file) || file}`);
  await context.close();
}

const IMAGE_FLOWS = {
  office: {
    seed: COMMON_SEED,
    async run({ page }) {
      await startAll(page, BUSY_REQUESTS);
      await waitForOfficeCount(page, BUSY_REQUESTS.length);
      await shoot(page, png('office'));
    },
  },
  automations: {
    seed: { settings: {}, triggers: true },
    async run({ page }) {
      await page.locator('.cp-header nav button').nth(2).click();
      await page.locator('.cp-server-card button').click();
      await page.locator('dialog[open]').waitFor();
      await shoot(page, png('automations'), { room: false });
    },
  },
  'automations-runs': {
    seed: { settings: {}, triggers: true },
    async run({ page, target }) {
      if (target.hooksPort && target.webhook) {
        await fetch(`http://127.0.0.1:${target.hooksPort}/hooks/${target.webhook.id}/${target.webhook.token}`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
      }
      await page.locator('.cp-header nav button').nth(2).click();
      await page.locator('.cp-server-card button').click();
      await page.locator('dialog[open]').waitFor();
      await page.locator('dialog[open] button', { hasText: 'Suggest fixes' }).first().click();
      const runs = page.locator('dialog[open] .cp-trigger__runs li').first();
      await runs.waitFor();
      await runs.scrollIntoViewIfNeeded();
      await shoot(page, png('automations-runs'), { room: false });
    },
  },
  crew: FLOWS.crew,
  focus: {
    seed: COMMON_SEED,
    async run({ page }) {
      await startAll(page, ['fixture:simple-turn@20', 'fixture:edit-turn@20', 'fixture:workflow@0.5']);
      await page.locator('.cp-header nav button[aria-label]').last().click();
      await page.locator('.cp-detail').first().waitFor();
      await shoot(page, png('focus'), { room: false });
    },
  },
  'secret-box': {
    seed: COMMON_SEED,
    async run({ page }) {
      await startAll(page, ['fixture:permission-allowed@20']);
      await page.locator('.cp-permission').first().waitFor();
      await shoot(page, png('secret-box'));
    },
  },
  'servers-room': {
    seed: { settings: {}, triggers: true },
    async run({ page, target }) {
      if (target.hooksPort && target.webhook) {
        await fetch(`http://127.0.0.1:${target.hooksPort}/hooks/${target.webhook.id}/${target.webhook.token}`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
      }
      await page.locator('.cp-header nav button').nth(2).click();
      await page.locator('.cp-server-card').waitFor();
      await shoot(page, png('servers-room'));
    },
  },
  sky: {
    seed: COMMON_SEED,
    async run({ target, browser }) {
      // the same office at noon, at night and on a winter evening: only the clock of the page changes
      const shots = [];
      for (const [hour, month] of [[12, 5], [23, 5], [17, 11]]) {
        const clock = Date.UTC(2026, month, 15, hour, 0, 0);
        const scene = await openPage(browser, target, { clock });
        await startAll(scene.page, BUSY_REQUESTS.slice(0, 4));
        await scene.page.locator('.cp-detail .cp-composer__actions').first().waitFor();
        await scene.page.keyboard.press('Escape');
        await waitForRoom(scene.page);
        shots.push(await scene.page.screenshot());
        await scene.close();
      }
      await composeSideBySide(browser, shots, png('sky'));
    },
  },
  themes: {
    seed: COMMON_SEED,
    async run({ page, browser }) {
      await startAll(page, BUSY_REQUESTS.slice(0, 4));
      const shots = [];
      for (const theme of ['office', 'space', 'forest']) {
        await send(page, { t: 'preferences', preferences: { theme } });
        await sleep(600);
        await waitForRoom(page);
        shots.push(await page.screenshot());
      }
      await composeSideBySide(browser, shots, png('themes'));
    },
  },
};

// ---------------------------------------------------------------------------------------------------------------

function gitFacts(directory) {
  const run = (...args) => { try { return execFileSync('git', ['-C', directory, ...args], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } };
  return { commit: run('rev-parse', '--short=7', 'HEAD'), subject: run('log', '-1', '--format=%s') };
}

function writeChecklist(facts) {
  const lines = [
    '# Parity capture checklist',
    '',
    'Reference captures of the room and session flows. Compare a later build with these by reading, not by pixel diff: the first captures show the untouched upstream (French interface, features that were later removed still present).',
    '',
    '## Capture metadata',
    '',
    `- Commit: \`${facts.commit}\`${facts.subject && facts.subject !== 'unknown' ? ` (${facts.subject})` : ''}`,
    `- Date: ${facts.date}`,
    `- Browser: ${facts.browser} (headless)`,
    `- Locale: ${options.locale}`,
    `- Viewport: ${VIEWPORT.width} x ${VIEWPORT.height} (header-380: ${NARROW.width} x ${NARROW.height})`,
    '- Settings seeded: onboarding done, one project folder, classic window style, office theme, reduced motion, festival decoration off; edit-diff also turns on detailed actions, which is what puts the diff in the feed. The onboarding flow runs on a fresh data folder.',
    '- Claude: `scripts/fake-claude.mjs` replaying `server/fixtures/*.jsonl`.',
    `- Re-run: \`node scripts/capture-flows.mjs ${options['base-url'] ? '--base-url <url> --secret-file <path>' : '--server-dir <checkout>'} --locale ${options.locale}\``,
    '',
    '## What is not a failure',
    '',
    '- Chromium against WebKitGTK: font rasterisation, scrollbars and form control rendering differ.',
    '- People sit at other desks and take other names from run to run; the sky and clock follow the time of day.',
    '- The project folder shown in the launcher and dialogs is a temporary folder and changes at every run.',
    '- English text and the product name replace the French text and "Open Space" in later builds.',
    '',
    '## Flows',
    '',
  ];
  for (const name of FLOW_NAMES) {
    const entry = CHECKLIST[name];
    lines.push(`### ${name}`, '', `![${name}](${name}.png)`, '', `- Shows: ${entry.shows}`, `- What to check: ${entry.check}`, `- Expected differences: ${entry.expected}`);
    if (measured[name]) lines.push(`- Measured in this capture: ${measured[name]}`);
    lines.push('');
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'CHECKLIST.md'), `${lines.join('\n')}`);
  log(`  wrote ${path.relative(process.cwd(), path.join(outDir, 'CHECKLIST.md'))}`);
}

async function main() {
  const catalogue = options.images ? IMAGE_FLOWS : FLOWS;
  const known = options.images ? IMAGE_NAMES : FLOW_NAMES;
  const wanted = options.flows ? options.flows.split(',').map((name) => name.trim()).filter(Boolean) : known;
  const unknown = wanted.filter((name) => !known.includes(name));
  if (unknown.length) { console.error(`unknown flow: ${unknown.join(', ')}`); process.exit(2); }

  const browser = await chromium.launch({ executablePath: chromePath, headless: true, args: ['--hide-scrollbars=false', '--force-color-profile=srgb'] });
  const failures = [];
  try {
    for (const name of wanted) {
      log(`${name}`);
      const spec = catalogue[name];
      let target;
      try {
        target = await acquireTarget(spec.seed);
        const session = await openPage(browser, target, { fresh: spec.fresh === true });
        try { await spec.run({ ...session, browser }); } finally { await session.close(); }
      } catch (error) {
        failures.push(name);
        console.error(`  failed: ${redact(error instanceof Error ? error.message : error)}`);
      } finally {
        if (target) await target.stop();
      }
    }
    if (!options.images && wanted.length === FLOW_NAMES.length) {
      const facts = options['server-dir'] ? gitFacts(path.resolve(options['server-dir'])) : { commit: 'unknown', subject: '' };
      writeChecklist({ ...facts, date: new Date().toISOString().slice(0, 10), browser: `Chrome ${browser.version()}` });
    }
  } finally {
    await browser.close();
  }
  if (failures.length) { console.error(`failed flows: ${failures.join(', ')}`); process.exitCode = 1; }
}

await main();
