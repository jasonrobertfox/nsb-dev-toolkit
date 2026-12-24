# nsb-dev-toolkit

Never Stop Building's development toolkit: a local Claude Code marketplace `nsb` holding one plugin, `devkit` (Node scripts and skills), in `plugins/devkit`, and the side panel, `devkit-panel`.

- What Claude Code already does, the toolkit leaves to it: worktrees, pull requests, the Merge button, `/code-review`. The toolkit adds the release, the roadmap page, the side panel, and how a question is put to Jason.
- A project ships on Jason's "release" or "ship it": `ship.mjs` takes `develop` into `main`, versions, tags, deploys, writes the notes and closes the shipped issues.
- After a merge into `develop`, the side panel runs `finish.mjs --after-merge`: the live folder fast-forwarded, the preview restarted where needed, the issues labelled finished (not one the pull request is only `Part of: #n`), the board entry dropped, the branch deleted on GitHub.
- The board of work in flight (`work.mjs`, filled by `start.mjs`) and the status labels feed the panel and the roadmap page, numbered by issue, where Jason ticks work and sends it.

## Layout

    .claude-plugin/marketplace.json     the local marketplace "nsb"
    .agents/plugins/marketplace.json    the same marketplace for Codex, offering devkit
    .claude/dev-toolkit.json            the toolkit's own settings
    plugins/devkit/
      .claude-plugin/plugin.json        the plugin's name and version
      .codex-plugin/plugin.json         the same plugin for Codex: its skills folder, and the version ship.mjs keeps with Claude's
      config.json                       the owner and the projects folder
      hooks/codex.json                  Codex startup; Claude Code loads no hook
      hooks/codex-start.mjs             the line a Codex session starts with: project, session id, open release, work in flight
      scripts/cleanup.mjs               sweeps a finished piece's worktree and branches, for finish.mjs and a patch
      scripts/dashboard.mjs             every project's standing, which the side panel shows
      scripts/decisions.mjs             builds a page of decisions from a session's decisions file and templates/decisions.html
      scripts/develop.mjs               makes the release checkout, .claude/worktrees/release, at origin's develop
      scripts/finish.mjs                after a merge into develop (--after-merge, run by the side panel): live folder, preview, labels, board, branch
      scripts/labels.mjs                manages status labels separately from each issue's work type and project area
      scripts/live.mjs                  waits for the GitHub workflow run for the commit being shipped
      scripts/look.mjs                  where a project's look is written down (its design system page), kept in the data folder
      scripts/next-version.mjs          the next version from the repo's tags
      scripts/overlap.mjs               which other unfinished branches touch the same files; only reports
      scripts/ports.mjs                 a dev server port of its own for each folder, unique across every project
      scripts/release-notes.mjs         what shipped since the last version, from the commits, as notes or data
      scripts/roadmap.mjs               finds the roadmap, reports status and classification gaps, builds by area and checks the page
      scripts/ship.mjs                  the ship after Jason's yes: a release or a patch into main, tagged, released
      scripts/standing.mjs              where one project stands: live, next, work in progress, what waits on Jason
      scripts/work.mjs                  the board of work in flight: claim, hand-over, drop, list
      scripts/start.mjs                 a defined change's start: its branch, its session title, and its place on the board for the panel
      scripts/update.mjs                brings one project up to the toolkit by hand: its section of CLAUDE.md and AGENTS.md, and the old git hooks taken out
      scripts/lib/address.mjs           one page address per project in the data folder: the roadmap's and the look's
      scripts/lib/base.mjs              a project's base: origin's develop where it has one, else origin's main
      scripts/lib/lanes.mjs             how far along a piece being built is, by its plan's lanes
      scripts/lib/main.mjs              whether a module is run as a command
      scripts/lib/names.mjs             the naming rules the scripts share
      scripts/lib/own-issue.mjs         the issues a branch answers
      scripts/lib/page.mjs              what the page builders share: words as text, drawings checked and wrapped, a template filled
      scripts/lib/ports.mjs             the book of dev server ports, under a lock
      scripts/lib/project.mjs           a project's settings wherever a script runs: origin's develop's copy while main's name no develop
      scripts/lib/protected-push.mjs    DEVKIT_PUSH on the ship's pushes, for clones that still hold the old push hook
      scripts/lib/role.mjs              a repo's file name in the data folder, and what names an agent
      scripts/lib/run.mjs               runs a command and returns its output
      scripts/lib/settings.mjs          reads and checks a project's .claude/dev-toolkit.json
      scripts/lib/work.mjs              reading and writing the board
      scripts/lib/section.mjs           the toolkit's section of CLAUDE.md and AGENTS.md, filled for a project
      skills/start/                     a defined change: its issue, then start.mjs
      skills/update/                    brings a project up to the toolkit, by hand
      skills/release/                   a release or patch, run straight through on Jason's "release" or "ship it"
      skills/roadmap/                   makes a project's one private roadmap page, numbered by issue, and reads the ticks Jason sends
      skills/ask/                       how a question to Jason is made: a card, a mockup or a page of decisions
      templates/dev-toolkit.json        a project's settings file, as a reference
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

The whole check is `npm test`. Node runs files in parallel. Shipping and finishing each have several independent test files so their slowest scenarios can run at the same time.

For a real Git test, start with `tempRepo()` or `project()` from `test/helpers.mjs`. For another repeated setup, wrap its builder in `gitFixture`. Each worker builds the common history once per set of JSON arguments. Each case gets its own checkout, bare origin if present, and empty data directory if requested. Add linked worktrees **after** copying so their paths and state belong to one case.

## Check the plugin

    claude plugin validate "C:/Software Development/nsb-dev-toolkit/plugins/devkit"

Checked with Claude Code 2.1.92: validation passed with no warnings.

## To install (not yet run)

    claude plugin marketplace add "C:/Software Development/nsb-dev-toolkit"
    claude plugin install devkit@nsb
    claude plugin install devkit-panel@nsb

Then `claude plugin list` should show `devkit@nsb` and `devkit-panel@nsb`. The panel needs a Claude Code new enough to load a hooks module, so check it with that one: `claude plugin validate plugins/devkit-panel` and `claude plugin test plugins/devkit-panel`.

## For Codex

The same skills, for Codex: the marketplace `nsb` in `.agents/plugins/marketplace.json` offers `devkit`, whose `.codex-plugin/plugin.json` points at its skills. A project's rules reach Codex through the toolkit's section of its `AGENTS.md`. To turn it on, on Jason's yes:

    codex plugin marketplace add "<the toolkit's clone>"
    codex plugin add devkit@nsb

Codex keeps a copy of the plugin by version (`plugins/cache/nsb/devkit/<version>` in its home), which does not follow the clone. After each toolkit release, `codex plugin add devkit@nsb` again brings it up; `codex plugin marketplace upgrade` is only for marketplaces in git.

Review and trust the plugin's start hook in Codex after installation or a hook change. It reads the board from `DEVKIT_DATA` if set, otherwise from `~/.claude/plugins/data/devkit-nsb`.
