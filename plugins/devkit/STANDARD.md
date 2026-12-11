# The devkit standard

Every one of Jason's projects works this way. This page holds what every session needs; a work session also reads `WORK.md` beside it, the release manager `RELEASE.md`. Each rule is written once, here or there, and a skill holds steps, not rules. Read as a file, `${CLAUDE_PLUGIN_ROOT}` is this folder and `${CLAUDE_PLUGIN_DATA}` the `--data` folder your skill or brief names.

## Branches and versions

- `main` is what is live. A host that deploys from a branch deploys from `production`.
- Work happens on `feat/<issue>-<few-words>`, `fix/…` or `chore/…`, in its own worktree, cut from the project's base: `origin/develop` in a managed project, `origin/main` in a basics one, `origin/main` for a patch, or the piece it builds on.
- In a managed project finished work comes together on `develop`, which is pushed only once the whole check has passed on it, so `origin/develop` is always known good. A release is `develop` going into `main`.
- A version is `vMAJOR.MINOR.PATCH`: a release takes the next minor, a patch the next patch. A new project starts at `v0.1.0`; only Jason calls it 1.0. Every shipped version is a tag, and `package.json`'s version matches it.
- A patch is a small fix, not risky, that Jason makes a patch when it is planned: cut from `origin/main`, shipped on its own, then merged back into `develop`. A database change or a change to how the project deploys is never a patch, unless the project says otherwise.
- Get current by fast-forward only: never stash, reset or force, and never touch changes you did not make. If getting current is not clean, stop and tell Jason.

## Issues, commits and labels

- Every piece of work has a GitHub issue. Jason never files one by hand, and nobody closes one by hand: the ship closes the issues its commits name.
- A commit message is one plain sentence saying what changed, ending with its own line `Reports: #n` for the issue it answers. Never GitHub's closing words ("fixes #n", "closes #n"): they close the issue before the fix is live.
- An open issue carries one status label: `planned` (taken into a release's planning), `building`, `to-look` (waiting on Jason to look: a plan, a prototype or a screen) or `finished` (on `develop` and checked, shipping with the next release). `scripts/labels.mjs` sets them.
- In a project that ships `full`, a milestone is a release, and its description holds the release's running notes.

## Sessions

- A work session is titled `#<issue> <few words>`; the release manager `Release manager (vX.Y.Z)`.
- Every session starts with a line giving the level, how the project ships, who holds the release manager role, the open release, the work in flight and its own id. A session knows where it stands before it changes anything.
- In a managed project only the session holding the release manager role ships: any other session never pushes `main`, `develop` or `production`, never merges a pull request and never runs a ship command, and the guard stops it if it tries. In a basics project the one session ships its own work, on Jason's yes.
- Sessions stay remote controllable: a project never sets `remoteControlAtStartup` to `false`. The switches that turn it on are on this computer (the desktop app's "Connect new sessions to Remote Control", and `remoteControlAtStartup: true` in `~/.claude/settings.json`).
- A session finishes on the rules it started with. When Jason says "refresh yourself", it re-reads its pages with `/devkit:refresh` and follows them from then on.
- A change to the toolkit, from any project, goes through `/devkit:improve-toolkit`, and asks nothing of a project: a setting it adds has a default, one it drops is ignored.

## Asking Jason

- One question at a time, the one whose answer changes the most first; what the project, the design or a sensible default settles is not asked.
- A choice, or a request for his feedback, is one decision card made as `/devkit:ask` says. A plain go-ahead (ship, push, delete, a plan's OK) is one line and a yes or no. A question asking him to describe something in his own words is one plain line with no options.
- Anything visual is drawn, never in ASCII art: a screen's mockup is made from the project's own look, its alternatives side by side, as `/devkit:ask` says.

## Levels and weight

- A project's settings file, `.claude/dev-toolkit.json`, says its `level` (`basics` or `managed`) and its `shipping` (`light`, the default, or `full`).
- The level decides who ships. At `basics` the one session ships. At `managed`, once two sessions run at once or the project has real users, a release manager session plans, merges and ships. Jason turns it on by saying "this is the release session"; `/devkit:adopt` always brings a project in at `basics`.
- The weight decides how heavy a ship is. `full`, which only Jason chooses, adds a milestone, the project's own staging rules and `commands.rollback`. No skill or script makes a light project do a full step.
- Every project names `commands.check`, and where it has them `commands.ship`, `commands.patch` (a patch's own ship) and `commands.live` (whether production runs a commit); with no ship command, the session asks Jason how the project ships. On Windows these run under `cmd.exe`.
- `scripts/audit.mjs` checks a project against this standard without changing anything.

## Checking

- Testing is local. The whole check runs through `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, never the raw `commands.check`. It keeps a receipt for exactly the code it ran on, shared by every session, so a check that passed on the same code is never run again, by anyone, and a passing receipt counts as a run.
- The whole check runs once per merge into `develop`, and once on what ships, free while the receipt stands; the ship scripts refuse code that has not passed it.
- A flaky test, one that fails and then passes, is fixed, or skipped with an issue named in the skip. Never rerun until green, and never `--again` to get a pass.
- Review is one pass per release: what is serious is fixed, the rest becomes follow-up issues.

## Cloud sessions

- A cloud session has no plugin, so the core rules are in the project's `CLAUDE.md`, between `<!-- devkit:start -->` and `<!-- devkit:end -->`: the one copy of these rules allowed.
- A cloud session works on its own branch, opens a draft pull request against the project's base, and never merges it.
