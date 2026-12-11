---
name: hand-over
description: 'Use when every task in a work session''s plan is done and its tests pass, or when Jason says "hand over", "ready to ship" or that the piece is done: how a piece ends, with hand-over.mjs and one note, or in a basics project with the ship.'
---

# Hand over

This is how a piece ends, by yourself once every task in your plan is done (`WORK.md`), never `superpowers:finishing-a-development-branch`.

1. Run the hand-over, naming the tests for what you touched (each runs once, after the rebase; `--test none` when no test covers the change):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/hand-over.mjs" --test "<command>" --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It rebases on your base, checks every commit, runs the tests, pushes your branch, marks the board and sets your issues to `building`. When it stops, it has pushed nothing: do what it says and run it again. A conflict in the rebase that is not plainly yours goes to Jason.
2. Stop any dev server this session started.

## In a managed project

3. Send the release manager it names one note with your message tool (SendMessage or `send_message`); with none, give Jason the note to pass on. The note is the facts it printed, plus what each issue does in a sentence or two, the rulings you made, and anything you found and did not finish, with why ("outside my area" is not a reason).
4. Tell Jason in a line or two that you handed over, and what you did not finish. Stop there.

## In a basics project

3. Bring the toolkit's `CLAUDE.md` section up on the branch: `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd . --dry-run`. Where it names lines the template lacks, move the project's own to just below `<!-- devkit:end -->` and add `--drop`; where it would change anything, run it and commit.
4. Run the whole check on the branch: `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, and fix what breaks.
5. Ask Jason for his yes to ship: the branch, what it does, and what you did not finish. With no ship command in the settings, ask him how the project ships.
6. On his yes, from the main checkout: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --branch <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`. Try it with `--dry-run` first if you are unsure of its steps.
