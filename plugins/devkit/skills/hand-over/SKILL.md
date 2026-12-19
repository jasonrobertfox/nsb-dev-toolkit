---
name: hand-over
description: 'Use when a work session''s change is built and its tests pass, or when Jason says "hand over", "ready to ship", "open the pull request" or "merge it": how a piece ends, with /code-review, hand-over.mjs opening its pull request, Jason''s look at it running, and finish.mjs on his "merge it".'
---

# Hand over

This is how a piece ends, in place of `superpowers:finishing-a-development-branch`. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"`.

1. What is left first: file each thing you found and did not finish as `BUILDER.md` says (`gh issue create --repo <repo> --title "<few words>" --body-file <file>`, linked from your issue).
2. `/code-review` on your own diff. Fix what is serious and commit it; the rest goes to `--follow-up` below.
3. Open the pull request, naming the tests for what you touched (`--test none` when no test covers the change):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/hand-over.mjs" --test "<command>" [--walkthrough <url>] [--follow-up "<words>|#<n>" …] --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It brings the branch up to its base, checks every commit reports only its own issues, runs the tests once, pushes, files each follow-up in words as a plain issue, opens the pull request into `develop` (`main` for a patch) with its Follow-ups by number, and sets the issues to `to-look`. When it stops, it has pushed nothing: do what it says and run it again.
4. Show Jason the result running, each part tried and marked "Review only" or "Decision needed", and give him the pull request's link in one line. A fix he asks for goes on the same branch, then step 3 again.
5. On his "merge it":

       node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"

   It merges through GitHub, follows the live folder and the dev preview, labels the issues `finished` and clears the board. Tell him in one line; the app archives this session.
6. Stop any dev server this session started.

A Codex session ends the same way, and tells Jason in its own chat.
