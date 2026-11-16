# Changelog

Oldest first. Versions before 0.12.0 are listed as milestones (M1 to M6).
Engine version: `engine/VERSION`.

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
- 0.33.0 done: `<ghost>` and the morph `<histogram>` → ghost removed (the concept did not convince). The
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
- 0.36.1 done: number format without `lang` falls back to English instead of German; one rule for
  the locale (`pickLocale` in `core/locale.js`, `pageLocale()` in `engine/locale.js`), an invalid `lang` falls back too.
- 0.36.2 done: review fixes. `pptx_import.py` slugs media file names (`media_name`) and skips any that would land
  outside `assets/`; `new_deck.py` refuses a non-empty folder, `new_deck.py`/`update_deck.py` no longer copy
  `__pycache__`, `*.pyc`, `*.bak`; `<bars range>` always includes 0 (warning if the range leaves it out); help overlay
  built as text; `<demo>` posts messages only to the demo's origin, clipboard only for same-origin demos; full
  Apache 2.0 text in `COLORMAPS.txt`, ECMA-376 copyright notice in `PPTX_PRESETS.txt`.
- 0.37.0 done: slide overview `?edit` (`engine/edit.js`): all slides as a zoomable grid with badges (number, id,
  transition), drag and drop reordering of single slides or whole morph chains (consecutive slides with camera morph
  pairs, `chains`/`planMove` in `core/outline.js`), warning when a move breaks a morph, read-only without the server.
  `serve.py` gets the endpoint `/_alexplain/edit`, which rewrites the deck file through `engine/deckedit.py` (slide
  blocks with their comments move, everything else stays byte for byte, `index.html.bak`); `update_deck.py` replaces
  an unchanged old `serve.py`. `window.alexplain.edit` for scripts. Tests `tests/deckedit_selftest.py`, outline
  logic in `_selftest.mjs`, overview (read-only and writable) in `browser_check.mjs`.
- 0.37.1 done: slide overview after first use. E in the talk (or a click in the invisible top left
  corner, "Overview (E)" on hover) opens `?edit` on the current slide, other URL parameters kept; T
  switches the theme in the overview (print texture copies are repainted); no more flash of the single
  slide view while the overview loads or reloads after a move (`html.ax-edit-loading`); the chain
  handle is a 🔗 at the bottom left of the chain's first slide.
- 0.38.0 done: backup slides. `<slide hidden>` stays in the file but is left out of the talk (`slides`, `total`,
  hash, print and export, texture, sound, demos, morph neighbours; the element stays in `<deck>` behind the stage).
  The overview `?edit` shows every slide in file order, backups dimmed with the badge "backup" and never chained,
  and a "Backup" rule after the last live slide: a drop below it (also into the empty area) makes the slides backups,
  a drop above it brings them back (`planDrop`, `ruleGap`, `isBackupDrop`, `rangeAfterMove` in `core/outline.js`;
  marker says "to backup" / "back into the talk"). New server op `set-attr` in `engine/deckedit.py`
  (`{op: "set-attr", from: [i, j], name, value}`, counted in the order left by earlier ops), sent after the `move`.
  `alexplain.edit` gains `hidden`, `rule`, `drop`, `opsFor`. `*.bak` ignored in the repo and the template.
  Test deck `tests/fixtures/backup/`.
- 0.39.0 done: slide overview without reload, new selection model. After a saved drop the page applies the same
  change in place (slides reordered in `.ax-main`, `hidden` set or removed, rule moved, badges, chain frames, handles,
  link marks and panel counts rebuilt; `slides`, `ids`, `hidden` reordered in place so `deck.js` follows) and the grid
  glides into the new order (FLIP, 300 ms, offsets of zoomed slides divided by the zoom; none with reduced motion);
  marker and ghost fade out. A failing local update falls back to a reload. Click selects (frame, hash; a backup
  slide keeps the hash), double click or Enter opens the slide, arrows, Home and End move the selection.
  `alexplain.edit.links/chains/hidden/rule` always show the current state, new `.selected`. Print textures in `?edit`
  are matched to slides by `data-ax-index`, so they stay with their slide after a move; print footers and
  progress bars of the cells are renumbered (`renumber` in the ctx).
