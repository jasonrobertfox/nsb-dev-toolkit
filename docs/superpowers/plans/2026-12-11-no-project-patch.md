# A Toolkit Update Needs No Commit in a Project: Implementation Plan

> **For agentic workers:** build this inline with superpowers:executing-plans, task by task, test-first with superpowers:test-driven-development (the toolkit's choice). No review per task and no final whole-branch review: the review is at release. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A toolkit release never needs a commit, a patch or a yes in any project: nothing compares a project to a toolkit version, no session is told its project is behind or interrupted mid-run, and a project's `CLAUDE.md` section is brought up by its release manager on `develop` with the next release, never dropping a project's own line unnamed.

**Architecture:** The settings' `toolkit` and `config.json`'s `projectsNeed` stop being read. `lib/section.mjs` gains `extraLines`, the section's lines the template lacks; `refresh.mjs` loses the version raise and refuses (exit 1) while such lines are inside, unless `--drop` lets them go once named. The session-start line and the audit stop saying "behind". The `UserPromptSubmit` notice goes, with `lib/sessions.mjs`; `toolkit-update.mjs` stays only as an empty stub so sessions started on 0.7.x, whose hooks still name it, get no error. The skills and the standard say who brings the section up and when.

**Tech Stack:** Node ES modules with no dependencies, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-11-no-project-patch-design.md`. Read it first.

**Issues:** #23 and #14. Every commit is one plain sentence and ends with its own line `Reports: #23` (and `Reports: #14` too in Task 3).

## Global Constraints

- A settings file that still names `toolkit` is valid and nothing reads it; a new one is written without it.
- No output anywhere says a project is "behind" the toolkit, for its version or its section.
- `refresh.mjs` writes nothing at all (neither file) while the section holds a line the filled template lacks, unless `--drop` is given; it lists each such line with its line number in `CLAUDE.md`, and exits 1.
- Lines are compared trimmed; blank lines and the two marker lines never count.
- The audit has fourteen checks: `toolkit-version` goes, and `claude-md` passes a section that differs from the template.
- `STANDARD.md` stays at most 215 lines. Edits to files #21 holds (`STANDARD.md`, the release-manager and hand-over skills, `lib/settings.mjs`) stay as few lines as they can.
- Only the tests for what is touched run, once: each new test fails, then passes.

## Review Focus

1. **A session started before this release**, whose hooks still run `hooks/toolkit-update.mjs` on every message: it prints nothing and exits 0. Pinned in Task 6.
2. **Every live project's settings still name `toolkit`** (some an old one): valid, no line at session start, nothing failed by the audit. Pinned in Tasks 1, 4 and 5.
3. **A section with Windows line endings holding a project's own line**: the line is named with its line number, and the file is untouched. Pinned in Task 3.
4. **A start marker with no end marker**, so the project's text after it reads as the section: those lines are listed and nothing is written. Pinned in Task 3.
5. **A checkout lagging `origin/develop`, which holds the settings**: still refused here, pointed at the develop checkout. Kept in Task 3's existing tests.

---

### Task 1: Settings no longer need a toolkit version

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/lib/settings.mjs` (drop `toolkit` from the required fields, the typedef and `readSettings`' result)
- Modify: `plugins/devkit/templates/dev-toolkit.json`, `plugins/devkit/scripts/new-project.mjs` (no `toolkit`; `planNewProject` loses `toolkitVersion`)
- Modify: `plugins/devkit/config.json` (no `projectsNeed`), `.claude/dev-toolkit.json` (the toolkit's own: no `toolkit`)
- Test: `test/settings.test.mjs`, `test/new-project.test.mjs`

**Interfaces:**
- Produces: `Settings` with no `toolkit`; `planNewProject({ name, slug, effort, config })`.

- [ ] **Step 1: Failing tests**
  - `settings.test.mjs` › `a settings file with no toolkit is valid, and one that still names it is too`: `validateSettings` of a valid object without `toolkit` is `[]`; with `toolkit: '0.1.0'` also `[]`; `readSettings`' result has no `toolkit` key.
  - `new-project.test.mjs` › `planNewProject` test: the settings written have no `toolkit` key. Replace the `projectsNeed` test with `config.json names no projectsNeed`: `assert.equal('projectsNeed' in config, false)`.
- [ ] **Step 2: Run them, see them fail:** `node --test test/settings.test.mjs test/new-project.test.mjs`
- [ ] **Step 3: Make the changes listed under Files.**
- [ ] **Step 4: Run them, see them pass.**
- [ ] **Step 5: Commit:** "A project's settings no longer name a toolkit version, and the toolkit no longer names what projects need."

### Task 2: The section's lines the template lacks

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/lib/section.mjs`
- Test: `test/section.test.mjs`

**Interfaces:**
- Produces: `extraLines(text: string, settings): { line: number, text: string }[]`: the lines of `text`'s section (as `sectionOf` bounds it: start marker to end marker, or to the end of the file) that are not, trimmed, a line of `filledSection(settings)`; `line` is 1-based in `text`, `text` trimmed; blank lines and the markers skipped; `[]` when there is no section.

- [ ] **Step 1: Failing test** `extraLines names the section's lines the template lacks, with their line numbers`: for `# P\n\r\n${filled} ` with `- Our own rule.` inserted before the end marker in `\r\n` endings → `[{ line: <its number>, text: '- Our own rule.' }]`; the filled section alone → `[]`; a section that only lacks some template lines → `[]`; no section → `[]`; a start marker with no end and `Own notes.` after it → that line listed.
- [ ] **Step 2: Run, fail:** `node --test test/section.test.mjs`
- [ ] **Step 3: Implement `extraLines`.**
- [ ] **Step 4: Run, pass.**
- [ ] **Step 5: Commit:** "The toolkit can name the lines of a project's CLAUDE.md section that its template lacks."

### Task 3: Refresh brings the section up without dropping a project's own line

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/refresh.mjs` (no version: drop `withToolkit`, the "newer toolkit" refusal and `projectsNeed`; keep `withDevelop` and the develop-checkout refusal)
- Test: `test/refresh.test.mjs` (drop the version tests and `toolkit` from its fixtures)

**Interfaces:**
- Consumes: `extraLines` (Task 2).
- Produces: `refresh(projectDir, { apply: boolean, drop: boolean }) → { changes: string[], extra: { line, text }[], ref: string | null }`. `extra` non-empty and `drop` false: nothing written. CLI `node refresh.mjs --cwd <dir> [--dry-run] [--drop]`.

Output, one read for the release manager:
```
CLAUDE.md's section has lines the toolkit's template does not have; nothing written:
  line 14: - Our own rule.
Move the project's own lines to just below <!-- devkit:end -->, then run again with --drop to let the rest go.
```
exit 1. Nothing to do: `nothing to change: the section matches the toolkit's template` (or, read from `origin/develop`, `nothing to change here: origin/develop holds the settings`). A change: `would change …` / `changed …` as today; with `--drop` the section change reads `CLAUDE.md's section, from the toolkit's template, letting go N line(s)`.

- [ ] **Step 1: Failing tests**
  - `a section holding a project's own line is not written, its line is named, and nothing else is written either` (#14): a managed project naming no develop, with `- Our own rule.` in its section → `extra` names it, both files unchanged; CLI exits 1 with `line <n>: - Our own rule.` and `--drop` in stdout.
  - `with --drop, the named lines go and the section is the template's`.
  - `a section that only lags the template is rewritten with no lines named` (template lines removed from the section).
  - `a settings file naming toolkit keeps it untouched`, and the current-project test now reads `nothing to change`.
  - `a Windows CLAUDE.md with an own line names its line number and is untouched`; `a start marker with no end marker lists the text after it and writes nothing`.
- [ ] **Step 2: Run, fail:** `node --test test/refresh.test.mjs`
- [ ] **Step 3: Rewrite `refresh` and `main` as above.**
- [ ] **Step 4: Run, pass.**
- [ ] **Step 5: Commit:** "Refresh no longer sets a toolkit version, and writes nothing while the section holds a line the template lacks." with `Reports: #23` and `Reports: #14`.

### Task 4: The audit no longer fails a project for the toolkit

**Lane:** Scripts

**Files:**
- Modify: `plugins/devkit/scripts/audit.mjs` (drop the `toolkit-version` check and the `projectsNeed` option; `claude-md` passes a differing section with `the toolkit's section is there; its release manager brings it up to the template with the next release`; "fifteen" becomes "fourteen")
- Test: `test/audit.test.mjs`

- [ ] **Step 1: Failing tests:** the "all fifteen" tests become fourteen with no `toolkit-version` id; `an older section passes, saying the next release brings it up`; `settings on any toolkit, or none, fail nothing`.
- [ ] **Step 2: Run, fail:** `node --test test/audit.test.mjs`
- [ ] **Step 3: Make the change.**
- [ ] **Step 4: Run, pass.**
- [ ] **Step 5: Commit:** "The audit no longer fails a project for its toolkit version or for a section that lags the template."

### Task 5: The session-start line never says a project is behind

**Lane:** Hooks

**Files:**
- Modify: `plugins/devkit/hooks/session-start.mjs` (drop `projectsNeed`, `sectionBehind`, `isOlder`, `REFRESH`, `startRecord`; keep `versionParts`/`compareParts` for the open release)
- Modify: `plugins/devkit/scripts/lib/section.mjs` (drop `behind` and `olderVersion`, now unused)
- Test: `test/session-start.test.mjs`, `test/section.test.mjs`

- [ ] **Step 1: Failing tests:** replace the five "behind" and three "record" tests with `settings on an old toolkit, and a section that differs, say nothing of the toolkit` (in `startLine` and through the hook: no line matches `/behind|toolkit \d/`) and `the hook writes no record of the session`  (no `sessions` folder in the data dir); drop the `behind`/`olderVersion` tests from `section.test.mjs`.
- [ ] **Step 2: Run, fail:** `node --test test/session-start.test.mjs test/section.test.mjs`
- [ ] **Step 3: Make the change.**
- [ ] **Step 4: Run, pass.**
- [ ] **Step 5: Commit:** "The session-start line no longer says a project is behind the toolkit, and keeps no record of the version."

### Task 6: No notice when the toolkit changes under a running session

**Lane:** Hooks

**Files:**
- Modify: `plugins/devkit/hooks/hooks.json` (no `UserPromptSubmit`)
- Modify: `plugins/devkit/hooks/toolkit-update.mjs` (an empty stub: a comment saying it is kept so a session started on 0.7.x, whose hooks still name it, gets no error, and may be deleted once none runs; reads nothing, prints nothing)
- Delete: `plugins/devkit/scripts/lib/sessions.mjs`
- Test: `test/hooks-json.test.mjs`, `test/toolkit-update.test.mjs` (rewritten for the stub)

- [ ] **Step 1: Failing tests:** `hooks.json registers exactly the SessionStart and PreToolUse hooks`; `toolkit-update.mjs, run as an old session's hook, prints nothing and exits 0` (with a record that names an older version, and with garbage stdin); `lib/sessions.mjs is gone`.
- [ ] **Step 2: Run, fail:** `node --test test/hooks-json.test.mjs test/toolkit-update.test.mjs`
- [ ] **Step 3: Make the change.**
- [ ] **Step 4: Run, pass.**
- [ ] **Step 5: Commit:** "A running session is no longer told the toolkit changed: it finishes on the rules it started with."

### Task 7: The skills and the standard say who brings the section up

**Lane:** Words

**Files:**
- Modify: `plugins/devkit/skills/refresh/SKILL.md`: only the re-read (today's steps 1–3), for any session; triggers kept, the note trigger and "brings a project up" dropped from its description.
- Modify: `plugins/devkit/skills/release-manager/SKILL.md` step 7: the audit, then in the develop checkout `refresh.mjs --cwd . --dry-run`; when it would change the section, act on any named lines as it says, run it, and commit on `develop` in one plain sentence with no issue; it rides with the release. Making `develop` where the project has none moves here from the refresh skill (`develop.mjs`, `--from main` / `--from release/vX.Y.0`, the whole check, push), with `branches.develop` committed on `develop`. No patch.
- Modify: `plugins/devkit/skills/hand-over/SKILL.md`, basics step 6: first the same section refresh on the branch, one plain commit.
- Modify: `plugins/devkit/STANDARD.md`: the Sessions rule (a session finishes on the rules it started with; "refresh yourself" re-reads them); "except the toolkit refresh patch" goes; the release manager's start rule says the section rides with the release; one new line for whoever changes the toolkit: a setting it adds has a default, one it drops is ignored, so no project's settings file changes for a toolkit release.
- Modify: `plugins/devkit/skills/improve-toolkit/SKILL.md`: Shipping step 1 raises only `plugin.json`; step 2's entry says what changed, no `projectsNeed` and nothing projects must do; step 5 drops the notice and the refresh patch.
- Check: `plugins/devkit/skills/adopt/SKILL.md` writes the settings from the template, so it needs no change unless it names `toolkit`.
- Modify: `README.md`'s layout lines for `toolkit-update.mjs`, `refresh.mjs`, `lib/section.mjs`, `skills/refresh/`; no `lib/sessions.mjs`.
- Test: `test/skills.test.mjs`

- [ ] **Step 1: Failing tests** in `skills.test.mjs`: the refresh skill test now asks for the re-read only and that it names no `fix/*-toolkit-refresh`, no patch and no `refresh.mjs`; the release-manager start names `scripts/refresh.mjs`, `--dry-run`, `--drop`, `develop.mjs`, `--from main` and "rides with the release", and no longer `toolkit-version`; the develop-checkout test reads the release-manager skill; `STANDARD.md` has the settings-default rule and no "refresh patch"; improve-toolkit names no `projectsNeed`; the README layout no longer needs `lib/sessions.mjs`.
- [ ] **Step 2: Run, fail:** `node --test test/skills.test.mjs`
- [ ] **Step 3: Write the words.**
- [ ] **Step 4: Run, pass.**
- [ ] **Step 5: Commit:** "The skills and the standard say a project's section rides with its next release, and a toolkit release asks nothing of a project."

### Before hand-over

- [ ] Run once, all the touched test files: `node --test test/settings.test.mjs test/new-project.test.mjs test/section.test.mjs test/refresh.test.mjs test/audit.test.mjs test/session-start.test.mjs test/hooks-json.test.mjs test/toolkit-update.test.mjs test/skills.test.mjs`
- [ ] `grep -rn "projectsNeed\|sessions.mjs\|behind the toolkit" plugins README.md` finds nothing outside the stub's comment.
