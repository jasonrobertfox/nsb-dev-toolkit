---
name: refresh
description: 'Use when Jason says "the toolkit has been updated", "refresh", "refresh yourself", "use the latest rules" or "refresh to the latest toolkit": re-reads the rules and follows them from here on, and brings the project''s sections up as one pull request it merges itself.'
---

# Refresh to the latest toolkit

The pages and skills are files in the toolkit's clone, so what is on disk is the latest; what this session read earlier may not be. A session is told when the toolkit changes under it (the toolkit-update notice), and this is what it does then. Its list of skills and its hooks reload only with `/reload-plugins` or a new session.

1. Re-read `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` and your page: `ARCHITECT.md` and `/devkit:architect` for the Architect, `BUILDER.md` for a work session. Follow them from here on, and redo nothing already done.
2. A toolkit release's ship refreshes every project by itself (`rollout.mjs`); this is for a project it stopped on, or when Jason asks. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --dry-run --cwd .`. Show Jason the deploy findings separately, even when refresh has nothing to change.
3. It lists the whole plan and replaces the toolkit's earlier section text by itself. Where a step says it stops on lines the project wrote, show him those lines and propose moving each below `<!-- devkit:end -->`, or letting it go with `--drop`. Show him the lines the rules check names too. Propose removing tracked lines in the pull request with `--drop-rules` and editing untracked ones (`CLAUDE.local.md`, memory notes) by hand, never committing them.
4. Before applying the refresh, ask Jason once about all proposed changes, including making `develop` GitHub's default branch where needed. What he answered on the Architect's rollout list is not asked again. On his yes, make the agreed manual edits and run `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --pr --cwd . [--drop] [--drop-rules]`. It makes `develop` where missing, sets it as default, writes both sections and installs the git hook. It merges its own pull request.
5. For deploy findings, open or reuse a separate issue in this project. Keep changes to its workflow, `commands.check` and deploy branch out of the refresh pull request.
   Classify the refresh issue and any findings issue using only the classification step in `/devkit:start-feature`.
6. Tell Jason in a line or two what changed that matters here, from the toolkit's `CHANGELOG.md` (`${CLAUDE_PLUGIN_ROOT}/../../CHANGELOG.md`).
7. When his message was about something else too, answer that first.
