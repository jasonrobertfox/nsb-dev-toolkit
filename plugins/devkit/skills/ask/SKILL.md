---
name: ask
description: 'Use every time you are about to ask Jason a question, for his feedback or for a decision, in any project: before AskUserQuestion, before a question in the next-step box or at the end of a message, and before any choice about a screen, a layout, a component or where something sits on a page. Says how the thing you ask with is made: a card, a mockup or a page of decisions, drawn when it is visual, never ASCII art.'
---

# Ask Jason

How to talk to Jason, and when and how many questions to ask him, is his own instructions' to say: they win over anything here. This skill is how the thing you ask with is made.

## The card

In this order, under these labels:

1. **Question**: the one decision, in one line ending with "?".
2. **Problem**: what is wrong or unknown, and why it needs deciding now, in a sentence or two.
3. **Alternatives**: two to four, lettered A, B, C, D, each with a short name, what it gains and what it costs. When the question is visual, each one is drawn, and they sit side by side.
4. **Recommendation**: the letter you would pick and why, from evidence named plainly: what you saw in the code or the data, a measurement, the standard, or something Jason said before. Where it is only a judgement, say so and say what tips it.
5. **Pick**: one button per alternative, the recommended one first and marked; Jason can always answer in his own words instead.

## Its four sizes

- **Words**, when there is nothing to look at: the card as text in the chat, and its buttons in the session's question box (the next-step box, or AskUserQuestion with the recommended option first, its label ending "(Recommended)").
- **Visual**, for a screen, a layout, a component, colors or where something sits on a page: a mockup made from the app's real look, on the design canvas: a design made from Jason's Design type, private to him, each alternative an artboard, side by side, the recommended one first. It is drawn from the project's look, its Design System written down once from its code: `node "${CLAUDE_PLUGIN_ROOT}/scripts/look.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints its address; none yet, make it first as `mockups.md` beside this skill says and record it with `look.mjs" set <address>`. So the mockup has the app's own stylesheet, fonts, colors, spacing, its components' markup and real sample content, never the chat's styling and never grey boxes standing for content. A screen that exists is copied, then changed: taken from the preview of `develop` (its dev server where there is no preview, the project's code where neither runs), each alternative that screen with the change made. The chat carries the card, the link and the buttons.
- **Big feature**, for several screens, a flow, or a new page or app: the same canvas, an artboard per screen, linked so each alternative clicks through, which Jason can open on his phone. A new screen or component with nothing to copy is a prototype in the project's own code instead, built on the piece's branch, and Jason looks at it on that session's dev server.
- **Page of decisions**, for several open decisions at once: one private page built from `${CLAUDE_PLUGIN_ROOT}/templates/decisions.html` by `node "${CLAUDE_PLUGIN_ROOT}/scripts/decisions.mjs" build "<decisions.json>"`, a JSON file in this session's scratch folder: its `title` and `decisions`, each a `question`, `context`, `options` (`name`, `gain`, `cost`, `drawing`: `label` and `shapes` from the drawing kit), `pick` and `why`. The script lays out each decision as a card, numbered 1 to n through the page, its options lettered and drawn, the pick marked. It is answered on the page: a Pick button under each option, a note under each card, kept in the page's database, and one Send to Claude button that sends the whole answer to this session. Declare the capabilities the template names when the page is first published. Where sending is not offered, the button copies the answer; when Jason says he has answered, read the picks yourself (`db_list` on `picks`). The chat carries only the link.

What is not a screen (a diagram, a flow of steps, how branches move) is drawn in the chat with the inline visual tool (`show_widget`), the alternatives side by side, with a "Pick A" button under each. A button there only puts its text in his message box, and sends nothing: say so under the buttons, and after a press have the drawing say "In your message box: press send". The picked canvas's link, or the prototype Jason picks, goes in the design doc. A session with no canvas makes a private page that links the project's real stylesheet; one that can publish nothing writes an HTML file and sends it to Jason.

## Never

- Never ASCII art or a text drawing of anything visual: not in a message, a code block, an AskUserQuestion preview or a file. Draw it, or make the page.
- Never two decisions in one card, and never a card without its alternatives.
- Never a recommendation without its reason.
- Never ask for his own words in a drawing (a list to edit, a box to type in): what he types there reaches no one until he sends it himself. Ask for words in the chat.
