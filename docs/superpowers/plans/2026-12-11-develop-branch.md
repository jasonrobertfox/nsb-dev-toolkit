# A Develop Branch for Finished Work Implementation Plan

> **For agentic workers:** build this inline with superpowers:executing-plans, task by task, test-first with superpowers:test-driven-development (the toolkit's choice; subagent-driven-development is not used). No review per task and no final whole-branch review: the review is at release. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In a managed project each finished piece lands on a `develop` branch that is always known good, new work is cut from it at once, and a release is `develop` going into `main`.

**Architecture:** The settings gain `branches.develop` (a name, or null). One module, `plugins/devkit/scripts/lib/base.mjs`, works out a project's base: `origin/<develop>` where the project has one and origin holds it, else `origin/<main>`. Every script that compares work in progress with `origin/main` asks it instead. A new script, `develop.mjs`, makes the `develop` branch and the release manager's checkout of it (`.claude/worktrees/develop`), and never pushes. The guard stops a push of `develop` as it stops `main`. The CLAUDE.md section is filled with the base, so a managed project's says `origin/develop`. The skills and the standard say the new flow.

**Tech Stack:** Node 24 ES modules with no dependencies, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-11-develop-branch-design.md`; its section "Settled after the builder check" wins where it differs from lines above it. Read it whole before any task.

**Issue:** #16. Every commit is one plain sentence and ends with its own line `Reports: #16`.

## Global Constraints

- `main` still means what is live: tags, `next-version`, release notes, the guard's live branches and a patch keep using it.
- The base reads only `origin/<develop>`, never a local `develop`: the local one in the develop checkout may hold a merge whose check has not passed yet.
- No script pushes `develop`; the release manager pushes it by hand, where the guard sees the push.
- A basics project has no `develop`; `adopt` and `new-project` leave it null.
- STANDARD.md stays at most 215 lines (215 today), each rule one sentence with its italic why under it. The skills keep their line limits in `test/skills.test.mjs`.
- `CHANGELOG.md`, versions and `projectsNeed` are the release manager's, at the ship: not touched here.
- Only the tests for what is touched run, once: each new test fails, then passes.

## Review Focus

1. **A project whose settings name `develop` before origin has it** (the moment between the refresh and the first push): comparisons fall back to `origin/main`; `start-work` refuses rather than cutting from `main`. Pinned in Tasks 2 and 4.
2. **A worktree cut before its project had `develop`** pushing `develop`: stopped, because the guard reads the branches of both the worktree's settings and the main checkout's. Pinned in Task 10.
3. **The sweep after a piece lands on `develop`**: its branch and worktree go once it is in `origin/develop`; `develop` itself and `.claude/worktrees/develop` never do. Pinned in Task 5.
4. **A patch**: cut from `origin/main` with `--patch`, its brief saying so, never from `develop`. Pinned in Task 4.

---

### Task 1: The settings name a develop branch

**Lane:** Base and settings

**Files:**
- Modify: `plugins/devkit/scripts/lib/settings.mjs`, `plugins/devkit/templates/dev-toolkit.json`, `plugins/devkit/scripts/new-project.mjs`
- Test: `test/settings.test.mjs`, `test/new-project.test.mjs`

**Interfaces:**
- Produces: `Settings.branches.develop: string | null`, null when absent. A `develop` equal to `main` or `production` is a problem.

- [ ] **Step 1: Write the failing tests**: `readSettings` gives `develop: null` when absent and the name when set; `validateSettings` refuses a non-text `develop` and one equal to `main` or `production`; the template validates and has `develop: null`; `new-project` writes `develop: null`.
- [ ] **Step 2: Run them to see them fail**: `node --test test/settings.test.mjs test/new-project.test.mjs`.
- [ ] **Step 3: Implement** in `validateSettings`, `readSettings`, the template and `new-project.mjs`.
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The settings name a project's develop branch, or null for none."

### Task 2: One place works out a project's base

**Lane:** Base and settings

**Files:**
- Create: `plugins/devkit/scripts/lib/base.mjs`
- Test: `test/base.test.mjs`

**Interfaces:**
- Produces:
  - `baseName(branches): string`: `develop` when set, else `main`.
  - `baseRef(exists: (ref) => boolean, branches): string | null`: the first of `refs/remotes/origin/<develop>` (when set), `refs/remotes/origin/<main>`, `refs/heads/<main>` that exists.
  - `landedRefs(exists, branches): string[]`: every one of `refs/remotes/origin/<develop>`, `refs/remotes/origin/<main>` that exists, else `[refs/heads/<main>]` when that exists: where finished work counts as landed.

- [ ] **Step 1: Write the failing tests**: with and without `develop`; `develop` set but not on origin falls back to `origin/main`; a local `develop` is never the base; no main at all gives null and `[]`.
- [ ] **Step 2: Run them to see them fail**: `node --test test/base.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "One module works out a project's base: origin's develop where it has one, else origin's main."

### Task 3: The board and overlap compare work with the base

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/overlap.mjs`, `plugins/devkit/scripts/lib/work.mjs`
- Test: `test/overlap.test.mjs`, `test/work.test.mjs`

**Interfaces:**
- Consumes: Task 2's `baseRef`, `landedRefs`.
- Produces: `branchNames(top)` also gives `develop` (null when none). `overlap` compares with the base and never lists `develop`. `board` lists files changed since the base, and drops a handed-over entry once its branch is in any landed ref.

- [ ] **Step 1: Write the failing tests**: in a project with `develop` on origin, a branch cut from `develop` lists only its own files, `develop` is not listed by `overlap`, and a handed-over entry merged into `origin/develop` (not `main`) leaves the board.
- [ ] **Step 2: Run them to see them fail**: `node --test test/overlap.test.mjs test/work.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The board and overlap compare work in progress with the project's base."

### Task 4: start-work cuts from the base, and a patch from main

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/start-work.mjs`, `plugins/devkit/templates/work-brief.md`
- Test: `test/start-work.test.mjs`

**Interfaces:**
- Produces: `planWork(..., { patch?: boolean })`; `Plan.patch: boolean` and `Plan.base: string` (the branch the work is cut from). `--patch` on the command line. A patch is a `fix`, and cannot also be `--from`. The brief's base line names where the branch starts and what it rebases on: `origin/develop` in a project with one, `origin/main` for a patch, the piece's branch with `--from`, nothing extra otherwise. `startWork` cuts from `origin/<plan.base>`, and refuses when the project names `develop` and origin has none.

- [ ] **Step 1: Write the failing tests**: with `develop` on origin, the worktree starts at `origin/develop` and the brief says to rebase on `origin/develop`; `--patch` starts at `origin/main` and says so; `--patch` with `--from` or a `feat` is refused; `develop` named but not on origin is refused with what to do; `--from develop` is refused as it is for `main`.
- [ ] **Step 2: Run them to see them fail**: `node --test test/start-work.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "start-work cuts new work from develop, and a patch from main with --patch."

### Task 5: cleanup counts work on develop as finished and keeps develop

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/cleanup.mjs`
- Test: `test/cleanup.test.mjs`

**Interfaces:**
- Consumes: Task 2's `landedRefs`.
- Produces: a branch is merged when it is in any landed ref; the `develop` branch and the `.claude/worktrees/develop` folder are never removed, here or on origin; the reasons say "not on <base>".

- [ ] **Step 1: Write the failing tests**: a handed-over branch merged into `origin/develop` only is removed, here and on origin; `develop` and its worktree stay; a branch on neither is kept.
- [ ] **Step 2: Run them to see them fail**: `node --test test/cleanup.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The sweep counts work on develop as finished, and never removes develop or its checkout."

### Task 6: develop.mjs makes the develop branch and its checkout

**Lane:** Scripts

**Files:**
- Create: `plugins/devkit/scripts/develop.mjs`
- Test: `test/develop.test.mjs`

**Interfaces:**
- Produces: `develop(projectDir, { from?: string }, exec): { branch, worktree, made: boolean, onOrigin: boolean, problems: string[] }`. The branch name is the settings' `develop`, or `develop`. It fetches; takes the local branch when there is one, else origin's (tracking it), else makes it from `from` (default `origin/<main>`); `from` is refused when origin already has it. The checkout is `<main checkout>/.claude/worktrees/develop`, made with `git worktree add` when no worktree has the branch, and kept out of the main checkout's status. It never pushes. Command line: `node develop.mjs --cwd <dir> [--from <ref>] [--json]`.

- [ ] **Step 1: Write the failing tests**: makes the branch from `origin/main` and the checkout; from a given candidate ref; takes origin's `develop` when there is one; run again, it changes nothing and says where the checkout is; `--from` refused when origin has `develop`; a folder in the way is refused; nothing is pushed.
- [ ] **Step 2: Run them to see them fail**: `node --test test/develop.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "develop.mjs makes the develop branch and the release manager's checkout of it, and never pushes."

### Task 7: The CLAUDE.md section names the base, and the audit checks develop

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/templates/claude-md-section.md`, `plugins/devkit/scripts/lib/section.mjs`, `plugins/devkit/scripts/audit.mjs`
- Test: `test/section.test.mjs`, `test/audit.test.mjs`, `test/skills.test.mjs`

**Interfaces:**
- Produces: `filledSection(settings)` fills `{{base}}` (`develop` or `main`) and `{{live}}` (the branches no other session pushes). The audit gains `develop-branch`: a managed project names `develop` and origin has it; basics passes. `branch-names` lets `develop` be.

- [ ] **Step 1: Write the failing tests**: the section filled for a managed project with `develop` says `origin/develop` three times and never `cut from \`origin/main\``; a basics one says `origin/main`; the audit flags a managed project without `develop`, passes one with it on origin and a basics one, and does not call `develop` an odd branch.
- [ ] **Step 2: Run them to see them fail**: `node --test test/section.test.mjs test/audit.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The CLAUDE.md section names the branch work is cut from, and the audit checks a managed project has develop."

### Task 8: The refresh names develop in a managed project

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/refresh.mjs`
- Test: `test/refresh.test.mjs`

**Interfaces:**
- Produces: in a managed project whose settings name no `develop`, `refresh` sets `branches.develop` to `develop`, keeping the file's layout, and fills the section with it. A basics project is left without one.

- [ ] **Step 1: Write the failing tests**: managed without `develop` gets it, with the section saying `origin/develop`, and the other settings unchanged; managed with it is left; basics is left.
- [ ] **Step 2: Run them to see them fail**: `node --test test/refresh.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The refresh names develop in a managed project's settings."

### Task 9: The session-start line knows develop

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/hooks/session-start.mjs`
- Test: `test/session-start.test.mjs`

**Interfaces:**
- Produces: the managed line says the release manager pushes `main` and `develop`; the open release, in a project with `develop`, is `develop, N commits not on main yet` from `origin/main..origin/develop`, nothing when none; a `release/` branch is still named where there is no `develop`. The count of unmerged worktrees compares with the base.

- [ ] **Step 1: Write the failing tests** for each line above.
- [ ] **Step 2: Run them to see them fail**: `node --test test/session-start.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The session-start line names develop as the open release and as a branch only the release manager pushes."

### Task 10: The guard stops a push of develop

**Lane:** Guard

**Files:**
- Modify: `plugins/devkit/hooks/guard.mjs`
- Test: `test/guard.test.mjs`

**Interfaces:**
- Produces: in a managed project a session without the role is stopped pushing `develop`; the branches stopped are those named in the worktree's own settings and in the main checkout's together; a broken settings file stops `develop` too.

- [ ] **Step 1: Write the failing tests**: `decide` stops `git push origin develop` from a work session and lets the release manager; `placeAt` (through the hook) stops it from a worktree whose own settings name no `develop` while the main checkout's do, and the other way round.
- [ ] **Step 2: Run them to see them fail**: `node --test test/guard.test.mjs`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The guard stops any session but the release manager pushing develop."

### Task 11: The standard says how finished work comes together on develop

**Lane:** Skills and standard

**Files:**
- Modify: `plugins/devkit/STANDARD.md`
- Test: `test/skills.test.mjs`

- [ ] **Step 1: Change the tests** where the design changes what they assert (`release/vX.Y.0` goes; the whole check runs on `develop` before it is pushed; a release is what is on `develop`), and add: Branches has a `develop` rule; Sessions says the release manager merges each piece as it is handed over; Designing and building says a piece that builds on another waits until it is on `develop`; Patches cut from `origin/main` and merged back; Cleanup counts work on `develop`; Cloud sessions open the draft against `develop`.
- [ ] **Step 2: Run them to see them fail**: `node --test test/skills.test.mjs`.
- [ ] **Step 3: Rewrite the sections** the design names, within 215 lines.
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The standard says finished work lands on develop, checked, and a release is develop going into main."

### Task 12: The release manager and hand-over work through develop

**Lane:** Skills and standard

**Files:**
- Modify: `plugins/devkit/skills/release-manager/SKILL.md`, `plugins/devkit/skills/hand-over/SKILL.md`
- Test: `test/skills.test.mjs`

- [ ] **Step 1: Change the tests**: the release manager makes its develop checkout with `develop.mjs` at the start; on each note it fast-forwards `develop`, merges, runs `check.mjs`, and only then pushes `develop` and labels `in-release`; a release freezes `develop`, reviews `origin/main..develop`, checks, asks, then fast-forwards `main` to `develop`; a patch is merged back into `develop`. Hand-over rebases on the base its brief names.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Rewrite both skills**, within their limits.
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The release manager merges each handed-over piece into develop, checked, and releases develop into main."

### Task 13: The other skills follow develop

**Lane:** Skills and standard

**Files:**
- Modify: `plugins/devkit/skills/start-feature/SKILL.md`, `plugins/devkit/skills/improve-toolkit/SKILL.md`, `plugins/devkit/skills/refresh/SKILL.md`, `plugins/devkit/skills/adopt/SKILL.md`, `plugins/devkit/skills/cleanup/SKILL.md`
- Test: `test/skills.test.mjs`, `test/cleanup-skill.test.mjs`

- [ ] **Step 1: Change the tests**: start-feature rebases on the base; improve-toolkit's ship uses the develop checkout where the toolkit has one; refresh makes `develop` in a managed project, from the candidate when one holds unshipped work; adopt leaves `develop` null; cleanup says work on `develop` counts as finished.
- [ ] **Step 2: Run them to see them fail.**
- [ ] **Step 3: Rewrite them.**
- [ ] **Step 4: Run them to see them pass.**
- [ ] **Step 5: Commit** "The skills cut, rebase, refresh and sweep against develop."

### Task 14: The README names develop.mjs and base.mjs

**Lane:** Skills and standard

**Files:**
- Modify: `README.md`
- Test: `test/skills.test.mjs`

- [ ] **Step 1: Run the README test** (it lists every script): it fails for `develop.mjs` and `lib/base.mjs`.
- [ ] **Step 2: Add them, and say a managed project's finished work lands on `develop`.**
- [ ] **Step 3: Run it to see it pass.**
- [ ] **Step 4: Commit** "The README names develop.mjs and base.mjs."
