# Each session reads its rules once: implementation plan

> **For agentic workers:** built inline with superpowers:executing-plans, task by task, test-first. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A work session reads at most half of today's toolkit words, every rule lives in one place, and a hand-over, a finished piece and a ship are each one command.

**Architecture:** Three new scripts (`hand-over.mjs`, `finish.mjs`, `ship.mjs`) take over the ordered command lists in the hand-over and release-manager skills, the guard keeping the last two for the release manager. Then `STANDARD.md` splits into three pages by reader (`STANDARD.md` for every session, `WORK.md` for a work session, `RELEASE.md` for the release manager), the brief and the skills shrink to pointers and steps, and the tests pin page sizes, named commands and a few banned words instead of ~600 phrases.

**Tech Stack:** Node ESM scripts, `node:test`, git and `gh` through `lib/run.mjs`'s `run` (faked in tests with `test/helpers.mjs`'s `fakeExec` for `gh`, real git in temp repos with a bare origin).

**Spec:** `docs/superpowers/specs/2026-12-11-rules-read-once-design.md`, with the audit `2026-12-11-rules-audit.md` beside it (C, S, D, E numbers below are the audit's).

## Global Constraints

- Every commit: one plain sentence, then its own line `Reports: #25`. Never GitHub's closing words.
- No change to superpowers itself. No new step for Jason.
- A toolkit release asks nothing of a project: a setting dropped is ignored where a project still has it, never an error.
- A work session's toolkit reading (the rendered brief, `STANDARD.md`, `WORK.md`, the `CLAUDE.md` section, the hand-over skill) is at most 3,150 words: half of the audit's 6,303.
- No rule the audit lists as written three times or more (D1–D47) is written more than once outside the `CLAUDE.md` section.
- Words a page must never say again: `landed` as a status, `handed-over` or `in-release` as a label, `release/vX.Y.0`, "Keep sweep".
- Scripts in this order: the scripts lane first, then the pages lane (both edit the hand-over and release-manager skills).

## Two departures from the design, for Jason's OK with the plan

- **`commands.patch` stays.** The design drops it as unused, but `nsb-build-portal` names `"patch": "npm run patch"`, a different command from its `npm run release`. `ship.mjs` runs `commands.patch` for a patch where a project names one, else `commands.ship`, and the guard keeps guarding it. Only `counters` goes from the template.
- **`devServer.oneAtATime` is kept and enforced** by `ports.mjs`, since four projects set it to `true` (the design left the pick to me).

## Review Focus

- A rebase in `hand-over.mjs` that stops on a conflict: aborted, nothing pushed, the board unchanged.
- A commit whose body says "Fixes #12", or one with no `Reports:` line: refused before anything is pushed, naming the commit.
- `finish.mjs` given a patch's branch (its board base is `main`): refused, pointing to `ship.mjs --branch`.
- `ship.mjs` when `develop` has a commit since its last passing check that touches more than version files: refused before anything moves.
- `finish.mjs` run again after the release manager resolved a conflict: branches already merged are skipped, not merged twice.

---

## Lane: scripts

### Task 1: The board remembers a piece's base

**Lane:** scripts

**Files:**
- Modify: `plugins/devkit/scripts/lib/work.mjs` (`claim`, `cleanEntry`, the `Entry` typedef)
- Modify: `plugins/devkit/scripts/start-work.mjs` (`startWork`'s `claim` call; the stale comment at `planWork`'s `projectSettings` call)
- Test: `test/work.test.mjs`, `test/start-work.test.mjs`

**Interfaces:**
- Produces: board entries carry `base: string | null` (the branch the piece was cut from and rebases on: the piece it builds on, the main branch for a patch, else the project's base). `claim(dataDir, repo, { …, base })` keeps the old entry's `base` when not passed.

- [ ] **Step 1: Failing tests.** `work.test.mjs`: `'a claim keeps the base it was given, and a later claim without one keeps it'` (claim with `base: 'main'`, claim again without base, `readWork(...)[0].base === 'main'`). `start-work.test.mjs`: `'the board entry names the base the work was cut from'` for a patch (`base === 'main'`), a `--from` piece (`base === <that branch>`) and a plain piece (`base === 'develop'`).
- [ ] **Step 2: Run** `node --test test/work.test.mjs test/start-work.test.mjs`: the two new tests fail.
- [ ] **Step 3: Implement.** `claim` takes and keeps `base`; `startWork` passes `plan.base`. Rewrite the comment at the `projectSettings` call so it says what happens: settings that are missing or broken are refused there, after the arguments are checked and the main checkout is found.
- [ ] **Step 4: Run** the same command: all pass.
- [ ] **Step 5: Commit** "The board remembers the branch each piece was cut from."

### Task 2: `hand-over.mjs` does a work session's hand-over

**Lane:** scripts

**Files:**
- Create: `plugins/devkit/scripts/hand-over.mjs`
- Modify: `README.md` (names the script)
- Test: `test/hand-over.test.mjs`

**Interfaces:**
- Consumes: board `base` (Task 1); `reportedIssues(message)` from `release-notes.mjs`; `setState` from `lib/work.mjs`; `setStatus` from `labels.mjs`; `readRole` from `lib/role.mjs`; `projectSettings`, `baseName`.
- Produces: `handOver(projectDir, dataDir, { tests, base, dryRun = false, exec = run, runTest }) → { branch, base, patch, issues, commits, design, plan, tests, manager, level }`, throwing an `Error` whose message says what to do. `closingWords(message) → boolean`. CLI: `node hand-over.mjs --test "<command>" [--test …] [--base <branch>] [--dry-run] --cwd . --data <dir>`; `--test none` for a change no test covers. Exit 0 on a hand-over, 1 on a refusal.

Order inside `handOver`: refuse on a protected branch (main, develop, production) or with anything uncommitted; `git fetch origin`; rebase on `origin/<base>` (base: `--base`, else the board entry's, else `baseName(branches)`), and on a stop `git rebase --abort` and refuse naming the files; refuse any commit in `origin/<base>..HEAD` with no `Reports: #n` line or with closing words (`/\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\s+#\d+/i`), naming each by short hash and subject; run each `--test` once in the worktree (shell), refusing on a failure; push (`-u origin <branch>`, with `--force-with-lease` when origin already has the branch); mark the board `handed-over`; set each issue (the board's, plus every `Reports:` issue) to `building`; return the note's facts. `--dry-run` stops before the rebase and returns what it would do. The CLI prints the facts as the note's lines: branch, base, "a patch" when the base is the main branch in a project with develop, issues, commits, the design and plan files the branch adds under `docs/superpowers/`, the tests run, and the release manager's title (or "basics: this session ships").

- [ ] **Step 1: Failing tests** in `test/hand-over.test.mjs`, each in a temp repo with a bare origin and `develop`, `gh` faked:
  - `'hands over: rebases on origin/develop, runs the tests once, pushes, marks the board and sets building'` (asserts the branch's commits sit on origin/develop's tip on origin, the test command ran once, the board state is `handed-over`, `gh` got `issue edit <n> --add-label building`).
  - `'a patch rebases on origin/main and says it is a patch'` (board base `main`; `result.patch === true`; origin/develop's commit not in the branch).
  - `'refuses a commit with no Reports line, naming it, and pushes nothing'`.
  - `'refuses closing words in a commit body'` (body `Fixes #12`).
  - `'a rebase that stops on a conflict is aborted and nothing is pushed'` (no rebase in progress after; origin has no branch).
  - `'refuses with uncommitted changes, and on main or develop'`.
  - `'a failing test stops the hand-over before the push'`.
  - `'without --test it refuses, and --test none hands over saying no tests ran'`.
  - `'a branch already pushed is pushed again after its rebase'` (force-with-lease path).
- [ ] **Step 2: Run** `node --test test/hand-over.test.mjs`: fails (no module).
- [ ] **Step 3: Implement** `hand-over.mjs` as above; add it to `README.md`'s script list.
- [ ] **Step 4: Run** `node --test test/hand-over.test.mjs`: all pass.
- [ ] **Step 5: Commit** "hand-over.mjs rebases, checks the commits, runs the session's tests, pushes and marks the hand-over in one command."

### Task 3: A receipt can be found for a commit

**Lane:** scripts

**Files:**
- Modify: `plugins/devkit/scripts/check.mjs`
- Test: `test/check.test.mjs`

**Interfaces:**
- Produces: `passedOn(projectDir, dataDir, commit, exec = run) → boolean`: whether a passing receipt for the project's check command stands for the tree of `commit` (a clean checkout's code id is its commit's tree). `checkedBase(projectDir, dataDir, head, exec = run) → string | null`: walking back from `head` over commits that touch only version files (`package.json`, `CHANGELOG.md`, any `.claude-plugin/plugin.json`), the first commit `passedOn`, else null.

- [ ] **Step 1: Failing tests:** `'a pass on a clean checkout counts for its commit'`; `'a version commit after a checked commit still finds the checked one'`; `'a code commit after the check finds none'`.
- [ ] **Step 2: Run** `node --test test/check.test.mjs`: the three fail.
- [ ] **Step 3: Implement** both with `git rev-parse <commit>^{tree}` and `git diff --name-only <c>^ <c>`.
- [ ] **Step 4: Run** the same: all pass.
- [ ] **Step 5: Commit** "check.mjs can tell whether a commit, or the one before its version commit, passed."

### Task 4: `finish.mjs` does the release manager's side of a hand-over

**Lane:** scripts

**Files:**
- Create: `plugins/devkit/scripts/finish.mjs`
- Modify: `README.md`
- Test: `test/finish.test.mjs`

**Interfaces:**
- Consumes: `develop(projectDir)` from `develop.mjs` for the develop checkout; `check` from `check.mjs`; board via `board`/`readWork`; `setStatus`; `planCleanup`/`cleanup` from `cleanup.mjs`.
- Produces: `finish(projectDir, dataDir, { branches, sweep = true, exec = run, runCheck }) → { merged: string[], skipped: string[], check, pushed: boolean, finished: number[], swept: { branch, kept: string | null }[], problems: string[] }`; `sweepPiece(projectDir, dataDir, branch, exec) → { kept: string | null, problems: string[] }` (used by Task 5 for a patch). CLI: `node finish.mjs <branch> [<branch> …] [--no-sweep] --cwd <main checkout> --data <dir>`. Exit 0 when pushed, 1 otherwise.

Order: refuse a branch not handed over on the board, or whose board base is the main branch ("a patch ships from main: `ship.mjs --branch <b>`", C1); order the branches so one built on another comes after it; in the develop checkout refuse anything uncommitted, `git fetch origin`, `git merge --ff-only origin/develop`; merge each `origin/<branch>` with `--no-ff` and the message "The work on <branch> is merged into develop." plus a `Reports: #n` line per issue, skipping one already in `HEAD`; on a conflict stop with the merge in progress and the files named ("resolve and commit, then run finish.mjs again"); run the whole check through `check`; on a failure stop ("fix on develop, commit, run again"); on a pass `git push origin develop`, set each issue `finished`, and unless `--no-sweep` sweep each piece here and on GitHub (worktree, port, local branch, board entry, origin branch), naming a worktree kept.

- [ ] **Step 1: Failing tests** in `test/finish.test.mjs` (temp repo, bare origin, develop checkout via `develop.mjs`, two handed-over pieces on the board, `gh` faked, `runCheck` stubbed):
  - `'merges the pieces, checks once, pushes develop, labels them finished and sweeps them'`.
  - `'refuses a patch, pointing to ship.mjs'`.
  - `'refuses a piece still building'`.
  - `'a conflict stops with the files named and develop not pushed'`.
  - `'run again after the conflict is resolved, it skips what is merged'`.
  - `'a failed check pushes nothing and labels nothing'`.
  - `'a piece built on another merges after it, whatever the order given'`.
  - `'--no-sweep leaves the worktrees and branches'`.
- [ ] **Step 2: Run** `node --test test/finish.test.mjs`: fails.
- [ ] **Step 3: Implement** `finish.mjs`; add it to `README.md`.
- [ ] **Step 4: Run** the same: all pass.
- [ ] **Step 5: Commit** "finish.mjs merges handed-over pieces into develop, checks once, pushes, labels and sweeps them in one command."

### Task 5: `ship.mjs` does the ship after Jason's yes

**Lane:** scripts

**Files:**
- Create: `plugins/devkit/scripts/ship.mjs`
- Modify: `README.md`
- Test: `test/ship.test.mjs`

**Interfaces:**
- Consumes: `checkedBase`/`passedOn` (Task 3), `check`, `nextVersion`, `notes`/`shipped` from `release-notes.mjs`, `sweepPiece` (Task 4).
- Produces: `ship(projectDir, dataDir, { branch, kind, dryRun = false, exec = run, runCheck, runShell }) → { version, shipped: number[], steps: string[], problems: string[] }`. CLI: `node ship.mjs [--branch <b>] [--kind release|patch] [--dry-run] --cwd <main checkout> --data <dir>`. Three paths:
  - **A managed release** (no `--branch`): the code is the develop checkout's, fast-forwarded to `origin/develop`. Its last check must pass: `checkedBase(HEAD)` not null, else refuse ("run check.mjs on develop first"). Set the version where there is one (`package.json` with a `version` field, every `plugins/*/.claude-plugin/plugin.json`), commit "The version is X.Y.Z.", push `develop`; in the main checkout fetch and `merge --ff-only origin/develop` (refuse otherwise), push `main`.
  - **A patch** (`--branch` in a project with develop): `origin/<branch>` must sit on `origin/main` and pass (`checkedBase`; with no receipt, the check runs in the branch's worktree first). Fast-forward the main checkout to it, version commit, push `main`; then in the develop checkout fetch, fast-forward, `git merge origin/main`, check, push `develop`; sweep the piece.
  - **A basics ship** (`--branch`, no develop): fast-forward `main` to `origin/<branch>`, or make a merge commit and check it there before any push (C7).
  Then for all three: run `commands.patch` for a patch where named, else `commands.ship` (none: say main is pushed and nothing else ran); `commands.live` where named must pass; tag `vX.Y.Z` and push it; write the notes with `notes(...)` to a temp file and `gh release create`; close each shipped issue with "Shipped in vX.Y.Z."; in a `full` project close the milestone. Version: `--kind`, defaulting to `patch` for a `--branch` and `release` otherwise.

- [ ] **Step 1: Failing tests** in `test/ship.test.mjs` (temp repos, bare origin, `gh` and `runShell` faked):
  - `'a release: version commit on develop, main fast-forwarded, both pushed, tagged, released and issues closed'`.
  - `'refuses when develop has a code commit since its last passing check'`.
  - `'a CHANGELOG commit since the check is allowed'`.
  - `'a patch ships from main and is merged back into develop and checked'`.
  - `'a patch runs commands.patch where the project names one, else commands.ship'`.
  - `'a basics ship that needs a merge commit checks it before main is pushed'`.
  - `'a failing commands.live stops before the tag'`.
  - `'--dry-run changes nothing and lists the steps'`.
- [ ] **Step 2: Run** `node --test test/ship.test.mjs`: fails.
- [ ] **Step 3: Implement** `ship.mjs`; add it to `README.md`.
- [ ] **Step 4: Run** the same: all pass.
- [ ] **Step 5: Commit** "ship.mjs ships a release, a patch or a basics branch in one command, and never pushes unchecked code."

### Task 6: The guard keeps `finish.mjs` and `ship.mjs` for the release manager

**Lane:** scripts

**Files:**
- Modify: `plugins/devkit/hooks/guard.mjs` (header comment, `decide`)
- Test: `test/guard.test.mjs`

**Interfaces:**
- Produces: `runsReleaseScript(words) → boolean`: the command is `node` (or `node.exe`, any path) and its first non-option word's file name is `finish.mjs` or `ship.mjs`. In `decide`, a run action that does it is refused where `guardedHere` holds, like a guarded command.

- [ ] **Step 1: Failing tests:** `'a work session in a managed project is stopped running finish.mjs or ship.mjs'` (bash and PowerShell, quoted path with spaces); `'the release manager runs them'`; `'in a basics project anyone runs ship.mjs'`; `'echo of the command is not stopped'`.
- [ ] **Step 2: Run** `node --test test/guard.test.mjs`: the new ones fail.
- [ ] **Step 3: Implement** `runsReleaseScript` and the check in `decide`; say it in the header.
- [ ] **Step 4: Run** the same: all pass.
- [ ] **Step 5: Commit** "The guard lets only the release manager run finish.mjs and ship.mjs in a managed project."

### Task 7: The loose ends in the sweep, the refresh and the dev servers

**Lane:** scripts

**Files:**
- Modify: `plugins/devkit/scripts/cleanup.mjs` (the "landed" message, names and comments; settings read after its own fetch), `plugins/devkit/scripts/lib/base.mjs` (`landedRefs` → `finishedRefs`), `plugins/devkit/scripts/lib/work.mjs` (its use)
- Modify: `plugins/devkit/scripts/refresh.mjs` (`LAGS_DEVELOP` names the develop checkout's folder)
- Modify: `plugins/devkit/scripts/ports.mjs`, `plugins/devkit/scripts/lib/ports.mjs` (one server where `devServer.oneAtATime` is true)
- Modify: `plugins/devkit/templates/dev-toolkit.json` (no `counters`), `plugins/devkit/scripts/labels.mjs` (descriptions match the standard: `planned` "Taken into a release's planning", `building` "Being built", `to-look` "Waiting on Jason to look", `finished` "On develop and checked, not shipped yet")
- Test: `test/cleanup.test.mjs`, `test/refresh.test.mjs`, `test/ports.test.mjs`, `test/settings.test.mjs`, `test/labels.test.mjs`

**Interfaces:**
- Produces: `finishedRefs(exists, branches)` (renamed; same result). `takePort` refuses, in a project whose settings set `oneAtATime`, when another folder of the same repo holds a port whose server is running (port not free), with "one dev server at a time here: <folder> runs one on <port>".

- [ ] **Step 1: Failing tests:**
  - `cleanup.test.mjs`: `'nothing to remove says no work here is finished'` (message has "finished", no "landed"); `'the sweep reads the settings after its fetch'` (origin's develop gains settings naming develop; the sweep run with fetch counts origin/develop).
  - `refresh.test.mjs`: `'in a linked worktree cut from main that lags origin/develop, the refusal names the develop checkout'`; `'the command line refuses with exit 1 and that message'`.
  - `ports.test.mjs`: `'with oneAtATime, a second folder of the project is refused while the first server runs'`; `'without it, both get ports'`.
  - `settings.test.mjs`: `'the template has no counters, and a project that still has them is valid'`.
  - `labels.test.mjs`: `'the label descriptions say what the standard says'`.
- [ ] **Step 2: Run** `node --test test/cleanup.test.mjs test/refresh.test.mjs test/ports.test.mjs test/settings.test.mjs test/labels.test.mjs`: the new ones fail.
- [ ] **Step 3: Implement** each; `grep -rn "landed" plugins/devkit/scripts` finds only plain-verb uses left.
- [ ] **Step 4: Run** the same command: all pass.
- [ ] **Step 5: Commit** "The sweep says finished and reads settings after its fetch, the refresh names the develop checkout, and ports.mjs keeps one server where a project asks."

## Lane: pages

### Task 8: The tests pin pages, not phrases

**Lane:** pages

**Files:**
- Modify: `test/skills.test.mjs` (rewritten), `test/cleanup-skill.test.mjs`, `test/dashboard-skill.test.mjs`, `test/section.test.mjs`
- Test: those files

**Interfaces:**
- Produces: in `skills.test.mjs`, `words(text) → number` (whitespace-split count) and `RULE_FILES` (every page, skill, template and the brief). Tests:
  - `'a work session reads at most 3,150 words of the toolkit'`: the brief rendered by `planWork` (dry, from a temp repo) + `STANDARD.md` + `WORK.md` + the section template + `skills/hand-over/SKILL.md`.
  - `'each page and skill stays under its cap'`: line caps (STANDARD 60, WORK 60, RELEASE 90, each SKILL.md 40, section 20).
  - `'every script, skill and page a rule file names exists'`: each `scripts/*.mjs`, `/devkit:<name>` and `*.md` page named in a rule file is there.
  - `'words that must never come back'`: no rule file says `landed`, `handed-over` or `in-release` as a label, `release/vX.Y.0`, or "Keep sweep".
  - `'each rule lives in one place'`: for a short list of signature phrases, one per duplicated rule the audit counts most (D1 pushing main, D2 the whole check, D3 a work session's tests, D5 fast-forward only, D7 the one note, D8 `Reports: #n`, D10 the decision card, D15 a flaky test, D16 finish what you find, D26 no dev server), at most one rule file outside the section says it.
  - `'every skill has its name and its triggers'`: the frontmatter and trigger checks kept from `checkSkill`.
  - The tests that check flags against scripts, the settings file, README and changelog stay.
- [ ] **Step 1: Write** the new tests; delete the phrase pins.
- [ ] **Step 2: Run** `node --test test/skills.test.mjs`: the word cap, line caps and one-place tests fail on today's pages.
- [ ] **Step 3: Commit** "The skills test pins each page's size, the commands it names and the words that never come back, in place of about 600 phrases."

### Task 9: Three pages in place of one standard

**Lane:** pages

**Files:**
- Modify: `plugins/devkit/STANDARD.md` (every session: branches, versions, commits and labels, asking Jason, the two levels, cloud sessions)
- Create: `plugins/devkit/WORK.md` (a work session: claim, design and plan, building, tests, flaky tests, finishing what it finds, files outside its area, dev servers, `to-look`, the hand-over, and the superpowers table's work rows)
- Create: `plugins/devkit/RELEASE.md` (the release manager: planning and `planned`, designing, starting sessions, `finish.mjs`, the preview, review at every release, putting a release together, `ship.mjs`, closing, cleanup, and the superpowers table's release rows)
- Test: `test/skills.test.mjs`

The rulings go in as the design gives them: C2 review every release; C3/C8 the whole check once per merge into `develop` and once on what ships, free while the receipt stands; C4 a work session runs it only on Jason's word; C5 its tests run inside `hand-over.mjs` after the rebase; C9 a file outside the area it just touches; C10 `planned` when the release manager takes an issue into planning; C11 `to-look` back to `building` as soon as Jason answers; C13 the preview is the exception to "no dev server"; C14/C15 a small fix has a short design, no "anyway"; C19 a plain go-ahead, a plan's OK included, is one line; C27 `develop` frozen from "Ready to release?" in every project; C29 a no to closing sessions removes nothing of an open session's; S1–S16 settled in the two superpowers tables. The audit's section 5 dead rules go. Each why stays only where the rule is not plain, in a few words.

- [ ] **Step 1: Write** the three pages.
- [ ] **Step 2: Run** `node --test test/skills.test.mjs`: the line caps for the three pages, the banned words and the named-commands tests pass (the word cap and one-place tests may still fail until Tasks 10–11).
- [ ] **Step 3: Commit** "The standard is three pages, one for every session, one for a work session and one for the release manager, each rule in one place."

### Task 10: The brief, the `CLAUDE.md` section and the work-session skills shrink

**Lane:** pages

**Files:**
- Modify: `plugins/devkit/templates/work-brief.md` (its piece: title, branch, issues, base, area, design; then "Your rules are `{{work}}`: read it, and `{{standard}}`, before your first edit", and the claim command)
- Modify: `plugins/devkit/scripts/start-work.mjs` (the `fill` keys the new template uses: `work` becomes the `WORK.md` path, `claim` the full claim command)
- Modify: `plugins/devkit/skills/hand-over/SKILL.md` (steps: run `hand-over.mjs` with the tests for what you touched; send its facts as the note; in basics, the section refresh, the whole check, Jason's yes, `ship.mjs --branch`)
- Modify: `plugins/devkit/skills/start-feature/SKILL.md` (in a managed project: stop and point to the release manager, no "anyway"; started from a brief: claim, title, then `WORK.md`; basics: set up, design, then `WORK.md`)
- Modify: `plugins/devkit/skills/refresh/SKILL.md` (re-read the pages for this session's kind; the brief holds no rule, C18)
- Modify: `plugins/devkit/templates/claude-md-section.md` (cut to what a cloud session can act on; the plain go-ahead line)
- Modify: `plugins/devkit/skills/ask/SKILL.md` (the card rule points to `STANDARD.md`; a plan's OK is a plain go-ahead)
- Test: `test/skills.test.mjs`, `test/start-work.test.mjs`, `test/section.test.mjs`

- [ ] **Step 1: Update** `start-work.test.mjs`'s brief assertions to the new template (it names `WORK.md`, `STANDARD.md`, the claim command, the base line, the design line; it holds no rule) and run it: fails.
- [ ] **Step 2: Rewrite** the files above.
- [ ] **Step 3: Run** `node --test test/skills.test.mjs test/start-work.test.mjs test/section.test.mjs`: the word cap passes; all pass except any one-place phrase left in release-side skills.
- [ ] **Step 4: Commit** "The brief points to the work page, and the hand-over, start-feature, refresh and ask skills hold steps, not rules."

### Task 11: The release-side skills hold steps, not rules

**Lane:** pages

**Files:**
- Modify: `plugins/devkit/skills/release-manager/SKILL.md` (starting, planning, when work comes back: `finish.mjs`, the preview, putting the release together with its review pass, `ship.mjs`, afterwards; every rule a pointer to `RELEASE.md`)
- Modify: `plugins/devkit/skills/improve-toolkit/SKILL.md` (C21: from another project, design with Jason, set up with `start-work.mjs --design` in the toolkit's repo cut from `origin/develop`, work there as a work session; the toolkit's release ships with `ship.mjs`, its CHANGELOG committed first; no `release/vX.Y.Z`)
- Modify: `plugins/devkit/skills/cleanup/SKILL.md`, `plugins/devkit/skills/adopt/SKILL.md`, `plugins/devkit/skills/dashboard/SKILL.md` (rules become pointers)
- Modify: `CHANGELOG.md` is the release manager's at ship: not touched here.
- Test: `test/skills.test.mjs`, `test/cleanup-skill.test.mjs`, `test/dashboard-skill.test.mjs`

- [ ] **Step 1: Rewrite** the skills.
- [ ] **Step 2: Run** `node --test test/skills.test.mjs test/cleanup-skill.test.mjs test/dashboard-skill.test.mjs`: all pass.
- [ ] **Step 3: Commit** "The release manager, improve-toolkit, cleanup, adopt and dashboard skills name the scripts and point to the release page."

### Task 12: The tests for what this piece touched

**Lane:** pages

- [ ] **Step 1: Run** once: `node --test test/work.test.mjs test/start-work.test.mjs test/hand-over.test.mjs test/check.test.mjs test/finish.test.mjs test/ship.test.mjs test/guard.test.mjs test/cleanup.test.mjs test/refresh.test.mjs test/ports.test.mjs test/settings.test.mjs test/labels.test.mjs test/skills.test.mjs test/cleanup-skill.test.mjs test/dashboard-skill.test.mjs test/section.test.mjs test/session-start.test.mjs`. Expected: all pass. A failure is fixed and only that file run again.
- [ ] **Step 2: Hand over** with `/devkit:hand-over`, naming the design, this plan, and what stays: the empty `toolkit-update.mjs` and the `toolkit` line in the toolkit's own settings, until no session started on 0.7 runs.
