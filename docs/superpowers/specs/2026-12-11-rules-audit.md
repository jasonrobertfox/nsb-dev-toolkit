# Rules audit: devkit (as it stands for 0.8.0) and superpowers 7.0.2, read as one package

Read-only audit, 2026-12-11. Nothing was run but `wc`, `grep`, `awk` and one counting script on stdin. No test, no network, no git change.

## How to read the references

Every finding gives `KEY:line`. The keys:

| Key | File |
|---|---|
| STD | `C:/Software Development/nsb-dev-toolkit/.claude/worktrees/develop/plugins/devkit/STANDARD.md` |
| RM, HO, SF, ASK, ADOPT, CLEAN, DASH, IMP, REF | `…/plugins/devkit/skills/<release-manager, hand-over, start-feature, ask, adopt, cleanup, dashboard, improve-toolkit, refresh>/SKILL.md` |
| BRIEF | `…/plugins/devkit/templates/work-brief.md` |
| SEC | `…/plugins/devkit/templates/claude-md-section.md` |
| HOOK | `…/plugins/devkit/hooks/session-start.mjs` |
| GLOBAL | `C:/Users/Jason Fox/.claude/CLAUDE.md` |
| TEST | `C:/Software Development/nsb-dev-toolkit/.claude/worktrees/develop/test/skills.test.mjs` |
| BS, WP, EP, TDD, US, UGW, FIN, VBC, SDD, RCR, RECV, SD, DPA, WS, DIAG | `C:/Users/Jason Fox/AppData/Local/Claude-Data/claude_pzs8sxrjxfjjc/rpm/11c578fc/9c929d08/plugin_01JETPTMWTgidsotmEhVkQTG/skills/<brainstorming, writing-plans, executing-plans, test-driven-development, using-superpowers, using-git-worktrees, finishing-a-development-branch, verification-before-completion, subagent-driven-development, requesting-code-review, receiving-code-review, systematic-debugging, dispatching-parallel-agents, writing-skills, diagnosing-superpowers>/SKILL.md` |

Scripts are named by path under `…/plugins/devkit/` (for example `scripts/start-work.mjs:55`).

## What I could not check

- **Behaviour.** No session was run. "Would fire" and "a session could read it as" are from the trigger text, not from watching a session.
- **The live toolkit (0.7.1)** in the main checkout was not audited, only the develop checkout. One difference shows in this session's own skill list: the live `refresh` description still says it "brings a project that is behind up as its own patch".
- **Superpowers' supporting files** were not read whole: `visual-companion.md`, `code-reviewer.md`, `writing-good-tests.md`, the `subagent-driven-development/references/*` files, the diagnosing prompts and the `task-start`/`task-done` scripts. I read every `SKILL.md`, `builder-check-prompt.md`, `references/claude-code-tools.md`, the top of `sdd-workspace`, and the plugin's hook files.
- **`~/.claude/hooks/pull-latest.mjs`** (named at GLOBAL:7) was not read.
- **Devkit scripts** were read in part: `labels.mjs` whole, `start-work.mjs` lines 181 to 482, `lib/names.mjs` whole, `guard.mjs` lines 1 to 125, and the others by header comment and grep. Section 6 rests on those.
- **No project but the toolkit itself** was opened, so I cannot say whether any project sets `devServer.oneAtATime`, `counters` or `commands.patch`, still has a `release/vX.Y.0` branch, or still has a `release-manager-session.md` note.
- **GitHub** (labels and issues as they are) was not looked at.
- **Pinned wording** is counted for `skills.test.mjs` only. Other test files pin wording too (see 1.4); I counted those by grep, not by reading.

---

## 1. SIZE

### 1.1 (a) A work session in a managed project

| File | Lines | Words |
|---|---:|---:|
| BRIEF (work-brief.md) | 20 | 619 |
| STD (STANDARD.md) | 227 | 4,582 |
| SEC (CLAUDE.md section) | 17 | 303 |
| GLOBAL (global CLAUDE.md) | 17 | 403 |
| US (using-superpowers) | 65 | 487 |
| WP (writing-plans) | 204 | 1,630 |
| EP (executing-plans) | 323 | 2,936 |
| TDD (test-driven-development) | 330 | 1,464 |
| HO (hand-over) | 30 | 799 |
| **Total** | **1,233** | **13,223** |

80,945 characters. Devkit wrote 6,303 of the words (48%), superpowers 6,517 (49%), the global file 403 (3%).

The same session is also sent to, or will very likely load, these (not in the total above):

| File | Lines | Words | Why |
|---|---:|---:|---|
| SF (start-feature) | 48 | 1,162 | its description says "and when a session starts from a work brief" (SF:3) |
| ASK | 34 | 672 | BRIEF:7 "a choice is a `/devkit:ask` decision card" |
| VBC | 120 | 556 | EP:221 "**REQUIRED SUB-SKILL:** superpowers:verification-before-completion governs the claim" |
| UGW | 167 | 1,064 | EP:110-111 "use superpowers:using-git-worktrees to create one or verify the existing one" |
| SD (systematic-debugging) | 283 | 1,444 | EP:197 "**The code is wrong.** Use superpowers:systematic-debugging" |
| writing-good-tests.md | 198 | 1,282 | TDD:216 "When writing or changing any test, read [writing-good-tests.md]" |
| **Extra** | **850** | **6,180** | |

With those, a work session reads about 2,083 lines and 19,400 words before its own design and plan.

### 1.2 (b) The release manager

| File | Lines | Words |
|---|---:|---:|
| RM (release-manager) | 68 | 2,555 |
| STD | 227 | 4,582 |
| ASK | 34 | 672 |
| BS (brainstorming) | 316 | 2,658 |
| CLEAN | 29 | 354 |
| DASH | 23 | 291 |
| GLOBAL | 17 | 403 |
| US (using-superpowers) | 65 | 487 |
| **Total** | **779** | **12,002** |

71,178 characters. Devkit wrote 8,454 of the words (70%), superpowers 3,145 (26%), the global file 403 (3%). Not in the total: the project's own SEC (17 lines, 303 words), which the release manager also has in `CLAUDE.md`; `builder-check-prompt.md` (23 lines, 143 words) when a design is "a project"; and IMP (40 lines, 903 words) for the toolkit's own release manager.

### 1.3 What the counts hide

- **STANDARD.md is one page for two readers.** By section: Sessions 749 words, The release manager 833, Shipping 503, Checking 437, The two levels 302, Issues 287, Designing 278, Branches 205, Dev servers 200, Patches 182, Cleanup 167, Asking 131, Versions 121, Cloud 76. The sections a work session never acts on (Versions, Patches, The two levels, The release manager, Shipping, Cleanup, Cloud sessions) are 2,184 words, 48% of the file.
- **The italic whys** are 81 lines and 1,050 words, 23% of STD.
- **"Each rule is one sentence"** (STD:3) is kept by packing. STD has 81 bulleted rules and 13 numbered steps in 227 lines, under a test cap of 230 (TEST:89 "STANDARD.md is over 230 lines"). The longest single rules: STD:150 is 94 words, STD:217 is 89, STD:202 is 88, STD:79 is 86, STD:142 is 78, STD:160 is 77. RM:18 (one numbered step) is 232 words.
- **Always in context, without being read:** every session carries the nine devkit skill descriptions (544 words) and the fifteen superpowers descriptions (369 words) in its skill list.
- **Injected at session start:**
  - Superpowers: `hooks/hooks.json:5` matcher `"startup|clear|compact"` runs `hooks/session-start`, which injects the whole of US (65 lines, 487 words) wrapped as `<EXTREMELY_IMPORTANT>\nYou have superpowers.` (`hooks/session-start:49`). So it is re-injected after every `/clear` and every compaction.
  - Devkit: HOOK prints two to five lines: level and shipping, who the release manager is, `Open release:`, `In flight:`, `Session id:` (HOOK:78-99).
  - Global: GLOBAL:7 names a third hook, `pull-latest.mjs` (not read).

### 1.4 Pinned wording in `skills.test.mjs` (one more copy of each rule)

Counted from line 77 on (the first test only tests the helper):

| Kind | Count |
|---|---:|
| `assert.match(` on a rule file | 210 (212 lines, less TEST:677 and TEST:695, which read other files) |
| `assert.doesNotMatch(` | 43 |
| `mustSay` regexes (7 skills) | 108 |
| `mustNotSay` regexes (7 skills) | 52 |
| words in `for (const word of […])` lists checked with `includes` | 94 on rule files (111 less 13 README words; 4 of them are a `doesNotMatch` loop) |
| phrases pinned in order (`indexOf` lists) | 83 in 13 lists |
| single `assert.ok(x.includes(…))` | about 11 |
| **Phrases a rule file must or must not contain** | **about 600** (about 505 must, about 95 must not) |
| line-count caps | 13 (STD ≤ 230 five times; RM < 70; HO, SF, ADOPT, IMP < 60; ASK < 40; REF < 30; SEC < 25) |

Other test files pin wording as well, not counted in detail: `start-work.test.mjs` has 29 assertions that mention the brief, `section.test.mjs` 16, `cleanup-skill.test.mjs` and `dashboard-skill.test.mjs` 13 together, `session-start.test.mjs` 96 match lines on the start line.

Four places where the pins themselves work against the rules:

