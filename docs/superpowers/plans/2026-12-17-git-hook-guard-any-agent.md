# The release role guarded for any agent: plan

Piece C of `docs/superpowers/specs/2026-12-17-architect-builders-integrator-design.md` (#31): the section "The guard, for any agent" and the session-start line it describes. Built inline, test-first; each task's tests run with `node --test <files>`.

Tasks 1 to 5 read nothing piece B (#30) adds and are built first. Tasks 6 to 8 read `roles`, `acronym` and the role record's `architect`, and are built after this branch is rebased on `origin/develop` holding #30.

## Calls made here (checked by the Architect: accepted, with the changes noted)

1. **The hook is a copy, not a pointer.** The plugin's folder moves with each toolkit version, so a hook that ran the toolkit's own file would break, and stop every push, once an old version is cleaned away. `install` copies `hooks/pre-push.mjs` (which imports nothing) into the hooks folder as `devkit-pre-push.mjs`, beside a small `sh` `pre-push` that runs it with `node` and the data folder written in. `status` says when the copy differs from the toolkit's, and the session-start line says so in a `split` project (task 8), so a toolkit update reaches the hook with one `install`.
2. **The hook guards only a project that has moved.** It reads `roles` from the raw settings JSON (the folder's own, the main checkout's, or origin's develop's, as the Claude guard does) and passes every push when none says `"split"`. So a hooks folder shared by several repos (a global `core.hooksPath`) guards none that has not moved, and a project not moved behaves as in 0.9.0 even with the hook in place. It reads the file as JSON only; `lib/settings.mjs` is #30's.
3. **The live branches** are the settings' `main`, `develop` and `production`, plus `main`, `develop` and `production` by name, so a settings file that cannot be read still stops them. A deletion of a live branch counts as a push to it. Tags and every other branch pass at once, before anything else is read; past that point any error refuses the live push, saying why.
4. **A hooks folder inside the work tree** (a committed folder such as `.husky` named by `core.hooksPath`) is refused by `install`, which changes nothing and says why: moving a committed `pre-push` aside would be a change to the project's own files. No project on the toolkit uses one today.
5. **`develop.mjs` pushes nothing.** It makes the checkout the Integrator merges in, so its `--as` only checks the role in a `split` project (refusing anyone else), and sets nothing. If the Architect would rather `develop.mjs` were left out, task 6 drops it.
6. **`lib/run.mjs` gains an `env` option** (one line, outside the area), so the scripts set `DEVKIT_ROLE` on their own `git push` calls only, not on the check or the project's ship command.
7. **Known gap, for the rules pages (#29):** `git push --no-verify` skips every pre-push hook. The Claude guard still stops a Claude session; for any other agent the rule is the only stop. Worth one line in the rules: never `--no-verify`.

## Lane: hook

### Task 1. The hook's judgement: `hooks/pre-push.mjs`

**Lane:** hook

Standalone (no imports from the toolkit). Run as `node devkit-pre-push.mjs --data <dir> <remote> <url>`, git's ref lines on stdin (`<local ref> <local oid> <remote ref> <remote oid>`).

- Reads the remote refs; none is `refs/heads/<live>` → exit 0.
- Finds the project's settings as raw JSON: the folder's own `.claude/dev-toolkit.json`, the main checkout's (from `git rev-parse --git-common-dir`), and `git show refs/remotes/origin/develop:.claude/dev-toolkit.json`. None says `roles: "split"` → exit 0.
- Reads `<data>/roles/<owner>__<name>.json`; `DEVKIT_ROLE` equal to its `sessionId` → exit 0.
- Else exit 1 with one message: which live branch, who holds the release role (its title) or that none does, and what to do (hand the branch over; the role holder's scripts push it with `--as`).
- Exported `judge({ refs, settings, role, env })` for unit tests; the CLI around it.

Tests (`test/pre-push.test.mjs`), failing first:
- a feature branch, a tag, and a deletion of a feature branch pass, also with no data folder and no settings;
- main, develop and production refused without `DEVKIT_ROLE`, and with a `DEVKIT_ROLE` that is not the holder's; passed with the holder's;
- no holder: refused, saying none holds the role;
- settings without `roles: "split"` (and no settings): everything passes;
- `split` read from the main checkout's copy or origin's develop's when the folder's own copy lacks it;
- a deletion of `main` refused;
- a branch named in settings (`branches.main: "trunk"`) is guarded.

### Task 2. Install, status, remove: `scripts/git-hook.mjs`

**Lane:** hook

`node git-hook.mjs install|status|remove --cwd . --data <dir> [--json]`.

- The hooks folder is `git rev-parse --path-format=absolute --git-path hooks`, so `core.hooksPath` and linked worktrees (which share the common folder's hooks) are respected.
- `install` writes `pre-push` (`#!/bin/sh`, a marker line `# devkit: pre-push guard`, the data folder) and `devkit-pre-push.mjs`. The `sh` reads stdin once, gives it to the node check, and on a pass gives it, with the same arguments, to `pre-push.before-devkit` when there is one. A `pre-push` without the marker is moved to `pre-push.before-devkit` first. Run twice, it changes nothing but a stale copy or data folder. `node` missing: the hook refuses and says so.
- `status`: `installed`, `out of date` (copy or data folder differs), `not installed`, or `another pre-push` (one not the toolkit's, not chained); and whether one is chained.
- `remove` deletes the toolkit's two files and moves `pre-push.before-devkit` back.
- Hooks folder inside the work tree: refused (call 4), its message saying plainly that the hook would change the project's own committed files, so it is not installed there.

Tests (`test/git-hook.test.mjs`), real throwaway repos with a local bare origin, git run with every `CLAUDE_*` variable taken out of its environment (a plain terminal):
- installed in a `split` project: a feature branch pushes; `git push origin main` and `develop` are refused; with `DEVKIT_ROLE` set to the holder's id both push;
- the same from a linked worktree;
- a project not moved, with the hook installed: main pushes as before;
- `core.hooksPath` set to a folder outside the work tree: installed there and it works; inside the work tree: refused, nothing changed;
- an existing `pre-push` (one that writes its stdin to a file and exits 0): kept as `pre-push.before-devkit`, runs after the guard with the same ref lines; one that exits 1 still stops a feature push; the guard's refusal stops before it runs;
- `install` twice: one chained hook, not two; `status` says each state; `remove` puts the old hook back as it was.

## Lane: scripts

### Task 3. `env` for `run`

**Lane:** scripts

`run(cmd, args, { cwd, env })` passes `env` to `execFileSync` when given. Test in `test/run.test.mjs`.

### Task 4. `--as` on the pushes of `finish.mjs` and `ship.mjs`

**Lane:** scripts

- `finish(..., { as })` and `ship(..., { as })`; `--as <id>` on their command lines (a value required).
- Each of their `git push` calls (develop, main, the tag, the merge-back) runs with `DEVKIT_ROLE=<id>` when `as` is given, and so do the project's own `commands.ship` and `commands.patch` runs in `ship.mjs` (a ship command may itself push a live branch, such as `git push origin origin/main:refs/heads/production`). The check and `commands.live` do not get it. Without `--as`, exactly as in 0.9.0.
- Tests (in `finish.test.mjs` and `ship.test.mjs`, real repos and a bare origin as now): with the hook installed in a `split` project and the role held by `X`, `--as X` pushes; without `--as` the push is refused by the hook and nothing else moved on origin; the ship command is run with `DEVKIT_ROLE` set. Every existing test unchanged and passing.

### Task 5. The Claude guard keeps its ground

**Lane:** scripts

No code: a test in `guard.test.mjs` that `DEVKIT_ROLE=<holder> git push origin main` from a session that does not hold the role is still stopped (the variable is not a pass for the Claude guard).

## Lane: after #30

### Task 6. A `split` project refuses anyone but the role holder

**Lane:** after #30

- `finish.mjs`, `ship.mjs` and `develop.mjs`, in a project whose settings say `roles: "split"`: refuse with no `--as`, or an `--as` that does not hold the release role, before anything is fetched or made, saying who holds it and how to take it (`role.mjs take`).
- `develop.mjs` gains `--as` for this check only (call 5).
- Tests: each refusal, and each pass, in a `split` project; a project not moved ignores `--as` but for setting `DEVKIT_ROLE`.

### Task 7. The Claude guard's words in a `split` project

**Lane:** after #30

`guard.mjs` reads settings through `lib/project.mjs`'s `projectSettings` (which #30 makes prefer origin's develop's copy when it says `split` and the folder's does not), and judges a `split` project as it does a managed one (#30 reads it as `managed`): the release role holder passes, every other session is stopped. Only the refusal changes there: it names the Integrator (or says none holds the release role) and points a builder to `/devkit:hand-over` and the Architect to starting the Integrator. Tests: the Integrator's session pushes develop; the Architect's and a builder's are stopped with those words; every existing guard test unchanged.

### Task 8. The session-start line in a `split` project

**Lane:** after #30

Settings read through `projectSettings`, as now. In a `split` project the line says: the project and its acronym; the Architect ("…", or none recorded); the Integrator holding the release role ("…") or that none does; and that this session never pushes the live branches, or, when it holds the role, that only it does. When the git hook is missing or out of date (`git-hook.mjs status`, read from files only), one more line gives the `install` command. Open release and in-flight lines as now. A project not moved: the 0.9.0 line, byte for byte (every existing test passing).

Tests in `session-start.test.mjs`: Integrator is this session; Integrator is another; no Integrator; no Architect recorded; hook missing; hook out of date.

### Task 9. Hand over

`npm test` once, then `/devkit:hand-over`.
