# The devkit standard

Every one of Jason's software projects works the same way, and every devkit skill points here instead of repeating these rules. Each rule is one sentence; the line in italics after it is why.

## Branches

- `main` is what is live, or what goes live at the project's ship step.
  *One branch always tells the truth about what users have.*
- Work happens on `feat/<issue>-<few-words>`, `fix/<issue>-<few-words>` or `chore/<issue>-<few-words>`, cut from `origin/main`, in its own git worktree (a second checkout of the same repo in its own folder).
  *The name says what kind of work it is and which issue it answers, and the worktree keeps sessions out of each other's files.*
- A release is put together on `release/vX.Y.0` from the branches handed over, and reaches `main` on Jason's yes.
  *Work is tried together before any of it goes live.*
- A host that deploys from a long-lived branch deploys from `production`, never from a branch named `release`.
  *A branch named `release` is easily confused with `release/vX.Y.0`.*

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

- A patch is a small fix that is not risky: it goes from its `fix/` branch to `main` on Jason's yes, with no release branch and no milestone.
  *A small fix should not wait for the next release.*
- A patch takes the next patch number, and its issue closes when it ships.
  *The live version moving, for example to v0.46.1, is the record of the patch.*
- Each project says what can never be a patch, and by default that is a database change or a change to how the project deploys.
  *Those carry the risk that a release's checks are there to catch.*
- In a managed project the release manager ships patches too, and a feature session never does.
  *Only one session ships, so no two ever collide.*

## Issues, milestones and labels

- Every piece of development work has a GitHub issue in its repo, made by `/devkit:start-feature`, the bug button or the Keep sweep, so Jason never files one by hand.
  *The issues are the record of what was asked for and what shipped.*
- A milestone is a release, named like `v0.47.0`: an issue in it goes out in that release, and an issue with no milestone is not scheduled yet.
  *Anyone can see what the next release holds without asking.*
- An open issue carries one status label at a time, one of `planned`, `building`, `to-look` (waiting for Jason to look at it in development), `handed-over` or `in-release`, and `scripts/labels.mjs` makes them in a repo.
  *Where each piece of work stands is visible on GitHub.*
- A closed issue means shipped: the release closes its issues, and nobody closes one by hand.
  *An issue closes when its fix is live, not when a branch merges.*
- The milestone's description holds the release's running notes: the merge order and the shared numbers handed out.
  *A new release manager reads GitHub, not a hand-over file.*
- A commit message is one plain sentence saying what changed, and a commit that fixes an issue ends with its own line `Reports: #n`.
  *The line ties the work to its issue without closing it.*
- A commit or pull request never uses GitHub's closing words ("fixes #n", "closes #n").
  *Those close the issue on merge, before the fix is live.*

## Sessions

- A feature session is titled `#<issue> <few words>`, the release manager `Release manager (vX.Y.Z)`, and each project has one sidebar section.
  *Jason can find any session at a glance.*
- Every session starts with a line giving the project's level, which session holds the release manager role, the open release, and the session's own id.
  *A session knows where it stands before it changes anything.*
- Sessions are remote controllable by default, and a project never sets `remoteControlAtStartup` to `false`.
  *Jason follows and steers sessions from his phone or claude.ai.*
- The switches that turn it on live on this computer, not in a project: the desktop app's "Connect new sessions to Remote Control", and `remoteControlAtStartup: true` in `~/.claude/settings.json` for sessions started in a terminal.
  *A project's own settings can only turn it off.*
- A feature session never pushes `main` and never ships.
  *Shipping belongs to one session, so releases never collide.*
- A feature session asks the release manager for anything shared, such as a migration number or the dev server.
  *Two sessions handing out the same number break each other.*
- When Jason OKs the work, the feature session rebases on `origin/main`, runs the project's checks, pushes its own branch and hands over with `/devkit:hand-over`.
  *The release manager receives a branch that is current and passes.*

## The two levels

- A project's level is the `level` in its settings file, `.claude/dev-toolkit.json`: `basics` or `managed`.
  *Every skill and hook reads the same answer.*
- At basics, from the first commit, a project has its repo on GitHub, the settings file, the labels, tags, branch and session names, an issue per piece of work, the bug button if it is a web app, and its Keep efforts named.
  *The record starts on day one and costs nothing to keep.*
- At basics there is no release manager, and the one session ships its own work on Jason's yes.
  *A single session cannot collide with itself.*
- At managed, once two sessions run at once or the project has real users, a release manager session does all the shipping, milestones batch the work, and cleanup runs after each release.
  *Parallel work needs one place where it comes together.*
- Jason moves a project to managed by saying "start a release manager", and the toolkit only suggests it, at session start, when two worktrees hold unmerged work.
  *How a project is run is Jason's call.*
- Before a project is on GitHub its work needs no issue, and once it is, `/devkit:start-feature` makes the issue itself without asking.
  *A new idea's first hours should not wait on paperwork.*
- `/devkit:adopt` brings a project up to the standard, and `scripts/audit.mjs` checks a project against it without changing anything.
  *Every project can be measured the same way.*

## The release manager

- In a managed project only the release manager pushes the live branches (`main` and `production`), merges pull requests (`gh pr merge`), or runs the project's ship commands, and a guard stops any other session that tries.
  *One session ships, so nothing reaches users by accident.*
- One session holds the role at a time, recorded by `scripts/role.mjs`, and a resumed session whose id changed retakes it with `/devkit:release-manager`.
  *The guard needs to know which session may ship.*
- The release manager hands out shared numbers and lends the dev server.
  *Shared things have one keeper.*
- It assembles `release/vX.Y.0` from the handed-over branches, runs the checks, and asks Jason about every finished branch that is not going.
  *Nothing finished is left behind without Jason knowing.*
- It ships on Jason's yes with the project's own ship command, confirms production runs the new version, tags it, and closes the issues.
  *A release is done when it is live and recorded.*
- Then it refreshes the dashboard, writes one line to the Keep effort, cleans up, and hands the role to a fresh session.
  *Each release starts with a session that has a clear head.*
- A change to the toolkit itself, from any project, goes through `/devkit:improve-toolkit`.
  *Every project gets the same fix.*

## Cloud sessions

- A cloud session does not get the plugin, so `/devkit:adopt` writes the core rules into the project's `CLAUDE.md` between `<!-- devkit:start -->` and `<!-- devkit:end -->`.
  *A cloud session reads `CLAUDE.md`, so the rules still reach it.*
- A cloud session works on its own branch, opens a draft pull request, and never merges it.
  *The work waits there for Jason's look and for whoever ships.*
