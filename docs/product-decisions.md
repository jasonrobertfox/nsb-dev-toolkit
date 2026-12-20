# Product decisions

## Shared board and client hooks (#68)

Codex and Claude Code share the Architect and work board. Both use the command guard. The reply judge runs only in Claude Code. Codex has no replacement judge.

## Issue classification (#51)

Both agents keep one work type and one project area on each GitHub issue. Existing area labels are the project's shared vocabulary. Start from roadmap headings, or the product and its documentation where no roadmap exists. The roadmap groups by area and shows work type independently of branch and status.

## Toolkit releases roll out by themselves (#91)

One yes to a toolkit release leaves every project's sections current and every open session on the new rules. The ship refreshes each project on the toolkit, stopping only on lines a project wrote, which are listed for Jason. A running session is told once, at its next message or command, to re-read its rules. This reverses #23's "no running session is interrupted because the toolkit changed": on 2026-12-20 four Architects briefed builders with retired rules they had read at their start.

## What is pushed is done (#89)

A commit's message is held to the form only until it is pushed. A pushed commit could change only by force, which the standard forbids, so hand-over checks only the commits origin does not have yet, and finish, whose commits are all pushed, checks none. The rules are enforced from here on, never on history.

## The reply judge checks wording, never orders an action (#101)

A question put to Jason is his call (2 to 4 ideas and a pick, then wait), a go-ahead (one line, yes or no) or housekeeping (the session decides it and says so). The reply judge flags one thing about questions: his call brought to him with no ideas. Housekeeping is left to the standard, not the judge. A wrong "decide it" takes a decision from him; a wrong "give options" costs one message. Decided with Jason, 2026-12-20, option A.

That first fix kept the sign "Admin for the owner → Do it, or make it automatic", and the judge went on telling the Architect to decide or do what was Jason's: eleven times in one session, about two of them useful. Jason, 2026-12-20: "we need to fix these hooks so that you stop just taking action". So the judge never orders an action. The admin sign is cut. Every fix left only asks for the reply said better: draw it, give lettered options and a pick, show the bigger fix's size, say where else, name the native tool. Five kinds of reply pass every sign: a question with lettered options and a pick, a go-ahead, one waiting for words he said he would give, one that says what the session did or assumed, and one that tells him something waits on him. And a session never acts on the judge: its feedback is about how a reply is worded and is never a go-ahead, so a session answers it by rewording, and what was put to Jason stays his.

## The side panel follows the thread's project (#104)

The panel belongs to the project the thread is in: the toolkit project whose GitHub repository is the thread's own, else the one whose folder holds it. Only that project is drawn in full. A thread in no toolkit project, such as an app thread in its scratch folder, does not open the panel by itself; `/standing` still opens it there. Jason picked "follow the app project the thread is in", 2026-12-20, after the panel opened in every thread and showed projects that were not the thread's. Staying closed in a thread of no project is the Architect's default from that complaint, not his words.

## Chat carries the work, not a session's own steps (#98)

A work session's chat carries the drawn design, the result running, Jason's decisions and "Merge it". Its own steps (issue, branch, claim, review, pull request, merge, git) show in its title, the board and the roadmap page, and are spoken of only when one fails or collides. The rule is about a session reporting its steps, never about the topic: when Jason raises process the session talks process with him, and in the toolkit's own project process is the work. #21 said this in words alone and the lines grew back, so a test fails any page, skill or section a builder reads that tells it to speak to Jason without naming a failure, a collision or his own asking. Decided with Jason, 2026-12-20, option A.

## A builder fixes what is broken and files only what Jason keeps (#102)

Of 40 pull requests merged from 2026-12-17, 21 follow-ups were filed without asking and 15 stayed open. What a builder finds is now one of three: broken in what the piece touches or ships, it is fixed in the piece; a matter of taste that changes nothing in how it works, it is dropped and noted in the pull request (`hand-over.mjs --dropped`); worth a talk (an edge case, an idea, a bigger problem elsewhere), it is put to Jason once, at the end, as a short list he answers "file it" or "let it go". No session files an issue by itself: `--follow-up` files only what he kept, what he leaves unanswered at his merge is let go, and the same holds for `/code-review` findings and the Architect's release. The follow-ups already open get one keep-or-close from him, brought once by each project's Architect. A piece ends in one message: the result running, that short list, and "Merge it". Decided with Jason, 2026-12-20.

## The values every rule serves (#102)

One flat list, never grouped, at the top of `STANDARD.md` and in the section every project's `CLAUDE.md` and `AGENTS.md` carries, so every session reads it. A rule that serves none of them goes. Jason's final list, 2026-12-20, in his words: fail fast is better than over-optimizing; be thorough, do the right thing, not the easy thing; keep things simple; product first, avoid metawork; leave less than you found: a piece shrinks the pile; fix the pattern: everywhere it occurs, once; finish or say no: nothing parked half done.

## The standard holds how sessions work; set-up and Architect-only rules live with their readers (#108)

A builder's reading had grown to 3,526 words. No rule failed all seven values; the weight was the same rule said twice, descriptions of what a script or hook already does, and rules only the Architect, a sweep, project set-up or the toolkit's own project needs. Jason picked the deepest of three sweeps, 2026-12-20: "C: set-up rules out". What a project has (settings, deploy, the check's cover) is in the adopt skill, what a sweep may remove in the cleanup skill, the milestone and whole-check rules on the Architect's page, and the same-under-any-harness rule in this repository's own `CLAUDE.md` and `AGENTS.md`. A builder reads 3,124 words, under the 3,150 cap again.

## A session starts work only in the turn Jason typed (#108)

Jason, 2026-12-20: "i keep getting messages like this: 'the app only starts a session from your own message, so it's waiting as a card'. i don't like that". The app starts a session only on a turn his own message began, so the Architect starts one in that turn, at once, with no second "start it?". On any other turn it tries no start, puts up no card and explains nothing: its reply ends "Say go and #n starts."

## A drawing's button only fills his message box, and says so (#109)

A button in an inline drawing puts its text in Jason's message box and sends nothing. On 2026-12-20 he pressed "Send list" on a drawn list, typed something else, and believed the list was sent. A drawing now says so under its buttons and again after a press, and his own words are asked for in the chat, never in a drawing.

## Jason names the version (#106)

A release takes the next minor and a patch the next patch, unless Jason names the version: then `ship.mjs --version` ships exactly that, and closes the milestone of that name. Nothing infers a version from milestones or argues with his number. The only refusals are for a number that is not `vX.Y.Z` and one already tagged on origin, because either would break the tag after `main` is pushed. In his words, 2026-12-20: "i'll tell you when we are shipping a major release, i should just be able to tell you whatever version number i want".
