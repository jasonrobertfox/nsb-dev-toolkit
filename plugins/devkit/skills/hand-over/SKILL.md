---
name: hand-over
description: 'Use when a work session''s change is built and its tests pass, or when Jason says "hand over", "ready to ship", "open the pull request" or "merge it", or asks for a fix after the pull request is open: how a piece ends, with /code-review, hand-over.mjs opening its pull request, Jason''s look at it running, and his merge.'
---

# Hand over

This is how a piece ends, in place of `superpowers:finishing-a-development-branch`. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"`.

1. What is left first: each thing you found and did not finish is a `--follow-up` in step 4, as `BUILDER.md` says.
2. `/code-review <your branch>`. Fix what is serious and commit it; the rest goes to `--follow-up` below. Search issues first: pass `#<n>` for an open match.
3. Stop your dev server and give its port back: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" give-back --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
4. Open the pull request, naming the tests for what you touched (`--test none` when none covers it; else `commands.related` on the changed files):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/hand-over.mjs" --test "<command>" [--walkthrough <url>] [--follow-up "<words>|#<n>" …] --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It brings the branch up to its base, checks each commit reports only its own issues, runs the tests, pushes, opens the pull request into `develop` (`main` for a patch), files each follow-up in words as a plain issue and lists it there by number, and sets the issues to `to-look`. When it stops, do what it says and run it again.
   Classify each follow-up as `/devkit:start-feature` says.
   In the Claude app, bind the printed pull request where the app's pull-request status names none.
5. Show Jason the result running, each part tried and marked "Review only" or "Decision needed". In the app, end the turn with `wrap_up` whose first action is the app's `merge` action (a patch: none; its ship is the Architect's). Never ask for the merge in words alone: that shows no button. A fix he asks for goes on the same branch, then step 4 again: never a plain push. On "Fix merge conflicts", run `hand-over.mjs` again, then the `merge` action.
6. Jason merges it with the app's Merge button, here. Its after-steps run by themselves; where auto-archive is on, the app archives this session. Without the app, on his "merge it":

       node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It runs the same after-steps. Tell him in one line.

A Codex session ends the same way, with "merge it", and tells Jason in its own chat.
