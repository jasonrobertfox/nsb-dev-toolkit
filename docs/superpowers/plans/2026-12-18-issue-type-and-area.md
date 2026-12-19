# Issue type and area implementation plan

> **For agentic workers:** Use superpowers:executing-plans inline.

**Goal:** Keep issue classifications on GitHub and use them on the existing roadmap.
**Architecture:** labels.mjs owns validation and edits. The roadmap reads labels once and groups through groupItems. Shared tracked steps cover the decisions that need a person or agent.
**Tech Stack:** Node, node:test, GitHub CLI and the existing page template.
**Spec:** docs/superpowers/specs/2026-12-18-issue-type-and-area-design.md

## Global constraints

Use only touched tests. Preserve all rule caps, status logic, closure rules and unrelated labels. Keep the live classification preview read-only. Check compatibility with #67 in PR #75.

## Review focus

- Repeated pickup by another agent must make no edits.
- A changed scope must replace only the stale labels.
- Missing or conflicting labels must stay visible.
- Group hints and linked issues must never hide or double count work.
- Evidence of delivery and outstanding verification must survive reconciliation.

### Task 1: Label checks and edits

- [ ] Add failing cases in `test/labels.test.mjs` for both Editor requests, repeated pickup, changed scope and invalid input. Run `node --test test/labels.test.mjs`.
- [ ] In `plugins/devkit/scripts/labels.mjs` implement `classificationOf(labels)` returning type, area and classificationProblems. Add `classifyIssue(repo, issue, type, area, exec)` and the classify CLI. Create only absent labels and edit only differences.
- [ ] Repeat the file expecting green and commit the label changes.

### Task 2: Roadmap status and page

- [ ] Test missing and conflicting labels, feedback, verification, linked counts and stale group assignments in `test/roadmap.test.mjs` and `test/roadmap-build.test.mjs`. Run both with `node --test` and verify failures.
- [ ] In `plugins/devkit/scripts/roadmap.mjs` use classificationOf in statusesOf. Group by area in groupItems, retain group descriptions and order, show type counts and tags. Keep merged work separate.
- [ ] Repeat both files expecting green and commit the roadmap changes.

### Task 3: Shared workflow and proof

- [ ] Pin the shared instructions in `test/skills.test.mjs` and `test/roadmap-skill.test.mjs`. Verify the new checks fail.
- [ ] Update the embedded rules, section templates, standard and filing, adoption, hand-over and roadmap skills. Preserve the word and line limits. Record the decision and update README.
- [ ] Verify both files, commit, review the diff and run roadmap status against the repository. Use hand-over with the five named tests and leave merging to Jason.
