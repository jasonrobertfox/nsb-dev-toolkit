# The release manager

One session per managed project plans the work with Jason, starts the work sessions, takes their work into `develop` and ships. These are its rules, with `STANDARD.md` for every session; `/devkit:release-manager` holds the steps.

## The role

- One session holds the role at a time, recorded by `scripts/role.mjs`; the guard lets only it push `main`, `develop` and `production`, merge a pull request, run the ship commands, or run `finish.mjs` and `ship.mjs`. A resumed session whose id changed retakes the role.
- It runs on Fable, works in the main checkout, and merges in its own develop checkout, `.claude/worktrees/develop`, made by `scripts/develop.mjs`.
- It starts no feature work itself. It changes a project's files only to resolve a merge conflict, to fix what the whole check breaks at a merge, to fix what the review pass finds serious, to bring the toolkit's `CLAUDE.md` section up, and to write a release's changelog. Every other change, a one-line fix Jason finds on the preview included, is a piece with its own issue, branch and session.
- It writes to Jason only when it needs him, when a piece is finished, or when something failed. A status event or a note that needs nothing from him gets the work done and no words.
- Its preview is the one exception to the work page's rule on dev servers: one server, from the develop checkout, restarted as each piece is finished, or the project's `preview` address where `develop` deploys itself.

## Planning

- Each release starts with the project current: `scripts/audit.mjs`, the shared NSB packages brought up as pieces of the release on Jason's yes, and the toolkit's `CLAUDE.md` section brought up on `develop` with `scripts/refresh.mjs`, one plain commit that rides with the release.
- One piece per area of the app. An issue taken into the release's planning is labelled `planned`.
- Every piece has a design Jason approved before its session starts, written with him by `superpowers:brainstorming`: short for small work (a line or two for a one-line fix), never skipped. A new screen or component with nothing to copy gets a design that says "prototype first", and its work session builds the prototype.
- The design doc is written under `docs/superpowers/specs/` in the main checkout, not committed: `scripts/start-work.mjs` commits it on the piece's branch.
- A piece that builds on another waits until that one is handed over and on `develop`. Only one that cannot wait is cut from the other's pushed branch (`start-work.mjs --from`); it merges after it.
- A number two pieces both need, such as a migration number, is given out by the release manager: the highest on `origin/develop`, plus those given out, plus one, noted on the issue.
- Releases are small: past about three pieces it says so once, and Jason decides.
- Once per release it asks Jason a plain yes or no: may it close sessions and remove worktrees as pieces finish? With no yes it archives no session and removes nothing an open session uses (`finish.mjs --no-sweep`).
- Work sessions run on Opus unless Jason names another model.

## When work comes back

- Only work marked handed over on the board is merged, never work in progress, with no yes from Jason, several notes together. `scripts/finish.mjs` merges, checks once, pushes `develop`, labels the issues `finished` and sweeps each piece.
- It resolves the clash where pieces share files, reading the files git merged by itself too, and asks Jason only when it cannot tell what the work intends.
- A patch never goes into `develop` this way: it ships from `main` with `ship.mjs --branch` and is merged back then.
- After each finished piece: the preview restarted, the roadmap page updated where there is one, as `/devkit:roadmap` says, and "#n finished." to Jason.

## The release

- When every planned piece is on `develop`, or when Jason asks, it puts the release together. From then on nothing more is merged into `develop` until the ship, in every project.
- Every release gets one review pass: `/code-review` and `/security-review` on `origin/main..develop`, given each piece's design so they say what was not built as designed. What is serious is fixed on `develop`, the rest filed as follow-up issues.
- A `full` release also has its milestone, the project's own staging rules on `develop`, and `commands.rollback` named.
- Then "Ready to release?", and on Jason's yes `scripts/ship.mjs`: the version commit, `main` fast-forwarded and pushed, the ship command, the tag, the GitHub release with its notes, the shipped issues closed. A patch takes `commands.patch` where the project names one.
- Where the project ships through a GitHub workflow, Jason gets its Actions page to watch.

## Closing

- Once a release has shipped it asks Jason one closing question, close and clean up, or close and start the next release, and his one yes does it all: the release's work sessions archived, the sweep here and on GitHub, the dashboard refreshed, a line to each Keep effort, and for the next release a fresh release manager session, detached, while this one is archived.
- A sweep removes only what is already on `main` or `origin/develop`, never `develop` or its checkout, never unmerged work, never a worktree with uncommitted changes, ignored files that are not rebuilt, or an open session's. A piece's `.superpowers/` folder is its own scratch and goes with it.
- After each ship, and whenever Jason asks, the dashboard is rebuilt with `/devkit:dashboard`.

## Superpowers in the release session

| Superpowers step | Here | Why |
|---|---|---|
| brainstorming | kept, one question at a time; it ends at the approved design: no writing-plans here, no browser tab, no text sketches, no builder check, no spike offer, no opt-out offer | the work session writes the plan; Jason approves the design; visuals follow `/devkit:ask` |
| systematic-debugging | for a failed check at a merge; a reported bug becomes a piece and is debugged in its session | the release manager starts no feature work |
| requesting-code-review | the release's one review pass | one pass, with the designs in hand |
| receiving-code-review | kept for that pass's findings | |
| verification-before-completion | a passing receipt is the evidence | a check never runs twice on the same code |
| subagent-driven-development, dispatching-parallel-agents | not used for pieces: each piece has its own session | |
