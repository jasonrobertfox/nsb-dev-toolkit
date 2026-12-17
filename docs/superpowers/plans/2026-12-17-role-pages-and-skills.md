# Role pages and skills (piece A of 0.10.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (inline). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The rules and skills for the Architect, builders and the Integrator, beside the old release manager way, and #27's asking rules moved out of the toolkit.

**Architecture:** Three new role pages (`ARCHITECT.md`, `BUILDER.md`, `INTEGRATOR.md`) and two new skills (`architect`, `integrator`); `STANDARD.md` serves both ways and gates on the `roles` setting; the old way's pages stay, headed as such. Rules are pinned by `test/skills.test.mjs` (sizes, commands named, words banned, one place per rule), never by phrase.

**Tech Stack:** Markdown pages and skills; Node's `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-17-architect-builders-integrator-design.md` (piece A).

## Global Constraints

- No role requires a model: no page or skill names Fable, Opus or Sonnet, or says what a session "runs on".
- A project changes only when it moves over: every new rule is scoped to `roles: "split"`; `RELEASE.md`, `WORK.md` and `/devkit:release-manager` keep working for any other project.
- Rules written once, in one place; a skill holds steps, not rules.
- Scripts are written against the design's contracts and never changed here: `names.mjs architect|builder|integrator`, `role.mjs take|architect|show|drop --agent`, `git-hook.mjs install|status|remove`, `work.mjs job <branch> start|end`, `start-work.mjs --intent --looks --architect --over-cap`, `develop.mjs` making `.claude/worktrees/integrate`, `ship.mjs`/`finish.mjs --as`, `refresh.mjs --move`, `templates/agents-md-section.md`.
- Public repo: no project names, personal paths or quotes from Jason. Examples use "ABC".
- Commits: one plain sentence, `Reports: #29` (and `#27` where it answers it), explicit paths staged.
- Each task runs only the test files it touches: `node --test test/skills.test.mjs` plus any named.

## Calls for the Architect's check

These are calls this plan makes where the design leaves room. Each changes what gets built, so I flag them here.

1. **`WORK.md` becomes a short difference page over `BUILDER.md`.** A work session and a builder do the same job. Keeping both pages whole would write every builder rule twice. So `WORK.md` keeps its file and its heading, plus only what differs for a project that has not moved: the design is approved before the session starts (no brainstorming), Jason gives the plan its OK (`to-look`), the release manager stands in for the Architect, and a different feature is asked of Jason before it is filed. The dev-server rule is the builder's own (fixed for both ways). When `WORK.md` goes, nothing is lost. The other way to do it: leave `WORK.md` whole, apart from its heading and the dev-server fix, and let the one-place test count the old pages apart.
2. **`RELEASE.md` stays whole** apart from its heading, its model lines and the asking row of its superpowers table. A difference page there would need too many exceptions (plan OK, the close question, sessions closed). The one-place test counts the old release manager's files (`RELEASE.md`, `skills/release-manager`) apart from the new pages. The one exception is the sweep rule, which moves to `INTEGRATOR.md` Closing. `RELEASE.md` and `/devkit:cleanup` then point to it.
3. **Contracts not landed yet.** The pages name `git-hook.mjs` and flags that pieces B to E add. `skills.test.mjs` gets a `COMING` list of those scripts and flags. A name on the list passes only while its script is missing or does not take the flag yet, and it is checked for real once it lands. The Integrator deletes the list after B to E are merged. My hand-over note says so.
4. **The `CLAUDE.md` section serves both ways with no new placeholder** (`lib/section.mjs` is not in my area). It gets one roles line ("where the settings say `roles: "split"` …"), shipping becomes "the session holding the release role", and the plan line becomes "its plan approved (by the Architect where the project has one, else by Jason)". A project that has not moved picks this up at its next refresh, and nothing it does changes.
5. **The dev-server rule lives in `BUILDER.md`**, as inventory row 34 says. It is not in `STANDARD.md`, although the Pages list mentions it there: only builders run dev servers. The old release manager's preview exception in `RELEASE.md` still reads true.
6. **In passing:** the roadmap skill's dated quote from Jason, and `improve-toolkit`'s personal paths, are taken out. They are in my area, and the repo is public. The toolkit is then "the `nsb-dev-toolkit` folder beside this project", as in the design's `AGENTS.md` wording.

