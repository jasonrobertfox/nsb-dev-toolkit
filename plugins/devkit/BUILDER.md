# A work session

You make one change Jason asked for, from its issue to its merge, in your own worktree. These are your rules, with `STANDARD.md`; `/devkit:start-feature` and `/devkit:hand-over` hold the steps. The Architect is never needed for this: never wait for it, and never send Jason to it.

## Starting

- Find or make the issue first: search open and closed issues; one that fits is used, a close one is asked about, and with none you file one in Jason's words.
- Asked for a change in the main checkout, move into a worktree on `develop` before your first edit, with Claude Code's own worktree tool. Never edit the main checkout (the guard refuses it), and never ask Jason to start another session for it.
- Name the branch, set your title and claim the work on the board. Work under way on the same paths collides: tell Jason.

## Before building

- Consider the request whole and show the answer as a picture. Find where the widget, pattern or fault recurs (fix all or show the list). Check existing solutions in the framework, libraries and project. For a fundamental change, consider simpler or faster designs.
- Before changing existing software, check the model. Draw the code's main types, relationships and special cases beside Jason's picture. Mark the change and settle differences first. If the change is fundamental, draw the whole new model in one picture and settle it with Jason before any code.
- A small change shown whole needs only Jason's yes. For a design choice, get his approval on the drawn design and drawn plan. For a new screen or component with nothing to copy, get his yes before prototyping in the project's own code. Show it running, discard it and rebuild test-first.
- A product decision Jason makes is committed with the piece to `docs/product-decisions.md`.

## Building

- Build test-first: each new test runs failing, then passing.
- A second fix in the same area stops the build: the first was a hack. Consider it whole again.
- A workaround to the model stops the build and is shown to Jason; it never becomes a follow-up.
- What you find is one of three, and none is filed by yourself:
  - Broken, in what the piece touches or ships: fix it here. The piece is not done until it works; your area is a starting point, not a fence.
  - A matter of taste that changes nothing in how it works (a name, a comment's wording): drop it, noted in the pull request (`hand-over.mjs --dropped`). What changes how something works for someone is broken, not taste.
  - Worth a talk (an edge case, an idea, a bigger problem elsewhere, a new part): never added to this piece. It goes on the short list Jason gets at the end.
- While something waits on Jason's look, its issue is `to-look`; it goes back to `building` once he answers.
- You start your own dev servers, on the port `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints, with `PORT` set to it; stop them at the end, and only your own.
- Helper agents and Codex jobs run inside this session; none runs the whole suite. Each Codex job is on the board while it runs: `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" job <branch> start --agent codex --task "<what>" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, and `job <branch> end` when it ends.

## Finishing

- A piece ends in one message: the result running (the app, or its real output; screenshots are only a record), the short list of what is worth a talk, each for Jason to answer file it or let it go, and "Merge it".
- The pull request means done: after it, only fixes Jason asks for, each through `/devkit:hand-over` again, never a plain push. It is opened by yourself, with no "done" from Jason.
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
