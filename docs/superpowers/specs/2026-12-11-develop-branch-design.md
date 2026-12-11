# A develop branch where finished work comes together: design

December 11, 2026 · designed with Jason in the release session for v0.7.0 · issue #16

Jason picked the approach and the checking rule, then stepped away before reading this document. His words: "Finish these two features, the progress lanes and the develop stuff, and get it ready for release, and make sure it's tested and ready to go." So it is built from this document as it stands, and nothing ships without his yes: every call marked Claude's is his to overturn at the release, the six under "Settled after the builder check" first among them, since he has not seen those.

Nothing here is visual, so there is no mock-up.

## Intent and why

Jason often has a lot of finished work and is not ready to release it, while new work depends on it. Jason: "I might be not ready for a full release, but I have a lot of work done in that release that would make sense to merge into main … a develop branch that we're constantly updating as things are finished, and new sessions pull from the develop branch. And then when we're ready, that'll be merged into main, because I'm getting complaints as I'm asking to merge to main without a release, so that I don't have to have everything integrated at the same time as work is dependent."

Why the complaints: the standard says `main` is what is live (in Keep a push to `main` is the ship), and that the release manager starts merging only when every piece is back. So finished work has no shared place to land, and new work can be cut from one handed-over branch at most (`start-work --from`).

On checking, Jason: "does it make sense by default that handing something off to the release manager would merge it into develop and run the tests? … I want to be able to cut from develop for new work without having to wait a bunch of time on a whole bunch of tests. So if develop is a known good, then there's no delay in starting other work."

## Goals

1. In a managed project, each finished piece is merged into `develop` when it is handed over, not when the whole batch is back.
2. `origin/develop` is always known good: it moves only after the whole check has passed on exactly that code.
3. New work is cut from `origin/develop` at once, with no test run to wait for.
4. `main` stays what is live. It moves only at a release or a patch, on Jason's yes.
5. A release is `develop` going into `main`. When `develop` has not changed since its last passing check, the release needs no new run.

## Not goals

- Basics projects: one session, one branch, as today.
- A site or server that deploys from `develop`.
- Shipping part of what is on `develop`: what is merged in ships together. A piece Jason wants held back is not handed over yet.
- The rest of Git flow: no `release/*` and no `hotfix/*` branches.
- CI. The whole check still runs locally, through `check.mjs`.
- Removing `start-work --from`: it stays for the rare piece that must start from another before that one is on `develop`.

## What would make it a failure

- `origin/develop` pushed with a failing or unrun check, so new sessions inherit a break.
- A session waiting on tests before it can start work.
- `main` moving because work was integrated.
- A patch shipped to `main` and never brought into `develop`, so the next release loses it or cannot fast-forward.
- Any session but the release manager pushing `develop`.
- Unreleased work on `develop` shipping with a patch.

## Approaches

Where finished work comes together:

- **A. A permanent `develop` branch (picked by Jason).** The familiar Git flow shape. Costs a second long-lived branch in every managed project, a merge back after every patch, and a second base in the scripts that assume `main`.
- **B. A rolling release branch**, cut at the start of each release and gone at the ship. The same day to day with nothing to keep in step between releases. Recommended by Claude; Jason picked A.
- **C. Leave it.** Dependent work keeps chaining off single branches.

What is checked when a piece lands:

- Only the piece's own tests, the whole check once at the release. Cheapest; a break between pieces can be inherited.
- **The whole check on every merge, before `develop` is pushed (Jason: `develop` is a known good).** One run per hand-over; the release's own check is then free.
- The whole check before a session is cut. Jason ruled it out: starting work must not wait.

## Decisions, and whose they are

- A permanent `develop`, constantly updated as things finish, that new sessions start from, merged into `main` when he is ready: Jason.
- A piece is handed over to the release manager first; the release manager merges it into `develop` and runs the tests, by default, with no yes from Jason: Jason.
- `develop` is a known good, so cutting new work never waits: Jason.
- Everything below is Claude's call, put to Jason in the release session and not objected to, or settled from the rules he already has.

