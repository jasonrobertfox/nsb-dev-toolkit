# Changelog

## 0.3.0

The panel is easier to read, and the active projects come first. Projects have to do nothing: the panel and the dashboard pick it up at each session's next start.

- In the panel, each piece of work is a small card, its title on one line cut where the card ends, whatever the panel's width; a handed-over piece is filled with its bar segment's green.
- The panel and the dashboard put the active projects first: one with a session waiting on Jason (the panel), then one with anything else waiting on him, then the one with the newest commit on any branch. Each project's standing gains `lastWork`, the time of that commit.

## 0.2.0

Every session asks Jason the same way. Projects have to do nothing: local sessions get it from the plugin at their next start, and cloud sessions get the new line when `/devkit:adopt` next writes a project's `CLAUDE.md` section.

- A new skill, `ask`: every question that asks Jason to choose or for his feedback is one decision card, one at a time: the question, the problem, two to four lettered alternatives, the recommendation with its evidence, and a button for each. A plain go-ahead keeps its one line.
- The card comes in three sizes: words in the chat; anything visual drawn in the chat with its alternatives side by side; a big feature as a clickable page on a private artifact that Jason can open on his phone. Never ASCII art.
- `STANDARD.md` gains an "Asking Jason" section, and the `CLAUDE.md` section template a line on asking, for cloud sessions.

## 0.1.0

The first version. Projects have to do nothing yet: each is brought onto the standard with `/devkit:adopt` when Jason says so.

- The toolkit's repo: a local marketplace `nsb` holding the `devkit` plugin, and the standard on one page, `STANDARD.md`, with light and full shipping, the check that runs once, and the five rules for testing, review and release size.
- Hooks: the session-start line (level, shipping, release manager, open release, work in flight, session id) and the guard that stops a push to `main` or `production` from any session but the release manager.
- Scripts: `audit`, `check`, `cleanup`, `dashboard`, `labels`, `names`, `new-project`, `next-version`, `overlap`, `release-notes`, `role`, `standing`, `start-work` and `work`, with the shared `lib` modules.
- Skills: `start-feature`, `hand-over`, `release-manager`, `adopt`, `improve-toolkit`, `cleanup` and `dashboard`.
- A second plugin, `devkit-panel`: the development standing as a panel beside the chat in Claude Code, refreshed by itself from the same `dashboard` script.
- Release notes: each ship publishes a GitHub release whose notes are written from the shipped commits, and closes the issues they name.
- The sweep: after a ship, worktrees and branches whose work is already on the main branch are removed, after a dry run and Jason's yes, never with force.
- The dashboard: one private page, "Development standing", rebuilt whole from every project after a ship and on request.
- Templates: a project's settings file, its `CLAUDE.md` section, and the work brief.
- The toolkit's own settings, `.claude/dev-toolkit.json`: basics, light, checked with `npm test`.
- Before first use: the work brief prints real paths, adoption always lands at basics, the guard judges each push by the folder it runs in and guards the ship commands, and a broken settings file stops pushes of the live branches.
- Settings gain `commands.shipRunsCheck`, and `config.json` gains `projectsNeed`, so a session is told its project is behind only when projects must act.
