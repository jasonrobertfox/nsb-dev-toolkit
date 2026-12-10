# Toolkit refresh: design

December 10, 2026 · designed with Jason in the #12 work session, which he chose to build it in · for his approval

## Intent and why

When a new toolkit version ships, every session and every project should be on its rules without Jason explaining it again. Jason: "I want to be able to just say, like, you know, the dev toolkit has been updated, you know, please refresh yourself and use the latest rules … in any session that's part of a release … And it should carry out throughout all the sessions." And: "this is major enough that I want to have the projects update."

What a session can and cannot do, which shapes all of it: a session can re-read the standard and the skill files at any time (they live on disk in the toolkit's clone), but its list of skills and its hooks are fixed when it starts; only Jason reloads them (`/reload-plugins`, or a new session). Each project's `CLAUDE.md` section is a copy of the toolkit's template, read by cloud sessions, so bringing it up is a commit that has to ship.

## Goals

1. A session running when the toolkit updates learns it the next time Jason messages it, re-reads the rules and follows them from then on. Jason says nothing.
2. Jason's own words ("the toolkit has been updated, refresh yourself", "use the latest rules") do the same in any session.
3. A project that is behind the toolkit is brought up as its own patch, right away, on Jason's yes, by the session that ships for that project. "Behind" means one thing everywhere: its `CLAUDE.md` section differs from the toolkit's template, or its recorded toolkit version is older than the toolkit's `projectsNeed`. A version that is merely older than the newest toolkit is not behind: most toolkit releases ask nothing of projects.

## Not goals

- Reloading a session's skill list or hooks: only Jason can.
- Anything else a toolkit release asks of projects: the changelog says so and it is planned as a piece, as today.
- Any message between sessions.

## What would make it a failure

- A session stopped, slowed, or told twice for one update, or told when nothing changed.
- A work session redoing work it has done, or making or shipping the patch: only the session that ships for the project does.
- The refresh patch shipping a release candidate's unshipped work along with it.

## Decisions, and whose they are

- Build it here, in #12: Jason.
- Running sessions learn of an update automatically, on his next message: Jason.
- A project behind gets its own patch right away, on his yes, not a ride on the release in flight or a piece of its own: Jason.
- How it is built (below): Claude's call, as Jason talked outcomes.
- A session redoes nothing already done; it follows the new rules from the update on: Claude's call, put to Jason and not objected to.
- The patch ships only when something is actually behind, since an update does not always change the section: Claude's call.
- The refresh patch needs no design doc: it copies rules Jason already approved in the toolkit (the one exception to "every piece has a design doc"): Claude's call.
- In a managed project whose local `main` already holds merged work not yet shipped, the refresh commit goes on that candidate and ships with the release, and Jason is told: a patch shipped alone from there would ship the candidate too: Claude's call.
- One yardstick for "behind" (Goal 3), used by the start line, the audit and `refresh.mjs`. The audit's `toolkit-version` check, which today calls every project behind after every toolkit release, passes a project at or above `projectsNeed`: Claude's call, after the builder check found the two yardsticks disagreeing.
- The start line also says a project is behind when its section differs from the template, so a project with no session open when the toolkit shipped is still told at its next session: Claude's call, from the builder check.
- Only one patch per project: before making one, the shipping session looks for a `fix/*-toolkit-refresh` branch on the board or on origin and stops if one is under way. In a managed project with no release manager in the role, it asks Jason which session holds it: Claude's call, from the builder check.
- The shipping session answers what Jason asked first; the refresh comes after, never ahead of his message: Claude's call, from the builder check.
- Forward only: the notice fires on any change of version (after a rollback the restored rules are the ones to follow), but `refresh.mjs` never writes a project down to an older toolkit: Claude's call, from the builder check.
- A resumed session (which gets a new session id) starts a fresh record and is not told of an update that came before the resume; Jason's words cover it. A compacted or cleared session keeps its record: Claude's call; the gap is small and closing it would need a record the app does not give.
- The toolkit's own repo has no `CLAUDE.md` section and its ship raises its own version, so it is never behind: no special case is needed.

## Approaches

1. **A check on each of Jason's messages, plus a refresh skill and a refresh script (picked).** The session-start hook notes the version each session starts on; a hook on Jason's messages tells the session once when it changed; `/devkit:refresh` says what to do; `scripts/refresh.mjs` rewrites the section and version.
2. **The same check inside the push guard.** It would reach a session mid-work without a message, but the guard runs on every shell command and its job is to stop pushes; a notice in it is noise.
3. **No new skill, the steps spread over release-manager, start-feature and hand-over.** Three places to keep in step, and Jason's own words need one place to land.

## The design

1. **The version a session starts on.** `hooks/session-start.mjs` writes the toolkit's version (from `.claude-plugin/plugin.json`) for the session to `<data>/sessions/<session id>.json`, `{ "toolkit": "<version>" }`, leaving an existing record as it is (a compact or clear keeps it), and removes records untouched for 30 days. A failure here never changes the start line.
2. **The notice.** A new `UserPromptSubmit` hook, `hooks/toolkit-update.mjs --data <data>`, in a project that has `.claude/dev-toolkit.json`: when the session's recorded version differs from `plugin.json`'s now, it prints one note and records the new version, so it says it once per update: "The toolkit was updated from 0.6.0 to 0.7.0 while this session ran: follow /devkit:refresh (the skill file is <path>), re-read the standard and the skills you work under, and follow them from here on; redo nothing already done." It prints nothing when the versions match, records the current version silently when there is no record, says nothing outside a toolkit project, never blocks, and is silent on any error. `hooks.json` registers it.
3. **`/devkit:refresh`**, a new skill, for the notice and for Jason's words ("the toolkit has been updated", "refresh yourself", "use the latest rules", "refresh to the latest toolkit"):
   1. Re-read `STANDARD.md` and the skills this session works under (the release manager its skill; a work session start-feature and hand-over, and its brief's rules as the standard now gives them). Follow them from here on; redo nothing.
   2. Tell Jason in a line or two what changed that matters to this session, from `CHANGELOG.md`'s entry for the new version.
   3. A work session stops there, and so does any session when Jason's message asked for something: it answers that first. The session that ships for the project (the release manager, or a basics project's session) then runs `scripts/refresh.mjs --dry-run`; when nothing is behind, it stops there too.
   4. Otherwise, unless a `fix/*-toolkit-refresh` branch is already on the board or on origin, it brings the project up as a patch: an issue made without asking, a `fix/<n>-toolkit-refresh` worktree off `origin/main`, `refresh.mjs` there, one commit, the whole check once, Jason's yes, then the light ship's steps for a patch. The exception in Decisions holds when local `main` already holds unshipped work.
4. **`scripts/refresh.mjs --cwd <dir> [--dry-run]`.** When the project is behind (Goal 3), puts the toolkit's section, filled for the project (`project`, `commands.check`), between `CLAUDE.md`'s markers, and sets the settings' `toolkit` to the plugin's version, changing only that value so the file keeps its own layout. It never writes a project down to an older toolkit. It prints what it changed, or that nothing is behind. A project with no settings is refused and pointed at `/devkit:adopt`; one with no section is behind only by its version, and adopt adds the section. The audit's `claude-md` and `toolkit-version` checks, `new-project.mjs`, the start line and `refresh.mjs` share one module for the filling and for what "behind" means.
5. **Where sessions are pointed at it.** The session-start line for a project that is behind (Goal 3) names `/devkit:refresh` in place of `/devkit:adopt`. The release manager's start step brings the toolkit section and version up with `/devkit:refresh` (shared packages are still planned as a piece). improve-toolkit's "Shipping the toolkit" says running sessions learn of the release on Jason's next message, and each project behind gets its refresh patch.
6. **The standard** gains one rule, with its why: a session learns of a toolkit update on Jason's next message, re-reads the rules and follows them from then on, and whoever ships for a project brings its section and toolkit version up as its own patch, on Jason's yes, with `/devkit:refresh`. The first rule of "Designing and building" names the refresh patch as its exception, and "The release manager"'s start-of-release rule points to it. STANDARD.md stays within 215 lines.
7. **README** names the new hook, script and skill.

## Constraints

- Hooks run on every message: the notice reads two small files and nothing else (no git, no network), and its timeout is short.
- Scripts take only Node's standard library and work from paths with spaces.
- Size limits stand as the tests set them; the new skill stays under 60 lines.
- Sessions started before this release have no notice hook: the first time, Jason's words or `/reload-plugins`.

## Left to the builder

The exact wording of the note, the skill and the standard's rule; the shared module's name and shape; which tests.
