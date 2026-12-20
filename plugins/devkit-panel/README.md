# devkit-panel

A panel beside the chat in Claude Code, titled "Development standing". It shows what `/devkit:dashboard` shows, without asking for it. It opens by itself in the desktop app, once the app is attached to a session of a toolkit project (see below); anywhere else, and in a terminal, type `/standing`. A session started in the background, with nothing to draw in, does not open it. Minimized, it is one line for what waits on you and one for each release: `v0.48.0 1 building · 1 on you · ◆ 2 merged`.

## Which projects

A session's project is the toolkit project whose GitHub repository is the session's own (its git `origin`, in any clone or worktree), else the one whose folder holds the session's folder. It is drawn in full, as below. Every other project is one line of what waits on you there, `Build Portal: 2 waiting on you` (looks, pull requests waiting on your merge, sessions asking you, a release to say yes to), or nothing when nothing does.

A session in no toolkit project (an app thread in its scratch folder, a repository no project names) does not open the panel by itself. `/standing` still opens it there, with every project in full.

## A project

Each project in progress leads with its name, big, then one dim line: `v0.48.0 next · ◆ 2 merged · live v0.47.0`, or `nothing shipped yet`. The ◆ count opens the project's merged issues (labelled `finished`) on GitHub. With nothing still out and a minor release called ready, the line ends `ready to ship on your yes`, in green. A patch ships when it is green, so it never says so.

Under that line:

- **The Architect's row:** `◇ Architect · RC v0.48.0`, its title without the project's acronym. With no Architect recorded there is no row.
- **The bar:** one segment for each issue still out, amber for waiting on you, then its caption: `2 building · 1 waiting on you · 1 stale`.
- **One line for each open issue**, its stage as an icon, its number and title, in this order, the oldest first within each:
  - ● waiting on you: your looks first, then the pull requests waiting on your merge, each named under its line (`pull request #61 · waits on your merge`);
  - ◔ building: on the board;
  - ◌ stale: labelled building with no one on the board;
  - ◆ merged: on develop, shipping next;
  - ○ not started.
  The first three are cards; merged and not started are one dim line each. The other issues a piece's board entry claims ride on its lead's card as one dim line, `with #43 #44`, never lines of their own. Live is not drawn: a shipped issue is closed, and the line under the name says what is live.
- **Under a card:** its pull request (`pull request #61 · draft · checks failing`), or for a piece being built its progress (`29 commits · 12 min ago: Refresh brings… · 6 of 8`: commits past develop, the last one's age and subject, its plan ticked of total); the question a session asks you about it; a bar for each lane of the plan it leads; a line for each Codex job running for it: `▸ codex  Write the drill test · 14:02 · log`.

A thin rule divides projects in progress. The quiet ones are gathered at the bottom under "Nothing in progress", one dim line each. Sessions in no project, by repository or folder, are listed under "Other sessions".

## After a merge

You merge a pull request with the "Merge it" button its session offers. When a reading shows a piece's pull request merged elsewhere, the panel runs the toolkit's `finish.mjs --after-merge` in that project's folder, once per pull request across every session: the issues are labelled `finished`, the piece leaves the board, the live folder moves to develop and its dev preview restarts where the merge needs it, and the branch is deleted on GitHub. A dim line at the bottom says what it did: `NSB portal: Merged: #143, labelled finished and off the board.`

## What a click opens

- The Architect's row opens its session in the app. Each session saves its link under its own id.
- An issue whose pull request waits on your merge opens the session holding it, where its "Merge it" button is, once that session saved its link. Else an issue's line opens its pull request on GitHub where it has one, else the issue.
- A job's "log" shows the log file selected in its folder (Explorer's `/select,`, or `open -R` on a Mac). It never opens or runs the file, and does nothing for a path that is not absolute.

Nothing else is ever opened: only a session link, a github.com address or a log to show.

## Sessions waiting on you

A session waits on you while a prompt waits during its turn, while it asks you a question mid-turn, and from the end of a turn whose wrap-up asked you something until its next turn starts. While it waits, it keeps a record in the store the sessions share, written again every 30 seconds; a record two minutes old is dropped. Every panel shows the same waiting sessions.

A waiting session is drawn:

1. on the Architect's row, when the Architect's record names its id;
2. on its builder's lead issue, when the board names its id;
3. on an issue's line, when its worktree is named for that issue (`feat-7-look`);
4. otherwise as a row under its project, named by its own title, its worktree's name, or the project folder's name.

Titles, questions, tasks and log paths are other sessions' words. They are shown as text with their control characters taken out, cut to 80 characters, and never become links.

## Where the figures come from

Everything comes from the toolkit's `dashboard.mjs --json`, which only reads and which any agent can run. It is run with `--data` set to the devkit plugin's data folder, where the board of work in flight and the Architects' records are kept. Each project carries:

- `items`: every open issue at the roadmap's status, from `roadmap.mjs`'s `statusesOf` (the board, the labels and the open pull requests), the same reading as `roadmap.mjs status`: there is no second;
- on a building piece's lead issue, `work`: its progress, from local git and the board only;
- `architect`: its Architect, or null;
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
