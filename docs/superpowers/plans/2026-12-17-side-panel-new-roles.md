# The side panel follows the new roles: implementation plan (#35)

> **For agentic workers:** built inline with superpowers:executing-plans, test-first, task by task (`BUILDER.md`). Steps use checkbox (`- [ ]`) syntax.

**Goal:** The panel names each project's Architect, builders and Integrator by their titles, shows Codex jobs under their builder's card, and drops what is left of the old way. Look A, builder-led cards.

**Architecture:** `dashboard.mjs --json` gains `roles` and `builders` for each project, and #32 adds `jobs`. The panel (`plugins/devkit-panel/hooks/register.tsx`) reads only that JSON and the store the sessions share. It draws the Architect and Integrator rows, builder-led cards and job lines, and names waiting sessions by role.

**Tech Stack:** Node ESM scripts with `node:test`, and the panel's hooks module in TSX, tested with `claude-code/testing` through `claude plugin test`.

**Spec:** `docs/superpowers/specs/2026-12-17-side-panel-new-roles-design.md`, with the intent beside it.

## Global Constraints

- Everything the panel shows comes from `dashboard.mjs --json` or the panel's own store. The panel reads no role file or board file itself.
- The dashboard's page and text output do not change. `--json` gains only `roles` and `builders`.
- Words from other sessions (titles, tasks, log paths) are text, cut to 80 characters, and never a link.
- The panel only ever opens a session link (`claude://claude.ai/epitaxy/local_…`), a github.com address, or a log file shown selected in its folder, never run.
- The toolkit repo is public: no project names, personal paths or quotes in code, tests or docs.
- Lane `Dashboard JSON` starts only after #32 is on `origin/develop` and this branch is rebased on it (the Architect says when).

## Review Focus

1. A role record whose holder is also a builder on the board (the roles collapsed): one Architect row, no Integrator row, and the card stays the builder's. Owned by Task 3.
2. A builder title with no acronym, or in the old `#32 words` form: shown whole, never cut to nothing. Owned by Task 2 (`shortTitle`).
3. A job whose log path is relative, carries quotes, or is missing: the line still shows, with no "log" and no click. Owned by Task 5.
4. A job whose branch is on no card (its piece finished, say): not drawn, and nothing breaks. Owned by Task 5.
5. A reading from an older dashboard, with no `roles`, `builders` or `jobs`: today's cards, no rows, no error. Owned by Task 2.

---

### Task 1: `roles` and `builders` in the dashboard's JSON

**Lane:** Dashboard JSON

**Files:**
- Modify: `plugins/devkit/scripts/dashboard.mjs` (in `dashboard()`, after `standing()` for each project read with `data`)
- Test: `test/dashboard.test.mjs`

**Interfaces:**
- Consumes: `readRole`, `readArchitect` from `scripts/lib/role.mjs`; `readWork` from `scripts/lib/work.mjs`.
- Produces: on each project read with `--data`:
  `roles: { architect: Holder | null, release: Holder | null }`, `Holder = { sessionId, title, agent, since }`;
  `builders: { branch, title, sessionId, issues, state }[]`, every board entry in board order.
  Without `--data`, or on a project that could not be read: `roles: { architect: null, release: null }`, `builders: []`. A role or board file that cannot be read adds a problem line, as `standing.mjs` does (`problemLine`).

- [ ] **Step 1: Rebase on `origin/develop`, once #32 is there**

Run: `git fetch && git rebase origin/develop`. Expected: clean, and `jobs` present in `plugins/devkit/scripts/standing.mjs`.

- [ ] **Step 2: Write the failing tests**

`dashboard: with the data folder, each project carries its roles and every builder on its board`: a temp data folder with `roles/o__portal.json` = `{ sessionId: 'r1', title: 'NP Integrator · v0.48.0', architect: { sessionId: 'a1', title: 'NP Architect · RC v0.48.0' } }` and a board with one one-issue entry and one two-issue entry. Assert that `printed` JSON `projects[0].roles.architect.title === 'NP Architect · RC v0.48.0'`, that `roles.release.sessionId === 'r1'`, and that `builders` has two entries with `{ branch, title, sessionId, issues, state }`.
`dashboard: with no data folder, roles are empty and builders none; the page and the text do not change`: assert `roles` deep-equals `{ architect: null, release: null }` and `builders` deep-equals `[]`. Also assert that `renderText` and `renderHtml` output has no `Architect`.

- [ ] **Step 3: Run them to see them fail**

Run: `node --test test/dashboard.test.mjs`. Expected: the two new tests FAIL (`roles` undefined).

- [ ] **Step 4: Implement `rolesOf(data, repo)` and `buildersOf(data, repo)` in `dashboard.mjs`, set on each project in `dashboard()`**

- [ ] **Step 5: Run them to see them pass**

Run: `node --test test/dashboard.test.mjs`. Expected: all PASS.

