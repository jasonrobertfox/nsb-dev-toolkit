# Settings read from develop: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, inline, test-first (`/devkit:improve-toolkit` step 4). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Where a project's `origin/develop` holds a settings file naming `branches.develop` and the checkout a script runs in names none, the toolkit's scripts and hooks take the project's settings, and its `CLAUDE.md`, from `origin/develop`.

**Architecture:** One new module, `plugins/devkit/scripts/lib/project.mjs`, works out where a project's settings come from and returns them with the ref they were read from. The seven places that act on a project's branches or toolkit version call it in place of `readSettings`; the two that compare the `CLAUDE.md` section read that file from the same ref.

**Tech stack:** Node 22 ES modules, `node --test`, git through `lib/run.mjs`. No dependency is added.

**Spec:** `docs/superpowers/specs/2026-12-11-settings-from-develop-design.md`

## Global constraints

- The ref read is `refs/remotes/origin/develop` only: never a local `develop`, never a fetch.
- `origin/develop`'s copy is used only when the folder's own file names no develop or is missing, and the copy reads cleanly through `settingsFrom` with `branches.develop === 'develop'`. Everything else gives the folder's own settings, or throws the folder's own `SettingsError`.
- A folder's own file that is invalid always throws.
- `check.mjs`, `work.mjs`, `role.mjs`, `release-notes.mjs`, `standing.mjs`, `dashboard.mjs` and `develop.mjs` are not touched.
- Every existing test stays green unchanged: a project not in this state behaves as today.
- Each commit is one plain sentence, then its own line `Reports: #19`, then the co-author line.
- Run only the test files named in each task, from the worktree root: `node --test test/<name>.test.mjs`. The whole `npm test` is the release manager's.

## Review focus

1. A folder that is not a git checkout's top (no `.git` entry in it), such as the refresh tests' plain folders or a folder inside another repo: the folder's own settings, and git is never asked, so another repo's `develop` is never read. Test in Task 1.
2. `origin/develop` holding a settings file that is not valid JSON, fails validation, or names no develop: the folder's own settings, no throw. Test in Task 1.
3. A local `develop` naming develop while origin has none: the folder's own settings. Test in Task 1.
4. The folder's own file invalid while `origin/develop`'s is fine: the folder's own `SettingsError` is thrown. Test in Task 1.
5. A linked worktree cut from `main` (its `.git` is a file): `origin/develop`'s copy is used there too. Tests in Task 1 and Task 7.

---

### Task 1: The rule, `lib/project.mjs`

**Files:**
- Create: `plugins/devkit/scripts/lib/project.mjs`
- Create: `test/project.test.mjs`
- Modify: `test/helpers.mjs` (one new export)

**Interfaces:**
- Produces: `DEVELOP_REF = 'refs/remotes/origin/develop'`
- Produces: `projectSettings(dir: string, exec: Exec = run): { settings: Settings, ref: string | null }`; throws `SettingsError` as `readSettings` does.
- Produces: `projectFile(dir: string, ref: string | null, file: string, exec: Exec = run): string | null`: the file's text from the folder when `ref` is null, else from `git show <ref>:<file>`; null when it is not there.
- Produces, for tests: `developAhead(repo, files: Record<string, string>, { push = false } = {}): void` in `test/helpers.mjs`. It commits `files` on a throwaway branch one commit ahead of the repo's HEAD, points `refs/remotes/origin/develop` at that commit (by `git push origin <tmp>:develop` and a fetch when `push`, else `git update-ref`), checks the first branch out again and deletes the throwaway one, so the checkout is left as it was.

