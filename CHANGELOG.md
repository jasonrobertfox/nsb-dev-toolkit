# Changelog

## 0.1.0

The first version. Projects have to do nothing yet: each is brought onto the standard with `/devkit:adopt` when Jason says so.

- The toolkit's repo: a local marketplace `nsb` holding the `devkit` plugin, and the standard on one page, `STANDARD.md`, with light and full shipping, the check that runs once, and the five rules for testing, review and release size.
- Hooks: the session-start line (level, shipping, release manager, open release, work in flight, session id) and the guard that stops a push to `main` or `production` from any session but the release manager.
- Scripts: `audit`, `check`, `labels`, `names`, `new-project`, `next-version`, `overlap`, `role`, `start-work` and `work`, with the shared `lib` modules.
- Skills: `start-feature`, `hand-over`, `release-manager`, `adopt` and `improve-toolkit`.
- Templates: a project's settings file, its `CLAUDE.md` section, and the work brief.
- The toolkit's own settings, `.claude/dev-toolkit.json`: basics, light, checked with `npm test`.
