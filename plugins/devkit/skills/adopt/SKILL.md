---
name: adopt
description: 'Use when Jason says "bring this project up to standard", "integrate our best practices toolkit", "adopt the toolkit", or "new project" / "start a new project called …": audits the project against the devkit standard, shows one table of what would change, and on his yes brings it onto the toolkit without making its shipping heavier; for a folder that is not a project yet, makes one with new-project.mjs.'
---

# Adopt the toolkit

## A new project

If Jason asks for a new project, or this folder is not a git repo yet: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/new-project.mjs" --name "<Name>" [--effort "<Keep effort>"] --dry-run`, show Jason what it will make (the folder, the private repo, each file), and on his yes run it again without `--dry-run`. Nothing by hand. Stop there.

## An existing project

1. `git fetch`, `git status -sb`; leave alone changes you did not make. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd .` and read how the project checks and ships today: `package.json` scripts, `DEPLOYMENT.md`, `.github/workflows`, `CLAUDE.md`. Find every place that tells a session to run the tests or how to work: `CLAUDE.md`, `CLAUDE.local.md`, the project's own skills, memory notes, release scripts, workflows.
2. Show Jason one table comparing the standard with the project, what changes and what stays. Use its `acronym` and `develop`. Keep its staging rules and rollback. Propose no new workflow. Use its whole local release check for `commands.check` and point out any gaps.
3. Below the table, show how it ships today in two lines. Show what refresh would do from `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --dry-run --cwd . --project "<Name>" --repo <owner/name> --acronym <ACR> --check "<command>"` (settings, `develop` made from `main` and set as default, both sections, the git hook). Propose dropping duplicate rules in favour of the sections. Show deploy findings separately.
4. List changes outside the repo (status labels, backlog classification and the live version tag). Wait for his yes. For deploy findings, open or reuse a separate issue in this project as in `/devkit:refresh`.

## Outside the repo, each on its own yes

5. The labels: `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" ensure --repo <repo>`. The tag for the live version, on the commit production runs: `git tag vX.Y.Z <commit>` and `git push origin vX.Y.Z`.

## In the repo, one path

6. `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --pr [--drop-rules] --cwd . --project "<Name>" --repo <owner/name> --acronym <ACR> --check "<command>"`: the same refresh every project takes, as one pull request into `develop` it merges itself, with `--drop-rules` when he said to drop the duplicate rules. Nothing by hand.

## After it lands

   With label changes approved, reconcile the existing backlog including the refresh issue using the Architect's step in `/devkit:roadmap`.
7. Leftover worktrees and branches: `/devkit:cleanup`, its dry run shown to Jason first.
8. Refresh the page as `/devkit:dashboard` says, so the project appears on it, and tell Jason in one line that the project is on the toolkit; the Architect is his to start when he wants it.
9. A release under way is not interrupted: label and place its open issues, and put off anything that touches shipping until it is out.

## What a project has

- `.claude/dev-toolkit.json` names `commands.check` and optionally `commands.ship`, `commands.patch`, `commands.live` and `commands.rollback`. Windows runs them under `cmd.exe`. Without a ship command, ask Jason how the project ships.
- `commands.check` covers every deploy check, including typecheck, lint, tests and the full production build with all its checks.
- Optional `commands.related` tests changed files at hand-over unless `--test` is given. Each surviving path becomes one argument at `{files}`. No files means no run.
- Optional settings include `acronym` (default initials), `builders` (warn past 3 by default), `liveFolder` following `develop` and `livePreview` restarted after merges that need it, never by one changing it.
- Only a push to `main` triggers the deploy workflow (`templates/deploy.yml`). On a fresh Linux machine, install dependencies cleanly, build from committed files, migrate if needed and deploy. No extra checks or test shards. Retire `production` where the host can deploy from `main`.

## Plugins and Remote Control

- Name the plugins the audit found that steer against the standard; turning one off is Jason's.
- Where the audit says Remote Control is not on, propose removing the project line that sets `remoteControlAtStartup` to `false`. The two switches are on this computer: the desktop app's "Connect new sessions to Remote Control" (Settings, Code), and `remoteControlAtStartup: true` in `~/.claude/settings.json`. Changing either is Jason's, or done on his yes.
