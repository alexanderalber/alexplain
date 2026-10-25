# CLAUDE.md: alexplain (framework repo)

Presentation framework in the browser. This repo is the **framework**; talks live elsewhere
and get a copy of `engine/` via `new_deck.py`. Whoever is working on a talk is in the wrong
repo and should read `engine/REFERENCE.md` in the talk folder.

Public repo (github.com/alexanderalber/alexplain). No talk content, no private data, no
photos of third parties checked in here.

## Status and plan

Current status, open points and next steps: **`HANDOFF.md`** (takes precedence over this
section; lives only locally, deliberately kept out of the repo via `.gitignore`).

- M1 (core) done: canvas and camera, navigation, themes, scaling, `<demo>` with focus rules,
  footer/progress, `at` placement, two fonts.
- M2 done: parallax bands (`<backdrop>`, tiled endlessly), transitions `travel`/`stay`/`cut`, morph via `morph="name"`.
- M3 done: scatter plots (`<data>`, `<scatter>`), morph point by point, beeswarm, colormaps.
- M4 done: diagrams (`<diagram>`, `<box>`, `<arrow>` on a grid, morph box by box)
  and tables (`<table>` style, `<datatable>` with sorting and live filter).
- M5 export done: print view (`?print`, Ctrl+P), `engine/export.py` for PDF and image PPTX.
- M5 colour schemes done: themes grey/light/dark with a second accent, colormap per theme,
  texture only on section slides (`<slide texture>`, red or black, static folds with parallax; alternatively an image), `<img grade>` matches
  photos to the theme palette (ported from `alexanderalber.github.io/miscellaneous/tools/color-grading.html`).
- M6 done: path morph (`morph` on SVG shapes, manim approach), `engine/core/path.js` and `engine/shape.js`.
- M7 session 1 done (0.12.0): `<bars>` (simple, stacked, grouped, error bars) and `<pie>`
  (pie, donut, half circle), morph within a kind, colours from `--ax-series`.
- M7 session 2 done (0.13.0): morph between kinds (unrolling `<pie>`↔`<bars>` in
  `core/unroll.js`, points → wedges `<scatter>`↔`<pie>` in `core/dots.js`), sunburst
  (`<pie levels>`, zoom via `focus`, regrouping) in `core/sunburst.js`.
- Click zoom in the sunburst done (0.14.0): `<pie levels zoom>`, hit testing in `core/sunburst.js`, transient.
  Free 2D arrangement and 3D mouse only on demand.
- 0.15.0 done: glass (`.glass`/`.frost`, theme variables `--ax-glass`/`--ax-frost`/`--ax-glass-blur`,
  denser tint instead of blur in print), `<slide sound>` (`engine/sound.js`) and extension points
  for effects modules: `<deck fx="name">` loads `engine/fx/name.js` and calls `setup(api)`,
  `registerMorph` in `engine/morph.js`, `extendTags` in `core/check.js`. Docs for module authors:
  `engine/fx/README.md`; test module `tests/fixtures/fx/`.
- 0.16.0 done: `<join>` (joining tables in three steps `sources`/`joined`/`wide`, morph with fan-out
  and fan-in, keys in `--ax-accent-2`) in `core/join.js`; morph proxies may demand their own
  duration (`duration`, `startTransition`).
- Halloween module, steps 1 to 3: glass and sound (0.15.0), `<join>` (0.16.0), `<matrix>` and `<sankey>`
  with morph cell → band (0.17.0, `core/matrix.js`, `core/sankey.js`).
- Halloween module, step 4: fixes for hash jump and title during long morphs (0.17.1), `<venn>` and
  `<upset>` with morph region → bar (0.18.0, `core/venn.js`, `core/upset.js`).
- Halloween module, step 5: `color="correct"` only with a diagonal (0.18.1); `<radar>` and `<histogram>`
  in the core (0.19.0, `core/radar.js`, `core/histogram.js`, DOM in `engine/radar.js`); module `engine/fx/halloween.js`
  (+ `.css`, DOM-free geometry in `engine/fx/spooky.js`): `<spiderweb>`, `<ghost>`, `<deck cobwebs>`,
  `<slide ghost>`, morphs radar → web and histogram → ghost. Example `examples/halloween/`.
