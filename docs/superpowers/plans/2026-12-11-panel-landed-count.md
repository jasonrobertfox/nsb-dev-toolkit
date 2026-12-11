# The panel counts landed work: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, inline. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Four status labels (`planned`, `building`, `to-look`, `landed`); a landed piece has no card on the panel and is counted on the line under the project's name; the dashboard text and page use the same count and words.

**Architecture:** `labels.mjs` owns the four labels and moves a repo off the old ones inside `ensure`. `standing.mjs` reads an old label as its new one (so a reading is right before a repo is moved), reports `progress: { total, building, waiting, landed }` and keeps landed pieces in `items` for the page. The panel draws cards for building and to-look items only and puts `◆ N landed` on the release line; the dashboard text and page follow.

**Tech Stack:** Node ESM scripts with `node:test`; the panel is TSX tested with `claude plugin test plugins/devkit-panel`.

**Spec:** `docs/superpowers/specs/2026-12-11-panel-landed-count-design.md`, mockup `docs/superpowers/specs/2026-12-11-panel-landed-count-mockup.html`.

## Global Constraints

- Status labels, in order: `planned`, `building`, `to-look`, `landed`. `landed` is `in-release` renamed: issues carrying it keep it.
- Jason, 2026-12-11, changing the design: "it makes sense to highlight things that need to be looked at." So `to-look` stays, highlighted as today (ochre ●, "waiting on you", a line in Needs you). Only `handed-over` goes: an open issue carrying it moves to `building`; the label is deleted from the repo. Safe to run twice.
- Words Jason reads: "building", "waiting on you", "landed", "live". "In release", "handed over" and "back" go. A session waiting on his answer still says so.
- Panel line with landed: `v0.51.0 next · ◆ 2 landed · live v0.50.1` (◆ in the landed green). None landed: as today. Nothing building, some landed, ready: `v0.51.0 · ◆ 5 landed · ready to ship on your yes`, no bar, no cards.
- The count opens the project's open issues labelled `landed` on GitHub.
- No changelog entry or version: the release manager's.

## Review Focus

- A repo not yet moved (issues still on `handed-over`, `in-release`): the panel, text and page read them as building, landed. Tested in Task 3 and Task 6.
- A repo with both `in-release` and `landed` labels (half-moved): ensure moves the issues and deletes `in-release`, never fails on the rename. Tested in Task 1.
- Landed with a piece still waiting on his look: not ready. Tested in Task 3.
- Landed but some issues unread (200-issue limit) or next version unknown: no "ready to ship", the line shows `next … · ◆ N landed · live …`. Tested in Task 3 and Task 7.
- A batch whose issues have all landed: no bubble; a batch half landed is a bubble of the building ones only. Tested in Task 3 (batches over building items) and Task 6.
- A stored panel reading from before this change (old `progress.back`): the view's shape tag moves on, so it is read again. Task 6.

---

### Task 1: Four labels, and ensure moves a repo off the old ones

**Lane:** Labels

**Files:**
- Modify: `plugins/devkit/scripts/labels.mjs`
- Test: `test/labels.test.mjs`

**Interfaces:**
- Produces: `STATUS_LABELS = ['planned','building','to-look','landed']`; `RETIRED_LABELS = { 'handed-over': 'building', 'in-release': 'landed' }` (frozen); `ensureLabels(repo, exec) -> { created: string[], moved: number[], removed: string[] }`; `setStatus` unchanged in shape, refuses the retired names.

- [ ] **Step 1: Write the failing tests** in `test/labels.test.mjs`, replacing the five-label ones:
  - `the four status labels, in order` → `deepEqual(STATUS_LABELS, ['planned','building','to-look','landed'])`.
  - `ensure renames in-release to landed when landed is missing, so its issues keep it` → label list `[planned, building, in-release]`: one call `gh label edit in-release --repo o/n --name landed --description …`, `created` is `[]`, no `gh label create landed`.
  - `ensure moves open handed-over issues to building and deletes that label` → `gh issue list --repo o/n --label handed-over --state open --json number --limit 1000` returns `[{number:4},{number:7}]`; one `gh issue edit` each, `--add-label building`, removing every other status and old label; then `gh label delete handed-over --repo o/n --yes`; `moved` `[4,7]`, `removed` `['handed-over']`. `to-look` is left alone.
  - `ensure with both in-release and landed moves in-release issues to landed and deletes in-release` → issue 9 edited to `--add-label landed`, `gh label delete in-release --yes`.
  - `ensure run twice changes nothing the second time` → label list `[planned, building, to-look, landed, bug]`: one call only, all three results empty.
  - `setStatus refuses a retired label` → `setStatus('o/n', 1, 'handed-over', exec)` throws `/not a status/`, no call; `setStatus(… 'landed')` removes `planned,building,to-look` plus the two old ones.
