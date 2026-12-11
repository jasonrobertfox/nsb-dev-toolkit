# A piece on develop is finished, and sessions keep quiet: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, inline, test-first. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A piece on `develop` is closed as it is finished (session, worktree, branches, board), sessions send only the hand-over note, nobody asks Jason about a dev server, and each folder gets a dev server port of its own.

**Architecture:** Four small script changes (start-work warns, cleanup sweeps one piece and its `.superpowers/` scratch, a port book, a roadmap address book, a `preview` setting) and the wording in the standard, four skills and the work brief. The release manager does the closing; the scripts give it safe one-piece commands.

**Tech Stack:** Node ESM scripts, `node:test`, git.

**Spec:** `docs/superpowers/specs/2026-12-11-landed-means-finished-design.md`

## Global Constraints

- The status labels are `planned`, `building`, `to-look`, `finished`; a work session sets `to-look` when something waits on Jason to look at (its plan, a prototype, a screen he asked to see); `handed-over` and `in-release` are not set or named as labels in any text this piece writes. The board keeps its own `handed-over` state. `labels.mjs` is #22's: this piece does not touch it.
- Each rule in `STANDARD.md` is one sentence with its italic why; `STANDARD.md` stays at or under 215 lines, `release-manager` under 70, `hand-over` and `start-feature` under 60, the brief under 30.
- Nothing is removed by force; a worktree with uncommitted files or other ignored files is kept and named.
- A session stops only a dev server it started.
- Run only the tests for the files touched; never the whole suite.
- Every commit is one sentence and ends with `Reports: #21` (and `Reports: #18` for the scratch sweep).

## Review Focus

- A worktree holding `.superpowers/` and also another ignored file (`.env`): kept, naming `.env`, not `.superpowers/`. Test in Task 2.
- `cleanup.mjs --branch` given a branch that is still building, or not finished: kept, and nothing else in the clone is touched. Test in Task 2.
- Two projects asking for a port at the same moment get different ports. Test in Task 3.
- A port someone else's program already listens on is never handed out. Test in Task 3.
- A recorded folder that no longer exists does not hold its port forever. Test in Task 3.

---

### Task 1: start-work warns about shared files and goes on

**Lane:** scripts

**Files:**
- Modify: `plugins/devkit/scripts/start-work.mjs` (header comment, `startWork`, `main`)
- Test: `test/start-work.test.mjs` (the two clash tests at 161 and 608)

**Interfaces:**
- Produces: `startWork(plan, { projectDir, dataDir, exec })` never throws over `plan.clashes`; `force` is accepted and ignored. The command line prints `Shares files with other work in flight (the release manager resolves it at merge):` and one line per clash to stderr, then does the work; exit 0. `--force` is still accepted.

- [ ] **Step 1:** Rewrite test 161 as `a clash with another board entry is reported and the work is made anyway`: `plan.clashes` deep-equals `[{ branch: 'feat/9-money', shared: ['src'] }]`; `startWork(plan, …)` with no force makes the worktree and the board holds 2 entries. Rewrite test 608 as `the command line with a clash names it and goes on`: `r.status === 0`, stderr matches `/feat\/9-money/`, the worktree exists, the board holds 2 entries; the same run with `--force` added is still accepted (status 0 on a second issue).
- [ ] **Step 2:** Run `node --test test/start-work.test.mjs`; the two tests fail.
- [ ] **Step 3:** Drop the throw in `startWork` and the exit-2 branch in `main`; print the clashes to stderr before the work.
- [ ] **Step 4:** Run `node --test test/start-work.test.mjs`; it passes.
- [ ] **Step 5:** Commit "start-work.mjs names the files it shares with other work and goes on, never refusing."

### Task 2: cleanup sweeps one piece, and a piece's `.superpowers/` goes with it

**Lane:** scripts

**Files:**
- Modify: `plugins/devkit/scripts/cleanup.mjs` (`unsafeFolder`, `planCleanup`, `sweepOrigin`, `parse`, `main`, `OPTIONS`, `USAGE`)
- Test: `test/cleanup.test.mjs`

**Interfaces:**
- Produces: `planCleanup(projectDir, { keep, dataDir, fetch, branch })` and `cleanup(projectDir, plan, { remote, keep, dataDir, branch })`; with `branch` the plan's `remove`, `kept` and `remote` hold that branch only. Command line: `--branch <name>`.

