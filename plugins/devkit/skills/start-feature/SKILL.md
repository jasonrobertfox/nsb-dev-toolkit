---
name: start-feature
description: 'Use when Jason says "start a feature", "new feature" or "fix #" with an issue number, or otherwise asks for new development work, and when a session starts from a work brief: a builder''s start (the claim, the title, then the design), or in a basics project the issue, the branch, the worktree and the board entry too. In a project with an Architect or a release manager, work starts there instead.'
---

# Start a feature

1. Read `.claude/dev-toolkit.json`. If it is missing, tell Jason the project is not on the standard yet, offer `/devkit:adopt`, and stop.
2. Find where the checkout stands: the session-start line, which also says which way the project works, then `git fetch` and `git status -sb`.

## Started from a brief

Run the claim command your brief gives, with this session's id (`${CLAUDE_SESSION_ID}`, or the start line's `Session id`), and set the title the brief names with your session tool (else tell Jason the title). The issue, labels and worktree are done. Then follow your page: `BUILDER.md` in a `split` project, from the brief's intent to the design with Jason by `superpowers:brainstorming`; else `WORK.md`.

## Not started from a brief, with an Architect or a release manager

Tell Jason in one line that work in this project starts at the Architect (in a `split` project) or the release manager, which places the issue and starts its session, and stop.

## In a basics project

3. The issue: the one Jason named (`gh issue view <n> --repo <repo>`), or a new one made without asking: Jason's words, quoted, in a temp file, and `gh issue create --repo <repo> --title "<a few words of your own>" --body-file <file>`. If `gh` fails, tell Jason what it said and stop.
4. Pick the kind (`feat`, `fix` or `chore`), a few words of your own for the title, and the folders the work will touch.
5. If this session sits in a worktree on an app-made `claude/…` branch that is not pushed, keep it: name the branch with `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" branch <kind> <n> "<few words>"`, rename it with `git branch -m <branch>`, rebase it on `origin/main` (on a conflict, `git rebase --abort`, tell Jason and stop), label the issue `building` with `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> building --repo <repo>`, and claim it:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" claim <branch> --session <session id> --issues <n> --paths <folders> --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   In a worktree on another branch, keep working there, tell Jason its name does not fit the standard, and claim it the same way.
6. Otherwise set it up from the main checkout, first with `--dry-run`, then without:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --type <kind> --issue <n> --title "<few words>" --paths <folders> --dry-run --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It names any files shared with other work and goes on. It prints the worktree, the branch, the title and a brief. Claim the entry from the worktree with the brief's claim command, set the title, and work there.
7. Design it with Jason by `superpowers:brainstorming`: short for small work (a line or two for a one-line fix), never skipped. Commit the approved design under `docs/superpowers/specs/` on the branch. Then plan and build as `BUILDER.md` says, with `WORK.md`'s differences after the design.
