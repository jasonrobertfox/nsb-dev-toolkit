---
name: refresh
description: 'Use when Jason says "the toolkit has been updated", "refresh yourself", "use the latest rules" or "refresh to the latest toolkit": re-reads the rules and follows them from here on. It changes nothing in the project.'
---

# Refresh to the latest toolkit

A session finishes on the rules it started with, and a new session has the latest; only Jason's words make a running session re-read them. The toolkit's skills and standard are files in its clone, so what is on disk is always the latest; what this session read earlier may not be. Its list of skills and its hooks reload only when Jason types `/reload-plugins` or starts a new session.

1. Re-read `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` and the skills this session works under: the release manager `/devkit:release-manager`; a work session `/devkit:start-feature`'s "Started from a brief" and `/devkit:hand-over`, reading its brief's rules as the standard now gives them. Follow them from here on, and redo nothing already done.
2. Tell Jason in a line or two what changed that matters to this session, from the toolkit's `CHANGELOG.md` (`${CLAUDE_PLUGIN_ROOT}/../../CHANGELOG.md`).
3. When his message was about something else too, answer that first; the rest comes after.

That is all. A toolkit release asks nothing of a project: its `CLAUDE.md` section comes up with its next release, at the start of `/devkit:release-manager`, or in a basics project at its next `/devkit:hand-over`, never as a patch.