- [ ] **Step 1: Write the failing tests** in `test/project.test.mjs`. `OLD` is `{ toolkit: '0.6.0', project: 'Portal', repo: 'o/n', level: 'managed', commands: { check: 'npm test' } }`; `NEW` is `OLD` with `toolkit: '0.7.0'` and `branches: { main: 'main', develop: 'develop' }`. Each repo is `tempRepo()` with `OLD` committed as `.claude/dev-toolkit.json` unless said.
  - `origin/develop naming develop is read when the folder names none`: after `developAhead(repo, { '.claude/dev-toolkit.json': NEW, 'CLAUDE.md': '# On develop\n' })`, `projectSettings(repo.dir)` has `ref === DEVELOP_REF`, `settings.toolkit === '0.7.0'`, `settings.branches.develop === 'develop'`; `projectFile(repo.dir, DEVELOP_REF, 'CLAUDE.md')` is `'# On develop'` (the runner trims), `projectFile(repo.dir, null, 'CLAUDE.md')` is null, and `projectFile(repo.dir, DEVELOP_REF, 'nope.md')` is null.
  - `the folder's own file wins once it names develop`: own file `NEW` with `toolkit: '0.7.1'`, `developAhead` with `NEW`: `ref === null`, `settings.toolkit === '0.7.1'`.
  - `a folder with no settings file takes origin/develop's`: no own file, `developAhead` with `NEW`: `ref === DEVELOP_REF`. With no `origin/develop` either: throws `SettingsError` with `code === 'missing'`.
  - `origin/develop's copy is passed over when it is broken or names no develop` (review focus 2): for each of `'{ not json'`, `JSON.stringify(OLD)`, `JSON.stringify({ ...NEW, branches: { develop: 'next' } })` and `JSON.stringify({ ...NEW, level: 'odd' })` as the copy, `ref === null` and `settings.toolkit === '0.6.0'`.
  - `a local develop is never read` (review focus 3): `git branch develop`, commit `NEW` on it through a worktree, no `refs/remotes/origin/develop`: `ref === null`.
  - `the folder's own broken file is thrown, whatever origin/develop holds` (review focus 4): own file `'{'`, `developAhead` with `NEW`: throws `SettingsError` with `code === 'invalid'`.
  - `a folder that is not a checkout's top never asks git` (review focus 1): a plain temp folder holding `OLD`, and `exec` a function that throws when called: `ref === null`, `settings.toolkit === '0.6.0'`; the same for a subfolder `sub/` of a repo in the develop state that holds its own `OLD` file.
  - `a linked worktree cut from main reads origin/develop's too` (review focus 5): `git worktree add` a branch from `main`, `projectSettings(<worktree>)` has `ref === DEVELOP_REF`.
  - `git failing gives the folder's own`: `exec` throwing for every call, in the develop state: `ref === null`, `settings.toolkit === '0.6.0'`.
