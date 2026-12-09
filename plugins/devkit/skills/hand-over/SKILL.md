---
name: hand-over
description: 'Use when Jason says "hand over", "ready to ship" or OKs a work session''s work after looking at it in development: rebases the branch, runs only the tests for what it touched, pushes it, marks it handed over, and sends the release manager one note, or ships it in a project with no release manager.'
---

# Hand over

1. Start only once Jason has OK'd the work in development. If he has not looked yet, set the label `to-look` with `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> to-look --repo <repo>`, tell him what to look at, and stop.
2. Read `.claude/dev-toolkit.json` for `repo`, `level`, `shipping` and `commands`, and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md`.
3. Commit everything, then `git fetch` and `git rebase origin/main`. If the rebase stops on a conflict you can resolve keeping both sides' intent, do; if you cannot tell what one side meant, run `git rebase --abort`, leave it for the release manager, and say so in the note.
4. Run only the tests for what you touched, once. If one fails, fix it and run that test again; a test that passes only on a rerun is flaky: tell Jason, do not run it until it is green. Run the full suite only if Jason asks: otherwise it runs once, on the code that ships. Once they pass, do not run them again unless the code changes.
5. Check with `git log origin/main..HEAD` that each commit fixing an issue ends with its own line `Reports: #<n>` and none uses GitHub's closing words. Fix the last commit with `git commit --amend`; for an older one, tell Jason which commit is wrong before going on.
6. See what the branch shares with other work: `node "${CLAUDE_PLUGIN_ROOT}/scripts/overlap.mjs" --cwd .`. If it lists anything, tell Jason which branches and files. It only reports; go on.
7. Push your own branch: `git push -u origin <branch>` (with `--force-with-lease` after a rebase of a branch already pushed, and never on `main` or `production`, the settings' `branches`).
8. Mark it handed over on the board with `work.mjs hand-over`, and on each issue it answers:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" hand-over <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"
       node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> handed-over --repo <repo>

## In a managed project

9. Find the release manager: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --data "${CLAUDE_PLUGIN_DATA}" --cwd .`. If no session holds the role, ask Jason which one does.
10. Send it one note with your message tool (SendMessage or `send_message`, to the session the role names); with no such tool, give Jason the note to paste. The note holds: the branch; each issue `#<n>` and what the change does, in a sentence or two; whether each is a fix (next patch) or a feature (next minor), and whether it can go as a patch (a small fix, not risky, no database or deploy change); the tests you ran; and anything step 3 or 6 found.
11. Stop there. Send no other message to any session, and never push `main`, merge, or run the ship command yourself.

## In a basics project

9. Ask Jason for his yes to ship, naming the branch and what it does. If he says no or not yet, stop; the label stays `handed-over`.
10. On his yes, ship the way `STANDARD.md`'s Shipping section says for this project's `shipping` setting. Its step 1, the whole check, runs there once, on the code that ships; the tests from step 4 are not run again. If `commands.ship` is null, say so and ask Jason how this project ships instead of guessing.
11. After the ship, close the issue with the version as the Shipping section says, and take the branch off the board with `work.mjs drop <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