- TEST:216 pins the garbled phrase of STD:69: `assert.match(message, /file outside its area it touches/)`.
- TEST:183 pins the dead step: `/Keep sweep \(a later step, not built yet\)/`.
- TEST:164 requires STD to say `/on `develop` after each merge, before `develop` is pushed/` while TEST:314 forbids RM to say `/after each merge/`. Same rule, opposite pins.
- TEST:106 forbids `release/vX.Y.0` in STD ("develop is the candidate: no release branch") while TEST:729 requires `--from release/vX.Y.0` in RM.

---

## 2. DUPLICATES

57 duplicated rules found. **47 have three or more copies.** Sorted by copies. "Copies" are separate statements; where one file says it several times each counts.

### Three or more copies

**D1. Only the shipping session pushes `main`/`develop`/`production`, merges a pull request or ships. 12 copies, 7 files.** Agree in meaning; the branch list differs (SF:43 and HO:23 name only `main`; STD:65 `main` or `develop`; BRIEF:20 and STD:136 all three). Enforced by `hooks/guard.mjs`.
- STD:35 "a feature session never does"
- STD:65 "a work session never pushes `main` or `develop` and never ships"
- STD:121 "the one session ships its own work on Jason's yes"
- STD:123 "a release manager session does all the shipping"
- STD:136 "only the release manager pushes the live and integration branches"
- BRIEF:20 "You never push `main`, the develop branch or the production branch"
- SEC:7 "must never push {{live}}, merge a pull request, or run the project's ship commands"
- SF:43 "In a managed project, never push `main`: push only your own branch"
- HO:13 "never on `main`, `develop` or `production`"
- HO:23 "never push `main`, merge, or run the ship command yourself"
- IMP:25 "This session never merges into or pushes the toolkit's `main`, and never tags"
- HOOK:90 "This session never pushes ${pushes}; hand work over with /devkit:hand-over."

**D2. Who runs the whole check, and when. 14 copies, 7 files. Differ** (see C3, C4, C6, C7, C8).
- STD:11 "pushes `develop` only once the whole check has passed on it"
- STD:77 "several waiting notes together in one check"
- STD:150 "merges the piece into `develop`, runs the whole check, fixes what breaks"
- STD:174 "Run the whole check once with `check.mjs`"
- STD:187 "The whole check, once, on `develop` after the last merge and fix"
- STD:200 "the one session of a basics project runs it once when it ships"
- STD:202 "in a managed project on `develop` after each merge, before `develop` is pushed; and always once, on the candidate"
- RM:35 "Run the whole check there, with nothing uncommitted"
- RM:43 "Run the whole check on `develop` with `check.mjs` as above, free when its receipt stands"
- HO:27 "Then run the whole check once on the branch"
- BRIEF:15 "never the whole check: that is the release manager's, once, on the release"
- SEC:11 "is run once by whoever ships, on the code that will ship"
- ADOPT:16 "the release manager runs the whole check once on the candidate"
- IMP:18 "the toolkit's release manager runs the whole check once, at release"

**D3. A work session runs only the tests for what it touched, once. 10 copies, 7 files.** Agree in meaning but for Jason's exception (C4) and what "once" means (C5).
- STD:79 "runs only the tests for what it touched, once"
- STD:103 "no whole-suite run"
- STD:200 "A work session runs only the tests for what it touched, once, and never the whole check unless Jason asks"
- BRIEF:15 "run only the tests for what you touch, once, before you hand over"
- SEC:11 "run only the tests for what you touched, once"
- HO:3 "runs only the tests for what it touched"
- HO:11 "Run only the tests for what you touched, once, and see that they cover it well"
- SF:39 "only the tests for what you touched"
- IMP:18 "Run only the tests for what you touched, once; they must be green"
- ADOPT:16 "a work session runs only the tests for what it touched, once"

**D4. A clash over shared files is the release manager's to resolve at merge. 9 copies, 4 files.** Agree in meaning.
- STD:69 "the release manager resolves any clash at merge"
- STD:73 "the release manager resolving any clash at merge"
- STD:81 "a conflict at merge is the release manager's to resolve"
- STD:185 "the release manager resolving any conflict"
- BRIEF:9 "the release manager resolves any clash when it merges"
- SF:37 "whoever ships resolves a clash when it merges"
- SF:47 "the release manager resolves any clash when it merges"
- RM:26 "you resolve that when you merge"
- RM:34 "where pieces share files, you resolve the clash when you merge"

**D5. Get current by fast-forward only; never stash, reset or force; leave changes you did not make. 9 copies, 6 files.** Agree in meaning.
- GLOBAL:8 "`git merge --ff-only` on a branch that only lags its upstream"
- GLOBAL:9 "no stash, reset, checkout of files, forced merge or deletion of changes you did not make"
- STD:144 "by fast-forward only, never by stash, reset or force"
- RM:13 "never stash, reset or force"
- RM:34 "(never stash, reset or force)"
- RM:51 "if it cannot fast-forward, stop and tell Jason: never force"
- SF:9 "Leave alone any uncommitted changes you did not make"
- ADOPT:14 "leave alone changes you did not make"
- IMP:10 "Leave alone changes you did not make"

**D6. Write the plan with writing-plans, wait for Jason's OK, no code before. 7 copies, 5 files.** Agree in meaning.
- STD:81 "only Jason's OK on its plan"
- STD:99 "writes no code until Jason approves it"
- BRIEF:12 "then show it to Jason and wait for his OK"
- SF:17 "write the plan and wait for Jason's OK before any code"
- SF:39 "Write the plan with `superpowers:writing-plans` under `docs/superpowers/plans/` and wait for Jason's OK"
- IMP:17 "write the plan with `superpowers:writing-plans` under `docs/superpowers/plans/` and wait for his OK"
- SEC:10 "Write no code before Jason has approved a design and then a plan for it"

**D7. The hand-over note is the only message; tell no other session anything. 7 copies, 6 files.** BRIEF:9 and SF:47 word for word; the rest agree in meaning.
- STD:69 "A work session's hand-over note is its only message to any session"
- BRIEF:9 "Send no message to any session but your hand-over note."
- SF:47 "Send no message to any session but your hand-over note"
- HO:23 "Send no other message to any session"
- RM:60 "Tell no other session anything."
- CLEAN:8 "tells no other session anything"
- DASH:23 "tells no other session anything"

**D8. A commit is one plain sentence ending `Reports: #n`; no closing words. 7 copies, 5 files. Differ slightly:** STD:50 and SEC:8 say "a commit that fixes an issue", BRIEF:14 and HO:12 say every commit; the ban on closing words is missing from BRIEF.
- STD:50 "A commit message is one plain sentence saying what changed, and a commit that fixes an issue ends with its own line `Reports: #n`."
- STD:52 "never uses GitHub's closing words"
- BRIEF:14 "Every commit is one plain sentence saying what changed and ends with its own line `Reports: #n`"
- SEC:8 "A commit message is one plain sentence saying what changed"
- SEC:9 "Never write GitHub's closing words"
- HO:12 "every commit ends with its own line `Reports: #<n>`"
- IMP:17 "Commits are one plain sentence ending with its own line `Reports: #<n>`"

**D9. Something visual is drawn side by side; a big feature gets a clickable page; never ASCII art. 7 copies, 5 files.** Agree in meaning; SEC has no big-feature clause.
- GLOBAL:17 "draw the alternatives side by side before building, without being asked"
- STD:112 "A visual question is drawn, its alternatives side by side, in the chat or on a private page"
- ASK:23 "the card drawn in the chat with the inline visual tool (`show_widget`), the alternatives side by side"
- ASK:24 "a clickable page published as a private artifact"
- ASK:30 "Never ASCII art or a text drawing of anything visual"
- SEC:13 "Draw anything visual (a screen, a layout, where something sits) with its alternatives side by side"
- RM:25 "a small visual is drawn in the chat and a big feature is a clickable private page"

**D10. The decision card. 6 copies, 6 files.** GLOBAL:17, STD:110 and SEC:13 near word for word. **Differ:** only ASK:8 has the plain go-ahead exception (C19).
- GLOBAL:17 "the question, the problem, two to four lettered alternatives, your recommendation with its evidence, and a button for each"
- STD:110 "the question, the problem, two to four lettered alternatives, the recommendation with its evidence, and a button for each"
- SEC:13 "the question, the problem, two to four lettered alternatives, your recommendation with its evidence, and a choice for each"
- ASK:8 "comes as one decision card, in every session and every project"
- BRIEF:7 "a choice is a `/devkit:ask` decision card"
- RM:25 "every choice is a `/devkit:ask` card"

**D11. Hand over by yourself, no "done" from Jason; never finishing-a-development-branch. 6 copies, 4 files.** Agree; IMP:25 differs (C21).
- STD:79 "hands over by itself with `/devkit:hand-over`, with no \"done\" from Jason"
- STD:103 "`/devkit:hand-over` in place of `superpowers:finishing-a-development-branch`"
- BRIEF:18 "hand over by yourself with the `hand-over` skill (`/devkit:hand-over`), with no \"done\" from Jason"
- SF:39 "hand over by yourself with `/devkit:hand-over`, never `superpowers:finishing-a-development-branch`"
- HO:3 "Use when every task in a work session's plan is done and its tests pass"
- HO:8 "Start by yourself when every task in your plan is done and the tests for what you touched pass, with no \"done\" from Jason"

