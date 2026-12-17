# Builder briefs, Codex jobs, the Integrator's checkout: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Piece D of 0.10.0: jobs (Codex or any agent) recorded on the board and shown wherever the board is read (#28); `start-work.mjs` starting a builder from an intent in a `split` project; the Integrator merging in its own checkout and fast-forwarding the live folder.

**Architecture:** A board entry gains `jobs` (and `looks`); `lib/work.mjs` owns starting and ending one and the one helper every reader uses to find the running ones. `start-work.mjs` branches on `settings.roles === 'split'` for its checks and the brief's lines; the template gains placeholders that are empty in the old way, so an old project's brief is byte for byte what 0.9.0 printed. `develop.mjs` makes `.claude/worktrees/integrate` as a detached checkout in a `split` project, and `finish.mjs` pushes `HEAD` to `develop` and then fast-forwards the `liveFolder`.

**Tech Stack:** Node (ESM, `node:test`), git, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-architect-builders-integrator-design.md`, piece D: steps 2, 5 (#28) and 8 of "Pieces of work, start to ship".

## Global Constraints

- **Breaks nothing.** With no `roles: "split"`, every script behaves as in 0.9.0, and a 0.9.0 board file (entries with no `jobs`, no `looks`) still reads. Every existing test keeps passing unchanged.
- The CLI is as the design writes it: `start-work.mjs --intent <file> --looks before-merge|on-develop --architect <id> --over-cap`; `work.mjs job <branch> start --agent codex --task "<what>" [--log <file>] [--ref <codex id>]` and `work.mjs job <branch> end [--ref <codex id>] [--result ok|failed]`.
- The settings (`roles`, `acronym`, `builders`, `liveFolder`), `names.mjs builder` and the role record's `architect` come from piece B (#30). Lane "jobs" reads none of them and is built first; lanes "integrator" and "brief" are built only once #30 is on `origin/develop` and this branch is rebased on it. Nothing here adds those settings.
- Public repo: no project names, personal paths or quotes in code, tests or docs.
- Every commit is one plain sentence ending with its own line `Reports: #32` (and `Reports: #28` for lane "jobs").
- Tests run per file with `node --test <files>`; the whole suite (`npm test`) once, before the hand-over.

## Review Focus

