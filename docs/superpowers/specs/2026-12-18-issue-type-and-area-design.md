# Issue type and area (#51)

Keep one issue for each outcome across Claude Code and Codex. The owner describes the work. The agent classifies it. A question starts nothing.

## Approaches

Use GitHub labels, as approved. Both agents can read the same names, including when the Architect is away. Storing a second list of issue assignments in the page would let that list drift. Guessing from branch names would group unrelated work together.

## Behaviour

- A session filing, taking up or rescoping an issue, including a follow-up, compares the outcome and remaining checks with related work. It uses one of the eight work types in #51 and one project area. Reuse existing area labels, then roadmap headings. Where neither exists, identify a few stable names from the product, docs and backlog. Add a new area only for a gap.
- Only classification labels change. Preserve workflow status, other labels, milestone, priority, ownership, evidence and the existing start, merge and ship rules. The Architect reconciles the backlog on adoption and each roadmap update. Preserve verification still owed, link related requirements once and flag uncertain product decisions.
- The roadmap reads both labels with status. The existing grouping function places open work under its area and shows type as a tag. Two Editor issues, simplifying steps and replacing the model, share an area but count under UX improvement and architecture respectively. Count linked issues once too. Keep merged work separate and show gaps explicitly.
- Check against simulated GitHub writes, then preview the repository read-only. No bulk relabelling. No hand-over script changes.
