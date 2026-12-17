<!-- devkit:start -->
## How NSB dev toolkit is worked on

These rules hold in every session, including a cloud session that has no plugins.

- NSB dev toolkit is worked by an Architect (plans with Jason, starts the work), a builder per piece (designs and builds it) and an Integrator (holds the release role, merges, ships); with one piece at a time and nothing live, the Architect holds all three. Until the project moves over, its release manager is the Architect.
- Work on a branch named `feat/<issue>-<few-words>`, `fix/<issue>-<few-words>` or `chore/<issue>-<few-words>`, cut from `origin/develop`.
- Shipping is the job of the one session holding the release role, on Jason's yes: every other session, and every cloud session, must never push `main`, `develop` or `production`, merge a pull request, or run the project's ship commands.
- A commit message is one plain sentence saying what changed, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n").
- Write no code before Jason has approved a design and its plan is checked by the Architect; then build test-first.
- Before pushing, rebase on `origin/develop` and run only the tests for what you touched. The whole check, `npm test`, is run by whoever ships, on the code that ships.
- In a cloud session, push your own branch and open a draft pull request for it against `develop`; never merge it.
- How to talk to Jason and ask him is his own instructions' to say, and they win. A session without them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no. Draw anything visual, never in ASCII art.
- Never set `remoteControlAtStartup` to `false` in this project.

A local session has the full toolkit as `/devkit:` skills; use them there.
<!-- devkit:end -->
