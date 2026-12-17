---
name: start-feature
description: 'Use when Jason says "start a feature", "new feature" or "fix #" with an issue number, or otherwise asks for new development work, and when a session starts from a work brief: a builder''s start (the claim, the title, then the design). Work not started from a brief starts at the project''s Architect.'
---

# Start a feature

1. Read `.claude/dev-toolkit.json`. If it is missing, tell Jason the project is not on the standard yet, offer `/devkit:adopt`, and stop.
2. Find where the checkout stands: the session-start line, then `git fetch` and `git status -sb`.

## Started from a brief

Run the claim command your brief gives, with this session's id (`${CLAUDE_SESSION_ID}`, or the start line's `Session id`), and set the title the brief names with your session tool (else tell Jason the title). The issue, labels and worktree are done. Then follow `BUILDER.md`, from the brief's intent to the design with Jason by `superpowers:brainstorming`.

## Not started from a brief

Work starts at the Architect, which places the issue and builds it or starts its builder. Where the start line names one, tell Jason in one line that this goes to it, and stop. Where there is none, this session becomes the Architect: run `/devkit:architect`, then place and start the work as it says.
