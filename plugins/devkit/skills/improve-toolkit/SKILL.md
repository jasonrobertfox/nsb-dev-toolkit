---
name: improve-toolkit
description: 'Use when Jason says "improve the toolkit", "change the toolkit" or "fix the toolkit", from any project, or asks to change a devkit skill, script, hook, template or page: makes the change as a piece of the toolkit''s own repo, in a worktree cut from its develop, and hands it over to the toolkit''s release manager. Also how that release manager ships the toolkit.'
---

# Improve the toolkit

The toolkit is `C:\Software Development\nsb-dev-toolkit`, a managed project under its own rules. Its main checkout is what every session runs, so nothing is ever changed there. This session's folder is often another project: every git command here runs as `git -C "C:/Software Development/nsb-dev-toolkit" …`, and every script with `--cwd` set to the toolkit or to the piece's worktree.

1. Find where the toolkit stands: `git -C "C:/Software Development/nsb-dev-toolkit" fetch` and `git -C "C:/Software Development/nsb-dev-toolkit" status -sb`.
2. Its issue in `jasonrobertfox/nsb-dev-toolkit`, made with Jason's words in `--body-file` where there is none.
3. Design it with Jason by `superpowers:brainstorming`, the doc under the toolkit's `docs/superpowers/specs/`, not committed. Wait for his approval.
4. Set it up as a piece, cut from `origin/develop`, first with `--dry-run`:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --type <feat|fix|chore> --issue <n> --title "<few words>" --paths <folders> --design <doc> --dry-run --cwd "C:/Software Development/nsb-dev-toolkit" --data "${CLAUDE_PLUGIN_DATA}"

   Then without `--dry-run`. From here this session is the piece's work session: run the brief's claim command, and follow `WORK.md` in the printed worktree. A change to a skill has its test first, like a change to a script.
5. Before the hand-over, show Jason what the change would newly flag in each project: for every folder under `C:\Software Development` with `.claude/dev-toolkit.json`, compare `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd "<project>"` with `node "<worktree>/plugins/devkit/scripts/audit.mjs" --cwd "<project>"`.
6. Hand over with `/devkit:hand-over` from the worktree, to the toolkit's release manager.

## Shipping the toolkit

For the toolkit's release manager, after Jason's yes to "Ready to release?", in place of a ship command:

1. In the develop checkout, add an entry under the next version to `CHANGELOG.md`: what changed, never what a project must do (a release asks nothing of projects). Commit it in one sentence and push `develop`.
2. From the toolkit's main checkout: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --cwd "C:/Software Development/nsb-dev-toolkit" --data "${CLAUDE_PLUGIN_DATA}"`. It sets the plugin's version, fast-forwards the main checkout, pushes, tags, publishes the release and closes the issues.
3. Tell Jason it is live: a new session has it at once; a running one finishes on its rules unless he says to refresh (`/devkit:refresh`); hooks and skills reload with `/reload-plugins` or a new session. No project has anything to do.
4. Close the release as `/devkit:release-manager`'s Afterwards says.

## Putting the last good version back

The release manager's too. Every version is a tag. On Jason's yes, check out its tag in the clone (`git -C "C:/Software Development/nsb-dev-toolkit" checkout vX.Y.Z`) and run `/reload-plugins`. Fix forward as a piece, then switch the clone back with `git -C "C:/Software Development/nsb-dev-toolkit" switch main`.
