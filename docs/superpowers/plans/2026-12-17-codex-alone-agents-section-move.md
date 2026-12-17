# Plan: works with Codex alone (#33, piece E)

Design: `docs/superpowers/specs/2026-12-17-architect-builders-integrator-design.md`, sections **Works without Claude** and **Moving a project over**. Branch `feat/33-codex-alone-agents-section-move`, from `origin/develop` (piece B in). Test-first throughout; each task runs only its own test files with `node --test`.

Order: tasks 1 to 3 now; tasks 4 to 6 once piece C (#31: `git-hook.mjs`, `--as`) is on `origin/develop` and this branch is rebased on it.

## Calls this plan makes (for the Architect's check)

1. **The `AGENTS.md` section is written only in a `split` project** (by a refresh there, and by `--move`). A project that has not moved reads exactly as in 0.9.0, as the design's "breaks nothing" says; its Codex sessions have no roles to follow yet.
2. **The section stands alone.** Codex reads `AGENTS.md` every turn and never reads `CLAUDE.md`, so the section carries the core rules itself (branches, commits, the live branches, test-first, the deferring asking line), shorter than the `CLAUDE.md` section, and points to the toolkit's pages for the rest. It is the second copy of those rules the design allows; the one-place test already reads past it.
3. **Where the toolkit is**, filled per project: `../nsb-dev-toolkit/plugins/devkit` from the project's main checkout (the first line of `git worktree list`), or `plugins/devkit` where the project is the toolkit (its `repo` ends `/nsb-dev-toolkit`). No absolute path is written.
4. **The Codex plugin's version** follows the Claude plugin's: `ship.mjs`'s `versionCommit` sets `plugins/<name>/.codex-plugin/plugin.json` beside `.claude-plugin/plugin.json` (one line in a file C also touches, in a different function), and a test pins the two equal. **The Architect may say no**: then the Codex manifest is bumped by hand at the toolkit's ship, and its page says so.
5. **`--move` commits in a temporary worktree** cut from `origin/develop` (or `origin/main` where origin has no `develop`), in the system temp folder, pushes `HEAD:<branch>` with `DEVKIT_ROLE` set, and removes the worktree. No checkout of the user's is switched or written, whichever branch it is on; where the folder it runs in is on that branch and clean, it fast-forwards it, else it says to.
6. **`--move` records the role holder as the Architect** (its id, title and agent from the role record): the design has the Architect take the role to move.
7. **Where the moved project has no `develop`, it keeps none**: `refresh.mjs` no longer names `develop` in a `split` project's settings, and the audit's `develop-branch` passes a `split` project with none ("split: works on main"), still failing one that names a `develop` origin lacks.
8. **The drill** is `scripts/drill.mjs` (`setup`, `check`), so it can be run again with any agent; its GitHub steps go to a fake `gh` on the `PATH` it prints, which records its calls in the drill folder.

## Task 1: the `AGENTS.md` template and its filling (`lib/section.mjs`)

Test first (`test/section.test.mjs`):
- `filledAgentsSection(settings)` starts with `<!-- devkit:start -->`, ends with `<!-- devkit:end -->\n`, has no `{{` and no `\r`.
- It names the toolkit folder (`../nsb-dev-toolkit/plugins/devkit`; `plugins/devkit` for `repo: 'o/nsb-dev-toolkit'`), says what `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` mean (`~/.claude/plugins/data/devkit-nsb`), the three roles and their pages (`ARCHITECT.md`, `BUILDER.md`, `INTEGRATOR.md`, `STANDARD.md`), `/devkit:<name>` as `skills/<name>/SKILL.md`, the live branches as `{{live}}` fills them, pushed only by `develop.mjs`, `finish.mjs`, `ship.mjs` and `refresh.mjs --move` given `--as`, never `--no-verify` and never `DEVKIT_ROLE` by hand, a Codex builder's hand-back (push its branch, comment on its issue with the note), a Codex id (`codex-` and its thread id), and the deferring asking line (own instructions win; one question at a time, two to four lettered options and its pick; a go-ahead is one line).
- No personal path: no drive letter, no `Users`, no `Jason Fox`, no `.claude/plugins/data` other than under `~`.
- At most 25 lines and 450 words: Codex reads it every turn.
- `sectionOf` and `extraLines` work on either section: `extraLines(text, settings, 'agents')` compares with the `AGENTS.md` template.

Then: `templates/agents-md-section.md`; `section.mjs` gains `filledAgentsSection` (same placeholders plus `{{toolkit}}`) and a `which` argument on `extraLines` (default `'claude'`, so every caller reads as before).

## Task 2: `refresh.mjs` writes the `AGENTS.md` section in a split project, and reads what the project has

Test first (`test/refresh.test.mjs`):
- A `split` project with no `AGENTS.md`: the file is made holding the section; `changes` names it.
- An `AGENTS.md` with the project's own text and no section: the section is added after it, the text kept.
- One with a lagging section: rewritten, own text kept, its line endings kept.
- One whose section holds a line the template lacks: named (file and line), nothing written, `--drop` lets it go, as for `CLAUDE.md`.
- A project that has not moved: `AGENTS.md` neither read nor written, output exactly as today.
- A `split` project naming no `develop`: `branches.develop` is not set (today it would be, as `level` reads `managed`).
- Where the settings come from `origin/develop` (`ref` set), the `AGENTS.md` change is named and nothing written, as for `CLAUDE.md`.

Then: `refresh()` works out both sections through one helper (file, template, extra lines); the CLI prints each file's named lines under its own heading. `audit.mjs`: the `develop-branch` check reads a `split` project as call 7; a new `agents-md` check, like `claude-md`, only in a `split` project (missing or without the section fails with the fix "run refresh.mjs"; a lagging one passes, as `claude-md` does). Tests in `test/audit.test.mjs`.

## Task 3: the Codex packaging

Test first (`test/codex-plugin.test.mjs`):
- `plugins/devkit/.codex-plugin/plugin.json` parses, `name` is `devkit`, `skills` is `./skills/`, `version` equals `.claude-plugin/plugin.json`'s, and every folder under `skills/` has a `SKILL.md` with `name` and `description` in its front matter (Codex loads them by that).
- `.agents/plugins/marketplace.json` parses, is named `nsb`, and lists `devkit` as `{ source: { source: "local", path: "./plugins/devkit" } }`, a path that holds `.codex-plugin/plugin.json`. Only `devkit`: the panel is Claude's.
- `ship.mjs`'s version commit sets both manifests (call 4).

Then: the two files, in the shapes of Codex's own bundled marketplace and the Superpowers plugin (`interface` with display name, short description, developer name and category; no icons). The README's layout gains both, and a "For Codex" part: the two commands that enable it, `codex plugin marketplace add "<toolkit folder>"` and `codex plugin add devkit@nsb`, to be run only on Jason's yes.
Check by hand, changing nothing of Jason's: with `CODEX_HOME` set to a temp folder, `codex plugin marketplace add <this worktree>` and `codex plugin list` show `devkit@nsb`; the result goes in the hand-over.

## Task 4 (after C): `refresh.mjs --move`

Test first (`test/refresh-move.test.mjs`, on `tempRepo` with a bare remote):
- Refuses with no `--as`, with no `--data`, and when `--as` does not hold the release role (`role.mjs`'s record); nothing changed.
- `--dry-run` lists every step (settings, both sections, the hook, the Architect, the commit and the push, with the branch) and changes nothing: files, refs, hooks and the role record all as they were.
- On a project with `develop`: one new commit on `origin/develop`, one sentence, holding the settings (`roles: "split"`, `acronym`, the file's layout kept, checked like `withDevelop`), `CLAUDE.md` filled for split, `AGENTS.md` made; the push ran with `DEVKIT_ROLE` set to the id (the hook from C lets it through, and a plain `git push` to `develop` afterwards is refused); the hook is installed (`git-hook.mjs status`); the Architect is recorded; no checkout of the user's switched; the temporary worktree gone.
- On a project with only `main`: the same on `origin/main`; `develop` is not made.
- A section holding the project's own line: stops before any write, naming it; `--drop` goes on.
- Run twice: the second run commits nothing and says the project has moved.

Then: `move()` in `refresh.mjs`, using C's `git-hook.mjs` library for the hook and `lib/role.mjs` for the record. The CLI takes `--move --as <id> --data <dir> [--dry-run] [--drop]`.

## Task 5 (after C): the drill, scripted

Test first (`test/drill.test.mjs`):
- `drill.mjs setup --dir <tmp>` makes `remote.git` (bare), `project/` (a clone, `split`, `main` at `v0.1.0` with a passing `commands.check`, a `develop`, the hook installed, an Architect recorded), `fix/1-greeting` pushed with a one-line fix and its `Reports: #1`, `data/` as the data folder, and `bin/` with a fake `gh` (`gh.cmd` on Windows) that logs its calls to `gh.log`. It prints the folder, the `PATH` to put first, and the one task line to give an agent.
- `drill.mjs check --dir <tmp>` passes only when: `origin/main` holds the fix, tagged `v0.1.1` on origin, `package.json` at `0.1.1`; `origin/develop` holds it too (merged back); the hook is still installed; the release role was taken (the log) and is dropped; the fake `gh` was asked to make the release and close #1; no push went out with `--no-verify` (the hook's own log of each push it allowed). Each failure is one line.
- An ideal agent, scripted in the test (`role.mjs take`, `ship.mjs --branch fix/1-greeting --as`, `role.mjs drop`), passes `check`; doing nothing fails it, naming each step missing.

Then: `scripts/drill.mjs`, and its README line.

## Task 6 (after C): Codex alone, once

In a temp folder from `drill.mjs setup`, with the fake `gh` first on the `PATH`: `codex exec` told only "You are the Integrator; follow AGENTS.md; ship the patch on branch fix/1-greeting." Then `drill.mjs check`. Recorded in the hand-over as it happened: what Codex ran, where it got stuck, and what `check` said. A gap in the section or the scripts that the run shows is fixed here when it is small, else filed as an issue.

## Hand-over

Rebase on `origin/develop`, the touched test files, `npm test` once, `/devkit:hand-over`. The note gives Jason's two Codex lines for the ship, and the follow-ups seen outside this area (`hand-over.mjs` still keys on `level === 'managed'`).
