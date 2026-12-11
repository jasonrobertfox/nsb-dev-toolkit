# The Panel Tells Projects Apart Implementation Plan

> **For agentic workers:** build this inline with superpowers:executing-plans, task by task, test-first with superpowers:test-driven-development (the toolkit's choice). No review per task and no final whole-branch review: the review is at release. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The dashboard lists a project whose own folder is on a branch without the toolkit's settings file, and the development standing panel leads each project in progress with its name, divides the projects by a rule and gathers the quiet ones at the bottom.

**Architecture:** `dashboard.mjs`'s `findProjects` learns to read a git folder's settings from elsewhere when its own are missing: from a worktree of the same repo (the one on the main branch first), else from `git show <main>:.claude/dev-toolkit.json`. It hands those settings to `standing()` through a new `settings` option, so the project keeps its own folder and the panel's `projectOf` puts its sessions under it. The panel splits the reading into projects in progress (drawn big, each but the first under a rule) and quiet ones (one dim line each under "Nothing in progress").

**Tech Stack:** Node 24 ES modules with no dependencies, `node --test`; the panel is a Claude Code hooks module in TSX, tested with `claude plugin test`.

**Spec:** `docs/superpowers/specs/2026-12-11-panel-projects-design.md`, with its mock-up `2026-12-11-panel-projects-mockup.html` (look B). Read both before any task.

**Issue:** #17. Every commit is one plain sentence and ends with its own line `Reports: #17`.

## Global Constraints

- The dashboard only reads: it never changes a project's folder, branch or files. A failure to read (no git, a bare folder, no settings on the main branch) gives no project and no error.
- A folder is looked at for settings elsewhere only when it is a direct subfolder of the root and holds its own `.git` (file or folder): git is never run in a plain folder, where it would find a parent repo.
- The main branch's name is the one `origin/HEAD` names (`git symbolic-ref --short refs/remotes/origin/HEAD`, its `origin/` dropped), else `main`. `git show` tries `<main>` then `origin/<main>`.
- Such a project carries one problem line: `its folder is on <branch>, not <main>`, `<main>` from its settings' `branches.main`; a folder on no branch reads `its folder is on no branch, not <main>`.
- In progress: the project has at least one item in the reading (building, to look, handed over or in release) or a session of its own waiting on Jason.
- In progress: the name at `size="heading"`, `weight="semibold"`; then one dim footnote line `<next> next · live <version> · <day>` or `<next> next · nothing shipped yet` (`<next>` is `next release unknown` when the reading has none); then the bar, caption, cards and lanes as today.
- A rule above every project in progress but the first, and above the quiet group when a project in progress is above it. Desktop, vscode and mobile: a 1-pixel `Svg` line (`#8a96a8`, opacity 0.4) with `alt=""`; terminal: a dim `Text` of `─`, as many as the pane's columns (24 when unknown), cut at the edge.
- Quiet: under a dim footnote "Nothing in progress", one dim footnote line each, `<name> · live <version>` or `<name> · nothing shipped yet`, its problems under it. "Other sessions" stays below the quiet group.
- The bar's picture is read aloud as `<project>: <caption>`.
- The dashboard's page and text, the stored reading's shape (`standing-4`) and the view's shape (`view-7`) stay as they are.
- Outside the area, only `plugins/devkit/scripts/lib/settings.mjs` (export `settingsFrom`) and `plugins/devkit/scripts/standing.mjs` (a `settings` option) change, each by a few lines; the release manager is told first.
- Only the tests for what is touched run, once at the end: each new test fails, then passes.

## Review Focus

1. **A project folder that is itself listed twice** (its own folder on a feature branch, and a second direct subfolder that is a clone on main): listed once, the clone kept, "also found in" naming the other. Pinned in Task 1.
2. **A worktree on another branch holding different settings** (an older project name, say): the worktree on the main branch wins. Pinned in Task 1.
3. **A git folder whose main branch has no settings, and a plain folder with no git:** not listed, no problem, no error. Pinned in Task 2.
4. **Settings on the main branch that are not valid JSON:** listed, with the settings problem, as a broken folder of its own is today. Pinned in Task 2.
5. **Every project quiet, or none:** no rule above the quiet group when nothing is above it; no "Nothing in progress" line when no project is quiet. Pinned in Task 4.

---

### Task 1: A project found through a worktree on its main branch

**Lane:** Dashboard script

**Files:**
- Modify: `plugins/devkit/scripts/dashboard.mjs` (`findProjects`, `dashboard`)
- Modify: `plugins/devkit/scripts/standing.mjs` (`standing`'s options)
- Test: `test/dashboard.test.mjs`

**Interfaces:**
- Consumes: `worktreesOf(porcelain): Map<branch, folder>` from `plugins/devkit/scripts/lib/lanes.mjs`; `readSettings(dir)` from `lib/settings.mjs`.
- Produces:
  - `standing(projectDir, exec, now, { dataDir?, settings? })`: with `settings` (a `Settings`), it reads no file and uses them; everything else as today.
  - `findProjects(root, exec = run)` returns `{ folders, also, found }` where `found: Map<folder, { settings: Settings | null, error: Error | null, branch: string | null }>` holds the folders whose settings were read elsewhere (`branch` the folder's own branch, null for none).

- [ ] **Step 1: Write the failing tests**
  - Helper `offMain(root, name, { project, repo })`: `project(...)` then `git checkout -b feat/school-site`, `git rm .claude/dev-toolkit.json`, commit.
  - `dashboard: a project whose folder is on a branch without the settings is found through its worktree on main, once, under its own folder`: `offMain`, then `git worktree add .claude/worktrees/main main`, and a worktree `.claude/worktrees/old` on a branch `old` whose settings say `project: 'Old name'`. Assert `projectsUnder(root)` is `[join(root, name)]`; `dashboard(...)` has one project, `project` from main's settings, `folder === join(root, name)`, `problems` include `its folder is on feat/school-site, not main`, and its items come from `gh issue list --repo <repo>`.
  - `dashboard: a clone on main and a folder of the same repo on a feature branch are listed once, the clone kept`: two direct subfolders; one project; `also found in` the other.

- [ ] **Step 2: Run** `node --test --test-name-pattern "worktree on main|listed once, the clone" test/dashboard.test.mjs`. Expected: FAIL (no project found).

- [ ] **Step 3: Implement** `settings` in `standing` (`const settings = given ?? readSettings(projectDir)`); in `findProjects`, for a direct subfolder with `.git` and no settings file, read `git worktree list --porcelain` and the main branch's name, take the first worktree (main's first) whose `.claude/dev-toolkit.json` exists, and keep `{ settings, error, branch }` (`git branch --show-current`). Any git failure: not a project. `repoOf` uses the found settings. `dashboard` passes `settings` to `standing` and adds the branch problem line.

- [ ] **Step 4: Run** the same command. Expected: PASS.

- [ ] **Step 5: Commit** `The dashboard finds a project whose folder is on a branch without the settings, through its worktree on main.`

### Task 2: A project found through git when no worktree holds its settings

**Lane:** Dashboard script

**Files:**
- Modify: `plugins/devkit/scripts/lib/settings.mjs` (export `settingsFrom`)
- Modify: `plugins/devkit/scripts/dashboard.mjs`
- Test: `test/dashboard.test.mjs`

**Interfaces:**
- Produces: `settingsFrom(text: string): Settings`, throwing `SettingsError('invalid', …)` as `readSettings` does; `readSettings` reads the file and calls it.

- [ ] **Step 1: Write the failing tests**
  - `dashboard: with no worktree holding the settings, they are read from the main branch through git`: `offMain` with no worktree: one project, its name, the branch problem line.
  - `dashboard: the main branch is the one origin/HEAD names`: rename `main` to `trunk`, `git update-ref refs/remotes/origin/trunk trunk`, `git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/trunk`, delete local `trunk`: found through `origin/trunk`; the problem line names `trunk` when the settings' `branches.main` is `trunk`.
  - `dashboard: a git folder with no settings on its main branch, and a plain folder, are not projects`: a repo with no settings ever, and a plain folder: `projectsUnder(root)` is `[]`, `dashboard` has no projects.
  - `dashboard: settings on the main branch that are not JSON list the folder with its settings problem`: problem matches `/dev-toolkit\.json is invalid/`.

- [ ] **Step 2: Run** `node --test --test-name-pattern "through git|origin/HEAD|not projects|not JSON" test/dashboard.test.mjs`. Expected: the first, second and fourth FAIL.

- [ ] **Step 3: Implement** `settingsFrom` and the `git show` fallback (`<main>`, then `origin/<main>`) in `findProjects`; a parse error keeps the folder with `error`, which `dashboard` reports as `problemLine('could not read the settings', err)`.

- [ ] **Step 4: Run** the same command. Expected: PASS.

- [ ] **Step 5: Commit** `The dashboard reads a project's settings from its main branch through git when no worktree holds them.`

### Task 3: A project in progress leads with its name

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (the `Pane` render)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Produces: `inProgress(p: Project): boolean` inside the render: `p.items.length > 0 || hasSession(p)`.

- [ ] **Step 1: Write the failing test** `a project in progress leads with its name, big, then its next release and live version on one dim line`: on every surface, the `Text` `NSB portal` has `size: 'heading'`, `weight: 'semibold'`, `wrap: 'truncate-end'`; a dim footnote `v0.48.0 next · live v0.47.0 · 9 Dec` and `v0.53.0 next · nothing shipped yet`; on desktop the bar's `Svg` alts are `NSB portal: 1 of 3 back · 1 on you · 1 building` and `Timber Frame Analyzer: All 1 back: ready to ship on your yes`. Update the first test's `Live v0.47.0 · 9 Dec` lines and the "Main session" order test to the new footnote.

- [ ] **Step 2: Run** `claude plugin test plugins/devkit-panel`. Expected: the new test FAILS.

- [ ] **Step 3: Implement** the header: the name (fit to the room at half again the letters' width), then the footnote; the bar's alt `<project>: <caption>`.

- [ ] **Step 4: Run** `claude plugin test plugins/devkit-panel`. Expected: PASS.

- [ ] **Step 5: Commit** `The panel leads a project in progress with its name, its next release and live version on one dim line under it.`

### Task 4: A rule between projects, and the quiet ones at the bottom

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx`
- Modify: `plugins/devkit-panel/README.md`
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: `inProgress` from Task 3.
- Produces: `rulePicture(): string`, the 1-pixel line's SVG.

- [ ] **Step 1: Write the failing tests** with a reading `MIXED`: NSB portal (items), Keep (no items, live v0.53.0, a problem), Autogram (no items, live null), Wabi Sabi web (no items, a session waiting in its folder).
  - `projects in progress are divided by a rule; the quiet ones are gathered at the bottom under Nothing in progress`: desktop: the order of texts is Wabi Sabi web, NSB portal, `Nothing in progress`, `Keep · live v0.53.0`, Keep's problem, `Autogram · nothing shipped yet`; `Keep` and `Autogram` have no heading `Text`; two `Svg`s with `alt: ''` (above NSB portal, above the quiet group); a session in no project still under `Other sessions`, after Autogram. Terminal: two dim `Text`s of `─` 48 long.
  - `with every project quiet there is no rule; with none quiet, no Nothing in progress line`.

- [ ] **Step 2: Run** `claude plugin test plugins/devkit-panel`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement** the split, the rule and the quiet group; README: the first bullet and a section "Projects told apart" (the look, what counts as in progress, a project found through its main branch).

- [ ] **Step 4: Run** `claude plugin test plugins/devkit-panel`. Expected: PASS.

- [ ] **Step 5: Commit** `The panel divides the projects in progress by a rule and gathers the quiet ones at the bottom.`
