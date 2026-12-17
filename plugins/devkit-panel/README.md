# devkit-panel

A panel beside the chat in Claude Code, titled "Development standing". It shows what `/devkit:dashboard` shows, without asking for it. It opens by itself in the desktop app, once the app is attached to the session; in a terminal, type `/standing`. A session started in the background, with nothing to draw in, does not open it. Minimized, it is one line for what waits on you and one for each release: `v0.48.0 1 building · 1 on you · ◆ 2 finished`.

## A project

Each project in progress leads with its name, big, then one dim line: `v0.48.0 next · ◆ 2 finished · live v0.47.0`, or `nothing shipped yet`. The ◆ count opens the project's `finished` issues on GitHub. With nothing still out and a minor release called ready, the line ends `ready to ship on your yes`, in green. A patch ships when it is green, so it never says so.

Under that line:

- **The Architect's row:** `◇ Architect · RC v0.48.0`, its title without the project's acronym. With no Architect recorded, the release role's holder sits here, under its own title.
- **The Integrator's row,** while one runs: `⇄ Integrator · v0.48.0`, when a session other than the Architect holds the release role.
- **The bar:** one segment for each piece still out, amber for waiting on you, then its caption: `2 building · 1 waiting on you`.
- **A card for each piece still out.** A piece with a builder on the board leads with the builder's title (`◔ Builder #35 · side panel`), then a dim line for each of its issues. A piece with no builder is one line: its icon, number and title. The icons are ● waiting on you and ◔ building. A finished piece has no card; it is counted on the line under the name.
- **Under a card:** the question its session asks you, then a bar for each lane of its plan, then a line for each Codex job running for it: `▸ codex  Write the drill test · 14:02 · log`.

A thin rule divides projects in progress. The quiet ones are gathered at the bottom under "Nothing in progress", one dim line each. Sessions in no project's folder are listed under "Other sessions".

## What a click opens

- A role's row or a builder's card opens that session in the app. Each session saves its link under its own id, and under the issue its worktree is named for.
- A card with no saved link opens its issue on GitHub.
- A job's "log" shows the log file selected in its folder (Explorer's `/select,`, or `open -R` on a Mac). It never opens or runs the file, and does nothing for a path that is not absolute.

Nothing else is ever opened: only a session link, a github.com address or a log to show.

## Sessions waiting on you

A session waits on you while a prompt waits during its turn, while it asks you a question mid-turn, and from the end of a turn whose wrap-up asked you something until its next turn starts. While it waits, it keeps a record in the store the sessions share, written again every 30 seconds; a record two minutes old is dropped. Every panel shows the same waiting sessions.

A waiting session is drawn:

1. on its role's row, when the role record names its id;
2. on its builder's card, when the board names its id;
3. on an issue's card, when its worktree is named for that issue (`feat-7-look`);
4. otherwise as a row under its project, named `Integrator` for `.claude/worktrees/integrate`, else by its own title, its worktree's name, or the project folder's name.

Titles, questions, tasks and log paths are other sessions' words. They are shown as text with their control characters taken out, cut to 80 characters, and never become links.

## Where the figures come from

Everything comes from the toolkit's `dashboard.mjs --json`, which only reads and which any agent can run. It is run with `--data` set to the devkit plugin's data folder, where the board of work in flight and the role records are kept. Each project carries:

- `roles`: the Architect and the release role's holder;
- `builders`: the board's entries;
- `jobs`: the jobs running for its pieces;
- `plans`: each building piece's lanes, read from its plan and superpowers' progress files.

Every string read from outside the panel (the reading, an error from a reading that failed, another session's words) loses its escape sequences and other control characters in one place before it is drawn.

Every open session shares one reading. A session reads the projects again when that reading is more than a minute old, and after one of its turns ends unless the reading is only a few seconds old. Refresh reads them at once.

## Needs

- The `devkit` plugin beside it in this repository (`../devkit/scripts/dashboard.mjs`), or the toolkit clone the hooks module names.
- A Claude Code new enough to load a hooks module. An older one skips this plugin.

## Checking a change

    claude plugin validate plugins/devkit-panel
    claude plugin test plugins/devkit-panel
