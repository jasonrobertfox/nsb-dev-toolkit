# A work session

In a project whose `roles` setting is not `split`, one that has not moved yet, a work session builds its piece as `BUILDER.md` says, with the differences below, and the release manager (`RELEASE.md`) stands in for the Architect and the Integrator. This page goes once every project has moved.

## The differences

- The design is approved by Jason before you start, and start-work commits it on your branch: `superpowers:brainstorming` is not run. Don't ask Jason again what it settles; where it leaves open something that would change what gets built, ask him. Where it says "prototype first", build the prototype before the plan, as `BUILDER.md` says.
- The plan is Jason's to approve: label the issue `to-look`, show it to him, and wait for his OK before any code. There is no plan-ready note.
- A different feature that needs its own design is asked of Jason before it is filed; otherwise a GitHub issue is only for what he himself sets aside.
- Your hand-over note goes to the release manager `/devkit:hand-over` names.
- In a basics project there is no release manager: you pick a shared number yourself, and you ship your own work as `/devkit:hand-over` says.

## Superpowers in a work session

Every row of `BUILDER.md`'s table holds, but these:

| Superpowers step | Here | Why |
|---|---|---|
| brainstorming | not run | the design is approved before you start |
| writing-plans | kept, with Jason's OK on the plan before any code | he approves each plan |