- [ ] **Step 2: Run** `node --test test/labels.test.mjs` — expect FAIL (five labels, no moves).
- [ ] **Step 3: Implement** in `labels.mjs`: LABELS become planned, building, to-look (as today), `landed` (`0e8a16`, "On develop, in the next release; not shipped yet"). `setStatus` removes every other status and every retired label in its one call. `ensureLabels`: read the label list once; for `in-release` with no `landed` → `gh label edit … --name landed --description`; with `landed` → move its open issues then delete; for `handed-over` → move open issues to `building`, delete. Then create what is still missing. The CLI prints what it created, moved and removed, or `the four status labels are as the standard says`. Header comment: four labels.
- [ ] **Step 4: Run** `node --test test/labels.test.mjs` — PASS.
- [ ] **Step 5: Commit** `The status labels are planned, building, to-look and landed, and ensure moves a repo off the old ones.` + `Reports: #22`.

### Task 2: The audit checks for the four labels and names old ones left

**Lane:** Labels

**Files:**
- Modify: `plugins/devkit/scripts/audit.mjs:233-243` (the `status-labels` check only)
- Test: `test/audit.test.mjs`

**Interfaces:**
- Consumes: `STATUS_LABELS`, `RETIRED_LABELS` from Task 1.

- [ ] **Step 1: Write the failing test** `old status labels left in a repo are named` → `gh label list` gives the four plus `handed-over`: `status-labels` is not ok, `found` matches `/old: handed-over/`, the fix says `labels.mjs ensure`. And the standard line reads `the four status labels: planned, building, to-look, landed`.
- [ ] **Step 2: Run** `node --test test/audit.test.mjs` — FAIL.
- [ ] **Step 3: Implement**: "five" → "four" in the check's words; after the missing check, any `RETIRED_LABELS` key present → `notOk('old: …', 'move off them (labels.mjs ensure)')`; missing and old together are named in one line.
- [ ] **Step 4: Run** `node --test test/audit.test.mjs` — PASS.
- [ ] **Step 5: Commit** `The audit checks for the four status labels and names any old one left.` + `Reports: #22`.

### Task 3: Standing counts landed work and is ready when nothing is out

**Lane:** Standing and dashboard

**Files:**
- Modify: `plugins/devkit/scripts/standing.mjs`
- Test: `test/standing.test.mjs`

**Interfaces:**
- Consumes: `STATUS_LABELS`, `RETIRED_LABELS`.
- Produces: `items: { number, title, status: 'building' | 'to-look' | 'landed', url }[]`, landed last, the rest as today, each by number; `progress: { total, building, waiting, landed }`; `READY_TO_SHIP = 'everything has landed: ready to ship on your yes'`; `WAITING_ON_LOOK = 'waiting on you'` kept, one needsYou line per to-look item as today; `batches` are of items not landed. `repo` is already in the Standing.

- [ ] **Step 1: Write the failing tests** (rewriting the status ones):
  - `an old label is read as its new one` → issues labelled `to-look`, `handed-over`, `in-release`, `landed`, `building` give statuses to-look, building, landed, landed, building; an issue with `building` and `in-release` is landed (furthest along).
  - `progress counts building, waiting and landed` → `{ total: 4, building: 1, waiting: 1, landed: 2 }`.
  - `everything landed and nothing building: ready to ship on his yes` → needsYou `[{ number: null, title: next, why: READY_TO_SHIP, url: null }]`; READY_TO_SHIP matches `/ready to ship on your yes/`.
  - `something building, or waiting on his look: not ready` → landed plus one building: needsYou `[]`; landed plus one to-look: needsYou is that look only.
  - `batches leave out landed issues` → a board entry on #1 (building) and #2 (landed) forms no batch; on #1 (building), #3 (to-look) forms one.
  - The 200-issue test keeps: no ready entry with landed only.