- [ ] **Step 1:** Tests:
  - `a finished worktree holding only .superpowers/ is swept, the scratch with it` (#18): merged worktree, `.superpowers/` in its `.gitignore` fixture, `.superpowers/sdd/progress.json` written; plan's `remove` has the branch; after `cleanup` the folder is gone.
  - `.superpowers/ beside another ignored file keeps the worktree, naming that file`: also write `.env`; `kept[0].why` matches `/\.env/` and not `/\.superpowers/`.
  - `a .superpowers folder deeper down is not scratch`: `sub/.superpowers/x` ignored keeps it.
  - `--branch sweeps that piece only`: two merged worktrees; `planCleanup(…, { branch: A })` lists A in `remove` and nothing of B; after apply B's worktree and branch are still there.
  - `--branch on a piece still building keeps it and touches nothing else`: A on the board as `building`; `kept` names A, `remove` is empty.
  - `--branch with --remote deletes only that branch on origin`: two merged branches pushed; after `cleanup(…, { remote: true, branch: A })` origin has B and not A.
- [ ] **Step 2:** Run `node --test test/cleanup.test.mjs`; the new tests fail.
- [ ] **Step 3:** In `unsafeFolder`, exempt the top-level wholly ignored `.superpowers/` (git lists it as `.superpowers/`) alongside the rebuilt folders. In `planCleanup`, skip every candidate and remote name that is not `branch` when it is given; pass `branch` through `sweepOrigin`'s fresh plan. Parse `--branch <name>`.
- [ ] **Step 4:** Run `node --test test/cleanup.test.mjs`; it passes.
- [ ] **Step 5:** Commit "cleanup.mjs sweeps one finished piece with --branch, and a piece's .superpowers scratch goes with its worktree." with `Reports: #21` and `Reports: #18`.

### Task 3: a dev server port for each folder

**Lane:** scripts

**Files:**
- Create: `plugins/devkit/scripts/lib/ports.mjs`, `plugins/devkit/scripts/ports.mjs`
- Modify: `plugins/devkit/scripts/lib/work.mjs` (export the lock), `plugins/devkit/scripts/cleanup.mjs` (`sweepHere` gives the port back)
- Test: `test/ports.test.mjs`, `test/cleanup.test.mjs`

**Interfaces:**
- Produces, in `lib/ports.mjs`: `PORT_RANGE = { first: 4100, last: 4899 }`; `portsFile(dataDir) → <dataDir>/ports.json`, holding `{ "<folder key>": { folder, port, since } }`, the key the real path, lower-cased on Windows; `readPorts(dataDir) → { folder, port, since }[]`; `async takePort(dataDir, folder, { isFree = portFree } = {}) → number`: the folder's recorded port if it has one, else the lowest port in the range that no record holds and `isFree` says is free, recorded under the lock; a record whose folder no longer exists is dropped first; `givePortBack(dataDir, folder) → number | null`; `async portFree(port) → boolean`, true only when a server can listen on it on `127.0.0.1` and on `0.0.0.0`.
- Produces, in `lib/work.mjs`: `export function withFileLock(lock, fn)` taking the board's lock on any file and releasing it after `fn` (sync or async) settles.
- Produces, command line: `ports.mjs take --cwd <folder> --data <dir>` prints the port, then, where the project's settings name `devServer`, its command with every `{port}` filled; `ports.mjs give-back --cwd <folder> --data <dir>`; `ports.mjs list --data <dir>`.

- [ ] **Step 1:** Tests in `test/ports.test.mjs`:
  - `a folder keeps its port, and two folders get two`: take A twice → same port, within 4100–4899; take B → a different one.
  - `two projects asking at once get different ports`: two `ports.mjs take` processes spawned together for two repos' folders; two distinct numbers.
  - `a port another program listens on is skipped`: listen on 4100 with `net` (or `isFree` rejecting 4100); the first take gets 4101.
  - `a port given back is handed out again`: take A, give back A, take B → A's old port.
  - `a record whose folder is gone frees its port`: take for a temp folder, delete the folder, take B → that port.
  - `take prints the dev command with its port`: settings `devServer.command` `"npm run dev -- --port {port}"`; second line ends `--port <port>`.
  - In `test/cleanup.test.mjs`: `a swept worktree's port comes back`: take a port for a merged worktree, apply the sweep, `readPorts` no longer has it.
- [ ] **Step 2:** Run `node --test test/ports.test.mjs test/cleanup.test.mjs`; the new tests fail.
- [ ] **Step 3:** Export `withFileLock` from `lib/work.mjs` over the existing `takeLock`/`releaseLock`; write `lib/ports.mjs` and `ports.mjs`; in `sweepHere`, after a worktree is removed and a data folder was given, `givePortBack(dataDir, worktree)`, a failure named in `failed`.
- [ ] **Step 4:** Run `node --test test/ports.test.mjs test/cleanup.test.mjs test/work.test.mjs`; it passes.
- [ ] **Step 5:** Commit "ports.mjs gives each folder a dev server port of its own, and the sweep gives a swept worktree's port back."

### Task 4: the `preview` setting, a roadmap's address, and one dev server at a time off by default

**Lane:** scripts

**Files:**
- Modify: `plugins/devkit/scripts/lib/settings.mjs`, `plugins/devkit/templates/dev-toolkit.json` (#23's area: `oneAtATime` to `false`; the release manager is told first)
- Create: `plugins/devkit/scripts/roadmap.mjs`
- Test: `test/settings.test.mjs`, `test/roadmap.test.mjs`

**Interfaces:**
- Produces: `Settings.preview: string | null`, default `null`; any other value must be an `http://` or `https://` address (`preview must be an http or https address, or null`).
- Produces: `roadmap.mjs show --cwd . --data <dir>` prints the project's roadmap address or nothing (exit 0); `roadmap.mjs set <url> --cwd . --data <dir>` records it in `<dataDir>/roadmaps/<owner>__<name>.json` as `{ url, since }`; the repo is read from the settings.

- [ ] **Step 1:** Tests: `preview defaults to null and keeps an https address`; `preview that is not an address is refused`; `the settings template runs dev servers side by side` (`devServer.oneAtATime === false`); `roadmap set then show prints the address`; `show with none prints nothing`; `set refuses what is not an address`.
- [ ] **Step 2:** Run `node --test test/settings.test.mjs test/roadmap.test.mjs`; the new tests fail.
- [ ] **Step 3:** Add `preview` to `validateSettings`, `settingsFrom` and the typedef; write `roadmap.mjs`; set the template's `oneAtATime` to `false`.
- [ ] **Step 4:** Run the same command; it passes.
- [ ] **Step 5:** Commit "Settings name a preview address, roadmap.mjs keeps a project's roadmap address, and new projects run dev servers side by side."

### Task 5: the standard says a piece on develop is finished

**Lane:** words

**Files:**
- Modify: `plugins/devkit/STANDARD.md`
- Test: `test/skills.test.mjs` (the STANDARD.md tests)

**Interfaces:**
- Consumes: Tasks 1–4's commands (`start-work.mjs` warns, `cleanup.mjs --branch`, `ports.mjs take`, `roadmap.mjs show`, `preview`).

- [ ] **Step 1:** Tests: the labels line names `` `planned` ``, `` `building` ``, `` `to-look` ``, `` `finished` `` and not `` `handed-over` `` or `` `in-release` `` as labels; the Sessions section says a work session hands over by itself when its plan's tasks are done and its tests pass, that the hand-over note is the only message between sessions, and no longer says "outside its area" or "two pieces"; `start-work.mjs` "names what it shares and goes on"; a new Dev servers rule set: no session starts or asks about a dev server by itself, `ports.mjs`, `PORT` and `{port}`, a session stops only a server it started, one preview per project from the develop checkout or `preview`; the release manager on each hand-over labels `finished`, closes the piece (archive, `cleanup.mjs --branch`, board) on one yes per release, restarts the preview, updates the roadmap, tells Jason "#n finished.", and writes nothing on an event that needs nothing; the release manager is a work coordinator and planner that changes a project's files only to resolve a merge's conflicts, to fix what the whole check breaks on `develop` at a merge, and to write the version commit, every other change (a one-line fix from the preview included) being a piece with its own issue, branch and session; Cleanup counts `.superpowers/` as the piece's scratch. Replace the asserts these contradict (`asks Jason before starting the dev server`, `outside its area`, `two pieces`, `in-release`, `handed-over` as a label); line limit 215 stays.
- [ ] **Step 2:** Run `node --test test/skills.test.mjs`; the new asserts fail.
- [ ] **Step 3:** Rewrite those rules in `STANDARD.md`, one sentence each with its why, folding rules together to stay within 215 lines.
- [ ] **Step 4:** Run `node --test test/skills.test.mjs`; the STANDARD.md tests pass.
- [ ] **Step 5:** Commit "The standard says a piece is closed as it is finished, sessions send only the hand-over note, and each folder has its own dev server port."

### Task 6: the release manager closes each piece as it is finished

**Lane:** words

**Files:**
- Modify: `plugins/devkit/skills/release-manager/SKILL.md`
- Test: `test/skills.test.mjs` (the release-manager test)

- [ ] **Step 1:** Tests: in Planning, the once-per-release question "As pieces finish I'll close their sessions and remove their worktrees. OK?", and `roadmap.mjs show` read when planning; `start-work.mjs` no longer "exits 2"; When work comes back, in order: merge, `check.mjs`, push develop, `labels.mjs" set <n> finished`, archive the piece's session, `cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --branch <branch> --apply` then with `--apply --remote`, `ports.mjs" take --cwd "<develop checkout>"` restarting the preview (or `preview`), the roadmap, "#n finished."; writes nothing on an event that needs nothing; what Jason finds on the preview, a one-line fix included, becomes a piece with its own issue, branch and session, cut from `origin/develop`; it changes a project's files only to resolve a merge's conflicts, to fix what the whole check breaks at a merge, and for the version commit, and "You start no new feature work yourself." stays; Starting the release session runs `labels.mjs" ensure`; no "outside its area" or "two pieces" handling; under 70 lines.
- [ ] **Step 2:** Run `node --test test/skills.test.mjs`; it fails.
- [ ] **Step 3:** Rewrite the skill's Planning and When work comes back, and the Afterwards gather, which now finds only the release's leftovers.
- [ ] **Step 4:** Run `node --test test/skills.test.mjs`; the release-manager test passes.
- [ ] **Step 5:** Commit "The release manager labels a piece finished, closes its session, worktree and branches, restarts the preview and updates the roadmap as it is finished."

### Task 7: work sessions hand over by themselves and keep quiet

**Lane:** words

**Files:**
- Modify: `plugins/devkit/skills/hand-over/SKILL.md`, `plugins/devkit/skills/start-feature/SKILL.md`, `plugins/devkit/skills/cleanup/SKILL.md`, `plugins/devkit/templates/work-brief.md`, `plugins/devkit/scripts/start-work.mjs` (brief fill: drop `{{labels}}` if unused)
- Test: `test/skills.test.mjs`, `test/start-work.test.mjs` (brief tests), `test/cleanup-skill.test.mjs`

- [ ] **Step 1:** Tests: hand-over starts by itself when every task in the plan is done and its tests pass, with no `handed-over` label (the board only; once #22 is merged `labels.mjs` refuses `to-look` and `handed-over`, so no skill or brief sets `handed-over`; `to-look` stays, set when something waits on Jason to look at), tells Jason in one or two lines, stops a dev server it started; start-feature's All along: no dev server by itself or asked about, `ports.mjs take` when Jason asks to look, still sets `to-look` when something waits on Jason to look at, no outside-area or two-pieces line, no "exits 2"; cleanup skill names `--branch` and `.superpowers/`; the brief has no "outside it, send the release manager", no "two pieces", keeps the `to-look` step, says it hands over by itself, and stays under 30 lines.
- [ ] **Step 2:** Run `node --test test/skills.test.mjs test/start-work.test.mjs test/cleanup-skill.test.mjs`; the new asserts fail.
- [ ] **Step 3:** Rewrite the three skills and the brief; take `{{labels}}` out of `start-work.mjs`'s fill if the brief no longer uses it.
- [ ] **Step 4:** Run the same command; it passes.
- [ ] **Step 5:** Commit "A work session hands over by itself when its plan is done, sends only the hand-over note, and starts a dev server only when Jason asks to look."
