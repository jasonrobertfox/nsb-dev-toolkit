# Settings, names and the role record for any agent: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, inline, test-first. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Piece B of 0.10.0. The settings gain `roles`, `acronym`, `builders` and `liveFolder`; `names.mjs` gains `architect`, `builder` and `integrator`; the role record takes any agent's id and also records the Architect. A project whose settings have none of the new keys behaves exactly as in 0.9.0.

**Architecture:** Three small libraries grow and their two command lines follow. `lib/names.mjs` gains the acronym rule and the three role titles; `lib/settings.mjs` validates and completes the four keys (the default acronym from `lib/names.mjs`); `lib/role.mjs` keeps one file per repo, now holding the release role and the Architect side by side. `names.mjs` and `role.mjs` read the project's settings with `lib/project.mjs`'s `projectSettings`, from the checkout's top.

**Tech stack:** Node 22 ES modules, `node --test`, git through `lib/run.mjs`. No dependency is added.

**Spec:** `docs/superpowers/specs/2026-12-17-architect-builders-integrator-design.md`, sections Settings, Names (contract), The role record, for any agent (contract).

## Global constraints

- The CLI words and field names are the design's: `roles` (`"release-manager"` | `"split"`), `acronym`, `builders`, `liveFolder` (`null` | `{ "path": … }`); `names.mjs architect|builder|integrator`; `role.mjs take|architect|show [--json]|drop`, `--agent`, the role file's `agent` and `architect`.
- Breaks nothing: every existing test stays green unchanged, except the template test in Task 3, which tests what the design changes (see Choices, 1).
- The role file keeps its place, `roles/<owner>__<name>.json`, and its 0.9.0 fields (`sessionId`, `title`, `since`) at the top level, so a guard or start line still on 0.9.0 reads a 0.10.0 file, and a 0.9.0 file reads in 0.10.0.
- No project names, personal paths or quotes in code, tests, docs or commits; no model named.
- Each commit is one plain sentence, then its own line `Reports: #30`, then the co-author line.
- Run only the test files named in each task, from the worktree root. `npm test` once before the hand-over.

## Choices where the design leaves a detail open

1. **The template becomes a `split` project.** The design has `/devkit:adopt` bring a project in as `split` with no level or weight question, and adopt writes the template. So `templates/dev-toolkit.json` gets `"roles": "split"`, an `acronym`, `"builders": 3` and `"liveFolder": null`, and loses `level` and `shipping` (read past in a split project). Its example project becomes a neutral one (`Example Project`, `owner/example-project`, `EP`), since the repo is public. The test "adoption always lands at basics" becomes "adoption lands as split". `new-project.mjs` writes its own settings and is not touched.
2. **In a `split` project `shipping` reads as `"full"`.** "A release always has its milestone" is what `full` means to the scripts today (`ship.mjs` closes the milestone, the audit looks for one). `full`'s demand for `commands.ship` and `commands.rollback` is not made in a split project: they are used where the project has them. `level` reads as `"managed"`; neither key is checked, whatever it holds.
3. **The default acronym:** the project name split on every run of characters that are not letters or digits, the small words (a, an, and, the, of, for, to, in, on, at, by, with, or; any case) left out, the first character of each word left, upper case. A name of only small words keeps them all. `acronym` when given must be text; it is trimmed. Spaces are allowed, nothing else is checked.
4. **Ids keep the field name `sessionId`** in the file, the library and `show --json`, for both the release role and the Architect, though a Codex id is not a session id: everything that reads the role today reads `sessionId`. `agent` defaults to `"claude"`; a name given must be lower-case letters, digits and hyphens, starting with a letter (`claude`, `codex`). The id is any text not starting with `--`; a Codex id is not checked for its `codex-` prefix.
5. **The file:** `{ sessionId, title, since, agent, architect: { sessionId, title, since, agent } }`, the top-level four absent when nobody holds the release role, `architect` absent when none is recorded. `drop` with an Architect recorded rewrites the file with only `architect`; with none, it removes the file as today. Writes go to a temporary file renamed into place.
6. **The library:** `readRole` keeps its meaning (the release role holder or null) and gains `agent`; `readArchitect` is new; `takeRole` keeps the Architect; `recordArchitect` keeps the release role; `dropRole` keeps the Architect. Nothing drops the Architect: recording a new one replaces it.
7. **`role.mjs` wording:** the release role is called "the release manager role" when `roles` is `release-manager` (as today, so its tests and readers see no change) and "the release role" when `split`. `show` prints the release role's line, then the Architect's (`No Architect is recorded for P.` when none). A holder other than Claude shows as `(codex <id>)` where Claude's shows `(session <id>)`. `--json` goes only with `show`, and prints `{ project, repo, roles, release, architect }`, each holder `{ sessionId, title, since, agent }` or `null`. The usage error keeps the words "show, take or drop" that today's test reads, adding "or architect".
8. **`names.mjs` reads settings** only for the three new commands, from the git top of `--cwd` (default `.`, the folder itself outside git) through `projectSettings`, so a checkout whose own file names no develop reads `origin/develop`'s as the other scripts do. `--cwd` is accepted, and ignored, by the four old commands too. The builder title is cut at a word to at most 60 characters, the `<acronym> Builder #<n> · ` part always kept.
9. **`liveFolder.path` is kept as written**, relative or absolute; resolving it against the project is for the script that uses it (piece D). Any other key inside `liveFolder` is read past.

