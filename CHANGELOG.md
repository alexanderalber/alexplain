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
- 0.48.0 done: skins. **Breaking** (no aliases; old talks keep their engine copy): themes are only `dark` and
  `light` (`<deck themes>` default `dark light`, `?theme=dark|light`); `grey` is gone, its look is now `slate`
  dark. `<slide texture="accent|neutral">` replaces `red`/`black`, likewise `--ax-texture: accent|neutral` and the
  ramps `--ax-texture-accent`/`--ax-texture-neutral`. The colormap `ax-red` is removed (`cmap=` with it warns and
  falls back to `viridis`). The linter reports the old names and checks `skin`, `skins` and `themes`.
  A skin is the look of both themes: one CSS file loaded right after `alexplain.css`. `<deck skin="paper">` loads
  `engine/skins/paper.css`, a value with `/` or ending in `.css` is a file of the talk's own (as `fx`), `?skin=NAME`
  overrides with shipped names only; an unknown name or a missing file warns and keeps `slate`. The default skin
  `slate` stays inline in `alexplain.css`, so every variable is always defined and a skin may be partial; its light
  mode is new (slate text on white, dark teal accent). `engine/skins/red.css` is the commented reference skin.
  Skins are pure CSS: `--ax-cmap` takes hex stops besides a colormap name; text colours on textured slides via
  `:is(slide, .ax-hud)[data-ax-texture="accent|neutral"]`; contrast targets checked by the selftest for every skin.
  Shipped, 16 in all: `slate` (default), `red` (vermilion, pleated texture), `aurora` (night blue, curtains of light
  on section slides), `blueprint` (line work on blueprint blue or drafting paper, a 24 px grid charts snap to),
  `brutal` (neo-brutalism: lime title band, hard borders and shadows), `comic` (caption boxes, halftone, speech
  bubbles), `deco` (Art Deco double frame, a rising sun on bare title slides), `fjord` and `forest` (colours
  only, with a relief pattern of their own), `glass` (frosted cards, sheets of glass on section slides), `paper`
  (editorial, serif titles), `riso` (risograph blue and pink with grain; the tour uses it), `scholar` (for an
  audience used to LaTeX beamer: one sans, booktabs tables, cuts), `sketch` (handwriting, marker swipes, chalk board
  in dark; bundles the OFL font Architects Daughter), `soft` (recessed fields, channels on section slides),
  `terminal` (monospace in a column: phosphor that scrolls in dark, green-bar fan-fold paper in light).
  Switching: Shift+T goes to the next skin during the talk, with the theme's sweep (T still switches only the
  theme; caps lock does not matter); the cycle is `<deck skins="slate comic deco">`, without it every shipped skin,
  the start skin always in it. The skin in force survives a reload in the tab (`sessionStorage`), `?skin=` over the
  stored skin over `<deck skin>`. The cycle's stylesheets are fetched in idle time and the pictures graded ahead
  for the next skin, so a switch takes about a tenth of a second. Run time: `alexplain.setSkin(value)` (Promise),
  `alexplain.skin`, `alexplain.skins`, `alexplain.nextSkin()`, event `alexplain:skin`; effect modules get `api.skin`
  and the hook `skin`, and the hook `slide` gets the transition `kind`.
  `?edit`: a Skin row in the deck panel. Its select only previews (as Shift+T: shown at once, kept for a reload,
  nothing written, also read-only); the button Write to deck is the only thing that writes `<deck skin>` (the skin in
  view, `slate` as no attribute, nothing else in the file), on only while view and file differ, and the line under
  it names the file's skin. Ctrl+Z undoes a write. Themes are two checkboxes, Texture segments none, theme, accent,
  neutral. `export.py`: `--theme {dark,light}`, new `--skin NAME`. `pptx_import.py` writes `themes="dark light"`.
  Hooks for skins (Reference: Skins, variables table):
  - Texture per skin: `--ax-texture-params` (the syntax of `<deck texture-params>`, which wins over it), new patterns
    `kind` `folds` (default, unchanged), `pleats`, `rings`, `rays`, `dots`, `contours`, and `kind css`: no relief,
    the skin paints `.ax-texture-css` elements behind the slides (per window or, with `window slide`, per slide),
    given the ramp `--ax-ramp-0..3`, the parallax origin `--ax-texture-x/-y`, `--ax-texture-period` and
    `--ax-texture-slide-x/-y`. `examples/tour/tune.html` has a pattern select.
  - How slides change: `--ax-transition: travel | stay | cut` as the default for slides without `transition`
    (morph pairs keep `stay`). While a change runs, `<html data-ax-turn="<kind> <direction>">` with `--ax-turn-ms`
    and `--ax-turn-seed`, the slides `data-ax-turn="out|in"`; `--ax-turn-out` (wait before a cut, at most 300 ms)
    and `--ax-turn-hold` (at most 1 s). A CSS effect on these marks is the one exception to "skins are still"; never
    with reduced motion, in print, export or `?edit`, nor for changes less than a third of a second apart.
  - Vertical flow: `--ax-flow: column` lays the slides top to bottom and pages down (re-laid out live on a switch);
    the HUD carries `--ax-progress` for a progress bar drawn as a scrollbar, `<html data-ax-flow>` marks the flow.
  - A drawing grid: `--ax-snap: 24px` puts plot edges, ticks and gridlines of `<bars>`, `<lines>`, `<histogram>`,
    `<scatter>`, bars and bins, `<matrix>` cells, `<diagram>` boxes and `at=` elements on the grid;
    `--ax-slide-spacing: grid` rounds the slide spacing to whole steps.
  - The bleed: `--ax-bleed-x/-y`, `--ax-bleed` and `--ax-slide-period` on the stage, and the opt-in
    `--ax-slide-clip: window` (slides clip at the window edge on screen).
  - Morph stand-ins carry their slide's context (`data-ax-layout`, `data-ax-bare`, `data-ax-texture`, `data-ax-at`,
    `data-ax-first`, the text colours); a single stand-in switches from the old slide's to the new one's at the
    middle. The HUD carries the current slide's `data-ax-layout`, `data-ax-bare`, `data-ax-demo-only`,
    `data-ax-picture` and its ramp. Every slide that holds just one `<demo>` gets `data-ax-demo-only`.
  Blocks as in beamer: `<div class="definition">`, `"theorem"`, `"proof"`, a leading `<b>` as the title line, the
  body in `<p>`, lists or `<tex block>`; three looks, any title (a lemma is a `theorem`, a remark a `definition`),
  the proof's end mark drawn by the engine. 1500 px wide, left-aligned, a full column in `layout="split"`. CSS only,
  skin variables `--ax-block-rule`, `--ax-definition-rule`, `--ax-theorem-rule`, `--ax-proof-rule`, `--ax-block-bg`,
  `--ax-theorem-style`, `--ax-qed`. No lint and no `?edit` template for them.
  Single file for conferences that take a file, not a laptop: `python standalone.py` (`engine/standalone.py`, added
  to older decks by `update_deck.py`) bundles a deck into one HTML file that runs from a double click (`file://`)
  in Chrome and Edge: engine, skin, KaTeX, fonts, pictures, data, sounds and demos inside, HTML comments (speaker
  notes) removed unless `--keep-comments`, the build stops above `--max-inline-mb` (default 100). In the file
  `<html data-ax-standalone>` switches off `?edit`, E, Shift+T and `?skin=`. Reference: new section "Single file".
  `template/serve.py` answers with keep-alive (HTTP/1.1, idle connections close after 60 s) and a listen backlog of
  128: a deck loads over a few connections instead of one per file. `update_deck.py` notes a `serve.py` that keeps
  the default backlog.
  Fixes: chart and scatter layouts are redone when a skin changes the font (stale label widths before); slides that
  hold just one demo kept their padding on paper and in `?edit`; a deck opened from `file://`
  now posts its theme messages to the demo frames it can read; a skin sheet that fails to load is fetched once, not
  again by the preload.
  Tour in `riso`, new slides `#blocks` and `#blocks-proof` (164 slides now); Reference: new sections "Skins", "Blocks"
  and "Single file". Tests: DOM-free parts in `core/skins.js`, `scene.js`, `snap.js`, `turn.js`, `nav.js` with
  selftests; new browser sections `skins`, `skin-textures`, `turn`, `flow`, `blocks`; new
  `tests/standalone_selftest.py`.
  Known limit: exporting a deck in a texture-rich skin (`riso`, `sketch`, `aurora`) makes a very large PDF or fails;
  export in the default look with `python export.py --skin slate` (in the browser: `?skin=slate`, then
  Ctrl+P).