- A 0.9.0 board file: reads, lists and is re-written with `jobs: []` only when something changes it.
- `claim` on an entry that has jobs keeps them (start-work claims with no session; the builder's claim must not wipe a job).
- `job end` with no `--ref` and two running jobs: refused, naming both refs; with none running: refused.
- The integrate checkout is never swept by `cleanup.mjs`, and an old `.claude/worktrees/develop` folder is never touched.
- The live folder: only `merge --ff-only`; a dirty folder, another branch, a detached HEAD, a missing folder or a folder of another repo is left, with the reason, and is never an error that stops `finish`.

## The Architect's answers (2026-12-17)

- The integrate checkout is detached (option A): `finish.mjs` and `ship.mjs` push `HEAD:refs/heads/develop`; the `ship.mjs` push lines, the one `cleanup.mjs` line and `inFlightLine` are taken here.
- Piece C (#31) makes `develop.mjs`, `finish.mjs` and `ship.mjs` refuse in a `split` project unless `--as <id>` names the release-role holder: every `split` test here takes the role and passes `--as`. This branch rebases on C before the hand-over, and the clash in `finish.mjs` and `ship.mjs` is expected.
- `liveFolder.path`, when relative, resolves against the main checkout, never the current folder (`finish.mjs` runs inside the integrate checkout).
- The builder cap counts every open board entry of the repo, `building` and `handed-over`: a builder stays open until its piece is merged.
- The hand-back covers the jobs: `hand-over.mjs` prints the branch's jobs among its facts (Task 11).
- `--agent` follows #30's rule, exported from its lib (letters, digits and hyphens, any case); until #30 lands, the same rule is kept locally in Task 1 and swapped for B's export at Task 4.
- Settings are read through `lib/project.mjs`'s `projectSettings`, which #30 extends so `origin/develop`'s settings win when they say `split`.
- `start-work.mjs` works when the Architect starts a piece for itself (`--session`, Task 8). `audit.mjs` is left to piece E.

---

### Task 1: Jobs on a board entry

**Lane:** jobs

**Files:**
- Modify: `plugins/devkit/scripts/lib/work.mjs`
- Test: `test/work.test.mjs`

**Interfaces:**
- `Job = { ref: string | null, agent: string, task: string, log: string | null, since: string, ended: string | null, result: 'ok' | 'failed' | null }`; `Entry` gains `jobs: Job[]` (ended jobs stay on the entry until it leaves the board, so the hand-back can count them).
- `export function startJob(dataDir, repo, branch, { agent, task, log, ref }): Job`
- `export function endJob(dataDir, repo, branch, { ref, result = 'ok' }): Job`
- `export function runningJobs(entry): Job[]`

- [ ] **Step 1: Write the failing tests:**
  - a 0.9.0 entry (no `jobs`) reads with `jobs: []`; a `jobs` that is not an array, or a job with no `task` or `agent`, is dropped, not thrown;
  - `startJob` adds a running job (`ended: null`, `since` an ISO time); `runningJobs` returns it;
  - `startJob` on a branch not on the board throws `/no work on the board for/`; a second running job with the same `ref` throws `/already running/`;
  - `task`, `agent`, `log`, `ref` with a line break or control character are refused; `agent` must be letters, digits and hyphens, any case (#30's rule);
  - `endJob` with `ref` ends that one (`ended` set, `result` `ok` or `failed`); with no `ref` and one running, ends it; with no `ref` and two running throws naming both refs; with none running throws `/no job running/`; `result` other than ok/failed throws;
  - `claim` on an entry with jobs keeps them; `setState` keeps them.
- [ ] **Step 2: Run** `node --test test/work.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement**: `cleanJob`, `jobs` in `cleanEntry`, `claim` carrying `old.jobs`, `startJob`/`endJob` through `changeWork`, `runningJobs`.
- [ ] **Step 4: Run** `node --test test/work.test.mjs`: all pass.
- [ ] **Step 5: Commit.**

### Task 2: `work.mjs job` and the list

**Lane:** jobs

**Files:**
- Modify: `plugins/devkit/scripts/work.mjs`
- Test: `test/work.test.mjs`

**Interfaces:**
- `node work.mjs job <branch> start --agent codex --task "<what>" [--log <file>] [--ref <id>] --cwd . --data <dir>` prints `<agent> job started on <branch>: <task>.`
- `node work.mjs job <branch> end [--ref <id>] [--result ok|failed] --cwd . --data <dir>` prints `<agent> job on <branch> ended (<result>): <task>.`
- `rowLine` appends, per running job, `<agent> job running: <task> (since <d Mon HH:MM>, log <file>)`, and, when some ended, `<n> job(s) done`.
- `--agent` is required, as the design writes it; `--log` is kept as given, made absolute against `--cwd`.

- [ ] **Step 1: Write the failing tests** (run the script as the existing CLI tests do): start then list shows the running line with its log; end then list shows `1 job done`; `job` with a word other than start/end, or no `--task` on start, exits 1 with the usage and no stack trace; `list --json` carries `jobs`.
- [ ] **Step 2: Run** `node --test test/work.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement** the `job` command and the row's job parts; the usage line and the header comment gain `job`.
- [ ] **Step 4: Run** `node --test test/work.test.mjs`: all pass.
- [ ] **Step 5: Commit.**

### Task 3: Running jobs on the start line, the standing and the dashboard

**Lane:** jobs

**Files:**
- Modify: `plugins/devkit/hooks/session-start.mjs` (only `inFlightLine`; piece C owns the rest of this file and the Integrator settles the clash), `plugins/devkit/scripts/standing.mjs`, `plugins/devkit/scripts/dashboard.mjs`
- Test: `test/session-start.test.mjs`, `test/standing.test.mjs`, `test/dashboard.test.mjs`

**Interfaces:**
- Start line: an in-flight branch with a running job reads `feat/x (a, b; codex job running)`; nothing else on the line changes.
- `Standing` gains `jobs: { branch: string, issues: number[], agent: string, task: string, since: string, log: string | null }[]`, the running jobs only, oldest first; `[]` with no `--data`.
- Dashboard text: under the project's item rows, one line per running job: `  ▸ codex on #28: <task>, since 17 Dec 14:02, log ~/…`, the home folder shown as `~`.
- Dashboard page: under the project's rows, a short list in the page's own row style: the agent as a chip in the building colour, `#n` linked as the rows are, the task, `since` as a `<time>`, the log path in muted text. A standing read before this release (no `jobs`) shows none.

- [ ] **Step 1: Write the failing tests:** the start line with and without a running job (an ended one shows nothing); `standing` with a board holding one running and one ended job lists only the running one, with its issues; `renderText` and `renderHtml` show the job's agent, issue, task, time and log, escape a task holding `<`, and show nothing for a project with `jobs` missing.
- [ ] **Step 2: Run** `node --test test/session-start.test.mjs test/standing.test.mjs test/dashboard.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement**, each reader through `runningJobs`.
- [ ] **Step 4: Run** the same three files: all pass.
- [ ] **Step 5: Commit.**

### Task 4: Rebase on piece B

**Lane:** integrator, brief (gate)

- [ ] **Step 1:** When the Architect says #30 is on `origin/develop`: `git fetch`, `git rebase origin/develop`, then `node --test test/work.test.mjs test/session-start.test.mjs test/standing.test.mjs test/dashboard.test.mjs`.
- [ ] **Step 2:** Read B's `lib/settings.mjs`, `lib/names.mjs`, `lib/role.mjs` and `lib/project.mjs` as landed, and use their names for `roles`, `acronym`, `builders`, `liveFolder`, the builder title, the role record's `architect` and the agent-name rule in Tasks 1 and 5 to 9; every settings read goes through `projectSettings`.

### Task 5: The Integrator's checkout in `develop.mjs`

**Lane:** integrator

**Files:**
- Modify: `plugins/devkit/scripts/develop.mjs`, `plugins/devkit/scripts/cleanup.mjs` (one line: the integrate folder is protected beside the develop one)
- Test: `test/develop.test.mjs`, `test/cleanup.test.mjs`

**Interfaces:**
- In a `split` project, `develop()` makes or finds `.claude/worktrees/integrate`, detached at `origin/develop` (else the local `develop`), and returns it as `worktree`, with `integrate: true`; it still makes the local `develop` branch where there is none, as now. It never touches `.claude/worktrees/develop`, wherever `develop` is checked out.
- Printed: `The Integrator's checkout is <path>, at develop (made now).` and, when the old folder is there, `The old develop checkout <path> is left as it is.`
- Not split: unchanged.

- [ ] **Step 1: Write the failing tests** (real temp repos with a bare origin; in a split project the role is taken and `--as` passed once C has landed): a split project makes `integrate` detached at `origin/develop`; run again, it finds it (`made: false`); with `develop` checked out in `.claude/worktrees/develop` it still makes `integrate` and leaves that folder's HEAD and files as they were; a folder at `integrate` that is not a worktree of the repo is refused; an old-way project still gets `.claude/worktrees/develop` exactly as now; `cleanup.mjs` keeps the integrate worktree whatever it holds.
- [ ] **Step 2: Run** `node --test test/develop.test.mjs test/cleanup.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same files: all pass.
- [ ] **Step 5: Commit.**

### Task 6: `finish.mjs` pushes from the integrate checkout and fast-forwards the live folder

**Lane:** integrator

**Files:**
- Modify: `plugins/devkit/scripts/finish.mjs`
- Test: `test/finish.test.mjs`

**Interfaces:**
- The push becomes `git push -q origin HEAD:refs/heads/<develop>` (the same thing in an old project, where `HEAD` is `develop`).
- After the push, where the settings name a `liveFolder` (a relative path resolved against the main checkout, never the current folder): `finish()` returns `live: { folder, moved: boolean, why: string | null }`. It moves the folder only by `git merge --ff-only origin/<develop>` (after a `git fetch -q origin` there), and only when it is a checkout of this repo's origin, on `develop`, with no uncommitted change. Otherwise it leaves it and says why: not there, not a checkout of this project, on another branch or detached, uncommitted changes, or cannot fast-forward (its own commits). Never an error that stops the rest.
- Printed: `The live folder <path> is fast-forwarded to develop.` or `The live folder <path> is left as it is: <why>.`
- No `liveFolder`: no `live` line, as now.

- [ ] **Step 1: Write the failing tests** (the role taken and `--as` passed): split project, run from inside the integrate checkout, finish one handed-over piece: develop is pushed from the detached integrate checkout; a clean live folder on `develop`, named by a relative path, moves to the pushed commit; one with an uncommitted file, one on another branch, one with a commit of its own and one that is missing are each left, with the reason, while the merge, push and sweep still happen; a project with no `liveFolder` returns no `live`.
- [ ] **Step 2: Run** `node --test test/finish.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test test/finish.test.mjs test/develop.test.mjs`: all pass.
- [ ] **Step 5: Commit.**

### Task 7: `ship.mjs` pushes `develop` from `HEAD` (only with answer A)

**Lane:** integrator

**Files:**
- Modify: `plugins/devkit/scripts/ship.mjs` (the release's and the merge-back's `develop` push only)
- Test: `test/ship.test.mjs`

- [ ] **Step 1: Write the failing test** (the role taken and `--as` passed): a split project's release ships from the detached integrate checkout, and `origin/develop` and `origin/main` end at the version commit.
- [ ] **Step 2: Run** `node --test test/ship.test.mjs`: it fails.
- [ ] **Step 3: Implement**: both pushes become `HEAD:refs/heads/<develop>`.
- [ ] **Step 4: Run** `node --test test/ship.test.mjs`: all pass.
- [ ] **Step 5: Commit.**

### Task 8: `start-work.mjs` in a split project: intent, looks, Architect, cap, title

**Lane:** brief

**Files:**
- Modify: `plugins/devkit/scripts/start-work.mjs`, `plugins/devkit/scripts/lib/work.mjs` (the entry's `looks`), `plugins/devkit/scripts/work.mjs` (the list says `Jason looks before merge`)
- Test: `test/start-work.test.mjs`, `test/work.test.mjs`

**Interfaces:**
- In a `split` project a piece starts with `--intent <file.md>` or, still, `--design <file.md>` (one of them, not both). The intent is checked, committed and linked from the issue as the design is (`docs/superpowers/specs/<name>`, `The piece's intent: <link>`), and its draft leaves its checkout.
- `--looks before-merge|on-develop`, default `on-develop`; any other word is refused. Kept on the board entry as `looks`.
- `--architect <id>`; when left out, the role record's Architect; when there is none, refused: `no Architect is recorded: give --architect <id>`.
- The cap: every open entry of the repo on the board is counted, `building` and `handed-over` (a builder stays open until its piece is merged); at the `builders` setting (default 3) the piece is refused, naming them, unless `--over-cap`.
- The session title is the builder title from B's names (`<acronym> Builder #<issue> · <title>`); the branch is named as now.
- In a project that has not moved, `--intent`, `--looks`, `--architect` and `--over-cap` are refused (`… is for a project with split roles`), and everything else is as in 0.9.0.
- `--session <id>` (added 2026-12-17, the Architect's word: a project with nothing to coordinate runs in one session holding every role): the piece is claimed with that id at once; when it is the Architect's own id, the brief says the piece is the Architect's own in place of naming whom notes go to. The cap still counts it.
- `Plan` gains `intent`, `looks`, `architect`, `session`; `--json` and `--dry-run` show them.

- [ ] **Step 1: Write the failing tests:** split project with an Architect recorded: `--intent` commits the intent, links it, and the brief names it; `--design` still works; both together, or neither, refused; `--looks` default and `before-merge` reach the brief and the entry; a wrong `--looks` refused; no `--architect` and none recorded refused; `--architect` given wins over the record; three open entries (two building, one handed over) refuse a fourth piece naming them, `--over-cap` makes it; the title is the builder title; each new flag in an old project refused; an old project's brief is unchanged (the existing tests).
- [ ] **Step 2: Run** `node --test test/start-work.test.mjs test/work.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same files: all pass.
- [ ] **Step 5: Commit.**

### Task 9: The brief says it

**Lane:** brief

**Files:**
- Modify: `plugins/devkit/templates/work-brief.md`, `plugins/devkit/scripts/start-work.mjs`
- Test: `test/start-work.test.mjs`

**Interfaces:**
- The template gains `{{looks}}` and `{{architect}}`, each appended to an existing line and empty in an old project, so its brief is byte for byte as in 0.9.0.
- In a split project: `{{design}}` says the intent is `docs/superpowers/specs/<name>`, committed on this branch, and that the design is worked out with Jason from it by `superpowers:brainstorming`, committed on the branch, then the plan; `{{looks}}` says whether Jason looks before it is merged or on `develop`; `{{architect}}` says who the Architect is (title and id) and that the plan-ready note and the hand-back go to it; `{{work}}` is `BUILDER.md` (piece A's page) in place of `WORK.md`.
- Every path the brief prints is absolute with forward slashes, as now.

- [ ] **Step 1: Write the failing tests:** the split brief holds the intent's path, `superpowers:brainstorming`, the looks line for each value, the Architect's title and id, and `BUILDER.md`; it has no `{{` left and no blank line doubled; the old brief equals the 0.9.0 text for the same inputs.
- [ ] **Step 2: Run** `node --test test/start-work.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test test/start-work.test.mjs`: all pass.
- [ ] **Step 5: Commit.**

### Task 11: The hand-back names the jobs

**Lane:** jobs

**Files:**
- Modify: `plugins/devkit/scripts/hand-over.mjs`
- Test: `test/hand-over.test.mjs`

**Interfaces:**
- `handOver()` returns `jobs: { agent, task, result, log, ref }[]`, every job on the branch's entry, ended or running, oldest first; `[]` when there is no entry or none.
- The note's facts gain `Jobs: none`, or `Jobs:` and one line each: `  codex: <task>, ok, log <file>` (`running` when not ended, `ref <id>` when it has one).

- [ ] **Step 1: Write the failing tests:** a branch with two jobs (one ended ok, one running) hands over with both in `jobs` and both in the printed note; a branch with no jobs prints `Jobs: none`.
- [ ] **Step 2: Run** `node --test test/hand-over.test.mjs`: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test test/hand-over.test.mjs`: all pass.
- [ ] **Step 5: Commit.**

### Task 10: Hand-over

- [ ] **Step 1:** `npm test` once: all pass.
- [ ] **Step 2:** Once C (#31) is on `origin/develop` too, rebase on it, then `/devkit:hand-over`, the note naming the clashes for the Integrator: `hooks/session-start.mjs` (`inFlightLine`), `ship.mjs` and `finish.mjs` push lines (with piece C), `cleanup.mjs` (one line).
