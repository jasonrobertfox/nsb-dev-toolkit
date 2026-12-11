# A toolkit update needs no commit in a project: design

December 11, 2026 · designed with Jason in the release session for v0.8.0 · answers #14 and this piece's own issue · short design

Goes with `2026-12-11-landed-means-finished-design.md` and `2026-12-11-panel-landed-count-design.md`.

## Intent and why

Jason: "it's kind of ridiculous that we have to have patches in the real software to handle updates to a plugin that's supposed to help us with the software."

Today each project keeps two copies of the toolkit: its version, as `toolkit` in `.claude/dev-toolkit.json`, and its rules, as the section of `CLAUDE.md` between the devkit markers. When either is behind, every session of the project is told so at its start, and whoever ships brings them up as a patch of its own: an issue, a worktree, the whole check, Jason's yes, a version, a tag and release notes.

What that cost from 9 to 11 December, from an audit of 71 sessions: the toolkit shipped eight versions and caused nine interruptions in three projects. The portal was brought up four times. Carpentry's 0.6.0 update ran from 16:40 to 21:57 as its own live release, and its deploy failed once. A work piece paused 100 minutes waiting for a new toolkit, every portal session stopped 25 minutes for 0.7.0, and two designs were restarted. The 0.7.0 refresh left three projects with the new settings on `develop` and the old on `main` (#19). The refresh also wipes a project's own lines inside the markers (#14).

## Goals

- A toolkit release never needs a commit, a patch or a yes in any project for that project to keep working.
- No session is told its project is behind, and no running session is interrupted because the toolkit changed.
- A project's own line in `CLAUDE.md` is never dropped without being named first.

## Not goals

- Changing any project now: nothing in this piece is run against a project.
- How the toolkit itself is released, and the shared NSB packages check (`nsb-feedback`).
- Cloud sessions getting the plugin.

## Approaches

Claude's call; Jason handed over the how ("I don't know how you're going to handle the update across the board").

- **The project stops keeping the toolkit's version, and its `CLAUDE.md` section rides with its own next release (taken).** Local sessions already get every rule from the plugin: the start line, the skills and the standard. Only a cloud session reads the section, so a section that lags by one release harms nothing local.
- Keep the copies and bring them up without asking, as a commit straight on `main`. No ceremony, but it is still a commit to the live branch that no check has seen, in every project, for every toolkit release.
- Drop the `CLAUDE.md` section altogether. Simplest, but a cloud session would then have no rules at all.

## The design

### No version, no "behind"

- `toolkit` in a project's settings and `projectsNeed` in the toolkit's `config.json` are no longer read. A settings file that still names `toolkit` is fine; new projects are made without it. Nothing compares a project to a toolkit version.
- The session-start line no longer says a project is behind, for its version or for its section. The audit drops both checks from what fails a project.
- A rule in the standard, for whoever changes the toolkit: a setting the toolkit adds has a default, and a setting it drops is ignored, so no project's settings file has to change for a toolkit release.

### The `CLAUDE.md` section

- It stays, for cloud sessions, written at adoption as today.
- When the toolkit's template differs from a project's section, the project's release manager rewrites the section on `develop` as one plain commit when it starts the project's next release. It rides with that release: no issue, no patch, no yes of its own, and the release's whole check covers it. A basics project's one session does the same on its next branch.
- Before it writes, `refresh.mjs` lists every line inside the markers that the template does not have. The release manager moves a project's own lines to just below the end marker, lets an old toolkit rule go, and only then writes. With such lines still inside, `refresh.mjs` writes nothing and exits 1 (#14).

### What a project needs once

- A managed project with no `develop` gets one when its release manager starts a release, as today: made, checked, pushed, and named in the settings by a commit on `develop` that rides with the release. Never a patch to `main`. With #19's fix the toolkit reads those settings from `origin/develop` until the release moves `main`.

### Running sessions

- The toolkit-update notice goes: the `UserPromptSubmit` hook, `toolkit-update.mjs` and the record of the version a session started on. A session finishes on the rules it started with. A new session has the new ones, and Jason can still say "refresh yourself" to any session, which re-reads the rules and does nothing else.
- `/devkit:refresh` shrinks to that re-read. Bringing a section up moves into `/devkit:release-manager`'s start, as above.
- `/devkit:improve-toolkit`'s step 6 still shows what a change would newly flag in each project, and its changelog entry no longer says what projects have to do: they have nothing to do.

## What is left to the builder

- What is deleted and what is kept in `refresh.mjs`, `lib/section.mjs`, `session-start.mjs`, `lib/sessions.mjs` and `audit.mjs`; the wording in `STANDARD.md` and in the `refresh`, `release-manager`, `adopt` and `improve-toolkit` skills.
- How `refresh.mjs` prints the lines it would drop, so the release manager can act on them in one read.
- Tests: `test/refresh.test.mjs` for a section holding a project's own line (#14's case) and for one that only lags the template; `test/session-start.test.mjs` and `test/audit.test.mjs` for no "behind"; `test/hooks-json.test.mjs` for the hook removed; `test/toolkit-update.test.mjs` goes with its hook.
- The area: `plugins/devkit/scripts/refresh.mjs`, `plugins/devkit/scripts/lib/section.mjs`, `plugins/devkit/scripts/lib/sessions.mjs`, `plugins/devkit/scripts/audit.mjs` (its toolkit and section checks), `plugins/devkit/hooks`, `plugins/devkit/config.json`, `plugins/devkit/templates/dev-toolkit.json`, `plugins/devkit/scripts/new-project.mjs`, and the `refresh`, `adopt` and `improve-toolkit` skills.

The changelog entry and the version are the release manager's, at the ship.
