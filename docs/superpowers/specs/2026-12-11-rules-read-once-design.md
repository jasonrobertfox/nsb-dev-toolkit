# Each session reads its rules once

December 11, 2026 · designed with Jason in the release session for v0.8.0 · Jason read it and asked for it as part of v0.8.0 ("I don't know why you didn't bring up the cleanup design as part of this"); the loose ends and the one-piece shape were added after he read it, and he OKs the plan · nothing built yet

## Why

Jason: "Is there a way to streamline the rules? Is this just rules inside the toolkit and unrelated to superpower stuff? Is there a way to audit the rules as a total package and see if there's anything duplicative or contradictory?"

The audit is `2026-12-11-rules-audit.md`, beside this file; its C, S, D and E numbers are used below. What it found, for the rules as v0.8.0 has them:

- A work session reads about 13,000 words before it builds, half the toolkit's and half superpowers'. Almost half of `STANDARD.md` is sections a work session never acts on.
- 57 rules are written more than once, 47 of them three times or more, and the tests pin about 600 exact phrases, so a change of one word touches many files. "Landed" becoming "finished" showed the cost.
- 31 places where the toolkit's own rules disagree or can be read two ways, and 16 where superpowers tells a session something the toolkit contradicts without saying so.

## Goals

- Each kind of session reads only the rules it acts on, and each rule is written in one place.
- The long ordered command lists become scripts, so they are done the same way every time and need no prose.
- The toolkit says plainly, in one table, what it changes or drops in superpowers.
- The contradictions the audit found are settled, by the rulings below.

## Not goals

- No change to superpowers itself, and no new step for Jason. Two things he will notice: a light release gets a review pass, and a piece stops showing as waiting on him once he has answered.
- No new rules beyond the rulings below.

## Approaches

- **A. One page per reader, scripts for the long steps, one superpowers table (picked; Jason left the how to the release manager).**
- **B. Trim the standard where it is.** Cheaper, but the copies in the brief, the skills and the tests stay, and drift again.
- **C. Drop superpowers and write its method into the toolkit.** It would halve what a work session reads, but it throws away a method Jason asked to have in the chain, and its later improvements.

## What gets built, as one piece in two lanes

It is one piece, so Jason has one plan to OK and v0.8.0 one more check. Both lanes edit the hand-over and release-manager skills, so the scripts lane is built first and the pages lane after it.

### Lane 1: the long steps become scripts

- **`hand-over.mjs`** does a work session's hand-over: rebases on the right base (`origin/main` for a patch, the piece it was cut from, else `origin/develop`), refuses a commit without its `Reports: #n` line or with a closing word, pushes the branch, marks the board, sets the label back to `building`, and prints the note's facts, saying when the piece is a patch. The session still runs its own tests and writes the note's words.
- **`finish.mjs`** does the release manager's side of a hand-over: brings `develop` current, merges the branches named, stops for conflicts, runs the whole check, and only on a pass pushes `develop`, labels the issues `finished` and sweeps each piece. It refuses to merge a patch into `develop` (C1).
- **`ship.mjs`** does the ship after Jason's yes: the version commit, `main` fast-forwarded, the pushes, the project's ship command, the tag, the notes, the GitHub release and the issues closed. It refuses to push code that has no passing check, allowing only a version commit made since that check (the version in `package.json` or `plugin.json`, and the changelog), which settles C6.
- The guard treats these three as it treats a push: `finish.mjs` and `ship.mjs` run only for the release manager.
- The skills then name the script and what to do when it stops, in place of the command lists.

### Lane 2: one page per reader

