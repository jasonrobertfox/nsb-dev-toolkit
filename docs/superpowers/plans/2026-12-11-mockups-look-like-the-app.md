# A mockup looks like the app: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task, inline. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mockup of a screen is drawn on the design canvas from the project's own look, written down once per project as a design system; a screen that exists is copied then changed; something new is prototyped in the project's code by its work session before the plan.

**Architecture:** One new script, `look.mjs`, keeps each project's design-system address in the toolkit's data folder, as `roadmap.mjs` keeps the roadmap's; the two share one small library. The rest is words: the ask skill's three sizes, a recipe beside it (`skills/ask/mockups.md`) with what the Keep trial taught, the release manager's design step, the prototype step in the work brief and start-feature, and the one line each in `STANDARD.md` and the `CLAUDE.md` section.

**Tech Stack:** Node ESM scripts, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-11-mockups-look-like-the-app-design.md`

## Global Constraints

- `STANDARD.md` stays at 230 lines or fewer (227 now): its mockup rule is rewritten in place, no new lines.
- `skills/release-manager/SKILL.md` stays under 70 lines (68 now): its design step is rewritten in place.
- `skills/ask/SKILL.md` stays under 40 lines, `skills/start-feature/SKILL.md` under 60, `templates/claude-md-section.md` under 25.
- Superpowers' browser-tab companion stays out (the release manager keeps "never superpowers' browser-tab companion").
- A drawing in the chat stays for what is not a screen: a diagram, a flow, how branches move. Never ASCII art.
- A plain artifact page that walks through many small decisions is made only when Jason asks for one.
- The trial settled how a real screen is captured: from the project's own components and its built stylesheet (the browser tool does not hand back a live page's markup), with fonts, the mark and the stylesheet uploaded to the canvas (an app may serve them to its own origin only), and positions the app computes (a masonry) measured once in a browser and written in.
- Each commit is one plain sentence and ends with its own line `Reports: #24`.

## Review Focus

- A project with no look yet: the ask skill says to make one first (Design System type, from the code) and record it with `look.mjs set`; `look.mjs show` prints nothing then, and exits 0. Pinned in Task 1 and Task 2.
- An address that is not http(s) is refused by `look.mjs set` with nothing written. Pinned in Task 1.
- `roadmap.mjs` behaves exactly as before after the shared library is pulled out: its own tests still pass unchanged. Pinned in Task 1.
- A session with no canvas tools (a cloud session, a client without the Design type): the ask skill still says what to do (a private page with the real stylesheet, else an HTML file). Pinned in Task 2.
- A piece whose design says "prototype first": the brief and start-feature both put the prototype before the plan, with no tests and no review, and its pick written into the design doc. Pinned in Task 4.

---

### Task 1: `look.mjs` keeps a project's design-system address

**Lane:** look

**Files:**
- Create: `plugins/devkit/scripts/lib/address.mjs`
- Create: `plugins/devkit/scripts/look.mjs`
- Modify: `plugins/devkit/scripts/roadmap.mjs` (uses the library; behaviour unchanged)
- Test: `test/look.test.mjs` (new), `test/roadmap.test.mjs` (unchanged, must still pass)

**Interfaces:**
- Produces, in `lib/address.mjs`: `addressFile(dataDir, repo, folder) -> string` (`<dataDir>/<folder>/<owner>__<name>.json`), `readAddress(dataDir, repo, folder) -> string | null`, `setAddress(dataDir, repo, folder, url, what) -> void` (throws `the <what>'s address must be an http or https address, not "<url>"`), `addressCli(argv, { folder, what, usage }) -> void` (the `show|set <address> --cwd --data` command both scripts run).
- Produces: `look.mjs show|set <address> --cwd <projectDir> --data <dir>`, folder `looks`; `show` prints the address or nothing; `set` prints `The look of <repo> is <url>.`
- `roadmap.mjs` keeps exporting `roadmapFile`, `readRoadmap`, `setRoadmap` with their present signatures, now thin wrappers over the library (folder `roadmaps`).

- [ ] **Step 1: Write the failing tests** in `test/look.test.mjs`, shaped like `test/roadmap.test.mjs`:
  - `show with no look prints nothing`: status 0, stdout `''`.
  - `set then show prints the address, kept in the data folder and not in the project`: set `https://claude.ai/artifact/H2e4UVVzdLjaV9R2i6SVkW`, show prints it, `<data>/looks/o__n.json` exists, the project folder has no new file.
  - `set refuses what is not an address`: `set "Keep's look"` exits 1, stderr matches `/https? address/`, no stack trace (`/\n\s+at /` absent), show still prints `''`.
  - `the look and the roadmap are kept apart`: set both for one project, each `show` prints its own.

- [ ] **Step 2: Run** `node --test test/look.test.mjs`. Expected: FAIL, `look.mjs` not found.

