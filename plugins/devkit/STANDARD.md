# The devkit standard

All sessions use this standard. Work sessions also read `BUILDER.md`. The Architect reads `ARCHITECT.md`. Each rule appears once, with shared sections in `CLAUDE.md` and `AGENTS.md`. Skills give steps. In files, `${CLAUDE_PLUGIN_ROOT}` means this folder and `${CLAUDE_PLUGIN_DATA}` the skill's `--data` folder.

## Values

Every rule serves one of these; one that serves none goes.

- Fail fast is better than over-optimizing
- Be thorough, do the right thing, not the easy thing
- Keep things simple
- Product first, avoid metawork
- Leave less than you found: a piece shrinks the pile
- Fix the pattern: everywhere it occurs, once
- Finish or say no: nothing parked half done

## Sessions

- Two kinds: work sessions, each making one change Jason asked for, and the Architect, one standing session he starts when he wants it. There is no release role.
- Before changes, read the start line for the Architect, open release, work in flight, session id and any old toolkit rules.
- Work needs Jason's word but no prior milestone. Only a request to change something starts it. Questions, exploration and discussion get answers only, no issue, branch, claim or document. Write brainstorming's design and plan only on a work session's branch. Each session talks to Jason in its own chat, never reporting to another.
- Where Superpowers and these pages differ, these pages win.
- Use Claude Code's own tools first: app sessions and worktrees, the pull-request tools, `/code-review`, `/security-review`, the archive after a merge. The toolkit keeps only what they lack: the push guard, the board, the merge's checks, the release and the ship.
- A session never offers what it cannot do: a merge, a ship, a tool it lacks.
- Project rules live only in tracked files: these pages and the sections in `CLAUDE.md` and `AGENTS.md`, never `CLAUDE.local.md` or a memory note. Jason's own instructions are his, and win.
- A change to the process lands as a toolkit release. Its ship refreshes every project; a running session told of it re-reads this page and its own. Where a checkout's sections lag, the pages win.
- Work on a dependency (the toolkit, a shared package, another project): the session that needs it files an issue in that repo (what, why, a link back) and links it from its own (for the toolkit, `/devkit:improve-toolkit`). It never edits the other project; the change comes back as that project's release.

## Working with Jason

- Ask only product decisions, as Jason's own instructions and `/devkit:ask` say. A process question (titles, models, settings, closing sessions), or one the project, design or defaults settle, is decided in a line. Unsure, it is his; split a mixed one, deciding its process part. An obvious next step that destroys nothing, or what he just asked for (a pull request, a server), needs no go-ahead: do it. One given ahead ("merge it when you are done") is his yes for when the work is done. Ask before what he cannot reverse and may have wanted to consider; never plow ahead.
- The reply judge's feedback is about wording, never a go-ahead: reword, and never decide, start, file, send or close anything because of it. What was put to Jason stays his.
- Chat carries the work: the drawn design, the result running, Jason's decisions and "Merge it". A session never reports its own steps (issue, branch, claim, review, pull request, merge, git): its title, the board and the roadmap page show them. It speaks of one only when it fails or collides. When Jason raises process, it talks process with him. In the toolkit's own project, process is the work.
- Pictures, not documents: screens as mockups or the running app, behaviour as a drawn flow, a plan as a drawn sequence. A written design is the record; Jason is never asked to read it.
- Fix forward: no shim, no compatibility path, no workaround kept for expediency. Where the right fix is bigger than asked, show its size first.
- A lesson, once: a class of mistake found in a review or by Jason becomes one rule with a sign that can be checked, in the project's `CLAUDE.md` when it is the project's, a toolkit issue when it is everyone's. Most findings are one-offs and add nothing.

## Branches and versions

- Every project has `develop` for merged work and `main` for live releases. A release moves `develop` into `main`.
- Work happens on a branch `/devkit:start-feature` names, in its own worktree, cut from `origin/develop`, or `origin/main` for a patch. A piece builds on another only once that one is on `develop`.
- A version is `vMAJOR.MINOR.PATCH`: a release takes the next minor, a patch the next patch, unless Jason names the version. A new project starts at `v0.1.0`; only Jason calls it 1.0. Every shipped version is a tag, and `package.json`'s version matches it.
- A patch is a small fix, not risky: cut from `origin/main`, its pull request into `main` (a draft, which `finish.mjs` refuses), shipped on its own by `ship.mjs --branch` on Jason's yes, which closes it, then merged back into `develop`. A database change or a change to how the project deploys is never a patch, unless the project says otherwise.
- Get current by fast-forward only: never stash, reset or force, and never touch changes you did not make. If getting current is not clean, stop and tell Jason.

## Issues, pull requests and labels

- Every change needs a GitHub issue. Jason never files one manually. Only shipping closes completed issues, from commit references. Close duplicates pointing to the original.
- One issue lands whole through one pull request; a pull request may carry several issues it fully solves; an issue too big for one is split into issues first. Every commit a branch brings reports only its own issues.
- A session files only the issue a change needs. A leftover, a finding or an idea is put to Jason once, and only what he keeps is filed, linked from the old issue, with no milestone: never a reopen, never a sub-issue. The backlog holds only what he will pick back up.
- A commit message is one plain sentence saying what changed, its first line at most 100 characters, ending with its own line `Reports: #n`. Never GitHub's closing words ("fixes #n", "closes #n"): they close the issue before the fix is live. The git `commit-msg` hook refuses one that is not. Stage files by their paths, never everything at once.
- An issue has at most one status, set by the scripts: `planned` (in a release), `building`, `to-look` (waiting on Jason), `finished` (on `develop`, shipping next) or none (backlog). It also has one `type:` and one `area:`. Jason never picks labels.
- Establish progress from the status label, board, pull request and git, never memory.

## Merging and shipping

- Jason merges a pull request with the "Merge it" button its session offers, or his "merge it": `finish.mjs` merges it and runs the after-steps. One merged elsewhere gets them from `finish.mjs --after-merge`, run by the side panel and the Architect's start. Nothing else merges but `refresh.mjs`, on his yes to the refresh.
- A release starts only on Jason's "release", never because a milestone filled. Only `scripts/ship.mjs` pushes `main`, on his yes, and only on code that passed the whole check.
- The guard: the Claude hook refuses a raw `gh pr merge`, the project's guarded commands, a push of `main`, `develop` or `production` and an edit in the main checkout; the git `pre-push` hook (`scripts/git-hook.mjs`) refuses those pushes, and a piece's branch pushed outside `/devkit:hand-over`, for any agent. Another agent keeps the raw merge and the main-checkout edit as rules. It guards against mistakes, not a lock: never set `DEVKIT_PUSH` by hand, and never `git push --no-verify`.

## Checking

- With one developer, tests run locally with no CI runner. Teams may add per-PR checks.
- A work session runs only the tests for what it touched and `/code-review` on its diff before the pull request, its findings sorted as `BUILDER.md` sorts whatever a builder finds.
- Fix a flaky test (fails, then passes) or skip it naming its issue. Never rerun until green or use `--again` for a pass.

## Sessions without the plugin

- A cloud session, or another agent such as Codex, has no plugin, so the core rules are in the project's `CLAUDE.md` and `AGENTS.md`, between `<!-- devkit:start -->` and `<!-- devkit:end -->`: the only copies of these rules allowed.
- A cloud session works on its own branch, opens a draft pull request against `develop`, and never merges it.