**D12. Design it with Jason by brainstorming; the doc goes under `docs/superpowers/specs/`. 5 copies, 5 files.** Agree in meaning.
- STD:97 "the release manager designs it with him by `superpowers:brainstorming` in the release session"
- RM:25 "run `superpowers:brainstorming` with Jason, one question at a time"
- SF:39 "design it with Jason by `superpowers:brainstorming`"
- IMP:17 "Design it with Jason by `superpowers:brainstorming` and commit the approved design doc in the worktree under `docs/superpowers/specs/`"
- `scripts/start-work.mjs:76` (printed into the brief) "write it with Jason by `superpowers:brainstorming`, and commit it under `docs/superpowers/specs/` once he approves it"

**D13. One question at a time. 5 copies, 5 files.** Agree; GLOBAL:13 and ASK:8 share "the one whose answer changes the most".
- GLOBAL:13 "ask one question, wait for the answer, then ask the next"
- STD:110 "one decision card, one at a time"
- ASK:8 "One question at a time: the one whose answer changes the most goes first"
- SEC:13 "Ask Jason one question at a time, as a decision card"
- RM:25 "one question at a time"

**D14. A question asking Jason to describe something is one plain line with no options. 5 copies, 4 files.** Agree. Missing from GLOBAL:17 and SEC:13.
- STD:110 "a question asking him to describe something in his own words is one plain line, with no options"
- ASK:8 "is one plain line with no options, not a card"
- ASK:31 "a question with no alternatives, except one asking Jason to describe something"
- BRIEF:7 "a question asking him to describe something is one plain line"
- RM:25 "A question asking him to describe something in his own words is one plain line with no options"

**D15. A flaky test. 5 copies, 5 files. Differ** on what a work session does (C24). STD:204 and RM:35 near word for word.
- STD:204 "A flaky test is fixed, or skipped with an issue filed for it and named in the skip: never rerun until green, and never `--again` to get a pass."
- RM:35 "A flaky test is fixed, or skipped with an issue named in the skip: never rerun until green, and never `--again` to get a pass."
- BRIEF:16 "say so in your hand-over note, and do not rerun until it is green"
- HO:11 "A test that passes only on a rerun is flaky: tell Jason; never rerun it until it is green."
- ADOPT:16 "a flaky test is fixed or skipped with an issue, never rerun until green"

**D16. Finish what you find; the area is no fence; an issue only for what Jason sets aside. 5 copies, 5 files.** STD:67, BRIEF:9 and SF:46 near word for word.
- STD:67 "fixed there even outside its area, which is where it starts, not a fence"
- BRIEF:9 "fix it here, even if it's outside your area. Your area is where you start, not a fence."
- SF:46 "fixed here even outside your area, which is where you start, not a fence"
- RM:29 "Never ask a session to file an issue instead of finishing."
- HO:22 "\"Outside my area\" is not a reason."

**D17. Claim the board entry before the first edit. 5 copies, 5 files.** Agree. A session started from a brief is given the same command twice (BRIEF:11 and SF:15).
- STD:75 "A session claims its area on the board at start"
- BRIEF:11 "Before your first edit, put your session id on the board"
- SF:13 "Put your session id on that entry and set the title the brief names"
- IMP:12 "Before the first edit, put the branch on the toolkit's board with this session's id"
- ADOPT:31 "Then put the board entry"

**D18. Find where the checkout stands: `git fetch`, `git status`. 5 copies, 5 files.** Agree.
- GLOBAL:7 "run `git fetch` and `git status` yourself"
- RM:13 "Start from the latest code: `git fetch` and `git status -sb`"
- SF:9 "Find where the checkout stands: read the session-start line"
- ADOPT:14 "Find where the checkout stands: `git fetch`, `git status -sb`"
- IMP:10 "Find where the toolkit stands"

**D19. Review is one pass: the serious is fixed, the rest are follow-up issues. 5 copies, 3 files.** Agree.
- STD:101 "the release's one review pass reads each piece's design"
- STD:186 "fix what is serious on `develop` and file the rest as follow-up issues"
- STD:206 "Review is one pass: what is serious is fixed on the candidate, and everything else becomes follow-up issues, not more rounds."
- RM:42 "Fix what is serious on `develop`, each fix checked as above; file the rest as follow-up issues"
- ADOPT:16 "review is one pass, the rest follow-up issues"

**D20. What a sweep may remove. 5 copies, 3 files.** Agree. Enforced by `scripts/cleanup.mjs`.
- STD:217 "never `develop` or its checkout, with a dry run first"
- STD:219 "never an unmerged branch, and never with force"
- CLEAN:3 "removes the worktrees and branches whose work is already on main or on `origin/develop`, after a dry run and his yes"
- CLEAN:8 "It never uses a forced removal, never touches a branch that is not merged"
- RM:36 "A worktree it keeps (uncommitted or other ignored files) you name to Jason in one line."

**D21. The `CLAUDE.md` section comes up with the next release through `refresh.mjs`. 5 copies, 5 files.** RM:18 and HO:27 share about 40 words word for word ("where it names lines the template lacks, move the project's own to just below `<!-- devkit:end -->` and add `--drop` to let the rest go").
- STD:146 "it brings up on `develop` with `scripts/refresh.mjs`, one plain commit that rides with the release"
- RM:18 "It rides with this release, under its whole check: no issue, patch or yes of its own."
- HO:27 "First bring the toolkit's `CLAUDE.md` section up on the branch"
- REF:14 "its `CLAUDE.md` section comes up with its next release"
- IMP:35 "each one's `CLAUDE.md` section comes up with its next release"

**D22. Rebase on the base the brief names. 5 copies, 5 files. Differ:** SEC:11 has no patch or built-on exception (C25).
- STD:79 "rebases on the base its brief names (`origin/develop` in a managed project, `origin/main` in a basics one or for a patch, or the piece it was cut from)"
- HO:10 "rebase on the base your brief names: `git rebase origin/develop` in a managed project"
- SEC:11 "Before pushing, rebase on `origin/{{base}}`"
- SF:28 "`git rebase origin/develop` where the project names `develop`, else `git rebase origin/main`"
- `scripts/start-work.mjs:290` (printed into the brief) "when you hand over you rebase on"

**D23. The session title. 5 copies, 3 files.** Agree. The 60-character cap is code (`scripts/lib/names.mjs:5`).
- STD:57 "A feature session is titled `#<issue> <few words>`"
- SF:17 "Set the title with your session tool"
- SF:38 "Set the session's title to the one printed"
- RM:15 "set the session's title to it with your session tool"
- RM:27 "the title (under 60 characters)"

**D24. The check runs before `main` is pushed, even where the ship command checks again. 4 copies, 4 files.** STD, RM and HO word for word; all four pinned (TEST:156, 371, 293, 552).
- STD:202 "before `main` is pushed, even where the ship command or a workflow runs the checks again after the push"
- RM:43 "before `main` is pushed, even where the ship command or a workflow runs the checks again after the push"
- HO:27 "before `main` is pushed, even where the ship command or a workflow runs the checks again after the push"
- ADOPT:16 "the whole check still runs on the candidate before `main` is pushed"

**D25. Build inline with executing-plans, test-first, no review per task or branch. 4 copies, 4 files.** Agree; IMP:17 leaves out "no review".
- STD:101 "It builds inline with `superpowers:executing-plans`, test-first with `superpowers:test-driven-development`, task by task, with no review per task or per branch"
- BRIEF:13 "No review per task, and skip executing-plans' final whole-branch review: the review is at release."
- SF:39 "with no review per task or for the branch"
- IMP:17 "build it inline, test-first, with `superpowers:executing-plans` and `superpowers:test-driven-development`"

**D26. No dev server by yourself. 4 copies, 4 files.** BRIEF:17 and SF:45 near word for word. **Differ** on the `oneAtATime` clause (C13).
- STD:88 "A session starts no dev server by itself and never asks to"
- BRIEF:17 "Start no dev server by yourself and never ask to"
- SF:45 "Start no dev server by yourself and never ask to."
- HO:14 "Stop any dev server this session started."

**D27. The `to-look` label. 4 copies, 4 files.** BRIEF:17 and SF:48 word for word.
- STD:44 "`to-look` (something waits on Jason to look at: a plan, a prototype, a screen he asked to see)"
- BRIEF:17 "When something waits on Jason to look at (your plan, a prototype, a screen he asked to see), label the issue"
- SF:48 "When something waits on Jason to look at (your plan, a prototype, a screen he asked to see), label the issue"
- HO:14 "set each issue it answers that carries `to-look` back to `building`"

**D28. Shared numbers come from the release manager, noted on the issue. 4 copies, 3 files.** Agree.
- STD:69 "shared numbers come with the work, noted on its issue"
- STD:148 "The release manager hands out shared numbers when it plans the work, noted on the issue."
- RM:29 "A number two pieces both need, such as a migration number, you give out"
- SF:44 "comes from the release manager when it plans the work, noted on the issue"

**D29. A piece that builds on another waits. 4 copies, 2 files.** STD:105 and RM:26 word for word in the first clause. STD:105's last clause is ambiguous (C23).
- STD:9 "(or from the piece it builds on, see Designing and building)"
- STD:105 "A piece that builds on another waits until that one is handed over and on `develop`"
- RM:26 "A piece that builds on another waits until that one is handed over and on `develop`; only one that cannot wait takes `--from <branch>`."
- RM:34 "a piece before any piece that builds on it"

