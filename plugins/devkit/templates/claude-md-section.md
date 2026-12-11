<!-- devkit:start -->
## How {{project}} is worked on

These rules hold in every session, including a cloud session that has no plugins.

- Work on a branch named `feat/<issue>-<few-words>`, `fix/<issue>-<few-words>` or `chore/<issue>-<few-words>`, cut from `origin/{{base}}`; the name says which issue the work answers.
- Shipping is one session's job, on Jason's yes: every other session, and every cloud session, must never push {{live}}, merge a pull request, or run the project's ship commands, so nothing reaches users by accident.
- A commit message is one plain sentence saying what changed; a commit that fixes an issue ends with its own line `Reports: #n`.
- Never write GitHub's closing words ("fixes #n", "closes #n"): they close the issue before the fix is live.
- Write no code before Jason has approved a design and then a plan for it; then build test-first, a failing test before each change.
- Before pushing, rebase on `origin/{{base}}` and run only the tests for what you touched, once. The whole check, `{{check}}`, is run once by whoever ships, on the code that will ship.
- In a cloud session, push your own branch and open a draft pull request for it against `{{base}}`; leave it for Jason's look and for whoever ships. A local session opens none.
- Ask Jason one question at a time, as a decision card: the question, the problem, two to four lettered alternatives, your recommendation with its evidence, and a choice for each. Draw a screen in the app's own look (its stylesheet, its markup, real content), an existing screen copied then changed, its alternatives side by side on a page; never in ASCII art.
- Sessions stay remote controllable: never set `remoteControlAtStartup` to `false` in this project.

A local session has the full toolkit as `/devkit:` skills (`/devkit:start-feature`, `/devkit:hand-over`, `/devkit:release-manager`); use them there.
<!-- devkit:end -->