- [ ] **Step 3: Implement** `lib/address.mjs` from the body of today's `roadmap.mjs` (same `ADDRESS` pattern, same `topOf`, same flag parsing, same `isMain` error handling left to each script), then `look.mjs` and the slimmed `roadmap.mjs` on top of it. Header comment of `look.mjs`: where a project's look is, one private Design System artifact in Jason's account, made from the project's own stylesheet and components; every canvas mockup for the project draws on it.

- [ ] **Step 4: Run** `node --test test/look.test.mjs test/roadmap.test.mjs`. Expected: all PASS.

- [ ] **Step 5: Commit**: "look.mjs keeps where each project's look is written down, beside the roadmap's address, sharing its code."

### Task 2: the ask skill draws a screen from the app's real look

**Lane:** words

**Files:**
- Modify: `plugins/devkit/skills/ask/SKILL.md` (the three sizes, around points 1 to 5)
- Create: `plugins/devkit/skills/ask/mockups.md` (the recipe)
- Modify: `test/skills.test.mjs` (the `ask makes every question…` test)

**Interfaces:**
- Consumes: `look.mjs show|set` from Task 1, named as `node "${CLAUDE_PLUGIN_ROOT}/scripts/look.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.

- [ ] **Step 1: Change the test first.** In the ask test:
  - `mustSay` drops `/only when Jason asks for one/`, `/clickable page/`, `/next to its design doc/` (their old meaning is gone) and adds `/design canvas/`, `/Design System/`, `/look\.mjs" show/`, `/look\.mjs" set/`, `/copied, then changed/`, `/prototype/`, `/only when he asks for one/`, `/mockups\.md/`, `/show_widget/`, `/on his phone/`, `/HTML file/`.
  - New asserts on the `**Visual**` size: it names `stylesheet`, `real sample content`, and says the chat's own styling and grey boxes are never used (`/never the chat's/`, `/grey boxes/`).
  - New: a diagram, a flow or how branches move is still drawn in the chat (`/diagram/` in the sizes part).
  - New: `skills/ask/mockups.md` exists, is under 40 lines, and says `/built stylesheet/`, `/upload/`, `/same origin|own origin/`, `/measure/`, `/Design System type/`, `/look\.mjs" set/`, `/live screen|real screen/`.
  - Keep: the card order, `(Recommended)`, `Never ASCII art … AskUserQuestion preview`, under 40 lines.

- [ ] **Step 2: Run** `node --test --test-name-pattern "ask makes every question" test/skills.test.mjs`. Expected: FAIL on the new words.

- [ ] **Step 3: Rewrite the three sizes** in `ask/SKILL.md`:
  - **Words**: unchanged.
  - **Visual** (any screen, layout, component, colours or placement, big or small): made on the design canvas, a design from Jason's Design type, private to him, the alternatives as artboards side by side; drawn from the project's look (its design system, found with `look.mjs" show`; none yet: make it first, as `mockups.md` says, and `look.mjs" set` its address); its real stylesheet, fonts, colours, spacing, components' markup and real sample content; never the chat's styling, never grey boxes. A screen that exists is copied, then changed: from the preview of `develop` (or its dev server, or the project's code where neither runs). The chat carries the card, the link and the buttons. A big feature: the same canvas with an artboard per screen, linked so it clicks through, which Jason opens on his phone. A plain page walking through many small decisions only when he asks for one.
  - **New, nothing to copy**: a new screen or component is prototyped in the project's own code by the piece's work session, on its branch, before its plan; the design says "prototype first".
  - The chat's inline drawing (`show_widget`) stays for what is not a screen: a diagram, a flow, how branches move. A session with no canvas: a private page linking the project's real stylesheet; none either: an HTML file sent to Jason.
  - The picked canvas's link goes in the design doc.

- [ ] **Step 4: Write `mockups.md`**, the recipe in plain steps, from the Keep trial: making a project's design system (Design System type from the code: tokens from its CSS variables, its font files, its mark, its built stylesheet as `components/bundle.css`, a README naming its screens' markup; then `look.mjs" set`); drawing a screen on the canvas (markup from the components, the built stylesheet and the fonts and mark uploaded to the canvas since an app may serve them to its own origin only, positions the app computes measured once in a browser and written in, the design system installed); putting the live screen beside it when fidelity is the question. Under 40 lines.

- [ ] **Step 5: Run** the ask test again. Expected: PASS.

- [ ] **Step 6: Commit**: "A mockup of a screen is drawn on the design canvas from the project's own look, written down once, and something new is prototyped in its code."

### Task 3: the release manager's design step makes the mockup that way

**Lane:** words

**Files:**
- Modify: `plugins/devkit/skills/release-manager/SKILL.md` (Planning, step 2; no new lines)
- Modify: `test/skills.test.mjs` (the release-manager test)

- [ ] **Step 1: Test first.** In the release-manager test add: the planning part says `/design canvas/`, `/\/devkit:ask/` before `start-work.mjs` (kept), `/prototype first/`, and that the release manager does not build the prototype (`/does not build the prototype|builds no prototype/`); the doc carries the canvas's link (`/canvas's link/`). Keep `never superpowers' browser-tab companion` and the under-70-lines check.

