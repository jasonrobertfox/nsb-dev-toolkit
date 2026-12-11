# A mockup looks like the app

December 11, 2026 · designed with Jason in the release session for v0.8.0 · approved by Jason ("that stuff, build that") · nothing built yet

## Why

Jason: "when I ask for a visual mockup, I want to kind of see what the thing will really look like." And: "I do want mockups in the style by default if it's possible. If something doesn't exist yet, maybe that's what we need to prototype." And: "I'm constantly asking for better mock-ups or something closer to real."

Since 0.6.0 a mockup is drawn by the release manager, from scratch, before the piece's session exists. A drawing in the chat takes the chat's own colours and fonts. The ask skill says a prototype in the project's own code "is built only when Jason asks for one". So a mockup today is a sketch of the idea, and Jason has to ask each time for one closer to real.

## What changes

1. **A mockup of a screen is made from the app's real look**: its own stylesheet, fonts, colours and spacing, its components' real markup, and real sample content. Never the chat's styling, and never grey boxes standing for content.
2. **A screen that exists is copied, then changed.** The mockup starts from the real screen as the project's preview of `develop` shows it (or its dev server where there is no preview), and each alternative is that screen with the change made. Side by side still holds: the alternatives sit next to each other on one page.
3. **A mockup of a screen is made on the design canvas.** Jason: "it's the Claude AI design canvas. That's kind of how I want the advanced visual mockups to be created. Unless I specifically asked for sort of an artifact of lots of little decisions." So a visual mockup is a design made from his account's Design type, private to him, with the alternatives side by side on the canvas. A plain artifact page that walks through many small decisions is made only when he asks for one. The chat carries the decision card, the link and the buttons. A drawing in the chat stays for what is not a screen: a diagram, a flow, how branches move.
4. **Each project has its look written down once, for the canvas to draw on (the release manager's proposal, approved with the rest).** His account also has a Design System type: a project's colours, fonts, spacing and components, for other designs to use. One is made for each project from its real stylesheet and components, its address kept in the toolkit's data folder as the roadmap's is, and every canvas mockup for that project draws on it. That is what makes "in the style by default" hold without copying the styles afresh each time.
5. **Something that does not exist yet is prototyped in the project's own code.** A new screen or component with nothing to copy is built as a throwaway prototype by the piece's work session, on its branch, before its plan: no tests, no review. Jason looks at it on that session's own dev server. What he picks is written into the design doc on the branch, and the session then plans and builds as usual. The release manager sets the piece up with a short design that says "prototype first"; it does not build the prototype, because work happens in the branches.
6. **Superpowers' browser tab stays out.** It draws in its own frame and theme, so it is no closer to the app, and it opens only on this computer.

## Approaches

- **A. In the app's style by default, a prototype where there is nothing to copy (picked, in Jason's words above).**
- **B. Go back to superpowers' own way**, its browser tab and throwaway prototypes. It is no closer to real, and loses the phone.
- **C. All visual design moves to the work session**, in the real code. The most real, but every visual question then waits for a branch, a worktree and a session, and overlap between pieces shows up late.

## What is not known yet

How close a canvas design comes to a real screen, with the project's look written down as point 4 says, has not been tried. The builder's first task is to try it on one real screen of one project and show Jason the canvas beside the live screen. If it does not come close, the piece comes back to Jason before anything else is built.

## Area

- `plugins/devkit/skills/ask/SKILL.md`: the three sizes, rewritten around points 1 to 5.
- `plugins/devkit/skills/release-manager/SKILL.md`, the design step: how a mockup is made, and "prototype first".
- `plugins/devkit/templates/work-brief.md` and `plugins/devkit/skills/start-feature/SKILL.md`: the prototype step before the plan.
- `plugins/devkit/STANDARD.md` and `plugins/devkit/templates/claude-md-section.md`: the one line each has on mockups.

It builds on #21, which brings the preview of `develop` and a port for each dev server, and it edits files #21 holds. So it is set up once #21 is on `develop`.

## Left to the builder

How the real screen is captured, the exact wording, and which tests.
