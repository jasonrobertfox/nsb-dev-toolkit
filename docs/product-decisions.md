# Product decisions

## Shared board and client hooks (#68)

Codex and Claude Code share the Architect and work board. Both use the command guard. The reply judge runs only in Claude Code. Codex has no replacement judge.

## Issue classification (#51)

Both agents keep one work type and one project area on each GitHub issue. Existing area labels are the project's shared vocabulary. Start from roadmap headings, or the product and its documentation where no roadmap exists. The roadmap groups by area and shows work type independently of branch and status.

## Toolkit releases roll out by themselves (#91)

One yes to a toolkit release leaves every project's sections current and every open session on the new rules. The ship refreshes each project on the toolkit, stopping only on lines a project wrote, which are listed for Jason. A running session is told once, at its next message or command, to re-read its rules. This reverses #23's "no running session is interrupted because the toolkit changed": on 2026-12-20 four Architects briefed builders with retired rules they had read at their start.

## What is pushed is done (#89)

A commit's message is held to the form only until it is pushed. A pushed commit could change only by force, which the standard forbids, so hand-over checks only the commits origin does not have yet, and finish, whose commits are all pushed, checks none. The rules are enforced from here on, never on history.

## The reply judge checks ideas, never decides for Jason (#101)

A question put to Jason is his call (2 to 4 ideas and a pick, then wait), a go-ahead (one line, yes or no) or housekeeping (the session decides it and says so). The reply judge flags one thing about questions: his call brought to him with no ideas. A question with lettered options and a pick, a go-ahead, or a reply waiting for words he said he would give passes every sign, and no sign's fix decides what was put to him. Housekeeping is left to the standard, not the judge. A wrong "decide it" takes a decision from him; a wrong "give options" costs one message. Decided with Jason, 2026-12-20, option A.