- 0.49.0 done: panels over pictures. **Breaking** (no aliases; the engine warns about each leftover): `.frost` and
  the theme-following `.glass` are gone. Three roles instead, the same in dark and light: `.smoke` (darkens, light
  text) and `.milk` (lightens, dark text) hold 7 : 1 for text and 4.5 : 1 for `.muted` over any picture; `.glass` is
  an effect, as clear as the skin can make it, with a halo but no contrast promise. The material comes from the skin,
  density and text colours from the engine: variables `--ax-panel-<role>-*` in a plain `:root` (not in a theme
  block), `.accent` on a panel is `var(--ax-panel-accent)`; there is no density for authors. Every shipped skin sets
  its own three materials and densities (opaque slabs in `brutal`, `comic`, `paper`, `riso`, `sketch`). No longer
  read: `--ax-glass`, `--ax-frost`, the old `--ax-glass-*`, `--ax-smoke*`, `--ax-milk*`. `--ax-glass-grain` is now
  `--ax-grain`, `--ax-glass-clear` is `--ax-clear`; `--ax-<skinname>-*` is private to that skin, so `--ax-glass-*`
  belongs to the skin `glass`. Migration: every `frost`, and every `glass` that carries running text, becomes
  `smoke` or `milk`; density styles go. A `glass` on a slide without a picture keeps its panel but takes the slide's
  text colours (following T), without the halo; `soft` draws all three panels off `layout="full"` as raised slabs
  in the theme's colours. Tour: `#frost` is `#glass-milk`, `#glass-four` is `#panels`; the `?edit` template "Picture
  with glass" is "Picture with a panel" (`panel`, on `smoke`). Reference: "Panels over pictures" rewritten, with
  "From before 0.49.0".
  New: lint for blocks (`core/check.js` `checkBlock`): a `theorem` statement as bare text, text after the first `<p>`
  of a `proof` or `theorem`, a title as heading, as `<strong>` in a proof or as `<b>` inside a `<p>`, a block on a
  `<p>`, look-alike classes (`lemma`, `remark`, typos such as `theorm`). Lint for panels (`checkPanel`): `frost`, the
  old variables inline, a panel variable set on one panel, a `glass` on a slide without a picture. Morph stand-ins
  (also of `<diagram>` boxes) carry `data-ax-side` (`in`, `out`, or `both` for the single stand-in of a pair with the
  same content); `brutal` and `comic` keep the incoming title solid by it instead of by insertion order.
  Fixes and internals: `standalone.py` bundles a demo's inline module scripts from their text and writes nothing into
  the deck folder (two builds at once collided, an aborted one left a file). Textures of `kind css`: `--ax-texture-x`
  is written only when a stylesheet names it, only on windows on screen and only when it changed (less style work
  per frame while paging, in `soft` none). `deckedit.py` writes an inserted or replacing slide with the line breaks
  of the file (insert) or of the replaced slide (replace), so undo is byte-identical in CRLF, LF and mixed files.
  Chrome profiles of the tests and of `export.py` are `alexplain-cdp-*`, each guarded by a watchdog
  (`tests/cdp_profile.mjs`, `export.py` `guard_profile`) that ends the browser and deletes the profile however the run
  ends; leftovers older than a day go at the next start; `export.py` starts Chrome with `--mute-audio`. Reference:
  `fjord` and `forest` have a relief pattern of their own. README: one morph GIF instead of three, the skins picture
  as one diagram slide in every skin. Tests: selftests per skin for the panel tint over white and black, browser
  sections `panels` (contrast measured from pixels) and `panel-contrast`.
