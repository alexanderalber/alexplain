# alexplain

alexplain is a browser-based presentation framework for technical talks. You write an entire
presentation (a *deck*) in one HTML file, using tags such as `<slide>`, `<bars>` and `<tex>`.
To present the deck, you need Python 3 and Chrome or Edge. You can work offline,
and there's no build step between editing a slide and viewing it.

- **Layout.** Each slide measures 1920 × 1080 pixels. You can use HTML and SVG and position
  elements anywhere on the slide.
- **Animation.** Give two elements the same `morph` name on consecutive slides and alexplain
  animates the change from one to the other. A pie chart can unroll into a bar chart, for
  example, or points in a scatter plot can form the slices of a pie.
- **Charts, diagrams and formulas.** You can plot data from a CSV file, draw a diagram with
  boxes and arrows, or typeset a formula in TeX. The deck includes the fonts and rendering code.
- **Live demos.** You can embed an interactive HTML page in a slide and use the keyboard to
  control it. You can also copy a web page into the deck for offline use.
- **Appearance.** A *skin* is a CSS stylesheet that sets the colours and styling for the
  whole deck. Most skins have dark and light variants.
- **Slide checks.** `python export.py --pptx` saves a PNG of each slide and reports unknown
  tags and misspelt attributes by slide number. You can review the slides yourself or ask an
  AI assistant to check them.

alexplain uses vanilla JavaScript and the Python standard library. The code is available
under the [MIT licence](LICENSE).

![Four slides of the example deck side by side: a section title, a scatter plot coloured by a value, stacked bars, and a slide with a typeset formula](docs/readme/hero.png)

