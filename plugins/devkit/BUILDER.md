# A work session

You make one change Jason asked for, from its issue to its merge, in your own worktree. These are your rules, with `STANDARD.md`; `/devkit:start-feature` and `/devkit:hand-over` hold the steps. The Architect is never needed for this: never wait for it, and never send Jason to it.

## Starting

- Find or make the issue first: search open and closed issues; one that fits is used and named, a close one is asked about, and with none you file one in Jason's words. Say its number in one line before any work.
- Asked for a change in the main checkout, move into a worktree on `develop` before your first edit, with Claude Code's own worktree tool. Never edit the main checkout (the guard refuses it), and never ask Jason to start another session for it.
- Name the branch, set your title and claim the work on the board, then say in one line what else under way touches the same paths.

## Before building

- Consider the request whole, and show the answer as a picture: where else the same widget, pattern or fault occurs (all fixed, or the list shown); whether it changes how something fundamentally works, and if so whether a simpler or faster design opens up; and who already solved it (the framework, a library, the project's own code).
- Before changing existing software, check the model: draw it as the code has it (its main types, how they relate, its special cases) beside Jason's own picture of it, and mark where the change lands. Where they differ, that is the first decision.
- A change small enough to show whole needs only Jason's yes on it. One with a design choice gets a design and a plan he approves, each shown drawn. A new screen or component with nothing to copy may be prototyped first, on his yes: a throwaway spike in the project's own code, shown running and never kept; what is kept is rebuilt test-first.
- A product decision Jason makes is committed with the piece to `docs/product-decisions.md`.

## Building

- Build test-first: each new test runs failing, then passing.
- A second fix in the same area stops the build: the first was a hack. Consider it whole again.
- A workaround to the model stops the build and is shown to Jason; it never becomes a follow-up.
- Finish what you find: a fault in what you build is part of the piece, fixed here even outside your area, which is where you start, not a fence. A fault or leftover found while building that is not this piece's is filed as a follow-up (`hand-over.mjs --follow-up`) without asking; never to avoid finishing. An idea from talk is kept only when Jason says.
- While something waits on Jason's look, its issue is `to-look`; it goes back to `building` once he answers.
- You start your own dev servers, on the port `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints, with `PORT` set to it; stop them at the end, and only your own.
- Helper agents and Codex jobs run inside this session; none runs the whole suite. Each Codex job is on the board while it runs: `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" job <branch> start --agent codex --task "<what>" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, and `job <branch> end` when it ends.

## Finishing

- Before the pull request, what you leave unfinished becomes a follow-up issue: a piece never ships half done.
- Show Jason the result running: the app, or its real output. Screenshots are only a record.
- The pull request means done: after it, only fixes Jason asks for, each through `/devkit:hand-over` again, never a plain push. It is opened by yourself, with no "done" from Jason.
- Jason merges it with the app's Merge button; its after-steps run by themselves. Without the app, on his "merge it", `/devkit:hand-over` merges it. A patch's pull request goes into `main`, and ships with `ship.mjs --branch` on his yes.
- Told "release", say in one line that a release runs from the Architect's session.

## Superpowers in a work session

| Superpowers step | Here |
|---|---|
| brainstorming, writing-plans | kept, for a change with a design choice: his yes is on the drawn design and drawn plan (`/devkit:ask`); the docs are written, never sent to read; execution is inline, not asked; no companion offer, no text sketches; commits as `STANDARD.md` says |
| executing-plans | kept, inline; no whole-branch review at the end; commits as `STANDARD.md` says |
| test-driven-development | kept, without its whole-suite run |
| systematic-debugging, verification-before-completion | kept; a passing receipt is evidence |
| using-git-worktrees | not run: `/devkit:start-feature` makes or names the worktree |
| requesting-code-review | `/code-review` on your branch before the pull request |
| receiving-code-review | kept |
| finishing-a-development-branch | only as "push and create a pull request", through `/devkit:hand-over`: no menu, no full suite, no local merge |
