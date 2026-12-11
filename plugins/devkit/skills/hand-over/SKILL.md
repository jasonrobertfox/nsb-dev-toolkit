---
name: hand-over
description: 'Use when every task in a work session''s plan is done and its tests pass, or when Jason says "hand over", "ready to ship" or that the piece is done: rebases the branch, runs only the tests for what it touched, pushes it, marks it handed over, and sends the release manager one note, or ships it in a project with no release manager.'
---

# Hand over

Start by yourself when every task in your plan is done and the tests for what you touched pass, with no "done" from Jason, or when he says the piece is done. Read `.claude/dev-toolkit.json` for `repo`, `level`, `shipping` and `commands`, and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md`. This is how a piece ends, never `superpowers:finishing-a-development-branch`: no merge menu, no pull request.

1. Commit everything, then `git fetch` and rebase on the base your brief names: `git rebase origin/develop` in a managed project, `git rebase origin/main` in a basics one or for a patch, or `git rebase origin/<that branch>` when your brief started it from another piece; a rebase on any other would flatten that base's merges into your branch or carry unreleased work into a patch. If the rebase stops on a conflict that is not plainly yours to resolve, run `git rebase --abort` and tell Jason.
2. Run only the tests for what you touched, once, and see that they cover it well. Run the full suite only if Jason asks. A test that passes only on a rerun is flaky: tell Jason; never rerun it until it is green.
3. Check with `git log origin/<base>..HEAD` (the base you rebased on) that every commit ends with its own line `Reports: #<n>` for the issue it answers, and that none uses GitHub's closing words. Fix the last commit with `git commit --amend`; for an older one, tell Jason which commit is wrong before going on.
4. Push your own branch: `git push -u origin <branch>` (with `--force-with-lease` after a rebase of a branch already pushed, and never on `main`, `develop` or `production`).
5. Stop any dev server this session started. Mark the branch handed over on the board with `work.mjs hand-over`, and set each issue it answers that carries `to-look` back to `building`:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" hand-over <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"
       node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> building --repo <repo>

## In a managed project

6. Find the release manager: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --data "${CLAUDE_PLUGIN_DATA}" --cwd .`. If no session holds the role, ask Jason which one does.
7. Send it one note with your message tool (SendMessage or `send_message`): to the session titled with the name the role gives (the start line shows it), or else to the session that started this one. With no way to message it, give Jason the note and tell him in one line to pass it on. The note holds the branch; each issue `#<n>` and what the change does, in a sentence or two; whether each is a fix or a feature; the tests you ran; and anything you found and didn't finish, with why. "Outside my area" is not a reason. It also names the design and plan files.
8. Then tell Jason in one or two lines that you handed over, and anything you found and didn't finish, with why. Stop there. Send no other message to any session, and never push `main`, merge, or run the ship command yourself.

## In a basics project

6. First bring the toolkit's `CLAUDE.md` section up on the branch: `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd . --dry-run`; where it names lines the template lacks, move the project's own to just below `<!-- devkit:end -->` and add `--drop` to let the rest go; where it would change anything, run it and commit in one plain sentence. Then run the whole check once on the branch, as `STANDARD.md`'s Shipping and Checking sections say, and fix what breaks: always, before `main` is pushed, even where the ship command or a workflow runs the checks again after the push.
7. Then ask Jason for his yes to ship, naming the branch, what it does, and anything you found and didn't finish, with why. If he says no or not yet, stop; the branch stays handed over on the board.
8. On his yes, ship the way the Shipping section says for this project's `shipping`: in the main checkout (the first line of `git worktree list`), merge the branch into `main` with `git merge --ff-only <branch>`, or with a merge commit when it cannot fast-forward; then push `main` and run `commands.ship`. If `commands.ship` is null, ask Jason how this project ships instead of guessing.
9. After the ship, close the issue with the version as the Shipping section says, and take the branch off the board with `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" drop <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
