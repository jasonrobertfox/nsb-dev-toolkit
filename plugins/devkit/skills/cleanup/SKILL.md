---
name: cleanup
description: 'Use when Jason says "clean up", "sweep", "stale worktrees", "old branches" or "leftovers": removes the worktrees and branches whose work is already on main or on `origin/develop`, after a dry run and his yes.'
---

# Clean up

What a sweep may remove is in `INTEGRATOR.md`'s Closing; the script keeps to it and tells no other session anything. As each piece is finished, `finish.mjs` sweeps it alone. After a release, in a project whose `roles` is `split` the Integrator's closing runs steps 3 and 4 with no question; in one that has not moved, the closing question in `/devkit:release-manager` shows this dry run, and Jason's one yes covers steps 3 and 4. A sweep he asks for by itself goes step by step:

1. Find the folders open sessions are using: with a tool that lists this app's sessions if you have one, else ask Jason which sessions are open. Each folder is a `--keep`. If you cannot tell which sessions are open, do not apply: show the dry run and stop.
2. Dry run, which changes nothing:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" "<folder>"

   Tell Jason in plain words what would go, what stays and why, and which merged branches are on GitHub.
3. On his yes, the same command with the same `--keep` folders and `--apply`. It removes worktrees and branches here and nothing on GitHub:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" --apply

   Say what was removed and what could not be, with the reason given.
4. Merged branches on GitHub are deleted only on a second, separate yes, except after a release, as above. First show them, with the same `--keep` folders:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" --remote

   On his yes to that list, delete them on GitHub; this removes nothing here:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" --apply --remote
