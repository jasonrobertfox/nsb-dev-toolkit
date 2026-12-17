---
name: refresh
description: 'Use when Jason says "the toolkit has been updated", "refresh yourself", "use the latest rules" or "refresh to the latest toolkit": re-reads the rules and follows them from here on. It changes nothing in the project.'
---

# Refresh to the latest toolkit

The pages and skills are files in the toolkit's clone, so what is on disk is the latest; what this session read earlier may not be. Its list of skills and its hooks reload only with `/reload-plugins` or a new session.

1. Re-read `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` and the page for this session's role: `ARCHITECT.md` and `/devkit:architect` for the Architect, `BUILDER.md` for a builder (your brief holds only your piece, no rule), `INTEGRATOR.md` and `/devkit:integrator` for the Integrator. A release manager session is promoted to Architect: run `/devkit:release-manager`. A work session started under the old pages finishes its piece on the rules it read, and hands back to the Architect. Follow them from here on, and redo nothing already done.
2. Tell Jason in a line or two what changed that matters to this session, from the toolkit's `CHANGELOG.md` (`${CLAUDE_PLUGIN_ROOT}/../../CHANGELOG.md`).
3. When his message was about something else too, answer that first.

A toolkit release asks nothing of a project: its sections come up with its next release, when the Integrator starts.
