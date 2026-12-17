---
name: hand-over
description: 'Use when every task in a builder''s plan is done and its tests pass, or when Jason says "hand over", "ready to ship" or that the piece is done: how a piece ends, with hand-over.mjs, a walkthrough and one note to the Architect.'
---

# Hand over

This is how a piece ends, by yourself once every task in your plan is done, never `superpowers:finishing-a-development-branch`.

1. What is left first: file each thing you found and did not finish as `BUILDER.md` says (`gh issue create --repo <repo> --title "<few words>" --body-file <file>`).
2. Run the hand-over, naming the tests for what you touched (each runs once, after the rebase; `--test none` when no test covers the change):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/hand-over.mjs" --test "<command>" --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It rebases on your base, checks every commit, runs the tests, pushes your branch, marks the board and sets your issues to `building`. When it stops, it has pushed nothing: do what it says and run it again. A rebase conflict that is not plainly yours goes to the Architect.
3. The walkthrough: what changed, from the real piece running or its real output (screenshots, or a short private page), each part tried and marked "Review only" or "Decision needed".
4. Stop any dev server this session started.
5. One note to the Architect (`node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"` names it): with your message tool, or as your final message where the Architect started this session; with neither, give it to Jason to pass on. It holds the facts printed, the walkthrough's link, what each issue does in a sentence, your rulings, the Codex jobs you ran and how each ended, and what you filed. Where the roles have collapsed, you are the Architect: go on as `/devkit:architect` says.
6. A Codex builder hands back the same way: the hand-over pushes its branch, and it comments the note on its issue.