### Which projects, and the setting

Every managed project has `develop`; a basics project has none. The settings gain `branches.develop`: the branch's name, or null for none. The **base** of a project is `origin/<develop>` where it has one, else `origin/<main>`. One place works the base out, and everything that today compares with or starts from `origin/main` for work in progress uses it: `start-work`, `overlap`, the board, `cleanup`'s "already merged" test, the session-start line's count of unmerged worktrees, the hand-over's rebase and commit check, a cloud session's pull request, and the `CLAUDE.md` section ("cut from …", "rebase on …").

What still means `main`: what is live, tags, `next-version`, release notes, the guard's live branches, and a patch (below).

### The develop checkout

The main checkout stays on `main`: several things run from it, the toolkit itself among them. The release manager works on `develop` in a worktree of its own, `.claude/worktrees/develop`, made when a release session starts if it is not there, and set up the way `start-work` sets up a work worktree. `cleanup` never removes it or the branch.

### When a piece is handed over

The work session does what it does today, with the base in place of `origin/main`: rebase on it, run only the tests for what it touched, push its branch, mark it handed over, send the one note.

On the note, with no yes from Jason, the release manager, in the develop checkout:

1. Brings `develop` up to `origin/develop`, fast-forward only.
2. Merges the handed-over branch, resolving conflicts itself and reading what git merged by itself, as today; it asks Jason only when it cannot tell what the work intends.
3. Runs the whole check with `check.mjs`. What breaks it fixes there, as its consolidation role already says, and each fix earns the next run. A flaky test is fixed or skipped with an issue, never rerun until green.
4. Only when the check has passed on that code, pushes `develop`, labels each issue `in-release`, and tells Jason in one line that the piece is on `develop`.

Several notes waiting are merged together and checked in one run. A note that arrives while a check is running waits for it. `in-release` now means "on `develop`"; the panel's words and colours stay.

### Starting work

`start-work` cuts every new branch from the base, at once. A piece that builds on another waits until that one is on `develop`. The standard's line on this changes to say so.

### A release

On Jason's word, at any time, or proposed by the release manager when every planned piece is on `develop`:

1. The release manager merges nothing more into `develop` until the ship is done; hand-overs that arrive wait.
2. In a full project, the one review pass reads `origin/main..develop` with each piece's design, and the project's staging rules run on `develop`. Fixes land on `develop` and earn a check.
3. `check.mjs` on `develop`: a receipt for that code makes it free.
4. Jason's yes.
5. The version commit goes on `develop` (a version change alone earns no check, as today), `main` fast-forwards to `develop`, `main` and `develop` are pushed, and the ship goes on as today: the ship command, the tag, the notes, the issues, the closing question.

`main` can always fast-forward, because every patch is merged back into `develop` (next). If it cannot, the release manager stops and tells Jason: it never forces.

`release/vX.Y.0` is gone from full projects: `develop` is the candidate. The milestone stays, named for the release.

### A patch

A patch must not carry unreleased work, so it does not start from `develop`. `start-work` gains a way to cut a fix from `origin/main` (a `--patch` flag is likely), and its brief says to rebase on `origin/main`. It ships as today: the whole check on the fix, Jason's yes, into `main`, the ship, the tag. Straight after, the release manager merges `main` into `develop` in the develop checkout, runs the whole check, and pushes `develop`.

The toolkit refresh patch for a project is a patch like any other.

### Who may push what

The guard treats `develop` as it treats `main` and `production`: only the release manager pushes it. A cloud session's draft pull request is against `develop`.

### The toolkit itself

`improve-toolkit`'s "Shipping the toolkit" uses the develop checkout where it today makes a `release/vX.Y.Z` worktree; its steps are otherwise the same, and the main checkout still moves only on Jason's yes.

### Bringing projects onto it

This changes the `CLAUDE.md` section, so `projectsNeed` becomes the version this ships in, and every project is behind until its refresh patch. The refresh, in a managed project, also makes `develop` from `origin/main`, pushes it, and sets `branches.develop`; the audit gains a check that a managed project has it. `adopt` and `new-project` leave it null, since they bring a project in at basics; moving to managed makes it.

