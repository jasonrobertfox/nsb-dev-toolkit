# devkit-panel

A panel beside the chat in Claude Code, titled "Development standing". It shows what `/devkit:dashboard` shows, without asking for it:

- what is waiting on you, with links to the issues;
- each project led by its next release, with the live version, a progress bar with one segment for each piece of work, and each piece with its status.

It opens by itself in the desktop app. In a terminal, type `/standing`. Minimized, it shrinks to one line for what needs you and one for each release.

## How it gets its figures

It runs the toolkit's own `dashboard.mjs --json`, which only reads the projects. Every open session shares one reading. A session reads the projects again when that reading is more than a minute old. It also reads them again when one of its turns ends, unless the reading is only a few seconds old. Refresh reads them at once. Issue titles are other people's words: they are shown as text, and only a github.com address becomes a link.

## Other sessions waiting on you

"Needs you" also lists each other open session that waits on you, the ones the app marks with a yellow dot: its title (or its worktree's or folder's name), its project, and whether it waits on your answer or your approval. A session hears from Claude Code when it starts or stops waiting. While it waits it keeps a small record of itself in the store the sessions share, one record for each session, written again every 30 seconds; it removes the record once it is busy or idle again, or ends. A record not written for two minutes is from a session that closed or crashed: it is not shown and is removed. A session does not list itself. The titles are other sessions' words: shown as text, cut to 80 characters.

## Needs

- The `devkit` plugin beside it in this repository (it looks for `../devkit/scripts/dashboard.mjs`, then for the clone at `C:/Software Development/nsb-dev-toolkit`).
- A Claude Code new enough to load a hooks module. An older one skips this plugin.

## Checking a change

    claude plugin validate plugins/devkit-panel
    claude plugin test plugins/devkit-panel
