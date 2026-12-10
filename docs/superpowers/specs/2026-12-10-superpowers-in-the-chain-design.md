# Superpowers in the toolkit's chain: design

December 10, 2026 · designed with Jason in the release session for v0.6.0 · approved by Jason · nothing built yet

## Intent and why

Since the toolkit arrived on Dec 9, every work session in a managed project starts from a brief that says "Build. Do not ask leave to start." It never mentions superpowers, so sessions dive into code. Before Dec 9 Jason's projects had about 100 commits of superpowers designs and plans; since then, 4. Superpowers still nudges every session to use its skills, so whether a session designs, plans or tests first is now chance. Two superpowers skills also work against the toolkit when they fire (a merge-or-pull-request menu at the end, whole-suite test runs).

Jason, on seeing this: "this explains why everything was a little weird and everything was all jiggle-jaggle." He wants "most of superpowers": brainstorming, a written plan, tests written first, testing, discipline, no clashes, no duplicate worktrees, and all of the toolkit's management of development, deployment and sessions. "I want to build once we know what we're going to build."

## Goals

1. No code is written for a piece until Jason has approved its design and then its plan.
2. Every work session builds test-first, task by task, from its plan.
3. The toolkit keeps everything it does today: issues, branches, worktrees, the board, hand-over, the one whole check, the one review pass, shipping, decision cards.
4. No superpowers step clashes with the toolkit or does its work twice.
5. The toolkit's audit sees a plugin it replaces even when the desktop app turned it on (feature-dev today).

## Not goals

- More rounds of testing or review than today.
- Any change to how a release merges, checks or ships.
- Changing superpowers itself: it is a plugin Jason installed through the desktop app; the toolkit only tells sessions how to use it.
- CI of any kind.

## What would make it a failure

- A work session writing product code before its design and plan are approved.
- A work session running the whole test suite unasked, or the suite running more than once per release.
- A review per task, or per branch, in a work session.
- A second worktree, a merge menu, or a pull request from a work session.
- Jason asked again in the work session what the design already settled.
- A light project's ship getting heavier.
- A piece building on another piece's unfinished work.

## Constraints

- Every rule in `plugins/devkit/STANDARD.md` stands unless this design changes it by name.
- Size limits the tests enforce today: STANDARD.md 200 lines (it has 199), release-manager under 70 (68), start-feature under 60 (48), hand-over under 60 (30), the brief under 30 (17), the CLAUDE.md section under 25 (16). Keep them, or change a limit and its test on purpose.
- The brief is printed by `scripts/start-work.mjs` from `templates/work-brief.md`; its placeholders are filled by the script.
- Jason's steer (memory): plain words, short updates, no process of Claude's own adding. This design is his request.

## Approaches

1. **Wire superpowers into the toolkit's skills and brief, the toolkit winning every clash (picked).** Superpowers does design, plan, test-first and its discipline; the toolkit says where it happens and overrides the few steps that clash.
2. **Leave it to superpowers' own nudge.** Nothing to build, but it is what produced the jiggle-jaggle.
3. **Copy superpowers' skills into the toolkit.** Full control, but a second copy of a plugin Jason already has, drifting from its updates.

Where the design conversation happens (Jason picked the first):

1. **In the release session, before the piece's work session starts (picked).** One conversation; no piece starts until its design is settled; overlap between pieces shows at design time.
2. **In each work session.** One session holds a piece from talk to code, but Jason holds several design conversations at once and sessions start before anyone knows what they will build.

## The flow