Work in flight when a project gets `develop` was cut from `main`: it hands over as its brief says and the release manager merges it into `develop` like any other.

v0.7.0 itself is put together by the rules it was started under. The toolkit gets its own `develop` straight after it ships.

### Settled after the builder check

A fresh reader found no wrong claim about today's code and asked six questions. Jason was away, so each is Claude's call, and where it changes a line above, this section wins.

1. **A project that gets `develop` while a release is being put together.** Where a candidate holds unshipped work (a light project's local `main` ahead of `origin/main`, or a full project's `release/vX.Y.0`), `develop` is made from that candidate, not from `origin/main`, so no merged work is left off it and `main` can still fast-forward at the release. The whole check runs on it before it is pushed. The refresh's own commit then goes on `develop` and ships with that release, as the refresh skill's step 6 does today, not as a patch of its own. A light project's local `main` is left where it is, never reset; until that release ships, a patch there rides the release, as today. With no candidate, `develop` is made from `origin/main` and the refresh is its own patch.
2. **A patch during a release's freeze.** The patch wins: the freeze holds back new pieces, not a patch. The patch ships, `main` is merged into `develop`, the whole check runs again because the code changed, and the release goes on from there.
3. **What is a patch, and who says.** A fix is a piece like any other and lands on `develop`. It is a patch only when Jason says so as it is planned, or says yes to the release manager proposing it; what can never be a patch is unchanged. A fix already on `develop` that turns out urgent is cut again from `origin/main` as a patch, carrying the same commits, and its merge back into `develop` then changes nothing. A release of `develop` takes the next minor number when it holds a feature and the next patch number when it holds only fixes, as today.
4. **GitHub's default branch stays `main`.** Changing it reaches into each host's deploy settings for no gain. The `CLAUDE.md` section template gains one more fill, the project's base branch, so a managed project's section says "cut from `origin/develop`", "rebase on `origin/develop`" and "open the draft pull request against `develop`", and a basics project's says `main`. The audit's `claude-md` check compares with the template filled for that project.
5. **On `develop` counts as finished, for the board and for `cleanup`.** A handed-over piece that is on `develop` leaves the board, and its worktree and branch can be swept, here and on GitHub, before its release ships: the work is pushed and checked on `develop`, and new work starts from it. Nothing measures "shipped" by a work branch: the tag and `main` do.
6. **Sessions started before the switch.** The guard stops a push of every live or integration branch named in the worktree's own settings or in the main checkout's, so a worktree cut before its project had `develop` cannot push it either.

## What changes in the words

- `STANDARD.md`: Branches (a `develop` line; `release/vX.Y.0` goes), Sessions (rebase on the base; the release manager merges each piece as it is handed over), Designing and building (a piece that builds on another waits until it is on `develop`), The release manager, Shipping (light and full steps), Checking (the whole check runs on `develop` at each merge and its receipt serves the release; "a release waits for the whole batch" becomes "a release is what is on `develop`"), Patches, Cleanup, Cloud sessions.
- Skills: `release-manager`, `hand-over`, `start-feature`, `improve-toolkit`, `refresh`, `adopt`, `cleanup`.
- `templates/claude-md-section.md`, `templates/work-brief.md`, `templates/dev-toolkit.json`.

## What is left to the builder

- Where the base is worked out, and the order of the script changes.
- The flag for a patch, and the script or steps that make the develop checkout.
- How the session-start line names the open release now that no `release/` branch says it.
- Tests for each script touched, among them: a project with and without `develop`; the guard refusing a push of `develop` from a work session; `start-work` cutting from `develop` and, for a patch, from `main`; `cleanup` keeping `develop` and its worktree; the refresh making `develop`.
- The area: all of `plugins/devkit`, `test`, and the `README.md`.

The changelog entry, the version and `projectsNeed` are the release manager's, at the ship.
