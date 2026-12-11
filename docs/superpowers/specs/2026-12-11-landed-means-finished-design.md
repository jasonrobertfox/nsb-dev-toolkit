# A piece on develop is finished, and sessions keep quiet: design

December 11, 2026 · designed with Jason in the release session for v0.8.0 · answers #18 and this piece's own issue · short design

Goes with `2026-12-11-panel-landed-count-design.md` (the panel and the status words) and `2026-12-11-no-project-patch-design.md` (toolkit updates). The three share one set of words, given under "The words" below.

## Intent and why

Jason: "we merge things to develop, and I want to probably close those sessions and remove that thing from the dev kit panel, so that all that stuff is sort of finished and off the thing, so it doesn't clutter, it doesn't have visual noise." And: "I want to limit all sorts of chitter chatter. When a feature build is done and it can be previewed, it'd be nice to have it automatically start a development server for checking. I mean, usually I'll hand things over because it's a bulk of work that I want to see."

An audit of 71 sessions in the portal, Japanese Carpentry and Wabi Sabi (9 to 11 December) found where the toolkit costs more than it gives back:

- About 250 notes between sessions; around 30 of Carpentry's were "I'm touching a file outside my area". The portal's release manager was woken 196 times by status events and answered about 128 with a line saying nothing was needed.
- `start-work.mjs` refused 15 times over shared files and was forced through about 13 times; in Carpentry Jason was never asked.
- Every sweep left things: the portal holds 35 worktrees, most for work already on `develop` (#18 is one cause).
- 11 "may I start the dev server" asks, 4 server swaps, and one look stopped before Jason saw it. Four of five projects run one dev server at a time.

## Goals

- A piece that is on `develop` and checked is finished: its session is closed, its worktree and branches are gone, and nothing about it is left for Jason to tidy.
- Jason looks at built work in one place per project, a preview that always shows `develop`, and nobody asks him about a dev server.
- The only message between sessions is the hand-over note.
- The release manager writes to Jason only when it needs him, when a piece is finished, or when something failed.

## Not goals

- The panel, the dashboard and the status labels' names: the other design.
- How a release ships, the whole check, the guard, patches.
- The design and plan approvals: Jason still approves each.

## Approaches

Where Jason looks at built work, put to him as a drawn card:

- **A. On develop (picked by Jason):** a built piece hands over by itself, is finished, and its session closes; one preview per project shows `develop`; what he finds goes to the release manager. Nothing waits on him until the ship. `develop` can hold work he has not looked at, so his look is part of his yes to ship.
- B. In the piece's own session, before it is finished: `develop` holds only what he has seen, at the cost of one more wait per piece, and pieces queue for the one dev server.

How it is built is Claude's call; Jason handed it over ("I don't know how you're going to handle…").

## The words

A piece has three states Jason ever sees. The second is `finished`, its label too (Jason, December 11: "I don't want that word landed anymore. It should be finished. That's the whole point."):

- **Building:** a session is on it.
- **Finished:** on `develop` and checked; its session is gone.
- **Live:** shipped.

The labels are four: `planned`, `building`, `to-look` and `finished`. `to-look` stays (Jason, December 11: "it makes sense to highlight things that need to be looked at"): a work session sets it when something waits on him to look at, its plan, a prototype or a screen he asked to see. "Handed over" and "in release" stop being things Jason sees, and nothing sets `handed-over` any more. The board keeps its own `handed-over` mark between the hand-over note and the merge, because the release manager merges only what is marked so.

## The design

### A work session

- When every task in its plan is done and the tests for what it touched pass, it hands over by itself with `/devkit:hand-over`: no "done" from Jason and no question. It tells Jason in one or two lines that it handed over and anything it found and did not finish, with why.
- It sends no note but the hand-over note. The "touching a file outside my area" line and the "my plan is two pieces" line go: it touches the file, and a plan that is two pieces says so to Jason when he reads it.
- It starts no dev server by itself and never asks to. When Jason asks to look before a piece is finished, it starts one for its own worktree on a port of its own (see Ports), gives him the address, and stops it when it hands over. Only where the project's `devServer.oneAtATime` is true, because its servers share something other than a port, does it say in one line that the preview is the one server.
- What it writes to Jason is short: a few lines, the thing he needs first.

### The release manager, on each hand-over

As today: merge into `develop` in its checkout, the whole check, fix what breaks, push `develop`. Then, with no yes per piece:

1. Label each issue `finished`.
2. Close the piece: archive its session, remove its worktree, its local branch and its branch on GitHub, and take it off the board. The sweep counts `.superpowers/` in a worktree as the piece's own scratch, deleted with it once the piece is on `origin/develop` (#18). Never by force: a worktree with uncommitted or other ignored files is kept and named in one line.
3. Restart the preview (below).
4. Update the project's roadmap, where it has one (below).
5. Tell Jason in one line: "#n finished."

The app lets a session archive another only on Jason's word. So when the release manager plans a release it asks him once, a plain yes or no: "As pieces finish I'll close their sessions and remove their worktrees. OK?" His yes stands for that release session. Without it, step 2 archives nothing and says so once.

On a status event or a note that needs nothing from Jason, the release manager does its work and writes nothing.

### The preview

- One per project, run by the release manager from the develop checkout: `devServer.command`, started after the first piece of a release is finished and restarted after each. It gives Jason the address once.
- A project whose `develop` already deploys somewhere by itself (a staging site) names that address in its settings as `preview`; then no server is started and that address is the preview. A project with neither has no preview.
- What Jason finds there he tells the release manager, which makes it a piece of its own, a one-line fix included: its own issue, branch and session, cut from `origin/develop`, whose session reads the first piece's design and plan from the repo.
- The release manager is a work coordinator and planner (Jason, December 11: "not trying to do the work that an issue encapsulates or a work session encapsulates … the work happens in the individual branches"). It changes a project's files itself only to resolve a merge's conflicts, to fix what the whole check breaks on `develop` at a merge, and to write the version commit; it starts no new feature work itself. The roadmap is an artifact page, so keeping it needs no commit.

### The roadmap

Jason: "there should be instructions that when you merge features into develop, it removes the stuff, it archives those sessions, and it updates. The manager will update the roadmap and maintain that."

- A project's roadmap is one private artifact page in Jason's Claude account, which any session can read and the release manager keeps. Its address is recorded in the toolkit's data folder, so no project carries a commit for it.
- The release manager reads it when it plans a release, and updates it when a piece is finished and when a release ships. No other session writes to it.
- What the page holds and how it is first made is its own short design, with Jason; this piece only gives the release manager the step and the place the address is kept. A project with no roadmap skips the step.

### Ports

Jason: "the dev toolkit should maybe help coordinating dev server ports. I think it's okay to have multiple dev servers running, and then we can close them in the sessions, but it shouldn't have to close a dev port of a development preview server port of another project."

- The toolkit hands out dev server ports, so no two servers want the same one: a new script gives a folder (a project's develop checkout, or a piece's worktree) a port of its own, recorded in the toolkit's data folder and unique across every project. A port is given back when its worktree is swept; a project's preview keeps its port from release to release, so its address does not move.
- A dev server is started with its port: as `PORT` in its environment, and in place of `{port}` where `devServer.command` holds it. A project whose dev command takes the port neither way keeps running as it does today until its command is changed, which rides with its next release.
- A session stops only a dev server it started, and never one of another session or another project. The release manager stops a project's preview only to restart it.
- Several dev servers at once is the normal case. `devServer.oneAtATime` stays for a project that truly cannot, and is false in new projects.

### Setting up work

- `start-work.mjs` prints what it shares with other branches and goes on: it never refuses over shared files and needs no `--force` (the flag is still accepted and does nothing). The release manager resolves a clash when it merges, as it does today.

### The closing question

With pieces closed as they finish, the question after a ship has only the release's own leftovers to sweep. It stays one question and one yes.

## What is left to the builder

- The wording in `STANDARD.md`, the `release-manager`, `hand-over`, `start-feature` and `cleanup` skills, and `templates/work-brief.md`; each rule one sentence with its why.
- How `cleanup.mjs` tells a piece's scratch folder from other ignored files, and its per-piece form (one branch, not the whole sweep).
- The shape of `preview` in the settings, with a default so no project has to add it.
- The port script: its range, its record, how it tells a port is really free, and how a port is given back at the sweep; `test/` covers two projects asking at once and a swept worktree's port coming back.
- Tests: `test/cleanup.test.mjs` for a finished worktree holding `.superpowers/`; `test/start-work.test.mjs` for a clash that warns and goes on; `test/skills.test.mjs` and `test/settings.test.mjs` as the wording and the setting need.
- The area: `plugins/devkit/STANDARD.md`, `plugins/devkit/skills`, `plugins/devkit/templates/work-brief.md`, `plugins/devkit/scripts/cleanup.mjs`, `plugins/devkit/scripts/start-work.mjs`, `plugins/devkit/scripts/lib/settings.mjs`.

The changelog entry and the version are the release manager's, at the ship.
