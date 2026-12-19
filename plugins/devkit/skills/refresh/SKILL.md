---
name: refresh
description: 'Use when Jason says "the toolkit has been updated", "refresh", "refresh yourself", "use the latest rules" or "refresh to the latest toolkit": re-reads the rules and follows them from here on, and brings the project''s sections up as one pull request it merges itself.'
---

# Refresh to the latest toolkit

The pages and skills are files in the toolkit's clone, so what is on disk is the latest; what this session read earlier may not be. Its list of skills and its hooks reload only with `/reload-plugins` or a new session.

1. Re-read `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` and your page: `ARCHITECT.md` and `/devkit:architect` for the Architect, `BUILDER.md` for a work session. Follow them from here on, and redo nothing already done.
2. Bring the project up, once per toolkit release (the Architect does it, or the session Jason asks where there is none): `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --dry-run --cwd .`, and ask Jason once, before it runs, naming every change it lists, `develop` as GitHub's default branch among them. Where it names lines the template lacks, and wherever the project keeps its own copy of the workflow outside the toolkit's markers (`CLAUDE.md`, `AGENTS.md`, `CLAUDE.local.md`, its own skills), show Jason those lines: what is the project's own moves below `<!-- devkit:end -->`, the rest is dropped, on his yes. Then `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --pr --cwd . [--drop]`: it makes `develop` where there is none and the default branch, writes both sections and installs the git hook, as one pull request it merges itself.
3. Tell Jason in a line or two what changed that matters here, from the toolkit's `CHANGELOG.md` (`${CLAUDE_PLUGIN_ROOT}/../../CHANGELOG.md`).
4. When his message was about something else too, answer that first.