- 0.50.0 done: several arrows on one side of a `<diagram>` box. Where two or more arrows to different boxes
  dock on the same side and all of them leave the box (or all arrive), they are spread evenly over that edge in the
  order of their counterparts, so a fan-out or fan-in no longer mixes level and diagonal arrows that cross; each
  stays straight or keeps its `bend`. No new attribute. A side with arrows in both directions (a cycle) and a single
  arrow on a side dock as before; arrows with `via`, `route="hv"`/`"vh"`, a loop or a grid-point end are explicit,
  never moved and not counted (`core/diagram.js` `spreadArrows`). In a morph an arrow on one side only is routed
  with the other arrows of its side in every frame, so it lands where its slide has it. Tour and fixtures: no arrow
  moves. Reference: the spread, and how to dock a single arrow by hand (`via`, a grid-point end, `route`). Tests:
  selftests for the seven fan-out cases (no crossings), a cycle and single arrows unchanged, explicit arrows left
  alone, the morph; browser section `diagrams` on the new fixture `tests/fixtures/diagram-spread/`.
- 0.50.1 done: `template/serve.py` no longer prints `Request timed out` when it closes a keep-alive connection the
  browser left idle (since 0.48.0); real errors still print. `update_deck.py` does not replace `serve.py`: copy it
  into older decks by hand.
