---
name: improve-toolkit
description: 'Use when Jason says "improve the toolkit", "change the toolkit" or "fix the toolkit", from any project, or asks to change a devkit skill, script, hook, template or the standard: makes the change on a branch in a worktree of the toolkit''s own repo, tests it, shows Jason what it would change in each project, and on his yes hands it over to the toolkit''s release manager, who puts it live. Also how that release manager ships the toolkit.'
---

# Improve the toolkit

The toolkit is `C:\Software Development\nsb-dev-toolkit`, a managed project under its own standard: one release manager session puts every toolkit change live. Its main checkout is what every project's sessions are running, so the change is made in a worktree of it, never in its main checkout. This session's own folder is often another project, so every git command here runs as `git -C "C:/Software Development/nsb-dev-toolkit" …`.

1. Find where the toolkit stands: `git -C "C:/Software Development/nsb-dev-toolkit" fetch` and `git -C "C:/Software Development/nsb-dev-toolkit" status -sb`. Leave alone changes you did not make.
2. If the change has no issue, make one in `jasonrobertfox/nsb-dev-toolkit` with Jason's words in `--body-file`. Name the branch with `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" branch <feat|fix> <n> "<a few words of your own>"`.
3. Make the worktree off the toolkit's base (`origin/develop` once the toolkit has one, else `origin/main`) and do all the work there. Before the first edit, put the branch on the toolkit's board with this session's id (`${CLAUDE_SESSION_ID}`, or the start line's `Session id`):

       git -C "C:/Software Development/nsb-dev-toolkit" worktree add -b <branch> "C:/Software Development/nsb-dev-toolkit/.claude/worktrees/<branch with / as ->" origin/main
       node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" claim <branch> --session <session id> --issues <n> --cwd "C:/Software Development/nsb-dev-toolkit" --data "${CLAUDE_PLUGIN_DATA}"

4. Design it with Jason by `superpowers:brainstorming` and commit the approved design doc in the worktree under `docs/superpowers/specs/`; write the plan with `superpowers:writing-plans` under `docs/superpowers/plans/` and wait for his OK; then build it inline, test-first, with `superpowers:executing-plans` and `superpowers:test-driven-development`, with a test for each script or hook it changes. Commits are one plain sentence ending with its own line `Reports: #<n>`.
5. Run only the tests for what you touched, once; they must be green. The whole `npm test` only if Jason asks: the toolkit's release manager runs the whole check once, at release.
6. See what the change would newly flag in each project. For every folder under `C:\Software Development` that has `.claude/dev-toolkit.json`, run the audit as it is live and as it would be, and compare (it only reads):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd "<project>"
       node "<worktree>/plugins/devkit/scripts/audit.mjs" --cwd "<project>"

7. Show Jason the change, the tests, and what each project would newly be flagged for.
8. On Jason's yes, hand over with `/devkit:hand-over`, run from the toolkit worktree (start each of its commands with `cd "<worktree>"`), to the toolkit's release manager. Its note adds that the toolkit ships by this skill's "Shipping the toolkit" section. This session never merges into or pushes the toolkit's `main`, and never tags: the release manager does.

## Shipping the toolkit

For the toolkit's release manager. The toolkit has no `commands.ship`, so where `/devkit:release-manager` would run the ship command, it ships this way. Every session runs the toolkit's main checkout, so build the release candidate in a worktree, not in the main checkout. Once the toolkit's settings name `develop`, that is the develop checkout (`node "${CLAUDE_PLUGIN_ROOT}/scripts/develop.mjs" --cwd "C:/Software Development/nsb-dev-toolkit"`), where each handed-over branch is merged and checked as `/devkit:release-manager` says; until then, `git -C "C:/Software Development/nsb-dev-toolkit" worktree add -b release/vX.Y.Z "C:/Software Development/nsb-dev-toolkit/.claude/worktrees/release-vX.Y.Z" origin/main`, then merge the handed-over branches and run the whole check there. The main checkout moves only on Jason's yes to ship:

1. In the candidate, raise `plugins/devkit/.claude-plugin/plugin.json`'s version and `.claude/dev-toolkit.json`'s `toolkit` to the one `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" <release|patch> --cwd "C:/Software Development/nsb-dev-toolkit"` gives, without its `v`: a release with a feature is the next minor, a fix alone the next patch.
2. Add an entry to `CHANGELOG.md` under that version: what changed, and whether projects have to do anything (and what, if so). Only when they do, raise `projectsNeed` in `plugins/devkit/config.json` to this version and say so in the entry; otherwise leave it, so no session is told its project is behind.
3. Commit them in one sentence. Fast-forward the main checkout to the candidate with `git -C "C:/Software Development/nsb-dev-toolkit" merge --ff-only release/vX.Y.Z`, or, from the develop checkout, after `git -C "C:/Software Development/nsb-dev-toolkit" push origin develop` and a fetch, with `git -C "C:/Software Development/nsb-dev-toolkit" merge --ff-only origin/develop`, tag it with `git -C "C:/Software Development/nsb-dev-toolkit" tag vX.Y.Z`, and push the toolkit's `main` and the tag together: `git -C "C:/Software Development/nsb-dev-toolkit" push --atomic origin main vX.Y.Z`.
4. Close the issues the release answers, with the version, as `/devkit:release-manager` says.
5. Tell Jason it is live: a new session has it at once, and a session already running is told on his next message to it (a session started before the notice hook existed needs his words or `/reload-plugins`). Each project that is behind gets its own refresh patch from whoever ships for it, as `/devkit:refresh` says.
6. Close the release with the one closing question in `/devkit:release-manager`'s Afterwards, run in the toolkit's main checkout.

## Putting the last good version back

The release manager's too. Every version is a tag. On Jason's yes, check out its tag in the clone (`git -C "C:/Software Development/nsb-dev-toolkit" checkout vX.Y.Z`) and run `/reload-plugins`. Fix forward on a branch as above, then switch the clone back with `git -C "C:/Software Development/nsb-dev-toolkit" switch main`.
