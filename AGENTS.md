<!-- devkit:start -->
## How NSB dev toolkit is worked on, by any agent

The values every rule here serves:

- Fail fast is better than over-optimizing
- Be thorough, do the right thing, not the easy thing
- Keep things simple
- Product first, avoid metawork
- Leave less than you found: a piece shrinks the pile
- Fix the pattern: everywhere it occurs, once
- Finish or say no: nothing parked half done

These rules hold for every agent: Codex, or Claude without its plugin. They are the toolkit's, and the same under Claude Code and Codex.

- The toolkit is `plugins/devkit`, from the project's main checkout (the first line of `git worktree list`). Read as text, `${CLAUDE_PLUGIN_ROOT}` is that folder and `${CLAUDE_PLUGIN_DATA}` is the folder the environment variable `DEVKIT_DATA` names where it is set, else `~/.claude/plugins/data/devkit-nsb`; `/devkit:<name>` is its `skills/<name>/SKILL.md`: read it and follow its steps. Its scripts run with `node`.
- Your id is your session's; for Codex, `codex-` and its thread id (`CODEX_THREAD_ID`), with `--agent codex` where a script asks.
- Where a step uses a tool you lack (setting the session's title, starting a session, a question card, a slash command), do the nearest you have, or give Jason what the step would have sent.
- Only a request to change something starts work. A defined change gets an issue (search open and closed ones first, else file one in Jason's words) and starts with the toolkit's `start.mjs`: its branch `<type>/<issue>-<few-words>`, cut from `origin/develop` (`origin/main` for a patch) in its own worktree, and the session title `<acronym> #<issue> · <few words>`; it lands whole through one pull request. Broad or exploratory work happens straight on `develop`. Never edit the main checkout.
- Fix what is broken in what your piece touches or ships. Put an edge case, an idea or a bigger problem elsewhere to Jason once, at the end, and file only what he keeps.
- A commit message is one plain sentence saying what changed, ending with its own line: `Reports: #n` when the work answers its issue, `Part of: #n` when some of that issue will still be left, in the pull request too. A release closes a reported issue only once it is labelled `finished`. Never GitHub's closing words ("fixes #n", "closes #n").
- Brainstorm and plan with Jason only for a fundamental change; otherwise build it test-first, show him it running, and before a merge into `develop`, however wide the change, run the project's typecheck, if it has one, and only the tests for what you changed. The whole suite, `npm test`, runs once, before a production release, by `ship.mjs`. A screen is shown first as a mockup.
- A Codex session ends by pushing its branch and opening its pull request into `develop`, and merges it itself on Jason's word that the work is good or to merge it; Jason never presses Merge himself, and nothing merges without his say-so.
- Never push `main` by hand or run the project's ship commands: only the toolkit's `ship.mjs` does that, on Jason's release.
- Chat carries the work: the design, the result running, what Jason must decide. Never report your own steps (issue, branch, review, pull request, merge, git) unless one fails or collides, or Jason raises process.
- How to talk to Jason and ask him is his own instructions' to say, and they win. A session without them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no.
<!-- devkit:end -->

## This project

- A change to the toolkit works the same under Claude Code and Codex: rules live in pages both read, steps in scripts any agent runs, the guard in git. A part only one harness has only adds to what a script already does, and is never the only way.
