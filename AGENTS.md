<!-- devkit:start -->
## How NSB dev toolkit is worked on, by any agent

These rules hold for every agent: Codex, or Claude without its plugin. They are the toolkit's, and the same under Claude Code and Codex.

- The toolkit is `plugins/devkit`, from the project's main checkout (the first line of `git worktree list`). Read its `STANDARD.md` first, then your role's page. Read as text, `${CLAUDE_PLUGIN_ROOT}` is that folder and `${CLAUDE_PLUGIN_DATA}` is the folder the environment variable `DEVKIT_DATA` names where it is set, else `~/.claude/plugins/data/devkit-nsb`; `/devkit:<name>` is its `skills/<name>/SKILL.md`: read it and follow its steps. Its scripts run with `node`.
- The Architect plans with Jason and starts the work (`ARCHITECT.md`), a builder designs and builds one piece (`BUILDER.md`), the Integrator holds the release role, merges and ships (`INTEGRATOR.md`); in a small project one session holds all three. Your brief, or Jason, says which you are.
- Your id is your session's; for Codex, `codex-` and its thread id (`CODEX_THREAD_ID`). The scripts take it with `--as <id>`, and `--agent codex` where they ask.
- Where a step uses a tool you lack (setting the session's title, starting a session, a question card, a slash command), do the nearest you have, or give Jason what the step would have sent.
- Work on `feat/<issue>-<few-words>`, `fix/…` or `chore/…`, in its own worktree, cut from `origin/develop`.
- Never push `main`, `develop` or `production`, merge a pull request or run the project's ship commands yourself. Only the session holding the release role pushes them, and only through the toolkit's scripts (`develop.mjs`, `finish.mjs`, `ship.mjs`, `refresh.mjs --move`) run with `--as <id>`. Never `git push --no-verify` and never set `DEVKIT_ROLE` by hand: the git hook is the one guard that stops any agent.
- A commit message is one plain sentence saying what changed, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n").
- No code before Jason has approved a design and its plan is approved; then build test-first and run only the tests for what you touched. The whole check, `npm test`, runs through the toolkit's `check.mjs`, by whoever ships.
- A Codex builder hands back by rebasing on `origin/develop`, pushing its branch and commenting on its issue with the hand-over note `/devkit:hand-over` describes.
- How to talk to Jason and ask him is his own instructions' to say, and they win. A session without them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no.
<!-- devkit:end -->
