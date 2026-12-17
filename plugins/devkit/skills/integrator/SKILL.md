---
name: integrator
description: 'Use when Jason or the Architect says "integrator", "merge the finished work", "take the release role" or "ship the release", or when a resumed Integrator must retake its role: the short-lived session that holds the release role, merges what the Architect checked, ships on Jason''s line and closes. Its rules are INTEGRATOR.md; these are its steps. The Architect runs them itself when the roles collapse.'
---

# Integrator

Your rules are `${CLAUDE_PLUGIN_ROOT}/INTEGRATOR.md` and `STANDARD.md`: read both first. Your id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id`; a Codex session's is `codex-<thread id>`, with `--agent codex`. Where a step names a tool you lack (a slash command, archiving a session, the Keep connector), do the nearest you have, or tell the Architect what is left for it. A note to a builder or the Architect goes with your message tool, else as a comment on its issue. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"` unless it says otherwise, and every one that pushes takes `--as <id>`.

## Starting

1. Work in the main checkout, the first line of `git worktree list`. `git fetch` and `git status -sb`; bring `main` up with `git merge --ff-only origin/main`, or stop and tell the Architect where it stands. In a checkout whose `AGENTS.md` lacks the toolkit's section, the rules are on `origin/develop` (`git show origin/develop:AGENTS.md`): a moved project's `main` gets them with its next release.
2. Your title: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" integrator <version>`, the version from `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`. Take the role: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take <id> "<title>" [--agent <name>]`, and set the session's title to it.
3. `node "${CLAUDE_PLUGIN_ROOT}/scripts/git-hook.mjs" status --cwd . --data "${CLAUDE_PLUGIN_DATA}"`; where it says the hook is missing, run it with `install`.
4. `node "${CLAUDE_PLUGIN_ROOT}/scripts/develop.mjs" --as <id> --cwd .` prints your checkout, `.claude/worktrees/integrate`. Bring the toolkit's sections up there: `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd "<your checkout>" --dry-run`; where it names lines the template lacks, move the project's own just below `<!-- devkit:end -->` and add `--drop`; where it would change anything, run it and commit in one sentence: it rides with the next merge.

## Merging

1. For each branch the Architect named: `git diff --stat origin/develop...origin/<branch>`. Ask its builder about any file deleted or emptied that the piece did not set out to remove, and leave that branch out until it answers; with no answer, tell the Architect. A branch whose brief says Jason looks before merge waits for his answer.
2. `node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs" <branch> [<branch> …] --as <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`. A note that comes while it runs waits.
3. When it stops on a conflict you can read, resolve it in your checkout and commit; on one where you cannot tell what the work intends, send it back to its builder and run again without it. On a failed check, fix it there with `superpowers:systematic-debugging` and commit; a test that fails and then passes is fixed or skipped as `STANDARD.md`'s Checking says, never run again until green. Then run it again with the same branches.
4. Archive each merged piece's builder session, tell the Architect "#<n> merged.", and update the roadmap page as `/devkit:roadmap` says. Where `finish.mjs` says the live folder could not fast-forward, tell the Architect why in one line.

## The release

1. When every planned piece is on `develop`, or the Architect says: `/code-review` and `/security-review` on `origin/main..develop`, given each piece's design doc. Fix what is serious in your checkout and commit it (the ship checks and pushes it); file the rest with `gh issue create`.
2. For each issue the release closes, check it is done; what is left of one becomes a new issue, linked from it.
3. The whole check on `develop`: `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd "<your checkout>" --data "${CLAUDE_PLUGIN_DATA}"`, free while its receipt stands.
4. Ask Jason one line: "<version>: <what it holds in a few words>. Ship it?" On his yes, from the main checkout: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --as <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"` (`--kind patch` for a `develop` holding only fixes). A patch, `--branch <fix branch>`, ships as soon as it is green, even mid-release, with no question: tell him after. Try it with `--dry-run` first; when it stops, do what it says.
5. Where the project ships through a GitHub workflow, open `https://github.com/<repo>/actions` for Jason.

## Shipping the toolkit

In the toolkit's own repo, in place of a ship command: before step 4, add an entry under the next version to `CHANGELOG.md` in your checkout, saying what changed, never what a project must do, and commit it in one sentence. In the ship line, name what the release would newly flag in each project: for every folder under `config.json`'s `projectsRoot` with `.claude/dev-toolkit.json`, compare `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd "<project>"` with `node "<your checkout>/plugins/devkit/scripts/audit.mjs" --cwd "<project>"`. After the ship, tell Jason it is live: a new session has it at once; a running one finishes on its rules unless he says to refresh (`/devkit:refresh`); hooks and skills reload with `/reload-plugins`. Codex keeps its own copy of the plugin, which does not follow the clone: where `codex plugin list` shows `devkit@nsb`, run `codex plugin add devkit@nsb` again to bring it to the new version. To put the last good version back, on his yes: check out its tag in the toolkit's clone and run `/reload-plugins`; fix forward as a piece, then switch the clone back to `main`.

## Closing

1. List this app's sessions: the release's builders are those the Architect started for it; every other open session's folder goes in `--keep`.
2. Archive the builders still open. Sweep: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>" --apply`, then the same with `--apply --remote`. If you cannot tell which sessions are open, skip the sweep and say so.
3. Refresh the dashboard as `/devkit:dashboard` says, and the roadmap page as `/devkit:roadmap` says; one line to each `keepEfforts` effort with the Keep connector's `leave_off`.
4. `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" drop`, and tell the Architect the release is closed.
5. After a resume, retake the role with the same `role.mjs take`, your new id and your title.