## Changes from the Architect's check

- Choice 4: `--agent` is any non-empty name of letters, digits and hyphens, any case, checked by `isAgentName(name)` exported from `lib/role.mjs` (piece D's `work.mjs job --agent` uses it too).
- Choice 7: one wording, "the release role", in every project; the existing CLI test's "release manager role" lines change to it. `show` prints the Architect's line only when one is recorded, so a project with none prints what 0.9.0 printed (in the new wording).
- New Task 9, built before Task 5: `lib/project.mjs`'s `projectSettings` also takes `origin/develop`'s settings when they say `roles: "split"` and the folder's do not, since a project moves over on `develop` and its `main` lags until the next release.

## Review focus

1. A 0.9.0 settings file (no new keys, `level` basics or managed, `shipping` light or full) reads exactly as before, plus `roles: "release-manager"`, the default acronym, `builders: 3`, `liveFolder: null`. Test in Task 2.
2. A split file with no `level`, or with a `level` or `shipping` that would be refused in a release-manager project, is valid. Test in Task 2.
3. A 0.9.0 role file reads with `agent: "claude"` and no Architect; a 0.10.0 file with only `architect` reads as "nobody holds the release role", in this version and through the 0.9.0 rule (`sessionId` absent). Test in Task 6.
4. `take` then `architect` then `drop`, in every order: neither record is lost but the one asked for. Test in Task 6.

---

### Task 1: The acronym rule

**Files:**
- Modify: `plugins/devkit/scripts/lib/names.mjs`
- Modify: `test/names.test.mjs`

**Interfaces:**
- Produces: `acronymOf(project: string): string`

- [ ] **Step 1: Write the failing test** `acronymOf takes the initials, small words left out, upper case`, cases: `'Example Project'` → `'EP'`; `'The Lord of the Rings'` → `'LR'`; `'nsb-dev-toolkit'` → `'NDT'`; `'Tools for an Office'` → `'TO'`; `'project 2 build'` → `'P2B'`; `'The Of'` → `'TO'` (only small words: all kept); `'élan vital'` → `'ÉV'`.
- [ ] **Step 2: Run** `node --test test/names.test.mjs`. Expected: fails, `acronymOf` is not exported.
- [ ] **Step 3: Implement** with the word split `slug` uses (`/[^\p{L}\p{N}]+/u`), a `SMALL_WORDS` set, and `toUpperCase()`.
- [ ] **Step 4: Run** `node --test test/names.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "A project's acronym is worked out from its name: the initials, small words left out, upper case."

### Task 2: The four settings keys

**Files:**
- Modify: `plugins/devkit/scripts/lib/settings.mjs`
- Modify: `test/settings.test.mjs`

**Interfaces:**
- Consumes: `acronymOf` (Task 1)
- Produces: `Settings` gains `roles: 'release-manager' | 'split'`, `acronym: string`, `builders: number`, `liveFolder: { path: string } | null`.

- [ ] **Step 1: Write the failing tests:**
  - `a file with none of the new keys reads as before, with the new keys' defaults` (review focus 1): `minimal()` reads with `roles === 'release-manager'`, `acronym === acronymOf(minimal().project)`, `builders === 3`, `liveFolder === null`, and `level`, `shipping` as written; the same for a managed full file with ship and rollback.
  - `roles is release-manager or split`: `roles: 'team'` gives exactly one problem naming `roles`.
  - `a split project needs no level and reads as managed, shipping full` (review focus 2): `{ project, repo, roles: 'split', commands: { check } }` is valid and reads `level: 'managed'`, `shipping: 'full'`, `commands.rollback: null`; the same with `level: 'basics'`, `level: 'huge'`, `shipping: 'heavy'`, `shipping: 'light'`.
  - `acronym is text, trimmed; else the project's initials`: `' Devkit '` reads `'Devkit'`; `''`, `'  '`, `3` each give one problem naming `acronym`.
  - `builders is a whole number, 1 or more`: `1` and `5` read as given; `0`, `-1`, `2.5`, `'3'`, `null` each give one problem naming `builders`.
  - `liveFolder is null or a path`: `null` and absent read `null`; `{ path: '../app-live' }` and `{ path: 'C:/live', port: 4000 }` read `{ path }` only; `'../x'`, `{}`, `{ path: '' }`, `[]` each give one problem naming `liveFolder`.
- [ ] **Step 2: Run** `node --test test/settings.test.mjs`. Expected: the new tests fail.
- [ ] **Step 3: Implement** in `validateSettings`: check `roles`; when it is `split`, skip the `level` and `shipping` checks and the `full` commands; check `acronym`, `builders`, `liveFolder`. In `settingsFrom`: fill the four keys; for `split`, `level: 'managed'`, `shipping: 'full'`. Update the `Settings` typedef.
- [ ] **Step 4: Run** `node --test test/settings.test.mjs test/project.test.mjs test/audit.test.mjs test/new-project.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "The settings take roles, acronym, builders and liveFolder, each optional, and a split project needs no level."

### Task 3: The template, a split project

**Files:**
- Modify: `plugins/devkit/templates/dev-toolkit.json`
- Modify: `test/settings.test.mjs`

- [ ] **Step 1: Change the template test** `the template is itself a valid settings file` to assert `roles === 'split'`, `'level' in template === false`, `'shipping' in template === false`, `builders === 3`, `liveFolder === null`, `acronym === acronymOf(template.project)`, and keep its other lines (no `shipRunsCheck`, the branches). Its name becomes "…: adoption lands as split".
- [ ] **Step 2: Run** `node --test test/settings.test.mjs`. Expected: that test fails.
- [ ] **Step 3: Rewrite the template**: `project: "Example Project"`, `repo: "owner/example-project"`, `roles: "split"`, `acronym: "EP"`, `builders: 3`, `liveFolder: null`, the rest as now less `level` and `shipping`, and `keepEfforts: []`.
- [ ] **Step 4: Run** `node --test test/settings.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "The settings template is a split project with its acronym, builders and live folder."

### Task 4: The three role titles

**Files:**
- Modify: `plugins/devkit/scripts/lib/names.mjs`
- Modify: `test/names.test.mjs`

**Interfaces:**
- Produces: `architectTitle(acronym, version)` → `ABC Architect · RC v1.2.0`; `builderTitle(acronym, issue, topic)` → `ABC Builder #12 · topic`, at most 60 characters; `integratorTitle(acronym, version)` → `ABC Integrator · v1.2.0`. The separator is ` · ` (U+00B7).

- [ ] **Step 1: Write the failing tests:** the three exact titles; a long topic cut at a word to ≤ 60 characters, starting `ABC Builder #12 · `; a topic of one 80-letter word cut hard at 60; a topic trimmed.
- [ ] **Step 2: Run** `node --test test/names.test.mjs`. Expected: fails.
- [ ] **Step 3: Implement**, sharing the cut-at-a-word rule with `sessionTitle` through one helper (`sessionTitle`'s results unchanged).
- [ ] **Step 4: Run** `node --test test/names.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "Names gives the Architect's, a builder's and the Integrator's titles."

### Task 5: `names.mjs architect|builder|integrator`

**Files:**
- Modify: `plugins/devkit/scripts/names.mjs`
- Modify: `test/names-cli.test.mjs`

- [ ] **Step 1: Write the failing tests** (a `tempRepo()` with a settings file committed):
  - `the role titles read the acronym from the settings at --cwd`: with `acronym: 'Devkit'`, `architect v0.10.0 --cwd <dir>` prints `Devkit Architect · RC v0.10.0`; `builder 30 "settings, names, role record" --cwd <dir>` prints `Devkit Builder #30 · settings, names, role record`; `integrator v0.10.0 --cwd <dir>` prints `Devkit Integrator · v0.10.0`; run with `cwd` the repo's `.claude` folder and no `--cwd`, the same.
  - `with no acronym the project's initials are used`: project `Example Project` → `EP Architect · RC v1.0.0`.
  - `the old commands take --cwd and ignore it`: `title 143 "Work in hand" --cwd <dir>` prints `#143 Work in hand`.
  - Refusals, plain messages, no stack, nothing on stdout: `architect` (no version), `integrator 1.0` (`vX.Y.Z`), `builder abc topic` (issue number), `builder 3` and `builder 3 "  "` (topic), `architect v1.0.0 --cwd <a folder with no settings>` (`dev-toolkit.json`), `architect v1.0.0 --cwd` (`--cwd`). The usage error names all seven commands; the existing test's regex `branch, title, release or manager` still matches it.
- [ ] **Step 2: Run** `node --test test/names-cli.test.mjs`. Expected: the new tests fail.
- [ ] **Step 3: Implement**: take `--cwd` out of the arguments first; for the three new commands read `projectSettings(top(cwd)).settings.acronym`. The usage line: "the command must be branch, title, release or manager, or architect, builder or integrator".
- [ ] **Step 4: Run** `node --test test/names-cli.test.mjs test/names.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "names.mjs prints the Architect's, a builder's and the Integrator's titles from the project's acronym."

### Task 6: The role record holds the release role and the Architect, for any agent

**Files:**
- Modify: `plugins/devkit/scripts/lib/role.mjs`
- Modify: `test/role.test.mjs`

**Interfaces:**
- Produces: `Role = { sessionId, title, since, agent }`; `readRole(dataDir, repo): Role | null` (release role); `readArchitect(dataDir, repo): Role | null`; `takeRole(dataDir, repo, { sessionId, title, agent? }): Role`; `recordArchitect(dataDir, repo, { sessionId, title, agent? }): Role`; `dropRole(dataDir, repo)`; `roleFile` unchanged.

- [ ] **Step 1: Write the failing tests:**
  - `a take records the agent, claude unless named`: `takeRole(..., { sessionId: 'codex-019a', title: 'T', agent: 'codex' })` reads back `agent: 'codex'`; with no agent, `'claude'`.
  - `a 0.9.0 file reads with agent claude and no Architect` (review focus 3): a file written as `{ sessionId, title, since }` reads with `agent: 'claude'`; `readArchitect` is null.
  - `the Architect is recorded beside the release role, each kept by the other` (review focus 4): `recordArchitect` then `takeRole` then `readArchitect` gives the Architect; `takeRole` then `recordArchitect` keeps the holder; a second `recordArchitect` replaces the first.
  - `drop empties the release role and keeps the Architect` (review focus 3 and 4): after both and `dropRole`, `readRole` is null, `readArchitect` as recorded, and the raw file has no `sessionId` at its top; with no Architect, `dropRole` removes the file.
  - `an Architect alone is nobody holding the release role`: only `recordArchitect`: `readRole` null.
  - `an architect record that cannot be read is none`: `architect: 'x'` and `architect: { title: 'T' }` read `readArchitect` null, `readRole` unaffected.
  - The existing tests stay as they are and pass (`deepEqual(readRole(...), taken)` holds with `agent` in both).
- [ ] **Step 2: Run** `node --test test/role.test.mjs`. Expected: the new tests fail.
- [ ] **Step 3: Implement**: one `readFile` returning the parsed object or `{}`; a `holder(obj)` reading `{ sessionId, title, since, agent }` or null; `writeRecord` writing to `<file>.<pid>.tmp` and renaming, or removing the file when the record is empty.
- [ ] **Step 4: Run** `node --test test/role.test.mjs test/guard.test.mjs test/session-start.test.mjs test/hand-over.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "The role record takes any agent's id and keeps the Architect beside the release role."

### Task 7: `role.mjs take|architect|show [--json]|drop --agent`

**Files:**
- Modify: `plugins/devkit/scripts/role.mjs`
- Modify: `test/role.test.mjs`

- [ ] **Step 1: Write the failing tests** (the `managedProject()` helper, plus a `splitProject()` with `roles: 'split'`):
  - `take and architect record any agent`: `take codex-019a "Devkit Integrator · v0.10.0" --agent codex` in a split project prints `… holds the release role for Portal now, since …`; `show` prints `"Devkit Integrator · v0.10.0" (codex codex-019a) holds the release role for Portal since …` and a line `No Architect is recorded for Portal.`; `architect abc "Devkit Architect · RC v0.10.0"` prints `… is the Architect for Portal now, since …` with "grants no shipping" in it; `show` then prints `"Devkit Architect · RC v0.10.0" (session abc) is the Architect for Portal since …`.
  - `show --json prints both`: `{ project: 'Portal', repo: 'o/n', roles: 'split', release: { sessionId, title, since, agent }, architect: { … } }`, and `release: null` after `drop`, with `architect` kept.
  - `drop keeps the Architect`: stdout names nobody holding the release role and that the Architect stays.
  - Refusals, plain: `architect abc` (`architect needs an id and a title`), `take abc T --agent` and `--agent Codex!` (`--agent`), `take abc T --json` (`--json` goes with show), and the existing table unchanged.
  - The existing CLI test stays as it is and passes (a `release-manager` project says "release manager role").
- [ ] **Step 2: Run** `node --test test/role.test.mjs`. Expected: the new tests fail.
- [ ] **Step 3: Implement**: options `--data`, `--cwd`, `--agent` (value), `--json` (flag); settings through `projectSettings` from the checkout's top; the wording by `roles`.
- [ ] **Step 4: Run** `node --test test/role.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "role.mjs records the Architect, takes any agent's id and shows both, as text or JSON."

### Task 9: A project that moved over on develop reads as split everywhere

**Files:**
- Modify: `plugins/devkit/scripts/lib/project.mjs`
- Modify: `test/project.test.mjs`

**Interfaces:**
- `projectSettings(dir, exec)` returns `origin/develop`'s settings, with `ref: DEVELOP_REF`, when the copy reads cleanly and either (as before) the folder's own name no develop and the copy names `develop`, or (new) the copy says `roles: "split"` and the folder's own do not, or are missing. Otherwise as before.

- [ ] **Step 1: Write the failing tests:** a folder whose own settings name develop but are not split, with `origin/develop`'s split: `ref === DEVELOP_REF`, `settings.roles === 'split'`, the acronym the copy's. Both split: `ref === null`. The folder's own missing and the copy split but naming no develop: the copy. The copy split but broken: the folder's own. A plain folder still never asks git.
- [ ] **Step 2: Run** `node --test test/project.test.mjs`. Expected: the new tests fail.
- [ ] **Step 3: Implement** in `projectSettings`, reading the copy once.
- [ ] **Step 4: Run** `node --test test/project.test.mjs test/settings.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit**: "A project that moved over on develop reads as split from any checkout, main's included."

### Task 8: The whole suite, then the hand-over

- [ ] **Step 1: Run** `npm test` once. Expected: all pass.
- [ ] **Step 2:** `/devkit:hand-over`, the note naming the choices above.
