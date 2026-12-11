# devkit-panel

A panel beside the chat in Claude Code, titled "Development standing". It shows what `/devkit:dashboard` shows, without asking for it:

- each project in progress led by its name, big, with its next release, how many pieces are finished and its live version on one dim line under it, a progress bar with one segment for each piece still out, and each piece still out with its status; a rule between projects, and the quiet ones gathered at the bottom (see below);
- each piece still out as a small card on one line, cut where the card ends, so it fits a panel an eighth of the screen wide; its status is an icon: ● waiting on you, ◔ building. A finished piece has no card: it is counted on the line under the project's name;
- under each card, a progress bar for each lane of its plan (see below);
- a session working on several pieces at once is one bubble: a line with the session's name and how many, then one line for each piece with its own icon (see below);
- a click on a card opens the session working on that piece, else its issue on GitHub (see below);
- inside each project, the sessions waiting on you;
- the active projects first: one with a session waiting on you, then one with something else waiting on you, then the one with the newest commit on any branch; projects with nothing in progress last.

It opens by itself in the desktop app. In a terminal, type `/standing`. Minimized, it shrinks to one line for what needs you and one for each release: `v0.48.0 1 building · 1 on you · ◆ 2 finished`.

## How it gets its figures

It runs the toolkit's own `dashboard.mjs --json`, which only reads the projects, with `--data` set to the devkit plugin's data folder (`plugins/data/devkit-nsb` under `CLAUDE_CONFIG_DIR`, else under the home folder's `.claude`), where it reads each project's board of work in flight. Every open session shares one reading. A session reads the projects again when that reading is more than a minute old. It also reads them again when one of its turns ends, unless the reading is only a few seconds old. Refresh reads them at once. Issue titles are other people's words: they are shown as text, and only a github.com address becomes a link.

## Projects told apart

The words are the toolkit's status labels: building, waiting on you (`to-look`), finished. An issue still carrying an old label reads as its new one: `in-release` as finished, `handed-over` as building.

A project is in progress when it has a piece of work in its next release (building, waiting on you, or finished) or a session of its own waiting on you. Each one leads with its name at heading size, then one dim line: `v0.7.0 next · live v0.6.0 · 10 Dec`, or `nothing shipped yet` where nothing is live. With pieces finished, the line counts them between the two, the ◆ in the finished green: `v0.7.0 next · ◆ 2 finished · live v0.6.0`. The count opens the project's open issues labelled `finished` on GitHub; a reading that names no repo leaves it as words. With nothing still out and the release called ready to ship, the line is `v0.7.0 · ◆ 5 finished · ready to ship on your yes`, the last words in green, with no bar and no cards; finished but not called ready (some issues went unread, say), it keeps the next release and what is live. Its bar, caption, cards and lanes follow; the caption counts what is out: `2 building · 1 waiting on you`. A project in progress only for a waiting session, or only for finished pieces, has no bar. A thin rule sits above every project in progress but the first (a line of `─` in a terminal). Read aloud, each bar starts with its project's name.

The quiet projects are gathered at the bottom, under a rule and a dim line "Nothing in progress": one dim line each, `Keep · live v0.53.0` or `Autogram · nothing shipped yet`, with any problem under it. "Other sessions" stays below them.

A project whose own folder is on a branch without the toolkit's settings file is still listed, under its own folder, so its sessions land under it: the dashboard reads the settings from a worktree of the same repo, the one on the main branch first, else from the main branch through git. Its problem line says which branch its folder is on, for example `its folder is on feat/school-site, not main`.

## Sessions waiting on you

The panel shows each open session that waits on you, the ones the app marks with a yellow dot, inside its project. The project is the one whose folder holds the session's folder (the dashboard's JSON gives each project's `folder`). A session in a worktree named like `feat-7-look-and-assets` works on item #7: if the project lists it, that item's row is marked with a dot and shows the session's question under it (or what it waits on: "Waiting on your approval", "Waiting on your answer"); its bar segment turns amber and the caption counts it as waiting on you. Any other session of the project gets a marked row under the project's header: "#7 look and assets" from the worktree's name, the worktree's name, or "Main session" for one in the project's own folder. A session in no project's folder is listed under "Other sessions" at the bottom. Minimized, the first line counts these sessions with the issues waiting on you.

A session counts as waiting while Claude Code says a prompt waits on you during a turn, while it asks you a question mid-turn, and from the end of a turn whose wrap-up asked you something until its next turn starts. While it waits it keeps a small record of itself in the store the sessions share, one record for each session, written again every 30 seconds; it removes the record once none of these holds, or when it ends. A record not written for two minutes is from a session that closed or crashed: it is not shown and is removed. A waiting session is shown in its own panel too, so every panel shows the same. The questions and names are other sessions' words: shown as text, never as links, cut to 80 characters.

## A card opens its session

When a session starts in a worktree named for an issue, like `feat-7-look-and-assets`, it saves its link in the app (`claude://claude.ai/epitaxy/<desktop session id>`, from `CLAUDE_CODE_HOST_SESSION_ID`) under that project and issue number, in the store the sessions share, with the session's title once it has one. The link stays until a later session for the same issue replaces it. A click on the card opens that session, even one that has gone quiet; with no link saved, or a session started in a terminal, the card opens the issue on GitHub. Only a session link or a github.com address is ever opened. A session already running when this version arrived saves its link once it reloads or restarts.

## A session on several pieces is one bubble

The toolkit's board names the issues each session works on (`work.mjs claim --issues 12,13`). A session with two or more of a project's open pieces is drawn as one bubble: a header line with the session's name from the board and "· N issues", then one line for each piece, its lead issue first, each with its own icon, number and title, every line cut to fit. Issues whose saved session links are the same are one session too, named with the title saved with the link (or "One session"). A session with one piece keeps its one-line card.

The bubble sits in the list where its least far along piece would, and takes that piece's status. A finished piece leaves the bubble: with one piece still out it is that piece's card, with none it is gone. A session waiting on you puts ● and its question under the header, and all its pieces count as waiting on you in the bar and the caption. A click anywhere on the bubble opens the session (the link saved under any of its pieces, its lead's first); with none saved, its lead issue on GitHub. An issue claimed by two sessions goes to the later claim.

## Progress lanes

A lane is one stream of a piece's plan that can be built on its own, such as "Dashboard script" or "Panel card". A plan names each task's lane with a line `**Lane:** <name>` under the task's heading; a plan with none has one lane with no name. The dashboard script reads, for each piece being built on the toolkit's board, the plan its worktree is building and superpowers' own files beside it in `.superpowers/sdd/<plan>/`: a task is done once `progress.md` records it complete, which happens only when its tests pass, and started once its brief is written. Sessions report nothing new. The JSON carries them as each project's `plans`; the dashboard's page and text do not show them.

Under a card or bubble, each lane is one line: its name, cut to fit and as wide on every line so the bars line up; a bar with one segment for each task, in the plan's order, done in the bar's green, started in blue (`#378add`), to do in the building grey; then how many are done, `2/3`, or a green ✓ when all are. A plan's only lane has no name; beside named lanes an unnamed one is called "Other". A lane of more than 12 tasks is one bar filled in proportion. In a terminal the bar is characters: ■ done, ▣ started, □ to do, a long lane 12 of them in proportion. Lane names are the session's words: shown as text, cut to 80 characters. A bar moves within about a minute of a task's tests passing, when the reading is next taken. A plan or progress file that is missing or odd gives that piece no lanes, and no problem line.

## Needs

- The `devkit` plugin beside it in this repository (it looks for `../devkit/scripts/dashboard.mjs`, then for the clone at `C:/Software Development/nsb-dev-toolkit`).
- A Claude Code new enough to load a hooks module. An older one skips this plugin.

## Checking a change

    claude plugin validate plugins/devkit-panel
    claude plugin test plugins/devkit-panel
