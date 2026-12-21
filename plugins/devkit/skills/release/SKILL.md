---
name: release
description: 'Use when Jason says "release", "ship it", "ship the release", "ship when you are done" or names a version to ship, in any session: the release or patch run straight through, from the review to the report. His word is the one yes for all of it.'
---

# Release

Jason's "release", "ship it" or the like is his one yes for the whole run: ask nothing on the way. Come to him before the ship only with something broken that he alone can decide. Release work (the changelog, a merge conflict, a fix the review asks for) is committed in the release checkout on `develop` and pushed by the ship: no issue, session or pull request. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"` unless it says otherwise.

## A release

1. `node "${CLAUDE_PLUGIN_ROOT}/scripts/develop.mjs" --cwd .` prints the release checkout, `.claude/worktrees/release`, at `origin/develop`.
2. Only when Jason asks for one: `/security-review` there, given its range `git diff origin/main...origin/develop`. Fix what is broken and commit it; what else is worth a talk goes on the list in step 5.
3. Check every issue the release closes is done. What is left of one is finished before the ship, or goes on the list.
4. `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs"`; a version he names goes as `--version <it>`. When it stops, do what it says.
5. Report in one line: "<version> is shipped: <what it holds in a few words>.", with the list under it, each for him to file or let go.
6. Where the project ships through a GitHub workflow, open `https://github.com/<repo>/actions` for him.

## A patch

`node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --branch <fix branch>`, on his yes, or at its hand-over where he gave the yes ahead.

## After a ship

1. The sweep: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --keep "<each open session's folder>" --apply`, then with `--apply --remote`. If you cannot tell which sessions are open, skip it and say so.
2. The roadmap page as `/devkit:roadmap` says.

## Shipping the toolkit

In the toolkit's own repo, write the entry under the next version in `CHANGELOG.md` and commit it in the release checkout before step 4. The ship rolls it out to every project by itself; show Jason its rollout report after. A running session gets new hooks and skills with `/reload-plugins`; where `codex plugin list` shows `devkit@nsb`, run `codex plugin add devkit@nsb` again.
