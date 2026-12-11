# Progress lanes in the panel: design

December 11, 2026 · designed with Jason in the release session for v0.7.0 · issue #15 · for his approval

Mock-up of the look he picked: `2026-12-11-progress-lanes-mockup.html`, beside this file. It was drawn in the chat, so there is no page link.

## Intent and why

Jason watches work being built from the development standing panel. Today a building piece is one line with a ◔ icon from the moment it starts until it is handed over, so the panel says nothing about how far along it is. Jason: "often we have parallel agents building stuff and multiple tasks … have the little bubbles in our thing show progress bars, like as things are being built." And: "I was thinking of lanes, that there'd be multiple progress bars per each lane. And I don't know if it matters how many agents are working on it at that point."

A lane is one stream of a piece's plan that can be built on its own, such as "Dashboard script", "Panel card" and "Work brief". Each lane has its own tasks and its own bar.

What exists to read, which shapes all of it:

- Superpowers has tasks but no lanes. A plan is a flat list of headings `### Task N: …`. As a work session builds inline with `superpowers:executing-plans`, its `task-start` script writes `task-N-brief.md` and its `task-done` script appends `Task N: complete (…)` to `progress.md`, only when that task's tests pass. Both files are in the worktree, in `.superpowers/sdd/<plan name>/`, which is git-ignored; a `plan-path` file there names the plan, relative to the worktree when the plan is inside it, as ours are under `docs/superpowers/plans/`.
- So which tasks are done, and which are started, can be read from files that work sessions already write. Lanes are ours to add: the plan has to say which lane each task is in.
- Nothing says how far along a single task or a single agent is, and Jason does not need the number of agents.

## Goals

1. A piece that is building shows, in its card in the panel, one progress bar for each lane of its plan, with the lane's name and its count, filled one segment at a time as each task's tests pass.
2. A piece whose plan has no lanes shows one bar with its count and no name.
3. A session working on several issues (a bubble) shows its lanes once, under its issue lines: the lanes belong to the session's plan, not to an issue.
4. Sessions do nothing new to report progress: it is read from the plan and from superpowers' own files.
5. It works in every project that uses the toolkit, with nothing for a project to do.

## Not goals

- How many agents are working, or what each is doing.
- Changing how a work session builds: lanes group the plan's tasks for showing. A session may build lanes side by side with helper agents, as its brief already allows, or one after another.
- The dashboard page and its text table: they stay as they are. The script's `--json` carries the lanes, since the panel reads that.
- Any message between sessions, and any new hook in the panel.
- Progress for a piece with no plan yet, or one built without a plan: its card stays one line.

## What would make it a failure

- A bar that shows more than the files say: a task counted done before its tests passed, or a smooth percentage.
- A work session asked to keep a second record of its progress.
- Cards so tall that an eighth-of-the-screen panel loses the pieces below: only building pieces carry lanes, and each lane is one line.
- The panel or the dashboard failing or slowing because a plan or progress file is missing, half-written or odd.

## Approaches

- **A. Named lanes (picked by Jason).** Each lane is one line: its name, a bar of one segment per task, its count; a finished lane shows ✓ in place of the count. Costs height: a three-lane card is four lines.
- **B. Compact lanes.** Bars stacked with no names and one total on the card's first line. Half the height, but it does not say which lane is behind.
- **Earlier round, dropped:** one bar per piece with a dot for each helper agent. Jason wanted lanes and said the number of agents does not matter.

## Decisions, and whose they are

- Lanes, with a bar for each: Jason.
- Agents are not shown: Jason ("I don't know if it matters how many agents are working on it").
- Look A, named lanes: Jason.
- Everything below is Claude's call, as Jason talked outcomes.

### How a plan names its lanes

Under a task's heading, one line: `**Lane:** <name>`. Every task with the same name is one lane, and lanes are shown in the order their first task appears in the plan. A task with no such line is in the plan's unnamed lane. A plan with no lane lines at all therefore has one unnamed lane, which is Goal 2, and plans already written keep working.

The line goes inside the task, not as a heading between tasks, because superpowers' `task-brief` copies everything up to the next Task heading into a task's brief: a heading between tasks would land at the end of the brief before it.

A Task heading is read as superpowers reads it: a heading of any depth, outside a code fence, of the form `Task <id>` where the id has a digit (`### Task 3:`, `## Task 2.1`). A deeper Task heading whose id extends the one above it (`#### Task 7a` under `### Task 7`) is part of that task, not a task of its own.

