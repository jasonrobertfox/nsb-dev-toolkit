---
name: hand-over
description: 'Use when a work session''s change is built and its tests pass, or when Jason says "hand over", "ready to ship", "open the pull request" or "merge it", or asks for a fix after the pull request is open: how a piece ends, with /code-review, hand-over.mjs opening its pull request, Jason''s look at it running, and his merge.'
---

# Hand over

This is how a piece ends, in place of `superpowers:finishing-a-development-branch`. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"`.

1. `/code-review <your branch>`. Sort each finding, and whatever else you found, as `BUILDER.md` says: fix what is broken and commit it; taste is a `--dropped` below.
2. Stop your dev server and give its port back: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" give-back --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
3. Open the pull request, naming the tests for what you touched (`--test none` when none covers it; else `commands.related` on the changed files):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/hand-over.mjs" --test "<command>" [--walkthrough <url>] [--dropped "<words>" …] [--follow-up "<words>|#<n>" …] --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It brings the branch up to its base, checks each commit reports only its own issues, runs the tests, pushes, opens the pull request into `develop` (`main` for a patch), notes there what you dropped, and sets the issues to `to-look`. When it stops, do what it says and run it again.
   `--follow-up` is only for what Jason kept: it files words as a plain issue and lists it there by number; search issues first, and pass `#<n>` for an open match. Classify each one it files as `/devkit:start-feature` says.
   In the Claude app, bind the printed pull request where the app's pull-request status names none.
4. End the turn in one message, with nothing about your own steps: the result running, each part tried and marked "Review only" or "Decision needed"; then what is worth a talk as a short numbered list, a line each, for him to answer "file it" or "let it go". In the app, end the turn with `wrap_up` whose first action is a reply button labelled "Merge it" (a patch: none; it ships with `/devkit:release`; a yes given ahead: none, step 6 at once). Never ask for the merge in words alone: that shows no button. A fix he asks for goes on the same branch, then step 3 again: never a plain push. On "Fix merge conflicts", run `hand-over.mjs` again, then "Merge it" again.
5. What he keeps is step 3 again with a `--follow-up` each; what he leaves unanswered at his "Merge it" is let go.
6. On his "Merge it", the button or his words:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It merges and runs the after-steps; where auto-archive is on, the app archives this session.

A Codex session ends the same way, on his "merge it", in its own chat.
