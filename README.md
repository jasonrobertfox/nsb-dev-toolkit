# nsb-dev-toolkit

Never Stop Building's development toolkit: a local Claude Code marketplace `nsb` holding one plugin, `devkit` (Node scripts, hooks and skills), in `plugins/devkit`.

- Every one of Jason's projects works the same way: the same branch, version, label and session names, an issue per change, and the rules in pages: `plugins/devkit/STANDARD.md` for every session, `BUILDER.md` for a work session, `ARCHITECT.md` for the Architect.
- Two kinds of session, and no release role. Jason starts a work session for each change he asks for; it finds or files the issue, works in its own worktree off `develop`, opens one pull request, and Jason merges it with the "Merge it" button the session offers, which runs `finish.mjs`. The Architect is one standing session he starts when he wants the roadmap, a release, "start #n" or a toolkit rollout; work never waits for it.
- A project ships as it does today, never heavier: a release starts only on Jason's "release", and only `ship.mjs` pushes `main`. A git hook guards the live branches for Claude and Codex alike, and the rules reach Codex through the project's `AGENTS.md`.
- Testing is local. A work session runs only the tests for what it touched and `/code-review` on its diff. At release, `check.mjs` runs the whole check including the production build once and keeps a receipt. On a push to `main`, the host installs cleanly, builds, runs any migrations and deploys.
- A board of work in flight (`work.mjs`) shows every session who is working on what, and the roadmap page, numbered by issue, lets Jason tick work and send it.

