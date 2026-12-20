# Product decisions

## Shared board and client hooks (#68)

Codex and Claude Code share the Architect and work board. Both use the command guard. The reply judge runs only in Claude Code. Codex has no replacement judge.

## Issue classification (#51)

Both agents keep one work type and one project area on each GitHub issue. Existing area labels are the project's shared vocabulary. Start from roadmap headings, or the product and its documentation where no roadmap exists. The roadmap groups by area and shows work type independently of branch and status.

## Toolkit releases roll out by themselves (#91)

One yes to a toolkit release leaves every project's sections current and every open session on the new rules. The ship refreshes each project on the toolkit, stopping only on lines a project wrote, which are listed for Jason. A running session is told once, at its next message or command, to re-read its rules. This reverses #23's "no running session is interrupted because the toolkit changed": on 2026-12-20 four Architects briefed builders with retired rules they had read at their start.

## What is pushed is done (#89)

A commit's message is held to the form only until it is pushed. A pushed commit could change only by force, which the standard forbids, so hand-over checks only the commits origin does not have yet, and finish, whose commits are all pushed, checks none. The rules are enforced from here on, never on history.