1. **The release session opens**, as today.
2. **Design, in the release session.** For each thing Jason describes, the release manager runs `superpowers:brainstorming` with him, one question at a time. A question that asks him to describe something in his own words (what it is for, who uses it, what is wrong today) is one plain line with no options, as brainstorming asks; every question that asks him to choose is a `/devkit:ask` decision card. The talk settles how many pieces there are (one per area of the app, about three per release, as today). Each piece ends in a design doc Jason approves: short for a small change, full with the builder check for a project, as brainstorming says. Each piece's work session starts as soon as its design is approved (Jason's pick): in a release some pieces build on others, so the one others use should start, and finish, first. Its design doc names any other piece of the release it builds on, and the piece others need is designed first. The cost, which Jason accepts: a plan may come to him for OK while we design the next piece.
3. **Mockups.** A small visual question is drawn in the chat. A big feature (several screens, a flow, a new page) is a clickable private page from the Design type, which Jason can open on his phone and comment on. The mockup Jason picks is saved next to its design doc: the picked screens' files and the page's link in the doc, since a saved screen needs the page to show but its markup is enough to build from. Superpowers' browser-tab visual companion is not used: it works only on this computer and its files never reach the work session.
4. **Setting up a piece**, as soon as its design is approved, as today (issue, `start-work.mjs`, its session started). A piece that builds on another waits until that one is handed over, and its branch is then cut from that piece's pushed branch instead of `origin/main`: `start-work.mjs` does not count that branch as a clash, and the brief names it, so the session's hand-over rebases on it (hand-over already allows a brief to name another branch to start from). At release the piece it builds on merges first. Before the session starts, the approved design doc and its mockup are committed on the piece's branch under `docs/superpowers/specs/`, the issue links the doc, and the brief names it. The design goes on the work branch, never on `main` ahead of the release.
5. **The work session plans.** It reads the design and writes its plan with `superpowers:writing-plans` under `docs/superpowers/plans/`, then shows Jason the plan and waits for his OK. It asks Jason nothing the design settled; where the design leaves open something that would change what gets built, it asks him. If the plan shows the piece is really two, it sends the release manager one line saying so before building, and the release manager splits it and starts the second session; that is the only new message between sessions.
6. **The work session builds** with `superpowers:executing-plans`, inline, test-first by `superpowers:test-driven-development` for every task. It may use helper agents inside the session; it starts no other session. It does no per-task review and skips executing-plans' final whole-branch review: review happens at release (step 9).
7. **Testing follows the toolkit.** Test-first runs the one new test twice, failing then passing: that is the method, not a suite run. Before hand-over the session runs only the tests for what it touched, once, as today, and the whole suite only if Jason asks. That overrides four superpowers steps: using-git-worktrees' baseline run, test-driven-development's "run the project's suite before done", executing-plans' "green suite" after a fix, and finishing-a-development-branch's full run.
8. **Hand-over** is `/devkit:hand-over`, never `superpowers:finishing-a-development-branch` (no merge menu, no pull request). The note names the design and plan files.
9. **The release**, as today, with one addition: in a full project the one review pass (`/code-review` and `/security-review`) also gets each piece's design doc and reports what was not built as designed. Serious findings are fixed on the candidate, the rest become issues. A light project still has no review. The whole check still runs once.

## Where each superpowers skill sits

| Skill | Where | How |
|---|---|---|
| brainstorming | release session (one session in a basics project) | as written, except: questions as decision cards, mockups as in step 3, the design doc goes on the work branch |
| writing-plans | work session | as written; its "which way to build?" question is answered by the brief: inline |
| executing-plans | work session | inline, no final whole-branch review; its stop-and-ask rules stand |
| test-driven-development | work session | as written, except the whole-suite run |
| verification-before-completion | work session | as written; the evidence is the tests it ran |
| systematic-debugging, dispatching-parallel-agents, receiving-code-review | anywhere they fit | as written |
| subagent-driven-development | not used | its per-task review is a second review round |
| requesting-code-review | not in work sessions | the release's one pass is the review |
| using-git-worktrees | skips itself | it already sees the toolkit's worktree; its baseline suite run is not done |
| finishing-a-development-branch | never | `/devkit:hand-over` does this |

## Small work and other ways in

- In a managed project every piece gets a design doc before its session starts, even a one-line fix, a patch, or the toolkit or package update the audit asks for: for those it is the short one, a line or two of what was already said, with no extra conversation. `start-work.mjs` there takes the design and will not start a piece without one.
- Brainstorming ends early only when Jason says so in his own words ("just dive in"); then the design doc says that and holds what he asked for.
- `/devkit:improve-toolkit`, run from any project's session, follows the basics chain below inside that session, and its step 5 runs only the tests for what it touched instead of the whole `npm test`, by Jason's testing decision. The toolkit's release manager still runs the whole check once at release.

## A basics project

There is no release manager, so the one session does it all in order: `/devkit:start-feature` sets up the work, then brainstorming, the approved design doc (committed on the branch), the plan and its OK, test-first building, and `/devkit:hand-over`, which ships on Jason's yes. Brainstorming's own rule covers a fix where everything is in the request: do it and say what was done.

