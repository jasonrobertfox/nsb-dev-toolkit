# The side panel leaves no notes (#38), patch v0.10.1

Intent from the Architect. A patch: cut from `origin/main`, shipped on its own when green, then merged back into `develop`.

- Every string the panel draws that comes from outside it (the dashboard's JSON, an error message from a failed reading, another session's question or title, a project's problem lines) loses its control characters in one place before it reaches a Text, so no outside text can make Claude Code refuse the panel. Tested with an escape sequence in each kind of source.
- The panel opens itself at session start only where the session has a surface (`$.session.surfaces()` not empty); a background session gets no note.
- Nothing else in the panel changes. Check with `claude plugin validate plugins/devkit-panel` and `claude plugin test plugins/devkit-panel`.
