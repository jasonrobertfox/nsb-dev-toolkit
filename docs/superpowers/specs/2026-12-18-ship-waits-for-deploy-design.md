# Ship waits for the pushed commit (#49, #42)

The version commit identifies a ship. Use its SHA for the main push, the live check and the tag. A project's optional live command gets `DEVKIT_SHIP_SHA` and `DEVKIT_SHIP_BRANCH` without the push guard's permission. The deploy branch is main unless the project names a separate production branch for its ship command.

For GitHub Actions, offer `live.mjs workflow <file>`. Give the push run time to appear, match its commit, then watch that run to a successful conclusion. A failed ship or live check stops before tagging, publishing, closing issues or a milestone, or announcing and sweeping a patch. The audit warns when a project just reads the latest run.

Use the checked release or patch worktree under `.claude/worktrees/` when local edits prevent using the main checkout. Leave that checkout and its index untouched even when the edits overlap the version bump. A clean main still fast-forwards. Install locked npm dependencies in the fresh patch checkout before checking it.
