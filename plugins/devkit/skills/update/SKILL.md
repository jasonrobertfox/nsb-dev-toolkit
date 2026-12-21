---
name: update
description: 'Use when Jason says "update", "update this project", "update to the latest toolkit" or "refresh", in a project on the toolkit: brings that project up to the toolkit on disk, by hand, one project at a time.'
---

# Update a project

`node "${CLAUDE_PLUGIN_ROOT}/scripts/update.mjs" --cwd .`, with `--dry-run` first when Jason wants to see it. It takes the toolkit's old git hooks out of this clone and writes the toolkit's section of `CLAUDE.md` and `AGENTS.md` from its templates, as one commit pushed to `develop`. The project's own text outside the markers is kept. Say in one line what it did.
