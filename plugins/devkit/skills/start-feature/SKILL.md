---
name: start-feature
description: 'Use when Jason says "start a feature", "new feature" or "fix #" with an issue number, or otherwise asks for new development work: sets up the issue, its label, the branch and worktree, and this session''s title, then starts the design.'
---

# Start a feature

1. Read `.claude/dev-toolkit.json` and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md`. If the settings file is missing, tell Jason the project is not on the standard yet, offer `/devkit:adopt`, and stop.
2. Find where the checkout stands: read the session-start line (level, release manager, open release, `Session id`), then run `git fetch` and `git status -sb`. Leave alone any uncommitted changes you did not make, and tell Jason about them.
3. If Jason named an issue ("fix #12"), read it with `gh issue view <n> --repo <repo>`. If the work has no issue, create one without asking: write Jason's words, quoted, to a temp file and run `gh issue create --repo <repo> --title "<a short title from his words>" --body-file <that file>`; it prints the issue's URL, and the number is its last path segment. If `gh` fails (signed out, offline), tell Jason what it said and stop.
4. Set the label: `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> building --repo <repo>`. If GitHub says the label does not exist, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" ensure --repo <repo>` on Jason's yes, then set it again.
5. When the settings' `shipping` is `full`, put the issue in the open milestone only if Jason or the release manager said which release: `gh issue edit <n> --repo <repo> --milestone vX.Y.0`. Otherwise, and always in a `light` project (the default), skip this step.
6. Name the branch: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" branch <feat|fix|chore> <n> "<issue title>"`, with `feat` for new behaviour, `fix` for a bug and `chore` for the rest.
7. If this session already sits in a worktree on an app-made `claude/…` branch that is not pushed (`git status -sb` shows no upstream), rename it with `git branch -m <branch>` and run `git rebase origin/main`; if the rebase stops on a conflict, run `git rebase --abort`, tell Jason, and stop.
8. If it sits in a worktree on a pushed branch or one not named `claude/…`, keep working there, do not nest a worktree, and tell Jason the branch name does not fit the standard.
9. Otherwise make a worktree off `origin/main` from the main checkout's root (the parent of the folder `git rev-parse --path-format=absolute --git-common-dir` prints): `git worktree add -b <branch> ".claude/worktrees/<branch with / as ->" origin/main`, and do all the work in that folder.
10. Name the session: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" title <n> "<issue title>"`, and set it with your session tool (`mcp__ccd_session_mgmt__set_session_title` in the desktop app); with no such tool, or if it refuses, tell Jason the title to use.
11. Write the branch and session title on the issue: `gh issue comment <n> --repo <repo> --body "Branch: <branch>. Session: <title>."`.
12. In a managed project, tell the release manager the feature has started only if the session-start line names one; never ask it for permission to start.
13. Continue with `superpowers:brainstorming` for the feature itself, unless it is a small fix you can make straight away.

## In a managed project, all along

- Never push `main`: push only your own branch, and leave shipping to the release manager.
- Ask the release manager for any number the settings' `counters` names, such as a migration number; never pick one yourself.
- When `devServer.oneAtATime` is true, ask the release manager for the dev server before starting it.
- To reach the release manager, send a message to its session if you have a tool for that (SendMessage or `send_message`); otherwise give Jason the message to paste.
- When the session-start line names no release manager, ask Jason instead for a shared number or the dev server.
