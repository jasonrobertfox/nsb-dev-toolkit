# nsb-dev-toolkit

Never Stop Building's development toolkit: a local Claude Code marketplace `nsb` holding one plugin, `devkit` (Node scripts, hooks and skills), in `plugins/devkit`.

- Every one of Jason's projects works the same way: the same branch, version, label and session names, an issue per piece of work, and the rules in pages, one per reader: `plugins/devkit/STANDARD.md` for every session, then one page per role.
- Three roles: a standing Architect (`ARCHITECT.md`) that plans with Jason and starts the work, one builder per piece (`BUILDER.md`) that designs it with him and builds it, and a short-lived Integrator (`INTEGRATOR.md`) that holds the release role, merges and ships. With one piece at a time and nothing live, the Architect holds all three. Any agent can hold a role: a git hook guards the live branches for Claude and Codex alike, and the rules reach Codex through the project's `AGENTS.md`.
- A project moves over once, and its `roles` setting then says `split`; until then it works under its old release manager, which is promoted to Architect (`/devkit:release-manager`) and moves it.
- A project ships as it does today, never heavier: its own ship command, a milestone per release, one review pass, and its staging rules and rollback where it has them.
- The whole check runs once, on the code that will ship, through `check.mjs`, which keeps a receipt so nobody runs it again on the same code; a builder runs only the tests for what it touched.
- Each finished piece goes into `develop` as it is handed back, merged and checked by the Integrator, so new work is cut from a known good `origin/develop` at once and a release is `develop` going into `main`.
- A board of work in flight (`work.mjs`) shows every session who is working on what, before their first commit.

