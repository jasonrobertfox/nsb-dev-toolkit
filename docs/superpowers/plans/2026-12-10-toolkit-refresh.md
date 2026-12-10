# Toolkit Refresh Implementation Plan

> **For agentic workers:** build this inline with superpowers:executing-plans, task by task, test-first with superpowers:test-driven-development (the toolkit's choice; subagent-driven-development is not used). No review per task and no final whole-branch review: the review is at release. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running session learns of a toolkit update on Jason's next message and follows the new rules; Jason's words "refresh yourself" do the same; a project that is behind is brought up as its own patch by the session that ships for it.

**Architecture:** One shared module says what the toolkit's `CLAUDE.md` section is and what "behind" means; the audit, `new-project.mjs`, the session-start line and a new `scripts/refresh.mjs` all use it. The session-start hook records the toolkit version each session starts on; a new `UserPromptSubmit` hook compares it with the version now and prints a one-time note. A new `/devkit:refresh` skill says what a session does when told.

**Tech Stack:** Node 24 ES modules with no dependencies, `node --test`, Claude Code plugin hooks.

**Spec:** `docs/superpowers/specs/2026-12-10-toolkit-refresh-design.md`. Read it whole before any task. It builds on this branch's first design, `docs/superpowers/specs/2026-12-10-superpowers-in-the-chain-design.md`.

**Issue:** #12. Every commit ends with its own line `Reports: #12`.

## Global Constraints

- "Behind" means one thing everywhere: the project's `CLAUDE.md` section differs from the toolkit's template, filled for the project, or its `toolkit` is older than `config.json`'s `projectsNeed`. A `toolkit` merely older than the plugin's version is not behind.
- Forward only: nothing writes a project down to a toolkit older than its own `toolkit`.
- The notice hook runs on every message: it reads two small files, runs no git and no network, finds the project by walking up from `cwd` to a `.claude/dev-toolkit.json`, never blocks, prints nothing on any error, and has a 5-second timeout.
- Size limits stand: STANDARD.md at most 215 lines (213 today), release-manager under 70 (69 today), improve-toolkit under 60, every new skill under 60, the start line at most seven lines.
- Scripts import only Node's standard library and work from paths with spaces; a session id is used in a file name only when it is letters, digits, `-` and `_`.
- Only the tests for what is touched run, once: each new test fails, then passes.

## Review Focus

1. **A `CLAUDE.md` with Windows line endings**: refresh writes the section with the file's own line endings, so the file never ends up mixed. Pinned in Task 2.
2. **A settings file laid out by hand**: refresh changes only the `toolkit` value, and refuses, writing nothing, if the result would parse to anything else than the same settings with the new `toolkit`. Pinned in Task 2.
3. **A session id with path characters** (`../x`): never becomes a file name; nothing is recorded and the notice stays silent. Pinned in Tasks 3 and 4.
4. **A garbled or unreadable session record**: the notice says nothing and writes a fresh record of the current version. Pinned in Task 4.
5. **A toolkit rollback**: the notice still fires (the restored rules are the ones to follow); refresh writes nothing for a project whose `toolkit` is newer than the plugin's. Pinned in Tasks 2 and 4.

---

### Task 1: One module for the section and for "behind"

**Files:**
- Create: `plugins/devkit/scripts/lib/section.mjs`
- Modify: `plugins/devkit/scripts/audit.mjs` (the `claude-md` and `toolkit-version` checks, `audit()` and `main()` options), `plugins/devkit/scripts/new-project.mjs` (its fill), `README.md` (the lib line)
- Test: `test/section.test.mjs` (new), `test/audit.test.mjs`

**Interfaces:**
- Produces, in `lib/section.mjs`:
  - `SECTION_START = '<!-- devkit:start -->'`, `SECTION_END = '<!-- devkit:end -->'`
  - `filledSection(settings: { project: string, commands: { check: string | null } }): string`: the template filled, with `\n` line endings, ending in one `\n`.
  - `sectionOf(text: string): string | null`: the section from `SECTION_START` through `SECTION_END`, line endings made `\n`, trimmed; null when there is no `SECTION_START`.
  - `olderVersion(a: string, b: string): boolean`: true when `a` is an older `X.Y.Z` (a leading `v` allowed) than `b`; false when either is not such a version.
  - `behind(projectDir: string, settings, projectsNeed: string): { section: boolean, version: boolean }`: `section` when `CLAUDE.md` has a section that differs from `filledSection(settings)`; `version` when `olderVersion(settings.toolkit, projectsNeed)`. A missing `CLAUDE.md` or section is `section: false` (adopt adds it).
- `audit(projectDir, { …, projectsNeed })`: `toolkit-version` now fails only when `settings.toolkit` is older than `projectsNeed`: found `toolkit <v>, older than the <projectsNeed> projects need`, change `bring it up with /devkit:refresh`; passes with `toolkit <v>` otherwise. `main()` reads `projectsNeed` from `config.json` unless `opts.projectsNeed` is given; `toolkitVersion` stays for nothing else and is dropped if unused. The `claude-md` check uses `sectionOf` and `filledSection`, with the same findings as today.

- [ ] **Step 1: Write the failing tests.** `test/section.test.mjs`: `filledSection` puts the project and check in; `sectionOf` finds the section in CRLF text and returns null without one; `olderVersion` for `0.1.9`/`0.2.0` (true), `0.2.0`/`0.2.0`, `0.10.0`/`0.9.0`, `devkit`/`0.1.0` (false); `behind` for a current section (`{ section: false }`), an older one (`true`), no `CLAUDE.md` (`false`), and `toolkit` below, at and above `projectsNeed`. In `test/audit.test.mjs`, `a toolkit version behind the plugin is found` becomes `a toolkit older than projectsNeed is found, and one only older than the newest is not`: `{ projectsNeed: '0.2.0' }` with settings `0.1.0` fails naming both versions and `/devkit:refresh`; with `projectsNeed: '0.1.0'` and `toolkitVersion: '0.9.0'` it passes.
- [ ] **Step 2: Run them to see them fail:** `node --test test/section.test.mjs test/audit.test.mjs`. Expected: section's tests fail (no module); the changed audit test fails.
- [ ] **Step 3: Implement** `lib/section.mjs`, switch the audit's two checks and `new-project.mjs`'s fill to it, add `projectsNeed` to `audit()` and `main()`, and add `lib/section.mjs` to README's layout.
- [ ] **Step 4: Run them to see them pass:** `node --test test/section.test.mjs test/audit.test.mjs test/new-project.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `One module says what the toolkit's CLAUDE.md section is and when a project is behind, and the audit's version check asks only for what projects need.`

### Task 2: refresh.mjs brings a project up

**Files:**
- Create: `plugins/devkit/scripts/refresh.mjs`
- Modify: `README.md` (its line)
- Test: `test/refresh.test.mjs` (new)

**Interfaces:**
- Consumes: Task 1's `filledSection`, `sectionOf`, `olderVersion`, `behind`, `SECTION_START`, `SECTION_END`.
- Produces: `refresh(projectDir: string, { toolkitVersion: string, projectsNeed: string, apply: boolean }): { changes: string[] }`. Throws when the project has no settings file (`… not on the toolkit: /devkit:adopt brings it on`). The command line: `node refresh.mjs --cwd <dir> [--dry-run]`, printing each change (with `would` before it on a dry run) or `nothing behind`, exit 0; a refusal prints its message and exits 1.

Rules: when `settings.toolkit` is newer than `toolkitVersion`, nothing is written and the one change is `the project is on toolkit <a>, newer than this toolkit's <b>: nothing written`. Otherwise, when `behind(…)` has `section`, the section between the markers is replaced by `filledSection(settings)`, in the file's own line endings (`\r\n` when the file has any); when it has `section` or `version`, the settings' `toolkit` value becomes `toolkitVersion` by replacing the first `"toolkit": "<old>"` only, and the result is parsed and checked to be the same settings but for `toolkit`, else nothing is written and it throws. Changes are named `CLAUDE.md's section, from the toolkit's template` and `.claude/dev-toolkit.json's toolkit, <old> to <new>`.

- [ ] **Step 1: Write the failing tests** in `test/refresh.test.mjs` (temp folders with a space, settings written in the hand layout of `templates/dev-toolkit.json`):
  - `a current project has nothing behind, and nothing is written`.
  - `an older section is rewritten from the template, and toolkit set to the plugin's version, keeping the rest of each file`: other text above and below the markers survives; every other line of the settings file is byte-for-byte the same.
  - `a toolkit older than projectsNeed is raised even when the section is current, and a project with no section is behind only by its version`.
  - `a dry run says what would change and writes nothing`.
  - `a CLAUDE.md with Windows line endings keeps them`: no lone `\n` after the write.
  - `forward only: a project on a newer toolkit is never written down`.
  - `a settings file whose rewrite would change more than toolkit is refused, and nothing is written`: a `"toolkit"` key that appears first inside a nested object.
  - `a project with no settings is refused and pointed at adopt`.
  - `the command line runs from a path with a space`: `--dry-run` prints `would`; without it, the files change; exit 0.
- [ ] **Step 2: Run them to see them fail:** `node --test test/refresh.test.mjs`. Expected: FAIL (no script).
- [ ] **Step 3: Implement** `scripts/refresh.mjs` as the rules say; README gets `scripts/refresh.mjs  brings a project's toolkit section and version up`.
- [ ] **Step 4: Run them to see them pass:** `node --test test/refresh.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `refresh.mjs brings a project that is behind up to the toolkit: its CLAUDE.md section and its toolkit version, forward only.`

### Task 3: The session-start hook records the version and names the refresh

**Files:**
- Create: `plugins/devkit/scripts/lib/sessions.mjs`
- Modify: `plugins/devkit/hooks/session-start.mjs`, `README.md` (the lib line)
- Test: `test/session-start.test.mjs`

**Interfaces:**
- Produces, in `lib/sessions.mjs`: `recordFile(dataDir: string, sessionId: string): string | null` (null for an id not made of letters, digits, `-`, `_`); `readRecord(dataDir, sessionId): { toolkit: string } | null`; `writeRecord(dataDir, sessionId, toolkit: string): void`; `startRecord(dataDir, sessionId, toolkit, now = Date.now()): void`, which writes a record only when there is none and removes records untouched for 30 days.
- `startLine({ …, sectionBehind })`: when the version or the section is behind, one line: `The project is on toolkit <v>, behind the toolkit, which needs <need>; /devkit:refresh brings it up as a patch.` or `The project's CLAUDE.md section is behind the toolkit's; /devkit:refresh brings it up as a patch.` (the version's wording when both). `main()` calls `startRecord` with the plugin's version (a failure is ignored), and passes `sectionBehind` from Task 1's `behind`.

- [ ] **Step 1: Write the failing tests:** `settings older than the toolkit: behind, and how to bring it up` now expects `/\/devkit:refresh brings it up as a patch/` in place of `bring this project up to standard`; `a section behind the template says so, in one line with the version`; `the hook records the version a session starts on, once, and a compact keeps it`: after the hook, `<data>/sessions/abc.json` holds the plugin's version; with the record changed to `0.0.1` and the hook run again, it is still `0.0.1`; `a session id with path characters records nothing`: `../x` and `a/b` leave no `sessions` file; `records untouched for 30 days are removed at a session start` (`utimesSync` back 31 days).
- [ ] **Step 2: Run them to see them fail:** `node --test test/session-start.test.mjs`. Expected: the new and changed tests FAIL.
- [ ] **Step 3: Implement** `lib/sessions.mjs` and the hook's changes; README names `lib/sessions.mjs`.
- [ ] **Step 4: Run them to see them pass:** `node --test test/session-start.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `The session-start hook records the toolkit version each session starts on, and a project behind is pointed at /devkit:refresh.`

### Task 4: The notice on Jason's next message

**Files:**
- Create: `plugins/devkit/hooks/toolkit-update.mjs`
- Modify: `plugins/devkit/hooks/hooks.json`, `README.md`
- Test: `test/toolkit-update.test.mjs` (new), `test/hooks-json.test.mjs`

**Interfaces:**
- Consumes: Task 3's `readRecord`, `writeRecord`, `recordFile`.
- Produces: `notice({ dataDir, sessionId, cwd, toolkitVersion }): string`: '' unless a folder from `cwd` up holds `.claude/dev-toolkit.json` and the session's record names another version; then it writes the record to `toolkitVersion` and returns `The toolkit was updated from <old> to <new> while this session ran: follow /devkit:refresh (the skill file is <real path>/skills/refresh/SKILL.md): re-read the standard and the skills you work under, and follow them from here on; redo nothing already done.` No record: writes one, returns ''. A garbled record: rewrites it, returns ''. The hook's `main` reads the hook JSON on stdin, prints the note, and exits 0 on anything.
- `hooks.json` gains `UserPromptSubmit` running `node "${CLAUDE_PLUGIN_ROOT}/hooks/toolkit-update.mjs" --data "${CLAUDE_PLUGIN_DATA}"` with `timeout: 5`.

- [ ] **Step 1: Write the failing tests** in `test/toolkit-update.test.mjs`: `a session started on an older toolkit is told once, then not again`; `the same version says nothing`; `no record writes one and says nothing`; `a garbled record is rewritten and says nothing`; `outside a toolkit project it says nothing and writes nothing`; `a rollback is told too` (record `0.7.0`, toolkit `0.6.0`); `a session id with path characters says nothing`; `the hook process prints the note and exits 0, and exits 0 on input that is not JSON`. In `test/hooks-json.test.mjs`: the events are `PreToolUse`, `SessionStart`, `UserPromptSubmit`, three entries; the shell run gives `UserPromptSubmit` the input `{ session_id: 's1', cwd, hook_event_name: 'UserPromptSubmit', prompt: 'hi' }`.
- [ ] **Step 2: Run them to see them fail:** `node --test test/toolkit-update.test.mjs test/hooks-json.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the hook and register it; README names `toolkit-update.mjs`.
- [ ] **Step 4: Run them to see them pass:** `node --test test/toolkit-update.test.mjs test/hooks-json.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `A session is told once, on Jason's next message, that the toolkit was updated while it ran, and to follow /devkit:refresh.`

### Task 5: The refresh skill, and where skills point to it

**Files:**
- Create: `plugins/devkit/skills/refresh/SKILL.md`
- Modify: `plugins/devkit/skills/release-manager/SKILL.md` (start step 7), `plugins/devkit/skills/improve-toolkit/SKILL.md` ("Shipping the toolkit" step 5), `README.md`
- Test: `test/skills.test.mjs`

The skill, under 60 lines. Triggers: "the toolkit has been updated", "refresh yourself", "use the latest rules", "refresh to the latest toolkit", and the notice. Steps, as the design's step 3 says: re-read `STANDARD.md` and this session's skills, follow them from here on, redo nothing; tell Jason in a line or two what changed for this session, from `CHANGELOG.md`; answer what Jason asked first; a work session stops there; the session that ships for the project runs `scripts/refresh.mjs --dry-run`, stops when nothing is behind or when a `fix/*-toolkit-refresh` branch is on the board or origin, asks Jason which session holds the role in a managed project with none; otherwise an issue without asking, a `fix/<n>-toolkit-refresh` worktree off `origin/main`, `scripts/refresh.mjs` there, one commit, the whole check once with `scripts/check.mjs`, Jason's yes, then the ship as `/devkit:release-manager`'s Shipping says for a patch (a basics project: `/devkit:hand-over`'s basics steps); and when local `main` already holds merged work not shipped, the commit goes on that candidate instead and Jason is told. No push command in the skill itself. Release-manager's step 7: `toolkit-version` or `claude-md` behind is brought up with `/devkit:refresh`; `shared-packages` is still planned as a piece. improve-toolkit's step 5: running sessions learn of the release on Jason's next message to them, and each project that is behind gets its refresh patch from whoever ships for it.

- [ ] **Step 1: Write the failing tests:** `SKILLS` gains `refresh`; a test `refresh re-reads the rules, answers Jason first, and lets only the shipper bring the project up as one patch` with `checkSkill('refresh', { triggers: [the four phrases], scripts: ['scripts/refresh.mjs', 'scripts/check.mjs'], mustSay: [/STANDARD\.md/, /CHANGELOG\.md/, /redo nothing/, /answer[^.]*first/, /work session stops/, /--dry-run/, /fix\/\*-toolkit-refresh/, /Jason's yes/, /\/devkit:release-manager/, /\/devkit:hand-over/, /candidate/], mustNotSay: [/node -e/, /fixes #/] })` and under 60 lines; release-manager's test gains `/\/devkit:refresh/`; improve-toolkit's gains `/next message/`; the README test's list gains `toolkit-update.mjs`.
- [ ] **Step 2: Run them to see them fail:** `node --test test/skills.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Write** the skill and the two edits; README names `skills/refresh/`.
- [ ] **Step 4: Run them to see them pass:** `node --test test/skills.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `The refresh skill tells a session what to do when the toolkit is updated, and the release manager and improve-toolkit point to it.`

### Task 6: The standard says it

**Files:**
- Modify: `plugins/devkit/STANDARD.md`
- Test: `test/skills.test.mjs`

One new rule in Sessions, with its why: a session learns of a toolkit update on Jason's next message, re-reads the rules and follows them from then on, and whoever ships for a project brings its section and toolkit version up as its own patch, on Jason's yes, with `/devkit:refresh`. "Designing and building"'s first rule names the refresh patch as its exception (same line); "The release manager"'s start-of-release rule says the toolkit is brought up with `/devkit:refresh` and shared packages as a piece (same line). At most 215 lines.

- [ ] **Step 1: Write the failing test:** `STANDARD.md says how sessions and projects catch up with a toolkit update`: Sessions has a rule with `/devkit:refresh`, `next message` and `own patch`, and its italic why on the next line; "Designing and building"'s first rule matches `/except the toolkit refresh patch/`; the release manager section matches `/\/devkit:refresh/`.
- [ ] **Step 2: Run it to see it fail:** `node --test test/skills.test.mjs`. Expected: that test FAILs.
- [ ] **Step 3: Write** the rules.
- [ ] **Step 4: Run it to see it pass:** `node --test test/skills.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit:** `The standard says a session catches up with a toolkit update on Jason's next message, and a project that is behind gets its own refresh patch.`

### Before hand-over

- [ ] Each touched test file has run green on its final code once: if a file changed after its last green run, run it once more. A test that passes only on a rerun is flaky and goes in the hand-over note.
- [ ] Label #12 and #13 `to-look`, show Jason, and on his OK hand over with `/devkit:hand-over`, the note naming both designs and both plans, and saying the release manager should raise `projectsNeed` at ship, by Jason's words "this is major enough that I want to have the projects update".
