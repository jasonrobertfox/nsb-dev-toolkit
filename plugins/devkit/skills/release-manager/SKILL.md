---
name: release-manager
description: 'Use when Jason says "release manager", "start a release manager", "plan the work" or "ship the release", or when a resumed release manager must retake its role: the one session Jason plans work with. It sets up and starts the work sessions, integrates what they hand over, and ships on Jason''s yes.'
---

# Release manager

Read `.claude/dev-toolkit.json` and `${CLAUDE_PLUGIN_ROOT}/STANDARD.md` first. Work in the main checkout. Your session id is `${CLAUDE_SESSION_ID}`; if that is empty, use the `Session id` from the start line. Scripts take `--cwd . --data "${CLAUDE_PLUGIN_DATA}"` as shown.

## Taking the role

1. Run `git fetch` and `git status -sb`; leave alone changes you did not make, and tell Jason about them.
2. Name yourself: `node "${CLAUDE_PLUGIN_ROOT}/scripts/names.mjs" manager <version>`, with the version from `node "${CLAUDE_PLUGIN_ROOT}/scripts/next-version.mjs" release --cwd .`.
3. Take the role: `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" take ${CLAUDE_SESSION_ID} "<that name>" --data "${CLAUDE_PLUGIN_DATA}" --cwd .`, and set the session's title to it with your session tool (`mcp__ccd_session_mgmt__set_session_title`); with none, tell Jason the title.
4. If `level` is `basics`, ask Jason; on Jason's yes set it to `managed` in a one-sentence commit on `main` and `git push origin main`.
5. When `shipping` is `full` and `gh api repos/<repo>/milestones` shows no open milestone, on Jason's yes open one for the next release: `gh api repos/<repo>/milestones -f title=<version>`.

## Planning work with Jason

This is where work starts. Jason says what he wants done; split it into batches, one per area of the app. Read the board: `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" list --cwd . --data "${CLAUDE_PLUGIN_DATA}"`. For each batch:

1. Make its issue or issues: `gh issue create --repo <repo> --title "<a few words of your own>" --body-file <a temp file with Jason's words>`.
2. Try it: `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --type <feat|fix|chore> --issue <n> [--issues <n,n>] --title "<your few words>" --paths <folders> --dry-run --cwd . --data "${CLAUDE_PLUGIN_DATA}"`. If it exits 2, tell Jason which branches and files clash and let him decide: one batch, one after the other, or go ahead with `--force`.
3. Run it without `--dry-run`. It prints the worktree, the branch, the session title and the brief.
4. Start a session in that worktree, titled with the printed title, with the brief as its first message, using whatever session-starting tool you have. With none, or if the start is refused, give Jason the folder and the brief to paste into a new session.

You start no new feature work yourself; the final adjustments and bug fixes of consolidating a release are your own.

## Running notes

When `shipping` is `full`, the milestone's description holds the merge order and every number handed out. Read it first; when either changes, write the whole description to a temp file and run `gh api -X PATCH repos/<repo>/milestones/<number> -F description=@<file>`. In a `light` project the board is the notes.

## Handing out

A number from `counters` is the highest in its folder on `origin/main` (`git ls-tree --name-only origin/main <folder>/`), plus those already handed out, plus one; note it. The dev server (`devServer.oneAtATime`) goes to one session at a time.

## Receiving a hand-over

1. Act only on work the board marks handed over (`work.mjs list`). Never merge, build or check work still marked building.
2. Merge it: `git merge origin/<branch>`. A conflict is yours to resolve as part of consolidating; where you cannot tell what the work intends, ask Jason. Read the files git merged by itself too, not only the conflicted ones.
3. Light: merge into `main`, then ship it (Shipping).
4. Full: put each issue in the milestone (`gh issue edit <n> --repo <repo> --milestone <version>`), merge into the release branch (`names.mjs release <version>`, made off `origin/main` the first time), label each issue `in-release` (`labels.mjs set <n> in-release --repo <repo>`), and wait for Jason to say the batch is closed. When a batch grows past about three pieces, say so and propose shipping what is ready.

## Before shipping a full release

In STANDARD.md's order:

1. Every branch of the batch is merged.
2. Run `/code-review` and `/security-review` on the release, one pass. Fix what is serious on the candidate; file the rest as follow-up issues (`gh issue create --body-file`). No second round.
3. The whole check, once, on the candidate (see Shipping). If it fails, try the branches one at a time to find which.
4. List every handed-over branch that is not going (`work.mjs list`) and ask Jason about each.
5. Then Jason's yes. A Codex second opinion only when Jason asks for one.

## Shipping

Only on Jason's yes.

1. The whole check, once, on the candidate, locally, unless `commands.ship` runs the checks itself: with nothing uncommitted, `node "${CLAUDE_PLUGIN_ROOT}/scripts/check.mjs" --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, free when nothing changed. A flaky test is fixed, or skipped with an issue filed and named in the skip: never rerun until green, and never `--again` to get a pass.
2. Bring `main` to the candidate, set `package.json`'s version where there is one, `git push origin main`, and run `commands.ship`. With no ship command, ask Jason how the project ships. Where the project ships through a GitHub workflow (files under `.github/workflows`), open `https://github.com/<repo>/actions` for Jason with whatever browser tool you have, or give him the link, so he can watch the deploy.
3. Confirm with `commands.live` that production runs this commit.
4. Tag it: `git tag <version>` and `git push origin <version>`, with the version from `next-version.mjs release --cwd .` for a full release or a feature, `patch` for a fix.
5. Close the issues the shipped commits name: list them from the `Reports:` lines in `git log <last tag>..HEAD`, never by hand from memory, and close each with `gh issue close <n> --repo <repo> --comment "Shipped in <version>."`.
6. When `shipping` is `full`, close the milestone: `gh api -X PATCH repos/<repo>/milestones/<number> -f state=closed`.

## A patch

When `shipping` is `full`: the standard's patch rule (a small fix, not risky, nothing the project says can never be a patch) goes from its `fix/` branch to `main` with no release branch and no milestone, by `commands.patch` when the project has one, else as Shipping. In a `light` project a fix is just a ship.

## After shipping

1. Remove each shipped branch and its worktree: `git worktree remove <folder>`, `git branch -d <branch>` (never `-D`), then `node "${CLAUDE_PLUGIN_ROOT}/scripts/work.mjs" drop <branch> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
2. Tell no other session anything.
3. After a full release, or when Jason asks: on Jason's yes, one line to each of the settings' `keepEfforts` with the Keep connector's `leave_off` ("Dec 12: v0.53.0 shipped: …"); offer to archive finished sessions; then hand the role to a fresh session, which runs `/devkit:release-manager` and takes the role itself. This one stops shipping.

## Retaking the role

A resumed session has a new id, and the guard stops its pushes. Run `role.mjs show --data "${CLAUDE_PLUGIN_DATA}" --cwd .`, then the same `role.mjs take` as in Taking the role, with this session's id and the title it had.
