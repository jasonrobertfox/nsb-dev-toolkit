# Faster tests

1. Time representative tests on the post-#48 branch. Record the same cases in the same environment after the change.
2. Trace the second setup of an empty repository and a project. Prove each repeated setup avoids rebuilding history. Exercise private files, hooks, settings, indexes, bare remotes, worktrees and data.
3. Use the factory in the shared test helpers, then in repeated shipping and cleanup setups. Verify a Git shell hook and a child Git command on Windows.
4. Divide the longest suites into independent files. Keep all scenarios and make the cleanup command checks independent of test order.
5. Compare the inventory and run the affected files. Measure the whole check once through `check.mjs`, then hand over using the focused command.

## Measurements on Windows with 32 cores

The same 16 cases took 19.76 seconds on `6d48cd4` and 11.10 seconds with the new fixtures and grouping. All 97 scenarios across ship, finish and cleanup remain. Three new tests cover the fixtures.

The one whole check took 99.7 seconds (99.3 in Node). Of 806 tests, 804 passed, Windows denied one directory symlink, and one pre-push assertion assumed the variable was called `PATH`. After checking the actual spelling (`Path` here), all 14 pre-push and fixture tests passed together.
