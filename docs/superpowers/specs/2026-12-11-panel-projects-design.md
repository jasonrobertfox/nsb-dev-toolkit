# The panel tells projects apart and finds one whose folder is on another branch: design

December 11, 2026 · designed with Jason in the release session for v0.7.0 · issue #17 · short design for a small change

Builds on #15 (`feat/15-progress-lanes-in-the-panel`), which changed the panel's cards. The picked look is drawn in `2026-12-11-panel-projects-mockup.html`, beside this file.

## Intent and why

Jason: "I don't understand why it says other sessions for the stuff that's clearly being managed by the Wabi Sabi web project … Also, I think we should delineate better the different projects in play … maybe just make the heading bigger for the project that's in progress."

Two faults in the development standing panel:

1. Wabi Sabi is on the toolkit (0.6.0, managed, full), yet it is not listed, and its sessions sit under "Other sessions". Its settings file is on `main`, which is checked out in a worktree (`.claude/worktrees/main`), while the project's own folder is on `feat/school-site`, which does not have the file. `dashboard.mjs` (`findProjects`) counts a folder as a project only when `.claude/dev-toolkit.json` is in that folder.
2. Every project looks alike. The next version leads in heading size and the project's name sits beside it in normal type, whether or not anything is moving.

## Goals

- A project whose own folder is on a branch without the settings file is still listed, once, under its own folder, so its sessions and worktrees land under it and not under "Other sessions".
- A project with work in progress leads with its name, big, and the projects are divided by a rule. Quiet projects are gathered at the bottom.

## Not goals

- Changing anything in Wabi Sabi or any other project: its folder stays on the branch it is on.
- The dashboard's page and text, beyond what listing the project brings by itself.
- New hooks, new stored records, or messages between sessions.

## Approaches

The look, put to Jason as a drawn card with today's panel beside it:

- A. Bigger name: a project in progress leads with its name; a quiet one is one small line. Recommended by Claude as the smallest change.
- **B. Bigger name and a line (picked by Jason):** as A, with a rule above each project and the quiet ones gathered at the bottom.

Finding the project (Claude's call; Jason has not ruled on it):

- **Read the settings from the project's main branch when the folder lacks them (taken).** No project has to change, and a folder left on a feature branch stops hiding its project.
- Require every project's folder to be on `main`. Simpler code, but it is the case that just failed, and the fix would be in each project.

## The design

### Finding a project

- A direct subfolder of the root that is a git checkout and has no settings file is still a project when the file is on its main branch: read it from a worktree of the same repo that holds it, the one on the main branch first, else from git (`git show <branch>:.claude/dev-toolkit.json`, the branch `origin/HEAD` names, else `main`).
- The project is listed under its own folder, the one directly under the root, so the panel's `projectOf` puts sessions in that folder and in its worktrees under it. Everything else the dashboard reads for a project (the board, the tags, the issues) reads as it does today.
- Such a project carries one line in its `problems`: its folder is on `<branch>`, not `<main>`. Claude's call: the panel already draws problems, and Jason should see why a project looks odd.
- A folder with no settings file anywhere is not a project, as today. A failure to read (no git, a bare folder) gives no project and no error.

### The look (B)

- **In progress** means the project has at least one item in its next release (planned, building, to look, handed over or in the release) or a session of its own waiting on Jason. Claude's call.
- A project in progress leads with its name at heading size, semibold. Under it, one dim footnote line: `<next> next · live <version> · <day>`, or `nothing shipped yet` where nothing is live. Then its bar, caption, cards and lanes, as today.
- A rule sits above every project in progress but the first, and above the quiet group.
- Quiet projects are gathered at the bottom under a dim line "Nothing in progress", one dim footnote line each: `<name> · live <version>`, or `<name> · nothing shipped yet`. A quiet project's problems still show under its line.
- "Other sessions" stays, below the quiet group, for sessions in no project.
- In a terminal the rule is a line of `─` and sizes fall back as the panel's other text does.
- The label read aloud for a project starts with its name.

### What is left to the builder

- How `findProjects` and the readers behind it take a settings file that is not in the folder.
- The rule's component and colour, and whether the view's stored shape needs a new key.
- Tests: `test/dashboard.test.mjs` for a project found through a worktree and through git, listed once, with its problem line; `plugins/devkit-panel/hooks/register.test.tsx` for the heading, the rule, the quiet group and the label.
- The panel's `README.md`, and the area: `plugins/devkit-panel`, `plugins/devkit/scripts/dashboard.mjs` and what it reads through, `test/dashboard.test.mjs`.

The changelog entry and the version are the release manager's, at the ship.
