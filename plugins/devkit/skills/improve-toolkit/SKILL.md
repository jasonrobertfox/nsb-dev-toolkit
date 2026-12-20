---
name: improve-toolkit
description: 'Use when Jason says "improve the toolkit", "change the toolkit" or "fix the toolkit", from any project, or asks to change a devkit skill, script, hook, template or page: files the change as an issue in the toolkit''s repo, for the toolkit''s Architect, and never edits the toolkit from here.'
---

# Improve the toolkit

The toolkit is a project of its own, the `nsb-dev-toolkit` folder beside this project (this folder, when this session is in the toolkit), with its own Architect. Its main checkout is what every session runs, and this session never edits it: a change goes there as work on a dependency, as `STANDARD.md` says.

1. Find the toolkit's repo: `git -C "<toolkit folder>" remote get-url origin`.
2. Look for an open issue that already covers it: `gh issue list --repo <toolkit repo> --state open --search "<words>"`. Where there is one, comment only if this adds evidence.
3. Else file an issue in that repo: `gh issue create --repo <toolkit repo> --title "<few words>" --body-file <file>`, saying what is needed, why, and where it bit, with a link back to this project's issue. The toolkit's repo is public: plain words of your own, no project names, private paths or quotes.
4. Classify the toolkit issue via the classification step in `/devkit:start-feature` using the toolkit's repo. Link it once from this project's issue and tell Jason in one line that it is filed.
5. Carry on with this project's work. The change comes back as a toolkit release, which reaches this project and its open sessions by itself.