- 0.51.0 done: text written by hand. `write` on a text element (`<h2 write>`, `write="2500"` for the duration)
  writes its text glyph after glyph when the slide arrives, as manim's Write: the outline of each glyph is drawn,
  then it fills and the outline fades, the glyphs overlapping (lag 0.2 of a glyph, 4/n beyond 20 glyphs). Default
  1.7 s, 3.4 s from 15 glyphs (manim: 1 and 2 s, too quick on a slide), scaled with `<deck speed>`. Starts once the slide stands; a step back, a jump,
  "reduce motion", print and `?edit` show the text written. Always in Computer Modern (cut from `font-weight` and
  `font-style`), one line of plain text, f-ligatures, pair kerning from the font's GPOS. The browser cannot hand
  out glyph outlines, so `glyphs.py` (framework repo, stdlib: WOFF, cmap, hmtx, CFF charstrings, GPOS pair
  kerning) writes them once from the bundled `.woff` files into `engine/fonts/modern-serif-*.glyphs.js` (about
  0.2 MB a cut); `engine/write.js` loads only the cuts a deck uses, only for a deck with a `write`, and
  `standalone.py` bundles them only then. Tour: a new last slide `#written` (165 slides). Tests: selftests for layout, ligatures, timing
  and the glyph tables (`_selftest.mjs`), `tests/glyphs_selftest.py` for the font reader and `glyphs.py --check`,
  browser section `write` on the new fixture `tests/fixtures/write/`.
  `serve.py` (template and the two examples) no longer prints a traceback when the browser drops a connection in
  the middle of an answer (`ConnectionAbortedError` on a reload); real errors still print.
- 0.52.0 done: `write` in use. A line that stays: a `write` element whose morph partner on the slide before is a
  `write` with the same text stands written after the step forward instead of being written again (new `write`
  elements beside it are written). Fixes: the written line follows the element's `letter-spacing` (a skin's on
  headings; no ligatures then, as in the browser) and sits on the line exactly where the same text in `.serif` does
  (the element itself is now set in Computer Modern, so its line box has the metrics of the outlines; before, a
  heading in Inter put it about 0.05 em lower). Shift+T sets every line again for the new skin's cut and spacing.
  `export.py` no longer prints `ConnectionResetError` tracebacks when Chrome closes its connections (the export
  was complete anyway). Reference: `write` with `morph`. Tests: selftests for spacing and carry-over; browser
  section `write` compares the line with and without `write` pixel for pixel (bold, letter-spacing, 2.4em and plain).
- 0.53.0 done: feedback from a talk built on another machine. Text that does not fit is reported: on paper
  (`?print`, so in every `export.py` run) the engine measures each slide's text and warns with the slide number when
  it is cut off in a diagram box, reaches far past a frameless box (`shape="none"`), runs out of its `at` box, off the
  slide or into the footer (`core/overflow.js`, `checkLayout` in `warn.js`; scrolling and clipping elements such as a
  `<datatable>` are left alone). A frameless box no longer clips its text (a descender was lost). `layout="split"`
  takes a `<small>` after its two columns as a line across both, below them. Slides with a `<demo>` show two arrow
  buttons in the bottom corners of the screen that page back and on, also while the demo holds the keys; they never
  take the focus and are not on paper. Reference: a section "Layout recipes" (text and picture, diagram and picture,
  picture with a caption, sizes: box text is a fixed 42 px, cells of about 110 px), the fixed size of box text under
  Diagrams, cutout photos on white under Colours; `template/AGENTS.md` and the skill ask for the reference up to the
  recipes plus the sections in use instead of all of it. Tour: two `at` boxes that were too small for their text.
  Tests: selftest `overflow`, browser section `overflow` on the new fixture `tests/fixtures/overflow/`, pager checks
  in `demos`.
- 0.54.0 done: a corporate skin with a bundled OFL font (since 0.59.0 one of the extras, not in this repository).
- 0.55.0 done: `--ax-axis`, the colour of the axis lines, baselines and ticks of `<scatter>`, `<bars>`, `<histogram>`,
  `<lines>` and `<dendrogram>`, set by a skin per theme; unset, they keep `--ax-line` (no change for the other skins).
  A skin may draw its axes as quietly as its grid. Selftest `axis colour`.
