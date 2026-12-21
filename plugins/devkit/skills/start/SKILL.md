---
name: start
description: 'Use when Jason asks for a defined change, "fix #", "start #" with an issue number, or a change said in his own words that is one piece of work: the issue, the branch and the session title. Not for broad or exploratory work, which happens straight on develop, and not for a question or an idea.'
---

# Start a defined change

1. The issue: a number given, `gh issue view <n> --comments`. Else search open and closed ones first (`gh issue list --state all --search "<words>"`): one that fits is used, a close one asked about, and with none file one in Jason's words.
2. In the worktree the app made for this session: `node "${CLAUDE_PLUGIN_ROOT}/scripts/start.mjs" --issue <n> --title "<few words>" [--type fix|chore] --session ${CLAUDE_SESSION_ID}`. It names the branch and puts the piece on the board for the side panel.
3. Set the session's title to the `Title:` it prints, and build.
