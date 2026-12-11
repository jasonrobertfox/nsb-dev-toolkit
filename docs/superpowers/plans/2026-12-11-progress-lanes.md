# Progress Lanes in the Panel Implementation Plan

> **For agentic workers:** build this inline with superpowers:executing-plans, task by task, test-first with superpowers:test-driven-development (the toolkit's choice; subagent-driven-development is not used). No review per task and no final whole-branch review: the review is at release. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A building piece's card in the development standing panel shows one progress bar for each lane of its plan, read from the plan and from superpowers' own progress files.

**Architecture:** A new module, `plugins/devkit/scripts/lib/lanes.mjs`, reads a plan's tasks and lanes and the `.superpowers/sdd/<plan>/` folder superpowers writes as a session builds. `standing.mjs` finds each building entry's worktree with `git worktree list --porcelain` and adds a `plans` list to the project's standing, which `dashboard.mjs --json` carries to the panel unchanged. The panel matches each card or bubble to its plan by issue number and draws one line per lane under it.

**Tech Stack:** Node 24 ES modules with no dependencies, `node --test`; the panel is a Claude Code hooks module in TSX, tested with `claude plugin test`.

**Spec:** `docs/superpowers/specs/2026-12-11-progress-lanes-design.md`, with its mock-up `2026-12-11-progress-lanes-mockup.html`. Read both before any task.

**Issue:** #15. Every commit is one plain sentence and ends with its own line `Reports: #15`.

## Global Constraints

- It only reads. A file that is missing, unreadable or not as expected gives that entry no lanes and **no problem line**; the standing, the dashboard and the panel never fail or slow because of it.
- A task is done only when `progress.md` has a line starting `Task <id>: complete`; started when not done and `task-<id>-brief.md` exists; otherwise to do. Never a percentage of a task.
- A Task heading is read as superpowers' `task-brief` reads it: `^#+[ \t]+Task[ \t]+<id>` outside a ```` ``` ```` fence (a line starting with three backticks toggles it), the id `[A-Za-z0-9]+(\.[A-Za-z0-9]+)*` holding a digit; a deeper heading whose id is the current task's id followed by a letter or a dot is part of that task.
- A lane is named by a line `**Lane:** <name>` in the task, outside a fence; the first one counts. No such line: the unnamed lane (`name: null`). Lanes in the order their first task appears.
- Lane names are the session's words: whitespace folded to one space, cut to 80 characters ending in `…`, never a link.
- The dashboard's page and text stay as they are; only `--json` carries the plans.
- Lanes show only on a card or bubble whose status is building or waiting on Jason (`to-look`, or a session asking about it).
- Colours: done `#2f9566` (the bar's green), started `#378add`, to do `#8a96a8` (the building grey). Terminal glyphs: `■` done, `▣` started, `□` to do.
- More than 12 tasks in a lane: one bar filled in proportion (done, then started, then to do), not one segment per task; in a terminal, 12 cells.
- STANDARD.md stays at most 215 lines (214 today); the work brief under 30 lines.
- Only the tests for what is touched run, once: each new test fails, then passes.

## Review Focus

1. **A plan that quotes a Task heading inside a code fence** (as this plan does in its steps): not counted as a task, and a `**Lane:**` line inside a fence is not a lane. Pinned in Task 1.
2. **A half-written `progress.md`** (the last line cut mid-write, or the file missing): the cut line counts nothing, and the plan still shows with every task to do or started. Pinned in Task 1 and Task 2.
3. **A worktree removed, or a `plan-path` naming a plan since deleted or renamed:** no lanes for that entry, no problem line, and the rest of the standing as before. Pinned in Task 2 and Task 3.
4. **A reading kept by an older panel, or a `plans` field that is not what it should be** (not a list, a task state that is not one of the three, a lane with no tasks): the card falls back to its one line and nothing throws. Pinned in Task 4.
5. **A narrow panel with long lane names:** the name is cut with `…`, the bar and the count still show, and every lane's bar starts at the same place. Pinned in Task 4.

---

### Task 1: Read a plan's lanes and its progress

**Lane:** Plan reading

**Files:**
- Create: `plugins/devkit/scripts/lib/lanes.mjs`
- Test: `test/lanes.test.mjs`

**Interfaces:**
- Produces:
  - `planTasks(text: string): { id: string, lane: string | null }[]`: the plan's tasks in order, each with its lane name (folded and cut to 80) or null.
  - `doneIds(progress: string): Set<string>`: the ids with a `Task <id>: complete` line.
  - `lanesOf(tasks, done: Set<string>, started: Set<string>): Lane[]` where `Lane = { name: string | null, tasks: ('done' | 'started' | 'todo')[] }`, lanes in the order their first task appears, tasks in plan order.

- [ ] **Step 1: Write the failing tests** in `test/lanes.test.mjs`:
  - `planTasks: three named lanes in the order their first task appears, each task in plan order`: a plan with Tasks 1–5 and lanes `A, B, A, C, B` gives ids `['1','2','3','4','5']` with those lanes.
  - `planTasks: a plan with no lane lines has every task in the unnamed lane`: lanes all `null`.
  - `planTasks: headings of any depth, ids like 2.1 and 6b; "## Task Overview" is not a task`.
  - `planTasks: a deeper Task heading extending the one above is part of it` (`### Task 7` then `#### Task 7a` gives one task, `7`; `### Task 7a` at the same depth gives two).
  - `planTasks: a Task heading or a Lane line inside a code fence is not read`.
  - `planTasks: a lane name is folded to one line and cut to 80 with …`; an empty `**Lane:**` line is the unnamed lane.
  - `doneIds: only whole "Task <id>: complete" lines; "Task 1: complete" is not task 11; a cut last line counts nothing`, with CRLF line endings too.
  - `lanesOf: done, started and to do in plan order; a done task with a brief is done`.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/lanes.test.mjs`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement the three functions** in `plugins/devkit/scripts/lib/lanes.mjs`, following the Task heading rule in Global Constraints line by line (the fence toggle, then the heading test, then the sub-task test).

- [ ] **Step 4: Run them to see them pass**

Run: `node --test test/lanes.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

`git add plugins/devkit/scripts/lib/lanes.mjs test/lanes.test.mjs` and commit "The toolkit reads a plan's tasks by lane and which of them are done." with `Reports: #15`.

### Task 2: Find a worktree's plan and read its lanes from disk

**Lane:** Plan reading

**Files:**
- Modify: `plugins/devkit/scripts/lib/lanes.mjs`
- Test: `test/lanes.test.mjs`

**Interfaces:**
- Consumes: Task 1's `planTasks`, `doneIds`, `lanesOf`.
- Produces: `readLanes(worktree: string): Lane[] | null`: null when there is nothing to show, and never throws.

- [ ] **Step 1: Write the failing tests**, each in a temp folder with `.superpowers/sdd/<name>/` laid out as superpowers lays it out (`plan-path` with a trailing newline, `progress.md`, `task-<id>-brief.md`):
  - `readLanes: a plan inside the worktree, named relative, with done, started and to do`.
  - `readLanes: no .superpowers folder, an empty one, a plan-path naming a missing plan, a plan with no tasks: null`.
  - `readLanes: no progress.md yet: every task started or to do`.
  - `readLanes: of two plan folders, the one whose progress.md changed last; with none, the plan changed last` (set times with `utimesSync`).
  - `readLanes: a plan outside the worktree named in Git Bash's spelling, /c/…, is read` (skipped off Windows).
  - `readLanes: a plan-path that is a folder, or unreadable bytes in progress.md: null or counted as nothing, never a throw`.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/lanes.test.mjs`
Expected: the new tests FAIL, `readLanes` is not exported.

- [ ] **Step 3: Implement `readLanes`**: list `.superpowers/sdd/*/plan-path`; resolve each value (trimmed; `/x/…` becomes `X:/…` on Windows; relative is joined to the worktree); keep the folders whose plan opens; pick by newest `progress.md` mtime, else newest plan mtime; return `lanesOf(planTasks(plan), doneIds(progress), started from the brief file names)`, or null when there are no tasks. One `try` around the whole of it returns null.

- [ ] **Step 4: Run them to see them pass**

Run: `node --test test/lanes.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit** "The toolkit finds the plan a worktree is building and reads its lanes from superpowers' files." with `Reports: #15`.

### Task 3: The standing carries each building piece's lanes

**Lane:** Plan reading

**Files:**
- Modify: `plugins/devkit/scripts/standing.mjs` (the `Standing` typedef, `standing()`), `plugins/devkit/scripts/lib/lanes.mjs`
- Test: `test/standing.test.mjs`, `test/dashboard.test.mjs`

**Interfaces:**
- Consumes: Task 2's `readLanes`.
- Produces:
  - `worktreesOf(porcelain: string): Map<string, string>` in `lanes.mjs`: branch name (without `refs/heads/`) to folder, from `git worktree list --porcelain`.
  - `Standing.plans: Plan[]` where `Plan = { branch: string, issues: number[], lanes: Lane[] }`, one for each board entry in state `building` whose worktree has lanes, in board order. The panel reads this field.

- [ ] **Step 1: Write the failing tests**:
  - In `test/lanes.test.mjs`: `worktreesOf: each branch's folder; a detached or bare worktree is left out`.
  - In `test/standing.test.mjs`: `with the data folder, each building entry with a plan carries its lanes`: a real repo with a real worktree (`git worktree add -b feat/12-lanes <dir>`), a plan in it with two lanes and one task done; the board has `feat/12-lanes` building with issues `[12]` and `fix/5-one` handed over with a plan too. Expect `s.plans` to deepEqual `[{ branch: 'feat/12-lanes', issues: [12], lanes: [...] }]` and `s.problems` to be `[]`.
  - `a building entry whose worktree is gone, or has no plan: no plans and no problem`; without `dataDir`, `plans` is `[]`.
  - `a failing git worktree list: no plans and no problem line` (an exec that throws for `git worktree`).
  - In `test/dashboard.test.mjs`: `dashboard: each project carries the plans of its building pieces, and --json prints them`, through `dashboard({ root, data }, exec)` and through `main([... '--json'])`; the page and the text do not mention a lane.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/lanes.test.mjs test/standing.test.mjs test/dashboard.test.mjs`
Expected: the new tests FAIL, `plans` is undefined.

- [ ] **Step 3: Implement**: read the board once and use it for both `batches` and `plans`; only when some entry is building, run `git worktree list --porcelain` through `exec` in the project folder; for each building entry with issues and a worktree, `readLanes`; keep the ones that give lanes. Every failure here is silent.

- [ ] **Step 4: Run them to see them pass**

Run: `node --test test/lanes.test.mjs test/standing.test.mjs test/dashboard.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit** "The standing of a project carries the lanes of each piece being built." with `Reports: #15`.

### Task 4: The panel draws a line for each lane under a building card or bubble

**Lane:** Panel card

**Files:**
- Modify: `plugins/devkit-panel/types/index.d.ts` (`Lane`, `Plan`, `Project.plans`), `plugins/devkit-panel/hooks/register.tsx` (`pick`, `STORE_KEY` to `standing-4`, the view's shape to `view-7`, `Piece.lanes`, `piecesOf`, the card and bubble drawing, the Button label)
- Test: `plugins/devkit-panel/hooks/register.test.tsx` (the kept readings move from `standing-3` to `standing-4`)

**Interfaces:**
- Consumes: Task 3's `plans` field, as JSON.
- Produces: `type Lane = { name: string | null; tasks: ('done' | 'started' | 'todo')[] }`, `type Plan = { issues: number[]; lanes: Lane[] }`; `lanePicture(tasks): string` (an SVG, as `barPicture` is).

- [ ] **Step 1: Write the failing tests** in `register.test.tsx`, from a reading like the mock-up's (#15 with lanes "Dashboard script" 2 of 3, "Panel card" 1 of 4 with one started, "Work brief" done; a bubble of #14 and #16 with two lanes; #17 handed over with a plan):
  - `a building card shows a line for each lane: its name, its bar and its count, ✓ when done`: three lane lines under #15, in order; counts `2/3`, `1/4` and `✓` (the ✓ in `#2f9566`); an `Svg` for each lane; the card's label ends `Dashboard script 2 of 3, Panel card 1 of 4, Work brief 3 of 3`.
  - `a bubble shows its lanes once, under its issue lines`.
  - `one unnamed lane is drawn with no name; beside named lanes it is called Other`.
  - `a handed-over or in-release piece shows no lanes, even with a plan`; a card a session is asking about keeps its lanes.
  - `a plans field that is not as expected draws the card as one line` (not a list; a lane with no tasks; a task state `"half"` counts as to do; issues not open).
  - `in a narrow panel a long lane name is cut with … and every lane's bar starts at the same column`.
  - `lanePicture: one segment per task in its colour; done #2f9566, started #378add, to do #8a96a8`.

- [ ] **Step 2: Run them to see them fail**

Run: `claude plugin test plugins/devkit-panel`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**: `pick` keeps each plan's open issues, its lanes' names through `cut`, each task as one of the three states (anything else as `todo`), and drops empty lanes and plans; `piecesOf` gives each piece the lanes of the first plan naming its lead, else any of its issues; the card and the bubble add one row per lane when the shown status is building or to-look: the name in a fixed width (a third of the panel's columns, at most 16), the `Svg` growing in between, the count. The STORE_KEY and shape comments say what changed.

- [ ] **Step 4: Run them to see them pass**

Run: `claude plugin test plugins/devkit-panel`
Expected: PASS.

- [ ] **Step 5: Commit** "The panel shows a progress bar for each lane under a piece being built." with `Reports: #15`.

### Task 5: Long lanes and the terminal, and the panel's README

**Lane:** Panel card

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (`lanePicture`, a `laneGlyphs`), `plugins/devkit-panel/README.md` (a section "Progress lanes", and the list at the top)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: Task 4's `Lane` and `lanePicture`.
- Produces: `laneGlyphs(tasks): string`.

- [ ] **Step 1: Write the failing tests**:
  - `a lane of more than 12 tasks is one bar filled in proportion`: 20 tasks, 5 done and 2 started, give three rects of widths in 5:2:13.
  - `in a terminal a lane is characters: ■ done, ▣ started, □ to do`; 20 tasks give 12 characters in proportion, never a done cell for a lane with none done and never a full one for a lane not done.

- [ ] **Step 2: Run them to see them fail**

Run: `claude plugin test plugins/devkit-panel`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement** both, and write the README section: what a lane is, where it is read from (the plan's `**Lane:**` lines and superpowers' `.superpowers/sdd` folder in the piece's worktree), when it shows, the colours and the glyphs, and that it moves within about a minute of a task's tests passing.

- [ ] **Step 4: Run them to see them pass**

Run: `claude plugin test plugins/devkit-panel`
Expected: PASS.

- [ ] **Step 5: Commit** "The panel draws a long lane in proportion and a lane in a terminal as characters." with `Reports: #15`.

### Task 6: A work session is told to group its plan into lanes

**Lane:** Work brief

**Files:**
- Modify: `plugins/devkit/templates/work-brief.md` (steps 2 and 3), `plugins/devkit/STANDARD.md` (the plan line under "Designing and building", within its present two lines)
- Test: `test/start-work.test.mjs`, `test/skills.test.mjs`

- [ ] **Step 1: Write the failing tests**:
  - In `start-work.test.mjs`, in the brief template test: the brief says `**Lane:** <name>`, `lanes`, keep the `.superpowers/sdd` folder until you hand over, and that a changed plan keeps its tasks' numbers, a renumbered one saved under a new file name; still under 30 lines.
  - In `skills.test.mjs`: the standard's plan line says its tasks are grouped into lanes where they split, and why (the panel shows a bar for each); still at most 215 lines.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/start-work.test.mjs test/skills.test.mjs`
Expected: the new assertions FAIL.

- [ ] **Step 3: Write the words** as the design's "What a work session is told" gives them.

- [ ] **Step 4: Run them to see them pass**

Run: `node --test test/start-work.test.mjs test/skills.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit** "A work session groups its plan into lanes and keeps superpowers' progress folder until it hands over." with `Reports: #15`.

### Task 7: See it on this branch

**Lane:** Panel card

- [ ] **Step 1:** Run `node plugins/devkit/scripts/dashboard.mjs --json --data "C:/Users/Jason Fox/.claude/plugins/data/devkit-nsb"` and check that this toolkit's project carries this branch's plan, with its three lanes and the tasks done so far.
- [ ] **Step 2:** Draw the panel's lane lines from that reading and show Jason; label #15 `to-look`.
