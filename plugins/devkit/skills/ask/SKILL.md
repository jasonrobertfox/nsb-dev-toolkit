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
- **Visual**, for a screen, a layout, a component, colors or where something sits on a page: the card drawn in the chat with the inline visual tool (`show_widget`), the alternatives side by side, the recommended one outlined, and a "Pick A" button under each that puts the pick in Jason's message box; the same buttons go in the question box. A session that cannot draw in the chat publishes the card as a private artifact page and gives the link.
- **Big feature**, for several screens, a flow, or a new page or app: a real mockup, a clickable page published as a private artifact, which Jason can open on his phone and on claude.ai. The card sits at its top and each alternative can be clicked through, screen by screen. The chat carries the question, the link and the buttons. A prototype in the project's own code is built only when Jason asks for one. The mockup Jason picks is saved next to its design doc: the picked screens' files beside it and the page's link in it.

A session that can neither draw in the chat nor publish a page writes the drawing as an HTML file and sends it to Jason.

## Never

- Never ASCII art or a text drawing of anything visual: not in a message, a code block, an AskUserQuestion preview or a file. Draw it, or make the page.
- Never a bare "what do you think?", a question with no alternatives, except one asking Jason to describe something, or two questions in one card.
- Never a recommendation without its reason.

When the card is in the chat, end the message with the question and its choices in one sentence, so Jason sees them when he follows the session from his phone.