## Layout

    .claude-plugin/marketplace.json     the local marketplace "nsb", one plugin
    .agents/plugins/marketplace.json    the same marketplace for Codex, offering devkit
    .claude/dev-toolkit.json            the toolkit's own settings: managed, light, checked with npm test
    plugins/devkit/
      .claude-plugin/plugin.json        the plugin's name and version
      .codex-plugin/plugin.json         the same plugin for Codex: its skills folder, and the version ship.mjs keeps with Claude's
      STANDARD.md                       the rules every session follows
      BUILDER.md                        a builder's rules, from the first design question to the hand-back, and what it changes in superpowers
      ARCHITECT.md                      the Architect's rules: plans with Jason, places issues, starts and checks the builders
      INTEGRATOR.md                     the Integrator's rules: holds the release role, merges, ships on Jason's line, closes
      config.json                       the owner, the projects folder and "private", for new projects, and the shared NSB packages a project is checked against
      hooks/hooks.json                  which hook runs when
      hooks/session-start.mjs           the line every session starts with: whether the project has moved, the Architect, the release role, work in flight, session id
      hooks/guard.mjs                   stops a push to main, develop or production, a merge or a ship command from any session but the release role's holder
      hooks/pre-push.mjs                the git hook any agent meets: in a moved project only the release role's holder pushes main, develop or production
      hooks/toolkit-update.mjs          empty: kept for sessions started before 0.8.0, whose hooks still run it
      scripts/audit.mjs                 where a project stands against the standard; only reads
      scripts/check.mjs                 runs the project's check once per state of the code and keeps a receipt
      scripts/cleanup.mjs               sweeps up worktrees and branches already on main or develop, or one finished piece; a dry run unless --apply
      scripts/dashboard.mjs             every project's standing as text and as one private page
      scripts/drill.mjs                 a throwaway moved project with a patch to ship, and a check of the end state: proves any agent can ship alone
      scripts/develop.mjs               makes the develop branch and the Integrator's checkout of it
      scripts/git-hook.mjs              puts the push guard's git hook into a clone, says whether it is current, or takes it out
      scripts/finish.mjs                the Integrator takes handed-over pieces into develop: merge, check, push, label, sweep
      scripts/hand-over.mjs             a work session's hand-over: rebase, commits checked, its tests, push, board, labels, the note's facts
      scripts/labels.mjs                makes the four status labels, and gives an issue one of them
      scripts/look.mjs                  where a project's look is written down (its design system page), kept in the data folder
      scripts/names.mjs                 branch, release and session names: the Architect's, a builder's and the Integrator's
      scripts/new-project.mjs           a new project in one step: folder, settings, first commit, GitHub repo, labels
      scripts/next-version.mjs          the next version from the repo's tags
      scripts/overlap.mjs               which other unfinished branches touch the same files; only reports
      scripts/ports.mjs                 a dev server port of its own for each folder, unique across every project
      scripts/refresh.mjs               brings a project's CLAUDE.md section, and a split project's AGENTS.md section, up to the templates, naming any line it would drop; --move moves a project to Architect, builders and Integrator
      scripts/release-notes.mjs         what shipped since the last version, from the commits, as notes or data
      scripts/roadmap.mjs               where a project's roadmap page is, kept in the data folder, and whether a page keeps the form
      scripts/role.mjs                  who holds the release role, and who is the Architect, for any agent
      scripts/ship.mjs                  the ship after Jason's yes: a release, a patch or a basics branch into main, checked, tagged, released
      scripts/standing.mjs              where one project stands: live, next, work in progress, what waits on Jason
      scripts/start-work.mjs            sets up a piece of work: branch, worktree, approved design, board entry, labels, brief
      scripts/work.mjs                  the board of work in flight: claim, hand-over, drop, list
      scripts/lib/address.mjs           one page address per project in the data folder: the roadmap's and the look's
      scripts/lib/base.mjs              a project's base: origin's develop where it has one, else origin's main
      scripts/lib/lanes.mjs             how far along a piece being built is, by its plan's lanes
      scripts/lib/main.mjs              whether a module is run as a command
      scripts/lib/names.mjs             the naming rules the scripts share
      scripts/lib/own-issue.mjs         the own-issue check: each commit a branch brings reports only the issues it answers
      scripts/lib/ports.mjs             the book of dev server ports, under a lock
      scripts/lib/project.mjs           a project's settings wherever a script runs: origin's develop's copy while main's name no develop
      scripts/lib/protected-push.mjs    DEVKIT_PUSH on a push of main, develop or production made by one of the toolkit's scripts
      scripts/lib/role.mjs              reading and writing the release role and the Architect
      scripts/lib/run.mjs               runs a command and returns its output
      scripts/lib/section.mjs           the toolkit's CLAUDE.md and AGENTS.md sections, and the lines a project's lack of them
      scripts/lib/settings.mjs          reads and checks a project's .claude/dev-toolkit.json
      scripts/lib/work.mjs              reading and writing the board
      skills/start-feature/             a builder's start from its brief; other work goes to the Architect
      skills/hand-over/                 runs the touched tests, pushes the branch and hands it back with a walkthrough and one note
      skills/architect/                 the Architect's steps, moving a project over included
      skills/integrator/                the Integrator's steps, shipping the toolkit included
      skills/release-manager/           promotes a release manager session to its project's Architect, moving the project over
      skills/adopt/                     brings a project up to standard, or makes a new one
      skills/improve-toolkit/           files a change to the toolkit with the toolkit's Architect, from any project
      skills/cleanup/                   sweeps up finished worktrees and branches after a dry run and Jason's yes
      skills/dashboard/                 shows where every project stands and publishes the private page
      skills/roadmap/                   makes a project's one private roadmap page, in the form Jason approved, from its open issues
      skills/ask/                       how a question to Jason is made: a card, a mockup or a page of decisions
      skills/refresh/                   a running session re-reads the rules when Jason asks; it changes nothing
      templates/dev-toolkit.json        a project's settings file
      templates/claude-md-section.md    the rules written into a project's CLAUDE.md, for cloud sessions
      templates/agents-md-section.md    the rules written into a split project's AGENTS.md, for Codex and any other agent
      templates/work-brief.md           the brief a work session starts from
      templates/roadmap.html            the roadmap page's form: a whole sample page with its styles and drawing kit
    plugins/devkit-panel/               the development standing as a panel beside the chat (its own README says how it works)
    test/                               one test file per module, run with npm test

## Test

    npm test

## Check the plugin

    claude plugin validate "C:/Software Development/nsb-dev-toolkit/plugins/devkit"

Checked with Claude Code 2.1.92: validation passed with no warnings.

## To install (not yet run)

    claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"
    claude plugin install devkit@nsb
    claude plugin install devkit-panel@nsb

Then `claude plugin list` should show `devkit@nsb` and `devkit-panel@nsb`. The panel needs a Claude Code new enough to load a hooks module, so check it with that one: `claude plugin validate plugins/devkit-panel` and `claude plugin test plugins/devkit-panel`.

## For Codex

The same skills, for Codex: the marketplace `nsb` in `.agents/plugins/marketplace.json` offers `devkit`, whose `.codex-plugin/plugin.json` points at its skills. A project's rules reach Codex through the toolkit's section of its `AGENTS.md`, which `refresh.mjs` writes in a project whose roles are split. To turn it on, on Jason's yes:

    codex plugin marketplace add "<the toolkit's clone>"
    codex plugin add devkit@nsb

Codex keeps a copy of the plugin by version (`plugins/cache/nsb/devkit/<version>` in its home), which does not follow the clone. After each toolkit release, `codex plugin add devkit@nsb` again brings it up; `codex plugin marketplace upgrade` is only for marketplaces in git.
