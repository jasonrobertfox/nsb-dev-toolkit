# Architect, builders and an Integrator: the toolkit's next way of working

Approved by Jason on 2026-12-17, as a change list worked out in one project's process review. Every line below marked **decided** is his; the rest are calls made to fit them, stated so the pieces agree. Ships as 0.10.0. Folds in #27 (asking rules out of the toolkit) and #28 (Codex work on the board).

## Why

One release manager session per project did three jobs: planning with Jason, starting work, and merging and shipping. With two agents (Claude and Codex) working the same projects, that gave two release managers, two planners, one folder used both as a live app and as a merge bench, four places that each said where a piece stood, and rules nobody followed. The guard only stopped Claude. Jason was asked for a yes about eleven times a release; three of those are real decisions.

## The three roles (decided)

| | Architect | Builder | Integrator |
|---|---|---|---|
| How many | one per project, standing | one per piece, at most `builders` at once (default 3) | one, short-lived |
| Title | `<acronym> Architect · RC vX.Y.Z`, renamed when that release ships | `<acronym> Builder #<issue> · <topic>` | `<acronym> Integrator · vX.Y.Z` |
| Model | picked for the work, not for the role (below) | picked for the work | picked for the work |
| Does | plans with Jason, places every new issue (a release milestone or the backlog), writes each piece's short intent, starts builders and the Integrator, checks each plan and each hand-back against its design with a subagent, keeps the roadmap page | from the first design question to the hand-back: runs brainstorming with Jason, writes the plan, builds test-first, may run subagents, parallel lanes or Codex jobs, starts its own dev servers, hands back a branch and a walkthrough | takes the release role, merges finished work in its own checkout, runs the whole check, fast-forwards the live folder, runs the release's review pass, ships on Jason's line, closes |
| Never | merges, ships, builds a piece (unless the roles collapse, below) | starts a session, merges, ships, edits another project | starts feature work |

- No role requires a model (decided, 2026-12-17, replacing a fixed model per role). The session that starts another picks its model by the work it will do: hard judgement, design talk with Jason or a tangled merge on the strongest; building on the usual building model; running the toolkit's scripts on a lighter one. The pages name no model.
- **Roles collapse when there is nothing to coordinate** (decided, 2026-12-17). With one piece at a time and nothing live to protect, one session holds all three roles: the Architect builds the piece itself, in its own worktree, and integrates it, taking the release role to merge and ship and dropping it after. The rules stay (issues, branches, tests, commits, the design yes); only the hand-offs between sessions go. Once two pieces run at once, or the project has something live, the Architect starts builders and an Integrator. No setting: the Architect judges it from what the project has, and says so in a line.
- No status in any title: the issue's label is the one status (decided).
- One level of sessions: only the Architect starts sessions. Builders use subagents and Codex jobs (decided).
- The Architect's knowledge lives in issues, the roadmap page and the project's `docs/product-decisions.md`, so a restart loses nothing (decided).
- A milestone is a release, its description the release's running notes. No priority labels: priority is the next release, the one after, or no milestone (the backlog), which the roadmap page orders (decided).
- The devkit's own acronym is `Devkit`.

## What Jason is asked (decided)

