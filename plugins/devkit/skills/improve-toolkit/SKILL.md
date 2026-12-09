---
name: improve-toolkit
description: 'Use when Jason says "improve the toolkit", "change the toolkit" or "fix the toolkit", from any project, or asks to change a devkit skill, script, hook, template or the standard: makes the change on a branch in a worktree of the toolkit''s own repo, tests it, shows Jason what it would change in each project, and puts it live on his yes.'
---

# Improve the toolkit

The toolkit is `C:\Software Development\nsb-dev-toolkit`, a basics project under its own standard. Its main checkout is what every project's sessions are running, so the change is made in a worktree of it, never in its main checkout.

1. Find where the toolkit stands: `git -C "C:/Software Development/nsb-dev-toolkit" fetch` and `git -C "C:/Software Development/nsb-dev-toolkit" status -sb`. Leave alone changes you did not make.
2. If the change has no issue, make one in `jasonrobertfox/nsb-dev-toolkit` with Jason's words in `--body-file`. Name the branch with `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" branch <feat|fix> <n> "<a few words of your own>"`.
3. Make the worktree off `origin/main` and do all the work there:

       git -C "C:/Software Development/nsb-dev-toolkit" worktree add -b <branch> "C:/Software Development/nsb-dev-toolkit/.claude/worktrees/<branch with / as ->" origin/main

4. Make the change, with a test for it where it is a script or hook. Commits are one plain sentence ending with `Reports: #<n>`.
5. Run `npm test` in the worktree once the change is done; it must be green.
6. See what the change would newly flag in each project. For every folder under `C:\Software Development` that has `.claude/dev-toolkit.json`, run the audit as it is live and as it would be, and compare (it only reads):

       node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd "<project>"
       node "<worktree>/plugins/devkit/scripts/audit.mjs" --cwd "<project>"

7. Show Jason the change, the tests, and what each project would newly be flagged for.
8. On Jason's yes, in the toolkit's main checkout, with every git command run as `git -C "C:/Software Development/nsb-dev-toolkit" …` (this session's own folder is another project):
   - `git -C "C:/Software Development/nsb-dev-toolkit" merge --ff-only <branch>` (if it cannot fast-forward, rebase the branch on `origin/main` in its worktree first).
   - Raise `plugins/devkit/.claude-plugin/plugin.json`'s version to the one `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" <release|patch> --cwd "C:/Software Development/nsb-dev-toolkit"` gives: a feature is the next minor, a fix the next patch. If the toolkit has no tag yet and `plugin.json` already holds that version, this is the first release: do not raise it.
   - Add an entry to `CHANGELOG.md` under that version: what changed, and whether projects have to do anything (and what, if so). Only when they do, raise `projectsNeed` in `plugins/devkit/config.json` to this version and say so in the entry; otherwise leave it, so no session is told its project is behind.
   - Commit them in one sentence, tag it with `git -C "C:/Software Development/nsb-dev-toolkit" tag vX.Y.Z`, and push the toolkit's `main` and the tag together: `git -C "C:/Software Development/nsb-dev-toolkit" push --atomic origin main vX.Y.Z`.
   - Remove the worktree and the branch: `git -C "C:/Software Development/nsb-dev-toolkit" worktree remove "<worktree>"` and `git -C "C:/Software Development/nsb-dev-toolkit" branch -d <branch>`. Close the issue with the version.
9. Tell Jason it is live in each project at its next session start, or at once with `/reload-plugins`.

## Putting the last good version back

Every version is a tag. On Jason's yes, check out its tag in the clone (`git -C "C:/Software Development/nsb-dev-toolkit" checkout vX.Y.Z`) and run `/reload-plugins`. Fix forward on a branch as above, then switch the clone back with `git -C "C:/Software Development/nsb-dev-toolkit" switch main`.