- Examples merged (2026-10-28, no engine change): two example decks instead of four. `examples/tour` now
  holds the former `charts` deck as further parts after the tour (151 slides, chart data in `tour/assets/`; the
  chart title slide is the texture slide `#charts`, its end slide merged into the tour's). `examples/halloween`
  holds the former `landscape` deck: its four `<backdrop>` bands as a night scene behind the whole deck (moon
  and bat, mountains, hills with a cross, cemetery fence, colours from `--ax-*` and `--axh-*`) and its parallax
  and morph slides from `#night` on (21 slides). Tests, README, REFERENCE.md and CLAUDE.md follow.
- 0.39.1: parallax bands count their tiles with the real period (tile width minus the 1 px overlap), so a
  deck whose camera travel x factor is a whole number of tiles no longer ends a few px short of the last slide;
  the 2000 px hills tile in `examples/halloween` is back to 1920. `tests/browser_check.mjs` in named sections
  (`--list`, `--only edit,print`, timing per section), fewer screenshots by default (`--shots all` for every
  slide), the charts walk by cuts, the temp copy for `edit-writable` built once on first use.
- 0.39.2: URL parameter `?speed=100` overrides `<deck speed>` for one page load (ignored in print), for checking
  a deck quickly; `tests/browser_check.mjs` walks with it where only coverage counts. The PowerPoint import
  fixture moved from `examples/pptx/` to `tests/fixtures/pptx/`, `examples/` holds only real decks.
  `browser_check.mjs`: quick set by default (about 1 min), `--full` for every section; sections run side by side
  in their own tabs and browser contexts (`--jobs N`, default 3), each with its own console-error check; full run
  10:27 min before, 2:56 min with 3 jobs (8:14 min with `--jobs 1`).
- 0.40.0: `?edit` becomes an editor. A panel on the right with the deck settings (themes in the fixed
  order dark, grey, light, footer, progress, speed, font), the properties of the selected slides (id,
  transition, layout, texture, bare, backup; Duplicate, New after, Delete) and the slide's source with live
  preview, Ctrl+S and a lint line. Range selection with Shift, Del to the backup, Shift+Del, Ctrl+D, N,
  Ctrl+C/X/V as text, undo and redo per browser tab across reloads. Protocol v2 of `deckedit.py` (rev, five
  ops, 409 when the file changed on disk); pure logic in `core/editops.js`.
- 0.40.1 done: the info tooltips of the `?edit` panel hang below their row instead of to the left, so the
  panel no longer cuts them off.
- 0.40.2 done: Duplicate and New after in the `?edit` panel carry a copy and a plus icon (inline SVG), like Delete.
- 0.41.0 done: `?edit` reloads far less. Footer, progress, font, bare, delete, duplicate, new and pasted
  slides (and their undo) apply live; speed is only written. `deck.js` builds the print scaffold of a slide
  in `printScaffold()` from the current deck attributes and hands it to the overview. Texture (colours and
  pictures) is live too, through `retexture()` in `texture.js`; slides with charts, demos or sound still
  reload, now with the scroll position kept. Chains are shown as a bracket under
  their cells (one piece per row) with the link handle on its left end, instead of coloured frames.
- 0.41.1 done: `?edit` zoom in column steps (2 to 10, the cells always fill the width), chain brackets closer to the
  cells, the overview background a step off the slide background in every theme, server messages say what the
  talk does ("progress bar off", "font: serif", "1 slide to the backup").
- 0.41.2 done: the cells of `?edit` paint the slide background themselves (0.41.1 had let the overview colour through).
- 0.41.3 done: `?edit` column zoom measures the width without the scrollbar, so the row really fills it.
- 0.41.4 done: the `?edit` source field wraps long lines softly and shows the block without the file's common
  indent (put back on save, the file keeps its layout).
- 0.41.5 done: the `?edit` source field no longer counts as unsaved in a CRLF file (the textarea drops the
  `\r`): before, every click on another slide saved the slide unchanged, and one that needs a reload reloaded the page.
- 0.42.0 done: backup slides can be shown in the talk: `?backup=<id or file position>` adds one as a guest at
  its place in the file and starts on it (numbers, footer, progress and address still count the talk, print leaves
  it out). A double click or Enter on a backup slide in `?edit` opens it that way (before: the live slide before it).
- 0.43.0 done: `<img ambient>`: the slide background around a picture takes up its colours, softly (each side in the
  colours of the nearest picture edge, gone after about 300 px, faded out before the slide edge). A small canvas behind
  the slide content, painted from a thumbnail of the shown (graded) picture in `core/ambient.js`, redone on T; rides
  along in a morph, printed and exported as on screen. Theme variables `--ax-ambient`, `-spread`, `-blur`, `-saturate`,
  `-lift` (light lifts the glow to pastel). The linter checks `ambient` on `<img>` and `<video>` and catches misspelt
  `grade`/`ambient`. In `?edit`, previews of source edits now also grade `<img grade>` (before: only after a reload).
- 0.44.0 done: a web page as a demo: `python demo_import.py <address or file>` (`engine/demo_import.py`, wrapper in
  every deck) copies the page and everything it loads from its own site into `demos/NAME/`, rewrites references so the
  copy runs offline from any server path (exact for HTML, CSS, import maps and module specifiers, heuristic and listed
  for strings in scripts), reports what it could not resolve, and prints the slide (`--insert` puts it into `index.html`
  through the `?edit` block logic). Inside a deck the copy follows the theme through `engine/demo-theme.js` and a
  profile from `engine/demo_profiles.json` (built in: the tools of alber.me; a generic one for other pages). The theme
  message to demos now also carries the resolved colours, the font and its faces, and same-origin demos can read it
  synchronously as `frameElement.alexplainTheme`. Tour slide `#demo-import` (153 slides now).
- 0.45.0 done: slide templates in `?edit`. The arrow next to New after (or Shift+N) opens a chooser with ten
  templates (Text, List, Statement, Text and picture, Picture with `ambient`, Picture with glass, Picture with notes,
  Section, Two columns, Demo), each tile a real miniature of the slide in the current theme; click, Enter or the
  digit inserts after the selection, live (Demo reloads), with undo and redo. Templates are data in
  `engine/core/templates.js` (house style, no ids, checked by the selftest). Pictures point at the new
  `engine/placeholder.svg`, the demo at `engine/placeholder-demo.html` (follows the theme); the path follows the
  engine folder the page links. A placeholder left in the deck is reported with its slide number (console,
  `export.py`, the lint line of the source field). New slides are now indented like the file's slides. API:
  `alexplain.edit.templates`, `.newFrom(id)`, `.chooser(open)`.
- 0.46.0 done: curved arrows, loops and a double outline in `<diagram>`, enough for a small state machine.
  `<arrow bend="0.25">` draws a circular arc (the number is the height of the arc over the straight line as a fraction
  of its length; positive bends to the left of the arrow's direction, so a pair of opposite arrows with the same
  `bend` forms a lens), `<arrow from="q" to="q">` a loop (`loop="above|below|left|right"`), `<box double>` a second
  outline inside the first. In `engine/core/diagram.js` a curve is a polyline of 33 points on the arc (`bendRoute`,
  `loopRoute`), cut where it crosses the outlines, so heads, export and morph work as on any route; `arrowPaths` sizes
  a head by the run it sits on and aims it along the chord over its own length (no kink, no tiny head on a short last
  step); labels sit beyond the apex (`flip`: inner side, middle of a loop). Morph: a straight arrow next to a curve gets
  its points spread evenly (`spreadPoints`) and bends smoothly into the arc; loops move with their box; a new double
  outline fades in. Lint (`core/check.js`): `bend` not a number, unknown `loop` side, `loop` between two different
  boxes, `bend` next to `via`, `bend`/`via`/`route` on a loop. Tour slides `#turnstile-1`, `#turnstile-2`, `#curved`
  (156 slides now). "Not yet available" in the reference is empty again.
- 0.47.0 done: formulas. `<tex>\frac{a}{b}</tex>` in the line, `<tex block>` in display style on a line of its own,
  typeset by KaTeX 0.19.1. KaTeX is the one documented exception to "no third-party code": an unchanged local copy in
  `engine/vendor/katex/` (ES module, stylesheet, 20 woff2 fonts, licence; `SOURCE.txt` with origin and SHA-256 of the
  archive and of every file, checked by the selftest; `.gitattributes` keeps the files byte for byte). No CDN, no npm
  step; `engine/tex.js` and KaTeX are fetched only by a deck that contains a `<tex>`. Works in text, headings, lists,
  table cells, `<small>`, and in `<box>` and `<arrow>` of a diagram (labels are measured again after typesetting and
  after the fonts are in; a box without a name is keyed by the formula source). The source is kept in `data-ax-tex`
  (indentation and line breaks do not matter), formulas take `currentColor` (themes, `.accent`, `.muted`, a part
  with `\htmlClass{accent}{...}`), size 1.15 em next to Inter and 1 em next to Computer Modern (`--ax-tex-scale`).
  An invalid formula shows its source, marked, and is reported as an engine warning with its slide, so `export.py`
  lists it; so is a formula broken by the HTML parser (`a<b`). `alexplain.ready` waits for typesetting and for all
  KaTeX fonts, so print and export never show a fallback font; in the PDF formulas are text in KaTeX's fonts. Morph
  compares the typeset HTML: the same formula glides, different ones crossfade. `?edit` reloads on changes to a slide
  with a formula and writes the author's source. DOM-free part in `engine/core/tex.js`. Reference: new section
  "Formulas". Fixture `tests/fixtures/tex/`, browser section `tex` (in the quick set), tour section "Formulas"
  (`#formulas` to `#formula-sum-2`, 161 slides now).
- 0.48.0 done: skins. **Breaking:** decks written for 0.47.0 need changes (no aliases; old talks keep their
  engine copy). Themes are only `dark` and `light` now (default T cycle `dark light`, `?theme=dark|light`, `grey` is
  gone); what both look like is a skin, one CSS file loaded right after `alexplain.css`. `<deck skin="red">` loads
  `engine/skins/red.css`, a value with `/` or ending in `.css` is a file of the talk's own relative to `index.html`
  (the convention of `fx`), `?skin=NAME` overrides with shipped names only; an unknown name or a file that cannot be
  loaded warns and keeps the default. The default skin `slate` stays inline in `alexplain.css`, so every variable is
  always defined and a skin may be partial: its dark mode is the former `grey` look, its light mode is new (slate text
  on white, dark teal accent). `red` is the commented reference skin to copy. The engine waits for the skin's
  stylesheet before it reads a variable. Run time: `alexplain.setSkin(value)` (Promise), `alexplain.skin`, event
  `alexplain:skin`; for effect modules `api.skin` and the hook `skin` (`theme` fires too). Skins are pure CSS:
  `--ax-cmap` takes a list of hex stops besides a colormap name; the red colormap of the old light theme is
  removed (`ax-teal` stays; `cmap=` with the old name now warns and falls back to `viridis`).
  Textures are `<slide texture="accent|neutral">` (formerly `red`/`black`), `--ax-texture: accent|neutral`, ramps
  `--ax-texture-accent`/`--ax-texture-neutral` set by the skin, text colours on textured slides via
  `:is(slide, .ax-hud)[data-ax-texture="accent|neutral"]`; design rule: only section slides, never behind images or
  complex content, static, two ramps per skin. Lint (`core/check.js`): `<deck skin>` (shipped name or a path) and
  the names in `<deck themes>`. DOM-free part in `engine/core/skins.js`. `?edit`: Skin row in the deck panel, a
  select that only previews (as Shift+T: shown at once, kept for a reload in this tab, nothing written, also on a
  read-only server; it shows the skin in view, also from Shift+T or `?skin=`; a talk's own files as "own: path")
  and the button Write to deck, the only thing that writes `<deck skin>` (the skin in view, `slate` as no
  attribute, nothing else in the file), on only while the view differs from the file, which the line under it
  names then ("In the file: riso"); back without writing by choosing the file's skin, Ctrl+Z undoes a write
  (DOM-free part `skinChoice` in `core/skins.js`). Themes as two checkboxes, Texture segments none, theme,
  accent, neutral. `export.py`: `--theme {dark,light}`, new `--skin NAME`. `pptx_import.py` writes `themes="dark light"`;
  the demo theme bridge (`core/demotheme.js`, profile `alber.me`) maps `dark` to the site's `grey`. Reference: new
  section "Skins" (choosing, shipped skins, a skin of the talk's own, writing one, contrast targets).
  Drawing grid for skins: `--ax-snap: 24px` (unset or 0: off, the default) puts the plot edges, axis lines and,
  where the scale allows, the gridlines and ticks of `<bars>`, `<lines>`, `<histogram>` and `<scatter>` on the
  skin's grid in slide coordinates (value axes get ticks a whole number of cells apart, the plot shrinks by at most
  30 %; log axes snap only their edges), likewise the long edges of plain and stacked bars, histogram bins,
  `<matrix>` cells (gaps centred on the lines), `<diagram>` cells and boxes, and elements placed with `at=` on a
  slide (re-placed on a skin switch). DOM-free part in `engine/core/snap.js`, tests in `_selftest.mjs`.
  Fix: the layout caches of charts and scatter plots now include the font family, so `setSkin` to a skin with
  another `--ax-font` lays the labels out anew instead of keeping stale widths until a resize.
  Texture patterns per skin: `--ax-texture-params` (same list as `<deck texture-params>`, settable per theme block,
  read anew on every theme and skin switch) gives a skin its own scene; precedence `<deck texture-params>` over the
  skin over the engine default, and a deck that names another `kind` drops the skin's values. New parameter `kind`:
  `folds` (the relief so far, default, unchanged to the pixel), `pleats` (parallel folds, `fold`, `vary`, `warp`),
  `rings` (ripples around centres that flow into each other, `fold`, `vary`, `spread`), `rays` (sunbursts whose
  beams cross, `count`, `spread`, `fold`), `dots` (lit domes with soft shadows, size swelling, `size`, `vary`,
  `spread`), `contours` (terraced hills, a lit topographic map, `steps`, `fold`, `vary`); each kind starts from
  defaults of its own, all go through the same four-colour ramp, parallax, travel arc and print picture. `kind css`
  draws no relief: the engine puts `.ax-texture-css` elements behind the slides (one per window on screen, covering
  bleed and gaps, moved with the camera; one per page on paper and in `?edit` cells), with `data-ax-texture`, the
  ramp as `--ax-ramp-0..3` and the parallax as `--ax-texture-x`/`--ax-texture-y`, and the skin paints them; text
  colours and HUD follow as on a relief. Tables and resolution in `engine/core/scene.js` (`SCENE`, `KIND_SCENE`,
  `KIND_USES`, `resolveScene`), tests in `_selftest.mjs`; `tuneTexture({ kind })` and `tuneTexture(null)`;
  `examples/tour/tune.html` has a pattern select and copies `--ax-texture-params` too. Browser checks in `texture`
  (every kind draws in its ramp, back to folds unchanged) and `skins` (fixture skins `own/params.css`,
  `own/kind.css`, `own/css.css` on `tests/fixtures/skins/texture.html`: precedence, a kind per theme, canvas off,
  windows, parallax variables while paging, print and `?edit`). The shipped skins keep the folds for now.
  Shift+T switches to the next skin during the talk (T still switches only the theme; Shift decides, so caps lock
  does not turn T into a skin switch), with the same sweep as T (none with reduced motion or in print), ignored
  while a switch is still running; in `?edit` it previews the next skin without writing, in a demo it does nothing,
  as T. New `<deck skins="slate comic deco">`: the cycle, shipped names or paths; without it every shipped skin in
  the order of `SKINS`; the start skin (`<deck skin>`, slate without it) is always in it, first if not listed;
  lint warns about unknown names. The skin in force survives a reload like the theme (`sessionStorage`, key
  `alexplain-skin:<path>`, stored with the `<deck skin>` of the time): `?skin=` over the stored skin over
  `<deck skin>`, and a stored skin counts only while `<deck skin>` is unchanged and it is in the cycle or shipped
  (a shipped skin outside the cycle: a preview of the `?edit` Skin select), so Write to deck in `?edit` wins. Every `setSkin` stores; calls run one after the other. Warm-up after the deck
  is ready: the stylesheets of the cycle are fetched in idle time, and the `<img grade>` pictures are graded ahead
  for the next skin in the current theme (palette read in a hidden blank frame; `grade.js` `plan(palette)`); on
  the tour a switch takes about 0.1 s warmed against 0.6 to 1 s cold. New `alexplain.nextSkin()` and
  `alexplain.skins`; the hook `skin` and the event `alexplain:skin` fire for Shift+T too. DOM-free part
  (`skinCycle`, `nextSkin`, `startSkinOf`, `storeSkin`, `storedSkin`, `skinsProblems`) in `core/skins.js` with
  tests in `_selftest.mjs`; browser checks in `skins` (fixture `tests/fixtures/skins/cycle.html`). No field for
  `skins` in the `?edit` panel (fourteen checkboxes would bloat it).
  How slides change, per skin: `--ax-transition: travel | stay | cut` (in `:root` or per theme block, read anew on
  every theme and skin switch) is the default for slides without `transition`; order: the slide's attribute, then
  morph pairs (`stay`), then the skin, then `travel`. So a skin may redraw (`cut`) instead of travelling and never
  drops a morph. An effect during the change, still CSS only: while a change runs `<html>` carries
  `data-ax-turn="<kind> <direction>"` (`travel|stay|cut`, `forward|back|jump`), `--ax-turn-ms` and a random
  `--ax-turn-seed` per change; the outgoing slide `data-ax-turn="out"`, the incoming one `data-ax-turn="in"`, each
  with its own `--ax-turn-ms`. The skin sets `--ax-turn-hold` (the mark stays at least that long, so a cut can play
  a keyframe animation on the incoming slide; delays nothing; at most 1 s) and `--ax-turn-out` (before a cut the
  old picture stays up that long, marked `out`; at most 300 ms; a change during it cuts at once). Unset, a travel
  or stay is marked for its own time and a cut not at all: no style or timing change for skins without the hook
  (the engine's CSS has no rule for the mark). Never marked with reduced motion, in print, the export and
  `?edit`, nor for a change within 334 ms of the one before (held arrow key: effects at most three times a second);
  a new change ends the old mark at once. `alexplain.moving` includes the mark. Effect modules: the hook `slide`
  gets `kind`; the Halloween flashlight uses it, so it cuts with a skin's default `cut` too. The design rule
  "skins are still" gets one exception, an effect through this hook; Reference: Transitions, Skins ("How slides
  change", "An effect during the slide change", with rules: at most 300 ms, never loop, no large-area flashing,
  readable at the end), variables table. DOM-free part in `engine/core/turn.js` (`readTurnLook`, `turnPlan`,
  `turnDirection`) and the fallback of `transitionKind`, tests in `_selftest.mjs`; browser section `turn` (quick
  set) on `tests/fixtures/skins/turn.html` with the fixture skin `own/turn.css`, a CRT redraw (old picture
  collapses, new one drawn from the top in steps with a beam line, a tear of its blocks, jitter, brightness
  settling, all within 270 ms; light keeps travel).
  Engine hooks for skins (gaps the skin polish reported; the shipped skins are unchanged and do not use them yet).
  Morph stand-ins (`ghost.js`, also diagram boxes and labels) carry their slide's context: `data-ax-layout`,
  `data-ax-bare`, `data-ax-texture`, `data-ax-at` (the original's `at=`), `data-ax-first` (first child of its
  slide), and `--ax-fg`, `--ax-muted`, `--ax-line`, `--ax-faint`, `--ax-accent`, `--ax-accent-2` as resolved on
  that slide; a single stand-in switches from the old slide's to the new one's at the middle. The copied computed
  styles add `align-content`, `text-indent`, `font-variant-caps`, `font-feature-settings` and the text decoration
  (line, style, thickness, underline offset); not `isolation` (a skin sets it on `.ax-morph > h1` itself). New
  `--ax-bleed` on the stage, the larger of `--ax-bleed-x/-y` (a plain `var()` for `overflow-clip-margin`), and the
  opt-in `--ax-slide-clip: window`: on screen every slide clips at the window edge, per axis (`clip-path`), never on
  paper or in `?edit`. The HUD carries the current slide's `data-ax-layout`, `data-ax-bare`, `data-ax-demo-only`,
  `data-ax-picture` and, on textured slides, the ramp, switched with its text colours (halfway through a travel).
  Every slide that holds just one `<demo>` gets `data-ax-demo-only` (helper elements of the engine do not count,
  `core/nav.js` `demoOnly`), and the engine's own CSS uses it instead of `slide:has(> demo:only-child)`. Fix: such
  slides kept their padding on paper and in `?edit`, where the print scaffold adds children. `kind css`: every
  `.ax-texture-css` gets `--ax-texture-period` (slide spacing, gap and bleed included) and `--ax-texture-slide-x`
  (left edge of its first slide; `0px` on paper and in `?edit`), and `window slide` in the params gives one element
  per slide (`core/scene.js` `textureWindows`, `WINDOWS`); the ramp `--ax-ramp-0..3` is also on textured slides and
  on the HUD while one is current. With `--ax-snap` and the opt-in `--ax-slide-spacing: grid` the slide spacing
  is rounded up to whole grid steps (`core/snap.js` `slideSpace`, `parseSlideSpacing`; 21:9 at 24 px: 2568 instead
  of 2560), laid out anew on skin and theme switches; opt-in because `blueprint` tiles its CSS texture by slide plus
  twice the bleed and would shift on wide screens until it uses `--ax-texture-period`.
  `template/serve.py` listens with a backlog of 128 (class `Server`); `update_deck.py` still replaces only a
  `serve.py` without the edit endpoint and notes one that keeps the default backlog. Reference: Skins ("The bleed",
  "Morph stand-ins", "The current slide on the HUD", "A texture drawn in CSS", "A drawing grid"), variables table,
  Transitions; tests in `_selftest.mjs`, browser checks in `nav`, `ultrawide`, `morph` and `skins` on the fixture
  `tests/fixtures/skins/hooks.html` with `own/hooks.css` and `own/window.css`.
  Vertical flow, a skin hook: `--ax-flow: row | column` (in `:root` or per theme block; unset `row`, today's
  layout, unchanged). With `column` the slides lie top to bottom and paging moves the camera down; read anew on
  every theme and skin switch (T, Shift+T, `setSkin()`, `?skin=`), which lays the deck out again live and keeps
  the camera on the current slide; a value that is neither warns once and counts as `row`. In a column the slide
  spacing comes from `--ax-bleed-y` (and `gap`, and `--ax-slide-spacing: grid` rounds it to whole steps of the
  slide height plus space); the HUD switches to the slide nearest the camera along y; textured windows are runs
  along y, the relief sticks to the slides (no parallax offset) and its edge does not bow, without the edge shadow;
  with `kind css` each `.ax-texture-css` has its top and height inline (left and width from the bleed),
  `--ax-texture-period` is the vertical spacing, `--ax-texture-slide-y` the top of its first slide (new, also in a
  row, where it is the bleed), and the pattern origin `--ax-texture-x/-y` sticks to the slides. `<backdrop>` bands
  and their layers stand still: parallax exists only in a row (agreed with the user). Print, export, `?edit`,
  hash, morph and the turn hook work as before. For a skin to build on: `<html data-ax-flow="row|column">`, and
  the deck's progress as `--ax-progress` (0 to 1, the share the progress bar fills) on the window HUD and on
  every page's `.ax-print-hud`, so a skin can draw the progress bar as a scrollbar. DOM-free part in
  `core/nav.js` (`parseFlow`, `flowAxis`, `nearestSlide`, `layoutSlides(count, gap, flow)`), tests in
  `_selftest.mjs`; browser section `flow` (quick set) on `tests/fixtures/flow/` with the fixture skins
  `skin/skin.css` (column, progress as a scrollbar), `mode.css` (column in dark, row in light), `grid.css`,
  `css.css`. No shipped skin uses the hook yet.
  `terminal` in a column (`--ax-flow: column`): light is one strip of fan-fold paper pulled upward (a plain
  travel), perforated between the sheets; bars, holes and margin dashes take the pitch nearest to 216 / 54 px that
  divides the sheet (slide plus bleed), so they run on across sheets at every aspect ratio. Dark changes with a cut
  plus a scroll in eight steps (`translate` on `.ax-main` and `.ax-texture-windows` during the turn mark, 270 ms
  hold, no wait), scanlines and tube glow stand still on `.ax-stage::before`, and the progress bar is a scrollbar
  at the right edge whose thumb steps with the scroll (`@property --ax-progress`). Section fields count per sheet
  (`--ax-texture-slide-y`, `--ax-texture-period`), on paper too. All column rules are scoped to
  `html[data-ax-flow="column"]`. Dark, and only when a change enters a section slide (step, step back or jump;
  `:root[data-ax-turn~="cut"]:has(slide[data-ax-turn="in"][data-ax-texture])`, no engine change), the tube
  loses its line sync for a moment: the whole stage tears in horizontal bands from the third to the seventh of
  the eight scroll steps (eight SVG displacement filters over row noise from data URIs, one of four sequences
  picked by `--ax-turn-seed`, a little brighter, the horizontal hold lost for one frame, a faint sync band
  rolling down), whole again with the last step; the scroll itself is unchanged. Light never tears. Generated
  (filters and keyframes, outside the repo). Browser checks in `flow` read it with the CSS clock held (all
  animations paused in the same task as the change): tears on entering a section slide forward and back, the
  scroll still in steps of 1080 / 8 under it, no tear on a plain slide nor in light.
  `sketch`: the table rules moved from `th/td::after` to `::before`, so the sort arrow of `<datatable>` shows.
  New skin hook `--ax-slide-period` on the stage: the slide pitch along the flow (slide, `gap` and both bleeds,
  rounded like the spacing with `--ax-slide-spacing: grid`; the same value as `--ax-texture-period`), kept current
  on resize and on theme, skin and flow switches; on paper and in `?edit` the slide's own length (1920 px, 1080 px
  in a column). Browser checks in `skins` and `flow` (new fixture `tests/fixtures/flow/gap.html`, gap 40).
  Reference: Skins ("A texture drawn in CSS": a pattern that travels by a transform, the title kept free by
  placement), variables table.
  `glass` and `aurora`: the section texture has its parallax back, the title stays clear by placement, nothing
  covers or fades the pattern. The shapes sit in a band above and a band below the title zone (text at y 412 to
  668 for up to three lines) and drift sideways with the parallax, endless and without a seam: a strip one tile
  wider than the window moved by a transform with `--ax-texture-x`, so paging only composites. `glass`: two rows
  of glass panes in a fixed rhythm of widths, alternately cool and warm (the colour fields, the second pane layer
  and their backdrop blur are gone). `aurora`: two endless ribbons of soft light, green below the title, faint
  violet above, hem, glow and brightness harmonics of the tile, with the fine rays. In a column the bands repeat
  per slide pitch and ride with their slide. Before, both drew one composition per slide without parallax, with
  a visible seam between two section slides mid-change.
  `glass` section slides redrawn (the user's choice among four concepts, "layered sheets"): three sheets of glass
  hang from the top edge and three stand on the bottom edge with offset edges, each a slightly different tint,
  each edge a lit lip with a bevel, a sheen, a dark line and long glints; soft streaks of light drift behind them
  with the parallax (a strip moved by a transform), the sheets stand still on a layer of their own, so paging
  only composites. The colours are precomputed per texture colour and the row stops are plain px, because the
  engine restyles the window every frame. Replaces the two rows of panes. New skin variable
  `--ax-glass-tex-teal`.
  `soft` section slides: two long recessed channels above and below the title instead of the studded relief,
  mirror-symmetric (90 px in from the window edge on both sides, round ends), one pair per slide
  (`"kind css, window slide"`), so they ride with their slide and have no parallax. Along the middle of each
  channel runs a fine raised line (3 px: lit above, shaded below), 80 px short of both round ends.
  `deco`: the ornament at the foot of the frame (stepped pediment with a half fan) is gone, it got in the way of
  content; the fine bottom rule runs straight through. On bare title slides, and only there, the half fan comes
  back alone as the sun's disc (arc, hub and nine rays, without the steps, `--ax-deco-fan`, on the slide's
  `::after`; on paper and in `?edit` it joins the frame's mask of that page). It stands on the frame's fine
  rule (its centre is the rule's centre line, arc and rule of one weight), and the rays and rings share that
  centre and end in the rule (moved up 6 px, covered below it), so no line crosses another. Corners and all
  other lines are unchanged.
  New browser check section `skin-textures` (full run): `glass` window, streaks and sheets, title zone free;
  `soft` one window per slide, channels centred, the raised line in both; `deco` the sun disc on the bare title
  slide only, on screen and on paper.
  `terminal` in a column uses `--ax-slide-period`: the dark scroll moves by the pitch and the light sheets are as
  long as the pitch (the slide lets them out with its clip), so a deck with `gap` scrolls without a jump and the
  sheets meet mid-gap; where a run of section sheets ends, the half gap beyond its field is plain paper or tube.
  Unchanged without a gap.
  The tour is in `riso` (`<deck skin="riso">`); its skins slide says so. Browser checks that are about the default
  skin load it with `?skin=slate` (`glass`, `ambient`, `setSkin` at run time, the `?print` pages with point
  shadows and relief pictures) or switch to slate (`?edit` T and the relief pictures); the others now expect
  riso (`?skin=` path rejected keeps the deck's skin, `?edit` panel shows `riso`, Shift+T goes on from riso, a
  texture set live in a writable `?edit` gets riso's CSS texture page, so does every textured page in
  `?print`). `browser_check.mjs` reads PDFs as a stream (the whole tour in riso, with its grain, was too large
  for one DevTools message and dropped the connection, which hung the run) and ends the run with a message if
  the connection closes. New browser check in `morph` (fixture `tests/fixtures/skins/morph-title.html`): a title morph of
  different text frozen at its middle, the incoming stand-in opaque in `brutal` and `comic` (their rule depends
  on the engine's insertion order), both fading in slate. Reference: Skins says which fonts `terminal` and
  `brutal` use and that they fall back to the deck's sans. `sketch.css`: the digit 1 of Architects Daughter
  reads like a lowercase l, noted in the header.
  A skin sheet that failed to load (`<deck skin="own/missing.css">`) is no longer fetched again by the idle
  preload of the Shift+T cycle: one 404 in the console instead of two (the late second one broke the browser check's
  error count under load). Browser checks read mid-morph states at frozen time (`midway()`) instead of by wall clock;
  so do now `morph` (stay and travel), the bend morph in `diagrams` (its ring fades by `--ax-ring`, set by the
  tween, so it holds with the clock) and the travels in `turn` whose mark ends with the camera (the clock moved
  on 16 ms per frame; a hitch near the end made the wall-clock ride look 150 ms longer). `player: click plays`
  waited for `audio.paused` to turn false, which happens at once on `play()`, and then read the player's class,
  which follows the `play` event a task later (seen failing in 8 of 10 runs alone, the focus was never the
  cause); it now waits for both. The runner prints console errors and warnings on the FAIL line itself, and
  starts Chrome with `--mute-audio` (the checks read the player's state, not the speakers).
  Blocks as in beamer: `<div class="definition">`, `"theorem"`, `"proof"`, a leading `<b>` as the title line,
  the body in `<p>`, lists or `<tex block>`. Three looks only, the title is the author's (lemma, corollary,
  proposition take the theorem look, example and remark the definition look): definition upright with a rule
  in `--ax-muted`, theorem with the rule in the accent and the body in italic, proof without a rule, its title
  in italic and a filled end mark drawn in CSS at the right of the last line (after a list, a display formula or
  run-in text too). 1500 px wide, left-aligned, so stacked blocks line up; full column in `layout="split"`. CSS
  only (`alexplain.css`), skin variables `--ax-block-rule`, `--ax-definition-rule`, `--ax-theorem-rule`,
  `--ax-proof-rule`, `--ax-block-bg`, `--ax-theorem-style`, `--ax-qed`. Every skin shows them from its own colours;
  `brutal` sets definition and theorem as cards with its hard border and shadow, `sketch` draws the rule as a
  trembling pen stroke, `blueprint` keeps them 62 cells wide (its flow rule would shrink each to its text). No linting (the linter knows no classes) and no `?edit` template (ten templates keep
  their keys 1 to 0). Tour: two slides after the formulas (`#blocks`, `#blocks-proof`, the theorem stays by
  morph while the proof appears), 164 slides now. New browser check section `blocks` (quick set, fixture
  `tests/fixtures/blocks/`).
  New skin `scholar` for formal-methods talks: warm white and near-black ink with a deep blue accent (dark:
  off-white on charcoal, pale blue), one type family: all text, titles, section titles and block title lines
  included, in the deck's sans with formulas at the engine's 1.15 everywhere, hierarchy by weight (titles and
  block title lines semibold, slightly tracked in, a hairline under the title, table head at 500, tabular
  figures), booktabs tables (also `<datatable>`, the bottom rule on its scroll box), thin ink, a wide gap in
  double outlines, section slides as a flat navy sheet (both modes) or a pale paper sheet (`neutral`, light) with
  a long rule above the title, cuts with a short fade of the content. No font file and no `@font-face` of its
  own. Accent and `muted` are set apart in lightness, not only in hue (a blue and a grey of equal lightness
  merge on thin lines and small text): light muted `#736f66` (4.79) with accent `#1748b0` (7.76), dark muted
  `#8f8c85` (5.02) with accent `#86b6ff` (8.14), the same on the section sheets.
  `template/serve.py` answers with keep-alive (HTTP/1.1, an idle connection closes after 60 s): a page loads
  over a few connections instead of one per file. The tour in `?edit` loads about 130 files; over HTTP/1.0 each
  left a socket in TIME_WAIT (about 1100 connections for three loads in three tabs, 55 with keep-alive; a
  `tests/browser_check.mjs --full` run about 2100 new TIME_WAIT before, about 400 after). The occasional
  `net::ERR_NO_BUFFER_SPACE` of that run named files of its `?edit` sections, which use this Handler. Answers
  that leave a request body unread close the connection.
  Single file for conferences that take a file, not a laptop: `engine/standalone.py` (template wrapper
  `standalone.py`, added to older decks by `update_deck.py`) bundles a deck into one HTML file that runs from a
  double click (`file://`) in Chrome and Edge: the engine's modules as one classic script (own stdlib bundler),
  CSS, skin, KaTeX, fonts, pictures, data, sounds and demos inside, demos as `srcdoc` frames, HTML comments
  (speaker notes) removed unless `--keep-comments`, `--max-inline-mb` (default 100) stops an oversized build.
  The engine is not rewritten by it; three small changes make that possible: `<html data-ax-standalone>`
  switches off `?edit`, E, Shift+T and `?skin=` (one skin, no overview corner, help without the two keys),
  `engine/tex.js` imports KaTeX by a literal path, and a deck opened from `file://` posts its theme messages to
  demo frames it can read (target `*`; before, under `file://` no demo got them). REFERENCE section "Single file".
  New `tests/standalone_selftest.py` (static checks, walk and keys over `file://`, ten slides pixel for pixel
  against the served tour in both themes).
