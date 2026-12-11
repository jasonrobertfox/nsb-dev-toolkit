# The devkit standard

Every one of Jason's software projects works the same way, and every devkit skill points here instead of repeating these rules. Each rule is one sentence; the line in italics after it is why. Read as a file, `${CLAUDE_PLUGIN_ROOT}` below is the folder that holds this file and `${CLAUDE_PLUGIN_DATA}` is the `--data` folder your skill or brief names: fill both in before running a command from here.

## Branches

- `main` is what is live, or what goes live at the project's ship step.
  *One branch always tells the truth about what users have.*
- Work happens on `feat/<issue>-<few-words>`, `fix/<issue>-<few-words>` or `chore/<issue>-<few-words>`, cut from the project's base, `origin/develop` in a managed project and `origin/main` in a basics one (or from the piece it builds on, see Designing and building), in its own git worktree (a second checkout of the same repo in its own folder).
  *The name says what kind of work it is and which issue it answers, and the worktree keeps sessions out of each other's files.*
- In a managed project finished work comes together on `develop`: the release manager merges each piece as it is handed over and pushes `develop` only once the whole check has passed on it, so `origin/develop` is always known good, new work is cut from it at once, and a release is `develop` going into `main`.
  *Finished work has a shared place to land before it is released, and starting work never waits on a test run.*
- A host that deploys from a long-lived branch deploys from `production`, never from a branch named `release`.
  *A branch named `release` is easily confused with a release.*

## Versions

- A version is `vMAJOR.MINOR.PATCH` (Semantic Versioning): a release takes the next minor number and a patch the next patch number.
  *The number says what kind of change shipped.*
- A new project starts at `v0.1.0` and stays at v0.x until Jason calls it 1.0.
  *1.0 is a promise to users, and only Jason makes it.*
- Every shipped version is a git tag on the commit that shipped, and `scripts/next-version.mjs` works out the next number from the latest tag.
  *The tag is the one record every project has, with or without a `package.json`.*
- Where the project has a `package.json`, its version is set to the number being shipped.
  *The app and the tag then agree on what is running.*

## Patches

- A patch is a small fix that is not risky, made a patch by Jason as it is planned: it is cut from `origin/main` (`start-work.mjs --patch`), never from `develop`, goes from its `fix/` branch to `main` on Jason's yes with no milestone, and straight after it ships the release manager merges `main` into `develop`, checks it and pushes it, even while a release is being put together.
  *A small fix should not wait for the next release or carry unreleased work with it, and `develop` never loses it.*
- A patch takes the next patch number, and its issue closes when it ships.
  *The live version moving, for example to v0.46.1, is the record of the patch.*
- Each project says what can never be a patch, and by default that is a database change or a change to how the project deploys.
  *Those carry the risk that a release's checks are there to catch.*
- In a managed project the release manager ships patches too, and a feature session never does.
  *Only one session ships, so no two ever collide.*

## Issues, milestones and labels

- Every piece of development work has a GitHub issue in its repo, made by `/devkit:start-feature`, the bug button or the Keep sweep (a later step, not built yet), so Jason never files one by hand.
  *The issues are the record of what was asked for and what shipped.*
- In a project that ships `full`, a milestone is a release, named like `v0.47.0`: an issue in it goes out in that release, and an issue with no milestone is not scheduled yet.
  *Anyone can see what the next release holds without asking.*
- An open issue carries one status label at a time, one of `planned`, `building`, `to-look` (something waits on Jason to look at: a plan, a prototype, a screen he asked to see) or `finished` (on `develop` and checked, its session closed), and `scripts/labels.mjs` makes them in a repo.
  *Where each piece of work stands is visible on GitHub, in the three words Jason uses: building, finished, live.*
- A closed issue means shipped: the ship closes its issues, and nobody closes one by hand.
  *An issue closes when its fix is live, not when a branch merges.*
- In a project that ships `full`, the milestone's description holds the release's running notes: the merge order and the shared numbers handed out.
  *A new release manager reads GitHub, not a hand-over file.*
- A commit message is one plain sentence saying what changed, and a commit that fixes an issue ends with its own line `Reports: #n`.
  *The line ties the work to its issue without closing it.*
- A commit or pull request never uses GitHub's closing words ("fixes #n", "closes #n").
  *Those close the issue on merge, before the fix is live.*

## Sessions

- A feature session is titled `#<issue> <few words>`, the release manager `Release manager (vX.Y.Z)`, and each project has one sidebar section.
  *Jason can find any session at a glance.*
