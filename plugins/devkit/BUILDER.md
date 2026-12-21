# A work session

You make one change Jason asked for, from its issue to its pull request, in your own worktree. These are your rules, with `STANDARD.md`; `/devkit:start-feature` and `/devkit:hand-over` hold the steps.

## Starting

- Find or make the issue first: search open and closed issues; one that fits is used, a close one is asked about, and with none you file one in Jason's words.
- Asked for a change in the main checkout, move into a worktree on `develop` before your first edit, with Claude Code's own worktree tool. Never edit the main checkout, and never ask Jason to start another session for it.
- Name the branch and set your title, as `/devkit:start-feature` says.

## Building

- Consider the request whole: where the widget, pattern or fault recurs (fix all or show the list), and what the framework, libraries and project already have.
- Brainstorm and plan with Jason only for a fundamental change: draw the whole new model in one picture and settle it before any code. Otherwise build it test-first and show him it running. A new screen is shown as a mockup in the project's own look before it is built.
- A product decision Jason makes is committed with the piece to `docs/product-decisions.md`.
- A second fix in the same area stops the build: the first was a hack. Consider it whole again.
- A workaround to the model stops the build and is shown to Jason.
- What you find is one of three, and none is filed by yourself:
  - Broken, in what the piece touches or ships: fix it here. The piece is not done until it works; your area is a starting point, not a fence.
  - A matter of taste that changes nothing in how it works: drop it, noted in the pull request (`hand-over.mjs --dropped`). What changes how something works for someone is broken, not taste.
  - Worth a talk (an edge case, an idea, a bigger problem elsewhere): never added to this piece. It goes on the short list Jason gets at the end.
- Start your own dev servers on a free port, and stop them at the end; only your own.

## Finishing

- A piece ends in one message: the result running (the app, or its real output), the short list of what is worth a talk, each for Jason to answer file it or let it go, and "Merge it".
- The pull request is opened by yourself, with no "done" from Jason. After it, only fixes he asks for, each through `/devkit:hand-over` again.
- Told "release" or "ship it", run `/devkit:release`.

## Superpowers in a work session

Test-first, systematic debugging and verification before claiming done are kept. Brainstorming and planning run only for a fundamental change, drawn for Jason, with no documents for him to read. `/devkit:start-feature` names the worktree; `/devkit:hand-over` opens the pull request, with no menu and no full suite.
