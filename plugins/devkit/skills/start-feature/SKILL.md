---
name: start-feature
description: 'Use when Jason asks for a change to the project: "start a feature", "new feature", "fix #" or "start #" with an issue number, or a change said in his own words, and when a session starts with /devkit:start-feature #n: a work session''s start (the issue, the branch, the title, the claim), then BUILDER.md. Not for a question, a look around or talk about an idea.'
---

# Start a feature

Your rules are `${CLAUDE_PLUGIN_ROOT}/BUILDER.md` and `STANDARD.md`. Your id is `${CLAUDE_SESSION_ID}`, or the start line's `Session id`; a Codex session's is `codex-<thread id>`.

1. Read `.claude/dev-toolkit.json`. With none, tell Jason the project is not on the standard yet, offer `/devkit:adopt`, and stop. Then `git fetch` and `git status -sb`.
2. The issue: a number given, `gh issue view <n> --repo <repo> --comments`. Else `gh issue list --repo <repo> --state all --search "<words>"`: one that fits is used, a close one asked about, and with none `gh issue create --repo <repo> --title "<few words>" --body-file <file>`, in his words. Say the number in one line.
   For every issue, including those in `--issues`, run the classification step below before claiming.
3. Name and claim it, where you are:
   - In a worktree the app made: `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --here --issue <n> --title "<few words>" [--type fix|chore] [--issues <a,b>] [--paths <folders>] --session <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.
   - In the main checkout: Claude Code's `EnterWorktree` (cut from the default branch, `develop`), then the `--here` line above.
   - A patch, or as Codex: `node "${CLAUDE_PLUGIN_ROOT}/scripts/start-work.mjs" --issue <n> --title "<few words>" [--type fix|chore] [--patch] [--paths <folders>] --session <id> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`, then work in the folder it prints.
   When it stops, do what it says.
4. Set the session's title to the `Title:` it prints, and tell Jason in one line what it says is under way, if anything.
5. Go on as `BUILDER.md` says, from considering the request whole.

## Classification

On filing, pickup, follow-ups and whenever scope changes, use this step alone without starting work or waiting for an Architect.

1. Read the issue and comments as evidence. Match the requested outcome and checks still owed against related open and shipped work. Reuse the responsible issue. Link distinct follow-ups once. Preserve evidence.
2. Choose the primary outcome. Use `UX improvement` for easier existing flows, `architecture` for underlying models or structure, `feature` for new capability, `bug` for broken behaviour, `content` for words or media, `validation` for verification alone, `maintenance` for upkeep or `research` for investigation. Never infer it from branch kind (`feat`, `fix`, `chore`).
3. Read `gh label list --repo <repo> --limit 1000 --json name`. Reuse the closest fitting `area:` label, then an area from the existing roadmap (`node "${CLAUDE_PLUGIN_ROOT}/scripts/roadmap.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"` in that project). If neither exists, derive a few stable names from the project's navigation, docs and issues. Add an area only when none fits. Use the area most affected.
4. Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/labels.mjs" classify <n> "<type>" "<area>" --repo <repo>` with the values alone, without prefixes. It creates missing labels and changes only the classification differences. Raise uncertain product decisions, never label choices.
