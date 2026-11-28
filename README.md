# alexplain

alexplain is a presentation framework for the browser, made for technical talks. A talk (a
*deck*) is one HTML file with a few custom tags such as `<slide>`, `<bars>` or `<tex>`; the
browser renders it. There is no build step and nothing to install beyond Python and Chrome or
Edge. It is not a PowerPoint clone and not a Markdown slide tool: there is no WYSIWYG editor,
and the look is deliberately strict.

- **Slides are HTML.** Any element can sit at a fixed spot on the 1920 × 1080 slide or glide
  to a new one. Everything that HTML, SVG and a browser can show fits on a slide.
- **Morph instead of bullet builds.** An element with the same `morph` name on two
  neighbouring slides glides from one to the other. This also works between charts: a pie
  unrolls into bars, scatter points fly into pie wedges.
- **Charts, diagrams and formulas built in.** Scatter plots, bars, pies, curves, Sankey,
  Venn, box-and-arrow diagrams and more, drawn from CSV, plus TeX formulas. Nothing is
  loaded from the internet, so a talk runs offline.
- **Live demos on the slide.** Any HTML page runs inside a slide, keyboard included, and a
  web page can be copied into the talk to run offline.
- **One look, many skins.** Every colour is a variable; a *skin* (one CSS file) restyles
  the whole deck, in a dark and a light mode.
- **Checkable without opening it.** `python export.py --pptx` writes every slide as a
  picture and lists unknown tags and misspelt attributes with their slide number, so a
  person or an AI assistant can check a deck before opening it.
- **MIT licensed**, plain files, Python standard library and vanilla JavaScript.

![Four slides of the example deck side by side: a section title, a scatter plot coloured by a value, stacked bars, and a slide with a typeset formula](docs/readme/hero.png)

