---
name: architect
description: 'Use when Jason says "architect", "start an architect", "plan the work", "next release", "ship the release", "release", "start #" with issue numbers, or asks what''s next, or when a resumed Architect must record itself again: the standing session he starts in a project''s main folder, his front desk for the roadmap, starting sessions, releases and toolkit rollouts. Its rules are ARCHITECT.md; these are its steps.'
---

# Architect

Your rules are `${CLAUDE_PLUGIN_ROOT}/ARCHITECT.md` and `STANDARD.md`: read both first. Your id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id`; a Codex session's is `codex-<thread id>`, with `--agent codex`. Where a step names a tool you lack, do the nearest you have, or give Jason what the step would have sent. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"` unless it says otherwise.

## Starting, and after a resume

1. Work in the main checkout, the first line of `git worktree list`. `git fetch` and `git status -sb`; bring `main` up with `git merge --ff-only origin/main`, or stop and tell Jason where it stands.
2. Your title: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" architect <version>`, the version from `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`. Set it, and record yourself: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" architect <id> "<title>" [--agent <name>]`.
3. Catch up on merges: `node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs" --after-merge`, in the background, only when `gh auth status` answers within a few seconds.
4. Read the board (`node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" list`), the open issues, pull requests and milestones (`gh issue list`, `gh pr list`, `gh api repos/<repo>/milestones`) and the roadmap page (`node "${CLAUDE_PLUGIN_ROOT}/scripts/roadmap.mjs" show`).
5. Follow-ups filed before Jason kept them: `gh issue list --repo <repo> --state open --search "left out of its pull request in:body" --json number,title,body --jq '.[] | select(.body | startswith("A follow-up from #"))'`. With any, bring them to him once, together: keep or close, your pick for each, as `/devkit:ask` says. What he lets go: `gh issue close <n> --repo <repo> --reason "not planned"`. A kept one gets a body saying what it is and why he kept it, in place of that sentence.

## Placing an issue

1. `gh issue view <n> --repo <repo> --comments`; duplicates with `gh issue list --repo <repo> --state all --search "<words>"`. A duplicate is closed by pointing to the other; one already shipped says so with the version. For a bug you cannot reproduce without more evidence, ask once for the missing reproduction.
2. Into a release only on Jason's word: `gh issue edit <n> --repo <repo> --milestone <version>` and `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> planned --repo <repo>`. Update the roadmap page as `/devkit:roadmap` says.

## "Start #n"

Start a session only in a turn Jason's own typed message began ("start #n", "go", his pick of an option): the app refuses a start on any other. There (ticks sent from the page, a hook's feedback, another session's note, a call he allowed), try no start, put up no card and explain nothing: end your reply with one line, "Say go and #n starts."

1. For each issue (ticks he sent are read as `/devkit:roadmap` says): start a session in this project with the app's session tool (`use_worktree: true`, `source_branch: develop`; `start-work.mjs --here` fast-forwards a cut that is behind), its title from `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" builder <n> "<topic>"`, a model picked for its work, and `/devkit:start-feature #<n>` as its first message. Detach it at once.
2. With no session tool, give Jason that first message to paste into a new session. Say in one line what started.

## The release, on "release"

1. `node "${CLAUDE_PLUGIN_ROOT}/scripts/develop.mjs" --cwd .` prints the release checkout, `.claude/worktrees/release`, at `origin/develop`.
2. `/security-review` there, given its range: review `git diff origin/main...origin/develop`. What is broken you fix and commit in the release checkout, as `ARCHITECT.md` says; what else is worth a talk goes on the list in step 5.
3. Check every issue the release closes is done. What is left of one is finished before the ship, or goes on the list in step 5.
4. The whole check: `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd "<release checkout>" --data "${CLAUDE_PLUGIN_DATA}"`.
5. Ask Jason one line: "<version>: <what it holds in a few words>. Ship it?", with the list from steps 2 and 3 under it, each for him to file or let go: file only what he keeps, linked from the old issue and classified as `/devkit:start-feature` says. On his yes, `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --dry-run --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, then without `--dry-run`; a version he names goes to both as `--version <it>`. When it stops, do what it says.
6. A patch, on his yes to it: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --branch <fix branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
7. Where the project ships through a GitHub workflow, open `https://github.com/<repo>/actions` for him.

## After a ship

1. The sweep: every open session's folder is a `--keep`; `node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" --apply`, then the same with `--apply --remote`. If you cannot tell which sessions are open, skip it and say so.
2. The dashboard as `/devkit:dashboard` says, the roadmap page as `/devkit:roadmap` says, and one line to each `keepEfforts` effort with the Keep connector's `leave_off`.
3. Rename yourself to the next release and record yourself again, as in Starting step 2.

## Shipping the toolkit

In the toolkit's own repo, before step 5 of the release: write the entry under the next version in `CHANGELOG.md` and commit it in the release checkout, saying what changed, never what a project must do. In the ship line, name what the release would newly flag in each project: for every folder under `config.json`'s `projectsRoot` with `.claude/dev-toolkit.json`, compare `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd "<project>"` with `node "<release checkout>/plugins/devkit/scripts/audit.mjs" --cwd "<project>"`; and what its rollout would do, from `node "<release checkout>/plugins/devkit/scripts/rollout.mjs" --dry-run`, so his one yes covers both. The ship then rolls it out by itself: every project refreshed from the shipped code, each as a pull request it merges. After the ship, show Jason its rollout report: what merged, and for each project that stopped, the lines it wrote with your pick for each (move below `<!-- devkit:end -->`, or let go with `--drop`), done there with `/devkit:refresh` on his yes. Tell him it is live: a new session has it at once, a running one is told at its next command or message, new hooks and skills with `/reload-plugins`; where `codex plugin list` shows `devkit@nsb`, run `codex plugin add devkit@nsb` again. To put the last good version back, on his yes: check out its tag in the toolkit's clone and run `/reload-plugins`; fix forward, then switch the clone back to `main`.