### The Architect's answer: go, with these changes

1. In a `split` project `develop.mjs`, `finish.mjs` and `ship.mjs` all take `--as <id>` and refuse without it: the integrator skill passes it to all three; `COMING` gains `develop.mjs: ['as']`.
2. Moving over is `refresh.mjs --move --as <id> --cwd . --data <dir>`: it writes the settings and both sections, installs the hook, commits and pushes as the role holder. The architect skill wraps it in `role.mjs take` and `role.mjs drop`; no `git push` in a page. `COMING` gains `refresh.mjs: ['move','as','data']`.
3. `/devkit:cleanup` stays the old way's closing where a project has not moved: "closes with no question" is gated on `roles: "split"`.
4. `STANDARD.md`, at the guard: never `git push --no-verify`.
5. The hand-over skill: the note covers any Codex jobs the builder ran (`hand-over.mjs` prints them, piece D).
6. No page tells a session to read its own folder's settings file to learn which way it works: the start line says it (a moved project's `main` lags `develop`).
7. Call 5 accepted with at most a pointer in `STANDARD.md`.

### Second round: Jason's two decisions (2026-12-17), sent back by the Architect

Task 11. **The old way is not preserved.** `RELEASE.md` and `WORK.md` are deleted. `STANDARD.md` is one way, plus one line: a project the start line says has not moved works under its old release manager until that session is promoted. `/devkit:release-manager` becomes the promotion (`role.mjs take`, `refresh.mjs --move --as`, `role.mjs drop`, `names.mjs architect`, `role.mjs architect`) and keeps its trigger words. `BUILDER.md` gains one line: in a project that has not moved, its release manager is the Architect. The sweep and closing rules live only in `INTEGRATOR.md`. Every skill points at the new pages only: the basics paths in hand-over and start-feature are gone, and work not started from a brief goes to the Architect. Tests: the old pages do not exist; the promotion's commands; no old-way heading; the one-place test without the old pages counted apart; the roadmap test reads the Architect's and the Integrator's files; the builder's word cap is back to 3,150.

Task 12. **Roles collapse when there is nothing to coordinate.** `ARCHITECT.md` and the architect skill gain "When the roles collapse": with one piece at a time and nothing live to protect, the Architect builds the piece in its own worktree (`start-work.mjs`, the brief claimed with its own id) and integrates it (`role.mjs take`, `/devkit:integrator`, `role.mjs drop`). The rules stay; only the hand-offs go. The "never builds" line carries the exception, and `STANDARD.md`'s Roles points to it. Test: the section in both, the exception, and the take, integrator, drop order.

## Review Focus

- A session in a project that has not moved reads a new page and acts `split`. Every new rule in `STANDARD.md` must name its scope. Test: the old-way heading test (Task 2) and the `roles` gate test (Task 6).
- A rule file names a script or flag that never lands. That is the `COMING` list (Task 6), checked for real as each lands.
- A builder now reads more than before (`BUILDER.md` and a bigger `STANDARD.md`). Test: word budgets (Task 3).
- One rule ends up written in both the old and new pages. Test: one place per rule, counted within each way (Task 3).
- An asking rule comes back. Test: "one question at a time" appears only in the two section templates (Task 1).

---

### Task 1: #27, asking rules out of the toolkit

**Files:**
- Modify: `plugins/devkit/skills/ask/SKILL.md`, `plugins/devkit/STANDARD.md` (Asking Jason → one line under Sessions), `plugins/devkit/RELEASE.md` (superpowers row), `plugins/devkit/skills/start-feature/SKILL.md` (step 7), `plugins/devkit/templates/claude-md-section.md` (the deferring line), `README.md` (the ask line)
- Test: `test/skills.test.mjs`