alexplain is still in development (version 0.x). New releases may break older decks.
Each deck has its own copy of the engine, so changes take effect only when you
[update the deck](#talks-and-the-framework).
See [engine/VERSION](engine/VERSION) for the current version and [CHANGELOG.md](CHANGELOG.md)
for the release history.

## Two slides from the same data

The first slide shows how important nature was to survey respondents. The second compares
their answers across five topics. To try the example, paste it between `<deck>` and
`</deck>` in a new deck's `index.html`.

```html
<data id="leisure" key="topic">
topic,very important,important,less important,unimportant
Nature,46,35,14,5
Quiet,38,37,18,7
Friends,52,33,11,4
Sports,21,34,29,16
Culture,17,31,34,18
</data>

<slide>
  <h1 morph="title">Nature</h1>
  <pie morph="unroll" data="leisure" row="Nature"
       of="very important, important, less important, unimportant" hole="0.5"></pie>
</slide>

<slide>
  <h1 morph="title">Nature compared</h1>
  <bars morph="unroll" data="leisure" label="topic"
        stack="very important, important, less important, unimportant" value-label="Share in %"></bars>
</slide>
```

Both charts read from the same `<data>` block. The doughnut chart uses just the `Nature` row.
The bar chart uses all five rows, with one bar per topic.

Both charts have the attribute `morph="unroll"`. When you advance to the second slide, the
ring straightens into the bar labelled *Nature*. The other four bars then fade in.

Here's the second slide from the [tour](examples/tour/), the example deck included in this
repository. The tour uses the `riso-dark` skin. A new deck uses `slate` by default.

![Five stacked bars show the distribution of responses for each topic. For Nature, 46% chose very important and 35% chose important.](docs/readme/unroll-bars.png)

You write a slide for each state you want to show. For example, to reveal three list items
one at a time, write three slides. The first contains one item, the second contains two
and the third contains all three. alexplain has no syntax for revealing parts of a single
slide (*fragments*).

## Is it for you?

alexplain works best for talks built around data, formulas, diagrams or live software.
You'll need to be comfortable editing HTML or working with an AI assistant that can edit it
for you. The [style guidelines](engine/REFERENCE.md#style-this-is-intentional-not-negotiable)
call for one typeface, one text size and one idea per slide.

Some limitations may affect how you prepare or give a talk.

- **Presenter view.** The talk runs in a single window. There's no second window for
  speaker notes, a clock or a preview of the next slide. Keep any notes separately.
- **Editing.** The [slide overview](engine/REFERENCE.md#slide-overview-and-reordering-edit)
  lets you reorder slides and edit their HTML with a live preview. There's no visual layout
  editor or Markdown support.
- **Prose.** The layouts assume at most one sentence or a list of up to three items per slide.
- **PowerPoint.** Each exported slide is a single image. You can present it in PowerPoint,
  but you can't edit the text or charts individually. The PDF preserves text and charts as
  vector graphics.
- **Diagram layout.** You place boxes and route arrows on a grid. There's no automatic
  graph layout.
- **Navigation.** Use a keyboard or a presenter clicker. You can display a deck on a tablet,
  but you can't advance through it by tapping or swiping.
- **Dependencies.** The deck includes Inter and Computer Modern. You can also supply a font
  file in the talk folder. The framework uses no remote fonts, CDNs or npm packages.

## Quick start

You need Python 3 (standard library only, no packages) and Chrome or Edge.

From the root of this repository, run the tour to see about 160 example slides.

```
python examples/tour/serve.py
```

The script starts a small local server and opens the tour in the browser. Use the arrow keys
to move between slides. Press H for a list of keyboard shortcuts.

To create your own deck, choose a new or empty folder.

```
python new_deck.py path/to/my-talk
```

If you run `new_deck.py` without an argument, for example with your editor's Run button,
a dialog asks you to choose the folder. The script creates the following files and folders.

```
my-talk/
  index.html       the file where you write your slides
  assets/          images and data
  demos/           HTML pages for live demos
  engine/          a copy of the framework, including REFERENCE.md (leave this folder unchanged)
  serve.py         starts the server and opens the browser
  export.py        exports PDF and PowerPoint files to export/
  standalone.py    packages the deck as a single HTML file
  pptx_import.py   converts a PowerPoint file into a first draft
  demo_import.py   copies a web page into demos/
  AGENTS.md, CLAUDE.md   instructions for AI assistants
  .gitignore       excludes export/ and backups from Git
```

In the deck folder, run `python serve.py`. Edit `index.html`, save it and press F5 in the
browser to reload the current slide. Press F for full screen, Shift+T to try the next skin
or E to see all the slides.

The copy of [engine/REFERENCE.md](engine/REFERENCE.md) in your deck documents the tags and
attributes for your version of the engine. Start with the
[skeleton](engine/REFERENCE.md#skeleton) and the
[slide attributes and layouts](engine/REFERENCE.md#slide-attributes-and-layouts).

When you're ready to share the talk, run one of these commands in the deck folder.

| Command | Result for `my-talk` |
| --- | --- |
| `python export.py` | `export/my-talk.pdf` and `export/my-talk.pptx` |
| `python export.py --pptx` | The PowerPoint file, one PNG per slide in `export/png/` and any warnings |
| `python standalone.py` | `export/my-talk.html`, which you can open directly in Chrome or Edge without a server |

## Features

The tour shows these features in use. The links below lead to the corresponding sections
of the reference.

### Slides and animation

You can arrange slides on a single canvas and pan between them, crossfade between slides
or cut directly from one to the next. The [transition and morph settings](engine/REFERENCE.md#transitions-and-morph)
also control how individual elements move. Use [`at`](engine/REFERENCE.md#free-placement-at)
to position an element, [path morphing](engine/REFERENCE.md#path-morph-one-shape-becomes-another)
to turn one SVG shape into another, and [`<backdrop>`](engine/REFERENCE.md#parallax-backdrop)
to create a parallax effect behind the slides.

To animate text or icons as in Manim, use [`write`](engine/REFERENCE.md#written-text-write).
For text, alexplain draws the outline of each letter and then fills it in. You can mix text
and [icons](engine/REFERENCE.md#icons-icon) on the same line. Icons inherit the text colour.
You'll need to install your own icon set.

### Charts, diagrams and tables

You can put data directly in the HTML or load it from a CSV or JSON file.
The reference covers the following chart types.

- [scatter plots and beeswarms](engine/REFERENCE.md#scatter-plots-data-and-scatter)
- [bar charts, pie charts and sunbursts](engine/REFERENCE.md#bars-and-pies-bars-and-pie)
- [curves, bands, density plots and streamgraphs](engine/REFERENCE.md#curves-lines)
- [confusion matrices and Sankey diagrams](engine/REFERENCE.md#confusion-matrix-and-sankey-matrix-and-sankey)
- [Venn diagrams and UpSet plots](engine/REFERENCE.md#sets-venn-and-upset)
- [radar charts and histograms](engine/REFERENCE.md#radar-and-histogram-radar-and-histogram)
- [dendrograms](engine/REFERENCE.md#dendrogram-dendrogram)

You can animate changes to individual data points. Some chart types can also morph into
one another, as in the doughnut and bar chart example above.

In this example from the tour, each point represents a hike. Colour shows how long the hike
took. The points then move into columns by region, and a violin plot shows the distribution
of elevations in each region.

![A scatter plot of hikes changes colour, groups the points by region and becomes a set of violin plots.](docs/readme/morph.gif)

For [diagrams](engine/REFERENCE.md#diagrams-diagram-box-arrow), place boxes on a grid and
connect them with arrows. Curved arrows and loops are useful for small state machines.
You can also [sort and filter tables](engine/REFERENCE.md#tables-table-and-datatable) during a
talk or [demonstrate a table join](engine/REFERENCE.md#joining-tables-join) step by step.

### Formulas

Write [TeX formulas](engine/REFERENCE.md#formulas-tex) inside `<tex>` tags. The bundled copy
of KaTeX typesets them in the deck's colours. Formulas can morph between slides and remain
text in the PDF. You can also use [definition, theorem and proof blocks](engine/REFERENCE.md#blocks-definition-theorem-proof)
as in LaTeX Beamer.

![A slide with a matrix equation, one entry in the accent colour, and a small diagram whose box and arrow labels are formulas](docs/readme/formulas.png)

### Live demos and sound

Embed an HTML page in a slide with [`<demo>`](engine/REFERENCE.md#live-demos-demo). By
default, when you click a control such as a slider in a local demo, the arrow keys and
space bar control the demo. Press Esc to use them for slide navigation again.

To [import a web page](engine/REFERENCE.md#importing-a-web-page-as-a-demo), run
`python demo_import.py <address>`. The script copies the page and the resources it can
find on the same site. It lists third-party resources separately. If the demo needs any
of them, check that it works offline before giving the talk.

You can [play a sound](engine/REFERENCE.md#sound-slide-sound-and-player) when a slide
appears or add a player with play, pause and volume controls.

### Images and styling

A [skin](engine/REFERENCE.md#colours-and-themes) sets the deck's palette and the appearance of
[title, chapter and quote slides](engine/REFERENCE.md#slide-types-slide-type), including the
background pattern on chapter slides. You can supply a [custom font](engine/REFERENCE.md#custom-font-eg-a-corporate-typeface)
in the talk folder.

Use `<img grade>` to adjust a photo's colours to match the palette. With `<img ambient>`,
the background takes its colours from the photo. To keep text legible over a busy image,
put it on a [panel](engine/REFERENCE.md#panels-over-pictures-smoke-milk-glass).

[Effect modules](engine/REFERENCE.md#effects-modules-deck-fx) add tags to individual decks.
The [Halloween example](examples/halloween/) uses `fx="halloween"` to draw spider webs and
animate a radar chart turning into a web.

### Slide overview

Press E during a talk to open the [slide overview](engine/REFERENCE.md#slide-overview-and-reordering-edit).
Drag slides to reorder them. If you want to keep a slide in the file but skip it during the
talk, move it to the backup section.

You can change deck and slide settings, edit a slide's HTML with a live preview, insert
slides from eleven templates and undo changes. The local server (`serve.py`) saves your
edits to `index.html`.

![The slide overview shows numbered thumbnails with slide IDs on the left and deck and slide settings on the right.](docs/readme/edit.png)

### Export and import

You can [export a deck](engine/REFERENCE.md#export-pdf-and-pptx) as a PDF or PowerPoint file,
or [package it as a single HTML file](engine/REFERENCE.md#single-file-a-talk-that-runs-from-a-double-click).
You can also [import a PowerPoint presentation](engine/REFERENCE.md#importing-powerpoint)
as a starting point. Expect to edit the resulting slides.

## Skins

A skin sets the colours for text, backgrounds and charts. Some skins also change the fonts
or add frames. The default skin (`slate`), `aurora` and `fjord` come only in dark versions.
All other bundled skins come in pairs, such as `paper-dark` and `paper-light`.

Set the skin in your HTML with `<deck skin="paper-light">`. To preview a skin, append
`?skin=paper-light` to the URL or press Shift+T during the talk to cycle through the skins.

![The same diagram of boxes and labelled arrows in each bundled skin.](docs/readme/skins.png)

Expand a skin to see the tour's title, chapter and diagram slides. Where both variants are
available, the dark version appears above the light one.

<details>
<summary><code>slate</code> · White text on slate grey with a turquoise accent (default, dark only)</summary>

![Title, chapter and diagram slides in slate.](docs/readme/skins/slate.png)

</details>
<details>
<summary><code>aurora</code> · Deep blue with diffuse light and a lake under the northern lights on chapter slides (dark only)</summary>

![Title, chapter and diagram slides in aurora.](docs/readme/skins/aurora.png)

</details>
<details>
<summary><code>fjord</code> · Cool blue-grey with an icy accent and ripples on chapter slides (dark only)</summary>

![Title, chapter and diagram slides in fjord.](docs/readme/skins/fjord.png)

</details>
<details>
<summary><code>blueprint</code> · Technical drawings on a 24 px grid, in white on blue or blue on drafting paper</summary>

![Title, chapter and diagram slides in blueprint (dark above, light below).](docs/readme/skins/blueprint.png)

</details>
<details>
<summary><code>brutal</code> · Neo-brutalist design with lime green, magenta, thick borders and hard shadows</summary>

![Title, chapter and diagram slides in brutal (dark above, light below).](docs/readme/skins/brutal.png)

</details>
<details>
<summary><code>comic</code> · Comic book panels with caption boxes, halftone dots and speech bubbles</summary>

![Title, chapter and diagram slides in comic (dark above, light below).](docs/readme/skins/comic.png)

</details>
<details>
<summary><code>deco</code> · Art Deco double frames, fan motifs and a rising sun on the title slide</summary>

![Title, chapter and diagram slides in deco (dark above, light below).](docs/readme/skins/deco.png)

</details>
<details>
<summary><code>glass</code> · Translucent cards over fields of colour and sheets of frosted glass on chapter slides</summary>

![Title, chapter and diagram slides in glass (dark above, light below).](docs/readme/skins/glass.png)

</details>
<details>
<summary><code>paper</code> · Warm paper tones, serif titles and fine rules</summary>

![Title, chapter and diagram slides in paper (dark above, light below).](docs/readme/skins/paper.png)

</details>
<details>
<summary><code>riso</code> · Grainy risograph prints in blue and fluorescent pink</summary>

![Title, chapter and diagram slides in riso (dark above, light below).](docs/readme/skins/riso.png)

</details>
<details>
<summary><code>scholar</code> · Formulas and theorems styled after LaTeX Beamer</summary>

![Title, chapter and diagram slides in scholar (dark above, light below).](docs/readme/skins/scholar.png)

</details>
<details>
<summary><code>sketch</code> · Handwriting and marker strokes in ink on paper or chalk on a board</summary>

![Title, chapter and diagram slides in sketch (dark above, light below).](docs/readme/skins/sketch.png)

</details>
<details>
<summary><code>soft</code> · Recessed areas, raised panels and a single blue accent</summary>

![Title, chapter and diagram slides in soft (dark above, light below).](docs/readme/skins/soft.png)

</details>
<details>
<summary><code>terminal</code> · Monospaced text on a green phosphor display or green-bar printer paper</summary>

![Title, chapter and diagram slides in terminal (dark above, light below).](docs/readme/skins/terminal.png)

</details>

To create your own skin, copy [engine/skins/fjord.css](engine/skins/fjord.css) to
`skin/mine.css` in your talk folder and set `<deck skin="skin/mine.css">`. The comments in
`fjord.css` explain the settings. The [skin reference](engine/REFERENCE.md#skins) lists
the CSS variables and the contrast targets used in the tests.

Keep private skins, licensed icon sets and custom texture patterns in
[`engine/extras/`](engine/REFERENCE.md#extras-a-house-look-that-stays-private).
Git ignores this folder, and the engine can load these assets by name.

## Talks and the framework

You can keep a talk anywhere, with or without a Git repository of its own.
`new_deck.py` copies the engine into the talk folder. Once you've created a deck, you
can move the folder to another machine without taking this repository with it.

To update a deck, read [CHANGELOG.md](CHANGELOG.md) first. For example, version 0.61.0
replaced the theme switch with separate dark and light skins and changed `<slide texture>`
to `<slide type>`. If your deck uses either feature, you may need to edit the HTML.

From this repository, run `python update_deck.py path/to/my-talk`. The script saves the
old engine in `engine.bak/` and replaces `engine/`. It leaves your slides, assets and demos
untouched.

## Writing decks with an AI assistant

Every deck includes `AGENTS.md` and `CLAUDE.md`. Both direct assistants such as Copilot
and Claude Code to the reference for that deck. To install the Claude Code skill, copy
[skill/SKILL.md](skill/SKILL.md) into `~/.claude/skills/alexplain/`.

Ask the assistant to run `python export.py --pptx`, check the warnings and inspect the
images in `export/png/`. Those images show each slide on its own. To judge the timing
and movement of a transition, watch it in the browser.

## Limits

- **Browser support.** The tests and the exporter use Chrome or Edge. Firefox and Safari
  may display a deck correctly, but the test suite doesn't cover them.
- **Opening a deck from disk.** Chrome and Edge block the JavaScript modules when you
  open `index.html` via `file://`. Run `python serve.py` in the deck folder. The server
  listens only on your machine and works without an internet connection.

  To present without a server, run `python standalone.py` and double-click the resulting
  HTML file. This version has a fixed skin and no slide overview.
- **Export size.** The exporter runs Chrome or Edge in headless mode. Fine background
  patterns can make the exported files much larger. In one test with a 162-slide version
  of the tour, the PDFs for `riso` and `sketch` were between 200 and 500 MB. The export
  failed with `aurora`. File size also depends on the number and content of the slides.

  To use the default skin for the export alone, run `python export.py --skin slate`.
  This is the skin used during development of the exporter. Only chapter slides have
  patterned backgrounds in `slate`.
- **Screen size.** Slides are designed for 1080p or larger displays. The browser scales
  the entire 1920 × 1080 slide to fit the window. Small chart labels can be hard to read
  in a smaller window. If the aspect ratio differs from 16:9, the slide is centred with
  margins above and below or on either side.
- **Compatibility before 1.0.** Tags and attributes may change between releases. Check
  the [changelog](CHANGELOG.md) before [updating a deck](#talks-and-the-framework).

## Tests

`node tests/_selftest.mjs` checks layout calculations, morph geometry and colour contrast
without a browser. It also checks that the list of skins matches the files on disk.

`node tests/browser_check.mjs` starts a local server and runs Chrome or Edge in headless
mode. It opens the example decks and test fixtures, checks navigation, morphs, charts,
print layout and the slide overview, and reports console errors. Add `--full` to run
every section.

The Python scripts in [tests/](tests/) cover PowerPoint and web page imports, edits saved
from the slide overview and standalone HTML exports. To record the animation in this
README, run `node tests/readme_gifs.mjs` with FFmpeg installed.

## Licence

The code is under the [MIT licence](LICENSE), copyright Alexander Alber. Each deck includes
a copy in [engine/LICENSE](engine/LICENSE).

The following components have their own licensing terms.

- **Fonts.** Inter, CMU Serif (Computer Modern Unicode), the KaTeX fonts and Architects
  Daughter (used by `sketch`) are all licensed under the SIL Open Font License 1.1.
  The bundled subset of CMU Serif is called AX Modern Serif to comply with the licence
  requirements for modified fonts. See [engine/fonts/FONTS.txt](engine/fonts/FONTS.txt).
- **[KaTeX](https://katex.org/)** is the only third-party code bundled with alexplain.
  The unmodified copy in `engine/vendor/katex/` is [MIT licensed](engine/vendor/katex/LICENSE).
  [SOURCE.txt](engine/vendor/katex/SOURCE.txt) records its origin and checksums. Only
  decks that contain a formula load KaTeX.
- **Colormaps.** [engine/COLORMAPS.txt](engine/COLORMAPS.txt) lists the terms for each
  colormap sampled from matplotlib.
- **PowerPoint shapes.** The importer uses shape geometry from the ECMA-376 standard.
  See [engine/PPTX_PRESETS.txt](engine/PPTX_PRESETS.txt).
