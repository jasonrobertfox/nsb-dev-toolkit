---
name: start-feature
description: 'Use when Jason says "start a feature", "new feature" or "fix #" with an issue number, or otherwise asks for new development work, and when a session starts from a work brief: sets up the issue, the branch, the worktree and the entry on the board, and this session''s title, then starts the design. In a managed project work starts at the release manager instead.'
---

# Start a feature

1. Read `.claude/dev-toolkit.json` and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md`. If the settings file is missing, tell Jason the project is not on the standard yet, offer `/devkit:adopt`, and stop.
2. Find where the checkout stands: read the session-start line (level, release manager, work in flight, `Session id`), then run `git fetch` and `git status -sb`. Leave alone any uncommitted changes you did not make, and tell Jason about them.

## Started from a brief

If this session was started from a work brief, it already sits in a worktree on a standard branch with an entry on the board. Put your session id on that entry and set the title the brief names:

    node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" claim <branch> --session ${CLAUDE_SESSION_ID} --cwd . --data "${CLAUDE_PLUGIN_DATA}"

If `${CLAUDE_SESSION_ID}` is empty, use the `Session id` from the start line. Set the title with your session tool (`mcp__ccd_session_mgmt__set_session_title` in the desktop app); with no such tool, or if it refuses, tell Jason the title to use. Nothing else: the issue, label and worktree are done. Then follow the brief: read the design; where it says "prototype first", build the throwaway prototype and get Jason's pick into the design doc, as the brief says; then write the plan and wait for Jason's OK before any code.

## In a managed project, not started from a brief

When the start line names a release manager, tell Jason that work in this project starts at the release manager, which sets it up and starts its session, and stop. If Jason says to go ahead here anyway, carry on below.

## Otherwise

3. If Jason named an issue ("fix #12"), read it with `gh issue view <n> --repo <repo>`. If the work has no issue, create one without asking: write Jason's words, quoted, to a temp file and run `gh issue create --repo <repo> --title "<a few words of your own>" --body-file <that file>`; it prints the issue's URL, and the number is its last path segment. If `gh` fails (signed out, offline), tell Jason what it said and stop.
4. When the settings' `shipping` is `full`, put the issue in the open milestone only if Jason or the release manager said which release: `gh issue edit <n> --repo <repo> --milestone vX.Y.0`. Otherwise, and always in a `light` project (the default), skip this step.
5. Pick the kind: `feat` for new behaviour, `fix` for a bug, `chore` for the rest. Pick a few words of your own for the title (letters, digits and spaces), and the folders or files the work will touch.
6. If this session already sits in a worktree on an app-made `claude/…` branch that is not pushed (`git status -sb` shows no upstream), keep it: name the branch with `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" branch <kind> <n> "<your few words>"`, rename it with `git branch -m <branch>`, and rebase it on the project's base: `git rebase origin/develop` where the project names `develop`, else `git rebase origin/main`; if the rebase stops on a conflict, run `git rebase --abort`, tell Jason, and stop. Then set the label with `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> building --repo <repo>` and put the work on the board:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" claim <branch> --session ${CLAUDE_SESSION_ID} --issues <n> --paths <folders> --cwd . --data "${CLAUDE_PLUGIN_DATA}"

7. If it sits in a worktree on a pushed branch or one not named `claude/…`, keep working there, do not nest a worktree, tell Jason the branch name does not fit the standard, and claim it on the board as in step 6.
8. Otherwise set the work up in one step, from the main checkout. Try it first with `--dry-run`:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --type <kind> --issue <n> --title "<your few words>" --paths <folders> --dry-run --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It names any branches and files the work would share and goes on: whoever ships resolves a clash when it merges. Then run it without `--dry-run`. It makes the branch off the project's base, `origin/develop` where it has one and `origin/main` otherwise or for a `--patch`, the worktree, the entry on the board and the `building` label, and prints the worktree, the branch and the session title. Claim the entry with `work.mjs claim <branch> --session ${CLAUDE_SESSION_ID} --cwd <worktree> --data "${CLAUDE_PLUGIN_DATA}"`, and do all the work in that worktree.
9. Set the session's title to the one printed, or `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" title <n> "<your few words>"`, as in "Started from a brief".
10. Then, in this session: design it with Jason by `superpowers:brainstorming` (a fix where everything is in the request is done straight away, as brainstorming says, and brainstorming ends early only when Jason says so in his own words, which the doc then says), and commit the approved design doc on the branch under `docs/superpowers/specs/`. A design that says "prototype first" (a new screen or component with nothing to copy, as `/devkit:ask` says) gets a throwaway prototype in the project's own code before its plan, with no tests and no review, shown to Jason on your own dev server, and his pick written into the doc. Write the plan with `superpowers:writing-plans` under `docs/superpowers/plans/` and wait for Jason's OK. Build it inline with `superpowers:executing-plans`, test-first with `superpowers:test-driven-development`, with no review per task or for the branch and only the tests for what you touched. When every task is done and the tests for what you touched pass, hand over by yourself with `/devkit:hand-over`, never `superpowers:finishing-a-development-branch`.

## All along

- In a managed project, never push `main`: push only your own branch, and leave shipping to the release manager. In a basics project you ship your own work, on Jason's yes, through `/devkit:hand-over`.
- A shared number, such as a migration number, comes from the release manager when it plans the work, noted on the issue; in a basics project, pick the next one yourself.
- Start no dev server by yourself and never ask to. When Jason asks to look, start one for your worktree on the port and command `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints, with `PORT` set to that port, give him the address, and stop it when you hand over; only where `devServer.oneAtATime` is true, say in one line that it is the one server.
- Finish what you find: a fault or loose end in what you build is part of the piece, fixed here even outside your area, which is where you start, not a fence. File a GitHub issue only for what Jason himself sets aside or a different feature that needs its own design, after asking him, and never to avoid finishing.
- Send no message to any session but your hand-over note: a file outside your area you just touch, and the release manager resolves any clash when it merges, and when your plan is really two pieces, say so to Jason as you show it.
- When something waits on Jason to look at (your plan, a prototype, a screen he asked to see), label the issue `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> to-look --repo <repo>` and show it to him.
