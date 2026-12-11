---
name: refresh
description: 'Use when Jason says "the toolkit has been updated", "refresh yourself", "use the latest rules" or "refresh to the latest toolkit": re-reads the rules and follows them from here on. It changes nothing in the project.'
---

# Refresh to the latest toolkit

The pages and skills are files in the toolkit's clone, so what is on disk is the latest; what this session read earlier may not be. Its list of skills and its hooks reload only with `/reload-plugins` or a new session.

1. Re-read `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` and this session's own page: `WORK.md` for a work session (your brief holds only your piece, no rule), `RELEASE.md` and `/devkit:release-manager` for the release manager. Follow them from here on, and redo nothing already done.
2. Tell Jason in a line or two what changed that matters to this session, from the toolkit's `CHANGELOG.md` (`${CLAUDE_PLUGIN_ROOT}/../../CHANGELOG.md`).
3. When his message was about something else too, answer that first.

A toolkit release asks nothing of a project: its `CLAUDE.md` section comes up with its next release, at the start of `/devkit:release-manager`, or in a basics project at its next `/devkit:hand-over`.
