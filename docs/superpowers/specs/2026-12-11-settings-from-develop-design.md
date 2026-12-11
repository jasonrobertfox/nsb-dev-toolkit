# A project refreshed onto develop is read from develop: design

December 11, 2026 · issue #19 · a small change, so this is the short design · approach A picked by Jason in the session that built it

Nothing here is visual, so there is no mock-up.

## Intent and why

Toolkit 0.7.0 gave managed projects a `develop` branch. Where a project already held unreleased work, the refresh to 0.7.0 went onto `develop` and ships with the next release (the refresh skill's step 6). Until that release moves `main`, the main checkout's `.claude/dev-toolkit.json` still says the older toolkit and names no `branches.develop`, and every script reads the settings from the folder it runs in. So for the weeks before the release the toolkit acts as if the project had no `develop`.

Seen on December 11, 2026 in Japanese Carpentry Learn and Build (`origin/develop` holds the 0.7.0 settings, `origin/main` the 0.6.0 ones) by its release manager:

- `start-work` would cut new work from `origin/main`, without the pieces already on `develop`, and its brief said to rebase on `origin/main`.
- Its overlap check listed `develop` itself as other work in flight and refused without `--force`.
- `--from develop` was refused, so the only way through was `--from <the last merged piece's branch> --force`.
- The session-start line kept saying the project was on toolkit 0.6.0 and behind, and named the old `release/v0.57.0` as the open release.
- `audit` and `refresh --dry-run`, run in the main checkout, would report the project behind again.

Found while designing, and not in the report: the guard has the same gap. From the main checkout, or from a worktree cut from `main`, a work session's `git push origin develop` is not stopped, because neither copy of the settings names `develop`.

## Goals

1. Where `origin/develop` exists and its settings file names `branches.develop`, the toolkit treats the project as having `develop`, however the checkout a script runs in stands.
2. In such a project, from the main checkout: `start-work` cuts from `origin/develop` with no `--from` and no `--force`; the overlap check and the board do not list `develop`; the session-start line, `audit` and `refresh --dry-run` do not call the project behind; the guard stops a work session's push of `develop`.
3. One place works out where a project's settings come from.

## Not goals

- Changing the refresh skill's steps, or where a refresh lands.
- `check.mjs`: it runs the check command of the code it is checking, so it keeps reading the folder's own file.
- The scripts that read only the repo's name (`work.mjs`, `role.mjs`, `release-notes.mjs`), `standing.mjs`, `dashboard.mjs` and `develop.mjs` (which already takes `develop` as the name when none is set).
- Any fetch: the rule reads local refs only, as the session-start line and the overlap check do today.

## What would make it a failure

- A project not in this state behaving differently from today.
- A local `develop` being read: only `origin/develop` counts, since a local one may hold a merge whose check has not passed.
- The session-start line or the guard failing, or printing an error, in a folder where git cannot answer.
- A script writing to the main checkout because the project "is behind" when `develop` already holds the refresh.

## Approaches

- **A. Only when the folder's own file names no `develop` (picked by Jason).** Then, if `origin/develop` holds a settings file that reads cleanly and names `develop`, that copy and its `CLAUDE.md` are the project's; otherwise the folder's own, as today. Closes the gap and changes nothing elsewhere. A later change made on `develop` first is not seen from `main` until the release; the refresh skill sends every later refresh to `main` first as a patch, so the toolkit's own steps do not make that case.
- **B. Always from `origin/develop` once it names `develop`.** One source for the whole project. But an edit to the settings in a checkout would count only once pushed to `develop`, a refresh patch shipped to `main` would read as behind until `main` is merged back, and the guard would run one more git read on every command in every project with `develop`.
- **C. Change the refresh, so naming `develop` reaches `main` at once as its own patch.** No script changes. But `main` would move without a release, which `develop` was made to stop, and a light project whose local `main` holds the candidate could not do it without shipping the candidate.

## The design

One new module, `plugins/devkit/scripts/lib/project.mjs`:

- `projectSettings(dir, exec)` returns `{ settings, ref }`. It reads the folder's own file. When that names a develop branch, it is the answer and `ref` is null. When it names none, or the file is missing, it reads `.claude/dev-toolkit.json` from `refs/remotes/origin/develop` with `git show`; if that reads cleanly through `settingsFrom` and its `branches.develop` is `develop`, that copy is the answer and `ref` is `refs/remotes/origin/develop`. Anything else (no such ref, no file there, a file with problems, a file naming no develop, git failing) gives the folder's own, or throws the folder's own `SettingsError`. A folder's own file that is invalid always throws: it is a problem to fix, not to read around.
- `projectFile(dir, ref, file, exec)` gives a file's text from the folder when `ref` is null, else from that ref; null when it is not there. The `CLAUDE.md` section is compared from the same place as the settings, since a section filled for a project with `develop` differs from the one on `main`.

The name tried is `develop`, the only name the refresh ever sets.

Who uses it:

| Place | Today | With this |
| --- | --- | --- |
| `start-work.mjs` (`planWork`, `startWork`) | `readSettings(root)` | `projectSettings(root).settings` |
| `overlap.mjs` `branchNames`, used by the overlap check and the board | `readSettings(top)` | `projectSettings(top).settings` |
| `cleanup.mjs` `lookAround` | `readSettings(root)` | `projectSettings(root).settings` |
| `hooks/session-start.mjs` | `readSettings(project)`, `CLAUDE.md` from the folder | `projectSettings(project)`, `CLAUDE.md` from the same place |
| `audit.mjs` | `readSettings(projectDir)`, `CLAUDE.md` from the folder | the same two, from the same place; the `settings` finding says when `origin/develop`'s copy is the one in use |
| `refresh.mjs` | `readSettings(projectDir)`, `CLAUDE.md` from the folder | when the settings came from `origin/develop`, it works out what is behind from there, so it writes nothing to a checkout that only lags `develop`; its "nothing behind" line then adds that `origin/develop` holds the refresh and `main` gets it with the release |
| `hooks/guard.mjs` `placeAt` | the folder's own and the main checkout's | in a managed project where neither names `develop`, `origin/develop`'s copy too: its branches join the names a push is stopped for |

`lib/section.mjs`'s `behind` gains an optional `claudeMd` text, so a caller can pass the copy it read from the ref; without it, it reads the folder's file as today.

The guard reads `origin/develop`'s copy only in a managed project where no copy on disk names `develop`, so a basics project and a project already on `develop` everywhere pay nothing.

## Tests

A temp repo in this state (its `main` on old settings, an `origin/develop` ref whose settings name `develop` and whose `CLAUDE.md` section is filled for it) for each place changed: `project.test.mjs` for the rule itself and its fall-backs, and one or more tests in `start-work`, `overlap`, `work` (the board), `cleanup`, `session-start`, `audit`, `refresh`, `guard` and `section`. Each existing test stays green, which shows a project not in this state is unchanged.

## What is left to the builder

- The exact wording of the audit's and the refresh's added words.
- Whether `projectFile` is its own export or folded into what `projectSettings` returns.
- The README's line for the new module.

The changelog entry and the version are the release manager's, at the ship. Projects have nothing to do for this change, so `projectsNeed` stays.