**D30. Where the session id comes from. 4 copies, 4 files.** Agree.
- RM:8 "Your session id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id` if that is empty."
- SF:17 "If `${CLAUDE_SESSION_ID}` is empty, use the `Session id` from the start line."
- ADOPT:31 "(the start line's `Session id` if the variable is empty)"
- IMP:12 "(`${CLAUDE_SESSION_ID}`, or the start line's `Session id`)"

**D31. A toolkit release asks nothing of a project. 4 copies, 3 files.** STD:162 and IMP:32 near word for word.
- STD:162 "a setting it adds has a default, and one it drops is ignored"
- IMP:32 "a setting the change adds has a default, and one it drops is ignored"
- IMP:35 "No project has anything to do"
- REF:14 "A toolkit release asks nothing of a project"

**D32. The closing question and its one yes. 5 copies, 3 files.** Agree.
- STD:156 "the closing question, whose yes sweeps up and refreshes the dashboard"
- STD:160 "it asks Jason one closing question, close and clean up or close and start the next release, and his one yes does it all"
- STD:217 "it is shown in the closing question, whose one yes covers the sweep and the merged branches on GitHub"
- RM:60 "the release closes on one question and one yes, never a yes per step"
- CLEAN:10 "Jason's one yes to it covers steps 3 and 4 together, with no second yes"

**D33. Do not ask what is already settled. 4 copies, 4 files.** Agree.
- GLOBAL:13 "skip any you can settle yourself from the project or a sensible default"
- STD:99 "asking him nothing the design settled"
- BRIEF:7 "Don't ask Jason again what the design settles."
- ASK:8 "what the project or a sensible default already settles is not asked"

**D34. Remote Control stays on. 4 copies, 3 files.** STD:63-64 and ADOPT:51 near word for word.
- STD:61 "a project never sets `remoteControlAtStartup` to `false`"
- STD:63 "the desktop app's \"Connect new sessions to Remote Control\", and `remoteControlAtStartup: true` in `~/.claude/settings.json`"
- SEC:14 "never set `remoteControlAtStartup` to `false` in this project"
- ADOPT:51 "the desktop app's \"Connect new sessions to Remote Control\" (Settings, Code), and `remoteControlAtStartup: true` in `~/.claude/settings.json`"

**D35. A patch is cut from `origin/main`, never `develop`, and merged back at once. 5 copies, 3 files.** Agree in meaning (but see C1).
- STD:29 "it is cut from `origin/main` (`start-work.mjs --patch`), never from `develop`"
- RM:26 "adding `--type fix --patch` for a fix Jason names a patch, cut from `origin/main`"
- RM:41 "A patch still ships, and is merged back first (Shipping, step 7)."
- RM:56 "After a patch, straight away and even while a release is being put together"
- HO:10 "`git rebase origin/main` in a basics one or for a patch"

**D36. The whole check goes through `check.mjs`. 4 copies, 2 files.** Agree.
- STD:196 "The whole check always runs through `node \"${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs\" --cwd . --data \"${CLAUDE_PLUGIN_DATA}\"`, never the raw `commands.check`."
- RM:18, RM:35, RM:43: the same command with `--cwd "<develop checkout>"`.

**D37. Issues are closed by the ship, from the shipped commits, never by hand. 5 copies, 4 files.** Agree.
- STD:46 "the ship closes its issues, and nobody closes one by hand"
- STD:180 "Close the issues the shipped commits name, with the version."
- RM:55 "never by hand, never from memory"
- HO:30 "close the issue with the version as the Shipping section says"
- IMP:34 "Close the issues the release answers, with the version"

**D38. The preview is the release manager's; what Jason finds there is a new piece. 4 copies, 2 files.** STD:142 and RM:29 near word for word.
- STD:92 "what Jason finds there becomes a piece of its own"
- STD:142 "a one-line fix from the preview included, is a piece with its own issue, branch and session"
- RM:29 "a one-line fix from what Jason finds on the preview included, is a piece with its own issue, branch and session"
- RM:37 "Restart the preview."

**D39. The dashboard is refreshed after each ship. 4 copies, 3 files.** Agree.
- STD:156 "whose yes sweeps up and refreshes the dashboard"
- STD:158 "After each ship, and whenever Jason asks, the dashboard is refreshed"
- RM:66 "refresh the page as `/devkit:dashboard` says"
- ADOPT:41 "Refresh the page as `/devkit:dashboard` says"

**D40. Light or full; never heavier. 4 copies, 3 files.** Agree.
- STD:167 "`light` (the default, and every new project) or `full`"
- STD:191 "`/devkit:adopt` never raises a project's weight"
- ADOPT:15 "The proposal is the project as it ships today, never heavier"
- RM:8 "full only adds the milestone, one review pass and the project's own staging rules"

**D41. A plan that is really two pieces: say so to Jason. 3 copies, 3 files.** Agree in meaning; STD's copy is garbled (C9).
- STD:69 "a plan that is really two pieces says so to Jason when he reads it"
- BRIEF:12 "If the plan shows this is really two pieces, say so to Jason when you show it."
- SF:47 "when your plan is really two pieces, say so to Jason as you show it"

**D42. Sessions are archived only on Jason's once-per-release yes. 3 copies, 2 files.** Agree (but see C29).
- STD:152 "it asks him once, as it plans a release, whether it may close sessions and remove worktrees as pieces finish"
- RM:22 "As pieces finish I'll close their sessions and remove their worktrees. OK?"
- RM:36 "(only on Jason's yes from planning)"

**D43. Releases stay small, about three pieces. 3 copies, 3 files.** Agree.
- STD:208 "past about three pieces, the release manager says so, and Jason decides"
- RM:29 "past about three, say so once; Jason decides"
- ADOPT:16 "releases stay small"

**D44. A session finishes on the rules it started with. 3 copies, 3 files.** Word for word (but see C17).
- STD:83 "A session finishes on the rules it started with, and a new session has the latest"
- REF:8 "A session finishes on the rules it started with, and a new session has the latest"
- IMP:35 "a session already running finishes on the rules it started with unless he tells it to refresh"

**D45. With no ship command, ask Jason how the project ships. 3 copies, 3 files.** Agree.
- STD:169 "with no ship command, the session asks Jason how the project ships"
- RM:51 "with no ship command, ask Jason how the project ships"
- HO:29 "If `commands.ship` is null, ask Jason how this project ships instead of guessing."

**D46. Adoption lands at basics; "this is the release session". 3 copies, 2 files.** Agree. (STD:127 gives a second phrase for the same move: "start a release manager".)
- STD:131 "`/devkit:adopt` always brings a project in at `basics`"
- ADOPT:15 "`level` is always `basics`: adoption lands there"
- ADOPT:42 "say 'this is the release session' in a new session to turn on the release manager"

**D47. Merged branches on GitHub go only on a separate yes, except after a release. 3 copies, 2 files.** Agree.
- STD:217 "its merged branches on GitHub go only on a separate yes"
- CLEAN:10 "A sweep he asks for by itself goes step by step"
- CLEAN:23 "deleted only on a second, separate yes, except after a release, as above"

### Two copies (long ones, mostly word for word)

- **D48. What the release manager may change itself.** STD:142 "changes a project's files itself only to resolve merge conflicts, to fix what the whole check breaks on `develop` at a merge" / RM:29 "you change a project's files only to resolve merge conflicts, to fix what the whole check breaks on `develop` at a merge". Near word for word, about 60 words each, both pinned (TEST:346, TEST:795).
- **D49. When the release manager writes to Jason.** STD:154 "on a status event or a note that needs nothing from him it does its work and writes nothing" / RM:33 "on a status event or a note that needs nothing from him, do the work and write nothing". Word for word.
- **D50. The landing sequence.** STD:150 (94 words) / RM:34-37 (four steps). Agree in meaning; order pinned twice (TEST:320-323, TEST:790-792).
- **D51.** "a fix after a failed check earns the next run" STD:202 / RM:35. Word for word, pinned twice (TEST:151, TEST:329).
- **D52. Nothing more is merged into `develop` until the ship.** STD:184 "nothing more is merged into `develop` until the ship, and hand-overs that arrive wait" / RM:41 "Merge nothing more into `develop` until the ship: hand-overs that come wait." Differ in scope (C27).
- **D53. A cloud session opens a draft pull request and never merges.** STD:226 / SEC:12. Agree.
- **D54. Lanes in the plan.** STD:99 "its tasks grouped into lanes where they split" / BRIEF:12 "its tasks grouped into lanes, the streams that could be built side by side". Agree.
- **D55. The main checkout is the first line of `git worktree list`.** RM:12 / HO:29. Word for word.
- **D56. The picked mockup is saved beside the design doc.** ASK:24 "the picked screens' files beside it and the page's link in it" / RM:25 "with the picked mockup's files beside it and the page's link in it". Near word for word.
- **D57. Brainstorming ends early only on Jason's words.** RM:25 "Brainstorming ends early only when Jason says so in his own words, and the doc then says so." / SF:39 "brainstorming ends early only when Jason says so in his own words, which the doc then says". Near word for word.

---

## 3. CONTRADICTIONS inside devkit

31 findings. The first eight are the ones most likely to make a session do the wrong thing.

**C1. A patch's hand-over has no path of its own, and the general path breaks it.**
- STD:29 "it is cut from `origin/main` (`start-work.mjs --patch`), never from `develop`, goes from its `fix/` branch to `main` on Jason's yes"
- RM:34 "On each hand-over note, with no yes from Jason, in the develop checkout: `git fetch`, then `git merge --ff-only origin/develop` (never stash, reset or force); then `git merge --no-ff origin/<branch>`"
- RM:36 "Then close each piece, with no yes per piece: … its worktree (its `.superpowers/` scratch with it) and port, its local branch, its entry on the board and its branch on GitHub go."
- RM:51 "A patch instead goes in with `git merge --ff-only <its branch>` once the whole check has passed on it."

