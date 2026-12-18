# The lighter workflow, the rest of #48

Follows `2026-12-18-merge-from-the-work-session-design.md` (built). Jason's decisions, 2026-12-18, on his decisions page: the Integrator retires, leaving `/devkit:integrator` as a pointer; there is no release role; the roadmap is numbered by issue, shows each item's status, and lets him tick items and send them; `/devkit:refresh` brings a project's sections as a pull request it merges itself; refresh is tried on a project with `develop` first; the builder cap warns and never refuses; the builder runs `/code-review` before its pull request (`/security-review` once at the release); no CI runner; `finish.mjs` restarts the dev preview after a merge that needs it. No mockup changes.

## Part A: code

### A0. Fix forward: no shims, one way

Jason, 2026-12-18: fix forward, never the wrong thing for expediency; he brings every project up to this release before he ships it, so nothing old needs to keep working.

- **One kind of project.** The `roles` setting and every "moved / not moved / managed / basics" branch in the scripts and hooks go: every project on the standard works one way. A settings file that still has `roles` is named by the audit and cleaned by refresh's pull request.
- **No `--as`.** It goes from every script; passing it is an unknown option.
- **No role commands.** `role.mjs` keeps `architect` and `show`; `take` and `drop` go, with `readRole`, `takeRole` and `dropRole` in `lib/role.mjs`. (This replaces piece 1's one-line no-op and its accepted-and-ignored `--as`.)
- **No dead fields.** The dashboard's `roles.release` goes, and the side panel (`plugins/devkit-panel`) stops drawing an Integrator or release-role row and the integrate checkout.
- **`refresh.mjs --move` goes**: `refresh.mjs --pr` (A6) brings any project on the standard to the current form: settings, sections and the git hook, in one pull request.

### A1. The guard and the start line, for every project

No role is read or asked for anywhere. A raw `gh pr merge`, a project's guarded commands and a push of a protected branch are refused for every session; `finish.mjs` and `ship.mjs` run for any. The session-start line names the Architect, the open release and the work in flight.

### A2. Starting work in the app's worktree (start-work.mjs)

A new mode, `start-work.mjs --here --issue <n> --title "<few words>" [--type feat|fix|chore] [--issues a,b] [--paths <a> <b> …] --session <id> --cwd . --data <dir>`, run by a session the app started in its own worktree:

- Refuses unless the checkout is a linked worktree whose current branch is the app's (`<prefix>/<name>`, any prefix) or already the target name (then it only claims, so a second run is harmless), and whose branch is cut from `origin/<develop>` (else `origin/main` where there is no develop).
- Renames the branch in place with `git branch -m` to `names.branchName(type, n, title)`; never a second worktree.
- Claims it on the board with the session id and the issues; labels the issues `building`.
- Prints the title (`names.builderTitle`) for the session to set.
- Prints what else is under way, one line each: every board entry being built and every open pull request into the base (`gh pr list --json number,title,headRefName,files`), and, where `--paths` is given, which of them touch the same paths ("#51 touches src/joinery: wait behind it, or say go"). Past the `builders` count it prints one line saying so. It never refuses for either.

The old mode stays for a patch (`--patch`, cut from `origin/main`) and for an agent with no app worktree (Codex), minus the intent file, the design copy, the looks choice and the brief: it makes the worktree and branch, claims, labels and prints the title. `--from` naming the branch of a piece still on the board (not finished) is refused (#46): build on it once it is on `develop`.

### A3. The roadmap (#44)

- **`roadmap.mjs status --json --cwd . --data <dir>`** gives each open issue's status, from the board, its labels and open pull requests: `building` (on the board), `waiting on you` (`to-look`, with its pull request's number where there is one), `finished` (labelled finished: on `develop`, shipping next), `stale` (labelled building with no board entry), `not started` (anything else).
- **The page** (`templates/roadmap.html` and `roadmap.mjs check`):
  - An item's number is its issue's: `<span class="num">#48</span>`. An item holding several issues takes its lead issue's number and links the others. Numbers are unique on the page; their order is free.
  - The proposal's steps are lettered A, B, C, and name items by issue number.
  - Each item carries one status chip (`<span class="st st-building">` …, one class per status above), and the status tiles count them.
  - Finished items sit last, crossed off, in a group after the proposal (`<h2 id="done">`). The check accepts the proposal last, or the proposal then this group.
  - Each open item has a tick (`<input type="checkbox" class="tick" data-issue="48">`). A bar holds the ticked issues and a **Send to Claude** button that sends "Start: #48, #49" as a comment to Claude (the `comments` capability's `sendToClaude`, anchored on the bar); where sending is not offered it copies the line. Ticks are kept with the page in its database (`ticks/<issue>`, `{ on, at }`) and come back on the next version where the issue is still open. The page declares `{ db: { rules: [{ path: "ticks", read: "view", write: "admin" }] }, comments: {} }`.
  - The check refuses an item with no status chip, an open item with no tick, a number that is not `#<digits>`, a repeated number, and a page with ticks but no send bar.
- The roadmap skill says how to gather the statuses (`roadmap.mjs status`), declare the capabilities when the page is first made, and read the ticks (`db_list` on `ticks`) when Jason says he sent some. Milestones are not read for priority (#45): the backlog's order is the page's suggestion, said so on the page.

### A4. The decisions template

`templates/decisions.html`: the working form of a page of decisions, made from the v0.11.0 decisions page with sample words: numbered cards, lettered drawn options, the recommended one marked, a Pick button per option, a note per card, and a bar with "Take all my picks" and "Send to Claude". Picks and notes are kept in the page's database (`picks/<n>`); the page declares `{ db: { rules: [{ path: "picks", read: "view", write: "admin" }] }, comments: {} }`. A test checks the template keeps its parts (cards, Pick buttons, the bar, the send call, the copy fallback).

### A5. The dev preview after a merge (decision 9)

A new optional setting, `preview` widened to an object where a project restarts it: `"livePreview": { "restart": "<command>", "when": ["server/", "migrations/", "package-lock.json"] }` (the existing `preview` address stays as it is). After `finish.mjs` fast-forwards the live folder, when any file the merge changed starts with one of `when`, it runs `restart` in the live folder and says so; a failure is a problem line, never an error. With no `livePreview` nothing happens. The settings validator and the template know it.

### A6. Refresh as a pull request (decision 4)

`refresh.mjs --pr --cwd . --data <dir>` (the way `/devkit:refresh` brings a project's sections): in a fresh worktree off `origin/<develop>` (else `origin/main`), it writes both sections as today; with nothing to change it says so and stops. Else it files an issue in the project ("Bring the toolkit's sections to v<toolkit version>"), commits on `chore/<n>-toolkit-sections` with `Reports: #n`, pushes, opens the pull request, and merges it at once with `finish.mjs`'s merge. Every project on the standard has a `develop` (decision pending with Jason: where there is none, refresh makes it from `main` first). Lines in a section the template lacks are named and nothing is written, until `--drop`, as now. It also installs the git hook where it is missing, and takes a leftover `roles` key out of the settings.

### A7. Names and the audit

`names.mjs integrator` goes (its CLI says the Integrator is retired). `audit.mjs` stops expecting an Integrator and flags a deploy workflow's `run:` steps for #50 only if that issue's piece adds it (not here).

## Part B: the pages, skills and sections

Every rule is written once. The text of `STANDARD.md`, the role pages, the skills and both section templates together comes in under 577 lines and 11,370 words (the 0.10.1 count).

- **`INTEGRATOR.md` goes.** `/devkit:integrator` and `/devkit:release-manager` each become a few lines: the role is gone; the Architect runs releases; a work session merges its own pull request.
- **`STANDARD.md`**: two kinds of session, the Architect and work sessions. No release role. Work starts on Jason's word, with no milestone first; a release starts only on his "release". One issue lands whole through one pull request; a pull request may carry several issues it fully solves; an issue too big for one is split into issues first. A milestone is release planning only, never priority. Leftovers and side fixes become new issues linked from the old one, with no milestone: never a reopen, never a sub-issue. A defect in a piece's own work holds the piece. Rules live only in tracked files (the sections in `CLAUDE.md` and `AGENTS.md`), never `CLAUDE.local.md`. A change to the process goes on a toolkit issue and lands as a toolkit release; a running session keeps its rules until Jason says "refresh". A session never offers what it cannot do. Fix forward: no shim, no compatibility path and no workaround kept for expediency; where the right fix is bigger than asked, its size is shown first. Use Claude Code's own tools first (app sessions and worktrees, the pull-request tools, `/code-review`, `/security-review`, auto-archive); the toolkit keeps only the push guard, the board, the release and the ship. Checking: only the tests for what a piece touched; the whole check once, at the release.
- **`ARCHITECT.md`**: Jason's front desk. It answers what's next and what touches what, writes combined scope into one issue, places every issue (milestone only when Jason puts it in a release), keeps the roadmap page (the one view he reads) and reads his ticks, runs the release on his "release" (`/security-review`, each closed issue done, the whole check, his one ship line, `ship.mjs`), and rolls a toolkit release out with `/devkit:refresh`. On "start #n" it starts a session with a worktree on `develop`, its first message `/devkit:start-feature #n`, and detaches it at once, so it reports to Jason. It relays nothing and speaks only when something waits on Jason or would collide. Ideas he drops go to the roadmap or their issue. It may build a piece itself as any work session does.
- **`BUILDER.md`** (a work session): find or make the issue first (search open and closed; one that fits is used and named; a close one is asked about; none: file it in Jason's words), number in one line before any work; `start-work.mjs --here`; set the title; overlap said in one line. A change small enough to show whole needs only Jason's yes; one with a design choice gets a design and a plan he approves (Superpowers' brainstorming and writing-plans, no Architect check). Build test-first. Show him the running app, screenshots only as a record. Before the pull request: rebase while unpushed, only the tests it touched, `/code-review` on its own diff (fix what is serious, file the rest as follow-ups). `/devkit:hand-over` opens the pull request with a Follow-ups section; the pull request means done, then only fixes he asks for. On his "merge it", `finish.mjs`. The Superpowers table: brainstorming and writing-plans kept with his yes; finishing-a-development-branch only as "push and create a pull request", through `/devkit:hand-over` (no menu, no full suite, no local merge); requesting-code-review is `/code-review` before the pull request.
- **Skills**: `start-feature` (the steps above), `hand-over` (review, pull request, then `finish.mjs` on "merge it"), `architect` (front desk, start #n, release, rollout), `roadmap` (A3), `refresh` (re-read the pages, then `refresh.mjs --pr`, then say what changed from the changelog), `ask` (a page of decisions is answered on the page, from `templates/decisions.html`; a single decision a card; Jason's own instructions win), `cleanup`, `adopt`, `improve-toolkit`, `dashboard`: every mention of the Integrator, the release role, intents, briefs, plan checks and hand-back checks goes.
- **Section templates** (`claude-md-section.md`, `agents-md-section.md`): the core rules above for a session without the plugin, short.
- `README.md` and `CHANGELOG.md` follow at the release.

## Tests

Test-first in the files these touch (`start-work`, `guard`, `session-start`, `roadmap`, `roadmap-skill`, `finish`, `settings`, `refresh`, `refresh-move`, `names`, `names-cli`, `audit`, `skills`, `section`, plus a new `decisions-template` test). Only those run; the whole suite runs at the release.
