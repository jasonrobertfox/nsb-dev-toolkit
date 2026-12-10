# Superpowers in the Chain Implementation Plan

> **For agentic workers:** build this inline with superpowers:executing-plans, task by task, test-first with superpowers:test-driven-development (the brief's answer; subagent-driven-development is not used in the toolkit). No review per task and no final whole-branch review: the review is at release. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every piece of toolkit-managed work is designed and approved, then planned and approved, then built test-first, with superpowers doing the method and the toolkit winning every clash; and the audit sees plugins the desktop app turns on.

**Architecture:** Superpowers stays Jason's installed plugin; the toolkit only tells sessions how to use it. The words change in the brief template, five skills, the standard and the CLAUDE.md section. Two scripts change: `start-work.mjs` takes the approved design (and the picked mockup), commits it on the new branch, links it from the issue, and can cut a piece from the handed-over branch of the piece it builds on; `audit.mjs`'s `plugins` check also reads the desktop app's plugin list.

**Tech Stack:** Node 24 ES modules with no dependencies, `node --test`, `git`, `gh` through the injected runner.

**Spec:** `docs/superpowers/specs/2026-12-10-superpowers-in-the-chain-design.md`. Read it whole before any task.

**Issues:** #12 (the chain: tasks 2 to 7) and #13 (the audit: task 1). Every commit ends with its own line `Reports: #12` or `Reports: #13`.

## Global Constraints

- Every rule in `plugins/devkit/STANDARD.md` stands unless the spec changes it by name.
- Size limits, enforced by tests: release-manager under 70 lines, start-feature under 60, hand-over under 60, ask under 40, improve-toolkit under 60, the brief template under 30, the CLAUDE.md section under 25. STANDARD.md's limit goes from 200 to 215 lines, on purpose (the spec allows changing a limit and its test): its new section is five rules, each one sentence with its why, and the file is at 199 today. Long lines are the house style, so fold text into existing lines before adding new ones.
- Scripts import only Node's standard library, run `git` and `gh` without a shell (`lib/run.mjs`), and work from paths with spaces. Anything a script prints into a command is a slug or a checked file name, never prose.
- Skill, brief and standard text: plain words, one sentence per rule, in the voice already there. No new process of Claude's own.
- No CI, no whole-suite run: each new test runs failing, then passing; before hand-over only the tests for the files touched run, once: `node --test test/audit.test.mjs test/start-work.test.mjs test/skills.test.mjs`.
- Not changed: how a release merges, checks or ships, beyond the merge order of pieces that build on each other and the review pass reading the designs. A light project gets no new step.
- superpowers itself is not changed. Its browser-tab visual companion is not used.

## Review Focus

1. **A design or mockup file name with a space, quote or backtick** (Jason's drafts may be named "bills list design.md"): `start-work.mjs` refuses it plainly, naming the rule, before making anything, never printing it into a command. Pinned in Task 2.
2. **The draft lives in a checkout of the repo**: start-work removes it only when it is an untracked file in a checkout of this same repo (the main checkout or a worktree), so the release merge never trips on it; a tracked file, or a file outside the repo, is never touched. Pinned in Task 2.
3. **`--dry-run` with a design**: it copies, commits, moves, pushes and comments nothing. Pinned in Task 2.
4. **GitHub or origin out of reach after the worktree is made** (offline, signed out): the push and the issue comment each become a named problem and the rest (board, labels) still happens. Pinned in Task 2.
5. **A desktop-app plugin named only by its display name, in another case or with a space** ("Feature Dev"): it still counts as feature-dev, so a plugin the toolkit replaces is never missed for its spelling. Pinned in Task 1.

---

### Task 1: The audit sees plugins the desktop app turns on (#13)

**Files:**
- Modify: `plugins/devkit/scripts/audit.mjs` (the `plugins` check, `audit()`'s options, `main()`)
- Test: `test/audit.test.mjs`

**Interfaces:**
- Produces: `audit(projectDir, { exec, userSettingsPath, desktopDataDir = null, toolkitVersion, shared })`. `desktopDataDir` is the desktop app's data folder (`%LOCALAPPDATA%/Claude-Data` on Windows), or null when not known. `main(argv, opts)` takes `opts.desktopDataDir` too; when it is not given, it uses `join(process.env.LOCALAPPDATA, 'Claude-Data')` where `LOCALAPPDATA` is set, else null.

How the check reads the desktop app: under `<desktopDataDir>/<each folder>/rpm/`, every `manifest.json` up to three folders down (today `rpm/<a>/<b>/manifest.json`). Each entry of its `plugins` array is named by `<manifest folder>/<entry.id>/.claude-plugin/plugin.json`'s `name` when that reads, else by `entry.displayName`, lowercased with spaces as hyphens. A name counts when it equals one of `REPLACED_PLUGINS`. It "could not tell" when `desktopDataDir` is null, the folder is not there, no `manifest.json` is found, or one does not parse as `{ plugins: [...] }`, and then it says why.

Findings:

| User settings | Desktop app | Finding |
|---|---|---|
| none on | read, none on | ok, `none of them on` |
| none on | read, some on | not ok, `on: feature-dev (desktop app)`, change `turn off feature-dev in the desktop app's plugin settings` |
| none on | could not tell | ok, `none on in your user settings; could not tell for the desktop app: <why>` |
| some on | either | not ok, each named with where it is on; the change names each place; an unread desktop list adds `; could not tell for the desktop app: <why>` to `found` |

- [ ] **Step 1: Write the failing tests** in `test/audit.test.mjs`, with a helper `desktopData(manifests)` that writes, under a new temp folder, `claude_x/rpm/aa/bb/manifest.json` holding `{ lastUpdated: 1, plugins: [...] }` and, for an entry given a `pluginJson`, `claude_x/rpm/aa/bb/<id>/.claude-plugin/plugin.json`:

```js
test('a plugin the desktop app turns on is found, named by its plugin.json', () => {
  const desktopDataDir = desktopData([
    { id: 'plugin_1', name: 'a1b2', displayName: 'Feature Dev', marketplaceName: 'claude-plugins-official', pluginJson: { name: 'feature-dev' } },
    { id: 'plugin_2', name: 'c3d4', displayName: 'superpowers', marketplaceName: 'claude-plugins-official', pluginJson: { name: 'superpowers' } },
  ]);
  const f = byId(auditReadOnly(tempRepo(), { desktopDataDir }), 'plugins');
  assert.equal(f.ok, false);
  assert.equal(f.found, 'on: feature-dev (desktop app)');
  assert.match(f.change, /turn off feature-dev in the desktop app's plugin settings/);
});

test('with no plugin.json, the display name names it, in any case and with spaces', () => {
  for (const displayName of ['feature-dev', 'Feature Dev', 'FEATURE-DEV']) {
    const f = byId(auditReadOnly(tempRepo(), { desktopDataDir: desktopData([{ id: 'plugin_9', displayName, marketplaceName: 'm' }]) }), 'plugins');
    assert.equal(f.ok, false, displayName);
  }
});

test('desktop plugins that cannot be read say so, never "none of them on", and fail nothing', () => {
  const empty = mkdtempSync(join(tmpdir(), 'devkit desktop '));          // no manifest anywhere
  const broken = desktopData([]); /* then overwrite its manifest.json with 'not json' */
  for (const desktopDataDir of [null, join(empty, 'not-there'), empty, broken]) {
    const f = byId(auditReadOnly(tempRepo(), { desktopDataDir }), 'plugins');
    assert.equal(f.ok, true, String(desktopDataDir));
    assert.match(f.found, /^none on in your user settings; could not tell for the desktop app: ./);
  }
});

test('nothing it replaces on anywhere is none of them on', () => {
  const desktopDataDir = desktopData([{ id: 'plugin_2', displayName: 'superpowers', marketplaceName: 'm' }]);
  const f = byId(auditReadOnly(tempRepo(), { desktopDataDir }), 'plugins');
  assert.deepEqual([f.ok, f.found], [true, 'none of them on']);
});

test('a plugin on in user settings and an unread desktop list are both said', () => {
  const userSettingsPath = userSettings({ enabledPlugins: { 'feature-dev@m': true } });
  const f = byId(auditReadOnly(tempRepo(), { userSettingsPath, desktopDataDir: null }), 'plugins');
  assert.equal(f.ok, false);
  assert.match(f.found, /^on: feature-dev@m; could not tell for the desktop app: /);
  assert.match(f.change, /feature-dev@m in your user settings/);
});
```

- [ ] **Step 2: Run them to see them fail:** `node --test test/audit.test.mjs`. Expected: the five new tests FAIL (the check ignores `desktopDataDir`); the rest pass.
- [ ] **Step 3: Implement** the reading as a function `desktopPlugins(desktopDataDir): { names: string[] } | { unread: string }` in `audit.mjs`, add `desktopPlugins: once(() => desktopPlugins(desktopDataDir))` to the check's context, rewrite the `plugins` check by the table above, and give `main()` its default. Update `audit()`'s JSDoc.
- [ ] **Step 4: Run them to see them pass:** `node --test test/audit.test.mjs`. Expected: all pass, including the old `an enabled git-workflow-toolkit is found` and `passes all fourteen`.
- [ ] **Step 5: Commit:** `The audit's plugin check also reads the plugins the desktop app turns on, and says when it cannot tell.` with `Reports: #13`.

### Task 2: start-work takes the approved design and puts it on the branch (#12)

**Files:**
- Modify: `plugins/devkit/scripts/start-work.mjs`, `plugins/devkit/templates/work-brief.md` (the design paragraph only), `README.md` (start-work's line)
- Test: `test/start-work.test.mjs`

**Interfaces:**
- Produces: `planWork(projectDir, dataDir, { type, issue, title, issues, paths, design, mockups = [], exec })` where `design?: string` is the path of the approved design doc and `mockups` the paths of the picked mockup's files. The returned `Plan` gains `design: { source: string, target: string } | null` and `mockups: { source: string, target: string }[]`, each `target` being `docs/superpowers/specs/<file name>`. `startWork(plan, …)` is unchanged in its signature and return.
- The command line gains `--design <file>` and `--mockup <file> [<file> …]` (taking several values, as `--paths` does).

Rules:
- planWork refuses, before reading the board: a managed project with no design (`a piece in a managed project starts with its approved design: give it with --design <file>`); a design that is not there or not a `.md` file; mockups with no design, or one that is not there; a file name not made only of letters, digits, `.`, `-` and `_`; two files with the same name. A basics project may have no design.
- The brief's new paragraph, after "Your area", is `{{design}} Don't ask Jason again what the design settles. Where it leaves open something that would change what gets built, ask him: a question asking him to describe something is one plain line; a choice is a `/devkit:ask` decision card.` `{{design}}` is ``Your approved design is `docs/superpowers/specs/<name>`, committed on this branch, with its mockup beside it (`<a>`, `<b>`); read it first, whole.`` (the mockup clause only when there are mockups), or with no design ``Your design is not written yet: write it with Jason by `superpowers:brainstorming`, and commit it under `docs/superpowers/specs/` once he approves it.``
- startWork, in this order: the worktree (as today); copy the design and mockups to their targets in it, `git add` them and commit `The approved design for <title>.` with a second paragraph `Reports: #<issue>` (a failure here throws, naming what exists and how to remove it, as the board failure does); the board entry (as today); `git push -u origin <branch>` from the worktree; `gh issue comment <issue> --repo <repo> --body "The approved design: https://github.com/<repo>/blob/<branch>/docs/superpowers/specs/<name>"`; remove each source that is an untracked file in a checkout of this same repo (`git rev-parse --git-common-dir` from its folder matches, `git ls-files --error-unmatch` fails); the labels (as today). The push, the comment and each removal that fails is a named problem, and the rest goes on. With no design, none of the design steps run.

- [ ] **Step 1: Write the failing tests** in `test/start-work.test.mjs`. The shared `ask` gains `design` (a file `2026-12-10-bills-list-design.md` in a temp folder outside the repo); `execWith`'s default table gains `'gh issue comment': ''`; `project({ level })` takes the level, default `managed`. New tests:
  - `a managed piece starts only with its approved design; a basics one may start without`: managed with no design throws `/starts with its approved design/`; basics with none plans, and its brief has `Your design is not written yet`.
  - `planWork refuses a design or mockup that is missing, not markdown, oddly named or named twice`: `x.txt`; a missing file; `bills list.md`, `it's.md`, ``a`b.md`` (each `/letters, digits/`); a mockup with no design; a mockup with the design's name. Each throws, and the board file is not made.
  - `startWork commits the design and its mockup on the new branch, on top of the main ref`: with `mockups: [screen-a.html]`, the worktree's `HEAD~1` is `origin/main`; `git show --name-only --format=%B HEAD` lists `docs/superpowers/specs/2026-12-10-bills-list-design.md` and `docs/superpowers/specs/screen-a.html`, and the message is `The approved design for Bills list.\n\nReports: #12`; the brief has ``Your approved design is `docs/superpowers/specs/2026-12-10-bills-list-design.md`, committed on this branch, with its mockup beside it (`screen-a.html`)``.
  - `startWork pushes the branch and links the design from the issue`: origin has `refs/heads/feat/12-bills-list` at the worktree's `HEAD`; `exec.calls` holds `gh issue comment 12 --repo o/n --body The approved design: https://github.com/o/n/blob/feat/12-bills-list/docs/superpowers/specs/2026-12-10-bills-list-design.md`.
  - `a draft in a checkout of the repo moves onto the branch; a tracked file or one outside the repo stays`: a draft at `<main checkout>/docs/superpowers/specs/2026-12-10-bills-list-design.md`, untracked, is gone after startWork; the same with a draft untracked in another worktree of the repo; a tracked design file and the outside one are still there.
  - `with origin and GitHub out of reach, the push and the link are named problems and the rest still happens`: `project({ remote: false })` and a `gh issue comment` that throws: problems name `fetch`, `push` and `#12`; the board entry and both `building` labels are there.
  - `--dry-run with a design makes, copies and moves nothing`: the CLI with `--design` pointing at an untracked draft in the main checkout exits 0; the draft is still there; no branch, no worktree, no board entry.
  - Existing tests updated: the worktree's start is `HEAD~1`, not `HEAD`; label call lists include the comment call; the CLI tests pass `--design`.
- [ ] **Step 2: Run them to see them fail:** `node --test test/start-work.test.mjs`. Expected: the new tests FAIL (unknown option, no commit, no `{{design}}`).
- [ ] **Step 3: Implement** in `start-work.mjs` as the rules say: the checks in `planWork` after the existing ones, the design steps in `startWork`, `--design` and `--mockup` in `parse` and `main`, `{{design}}` in the fill and the paragraph in `work-brief.md`; update the header comment and README's start-work line (`… branch, worktree, approved design, board entry, labels, brief`).
- [ ] **Step 4: Run them to see them pass:** `node --test test/start-work.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `start-work takes the approved design and its mockup, commits them on the new branch, links the design from the issue, and moves the draft out of the checkout.` with `Reports: #12`.

### Task 3: start-work cuts a piece from the piece it builds on (#12)

**Files:**
- Modify: `plugins/devkit/scripts/start-work.mjs`, `plugins/devkit/templates/work-brief.md` (`{{base}}`)
- Test: `test/start-work.test.mjs`

**Interfaces:**
- Consumes: Task 2's `planWork` options and `Plan`.
- Produces: `planWork(…, { …, from })` with `from?: string`, a branch name; `Plan.from: string | null`. The command line gains `--from <branch>`.

Rules:
- planWork refuses a `from` not made of letters, digits, `.`, `_`, `-` and `/`, or one that is the main branch; and one on the board whose `state` is not `handed-over`: `<from> is still building: a piece that builds on it waits until it is handed over`. A `from` not on the board (already tidied, or a release candidate) is allowed.
- The `from` branch is never a clash: its board row and its `overlap` entry (`origin/<from>` too) are skipped.
- startWork fetches `origin <from>` in place of the main branch and starts the worktree at `origin/<from>`; when that ref is not there after the fetch, it throws before making anything: `origin has no <from>: a piece is cut only from a pushed, handed-over branch`.
- `You answer {{issues}}.{{base}}` in the brief, `{{base}}` being `` Your piece builds on `<from>`: your branch starts from it, and when you hand over you rebase on `origin/<from>`, not `origin/main`.`` or empty.

- [ ] **Step 1: Write the failing tests:**
  - `a piece cut from a handed-over piece starts from its pushed branch, and that branch is no clash`: `feat/9-money` with a commit adding `src/bills/money.js`, pushed, on the board with paths `['src/bills']`, set `handed-over` (`setState`); planWork with `from: 'feat/9-money'` has no clashes; after startWork the worktree's `HEAD~1` is `origin/feat/9-money`; the brief has ``Your piece builds on `feat/9-money` `` and ``rebase on `origin/feat/9-money`, not `origin/main` ``.
  - `a piece waits for the piece it builds on to be handed over`: the same, left `building`: planWork throws `/still building/`.
  - `a piece is cut only from a branch origin has`: handed over on the board but never pushed: startWork throws `/origin has no feat\/9-money/`, and no worktree, branch or second board entry exists.
  - `a from that is no branch name, or is main, is refused`: `main`, `feat/9 money`, `x"y`.
  - In the existing `planWork names the branch…` test: the brief has no `builds on`.
- [ ] **Step 2: Run them to see them fail:** `node --test test/start-work.test.mjs`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** as the rules say.
- [ ] **Step 4: Run them to see them pass:** `node --test test/start-work.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `start-work can cut a piece from the handed-over branch of the piece it builds on, without calling that branch a clash.` with `Reports: #12`.

### Task 4: The brief gives the work session the chain (#12)

**Files:**
- Modify: `plugins/devkit/templates/work-brief.md`
- Test: `test/start-work.test.mjs` (the `the brief template …` test)

Step 2, "Build. Do not ask leave to start.", becomes the chain, as numbered steps after the claim:
1. the claim (as today);
2. before any code, the plan with `superpowers:writing-plans` under `docs/superpowers/plans/`, shown to Jason, waiting for his OK; its "which way to build?" is answered (inline, with `superpowers:executing-plans`); if the plan shows two pieces, one line to the release manager before building;
3. build test-first with `superpowers:test-driven-development`, task by task; no review per task, skip executing-plans' final whole-branch review (the review is at release); helper agents inside the session are fine; start no other session and make no other worktree;
4. commits (as today);
5. testing: each new test runs failing, then passing; otherwise only the tests for what you touch, once, before you hand over; the whole suite only if Jason asks, never the whole check; this overrides superpowers' whole-suite runs (using-git-worktrees' baseline, test-driven-development's before done, executing-plans' after a fix, finishing-a-development-branch's);
6. flaky (as today); 7. to-look (as today);
8. on his OK, hand over with `/devkit:hand-over`, never `superpowers:finishing-a-development-branch`; the note names the design and plan files.

- [ ] **Step 1: Write the failing test:** extend `the brief template is under 30 lines and never pushes main` with: it includes `{{design}}`, `{{base}}`, `superpowers:writing-plans`, `docs/superpowers/plans/`, `superpowers:executing-plans`, `superpowers:test-driven-development`, `using-git-worktrees`, `/devkit:hand-over`; it matches `/wait for his OK/`, `/inline/`, `/failing, then passing/`, `/no other worktree/`, `/start no other session/`, `/never `superpowers:finishing-a-development-branch``/, `/names the design and plan/`, `/really two pieces/`, `/one plain line/`; it does not match `/Do not ask leave to start/` or `/^\d+\. Build\./m`; in the text, `writing-plans` comes before `test-driven-development`, which comes before `/devkit:hand-over`.
- [ ] **Step 2: Run it to see it fail:** `node --test test/start-work.test.mjs`. Expected: that test FAILs.
- [ ] **Step 3: Rewrite the steps** in `work-brief.md` as above, under 30 lines.
- [ ] **Step 4: Run it to see it pass:** `node --test test/start-work.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `The work brief takes a session from its approved design to its plan, Jason's OK, test-first building and hand-over, the toolkit winning every clash with superpowers.` with `Reports: #12`.

### Task 5: The release session designs each piece first (#12)

**Files:**
- Modify: `plugins/devkit/skills/release-manager/SKILL.md`, `plugins/devkit/skills/ask/SKILL.md`
- Test: `test/skills.test.mjs` (the release-manager and ask tests)

release-manager, still under 70 lines and with the same six sections:
- Planning: read the board; one piece per area; design each with Jason before its session starts, the piece others build on first. New step 2, "Its design": `superpowers:brainstorming` with Jason, one question at a time; a question asking him to describe something in his own words is one plain line, every choice a `/devkit:ask` card; a small visual drawn in the chat, a big feature a clickable private page, never superpowers' browser-tab companion; the doc under `docs/superpowers/specs/` in the main checkout, not committed, naming any piece of this release it builds on, with the picked mockup's files beside it and the page's link in it; even a one-line fix or an update gets a short one; brainstorming ends early only when Jason says so in his own words, and the doc says so; wait for his approval. Step 3, set up as soon as it is approved: `start-work.mjs … --design <doc> [--mockup <files>]`, and `--from <branch>` for a piece that builds on another, which waits until that one is handed over; start-work commits the design on the branch, links it from the issue and takes the draft out of the main checkout.
- The paragraph after the steps adds: when a work session says its plan shows two pieces, split it: a second issue, its short design from what the plan says, set up and started as above.
- When everything is back: merge "a piece before any piece that builds on it"; the review pass is given each piece's design doc and reports what was not built as designed.

ask, still under 40 lines: a question asking Jason to describe something in his own words (what it is for, who uses it, what is wrong today) is one plain line with no options, not a card, and the Never line allows it; the mockup Jason picks is saved next to its design doc: the picked screens' files beside it and the page's link in it.

- [ ] **Step 1: Write the failing tests:** release-manager's `mustSay` gains `/superpowers:brainstorming/`, `/--design <doc>/`, `/--from <branch>/`, `/docs\/superpowers\/specs\//`, `/one plain line/`, `/\/devkit:ask/`, `/handed over/`, `/never superpowers' browser-tab companion/`, `/a piece before any piece that builds on it/`, `/what was not built as designed/`, `/two pieces/`; Planning's text has `brainstorming` before `start-work.mjs`. ask's `mustSay` gains `/one plain line with no options/`, `/describe/`, `/next to its design doc/`; the Never section matches `/no alternatives, except/`.
- [ ] **Step 2: Run them to see them fail:** `node --test test/skills.test.mjs`. Expected: the release-manager and ask tests FAIL.
- [ ] **Step 3: Write the skills** as above, inside the limits.
- [ ] **Step 4: Run them to see them pass:** `node --test test/skills.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `The release manager designs each piece with Jason before its session starts, sets it up with its approved design, and merges and reviews pieces against their designs.` with `Reports: #12`.

### Task 6: The work-session skills follow the chain (#12)

**Files:**
- Modify: `plugins/devkit/skills/start-feature/SKILL.md`, `plugins/devkit/skills/hand-over/SKILL.md`, `plugins/devkit/skills/improve-toolkit/SKILL.md`
- Test: `test/skills.test.mjs` (their tests)

- start-feature: "Started from a brief" ends: then follow the brief: read the design, write the plan and wait for Jason's OK before any code. Step 10 becomes the basics chain: `superpowers:brainstorming` for the design (a fix where everything is in the request is done straight away, as brainstorming says; it ends early only when Jason says so in his own words, and the doc says so), the approved design doc committed on the branch under `docs/superpowers/specs/`, the plan with `superpowers:writing-plans` under `docs/superpowers/plans/` and Jason's OK, building inline with `superpowers:executing-plans`, test-first with `superpowers:test-driven-development`, no per-task or branch review, only the tests for what it touched, and `/devkit:hand-over`, never `superpowers:finishing-a-development-branch`.
- hand-over: it replaces `superpowers:finishing-a-development-branch` (no merge menu, no pull request); the managed note names the design and plan files.
- improve-toolkit: step 4 is the chain inside this session (design with Jason by `superpowers:brainstorming`, the approved doc committed in the worktree under `docs/superpowers/specs/`, the plan under `docs/superpowers/plans/` and his OK, built test-first inline); step 5 runs only the tests for what it touched, once, and the whole `npm test` only if Jason asks: the toolkit's release manager runs the whole check once at release. It never says "basics project".

- [ ] **Step 1: Write the failing tests:** start-feature's `mustSay` gains `/superpowers:writing-plans/`, `/superpowers:executing-plans/`, `/superpowers:test-driven-development/`, `/docs\/superpowers\/specs\//`, `/docs\/superpowers\/plans\//`, `/never `superpowers:finishing-a-development-branch``/; "Started from a brief" matches `/read the design/` and `/Jason's OK before any code/`. hand-over's gains `/never `superpowers:finishing-a-development-branch``/ and `/names the design and plan files/`. improve-toolkit's `mustSay` loses `/npm test/` and gains `/superpowers:brainstorming/`, `/superpowers:writing-plans/`, `/test-first/`, `/only the tests for what you touched/`, `/`npm test` only if Jason asks/`; its order assertion uses `only the tests for what you touched` in place of `npm test`; it does not match `/Run `npm test` in the worktree/`.
- [ ] **Step 2: Run them to see them fail:** `node --test test/skills.test.mjs`. Expected: those three tests FAIL.
- [ ] **Step 3: Write the skills** as above, inside the limits.
- [ ] **Step 4: Run them to see them pass:** `node --test test/skills.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `start-feature, hand-over and improve-toolkit follow the chain: design, plan and Jason's OK, test-first building, only the touched tests, and the toolkit's hand-over.` with `Reports: #12`.

### Task 7: The standard and the CLAUDE.md section say it (#12)

**Files:**
- Modify: `plugins/devkit/STANDARD.md`, `plugins/devkit/templates/claude-md-section.md`
- Test: `test/skills.test.mjs` (the STANDARD.md tests and the CLAUDE.md section test)

STANDARD.md, at most 215 lines:
- A new section `## Designing and building`, after Sessions, of five rules, each with its why: (1) every piece has a design doc Jason approved before its work session starts, short for small work, designed in the release session with `superpowers:brainstorming` in a managed project and by the one session in a basics one, committed on the piece's branch under `docs/superpowers/specs/`, never on `main` ahead of the release; (2) a work session writes its plan with `superpowers:writing-plans` under `docs/superpowers/plans/` and writes no code until Jason approves it, asking nothing the design settled; (3) it builds inline with `superpowers:executing-plans`, test-first with `superpowers:test-driven-development`, with no review per task or per branch; (4) where superpowers clashes with the toolkit, the toolkit wins: no whole-suite runs, no second worktree, `/devkit:hand-over` in place of `superpowers:finishing-a-development-branch`; (5) a piece that builds on another waits until that one is handed over and is cut from its pushed branch, and at release the one it builds on merges first.
- Branches: "cut from `origin/main`" gains "or from the piece it builds on (see Designing and building)".
- Sessions: the message rule adds the one line when a plan shows two pieces; "never asks leave to start" becomes "never asks leave to start, only Jason's OK on its plan".
- Asking Jason: a question asking Jason to describe something in his own words is one plain line; the card is for every choice.
- Review: the one pass reads each piece's design and reports what was not built as designed (full ship step 3 and the Checking rule).
- The three `<= 200` assertions become `<= 215`.

CLAUDE.md section, under 25 lines, one rule: no code before Jason has approved a design and then a plan for it; then build test-first, a failing test before each change.

- [ ] **Step 1: Write the failing tests:** `STANDARD.md says each piece is designed, then planned, then built test-first, the toolkit winning every clash`: the section `Designing and building` exists, names `superpowers:brainstorming`, `docs/superpowers/specs/`, `superpowers:writing-plans`, `docs/superpowers/plans/`, `superpowers:executing-plans`, `superpowers:test-driven-development`, `superpowers:finishing-a-development-branch`, `/devkit:hand-over`, `handed over`; every rule line has its italic why on the next line; the Branches section matches `/or from the piece it builds on/`; Sessions matches `/only Jason's OK on its plan/` and `/two pieces/`; Asking Jason matches `/one plain line/`; Shipping's step 3 matches `/design/`. The CLAUDE.md test matches `/approved a design and then a plan/` and `/test-first/`. The limit assertions read 215.
- [ ] **Step 2: Run them to see them fail:** `node --test test/skills.test.mjs`. Expected: the new STANDARD test and the CLAUDE.md test FAIL.
- [ ] **Step 3: Write the rules** as above.
- [ ] **Step 4: Run them to see them pass:** `node --test test/skills.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `The standard says every piece is designed, planned and built test-first with superpowers, the toolkit winning every clash, and the CLAUDE.md section carries its core.` with `Reports: #12`.

### Before hand-over

- [ ] Run the touched tests once: `node --test test/audit.test.mjs test/start-work.test.mjs test/skills.test.mjs`. Expected: all pass. A test that passes only on a rerun is flaky and goes in the hand-over note.
- [ ] Label #12 and #13 `to-look`, show Jason, and on his OK hand over with `/devkit:hand-over`, the note naming the design and this plan.
