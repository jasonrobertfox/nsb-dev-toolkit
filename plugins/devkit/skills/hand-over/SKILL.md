---
name: hand-over
description: 'Use when Jason says "hand over", "ready to ship" or that a work session''s piece is done: rebases the branch, runs only the tests for what it touched, pushes it, marks it handed over, and sends the release manager one note, or ships it in a project with no release manager.'
---

# Hand over

Start when Jason says the piece is done. Read `.claude/dev-toolkit.json` for `repo`, `level`, `shipping` and `commands`, and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md`.

1. Commit everything, then `git fetch` and `git rebase origin/main`. If the rebase stops on a conflict that is not plainly yours to resolve, run `git rebase --abort` and tell Jason.
2. Run only the tests for what you touched, once, and see that they cover it well. Run the full suite only if Jason asks. A test that passes only on a rerun is flaky: tell Jason; never rerun it until it is green.
3. Check with `git log origin/main..HEAD` that every commit ends with its own line `Reports: #<n>` for the issue it answers, and that none uses GitHub's closing words. Fix the last commit with `git commit --amend`; for an older one, tell Jason which commit is wrong before going on.
4. Push your own branch: `git push -u origin <branch>` (with `--force-with-lease` after a rebase of a branch already pushed, and never on `main` or `production`).
5. Mark it handed over on the board with `work.mjs hand-over`, and on each issue it answers:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" hand-over <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"
       node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> handed-over --repo <repo>

## In a managed project

6. Find the release manager: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --data "${CLAUDE_PLUGIN_DATA}" --cwd .`. If no session holds the role, ask Jason which one does.
7. Send it one note with your message tool (SendMessage or `send_message`, to the session the role names); with no such tool, give Jason the note to paste. The note holds the branch; each issue `#<n>` and what the change does, in a sentence or two; whether each is a fix or a feature; and the tests you ran.
8. Stop there. Send no other message to any session, and never push `main`, merge, or run the ship command yourself.

## In a basics project

6. Ask Jason for his yes to ship, naming the branch and what it does. If he says no or not yet, stop; the label stays `handed-over`.
7. On his yes, ship the way `STANDARD.md`'s Shipping section says for this project's `shipping`: the whole check once, then merge the branch into `main`, push it and run `commands.ship`, as that section's steps give them. If `commands.ship` is null, ask Jason how this project ships instead of guessing.
8. After the ship, close the issue with the version as the Shipping section says, and take the branch off the board with `work.mjs drop <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