## Layout

    .claude-plugin/marketplace.json     the local marketplace "nsb", one plugin
    .agents/plugins/marketplace.json    the same marketplace for Codex, offering devkit
    .claude/dev-toolkit.json            the toolkit's own settings: managed, light, checked with npm test
    plugins/devkit/
      .claude-plugin/plugin.json        the plugin's name and version
      .codex-plugin/plugin.json         the same plugin for Codex: its skills folder, and the version ship.mjs keeps with Claude's
      STANDARD.md                       the rules every session follows
      BUILDER.md                        a work session's rules, from the issue to the merge, and what it changes in superpowers
      ARCHITECT.md                      the Architect's rules: Jason's front desk, the roadmap, starting sessions, the release
      config.json                       the owner, the projects folder and "private", for new projects, and the shared NSB packages a project is checked against
      hooks/hooks.json                  Claude Code startup, the toolkit-update notice, command guard and reply judge
      hooks/codex.json                  Codex startup and the same command guard
      hooks/session-start.mjs           the line every session starts with: the Architect, the open release, work in flight, session id, and old toolkit rules
      hooks/guard.mjs                   checks shell commands and blocks edits in the main checkout from Claude Code and Codex; carries the toolkit-update notice
      hooks/toolkit-update.mjs          tells a session once, at its next message or command, that the toolkit changed under it: re-read the rules
      hooks/pre-push.mjs                the git hook any agent meets: a push of main, develop or production goes only with DEVKIT_PUSH, which the toolkit's scripts set
      hooks/commit-msg.mjs              the git hook that refuses a commit message out of the one form: one plain sentence, its own Reports: #n
      scripts/audit.mjs                 where a project stands against the standard; only reads
      scripts/check.mjs                 runs the project's check once per state of the code and keeps a receipt
      scripts/cleanup.mjs               sweeps up worktrees and branches already on main or develop, or one finished piece; a dry run unless --apply
      scripts/dashboard.mjs             every project's standing as text and as one private page
      scripts/decisions.mjs             builds a page of decisions from a session's decisions file and templates/decisions.html
      scripts/develop.mjs               makes the release checkout, .claude/worktrees/release, at origin's develop
      scripts/git-hook.mjs              puts the push guard's git hook into a clone, says whether it is current, or takes it out
      scripts/finish.mjs                after a merge: live folder, preview, labels, board, branch; merges on "merge it"; --after-merge for one merged elsewhere
      scripts/hand-over.mjs             a work session's hand-over: up to develop, commits checked, its tests (or commands.related on the changed files), push, its pull request, what was dropped, the follow-ups Jason kept, labels
      scripts/labels.mjs                manages status labels separately from each issue's work type and project area
      scripts/live.mjs                  waits for the GitHub workflow run for the commit being shipped
      scripts/look.mjs                  where a project's look is written down (its design system page), kept in the data folder
      scripts/names.mjs                 branch, release and session names: the Architect's and a work session's
      scripts/new-project.mjs           a new project in one step: folder, settings, first commit, GitHub repo, labels
      scripts/next-version.mjs          the next version from the repo's tags
      scripts/overlap.mjs               which other unfinished branches touch the same files; only reports
      scripts/ports.mjs                 a dev server port of its own for each folder, unique across every project
      scripts/refresh.mjs               brings a project to the current form as one pull request it merges itself: develop, both sections, settings, the git hook
      scripts/release-notes.mjs         what shipped since the last version, from the commits, as notes or data
      scripts/roadmap.mjs               finds the roadmap, reports status and classification gaps, builds by area and checks the page
      scripts/rules.mjs                 every file a session loads as rules, and each line naming a retired thing or restating a section rule
      scripts/role.mjs                  who the Architect is, for any agent
      scripts/rollout.mjs               a toolkit release's rollout: refresh.mjs in every project on the toolkit, from the shipped code, and what stopped
      scripts/ship.mjs                  the ship after Jason's yes: a release or a patch into main, checked, tagged, released; the toolkit's then rolled out
      scripts/standing.mjs              where one project stands: live, next, work in progress, what waits on Jason
      scripts/start-work.mjs            starts a piece: renames the app's worktree branch, or makes one, claims it, labels it, says what else is under way
      scripts/work.mjs                  the board of work in flight: claim, hand-over, drop, list
      scripts/lib/address.mjs           one page address per project in the data folder: the roadmap's and the look's
      scripts/lib/base.mjs              a project's base: origin's develop where it has one, else origin's main
      scripts/lib/deploy.mjs            the deploy and build findings shared by audit and refresh --dry-run
      scripts/lib/lanes.mjs             how far along a piece being built is, by its plan's lanes
      scripts/lib/main.mjs              whether a module is run as a command
      scripts/lib/names.mjs             the naming rules the scripts share
      scripts/lib/own-issue.mjs         the own-issue check: each commit a branch brings, until pushed, keeps the form and reports only its issues
      scripts/lib/page.mjs              what the page builders share: words as text, drawings checked and wrapped, a template filled
      scripts/lib/ports.mjs             the book of dev server ports, under a lock
      scripts/lib/project.mjs           a project's settings wherever a script runs: origin's develop's copy while main's name no develop
      scripts/lib/protected-push.mjs    DEVKIT_PUSH on a push of main, develop or production made by one of the toolkit's scripts
      scripts/lib/retired.mjs           the one list of the things the toolkit retired, for the rules check
      scripts/lib/role.mjs              reading and writing the Architect's record
      scripts/lib/run.mjs               runs a command and returns its output
      scripts/lib/section.mjs           the toolkit's CLAUDE.md and AGENTS.md sections, and the lines a project's lack of them
      scripts/lib/sessions.mjs          the toolkit version each session started on, one small file per session, for the toolkit-update notice
      scripts/lib/settings.mjs          reads and checks a project's .claude/dev-toolkit.json
      scripts/lib/shell.mjs             reads a shell script for the commands it runs, never running it: for the deploy findings
      scripts/lib/work.mjs              reading and writing the board
      skills/start-feature/             a work session's start: the issue, the branch, the title, the claim
      skills/hand-over/                 /code-review, the pull request, the one message a piece ends in, and his merge
      skills/architect/                 the Architect's steps: placing issues, "start #n", the release, shipping the toolkit
      skills/adopt/                     brings a project up to standard, or makes a new one
      skills/improve-toolkit/           files a change to the toolkit with the toolkit's Architect, from any project
      skills/cleanup/                   sweeps up finished worktrees and branches after a dry run and Jason's yes
      skills/dashboard/                 shows where every project stands and publishes the private page
      skills/roadmap/                   makes a project's one private roadmap page, numbered by issue, and reads the ticks Jason sends
      skills/ask/                       how a question to Jason is made: a card, a mockup or a page of decisions
      skills/refresh/                   a running session re-reads the rules, and brings the project's sections up as a pull request
      templates/dev-toolkit.json        a project's settings file
      templates/deploy.yml              a deploy-only workflow to copy and adapt
      templates/claude-md-section.md    the rules written into a project's CLAUDE.md, for cloud sessions
      templates/agents-md-section.md    the rules written into a project's AGENTS.md, for Codex and any other agent
      templates/roadmap.html            the roadmap page's form: a whole sample page with its styles, drawing kit, ticks and send bar
      templates/decisions.html          a page of decisions' form: numbered cards, drawn options, Pick buttons, notes, Send to Claude
    plugins/devkit-panel/               the development standing as a panel beside the chat (its own README says how it works)
    test/                               Node tests grouped by module and behaviour, plus shared Git fixtures