- [x] **Step 1: Write the failing tests**
  - `test('"one question at a time" is only in the two section templates')`: for every rule file and `README.md`, except `templates/claude-md-section.md` and `templates/agents-md-section.md`, `assert.doesNotMatch(text, /one question at a time/i)`.
  - `test('how to ask Jason is his own instructions\' to say')`: `STANDARD.md` has no `^## Asking Jason`, and has one line matching `/own instructions[^\n]*\/devkit:ask/`. The ask skill's first body line matches `/own instructions/`. The section template matches `/own instructions[^\n]*win/` and `/one question at a time[^\n]*two to four lettered options/`.
  - `test('the ask skill has a fourth size, a page of decisions')`: `/\*\*Page of decisions\*\*/`, `/templates\/roadmap\.html/`, `/numbered/`, `/lettered/`, `/answered in one line/`.
  - Change the triggers: `ask` keeps `'AskUserQuestion', 'next-step box', 'screen', 'layout', 'where something sits', 'never ASCII art'`.
  - Rule D10 (`/two to four lettered alternatives/`) is no longer in the section, so the pattern becomes `/two to four, lettered/` (the ask card).
- [x] **Step 2:** `node --test test/skills.test.mjs`. Expect FAIL on all three new tests.
- [x] **Step 3: Rewrite.**
  - Ask skill: the first line says how to talk to Jason, and when and how many questions to ask, is his own instructions' to say; this skill is how the thing you ask with is made. The card stays. The sizes become Words, Visual, Big feature and **Page of decisions**: the roadmap template's styles and drawing kit, decisions numbered, options lettered and drawn, the pick marked, answered in one line. "Never" keeps only ASCII art, no recommendation without its reason, and two decisions drawn in one card. The description keeps its triggers and drops "one decision card".
  - `STANDARD.md`: one line under Sessions.
  - `RELEASE.md` brainstorming row: "kept; it ends at the approved design: …", without "one question at a time".
  - start-feature step 7: drop "one question at a time".
  - Section: the deferring line, written once: how to talk to Jason and ask him is his own instructions' to say, and they win; a session without them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no. Draw anything visual, never ASCII art.
  - README `skills/ask/` line: "how a question to Jason is made: a card, a mockup or a page of decisions".
- [x] **Step 4:** `node --test test/skills.test.mjs test/section.test.mjs test/audit.test.mjs test/new-project.test.mjs`. Expect PASS.
- [x] **Step 5:** Commit. "Asking Jason is his own instructions' to say: the ask skill keeps the how-to and gains a page of decisions, and the section defers." `Reports: #27`

### Task 2: The old way, headed, and no model named

**Files:** Modify: `plugins/devkit/RELEASE.md`, `plugins/devkit/skills/release-manager/SKILL.md`, `plugins/devkit/WORK.md` (heading only; the body changes in Task 3). Test: `test/skills.test.mjs`.

- [x] **Step 1: Failing tests.**
  - The banned words gain `/\bFable\b/`, `/\bOpus\b/`, `/\bSonnet\b/` and `/runs on /i`, in every rule file.
  - `test('the old way is headed as the way of a project that has not moved')`: the first paragraph after the `# ` heading of `RELEASE.md`, `WORK.md` and the release-manager skill matches `/roles/` and `/not moved/`, and names its new page or pages.
- [x] **Step 2:** Run. Expect FAIL (Fable, Opus; no heading).
- [x] **Step 3:** A heading line in each. Remove "It runs on Fable", "Work sessions run on Opus…", "Not on Fable? …", "the newest Opus model unless…" and "on Fable". Their place: "the session that starts another picks its model by the work", in `STANDARD.md` Roles (Task 6), which holds it once. The release-manager skill's "The toolkit itself ships as `/devkit:improve-toolkit` says" becomes `/devkit:integrator` in Task 7.
- [x] **Step 4:** Run `test/skills.test.mjs test/roadmap-skill.test.mjs`. Expect PASS.
- [x] **Step 5:** Commit. `Reports: #29`

### Task 3: `BUILDER.md`, with `WORK.md` its difference page

**Files:** Create: `plugins/devkit/BUILDER.md`. Modify: `plugins/devkit/WORK.md`. Test: `test/skills.test.mjs`.

**Interfaces:**
- Produces: the page `BUILDER.md` with `## From the brief to the hand-back`, `## While you build` and `## Superpowers in a builder`. Skills point to it by name.

