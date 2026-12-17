# The side panel follows the new way of working (#35)

Intent from the Architect, for piece F of 0.10.0. The approved design for the whole release is `docs/superpowers/specs/2026-12-17-architect-builders-integrator-design.md` (already on develop).

Jason asked that the panel (`plugins/devkit-panel`) be cleaned up and work with the new process:
- A project shows its Architect (by title, "ABC Architect · RC vX.Y.Z"), its builders by their titles ("ABC Builder #n · topic"), and the Integrator while one runs, instead of "Main session" or a worktree's name. A session in `.claude/worktrees/integrate` is the Integrator.
- Codex jobs (#28) show under the card of the builder that started them: agent, task, since, and a way to its log.
- "Ready to ship on your yes" is for a minor release only; a patch ships when it is green.
- What is left from the old way goes: old status labels (`in-release`, `handed-over`), the release manager, anything keyed on level or weight.
- It stays one harness's extra (the toolkit's rule: a part only one harness has only adds to what a script does): everything it shows comes from `dashboard.mjs --json`, which any agent can run. Roles and jobs the panel needs are added to that JSON, not read by the panel on its own.
- The README is cut to what the panel does now; it reads long today.
