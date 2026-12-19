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
3. Below the table: how it ships today, in two lines; what refresh would do, from `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --dry-run --cwd . --project "<Name>" --repo <owner/name> --acronym <ACR> --check "<command>"` (the settings file from the template, `develop` made from `main` and the default branch, both sections, the git hook); and each duplicate rule found, with the proposal to drop it for the toolkit's sections. Where a workflow repeats the local check, point it out and ask whether to keep it; propose no new workflow.
4. List apart the changes outside the repo: the labels, and the tag for the live version. Wait for his yes.

## Outside the repo, each on its own yes

5. The labels: `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" ensure --repo <repo>`. The tag for the live version, on the commit production runs: `git tag vX.Y.Z <commit>` and `git push origin vX.Y.Z`.

## In the repo, one path

6. `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --pr --cwd . --project "<Name>" --repo <owner/name> --acronym <ACR> --check "<command>"`: the same refresh every project takes, as one pull request into `develop` it merges itself. Nothing by hand.
7. The duplicate rules he said to drop go as any change does, through `/devkit:start-feature`.

## After it lands

8. Leftover worktrees and branches: `/devkit:cleanup`, its dry run shown to Jason first.
9. Refresh the page as `/devkit:dashboard` says, so the project appears on it, and tell Jason in one line that the project is on the toolkit; the Architect is his to start when he wants it.
10. A release under way is not interrupted: label and place its open issues, and put off anything that touches shipping until it is out.

## Plugins and Remote Control

- Name the plugins the audit found that steer against the standard; turning one off is Jason's.
- Where the audit says Remote Control is not on, propose removing the project line that sets `remoteControlAtStartup` to `false`. The two switches are on this computer: the desktop app's "Connect new sessions to Remote Control" (Settings, Code), and `remoteControlAtStartup: true` in `~/.claude/settings.json`. Changing either is Jason's, or done on his yes.
