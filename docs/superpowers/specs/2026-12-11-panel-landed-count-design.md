# The panel counts finished work and draws only what is being built: design

December 11, 2026 · designed with Jason in the release session for v0.8.0 · short design for a small change

Goes with `2026-12-11-finished-means-finished-design.md`, which closes a piece's session and worktree when it lands. The picked look is drawn in `2026-12-11-panel-finished-count-mockup.html`, beside this file.

> **Changed 2026-12-11:** the word is `finished`, not `landed`. Jason, in #21's session: "I don't want that word landed anymore. It should be finished. That's the whole point." Every `landed` below was rewritten to `finished`; the files and the branch keep their names.
>
> **Changed 2026-12-11, at the plan:** `to-look` stays. Jason: "it makes sense to highlight things that need to be looked at." The labels are four, `planned`, `building`, `to-look`, `finished`; only `handed-over` goes. A piece waiting on his look keeps its card, its ochre ●, its line in Needs you and "waiting on you"; the release is ready only when nothing is building or waiting on him. The plan carries the rest.

## Intent and why

Jason: "remove that thing from the dev kit panel, so that all that stuff is sort of finished and off the thing, so it doesn't clutter, it doesn't have visual noise." And: "I think we need to have clear terms."

Today a piece on `develop` stays on the panel as a green card until the release ships, so a project with a lot finished is mostly green cards. The status has five names (`planned`, `building`, `to-look`, `handed-over`, `in-release`), three of which Jason no longer needs to see.

## Goals

- A finished piece has no card. The line under the project's name counts what has finished.
- The panel still says when a release is ready to ship on his yes.
- One set of words everywhere: building, finished, live.

## Not goals

- The lane bars, how projects are told apart, the quiet group, "Other sessions": as they are.
- Closing sessions and sweeping worktrees: the other design.

## Approaches

Put to Jason as a drawn card, with today's panel beside them:

- A. Gone: only work still out is drawn. Cleanest, but once everything has finished the project looks quiet and nothing says a release is waiting on his yes.
- **B. A count (picked by Jason):** the cards go, and the line under the name says how many have finished. No extra rows, and "ready to ship on your yes" stays.

## The design

### The words

- The status labels become three: `planned`, `building`, `finished`. `finished` is `in-release` renamed, so issues that carry it keep it. `to-look` and `handed-over` go: `labels.mjs` moves an open issue carrying either to `building` and removes the label from the repo. This happens on GitHub, with no commit in any project, the next time a project's release manager starts a release.
- The words Jason reads on the panel, the dashboard page and its text: "building", "finished", "live". "In release", "handed over" and "waiting on you" (for a look) go. A session waiting on his answer still says so, as today.

### The panel

- A project's cards are its pieces being built, with their lanes, as today. A finished piece has no card and no segment in the project's bar: the bar is the work still out.
- The line under the name gains the count, between the next version and what is live: `v0.51.0 next · ◆ 2 finished · live v0.50.1`, the ◆ in the finished green. With none finished, the line is as today.
- When nothing is being built and at least one piece has finished, the project stays in progress and its line reads `v0.51.0 · ◆ 5 finished · ready to ship on your yes`, with no bar and no cards.
- A project with nothing planned, building or finished is quiet, as today.
- The count opens the project's issues labelled `finished` on GitHub. Claude's call: the cards used to be the way to see which ones.

### The dashboard

- The page and the text show the same count and the same three words. The page may still list the finished pieces by title under the count: it is a page Jason opens to read, not a strip he glances at. Claude's call.

## What is left to the builder

- How `standing.mjs` reports the finished count and keeps "ready to ship" true to it; whether `items` still carries finished pieces for the dashboard page.
- The label change in `labels.mjs`, safe to run twice, and the audit's check for the three labels.
- Tests: `plugins/devkit-panel/hooks/register.test.tsx` for the line, the missing cards and the ready state; `test/standing.test.mjs`, `test/dashboard.test.mjs`, `test/labels.test.mjs` and `test/audit.test.mjs` for the words and the count.
- The panel's `README.md`, and the area: `plugins/devkit-panel`, `plugins/devkit/scripts/standing.mjs`, `plugins/devkit/scripts/dashboard.mjs`, `plugins/devkit/scripts/labels.mjs`, the labels check in `plugins/devkit/scripts/audit.mjs`, and the `dashboard` skill.

The changelog entry and the version are the release manager's, at the ship.
