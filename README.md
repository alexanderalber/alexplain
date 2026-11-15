# alexplain

A presentation framework for the browser. Slides are HTML. Live demos run inside the slide.
No build step, nothing to install, no internet connection needed. It does need a local static
server: `serve.py` in every talk folder (Python standard library only). Opening `index.html`
via `file://` does not work.

![A donut chart unrolls into stacked bars](docs/readme/pie-to-bars.gif)

A donut (`<pie>`) unrolls into stacked bars (`<bars>`).

![Scatter dots gather into a donut chart](docs/readme/scatter-to-pie.gif)

Every dot of a scatter plot (`<scatter>`) becomes part of a wedge (`<pie>`), one row of data per dot.

![A sunburst regroups its levels](docs/readme/sunburst-regroup.gif)

A sunburst (`<pie levels>`) swaps its inner and outer level; every wedge finds its new place.

**Try it:** `cd examples/tour && python serve.py`, then use the arrow keys in the browser.
The GIFs are recorded with `node tests/readme_gifs.mjs` (headless Chrome/Edge plus ffmpeg).

The style is fixed on purpose: one text size, one statement per slide, white on slate grey by
default (a light theme included, more looks as skins).

alexplain is built to be written with an AI assistant, not by hand. The talk folder
carries `AGENTS.md` and a copy of `engine/REFERENCE.md`, the single source of truth for
every tag and attribute. `export.py --pptx` renders all slides to images in seconds and
reports unknown tags and attributes with slide number and a suggestion, so an agent can
check its own work. Writing a deck by hand works, but the format is verbose on purpose:
every build step is its own slide, there is no Markdown and no fragment syntax.

## What's in it

- **Slides and camera**: one large canvas. Transitions `travel`, `stay` and `cut`. Free
  placement with `at`. Parallax bands (`<backdrop>`). Footer and progress bar.
- **Morph**: an element with the same `morph` name on two neighbouring slides glides from
  one to the other. This works for HTML elements, SVG shapes (path morph) and charts. Charts
  morph point by point or box by box, also across chart types: a pie unrolls into bars, dots
  become wedges, matrix cells become Sankey bands, Venn regions become UpSet bars, scatter
  points fall onto curves.
- **Charts, all built in**: scatter plots and beeswarms (`<scatter>`), bars and pies
  including sunburst (`<bars>`, `<pie>`), box-and-arrow diagrams (`<diagram>`), sortable
  tables with live filter (`<datatable>`), table joins (`<join>`), confusion matrix and Sankey
  (`<matrix>`, `<sankey>`), sets (`<venn>`, `<upset>`), radar and histogram (`<radar>`,
  `<histogram>`), dendrograms from Newick text (`<dendrogram>`), curves with bands and
  densities (`<lines>`).
- **Look**: two themes, dark and light; the look of both is a swappable skin (`<deck skin>`,
  one CSS file: shipped ones in `engine/skins/`, or one of the talk's own). Every colour is a
  CSS variable. `<img grade>`
  matches photos to the theme palette, `<img ambient>` lets the background around a photo take
  up its colours. Glass panels put text over photos. Texture backgrounds
  for section slides. Two bundled typefaces: Inter and Computer Modern.
- **Formulas** (`<tex>`): TeX, typeset by a bundled copy of KaTeX, offline. Formulas take the
  theme's colours, morph like everything else and stay text in the PDF.
- **Live demos** (`<demo>`): any HTML page inside a slide. Clear rules decide when keystrokes
  go to the demo and when to the talk. `demo_import.py` copies a page from a website into the
  talk (offline, with everything it loads) and makes it follow the talk's theme.
- **Slide overview** (`?edit`, E in the talk): all slides as a grid, reorder by drag and
  drop, backup slides, slide and deck settings, the slide source, undo; new slides from ten
  templates (text, list, picture, picture with glass or notes, section, demo, ...).
- **Extras**: per-slide sound and a `<player>` with play/pause and volume, effect modules
  (`<deck fx="...">`), PDF and PPTX export, import of existing PowerPoint files.

## What it does not do

- **No fragments.** Every build step is its own slide; `morph` makes the step look like one slide.
- **No speaker notes, no presenter view.** The talk runs in one window.
- **No Markdown.** Slides are HTML, so every element can carry `at` and `morph`.
- **No touch or swipe.** Paging works with the keyboard and a presenter clicker.

**Browsers:** checked with Chrome and Edge; the export needs one of the two.

## New talk

```
python new_deck.py C:\path\to\talk
```

Without an argument (Run button in the editor) a dialog asks for the folder. The script
creates:

```
talk/
  index.html     the slides
  assets/        images, data
  demos/         live demos
  engine/        copy of the engine from this repo (including REFERENCE.md)
  serve.py       starts server and browser
  export.py      PDF and PPTX (one image per slide) into export/
  AGENTS.md, CLAUDE.md   notes for AI assistants
```

The talk folder is independent of this repo from then on. It can live in any repo, and it
keeps running with the engine copy it was built with. To bring in a newer engine, run
`python update_deck.py <folder>`.

## Presenting

`python serve.py` in the talk folder, then F for full screen. H shows all keys.

## Export

`python export.py` in the talk folder writes two files: `export/<name>.pdf` (vectors,
searchable text) and `export/<name>.pptx` (one image per slide, for machines that only have
PowerPoint). Needs Chrome or Edge. In the framework repo, `python engine/export.py
examples/tour` exports an example.

## Documentation

- [engine/REFERENCE.md](engine/REFERENCE.md): all tags, attributes, keys and style rules
  (in English, like the example slides).
- [examples/tour/](examples/tour/): one slide per basic feature (layouts, fonts,
  demos, morph), plus path morph, colours and themes, texture slides, then every chart
  (scatter plots, bars and pies, boxes and arrows, formulas, tables with live filter, joins, matrix and
  Sankey, Venn and UpSet, radar, histogram, dendrogram, curves). Start with
  `python examples/tour/serve.py`. `tune.html` next to it has sliders for the texture.
- [examples/halloween/](examples/halloween/): the effect module `fx="halloween"` (spider
  webs, ghosts, radar turning into a web, bars into gravestones, dendrogram into a dead tree),
  with parallax bands (`<backdrop>`) as a night scene behind every slide. Start with
  `python examples/halloween/serve.py`.
- [skill/SKILL.md](skill/SKILL.md): skill for Claude Code (copy to `~/.claude/skills/alexplain/`).
  Copilot and others read the `AGENTS.md` in the talk folder.

## Tests

```
node tests/_selftest.mjs       pure logic
node tests/browser_check.mjs   examples in headless Chrome/Edge (quick set; --full for all),
                               screenshots in tests/_shots/
python tests/pptx_selftest.py  PowerPoint import, fixture in tests/fixtures/pptx/
```

## Licences

The code is under the MIT licence, see [LICENSE](LICENSE). A copy lives in
`engine/LICENSE` and so travels with every talk.

The bundled fonts (Inter, Computer Modern Unicode, the KaTeX fonts) are under the SIL Open
Font License, see [engine/fonts/FONTS.txt](engine/fonts/FONTS.txt).

The engine contains one piece of third-party code: [KaTeX](https://katex.org/) for formulas,
an unchanged local copy in `engine/vendor/katex/` under the MIT licence
([LICENSE](engine/vendor/katex/LICENSE), origin and hashes in
[SOURCE.txt](engine/vendor/katex/SOURCE.txt)). It is loaded only by talks that contain a
formula; there is no CDN and no npm step.
