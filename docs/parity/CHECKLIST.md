# Parity capture checklist

Reference captures of the room and session flows. Compare a later build with these by reading, not by pixel diff: the first captures show the untouched upstream (French interface, features that were later removed still present).

## Capture metadata

- Commit: `e8078aa` (Open Space 1.37.6)
- Date: 2026-12-03
- Browser: Chrome 158.0.8127.107 (headless)
- Locale: fr-FR
- Viewport: 1400 x 900 (header-380: 380 x 700)
- Settings seeded: onboarding done, one project folder, classic window style, office theme, reduced motion, festival decoration off; edit-diff also turns on detailed actions, which is what puts the diff in the feed. The onboarding flow runs on a fresh data folder.
- Claude: `scripts/fake-claude.mjs` replaying `server/fixtures/*.jsonl`.
- Re-run: `node scripts/capture-flows.mjs --server-dir <checkout> --locale fr-FR`

## What is not a failure

- Chromium against WebKitGTK: font rasterisation, scrollbars and form control rendering differ.
- People sit at other desks and take other names from run to run; the sky and clock follow the time of day.
- The project folder shown in the launcher and dialogs is a temporary folder and changes at every run.
- English text and the product name replace the French text and "Open Space" in later builds.

## Flows

### room-idle

![room-idle](room-idle.png)

- Shows: The office with nobody working and the launcher open beside it.
- What to check: Room drawn (desks, door, window), header with the three room buttons, dashboards, focus, search, settings; launcher panel with its tabs, intro and field.
- Expected differences: Radio control, mods button and any update indicator gone from the header; English text; product name.

### room-busy

![room-busy](room-busy.png)

- Shows: Eight sessions on mixed fixtures: some at work, some waiting for an answer, some done.
- What to check: People at desks with name tags and state badges, the status list with its groups, the room counter on the office button, the quota meter, a session window open.
- Expected differences: Same removals as room-idle; people may sit at other desks (placement is not seeded).

### session-start

![session-start](session-start.png)

- Shows: A session just started from the launcher, its first turn streaming.
- What to check: User message and the streamed answer in the feed, interrupt button in the composer, session header with its state.
- Expected differences: English text; no pop-out button in the session header.

### permission-prompt

![permission-prompt](permission-prompt.png)

- Shows: A tool call waiting for yes, no or always.
- What to check: Permission card with the tool, its exact detail and the three buttons; the session marked as waiting for the user.
- Expected differences: English text only.

### cancel

![cancel](cancel.png)

- Shows: A turn interrupted from the composer.
- What to check: Interrupt button gone, the turn closed, the session ready again.
- Expected differences: English text only.

### break-room

![break-room](break-room.png)

- Shows: The break room with a resting session.
- What to check: Lounge furniture, the resting person on a sofa, the second room button pressed.
- Expected differences: Same header removals as room-idle.

### automation-room

![automation-room](automation-room.png)

- Shows: The server room with an automation running and the automations card.
- What to check: Server room drawn, a robot at work, the card with the count and the next start.
- Expected differences: The messenger fields are gone from the automation dialog (not in this shot); English text.

### edit-diff

![edit-diff](edit-diff.png)

- Shows: A file edit shown as a diff in the feed.
- What to check: Diff block with the path, removed and added lines, colours of both.
- Expected differences: English text only.

### rate-limit-pause

![rate-limit-pause](rate-limit-pause.png)

- Shows: A session paused by the usage limit.
- What to check: Pause banner with the time it resumes and the resume-now button; the quota meter in the header.
- Expected differences: English text only.

### subagents-workflow

![subagents-workflow](subagents-workflow.png)

- Shows: A session that hired sub-agents and one running a workflow.
- What to check: Sub-agent rows with their name, task and status in the feed; workflow progress; agents in the room.
- Expected differences: English text only.

### settings

![settings](settings.png)

- Shows: The settings dialog on its first section.
- What to check: Section menu on the left, rows with their hints, close button.
- Expected differences: Connections (messengers), phone access, radio, mods, What's New, app update, Claude Desktop and language rows are gone; sections renumbered accordingly; English text.

### crew

![crew](crew.png)

- Shows: The crew dialog (people and pet).
- What to check: People list on the left (an empty crew shows a new-person draft), the look editor with its tabs, the pet entry.
- Expected differences: English text only.

### search-palette

![search-palette](search-palette.png)

- Shows: The search palette opened with Ctrl+K.
- What to check: Input, the list of actions and sessions, their keywords, the keyboard hints.
- Expected differences: Entries for mods, radio, phone access, What's New and language are gone; English text.

### onboarding

![onboarding](onboarding.png)

- Shows: The first-start dialog on a fresh data folder.
- What to check: First step with its copy, the step markers, the buttons.
- Expected differences: Language selector, the messenger and mods slides and their art are gone; the product name changes; English text.

### header-380

![header-380](header-380.png)

- Shows: The header at 380 x 700 with a session started so the quota meter is shown.
- What to check: Room buttons, search, settings and the quota meter all visible, none clipped or overlapping.
- Expected differences: Radio and mods buttons gone, which leaves more room; no control may be clipped. Compare with the measured edges below: they are the baseline for the backstop on the later layout.
- Measured in this capture: right edges (px, viewport 380): quota 335, search 405, settings 439; past the edge or missing: search, settings
