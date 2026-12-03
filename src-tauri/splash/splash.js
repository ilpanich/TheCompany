// The splash page: shown while the shell starts the server, and again when the shell cannot (plan 01-10).
//
// The shell loads index.html?state=<code>&detail=<text> (detail form-encoded, spaces as +). Every string shown here is in
// STATES below; the shell's free text goes in through textContent only. The page makes no request and calls no Tauri API.
// The view logic is pure so that src/design/splash.test.ts can run it without a DOM.

/** How long the starting state waits for the shell to replace the page with the office. */
export const STARTUP_TIMEOUT_MS = 30_000;

/**
 * Title, body and the detail line template of each state (UI-SPEC, "Splash and in-app error copy").
 * `detail` is the text of the line under the body, with `{detail}` standing for what the shell sent; null means no line.
 */
export const STATES = {
  starting: { error: false, title: 'TheCompany', body: 'Starting the server…', detail: null },
  'node-missing': {
    error: true,
    title: 'Node.js not found',
    body: 'TheCompany needs Node.js 22.18 or newer to run its server. Install it, or set THECOMPANY_NODE to its path, then start TheCompany again.',
    detail: null,
  },
  'node-old': {
    error: true,
    title: 'Node.js is too old',
    body: 'TheCompany needs Node.js 22.18 or newer. Update Node.js, then start TheCompany again.',
    detail: 'Found Node.js {detail}',
  },
  'data-dir': {
    error: true,
    title: 'TheCompany can’t use its data folder',
    body: 'Check that the folder exists and that you can write to it, then start TheCompany again.',
    detail: '{detail}',
  },
  'server-failed': {
    error: true,
    title: 'The server did not start',
    body: 'TheCompany could not start its server. Quit and start it again. If it keeps happening, start it from a terminal to see the error.',
    detail: '{detail}',
  },
  'startup-timeout': {
    error: true,
    title: 'The server is taking too long',
    body: 'No answer after 30 seconds. Quit and start TheCompany again. If it keeps happening, start it from a terminal to see the error.',
    detail: null,
  },
  'server-exited': {
    error: true,
    title: 'The server stopped',
    body: 'The server exited unexpectedly. Quit and start TheCompany again. Conversations are saved on disk; a turn that was running may need to be sent again.',
    detail: '{detail}',
  },
};

const FALLBACK = 'server-failed';

/** The entry for a state code; an unknown, empty or missing code gives the server-failed entry. */
export function resolveState(code) {
  return typeof code === 'string' && Object.hasOwn(STATES, code) ? STATES[code] : STATES[FALLBACK];
}

/** What the page shows for a query string (`location.search`): the state's copy, the detail line and the live-region role. */
export function viewFor(search) {
  const query = new URLSearchParams(search);
  const requested = query.get('state');
  const code = requested === null ? 'starting' : Object.hasOwn(STATES, requested) ? requested : FALLBACK;
  const state = STATES[code];
  const sent = (query.get('detail') ?? '').trim();
  const detail = state.detail !== null && sent !== '' ? state.detail.replace('{detail}', () => sent) : '';
  return {
    code,
    title: state.title,
    body: state.body,
    detail,
    role: state.error ? 'alert' : 'status',
    ariaLive: state.error ? 'assertive' : 'polite',
  };
}

/** Arms the startup timer for the starting state only: `schedule(run, ms)` is setTimeout, `onTimeout` swaps the page. */
export function watchStartup(code, schedule, onTimeout) {
  if (code === 'starting') schedule(onTimeout, STARTUP_TIMEOUT_MS);
}

/** Puts a view on the page. Text only: the detail may come from a child process's output. */
function show(view) {
  document.title = view.title;
  document.documentElement.dataset.state = view.code;
  const live = document.getElementById('live');
  live.setAttribute('role', view.role);
  live.setAttribute('aria-live', view.ariaLive);
  document.getElementById('title').textContent = view.title;
  document.getElementById('body').textContent = view.body;
  const detail = document.getElementById('detail');
  detail.textContent = view.detail;
  detail.hidden = view.detail === '';
}

if (typeof document !== 'undefined') {
  const view = viewFor(location.search);
  show(view);
  watchStartup(view.code, setTimeout, () => show(viewFor('?state=startup-timeout')));
}
