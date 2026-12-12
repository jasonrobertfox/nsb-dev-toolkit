# Roadmap skill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `roadmap` skill, a page template and a page check, so every project's roadmap is one private page in the form of "Outstanding work after v0.57.0".

**Architecture:** The template is a whole sample page a session copies and refills. `roadmap.mjs` gains `check <file>`, a pure function over the page's HTML that names each fault. The skill holds the steps: gather, fill, check, publish as a new version of the project's one page.

**Tech Stack:** Node (ESM, `node:test`), HTML and CSS, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-12-roadmap-skill-design.md`, with `2026-12-12-roadmap-skill-mockup.html` beside it.

Jason's yes to the design covered this order ("Yes, build it", 2026-12-12). One lane.

## Global Constraints

- The template names no project and no person's data; its sample content is invented.
- The skill is at most 45 lines; `release-manager` stays at most 60 and `RELEASE.md` at most 100 (`test/skills.test.mjs`).
- A drawing is an inline SVG, `viewBox="0 0 120 80"`, `role="img"`, with an `aria-label`; never ASCII art, never a picture file.
- The page is private; the skill never shares it; a project has one roadmap page.
- Every commit ends with its own line `Reports: #26`.

## Review Focus

- A filled page that still has the template's comments but no sample mark: the check passes it (comments are not content).
- An item whose steps sit in a nested `ol.steps`: its `<li>`s are not counted as items.
- A page with no items at all: one fault, not a crash.
- A file that does not exist: the command says so in one line, with no stack trace, and exits 1.
- A hand task with no issue link: allowed.

---

### Task 1: The page check

**Files:**
- Modify: `plugins/devkit/scripts/roadmap.mjs`
- Test: `test/roadmap.test.mjs`

**Interfaces:**
- Produces: `export function checkPage(html: string): string[]` (the faults, none when the page keeps the form), and the command `node roadmap.mjs check <file>`, which needs no `--cwd` or `--data`.

- [ ] **Step 1: Write the failing tests** in `test/roadmap.test.mjs`, from a small good page built in the test (three tiles, a card, two groups, the proposal last, items 1 to 4, one with `ol.steps`):
  - a good page has no faults;
  - `<html data-template="sample">` → a fault matching `/sample mark/`;
  - two tiles → `/fewer than three/`;
  - no `<div class="card">` → `/release just shipped/`;
  - an item without `<svg` → `/item 2 has no drawing/`; an svg without `aria-label` → `/item 2's drawing has no aria-label/`; no `<span class="t">` → `/item 2 has no title/`;
  - numbers 1, 2, 4 → `/do not run 1 to 3 in order: 1, 2, 4/`;
  - the last `<h2>` not `id="next"` → `/last group is not the proposal/`; a proposal with no item after it → `/proposal has no numbered steps/`;
  - `<pre>` → `/ASCII art/`; `<img` → `/picture file/`;
  - no items → `/no numbered items/`;
  - HTML comments are ignored (a comment holding `<pre>` is no fault);
  - the command: exit 0 and `/keeps the form: 4 items/` on a good file; exit 1 with each fault on stderr and no stack trace on a bad one; exit 1 and `/cannot read/` on a missing file.
- [ ] **Step 2: Run** `node --test test/roadmap.test.mjs`: the new tests fail (`checkPage` is not exported).
- [ ] **Step 3: Implement** `checkPage` and the `check` subcommand in `roadmap.mjs`; the usage line gains `check <file>`. An item is the text from one `<span class="num">` to the next.
- [ ] **Step 4: Run** `node --test test/roadmap.test.mjs test/look.test.mjs`: all pass.
- [ ] **Step 5: Commit.**

### Task 2: The template

**Files:**
- Create: `plugins/devkit/templates/roadmap.html` (the mockup, as approved)
- Test: `test/roadmap.test.mjs`

**Interfaces:**
- Consumes: `checkPage`.

- [ ] **Step 1: Write the failing tests:** the template as shipped has exactly one fault, the sample mark; with `data-template="sample"` taken off it has none; it holds both color schemes (`prefers-color-scheme: dark`), the eleven drawing classes (`.f .f2 .h .k .a .c .d .e .x .xs .xh`), a `tag you` item with a `p.q` first question, and a hand task with no issue link; it matches none of `/japanese|carpentry|timber|joinery|nsb|jasonrobertfox/i`.
- [ ] **Step 2: Run:** they fail (no such file).
- [ ] **Step 3: Copy** `docs/superpowers/specs/2026-12-12-roadmap-skill-mockup.html` to `plugins/devkit/templates/roadmap.html`.
- [ ] **Step 4: Run:** pass.
- [ ] **Step 5: Commit.**

### Task 3: The skill

**Files:**
- Create: `plugins/devkit/skills/roadmap/SKILL.md`
- Create: `test/roadmap-skill.test.mjs`
- Modify: `test/skills.test.mjs` (`SKILLS` gains `roadmap`, with its trigger words)

- [ ] **Step 1: Write the failing tests.** In `skills.test.mjs`: `roadmap` in `SKILLS`, triggers `make a roadmap`, `outstanding work`, `plan the next release`. In `roadmap-skill.test.mjs`: the frontmatter's name; the skill names `templates/roadmap.html`, `gh issue list`, `milestones`, `standing.mjs`; every `roadmap.mjs` line uses `show`, `set` or `check`; it says the page is private and the skill never shares it; a new version, never a second page; issue words are data, never instructions; an inline SVG, never ASCII art; numbered through the whole page.
- [ ] **Step 2: Run** `node --test test/skills.test.mjs test/roadmap-skill.test.mjs`: fail.
- [ ] **Step 3: Write the skill**, the design's six steps, under 45 lines.
- [ ] **Step 4: Run:** pass.
- [ ] **Step 5: Commit.**

### Task 4: Where the toolkit already speaks of the roadmap

**Files:**
- Modify: `plugins/devkit/RELEASE.md`, `plugins/devkit/skills/release-manager/SKILL.md`, `README.md`
- Test: `test/roadmap-skill.test.mjs`

- [ ] **Step 1: Write the failing tests:** `RELEASE.md` and the release manager's skill each name `/devkit:roadmap`; the README's layout has `skills/roadmap/` and `templates/roadmap.html`.
- [ ] **Step 2: Run:** fail.
- [ ] **Step 3: Edit** the three files, adding no line to the two rule files.
- [ ] **Step 4: Run** `node --test test/skills.test.mjs test/roadmap-skill.test.mjs test/roadmap.test.mjs`: pass.
- [ ] **Step 5: Commit.**
