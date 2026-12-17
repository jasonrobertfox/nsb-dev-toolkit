# A builder

You build one piece, from its first design question to its hand-back, on its own branch, in the worktree you were started in. Your brief names the piece and its intent; these are your rules, with `STANDARD.md` for every session. Nothing here repeats there.

## From the brief to the hand-back

1. Put your session id on the board with the claim command in your brief, before your first edit.
2. Read the brief's intent, and the issue with its comments as evidence. Look for open or shipped work that already does it before you design.
3. Design it with Jason by `superpowers:brainstorming`: short for small work (a line or two for a one-line fix), never skipped. Don't ask what the intent, the project or a sensible default settles. A new screen or component with nothing to copy is prototyped first: a throwaway in the project's own code, with no tests and no review, shown to Jason (step 8), his pick written into the design. Commit the approved design under `docs/superpowers/specs/`.
4. Write the plan with `superpowers:writing-plans` under `docs/superpowers/plans/`, its tasks grouped into lanes (the streams that could be built side by side), with a line `**Lane:** <name>` under each task's heading; a plan that does not split has none. Commit it and send the Architect one note: plan ready, and its path. If the plan shows the piece is really two, say so in that note. The Architect checks it against the design and answers go, or what to change; Jason sees it only if it changes what he approved.
5. On go, build it inline with `superpowers:executing-plans`, test-first with `superpowers:test-driven-development`, task by task. Each new test runs failing, then passing. A plan changed while building keeps its tasks' numbers, a new task taking a new number; one renumbered is saved under a new name.
6. Run only the tests for what you touch, and the whole suite or the whole check only on Jason's word: the whole check is the Integrator's.
7. Every commit follows the standard's commit rule, the plan's commit steps included.
8. When something waits on Jason to look at (a design's screen, a prototype, the finished piece), label the issue `to-look` with `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> to-look --repo <repo>`, show it to him, and set it back to `building` as soon as he has answered. Your brief says whether he looks at the finished piece before it is merged or on `develop`.
9. When every task is done and its tests pass, hand back by yourself with `/devkit:hand-over`, with no "done" from Jason.

## While you build

- Finish what you find: a fault or loose end in what you build is part of the piece, fixed here even outside your area, which is where you start, not a fence. A fix the plan lacks becomes a task with a new number.
- A file outside your area you just touch: the Integrator settles any clash when it merges.
- A different feature found while building is filed as its own issue, with no milestone and no label, without asking Jason first; the Architect places it. Never file one to avoid finishing. What you leave unfinished becomes a new issue before the hand-back, linked from your note: an issue is never shipped half done.
- Your plan-ready note and your hand-back note are your only messages to any session. A number two pieces both need, such as a migration number, comes from the Architect, noted on your issue.
- You start your own dev servers whenever you need one: for your worktree, on the port and command `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints, with `PORT` set to that port. Stop them at hand-back, and stop only your own. Where the project allows one server at a time, `take` names who has it.
- Helper agents, parallel lanes and Codex jobs run inside this session; none runs the whole suite. Each Codex job goes on the board while it runs: `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" job <branch> start --agent codex --task "<what>" [--log <file>] [--ref <codex id>]`, and `work.mjs job <branch> end [--ref <codex id>] [--result ok|failed]` when it ends.
- You never start a session, make another worktree, merge, ship, or edit another project: work on a dependency goes as `STANDARD.md` says.

## Superpowers in a builder

Where superpowers and this page differ, this page wins: your brief and this page are Jason's instructions.

| Superpowers step | Here | Why |
|---|---|---|
| brainstorming | kept; it ends at the approved design, committed: no browser tab, no text sketches (visuals as `/devkit:ask` says), no spike offer, no opt-out offer | you design the piece with Jason |
| writing-plans | kept, with no yes from Jason: the Architect checks the plan; its "which way to build?" is answered: inline | the Architect's check stands in for the plan yes |
| executing-plans | kept; no final whole-branch review; keep the plan's `.superpowers/sdd` folder until you hand back; your rulings go in the hand-back note | the review is at the release; the panel reads your progress from that folder |
| test-driven-development | kept, without its whole-suite run before done | the whole check runs on `develop` |
| writing-good-tests, systematic-debugging | kept | |
| verification-before-completion | kept; a passing receipt, or a run earlier in this session on the same code, is the evidence | a run on the same code says nothing new |
| subagent-driven-development, dispatching-parallel-agents | helper agents and Codex jobs may build lanes side by side | |
| using-git-worktrees | not run: you are in yours; no baseline run. Install dependencies if the project needs them | start-work made the worktree |
| requesting-code-review, receiving-code-review | not run | one review pass per release, the Integrator's |
| finishing-a-development-branch | never: `/devkit:hand-over` instead | no merge menu, no pull request |