Only three kinds of thing: a feature's design, a look at a screen, and the one-line ship yes for a minor release. Never a process question (levels, weights, roles, titles, models, settings, closing sessions): sessions make those calls and say so in a line. How to ask him is his own instructions' to say (#27).

| The yes | Now |
|---|---|
| A piece's design | kept, asked by its builder |
| A piece's plan | gone: the Architect's subagent checks it against the design; Jason sees it only if it changes what he approved |
| A look at a screen or prototype | kept, as a walkthrough link; the brief says whether it comes before merge or on `develop` |
| Shared packages brought up, a release past three pieces, the release milestone | gone: done as part of planning, a line on the design page |
| May sessions be closed as pieces finish | gone: always |
| Ready to release? | one line for a minor release; a patch ships when it is green and tells him after |
| How do we close it? | gone: always close and clean |

## One way for every project (decided)

- No `basics`/`managed` or `light`/`full` choice is put to Jason. The toolkit sees what a project has (a `develop` branch, a ship command, a rollback, staging rules, a live folder) and does what fits.
- **Breaks nothing, keeps nothing retired** (decided, 2026-12-17: the old way is not preserved). The scripts keep a `roles` setting only as the migration state: a project whose settings do not say `split` reads exactly as in 0.9.0, so nothing breaks before it moves. The old pages do not stay: `RELEASE.md` and `WORK.md` go in this release. `/devkit:release-manager` becomes the promotion: a release manager session told the toolkit has changed ("you've been promoted"), or started anew, moves its project over and carries on as its Architect, renamed. A work session started under the old pages finishes its piece on the rules it read and hands back to the promoted Architect.

## Settings

New keys in `.claude/dev-toolkit.json`, all optional:

| Key | Values | Default |
|---|---|---|
| `roles` | `"release-manager"` (today) or `"split"` (Architect, builders, Integrator) | `"release-manager"` |
| `acronym` | text | the initials of `project`, small words (a, an, and, the, of, for, to, in, on, at, by, with, or) left out, upper case |
| `builders` | a whole number, 1 or more | 3 |
| `liveFolder` | `null`, or `{ "path": "<folder, relative to the project or absolute>" }` | `null` |

With `roles: "split"`, `level` is not required and is read as `managed`; `shipping` is read past (a release always has its milestone; `commands.rollback` and the project's staging rules are used where the project has them). An unknown key is still read past.

## Names (contract)

`names.mjs` gains, each reading `acronym` from the settings at `--cwd` (default `.`):

- `names.mjs architect <vX.Y.Z>` → `ABC Architect · RC vX.Y.Z`
- `names.mjs builder <issue> "<topic>"` → `ABC Builder #12 · topic`, at most 60 characters
- `names.mjs integrator <vX.Y.Z>` → `ABC Integrator · vX.Y.Z`

`branch`, `title`, `release` and `manager` stay as they are.

## The role record, for any agent (contract)

- `role.mjs take <id> "<title>" [--agent <name>]`: the release role (the Integrator, or the release manager). `<id>` is any agent's own id: a Claude session id, or for Codex `codex-` and its thread id or title. `--agent` defaults to `claude`.
- `role.mjs architect <id> "<title>" [--agent <name>]`: records who the Architect is, so builders and other projects know whom to tell. It grants no shipping.
- `role.mjs show [--json]` prints both. `role.mjs drop` empties the release role and keeps the Architect.
- The file keeps its place (`roles/<owner>__<name>.json`) and gains `agent` and `architect`; a file from 0.9.0 still reads.

## The guard, for any agent (decided)

- A git `pre-push` hook, installed into a clone by `git-hook.mjs install --cwd . --data <dir>` (also `status`, `remove`), refuses a push to `main`, `develop` or `production` unless the environment variable `DEVKIT_ROLE` names the session holding the release role. The data folder is written into the hook when it is installed. It respects `core.hooksPath`, and where a `pre-push` the toolkit did not write is already there, it runs that one after its own instead of replacing it.
- The scripts the Integrator runs (`develop.mjs`, `finish.mjs`, `ship.mjs`, and `refresh.mjs --move`) take `--as <id>` and, in a `split` project, refuse unless `<id>` holds the role; they set `DEVKIT_ROLE` for their own pushes and for the project's `commands.ship` and `commands.patch`.
- Never `git push --no-verify`: it skips the hook, the only thing that stops an agent other than Claude.
- This is a guard against mistakes, not a lock: anyone can set the variable by hand, and the rules say never to.
- The Claude `PreToolUse` guard stays, for both ways of working; in a `split` project it lets the Integrator through and stops the Architect and every builder.
- The hook is installed only when a project moves over, so a project that has not moved is untouched.
- The session-start line says, in a `split` project: the acronym, who is the Architect, whether an Integrator holds the release role, and that this session never pushes the live branches unless it does.

## Pieces of work, start to ship

1. **An issue arrives.** The Architect places it: a release's milestone, or none (the backlog, ordered on the roadmap page). A different feature found while building is filed with no milestone and no label, without asking Jason first; the Architect places it.
2. **The Architect starts a builder** with `start-work.mjs`, giving the piece's short intent (`--intent <file>`, in place of a finished design), whether Jason looks before merge (`--looks before-merge` or `on-develop`, the default), and its own id (`--architect <id>`, read from the role record when left out). The Architect frames only what crosses pieces, and writes it down. `start-work.mjs` refuses a piece past the `builders` cap unless given `--over-cap`. The builder's title comes from `names.mjs builder`.
3. **The builder designs it with Jason** (`superpowers:brainstorming`), commits the design on its branch, writes the plan, and sends the Architect one note: plan ready. The Architect checks it against the design with a subagent and answers go, or what to change. Jason sees the plan only if it changes what he approved.
4. **It builds** test-first, inline or with subagents, parallel lanes or Codex jobs, starting its own dev servers on its own ports (`ports.mjs take`) whenever it needs one, and stopping them at hand-back.
5. **Codex jobs** (#28, decided): the builder session is the sidebar row for any Codex work it starts. It records each job on the board: `work.mjs job <branch> start --agent codex --task "<what>" [--log <file>] [--ref <codex id>]`, and `work.mjs job <branch> end [--ref <codex id>] [--result ok|failed]`. `work.mjs list`, the session-start line's in-flight count and the dashboard show a running job (agent, task, since, where its log is). Its hand-back note covers that work.
6. **Hand-back.** `hand-over.mjs` as now, plus a tested visual walkthrough (screenshots or a short page of what changed, each part marked "Review only" or "Decision needed"). Anything unfinished becomes a new issue before the hand-back, linked from the note; an issue is never shipped half done. A Codex builder hands back by pushing its branch and commenting on its issue with the same note.
7. **The Architect checks the hand-back** against the design with a subagent, then starts the Integrator (or tells the running one) when finished work waits.
8. **The Integrator** takes the release role, merges in its own checkout (`.claude/worktrees/integrate`, made by `develop.mjs` in a `split` project; the old `develop` folder is left alone), runs the whole check once per merge, pushes `develop`, and fast-forwards the live folder where the settings name one. The live folder only ever fast-forwards: when it cannot, the Integrator says why and leaves it. A hard merge conflict goes back to the piece's builder.
9. **The release.** One review pass (`/code-review` and `/security-review` with the designs in hand). A minor release asks Jason one line; on yes, `ship.mjs`. A patch (`ship.mjs --branch`) ships when it is green and tells him after.
10. **Closing**, always the same, no question: the release's builder sessions archived, the sweep here and on GitHub, the dashboard and roadmap page refreshed, a line to each Keep effort, the release role dropped. The Architect renames itself to the next release and archives the Integrator.

## Dependency work (decided)

Work on a dependency (the toolkit, a shared package, another of Jason's projects) goes to that project's Architect. The session that needs it files an issue in that repo (what is needed, why, a link back), links it from its own issue, and messages that Architect if its chat is open. It never edits the other project. The change comes back as that project's release; picking it up is a piece of its own. `/devkit:improve-toolkit` changes from "build it in a toolkit worktree" to "file it with the toolkit's Architect"; its "Shipping the toolkit" part moves to the Integrator's page.

## Works without Claude (decided)

- **Rules reach Codex** through a section of the project's `AGENTS.md`, between `<!-- devkit:start -->` and `<!-- devkit:end -->`, written by `refresh.mjs` beside the `CLAUDE.md` section (the file is made where there is none). It says where the toolkit is (the `nsb-dev-toolkit` folder beside the project, or `plugins/devkit` in the toolkit itself), what `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` mean when read as text (the toolkit's `plugins/devkit` folder, and `~/.claude/plugins/data/devkit-nsb`), the three roles, and that the live branches are pushed only by the toolkit's scripts run as the role holder. No personal path is written into it.
- **The guard** is the git hook above, which stops any agent.
- **The scripts** take any agent's id (`--as`, `role.mjs --agent`).
- **The skills** are packaged for Codex too: `plugins/devkit/.codex-plugin/plugin.json` (`"skills": "./skills/"`) and a marketplace at `.agents/plugins/marketplace.json`. Enabling it in Codex is one line in Codex's own config, on Jason's yes.
- **Acceptance:** a drill in which Codex alone takes the release role and ships a patch, on a throwaway repo with a local bare remote, GitHub steps dry-run, with `DEVKIT_DATA`-style `--data` pointing inside the throwaway folder. The drill is a script (`scripts/drill.mjs` or a test helper) that sets the repo up and checks the end state, so it can be run again with any agent.

## Moving a project over

The Architect's first run in a project whose `roles` is not `split` moves it. It takes the release role (`role.mjs take`), runs `refresh.mjs --move --as <id> --cwd . --data <dir>`, and drops the role (`role.mjs drop`). `--move` writes `roles: "split"` and the `acronym` into the settings, brings the `CLAUDE.md` section up and writes the `AGENTS.md` section, installs the git hook, records the Architect, commits on `develop` (or `main` where there is no `develop`) in one sentence, and pushes that commit itself as the role holder.

A moved project's `main` lags its `develop` until its next release ships. So the scripts read `origin/develop`'s settings when they say `roles: "split"` and the folder's own do not (`lib/project.mjs`'s `projectSettings`), and a page never tells a session to read its own folder's settings to decide which way it works: the start line says it. The old release manager session hands over and is archived by Jason. A fresh Architect starts from a short written brief: its issues, roadmap page, product decisions and open questions (decided).

## #27: asking rules out of the toolkit (picks 1A 2A 3A 4A)

- `/devkit:ask` keeps the how-to (the card's form, its sizes, a mockup from the project's own look) and gains a fourth size, a page of decisions in the toolkit's page look (the roadmap template's styles and drawing kit), decisions numbered, options lettered and drawn, the pick marked, answered in one line. Its first line says how to talk to Jason, and when and how many questions to ask, is his own instructions' to say. Its "Never" list keeps only what is about making the thing.
- `STANDARD.md`'s "Asking Jason" becomes one line under Sessions pointing to his own instructions and to `/devkit:ask`.
- The `CLAUDE.md` and `AGENTS.md` sections carry one line that defers: how to talk to Jason and ask him is his own instructions' to say, and they win; a session that does not have them asks one question at a time, with two to four lettered options and its pick; a plain go-ahead is one line, yes or no.
- Every asking rule goes (the README, `RELEASE.md`'s superpowers table, `start-feature`, the ask skill's description and "Never" list), with a test that fails if "one question at a time" comes back into a rule file other than those two sections. What stays is process: "don't ask again what the design settles", "speak to Jason only when he is needed", the roadmap check's refusal of ASCII art.

## Pages

- `STANDARD.md`: every session, both ways. Gains Roles (the table above, in short), the settings, dependency work, the guard for any agent, dev servers on own ports; loses Asking Jason, Levels and weight become "What a project has".
- `ARCHITECT.md`, `BUILDER.md`, `INTEGRATOR.md`: one page per role, in place of `RELEASE.md` and `WORK.md` for a `split` project. Each holds its rules and its superpowers table (brainstorming moves to the builder; writing-plans kept with no yes from Jason, the Architect's check instead; requesting-code-review is the Integrator's one pass).
- Skills: `/devkit:architect` (new; also the move-over), `/devkit:integrator` (new), `/devkit:start-feature` becomes the builder's start (from a brief: claim, title, then design), `/devkit:hand-over` (walkthrough, leftovers filed, Codex hand-back), `/devkit:improve-toolkit` (file with the toolkit's Architect), `/devkit:ask` (#27), `/devkit:refresh` (reads the page for its role), `/devkit:adopt` (brings a project in as `split`, no level or weight question), `/devkit:release-manager` (headed as the old way), `/devkit:cleanup`, `/devkit:dashboard`.
- `templates/claude-md-section.md`: the roles, no plan yes, the deferring asking line. A new `templates/agents-md-section.md`.

## Where each toolkit rule from the inventory goes

The inventory listed 40 rules for the toolkit. Each has a home; none is dropped.

| # | Rule, in short | Home |
|---|---|---|
| 1 | The toolkit governs shared practice; project rules readable by both agents | `STANDARD.md` opening; the `AGENTS.md` section |
| 2 | Roles named `<acronym> <role>` | `STANDARD.md` Roles; `names.mjs` |
| 3 | Architect plans, designs, briefs, reviews; never merges or ships | `ARCHITECT.md` |
| 4 | Builder owns one issue through hand-back; closes on merge | `BUILDER.md`; `INTEGRATOR.md` closing |
| 5 | Integrator holds the release role while it runs | `INTEGRATOR.md`; `role.mjs` |
| 7 | Read the issue and comments as evidence; search duplicates and shipped work first | `ARCHITECT.md` placing an issue; `BUILDER.md` step 1 |
| 8 | Resume the owner; related work queued there; decisions on GitHub | `ARCHITECT.md` (a piece's follow-up goes to its builder while open) |
| 9 | Builder title with no status | `STANDARD.md` Sessions; `names.mjs builder` |
| 10 | One status label | `STANDARD.md` Issues (unchanged) |
| 11 | Tell local, merged locally, merged upstream and shipped apart, by evidence | `STANDARD.md` Issues: the label and the board say it, read from git |
| 12 | Milestones are releases; the roadmap orders the backlog | `STANDARD.md` Issues; `ARCHITECT.md` |
| 14 | Severity, real impact and reproduction before scheduling | `ARCHITECT.md` placing an issue |
| 15 | Parallel work agreed first: ownership, dependencies, merge order, numbers | `ARCHITECT.md` |
| 16 | Report merges, blockers, deployments directly; no polling | `STANDARD.md` Sessions; a Codex builder's issue comment |
| 17 | Answer briefly, technically, honestly | Jason's own instructions (#27); the deferring line in both sections |
| 18 | Two to four options with a recommendation | Jason's own instructions; `/devkit:ask` |
| 19 | Batch desk decisions; one at a time on the phone | Jason's own instructions; `/devkit:ask` page size |
| 20 | Show visual choices before building, in real components | `/devkit:ask`; `BUILDER.md` prototype first |
| 21 | Decision pages take saved choices; review pages numbered, no comment boxes | `/devkit:ask` page size |
| 22 | Roadmap page form | `/devkit:roadmap` (unchanged) |
| 23 | Design yes, then plan yes | `BUILDER.md`: design yes kept, plan checked by the Architect (decided) |
| 24 | Prototype unfamiliar screens first; plans and lanes under `docs/superpowers/` | `BUILDER.md` |
| 25 | Test-first; prove failure and success; debug systematically | `BUILDER.md` superpowers table |
| 26 | Fix the pattern; finish agreed work before hand-back | `BUILDER.md` While you build |
| 27 | Fetch first; fast-forward only; never overwrite others' changes | `STANDARD.md` Branches (unchanged) |
| 28 | Work in the assigned worktree from `origin/develop`; leave the main checkout | `STANDARD.md` Branches; `BUILDER.md` |
| 29 | Authenticated git on Windows through Jason's login | each agent's own global instructions; the toolkit's scripts push only as the role holder |
| 30 | Stage explicit paths; one-sentence commits with `Reports: #n` | `STANDARD.md` Issues and commits (explicit paths added) |
| 34 | Builders start their own dev servers on free ports; stop only their own | `BUILDER.md`; `WORK.md` fixed too |
| 37 | Hand back branch, commits, checks, omissions, decisions, risks, a walkthrough | `/devkit:hand-over` |
| 38 | Tell review from decisions; show real results | `/devkit:hand-over` walkthrough marks |
| 39 | Rebase before hand-back; Codex pushes and comments | `/devkit:hand-over`; `BUILDER.md` |
| 40 | Read the diffstat before merging; look at unexpected deletions | `INTEGRATOR.md` |
| 41 | Whole check on combined code before pushing; reuse receipts; never rerun until green | `STANDARD.md` Checking (unchanged) |
| 42 | Review integrated behaviour against designs; one review pass; freeze during release | `INTEGRATOR.md` |
| 43 | Unfinished work split into new issues before shipping; never reopened | `BUILDER.md`; `/devkit:hand-over`; `INTEGRATOR.md` check before ship |
| 44 | Jason authorises the ship; version, tag, notes, production check, issues closed | `INTEGRATOR.md`; `ship.mjs` |
| 45 | Patches from `main`, back into `develop`; small, low-risk only | `STANDARD.md` Branches (unchanged) |
| 48 | Sweep only merged, unused worktrees; keep `develop`; refresh dashboard and Keep | `INTEGRATOR.md` closing |
| 49 | Remote Control on; refresh explicitly; change the toolkit centrally | `STANDARD.md` Sessions; dependency work |

## Pieces of this release

| Piece | Area | Waits on |
|---|---|---|
| A. Rules for the three roles (#27) | `plugins/devkit/*.md`, `skills/`, `templates/claude-md-section.md`, `README.md`, the skill tests | nothing |
| B. Settings, names and the role record for any agent | `scripts/lib/settings.mjs`, `scripts/lib/names.mjs`, `scripts/names.mjs`, `scripts/lib/role.mjs`, `scripts/role.mjs`, `templates/dev-toolkit.json`, their tests | nothing |
| C. The release role guarded for any agent | `hooks/`, a new `scripts/git-hook.mjs`, the pushes in `finish.mjs`, `ship.mjs`, `develop.mjs`, the session-start line | B |
| D. Builder briefs, Codex jobs on the board, the Integrator's checkout (#28) | `start-work.mjs`, `templates/work-brief.md`, `work.mjs`, `lib/work.mjs`, `dashboard.mjs`, `standing.mjs`, `develop.mjs`'s folder, `finish.mjs`'s live folder | B |
| E. Works with Codex alone | `refresh.mjs` (the `AGENTS.md` section and `--move`), `templates/agents-md-section.md`, the Codex packaging, the drill | A, B, C |

C and D both touch `finish.mjs` and `develop.mjs`: C only their pushes, D only their folders; the Integrator settles the clash.

## Not in this release

- Removing `RELEASE.md`, `WORK.md` and `/devkit:release-manager`: once every project has moved.
- A live folder at a fixed port as more than a path: held for later.
- A template and check for decision pages (#27's 3B): later, if pages come out uneven.