- [ ] **Step 2: Run** `node --test test/standing.test.mjs` — FAIL.
- [ ] **Step 3: Implement**: a status is `RETIRED_LABELS[name] ?? name` for names in STATUS_LABELS or RETIRED_LABELS; furthest along by STATUS_LABELS order; `planned`/none counts as later. Ready when `known && landed > 0 && building === 0 && waiting === 0`. `batchesOf(entries, items not landed)`.
- [ ] **Step 4: Run** `node --test test/standing.test.mjs` — PASS.
- [ ] **Step 5: Commit** `Standing counts landed work, reads the old labels as the new, and is ready to ship when nothing is out.` + `Reports: #22`.

### Task 4: The dashboard text says building, waiting on you and landed

**Lane:** Standing and dashboard

**Files:**
- Modify: `plugins/devkit/scripts/dashboard.mjs` (`STATUS_WORDS`, `progressOf`, `renderText`; `textBar` goes)
- Test: `test/dashboard.test.mjs`

**Interfaces:**
- Consumes: Task 3's `items`, `progress`.

- [ ] **Step 1: Write the failing tests**:
  - `renderText: each project leads with its next release, the landed count, how many are building, then what is live` → header `NSB portal  next v0.48.0  ◆ 2 landed  1 building  1 waiting on you  live v0.47.0 (2026-12-09)`; only items not landed listed, each ending `building` or `waiting on you`; no `back`, `in release`, `handed over`, `■`.
  - `renderText: none landed leaves the count out; nothing out lists no piece` → with `landed: 0` no `◆`; with all landed, no item lines and no `nothing in flight`.
  - The old bar tests (`full only when all are back`, `scaled to twelve cells`) go.
- [ ] **Step 2: Run** `node --test test/dashboard.test.mjs` — FAIL.
- [ ] **Step 3: Implement**: `STATUS_WORDS` = planned, building, `to-look` → waiting on you, landed; `progressOf` from standing or counted (old names read through `RETIRED_LABELS`); header columns name, `next …`, `◆ N landed` or empty, `N building` or empty, `N waiting on you` or empty, live.
- [ ] **Step 4: Run** `node --test test/dashboard.test.mjs` — PASS.
- [ ] **Step 5: Commit** `The dashboard text counts what has landed and lists only what is still out.` + `Reports: #22`.

### Task 5: The dashboard page shows the count and lists landed pieces under it

**Lane:** Standing and dashboard

**Files:**
- Modify: `plugins/devkit/scripts/dashboard.mjs` (page tokens, `STATUS_TOKENS`, `progressBlock`, `projectSection`), `plugins/devkit/skills/dashboard/SKILL.md` (step 2 as today: each look he owes and each release ready for his yes)
- Test: `test/dashboard.test.mjs`, `test/dashboard-skill.test.mjs` if it pins the words

- [ ] **Step 1: Write the failing tests**:
  - `the page: the bar is the pieces still out; the caption counts them and what has landed` → 1 building, 1 to-look, 2 landed: `.seg st-to-look` then `.seg st-building`, caption `1 building · 1 waiting on you · ◆ 2 landed`, aria-label the same.
  - `the page: everything landed is ready: no bar, the caption says ready to ship on your yes` → caption `◆ 3 landed: ready to ship on your yes` with class `ready`, no `.bar`.
  - `the page: the rows still out, then the landed pieces under the count with a landed chip` → rows in that order, chips `waiting on you` / `building` / `landed`, class `st-landed`.
  - The contrast test runs over the tokens `st-landed`, `st-look`, `st-building`; none of `st-handed`, `in release`, `handed over`, `back` in the page.
- [ ] **Step 2: Run** `node --test test/dashboard.test.mjs test/dashboard-skill.test.mjs` — FAIL.
- [ ] **Step 3: Implement**: tokens `st-landed` (the old release greens), `st-look`, `st-building`; `progressBlock` as tested; nothing out and none landed keeps "Nothing in progress".
- [ ] **Step 4: Run** the same — PASS.
- [ ] **Step 5: Commit** `The dashboard page counts what has landed and lists it under the count.` + `Reports: #22`.

