# The side panel leaves no notes (#38) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The side panel stops leaving its two notes: it opens itself only where the session has a surface, and no text from outside it reaches a Text with a control character in it.

**Architecture:** Both fixes are in the panel's one hooks module. The panel's existing `text()` reader becomes the one gate every outside string passes: it takes out escape sequences whole and any other control character. The few reads that skip `text()` today are routed through it. At session start the panel asks `$.session.surfaces()` and opens only with a surface other than the terminal; a surface that attaches later (`session.attach`) opens it then, which keeps today's behaviour for a desktop that attaches after the start.

**Tech Stack:** Claude Code hooks module (TSX, `claude-code` API), tests with `claude-code/testing` run by `claude plugin test`.

**Spec:** `docs/superpowers/specs/2026-12-17-panel-notes-intent.md`

## Global Constraints

- A patch (v0.10.1): cut from `origin/main`, rebased on `origin/main` at hand-over, never on `origin/develop`.
- Area: `plugins/devkit-panel`. Nothing else in the panel changes.
- Checks: `claude plugin validate plugins/devkit-panel` and `claude plugin test plugins/devkit-panel`.
- The repo is public: no project names, personal paths or quotes in commits or code.
- Each commit: one plain sentence, then its own line `Reports: #38`.

## Review Focus