- [ ] **Step 2: Run** `node --test --test-name-pattern "release-manager|release manager" test/skills.test.mjs`. Expected: FAIL on the new words.

- [ ] **Step 3: Rewrite step 2's mockup sentence**: a visual question is a mockup on the design canvas made as `/devkit:ask` says, from the project's look, a screen that exists copied then changed; never superpowers' browser-tab companion; a new screen or component with nothing to copy gets a short design that says "prototype first", and its work session builds the prototype, not you; the doc has the picked canvas's link in it. Same line count.

- [ ] **Step 4: Run** the test again, plus `node --test test/start-work.test.mjs`. Expected: PASS.

- [ ] **Step 5: Commit**: "The release manager makes a piece's mockup on the design canvas from the project's look, and sets up something new as prototype first."

### Task 4: a work session prototypes before its plan when its design says so

**Lane:** words

**Files:**
- Modify: `plugins/devkit/templates/work-brief.md` (step 2)
- Modify: `plugins/devkit/skills/start-feature/SKILL.md` ("Started from a brief" and step 10)
- Modify: `test/start-work.test.mjs` (the brief), `test/skills.test.mjs` (start-feature)

- [ ] **Step 1: Tests first.**
  - `start-work.test.mjs`, in `planWork names the branch…`: the brief matches `/prototype first/`, and the prototype comes before `superpowers:writing-plans` in the brief's text; it says `/no tests and no review/`, `/your own dev server|your worktree's dev server/`, `/into the design doc/`.
  - `skills.test.mjs`, start-feature: the "Started from a brief" part says `/prototype first/` before `/Jason's OK before any code/`; step 10 says a design that says "prototype first" gets its prototype before the plan.

- [ ] **Step 2: Run** `node --test test/start-work.test.mjs` and `node --test --test-name-pattern "start-feature" test/skills.test.mjs`. Expected: FAIL.

- [ ] **Step 3: Write it.** Brief step 2 gains, at its start: if your design says "prototype first", first build a throwaway prototype in the project's own code on this branch, no tests and no review, label the issue `to-look` and show it to Jason on your worktree's own dev server as step 7 says, write what he picks into the design doc and commit it, then write the plan. start-feature's "Started from a brief" and step 10 say the same in a clause each.

- [ ] **Step 4: Run** both again. Expected: PASS.

- [ ] **Step 5: Commit**: "A work session whose design says prototype first builds a throwaway prototype in the project's code and gets Jason's pick before its plan."

### Task 5: the standard and the `CLAUDE.md` section say it in their one line each

**Lane:** words

**Files:**
- Modify: `plugins/devkit/STANDARD.md` (the second rule of "Asking Jason", in place)
- Modify: `plugins/devkit/templates/claude-md-section.md` (the asking line, in place)
- Modify: `test/skills.test.mjs` (`STANDARD.md says how every session asks Jason`, the section test)

- [ ] **Step 1: Tests first.** The Asking Jason section names `design canvas`, `project's look` (or `own look`), `copied, then changed`, `prototype`, keeps `side by side`, `ASCII art`, `clickable`; the section's asking line names `the app's own look` and keeps `side by side`, `ASCII`. STANDARD still ≤ 230 lines, the section < 25.

- [ ] **Step 2: Run** `node --test --test-name-pattern "asks Jason|CLAUDE.md section" test/skills.test.mjs`. Expected: FAIL.

- [ ] **Step 3: Rewrite the two lines.** STANDARD rule: a screen's mockup is made on the design canvas from the project's own look (its stylesheet, components and real content, written down once as a design system), a screen that exists copied, then changed, its alternatives side by side; a big feature is a clickable canvas Jason can open on his phone; something new is prototyped in the project's code first; what is not a screen is drawn in the chat; nothing is ever drawn in ASCII art. Its why line stays. The section's line: draw a screen from the app's own look (its stylesheet, its markup, real content), an existing screen copied then changed, its alternatives side by side on a page; never in ASCII art.

- [ ] **Step 4: Run** the two tests again. Expected: PASS.

- [ ] **Step 5: Commit**: "The standard and the CLAUDE.md section say a mockup is made from the app's own look."

### Task 6: Keep's look is on record

**Lane:** look

- [ ] **Step 1:** `node plugins/devkit/scripts/look.mjs set https://claude.ai/artifact/H2e4UVVzdLjaV9R2i6SVkW --cwd "C:/Software Development/keep" --data "C:/Users/Jason Fox/.claude/plugins/data/devkit-nsb"`. Expected: `The look of jasonrobertfox/nsb-keep is https://claude.ai/artifact/H2e4UVVzdLjaV9R2i6SVkW.`
- [ ] **Step 2:** `show` with the same flags prints it. Nothing to commit: the address lives in the data folder.

### Before hand-over

- [ ] Run the tests for what was touched, once: `node --test test/look.test.mjs test/roadmap.test.mjs test/skills.test.mjs test/start-work.test.mjs`. Expected: all PASS.