### Task 6: The panel draws only what is still out

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (`pick`, `STATUS_*`, `caption`, `card`, `piecesOf`, `shownLanes`, the view's shape tag `view-7` → `view-8`)
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: Task 3's JSON (`repo`, `items`, `progress.landed`).
- Produces: `Project.items` building and to-look only; `Project.landed: number`; `Project.landedAt: string | null` = `https://github.com/<repo>/issues?q=is%3Aissue+is%3Aopen+label%3Alanded` when `repo` is `owner/name`.

- [ ] **Step 1: Write the failing tests** (the fixture's `in-release` and `handed-over` become `landed` and `building`; the handed-over and in-release card tests go):
  - `a landed piece has no card and no segment in the bar` → reading with #147 landed, #151 building: no `#147` in the pane, bar picture has one rect.
  - `old labels in a reading: in-release counts as landed, handed-over draws as building` → #147 `in-release` not drawn and counted; #12 `handed-over` drawn with ◔.
  - `a piece waiting on his look keeps its ochre ●, its lanes and its segment` (as today).
  - `a batch is a bubble of its issues still out` → batch [#1 landed, #2 building, #3 to-look] is a bubble of two.
  - `a card a session asks about keeps the dot, its question and its lanes` (kept, renamed from the to-look test).
- [ ] **Step 2: Run** `claude plugin test plugins/devkit-panel` — FAIL.
- [ ] **Step 3: Implement**: `pick` splits items into those still out and the landed count (`landed`, `in-release` landed; `to-look` stays; anything else building); a card is building (subtle outline) or waiting on him (● ochre, as today, also when a session asks); the caption under the bar stays, without "back": `1 building · 1 waiting on you`, also the bar's alt.
- [ ] **Step 4: Run** `claude plugin test plugins/devkit-panel` — PASS.
- [ ] **Step 5: Commit** `The panel draws a card only for work still out.` + `Reports: #22`.

### Task 7: The panel's line counts what has landed and says when it is ready

**Lane:** Panel

**Files:**
- Modify: `plugins/devkit-panel/hooks/register.tsx` (the dim line under the name, `inProgress`, the widget), `plugins/devkit-panel/README.md`, `plugins/devkit-panel/.claude-plugin/plugin.json` description if it names "waiting on you" for looks
- Test: `plugins/devkit-panel/hooks/register.test.tsx`

**Interfaces:**
- Consumes: Task 6's `landed`, `landedAt`.

- [ ] **Step 1: Write the failing tests**:
  - `with some landed the line reads next, the landed count, then live` → `v0.48.0 next · ◆ 2 landed · live v0.47.0`; the ◆ in `STATUS_FILL.landed`.
  - `with none landed the line is as today` → `v0.48.0 next · live v0.47.0 · 9 Dec`.
  - `nothing out and some landed, ready: the line says ready to ship on your yes, no bar, no cards` → `v0.53.0 · ◆ 1 landed · ready to ship on your yes`; the project is not in the quiet group.
  - `landed but not ready (issues unread): the line keeps next and live` → `v0.53.0 next · ◆ 1 landed · nothing shipped yet`, still in progress.
  - `the count opens the project's landed issues on GitHub` → pressing it opens `https://github.com/o/portal/issues?q=is%3Aissue+is%3Aopen+label%3Alanded`; no repo, no button.
  - `the widget line counts what is out and landed` → `v0.48.0 1 building · 1 on you · ◆ 2 landed`.
- [ ] **Step 2: Run** `claude plugin test plugins/devkit-panel` — FAIL.
- [ ] **Step 3: Implement**: the line as a row: the words before, the count as a plain Button (◆ green, `N landed`), the words after; each part truncates. `inProgress` = items still out, landed > 0, or a session waiting. README: the words, the count and the ready line, no handed-over/in-release cards.
- [ ] **Step 4: Run** `claude plugin test plugins/devkit-panel` — PASS.
- [ ] **Step 5: Commit** `The panel's line counts what has landed, opens those issues, and says when the release is ready.` + `Reports: #22`.

---

Outside this area, for the hand-over note and the release manager: `setStatus` refuses `handed-over` once this lands, so the hand-over step that sets it (#21's file) must stop; `to-look` stays, so start-feature and the work brief are fine; and the release-manager skill should run `labels.mjs ensure` when it starts a release so a repo moves off the old labels.