1. An escape sequence in a dashboard field the panel draws through a path other than `text()` (`next`, `folder`, a holder's session id shown as its fallback title): routed through `text()` in Task 2, and in Task 2's test reading.
2. A failed reading whose stderr carries colour codes (node prints them): the problem line shows the words without the codes. Task 2's second test.
3. A reading kept in the store by a session still on 0.10.0 holds the raw strings: `pick()` runs again on every kept reading, so it is cleaned on read. Task 2's test keeps the dirty reading in the store.
4. A view persisted by 0.10.0 (the `view` atom outlives a reload) may hold an uncleaned problem or standing: its shape tag moves from `view-9` to `view-10`, so the old one is declined. Task 2, Step 3.
5. A desktop session whose surface attaches only after `session.start`: it still gets the panel, opened on `session.attach`. Task 1's test.

---

### Task 1: The panel opens itself only where the session has a surface

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (the `session.start` hook; a new `session.attach` hook)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Produces: `openBeside($: EngineInterface, surfaces: readonly string[]): Promise<void>`: opens `{ id: PANE, title: TITLE }` when any of `surfaces` is not `'terminal'`, else nothing.

- [ ] **Step 1: Write the failing test** `'the panel opens itself only where the session has a surface, or once one attaches'`

For each case, a fresh engine with `sessions(on, READ_AT + 5_000)`, `on('session.surfaces', () => ({ value: surfaces }))`, and a `ui.open` hook that counts its calls (answering `{ value: { isPlaced: true } }`):

| surfaces at start | then | `ui.open` calls |
|---|---|---|
| `[]` (a background session) | nothing | 0 |
| `['terminal']` | nothing | 0 |
| `['desktop']` | nothing | 1 |
| `[]` | `$.session.attach({ surface: 'desktop', clientId: 'desktop:default' })` | 1 |
| `['terminal']` | `$.session.attach({ surface: 'terminal', clientId: 'terminal:default' })` | 0 |

`$.session.start({ cwd: '/', surface: <surfaces[0] ?? null>, isInteractive: <surfaces.length > 0> })`, then `time.advance(200)`, then the attach if any.

- [ ] **Step 2: Run it to see it fail**

Run: `claude plugin test plugins/devkit-panel`
Expected: FAIL on the `[]` case (today's hook opens for any `e.surface` but `terminal`, null included).

- [ ] **Step 3: Implement**

In `session.start`, replace `if (e.surface !== 'terminal') void $.ui.open(...)` with `void openBeside($, await $.session.surfaces())`. Add `on('session.attach', ($, e, next) => { void openBeside($, [e.surface]); return next(e) })`. Keep the comment's reason (a terminal's main screen would put it in the conversation) on `openBeside`. If the test engine rejects an unmocked `session.surfaces`, add `on('session.surfaces', () => ({ value: ['desktop'] }))` to `sessions()` and to each test that sets up its own engine and starts a session, rather than catching in the module.

- [ ] **Step 4: Run the tests to see them pass**

Run: `claude plugin test plugins/devkit-panel`
Expected: PASS, every test.

- [ ] **Step 5: Commit**

```bash
git add plugins/devkit-panel/hooks/register.tsx plugins/devkit-panel/hooks/register.test.tsx
git commit -m "The side panel opens itself only where the session has a surface, so a background session gets no note.

Reports: #38"
```

### Task 2: Every string from outside the panel loses its control characters in one place

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx`
- Modify: `plugins/devkit-panel/README.md` (the line on other sessions' words)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Produces: `clean(words: string): string`: escape sequences taken out whole (CSI `ESC [ … final`, OSC `ESC ] … BEL|ESC \`, any other `ESC x`), a tab or line break as a space, then every other character in U+0000–U+001F and U+007F–U+009F taken out.
- `text(value: unknown, fallback = ''): string` returns `clean(value)` for a string; `cut()` already reads through `text()`.

- [ ] **Step 1: Write the failing tests**

`'no outside text reaches the panel with a control character in it'`: a reading `DIRTY`, `LANED`'s project with `ESC = '\x1b[31m'` and `END = '\x1b[0m'` around: the project's name, `next`, `live.version`, an item's title, a problem line, a `needsYou` entry's title and why, the Architect's title, a builder's title, a job's agent and task, a lane's name; and a holder whose `title` is empty and whose `sessionId` holds `\x07`. Kept in the store under `standing-6` (as another session would) and also returned by `process.run`. A waiting record `waiting:other` (fresh `seenAt`) whose `cwd`, `title` and `ask` carry `ESC…END`, and a saved link `session:s14` whose `title` does. For each surface (`terminal`, `desktop`, `vscode`, `mobile`), mounted `PANE`:
- no Text's `text`, no Button's `label` and no Svg's `alt` matches `/[\u0000-\u001f\u007f-\u009f]/`;
- the words survive without the codes: a Text `'NSB dev toolkit'` (the heading) and a Text matching `/^Problem: could not read GitHub issues$/` are found.

Then once after `time.advance(60_000)` (a fresh reading from `process.run`), the same two checks on the desktop surface.

`'an error message from a failed reading is drawn without its escape sequences'`: a fresh engine with nothing kept, `process.run` answering `{ exitCode: 1, stdout: '', stderr: 'node:internal\n\x1b[31mError: boom\x1b[0m\n' }`. The mounted desktop `PANE` has a Text `'Error: boom'` and none matches the control-character pattern.

- [ ] **Step 2: Run them to see them fail**

Run: `claude plugin test plugins/devkit-panel`
Expected: FAIL: a Text holding `\x1b` (or the mount refusing the tree).

- [ ] **Step 3: Implement**

Add `clean()` beside `text()` and make `text()` return `clean(value)`. Route through `text()` the reads that skip it today: `p.next`, `p.folder`, a holder's `sessionId`, a builder's `sessionId` and `branch`, a job's `branch`, and the failed reading's message in `refresh()` (`problem = text(message).slice(0, 200)`). Tighten `LOG_PATH` to refuse a control character (`[^"\u0000-\u001f\u007f-\u009f]*`). Move the `view` atom's shape from `view-9` to `view-10`. In the README, "They are shown as text, cut to 80 characters, and never become links" becomes "They are shown as text with their control characters taken out, cut to 80 characters, and never become links", and one line under "Where the figures come from" says every string read from outside (the reading, an error, another session's words) loses its control characters before it is drawn.

- [ ] **Step 4: Run the tests to see them pass**

Run: `claude plugin test plugins/devkit-panel`, then `claude plugin validate plugins/devkit-panel`
Expected: every test passes; validate reports no error.

- [ ] **Step 5: Commit**

```bash
git add plugins/devkit-panel/hooks/register.tsx plugins/devkit-panel/hooks/register.test.tsx plugins/devkit-panel/README.md
git commit -m "Every string the side panel draws from outside it loses its control characters in one place, so no outside text can make the panel be refused.

Reports: #38"
```
