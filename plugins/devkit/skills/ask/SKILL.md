---
name: ask
description: 'Use every time you are about to ask Jason a question, for his feedback or for a decision, in any project: before AskUserQuestion, before a question in the next-step box or at the end of a message, and before any choice about a screen, a layout, a component or where something sits on a page. Says how to ask Jason: one decision card, drawn when it is visual, never ASCII art.'
---

# Ask Jason

Every question that asks Jason to choose or for his feedback comes as one decision card, in every session and every project, so he always reads it the same way. One question at a time: the one whose answer changes the most goes first, and what the project or a sensible default already settles is not asked. A plain go-ahead (ship, push, delete) has nothing to choose between and keeps its one line and yes or no. A question that asks him to describe something in his own words (what it is for, who uses it, what is wrong today) is one plain line with no options, not a card.

## The card

In this order, under these labels:

1. **Question**: the one decision, in one line ending with "?".
2. **Problem**: what is wrong or unknown, and why it needs deciding now, in a sentence or two.
3. **Alternatives**: two to four, lettered A, B, C, D, each with a short name, what it gains and what it costs. When the question is visual, each one is drawn, and they sit side by side.
4. **Recommendation**: the letter you would pick and why, from evidence named plainly: what you saw in the code or the data, a measurement, the standard, or something Jason said before. Where it is only a judgement, say so and say what tips it.
5. **Pick**: one button per alternative, the recommended one first and marked; Jason can always answer in his own words instead.

## Its three sizes

- **Words**, when there is nothing to look at: the card as text in the chat, and its buttons in the session's question box (the next-step box, or AskUserQuestion with the recommended option first, its label ending "(Recommended)").
- **Visual**, for a screen, a layout, a component, colors or where something sits on a page: a mockup made from the app's real look, on the design canvas: a design made from Jason's Design type, private to him, each alternative an artboard, side by side, the recommended one first. It is drawn from the project's look, its Design System written down once from its code: `node "${CLAUDE_PLUGIN_ROOT}/scripts/look.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints its address; none yet, make it first as `mockups.md` beside this skill says and record it with `look.mjs" set <address>`. So the mockup has the app's own stylesheet, fonts, colors, spacing, its components' markup and real sample content, never the chat's styling and never grey boxes standing for content. A screen that exists is copied, then changed: taken from the preview of `develop` (its dev server where there is no preview, the project's code where neither runs), each alternative that screen with the change made. The chat carries the card, the link and the buttons.
- **Big feature**, for several screens, a flow, or a new page or app: the same canvas, an artboard per screen, linked so each alternative clicks through, which Jason can open on his phone. A plain artifact page that walks through many small decisions is made only when he asks for one. A new screen or component with nothing to copy is a prototype in the project's own code instead, built by the piece's work session on its branch before its plan, and Jason looks at it on that session's dev server.

What is not a screen (a diagram, a flow of steps, how branches move) is drawn in the chat with the inline visual tool (`show_widget`), the alternatives side by side, with a "Pick A" button under each. The picked canvas's link, or the prototype Jason picks, goes in the design doc. A session with no canvas makes a private page that links the project's real stylesheet; one that can publish nothing writes an HTML file and sends it to Jason.

## Never

- Never ASCII art or a text drawing of anything visual: not in a message, a code block, an AskUserQuestion preview or a file. Draw it, or make the page.
- Never a bare "what do you think?", a question with no alternatives, except one asking Jason to describe something, or two questions in one card.
- Never a recommendation without its reason.

When the card is in the chat, end the message with the question and its choices in one sentence, so Jason sees them when he follows the session from his phone.