- [x] **Step 1: Failing tests.**
  - `PAGES` gains `BUILDER.md`. Caps: `BUILDER.md` 60 lines, `WORK.md` 30.
  - The superpowers-table test covers `BUILDER.md` (and keeps `WORK.md`'s table, which holds only its differing rows).
  - One place per rule, counted within each way: old = `WORK.md`, `RELEASE.md`, `skills/release-manager`; new = everything else but the section. Each rule is in at most one file per way, and the files of one way may not repeat a rule the other way's pages already hold, unless the file is `RELEASE.md` or the release-manager skill (call 2).
  - D26 becomes "a builder starts its own dev servers" (`/starts? (its|your) own dev servers?/`), in exactly one file.
  - A new rule pattern, "a different feature filed without asking" (`/no milestone and no label/`).
  - Word budgets. A builder reads the brief, `STANDARD.md`, `BUILDER.md`, the section and hand-over: at most 3,150 words, the same cap as today. A work session in a project that has not moved reads those plus `WORK.md`: at most 3,500 words.
- [x] **Step 2:** Run. Expect FAIL (no `BUILDER.md`).
- [x] **Step 3: Write `BUILDER.md`.**
  - The flow: claim; read the brief's intent; design with Jason by `superpowers:brainstorming`, with no question about what the intent or the project settles; "prototype first" where it is a new screen; commit the design; the plan under `docs/superpowers/plans/` with lanes; one note to the Architect, "plan ready"; build on its "go".
  - `to-look` while Jason looks at a design, a prototype or a screen. The brief says whether the look comes before merge or on `develop`.
  - Build test-first; only the tests for what you touch. Codex jobs recorded with `work.mjs job <branch> start|end`. Hand back with `/devkit:hand-over`, with no "done" from Jason.
  - While you build: finish what you find (not a fence). A file outside your area: the Integrator settles the clash. A different feature: file it with no milestone and no label, without asking; never filed to avoid finishing. Unfinished work becomes a new issue before the hand-back.
  - Your plan-ready note and your hand-back note are your only messages; shared numbers come from the Architect.
  - Dev servers: your own, on `ports.mjs take`'s port, whenever you need one, stopped at hand-back. You stop only your own.
  - Never: start a session, merge, ship, or edit another project (dependency work is in `STANDARD.md`). Work in your worktree, never the main checkout.
  - Superpowers table: brainstorming is kept, and the builder runs it. writing-plans is kept, with no yes from Jason: the Architect checks the plan. Then executing-plans, TDD, debugging, verification and subagents as `WORK.md` has them now. requesting-code-review is not run. finishing-a-development-branch is never run.
- [x] **Step 4: Rewrite `WORK.md`** as "a work session in a project that has not moved follows `BUILDER.md`, with these differences". The design is approved before you start: brainstorming is not run, and you ask Jason only what it leaves open. The plan is shown to Jason with `to-look`, and you wait for his OK before any code. The release manager stands in for the Architect. A different feature is asked of Jason before it is filed. Its superpowers rows: brainstorming not run, writing-plans with Jason's OK.
- [x] **Step 5:** Run `test/skills.test.mjs test/start-work.test.mjs`. Expect PASS. `start-work` still points briefs at `WORK.md`, and D changes that for `split`.
- [x] **Step 6:** Commit. `Reports: #29`

### Task 4: `ARCHITECT.md`

**Files:** Create: `plugins/devkit/ARCHITECT.md`. Test: `test/skills.test.mjs`.

- [x] **Step 1: Failing tests.** `PAGES` gains it, capped at 70 lines; it has its superpowers table. `test('the architect page places issues, frames pieces, checks plans and never ships')` checks for: `/duplicates/`, `/severity/i`, `/reproduc/`, `/backlog/`, `/ownership/`, `/merge order/`, `/subagent/`, `/never merges/`, `/docs\/product-decisions\.md/`.
- [x] **Step 2:** Run. Expect FAIL.
- [x] **Step 3: Write it.**
  - The role: one per project, standing; titled by `names.mjs architect`, renamed when the release ships; recorded by `role.mjs architect`. It never merges, ships or builds a piece, and its knowledge lives in issues, the roadmap page and `docs/product-decisions.md`.
  - Placing an issue: read it and its comments as evidence; look for duplicates and shipped work first; weigh severity, real impact and a reproduction before scheduling. It goes into a release's milestone or the backlog. A piece's follow-up goes to its builder while that builder is open. Decisions are recorded on GitHub.
  - Planning: one piece per area. Parallel work is agreed first (ownership, dependencies, merge order, shared numbers) and written down. Shared packages, a release past three pieces and the milestone are done as part of planning, each a line on the design page with no yes. Only what crosses pieces is framed.
  - Starting builders: the cap and `--over-cap`, the intent, whether Jason looks before merge or on `develop`; the model is picked by the work.
  - Checking a plan and a hand-back with a subagent against the design: answer go, or what to change. Jason sees a plan only if it changes what he approved.
  - The Integrator is started when finished work waits.
  - Moving a project over: the design's paragraph, as a rule.
  - Closing: rename, and archive the Integrator.
  - Superpowers table: brainstorming not run (each builder runs it); writing-plans not run; the plan and hand-back checks run by subagent; requesting-code-review not run (the Integrator's one pass); systematic-debugging not run.
- [x] **Step 4:** Run. Expect PASS.
- [x] **Step 5:** Commit. `Reports: #29`

### Task 5: `INTEGRATOR.md`, and the sweep rule moved there

**Files:** Create: `plugins/devkit/INTEGRATOR.md`. Modify: `plugins/devkit/RELEASE.md` (Closing's sweep line becomes a pointer), `plugins/devkit/skills/cleanup/SKILL.md` (points to `INTEGRATOR.md`'s Closing, and the Integrator closes with no question). Test: `test/skills.test.mjs`, `test/cleanup-skill.test.mjs`.

- [x] **Step 1: Failing tests.**
  - `PAGES` gains it, capped at 70 lines, with its superpowers table.
  - `test('the integrator page')` checks for: `/diffstat/`, `/deletions/`, `/fast-forward/`, `/\.claude\/worktrees\/integrate/`, `/one review pass/i`, `/one line/`, `/patch[^\n]*tells him after/`, `/no question/`.
  - The one-place rule "what a sweep may remove" (`/never unmerged work/`) is in `INTEGRATOR.md` only, across both ways.
- [x] **Step 2:** Run. Expect FAIL.
- [x] **Step 3: Write it.**
  - The role: takes the release role (`role.mjs take … --agent`), titled by `names.mjs integrator`, short-lived; no feature work. It changes files only for a conflict, a broken check, a review finding, the toolkit's sections, or the changelog.
  - Merging: in `.claude/worktrees/integrate`; only work handed back and checked by the Architect; read the diffstat first and look at unexpected deletions; a hard conflict goes back to the builder; the whole check once per merge; push `develop`; the live folder only fast-forwards, and when it cannot, say why and leave it.
  - The release: freeze; one review pass against the designs; unfinished work split into issues before the ship; a minor release gets one line to Jason; a patch ships when green and tells him after; `ship.mjs --as`; the Actions page.
  - Closing, always, no question: the builders archived; the sweep, with its rule moved here from `RELEASE.md`; the dashboard and the roadmap; Keep; the role dropped.
  - Superpowers table: requesting-code-review is the one pass; receiving-code-review kept; systematic-debugging for a failed check at a merge; verification is the receipt; brainstorming not run.
- [x] **Step 4:** Run `test/skills.test.mjs test/cleanup-skill.test.mjs`. Expect PASS.
- [x] **Step 5:** Commit. `Reports: #29`

### Task 6: `STANDARD.md` for both ways

**Files:** Modify: `plugins/devkit/STANDARD.md`. Test: `test/skills.test.mjs`.

**Interfaces:**
- Produces: the `COMING` map in `skills.test.mjs`, `{ script: [flags] | null }`, where `null` means the script itself is coming. It is used by the existence and flag tests. Entries: `git-hook.mjs: null`, `start-work.mjs: ['intent','looks','architect','over-cap']`, `finish.mjs: ['as']`, `ship.mjs: ['as']`, `refresh.mjs: ['move','data']`. `git-hook.mjs` and `names.mjs` join the subcommand list once checked against the contract.

- [x] **Step 1: Failing tests.**
  - `test('the standard serves both ways')`: there is `^## Roles` and `^## What a project has`, and no `^## Levels and weight`. The page names `` `roles` ``, `"split"`, all five role pages, `DEVKIT_ROLE`, `git-hook.mjs`, `` `acronym` ``, `` `builders` ``, `` `liveFolder` `` and `/never a process question/i`. The opening paragraph names `AGENTS.md`.
  - The `COMING` map, with the existence and flag tests reading it.
  - One-place patterns: "stage explicit paths" (`/by (its|their) paths?/`) and "dependency work" (`/files an issue in that (repo|project)/`).
- [x] **Step 2:** Run. Expect FAIL.
- [x] **Step 3: Rewrite.**
  - Opening: every session, both ways. `roles: "split"` means the three role pages; anything else means `WORK.md` and `RELEASE.md`. The toolkit governs shared practice, and a project's rules are readable by any agent through the `CLAUDE.md` and `AGENTS.md` sections.
  - Branches: plus "never in the main checkout".
  - Issues: explicit paths staged; where a piece stands is read from the label, the board and git, never from memory. A milestone is a release (in `split` always), with no priority labels, and the roadmap orders the backlog.
  - Roles: the short table and the title forms; no status in a title; one level of sessions; the model is picked by the work. What Jason is asked: three kinds of thing; never a process question, which sessions decide and say so in a line. The guard for any agent: the hook, `DEVKIT_ROLE`, `--as`, and never setting it by hand.
  - Sessions: the start line, both ways. Only the role holder pushes (the Integrator, or the release manager). Report merges, blockers and deployments when they happen, with no polling. Remote Control. Refresh. Dependency work replaces the `/devkit:improve-toolkit` line. The asking pointer stays from Task 1.
  - What a project has: the toolkit sees what a project has and asks no level or weight question in `split`. The settings keys (`roles`, `acronym`, `builders`, `liveFolder`, and `level`/`shipping` for the old way). The commands. `audit.mjs`.
  - Checking and Cloud sessions: the `AGENTS.md` section added, so "the one copy allowed" becomes the two sections.
  - Cap: `STANDARD.md` goes from 70 to 80 lines if needed, and must still meet Task 3's word budgets.
- [x] **Step 4:** Run. Expect PASS.
- [x] **Step 5:** Commit. `Reports: #29`

### Task 7: The `architect` and `integrator` skills (with `superpowers:writing-skills`)

**Files:** Create: `plugins/devkit/skills/architect/SKILL.md`, `plugins/devkit/skills/integrator/SKILL.md`. Modify: `plugins/devkit/skills/release-manager/SKILL.md` (the toolkit ships as `/devkit:integrator` says), `plugins/devkit/skills/improve-toolkit/SKILL.md` (its "Shipping the toolkit" and "last good version" parts move to integrator). Test: `test/skills.test.mjs`.

- [x] **Step 1: Failing tests.**
  - `SKILLS` gains both, each capped at 60 lines.
  - Triggers. Architect: `'architect'`, `'start an architect'`, `'plan the work'`, `'move this project over'`, `` '`split`' ``. Integrator: `'integrator'`, `'merge the finished work'`, `'ship the release'`, `` '`split`' ``.
  - The release-manager description names `` `split` `` too, so it gives way in a moved project.
  - The flag test now covers these through `COMING`.
- [x] **Step 2:** Run. Expect FAIL.
- [x] **Step 3: Write them.** Steps only; each opens with "Your rules are `ARCHITECT.md` (or `INTEGRATOR.md`) and `STANDARD.md`".
  - Architect: Starting (`names.mjs architect`, `role.mjs architect <id> "<title>" --agent`, set the title, and in a project not yet `split`, Moving over with `refresh.mjs --move --cwd . --data`, the role taken and dropped around its commit). Placing an issue. Planning a release. Starting a builder (`start-work.mjs --intent <file> --looks <before-merge|on-develop> --architect <id> [--over-cap]`, then a session with the title and brief, its model picked by the work). Checking a plan or hand-back with a subagent: what to give it and what it answers. Starting the Integrator (`names.mjs integrator`, a session in the main checkout opening with `/devkit:integrator`). Closing. After a resume.
  - Integrator: Starting (`role.mjs take`, `develop.mjs`, `git-hook.mjs status`). Merging (`finish.mjs <branch> … --as <id>`, the diffstat first). The live folder. The release (review, the one line, `ship.mjs --as <id>`, `--branch` for a patch). Shipping the toolkit (moved). Putting the last good version back (moved). Closing (archive, `cleanup.mjs --apply`, `--apply --remote`, dashboard, roadmap, Keep, `role.mjs drop`, tell the Architect).
  - Pressure-check each with `superpowers:writing-skills`' read-through: a fresh subagent given only the skill, the page and a scenario says what it would do. Fix what it gets wrong.
- [x] **Step 4:** Run. Expect PASS.
- [x] **Step 5:** Commit. `Reports: #29`

### Task 8: The skills that change

**Files:** Modify the skills `start-feature`, `hand-over`, `improve-toolkit`, `refresh`, `adopt` and `roadmap` (the quote), and `cleanup` and `dashboard` only where a line names the old way alone. Test: `test/skills.test.mjs`, `test/roadmap-skill.test.mjs`.

- [x] **Step 1: Failing tests.**
  - hand-over: `/walkthrough/`, `/Review only/`, `/Decision needed/`, `/new issue/`, `/Codex[^\n]*comment/`, `/Architect/`.
  - improve-toolkit: no `start-work.mjs`; `/toolkit's Architect/`; `/files? an issue/`; no `C:\\|C:/`.
  - refresh: names all five role pages.
  - adopt: no `/row for `level`/`; matches `/"split"/`.
  - start-feature: `/BUILDER\.md/` and `/brainstorming/`; triggers kept.
  - roadmap: no `/"[^"]*" \(20\d\d-/` (a dated quote).
- [x] **Step 2:** Run. Expect FAIL.
- [x] **Step 3: Rewrite.**
  - start-feature: from a brief, claim, title, then `BUILDER.md` (or `WORK.md` where not `split`). A managed project not started from a brief: work starts at the Architect (or the release manager). Basics is kept for the old way.
  - hand-over: the walkthrough is screenshots or a short page, each part marked "Review only" or "Decision needed". Leftovers are filed first and linked. The note goes to the Architect (`role.mjs show`), or to the release manager, by your message tool, or as your final message where the Architect started this session. A Codex builder pushes and comments the note on its issue.
  - improve-toolkit: file an issue in the toolkit's repo (what, why, a link back), link it from your own issue, and message the toolkit's Architect if its chat is open. Never edit the toolkit.
  - refresh: the page for this session's role.
  - adopt: the settings with `roles: "split"` and the acronym, with no level or weight row. The sections and the hook. Its branch handed over, and this session then runs `/devkit:architect`, which starts the Integrator that ships it.
  - roadmap: drop the quote, keep the form.
- [x] **Step 4:** Run `test/skills.test.mjs test/roadmap-skill.test.mjs test/cleanup-skill.test.mjs test/dashboard-skill.test.mjs`. Expect PASS.
- [x] **Step 5:** Commit. `Reports: #29`

### Task 9: The `CLAUDE.md` section and the README

**Files:** Modify: `plugins/devkit/templates/claude-md-section.md`, `README.md`. Test: `test/skills.test.mjs`, `test/section.test.mjs`.

- [x] **Step 1: Failing tests.**
  - Section: matches `/roles: "split"/`, `/Architect/` and `/Integrator/`; no `/and then a plan for it/`; still 20 lines or fewer.
  - README: names `ARCHITECT.md`, `BUILDER.md`, `INTEGRATOR.md`, `skills/architect/`, `skills/integrator/`, `git-hook.mjs`, `agents-md-section.md` and `` `roles` ``. `PAGES` and `SKILLS` already drive the layout test.
- [x] **Step 2:** Run. Expect FAIL.
- [x] **Step 3: Write.** The section as call 4. The README bullets say the three roles and the `roles` setting, and that the old way stays until every project moves; its layout lists the new pages, skills, `git-hook.mjs`, `templates/agents-md-section.md` and `.codex-plugin`.
- [x] **Step 4:** Run `test/skills.test.mjs test/section.test.mjs test/audit.test.mjs test/new-project.test.mjs`. Expect PASS.
- [x] **Step 5:** Commit. `Reports: #29`

### Task 10: The inventory checked, and the suite once

- [x] **Step 1:** Walk the inventory below. For each row, grep its home for the rule and tick it here.
- [x] **Step 2:** Run `npm test` once. Failures in other pieces' contracts are expected only where `COMING` does not cover them; list any in the hand-over note.
- [x] **Step 3:** Commit the ticked plan. Hand over with `/devkit:hand-over`.

## Inventory, checked off (rule → home → task)

| # | Home | Task | ✓ |
|---|---|---|---|
| 1 | `STANDARD.md` opening; `AGENTS.md` section (E) | 6 | ✓ |
| 2 | `STANDARD.md` Roles | 6 | ✓ |
| 3 | `ARCHITECT.md` | 4 | ✓ |
| 4 | `BUILDER.md`; `INTEGRATOR.md` closing | 3, 5 | ✓ |
| 5 | `INTEGRATOR.md` | 5 | ✓ |
| 7 | `ARCHITECT.md` placing; `BUILDER.md` step 1 | 4, 3 | ✓ |
| 8 | `ARCHITECT.md` | 4 | ✓ |
| 9 | `STANDARD.md` Sessions | 6 | ✓ |
| 10 | `STANDARD.md` Issues | 6 | ✓ |
| 11 | `STANDARD.md` Issues | 6 | ✓ |
| 12 | `STANDARD.md` Issues; `ARCHITECT.md` | 6, 4 | ✓ |
| 14 | `ARCHITECT.md` placing | 4 | ✓ |
| 15 | `ARCHITECT.md` | 4 | ✓ |
| 16 | `STANDARD.md` Sessions; hand-over (Codex comment) | 6, 8 | ✓ |
| 17 | the deferring line in the section | 1 | ✓ |
| 18 | `/devkit:ask` | 1 | ✓ |
| 19 | `/devkit:ask` page size | 1 | ✓ |
| 20 | `/devkit:ask`; `BUILDER.md` prototype first | 1, 3 | ✓ |
| 21 | `/devkit:ask` page size | 1 | ✓ |
| 22 | `/devkit:roadmap` | 8 | ✓ |
| 23 | `BUILDER.md` | 3 | ✓ |
| 24 | `BUILDER.md` | 3 | ✓ |
| 25 | `BUILDER.md` superpowers table | 3 | ✓ |
| 26 | `BUILDER.md` While you build | 3 | ✓ |
| 27 | `STANDARD.md` Branches | 6 | ✓ |
| 28 | `STANDARD.md` Branches; `BUILDER.md` | 6, 3 | ✓ |
| 29 | scripts push only as the role holder (`STANDARD.md` guard) | 6 | ✓ |
| 30 | `STANDARD.md` Issues and commits | 6 | ✓ |
| 34 | `BUILDER.md` (`WORK.md` is gone) | 3, 11 | ✓ |
| 37 | `/devkit:hand-over` | 8 | ✓ |
| 38 | `/devkit:hand-over` | 8 | ✓ |
| 39 | `/devkit:hand-over`; `BUILDER.md` | 8, 3 | ✓ |
| 40 | `INTEGRATOR.md` | 5 | ✓ |
| 41 | `STANDARD.md` Checking | 6 | ✓ |
| 42 | `INTEGRATOR.md` | 5 | ✓ |
| 43 | `BUILDER.md`; hand-over; `INTEGRATOR.md` | 3, 8, 5 | ✓ |
| 44 | `INTEGRATOR.md` | 5 | ✓ |
| 45 | `STANDARD.md` Branches | 6 | ✓ |
| 48 | `INTEGRATOR.md` closing | 5 | ✓ |
| 49 | `STANDARD.md` Sessions; dependency work | 6 | ✓ |

Checked 2026-12-17: every row found in its home with a grep per row (50 checks); row 1's `AGENTS.md` section is piece E's template.