## The audit and plugins the desktop app turns on

`scripts/audit.mjs`'s `plugins` check reads only `enabledPlugins` in `~/.claude/settings.json`. Plugins the desktop app loads from Jason's account live elsewhere: on this Windows machine under `%LOCALAPPDATA%/Claude-Data/<id>/rpm/`, with a `manifest.json` listing them and each plugin's `.claude-plugin/plugin.json` naming it. feature-dev is on there today and the audit says "none of them on". The check must see those plugins too, and say it could not tell, rather than "none on", when it cannot read them.

Seen on this machine on Dec 10: when Jason turned feature-dev off, it left `manifest.json` (which now lists seven plugins, updated 19:19 UTC), so the manifest is the list of what is on. A session that was already running keeps a plugin until it restarts. There is nothing turned on to test the "on" case against now, so its test uses a fixture shaped like a manifest entry (`displayName`, `marketplaceName`).

Not verified: the layout is the desktop app's own and undocumented, and where it lives on a Mac. The check never fails a project for it; it says what it could not read.

Jason has turned feature-dev off himself; the toolkit only reports it.

## What changes, by file

- `templates/work-brief.md`: the work session's chain (read the design, plan and get Jason's OK, build test-first inline, the testing overrides, never finishing-a-development-branch, hand over), in place of "Build. Do not ask leave to start."; names the design file.
- `scripts/start-work.mjs`: whatever it needs to put the design doc and mockup on the branch and name them in the brief, and to cut a piece from another piece's handed-over branch without calling that branch a clash.
- `skills/release-manager/SKILL.md`: design each piece with Jason, the one others need first, and set each up as soon as its design is approved; a piece that builds on another waits for its hand-over; the design goes on the branch; at release the pieces merge in the order they build on each other; the review pass reads the designs.
- `skills/start-feature/SKILL.md`: the basics chain; "started from a brief" reads the design and plans first.
- `skills/hand-over/SKILL.md`: never finishing-a-development-branch; the note names the design and plan.
- `skills/ask/SKILL.md`: the picked mockup is saved next to its design doc; an open "describe it" question is one plain line with no options, and the card is for every question that asks Jason to choose (its "never a question with no alternatives" gets that exception).
- `skills/improve-toolkit/SKILL.md`: the basics chain, and only the tests for what it touched.
- `STANDARD.md`: the rules above, one sentence each with its why, in the standard's style, including the exception to "cut from `origin/main`" for a piece that builds on another.
- `templates/claude-md-section.md`: the core of it for cloud sessions, if it fits.
- `scripts/audit.mjs`: the plugin check above.
- `test/`: a test for each change, in the style of `test/skills.test.mjs` and `test/start-work.test.mjs`.

## Decisions, and whose they are

- Design in the release session before work sessions start: Jason.
- The toolkit's testing rules win: Jason ("I don't want to go back to the multiple times of testing").
- Review: one pass at release, full projects only, plus the design check: Jason.
- Small visuals in the chat; big features on a private page: Jason, after seeing one example both ways.
- Open "describe it" questions come as one plain line, without a card; every choice is a card: Jason.
- Each piece's work session starts as soon as its design is approved, because some pieces build on others: Jason (he first picked "all designs first", then changed it).
- A piece that builds on another waits until that one is handed over and is cut from its branch: Claude's call, from Jason's "finish one thing before something else uses it".
- The picked mockup saved next to the design doc: Claude's call, put to Jason and not objected to.
- Build inline with no per-task or branch review: Claude's call, following from Jason's review decision.
- The design doc committed on the work branch, not on `main`: Claude's call.
- One line to the release manager when a plan shows its piece is two: Claude's call, from Jason asking whether the plan should decide on more sessions.
- Fixing the audit's plugin check: Claude's call (a bug).
- Every managed piece has a design doc, short for small work; `start-work.mjs` requires it: Claude's call, from Goal 1.
- improve-toolkit follows the basics chain and runs only its touched tests: Claude's call, from Jason's testing decision.

## Left to the builder

The exact wording of every skill, brief and standard line; how `start-work.mjs` takes the design and mockup; how the audit reads the desktop app's plugins; which tests; how to stay inside the size limits.