- Every session starts with a line giving the project's level and how it ships, which session holds the release manager role, the open release, the work in flight, and the session's own id.
  *A session knows where it stands before it changes anything.*
- Sessions are remote controllable by default, and a project never sets `remoteControlAtStartup` to `false`.
  *Jason follows and steers sessions from his phone or claude.ai.*
- The switches that turn it on live on this computer, not in a project: the desktop app's "Connect new sessions to Remote Control", and `remoteControlAtStartup: true` in `~/.claude/settings.json` for sessions started in a terminal.
  *A project's own settings can only turn it off.*
- In a managed project a work session never pushes `main` or `develop` and never ships; in a basics project the one session ships its own work.
  *Shipping belongs to one session, so releases never collide.*
- A work session finishes what it finds: a fault or loose end in what it builds is part of its piece, fixed there even outside its area, which is where it starts, not a fence; a GitHub issue is only for what Jason himself sets aside or a different feature that needs its own design, asked of him first, and never filed to avoid finishing.
  *A loose end filed instead of finished is one more thing for Jason to reassess and remember.*
- A work session's hand-over note is its only message to any session: a file outside its area it touches, a plan that is really two pieces says so to Jason when he reads it, the release manager resolves any clash at merge, and shared numbers come with the work, noted on its issue.
  *Every message between sessions costs both of them.*
- A batch is one session, one branch and one area of the app, answering one or several issues: the branch is named for its lead issue, every commit names the issue it answers, and the hand-over note lists them all.
  *One session per area keeps sessions from talking across each other.*
- `node "${CLAUDE_PLUGIN_ROOT}/scripts/overlap.mjs" --cwd .` lists every other unfinished branch, the files it touches and which of them this branch touches too; `scripts/start-work.mjs` names the same when work is set up and goes on, the release manager resolving any clash at merge.
  *Overlap is seen early, and starting work never waits on it.*
- A session claims its area on the board at start with `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" claim`, and reads the board (`work.mjs list`) before touching a file outside that area.
  *Every session sees what the others are working on, even before their first commit.*
- The release manager merges and checks only work marked handed over on the board, never work in progress, and in a managed project it merges each piece into `develop` as it is handed over, with no yes from Jason, several waiting notes together in one check.
  *A branch that is still changing is not ready to be tried, and a finished one should not wait for the rest.*
- When every task in its plan is done and the tests for what it touched pass, a work session hands over by itself with `/devkit:hand-over`, with no "done" from Jason: it rebases on the base its brief names (`origin/develop` in a managed project, `origin/main` in a basics one or for a patch, or the piece it was cut from), runs only the tests for what it touched, once, pushes its own branch, sends its one note and tells Jason so in a line or two.
  *The release manager receives a branch that is current, hand-over goes one way, and nothing waits on Jason until the ship.*
- A work session never asks leave to start, only Jason's OK on its plan, and a conflict at merge is the release manager's to resolve; where it cannot tell what the work intends, it asks Jason.
  *Nobody waits on a session that has moved on.*
- A session finishes on the rules it started with, and a new session has the latest; when Jason says "refresh yourself", a session re-reads the standard and its skills with `/devkit:refresh` and follows them from then on, redoing nothing.
  *A toolkit release reaches every new session without Jason explaining it, and stops no session mid-work.*

## Dev servers

- A session starts no dev server by itself and never asks to; when Jason asks to look at a piece before it is finished, its session starts one for its own worktree on the port `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"` gives it, gives him the address, stops it when it hands over, and only where `devServer.oneAtATime` is true says in one line that the preview is the one server.
  *Jason looks at built work when he chooses, and is never asked about a server.*
- Each folder's dev server runs on its own port, unique across every project and given back when its worktree is swept, as `PORT` in its environment and in place of `{port}` in `devServer.command`, and a session stops only a dev server it started.
  *Several dev servers run at once, and none stops another session's or another project's.*
- A managed project has one preview, run by the release manager from its develop checkout and restarted as each piece is finished, or its `preview` address where `develop` deploys by itself; what Jason finds there becomes a piece of its own.
  *Jason looks at built work in one place, and it always shows `develop`.*

## Designing and building

- Every piece has a design doc Jason approved before its work session starts, short for small work (a line or two for a one-line fix or an update): in a managed project the release manager designs it with him by `superpowers:brainstorming` in the release session, in a basics project the one session does, and it is committed on the piece's branch under `docs/superpowers/specs/`, never on `main` ahead of the release.
  *We build once we know what we are going to build.*