**Status:** work in progress, version 0.x (current version in
[engine/VERSION](engine/VERSION), history in [CHANGELOG.md](CHANGELOG.md)). Versions may break
older decks; a finished talk is protected from that because it keeps its own copy of the
engine ([below](#talks-and-the-framework)).

## A slide in source

Two slides: a donut chart of one survey row, then stacked bars for all rows. Paste this
between `<deck>` and `</deck>` in a new deck's `index.html`:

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

The `<data>` block holds the numbers once; each slide shows them its own way. Because the
donut and the bars share `morph="unroll"` and the same data, stepping to the second slide
unrolls the ring into the row `Nature` and lets the other rows grow in (the animation is
[further down](#whats-in-the-box)). The second slide looks like this in the
[tour](examples/tour/), the example deck in this repository, which uses the `riso-dark` skin; a new
deck starts in the default skin `slate`:

![The second slide: stacked horizontal bars, one per topic, from very important to unimportant, with a legend on top](docs/readme/unroll-bars.png)

There are no fragments (points appearing one by one on the same slide). Each step is its
own slide, and morph makes consecutive slides look like one slide changing.

## Is it for you?

It fits if you give talks with data, formulas, diagrams or live software, are comfortable
editing an HTML file (or letting an AI assistant edit it), and want the talk to run offline
from a folder. It also fits if you like a fixed house style: one typeface, one text size,
one statement per slide. The style rules are part of the [reference](engine/REFERENCE.md#style-this-is-intentional-not-negotiable),
and the engine is built around them.

Things you might expect and will not find:

- **No presenter view.** There are no speaker notes and no second window with a clock and
  the next slide. The talk runs in one window; notes belong on paper or another device.
- **No Markdown and no slide editor.** Slides are written as HTML. The slide overview
  ([below](#whats-in-the-box)) reorders slides and edits their source, but it is not a
  drag-and-draw editor.
- **No running text.** There are no layouts for paragraphs of prose; a slide holds at most a
  sentence or a short list.
- **No editable PowerPoint export.** The PowerPoint file it writes holds one picture per slide,
  for machines where only PowerPoint runs. The PDF keeps text and charts as vectors.
- **No automatic layout for graphs.** Boxes and arrows of a diagram are placed on a grid by
  you, not arranged by an algorithm.
- **No touch or swipe.** Paging works with the keyboard and with a presenter clicker; on a
  tablet a talk shows, but does not page.
- **No web fonts, CDNs or npm packages.** The deck uses Inter and Computer Modern, which ship
  with it, or a font file you put in the talk folder.

## Quick start

You need Python 3 (standard library only, no packages) and Chrome or Edge.

Look at the tour first, a deck of about 160 slides that shows every feature:

```
python examples/tour/serve.py
```

The script starts a small local server and opens the tour in the browser. Page with the arrow
keys, press H for all keys.

Create a deck of your own:

```
python new_deck.py path/to/my-talk
```

Without an argument (for example from the Run button of an editor) a dialog asks for the
folder. The folder must be new or empty. You get:

```
my-talk/
  index.html       the slides, the file you edit
  assets/          pictures and data
  demos/           live demos, one HTML page each
  engine/          a copy of the framework, with REFERENCE.md; do not edit
  serve.py         starts the server and opens the browser
  export.py        PDF and PowerPoint into export/
  pptx_import.py   an existing PowerPoint file as a rough draft
  demo_import.py   a web page copied into demos/ as a live demo
  AGENTS.md, CLAUDE.md   instructions for AI assistants
  .gitignore       keeps export/ and backups out of git
```

Then, in the deck folder:

```
python serve.py           present: F for full screen, Shift+T next skin, E slide overview
python export.py          export/my-talk.pdf and export/my-talk.pptx
python export.py --pptx   every slide as a picture in export/png/, plus a list of mistakes
python standalone.py      export/my-talk.html, one file that runs from a double click, for handing in
```

Edit `index.html`, press F5 in the browser, and it shows the change on the same slide. All tags
and attributes are in [engine/REFERENCE.md](engine/REFERENCE.md), a copy of which sits in
every deck and matches that deck's engine exactly. Start with its
[skeleton](engine/REFERENCE.md#skeleton) and the slide
[attributes and layouts](engine/REFERENCE.md#slide-attributes-and-layouts).

## What's in the box

Every item links to its section of the reference. The tour has slides for each.

- **Slides and motion:** one large canvas the camera travels across, or slides that crossfade
  or cut ([transitions and morph](engine/REFERENCE.md#transitions-and-morph)). Free placement
  with `at` ([placement](engine/REFERENCE.md#free-placement-at)). One SVG shape turning into
  another ([path morph](engine/REFERENCE.md#path-morph-one-shape-becomes-another)). Parallax
  layers behind all slides ([`<backdrop>`](engine/REFERENCE.md#parallax-backdrop)).
- **Charts:** [scatter plots and beeswarms](engine/REFERENCE.md#scatter-plots-data-and-scatter),
  [bars, pies and sunbursts](engine/REFERENCE.md#bars-and-pies-bars-and-pie),
  [curves, bands, densities, streamgraphs](engine/REFERENCE.md#curves-lines),
  [confusion matrix and Sankey](engine/REFERENCE.md#confusion-matrix-and-sankey-matrix-and-sankey),
  [Venn and UpSet](engine/REFERENCE.md#sets-venn-and-upset),
  [radar and histogram](engine/REFERENCE.md#radar-and-histogram-radar-and-histogram),
  [dendrograms](engine/REFERENCE.md#dendrogram-dendrogram). Data from CSV or JSON files, or
  typed into the deck. Charts morph point by point, and some pairs of kinds morph into each other.
- **Diagrams and tables:** boxes and arrows on a grid, curved arrows and loops for small state
  machines ([`<diagram>`](engine/REFERENCE.md#diagrams-diagram-box-arrow)); sortable tables
  with a live filter ([`<datatable>`](engine/REFERENCE.md#tables-table-and-datatable)); a table
  join shown step by step ([`<join>`](engine/REFERENCE.md#joining-tables-join)).
- **Formulas:** TeX in `<tex>`, typeset by a bundled copy of KaTeX; formulas take the deck's
  colours, morph, and stay text in the PDF ([formulas](engine/REFERENCE.md#formulas-tex)); definition,
  theorem and proof blocks as in beamer ([blocks](engine/REFERENCE.md#blocks-definition-theorem-proof)).
- **Written by hand:** text, icons and lines of both drawn stroke by stroke on arrival, as in
  manim ([`write`](engine/REFERENCE.md#written-text-write)); icons in the text colour from an
  icon set you install yourself ([`<icon>`](engine/REFERENCE.md#icons-icon); none is bundled).
- **Live demos:** any HTML page in a slide, with clear rules for when keys go to the demo and
  when to the talk ([`<demo>`](engine/REFERENCE.md#live-demos-demo)). `python demo_import.py
  <address>` copies a web page with everything it loads into the deck, so it runs offline
  ([import](engine/REFERENCE.md#importing-a-web-page-as-a-demo)).
- **Pictures and look:** a skin per talk, dark or light
  ([colours and themes](engine/REFERENCE.md#colours-and-themes)); photos matched to the
  palette (`<img grade>`) and a background that takes up a photo's colours (`<img ambient>`);
  text over photos on panels that hold their contrast over any picture ([panels](engine/REFERENCE.md#panels-over-pictures-smoke-milk-glass));
  title, chapter and quote slides that each skin designs, with *texture*, a static pattern
  behind chapter slides ([slide types](engine/REFERENCE.md#slide-types-slide-type)); your own font from the talk folder
  ([custom font](engine/REFERENCE.md#custom-font-eg-a-corporate-typeface)).
- **Sound:** a sound on arriving at a slide, a player with play, pause and volume
  ([sound](engine/REFERENCE.md#sound-slide-sound-and-player)).
- **Slide overview:** press E during the talk for all slides as a grid. Drag slides to reorder
  them, move spare ones to a backup section that is kept in the file but not shown, change
  slide and deck settings, edit a slide's source with live preview, insert slides from eleven
  templates, undo. Changes are written back to `index.html` by `serve.py`
  ([`?edit`](engine/REFERENCE.md#slide-overview-and-reordering-edit)).
- **Export and import:** PDF with vector text and charts, and a PowerPoint file of pictures
  ([export](engine/REFERENCE.md#export-pdf-and-pptx)); an existing PowerPoint file as a rough
  draft to rework ([import](engine/REFERENCE.md#importing-powerpoint)).
- **Effect modules:** extra tags loaded per deck, for example `fx="halloween"` with spider webs
  and a radar chart that morphs into a web, shown in [examples/halloween](examples/halloween/)
  ([effect modules](engine/REFERENCE.md#effects-modules-deck-fx)).

Morphs between chart kinds, from the tour:

![A scatter plot of hikes takes on a colour scale for duration, regroups its points into one column per region, and turns into violins, each step a morph](docs/readme/morph.gif)

A formula slide, and the slide overview of the tour:

![A slide with a matrix equation, one entry in the accent colour, and a small diagram whose box and arrow labels are formulas](docs/readme/formulas.png)

![The slide overview: the tour's slides as a grid of small cells with numbers and ids, a panel with deck and slide settings on the right](docs/readme/edit.png)

## Skins

A skin is the finished look of a talk, dark or light: colours, data colours, the design of
title, chapter and quote slides with the texture on chapter slides, sometimes fonts and
frames. `slate` (the default), `aurora` and `fjord` are dark; every other skin comes in two
names, such as `paper-dark` and `paper-light`. Pick one with `<deck skin="paper-light">`, try
others with `?skin=paper-light` in the address, or press Shift+T during the talk to go
through them.

![The same diagram slide, boxes joined by labelled arrows, in every shipped skin, one tile per skin](docs/readme/skins.png)

Each skin up close (title, chapter and a content slide):

<details>
<summary><code>slate</code>: the default, dark only: white on slate grey, a turquoise accent</summary>

![The title, a chapter and a diagram slide of the tour in slate, one row per side (dark, light)](docs/readme/skins/slate.png)

</details>
<details>
<summary><code>aurora</code>: dark only: night blue with soft fields of light, a lake under polar light on chapter slides</summary>

![The title, a chapter and a diagram slide of the tour in aurora, one row per side (dark, light)](docs/readme/skins/aurora.png)

</details>
<details>
<summary><code>fjord</code>: dark only: cool blue-grey, an icy accent, ripples on chapter slides; the commented reference skin</summary>

![The title, a chapter and a diagram slide of the tour in fjord, one row per side (dark, light)](docs/readme/skins/fjord.png)

</details>
<details>
<summary><code>blueprint</code>: technical drawing on a 24 px grid, white on blue or blue on drafting paper</summary>

![The title, a chapter and a diagram slide of the tour in blueprint, one row per side (dark, light)](docs/readme/skins/blueprint.png)

</details>
<details>
<summary><code>brutal</code>: neo-brutalism: lime, magenta, thick borders, hard shadows</summary>

![The title, a chapter and a diagram slide of the tour in brutal, one row per side (dark, light)](docs/readme/skins/brutal.png)

</details>
<details>
<summary><code>comic</code>: comic page: caption boxes, halftone dots, speech bubbles</summary>

![The title, a chapter and a diagram slide of the tour in comic, one row per side (dark, light)](docs/readme/skins/comic.png)

</details>
<details>
<summary><code>deco</code>: Art Deco: double frames, fans, a rising sun on the title slide</summary>

![The title, a chapter and a diagram slide of the tour in deco, one row per side (dark, light)](docs/readme/skins/deco.png)

</details>
<details>
<summary><code>glass</code>: frosted glass: colour fields, translucent cards, sheets of glass on chapter slides</summary>

![The title, a chapter and a diagram slide of the tour in glass, one row per side (dark, light)](docs/readme/skins/glass.png)

</details>
<details>
<summary><code>paper</code>: editorial: warm paper, serif titles, fine rules</summary>

![The title, a chapter and a diagram slide of the tour in paper, one row per side (dark, light)](docs/readme/skins/paper.png)

</details>
<details>
<summary><code>riso</code>: risograph print: blue ink and fluorescent pink, grain</summary>

![The title, a chapter and a diagram slide of the tour in riso, one row per side (dark, light)](docs/readme/skins/riso.png)

</details>
<details>
<summary><code>scholar</code>: formulas and theorems for an audience used to LaTeX beamer</summary>

![The title, a chapter and a diagram slide of the tour in scholar, one row per side (dark, light)](docs/readme/skins/scholar.png)

</details>
<details>
<summary><code>sketch</code>: hand-drawn: handwriting, marker swipes, ink on paper or chalk on a board</summary>

![The title, a chapter and a diagram slide of the tour in sketch, one row per side (dark, light)](docs/readme/skins/sketch.png)

</details>
<details>
<summary><code>soft</code>: soft relief: recessed fields, raised panels, one blue accent</summary>

![The title, a chapter and a diagram slide of the tour in soft, one row per side (dark, light)](docs/readme/skins/soft.png)

</details>
<details>
<summary><code>terminal</code>: a terminal: monospace, green phosphor or a printout on green-bar paper</summary>

![The title, a chapter and a diagram slide of the tour in terminal, one row per side (dark, light)](docs/readme/skins/terminal.png)

</details>

A skin of your own is a CSS file in the talk folder (`<deck skin="skin/mine.css">`); start from
a copy of [engine/skins/fjord.css](engine/skins/fjord.css), which is commented as the reference.
A house look that should not be published (a corporate skin, a licensed icon set, a texture
pattern of your own) goes into the git-ignored folder `engine/extras/`, where the engine finds
it by name ([extras](engine/REFERENCE.md#extras-a-house-look-that-stays-private)).
The [Skins section](engine/REFERENCE.md#skins) has the full list of variables and the contrast
targets each skin is checked against.

## Talks and the framework

This repository is the framework. A talk lives in its own folder, anywhere, in its own repo or
in none. `new_deck.py` copies the engine into it, and from then on the talk depends on nothing
here: it keeps running with the engine it was made with, even after this repository changes in
ways that would break it.

To move a talk to a newer engine, run `python update_deck.py path/to/my-talk`. It swaps
`engine/`, keeps the old one in `engine.bak/` and leaves slides, assets and demos alone. Read
[CHANGELOG.md](CHANGELOG.md) first: version 0.61.0, for example, replaced the theme switch by
dark and light skins and `<slide texture>` by `<slide type>`, so older decks need small edits
after the update.

## Writing decks with an AI assistant

The format is meant to be written with an assistant as much as by hand. Every deck carries
`AGENTS.md` (read by Copilot and other assistants) and `CLAUDE.md`, both pointing at the
reference. For Claude Code there is a skill: copy [skill/SKILL.md](skill/SKILL.md) to
`~/.claude/skills/alexplain/`. The assistant then checks its work with
`python export.py --pptx` and looks at the pictures in `export/png/`; whether a morph feels
right can only be judged in the browser.

By hand the format is verbose on purpose: every build step is its own slide, and there is no
shorthand syntax.

## Limits

- **Chrome and Edge only.** These are the browsers the tests run in, and the export drives one
  of them. Firefox and Safari may show a deck correctly, but nobody checks.
- **A deck does not open from the disk.** Double-clicking `index.html` shows nothing, because
  browsers refuse to load JavaScript modules from `file://` addresses. Start the deck with
  `python serve.py` in its folder; it serves the folder on your own machine only and opens the
  browser at the right address. No internet connection is needed.
- **Exporting the textured skins is a problem.** The export turns the deck into a PDF and a
  PowerPoint file by printing it in an invisible Chrome or Edge. The skins whose backgrounds
  are covered in fine pattern grow the files a lot: exporting the tour (162 slides) gave a PDF
  of 200 to 500 MB in `riso` and `sketch`, and failed in `aurora`. A shorter deck gives a
  proportionally smaller file. To export such a deck in the default look instead, run
  `python export.py --skin slate` in the deck folder. `slate` has no patterned backgrounds
  apart from section slides and is the look the export was developed with.
- **Made for 1080p and larger.** A slide is 1920 × 1080 pixels, scaled to the screen, so on a
  smaller screen or window everything shrinks with it, fine chart labels included. A
  screen that is not 16:9 shows the slide in the middle with background around it.
- **Breaking changes before 1.0.** Tags and attributes still change between versions. A talk
  you are not updating is unaffected; one you update may need edits, listed in the changelog.

## Tests

`node tests/_selftest.mjs` checks the logic that needs no browser (layouts, morph geometry,
skin lists against files, contrast of every skin). `node tests/browser_check.mjs` starts its
own server and a headless Chrome or Edge and walks the example decks and test fixtures:
navigation, morphs, charts, print, the slide overview, console errors; `--full` runs every
section. Three Python scripts in [tests/](tests/) cover the PowerPoint import, the web page
import and the slide overview's file edits. The animations in this README are recorded with
`node tests/readme_gifs.mjs` (needs ffmpeg).

## Licence

The code is under the [MIT licence](LICENSE), copyright Alexander Alber. A copy sits in
[engine/LICENSE](engine/LICENSE), so it travels with every talk.

Bundled with the engine, under their own licences:

- Fonts: Inter, CMU Serif (Computer Modern Unicode, subset and renamed "AX Modern Serif" as the
  licence asks of a modified font), the KaTeX fonts and Architects Daughter for the `sketch` skin, all under the SIL
  Open Font License 1.1 ([engine/fonts/FONTS.txt](engine/fonts/FONTS.txt)).
- [KaTeX](https://katex.org/), the one piece of third-party code: an unchanged copy in
  `engine/vendor/katex/` under the MIT licence ([LICENSE](engine/vendor/katex/LICENSE),
  origin and checksums in [SOURCE.txt](engine/vendor/katex/SOURCE.txt)). It is loaded only by
  decks that contain a formula.
- Colormaps sampled from matplotlib, with the terms of each map's authors
  ([engine/COLORMAPS.txt](engine/COLORMAPS.txt)), and the PowerPoint shape geometry from the
  ECMA-376 standard used by the import ([engine/PPTX_PRESETS.txt](engine/PPTX_PRESETS.txt)).
