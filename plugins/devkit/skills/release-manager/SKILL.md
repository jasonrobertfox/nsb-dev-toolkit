---
name: release-manager
description: 'Use when Jason says "release manager", "start a release manager", "next release", "this is the release session", "release session", "plan the work" or "ship the release", or when a resumed release session must retake its role: the one session Jason plans work with. It starts the work sessions, takes their work back, tests and merges it once, and ships on Jason''s yes.'
---

# Release manager

Read `.claude/dev-toolkit.json` and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` first. Your session id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id` if that is empty. A light project and a full one follow the same steps; full only adds the milestone, one review pass and the project's own staging rules.

## Starting the release session

1. Work in the main checkout: it is the first line of `git worktree list`. If this session's folder is another one, run every command in this skill there, with `cd "<main checkout>"` first in each, and tell Jason so once.
2. Start from the latest code: `git fetch` and `git status -sb`. When `main` is behind `origin/main`, run `git merge --ff-only origin/main`. If it cannot fast-forward, or changes you did not make are in the way, stop and tell Jason where things stand: never stash, reset or force.
3. Name yourself: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" manager <version>`, with the version from `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`.
4. Take the role: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take ${CLAUDE_SESSION_ID} "<that name>" --data "${CLAUDE_PLUGIN_DATA}" --cwd .`, and set the session's title to it with your session tool; with none, tell Jason the title.
5. The release manager runs on Fable. If this session is on another model, tell Jason in one line; changing it is his.
6. If `level` is `basics`, ask Jason; on Jason's yes set it to `managed` in a one-sentence commit on `main`, and `git push origin main`.
7. Check the project is current: `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd .`. Where `toolkit-version` or `claude-md` is behind, bring the project up with `/devkit:refresh`, its own patch, which also makes `develop` where `develop-branch` fails. Then make or find your develop checkout: `node "${CLAUDE_PLUGIN_ROOT}/scripts/develop.mjs" --cwd .` prints its folder, `.claude/worktrees/develop`, where every merge into `develop` happens. Where `shared-packages` (the feedback engine, `nsb-feedback`, among them) is behind, tell Jason in one line what is behind and its latest, and on his yes plan bringing it up as a piece of this release.

## Planning the work with Jason

Jason describes the features and bugs. Make one piece per area of the app, and read the board first: `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" list --cwd . --data "${CLAUDE_PLUGIN_DATA}"`. Design each piece with Jason before its session starts, the piece others build on first, and set each up as soon as its design is approved. For each piece:

1. Its issue: the one Jason names, or an open one that already covers it (`gh issue list --repo <repo> --state open --search "<words>"`); only otherwise create one: `gh issue create --repo <repo> --title "<a few words of your own>" --body-file <a temp file with Jason's words>`.
2. Its design: run `superpowers:brainstorming` with Jason, one question at a time. A question asking him to describe something in his own words is one plain line with no options, and every choice is a `/devkit:ask` card; a small visual is drawn in the chat and a big feature is a clickable private page, never superpowers' browser-tab companion. Write the doc under `docs/superpowers/specs/` in the main checkout, not committed, naming any piece of this release it builds on, with the picked mockup's files beside it and the page's link in it. Even a one-line fix or an update gets one, short: a line or two of what was said. Brainstorming ends early only when Jason says so in his own words, and the doc then says so. Wait for his approval.
3. As soon as he approves it: `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --type <feat|fix|chore> --issue <n> --title "<your few words>" --paths <folders> --design <doc> [--mockup <files>] --dry-run --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, adding `--type fix --patch` for a fix Jason names a patch, cut from `origin/main`. A piece that builds on another waits until that one is handed over and on `develop`; only one that cannot wait takes `--from <branch>`. If it exits 2, tell Jason which branches and files clash, and let him decide: one piece, one after the other, or go ahead with `--force`. Then run it without `--dry-run`: it commits the design on the new branch, pushes it, links it from the issue, takes the draft out of the main checkout, and prints the folder, the branch, the session title and the brief.
4. Start a session in that folder as it is, with no new worktree of its own (with the app's session tool: `use_worktree: false`), the title (under 60 characters), and the brief as its first message, using whatever session-starting tool you have. Work sessions run on Opus unless Jason names another model for a piece: pass the newest Opus model id as the tool's `model`. With no such tool, or if it is refused, give Jason the folder and the brief to paste, and say to open it on Opus.

A number two pieces both need, such as a migration number, you give out: the highest in its folder on `origin/develop`, plus those given out, plus one, noted on the issue. When a work session says its plan shows two pieces, split it: a second issue and its short design, from what the plan says, set up and started as above. You start no new feature work yourself. When a new piece would take the batch past about three, say so once; Jason decides.

## When work comes back

1. Read the board (`work.mjs list`). Tell Jason what is done and what is still out, and do nothing to work still building: no merge, no build, no tests.
2. When a work session says it is touching a file outside its area, read the board. If another piece holds that file, sequence the two: decide which goes in first and resolve the clash when you merge. Never refuse it or stop the session, and never ask it to file an issue instead of finishing.
3. On each hand-over note, with no yes from Jason, in the develop checkout: `git fetch`, then `git merge --ff-only origin/develop` (never stash, reset or force); then `git merge --no-ff origin/<branch>`, a piece before any piece that builds on it, several waiting notes together. Resolve conflicts yourself, and read the files git merged by itself too; ask Jason only when you cannot tell what the work intends. A note that comes while a check runs waits for it.
4. Run the whole check there, with nothing uncommitted: `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd "<develop checkout>" --data "${CLAUDE_PLUGIN_DATA}"`. Fix what breaks there; a fix after a failed check earns the next run, and nothing else does. A flaky test is fixed, or skipped with an issue named in the skip: never rerun until green, and never `--again` to get a pass.
5. Only once it has passed on that code: `git push origin develop`, label each issue `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> in-release --repo <repo>`, and tell Jason in one line it is on `develop`. When every planned piece is on `develop`, propose the release; Jason may ask for one at any time.

## Putting the release together

1. Merge nothing more into `develop` until the ship: hand-overs that come wait. A patch still ships, and is merged back first (Shipping, step 7).
2. When `shipping` is `full`, under its milestone (`gh api repos/<repo>/milestones -f title=<version>`, on Jason's yes): one review pass, `/code-review` and `/security-review` on `origin/main..develop`, given each piece's design doc so it also reports what was not built as designed. Fix what is serious on `develop`, each fix checked as above; file the rest as follow-up issues (`gh issue create --repo <repo> --title "<a few words of your own>" --body-file <file>`). The project's own staging rules run on `develop`; name `commands.rollback` before the yes.
3. Run the whole check on `develop` with `check.mjs` as above, free when its receipt stands. It runs here always, before `main` is pushed, even where the ship command or a workflow runs the checks again after the push: a release never reaches `main` unchecked.
4. Then ask Jason: "Ready to release?"

## Shipping

Only on Jason's yes.

1. Work out the version: `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`, or `patch` for a patch, or for a `develop` holding only fixes.
2. In the develop checkout, set `package.json`'s version where there is one (a version change alone does not earn another check), commit it, and `git push origin develop`; then in the main checkout `git fetch` and `git merge --ff-only origin/develop`, and if it cannot fast-forward, stop and tell Jason: never force. A patch instead goes in with `git merge --ff-only <its branch>` once the whole check has passed on it. Then `git push origin main`, and run `commands.ship`; with no ship command, ask Jason how the project ships, except for the toolkit itself, which ships as `/devkit:improve-toolkit`'s "Shipping the toolkit" section says.
3. Where the project ships through a GitHub workflow (files under `.github/workflows`), open `https://github.com/<repo>/actions` for Jason with whatever browser tool you have, or give him the link.
4. Confirm with `commands.live` that production runs this commit, then tag it: `git tag <version>` and `git push origin <version>`.
5. Write the release notes to a temp file outside the repo and publish them: `node "${CLAUDE_PLUGIN_ROOT}/scripts/release-notes.mjs" --cwd . --out <file>`, then `gh release create <version> --repo <repo> --title <version> --notes-file <file>`.
6. Close the issues the shipped commits name: take them from `node "${CLAUDE_PLUGIN_ROOT}/scripts/release-notes.mjs" --cwd . --json` (its `issues`), never by hand, never from memory, and close each with `gh issue close <n> --repo <repo> --comment "Shipped in <version>."`. In a full project, close the milestone: list them with `gh api repos/<repo>/milestones --jq ".[] | [.number, .title] | @tsv"`, read the number on the version's line, then `gh api -X PATCH repos/<repo>/milestones/<number> -f state=closed`.
7. After a patch, straight away and even while a release is being put together, in the develop checkout: `git fetch`, `git merge --ff-only origin/develop`, `git merge origin/main`, the whole check as above, then `git push origin develop`.

## Afterwards

Once the ship's steps are done, the release closes on one question and one yes, never a yes per step. Tell no other session anything.

1. Gather it. List this app's sessions with your session tool: the release's work sessions are the ones this session started; every other open session's folder, this one's too, goes in `--keep`. Then the sweep's dry run, as `/devkit:cleanup` says, which changes nothing: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>"`. If you cannot tell which sessions are open, the answers sweep nothing: say so in the question.
2. Ask it as `/devkit:ask` says, words size, recommending B when open issues wait (`gh issue list --repo <repo> --state open`), else A, saying how many you saw. Question: "<version> is live: how do we close it?" Problem: the work sessions it would archive, by title; the dry run's few lines (what goes here, what stays and why, the merged branches on GitHub); the issues closed at the ship, by number. Alternatives:
   - **A. Close and clean up**: archive those sessions, sweep here and on GitHub in one go, refresh the dashboard, and write the Keep line.
   - **B. Close and start the next release**: all of A, then a fresh release manager session for the next version, detached; this one stops shipping and is archived.
3. His one yes covers every step of his answer. On A or B, in this order: archive the release's work sessions with the app's session tool, only those, saying which stayed and why; the dry run's command with the same `--keep` folders and `--apply`, then with `--apply --remote`, saying what went and what could not, with the reason; refresh the page as `/devkit:dashboard` says; where the settings name `keepEfforts`, one line to each with the Keep connector's `leave_off` ("Dec 12: v0.53.0 shipped: …").
4. On B, then start a fresh session in the main checkout (`use_worktree: false`), on Fable, with `/devkit:release-manager` as its first message; it takes the role itself. Detach it to the top level of the sidebar with the app's detach tool, so it outlives this one, and stop shipping here. Once it has started, archive this session last (the app's archive tool, `self`): "close" closes it. With no session tool, tell Jason to open one in the main checkout and say "next release".
5. After a resume, the session id changes and the guard stops your pushes: retake the role with the same `role.mjs take`, with this session's id and the title it had.