- A work session writes its plan with `superpowers:writing-plans` under `docs/superpowers/plans/`, its tasks grouped into lanes where they split, and writes no code until Jason approves it, asking him nothing the design settled.
  *Jason sees how it will be built before any of it is, and the panel shows a bar for each lane as it is built.*
- It builds inline with `superpowers:executing-plans`, test-first with `superpowers:test-driven-development`, task by task, with no review per task or per branch: the release's one review pass reads each piece's design.
  *One review with the design in hand finds what more rounds would.*
- Where a superpowers step clashes with the toolkit, the toolkit wins: no whole-suite run (using-git-worktrees' baseline, test-driven-development's, executing-plans' or finishing-a-development-branch's), no second worktree, and `/devkit:hand-over` in place of `superpowers:finishing-a-development-branch`.
  *Superpowers brings the method; the toolkit already owns testing, worktrees and shipping.*
- A piece that builds on another waits until that one is handed over and on `develop`, and is cut from `origin/develop` like any other; only one that cannot wait is cut from the other's pushed branch (`start-work.mjs --from`), and that one merges first.
  *One thing is finished and checked before something else uses it.*

## Asking Jason

- Every question that asks Jason to choose or for his feedback comes as one decision card, one at a time, made as `/devkit:ask` says: the question, the problem, two to four lettered alternatives, the recommendation with its evidence, and a button for each; a question asking him to describe something in his own words is one plain line, with no options.
  *Jason reads every question the same way and decides from what was found, not from a guess.*
- A screen's mockup is made on the design canvas from the project's own look (its stylesheet, fonts, components and real content, written down once per project as a design system), a screen that exists copied, then changed, its alternatives side by side; a big feature is a clickable canvas Jason can open on his phone; a new screen or component is a prototype in the project's own code first; what is not a screen is drawn in the chat; nothing is ever drawn in ASCII art.
  *He looks at screens rather than reads about them, often from his phone.*

## The two levels

- A project's level is the `level` in its settings file, `.claude/dev-toolkit.json`: `basics` or `managed`.
  *Every skill and hook reads the same answer.*
- At basics, from the first commit, a project has its repo on GitHub, the settings file, the labels, tags, branch and session names, an issue per piece of work, the bug button if it is a web app, and its Keep efforts named.
  *The record starts on day one and costs nothing to keep.*
- At basics there is no release manager, and the one session ships its own work on Jason's yes.
  *A single session cannot collide with itself.*
- At managed, once two sessions run at once or the project has real users, a release manager session does all the shipping, and after each ship the sweep removes what shipped (see Cleanup).
  *Parallel work needs one place where it comes together.*
- The level decides who ships; the separate `shipping` setting, `light` or `full`, decides how heavy a ship is (see Shipping).
  *A project can have many sessions and still no outside users.*
- Jason moves a project to managed by saying "start a release manager", and the toolkit only suggests it, at session start, when two worktrees hold unmerged work.
  *How a project is run is Jason's call.*
- Before a project is on GitHub its work needs no issue, and once it is, `/devkit:start-feature` makes the issue itself without asking.
  *A new idea's first hours should not wait on paperwork.*
- `/devkit:adopt` brings a project up to the standard, and `scripts/audit.mjs` checks a project against it without changing anything; `/devkit:adopt` always brings a project in at `basics`, and Jason turns on the release manager afterwards by saying "this is the release session" in a new session.
  *Every project can be measured the same way.*

## The release manager

- In a managed project only the release manager pushes the live and integration branches (`main`, `develop` and `production`), merges pull requests (`gh pr merge`), or runs the project's ship commands, and a guard stops any other session that tries.
  *One session ships, so nothing reaches users by accident.*
- One session holds the role at a time, recorded by `scripts/role.mjs`, and a resumed session whose id changed retakes it with `/devkit:release-manager`.
  *The guard needs to know which session may ship.*
- In a managed project work starts at the release manager: Jason plans and designs each piece with it, and it sets up each batch with `scripts/start-work.mjs` and starts the batch's session, or gives Jason the folder and the brief to paste.
  *One session sees all the work, so no two batches claim the same files.*