- Halloween module, step 6: histogram → ghost redone (0.19.1, the middle smooths out, then the ghost, `ghostCore` in
  `engine/fx/spooky.js`); glass 2 (0.20.0): denser tint with its own tint and text colour, gradient,
  grain (feTurbulence as a data URL), light edge and drop shadow, all on the element itself
  (variables `--ax-glass-*` in all three themes), example slide `#glass-shapes` in the tour.
- 0.21.0 done: texture scene per talk via `<deck texture-params>` (`core/scene.js`), grid
  rotatable (`angle`); default now tilted curved cells without circles. Custom scenes and colour ramps
  belong in the talk, not in the repo as a default or example.
- 0.22.0 done: glass 3, two banner panels next to `.glass`/`.frost`: `.smoke` (dark, almost clear, strong
  blur, thin bright edge) and `.milk` (almost white), theme-independent (variables `--ax-smoke-*`/`--ax-milk-*`
  in `:root`), `.accent` on them lightened or darkened via relative colour. Morph between all four
  classes smooth (`mixLayers` in `core/morph.js` for shadow, gradient, filter, radius). Tour: `#smoke`,
  `#milk`, `#glass-four`, `#glass-shapes` with four panels.
- 0.22.1 done: `.smoke`/`.milk` clearly more transparent (40 %/65 % tint), stronger blur
  and `brightness()` in the `backdrop-filter` to compensate; opacity per panel via `style="--ax-smoke: 30%"`.
- 0.23.0 done: `<player>` (play/pause, time, bar for seeking, volume slider; file loaded as a blob
  so that seeking works without range requests), `leave="keep|duck|stop"` (player default `stop`) and
  `<slide sound-volume sound-leave>` (default `keep`), keys P (player of the slide) and M (mute all).
  Logic in `core/sound.js`, test deck `tests/fixtures/player/`.
- 0.24.0 done: `api.key(key, fn, help)` for effects modules (listed in the H help overlay, also works in idle
  demos), `<datatable>` rows carry `data-key`.
- 0.25.0 done: `<scatter alive>` in the Halloween module (twitching points), engine access `api.scatter(el)`,
  `rng` in `core/random.js`.
- 0.26.0 done: `<dendrogram>` (Newick text in the tag, `orient`, `cut` with cluster colours, `highlight`, morph edge by
  edge by leaf sets) in `core/dendrogram.js`, spec `engine/dendrogram.js`; chart kinds can read their data
  from the tag (`kind.inline`); `line` primitive with `dash`.
- 0.27.0 done: `<lines>` (curves long or wide, several x per series averaged, nested bands from
  column pairs, kernel density via `density=` with `fill`, `reveal` grows on arrival) in `core/lines.js`, spec
  `engine/lines.js`; morph `<lines>` ↔ `<lines>` by series, `<scatter>` → `<lines>`: points fall onto the curves
  (`makeFallBlend`, `prepareFallMorph` in `chart.js`).
- 0.28.0 done: Halloween secret keys `<deck ghost-key lightning-key lightning-sound>`, `<slide lightning>` (lightning
  above everything, `lightningPattern` in `fx/spooky.js`), `flicker` on any text element; test deck `tests/fixtures/halloween/`.
- 0.29.0 done: `<datatable haunted>` (haunted rows via `data-key`), `<slide flashlight>` (flashlight on the mouse);
  `.ax-blank`/`.ax-help` now lie above the HUD effects (z-index 8).
- 0.30.0 done: `<graveyard>` in the Halloween module, morph horizontal `<bars>` → gravestones; engine provides `barRects` (`core/bars.js`).
- 0.31.0 done: `<deadtree>` in the Halloween module (dead tree with bats, `flip="off"` hanging), morph `<dendrogram>` →
  tree: rotates, edges become branches; geometry in `fx/spooky.js` from `dendrogramPoints`.
- 0.32.0 done: `<dendrogram orient="up">` (root at the bottom); dead tree without rotation (grows in the direction of the dendrogram),
  twigs, slimmer bats; `<graveyard>` with moon and passing bat (`moon`, `bat`); lightning with a
  visible bolt (`boltLines`); flashlight via `transform` instead of a mask (stuttered).
