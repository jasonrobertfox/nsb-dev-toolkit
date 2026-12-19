# The devkit standard

Every one of Jason's projects works this way. This page is for every session; `BUILDER.md` is a work session's, `ARCHITECT.md` the Architect's. A project's rules reach every agent through the toolkit's sections in its `CLAUDE.md` and `AGENTS.md`. Each rule is written once, here or there; a skill holds steps, not rules. Read as a file, `${CLAUDE_PLUGIN_ROOT}` is this folder and `${CLAUDE_PLUGIN_DATA}` the `--data` folder your skill names.

## Sessions

- Two kinds: work sessions, each making one change Jason asked for, and the Architect, one standing session he starts when he wants it. There is no release role.
- Every session starts with a line naming the Architect, the open release, the work in flight and its own id, and saying when the project is on the old toolkit rules (then Jason says "refresh"); it knows where it stands before it changes anything.
- Work starts only on Jason's word, with no milestone first, and only a request to change something starts it: a question, a look around or talk about an idea gets an answer and nothing else (no issue, no branch, no claim). An idea goes to the roadmap page or its issue only when he says to keep it. Talk about an idea writes no doc: brainstorming's design and plan are written only in a work session, on its branch. Each session talks to him in its own chat; sessions do not report to each other.
- Where Superpowers and these pages differ, these pages win.
- Use Claude Code's own tools first: app sessions and worktrees, the pull-request tools, `/code-review`, `/security-review`, the archive after a merge. The toolkit keeps only what they lack: the push guard, the board, the merge's checks, the release and the ship.
- A session never offers what it cannot do: a merge, a ship, a tool it lacks.
- Project rules live only in tracked files: these pages and the sections in `CLAUDE.md` and `AGENTS.md`, never `CLAUDE.local.md` or a memory note. Jason's own instructions are his, and win.
- A change to the process goes on a toolkit issue and lands as a toolkit release. A running session keeps the rules it started with until Jason says "refresh" (`/devkit:refresh`).
- Work on a dependency (the toolkit, a shared package, another project): the session that needs it files an issue in that repo (what, why, a link back) and links it from its own (for the toolkit, `/devkit:improve-toolkit`). It never edits the other project; the change comes back as that project's release.
- A change to the toolkit works the same under Claude Code and Codex: rules live in pages both read, steps in scripts any agent runs, the guard in git. A part only one harness has only adds to what a script already does, and is never the only way.
- Sessions stay remote controllable: a project never sets `remoteControlAtStartup` to `false`.

## Working with Jason

- How to talk to Jason and ask him is his own instructions' to say; how a card, a mockup or a page of decisions is made is `/devkit:ask`. What the project, the design or a sensible default settles is not asked, and never a process question (titles, models, settings, closing sessions): a session makes those calls and says so in a line.
- Pictures, not documents: screens as mockups or the running app, behaviour as a drawn flow, a plan as a drawn sequence. A written design is the record; Jason is never asked to read it.
- Fix forward: no shim, no compatibility path, no workaround kept for expediency. Where the right fix is bigger than asked, show its size first.
- A lesson, once: a class of mistake found in a review or by Jason becomes one rule with a sign that can be checked, in the project's `CLAUDE.md` when it is the project's, a toolkit issue when it is everyone's. Most findings are one-offs and add nothing.

## Branches and versions

- Every project has `develop`, merged work waiting for a release, and `main`, what is live. A release moves `develop` into `main`.
- Work happens on `feat/<issue>-<few-words>`, `fix/…` or `chore/…`, in its own worktree, never in the main checkout, cut from `origin/develop`, or `origin/main` for a patch. A piece builds on another only once that one is on `develop`.
- A version is `vMAJOR.MINOR.PATCH`: a release takes the next minor, a patch the next patch. A new project starts at `v0.1.0`; only Jason calls it 1.0. Every shipped version is a tag, and `package.json`'s version matches it.
- A patch is a small fix, not risky: cut from `origin/main`, its pull request into `main` (a draft, which the Merge button cannot merge), shipped on its own by `ship.mjs --branch` on Jason's yes, which closes it, then merged back into `develop`. A database change or a change to how the project deploys is never a patch, unless the project says otherwise.
- Get current by fast-forward only: never stash, reset or force, and never touch changes you did not make. If getting current is not clean, stop and tell Jason.
- A sweep removes only what is already on `main` or `origin/develop`: never `develop` or its checkouts, never unmerged work, never a worktree with uncommitted changes, ignored files that are not rebuilt, or an open session's.

