# The devkit standard

Every one of Jason's projects works this way: the toolkit governs the practice they share, and a project's own rules stay readable by any agent through the toolkit's sections in its `CLAUDE.md` and `AGENTS.md`. This page is for every session; each role has its own page: `ARCHITECT.md`, `BUILDER.md`, `INTEGRATOR.md`. A project the start line says has not moved yet works under its old release manager until that session is promoted to Architect (`/devkit:release-manager`). Each rule is written once, here or there, and a skill holds steps, not rules. Read as a file, `${CLAUDE_PLUGIN_ROOT}` is this folder and `${CLAUDE_PLUGIN_DATA}` the `--data` folder your skill or brief names.

## Branches and versions

- `main` is what is live. A host that deploys from a branch deploys from `production`.
- Work happens on `feat/<issue>-<few-words>`, `fix/…` or `chore/…`, in its own worktree, never in the main checkout, cut from the project's base: `origin/develop` where the project has `develop`, else `origin/main`; `origin/main` for a patch; or the piece it builds on.
- Where a project has `develop`, finished work comes together there, and it is pushed only once the whole check has passed on it, so `origin/develop` is always known good. A release is `develop` going into `main`.
- A version is `vMAJOR.MINOR.PATCH`: a release takes the next minor, a patch the next patch. A new project starts at `v0.1.0`; only Jason calls it 1.0. Every shipped version is a tag, and `package.json`'s version matches it.
- A patch is a small fix, not risky, made a patch by the Architect when it is planned: cut from `origin/main`, shipped on its own, then merged back into `develop`. A database change or a change to how the project deploys is never a patch, unless the project says otherwise.
- Get current by fast-forward only: never stash, reset or force, and never touch changes you did not make. If getting current is not clean, stop and tell Jason.

## Issues, commits and labels

- Every piece of work has a GitHub issue. Jason never files one by hand, and nobody closes one by hand: the ship closes the issues its commits name.
- A commit message is one plain sentence saying what changed, ending with its own line `Reports: #n` for the issue it answers. Never GitHub's closing words ("fixes #n", "closes #n"): they close the issue before the fix is live. Stage files by their paths, never everything at once.
- An open issue carries one status label: `planned` (taken into a release), `building`, `to-look` (waiting on Jason to look) or `finished` (on `develop` and checked, shipping with the next release). `scripts/labels.mjs` sets them.
- Where a piece stands is read from evidence, never from memory: its label, the board, and git (only on its branch, on `develop`, on `main`, or in a tag).
- A milestone is a release, and its description holds the release's running notes. There are no priority labels: priority is the next release, the one after, or no milestone (the backlog), which the roadmap page orders.

## Roles

| | Architect | Builder | Integrator |
|---|---|---|---|
| How many | one, standing | one per piece, at most `builders` at once | one, short-lived |
| Never | merges, ships, builds a piece | starts a session, merges, ships | starts feature work |

- Titles come from `scripts/names.mjs`: `<acronym> Architect · RC vX.Y.Z`, `<acronym> Builder #<issue> · <topic>`, `<acronym> Integrator · vX.Y.Z`. No status in a title: the issue's label is the one status.
- Only the Architect starts sessions, each with a model picked for its work; no role requires a model. With one piece at a time and nothing live to protect, it holds all three roles itself, as `ARCHITECT.md` says.
- Jason is asked only three kinds of thing: a feature's design, a look at a screen, and the one-line yes to ship a minor release. Never a process question (levels, weights, roles, titles, models, settings, closing sessions): sessions make those calls and say so in a line.
- The guard, for any agent: a git `pre-push` hook, installed by `scripts/git-hook.mjs` when a project moves over, refuses a push to `main`, `develop` or `production` unless `DEVKIT_ROLE` names the release role's holder; the scripts that push them take `--as <id>` and set it. It guards against mistakes, not a lock: never set `DEVKIT_ROLE` by hand, and never `git push --no-verify`.

## Sessions

- Every session starts with a line saying whether the project has moved, who is the Architect and who holds the release role, the open release, the work in flight and its own id. A session knows where it stands before it changes anything.
- Only the session holding the release role ships. Any other session never pushes `main`, `develop` or `production`, never merges a pull request and never runs a ship command, and the guard stops it if it tries.
- Merges, blockers and deployments are told to whoever needs them as they happen, in a note; nobody polls for them.
- Sessions stay remote controllable: a project never sets `remoteControlAtStartup` to `false`.
- A session finishes on the rules it started with, unless Jason says "refresh yourself" (`/devkit:refresh`) or promotes a release manager (`/devkit:release-manager`): then it follows the pages it re-reads from then on.
- Work on a dependency (the toolkit, a shared package, another project) goes to that project's Architect: the session that needs it files an issue in that repo (what, why, a link back), links it from its own, and messages that Architect if its chat is open (for the toolkit, `/devkit:improve-toolkit`). It never edits the other project; the change comes back as that project's release, picked up as a piece. A toolkit release asks nothing of a project: a new setting has a default, a dropped one is ignored.
- A change to the toolkit works the same under Claude Code and Codex: rules live in pages both read, steps in scripts any agent runs, the guard in git. A part only one harness has (a Claude hook, a Codex manifest) only adds to what a script already does, and is never the only way.
- How to talk to Jason and ask him is his own instructions' to say; how a card, a mockup or a page of decisions is made is `/devkit:ask`. What the project, the design or a sensible default settles is not asked.

## What a project has

- A project's settings file is `.claude/dev-toolkit.json`. Every project names `commands.check`, and where it has them `commands.ship`, `commands.patch` (a patch's own ship), `commands.live` (whether production runs a commit) and `commands.rollback`; with no ship command, the session asks Jason how the project ships. On Windows these run under `cmd.exe`.
- The `roles` setting, `"split"`, says a project has moved; until then its settings read as they always did. A moved project may name its `acronym` (by default its initials), `builders` (3 by default) and a `liveFolder` (a folder that follows `develop` by fast-forward). It is asked no level or weight: the toolkit sees what it has (`develop`, a ship command, a rollback, staging rules, a live folder) and does what fits.
- `scripts/audit.mjs` checks a project against this standard without changing anything.

## Checking

- Testing is local. The whole check runs through `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, never the raw `commands.check`. It keeps a receipt for exactly the code it ran on, shared by every session, so a check that passed on the same code is never run again, by anyone, and a passing receipt counts as a run.
- The whole check runs once per merge into `develop`, and once on what ships, free while the receipt stands; the ship scripts refuse code that has not passed it.
- A flaky test, one that fails and then passes, is fixed, or skipped with an issue named in the skip. Never rerun until green, and never `--again` to get a pass.
- Review is one pass per release: what is serious is fixed, the rest becomes follow-up issues.

## Sessions without the plugin

- A cloud session, or another agent such as Codex, has no plugin, so the core rules are in the project's `CLAUDE.md` and `AGENTS.md`, between `<!-- devkit:start -->` and `<!-- devkit:end -->`: the only copies of these rules allowed.
- A cloud session works on its own branch, opens a draft pull request against the project's base, and never merges it.
