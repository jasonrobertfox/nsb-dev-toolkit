# Changelog

## Next

A release closes only the issues labelled `finished` (#128). Until now it closed every issue its commits named, unfinished ones included. The others stay open and are listed at the end, and `ship.mjs --dry-run` lists both beforehand. The label comes off as the issue closes, so one reopened later stays open until it is marked again. Work that leaves some of its issue undone says `Part of: #n` in place of `Reports: #n`, and `finish.mjs` does not label that issue finished. A patch still closes the issues it reports.

## 0.16.0

The ship decides what it ships from the commits since the last version, not from issue numbers: broad work on `develop` with no issue is versioned and released like any other, and its version commit names the issues it has, if any. With nothing new since the last version it stops before it touches a file, a tag on the current commit included, so no half-written version is left behind.

## 0.15.0

A release runs the project's full check again, on exactly the code that ships, and stops before anything is pushed when it fails. `ship.mjs --no-check` skips it: a judgment for an internal tool when the change is small and its own tests passed, never for what people outside NSB use.

## 0.14.0

The toolkit is stripped to what Claude Code does not already do (#119): the release, the roadmap page, the side panel, the asking skill and the ship. The rule pages, the hooks, start-feature, hand-over, refresh, the rollout and the audit are gone.

- **A defined change** gets an issue, searched for first, and `/devkit:start` (`start.mjs`): its branch `<type>/<issue>-<few-words>`, its session title and its place on the board for the panel. Broad or exploratory work happens straight on `develop`.
- **A project is brought up by hand** with `/devkit:update` (`update.mjs`): its section of `CLAUDE.md` and `AGENTS.md` written from the templates and pushed to `develop`, and the toolkit's old git hooks taken out of its clone. A release no longer rolls out by itself.
- **No git hooks:** the push guard and the commit message check are gone.

## 0.13.0

The reply judge and the guard hook are gone (#120). No hook checks a reply or stops a command any more; the git `pre-push` hook still refuses a push of `main`, `develop` or `production` outside the toolkit's scripts.

There is no Architect (#120). Any session runs a release or a patch with `/devkit:release`, on Jason's "release" or "ship it", straight through. `ARCHITECT.md`, the architect skill, `role.mjs` and the Architect's record are gone, and the start line, the names script, the dashboard and the update notice no longer name one.

Less process on every change (#120). A builder brainstorms and plans with Jason only for a fundamental change; otherwise it builds, test-first, and shows him the result. Issues keep their duplicate search but lose their type and area labels, and a builder no longer claims its work or checks overlaps. `/code-review` and `/security-review` run only when Jason asks. The commit hook refuses only a missing `Reports: #n` line and closing words, the push hook guards only `main`, `develop` and `production`, and the ship runs no test suite.

## 0.12.0

Seven values head the standard, and a work session's chat carries the work, not its own process (#102, #98). Every rule serves one of them, and a rule that serves none goes: fail fast is better than over-optimizing; be thorough, do the right thing, not the easy thing; keep things simple; product first, avoid metawork; leave less than you found: a piece shrinks the pile; fix the pattern: everywhere it occurs, once; finish or say no: nothing parked half done. They stand at the top of `STANDARD.md` and of the section every project's `CLAUDE.md` and `AGENTS.md` carries, so every session reads them.

- **Process stays out of chat** (#98). A work session's chat carries the drawn design, the result running, Jason's decisions and "Merge it". Its own steps (issue, branch, claim, review, pull request, merge, git) show in its title, the board and the roadmap page, and come up in chat only when one fails or collides. When Jason raises process, the session talks process with him. A test fails any page, skill or section a builder reads that tells it to speak to Jason without a failure, a collision or his asking.
- **Nothing is filed without Jason's keep** (#102). What a builder finds is broken, and fixed in the piece; a matter of taste, dropped and noted in the pull request (`hand-over.mjs --dropped`); or worth a talk, put to Jason once at the end as a short list he answers "file it" or "let it go". `hand-over.mjs --follow-up` files only what he kept, and what he leaves unanswered at his merge is let go. The same holds for `/code-review` findings and the Architect's release. A piece ends in one message: the result running, that list and "Merge it". Each project's Architect brings its open follow-ups to Jason once, keep or close.
- **The reply judge no longer orders a session to act or decide** (#101). It is three loose rules, read whole and in context, holding a reply only on a plain miss: Options (a call that is Jason's comes with ideas and a pick, and is never answered for him), Shown (a screen, layout, flow or decision tree is drawn, with few words on top) and Whole (a fix or plan says where else, the full fix's size and what exists). Each fix asks only for better wording: a session answers it by rewording, never by deciding, starting, filing or sending anything, and what was put to Jason stays his. The standard adds that a session goes ahead on an obvious next step that destroys nothing, or on what Jason just asked for (a pull request, a server), and asks first before anything he cannot reverse.
- **Jason names the version** (#106). A release still takes the next minor and a patch the next patch, unless Jason names the version: `ship.mjs --version vX.Y.Z` ships exactly that, a major release included, and closes the milestone of that name. It refuses only a number not in `vX.Y.Z` form and one already tagged on origin.
- **The side panel follows the thread's project** (#104). A thread's project is the toolkit project whose GitHub repository is the thread's own, else the one whose folder holds it, and only that one is drawn in full. A thread in no toolkit project, such as an app thread in its scratch folder, no longer opens the panel by itself; `/standing` still opens it there.
- **"Merge it"** (#90). A hand-over ends with a "Merge it" button in the session's next-step box. On it, or Jason's words "merge it", the session runs `finish.mjs`, which merges and runs the after-steps; on "Fix merge conflicts" it hands over again first. A pull request merged elsewhere still gets its after-steps from `finish.mjs --after-merge`, run by the side panel and the Architect's start. The reply judge lets a reply offering "Merge it" stop.
- **Toolkit releases roll out by themselves** (#91). A toolkit release reaches every project and every open session by itself. Shipping the toolkit runs `rollout.mjs`, which refreshes each project on the toolkit from the shipped code as a pull request it merges itself. A project stops only on lines it wrote, and those are listed. A session open when the toolkit changes is told once, at its next message or command, to re-read `STANDARD.md` and its page. The guard carries that notice, so it reaches sessions opened before this release too. The start line says when a main checkout's sections lag `develop` until the project's next release.
- **The Architect starts work in the turn Jason typed** (#108). On his typed "start #n", or his pick of an option for a change, it starts the session in that same turn, with no second "start it?". On any other turn it puts up no card and explains nothing; its reply ends "Say go and #n starts."
- **A shorter standard** (#108). Every rule was swept against the values. What only project set-up, a sweep, the Architect or the toolkit's own repository needs moved to the pages that use it: `/devkit:adopt`, `/devkit:cleanup`, `ARCHITECT.md` and the toolkit's own `CLAUDE.md` and `AGENTS.md`. A builder reads 3,124 words, under the 3,150 cap again.
- **A drawing's button says it only fills the message box** (#109). A button in an inline drawing puts its text in Jason's message box and sends nothing. A drawing now says so under its buttons and again after a press, and his own words are asked for in chat, never in a drawing.
- **Hand-over finishes a pushed branch with old long commit lines** (#89). A commit's message is held to the form only until it is pushed: `hand-over.mjs` checks only the commits origin does not have yet, and `finish.mjs` checks none.
- **The standing names the session, not GitHub** (#85, #93). A piece waiting on Jason's merge or look is named by the session holding it, where its "Merge it" button is, in the dashboard, the standing page and a project's own standing text; the page no longer links it to GitHub. A long session title is cut there as an issue's title is.
- **The sections say a patch is cut from `origin/main`** (#86), and that `hand-over.mjs` brings a branch up to its base. The lines they replace are listed as retired, so refresh replaces them by itself.
- **The audit reads at `origin/develop`** (#95), as refresh does: sections, rules and dropped settings keys. A project refreshed on `develop` no longer shows old lines in the audit or the Architect's ship line. The start line finds `develop` the same way.
- **Refresh's rules check** reads tracked files at `origin/develop`, as refresh writes them, not the main checkout's copies on `main` (#87).
- **Refresh no longer stops** on a section line the template wrote with a project value since changed, such as an older check command.
- `refresh.mjs --json` prints its result as one object, for the rollout.

## 0.11.1

The app's Merge button shows for every work session's pull request (#83). The app tracks the branch a session started on, and `start-work.mjs --here` renames it, so the app never linked the pull request and Jason was sent to GitHub. The hand-over now binds the pull request to its session and offers the app's merge first. A click on a pull request waiting on his merge, in the panel, opens the session holding it, and the Architect names that session, never a GitHub link.

## 0.11.0

The lighter workflow, for every project (#48). Jason starts work by saying what he wants, a work session carries it to a pull request, he merges with the app's Merge button, and a release happens only on his "release". There is no Integrator and no release role.

- **Work sessions.** A session asked for a change finds or files its issue, names its branch in the app's own worktree (`start-work.mjs --here`), claims it, says in a line what else is under way, shows Jason pictures, builds test-first, runs `/code-review` and hands over with `hand-over.mjs`, which checks every commit, pushes and opens the pull request into `develop`. Follow-ups are filed as linked issues (`--follow-up`). A question or talk about an idea files nothing. A session asked for a change in the main checkout moves into a worktree first.
- **Merging.** Jason presses the app's Merge button; the panel then runs `finish.mjs --after-merge` (labels, board, live folder, dev preview restart, branch delete). `finish.mjs` still merges by command for an agent without the app. A branch merges only when every commit reports its own issues (#46); a merge commit from the base passes (#43). Merged sessions are archived by the app (#47).
- **One way for every project.** Every project has `develop` (the default branch on GitHub) and `main` (live). The `roles`, `level` and `shipping` settings, `--as`, the release role, `refresh.mjs --move`, intents and briefs are gone.
- **The Architect** is one standing session Jason starts when he wants the roadmap, "start #n", a release or a rollout; work never waits on it. On "start #n" it starts a work session and detaches it.
- **Guards.** A git pre-push hook lets `main`, `develop`, `production` and piece branches be pushed only by the toolkit's scripts; a commit-msg hook keeps every message to one sentence of at most 100 characters with its `Reports: #n` line; the Claude guard refuses a raw `gh pr merge` and edits in the main checkout, and Codex's patches in the main checkout too (#72).
- **Releases and deploys.** The whole check runs once, at the release, and now takes about 2 minutes (#40). `ship.mjs` waits for the deploy run of the exact commit before it tags or closes anything (#49), ships from a clean folder (#42), and a patch's draft pull request into `main` closes when it ships. For one developer the deploy only builds, migrates and deploys; the audit flags anything more (#50, #60).
- **Refresh.** `refresh.mjs --pr` brings a project current as one pull request it merges itself, shows its whole plan in a dry run, and replaces old toolkit text by itself (#57). `rules.mjs check` names retired rules in every file a session loads, memory notes included; the session-start line says when a project is on the old rules.
- **The roadmap and the panel.** The roadmap is numbered by issue, shows each item's live status, crosses off merged work, and lets Jason tick items and send them (#44); issues carry a type and an area (#51); `roadmap.mjs build` and `decisions.mjs build` make the pages from their templates, and pages of decisions are answered on the page (#52). The panel shows the project you are in, sorted by what waits on you, with live progress per piece (#39).
- **Rules.** Milestones mean a release, never priority (#45). Fix forward; consider every request whole; settle the model before building and split an issue that grows (#53). A Stop hook checks each reply against Jason's most-repeated rules (#55). The board is shared with Codex (#68), retired skills are gone (#70), and hand-over runs the project's tests for changed files (#52, #66).

## 0.10.1

The side panel leaves no notes in a session. Projects have nothing to do.

- It opens itself only in a session with a surface, so a session started in the background no longer gets a `no-surface` note; a desktop that joins later still gets it.
- Every string it draws from outside (the dashboard's reading, an error from a failed reading, other sessions' words) loses its control characters in one place, so an escape sequence can no longer make Claude Code refuse the panel.

## 0.10.0

Every project works with a standing Architect, a builder session per piece and a short-lived Integrator, and any agent can hold any role: Claude or Codex. A project changes only when it moves over: its release manager is promoted to Architect, which moves it with one command. Until then a project works as it did.

- Three role pages in place of `WORK.md` and `RELEASE.md`, which are gone: `ARCHITECT.md` (plans with Jason, places every issue in a release or the backlog, writes each piece's short intent, starts the builders and the Integrator, checks each plan and hand-back against its design with a subagent; never merges or ships), `BUILDER.md` (one session per piece, from designing it with Jason to the hand-back, starting its own dev servers; it may hand tasks to Codex) and `INTEGRATOR.md` (holds the release role while it runs, merges in its own checkout, runs the whole check, ships, closes). With one piece at a time and nothing live, the Architect holds all three. New skills `/devkit:architect` and `/devkit:integrator`; `/devkit:release-manager` now promotes a release manager to Architect.
- Jason is asked only about a feature's design, a look at a screen, and one line to ship a minor release. A patch ships when it is green. No plan yes (the Architect's check stands in), no closing question, no process question. No role requires a model. How to ask Jason is his own instructions' to say (#27): `/devkit:ask` keeps the how-to and gains a page of decisions.
- Names come from a project's acronym: "ABC Architect · RC v1.2.0", "ABC Builder #12 · topic", "ABC Integrator · v1.2.0", with no status in a title. `names.mjs architect|builder|integrator`.
- New settings, each optional: `roles` (`split` once a project has moved), `acronym`, `builders` (the cap on open pieces, 3 by default) and `liveFolder`, which only ever fast-forwards to checked `develop`. A moved project's settings are read from `origin/develop` until its next release reaches `main`.
- The release role is guarded for any agent: a git pre-push hook (`git-hook.mjs install|status|remove`) refuses a push to `main`, `develop` or `production` unless it comes from the role's holder through the toolkit's scripts, run with `--as <id>` (`develop.mjs`, `finish.mjs`, `ship.mjs`, `refresh.mjs --move`). The role record takes any agent's id and records the Architect too (`role.mjs take|architect|show|drop`).
- Works without Claude: `refresh.mjs` writes a toolkit section into a moved project's `AGENTS.md`, `refresh.mjs --move` moves a project over in one command, and the skills are packaged for Codex (`.codex-plugin/plugin.json` and the `nsb` marketplace in `.agents/plugins/marketplace.json`). `drill.mjs setup|check` sets up a throwaway project in which an agent alone takes the release role and ships a patch; Codex alone passed it.
- Work handed to Codex or another agent is tracked (#28): `work.mjs job <branch> start|end` records it on the piece's board entry, and the start line, the standing, the dashboard, the hand-over note and the side panel show it.
- `start-work.mjs` starts a piece from the Architect's intent (`--intent`), says when Jason looks (`--looks`), names the Architect, and keeps to the cap (`--over-cap`). The Integrator merges in its own checkout, `.claude/worktrees/integrate`, so a live app folder is never a merge bench.
- The side panel leads each card with its builder's title, shows the Architect and the Integrator, and shows Codex jobs under the builder that started them.
- Dependency work goes to that project's Architect as an issue; `/devkit:improve-toolkit` files it with the toolkit's Architect. A change to the toolkit works the same under Claude Code and Codex.

## 0.9.0

Every project's roadmap takes one form, the "Outstanding work" page Jason approved, made by a skill. Projects have nothing to do.

- New skill: `/devkit:roadmap`, for "make a roadmap", "outstanding work", "what's left" or "plan the next release". It gathers a project's open issues, milestones, standing and latest release, and publishes one private page: status tiles, the release just shipped, every open item numbered so Jason can answer by its number, each with a small drawing, and a proposal for the next release. A project keeps one page: making it again publishes a new version of the same one.
- New template: `templates/roadmap.html`, a whole sample page with its styles, both color schemes and its drawing kit.
- `roadmap.mjs check <file>` names every way a page has left the form, before it is published. It changes nothing.
- The release manager makes and updates a project's roadmap with the skill.

## 0.8.0

A finished piece is closed as it comes in, each session reads only its own rules, and handing over, finishing a piece and shipping are one command each. Projects have nothing to do: a project's settings no longer name a toolkit version, no session is told a project is behind, and each project's `CLAUDE.md` section and status labels are brought up by its release manager at the start of its next release, on `develop`.

- The status labels are `planned`, `building`, `to-look` and `finished`; `handed-over` and `in-release` are gone, and `labels.mjs ensure` moves a repo off them. A piece on `develop` and checked is finished: the release manager labels it, archives its session, removes its worktree, port and branches (`cleanup.mjs --branch`), and says "#n finished.". The sweep takes a piece's `.superpowers` folder with its worktree.
- Sessions keep quiet. A work session hands over by itself when its plan is done, and its hand-over note is its only message to any session. A running session is no longer told the toolkit changed. `start-work.mjs` names the files a piece shares with other work and goes on.
- The release manager coordinates and plans. It changes a project's files only to resolve a merge, to fix what the whole check or the review pass finds, to bring the `CLAUDE.md` section up and to write a release's version. Every release, light or full, gets one review pass before "Ready to release?".
- Each folder has its own dev server port (`ports.mjs`, 4100 to 4899), so projects and pieces run side by side; a project that sets `devServer.oneAtATime` keeps one. A managed project has one preview, from its develop checkout or its `preview` address. `roadmap.mjs` and `look.mjs` keep where a project's roadmap and its look are written down.
- A mockup of a screen is made on the design canvas in the project's own look, an existing screen copied and then changed; something new is prototyped in the project's code by its work session before the plan (`skills/ask/mockups.md`).
- The standard is three pages: `STANDARD.md` for every session, `WORK.md` for a work session and `RELEASE.md` for the release manager, each rule in one place, each with a table of what the toolkit keeps, changes or drops in superpowers. A work session's pages are held under 3,150 words by a test. The brief names the piece and points to the work page.
- New scripts: `hand-over.mjs` (rebase, commit check, the session's tests, push, board, label), `finish.mjs` (merge into `develop`, the whole check, push, label, sweep) and `ship.mjs` (a release, a patch or a basics branch; never pushes code that has not passed the whole check). The guard lets only the release manager run `finish.mjs` and `ship.mjs`, judged by the project their `--cwd` names.
- The panel and the dashboard count what is finished and draw a card only for work still out. `refresh.mjs` writes nothing while a section holds lines the template lacks, until `--drop`. The settings lose `toolkit` and `counters`, which are read past where a project still has them, and gain `preview`.

## 0.7.1

A managed project whose refresh went onto `develop` is read from there, and the toolkit has a `develop` branch of its own. Projects have nothing to do, and `projectsNeed` stays 0.7.0.

- Where a folder's own settings name no `develop`, or are missing, and `origin/develop`'s copy reads cleanly and names it, the toolkit's scripts and hooks use that copy: `start-work`, the overlap check, the board, the sweep, the audit, the refresh's dry run, the session-start line and the guard. New work is then cut from `origin/develop` with no `--from` and no `--force`, and the project is not called behind. New script: `lib/project.mjs`. Only local refs are read, never a fetch. `refresh.mjs` writes nothing in a checkout that only lags `origin/develop`.
- The toolkit's own settings name `develop`, and its finished work comes together there.

## 0.7.0

In a managed project, finished work comes together on a `develop` branch that is always known good, and the panel shows a bar for each lane of a piece being built and tells the projects apart. Projects have to do something: their `CLAUDE.md` section now names the branch work is cut from, so each is behind until its refresh patch ships. `projectsNeed` is 0.7.0. Whoever ships for the project runs `/devkit:refresh`; in a managed project it also makes `develop`, from the unshipped candidate where there is one, else from `origin/main`, and names it in the settings. A basics project keeps `main` alone.

- A managed project has a permanent `develop` branch. When a piece is handed over, the release manager merges it into `develop` in a checkout of its own (`.claude/worktrees/develop`), runs the whole check, and pushes `develop` only when it passes, with no yes from Jason. New work is cut from `origin/develop` at once. `main` moves only at a release, which is `develop` going into `main` on Jason's yes, or at a patch, which is cut from `main` with `start-work --patch` and merged back into `develop` straight after. `release/vX.Y.0` is gone from full projects: `develop` is the candidate.
- The settings gain `branches.develop`. New scripts: `lib/base.mjs` works out a project's base, and `develop.mjs` makes the branch and its checkout. `start-work`, `overlap`, the board, `cleanup`, the session-start line, the audit (a new `develop-branch` check) and `refresh.mjs` follow the base. The guard stops any session but the release manager pushing `develop`, also from a worktree cut before its project had one. The toolkit itself gets its `develop` for the release after this one.
- In the panel, a piece being built shows one bar for each lane of its plan, with the lane's name and its count; a plan with one unnamed lane shows the bar and count alone. A work session groups its plan's tasks into lanes with a `**Lane:** <name>` line under each task's heading, and keeps superpowers' `.superpowers/sdd` folder until it hands over, since the bars are read from it. New script: `lib/lanes.mjs`.
- In the panel, a project with work in progress leads with its name, big; a rule divides the projects; quiet ones are gathered at the bottom under "Nothing in progress". The dashboard lists a project whose own folder is on a branch without the settings file, reading them from its main branch, and says so in a problem line; its sessions no longer fall under "Other sessions".

## 0.6.0

Every piece is designed, planned and built test-first with superpowers, and sessions and projects catch up with a toolkit update by themselves. Projects have to do something: their `CLAUDE.md` section gains the design-first line, so each is behind until its refresh patch ships. `projectsNeed` is 0.6.0. Whoever ships for the project runs `/devkit:refresh`, which brings the section and the toolkit version up as its own patch, on Jason's yes. Sessions started before this release have no update notice: Jason's words ("the toolkit has been updated, refresh yourself") or `/reload-plugins` bring them up.

- Each piece is designed with Jason in the release session before its work session starts. Choices come as decision cards, small mockups go in the chat and big ones on a private page. `start-work` takes the approved design and its mockup, commits them on the new branch, and links the design from the issue. A piece that builds on another is cut from that one's handed-over branch, which is not counted as a clash.
- A work session writes its plan with `superpowers:writing-plans` and waits for Jason's OK. It then builds test-first, runs only the tests it touched, and hands over with `/devkit:hand-over`. The toolkit wins every clash with superpowers: no per-task review and no repeated full-suite runs. A full project's release review also reads the designs.
- The audit's plugin check also reads the plugins the desktop app turns on, and says when it cannot tell. Its `claude-md` check compares a project's section with the current template. Its `toolkit-version` check passes a project at or above `projectsNeed`.
- A running session is told once, on Jason's next message, that the toolkit was updated: a new hook, `toolkit-update.mjs`, does this. A new skill, `/devkit:refresh`, has the session re-read the rules and follow them from then on. A new script, `refresh.mjs`, brings a project's section and toolkit version up. The start line names `/devkit:refresh` for a project that is behind.

## 0.5.1

The whole check always runs before `main` is pushed. Projects have to do nothing: a project that set `commands.shipRunsCheck` (Japanese Carpentry, the portal) now gets the whole check on its candidate before the push, and its ship command still runs its own checks after; the line can be deleted from its settings whenever, as it is read past.

- The release manager, the basics hand-over, adopt and STANDARD.md's Checking section run the whole check on the candidate before `main` is pushed, whatever the ship command or a workflow runs afterwards; `commands.shipRunsCheck` no longer skips it and is gone from the settings.
- The toolkit ignores the `tsconfig.json` Claude Code writes into the panel's folder when it loads the panel from there.

## 0.5.0

The panel's green means in the release, and a shipped release closes on one question. Projects have to do nothing: sessions that load the panel from the toolkit's folder pick it up by themselves, others at their next start or with `/reload-plugins`.

- In the panel, a handed-over card or bubble is outlined in the bar's light green with its ✓, ready to integrate; an in-release card or bubble fills with the bar's dark green. A bubble takes its least far along issue's status.
- Once a release has shipped, the release manager asks one closing question, close and clean up, or close and start the next release, and one yes does it all: the release's work sessions archived, the sweep here and on GitHub, the dashboard, the Keep line, and for the next release a fresh release manager session, detached, while the old one stops shipping and is archived. A sweep Jason asks for by itself keeps its dry run and its yeses.

## 0.4.0

The toolkit is managed, the panel fits an eighth of the screen, and work sessions finish what they find. Projects have to do nothing: local sessions get it from the plugin at their next start or with `/reload-plugins`, and sessions already open save their link for the panel once they reload.

- The toolkit itself is managed: one release manager session puts every toolkit change live. `/devkit:improve-toolkit` builds and tests a change in a worktree, then hands it over; its "Shipping the toolkit" section holds the toolkit's own ship steps, built in a candidate worktree so the main checkout every session runs moves only on Jason's yes.
- The panel fits an eighth of the screen: each piece is a one-line card with a status icon (◆ in release, ✓ handed over on green, ● waiting on Jason, ◔ building), every line cut at the panel's edge, no GitHub links in the cards. A click on a card opens the session working on that issue, from the link each session saves, else the issue on GitHub.
- A session working on several issues shows in the panel as one bubble: its name and how many, then a line for each issue. A handed-over batch fills green as one. The grouping comes from the toolkit's board and from issues that share a saved session link.
- A release session starts by checking, with `audit.mjs`, that the project is on the latest toolkit and the latest release of each shared NSB package; `config.json` gains `shared`, naming `nsb-feedback`. What is behind is planned as a piece of the release on Jason's yes.
- Every work brief says finish what you find: a fault or loose end in the piece is fixed there even outside the session's area, which is where it starts and not a fence; one line goes to the release manager first, and it sequences any clash. The hand-over note lists what was found and not finished, with why. Hand-over rebases on the branch the work started from.

## 0.3.0

The panel is easier to read, and the active projects come first. Projects have to do nothing: the panel and the dashboard pick it up at each session's next start.

- In the panel, each piece of work is a small card, its title on one line cut where the card ends, whatever the panel's width; a handed-over piece is filled with its bar segment's green.
- The panel and the dashboard put the active projects first: one with a session waiting on Jason (the panel), then one with anything else waiting on him, then the one with the newest commit on any branch. Each project's standing gains `lastWork`, the time of that commit.

## 0.2.0

Every session asks Jason the same way. Projects have to do nothing: local sessions get it from the plugin at their next start, and cloud sessions get the new line when `/devkit:adopt` next writes a project's `CLAUDE.md` section.

- A new skill, `ask`: every question that asks Jason to choose or for his feedback is one decision card, one at a time: the question, the problem, two to four lettered alternatives, the recommendation with its evidence, and a button for each. A plain go-ahead keeps its one line.
- The card comes in three sizes: words in the chat; anything visual drawn in the chat with its alternatives side by side; a big feature as a clickable page on a private artifact that Jason can open on his phone. Never ASCII art.
- `STANDARD.md` gains an "Asking Jason" section, and the `CLAUDE.md` section template a line on asking, for cloud sessions.

## 0.1.0

The first version. Projects have to do nothing yet: each is brought onto the standard with `/devkit:adopt` when Jason says so.

- The toolkit's repo: a local marketplace `nsb` holding the `devkit` plugin, and the standard on one page, `STANDARD.md`, with light and full shipping, the check that runs once, and the five rules for testing, review and release size.
- Hooks: the session-start line (level, shipping, release manager, open release, work in flight, session id) and the guard that stops a push to `main` or `production` from any session but the release manager.
- Scripts: `audit`, `check`, `cleanup`, `dashboard`, `labels`, `names`, `new-project`, `next-version`, `overlap`, `release-notes`, `role`, `standing`, `start-work` and `work`, with the shared `lib` modules.
- Skills: `start-feature`, `hand-over`, `release-manager`, `adopt`, `improve-toolkit`, `cleanup` and `dashboard`.
- A second plugin, `devkit-panel`: the development standing as a panel beside the chat in Claude Code, refreshed by itself from the same `dashboard` script.
- Release notes: each ship publishes a GitHub release whose notes are written from the shipped commits, and closes the issues they name.
- The sweep: after a ship, worktrees and branches whose work is already on the main branch are removed, after a dry run and Jason's yes, never with force.
- The dashboard: one private page, "Development standing", rebuilt whole from every project after a ship and on request.
- Templates: a project's settings file, its `CLAUDE.md` section, and the work brief.
- The toolkit's own settings, `.claude/dev-toolkit.json`: basics, light, checked with `npm test`.
- Before first use: the work brief prints real paths, adoption always lands at basics, the guard judges each push by the folder it runs in and guards the ship commands, and a broken settings file stops pushes of the live branches.
- Settings gain `commands.shipRunsCheck`, and `config.json` gains `projectsNeed`, so a session is told its project is behind only when projects must act.