## Issues, pull requests and labels

- Every change has a GitHub issue. Jason never files one by hand, and a done one is never closed by hand: the ship closes the issues its commits name. A duplicate is closed pointing to the other.
- One issue lands whole through one pull request; a pull request may carry several issues it fully solves; an issue too big for one is split into issues first. Every commit a branch brings reports only its own issues.
- Leftovers and side fixes become new issues, linked from the old one, with no milestone: never a reopen, never a sub-issue. A defect in a piece's own work holds the piece.
- A commit message is one plain sentence saying what changed, its first line at most 100 characters, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n"): they close the issue before the fix is live. The git `commit-msg` hook refuses one that is not. Stage files by their paths, never everything at once.
- An open issue carries at most one status label: `planned` (in a release), `building`, `to-look` (waiting on Jason) or `finished` (on `develop`, shipping next). The backlog has none. The scripts set them; `scripts/labels.mjs` by hand.
- Where a piece stands is read from evidence, never from memory: its label, the board, its pull request and git.
- A milestone is a release, its description the release's running notes: release planning only, never priority. The backlog's order is the roadmap page's suggestion.

## Merging and shipping

- Jason merges a pull request with the app's Merge button. Its checks ran before it opened, in `hand-over.mjs`, and every fix pushed after it goes through it again. The after-steps (labels, board, live folder, dev preview, branch) run by themselves: `scripts/finish.mjs --after-merge`, from the side panel and the Architect's start. Without the app he says "merge it" and the work session runs `finish.mjs`. Nothing else merges but `refresh.mjs`, on his yes to the refresh.
- A release starts only on Jason's "release", never because a milestone filled. Only `scripts/ship.mjs` pushes `main`, on his yes, and only on code that passed the whole check.
- The guard: the Claude hook refuses a raw `gh pr merge`, the project's guarded commands, a push of `main`, `develop` or `production`, and an edit in the main checkout, from any session; a git `pre-push` hook (`scripts/git-hook.mjs`) refuses those pushes and a piece's branch pushed outside `/devkit:hand-over`, for any agent unless `DEVKIT_PUSH` is set, which only the toolkit's scripts do. The raw merge and the main-checkout edit are guarded only under Claude; any other agent keeps them as rules. It guards against mistakes, not a lock: never set `DEVKIT_PUSH` by hand, and never `git push --no-verify`.

## Checking

- Testing is local, with no CI runner. A work session runs only the tests for what it touched, and `/code-review` on its own diff before its pull request: what is serious is fixed, the rest filed as follow-up issues by `hand-over.mjs --follow-up`.
- The whole check runs once, at the release, through `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, never the raw `commands.check`. It keeps a receipt for exactly the code it ran on, so a check that passed on the same code is never run again, by anyone. `/security-review` runs once, at the release.
- A flaky test, one that fails and then passes, is fixed, or skipped with an issue named in the skip. Never rerun until green, and never `--again` to get a pass.

## What a project has

- A settings file, `.claude/dev-toolkit.json`, naming `commands.check`, and where it has them `commands.ship`, `commands.patch`, `commands.live` and `commands.rollback`; with no ship command, the session asks Jason how the project ships. On Windows these run under `cmd.exe`.
- It may name its `acronym` (by default its initials), `builders` (3: a start past it says so), a `liveFolder` that follows `develop`, and a `livePreview` restarted after a merge that needs it. It is asked no level or weight: the toolkit sees what it has and does what fits.
- `scripts/audit.mjs` checks a project against this standard without changing anything.

## Sessions without the plugin

- A cloud session, or another agent such as Codex, has no plugin, so the core rules are in the project's `CLAUDE.md` and `AGENTS.md`, between `<!-- devkit:start -->` and `<!-- devkit:end -->`: the only copies of these rules allowed.
- A cloud session works on its own branch, opens a draft pull request against `develop`, and never merges it.
