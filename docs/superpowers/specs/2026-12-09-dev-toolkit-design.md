# NSB development toolkit: design

December 9, 2026 · designed with Jason in chat · nothing built yet

## Intent and why

Jason runs several software projects at once, each with several Claude sessions working at the same time. A release manager practice grew up on the NSB portal (since Dec 4) and was copied by hand to the Timber Frame Analyzer (Dec 9). The copies already differ, and the other four projects have nothing.

He wants one toolkit every project uses: "a set of tools that are universal that we can use to streamline the development, naming of sessions, creation of features, avoiding overlap, batching release, all that type of stuff, and have a consistent development flow, especially for any new projects, because sometimes things start as a lark and then they quickly transform into something much bigger."

## Goals

1. One Claude plugin, installed once, working in every project.
2. In any project's session, "integrate our best practices toolkit and bring this project up to standard" does the whole job (Jason's words).
3. GitHub issues are the one record of development work. No second tracker.
4. Keep stays the easy place to drop requests and to-dos; the ones that are development work reach GitHub without Jason filing them.
5. One dashboard page in Claude showing every project: what is live, what is in the next release, where each feature stands.
6. The portal's branch model and version naming in every project.
7. The toolkit is easy to change from a session in any project (Jason: "expect that i'll modify it while working on any project").
8. Setting a project up suggests a deploy process for it.
9. The bug button (`nsb-feedback`) in every web app.

## Not goals

- Replacing a project's own deploy scripts. The portal's `patch`, `release` and `rollback` stay.
- A features file, a board, or classic Git flow with a `develop` branch.
- Changing Keep. The first build uses the Keep connector's tools as they are.
- Anything for a team (reviewers, assignments). There is one developer.
- Cloud sessions in the first build (see Not yet verified).

## What would make it a failure

- Meta work: Jason filing issues by hand, tagging things, or keeping a tracker current.
- A lark needing ceremony before its first commit.
- A session rewording, removing or checking Keep items that aren't development work.
- Anything reaching production without Jason's yes.
- One toolkit change quietly breaking every project.

## Constraints

- Windows 10, Git Bash and PowerShell, Node on every machine, `gh` signed in (repo and workflow scopes).
- The projects differ: a Node monorepo (portal), a static Vite site (Analyzer), Next.js on Railway (Wabi-sabi), Python (DJ track prep), iOS apps with an API (Keep, Autogram). So the toolkit's scripts use only Node, `git` and `gh`, and each project names its own commands.
- Sessions run side by side in git worktrees. The app lets a session set titles, file sessions in sidebar sections and message other sessions. Nesting one session under another is Jason's own click.
- A Claude page cannot read GitHub by itself: a session rebuilds and republishes it.
- Git cannot hold a branch named `release` and a branch named `release/v0.53.0` in one repo.

## Approaches considered

1. **A Claude plugin in its own repo. Picked by Jason.** One install serves every project, one fix fixes them all, and a lark has it on day one. The cost: a bad change reaches every project, so the plugin has versions and a changelog of its own.
2. **Files copied into each repo.** Self-contained, but copies drift. That is already happening with the two hand-copied release manager notes.
3. **An npm package like `nsb-feedback`.** Fits scripts on Node projects; cannot carry session rules and doesn't fit the Python or iOS projects.

## The standard every project follows

### Branches (the portal's model, picked by Jason)

- `main` is what is live, or what goes live on the project's ship step.
- Work happens on `feat/<issue>-<few-words>` or `fix/<issue>-<few-words>`, off `origin/main`, in its own worktree.
- A release is assembled on `release/vX.Y.0` from the branches handed over, and reaches `main` on Jason's yes.
- **My call:** where a host deploys from a long-lived branch (the Analyzer and Wabi-sabi use one named `release`), that branch is renamed `production`. It removes the clash with `release/vX.Y.0` and reads plainly. The rename touches the host's settings, so it happens during adoption on Jason's yes.