- [ ] **Step 2: Run** `node --test test/project.test.mjs`. Expected: fails, the module is not there.
- [ ] **Step 3: Implement** `developAhead` in `test/helpers.mjs` and the three exports in `lib/project.mjs`. `projectSettings` reads the folder's own with `readSettings`, catching only a `SettingsError` whose `code` is `'missing'`; asks git only when `existsSync(join(dir, '.git'))`; and parses the copy with `settingsFrom`, treating any error from git or from parsing as "no copy".
- [ ] **Step 4: Run** `node --test test/project.test.mjs test/settings.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "A project's settings are read from origin/develop when the folder's own name no develop and that copy does."

### Task 2: The overlap check and the board

**Files:**
- Modify: `plugins/devkit/scripts/overlap.mjs:21-29` (`branchNames`)
- Test: `test/overlap.test.mjs`, `test/work.test.mjs`

**Interfaces:**
- Consumes: `projectSettings` from Task 1.
- Produces: `branchNames(top)` unchanged in shape, its settings now from `projectSettings(top).settings`.

- [ ] **Step 1: Write the failing tests.**
  - `test/overlap.test.mjs`, `a project refreshed onto develop: develop is the base and is never listed`: a repo whose `main` holds `OLD`; `developAhead(repo, { '.claude/dev-toolkit.json': NEW, 'src/a.txt': 'landed\n' })`; a local branch `feat/3-x` cut from `refs/remotes/origin/develop` that adds `src/b.txt`; also `git branch develop refs/remotes/origin/develop`. `overlap(repo.dir, { paths: ['src'] })` lists exactly one entry, `feat/3-x`, whose `files` are `['src/b.txt']` (not `src/a.txt`: the base is develop).
  - `test/work.test.mjs`, `the board of a project refreshed onto develop compares with origin/develop`: the same state built on `project()`; a handed-over entry for a branch that is an ancestor of `origin/develop` leaves the board, and a building entry cut from `origin/develop` lists only its own files.
- [ ] **Step 2: Run** `node --test test/overlap.test.mjs test/work.test.mjs`. Expected: the two new tests fail (`develop` is listed; the landed file is listed).
- [ ] **Step 3: Implement**: `branchNames` calls `projectSettings(top).settings`, keeping its `missing` fall-back.
- [ ] **Step 4: Run** the same two files. Expected: all pass.
- [ ] **Step 5: Commit**: "The overlap check and the board take a project's branches from origin/develop when main's settings name no develop."

### Task 3: `start-work`

**Files:**
- Modify: `plugins/devkit/scripts/start-work.mjs:189` and `:309`
- Test: `test/start-work.test.mjs`

**Interfaces:**
- Consumes: `projectSettings(root, exec)` from Task 1; `branchNames` from Task 2.

- [ ] **Step 1: Write the failing tests**, with a helper `refreshedOntoDevelop()` beside `withDevelop()`: `project()` (its `main` settings name no develop), then `developAhead(p, { '.claude/dev-toolkit.json': <the settings naming develop>, 'src/bills/landed.txt': 'a finished piece\n' }, { push: true })`.
  - `a project refreshed onto develop: new work starts from origin/develop with no --from and no force`: `planWork(p.dir, p.data, { ...ask, exec })` has `base === 'develop'`, `clashes` empty (the piece's paths are `src/bills`, which develop itself touches), and a brief holding "Your branch starts from `origin/develop`, and when you hand over you rebase on `origin/develop`."; `startWork(plan, …)` without `force` makes a worktree whose `HEAD~1` is `origin/develop`.
  - `in that state develop is no piece to build on, and a patch still starts from origin/main`: `from: 'develop'` throws `/another piece's branch/`; `{ type: 'fix', patch: true }` has `base === 'main'` and a brief naming "never on `origin/develop`".
- [ ] **Step 2: Run** `node --test test/start-work.test.mjs`. Expected: the two new tests fail (`base` is `main`).
- [ ] **Step 3: Implement**: both `readSettings(root)` calls become `projectSettings(root, exec).settings`.
- [ ] **Step 4: Run** `node --test test/start-work.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "New work in a project refreshed onto develop is cut from origin/develop."

### Task 4: `cleanup`

**Files:**
- Modify: `plugins/devkit/scripts/cleanup.mjs:95-100` (`lookAround`)
- Test: `test/cleanup.test.mjs`

- [ ] **Step 1: Write the failing test**, `a project refreshed onto develop: develop is kept, and a piece on origin/develop is swept`: built like `projectWithDevelop()` but with the main checkout's settings naming no develop and `origin/develop`'s copy naming it (`developAhead(…, { push: true })`), a local `develop` branch, and a handed-over piece merged into `origin/develop` and not into `origin/main`. `planCleanup` lists the piece's worktree and branch for removal and never lists `develop`.
- [ ] **Step 2: Run** `node --test test/cleanup.test.mjs`. Expected: the new test fails (the piece is kept as not on `main`, or `develop` is listed).
- [ ] **Step 3: Implement**: `lookAround` reads `projectSettings(root).settings` in place of `readSettings(root)`, with the same error handling. It uses the default runner, not the injected `exec`, so the recorded commands of the existing tests do not change.
- [ ] **Step 4: Run** `node --test test/cleanup.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "The sweep treats origin/develop as landed in a project refreshed onto develop, and keeps develop."

### Task 5: The section comparison and the session-start line