- 0.33.0 done: `<ghost>` and the morph `<histogram>` → ghost removed (user: the concept does not convince). The
  ghost fly-past (`<slide ghost>`, `ghost-key`) stays.
- 0.34.0 done: dendrogram warning more tolerant (one per mille), `<bars value-label>`
  (alias of `x-label`), names thinned out with many bars, `export.py --log`/`--json` and always UTF-8, docs on
  negative bars, series warning and `font-size` in SVG. 0.34.1: number of a negative bar
  beyond the error bar, names move outwards to make room.
- 0.35.0 done: whole repo in English (engine strings and help overlay, REFERENCE.md, examples with
  English ids, data and asset names, Python tools, tests). Example folders renamed: `charts`, `tour`,
  `landscape`; `examples/pptx/source.pptx`. README GIFs without Halloween (donut to bars, dots to
  wedges, sunburst regroup). Number format follows the page's `lang` attribute.
- 0.36.0 done: `<lines stack>` (`zero`, `percent`, `wiggle` streamgraph), `labels="inside"`, morph
  curves ↔ stack and between stack forms (`core/lines.js`); `<pie max>` gauge, `pull="off"`, `{max}`
  in `center`; `cmap=` as JSON file (`engine/cmap.js`), own hex stops or `accent` (`parseCmap` in
  `core/colormaps.js`, for `<scatter>` and `<matrix>`); `<join left>`; `?dev` shows slide number and id;
  a title morph pair alone no longer keeps the camera (`cameraPairs`); print keeps hidden slides rendered
  so `url(#id)` in duplicated inline SVG survives export; Halloween flashlight fades on single steps.
  Test decks `tests/fixtures/autostay/`, `tests/fixtures/svg-ids/`.
- Non-goals: editable PPTX export, presenter view, running-text layouts, web fonts/CDNs,
  auto-layout for graphs.

## Rules

- No build step, no bundler, no npm dependencies. Vanilla JS as ES modules.
- **Every colour is a CSS variable** (`--ax-*`). Nothing that has colour may bypass this.
  Only exception: data colours from colormaps (`engine/core/colormaps.js`).
  The theme blocks in `alexplain.css` also set `--ax-cmap`, `--ax-series` (series colours for
  `<bars>`/`<pie>`), `--ax-grade` (palette for
  `<img grade>`), `--ax-texture` (default colour of `<slide texture>`: `red`/`black`) and `--ax-shadow`
  (shadow under scatter points or `none`). The texture's colour ramps are theme-independent
  in `--ax-texture-red`/`--ax-texture-black`.
- Design rule for texture: only section slides, never behind images or complex content, static
  (no animation except the parallax while paging), only red and black.
- DOM-free logic belongs in `engine/core/` so that `tests/_selftest.mjs` can check it.
- **`engine/REFERENCE.md` is the only author documentation** (for humans, Claude, Copilot).
  Every visible change to tags, attributes or keys must be reflected there, in the same commit.
  `skill/SKILL.md` and `template/AGENTS.md` only point to it and stay thin.
- On changes to the engine, bump `engine/VERSION` and `VERSION` in `engine/deck.js` together.
- Export: `python engine/export.py examples/charts` (needs Chrome/Edge).
- Python scripts standard library only (no venv needed), runnable without arguments.

## Tests

- `node tests/_selftest.mjs`: pure logic.
- `python tests/pptx_selftest.py`: PowerPoint import (`engine/pptx_import.py`). Builds
  `examples/pptx/source.pptx` by hand and imports it to `examples/pptx/pptx-source.html`;
  commit both afterwards. Images to look at: `python engine/export.py examples/pptx --pptx --page pptx-source.html`.
- `node tests/browser_check.mjs`: starts its own static server and headless Chrome/Edge via the
  DevTools protocol, checks navigation, theme, demo focus, parallax, morph, path morph, scatter plots, bars and pies, diagrams, tables, matrix and Sankey, Venn and UpSet, player and sound, print view, console errors; screenshots go to
  `tests/_shots/` (gitignored). Look at the screenshots after layout changes.
