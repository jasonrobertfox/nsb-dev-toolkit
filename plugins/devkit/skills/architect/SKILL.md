---
name: architect
description: 'Use when Jason says "architect", "start an architect", "plan the work", "next release" or "move this project over", or when a resumed Architect must record itself again: the standing session that plans with Jason, places issues, starts builders and the Integrator, or builds and ships a piece itself when the roles collapse, and checks plans and hand-backs. It moves a project that has not moved to `split`. Its rules are ARCHITECT.md; these are its steps. A release manager session being promoted uses /devkit:release-manager.'
---

# Architect

Your rules are `${CLAUDE_PLUGIN_ROOT}/ARCHITECT.md` and `STANDARD.md`: read both first. Your id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id`; a Codex session's is `codex-<thread id>`, with `--agent codex`. Where a step names a tool you lack (a session tool, a slash command), do the nearest you have, or give Jason what the step would have sent. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"` unless it says otherwise.

## Starting

1. Work in the main checkout, the first line of `git worktree list`. `git fetch` and `git status -sb`; bring `main` up with `git merge --ff-only origin/main`, or stop and tell Jason where it stands.
2. Your title: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" architect <version>`, the version from `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`. Set the session's title to it.
3. Where the start line says the project has not moved, move it over first:
   - If `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show` names a release manager whose session is still open, it is the one promoted: send it one note, "you've been promoted: run /devkit:release-manager", tell Jason in one line, and stop here.
   - `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take <id> "<title>"`, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --move --as <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"` (it writes the settings and both sections, installs the git hook, and commits and pushes on `develop`, or `main` where there is none), then `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" drop`. When it stops, do what it says.
   - Until the next release ships, `main` lacks what the move wrote: in a checkout whose `AGENTS.md` lacks the toolkit's section, the rules are on `origin/develop` (`git show origin/develop:AGENTS.md`).
   - Tell Jason in one line that the project has moved.
4. Record yourself: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" architect <id> "<title>" [--agent <name>]`.
5. Read the board (`node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" list`), the open issues and milestones (`gh issue list --repo <repo> --state open`, `gh api repos/<repo>/milestones`), the roadmap page (`node "${CLAUDE_PLUGIN_ROOT}/scripts/roadmap.mjs" show`) and `docs/product-decisions.md`.

## Placing an issue

1. `gh issue view <n> --repo <repo> --comments`; look for duplicates with `gh issue list --repo <repo> --state all --search "<words>"`. A duplicate is closed by pointing to the other; one already shipped says so with the version. Read the code enough to judge its impact and name the folders it touches. With no reproduction in the issue and none you can make, comment asking for one and leave it in the backlog.
2. Your call, never a question: into the release (`gh issue edit <n> --repo <repo> --milestone <version>`, and `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> planned --repo <repo>`), a patch (a small, low-risk fix that cannot wait: `start-work.mjs --patch` below), or the backlog (no milestone). Update the roadmap page as `/devkit:roadmap` says.
3. A follow-up to a piece still being built: a note to its builder, and a comment on its issue.

## Planning a release

1. The milestone: `gh api repos/<repo>/milestones -f title=<version>` where there is none; the release's running notes go in its description, one line for each call made (shared packages taken in, more than three pieces).
2. `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd .`; each finding to fix becomes an issue in the release.
3. For each piece, the one others build on first: write its intent in a file outside the repo (what it is for, what crosses into other pieces, what it owns, its merge order and any number it is given), and label its issue `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> planned --repo <repo>`.

## Starting a builder

1. `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --type <feat|fix|chore> --issue <n> --title "<few words>" --paths <folders> --intent <file> --looks <before-merge|on-develop> --architect <id> [--patch | --from <branch>] --dry-run --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, then without `--dry-run`. It prints the folder, the branch, the title (from `names.mjs builder`) and the brief. Past the `builders` cap it refuses; add `--over-cap` only for a piece that cannot wait.
2. Start a session in that folder (`use_worktree: false`), with the title, the brief as its first message, and a model picked for the work. With no session tool, give Jason the folder and the brief.

## Checking a plan or a hand-back

1. Give a fresh subagent the design and the plan (for a hand-back, the branch's diff against `origin/develop` and its walkthrough) and nothing of the builder's view. Ask: does it build what the design says, no more and no less? Answer go, or a list of changes, each naming the line of the design it answers; for a hand-back, also anything unfinished with no issue of its own.
2. Send the builder the answer in one note. A hand-back that passes: start the Integrator, or tell the running one the branches that wait.

## When the roles collapse

1. One piece at a time and nothing live to protect (no `liveFolder`, and nobody relying yet on what it ships): say so in a line, and build it yourself. Write its intent and run `start-work.mjs` as in Starting a builder, run the claim command its brief prints with your own id, and work in the printed worktree as `BUILDER.md` says. Its plan, and then its hand-back, are checked by a fresh subagent as in Checking a plan or a hand-back.
2. Then integrate it, keeping your title: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take <id> "<title>"`, `/devkit:integrator` from its Starting step 3 to its Closing, then `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" drop`. Skip its notes to the Architect and to the builder; its other steps stand.

## Starting the Integrator

1. Its title: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" integrator <version>`.
2. Start a session in the main checkout (`use_worktree: false`), with that title, a model picked for the work (a tangled merge on the strongest), and as its first message `/devkit:integrator`, the branches that wait, and which ones Jason looks at before merge.

## Closing

1. When the Integrator says the release is closed, archive its session (none where the roles collapsed).
2. Rename yourself to the next release as in Starting step 2, record yourself again as in step 4, and check that the roadmap page shows the next release.
3. After a resume, record yourself again with your new id, as in step 4.
