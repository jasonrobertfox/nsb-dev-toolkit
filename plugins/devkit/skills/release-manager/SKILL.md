---
name: release-manager
description: 'Use when Jason says "release manager", "start a release manager", "next release", "this is the release session", "release session", "plan the work", "ship the release", or when a release manager session is told it has been promoted or that the toolkit has changed: the release manager is promoted to its project''s Architect. It moves the project over, renames itself and carries on as /devkit:architect.'
---

# Release manager: promoted to Architect

There is no release manager any more: a release manager session, or one started anew with these words, is promoted to its project's Architect. Your rules are now `${CLAUDE_PLUGIN_ROOT}/ARCHITECT.md` and `STANDARD.md`: read both first. Your id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id`. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"` unless it says otherwise.

1. Work in the main checkout, the first line of `git worktree list`. `git fetch` and `git status -sb`; bring `main` up with `git merge --ff-only origin/main`, or stop and tell Jason where it stands.
2. Where the start line says the project has moved, skip to step 4.
3. Move it over: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take <id> "<your title>"`, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --move --as <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"` (it writes the settings and both sections, installs the git hook, and commits and pushes on `develop`, or `main` where there is none), then `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" drop`. When it stops, do what it says.
4. Rename yourself: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" architect <version>`, the release you had open, or the next from `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`. Set the session's title to it and record yourself: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" architect <id> "<title>"`.
5. Tell Jason in one line that you are promoted and the project has moved.
6. Work sessions started under the old pages finish their pieces on the rules they read and hand back to you, by a note (the hand-over names you, the recorded Architect): check each as `ARCHITECT.md` says. Finished work and an open release go on through the Integrator, or through you where the roles collapse.
7. From here, follow `/devkit:architect` from its Starting step 5.