## Confirming a deploy

Shipping reads deployment commands from the code being shipped. If the main checkout has local edits, it stays at its current commit. The commands run in the checked release or patch worktree under `.claude/worktrees/`. Fresh patch worktrees with an npm lockfile run `npm ci` before the check.

In `.claude/dev-toolkit.json`, set `commands.live` to a project check, or leave it null to skip verification. For a GitHub Actions workflow triggered by a push, use the path to the installed toolkit, for example

    node "C:/Software Development/nsb-dev-toolkit/plugins/devkit/scripts/live.mjs" workflow deploy.yml

`ship.mjs` passes the full version commit in `DEVKIT_SHIP_SHA` and the deploy branch in `DEVKIT_SHIP_BRANCH`. That branch is main unless the project's ship or patch command promotes the same commit to its configured production branch.

The helper checks every five seconds for up to two minutes for that push to appear. It then watches the matching run to completion and requires a successful conclusion. A timeout or failure leaves the push in place and stops before tagging, publishing or closing anything.

## Test

Run the files for the change. For example, run all the shipping scenarios with

    node --test "test/ship*.test.mjs"

The whole check runs `npm test` through `check.mjs`. Node runs files in parallel. Shipping, cleanup and finishing each have several independent test files so their slowest scenarios can run at the same time.

For a real Git test, start with `tempRepo()` or `project()` from `test/helpers.mjs`. For another repeated setup, wrap its builder in `gitFixture`. Each worker builds the common history once per set of JSON arguments. Each case gets its own checkout, bare origin if present, and empty data directory if requested. Add linked worktrees, hooks and receipts **after** copying so their paths and state belong to one case.

## Check the plugin

    claude plugin validate "C:/Software Development/nsb-dev-toolkit/plugins/devkit"

Checked with Claude Code 2.1.92: validation passed with no warnings.

## To install (not yet run)

    claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"
    claude plugin install devkit@nsb
    claude plugin install devkit-panel@nsb

Then `claude plugin list` should show `devkit@nsb` and `devkit-panel@nsb`. The panel needs a Claude Code new enough to load a hooks module, so check it with that one: `claude plugin validate plugins/devkit-panel` and `claude plugin test plugins/devkit-panel`.

## For Codex

The same skills, for Codex: the marketplace `nsb` in `.agents/plugins/marketplace.json` offers `devkit`, whose `.codex-plugin/plugin.json` points at its skills. A project's rules reach Codex through the toolkit's section of its `AGENTS.md`, which `refresh.mjs` writes. To turn it on, on Jason's yes:

    codex plugin marketplace add "<the toolkit's clone>"
    codex plugin add devkit@nsb

Codex keeps a copy of the plugin by version (`plugins/cache/nsb/devkit/<version>` in its home), which does not follow the clone. After each toolkit release, `codex plugin add devkit@nsb` again brings it up; `codex plugin marketplace upgrade` is only for marketplaces in git.

Review and trust the plugin hooks in Codex after installation or a hook change. At startup Codex reads the Architect and active work from `DEVKIT_DATA` if set, otherwise from `~/.claude/plugins/data/devkit-nsb`. It uses the same `codex-<thread id>` as the work board. Both clients run the command guard. Only Claude Code runs the reply judge.

For Codex patches the guard checks every file, including both paths of a move. If any path would edit a managed project's main checkout, the guard stops the entire patch and names the file.
