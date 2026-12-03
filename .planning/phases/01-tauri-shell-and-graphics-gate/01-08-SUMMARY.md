---
phase: 01-tauri-shell-and-graphics-gate
plan: 08
subsystem: testing
tags: [markdown, xss, marked, parse5, adversarial-tests, dos-guard, vite-ssr, react]

requires:
  - phase: 01-tauri-shell-and-graphics-gate
    provides: "01-06 parse5 (exact 8.1.1) as an approved devDependency"
provides:
  - "src/lib/markdown-guard.ts: pure pre-parse limits (length, lines, blocks, block size, indent, quote/list markers, star runs, delimiters per block)"
  - "mdToHtml falls back to an escaped code block over a limit or when marked throws (escapedFallback)"
  - "src/lib/html-allow-list.ts: parse5 allow-list walker, MARKDOWN_ALLOW / HIGHLIGHT_ALLOW and a 60-payload XSS_CORPUS, reusable by the DiffBlock and served-HTML tests of plan 01-23"
  - "Component-level tests of both Prose.tsx sinks (dangerouslySetInnerHTML and highlightBlocks innerHTML) via Vite SSR"
affects: [01-23 diff and served-HTML adversarial tests, 02 Rust renderer parity]

actuals:
  tokens: 10700
  tasks: 2
  commits: 4
plan_head_before: f11e21bfb29ec180b4c7d89f9ad4163d3b51ddc0
plan_head_after: 946d32a0617ffa232513a8098ea1a7445e7c88c8

tech-stack:
  added: []
  patterns:
    - "Escape-by-construction kept; a pure guard in front of marked and a try/catch behind it, no sanitizer library"
    - "Structural HTML allow-list over parse5 with per-attribute value patterns and Object.hasOwn lookups"
    - "Vite SSR loader (createServer, middleware mode, no listener) to load a TSX component in node:test"

key-files:
  created: [src/lib/markdown-guard.ts, src/lib/markdown-guard.test.ts, src/lib/html-allow-list.ts, src/lib/markdown.adversarial.test.ts, src/command/prose.adversarial.test.ts]
  modified: [src/lib/markdown.ts, src/command/Prose.tsx]

key-decisions:
  - "The guard does not skip fenced code: marked can treat a fence line as HTML-block text, so a fence-aware scan could be blinded; blocks (split on blank lines) carry the counters instead"
  - "Added limits beyond the plan's four (delimiters per block, block size, lines, blocks, all list/quote markers per line) after measuring quadratic marked cases the plan's limits did not cover"
  - "escapedFallback lives in markdown.ts next to the code renderer (shared codeBlock markup) rather than in markdown-guard.ts, to keep the guard pure and avoid an import cycle"
  - "No sanitizer library added; every corpus and abuse case is fixed in the renderer"

patterns-established:
  - "Adversarial tests state a 500 ms budget per abuse input and judge output structure with parse5, not regexes"
  - "A component test drives a duck-typed root for DOM sinks instead of adding jsdom"

requirements-completed: [FORK-06]

coverage:
  - id: D1
    description: "Every payload of the XSS corpus renders through mdToHtml to HTML inside the parse5 allow-list with every href matching SAFE_URL"
    requirement: FORK-06
    verification:
      - kind: unit
        ref: "src/lib/markdown.adversarial.test.ts#mdToHtml against the XSS corpus"
        status: pass
    human_judgment: false
  - id: D2
    description: "Highlighted code output (highlighted, highlightedLines) stays inside span[class=tok-*] and keeps the code text"
    requirement: FORK-06
    verification:
      - kind: unit
        ref: "src/lib/markdown.adversarial.test.ts#the code highlighter against hostile code"
        status: pass
    human_judgment: false
  - id: D3
    description: "Resource-abuse inputs (3000 quote markers, star runs, 1000-level lists, 1 MB without newline, 2 MB of text, unmatched delimiters, many lines and blocks) render in under 500 ms without throwing, falling back to escaped preformatted text"
    requirement: FORK-06
    verification:
      - kind: unit
        ref: "src/lib/markdown.adversarial.test.ts#mdToHtml against inputs built to hurt marked"
        status: pass
      - kind: unit
        ref: "src/lib/markdown.adversarial.test.ts#the delimiter fuzz"
        status: pass
      - kind: unit
        ref: "src/lib/markdown-guard.test.ts"
        status: pass
    human_judgment: false
  - id: D4
    description: "Both Prose.tsx sinks are exercised at the component level with the corpus and hostile code blocks"
    requirement: FORK-06
    verification:
      - kind: unit
        ref: "src/command/prose.adversarial.test.ts"
        status: pass
    human_judgment: false

duration: ~50min
completed: 2026-12-03
status: complete
---

# Phase 1 Plan 08: Markdown adversarial tests Summary

**mdToHtml and Prose.tsx held to a parse5 structural allow-list against a 60-payload XSS corpus, with a pure pre-parse guard and escaped fallback closing the measured marked stack-overflow and quadratic-time inputs.**

## Performance

- **Duration:** about 50 min (start time not captured; estimated)
- **Completed:** 2026-12-03T21:43Z
- **Tasks:** 2
- **Files modified:** 7 (5 created, 2 modified)