**Files:**
- Modify: `plugins/devkit/scripts/lib/section.mjs:85-96` (`behind`)
- Modify: `plugins/devkit/hooks/session-start.mjs:134-141` and `:277-299`
- Test: `test/section.test.mjs`, `test/session-start.test.mjs`

**Interfaces:**
- Produces: `behind(projectDir, settings, projectsNeed, { claudeMd } = {})`: `claudeMd` undefined reads the folder's `CLAUDE.md` as today; a string is compared in its place; null means there is none.
- Consumes: `projectSettings`, `projectFile` from Task 1.

- [ ] **Step 1: Write the failing tests.**
  - `test/section.test.mjs`, `behind compares a CLAUDE.md text it is given, not the folder's`: a folder whose `CLAUDE.md` holds an old section; `behind(dir, settings, '0.2.0', { claudeMd: '# P\n\n' + filledSection(settings) }).section === false`; with `{ claudeMd: null }` it is false; with no fourth argument it is true.
  - `test/session-start.test.mjs`, `a project refreshed onto develop is not called behind, and develop is its open release`: `gitHubRepo(null)` with own settings on toolkit `0.1.0` naming no develop and a `CLAUDE.md` holding an old section, committed; a branch `release/v0.2.0`; `developAhead(repo, { '.claude/dev-toolkit.json': <PLUGIN_VERSION, naming develop>, 'CLAUDE.md': filledSection(<those settings>) })`. The hook's text matches `/Open release: develop, 1 commit not on main yet\n/` and `/ask Jason which session ships before pushing main or develop\./`, and does not match `/behind/` or `/release\/v0\.2\.0/`.
- [ ] **Step 2: Run** `node --test test/section.test.mjs test/session-start.test.mjs`. Expected: the new tests fail.
- [ ] **Step 3: Implement**: `behind` takes the option; the hook reads `projectSettings(project)` and passes `projectFile(project, ref, 'CLAUDE.md')` as `claudeMd` when `ref` is not null.
- [ ] **Step 4: Run** the same two files. Expected: all pass.
- [ ] **Step 5: Commit**: "The session-start line reads a project refreshed onto develop from origin/develop, so it is not called behind."

### Task 6: `audit`

**Files:**
- Modify: `plugins/devkit/scripts/audit.mjs` (`ctx.settings` at `:442-449`, the `settings` check at `:196-201`, the `claude-md` check at `:292-303`)
- Test: `test/audit.test.mjs`

- [ ] **Step 1: Write the failing test**, `a project refreshed onto develop is audited as origin/develop has it`: `goodProject()`'s repo with its own settings changed to toolkit `0.0.9` and no `branches.develop`, and its `CLAUDE.md` section the `main` one (`section('Portal', 'npm test', 'main')`), committed; `developAhead(repo, { '.claude/dev-toolkit.json': settings, 'CLAUDE.md': section() })`. With `projectsNeed: '0.1.0'`: `develop-branch`, `claude-md` and `toolkit-version` are ok, and `settings` is ok with `found` equal to "the settings file reads cleanly; origin/develop's copy is the one in use until main has it".
- [ ] **Step 2: Run** `node --test test/audit.test.mjs`. Expected: the new test fails on `develop-branch`.
- [ ] **Step 3: Implement**: `ctx.settings` returns `{ settings, error, ref }` from `projectSettings(projectDir)`; the `claude-md` check reads `projectFile(ctx.projectDir, ref, 'CLAUDE.md')`; the `settings` check adds the words above when `ref` is not null.
- [ ] **Step 4: Run** `node --test test/audit.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "The audit reads a project refreshed onto develop from origin/develop."

### Task 7: `refresh`

**Files:**
- Modify: `plugins/devkit/scripts/refresh.mjs` (`refresh` at `:73-111`, `main` at `:113-123`)
- Test: `test/refresh.test.mjs`

**Interfaces:**
- Produces: `refresh(projectDir, opts): { changes: string[], ref: string | null }`.

- [ ] **Step 1: Write the failing tests**, on a `tempRepo()` holding `managed(handSettings('0.5.0'))` and a `CLAUDE.md` with the `main` section, committed.
  - `a checkout that only lags origin/develop has nothing behind, and nothing is written`: `developAhead` with the settings on `0.6.0` naming develop and a `CLAUDE.md` holding `filledSection(withDevelop)`; `refresh(dir, { ...toolkit, apply: true })` gives `changes` empty and `ref === 'refs/remotes/origin/develop'`, and both files in the folder are unchanged. The command line with `--dry-run` prints exactly "nothing behind: origin/develop holds the refresh, and main gets it with the release".
  - `when origin/develop itself is behind, the dry run says so and nothing is written here`: the same with `projectsNeed: '0.7.0', toolkitVersion: '0.7.0'`; with `apply: false`, `changes` names `.claude/dev-toolkit.json's toolkit, 0.6.0 to 0.7.0`; with `apply: true` it throws `/run the refresh in the develop checkout/` and both files are unchanged.
