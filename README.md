# nsb-dev-toolkit

Never Stop Building's development toolkit: a local Claude Code marketplace `nsb` holding one plugin, `devkit` (Node scripts, hooks and skills), in `plugins/devkit`.

- Every one of Jason's projects works the same way: the same branch, version, label and session names, an issue per piece of work, and the rules in pages, one per reader: `plugins/devkit/STANDARD.md` for every session, then one page per role.
- A project whose `roles` setting is `split` has three roles: a standing Architect (`ARCHITECT.md`) that plans with Jason and starts the work, one builder per piece (`BUILDER.md`) that designs it with him and builds it, and a short-lived Integrator (`INTEGRATOR.md`) that holds the release role, merges and ships. Any agent can hold a role: a git hook guards the live branches for Claude and Codex alike, and the rules reach Codex through the project's `AGENTS.md`.
- A project that has not moved keeps the release manager (`RELEASE.md`) and its work sessions (`WORK.md`) until it moves; a later release removes them.
- A project ships `light` (check, Jason's yes, its own ship command, see it live, tag, close the issues) or `full` (adds a milestone, one review pass and the project's staging rules); the toolkit never makes a project heavier.
- The whole check runs once, on the code that will ship, through `check.mjs`, which keeps a receipt so nobody runs it again on the same code; a work session runs only the tests for what it touched.
- In a managed project each finished piece lands on `develop` as it is handed over, merged and checked by the release manager, so new work is cut from a known good `origin/develop` at once and a release is `develop` going into `main`.
- A board of work in flight (`work.mjs`) shows every session who is working on what, before their first commit.
- Work starts at the Architect (the release manager where a project has not moved): Jason plans with it, it starts a session per piece of work, each piece is merged into `develop` as it comes back, checked, and `develop` ships on his yes, with release notes, then everything is swept up and the dashboard refreshed.

## Layout

    .claude-plugin/marketplace.json     the local marketplace "nsb", one plugin
    .claude/dev-toolkit.json            the toolkit's own settings: managed, light, checked with npm test
    plugins/devkit/
      .claude-plugin/plugin.json        the plugin's name and version
      STANDARD.md                       the rules every session follows
      BUILDER.md                        a builder's rules, from the first design question to the hand-back, and what it changes in superpowers
      ARCHITECT.md                      the Architect's rules: plans with Jason, places issues, starts and checks the builders
      INTEGRATOR.md                     the Integrator's rules: holds the release role, merges, ships on Jason's line, closes
      WORK.md                           a work session's rules in a project that has not moved: BUILDER.md's, with its differences
      RELEASE.md                        the release manager's rules in a project that has not moved, and what it changes in superpowers
      config.json                       the owner, the projects folder and "private", for new projects, and the shared NSB packages a project is checked against
      hooks/hooks.json                  which hook runs when
      hooks/session-start.mjs           the line every session starts with: level, shipping, release manager, work in flight, session id
      hooks/guard.mjs                   stops a push to main, develop or production, a merge or a ship command from any session but the release manager
      hooks/toolkit-update.mjs          empty: kept for sessions started before 0.8.0, whose hooks still run it
      scripts/audit.mjs                 where a project stands against the standard; only reads
      scripts/check.mjs                 runs the project's check once per state of the code and keeps a receipt
      scripts/cleanup.mjs               sweeps up worktrees and branches already on main or develop, or one finished piece; a dry run unless --apply
      scripts/dashboard.mjs             every project's standing as text and as one private page
      scripts/develop.mjs               makes the develop branch and the release manager's checkout of it; never pushes
      scripts/git-hook.mjs              the git pre-push hook that lets only the release role's holder push main, develop or production, for any agent
      scripts/finish.mjs                the Integrator (or the release manager) takes handed-over pieces into develop: merge, check, push, label, sweep
      scripts/hand-over.mjs             a work session's hand-over: rebase, commits checked, its tests, push, board, labels, the note's facts
      scripts/labels.mjs                makes the four status labels, and gives an issue one of them
      scripts/look.mjs                  where a project's look is written down (its design system page), kept in the data folder
      scripts/names.mjs                 branch, session, release and release manager names
      scripts/new-project.mjs           a new project in one step: folder, settings, first commit, GitHub repo, labels
      scripts/next-version.mjs          the next version from the repo's tags
      scripts/overlap.mjs               which other unfinished branches touch the same files; only reports
      scripts/ports.mjs                 a dev server port of its own for each folder, unique across every project
      scripts/refresh.mjs               brings a project's CLAUDE.md section up to the template, naming any line it would drop
      scripts/release-notes.mjs         what shipped since the last version, from the commits, as notes or data
      scripts/roadmap.mjs               where a project's roadmap page is, kept in the data folder, and whether a page keeps the form
      scripts/role.mjs                  who holds the release manager role
      scripts/ship.mjs                  the ship after Jason's yes: a release, a patch or a basics branch into main, checked, tagged, released
      scripts/standing.mjs              where one project stands: live, next, work in progress, what waits on Jason
      scripts/start-work.mjs            sets up a piece of work: branch, worktree, approved design, board entry, labels, brief
      scripts/work.mjs                  the board of work in flight: claim, hand-over, drop, list
      scripts/lib/address.mjs           one page address per project in the data folder: the roadmap's and the look's
      scripts/lib/base.mjs              a project's base: origin's develop where it has one, else origin's main
      scripts/lib/lanes.mjs             how far along a piece being built is, by its plan's lanes
      scripts/lib/main.mjs              whether a module is run as a command
      scripts/lib/names.mjs             the naming rules the scripts share
      scripts/lib/ports.mjs             the book of dev server ports, under a lock
      scripts/lib/project.mjs           a project's settings wherever a script runs: origin's develop's copy while main's name no develop
      scripts/lib/role.mjs              reading and writing the release manager role
      scripts/lib/run.mjs               runs a command and returns its output
      scripts/lib/section.mjs           the toolkit's CLAUDE.md section, and the lines a project's lacks of it
      scripts/lib/settings.mjs          reads and checks a project's .claude/dev-toolkit.json
      scripts/lib/work.mjs              reading and writing the board
      skills/start-feature/             a builder's start from its brief, or a piece in a basics project
      skills/hand-over/                 runs the touched tests, pushes the branch and hands it back with a walkthrough and one note
      skills/architect/                 the Architect's steps, moving a project over included
      skills/integrator/                the Integrator's steps, shipping the toolkit included
      skills/release-manager/           in a project that has not moved: plans the work with Jason, starts the sessions, takes the work back and ships
      skills/adopt/                     brings a project up to standard, or makes a new one
      skills/improve-toolkit/           files a change to the toolkit with the toolkit's Architect, from any project
      skills/cleanup/                   sweeps up finished worktrees and branches after a dry run and Jason's yes
      skills/dashboard/                 shows where every project stands and publishes the private page
      skills/roadmap/                   makes a project's one private roadmap page, in the form Jason approved, from its open issues
      skills/ask/                       how a question to Jason is made: a card, a mockup or a page of decisions
      skills/refresh/                   a running session re-reads the rules when Jason asks; it changes nothing
      templates/dev-toolkit.json        a project's settings file
      templates/claude-md-section.md    the rules written into a project's CLAUDE.md, for cloud sessions
      templates/agents-md-section.md    the rules written into a project's AGENTS.md, for Codex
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
