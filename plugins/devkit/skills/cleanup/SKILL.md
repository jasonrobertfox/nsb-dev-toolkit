---
name: cleanup
description: 'Use when Jason says "clean up", "sweep", "stale worktrees", "old branches" or "leftovers": removes the worktrees and branches whose work is already on main, after a dry run and his yes.'
---

# Clean up

It removes only what is already safe on main. It never uses a forced removal, never touches a branch that is not merged, and tells no other session anything.

1. Find the folders open sessions are using: with a tool that lists this app's sessions if you have one, else ask Jason which sessions are open. Each folder is a `--keep`.
2. Dry run, which changes nothing:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" "<folder>"

   Tell Jason in plain words what would go, what stays and why, and which merged branches are on GitHub.
3. On his yes, the same command with `--apply`:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" --apply

   Say what was removed and what could not be, with the reason given.
4. Merged branches on GitHub are deleted only on a second, separate yes:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" --apply --remote
