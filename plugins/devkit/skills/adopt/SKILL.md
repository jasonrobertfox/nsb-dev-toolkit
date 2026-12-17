---
name: adopt
description: 'Use when Jason says "bring this project up to standard", "integrate our best practices toolkit", "adopt the toolkit", or "new project" / "start a new project called …": audits the project against the devkit standard, shows one table of what would change, and on his yes brings it in with an Architect, builders and an Integrator without making its shipping heavier; for a folder that is not a project yet, makes one with new-project.mjs.'
---

# Adopt the toolkit

## A new project

If Jason asks for a new project, or this folder is not a git repo yet: run `node "${CLAUDE_PLUGIN_ROOT}/scripts/new-project.mjs" --name "<Name>" [--effort "<Keep effort>"] --dry-run`, show Jason what it will make (the folder, the private repo, each file), and on his yes run it again without `--dry-run`. Nothing by hand. Stop there.

## An existing project

1. Find where the checkout stands: `git fetch`, `git status -sb`; leave alone changes you did not make. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd .` and read how the project checks and ships today: `package.json` scripts, `DEPLOYMENT.md`, `.github/workflows`, `CLAUDE.md`. Note how heavy its ship is (release branches, milestones, a staging step), and find every place that tells a session to run the tests or checks: `CLAUDE.md`, the project's own skills, memory notes, release scripts, workflows.
2. Show Jason one table: the standard, this project, what would change, what stays. The project comes in with `roles: "split"` and its `acronym`, and is asked no level or weight: it ships as it does today, never heavier, its staging rules and rollback kept where it has them. `commands.check` is the lightest check it already has; the toolkit adds no step to its ship command.
3. Below the table: how the project ships today, in two lines; the settings file as it would be written (from `${CLAUDE_PLUGIN_ROOT}/templates/dev-toolkit.json`); and each duplicate check instruction found, with the proposal to cut it to a pointer to `STANDARD.md`'s Checking section and `BUILDER.md`. Where the release script runs the project's check itself, say so and leave it alone (changing it is separate work). Where a workflow under `.github/workflows` repeats the local check, point it out and ask Jason whether to keep it; propose no new workflow.
4. List apart the changes outside the repo: the labels, the tag for the live version, the milestone for the next release, the `production` rename, a host setting.
5. Wait for his yes.

## Outside the repo first, one at a time

6. Each on its own yes from Jason, before the repo work that needs it:
   - The labels: `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" ensure --repo <repo>`.
   - The tag for the live version, on the commit production runs: `git tag vX.Y.Z <commit>` and `git push origin vX.Y.Z`.
   - The milestone for the next release: `gh api repos/<repo>/milestones -f title=<version>`.
   - Where a host deploys from a branch named `release`: a `production` branch at the same commit, `git push origin origin/release:refs/heads/production`.

## In the repo, on the adopt branch

7. Make an issue for it (`gh issue create --repo <repo> --title "Adopt the development toolkit" --body-file <file>`), name the branch with `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" branch chore <n> "adopt toolkit"`, and keep the worktrees folder out of the main checkout's status by adding the line `.claude/worktrees/` to `.git/info/exclude` (a local file, never committed; once is enough), as `start-work.mjs` does. Then make its worktree off `origin/main`: `git worktree add -b <branch> ".claude/worktrees/<branch with / as ->" origin/main`. Work there.
8. Write `.claude/dev-toolkit.json` as shown, with `"roles": "split"` and the `acronym`. Then put the board entry: `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" claim <branch> --session ${CLAUDE_SESSION_ID} --issues <n> --cwd . --data "${CLAUDE_PLUGIN_DATA}"` (the start line's `Session id` if the variable is empty).
9. Put `${CLAUDE_PLUGIN_ROOT}/templates/claude-md-section.md` between its markers in `CLAUDE.md`, filling `{{project}}`, `{{check}}`, `{{base}}` with `main` and `{{live}}` with `` `main` or `production` `` (the settings leave `branches.develop` null: the Integrator's `develop.mjs` makes `develop` when it first runs) (make the file if there is none); then `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd .` writes the `AGENTS.md` section beside it. Then use `claude-md-management` to cut what `STANDARD.md` now covers, including the duplicate check instructions, and show Jason the cut before committing it.
10. Replace any `release-manager-session.md` memory note with a pointer to `/devkit:architect` plus only the facts special to this project.
11. The rename's edits, where there is a `release` branch: every workflow and doc that names it now names `production`.
12. Commit each change as one plain sentence, run the whole check on the branch (`node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`), and ask Jason for his yes to ship it. On his yes, from the main checkout, hold the release role for that one ship: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take <id> "<title>"`, `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --branch <branch> --as <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" drop`.

## After it ships

13. Where there was a rename, on Jason's yes point the host at `production`. After one good deploy from `production`, and on its own yes, whoever ships deletes the old branch: `git push origin --delete release`.
14. Worktrees and branches left from before the toolkit: sweep them up as `/devkit:cleanup` says, with its dry run shown to Jason and `--apply` only on his yes.
15. Refresh the page as `/devkit:dashboard` says, so the project appears on it.
16. Last, install the guard, `node "${CLAUDE_PLUGIN_ROOT}/scripts/git-hook.mjs" install --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, and run `/devkit:architect`: this session becomes the project's Architect.

## A release under way

It is not interrupted: label and place its open issues, leave its branches' names, and put off anything that touches shipping (the rename, the ship command) until it is out.

## Plugins and Remote Control

- Name the plugins the audit found that steer against the standard; turning one off is Jason's.
- Where the audit says Remote Control is not on, propose removing the project line that sets `remoteControlAtStartup` to `false`. The two switches are on this computer: the desktop app's "Connect new sessions to Remote Control" (Settings, Code), and `remoteControlAtStartup: true` in `~/.claude/settings.json` for terminal sessions. A project's own settings can only turn it off. Changing either is Jason's, or done on his yes.