### What the reading gives

`standing.mjs`, for each entry on the project's board whose state is `building`:

1. Finds the entry's worktree: the folder `git worktree list --porcelain` gives for its branch. None, no lanes.
2. In that folder, looks at each `.superpowers/sdd/*/plan-path`, and reads the plan each names. With several, it takes the one whose `progress.md` changed last, else whose plan file changed last. None, no lanes.
3. Counts the plan's tasks by lane. A task is done when `progress.md` has a line starting `Task <id>: complete`; it is started when it is not done and `task-<id>-brief.md` exists.
4. Adds to the project's standing a list, one for each such entry: its branch, its issues, and its lanes, each lane with its name (null for the unnamed one) and its tasks in plan order as `done`, `started` or `todo`.

Three things the builder check found, settled here:

- A plan outside the worktree is named in `plan-path` by an absolute path in Git Bash's spelling (`/c/Users/…`), which Node on Windows cannot open. The reader turns `/c/…` into `C:/…`; a plan it still cannot open gives no lanes. A test covers it.
- The reading trusts the ledger. Under inline `executing-plans`, which the work brief requires, a `complete` line is written only after the task's tests pass. A session that strayed into `subagent-driven-development` writes that line by hand, and it is counted the same.
- The panel runs `dashboard.mjs --json`, which calls `standing()` for each project, so the lanes are tested through that path too, not only through `standing.mjs`.

It only reads. A file that is missing, unreadable or not as expected gives that entry no lanes and no problem line: progress is a nicety, and the card falls back to its one line. Lane names are the session's words: kept as text, cut to 80 characters like other sessions' words, never a link.

The shape of the list and its name in the JSON are the builder's. The panel's kept reading gains a field, so its store key and view shape tags change as their comments in `register.tsx` say.

### What the panel draws

- Lanes show on a card or bubble whose status is building or waiting on Jason. Handed over or in release, the card is its one line as today.
- A card with one issue: its line, then one line for each lane. A bubble: its header, its issue lines, then one line for each lane.
- A lane's line: its name, cut to fit; a bar with one segment for each task, in plan order, a done one in the bar's green, a started one in a second colour that reads on a light and a dark window, the rest in the building grey; then `done/total`, or ✓ when all are done. With one unnamed lane, no name: the bar and the count. With named lanes and an unnamed one, the unnamed one is called "Other".
- A lane with more than 12 tasks draws one bar filled in proportion, not 13 slivers.
- In a terminal, where the bar is characters: ■ done, ▣ started, □ to do, as the project bar's glyphs.
- The bar is a picture, as the project's bar is, so a started segment does not pulse; the mock-up's pulse is only the mock-up.
- The card's click, its label for screen readers and the project's bar and caption are unchanged, except that the label ends with the lanes in words ("Panel card 1 of 4").

The panel takes a new reading when the shared one is over a minute old and when a turn ends, so a bar moves within about a minute of a task's tests passing. That is fast enough; no new timer.

### What a work session is told

`templates/work-brief.md`:

- Step 2 (the plan) gains: group the plan's tasks into lanes, the streams that could be built side by side, with a `**Lane:** <name>` line under each task's heading; a plan that does not split has none.
- Step 3 (building) gains: keep the plan's `.superpowers/sdd` folder until you hand over; the panel reads your progress from it. And: a plan changed after building started keeps its tasks' numbers, a new task taking a new number; a plan whose tasks are renumbered is saved under a new file name. Otherwise the old `complete` lines would be counted against different tasks.

`STANDARD.md`, Designing and building: the plan line gains "its tasks grouped into lanes where they split", with its why: the panel shows a bar for each.

## What is left to the builder

- Where the plan and progress reading lives (a new `lib` module is likely) and its tests: a plan with lanes, one with none, sub-tasks, a task heading inside a code fence, a missing or half-written `progress.md`, two plan folders in one worktree.
- The JSON's field name and shape, and the panel's types.
- The second colour for a started segment.
- The panel's README section, and its own tests (`register.test.tsx`).
- The area: `plugins/devkit/scripts`, `plugins/devkit-panel`, `plugins/devkit/templates/work-brief.md`, `plugins/devkit/STANDARD.md`, `test`.

The changelog entry and the version are the release manager's, at the ship.