- **Three pages in place of one standard.** `STANDARD.md` keeps what every session needs: branches, versions, commits and labels, asking Jason, the two levels. A new work page holds everything a work session acts on, and a new release page everything the release manager acts on. A work session reads the first two, never the third.
- **The brief shrinks** to what is particular to the piece (its branch, issues, area, design) and a pointer to the work page. No rule lives only in the brief, so a session can always re-read its rules (C18).
- **A skill holds steps, not rules.** Where a skill needs a rule it points to the page that has it.
- **The copy in each project's `CLAUDE.md`** stays, for cloud sessions, and is the one copy allowed; it is cut to the rules a cloud session can act on.
- **One table of superpowers steps**, on the work page, with the release manager's rows on the release page: each step the toolkit keeps, changes or drops, and why in a few words. The rulings for the silent ones:
  - Brainstorming ends at the approved design in a managed project; the plan is the work session's (S1). Its text sketches and browser tab are never used, and its builder check is dropped: Jason approves the design.
  - "Never say tests pass without running them" holds, and a passing receipt or a run earlier in the session on the same code counts (S2).
  - Code review inside a session is dropped; the review is at the release, in every project (below).
  - Building is inline, task by task; helper agents may build lanes side by side (C31). Systematic debugging is kept as it is.
- **The tests pin less.** They keep a cap on each page's length, check that every command a page names exists, and check a few words that must never come back (`landed`, `handed-over` as a label). The roughly 600 phrase pins go.
- **Dead rules go**: the audit's section 5.

## Rulings

Jason's:

- **Every release gets one review pass, light or full** (Jason picked "B: at the release"): `/code-review` and `/security-review` on `origin/main..develop` before "Ready to release?", what is serious fixed on `develop`, the rest filed as issues. The brief's "the review is at release" is then true everywhere (C2).

The release manager's, each making the rules say one thing:

- A file outside a session's area: it just touches it, with no board read and no message (C9).
- `planned` is set when the release manager takes an issue into a release's planning (C10). `to-look` is set back to `building` by the session as soon as Jason has answered (C11). The labels' descriptions match the standard (C12).
- "Once" for the whole check means once per merge into `develop`, and once on what ships, free while the receipt stands (C3, C8). A work session runs it only on Jason's word (C4), and runs the tests for what it touched after the hand-over's rebase (C5). A basics ship that needs a merge commit checks that commit (C7).
- A plain go-ahead, a plan's OK included, is one line with yes or no, not a card (C19).
- `develop` takes no more merges from "Ready to release?" until the ship, in a light project as in a full one (C27).
- If Jason says no to closing sessions, nothing of an open session's is removed either (C29).
- In a managed project a small fix always has its short design, and `start-feature` no longer offers to go ahead without the release manager (C14, C15).
- The release manager's preview is the stated exception to "a session starts no dev server" (C13).
- Work on the toolkit from another project is set up with `start-work.mjs` in the toolkit's repo, cut from `origin/develop`, and handed over like any piece (C21).

The remaining findings (C16, C17, C20, C22 to C25, C28, C30, the D and E lists) are wording: the builder makes each rule say what the scripts do. One that would change what Jason sees or does comes back to him.

## Loose ends this piece also closes

Jason: "I don't want to have outstanding stuff that's just floating around."

- The sweep still says "landed" to whoever runs it (`cleanup.mjs`: "no worktree or branch here has all its work landed"); it says "finished", and the word leaves the code's comments and names where that is a plain rename.
- From fix #19's hand-over: `refresh.mjs`'s refusal in a checkout that lags `origin/develop` says where the develop checkout is; the stale "refused here" comment in `start-work.mjs` is corrected; the refresh has a test in a linked worktree cut from `main`, and its command line's refusal and exit code are tested; the sweep reads the settings after its own fetch.
- `devServer.oneAtATime` is read by `ports.mjs`, which refuses a second server in a project that sets it and says who holds the one, or the setting goes: the builder picks the one that needs no change in a project (C13).
- The two settings no rule uses, `counters` and `commands.patch`, go from the template and are ignored where a project still has them.

Not in this piece, and said so in the hand-over note: the empty `toolkit-update.mjs` and the `toolkit` line in the toolkit's own settings, which stay until no session started on 0.7 is running.

## What done looks like

- A work session's toolkit reading is at most half of today's, measured in words, with a test holding the cap.
- No rule the audit lists as written three times or more is written more than once outside the `CLAUDE.md` copy.
- A hand-over, a finished piece and a ship are each one command.

## Left to the builder

The pages' names, the scripts' flags, how the guard recognises the three scripts, and which tests go.