- [ ] **Step 6: Commit** `plugins/devkit/scripts/dashboard.mjs` and `test/dashboard.test.mjs`, one sentence, with `Reports: #35`.

### Task 2: The panel reads roles, builders and jobs, and drops the old labels

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/types/index.d.ts`, `plugins/devkit-panel/hooks/register.tsx` (`pick`, `statusOf`, `STORE_KEY`, the `view` shape tag)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Produces (types):
  `Holder = { sessionId: string; title: string }`,
  `Roles = { architect: Holder | null; release: Holder | null }`,
  `Builder = { branch: string; title: string; sessionId: string | null; issues: number[] }`,
  `Job = { branch: string; issues: number[]; agent: string; task: string; since: string; log: string | null }`.
  `Project` gains `roles: Roles`, `builders: Builder[]` (only those with an issue still out) and `jobs: Job[]`, and loses `batches`.
  `shortTitle(title: string): string` takes off a leading word before `Architect`, `Builder` or `Integrator`: `'Devkit Builder #35 · side panel'` gives `'Builder #35 · side panel'`, and any other title comes back whole.
- `statusOf(label)`: `'finished'` and `'to-look'` as they are, anything else `'building'`. No old label names.
- `STORE_KEY` becomes `'standing-6'` and the view shape `'view-9'`.

- [ ] **Step 1: Write the failing tests**

Replace `old labels in a reading: in-release is finished…` with `a reading's status is taken as the dashboard gives it: in-release is no longer finished, and draws as building`.
Add `a reading from an older dashboard, with no roles, builders or jobs, draws today's one-line cards and no role rows`. It asserts no Text matching `/Architect|Integrator/`, and that `#151` is found.

- [ ] **Step 2: Run to see them fail**

Run: `claude plugin test plugins/devkit-panel`. Expected: the in-release test FAILS (drawn as finished today).

- [ ] **Step 3: Implement the types, `pick`, `statusOf` and `shortTitle`**

`pick` keeps a builder only if it holds an issue still out. It keeps a job's `log` only when the log is an absolute path (`/^([a-z]:[\\/]|\/)/i`) with no `"` and no line break; otherwise `log` is null.

- [ ] **Step 4: Run to see them pass**

Run: `claude plugin test plugins/devkit-panel`. Expected: PASS.

- [ ] **Step 5: Commit** the three files, with `Reports: #35`.

### Task 3: The Architect and Integrator rows, each opening its session

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (`saveLink`, `readWaiting`, the project block in `ui.render`)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: `Roles`, `shortTitle` (Task 2).
- Produces: `rolesShown(roles: Roles): { architect: Holder | null; integrator: Holder | null }`. The architect is `roles.architect ?? roles.release`. The integrator is `roles.release`, only when both are set and their `sessionId`s differ; otherwise null.
  Links are saved under `session:<session id>` as well as under the issue. `View.links` gains them as `links['session:<id>']`.

- [ ] **Step 1: Write the failing tests**

`a project shows its Architect's row under the release line, its acronym taken off`: assert Text `'Architect · RC v0.48.0'`, placed after the release line and before the caption.
`an Integrator's row shows only while the release role is held by another session`: assert `'Integrator · v0.48.0'` when release ≠ architect. Assert it is absent when they are the same id, and when release is null.
`with no Architect recorded the release role's holder fills the row, under its own title`.
`a role's row opens its session when its link is saved, and is words only when not`: set the store key `session:a1` → link. Assert `process.run` got `explorer.exe` with that link.
`a session saves its link under its own id as well as under its issue`.
`a role's session waiting on him puts the ● and its question under its row` (the waiting record's `id` is the role's `sessionId`).

- [ ] **Step 2: Run to see them fail.** `claude plugin test plugins/devkit-panel`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement the rows** (`◇` dim, `⇄` in `#378add`, each a `Button plain` when a link is saved) and the second key in `saveLink`. Use the same id `$.session.id()` that the waiting record uses. Before relying on it, check through the `plugin-authoring` skill that it is the hook's `session_id`, the id `work.mjs claim --session` and `role.mjs` record. If it is not, record what it is in the hand-back note and match by folder only (Task 6).

- [ ] **Step 4: Run to see them pass.** Expected: PASS.

- [ ] **Step 5: Commit**, with `Reports: #35`.

### Task 4: Builder-led cards

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (`piecesOf`, `Piece`, the card drawing)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: `Builder`, `shortTitle` (Task 2), `links['session:<id>']` (Task 3).
- Produces: `Piece` keeps `items`, `lead`, `status`, `address` and `lanes`. `name` becomes the builder's short title (null with no builder), and `Piece` gains `builder: Builder | null`. A builder's issues group as one piece, as batches did. Issues sharing a saved link still group. `address` is the builder's `session:<id>` link, else the issue's saved link, else the lead's GitHub address.

- [ ] **Step 1: Write the failing tests**

