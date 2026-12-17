# The side panel follows the Architect, builders and Integrator (#35)

Approved by Jason on 2026-12-17: look A, builder-led cards. The mockup he picked from is `2026-12-17-side-panel-new-roles-mockup.html`, beside this file. It was drawn in the chat, so there is no page link. The intent is `2026-12-17-side-panel-new-roles-intent.md`. The release's design is `2026-12-17-architect-builders-integrator-design.md`.

## Why

The panel still speaks the old way. It names a session "Main session" or after its worktree, it keeps the old labels' names, and it says nothing of the Architect, the builders, the Integrator or Codex jobs. The panel should read like the sidebar: each session by its title, under its project.

## What Jason sees (look A)

Under a project's name and its release line:

- **The Architect row:** `◇ Architect · RC v0.10.0`, the Architect's title with the project's acronym taken off (the project's name is right above it). Where no Architect is recorded, the release role's holder sits in this row, under its own title. In a project that has not moved yet, that holder is the old release manager.
- **The Integrator row,** only while an Integrator runs: `⇄ Integrator · v0.10.0`, in the lanes' blue. It shows when the release role is held by a session other than the Architect. When the Architect holds the role itself (the roles collapsed), there is no second row.
- A click on either row opens that session in the app, when its link is saved. Waiting on Jason, the row gets the ● and its question under it, as a card does.

The bar and its caption follow, as today. Then the cards:

- **A piece with a builder on the board leads with the builder's title:** its status icon, then `Builder #35 · side panel` in semibold, the acronym taken off. Under it, one dim line for each of its issues, `#35 The side panel follows…`. A session on several issues is this same card with a line for each issue. That replaces the bubble's "name · N issues" header: the title already names the session.
- **A piece with no builder on the board** keeps today's one-line issue card.
- Under the issue lines come the question, when a session asks one, then the lanes, as today.
- **Codex jobs:** each running job of the piece is one line under its card: `▸ codex  Write the drill test · 14:02 · log`. The agent's name is in the lanes' blue, then the task, the start time, and "log" when the job names a log. A click on the line shows the log file selected in its folder (`explorer.exe /select,<file>`; `open -R` on a Mac). It never opens or runs the file, and does nothing for a path that is not absolute.

## What goes

- The panel's own reading of the old labels (`in-release`, `handed-over`). The dashboard already turns an old label into its new status before the panel sees it.
- "Main session" and names taken from worktrees. A waiting session is named by its role when the reading knows its id (Architect, Integrator, or a builder's card). A session in `.claude/worktrees/integrate` is the Integrator. Any other session in a project's folder is shown by its own title, else its worktree's name, else the project folder's name.
- "Ready to ship on your yes" is shown only when the next release is a minor (`vX.Y.0`). A patch ships when it is green and never waits on him.
- The README is cut to what the panel does now.

## Where the figures come from (the toolkit's rule: one harness's extra only adds)

Everything comes from `dashboard.mjs --json`, which any agent can run. Two fields are added to each project there:

- `roles`: `{ architect, release }`, each `{ sessionId, title, agent, since }` or null, read from the role record (`lib/role.mjs` `readArchitect`, `readRole`).
- `builders`: every entry on the project's board, as `{ branch, title, sessionId, issues, state }`. Today the board shows only through `batches`, which hold just the sessions with several issues.

The jobs are `jobs` as #32 puts them in the JSON: `{ branch, issues, agent, task, since, log, ref }`. The page and the text the dashboard prints do not change.

## Session links

A session already saves its link under the issue its worktree is named for. It now also saves it under its own session id (`session:<id>`). The Architect's row, the Integrator's row and a builder's card then open the session the role record or the board names, wherever its folder is. The link saved under the issue stays as the fallback.

## Approaches

- **A, builder-led cards (picked):** the builder's title leads each card, the issues sit under it, and the Architect and Integrator get a row each. The panel reads like the sidebar, at the cost of one more line per card.
- **B, issue-led as today:** the builder's title is a dim footnote under the issue, and the roles share one dim line. The smallest change, but the session's name is the quietest thing on the card.
- **C, one line per session:** each session is one card, the Architect and Integrator among them, and the issue titles are dropped. The most compact, but you can't see what each piece is.

## Left to the builder

- How narrow-panel cutting applies to the new lines (the same rule as today: cut with … to the card's room).
- The minimized widget stays as it is: one line for what needs him, one for each release.
- `level` and `shipping` stay in the JSON for the scripts that read them. The panel reads neither.