"When work comes back" makes no exception for a patch. Read literally, the patch is merged into `develop` (RM:34), labelled `finished` and its branch deleted here and on GitHub (RM:36), and then RM:51 has no branch to fast-forward `main` to. Nothing says where the whole check runs on a patch (its branch is checked out only in the work session's worktree), and the hand-over note does not say "patch" (HO:22 "whether each is a fix or a feature").

**C2. In a light project there is no review at all, though the rules say there is one at release.**
- BRIEF:13 "No review per task, and skip executing-plans' final whole-branch review: the review is at release."
- STD:101 "with no review per task or per branch: the release's one review pass reads each piece's design"
- RM:8 "A light project and a full one follow the same steps; full only adds the milestone, one review pass and the project's own staging rules."
- RM:42 "When `shipping` is `full`, under its milestone …: one review pass"
- STD:167 "`light` (the default, and every new project)"

The light ship (STD:174-180) has no review step. So for every light project, the toolkit itself included (its settings say `"shipping": "light"`), superpowers' one whole-branch review is turned off and nothing replaces it.

**C3. "The whole check runs once, on the release" against "after each merge".**
- STD:202 "in a managed project on `develop` after each merge, before `develop` is pushed; and always once, on the candidate"
- RM:35 (step 3 of every hand-over) "Run the whole check there, with nothing uncommitted"
- against BRIEF:15 "that is the release manager's, once, on the release"
- ADOPT:16 "the release manager runs the whole check once on the candidate"
- IMP:18 "the toolkit's release manager runs the whole check once, at release"
- RM:3 (description) "tests and merges it once"
- STD:211 "*Finished work lands as it is done, and a release still costs one check and one ship.*"

Five places still state the model before `develop`. A release of three pieces costs at least three checks.

**C4. May a work session run the whole check if Jason asks?**
- STD:200 "never the whole check unless Jason asks, not even before handing over"
- BRIEF:15 "Run the whole suite only if Jason asks, and never the whole check: that is the release manager's"

STD allows it on Jason's word. The brief allows "the whole suite" on his word and forbids "the whole check" without exception, and nothing says how the two differ.

**C5. "Once" for a session's own tests cannot be followed as written.**
- BRIEF:15 "Otherwise run only the tests for what you touch, once, before you hand over."
- BRIEF:18 "When every task in your plan is done and the tests for what you touched pass, hand over by yourself"
- HO:10-11 rebase, then "Run only the tests for what you touched, once"

The tests must already have passed for the session to start the hand-over, and the hand-over then runs them again after the rebase. That is twice at the least, before counting executing-plans' own run at the end of every task (S9 in section 4).

**C6. The code that reaches `main` is not the code that was checked.**
- STD:197 "It keeps a receipt for the exact code and command it ran"
- STD:202 "the whole check runs on what will ship"
- RM:43 "a release never reaches `main` unchecked"
- against STD:176 (light step 3, after the check in step 1) "set `package.json`'s version to the one being shipped where there is one, committed; in a managed project the version commit goes on `develop` and you fast-forward `main` to `develop`"
- RM:51 "(a version change alone does not earn another check)"

Only RM states the exception. For the toolkit the commit made after the check also holds `plugin.json` and a `CHANGELOG.md` entry (IMP:31-33).

**C7. A basics ship may push a merge that was never checked.**
- HO:29 "merge the branch into `main` with `git merge --ff-only <branch>`, or with a merge commit when it cannot fast-forward; then push `main`"
- STD:198 "a fast-forward merge is checked for free and a real merge or rebase earns a new run"

The check ran on the branch (HO:27). The merge commit is new code and goes out unchecked.

**C8. STD:202 contradicts STD:198 in its own words.**
- STD:198 "a real merge or rebase earns a new run"
- STD:202 "a fix after a failed check earns the next run and nothing else does"

In RM:35 the same sentence is local to one failed check and is true. In STD:202 it reads as a general rule and is false.

**C9. A file outside the session's area: three different instructions, one garbled.**
- BRIEF:9 "A file outside it you just touch: the release manager resolves any clash when it merges."
- SF:47 "a file outside your area you just touch"
- STD:75 "reads the board (`work.mjs list`) before touching a file outside that area"
- STD:69 "A work session's hand-over note is its only message to any session: a file outside its area it touches, a plan that is really two pieces says so to Jason when he reads it, the release manager resolves any clash at merge, and shared numbers come with the work, noted on its issue."

"Just touch" against "reads the board before touching". And if the board shows another session on that file, no rule says what to do, since messages are forbidden. STD:69 has no verb for "a file outside its area it touches" and makes the plan, not the session, "say so"; TEST:216 pins that wording.

**C10. Nothing ever sets `planned`.**
- STD:44 "An open issue carries one status label at a time, one of `planned`, `building`, `to-look` … or `finished`"
- `scripts/labels.mjs:12` "{ name: 'planned', color: 'c5def5', description: 'Planned: not started yet' }"

No skill, template or script holds `set <n> planned`. An issue the release manager creates (RM:24) has no label while it is designed, until `start-work.mjs:403` sets `building`. So "carries one status label at a time" is false for every planned issue, and for follow-up issues filed by the review (RM:42).

**C11. `to-look` is cleared only at hand-over.**
- BRIEF:17 "When something waits on Jason to look at (your plan, a prototype, a screen he asked to see), label the issue … `to-look` and show it to him."
- HO:14 "set each issue it answers that carries `to-look` back to `building`"

No rule sets it back when Jason has looked. A session that labels its plan `to-look` stays `to-look` through the whole build, and the dashboard shows it as `'to-look': 'waiting on you'` (`scripts/dashboard.mjs:36`).

**C12. What the labels mean differs between the standard and the script.**
- STD:44 "`to-look` (something waits on Jason to look at: a plan, a prototype, a screen he asked to see)" against `scripts/labels.mjs:14` "description: 'Built and waiting for a look'" (a plan is not built).
- STD:44 "`finished` (on `develop` and checked, its session closed)" against STD:152 "It archives other sessions only on Jason's word" and `scripts/labels.mjs:15` "'On develop, in the next release; not shipped yet'". The label is set before the archive (RM:36), and is never used in a basics project, which has no `develop`.
- STD:45 "*…in the three words Jason uses: building, finished, live.*" against four labels, none of them `live`.

**C13. Dev servers.**
- STD:88 "A session starts no dev server by itself and never asks to" against STD:92 "A managed project has one preview, run by the release manager from its develop checkout and restarted as each piece is finished" and RM:37 "start it again in the develop checkout". The release manager is a session and starts one by itself; STD:88 states no exception.
- STD:88 "only where `devServer.oneAtATime` is true says in one line that the preview is the one server" against SF:45 "only where `devServer.oneAtATime` is true, say in one line that it is the one server". "The preview" and "it" (the session's own server) are different servers. BRIEF:17 leaves the clause out. No rule says what a work session does when one server is allowed and the preview is running (STD:90 "a session stops only a dev server it started"). No script reads `oneAtATime`; `scripts/lib/settings.mjs:124` only checks its type.

**C14. `start-feature` in a managed project "anyway" cannot work.**
- SF:21 "If Jason says to go ahead here anyway, carry on below."
- SF:35 the command it then gives has no `--design`
- `scripts/start-work.mjs:55` "if (level === 'managed') throw new Error('a piece in a managed project starts with its approved design: give it with --design <file>');"
- and SF:39 designs after the set-up, against STD:97 "Every piece has a design doc Jason approved before its work session starts"

**C15. A small fix: no design, or a short one?**
- SF:39 "(a fix where everything is in the request is done straight away, as brainstorming says…)"
- STD:97 "short for small work (a line or two for a one-line fix or an update)"
- RM:25 "Even a one-line fix or an update gets one, short"
- SEC:10 "Write no code before Jason has approved a design and then a plan for it"

**C16. In a basics project the session is shown a brief written for a managed one.**
- SF:37 says `start-work.mjs` "prints the worktree, the branch and the session title". It also prints the whole brief (`scripts/start-work.mjs:471` "console.log([done.worktree, done.branch, done.sessionTitle, '', done.brief.trimEnd()].join('\n'))").
- BRIEF:20 "You never push `main`, the develop branch or the production branch, and you never merge a pull request: the release manager does that."
- BRIEF:15 "never the whole check: that is the release manager's"
- against SF:43 "In a basics project you ship your own work" and HO:27 "Then run the whole check once on the branch"

**C17. "A session finishes on the rules it started with" against skills that re-read the rules.**
- STD:83 "A session finishes on the rules it started with, and a new session has the latest"
- REF:8 "only Jason's words make a running session re-read them. The toolkit's skills and standard are files in its clone, so what is on disk is always the latest"
- HO:8 "Read `.claude/dev-toolkit.json` for `repo`, `level`, `shipping` and `commands`, and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md`."

A work session that started before a toolkit release and hands over after it loads the new `hand-over` skill and is told to read the new standard, with the old brief still in its context. Nothing says which wins.

**C18. "Refresh" names three things.**
- The skill: REF:3 "re-reads the rules and follows them from here on. It changes nothing in the project." One of its triggers is "refresh to the latest toolkit".
- The script: STD:146 "the toolkit's own `CLAUDE.md` section it brings up on `develop` with `scripts/refresh.mjs`" (it rewrites `CLAUDE.md` and `branches.develop`, RM:18).
- The dashboard: STD:156 "refreshes the dashboard".

TEST:493 forbids the skill to name `refresh.mjs`, so the skill cannot tell the two apart. REF:10 has a work session re-read "its brief's rules as the standard now gives them", but rules that live only in the brief (the `**Lane:**` line, keeping `.superpowers/sdd`, plan renumbering: BRIEF:12-13) are in no file it can re-read.

**C19. Is a yes-or-no a decision card?**
- ASK:8 "A plain go-ahead (ship, push, delete) has nothing to choose between and keeps its one line and yes or no."
- GLOBAL:17 "Every question that asks Jason to choose or for his feedback comes as one decision card"
- STD:110 names one exception only (the describe question). SEC:13 "Ask Jason one question at a time, as a decision card" names none.

A cloud session, which has only SEC, must make a card with two to four alternatives of "may I push?". Whether "here is my plan, OK?" (BRIEF:12) is a go-ahead or a card is not said anywhere; ASK:31 forbids "a bare 'what do you think?'".

**C20. "Nothing waits on Jason until the ship" is not true.**
- STD:80 "*…hand-over goes one way, and nothing waits on Jason until the ship.*"
- STD:99 "writes no code until Jason approves it"; STD:44 `to-look`.

**C21. The toolkit's own work has two starts with different rules.**
- STD:140 "In a managed project work starts at the release manager" and IMP:8 "a managed project under its own standard"
- against IMP:14, where the session makes its own worktree with `git … worktree add`, and IMP:17, where it designs in the work session.
- IMP:25 "On Jason's yes, hand over with `/devkit:hand-over`" against HO:8 "Start by yourself … with no \"done\" from Jason".
- IMP:12 "(`origin/develop` once the toolkit has one, else `origin/main`)" against the command under it, IMP:14 "worktree add -b <branch> \"…\" origin/main". The toolkit's settings name `develop` (`.claude/dev-toolkit.json:8`), so the command as written cuts from the wrong branch.

**C22. The "only" list of what the release manager commits is short by two.**
- STD:142 "changes a project's files itself only to resolve merge conflicts, to fix what the whole check breaks on `develop` at a merge (…), and to write the version commit"
- RM:17 "on Jason's yes set it to `managed` in a one-sentence commit on `main`, and `git push origin main`" (a commit straight on `main`, pushed with no check)
- RM:18 "run it, commit in one plain sentence and `git push origin develop`" (the section commit; STD:146 names it, STD:142 does not).

**C23. Which piece merges first?**
- STD:105 "only one that cannot wait is cut from the other's pushed branch (`start-work.mjs --from`), and that one merges first"
- RM:34 "a piece before any piece that builds on it"

"That one" reads as the piece that could not wait. RM:34 says the opposite, which is the one that works.

**C24. What a work session does with a flaky test: three answers.**
- STD:204 "is fixed, or skipped with an issue filed for it and named in the skip"
- BRIEF:16 "say so in your hand-over note"
- HO:11 "tell Jason"
- and BRIEF:9 "Ask him before filing one."

**C25. Which branch to rebase on, for a patch.**
- SEC:11 "Before pushing, rebase on `origin/{{base}}`" (the base is `develop` in a managed project; no exception)
- HO:10 "`git rebase origin/main` … for a patch … a rebase on any other would flatten that base's merges into your branch or carry unreleased work into a patch"
- GLOBAL:8 "a rebase onto the default branch for a branch of your own, when the task allows" (the remote's default is `main`; a managed work branch belongs on `develop`).

**C26. A prototype has no session allowed to build it.**
- ASK:24 "A prototype in the project's own code is built only when Jason asks for one."
- STD:44 lists "a prototype" among what a work session shows.
- But designing happens in the release session (STD:97), which "changes a project's files itself only to …" (STD:142), and the work session exists only after the design is approved and may write "no code until Jason approves" its plan (STD:99).

**C27. Is `develop` frozen for a light release?**
- RM:41 "Merge nothing more into `develop` until the ship: hand-overs that come wait." (every release)
- STD:184 states it only as step 1 of "A full ship". The light list (STD:174-180) has no freeze, and STD:77 says pieces are merged "as it is handed over".

**C28. Who makes issues.**
- STD:40 "made by `/devkit:start-feature`, the bug button or the Keep sweep (a later step, not built yet), so Jason never files one by hand"
- In a managed project `start-feature` stops (SF:21) and the release manager makes the issue: RM:24 "only otherwise create one: `gh issue create`". ADOPT:30 and IMP:11 make issues too.

**C29. If Jason says no to closing sessions.**
- RM:22 "without it you archive no session, and say so once"
- RM:36 then runs `cleanup.mjs … --branch <branch> --apply` with no `--keep`
- STD:219 "never removes a worktree … one an open session is using"

The question Jason answers covers both ("close their sessions and remove their worktrees"); the "no" branch covers only the archiving.

**C30. The basics ship in `hand-over` reads as complete and is not.**
- HO:29 "ship the way the Shipping section says …: in the main checkout …, merge the branch into `main` …; then push `main` and run `commands.ship`."
- HO:30 "After the ship, close the issue with the version"
- STD:176-179 also has: set `package.json`'s version, see that it is live, tag, publish a GitHub release.

**C31. Lanes: built side by side, or one task at a time?**
- BRIEF:12 "its tasks grouped into lanes, the streams that could be built side by side"
- BRIEF:13 "Helper agents inside this session are fine"
- against BRIEF:12 "inline, with `superpowers:executing-plans`" and STD:101 "task by task"; EP:8-9 "Execute the plan yourself, task by task, in this session: no implementer subagent per task".

---

## 4. DEVKIT vs SUPERPOWERS

Devkit names six superpowers skills: brainstorming, writing-plans, executing-plans, test-driven-development, finishing-a-development-branch and using-git-worktrees (STD:97-103, BRIEF:12-18). It never names the other nine: using-superpowers, verification-before-completion, requesting-code-review, receiving-code-review, systematic-debugging, subagent-driven-development, dispatching-parallel-agents, writing-skills, diagnosing-superpowers.

Superpowers' own precedence rule is US:65 "User instructions (CLAUDE.md, AGENTS.md, GEMINI.md, etc, direct requests) take precedence over skills". A work brief arrives as a direct request and SEC is in `CLAUDE.md`. STANDARD.md and the devkit skills are neither.

### 4.1 Overrides devkit states (12)

| # | Superpowers says | Devkit overrides | Stated where |
|---|---|---|---|
| E1 | TDD:187-189 "Before you call the change done, run the project's test command … even when your task named only one test file. A scope statement in your task bounds the deliverable, not your verification." UGW:123 "Run tests to ensure workspace starts clean". EP:282 "make it pass, then run the whole suite". FIN:16 "Run the project's full test suite". | STD:103 "no whole-suite run (using-git-worktrees' baseline, test-driven-development's, executing-plans' or finishing-a-development-branch's)". BRIEF:15 "This overrides superpowers' whole-suite runs". | Explicit, STD and brief |
| E2 | EP:306 "Use superpowers:finishing-a-development-branch." FIN:58-65 the three-option menu. | STD:103, BRIEF:18, SF:39, HO:8 "never `superpowers:finishing-a-development-branch`: no merge menu, no pull request". | Explicit, four places |
| E3 | EP:252-253 "Do not skip it, and do not replace it with your own read of the diff." EP:320 "One review of the whole branch is the floor, not the ceiling." | BRIEF:13 "skip executing-plans' final whole-branch review: the review is at release". STD:101. | Explicit. But false for light projects (C2) |
| E4 | WP:189 "Which execution approach would you prefer?" WP:59 "Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans". | BRIEF:12 "Its \"which way to build?\" is already answered: inline, with `superpowers:executing-plans`." | Explicit, brief only. The "(recommended)" line is still written into every plan's header |
| E5 | EP:110-111 "use superpowers:using-git-worktrees to create one or verify the existing one". UGW:41-43 asks consent to make a worktree. | STD:103 "no second worktree". BRIEF:13 "make no other worktree: you are in yours". SF:32. | Explicit |
| E6 | EP:302-303 "delete this plan's workspace directory" | BRIEF:13 "Keep the plan's `.superpowers/sdd` folder until you hand over: the panel reads your progress from it." | Explicit, brief only |
| E7 | BS:298 "A browser tab for showing mockups, diagrams, and prototypes." | RM:25 "never superpowers' browser-tab companion". | Explicit, RM only. SF:39 and IMP:17 also brainstorm and do not say it |
| E8 | BS:245-246 "`docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md`, committed." | RM:25 "in the main checkout, not committed". STD:97 "never on `main` ahead of the release". | Explicit |
| E9 | BS:90-93 "End with a light, one-line offer to just get going instead". BS:276-277 "If they opted out of the questions, the skill is done and the gate goes with it." | RM:25 "Brainstorming ends early only when Jason says so in his own words, and the doc then says so." | Explicit (a doc is still written) |
| E10 | BS:22-23 "This is a quick, clear task. Do it, and say what you did." | RM:25 "Even a one-line fix or an update gets one, short". RM:29. | Explicit in RM. SF:39 keeps superpowers' rule (C15) |
| E11 | BS:116-118 "when a decision has choices you can name, sketch each concretely, with what it trades off and which you'd pick" (in prose) | RM:25 "every choice is a `/devkit:ask` card". | Explicit |
| E12 | BS:169-170 "Whenever seeing would help more than reading, sketch it in text". BS:203-204 "put a text sketch next to the description". | ASK:30 "Never ASCII art or a text drawing of anything visual". GLOBAL:17. | The rule is explicit; brainstorming is not named as its target |

### 4.2 Silent conflicts: a session would have to guess (16)

**S1. After the design is approved, brainstorming sends the release manager to write the plan itself.**
- BS:281-282 (inside `<HARD-GATE>`) "After the design doc is approved, the next step is the plan: invoke superpowers:writing-plans and no other skill."
- BS:32 "4. Invoke the superpowers:writing-plans skill."
- Devkit: RM:26 "As soon as he approves it: `node \"${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs\"`…" and STD:99 "A work session writes its plan".

Devkit never says "do not go on to writing-plans here".

**S2. verification-before-completion against receipts, "once", and trusting a subagent.**
- VBC:20 "If you haven't run the verification command in this message, you cannot claim it passes."
- VBC:42 "| Tests pass | Test command output: 0 failures | Previous run, \"should pass\" |"
- VBC:69 "| \"Agent said success\" | Verify independently |"
- VBC:108-112 "**ALWAYS before:** … Committing, PR creation, task completion"
- EP:221 makes it a "**REQUIRED SUB-SKILL**".
- Devkit: STD:198-199 "Asked again on the same code, it gives the receipt at once … *A check that passed on exactly this code is not run again, by anyone.*" STD:212 "Nobody runs the check \"to be sure\" or again because a subagent already ran it." STD:200 "once".

A receipt is exactly a "previous run". Devkit never mentions the skill.

**S3. requesting-code-review: review before merging to `main` is mandatory.**
- RCR:14-17 "**Mandatory:** … After completing major feature … Before merge to main"
- RCR:85 "Skip review because \"it's simple\"" (under "Never")
- Devkit: the light ship has no review (STD:174-180); the full ship uses `/code-review` and `/security-review` instead (STD:186). The skill is never named.

**S4. The builder check, and its batch of questions.**
- BS:250-253 "**Builder check** (for a project): dispatch a fresh subagent with `builder-check-prompt.md` in this directory. … Don't hand over the document until the check is back."
- BS:263 "Bring the \"theirs\" pile in one message, most important first."
- Devkit: never mentioned. BS:263 collides with GLOBAL:13 "Never send a list of questions in one message" and ASK:8 "One question at a time".

**S5. Spikes.**
- BS:184 "Offer one when it would help."
- BS:185-187 "Spikes get no tests or minimal ones, aren't bulletproof, and skip the plan, implementation, and review process."
- Devkit: ASK:24 "built only when Jason asks for one" (offer against ask); STD:142 (the release manager may not write code); STD:99 (no code before the plan). Spikes are never named.

**S6. Commit messages in plans.**
- WP:136 "git commit -m \"feat: add specific feature\""
- EP:206 "Commit as the plan's commit steps say."
- Devkit: STD:50 and BRIEF:14 state their own form but do not say the plan's commit steps must be written that way. The mistake surfaces only at HO:12, where only the last commit can be amended ("for an older one, tell Jason which commit is wrong before going on").

**S7. Decide and write it down, or ask Jason?**
- EP:32-34 "**Rulings, not stalls.** Conflicts, ambiguities, plan defects — decide them."
- EP:39 "Four things stop you, and only these"
- Devkit: BRIEF:7 "Where it leaves open something that would change what gets built, ask him".
- And the rulings never reach Jason: EP:298-300 "Your final message is the only place the decisions you took on your human partner's behalf — and the findings you chose not to act on — reach them", but the hand-over note (HO:22) has no place for rulings, and devkit skips the final review that the Finish step follows.

**S8. Finish what you find, against execute the plan exactly.**
- EP:20 "The plan already did the thinking. Execute it exactly"
- EP:36-37 "Deviating from the plan without a ledgered ruling is a decision made in secret."
- TDD:166 "Don't add features, refactor other code, or \"improve\" beyond the test."
- SD:182 "No \"while I'm here\" improvements"
- Devkit: BRIEF:9 "A fault or loose end you come across in what you're building is part of this piece: fix it here, even if it's outside your area."

Devkit does not say how a fix outside the plan enters the plan (a new task? Jason's OK again?). BRIEF:13 hints only: "a new task taking a new number".

**S9. executing-plans runs a task's tests at the end of every task.**
- EP:216-217 "The final test run for the task passed — `task-done` is that run, and it writes the command and result into the ledger line."
- Devkit: BRIEF:15 "run only the tests for what you touch, once, before you hand over". Yet BRIEF:13 depends on that ledger ("the panel reads your progress from it").

**S10. Parallel helper agents.**
- DPA:14 "Dispatch one agent per independent problem domain. Let them work concurrently."
- DPA:84 "Run full test suite"
- SDD:235 "Never dispatch multiple implementation subagents in parallel (conflicts)."
- Devkit: BRIEF:12-13 (lanes "could be built side by side", "Helper agents inside this session are fine") neither forbids nor directs it (C31). DPA's full-suite run is not among the four that STD:103 names.

**S11. writing-skills, for any change to a devkit skill.**
- WS:166-169 "NO SKILL WITHOUT A FAILING TEST FIRST … This applies to NEW skills AND EDITS to existing skills."
- WS:95-98 "A skill's `description` says only when to use it … It never summarizes the skill's workflow, because an agent that reads a workflow summary follows it instead of reading the skill."
- Devkit: IMP:17 asks only "a test for each script or hook it changes". Devkit's own descriptions summarise the workflow (HO:3 "rebases the branch, runs only the tests for what it touched, pushes it, marks it handed over, and sends the release manager one note"; RM:3 "It starts the work sessions, takes their work back, tests and merges it once, and ships on Jason's yes."), which makes each description one more copy of the rules, and RM:3's is out of date (C3).

**S12. A bug reported to the release manager.**
- US:31 "\"Fix this bug\" → superpowers:systematic-debugging first"
- SD:179 "2. **Implement Single Fix**"
- Devkit: RM:22 "Jason describes the features and bugs", RM:29 "You start no new feature work yourself." Devkit never says how far the release manager goes into a bug before it becomes a piece.

**S13. Brainstorming again, in the work session.**
- BS:3 "You MUST use this before any creative work - creating features, building components…"
- US:11 "even a 1% chance"
- BS:56-59 for someone who has "already said what they want (a spec, a plan…)": "Echo their request back in your own words"; BS:77 "Specs are often incomplete, so confirm before you build on one."
- Devkit: BRIEF:7 "Don't ask Jason again what the design settles." Half an answer; it does not say the skill is not to run.

**S14. Skill check before anything, against "know where you are before doing anything".**
- US:20 "**Invoke relevant or requested skills BEFORE any response or action** — including clarifying questions, exploring the codebase, or checking files."
- US:42 "| \"I can check git/files quickly\" | Files lack conversation context. Check for skills. |"
- GLOBAL:5 "Before the first change, and before trusting anything already in your context, check where this checkout stands"

Resolved by US:65 in favour of GLOBAL, but neither names the other.

**S15. Installing dependencies in a new worktree.**
- UGW:104-108 "Auto-detect and run appropriate setup: … `if [ -f package.json ]; then npm install; fi`"
- Devkit: STD:103 rules out the baseline run and a second worktree but says nothing of this step, and `start-work.mjs` installs nothing. A work session's first test run needs it.

**S16. Model advice.**
- EP:55-58 "it runs well on a mid-tier session model … Tell your human partner so when they choose inline."
- Devkit: RM:27 "Work sessions run on Opus unless Jason names another model". The session is told to say something Jason has already decided.

### 4.3 Superpowers steps devkit never mentions that can still fire

| Step | Where | When it would fire |
|---|---|---|
| "Invoke a skill before ANY response", the 1% rule | US:11, US:20; re-injected on startup, `/clear` and compaction (`hooks/hooks.json:5`) | Every session, every turn |
| Builder check subagent | BS:250-267 | Release manager, any design brainstorming sizes as "a project" |
| verification-before-completion | VBC:108-114; EP:221 | Work session before every commit and every "done"; release manager before "#n finished." |
| requesting-code-review | RCR:14-17 | Work session "after completing major feature"; release manager "before merge to main" |
| receiving-code-review | RECV:3 | Release manager reading `/code-review` output in a full ship |
| systematic-debugging | SD:3 "any bug, test failure, or unexpected behavior"; EP:197 | Work session on any red test; release manager on a failed check or a reported bug |
| subagent-driven-development | WP:59 "(recommended)", written into every plan header | A session that re-reads its plan after compaction |
| dispatching-parallel-agents | DPA:3 "2+ independent tasks" | Work session with lanes; release manager with several pieces |
| writing-skills | WS:3 | Any toolkit work that edits a `SKILL.md` |
| diagnosing-superpowers | DIAG:3 "\"it took too long\", \"why is it so expensive\", \"what is it doing\"" | Any session where Jason says one of those |
| Project setup in the worktree | UGW:102-119 | Work session at executing-plans' Setup |
| writing-good-tests.md | TDD:216 | Work session, on its first test |
| "Rulings I made" and "Deferred minors" lists | EP:295-300 | Work session at the end; devkit gives them no place |
| The opt-out offer, the play-back, the spike offer | BS:90-93, BS:192-196, BS:184 | Release manager while designing |
| "Tell your human partner so" (mid-tier model) | EP:58 | Work session at the start of the build |

### 4.4 The reverse: what devkit tells a session to do that superpowers forbids

All are covered above; listed once for completeness: skip the final review (EP:252-253, E3); skip the whole suite (TDD:185-193, FIN:216, E1); leave the design uncommitted (BS:246, E8); stop after the design and hand the plan to another session (BS:281-282, S1); work outside the plan (EP:20, S8); trust a receipt (VBC:42, S2); keep the plan workspace (EP:302, E6); descriptions that summarise workflow (WS:95-98, S11); `git push --force-with-lease` at every hand-over (HO:13) against FIN:225 "force-push only on your human partner's explicit request".

---

## 5. DEAD OR STALE

21 found, then 4 words I was asked to look for and did not find in the rule files.

1. **Keep sweep, not built.** STD:40 "the bug button or the Keep sweep (a later step, not built yet)". Pinned by TEST:183.
2. **`planned`.** STD:44 lists it; nothing sets it (C10).
3. **"Three words".** STD:45 "*…in the three words Jason uses: building, finished, live.*"
4. **Release branches.** RM:18 "or `--from release/vX.Y.0` in a full project with an open release branch" (pinned by TEST:729, while TEST:106 forbids the same words in STD). IMP:29 "until then, `git -C … worktree add -b release/vX.Y.Z …`". IMP:33 "merge --ff-only release/vX.Y.Z, or, from the develop checkout". HOOK:158-181 still prints `Open release: release/vX.Y.Z` where there is no `develop`. `scripts/lib/names.mjs:49-55` still makes the name.
5. **"Once the toolkit has one."** IMP:12 "(`origin/develop` once the toolkit has one, else `origin/main`)" and IMP:29 "Once the toolkit's settings name `develop`". They do: `.claude/dev-toolkit.json:8` `"develop": "develop"`. IMP:14's command still says `origin/main`.
6. **One-time migration kept as a standing step.** RM:18 "Where `develop-branch` failed, it makes `develop`: add `--from main` when the local `main` holds merged work not yet shipped". Part of a 232-word step every release manager reads at every start.
7. **The toolkit-update notice.** `hooks/toolkit-update.mjs:2-7` "Empty on purpose. Until 0.8.0 this was the toolkit-update notice … can go once no such session runs." Not in `hooks/hooks.json`.
8. **A toolkit version in settings.** `.claude/dev-toolkit.json:2` `"toolkit": "0.7.1"`, kept on purpose (TEST:676 "Kept until 0.8.0 is live … Nothing reads it."). `templates/dev-toolkit.json` has none.
9. **`--force` on start-work.** `scripts/start-work.mjs:13` "// --force is still accepted and changes nothing." No rule file names it (TEST:241 forbids it in SF).
10. **`commands.patch`.** `templates/dev-toolkit.json:11` `"patch": null`. The guard guards it (`hooks/guard.mjs:107`), but no rule names it; a patch ships with `commands.ship` (RM:51).
11. **`counters`.** `templates/dev-toolkit.json:16` `"counters": {}`, validated at `scripts/lib/settings.mjs:112-115`. No rule and no other script uses it. Shared numbers are worked out by hand (RM:29).
12. **`devServer.oneAtATime`.** Two rules (STD:88, SF:45), no code (C13).
13. **`commands.live`.** Used at RM:53 "Confirm with `commands.live` that production runs this commit"; STD:169, which lists the commands a project names, leaves it out.
14. **"Once, on the release."** BRIEF:15, ADOPT:16, IMP:18, RM:3, STD:211 (C3).
15. **Who makes issues.** STD:40 leaves out the release manager (C28).
16. **"Each project has one sidebar section."** STD:57. No skill or script makes one or moves a session into it; the only other use of the word is RM:67 "Detach it to the top level of the sidebar".
17. **The old memory note.** ADOPT:33 "Replace any `release-manager-session.md` memory note with a pointer". From before the toolkit; could not check whether any project still has one.
18. **Label descriptions.** `scripts/labels.mjs:14-15` (C12).
19. **"Landed."** Not in any rule file as a status. It survives in what a session reads from the sweep: `scripts/cleanup.mjs:566` "'Nothing to remove: no worktree or branch here has all its work landed.'" (STD:211 and STD:12 use "lands" and "land" as plain verbs.)
20. **"The review is at release."** BRIEF:13 and STD:101, untrue for light projects (C2).
21. **README.** `C:/Software Development/nsb-dev-toolkit/.claude/worktrees/develop/README.md:86` "Until the toolkit has its GitHub repository and `origin/main`, `/devkit:improve-toolkit` and the toolkit's own session-start line do nothing useful". Outside the files I was asked to read; seen while grepping.

Looked for, not found in the rule files:

- **`handed-over` / `in-release` as labels.** None. `scripts/labels.mjs:22` retires them ("RETIRED_LABELS = Object.freeze({ 'handed-over': 'building', 'in-release': 'finished' })"). `handed-over` lives on as a board state (`scripts/lib/work.mjs:25`, HOOK:51), which is why HO:3 says "marks it handed over". The words remain only as test negatives (TEST:268, 314, 768-769).
- **`projectsNeed`.** Only in `CHANGELOG.md` history and as a test negative (TEST:569).
- **A refresh "patch".** REF:14 says "never as a patch" (pinned, TEST:492). The live 0.7.1 description of the skill still says "as its own patch"; the develop version does not.
- **"Toolkit version" in a rule.** None (TEST:512 forbids it in STD).

---

## 6. RULES THAT ARE REALLY CODE

The ten clearest.

**Already done or enforced by code (the sentence could be a pointer):**

1. **Who may push, merge a pull request or ship.** `hooks/guard.mjs:2-5` "In a managed project only the session holding the release manager role may push the live and integration branches (main, develop and production), merge a pull request, or run the project's guarded commands." Twelve prose copies (D1).
2. **One status label at a time, and `building` at set-up.** `scripts/labels.mjs:84-87` adds one label and removes the rest in one call; `scripts/start-work.mjs:401-403` sets `building`. STD:44 and SF:37 say it again.
3. **What `start-work.mjs` checks and does.** A managed piece needs a design (`:55`); a patch is a fix from `main` (`:198-200`); a piece built on another must be handed over (`:234-235`); shared files are named and it goes on (`:461-464`); the design is committed, pushed and linked from the issue (`:81-89`, `:382-388`). Repeated in STD:29, STD:73, STD:97, STD:105 and RM:26.
4. **Check receipts.** `scripts/check.mjs:2-3` "a pass or a failure on exactly this code is remembered, so nobody runs it again on unchanged code". STD:196-199 and STD:212 describe the script's behaviour in five sentences.
5. **What a sweep may remove.** `scripts/cleanup.mjs:2-7` "it never forces a removal and never loses work", and `:385-388` refuses unmerged or still-building work. STD:217-219 and CLEAN:8 restate it (D20).

**Enforced by nothing, and a script easily could:**

6. **The hand-over's mechanics.** HO:10-17 and HO:21: rebase on the brief's base, check every commit for `Reports: #n` and closing words, push, mark the board, reset the label, find the release manager. All mechanical; one `hand-over.mjs` would replace about 350 words and remove C5, C25 and the amend-only-the-last-commit trap (S6).
7. **Landing a piece and shipping a release.** RM:34-37 (fast-forward, merge, check, push, label, sweep here, sweep on GitHub, restart the preview) and RM:50-56 (version, `package.json`, push, tag, notes, release, close issues, close milestone). About 745 words of ordered commands that the tests can only pin by word order (TEST:320-323). A script that knows a patch from a piece would remove C1.
8. **A work session never runs the whole check.** Ten prose copies (D3). The guard already stops guarded commands for sessions that do not hold the role (`hooks/guard.mjs:107`); `check.mjs` and `commands.check` could be on that list in a managed project.
9. **The `Reports: #n` line and the closing words.** Seven prose copies (D8) and a by-hand check at HO:12. A check at commit or push time would catch it while it can still be fixed.
10. **Shared numbers, and the labels nobody sets.** `counters` exists in the settings and no script reads it (RM:29 does the sum by hand). `planned` and the clearing of `to-look` have no step at all (C10, C11); both belong in a script (`gh issue create` for the first, a one-word command for the second).

---

## 7. MY READ

1. **Give each reader its own page.** A work session reads 2,184 words of STANDARD.md it never acts on (release manager, Shipping, levels, versions, cleanup, cloud), then the same work rules three more times (BRIEF, `start-feature` "All along", `hand-over`). Split STANDARD by reader and keep each work rule in one place, the brief. Saves a work session roughly 110 lines and 2,500 words (about a fifth), and removes C4, C9, C13, C16 and C24, which are copies that drifted.

2. **Turn the two long command sequences into scripts**: `hand-over`, and the release manager's land and ship steps. Saves about 20 long lines (1,100 words) and about 100 test pins, and closes the patch hole (C1) and the unchecked pushes (C6, C7).

3. **Write one short table of every superpowers step devkit changes or drops, and close the review gap.** It costs about 10 lines. It ends the sixteen guesses in 4.2, above all verification-before-completion against receipts (S2) and brainstorming's jump to writing-plans (S1). Then decide plainly whether light projects get a review (C2); today they get none.
