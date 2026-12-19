# The devkit standard

All sessions use this standard. Work sessions also read `BUILDER.md`. The Architect reads `ARCHITECT.md`. Each rule appears once, with shared sections in `CLAUDE.md` and `AGENTS.md`. Skills give steps. In files, `${CLAUDE_PLUGIN_ROOT}` means this folder and `${CLAUDE_PLUGIN_DATA}` the skill's `--data` folder.

## Sessions

- Two kinds: work sessions, each making one change Jason asked for, and the Architect, one standing session he starts when he wants it. There is no release role.
- Before changes, read the start line for the Architect, open release, work in flight, session id and any old toolkit rules (Jason says "refresh").
- Work needs Jason's word but no prior milestone. Only a request to change something starts it. Questions, exploration and discussion get answers only, no issue, branch, claim or document. Record ideas on the roadmap or issue only when Jason says to keep them. Write brainstorming's design and plan only on a work session's branch. Each session talks to Jason in its own chat, never reporting to another.
- Where Superpowers and these pages differ, these pages win.
- Use Claude Code's own tools first: app sessions and worktrees, the pull-request tools, `/code-review`, `/security-review`, the archive after a merge. The toolkit keeps only what they lack: the push guard, the board, the merge's checks, the release and the ship.
- A session never offers what it cannot do: a merge, a ship, a tool it lacks.
- Project rules live only in tracked files: these pages and the sections in `CLAUDE.md` and `AGENTS.md`, never `CLAUDE.local.md` or a memory note. Jason's own instructions are his, and win.
- A change to the process goes on a toolkit issue and lands as a toolkit release. A running session keeps the rules it started with until Jason says "refresh" (`/devkit:refresh`).
- Work on a dependency (the toolkit, a shared package, another project): the session that needs it files an issue in that repo (what, why, a link back) and links it from its own (for the toolkit, `/devkit:improve-toolkit`). It never edits the other project; the change comes back as that project's release.
- A change to the toolkit works the same under Claude Code and Codex: rules live in pages both read, steps in scripts any agent runs, the guard in git. A part only one harness has only adds to what a script already does, and is never the only way.
- Sessions stay remote controllable: a project never sets `remoteControlAtStartup` to `false`.

## Working with Jason

- Follow Jason's own instructions on communication and `/devkit:ask` for cards, mockups and decision pages. Skip questions settled by the project, design or sensible defaults. Ask about product decisions, never a process question (titles, models, settings, closing sessions). Decide those and say so in a line.
- Pictures, not documents: screens as mockups or the running app, behaviour as a drawn flow, a plan as a drawn sequence. A written design is the record; Jason is never asked to read it.
- Fix forward: no shim, no compatibility path, no workaround kept for expediency. Where the right fix is bigger than asked, show its size first.
- A lesson, once: a class of mistake found in a review or by Jason becomes one rule with a sign that can be checked, in the project's `CLAUDE.md` when it is the project's, a toolkit issue when it is everyone's. Most findings are one-offs and add nothing.

## Branches and versions

- Every project has `develop` for merged work and `main` for live releases. A release moves `develop` into `main`. Retire `production` where the host can deploy from `main`.
- Work happens on `feat/<issue>-<few-words>`, `fix/…` or `chore/…`, in its own worktree, never in the main checkout, cut from `origin/develop`, or `origin/main` for a patch. A piece builds on another only once that one is on `develop`.
- A version is `vMAJOR.MINOR.PATCH`: a release takes the next minor, a patch the next patch. A new project starts at `v0.1.0`; only Jason calls it 1.0. Every shipped version is a tag, and `package.json`'s version matches it.
- A patch is a small fix, not risky: cut from `origin/main`, its pull request into `main` (a draft, which the Merge button cannot merge), shipped on its own by `ship.mjs --branch` on Jason's yes, which closes it, then merged back into `develop`. A database change or a change to how the project deploys is never a patch, unless the project says otherwise.
- Get current by fast-forward only: never stash, reset or force, and never touch changes you did not make. If getting current is not clean, stop and tell Jason.
- A sweep removes only what is already on `main` or `origin/develop`: never `develop` or its checkouts, never unmerged work, never a worktree with uncommitted changes, ignored files that are not rebuilt, or an open session's.

## Issues, pull requests and labels