- [ ] **Step 2: Run** `node --test test/refresh.test.mjs`. Expected: the new tests fail (it would add `branches.develop` to the folder's file).
- [ ] **Step 3: Implement**: `refresh` reads `projectSettings(projectDir)`; with a ref it compares `projectFile(projectDir, ref, 'CLAUDE.md')` through `behind`'s `claudeMd`, works the changes out from the ref's two files, and with `apply` and any change throws "this checkout lags origin/develop, which holds the project's settings: run the refresh in the develop checkout". `main` prints the longer "nothing behind" line when `ref` is not null.
- [ ] **Step 4: Run** `node --test test/refresh.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "The refresh writes nothing to a checkout that only lags origin/develop."

### Task 8: The guard

**Files:**
- Modify: `plugins/devkit/hooks/guard.mjs:1033-1083` (`placeAt`)
- Test: `test/guard.test.mjs`

- [ ] **Step 1: Write the failing test**, `a project refreshed onto develop: no work session pushes develop, from the main checkout or a worktree cut from main`: `projectWithWorktree({ mainSettings: managedFile, treeSettings: managedFile })`, then `developAhead(p, { '.claude/dev-toolkit.json': JSON.stringify(developFile) })`. The hook exits 2 for `git push origin develop` from `p.tree` and from `p.dir`; exits 0 for `git push origin feat/2-old` from `p.tree`; and exits 0 for `git push origin develop` from `p.dir` once the session holds the role (`takeRole`, as the neighbouring tests do).
- [ ] **Step 2: Run** `node --test test/guard.test.mjs`. Expected: the new test fails (the push is let through).
- [ ] **Step 3: Implement**: in `placeAt`, when the place is managed and neither the folder's own settings nor the main checkout's name a develop branch, call `projectSettings(root)` inside a `try`; when its `ref` is not null, its branches join `live`. Nothing else in the place changes.
- [ ] **Step 4: Run** `node --test test/guard.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "The guard stops a work session's push of develop in a project refreshed onto develop."

### Task 9: The words

**Files:**
- Modify: `README.md` (the list of `scripts/lib` modules: one line for `project.mjs`)
- Modify: `plugins/devkit/scripts/lib/base.mjs:1-5` (the header comment names where the branches come from)
- Test: `test/skills.test.mjs`, `test/hooks-json.test.mjs` (unchanged; run to see the docs checks still pass)

- [ ] **Step 1: Write** the README line and the comment.
- [ ] **Step 2: Run** every test file touched in Tasks 1 to 8, plus `test/skills.test.mjs test/hooks-json.test.mjs test/base.test.mjs`, once. Expected: all pass.
- [ ] **Step 3: Commit**: "The README names lib/project.mjs."

## After the tasks

`/devkit:improve-toolkit` steps 6 to 8: the audit as it is live and as it would be, for each project under `C:\Software Development`; `start-work --dry-run`, the session-start hook and `refresh --dry-run` from this worktree against Japanese Carpentry Learn and Build's main checkout (they only read); then Jason's yes and the hand-over to the toolkit's release manager.
