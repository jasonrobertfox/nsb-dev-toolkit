# Faster Git tests (#40)

Node already runs test files in parallel. Within a file, synchronous Git commands run in sequence. On this Windows machine the shipping file alone took 196 seconds in the #49 hand-over. More workers cannot share that file's work.

Use a worker-local template for each common Git history. The factory builds a real repository from its JSON inputs and keeps it private. Each request copies the working directory and any bare origin into fresh temporary folders, points the copy at its own absolute remote path and starts with empty data. Tests create their own linked worktrees, hooks and receipts. No persistent cache or shared writable Git files.

Keep the standard Node runner. Group the longest files by behaviour so they can run in parallel and a builder can still run one group. On Windows prefer Git's own executable in its exec directory inside test workers if available. Keep the ordinary lookup when Git has a custom exec path or the directory contains no executable.

Preserve the real operations under test. Limit changes to tests and documentation.
