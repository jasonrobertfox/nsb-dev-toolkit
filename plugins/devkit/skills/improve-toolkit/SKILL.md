---
name: improve-toolkit
description: 'Use when Jason says "improve the toolkit", "change the toolkit" or "fix the toolkit", from any project, or asks to change a devkit skill, script, hook, template or page: files the change with the toolkit''s Architect, as an issue in the toolkit''s repo, and never edits the toolkit from here.'
---

# Improve the toolkit

The toolkit is a project of its own, the `nsb-dev-toolkit` folder beside this project (this folder, when this session is in the toolkit), with its own Architect. Its main checkout is what every session runs, and this session never edits it: a change goes there as work on a dependency, as `STANDARD.md` says.

1. Find the toolkit's repo, `git -C "<toolkit folder>" remote get-url origin`, and its Architect, `node "${CLAUDE_PLUGIN_ROOT}/scripts/role.mjs" show --cwd "<toolkit folder>" --data "${CLAUDE_PLUGIN_DATA}"`.
2. Look for an open issue that already covers it: `gh issue list --repo <toolkit repo> --state open --search "<words>"`. Where there is one, comment on it what this adds.
3. Else file an issue in that repo: `gh issue create --repo <toolkit repo> --title "<few words>" --body-file <file>`, saying what is needed, why, and where it bit, with a link back to this project's issue. The toolkit's repo is public: plain words of your own, no project names, private paths or quotes.
4. Link it from this project's issue, or from your hand-over note when there is no issue.
5. Send the toolkit's Architect the issue's link in one line with your message tool if its chat is open; else tell Jason in one line that it is filed.
6. Carry on with this project's work. The change comes back as a toolkit release; picking it up here is a piece of its own.
