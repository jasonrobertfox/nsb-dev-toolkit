# Making a mockup that looks like the app

How a screen gets onto the design canvas in the app's own look, as the ask skill's Visual size says. Tried first on Keep's notes screen (December 2026), which came out alongside the live screen with nothing hand-styled.

## The project's look, once per project

`node "${CLAUDE_PLUGIN_ROOT}/scripts/look.mjs" show --cwd . --data "${CLAUDE_PLUGIN_DATA}"` prints its address. When it prints nothing, make it:

1. Create one artifact from the Design System type, titled with the project's name, private to Jason. Follow the type's own instructions; its `from-code.md` is the route.
2. Read the project's code, never a screenshot: its stylesheet's custom properties become `tokens.json` (every theme, exact values, a usage note each), its font files go under `fonts/`, its mark under `assets/Logos/`.
3. Put the project's built stylesheet, the CSS its build ships, as `components/bundle.css`, its font addresses pointed at `fonts/`. A screen drawn with it and the app's class names looks like the app in every theme.
4. The README says how to use it: link that stylesheet, copy the markup the components render (written out in the README, screen by screen), real sample content. Add a preview for the components mockups use most, and the cover.
5. Record it: `node "${CLAUDE_PLUGIN_ROOT}/scripts/look.mjs" set <its address> --cwd . --data "${CLAUDE_PLUGIN_DATA}"`.

## A screen on the canvas

1. Take the screen's markup from the project's components: the class names and structure they render, icons with their real path data. Reading a live page's markup back through a browser tool is unreliable (its output is capped and filtered), so the code is the source.
2. Fill it with real sample content: what this app's user would really have there, invented, never their private data.
3. Upload to the canvas the fonts, the mark and the built stylesheet with its fonts pointed at those uploads. Linking them from the app's address fails: an app may serve its fonts and pictures to its own origin only.
4. Where the app computes positions (a masonry, a chart), render the page once in a headless browser, measure, and write the positions in; the artboard is static. Editing words there later means measuring again.
5. Install the project's design system on the canvas (its `tokens.json` under `project/ds/<name>/` and a `designSystems` entry) so its Theme menu shows the project's colors.
6. Make the screen as it is first, then each alternative as a copy with the change made, side by side. When the question is how close the mockup comes, put a screenshot of the live screen beside it.

## When the look changes

When the project's stylesheet or fonts change, re-sync its design system from the code as the type's `from-code.md` says, and upload the new stylesheet to any canvas still in use.
