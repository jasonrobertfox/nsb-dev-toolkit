<!-- devkit:start -->
## How {{project}} is worked on

These rules hold in every session, including a cloud session that has no plugins.

- Work on a branch named `feat/<issue>-<few-words>`, `fix/<issue>-<few-words>` or `chore/<issue>-<few-words>`, cut from `origin/{{base}}`.
- Shipping is one session's job, on Jason's yes: every other session, and every cloud session, must never push {{live}}, merge a pull request, or run the project's ship commands.
- A commit message is one plain sentence saying what changed, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n").
- Write no code before Jason has approved a design and then a plan for it; then build test-first.
- Before pushing, rebase on `origin/{{base}}` and run only the tests for what you touched. The whole check, `{{check}}`, is run by whoever ships, on the code that ships.
- In a cloud session, push your own branch and open a draft pull request for it against `{{base}}`; never merge it.
- Ask Jason one question at a time. A choice is a card: the question, the problem, two to four lettered alternatives, your recommendation with its evidence. A plain go-ahead is one line, yes or no. Draw anything visual, never in ASCII art.
- Never set `remoteControlAtStartup` to `false` in this project.

A local session has the full toolkit as `/devkit:` skills; use them there.
<!-- devkit:end -->
