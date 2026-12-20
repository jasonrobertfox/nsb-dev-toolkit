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

- The toolkit is `plugins/devkit`, from the project's main checkout (the first line of `git worktree list`). Read its `STANDARD.md` first, then `BUILDER.md`, or `ARCHITECT.md` if Jason made you the Architect. Read as text, `${CLAUDE_PLUGIN_ROOT}` is that folder and `${CLAUDE_PLUGIN_DATA}` is the folder the environment variable `DEVKIT_DATA` names where it is set, else `~/.claude/plugins/data/devkit-nsb`; `/devkit:<name>` is its `skills/<name>/SKILL.md`: read it and follow its steps. Its scripts run with `node`.
- Your id is your session's; for Codex, `codex-` and its thread id (`CODEX_THREAD_ID`), with `--agent codex` where a script asks.
- Where a step uses a tool you lack (setting the session's title, starting a session, a question card, a slash command), do the nearest you have, or give Jason what the step would have sent.
- Only a request to change something starts work, with `/devkit:start-feature`: its issue first, then `feat/<issue>-<few-words>`, `fix/…` or `chore/…` in its own worktree, cut from `origin/develop` (`origin/main` for a patch). Never edit the main checkout.
- Fix what is broken in what your piece touches or ships. Put an edge case, an idea or a bigger problem elsewhere to Jason once, at the end, and file only what he keeps.
- On filing, pickup or scope changes, including follow-ups, set one `type:` and one `area:` via the classification step in `/devkit:start-feature`. Reuse project areas. Preserve status and unrelated labels.
- A commit message is one plain sentence saying what changed, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n").
- No code before Jason has said yes to what it will be (a throwaway prototype on his yes is never kept); then build test-first and run only the tests for what you touched. The whole check, `npm test`, runs once, at the release, through the toolkit's `check.mjs`.
- A Codex session ends as `/devkit:hand-over` says: `hand-over.mjs` pushes its branch and opens its pull request, every fix after it goes through `hand-over.mjs` again, and on Jason's "merge it" `finish.mjs` merges it.
- Never push `main`, `develop` or `production` or a piece's branch by hand, run `gh pr merge` yourself or the project's ship commands: only the toolkit's `hand-over.mjs`, `finish.mjs` and `ship.mjs` do that. Never `git push --no-verify` and never set `DEVKIT_PUSH` by hand: the git hook is the one guard that stops any agent.
- Chat carries the work: the design, the result running, what Jason must decide. Never report your own steps (issue, branch, review, pull request, merge, git) unless one fails or collides, or Jason raises process.
- How to talk to Jason and ask him is his own instructions' to say, and they win. A session without them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no.
<!-- devkit:end -->

## This project

- A change to the toolkit works the same under Claude Code and Codex: rules live in pages both read, steps in scripts any agent runs, the guard in git. A part only one harness has only adds to what a script already does, and is never the only way.
