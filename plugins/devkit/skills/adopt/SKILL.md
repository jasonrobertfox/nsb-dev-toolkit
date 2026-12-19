---
name: adopt
description: 'Use when Jason says "bring this project up to standard", "integrate our best practices toolkit", "adopt the toolkit", or "new project" / "start a new project called …": audits the project against the devkit standard, shows one table of what would change, and on his yes brings it onto the toolkit without making its shipping heavier; for a folder that is not a project yet, makes one with new-project.mjs.'
---

# Adopt the toolkit

## A new project

If Jason asks for a new project, or this folder is not a git repo yet: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/new-project.mjs" --name "<Name>" [--effort "<Keep effort>"] --dry-run`, show Jason what it will make (the folder, the private repo, each file), and on his yes run it again without `--dry-run`. Nothing by hand. Stop there.

## An existing project

1. `git fetch`, `git status -sb`; leave alone changes you did not make. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd .` and read how the project checks and ships today: `package.json` scripts, `DEPLOYMENT.md`, `.github/workflows`, `CLAUDE.md`. Find every place that tells a session to run the tests or how to work: `CLAUDE.md`, `CLAUDE.local.md`, the project's own skills, memory notes, release scripts, workflows.
2. Show Jason one table: the standard, this project, what would change, what stays. It comes in with its `acronym` and `develop`, and is asked no level or weight: it ships as it does today, never heavier, its staging rules and rollback kept where it has them. `commands.check` is the lightest check it already has.
3. Below the table: how it ships today, in two lines; the settings file as it would be written (from `${CLAUDE_PLUGIN_ROOT}/templates/dev-toolkit.json`, `branches.develop` named); and each duplicate rule found, with the proposal to drop it for the toolkit's sections. Where a workflow repeats the local check, point it out and ask whether to keep it; propose no new workflow.
4. List apart the changes outside the repo: the labels, and the tag for the live version. Wait for his yes.

## Outside the repo, each on its own yes

5. The labels: `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" ensure --repo <repo>`. The tag for the live version, on the commit production runs: `git tag vX.Y.Z <commit>` and `git push origin vX.Y.Z`.

## In the repo

6. Make an issue (`gh issue create --repo <repo> --title "Adopt the development toolkit" --body-file <file>`), name its branch with `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" branch chore <n> "adopt toolkit"`, add `.claude/worktrees/` to `.git/info/exclude` (local, never committed), and make its worktree off `origin/main`: `git worktree add -b <branch> ".claude/worktrees/<branch with / as ->" origin/main`.
7. There: write `.claude/dev-toolkit.json` as shown, cut what the toolkit now covers from `CLAUDE.md` with `claude-md-management` (moving any rule from `CLAUDE.local.md` into a tracked file), show Jason the cut, and commit each change in one sentence.
8. Push the branch, open its pull request into `main`, and on Jason's "merge it" merge it from the main checkout with `gh pr merge <n> --merge`: the project is not on the toolkit until it lands, so the guard does not stand in the way yet.
9. In the main checkout, `git merge --ff-only origin/main`, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --pr --cwd .`: it makes `develop` from `main`, writes both sections and installs the git hook, as one pull request it merges itself.

## After it lands

10. Leftover worktrees and branches: `/devkit:cleanup`, its dry run shown to Jason first.
11. Refresh the page as `/devkit:dashboard` says, so the project appears on it, and tell Jason in one line that the project is on the toolkit; the Architect is his to start when he wants it.
12. A release under way is not interrupted: label and place its open issues, and put off anything that touches shipping until it is out.

## Plugins and Remote Control

- Name the plugins the audit found that steer against the standard; turning one off is Jason's.
- Where the audit says Remote Control is not on, propose removing the project line that sets `remoteControlAtStartup` to `false`. The two switches are on this computer: the desktop app's "Connect new sessions to Remote Control" (Settings, Code), and `remoteControlAtStartup: true` in `~/.claude/settings.json`. Changing either is Jason's, or done on his yes.
