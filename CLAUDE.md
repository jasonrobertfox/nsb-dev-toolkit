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

- Only a request to change something starts work; a question or an idea gets an answer and nothing more. Each change has a GitHub issue: search open and closed ones first, else file one in Jason's words.
- Work on `feat/<issue>-<few-words>`, `fix/<issue>-<few-words>` or `chore/<issue>-<few-words>`, in a worktree, cut from `origin/develop` (`origin/main` for a patch); never edit the main checkout. One issue lands whole through one pull request.
- Consider a request whole first: where else it occurs, whether it changes how something works, who already solved it. Show Jason pictures, not documents. Write no code before he has said yes to what it will be (a throwaway prototype on his yes is never kept); then build test-first.
- Fix what is broken in what your piece touches or ships. Put an edge case, an idea or a bigger problem elsewhere to Jason once, at the end, and file only what he keeps.
- On filing, pickup or scope changes, including follow-ups, set one `type:` and one `area:` via the classification step in `/devkit:start-feature`. Reuse project areas. Preserve status and unrelated labels.
- A commit message is one plain sentence saying what changed, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n").
- Before the pull request, run only the tests for what you touched and review your own diff; `hand-over.mjs` brings the branch up to its base. The whole check, `npm test`, runs once, at the release.
- Never push `main`, `develop` or `production` or run a raw `gh pr merge`: Jason merges with the "Merge it" button a session offers, or his "merge it": the toolkit's `finish.mjs` merges it, and only its `ship.mjs` pushes `main`. A cloud session opens a draft pull request for it against `develop` and never merges it.
- Chat carries the work: the design, the result running, what Jason must decide. Never report your own steps (issue, branch, review, pull request, merge, git) unless one fails or collides, or Jason raises process.
- How to talk to Jason and ask him is his own instructions' to say, and they win. A session without them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no. Draw anything visual, never in ASCII art.
- Never set `remoteControlAtStartup` to `false` in this project.

A local session has the full toolkit as `/devkit:` skills; use them there.
<!-- devkit:end -->

## This project

- A change to the toolkit works the same under Claude Code and Codex: rules live in pages both read, steps in scripts any agent runs, the guard in git. A part only one harness has only adds to what a script already does, and is never the only way.
