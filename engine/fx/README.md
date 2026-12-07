# Effect modules (`engine/fx/`)

For people writing a module. Authors of talks read `engine/REFERENCE.md`.

`<deck fx="name">` loads `engine/fx/name.js` via `import()` at startup; several names are separated
by spaces. A value containing `/` or ending in `.js` is a path relative to `index.html`
(a module of the talk itself; this is how `tests/fixtures/fx/` checks the extension points).
Without `fx` the engine loads none of this. If a module is missing or has an error, there is a
warning `alexplain:` and the talk runs without it.

A module exports `setup(api)`. It runs once, after the slides are laid out on the plane and
before the engine checks the tags, draws the charts and shows the first slide. The module loads its
own CSS files itself (`<link>` with `new URL('./name.css', import.meta.url)`), every colour as an
`--ax-*` variable.

| `api.` | |
|---|---|
| `version` | engine version |
| `deck`, `slides` | the `<deck>` and the list of `<slide>` elements |
| `hud` | the HUD layer above everything (1920 × 1080, bleed strips via `--ax-bleed-x/-y`); hidden in print |
| `overlay` | layer of the morph stand-ins, in world coordinates |
| `index`, `theme`, `skin`, `printing` | current slide, current theme (`dark` or `light`), current skin (`slate`, a shipped name or a path), whether the print view is active |
| `on(name, fn)` | events, see below |
| `waitFor(promise)` | `alexplain.ready` (and with it `export.py`) additionally waits for it; call only in `setup` |
| `extendTags(tag, attrs, values)` | own tags and attributes for the check at startup, see `core/check.js`: `extendTags('spiderweb', ['spokes'])`, `extendTags('slide', ['ghost'])`, `extendTags('x', ['mode'], { mode: ['a', 'b'] })` |
| `charts` | promise, fulfilled when all charts are drawn (for `waitFor`, when an own tag asks a chart) |
| `scatter(el)` | a drawn `<scatter>`: `{ points, repaint(points) }` with the points of the current frame (`{x, y, r, ...}` in slide pixels relative to the box) and a function that repaints the chart with other points (or, without an argument, normally again); `null` while it is not drawn or in print |
| `chart(el)` | layout of a drawn chart (`<radar>`, `<histogram>`, ...) with resolved colours (`L.ink`), or `null`; structure see `engine/core/<kind>.js`. Starting point for a morph from a chart to an own tag |
| `colors(el)` | theme colours as `[r, g, b]` where `el` sits (`fg`, `bg`, `muted`, `faint`, `line`, `accent`, `accent2`, `series`) |
| `markup(frame)` | SVG markup from a frame of drawing primitives (`rect`, `path`, `band`, `line`, `text`, see `engine/chart.js`), as the charts draw it |
| `registerMorph(tagA, tagB, prepare)` | morph between two tags, see `morph.js`; asked before the built-in cases and applies in reverse too |
| `warn(msg, node)` | warning with slide number |
| `key(key, fn, help)` | binds a letter or punctuation key: `fn({ index, slide })` runs when the key is pressed, never in the print view; `help` appears in the H key help. Keys of the engine (`T F B . H ? P M D S C Z`, digits, Enter, Esc, Space) and keys already taken are refused with a warning (returns `false`). Also applies inside a demo as long as no control there has the focus and it does not have `keys="demo"` |

Events for `api.on`:

| Name | Argument | when |
|---|---|---|
| `slide` | `{ index, slide, from, step, jump, kind }` | after every slide change and once at startup (`from` null, `step` 0, `kind` null). `step` 1 and `jump` false is a single step forward. `kind` is the transition that runs: `travel`, `stay` or `cut` (jumps are `cut`; a slide without `transition` gets morph pairs' `stay` or the skin's default), so read it instead of the slide's attribute |
| `theme` | name of the theme | at startup, on every change and after a skin switch (the colours changed) |
| `skin` | name of the skin in force | after a skin switch at run time (Shift+T, `alexplain.setSkin`, the Skin select in `?edit`), once the new stylesheet is in and the engine has redrawn; not at startup (read `api.skin`) |
| `fit` | | after every resize of the window |
| `print` | `{ printing: true, add(i, node) }` or `{ printing: false }` | print view on (`add` appends a node to page i; it is removed again afterwards) or off |

`prepare(a, b, A, B, overlay)` for `registerMorph` receives the two elements, their boxes in
world pixels (`{x, y, w, h}`) and the overlay layer. It returns `{ render(e), restore() }`
(e from 0 = a to 1 = b; `restore` removes the stand-ins and makes the originals visible
again) or `null`, in which case the slides only cross-fade. If the morph needs more time than `speed`, it
additionally states `duration` in ms; the transition then lasts that long (as with `<join>`).

Example: `halloween.js` (with the geometry in `spooky.js`, DOM-free and checked by `tests/_selftest.mjs`).
It draws its tags in SVG with classes instead of colours (colours in `halloween.css` from
`--ax-*`), so that a theme or skin switch works without redrawing, and its morphs in rgb from the same
variables, so that the last frame of the morph equals the still image.