Rewrite the bubble tests to builder-led cards:
`a piece with a builder leads with the builder's title in semibold, then a dim line for each of its issues`: assert Text `'Builder #35 · side panel'`, then `'#35'` and its title in footnote.
`a builder on two issues is one card with a line for each; no "· N issues" header` (assert no Text `/· \d+ issues/`).
`a piece with no builder keeps the one-line issue card`.
`a builder's card opens the builder's session by its id, else its issue's link, else GitHub`.
Keep the narrow-panel test, now on the builder's title: cut with …

- [ ] **Step 2: Run to see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement.** The status icon sits before the builder's title. The issue lines are `#n title` in dim footnote with no icon. The question and lanes stay under them.

- [ ] **Step 4: Run to see them pass.** Expected: PASS, the lanes tests unchanged.

- [ ] **Step 5: Commit**, with `Reports: #35`.

### Task 5: Codex jobs under their builder's card

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (job lines after each card; `revealLog`)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: `Job` (Task 2), `Piece.builder` (Task 4).
- Produces: `revealLog($, file: string)`. On Windows it runs `['explorer.exe', '/select,' + file]`, otherwise `['open', '-R', file]`. It does nothing unless the file passes `pick`'s check. A job's piece is the one whose builder `branch` equals `job.branch`, else the one holding `job.issues[0]`.

- [ ] **Step 1: Write the failing tests**

`a running job is a line under its piece's card: ▸ the agent, the task, its start time and "log"`: assert Text `'▸ codex'` and Text `/^Write the drill test · \d\d:\d\d · log$/`, placed after the card.
`a click on a job with a log shows the file selected in its folder, never runs it`: assert `argv` deep-equals `['explorer.exe', '/select,C:/logs/codex-1.log']`.
`a job with a relative or quoted log path shows no "log" and does nothing on a click`.
`a job on no card is not drawn` (branch and issue unknown).

- [ ] **Step 2: Run to see them fail.** Expected: FAIL.

- [ ] **Step 3: Implement** each job line as its own `Button plain` after the card's button (not inside it), with the agent's name in `#378add`. The time comes from the existing `clock()`. A job with no log is plain Text with no button.

- [ ] **Step 4: Run to see them pass.** Expected: PASS.

- [ ] **Step 5: Commit**, with `Reports: #35`.

### Task 6: Waiting sessions named by role; "Main session" goes

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (`describe`)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: `rolesShown` (Task 3), `Piece.builder` (Task 4).
- Produces: `describe(w, projects)` matches in this order:
  1. a role holder's `sessionId` puts it on that role's row (Task 3);
  2. a builder's `sessionId` puts it on that builder's card;
  3. an issue worktree puts it on that issue's card, as today;
  4. `.claude/worktrees/integrate` gives a row named `Integrator`;
  5. any other session is a row named by its own title, else its worktree's name, else the project folder's name.

- [ ] **Step 1: Write the failing tests.** Change the waiting-sessions test: the project folder's session reads `'Integrator'` for `…/.claude/worktrees/integrate`. A session in the project folder with title `'NP Architect · RC v0.48.0'` and no role record reads by that title. One with no title reads `'nsb-portal'`. Assert no Text `'Main session'`. Add `a waiting session whose id is a builder's marks that builder's card`.

- [ ] **Step 2: Run to see them fail.** Expected: FAIL on `'Main session'`.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run to see them pass.** Expected: PASS.

- [ ] **Step 5: Commit**, with `Reports: #35`.

### Task 7: Ready to ship on his yes only for a minor release

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (`isReady`)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

- [ ] **Step 1: Write the failing test** `a release called ready whose next version is a patch (v0.53.1) does not say ready to ship on your yes`. Assert no Text `/ready to ship/`, and that the line keeps `v0.53.1 next`.
- [ ] **Step 2: Run to see it fail.** Expected: FAIL.
- [ ] **Step 3: Implement:** `isReady` also needs `p.next` to match `/^v\d+\.\d+\.0$/`.
- [ ] **Step 4: Run to see it pass.** Expected: PASS.
- [ ] **Step 5: Commit**, with `Reports: #35`.

### Task 8: The README says what the panel does now

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/README.md`

- [ ] **Step 1: Rewrite it, at most about half its length.** It covers: what a project shows (the release line, the Architect and Integrator rows, the bar, builder-led cards with issues, lanes and jobs), where the figures come from (`dashboard.mjs --json` only: `roles`, `builders`, `jobs`, `plans`), what a click opens, how waiting sessions are found and named, its needs, and the check. Drop the old labels, "Main session" and the bubble.
- [ ] **Step 2: Check the plugin.** Run `claude plugin validate plugins/devkit-panel` and `claude plugin test plugins/devkit-panel`. Expected: valid, all tests PASS.
- [ ] **Step 3: Commit** the README, with `Reports: #35`.
