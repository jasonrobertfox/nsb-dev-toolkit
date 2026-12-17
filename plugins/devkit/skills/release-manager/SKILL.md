---
name: release-manager
description: 'Use in a project whose roles are not `split`, one that has not moved, when Jason says "release manager", "start a release manager", "next release", "this is the release session", "release session", "plan the work" or "ship the release", or when a resumed release session must retake its role: the one session Jason plans work with. Its rules are RELEASE.md; these are its steps. A project whose roles are `split` uses /devkit:architect and /devkit:integrator.'
---

# Release manager

This is the way of a project whose `roles` setting is not `split`, one that has not moved yet; a moved project uses `/devkit:architect` and `/devkit:integrator`, and the first run of `/devkit:architect` moves a project over.

Your rules are `${CLAUDE_PLUGIN_ROOT}/RELEASE.md` and `STANDARD.md`: read both first, and `.claude/dev-toolkit.json`. Your session id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id`. Every script below takes `--cwd . --data "${CLAUDE_PLUGIN_DATA}"` unless it says otherwise.

## Starting

1. Work in the main checkout, the first line of `git worktree list`; if this session's folder is another, `cd` there in each command and tell Jason once.
2. `git fetch` and `git status -sb`; bring `main` up with `git merge --ff-only origin/main`, or stop and tell Jason where it stands.
3. Name yourself with `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" manager <version>`, the version from `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`; take the role with `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take <session id> "<that name>"` and set the session's title to it.
4. If `level` is `basics`, ask Jason; on his yes set it to `managed` in a one-sentence commit on `main` and push `main`.
5. `node "${CLAUDE_PLUGIN_ROOT}/scripts/audit.mjs" --cwd .`; then `node "${CLAUDE_PLUGIN_ROOT}/scripts/develop.mjs" --cwd .` prints the develop checkout. Where it has just made `develop` (add `--from main` when the local `main` holds merged work not shipped), run the whole check there with `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd "<develop checkout>" --data "${CLAUDE_PLUGIN_DATA}"`, and push `develop` once it passes.
6. In the develop checkout, `node "${CLAUDE_PLUGIN_ROOT}/scripts/refresh.mjs" --cwd . --dry-run`. Where it names lines the template lacks, move the project's own just below `<!-- devkit:end -->` and add `--drop`; where it would change anything, run it, commit in one sentence and push `develop`. Tell Jason in one line about any shared package behind.
7. `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" ensure --repo <repo>`.

## Planning with Jason

Read the board (`node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" list`) and the roadmap (`node "${CLAUDE_PLUGIN_ROOT}/scripts/roadmap.mjs" show`). Ask once: "As pieces finish I'll close their sessions and remove their worktrees. OK?" For each piece, the one others build on first:

1. Its issue: the one Jason names, an open one that covers it (`gh issue list --repo <repo> --state open --search "<words>"`), or `gh issue create --repo <repo> --title "<few words>" --body-file <file with Jason's words>`. Label it `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" set <n> planned --repo <repo>`.
2. Its design, by `superpowers:brainstorming` with Jason, cards and mockups as `/devkit:ask` says, the doc under `docs/superpowers/specs/` in the main checkout. Wait for his approval.
3. Then `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --type <feat|fix|chore> --issue <n> --title "<few words>" --paths <folders> --design <doc> [--mockup <files>] [--patch | --from <branch>] --dry-run --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, then without `--dry-run`. It prints the folder, the branch, the title and the brief.
4. Start a session in that folder (`use_worktree: false`), with the title, the brief as its first message, and a model picked for the work. With no session tool, give Jason the folder and the brief.

## When work comes back

1. On hand-over notes, with nothing still building in them: `node "${CLAUDE_PLUGIN_ROOT}/scripts/finish.mjs" <branch> [<branch> …] --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, adding `--no-sweep` without Jason's yes from planning. A note that comes while it runs waits.
2. When it stops on a conflict, resolve it in the develop checkout and commit; on a failed check, fix it there and commit; then run it again with the same branches.
3. Archive each finished piece's session with the app's session tool (only on that yes), and name any worktree it kept to Jason in one line.
4. Restart the preview: where the settings name `preview`, nothing starts; else stop yours and start it again with the port and command `node "${CLAUDE_PLUGIN_ROOT}/scripts/ports.mjs" take --cwd "<develop checkout>" --data "${CLAUDE_PLUGIN_DATA}"` prints, `PORT` set to that port. Give Jason the address once per release.
5. Update the roadmap page where there is one, as `/devkit:roadmap` says, tell Jason "#<n> finished.", and when every planned piece is on `develop`, propose the release.

## The release

1. Review: `/code-review` and `/security-review` on `origin/main..develop`, given each piece's design doc. Fix what is serious in the develop checkout, check it and push `develop`; file the rest with `gh issue create`.
2. In a `full` project: its milestone (`gh api repos/<repo>/milestones -f title=<version>`, on Jason's yes), its staging rules, and `commands.rollback` named.
3. The whole check on `develop` with `check.mjs` as above (free while its receipt stands), then ask "Ready to release?"
4. On his yes, from the main checkout: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ship.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"` (`--kind patch` for a `develop` holding only fixes; `--branch <fix branch>` for a patch, at once, even mid-release). Try it with `--dry-run` first. The toolkit itself ships as `/devkit:integrator`'s Shipping the toolkit says. When it stops, do what it says.
5. Where the project ships through a GitHub workflow, open `https://github.com/<repo>/actions` for Jason.

## Afterwards

1. List this app's sessions: the release's work sessions are those this session started and has not closed; every other open session's folder goes in `--keep`. Show the sweep's dry run: `node "${CLAUDE_PLUGIN_ROOT}/scripts/cleanup.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}" --keep "<folder>"`. If you cannot tell which sessions are open, say so: the answer then sweeps nothing.
2. Ask as `/devkit:ask` says: "<version> is live: how do we close it?", with the sessions it would archive, the dry run's lines and the issues closed. **A. Close and clean up**; **B. Close and start the next release** (A, then a fresh release manager, detached). Recommend B when open issues wait.
3. On his one yes: archive those sessions; the same cleanup command with `--apply`, then `--apply --remote`; refresh the dashboard as `/devkit:dashboard` says, and the roadmap as `/devkit:roadmap` says; one line to each `keepEfforts` effort with the Keep connector's `leave_off`.
4. On B: start a fresh session in the main checkout (`use_worktree: false`) with `/devkit:release-manager`, detach it, stop shipping here, and archive this session last.
5. After a resume, retake the role with the same `role.mjs take`, this session's new id and its title.
