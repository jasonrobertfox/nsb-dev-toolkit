---
name: start-feature
description: 'Use when Jason asks for a change to the project: "start a feature", "new feature", "fix #" or "start #" with an issue number, or a change said in his own words, and when a session starts with /devkit:start-feature #n: a work session''s start (the issue, the branch, the title, the claim), then BUILDER.md. Not for a question, a look around or talk about an idea.'
---

# Start a feature

Your rules are `${CLAUDE_PLUGIN_ROOT}/BUILDER.md` and `STANDARD.md`. Your id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id`; a Codex session's is `codex-<thread id>`.

1. Read `.claude/dev-toolkit.json`. With none, tell Jason the project is not on the standard yet, offer `/devkit:adopt`, and stop. Then `git fetch` and `git status -sb`.
2. The issue: a number given, `gh issue view <n> --repo <repo> --comments`. Else `gh issue list --repo <repo> --state all --search "<words>"`: one that fits is used, a close one asked about, and with none `gh issue create --repo <repo> --title "<few words>" --body-file <file>`, in his words. Say the number in one line.
3. Name and claim it, where you are:
   - In a worktree the app made: `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --here --issue <n> --title "<few words>" [--type fix|chore] [--issues <a,b>] [--paths <folders>] --session <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
   - In the main checkout: Claude Code's `EnterWorktree` (cut from the default branch, `develop`), then the `--here` line above.
   - A patch, or as Codex: `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --issue <n> --title "<few words>" [--type fix|chore] [--patch] [--paths <folders>] --session <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, then work in the folder it prints.
   When it stops, do what it says.
4. Set the session's title to the `Title:` it prints, and tell Jason in one line what it says is under way, if anything.
5. Go on as `BUILDER.md` says, from considering the request whole.