- 0.56.0 done: icons. `<icon name="alert">` sets an icon of an icon set in the text colour, one em square (`size`),
  `.accent`/`.muted` as on text, a second tone in the slide background or `--ax-faint`, a screen-reader `label`; in a
  diagram box the icon stands above its label. Typos warn with a suggestion. `icons.py` (stdlib) turns SVG files into
  a module (absolute paths, translate applied, tones instead of colours; `--check`), loaded only by decks with an
  icon; a gallery lists the names. `write` draws icons as it writes text, contour after contour, each part filling
  when its last contour is drawn (`core/icon.js` `iconPlan`), keeps a drawn icon across a morph, and writes a line of
  text and icons in one go, left to right (`<li write><icon …></icon> text</li>`). Tests: selftest `icons`, browser
  section `icons` on `tests/fixtures/icons/`. (Since 0.59.0 no icon set is bundled.)
- 0.57.0 done: `write` in Inter. `<h2 class="sans" write>` writes the line in Inter, at the element's weight
  (100 to 900) and, for italic, slanted as the browser slants Inter. `glyphs.py` reads glyf (quadratic) outlines
  too and writes `engine/fonts/inter.glyphs.js` from three static instances of the bundled variable font (100, 400,
  900, made once with fontTools, in `fonts/inter/` with the recipe); `core/write.js` blends any weight from them
  (`instanceAt`, through Inter's axis map), which is exact because Inter's variations have only those two regions.
  Kerning from GPOS now as a shaper applies it: the kern lookups of the Latin script, added up across lookups,
  first subtable wins within one (the Computer Modern modules stay byte for byte the same). Tour: slide `#written`.
  Tests: selftest, glyphs selftest (glyf reader, Inter), browser section `write` (four Inter lines on top of their
  plain text).
- 0.58.0 done: `write` follows the deck's font. In a sans deck (the default) it writes Inter, with
  `<deck font="serif">` Computer Modern; `.serif`/`.sans` on the element or a parent switch, as for normal text
  (`--ax-write-font` in `alexplain.css`). A skin's own sans or a `sans-src` font is written in Inter. **Visible change
  for existing talks:** a `write` in a sans deck was Computer Modern up to 0.57.0; `class="serif"` keeps that look.
  Tour: slide `#written` shows both. Tests: fixture `write` is a serif deck now, browser section `icons` checks the
  default and `.serif` on a line.
- 0.59.0 done: extras, and the repository goes public. A house look that should not be published lives in the
  git-ignored folder `engine/extras/`, found by name (REFERENCE.md, "Extras"): skins in `extras/skins/<name>.css`
  (any lower-case name that is not shipped; `?skin=`, `<deck skins>`, `?edit`, `export.py --skin` and
  `standalone.py` take them), texture patterns in `extras/textures/<kind>.js` (loaded when a scene names the kind,
  `registerKind` in `core/scene.js`; the shader is built from the built-in kinds plus theirs), and the icon set of
  `<icon>` in `extras/icons.js` (`icons.py` builds it from `extras/icons/svg/`). Moved out of the repository: the
  corporate skin of 0.54.0, the skin `red`, the texture pattern `folds` and the icon set. **Visible changes:** the default
  texture pattern is `pleats` (was `folds`); `skin="red"`, `kind folds` and `<icon>` need the
  extras (without them: a warning, slate, a flat texture, empty icons); `texture-params` names of folds (`breaks`,
  `cyl`, `quarter`, `circle`, `raised`, `circleH`, `rim`) are known only with the folds pattern installed. `fjord`
  is the commented reference skin now. `new_deck.py`/`update_deck.py` copy the extras with the engine, without the
  icon SVG sources. Tour: the icon slide is gone, a slide of written lines instead. Tests run with and without
  extras (selftest: a made-up icon set, extras skins checked when installed; browser sections `icons` and the folds
  kind only with extras).
- 0.60.0 done: section and title slides reworked in several skins (a round of texture proposals, chosen by the
  user). `deco` light: a pale champagne lacquer (accent) and an ivory stone one (neutral), dark text. `riso`
  light: the screens only at head and foot, bare paper behind the text. `sketch`: every section sheet is a patch
  of hatching open behind the title (red pencil or graphite on paper, yellow or white chalk on the board), text in
  the plain colours (the marker and wipe sheets are gone). `soft`: one raised pillow in a shallow well instead of
  two channels. `brutal`: light neutral as white blocks on sand; bare title slides get a slab across the window in
  the lime frame. `comic` light neutral: a page of panels. `glass` light: the sheets in daylight (white frost,
  pastel streaks, pearl neutral with dark text). `blueprint` light neutral: a pale sheet with navy ink. `aurora` section slides: a lake at night, the polar light low over a far shore and
  reflected in the water, a soft ground fog over the horizon, stars (the curtain ribbons are gone). `slate`:
  bare title slides get a hairline frame with accent corner marks (only when no skin file is loaded). Fix:
  `kind css` did not write `--ax-texture-x` when the only rule naming it was a `mask` next to `-webkit-mask` with
  `var()` (Chrome leaves such longhands empty in `cssText`), so the mask was invalid; `blueprint`'s neutral sheet
  was never drawn. Such a rule for the windows now counts as naming the variable. **Visible changes:** the looks
  above. Tests: browser section `skin-textures` checks the blueprint neutral mask and the soft pillow (the channel
  checks are gone).
- 0.61.0 done: slide types and skins without a theme switch. **`<slide type="title|chapter|quote">`**
  (`engine/core/slidetype.js`): slides named by what they are for, each designed by the skin; all three hide footer
  and progress bar. `chapter` gets the skin's texture; which ramp each type gets is the skin's
  (`--ax-texture-chapter`, `--ax-texture-title`, `--ax-texture-quote`: `accent`, `neutral` or none; `--ax-texture`
  is gone). The title decorations of `slate`, `brutal`, `comic` and `deco` hang on `type="title"` instead of "bare
  with an `<h2>`". `quote`: `<blockquote>` and `<cite>` in large type with a hanging opening mark, tuned per skin
  through `--ax-quote-*` and `--ax-cite-*` (every shipped skin sets its own). `<slide texture>` takes only a picture
  (or `none`); `texture`, `texture="accent|neutral"` warn with a hint. `?edit`: Type (none, title, chapter, quote)
  instead of Texture, live; a new template Quote (eleven). **No theme switch:** a skin is dark or light. `slate`,
  `aurora`, `fjord` are dark only (their light blocks are gone; slate's light block stays as the defaults light skins
  build on); the other eleven come as `NAME-dark` and `NAME-light` from one file (the bare name works as the dark
  side, with a warning). Skins of the extras: `NAME`/`NAME-dark`, `NAME-light`; a path skin is light if its file
  name ends in `-light.css`. Gone: the T key, `<deck theme>`, `<deck themes>` (both warn), `?theme=`,
  `alexplain.setTheme`, `export.py --theme`, the Themes checkboxes in `?edit`. The engine marks
  `<html data-ax-theme>` from the skin's name together with its sheet; `alexplain.theme`, the module event `theme`
  and the theme message to demos stay. `forest` is removed. The panel lint counts a typed slide the skin gives a
  texture as textured (as the CSS does). Fix: the hidden frame that reads the next skin's palette ahead is kept off
  paper (printed, it added a blank last page). **Visible changes:** all of the above; the tour is `riso-dark`, its
  section slides are chapters (textured), a quote slide replaces the accent/neutral demo slides; README: a fold-out
  per skin (`docs/readme/skins/`, `node tests/readme_gifs.mjs cards`). Tests: fixture companions `*-light.css`
  (import the dark-and-light file) stand in for a theme switch, `own/slate-light.css` for slate's light defaults.
- 0.62.0 done: textures that move. **`motion`** in the texture scene (`<deck texture-params>`, a skin's
  `--ax-texture-params`): 0 still (the default), 1 the pace a pattern is made for. Each relief moves in its own way
  (pleats drift, rings run outward, rays turn, dots swell in waves, contours flow), `sway` swings the light with it.
  Time runs only while a textured window is on screen and the tab is visible, at most 30 frames a second; still in
  print and export, with `?still` and with "reduce motion"; at time 0 the picture is exactly the still one, and
  paper always gets that. Skins that draw in CSS get `html[data-ax-texture-motion="run|pause"]` and
  `--ax-texture-motion` for their own animations. **`overlay 1`**: a relief with the skin's `.ax-texture-css`
  windows laid over it (on paper the relief as a picture under them). **Patterns shipped as modules** in
  `engine/textures/` (listed in `SHIPPED_KINDS`, loaded when named, like the extras); a module with `paint: true`
  paints the colour itself (`paint_<kind>(w, k)`), and every module may use `T()`, the time of the motion.
  `aurora` is the first: the polar light of the `aurora` skin, ported from its SVG mask to a shader with 3D noise,
  so it drifts to the right (`drift`), its rays change (`evolve`) and its folds reshape (`reshape`); sky and water
  in the shader too, hills, shore, stars and fog stay in the skin's CSS (overlay). **Visible changes:** `fjord`
  (motion 1: the ripples run outward, the light swings) and `aurora` (motion 1) move on chapter slides; aurora's
  still picture is the same scene from new noise. `tune.html`: sliders for motion and sway. `readme_gifs.mjs`
  shoots with `?still`. Tests: selftest (scene parameters, the shipped modules and their list), browser section
  `texture-motion` (moves with the clock, still with motion 0 and `?still`, the root mark of kind css, aurora's
  overlay on screen and on paper).
- 0.62.1: **Faster rides past the relief.** With no textured slide on screen (bleed and edge shadow included) the
  relief canvas is no longer cleared every frame of a ride and its layer is hidden (`.ax-texture.ax-idle`), so the
  compositor stops blending a full-screen transparent canvas; on a weak integrated GPU this roughly halved the
  frame time of plain-to-plain rides in decks with a chapter slide. Drawn again before it shows, no visible change.
- 0.63.0: **Drawing during the talk.** D draws on the current slide with the mouse or a pen (pressure sets the
  width), S draws ink that fades about two seconds after the last stroke of a gesture, C clears the slide, Z
  undoes its last stroke, Esc stops (`engine/ink.js`, maths in `core/ink.js`). The ink of D stays on its slide,
  in a canvas of the slide's own, so it travels with the slide; kept per tab across a reload and `?edit`
  (sessionStorage, by slide id or text). The look is the skin's: new
  variables `--ax-ink` (colour, unset: the slide's accent), `--ax-ink-style` (`pen`, `marker`, `glow`, `chalk`,
  `pencil`) and `--ax-ink-width`; set in the shipped skins (glow in aurora, fjord, glass-dark, terminal-dark;
  marker in riso; pencil in blueprint (yellow, graphite) and sketch-light; electric blue in brutal-light; chalk in sketch-dark; widths for the others). No ink on
  slides with a `<demo>`, on paper or in `?edit`. D, S, C and Z are now engine keys (`api.key` refuses them).
  `alexplain.ink` for tests. Tests: selftest (styles, widths, smoothing, fading, the skins' values), browser
  section `ink` (in `--full`; also the round trip through `?edit`).
- 0.64.0: **Corner menu.** The top left corner of the screen, so far a single "Overview (E)" link, opens a menu with
  every action of the talk's keys as a click, the key beside each entry: paging, overview, next skin, fullscreen,
  blank screen, player and mute (decks with sound), draw, fading ink, clear, undo, keys of effects modules (with
  their `api.key` help text) and the key help; ticks for what is on. Above the blank screen; a click closes it and
  leaves the keyboard where it was. Also in standalone files (without overview and skins). `.ax-edit-corner` is
  now `.ax-menu`. The key help gets a big X in its top right corner that closes it. Tests: browser section `edit`
  (entries, blank on and off from the menu, the help's X, overview), standalone
  selftest (menu without overview and skin).
- 0.65.0: **Slide transitions.** With reduced motion, neighbouring slides cut immediately.
  When a theorem glides into or out of a proof with `stay`, the surrounding content fades
  out before the next content appears. Pies and stacked bars now crossfade in place with
  a shared morph name. The two-stage transition between pies and simple bars is unchanged.
- 0.66.0: **Planning and reviewing a talk.** A storyboard, visual recipes and a worked
  starter deck. PPTX exports include numbered PNG contact sheets, listed in the JSON report.
- 0.67.0: **Content library.** Place dots along diagram arrows and trace a walk through
  named boxes with an input tape. Both follow slide changes and keep their state in exports.
- 0.68.0: **Deck review.** Export live transition midpoints, look up individual guide
  sections and check clipped curves, arrow labels and SVG paths. Local demos receive
  slide and print state. Added a working demo template and a separate factual review.
  Literal texture colours bypass text probes that browser extensions can recolour.
