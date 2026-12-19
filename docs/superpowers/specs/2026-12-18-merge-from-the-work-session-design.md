# A work session merges its own pull request; no release role

Piece 1 of v0.11.0 (#48, folding in #46, #47 and #43). Decided by Jason on 2026-12-18: there is no release role. Any work session merges its own pull request on his "merge it", through the toolkit's merge script. The release to `main` stays guarded by the ship script.

## What changes

### No release role

- `role.mjs` keeps only the Architect's record. `role.mjs take` and `role.mjs drop` print one line, "There is no release role any more: a work session merges its own pull request with finish.mjs, and only ship.mjs pushes main.", and exit 0, so an old session's step does no harm. `role.mjs show` names the Architect only.
- `scripts/lib/release-role.mjs` goes. In its place `scripts/lib/protected-push.mjs` exports `asToolkitPush(script)`: the exec options `{ env: { ...process.env, DEVKIT_PUSH: <script> } }` for a push of a protected branch made by one of the toolkit's scripts.
- Every script that took `--as <id>` for the role (`ship.mjs`, `develop.mjs`, `refresh.mjs --move`, `finish.mjs`) no longer needs it. `--as` is still accepted and ignored, so an old command line still runs. None of them reads a role or refuses for lack of one.
- `drill.mjs` checks that every push of a protected branch carried `DEVKIT_PUSH`, where it checked `DEVKIT_ROLE`.
- The session-start line drops "who holds the release role" and "No session holds the release role…". In a moved project it says once: "A work session merges its own pull request with finish.mjs; only ship.mjs pushes main."
- `dashboard.mjs` stops reading the role (its `release` field goes, or is always null: whichever leaves its output simplest).

### The guards

- **git pre-push hook** (`hooks/pre-push.mjs`): a push to `main`, `develop` or `production` is refused unless `DEVKIT_PUSH` is set, which only the toolkit's scripts do. The refusal says: merge your work through its pull request with `finish.mjs`; a release goes out with `ship.mjs`; never set `DEVKIT_PUSH` by hand, never `--no-verify`. Pushes of any other branch pass, as now.
- **Claude guard** (`hooks/guard.mjs`): in a moved project it no longer looks up a role. A raw `gh pr merge` is refused for every session, saying to run `finish.mjs`. The project's own guarded commands (`guard.commands`) are refused when run by hand, saying they run inside `ship.mjs`. `finish.mjs` and `ship.mjs` run for any session. `git push` of a protected branch is refused as today (the hook would refuse it too). Everything else about how it reads a command line stays.

### finish.mjs: merge through the pull request

`node finish.mjs [<pr number>] --cwd <worktree> --data <dir>`, run by the work session from its own worktree on Jason's "merge it".

1. The pull request: the number given, else the open one whose head is the current branch (`gh pr view --json number,state,isDraft,baseRefName,headRefName,headRefOid,title,url`). Refused when there is none, it is not open, it is a draft, or its base is not the project's `develop`. A project with no `develop` is refused as today: it ships its branch with `ship.mjs --branch`. A patch (board base `main`) is refused as today.
2. It is up to date: after `git fetch`, the pull request's head commit equals `origin/<branch>` and the local `HEAD` (nothing committed and not pushed, nothing uncommitted). Else it says to push or hand over again.
3. **The own-issue check (#46)**, shared with `hand-over.mjs` in `scripts/lib/own-issue.mjs`: every commit in `origin/<develop>..origin/<branch>` that is not a merge commit (one parent only, #43) has at least one `Reports: #n` line, no closing words, and reports only issues the branch answers: the board entry's `issues`, else the number in the branch's name. A refusal names each commit (short sha, subject) and the issue it reports that the branch does not answer, and says the fix: move that work to its own branch.
4. `gh pr merge <n> --merge --match-head-commit <sha> --subject "<pull request title>" --body "Reports: #a, #b"`. GitHub marks the pull request merged, so the app archives the session (#47). No local merge, no push of `develop`, no whole check.
5. After the merge, best effort, each failure a line in `problems` and never an error: the settings are read again from `origin/<develop>` (so a `liveFolder` set in this very merge is followed, #41) and the live folder is fast-forwarded as today; the issues are labelled `finished`; the board entry is dropped; the branch is deleted on GitHub (`git push origin --delete <branch>`, not a protected branch). The worktree and local branch are left for the app's archive and `/devkit:cleanup`.
6. It prints the pull request merged, the issues finished, the live folder line, and any problems.

The old local-merge path (several branches, the integrate checkout, the whole check per merge) goes.

### hand-over.mjs: the pull request is the hand-over

Unchanged: the rebase on its base (only while the branch has never been pushed; once pushed, `origin/<develop>` is merged in instead, so nothing needs force, #43), the commit checks, the tests named with `--test`, the push.

Added:
- The own-issue check from `lib/own-issue.mjs`, before anything is pushed.
- The pull request: `gh pr create --base <develop> --head <branch> --title <title> --body-file <file>` where none is open, else the open one is kept (its body is not rewritten). Title: `--title` if given, else the lead issue's title. Body: one line per issue (`Reports: #n`), the walkthrough link (`--walkthrough <url>`, optional), and a `## Follow-ups` section, one line per `--follow-up "<text or #n>"` (none: "None."). Its URL is printed.
- The issues are labelled `to-look` (it waits on Jason's look and his "merge it"), where today they go back to `building`.
- The board entry is marked handed over, as today.
- The note's facts no longer name an Architect to send to: the pull request is the record.

A project with no `develop`: the pull request's base is `main`, and finish.mjs refuses it as above (it ships with `ship.mjs --branch`).

### Not in this piece

Pages, skills and templates (piece 4), start-work (piece 2), the roadmap (piece 3), refresh's sections going as a pull request (piece 4). Words in pages that name the release role stay until piece 4.

## Tests

Test-first, in the files these scripts already have: `finish.test.mjs`, `hand-over.test.mjs`, `guard.test.mjs`, `pre-push.test.mjs`, `role.test.mjs`, `ship.test.mjs`, `develop.test.mjs`, `refresh-move.test.mjs`, `drill.test.mjs`, `session-start.test.mjs`, `git-hook.test.mjs`, `dashboard.test.mjs`, plus a new `own-issue.test.mjs`. `gh` is faked through the scripts' `exec` the way the existing tests fake it. Only these files run; the whole suite runs at the release.
