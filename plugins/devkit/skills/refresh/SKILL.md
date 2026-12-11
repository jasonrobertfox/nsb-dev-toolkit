---
name: refresh
description: 'Use when Jason says "the toolkit has been updated", "refresh yourself", "use the latest rules" or "refresh to the latest toolkit", or when a note says the toolkit was updated while this session ran: re-reads the rules and follows them from here on, and, in the session that ships for the project, brings a project that is behind up as its own patch on Jason''s yes.'
---

# Refresh to the latest toolkit

The toolkit's skills and standard are files in its clone, so what is on disk is always the latest; what this session read earlier may not be. Its list of skills and its hooks reload only when Jason types `/reload-plugins` or starts a new session.

## Every session

1. Re-read `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` and the skills this session works under: the release manager `/devkit:release-manager`; a work session `/devkit:start-feature`'s "Started from a brief" and `/devkit:hand-over`, reading its brief's rules as the standard now gives them. Follow them from here on, and redo nothing already done.
2. Tell Jason in a line or two what changed that matters to this session, from the new version's entry in the toolkit's `CHANGELOG.md` (`${CLAUDE_PLUGIN_ROOT}/../../CHANGELOG.md`).
3. When the note came with a message from Jason about something else, answer that first; the rest comes after.

A work session stops there.

## The session that ships for the project

That is the release manager in a managed project, or the session of a basics project. In a managed project where no session holds the role (`node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --data "${CLAUDE_PLUGIN_DATA}" --cwd .`), ask Jason which one does, and stop.

4. See whether the project is behind: `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd . --dry-run`. "nothing behind" ends it here, also when it adds that `origin/develop` holds the refresh. A dry run that ends "run the refresh in the develop checkout" means `origin/develop` holds the project's settings and they are the ones behind: after step 5, skip steps 6 to 8 and do the refresh on `develop` in the release manager's checkout of it, `.claude/worktrees/develop`: `refresh.mjs` there, one commit ending `Reports: #<n>`, the whole check, `git push origin develop`; it ships with that release. So does a refresh already under way end it: a `fix/*-toolkit-refresh` branch on the board (`node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" list --cwd . --data "${CLAUDE_PLUGIN_DATA}"`) or on origin (`git ls-remote --heads origin "fix/*-toolkit-refresh"`).
5. Make its issue without asking: write the dry run's lines to a temp file and run `gh issue create --repo <repo> --title "Bring <project> up to toolkit <version>" --body-file <that file>`, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> building --repo <repo>`.
6. In a managed project whose dry run names `branches.develop`, make `develop` first: `node "${CLAUDE_PLUGIN_ROOT}/scripts/develop.mjs" --cwd .`, adding `--from main` when the local `main` holds merged work not yet shipped (`git log origin/main..main` lists commits) or `--from release/vX.Y.0` in a full project with an open release branch, so no merged work is left off it; then the whole check in its checkout, `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd "<develop checkout>" --data "${CLAUDE_PLUGIN_DATA}"`, and only once it passes, `git push origin develop`. With such a candidate, the refresh then goes on `develop` in that checkout (refresh.mjs, one commit ending `Reports: #<n>`, the check, `git push origin develop`), ships with that release, and you stop; a light project's local `main` is left where it is, never reset. With none, go on to step 8.
7. In a project without `develop`, when the local `main` already holds merged work not yet shipped (`git log origin/main..main` lists commits), the change goes on that candidate instead, since a patch shipped alone from there would ship the candidate too: in the main checkout run `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd .`, commit it in one sentence ending with its own line `Reports: #<n>`, tell Jason it ships with the release, and stop.
8. Otherwise it is a patch of its own. It needs no design doc: it copies rules Jason already approved in the toolkit.
   - A worktree off `origin/main`, never `develop`, on the board: `git worktree add -b fix/<n>-toolkit-refresh ".claude/worktrees/fix-<n>-toolkit-refresh" origin/main`, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" claim fix/<n>-toolkit-refresh --session <this session's id> --issues <n> --cwd <worktree> --data "${CLAUDE_PLUGIN_DATA}"`.
   - In it, `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd .`, then one commit: "The toolkit's CLAUDE.md section and version are brought up to <version>." with its own line `Reports: #<n>`.
   - The whole check once, there, with nothing uncommitted: `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`. Fix what breaks.
   - Ask Jason for his yes, naming what changes. On Jason's yes, ship it as a patch, the next patch number, the way `/devkit:release-manager`'s Shipping says; in a basics project, as `/devkit:hand-over`'s basics steps say.
