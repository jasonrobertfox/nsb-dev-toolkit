---
name: hand-over
description: 'Use when Jason says "hand over", "ready to ship" or OKs a feature session''s work after looking at it in development: rebases and checks the branch, pushes it, labels the issue, and hands it to the release manager, or ships it in a project with no release manager.'
---

# Hand over

1. Start only once Jason has OK'd the work in development. If he has not looked yet, set the label `to-look` with `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> to-look --repo <repo>`, tell him what to look at, and stop.
2. Read `.claude/dev-toolkit.json` for `repo`, `level`, `shipping` and `commands`, and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md`.
3. Commit everything, then `git fetch` and `git rebase origin/main`. If the rebase stops on a conflict, resolve it keeping both sides' intent; if you cannot tell what one side meant, run `git rebase --abort` and ask Jason.
4. Run `commands.check` and every test file the change touched. If anything fails, fix it and run them again; never hand over a branch that fails.
5. Check with `git log origin/main..HEAD` that each commit fixing the issue ends with its own line `Reports: #<n>` and none uses GitHub's closing words. Fix the last commit with `git commit --amend`; for an older one, tell Jason which commit is wrong before going on.
6. Push your own branch: `git push -u origin <branch>` (with `--force-with-lease` after a rebase of a branch already pushed, and never on `main` or `production`, the settings' `branches`).
7. Set the label: `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> handed-over --repo <repo>`.

## In a managed project

8. Find the release manager: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --data "${CLAUDE_PLUGIN_DATA}"`. If no session holds the role, ask Jason which one does.
9. Send it the hand-over note with your message tool (SendMessage or `send_message`, to the session the role names); with no such tool, give Jason the note to paste. Do not assume a release branch or milestone exists.
10. The note holds: the branch; the issue `#<n>` and what the change does, in a sentence or two; the `Reports: #<n>` line; whether it is a fix (next patch) or a feature (next minor); and whether it can go as a patch (a small fix, not risky, no database or deploy change).
11. Stop there: never push `main`, merge, or run the ship command yourself.

## In a basics project

8. Ask Jason for his yes to ship, naming the branch and what it does. If he says no or not yet, stop; the label stays `handed-over`.
9. On his yes, ship the way `STANDARD.md`'s Shipping section says for this project's `shipping` setting, with `commands.ship`. The check in step 4 counts: do not run it again unless the code has changed since. If `commands.ship` is null, say so and ask Jason how this project ships instead of guessing.
10. After the ship, close the issue with the version as the Shipping section says; no further label is needed.