- The release manager starts no new feature work: it is a work coordinator and planner that changes a project's files itself only to resolve merge conflicts, to fix what the whole check breaks on `develop` at a merge (and, in a full ship, what its one review pass finds serious), and to write the version commit, and every other change, a one-line fix from the preview included, is a piece with its own issue, branch and session.
  *The work happens in the pieces' branches, where it is designed, tested and seen (Jason: "not trying to do the work that an issue encapsulates").*
- The release manager brings `main` up to `origin/main` before it starts, and `develop` up to `origin/develop` in its own checkout of it (`.claude/worktrees/develop`, made by `scripts/develop.mjs`) before it merges anything, by fast-forward only, never by stash, reset or force.
  *Work starts from the latest code.*
- The release manager starts each release by checking, with `scripts/audit.mjs`, that the project is on the latest release of each shared NSB package (`nsb-feedback` among them), and plans bringing up what is behind as a piece of the release, on Jason's yes; the toolkit's own `CLAUDE.md` section it brings up on `develop` with `scripts/refresh.mjs`, one plain commit that rides with the release.
  *Every project stays on the newest shared parts, and an update is checked like any other piece.*
- The release manager hands out shared numbers when it plans the work, noted on the issue.
  *Two sessions picking the same number break each other.*
- On each hand-over it merges the piece into `develop`, runs the whole check, fixes what breaks, and only then pushes `develop`, labels the issue `finished`, closes the piece (its session archived, its worktree, local branch and branch on GitHub removed with `cleanup.mjs --branch`, its entry off the board), restarts the preview, updates the project's roadmap where `scripts/roadmap.mjs` names one, and tells Jason "#n finished."; when every planned piece is on `develop`, or when Jason says, it proposes the release, puts it together as the Shipping section says, and asks Jason "Ready to release?".
  *A finished piece leaves nothing for Jason to tidy, and nothing finished is left behind without him knowing.*
- It archives other sessions only on Jason's word, so it asks him once, as it plans a release, whether it may close sessions and remove worktrees as pieces finish, and his yes stands for that release session.
  *The app lets one session archive another only when Jason says so.*
- It writes to Jason only when it needs him, when a piece is finished, or when something failed, and on a status event or a note that needs nothing from him it does its work and writes nothing.
  *Every line Jason reads is worth reading.*
- It ships the way the Shipping section says for the project's `shipping`, and after a light ship only what follows every ship comes next: the GitHub release with its notes, the issues closed, and the closing question, whose yes sweeps up and refreshes the dashboard.
  *A light ship takes minutes, not an afternoon.*
- After each ship, and whenever Jason asks, the dashboard is refreshed: one private page, "Development standing", rebuilt whole from every project by `/devkit:dashboard`.
  *Where everything stands is one look away, and no session overwrites another's part.*
- Once a release has shipped, it asks Jason one closing question, close and clean up or close and start the next release, and his one yes does it all: the release's work sessions archived (most closed as they finished), the sweep of what is left here and on GitHub, the dashboard, one line to each Keep effort, and for the next release a fresh release manager session, detached, while this one stops shipping and is archived.
  *A finished release takes one yes to close, and the next one starts with a clear head.*
- A change to the toolkit itself, from any project, goes through `/devkit:improve-toolkit`, and asks nothing of a project: a setting it adds has a default, and one it drops is ignored, so no project's settings file changes for a toolkit release.
  *Every project gets the same fix.*

## Shipping

- A project's `shipping` in its settings is `light` (the default, and every new project) or `full`, and only Jason moves a project to `full`, normally when the first outside user arrives.
  *Small apps keep their speed; only what other people use gets the robust process.*
- Every project names `commands.check`, and `commands.ship` where it has one; a full project must name `commands.ship` and `commands.rollback`; with no ship command, the session asks Jason how the project ships; on Windows these commands run under `cmd.exe`, so they must not need Git Bash.
  *The order and the names are standard, the weight is the project's, and the toolkit never adds a step to a ship command or replaces it.*

A light ship, which is a fix as the next patch or a feature as the next minor (a release of `develop` holding any feature is a minor), by the release manager or, in a basics project, by the one session:

1. Run the whole check once with `check.mjs` (see Checking), on what ships: `develop`, whose receipt from its last merge makes this free, a patch rebased on `origin/main`, or in a basics project the branch rebased on `origin/main`.
2. Jason's yes.
3. Merge the branch into `main` and set `package.json`'s version to the one being shipped where there is one, committed; in a managed project the version commit goes on `develop` and you fast-forward `main` to `develop`, never forced; then push `main` (and `develop`) and run `commands.ship`.
4. See that it is live; where the project ships through a GitHub workflow, the release manager opens the repo's Actions page for Jason to watch the deploy.
5. Tag the version with the number from `scripts/next-version.mjs`: a fix is the next patch, a feature the next minor.
6. Publish a GitHub release for the tag, with notes written by `scripts/release-notes.mjs` from the shipped commits.
7. Close the issues the shipped commits name, with the version.

