# Ship waits for deploy

Use real local Git repositories for shipping tests and stand-ins for external commands. Run each regression before and after its change.

1. In `test/ship.test.mjs`, cover the exact live environment, the patch install and a failed deploy. Make `ship.mjs` defer every completion step until the deploy passes.
2. Exercise overlapping local edits on release and patch. Run deployment from the clean versioned checkout, keep it inside the repository, and verify the remote tag and the unchanged local files.
3. In `test/live.test.mjs`, simulate a stale run, late registration, timeout and unsuccessful runs. Implement the optional GitHub workflow helper.
4. In `test/audit.test.mjs`, distinguish latest-run commands from checks scoped to a commit. Add the finding to `audit.mjs` and document the command.
5. Review the diff and hand over with only the three touched test files.
