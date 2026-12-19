# Product decisions

## Shared board and client hooks (#68)

Codex and Claude Code share the Architect and work board. Both use the command guard. The reply judge runs only in Claude Code. Codex has no replacement judge.

## Issue classification (#51)

Both agents keep one work type and one project area on each GitHub issue. Existing area labels are the project's shared vocabulary. Start from roadmap headings, or the product and its documentation where no roadmap exists. The roadmap groups by area and shows work type independently of branch and status.