A full ship, in this order:

1. `develop` is the candidate, under a milestone named for the release: nothing more is merged into `develop` until the ship, and hand-overs that arrive wait.
2. Every piece was merged into it as it was handed over, the release manager resolving any conflict.
3. `/code-review` and `/security-review` read the release, `origin/main..develop`, in one pass, with each piece's design doc, and say what was not built as designed; fix what is serious on `develop` and file the rest as follow-up issues.
4. The whole check, once, on `develop` after the last merge and fix (see Checking), free while its receipt stands; fix what breaks, on the candidate.
5. The project's own staging and soak rules, run on `develop`, with `commands.rollback` named.
6. Jason's yes, then light steps 3 to 7, step 3 fast-forwarding `main` to `develop`.

- No skill or script makes a light project do a full step, `/devkit:adopt` never raises a project's weight, and urgent fixes in a full project take the patch path.
  *A step the project did not choose is only delay.*

## Checking

- The whole check always runs through `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, never the raw `commands.check`.
  *It keeps a receipt for the exact code and command it ran, every tracked and untracked file as it stands.*
- Asked again on the same code, it gives the receipt at once; receipts are shared by every session and worktree, so a fast-forward merge is checked for free and a real merge or rebase earns a new run.
  *A check that passed on exactly this code is not run again, by anyone.*
- A work session runs only the tests for what it touched, once, and never the whole check unless Jason asks, not even before handing over; the one session of a basics project runs it once when it ships.
  *Each run is earned by a change, and the whole suite belongs to the code that ships.*
- Testing is local, and the whole check runs on what will ship, in a clean checkout (nothing uncommitted): in a managed project on `develop` after each merge, before `develop` is pushed; and always once, on the candidate, before `main` is pushed, even where the ship command or a workflow runs the checks again after the push, free when the receipt from `develop`'s last merge stands; a fix after a failed check earns the next run and nothing else does, and it never checks work still in progress.
  *`origin/develop` stays known good, one clean run on what ships says everything more runs would, and a failure found after the push is already on `main`.*
- A flaky test is fixed, or skipped with an issue filed for it and named in the skip: never rerun until green, and never `--again` to get a pass.
  *A test that passes on the second try has said nothing.*
- Review is one pass: what is serious is fixed on the candidate, and everything else becomes follow-up issues, not more rounds.
  *Each round finds less and holds the release longer.*
- Releases are small: when planning a piece would take the batch past about three pieces, the release manager says so, and Jason decides.
  *A small release is quick to check and to undo.*
- A release is what is on `develop`: what is merged in ships together, and a piece Jason wants held back is not handed over until he says.
  *Finished work lands as it is done, and a release still costs one check and one ship.*
- Nobody runs the check "to be sure" or again because a subagent already ran it.
  *A second run on the same code says nothing new.*

## Cleanup

- Each piece is swept by itself as it is finished (`cleanup.mjs --branch`), and after a ship `/devkit:cleanup` sweeps up worktrees and branches whose work is already on the main branch or on `origin/develop`, never `develop` or its checkout, with a dry run first: after a release it is shown in the closing question, whose one yes covers the sweep and the merged branches on GitHub; a sweep Jason asks for by itself removes on his yes, and its merged branches on GitHub go only on a separate yes.
  *Finished work leaves no clutter for the next session to wonder about.*
- It counts a piece's `.superpowers/` folder as its own scratch, deleted with its worktree, and never removes a worktree with uncommitted changes, other files git ignores that are not rebuilt, or one an open session is using, never an unmerged branch, and never with force.
  *A sweep that could lose work would not be run, and a finished piece's plan ledger is in its commits.*

## Cloud sessions

- A cloud session does not get the plugin, so `/devkit:adopt` writes the core rules into the project's `CLAUDE.md` between `<!-- devkit:start -->` and `<!-- devkit:end -->`.
  *A cloud session reads `CLAUDE.md`, so the rules still reach it.*
- A cloud session works on its own branch, opens a draft pull request against the project's base (`develop` where it has one), and never merges it.
  *The work waits there for Jason's look and for whoever ships.*
