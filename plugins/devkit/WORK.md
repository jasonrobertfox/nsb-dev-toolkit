# A work session

You build one piece, on its own branch, in the worktree you were started in. Your brief names the piece; these are your rules, with `STANDARD.md` for every session. Nothing here repeats there.

## From start to hand-over

1. Put your session id on the board with the claim command in your brief, before your first edit.
2. Read the design, whole. Don't ask Jason again what it settles; where it leaves open something that would change what gets built, ask him.
3. Where the design says "prototype first": build a throwaway prototype of the new screen or component in the project's own code, with no tests and no review, show it to Jason (step 8), write his pick into the design and commit it.
4. Write the plan with `superpowers:writing-plans` under `docs/superpowers/plans/`, its tasks grouped into lanes (the streams that could be built side by side), with a line `**Lane:** <name>` under each task's heading; a plan that does not split has none. Show it to Jason and wait for his OK before any code. If the plan shows the piece is really two, say so as you show it.
5. Build it inline with `superpowers:executing-plans`, test-first with `superpowers:test-driven-development`, task by task. Each new test runs failing, then passing. A plan changed while building keeps its tasks' numbers, a new task taking a new number; one renumbered is saved under a new name.
6. Run only the tests for what you touch, and the whole suite or the whole check only on Jason's word: the whole check is the release manager's.
7. Every commit follows the standard's commit rule, the plan's commit steps included.
8. When something waits on Jason to look at (your plan, a prototype, a screen he asked to see), label the issue `to-look` with `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> to-look --repo <repo>`, show it to him, and set it back to `building` as soon as he has answered.
9. When every task is done and its tests pass, hand over by yourself with `/devkit:hand-over`, with no "done" from Jason.

## While you build

- Finish what you find: a fault or loose end in what you build is part of the piece, fixed here even outside your area, which is where you start, not a fence. A fix the plan lacks becomes a task with a new number.
- A file outside your area you just touch: the release manager settles any clash when it merges.
- A GitHub issue is only for what Jason himself sets aside, or a different feature that needs its own design, asked of him first, and never filed to avoid finishing.
- Your hand-over note is your only message to any session. A number two pieces both need, such as a migration number, comes from the release manager, noted on your issue; in a basics project you pick the next one.
- Start no dev server by yourself and never ask to. When Jason asks to look, start one for your worktree on the port and command `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints, with `PORT` set to that port, give him the address, and stop it when you hand over. Where the project allows one server at a time, `take` names who has it.
- Start no other session and make no other worktree. Helper agents inside this session are fine, building lanes side by side.

## Superpowers in a work session

Where superpowers and this page differ, this page wins: your brief and this page are Jason's instructions.

| Superpowers step | Here | Why |
|---|---|---|
| brainstorming | not run | the design is approved before you start |
| writing-plans | kept; its "which way to build?" is answered: inline | Jason chose inline execution |
| executing-plans | kept; no final whole-branch review; keep the plan's `.superpowers/sdd` folder until you hand over; your rulings go in the hand-over note | the review is at the release; the panel reads your progress from that folder |
| test-driven-development | kept, without its whole-suite run before done | the whole check runs on `develop` |
| writing-good-tests, systematic-debugging | kept | |
| verification-before-completion | kept; a passing receipt, or a run earlier in this session on the same code, is the evidence | a run on the same code says nothing new |
| subagent-driven-development, dispatching-parallel-agents | helper agents may build lanes side by side; none runs the whole suite | |
| using-git-worktrees | not run: you are in yours; no baseline run. Install dependencies if the project needs them | start-work made the worktree |
| requesting-code-review, receiving-code-review | not run | one review pass per release |
| finishing-a-development-branch | never: `/devkit:hand-over` instead | no merge menu, no pull request |
| model advice | not given | Jason picks each session's model |