### Versions

- Semantic Versioning, `vMAJOR.MINOR.PATCH`. A release is the next minor, a patch the next patch, v0.x until Jason calls 1.0. A new project starts at v0.1.0.
- Every shipped version is a git tag on the commit that shipped. The tag is the record every project shares.
- The portal's API keeps numbering its own deploys; elsewhere the toolkit works out the next number from the latest tag and writes it to `package.json` where there is one.

### Patches

The portal's rule (its design study 52), made general. All of this is my call.

- A patch is a small fix that is not risky. It goes from its `fix/` branch to `main` on Jason's yes with no release branch, takes the next patch number and gets no milestone. Its issue closes when it ships.
- Each project says what can never be a patch. The portal already does (a database change, money, client email, signing in, a package, the shipping itself). The default elsewhere: a database change or a change to how the project deploys.
- In a managed project the release manager ships patches too. A feature session never ships.
- The dashboard's "next" is the open milestone with the lowest version. A patch shows as the live version moving, for example v0.46.1.

### Issues, milestones, labels

- Every piece of development work has an issue in its repo. It is made by the start-a-feature step, the bug button, or the Keep sweep. Jason never has to file one.
- A milestone is a release: `v0.47.0`. An issue in the milestone is going out in that release. No milestone means not yet scheduled.
- One status label at a time: `planned`, `building`, `to-look` (waiting on Jason's look in development), `handed-over`, `in-release`. Closed means shipped. The labels `nsb-feedback` already uses stay.
- The milestone's description holds the release's running notes: merge order and numbers handed out. This replaces the long paragraph in the portal's memory note, and a new release manager reads GitHub, not a hand-over file.
- Commits name what they fix on a `Reports: #n` line. The release closes the issues; nobody closes one by hand.

### Sessions

- A feature session is titled `#<issue> <few words>`. The release manager is `Release manager (vX.Y.Z)`. Each project has one sidebar section.
- Sessions are remote controllable by default, so Jason can follow and steer any of them from his phone or claude.ai (Jason, Dec 9). Two switches decide it, both on this computer and neither in a project: the desktop app's "Connect new sessions to Remote Control" (on today), and `remoteControlAtStartup: true` in `~/.claude/settings.json` for sessions started in a terminal. A project's own settings can only turn it off (`remoteControlAtStartup: false`), so the standard is that no project does, the audit checks it, and `adopt` says where the switches are. Cloud sessions are separate and already reachable from claude.ai.
- A feature session never pushes `main` and never ships. It asks the release manager for anything shared (a migration number, the dev server). When Jason OKs the work it rebases, runs the project's checks, pushes its branch and hands over.

### Two levels (my proposal)

- **Basics, from the first commit:** the repo on GitHub, the settings file, labels, tags, branch and session names, an issue per piece of work, the bug button if it is a web app, its Keep efforts named. With no release manager, the one session ships its own work on Jason's yes.
- **Managed, once two sessions run at once or the project has real users:** a release manager session does all the shipping, and cleanup runs after each ship. Turning it on is one setting. The level says who ships. How heavy a ship is, is a separate setting (next section).
- **Who moves a project up:** Jason, by saying "start a release manager". The toolkit only suggests it, at session start, when it sees two worktrees holding unmerged work.
- **A lark's first hours:** before the project is on GitHub it needs no issue at all. Once it is, `start-feature` makes the issue itself, without asking.

### How heavy a ship is: light or full (Jason, Dec 9)

Jason: small apps must not lose their speed; only what other people use, mostly the portal, gets the robust process. So the toolkit standardizes the order and the names of testing and shipping, never the weight. A second setting, `shipping`, says which way a project ships. It is separate from the level: the Analyzer has several sessions at once (so a release manager) and no outside users (so it ships light).

- **Every project, both ways:** one check command and one ship command, named in the settings (`commands.check`, `commands.ship`) and the project's own. The order is always: run the check, Jason's yes, run the ship command, see that it is live, tag the version, close the issues. The toolkit never adds a step to a project's own ship command and never replaces it.
- **Light (the default, and every new project):** exactly that order and nothing more. No release branch, no milestone, no staging step the project does not already have, no review pass required, no batching required. A fix ships as the next patch version and a feature as the next minor, each on its own if it is ready. With a release manager, handed-over branches are merged into `main` one at a time and shipped; without one, the session ships its own work. Minutes, not an afternoon.
- **Full (the portal today):** work is batched on `release/vX.Y.0` under a milestone; the handed-over branches are merged one at a time and the check runs once, after the last; `/code-review` and `/security-review` read the release before it ships; the project's own staging and soak rules apply; a rollback command is named and required; urgent fixes take the patch path.
- **Who moves a project to full:** only Jason, by saying so, normally when the first outside user arrives. `adopt` records how a project ships today and never raises its weight. The audit does not mark a light project down for having no milestone, staging or rollback command.
- **Where each project starts (my call, for Jason to correct):** the portal is managed and full; the Analyzer is managed and light; everything else is basics and light.

### Checks run once (Jason, Dec 9)

Jason: portal sessions run the tests three and five times in a row, and it makes everything take forever. The rule: a check that passed on exactly this code is not run again, by anyone.

- **One way to run the check:** `check.mjs` runs the project's `commands.check` and keeps a receipt for the exact code it ran on (every tracked and untracked file as it stands, not just the last commit) and the exact command. Asked again on the same code, it prints the receipt and returns at once without running anything. Skills call `check.mjs`, never the raw command.
- **Receipts are shared** by every session and worktree of the project. A branch that passed in its own session and is then merged as a fast-forward is the same code, so the release manager's check is instant. A real merge or a rebase makes new code, and the check runs: that run is earned.
- **A failure is remembered too.** Asked again on the same failing code, it says so and does not run unless told to with `--again` (for a flaky test). No retrying without a change.
- **When the check runs (superseded in part by "Five rules" below):** a work session runs only the tests for what it touched, once, and never the whole check; whoever ships runs the whole check once on the code that will ship, free if nothing changed. In a full project that is once after the last branch of the batch is merged, not after each merge; if it fails, the branches are tried one at a time to find which one. Never on work that has not been handed over. Never "to be sure", never because a subagent already ran it and the parent wants its own run, and not separately when the project's ship command runs the checks itself.

### Batches, overlap and one-way hand-over (Jason, Dec 9)

Jason: the portal's sessions talk across each other and overlap; he wants one session per batch of feature work, handed to the release manager for integration.

- **A batch is one session, one branch, one area of the app,** answering one or several issues. The branch is named for its lead issue; every commit names the issue it answers; the hand-over note lists them all.
- **Overlap is shown, not discovered at merge.** `overlap.mjs` lists every other unfinished branch and the files it touches, and which of them this branch touches too. `start-feature` runs it before the work begins (against the area the work will touch) and `hand-over` runs it before handing over. It reads local refs only and only reports; deciding what to do is Jason's.
- **Hand-over is one message, one way.** A batch session never asks leave to start and sends one note when Jason has OK'd the work. A merge conflict is the release manager's to resolve as part of consolidating; where it cannot tell what the work intends, it asks Jason.

### Who is working on what (Jason, Dec 9)

Jason: the portal's manager ran whole test suites while work was still in progress, and the sessions do not know what the others are working on.

- **A board every session can read.** `work.mjs` keeps, per project, one entry per piece of work in flight: the branch, the session and its title, the issues, the area it claims (folders or files), and whether it is `building` or `handed-over`. `start-feature` writes the entry before the first edit, so a session with no commits yet is still visible; `hand-over` marks it handed over; it leaves the board when its branch is merged or deleted.
- **Every session sees it at start.** The start line lists the work in flight (branch, area, state). `work.mjs list` prints the full board with the files each branch has actually changed and where two entries overlap.
- **The release manager acts only on what is handed over.** It reads the board, merges and checks handed-over branches only, and never runs a check, a build or a merge on work still marked `building`. In a full project it starts integrating when Jason says the batch is closed.
- **Local, not GitHub.** The board lives in the plugin's data folder, shared by all sessions on this computer, so reading it needs no network. The issue's status label stays the record on GitHub.

### Work starts at the release manager (Jason, Dec 9)

Jason: "i should be talking to the release manager about what work i'm gonna do and then it creates the work sessions and when the work is actually done in the session, it gets handed to the release manager for final integration."

In a managed project the release manager is the one session Jason plans with, and the only one that starts work:

1. **Jason says what he wants done.** The release manager splits it into batches, one per area of the app, and reads the board so no two batches claim the same files. Where two would, it says so and Jason decides: one batch, or one after the other.
2. **It sets each batch up in one step** (`start-work.mjs`): the issues, the branch off `origin/main`, the worktree, the entry on the board, and a written brief: the issues, the area the session owns, what done looks like, and the hand-over rule.
3. **It starts a session in that worktree with the brief** and the standard title, where it can start sessions; otherwise it gives Jason the folder and the brief to paste into a new session.
4. **The work session builds, in its area only.** It does not ask leave, it does not run the whole check while building, and it messages the release manager for one thing only before it is done: needing a file outside its area.
5. **When Jason has looked and said OK, the session hands over** with one note. The release manager integrates, checks, and ships, as above.

The release manager starts no new feature work itself; the final adjustments and bug fixes of consolidating a release are its own (see "Five rules"). A session Jason opens himself in a managed project is told at start to take its work to the release manager; if he tells it to go ahead anyway, `start-feature` runs the same one step and puts the work on the board. In a basics project there is no release manager and `start-feature` works as before.

### Five rules for testing, review and release size (Jason, Dec 9)

Jason got the portal to agree to these and wants them as the standard. They replace anything above that says otherwise.

1. **On a feature branch: run only the tests for what you touched, once.** A work session never runs the whole check, not even before handing over.
2. **On the release candidate: run the full suite once, locally.** The release manager runs `check.mjs` once, in a clean checkout of the candidate (nothing uncommitted). The receipt means it is not run again before the ship.
3. **A flaky test: fix it or set it aside with a note.** Never rerun until green. Setting aside means skipping the test with an issue filed for it and named in the skip.
4. **Review: one pass.** Fix what is serious; everything else becomes follow-up issues, not more rounds.
5. **Releases: smaller and more frequent,** not eight pieces in one. The release manager says so when a batch grows past about three pieces and proposes shipping what is ready.

**Testing is local (Jason, Dec 9: "i want to do most of the testing locally here to avoid github minutes").** The toolkit never relies on GitHub Actions, never adds CI to a project, never asks for more of it, and no skill waits on a CI run. An earlier version of this section moved the full suite to CI on every pushed branch; Jason rejected that as overcomplicated. If a project already has a CI workflow it stays as the project has it; `adopt` points out where it repeats the local check and asks Jason whether to keep it.

**Watching a ship (Jason, Dec 9: "when a release starts we should launch the github action page so we can see what is happening").** Where a project ships through a GitHub workflow, the release manager opens the repository's Actions page (`https://github.com/<owner>/<name>/actions`) for Jason as soon as it has run the ship command, in the browser it has, or gives him the link. It is for watching the deploy; nothing waits on it beyond the project's own `commands.live`.

And with them: **the release manager makes the final adjustments and bug fixes while consolidating a release.** Merge conflicts, what the one review pass finds, and what the full suite turns up are fixed by the release manager on the candidate, not sent back to the work sessions. It still starts no new feature work.

### The release manager

The portal's practice, made general: the only session that pushes `main` or ships; hands out shared numbers; lends the dev server; in a full project assembles the release branch (in a light one merges each handed-over branch into `main` and ships it); runs the checks; asks Jason about every finished branch that is not going; ships on his yes with the project's own command; confirms production runs it; tags; closes the issues; refreshes the dashboard; writes one line to the Keep effort; cleans up; then hands the role to a fresh session.

## The plugin

Repo `nsb-dev-toolkit` (private, on GitHub), cloned at `C:\Software Development\nsb-dev-toolkit`. Names are my call.

- **Skills:** `adopt` (bring a project up to standard, or start a new one), `start-feature`, `hand-over`, `release-manager`, `keep-sweep`, `dashboard`, `improve-toolkit`.
- **Scripts (Node, `git`, `gh`):** `audit` (a project against the standard), `standing` (one project's releases and features as data), `dashboard` (the page from every project's standing), `next-version`, `labels`, `release` (a general one for projects without their own), `cleanup`.
- **A session-start line:** the project's level, who holds the release manager role, the open release, and whether the project is behind the toolkit.
- **Templates:** the settings file, a `DEPLOYMENT.md` per deploy pattern, the short section for a project's `CLAUDE.md`.
- **The standard itself** as one page, and a changelog.

Each project carries one settings file, `.claude/dev-toolkit.json`: its name and repo, its Keep efforts, its level, its commands (check, ship, patch, roll back, the address that says what is live), anything it hands out by number (migrations, design studies), how its dev server runs, and the toolkit version it was last brought up to.

### Changing the toolkit from any project

A session in any project uses `improve-toolkit`: it makes the change on a branch in the toolkit's own repo (so two sessions never edit the same files), shows Jason, merges on his yes, raises the toolkit's version and notes in the changelog whether projects have to do anything. The toolkit is itself a basics-level project under its own standard. When a project is behind a change that needs action, its session-start line says so and `adopt` brings it up.

What stops one change breaking every project (my call): nothing is pinned, because Jason wants edits live. So before a toolkit change is merged, `improve-toolkit` runs the toolkit's own tests (its scripts run against throwaway repos) and runs `audit`, which only reads, against every adopted project. Every toolkit version is tagged, so putting the last good one back is checking out that tag in the clone.

### How it is installed (checked against the Claude Code docs, Dec 9)

- The local clone is added once as a **local directory marketplace** and the plugin installed from it for the user. A plugin installed that way loads in place from the clone, not from a copy.
- So an edit merged into the clone's `main` is live in every project at its **next session start**, or at once with `/reload-plugins`. No reinstall and no version bump is needed for it to load.
- Work on the toolkit happens on a branch in a worktree of the clone, so a half-finished change never reaches a running session; only what is merged into the clone's main checkout is live.
- The plugin is named `devkit` (my call), so its skills read `/devkit:adopt`, `/devkit:release-manager` and so on. The repo stays `nsb-dev-toolkit`.
- What the toolkit remembers on this machine (the sweep's seen list) goes in the plugin's own data folder, which survives updates. Nothing is written into the plugin's folder.
- GitHub holds the toolkit as its backup and history. A second machine would clone it and add it the same way.

## What it leans on, and what it steers away from

Jason asked whether official plugins, skills and connectors belong in this. The toolkit should call what already exists and build only what is his own. All of this is my call, from what is installed or in the official catalogue on this machine on Dec 9.

**Leans on:**

- **Superpowers** (installed): the design, plan, build and review steps for each feature, and its worktree handling. `start-feature` sets up the issue, branch and session, then hands over to it.
- **The built-in `/code-review` and `/security-review`:** the release manager's read of a release before it ships, beside the Codex second opinion Jason already asks for.
- **`claude-md-management`** (Anthropic, installed): `adopt` uses it to trim a project's `CLAUDE.md` once the shared rules live in the toolkit. The portal's is 112 KB.
- **`plugin-dev` and `skill-creator`** (Anthropic): for building and testing the toolkit's own skills and hooks.
- **The Railway and Netlify connectors** (connected): suggesting a deploy process and confirming what production runs.
- **The app's scheduled tasks:** the morning Keep sweep.
- **The app's pull request tools and the built-in `/ship` and `/steward`:** only for a cloud session's pull request. On this machine there are none.

**A guard, borrowed from how `hookify` works:** in a managed project, a hook stops a push to `main` or `production` from any session that does not hold the release manager role, and says who does. Today that rule lives only in a memory note.

**Steers away from:**

- **`feature-dev`** (Anthropic, installed): it does the same job as Superpowers. One flow, not two.
- **`commit-commands`, and the third-party `git-workflow-toolkit`** (installed): they write commit messages and advise branch strategies that differ from this standard. `adopt` points this out; turning a plugin off is Jason's to do.
- **GitHub's official connector:** `gh` already does everything the toolkit needs with nothing more to set up. Worth a second look only if a session without `gh` has to file issues.

## Bringing a project up to standard (`adopt`)

Triggered by Jason's sentence, in any project:

1. Find where the checkout stands (his global rule).
2. Audit: remote, branches in use, tags and versions, labels, milestones, how issues are used, how it ships today, the bug button, its Keep efforts, stray branches and worktrees.
3. Report one short table: the standard, this project, what would change, what stays. It includes a suggested deploy process.
4. On Jason's yes, make the changes on a branch with its own issue: the settings file, labels, the `CLAUDE.md` section, `DEPLOYMENT.md`, a tag for the live version, and the old memory notes replaced by a pointer. Anything outside the repo (host settings, a branch rename) is listed and done one at a time on his yes.
5. A release under way is never interrupted: the open work gets its labels and milestone, and the rest waits until it ships.

For a new project the same skill has nothing to audit: it makes the repo on his yes, starts at v0.1.0 and sets the basics.

### A new project in one step

Added Dec 9 (Jason: "it should also include a streamlined process for repo creation").

Saying "start a new project called X" is the yes for everything below; nothing more is asked. One command then makes the folder under `C:\Software Development`, starts git on `main`, writes the settings file at the basics level, the `CLAUDE.md` section, a `.gitignore` and a README, makes the first commit, creates the private GitHub repo and pushes, and adds the status labels. If Jason named a Keep effort it is recorded. The owner, the projects folder and "private" are the toolkit's own settings, set once.

### The GitHub key, set once

Added Dec 9 (Jason: "key integration for github issues (i don't want to have to do that every time its a huge pain)").

Today each app that files reports needs its own fine-grained token, made by hand in GitHub's settings and pasted into the host. `nsb-feedback`'s own guide calls this "The token, once per app".

The fix, my call: **one GitHub App of Jason's own**, allowed Issues and Contents only, installed on all his repositories so a repo made tomorrow is already covered.

- **Once, by Jason (about five minutes):** create the app from a link the toolkit prepares, install it on all repositories, and save its key file where the toolkit says, outside every repo.
- **`nsb-feedback` gains a second way to sign in:** an app id and key, from which it mints a one-hour token good for that one repo. A plain `GITHUB_TOKEN` keeps working, so no app has to move at once.
- **Per project, one toolkit command:** it puts the app id and key on the project's host (Railway, Netlify or GitHub's own secrets) and in the local `.env`, straight from the key file. No session ever reads or prints the key.

Why not one personal token for everything: it would be a long-lived key with write reach over every repo, sitting in every app's server. The app's tokens last an hour and reach one repo.

### The two projects that already have a practice

- **Where the portal's practice and the Analyzer's copy differ, the portal's wins.** The Analyzer's was copied from it on Dec 9 at Jason's word ("the same release manager strategy that we are doing with the portal").
- **A project's own rules win on what is its own.** The portal's `ship-a-change` skill stays as the portal's rules for how it ships (its lanes, what a patch may hold, rollback). Its parts the toolkit now covers (who ships, handing over, cleanup) are cut to a pointer to the toolkit.
- **What adopting changes on the portal:** milestones and the four new status labels are added, session titles gain issue numbers, and the long memory note shrinks to a pointer. It already assembles releases on `release/vX.Y.0` and tags them, so how it ships does not change. Its `cleanup.ts` is retired in step 5, when the toolkit's replaces it.
- **The `production` rename:** on the Analyzer it is mostly inside the repo (its Deploy workflow); on Wabi-sabi it is a Railway setting.

### Suggesting a deploy process

`adopt` looks at what the project is and proposes one of the patterns Jason already runs, with its reason:

| Pattern | For | How it ships | Today's example |
|---|---|---|---|
| Static site | no server or database | `main` checked, then `production` fast-forwarded | Analyzer |
| Web app, API and database | migrations, money, email | a patch from this machine or a release through CI, with rollback | Portal |
| One service with staging | a server-rendered app with a database | `main` to staging, a promote to `production` | Wabi-sabi |
| iOS app with an API | phone apps | the iOS workflow plus the API's deploy | Keep, Autogram |
| Local tool | nothing hosted | the tag is the release | DJ track prep |

Jason picks; the toolkit writes `DEPLOYMENT.md` and the commands into the settings. Projects without release scripts of their own use the toolkit's general `release` script.

## Keep

Jason puts feature requests and to-dos into Keep because it is easier than GitHub. They land on whatever effort they belong to. An effort and a repo are not the same thing: a hardware effort can hold software work, and a software effort holds things that are not development.

- Each project's settings name the Keep efforts it listens to. One effort can feed several projects.
- **The sweep** runs each morning for every project, when a release manager starts, and when Jason says "check Keep". It reads the open items on those efforts and sorts each one it has not seen:
  - **Development work for a known project:** it files the issue (his words quoted, the effort and card named, labelled `from:keep`, no milestone yet) and marks the Keep item by adding the reference to the end of its line, like `(portal #151)`. Nothing else in the line changes.
  - **Not development** (onboarding, hardware, errands): left exactly as it is. The sweep remembers it on this machine so it is not judged again.
  - **Development, but for which project is unclear, or it sounds like a new project:** asked once, in a batch, and listed on the dashboard under what needs Jason.
- Each sweep says what it filed, one line an item.
- **When a release ships** an issue that came from Keep, the Keep item is checked off and one line goes on the effort ("Dec 12: v0.47.0 shipped, Work in hand is live").
- The issue lives in the software repo; the Keep item stays on its effort. The dashboard shows the effort's name beside the feature.

### The standing yes this design asks for

Keep's own rule is that nothing in it is checked or changed unasked. For the sweep to run with nobody watching, approving this design gives one standing yes to exactly three things, and nothing else in Keep:

1. Filing a GitHub issue from an item that is clearly development work, without asking first.
2. Adding the issue's reference to the end of that item's line.
3. Checking that item off when a release ships its issue.

Two safeguards: the first sweep in each project is a dry run that only shows what it would file, and anything not clearly development work is never touched. The morning run is a scheduled task in the Claude desktop app on this machine, where the toolkit and the Keep connector both are; it does not run in the cloud.

## The dashboard

One private page in Claude, "Development standing". It is rebuilt whole from GitHub each time, for every project at once, so any session can refresh it and none overwrites another's part. It is refreshed by a release manager when something moves, by the morning sweep, and on request. Each project shows when it was last read.

```
NEEDS YOU
  Portal    #143 Work in hand         waiting on your look
  Portal    v0.47.0                   ready to ship on your yes
  Keep      "tank level alarm"        which project?

NSB portal            live v0.46.0 (Dec 8)     next v0.47.0
  #147 Waiting sheets            in release
  #146 Log time from chat        handed over
  #143 Work in hand              to look         Build Portal
  later: 3 planned, 2 from Keep

Timber Frame Analyzer live v0.52.0 (Dec 5)     next v0.53.0
  #12  App rename                building
```

## The bug button

`nsb-feedback` stays its own package, because it runs inside the apps. `adopt` checks a web app for it and offers to add it. Its reports are issues like any other, and a release closes them. Keep and Wabi-sabi do not have it yet.

## Cleanup

The portal's cleanup script moves into the toolkit and works for any project. Its two known faults are fixed there once: it must never remove a worktree an open session is using, and on Windows it must clear the linked `node_modules` folders git cannot delete.

How it knows a worktree is in use (my call): the session running the cleanup reads the app's list of open sessions and their folders and passes those to the script as worktrees to keep. The script also keeps any worktree with a change not committed, and names what it kept.

## Build order

Each step gets its own plan and is usable by itself.

1. The plugin, the standard, the settings file, `adopt`, `start-feature`, `hand-over`, `release-manager` and a new project in one step. Adopted on the Analyzer first, then on the portal once v0.47.0 has shipped.
2. The GitHub key, set once (it changes `nsb-feedback`, so it has its own plan).
3. The dashboard.
4. The Keep sweep.
5. The deploy patterns and the general release script; the bug button in Keep and Wabi-sabi.
6. The shared cleanup.

**Changed Dec 9 (Jason: "i want these! why would we delay?"):** the dashboard (3) and the shared cleanup (6) are built in step 1, together with written release notes: after the tag, a release leaves a GitHub release page listing what is new and what was fixed, taken from the issues the shipped commits name. The Keep parts of the dashboard ("from Keep", "which project?") still arrive with the Keep sweep.

**Starting from the latest code (Jason, Dec 9):** new work is always cut from `origin/main` after a fetch, a piece is rebased on `origin/main` before it is handed over, and the release manager brings its local `main` up to `origin/main` (fast-forward only) before it merges anything. Where that is not clean it stops and says where things stand.

Builders run on Opus (Jason, Dec 9: "use opus for the builders").

## Who decided what

**Jason:** the portal's branch model; GitHub issues as the record, no features file; a plugin he can change from any project; setup suggests a deploy process; sessions remote controllable by default; small apps keep a light, fast ship and only what others use gets the full process; Keep feeds it without a separate requests card; every development project is a Keep effort; the dashboard lives in Claude; the bug button belongs in every web app; the "bring this project up to standard" sentence; Opus for builders.

**My calls, for Jason to correct:** the names (`nsb-dev-toolkit`, `.claude/dev-toolkit.json`, the skill names, the status labels); the two levels and when a project moves up; renaming a deploy branch to `production`; milestone descriptions holding release notes; the sweep filing clear items without asking and marking the Keep line; checking Keep items off on ship; the morning sweep; the five deploy patterns; the build order; how patches fit; the portal's practice winning where the two differ; what guards a toolkit change; the push guard; which existing plugins it leans on and steers away from; how cleanup knows a worktree is in use.

A reviewer on Opus read this design as a builder on Dec 9 and raised six questions. Five are settled above as my calls. The sixth is Jason's: the standing yes in the Keep section.

**Left to the builder:** the shape of each script's output, how the session-start line is worded, the page's layout and look (the portal's style), how the sweep remembers what it has seen.

## Cloud sessions

The docs say a plugin installed on this machine is not available in a cloud session, and a cloud session does not add a marketplace a repo names. The only documented road is adding the plugin to the claude.ai account, and the docs do not say whether that works from a private repo.

So in the first build a cloud session does not have the toolkit. To cover that, `adopt` writes the few rules that matter most into the project's own `CLAUDE.md` (branch names, never push `main`, the `Reports:` line, open a pull request), which a cloud session does read. This matches how the portal treats cloud sessions today.

## Not yet verified

- Whether claude.ai can load a plugin from a private GitHub repo for cloud sessions.
- The desktop app's session-start behaviour for a plugin's own hook was read from the docs, not tried.
