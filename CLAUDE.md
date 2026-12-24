<!-- devkit:start -->
## How NSB dev toolkit is worked on

The values every rule here serves:

- Fail fast is better than over-optimizing
- Be thorough, do the right thing, not the easy thing
- Keep things simple
- Product first, avoid metawork
- Leave less than you found: a piece shrinks the pile
- Fix the pattern: everywhere it occurs, once
- Finish or say no: nothing parked half done

These rules hold in every session, including a cloud session that has no plugins.

- Only a request to change something starts work; a question or an idea gets an answer and nothing more. A defined change gets an issue (search open and closed ones first, else file one in Jason's words) and starts with the toolkit's `start.mjs`: its branch `<type>/<issue>-<few-words>`, cut from `origin/develop` (`origin/main` for a patch) in its own worktree, and the session title `Devkit #<issue> · <few words>`; it lands whole through one pull request. Broad or exploratory work happens straight on `develop`. Never edit the main checkout.
- Consider a request whole first: where else it occurs, whether it changes how something works, who already solved it. Show Jason pictures, not documents. Brainstorm and plan with him only for a fundamental change; otherwise build it test-first and show him it running. A screen is shown as a mockup before it is built.
- Fix what is broken in what your piece touches or ships. Put an edge case, an idea or a bigger problem elsewhere to Jason once, at the end, and file only what he keeps.
- A commit message is one plain sentence saying what changed, ending with its own line: `Reports: #n` when the work answers its issue, `Part of: #n` when some of that issue will still be left, in the pull request too. A release closes a reported issue only once it is labelled `finished`. Never GitHub's closing words ("fixes #n", "closes #n").
- Before a merge into `develop`, however wide the change, run the project's typecheck, if it has one, and only the tests for what you changed. The whole suite, `npm test`, runs once, before a production release, by `ship.mjs`. `/code-review` runs only when Jason asks.
- On Jason's word that the work is good or to merge it, the session merges its own pull request into `develop` (`gh pr merge`), a cloud session too, and a local one then runs the toolkit's `finish.mjs --after-merge`; Jason never presses Merge himself. Nothing merges without his say-so. Never push `main`: only the toolkit's `ship.mjs` does, on his release.
- Chat carries the work: the design, the result running, what Jason must decide. Never report your own steps (issue, branch, review, pull request, merge, git) unless one fails or collides, or Jason raises process.
- How to talk to Jason and ask him is his own instructions' to say, and they win. A session without them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no. Draw anything visual, never in ASCII art.
- Never set `remoteControlAtStartup` to `false` in this project.

A local session has the full toolkit as `/devkit:` skills; use them there.
<!-- devkit:end -->

## This project

- A change to the toolkit works the same under Claude Code and Codex: rules live in pages both read, steps in scripts any agent runs, the guard in git. A part only one harness has only adds to what a script already does, and is never the only way.