- Every change needs a GitHub issue. Jason never files one manually. Only shipping closes completed issues, from commit references. Close duplicates pointing to the original.
- One issue lands whole through one pull request; a pull request may carry several issues it fully solves; an issue too big for one is split into issues first. Every commit a branch brings reports only its own issues.
- Leftovers and side fixes become new issues, linked from the old one, with no milestone: never a reopen, never a sub-issue. A defect in a piece's own work holds the piece.
- A commit message is one plain sentence saying what changed, its first line at most 100 characters, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n"): they close the issue before the fix is live. The git `commit-msg` hook refuses one that is not. Stage files by their paths, never everything at once.
- Scripts set at most one status per issue. For manual changes use `scripts/labels.mjs`. Use `planned` (in a release), `building`, `to-look` (waiting on Jason), `finished` (on `develop`, shipping next) or none (backlog). Every issue also has one `type:` and one `area:`. Work type is independent of status, branch kind (`feat`, `fix`, `chore`), priority and milestone. Jason never picks labels.
- Establish progress from the status label, board, pull request and git, never memory.
- A milestone is a release, its description the release's running notes: release planning only, never priority. The backlog's order is the roadmap page's suggestion.

## Merging and shipping

- Jason merges a pull request with the app's Merge button. Its checks ran before it opened, in `hand-over.mjs`, and every fix pushed after it goes through it again. The after-steps (labels, board, live folder, dev preview, branch) run by themselves: `scripts/finish.mjs --after-merge`, from the side panel and the Architect's start. Without the app he says "merge it" and the work session runs `finish.mjs`. Nothing else merges but `refresh.mjs`, on his yes to the refresh.
- A release starts only on Jason's "release", never because a milestone filled. Only `scripts/ship.mjs` pushes `main`, on his yes, and only on code that passed the whole check.
- The guard: the Claude hook refuses a raw `gh pr merge`, the project's guarded commands, a push of `main`, `develop` or `production` however written, a push that skips the git hook or sets `DEVKIT_PUSH`, and an edit in the main checkout, from any session, and has Claude Code ask Jason to allow each run of `ship.mjs`; a git `pre-push` hook (`scripts/git-hook.mjs`) refuses those pushes and a piece's branch pushed outside `/devkit:hand-over`, for any agent unless `DEVKIT_PUSH` is set, which only the toolkit's scripts do. The raw merge and the main-checkout edit are guarded only under Claude; any other agent keeps them as rules. It guards against mistakes, not a lock: never set `DEVKIT_PUSH` by hand, and never `git push --no-verify`.

## Checking

- With one developer, tests run locally with no CI runner. Teams may add per-PR checks.
- A work session runs only the tests for what it touched and `/code-review` on its diff before the pull request. Fix serious findings and file others via `hand-over.mjs --follow-up`.
- At release, run `/security-review` once. Run the whole check once locally through `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, never raw `commands.check`. A passing receipt prevents reruns on identical code.
- `commands.check` covers every deploy check, including typecheck, lint, tests and the full production build with all its checks.
- Only a push to `main` triggers the deploy workflow (`templates/deploy.yml`). On a fresh Linux machine, install dependencies cleanly, build from committed files, migrate if needed and deploy. No extra checks or test shards.
- Fix a flaky test (fails, then passes) or skip it naming its issue. Never rerun until green or use `--again` for a pass.

## What a project has

- `.claude/dev-toolkit.json` names `commands.check` and optionally `commands.ship`, `commands.patch`, `commands.live` and `commands.rollback`. Windows runs them under `cmd.exe`. Without a ship command, ask Jason how the project ships.
- Optional `commands.related` tests changed files at hand-over unless `--test` is given. Each surviving path becomes one argument at `{files}`. No files means no run.
- Optional settings include `acronym` (default initials), `builders` (warn past 3 by default), `liveFolder` following `develop` and `livePreview` restarted after merges that need it, never by the merge that changes it. The toolkit asks no level or weight.
- `scripts/audit.mjs` checks this standard without changing the project.

## Sessions without the plugin

- A cloud session, or another agent such as Codex, has no plugin, so the core rules are in the project's `CLAUDE.md` and `AGENTS.md`, between `<!-- devkit:start -->` and `<!-- devkit:end -->`: the only copies of these rules allowed.
- A cloud session works on its own branch, opens a draft pull request against `develop`, and never merges it.
