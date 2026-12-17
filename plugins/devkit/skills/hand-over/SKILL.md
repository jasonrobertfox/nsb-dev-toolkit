---
name: hand-over
description: 'Use when every task in a builder''s or work session''s plan is done and its tests pass, or when Jason says "hand over", "ready to ship" or that the piece is done: how a piece ends, with hand-over.mjs, a walkthrough and one note, or in a basics project with the ship.'
---

# Hand over

This is how a piece ends, by yourself once every task in your plan is done, never `superpowers:finishing-a-development-branch`.

1. What is left first: in a `split` project, file each thing you found and did not finish as `BUILDER.md` says (`gh issue create --repo <repo> --title "<few words>" --body-file <file>`); where the project has not moved, name it in the note, with why ("outside my area" is not a reason).
2. Run the hand-over, naming the tests for what you touched (each runs once, after the rebase; `--test none` when no test covers the change):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/hand-over.mjs" --test "<command>" --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It rebases on your base, checks every commit, runs the tests, pushes your branch, marks the board and sets your issues to `building`. When it stops, it has pushed nothing: do what it says and run it again. A rebase conflict that is not plainly yours goes to the Architect, or the release manager.
3. In a `split` project, the walkthrough: what changed, from the real piece running or its real output (screenshots, or a short private page), each part tried and marked "Review only" or "Decision needed".
4. Stop any dev server this session started.

## With an Architect or a release manager

5. One note, to the Architect (`node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"` names it) or the release manager the hand-over names: with your message tool, or as your final message where the Architect started this session; with neither, give it to Jason to pass on. It holds the facts printed, the walkthrough's link, what each issue does in a sentence, your rulings, the Codex jobs you ran and how each ended, and what you filed.
6. A Codex builder hands back the same way: the hand-over pushes its branch, and it comments the note on its issue.
7. In a project that has not moved, tell Jason in a line or two that you handed over, and what you did not finish. Stop there.

## In a basics project

5. Bring the toolkit's `CLAUDE.md` section up on the branch: `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd . --dry-run`. Where it names lines the template lacks, move the project's own to just below `<!-- devkit:end -->` and add `--drop`; where it would change anything, run it and commit.
6. Run the whole check on the branch: `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, and fix what breaks.
7. Ask Jason for his yes to ship: the branch, what it does, and what you did not finish.
8. On his yes, from the main checkout: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --branch <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`. Try it with `--dry-run` first if you are unsure of its steps.