## Accomplishments
- Markdown output is judged the way a browser parses it: no element, attribute, comment or href outside the allow-list for any of 60 payloads (script, handlers, iframe/object/embed, javascript:/data:/vbscript: in case, entity and whitespace variants, SVG/MathML, CSS, mXSS shapes, reference links, breakouts, tables, formaction, mention names).
- The marked DoS vectors are closed: `'>'.repeat(3000)` (stack overflow at HEAD), nested lists, and quadratic inputs the research missed (60 KB of `*a ` took 16 s, `@a ` 10 KB took 7 s, `**a ` 8 s, `~a ` 2.7 s, 500k one-letter lines 4 s, 600k tiny paragraphs 0.9 s).
- Both sinks of `Prose.tsx` are tested at the component level: the real component rendered with the corpus (mention names fed through the sessions store), and `highlightBlocks` driven on a duck-typed root with hostile html, javascript, svg, css, json and python blocks, including the streaming-block guards.

## Task Commits

1. **Task 1: Markdown corpus with structural allow-list and resource-abuse guard** - `205efb5` (test, RED: `>`x3000 overflows marked at HEAD, guard module missing), `5529313` (fix, GREEN)
2. **Task 2: Prose.tsx sinks at the component level** - `15bfa68` (test, RED: `highlightBlocks` not exported), `946d32a` (feat, GREEN: `export` added, unit test timing fix)

**Plan metadata:** docs commit for this SUMMARY, STATE and ROADMAP.

## Files Created/Modified
- `src/lib/markdown-guard.ts` - pure `guard(text)` and `LIMITS`
- `src/lib/markdown.ts` - guard before `marked.parse`, try/catch to `escapedFallback`, shared `codeBlock` markup
- `src/lib/html-allow-list.ts` - `allowListViolations`, `MARKDOWN_ALLOW`, `HIGHLIGHT_ALLOW`, `XSS_CORPUS`
- `src/lib/markdown-guard.test.ts`, `src/lib/markdown.adversarial.test.ts` - guard unit tests, corpus, abuse budget, delimiter fuzz, highlighter
- `src/command/Prose.tsx` - `export` on `highlightBlocks` only
- `src/command/prose.adversarial.test.ts` - Vite SSR component test of both sinks

## Decisions Made
See key-decisions. The guard counts per blank-line-separated block and never trusts a "fenced" region, because an HTML block makes marked ignore a fence the scan would honour (covered by a test).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical functionality] Guard limits beyond the plan's four**
- **Found during:** Task 1 (measuring before writing the guard)
- **Issue:** the plan's limits (length, indent, `>` markers, star runs) leave marked quadratic on unmatched delimiters (`*a `, `**a `, `~a `, `@a `, `a@b.c `: 2 to 17 s for 30 to 60 KB), on one huge block (500k lines, 4 s) and on many tiny blocks (0.9 s). D-21 says no case is skipped, so the renderer is hardened further.
- **Fix:** added per-block delimiter budget (1000 of `*_~@`), block size (200 kB), total lines (250k), total blocks (50k), and all quote/list markers per line (32, not only `>`).
- **Files modified:** src/lib/markdown-guard.ts
- **Verification:** delimiter fuzz of 49 units at 1000/6000/60000 repeats and 36 abuse cases, all under 500 ms
- **Committed in:** 5529313

**2. [Rule 3 - Blocking] `escapedFallback` placed in markdown.ts, not markdown-guard.ts**
- **Found during:** Task 1
- **Issue:** the fallback reuses `escapeHtml` and the code-block markup that live in markdown.ts; putting it in the guard would create an import cycle or a copy of the markup.
- **Fix:** `codeBlock` shared by the `code` renderer and `escapedFallback` in markdown.ts; the guard stays pure.
- **Files modified:** src/lib/markdown.ts
- **Verification:** fallback output asserted to equal the renderer's plain-block shape and to pass the allow-list
- **Committed in:** 5529313

**3. [Rule 1 - Bug] Test timing fix in the streaming-block case**
- **Found during:** Task 2 GREEN
- **Issue:** my test changed the block text before the highlighter had read it, so the "text changed meanwhile" case could not fail.
- **Fix:** the fake block returns the original text on the first read and a changed one afterwards.
- **Files modified:** src/command/prose.adversarial.test.ts
- **Committed in:** 946d32a

---

**Total deviations:** 3 auto-fixed (1 Rule 2, 1 Rule 3, 1 Rule 1)
**Impact on plan:** all within the plan's intent (D-21); no new package, no app behaviour change except the fallback for hostile or abusive text.

## Issues Encountered
- A full RED run of the abuse corpus at HEAD takes minutes (quadratic cases), so RED was shown on the named cases (3000 quote markers, missing guard module); the full corpus was run after the guard.
- Over-limit text now shows as a plain escaped code block with a copy button, without a notice (the plan allows no new i18n string).

## Known Stubs
None.

## Deferred Items (out of scope, not fixed)
- `highlighted()` is unbounded: a 1 MB code block took about 1.2 s of main-thread work in a Node measurement. Not an XSS issue and `highlight.ts` is outside this plan's files; worth a size cap when the renderer is next touched.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
Plan 01-23 can reuse `src/lib/html-allow-list.ts` and the Vite SSR loading pattern for `DiffBlock.tsx` and the served-HTML sink. `npm test`: 1406 tests, 1403 pass, 3 skipped (the 3 pre-existing baseline skips); check, lint and build pass; `dist/` and `node_modules/` (installed with `npm ci --ignore-scripts` for this plan) removed.

## Self-Check: PASSED
All five created files exist; commits 205efb5, 5529313, 15bfa68, 946d32a are ancestors of HEAD; acceptance greps: skip/todo count 0 in both adversarial test files, `markdown-guard` in markdown.ts = 1, `XSS_CORPUS` in html-allow-list.ts = 1, `export function highlightBlocks` = 1.
