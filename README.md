# alexplain

A presentation framework for the browser. Slides are HTML. Live demos run inside the slide.
No build step, no dependencies, no internet connection needed.

![Horizontal bars morph into gravestones](docs/readme/bars-to-graveyard.gif)

Horizontal bars (`<bars>`) turn into gravestones (`<graveyard>`, effect module `halloween`).

![A dendrogram morphs into a dead tree](docs/readme/dendrogram-to-deadtree.gif)

A dendrogram (`<dendrogram>`) grows into a dead tree (`<deadtree>`, same module).

![A donut chart unrolls into stacked bars](docs/readme/pie-to-bars.gif)

A donut (`<pie>`) unrolls into stacked bars (`<bars>`), part of the core engine.

**Try it:** `cd examples/halloween && python serve.py` for the two Halloween morphs,
`cd examples/grafiken && python serve.py` for the charts. Then use the arrow keys in the browser.
The GIFs are recorded with `node tests/readme_gifs.mjs` (headless Chrome/Edge plus ffmpeg).

The style is fixed on purpose: one text size, one statement per slide, white on grey by
default (light and dark themes included).

Why it exists: PowerPoint switches the display output from "Duplicate" to "Extend" on its
own when a presentation starts, and live demos need Alt-Tab. A full-screen browser has
neither problem.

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
- **Look**: themes grey, light and dark. Every colour is a CSS variable. `<img grade>`
  matches photos to the theme palette. Glass panels put text over photos. Texture backgrounds
  for section slides. Two bundled typefaces: Inter, plus Computer Modern for formulas.
- **Live demos** (`<demo>`): any HTML page inside a slide. Clear rules decide when keystrokes
  go to the demo and when to the talk.
- **Extras**: per-slide sound and a `<player>` with play/pause and volume, effect modules
  (`<deck fx="...">`), PDF and PPTX export, import of existing PowerPoint files.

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
examples/grafiken` exports an example.

## Documentation

- [engine/REFERENCE.md](engine/REFERENCE.md): all tags, attributes, keys and style rules
  (in German, like the example slides).
- [examples/rundgang/](examples/rundgang/): one slide per basic feature (layouts, fonts,
  demos, morph), plus path morph, colours and themes, texture slides. Start with
  `python examples/rundgang/serve.py`. `tune.html` next to it has sliders for the texture.
- [examples/grafiken/](examples/grafiken/): scatter plots, bars and pies, boxes and arrows,
  tables with live filter. Start with `python examples/grafiken/serve.py`.
- [examples/landschaft/](examples/landschaft/): parallax bands and morph in a small talk.
  Start with `python examples/landschaft/serve.py`. A separate example because the bands run
  behind every slide of the talk.
- [examples/halloween/](examples/halloween/): the effect module `fx="halloween"` (spider
  webs, ghosts, radar turning into a web, bars into gravestones, dendrogram into a dead tree).
  Start with
  `python examples/halloween/serve.py`.
- [examples/pptx/](examples/pptx/): an imported PowerPoint file, generated by
  `tests/pptx_selftest.py`.
- [skill/SKILL.md](skill/SKILL.md): skill for Claude Code (copy to `~/.claude/skills/alexplain/`).
  Copilot and others read the `AGENTS.md` in the talk folder.

## Tests

```
node tests/_selftest.mjs       pure logic
node tests/browser_check.mjs   examples in headless Chrome/Edge, screenshots in tests/_shots/
```

## Licences

The code is under the MIT licence, see [LICENSE](LICENSE). A copy lives in
`engine/LICENSE` and so travels with every talk.

The bundled fonts (Inter, Computer Modern Unicode) are under the SIL Open Font
License, see [engine/fonts/FONTS.txt](engine/fonts/FONTS.txt).
