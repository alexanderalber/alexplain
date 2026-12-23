# alexplain: reference for writing talks

This file is the only documentation for authors, whether human, Claude or Copilot. It travels
with every copy of the engine and describes exactly the engine in `engine/VERSION`.
What is not in here does not exist. Do not invent tags or attributes.

## Quickstart

```
python new_deck.py C:\path\to\talk   in the framework repo: new talk folder (Run button: a dialog asks)
python serve.py                      in the talk folder: starts the server and opens the browser
```

1. For a new talk, sketch the [storyboard](#storyboard). Read Style and choose
   [visual recipes](#visual-recipes) or [content library](#content-library) entries by
   what the audience needs to understand.
2. Replace the example slides and data in `index.html`. Use Contents to look up just the
   tags you need. F5 reloads the current slide.
3. Run `python export.py --pptx --json --transitions`. Read all messages. Review
   `export/overview.png` in order, then check individual slides and transitions.
4. Do a separate [factual review](#factual-review) before handing over the deck.

In the deck folder, `python export.py --guide` lists headings. Add a heading or a
unique fragment like `--guide Storyboard` to read one section without a browser.
Ambiguous fragments list matches. Subheadings can be read separately.

## Storyboard

Start with one sentence in your working notes. “After this talk, [audience] can [explain
or decide what?]”. For each step jot down **question → answer → what the audience sees**.
The answer should raise the next question. Try reading just the answers aloud. If they
sound like a list of topics, connect them or cut a detour before writing HTML.

For example, a library team needs to decide what to try at the returns desk.

| Question | Answer | Show |
|---|---|---|
| Where do the 20 minutes go? | Sorting takes 12. | Three bars in process order |
| What could we change? | Try separating reserved books at check-in. | Current route, then a branch to pickup |
| How will we know? | Time comparable batches from check-in to destination. | A short closing proposal |

Use supplied evidence. Mark hypotheses and missing measurements. Never invent a result,
image, quote or source to fill a layout. For a local edit, check just the question coming
in and the handoff to the next slide.

**Review the grid.** Can you point to the evidence for the main claim? Where several
slides look alike, ask what changes between them. Keep a stable scene for a developing
idea. If only the words change, try showing the relationship once. A question, a pause
or a decision can stand alone as text. Check the last slide answers the opening question.

## Factual review

Start a second pass from the evidence. Cover the caption, read the data or run the
generator, write down what it actually shows, then compare with the slide.

- Keep generators in `tools/` inside the deck. Record inputs, units, seeds, dependencies
  and commands in `README.md`. Rebuild from the deck folder and check the exported result.
- List all changed inputs, including derived values, initial conditions and controller
  targets. Claim a single cause only if the others stayed fixed. Name any information
  supplied to the model that a real participant would lack.
- Check numbers, scales, units and time windows across slides and demos. Test a second
  measure that could expose a misleading result. Label assumptions and cite sources.
- Play transitions, revisit demos, try controls and check keyboard focus. Time the talk.
  Compare live and printed frames. Fix issues and rerun checks. Report anything unverified.

## Contents

- [Storyboard](#storyboard) · [Visual recipes](#visual-recipes) · [Content library](#content-library)

- **Start:** [What alexplain does not do](#what-alexplain-does-not-do) · [Not yet available (do not use)](#not-yet-available-do-not-use)
- **Basics:** [Style: this is intentional, not negotiable](#style-this-is-intentional-not-negotiable) · [Layout of a talk folder](#layout-of-a-talk-folder) · [Skeleton](#skeleton) · [`<deck>`: attributes](#deck-attributes) · [`<slide>`: attributes and layouts](#slide-attributes-and-layouts) · [Text](#text) · [Custom font (e.g. a corporate typeface)](#custom-font-eg-a-corporate-typeface) · [Written text: `write`](#written-text-write) · [Icons: `<icon>`](#icons-icon) · [Formulas: `<tex>`](#formulas-tex) · [Blocks: definition, theorem, proof](#blocks-definition-theorem-proof) · [Free placement: `at`](#free-placement-at) · [Layout recipes](#layout-recipes) · [Transitions and morph](#transitions-and-morph) · [Path morph: one shape becomes another](#path-morph-one-shape-becomes-another)
- **Live demos:** [Live demos: `<demo>`](#live-demos-demo) · [Importing a web page as a demo](#importing-a-web-page-as-a-demo)
- **Charts:** [Scatter plots: `<data>` and `<scatter>`](#scatter-plots-data-and-scatter) · [Bars and pies: `<bars>` and `<pie>`](#bars-and-pies-bars-and-pie) · [Curves: `<lines>`](#curves-lines) · [Diagrams: `<diagram>`, `<box>`, `<arrow>`](#diagrams-diagram-box-arrow) · [Tables: `<table>` and `<datatable>`](#tables-table-and-datatable) · [Joining tables: `<join>`](#joining-tables-join) · [Confusion matrix and Sankey: `<matrix>` and `<sankey>`](#confusion-matrix-and-sankey-matrix-and-sankey) · [Sets: `<venn>` and `<upset>`](#sets-venn-and-upset) · [Radar and histogram: `<radar>` and `<histogram>`](#radar-and-histogram-radar-and-histogram) · [Dendrogram: `<dendrogram>`](#dendrogram-dendrogram)
- **Look:** [Colours and themes](#colours-and-themes) · [Skins](#skins) · [Extras: a house look that stays private](#extras-a-house-look-that-stays-private) · [Panels over pictures: smoke, milk, glass](#panels-over-pictures-smoke-milk-glass) · [Parallax: `<backdrop>`](#parallax-backdrop)
- **Sound:** [Sound: `<slide sound>` and `<player>`](#sound-slide-sound-and-player)
- **Output and presenting:** [Export: PDF and PPTX](#export-pdf-and-pptx) · [Slide overview and reordering: `?edit`](#slide-overview-and-reordering-edit) · [Importing PowerPoint](#importing-powerpoint) · [Keys during the talk](#keys-during-the-talk) · [For scripts and demos: `window.alexplain`](#for-scripts-and-demos-windowalexplain)
- **Effects modules:** [Effects modules: `<deck fx>`](#effects-modules-deck-fx) · [`fx="halloween"`: spiders and ghosts](#fxhalloween-spiders-and-ghosts)

## What alexplain does not do

- **No fragments** (points appearing one by one on the same slide). Instead, one slide per step:
  elements with the same `morph` name stay or glide, and with morph pairs the camera stays put
  (see Transitions and morph).
- **No speaker notes, no presenter view.** The talk runs in one window; notes belong on paper or
  a second device, `?dev` shows slide number and id.
- **No Markdown.** Slides are HTML with the tags in this file, so that every element can carry
  `at` and `morph`.
- **No touch or swipe.** Paging works with the keyboard and a presenter clicker (it sends keys);
  on a tablet the talk shows, but does not page.
- **Only Chrome and Edge are checked.** Other browsers may work but are not tested; the export
  needs Chrome or Edge anyway.

## Not yet available (do not use)

Nothing at the moment. An editable PPTX export is not planned; the export writes images (see
Export).

## Style: this is intentional, not negotiable

- **One statement per slide.** Three slides are better than one full one. Many slides are normal.
- **No running text.** At most one sentence, or a short list of up to three points.
- **One font, one size.** No custom `font-size` on HTML text. Exception: `<small>` for
  source citations. In inline SVG, on the other hand, `font-size` is necessary and allowed: it
  counts in viewBox units and scales with the graphic. Rule of thumb: the slide font is about
  1/35 of the viewBox height (so `font-size="31"` for `viewBox="0 0 1920 1080"`).
- **As little colour as possible.** Colours only through the variables below, never as a hex
  value in the slide. Use the accent colour (`.accent`) sparingly, for at most one thing per
  slide.
- **Headings are optional.** Often a picture or a chart alone is enough.
- Own illustrations as **inline SVG** with `stroke="var(--ax-line)"`, `fill="none"` or
  `var(--ax-accent)`. Then they follow the skin. External SVG files loaded via `<img>` keep
  their fixed colours: that is right for photos and graphics that must not change.

## Layout of a talk folder

```
index.html     the slides (the only thing you normally edit)
assets/        images, data (CSV/JSON), SVG graphics
demos/         live demos as separate HTML pages; imported web pages in demos/NAME/
tools/         optional generators for data and figures, documented in README.md
engine/        copy of the engine, do not edit
serve.py       start the server: python serve.py (opens the browser)
export.py      PDF and PPTX into export/ (see Export)
standalone.py  the talk as one HTML file for a double click (see Single file)
pptx_import.py PowerPoint slides as a rough draft (see Importing PowerPoint)
demo_import.py a web page as a live demo (see Importing a web page as a demo)
```

The talk needs a local server (ES modules, demos). Double-clicking `index.html` is not
enough (`standalone.py` makes one file that is, see Single file). A reload (F5) always shows the current state and stays on the same slide (the address
contains `#number` or `#id`). The server sends `Cache-Control: no-store` for that.

## Skeleton

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Title</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="engine/alexplain.css">
  <script type="module" src="engine/alexplain.js"></script>
</head>
<body>
<deck>
  <slide> ... </slide>
  <slide> ... </slide>
</deck>
</body>
</html>
```

Tags of alexplain: `<deck>`, `<slide>`, `<backdrop>`, `<data>`, `<demo>`, `<tex>`, the charts `<scatter>`,
`<bars>`, `<pie>`, `<lines>`, `<diagram>` with `<box>` and `<arrow>`, `<datatable>`, `<join>`,
`<matrix>`, `<sankey>`, `<venn>`, `<upset>`, `<radar>`, `<histogram>` and `<dendrogram>`, and
`<player>`. `<deck fx="halloween">` adds `<spiderweb>`, `<graveyard>` and `<deadtree>` (see Effects
modules).
They always need a closing tag, including `<demo ...></demo>`. Everything else is plain HTML,
`<table>` included.

`lang` on `<html>` sets the number format of all charts and tables (`lang="de"`: decimal comma,
1.234,5); without `lang` it is English (1,234.5).

## `<deck>`: attributes

| Attribute | Effect | Default |
|---|---|---|
| `skin="paper-light"` | the look of the talk, dark or light: a shipped skin, a skin of the extras, or a path to a `.css` file of the talk's own (see Skins) | `slate` |
| `skins="slate comic-dark deco-light"` | order Shift+T cycles through: shipped skins or paths, as for `skin`; the `skin` of the deck is always part of it (first, if not listed) | every shipped skin |
| `font="serif"` | whole talk in Computer Modern instead of Inter | Inter |
| `sans="Name"` | a font installed on the machine instead of Inter; if missing, Inter is used | Inter |
| `sans-src="assets/fonts/x.woff2, …"` | font files from the talk folder instead of Inter, no installation needed (see Custom font) | none |
| `footer="left \| right"` | footer; `\|` separates the left and right end. `{n}` = slide number, `{total}` = count (without backup slides). For development use `?dev` instead (see For scripts and demos) | none |
| `progress` | thin progress bar along the bottom edge | off |
| `speed="1200"` | duration of a slide change in ms (travel and crossfade; the morph between two steps of `<join>`, between `<matrix>` and `<sankey>`, between `<venn>` and `<upset>` and the Halloween morphs take three times as long) | 1200 |
| `gap="0"` | distance between slides on the canvas, in px (plus the bleed on both sides on a screen that is not 16:9; a skin with a drawing grid may round the slide spacing up to whole grid steps) | 0 |
| `parallax="0.15 1.3"` | speed of the `bg` and `fg` bands relative to the slides (see Parallax) | `0.15 1.3` |
| `texture-params="cell 600, angle 0.45"` | custom texture scene for this talk, also `kind`, the pattern (see Texture) | none |
| `fx="name"` | loads an effects module from `engine/fx/` (see Effects modules) | none |
| `cobwebs` | only with `fx="halloween"`: cobwebs in the screen corners (see Effects modules) | none |
| `ghost-key="g"`, `lightning-key="l"`, `lightning-sound="…"` | only with `fx="halloween"`: secret keys for ghosts and lightning, plus thunder (see Effects modules) | none |

## `<slide>`: attributes and layouts

Every slide is 1920 × 1080 pixels and is scaled to the screen. All measurements in slides are
meant in these pixels. If the screen is not 16:9 (a 16:10 projector, a browser window with
toolbars), the content stays in the 16:9 area and the margins show the background colour.
Images with `layout="full"` and the progress bar extend to the screen edge.

| Attribute | Effect |
|---|---|
| `id="intro"` | name of the slide; appears in the address (`#intro`), more stable than numbers |
| `type="chapter"` | what the slide is for: `title` (opening or closing title), `chapter` (section divider, with the skin's texture) or `quote` (a quotation in large type); the skin designs each, all three hide footer and progress bar (see Slide types) |
| `bare` | hide footer and progress bar on this slide (a closing slide, a full picture) |
| `hidden` | backup slide: kept in the file, left out of the talk, print and export; shown dimmed in `?edit` (see Slide overview) |
| `layout="full"` | the first `<img>`/`<video>` fills the whole slide (bleed); an `<h1>` sits on top |
| `layout="split"` | two columns side by side, one child element each (any: text, `<img>`, `<diagram>`, a chart, a `<demo>`); an `<h1>` sits above, a `<small>` after the two columns sits below both (see Layout recipes) |
| `transition="stay"` | transition from the previous slide to this one: `travel`, `stay` or `cut` (see Transitions) |
| `texture="assets/ground.jpg"` | a picture behind the slide, full bleed, standing still (`texture="none"`: no picture). The skin's texture comes with `type="chapter"` (see Texture) |
| `sound="assets/sound.mp3"` | plays the file when you arrive on the slide with a forward step (see Sound) |
| `sound-volume="0.5"` | volume of this sound, 0 to 1 or percent (see Sound) |
| `sound-leave="stop"` | what the sound does when you leave the slide: `keep`, `duck`, `stop` (see Sound) |
| `ghost="2"` | only with `fx="halloween"`: ghosts fly past on arrival (see Effects modules) |
| `lightning` | only with `fx="halloween"`: lightning flashes on arrival (see Effects modules) |
| `flashlight`, `flashlight="320"` | only with `fx="halloween"`: slide in the dark, the mouse is a flashlight (see Effects modules) |

**Default layout:** all children are stacked and centred (horizontally and vertically).

**Title:** a direct child `<h1>` is the slide title. It always sits in the same place at the
top left, on every slide and in every layout. The remaining content is centred in the space
below. A title, chapter or quote slide is `<slide type>` (below), with an `<h2>` for the
title or chapter, not an `<h1>`.

**Images** (`<img>`, `<video>`, `<canvas>`, inline `<svg>`) shrink automatically until they
fit, keeping their aspect ratio. To match a photo to the skin's colours: `<img grade>`; to let
the background around a picture take up its colours: `<img ambient>`; both under Colours and
themes.

### Slide types: `<slide type>`

Three kinds of slide are named by what they are for; the skin designs each one.

```html
<slide type="title"><h2>The talk's title</h2><p class="muted">Name, date</p></slide>
<slide type="chapter"><h2>Chapter 2</h2></slide>
<slide type="quote">
  <blockquote>A sentence worth quoting.</blockquote>
  <cite>Name, where it was said</cite>
</slide>
```

- `title`: the talk's opening (or closing) title slide. `slate`, `brutal`, `comic` and `deco`
  decorate it (see the skin list under Skins).
- `chapter`: a section divider; it gets the skin's texture (see Texture).
- `quote`: a quotation in large type. The text in a direct `<blockquote>`, its source in a
  direct `<cite>` (optional). Base look: a left-aligned block (at most 1440 px wide) in the
  middle of the slide, 1.2em, weight 300, a large opening quote mark in the accent colour
  hanging in the left margin, the cite smaller (0.6em) and muted below. A skin tunes it with
  the `--ax-quote-*` and `--ax-cite-*` variables (see Colours and themes) or with its own rules
  on `slide[type="quote"] > blockquote` and `> cite`.
- All three hide footer and progress bar, as `bare` does.
- Which texture each type gets is the skin's: `--ax-texture-chapter`, `--ax-texture-title`,
  `--ax-texture-quote`, each `accent`, `neutral` or unset (no texture). `slate` gives only
  chapters one (`accent`).
- Another value of `type` is reported by the linter and ignored.
- Example: `examples/tour/`, section "Slide types: title, chapter, quote" (`#texture`, `#quote`).

## Text

- `<h1>` title, `<h2>`/`<h3>` centred headings without the title position, `<p>`, `<ul>`/`<ol>`.
- Everything in the same size and weight; headings are not bold either. Emphasis sparingly
  with `<b>`. `<small>` or `.small` for sources and footnotes.
- Classes: `.muted` (toned down), `.accent` (accent colour), `.accent-2` (second accent colour),
  `.serif` (Computer Modern), `.sans` (Inter or the font from `<deck sans>`/`<deck sans-src>`).
- `write` on a text element: the text is written by hand on arrival (see Written text).
- Icons: `<icon name="alert"></icon>` in the text colour, one em square (see Icons).
- Definitions, theorems and proofs: `<div class="definition">`, `"theorem"`, `"proof"` (see Blocks).
- Formulas: `<tex>\frac{a}{b}</tex>` typesets TeX (see Formulas). For a single symbol or a
  short expression, Unicode in Computer Modern is enough and stays the simpler choice
  (`<p class="serif"><i>x</i>² + α → ∞</p>`); included are Latin and Greek letters, arrows and
  mathematical operators.

### Custom font (e.g. a corporate typeface)

For text the engine ships only Inter and Computer Modern (formulas bring KaTeX's own
fonts, see Formulas). Another font, say a company's corporate
typeface, gets into the talk in one of two ways:

- **`<deck sans-src>`, recommended:** the font files live in the talk folder; the talk looks
  the same on every machine, also in the export.
- **`<deck sans="Name">`:** the font is installed on the machine. On a machine without it the
  talk silently runs in Inter. Only for quick experiments.

```html
<deck sans-src="assets/fonts/Corporate-Regular.woff2, assets/fonts/Corporate-Bold.woff2 bold">
```

- A comma-separated list, each entry a path relative to `index.html`, optionally followed by
  `bold`, `italic` or a weight from `100` to `900`. Without it, normal applies, weight 400.
- Formats: `woff2`, `woff`, `ttf`, `otf`. No spaces in file names.
- Only the regular cut is needed, since everything is set in the same weight. Add the bold
  cut only if the slides use `<b>`; without it the browser synthesises bold from the regular
  cut. Italic only for `<i>`/`<em>`.
- Both attributes together work: `sans-src` takes precedence, then the installed font from
  `sans`, then Inter.
- If a file is missing or broken, `export.py` reports a warning and the text falls back to the
  next font in the chain.
- A different font has different metrics: afterwards check tightly set lines, boxes and tables
  in `export/png/`.
- **Licence:** corporate fonts are usually not freely redistributable. The files stay in the
  talk folder and never belong in a public repository or in the alexplain repo; if the talk is
  in git, add `assets/fonts/` to `.gitignore` when the repo goes public. The export contains
  the font as an embedded subset (PDF) or only as an image (PPTX); whether that may be passed
  on is governed by the font's licence.

### Written text: `write`

`write` on a text element writes its text by hand when the slide arrives: glyph after glyph,
first the outline is drawn, then the glyph fills and the outline fades. For a title slide or a
single big word now and then, not for every heading.

```html
<slide type="title"><h2 write>Written by hand</h2></slide>
<slide><h1 write="2500">A slow title</h1></slide>
<slide bare><h2 class="serif" write>Written in Computer Modern</h2></slide>
```

- Any text element: `<h1>`, `<h2>`, `<h3>`, `<p>`, `<li>`, `<div>` ... The element keeps its
  place, size, colour (`.accent`, `.muted`) and alignment.
- **In the deck's font:** Inter, or Computer Modern in a deck with `<deck font="serif">`.
  `class="serif"` or `class="sans"` on the element or a parent switches, as for normal text.
  These two are the only fonts with outlines: a skin's own sans (`sketch`, ...) or a
  font from `sans-src` is written in Inter, and the element is then set in Inter too.
  Written, the line lies exactly where the same text in that font without `write` would stand.
- **Cut:** `font-weight` and `font-style` on the element itself (a `<b>` or `<i>` inside does not
  count); `letter-spacing` (also a skin's on headings) counts as in normal text. Computer
  Modern: 600 and more writes the bold cut, italic the italic one. Inter: every weight from 100
  to 900 (also a skin's 300 or 800 on headings), italic slanted as the browser slants Inter
  (Inter is bundled upright only).
- **Plain text, one line:** markup inside (`<b>`, `<br>`, `<tex>`) is dropped with a warning;
  the line does not wrap. Letters of Latin, Latin-1 and Latin Extended-A, punctuation and
  arrows; in Computer Modern also Greek and some mathematical operators, and ff, fi, fl, ffi and
  ffl as ligatures, as TeX does (not with `letter-spacing`, as in the browser); Inter has no
  Greek and sets no ligatures. Inter's contextual alternates are not set:
  in plain text Inter raises a hyphen, colon, parentheses or brackets between capitals or digits
  (`A-B`, `10:30`, `(ABC)`) and draws `->` as an arrow; written, they stand at their normal
  height and `->` stays two characters (write `→`).
  A character the font lacks (an emoji, `∞`) warns and leaves a gap.
- **Duration:** without a value 1.7 s, from 15 glyphs on 3.4 s (it follows `<deck speed>`
  and `?speed`); `write="2500"` gives the whole line 2.5 s.
- **When:** on the slide you start on, and after a single step forward, once the slide stands
  (after the camera's travel). A step back, a jump (number + Enter, Home, End, a link) and
  "reduce motion" in the system show the text written at once. Print, export and `?edit` show it
  written.
- **With `morph`:** a `write` element glides and crossfades like any element. **A written line
  that stays** on the next slide: give it the same `morph` name and the same text there, with
  `write` on both. The partner then stands written at once after the step forward instead of
  being written again; new `write` elements on that slide are written. A partner with another
  text is written anew (crossfade, then writing).

  ```html
  <slide><h2 morph="line" write>Written by hand</h2></slide>
  <slide><h2 morph="line" write>Written by hand</h2><p write>and then this</p></slide>
  ```
- Screen readers read the text (`aria-label`); in the page it is a drawing, so it cannot be
  selected or found with Ctrl+F.
- **Icons** are written too: `<icon name="alert" write>` draws the icon (see Icons), and a line
  of text and icons, `<li write><icon name="alert"></icon> Alarm</li>`, is written in one go,
  left to right (nothing but text and `<icon>` inside; a space between them stays).
- Example: `examples/tour/`, the last slides (`#written`, `#written-lines`); icons: `tests/fixtures/icons/` (needs an installed set).

## Icons: `<icon>`

`<icon name="…">` sets an icon of the installed icon set in the text colour. **alexplain ships
no icon set:** a set is installed locally as part of the extras (`engine/extras/icons.js`, see
Extras), built by `icons.py` from the SVG files of a published set. Without one, an `<icon>`
warns once and stays an empty square. The names are in the set's gallery, if it has one (e.g.
`engine/extras/icons/index.html`, opened through the talk's `serve.py`; a click copies the tag).

```html
<h2><icon name="alert"></icon> Alarm at the limit</h2>
<li><icon name="cloud" class="accent"></icon> Cloud</li>
<box name="a" at="1 1 3 3"><icon name="data-store" size="1.5"></icon><br>Data</box>
<p><icon name="settings" size="4" write></icon></p>
```

| Attribute | Meaning |
|---|---|
| `name="alert"` | the icon. Kebab-case as in the gallery; `AddAlt`, `add_alt`, `addalt` find `add-alt` too. A typo warns with a suggestion and leaves a dashed empty square |
| `size="2"` | edge length in em (the text size around it); without it 1 |
| `write`, `write="2000"` | drawn by hand on arrival, as written text: its contours one after another, each part fills when its last one is drawn (see Written text) |
| `label="Alarm"` | what a screen reader says; without it the icon is decoration and silent |

- **Colour:** the line work is the text colour, so `.accent`, `.accent-2`, `.muted` and
  the skin apply. A few icons have a second tone: light inner fields take the slide background,
  mid-grey ones `--ax-faint`.
- **Size and place:** an inline square of one em that sits on the text like a letter. The box is
  there before the drawing arrives, so nothing moves. In a diagram box the content stacks, icon
  above its label (a `<br>` there is not needed and is ignored).
- **With `morph`:** an icon glides like any element. Written: the same `morph` name and the same
  icon with `write` on the next slide stands drawn instead of being drawn again.
- Only a talk that has an `<icon>` loads the set (`engine/extras/icons.js`). `icons.py` in the
  framework repo generates it from `engine/extras/icons/svg/` (the SVG files as published, with
  their `LICENSE` and a `SOURCE.txt`); the licence goes to `engine/extras/icons/LICENSE.txt`.

## Formulas: `<tex>`

Formulas are written in TeX and typeset by [KaTeX](https://katex.org/). A copy of KaTeX ships
with the engine (`engine/vendor/katex/`, the one piece of third-party code in it): it works
offline, and only a talk that contains a `<tex>` loads it.

```html
<slide>
  <h1>Solving a quadratic</h1>
  <p>The equation <tex>ax^2 + bx + c = 0</tex> has the solutions</p>
  <tex block>x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}</tex>
</slide>
```

| Form | Effect |
|---|---|
| `<tex>\frac{a}{b}</tex>` | inline: the formula stands in the line of the text around it, in TeX's text style (small fractions, limits beside the sum sign) |
| `<tex block>...</tex>` | display style (large fractions, limits above and below), centred on a line of its own. As a direct child of `<slide>` it is one of the stacked elements; inside a `<p>` it breaks the line before and after. |

`<tex>` has no other attributes of its own. `class`, `at` and `morph` work on it as on any
element. It always needs its closing tag.

- **Where:** in running text, headings (`<h1>` too), list items, table cells (`<td>`, `<th>`),
  `<small>`, and in the `<box>` and `<arrow>` of a `<diagram>`. Not in chart labels and axis
  titles (`x-label="..."`), not in `<datatable>` cells and not in the footer: those are plain
  text.
- **The source** is TeX math mode, without `$`. What KaTeX supports is listed at
  <https://katex.org/docs/supported.html> (fractions, roots, sums, integrals, matrices with
  `pmatrix`/`bmatrix`, `cases`, `aligned`, Greek letters, `\mathbb`, `\text{...}` and so on).
  Indentation and line breaks do not matter, so a long formula may span several lines of the
  file; spaces at both ends are dropped. Each formula stands alone: a `\newcommand` in one
  formula is unknown in the next.
- **HTML comes first.** The browser parses the slide as HTML before KaTeX sees the formula:
  - `<` directly followed by a letter starts an HTML tag and swallows the rest of the formula
    (`a<b`). Write a space after it (`a < b`), or `\lt`, or `&lt;`. `>` is harmless; `\gt`
    exists too. The engine warns ("the formula contains the HTML tag ...") and shows what is
    left as an error.
  - `&` works as it is in matrices and `aligned`, with or without spaces around it
    (`a & b`, `1&2`). `&amp;` works too. The one trap: `&` directly followed by the name of an
    HTML entity is replaced by that character (`x&lt` becomes `x<`, `y&copy` becomes `y©`);
    a space after the `&` avoids it.
  - `\\` (the row break), `{`, `}`, `^`, `_` and `%` mean nothing to HTML and need no care.
- **Size:** a formula follows the size of the text around it (so it is smaller in `<small>`,
  in a table, in a box). Next to Inter it is set at 1.15 times the text size: KaTeX's own
  default of 1.21 is meant for a serif text face, and at 1.15 the lower-case letters of the
  formula are as tall as Inter's while capitals and digits stay only slightly taller. Next to
  Computer Modern (`<deck font="serif">`, `.serif`) it is 1 times the text size, since that is
  the same typeface. A talk with its own font (`sans-src`) can set another factor:
  `<deck style="--ax-tex-scale: 1.1">`. Do not set `font-size` on a formula.
- **Colour:** a formula has the colour of its text, so `class="accent"`, `class="muted"` and
  the skin apply (on the `<tex>` or on anything around it), and a skin switch changes it with
  everything else. A part of a formula takes a class with
  `\htmlClass{accent}{...}` (also `muted`, `accent-2`). Do not use `\color` or `\textcolor`:
  a fixed colour does not follow the skin.
- **Errors:** a formula KaTeX cannot typeset does not break the slide. Its source is shown in
  its place, in a typewriter face with a wavy underline, and the browser console and
  `export.py` report it with the slide number and KaTeX's message
  (`Slide 7: <tex>: Undefined control sequence: \foo at position 5: a + \foo`).
- **Morph:** an element with the same formula on two consecutive slides and the same `morph`
  name glides, like any element with the same content; if the formulas differ, the old one
  fades into the new one while the box glides. `morph` goes on the `<tex>` itself or on an
  element around it:

  ```html
  <slide>
    <tex block morph="sum" at="600 420 300 240">\sum_{k=1}^{n} k</tex>
    <tex block morph="value" at="880 472 520 160">= 1 + 2 + \dots + n</tex>
  </slide>
  <slide>
    <tex block morph="sum" at="460 420 300 240">\sum_{k=1}^{n} k</tex>
    <tex block morph="value" at="740 438 440 200">= \frac{n(n+1)}{2}</tex>
  </slide>
  ```

  Same means the same formula, however it is broken into lines in the file. In a box given
  by `at`, a formula sits at the top; two formulas side by side are lined up by their `at`.
- **In a diagram:** a formula as the label of an `<arrow>` or as the content of a `<box>`
  works as text does; labels are measured after typesetting. A box is a row of its parts, so
  text next to a formula in the same box loses the space between them: wrap both in a
  `<span>` (`<box><span>State <tex>q_1</tex></span></box>`). A formula alone needs nothing.
  In a `<diagram morph>` a box without `name` is recognised by its text, a formula by its
  source.
- **Export:** in the PDF formulas are text in KaTeX's fonts (sharp at any zoom), in the PPTX
  they are part of the slide image. The export waits until every formula is typeset and its
  fonts are loaded.
- **`?edit`:** the cells show the formulas typeset; the source field and everything written
  to `index.html` hold your `<tex>source</tex>`. A slide with a formula is not previewed while
  you type; saving reloads the page.
- **`\text{...}`** inside a formula is set in KaTeX's serif face, not in Inter. Put words
  outside the formula where you can.
- For a single symbol in a sentence, Unicode is still the simpler choice (`x²`, `α`, `→`), see
  Text.
- The fonts: KaTeX brings its own 20 font files (Computer Modern in several cuts). They are
  loaded only by a talk with a formula. Licences: `engine/vendor/katex/LICENSE` (MIT) and
  `engine/fonts/FONTS.txt` (the fonts, SIL Open Font License).
- Example: `examples/tour/` in the framework repo, section "Formulas".

## Blocks: definition, theorem, proof

Three classes on a `<div>`, as the blocks of LaTeX beamer:

```html
<div class="theorem">
  <b>Theorem 2</b> (Emptiness)
  <p>Whether <tex>L(\mathcal{A}) = \emptyset</tex> is decidable in linear time.</p>
</div>
<div class="proof">
  <b>Proof.</b>
  <p>A state in <tex>F</tex> is reachable from <tex>q_0</tex>: one graph search.</p>
</div>
```

| Class | Look |
|---|---|
| `definition` | a quiet rule at the left (`--ax-muted`), body upright |
| `theorem` | the rule in the accent colour, body in italic |
| `proof` | no rule, title in italic, an end mark (a filled box) at the right of the last line |

- **Title line:** a leading `<b>`, plus whatever text follows it before the body (a note such as
  "(Emptiness)", upright). The body goes into `<p>`, `<ul>`/`<ol>` or `<tex block>`; several of
  them are fine. Without a `<b>` the block has no title line.
- **Any title, three looks.** The title is yours: `<b>Lemma 3</b>`, `<b>Corollary</b>`,
  `<b>Proposition 4</b>` go into a `theorem`; `<b>Example</b>`, `<b>Remark</b>`,
  `<b>Notation</b>` into a `definition`; `<b>Proof sketch.</b>` into a `proof`. There are no
  further classes (`class="lemma"` alone does nothing, and warns).
- **The end mark** is drawn by the engine, do not type ∎. It sits at the end of the last line
  of the last paragraph or list item, or on a line of its own when that line is full or the
  proof ends in a display formula. Text right after the `<b>` without a `<p>` (a run-in proof,
  `<b>Proof.</b> By induction on <tex>n</tex>.`) works too.
- **Size and place:** the text size of the slide (one size, as everywhere), 1500 px wide (less
  if the slide has less room), text left-aligned, so stacked blocks line up. In
  `layout="split"` a block fills its column; `at="x y w h"` places it like any element.
- **Morph:** a block with `morph` stays or glides like any element. The classic use, a theorem
  that stays while its proof appears below it. With `stay`, if both paired blocks have
  class `theorem` and either slide contains a `proof` block, unpaired content fades out
  in the first third and back in during the last third. This leaves the theorem room
  to move in either direction.

  ```html
  <slide>
    <h1 morph="title">Emptiness</h1>
    <div class="theorem" morph="thm">…</div>
  </slide>
  <slide>
    <h1 morph="title">Emptiness</h1>
    <div class="theorem" morph="thm">…</div>
    <div class="proof">…</div>
  </slide>
  ```

- **Skins** restyle the blocks through variables (see Colours and themes, `--ax-block-rule` and
  the following); every shipped skin shows them in its own colours, `brutal` as cards, `sketch`
  with a pen stroke, `blueprint` on its grid, `scholar` with a semibold title line in the deck's sans.
- **Warnings** (in the console and in the export's list) for the mistakes that look wrong
  without breaking anything:
  - a `theorem` whose statement is bare text, not in a `<p>` (it stays upright);
  - text after the first `<p>` or list of a `proof` or `theorem` outside any `<p>` (in a
    proof it comes after the end mark, in a theorem it stays upright);
  - the title as `<strong>` in a `proof` (stays bold and upright), as a heading `<h1>` to
    `<h6>` (loses the title look), or as a `<b>` inside a `<p>` in a `proof` or `theorem`
    (bold and upright, or italic);
  - a block on a `<p>` (`<p class="theorem">`): a `<p>` cannot hold the `<p>` of its body,
    the browser ends the block there;
  - a class that looks like a block but is none: `lemma`, `corollary`, `proposition`,
    `claim`, `conjecture` (use `theorem`), `example`, `remark`, `notation` (use
    `definition`), and typos such as `theorm`. Together with one of the three classes they
    are fine (`class="lemma theorem"`).
- Works in `?print`, the export and `?edit` (there is no slide template for it).
- Example: `examples/tour/` in the framework repo, slides `#blocks` and `#blocks-proof`.

## Free placement: `at`

Any element in a slide can be placed absolutely with `at="x y w h"` or `at="x y"`, in slide
pixels, measured from the top left:

```html
<slide>
  <img src="assets/photo.jpg" at="120 200 800 600">
  <p at="1000 440 800 200" style="text-align:left">A sentence next to it.</p>
</slide>
```

Mixing free placement with normal flow on the same slide works, but is rarely needed.
Exception: for boxes in a `<diagram>`, `at` counts in grid cells, not in pixels
(see Diagrams).

## Visual recipes

Copy a block into `<deck>`. The examples below form one short talk with fictional data.
Replace the example facts and keep data IDs unique. For placement see Layout recipes.

![Six exported slides showing the evidence, route change, batch and trial](recipes.png)

**Compare amounts.** Keep a meaningful order and include the unit. Highlight the part
that answers the question. Without measured values, show the process instead.

```html
<data id="times" key="step">
step,minutes
Check in,2
Sort,12
Shelve,6
</data>
<slide>
  <h1>Where do the 20 minutes go?</h1>
  <bars data="times" value="minutes" sort="none" highlight="Sort"></bars>
  <small>Illustrative times for one batch of returned books</small>
</slide>
```

**Explain a change in a process.** Establish the original route, then change one
connection. Keep the grid, morph name and names of surviving boxes stable. The
reserved space above the route lets the new destination appear without moving the rest.
Check both frames in the grid. A caption on just one slide can shift the entire
diagram. Give both frames the same title and caption space, then test the move live.

```html
<slide>
  <h1>Today even reserved books go through sorting</h1>
  <diagram grid="10 5" morph="returns">
    <box name="desk" at="0 3 2 1">Check in</box>
    <box name="sort" at="4 3 2 1">Sort</box>
    <box name="shelf" at="8 3 2 1">Shelve</box>
    <arrow from="desk" to="sort"></arrow>
    <arrow from="sort" to="shelf"></arrow>
  </diagram>
</slide>
<slide>
  <h1>Could reserved books skip sorting?</h1>
  <diagram grid="10 5" morph="returns">
    <box name="desk" at="0 3 2 1">Check in</box>
    <box name="sort" at="4 3 2 1">Sort</box>
    <box name="shelf" at="8 3 2 1">Shelve</box>
    <box name="hold" at="4 0 2 1" class="accent">Pickup</box>
    <arrow from="desk" to="sort"></arrow>
    <arrow from="sort" to="shelf"></arrow>
    <arrow from="desk" to="hold" class="accent">reserved</arrow>
  </diagram>
</slide>
```

**Make a fraction tangible.** Draw one mark per item for a small count. Keep the
denominator visible and identify the subset in words as well as colour. Here the
marks stand for books in a hypothetical test batch.

```html
<slide layout="split">
  <h1>How many books would take the shortcut?</h1>
  <svg viewBox="0 0 480 300" role="img" aria-label="Two of ten books reserved">
    <path fill="var(--ax-accent)" d="M20 30h68v108H20z M113 30h68v108h-68z"/>
    <path stroke="var(--ax-line)" stroke-width="3" fill="none"
          d="M206 30h68v108h-68z M299 30h68v108h-68z M392 30h68v108h-68z
             M20 162h68v108H20z M113 162h68v108h-68z M206 162h68v108h-68z
             M299 162h68v108h-68z M392 162h68v108h-68z"/>
  </svg>
  <p>Suppose two of ten are reserved.</p>
</slide>
```

**Compare options.** Align like with like. Here the table makes the controls in a
proposed experiment explicit. Drop rows that play no part in the decision.

```html
<slide>
  <h1>Keep the mix of books constant</h1>
  <table>
    <tr><th>Per batch</th><th>Current route</th><th>Trial route</th></tr>
    <tr><td>Books</td><td>10</td><td>10</td></tr>
    <tr><td>Reserved</td><td>2</td><td>2</td></tr>
    <tr><td>Sent to sorting</td><td>10</td><td class="accent">8</td></tr>
  </table>
</slide>
```

**Close with a decision.** Return to the measure that opened the talk. Give the
audience a concrete next step. A projected saving here would require new evidence.

```html
<slide bare>
  <p>Time both routes on <span class="accent">comparable batches</span>.</p>
</slide>
```

**Other starting points**

| Audience question | Show | Avoid |
|---|---|---|
| What changed over time? | A `<lines>` chart, then the same axes with the turning point called out | Changing the scale mid-comparison |
| What should I notice? | A real image, then a detail beside a short observation using `layout="split"` | An unrelated stock image |
| How does it behave? | Ask for a prediction, run a `<demo>`, then state the observation | A demo with no question or usable still |

## Layout recipes

The common layouts without pixel arithmetic. Reach for `at` only when none of these fits.

**Text and picture side by side:** `layout="split"`, one child per column.

```html
<slide layout="split">
  <h1>Title</h1>
  <img src="assets/photo.jpg">
  <p>A sentence next to the picture.</p>
</slide>
```

**Diagram and picture side by side:** the same; a `<diagram>` (or any chart) fills its column
like a picture does. A `<small>` after the two columns becomes a line across both, below
them (source, caption); no `at` needed.

```html
<slide layout="split">
  <h1>Title</h1>
  <diagram grid="6 3">
    <box name="a" at="0 1 2 1">grain</box>
    <box name="b" at="4 1 2 1">flour</box>
    <arrow from="a" to="b">mill</arrow>
  </diagram>
  <img src="assets/mill.jpg">
  <small>Source: …</small>
</slide>
```

**Picture with a caption:** the default layout stacks and centres; the picture shrinks so the
caption fits below.

```html
<slide>
  <h1>Title</h1>
  <img src="assets/photo.jpg">
  <small>Caption or source</small>
</slide>
```

**Picture filling the slide with a sentence on it:** `layout="full" bare` and a panel
(see Panels over pictures).

**Sizes to keep in mind** (slide pixels, the slide is 1920 × 1080):

- Slide text is 56 px, `<small>` about 31 px, text in diagram boxes 42 px. None of them
  shrinks with its container: a smaller diagram has smaller boxes around text of the same size.
- A diagram box one cell high needs a cell of about 100 px. In width a word needs about
  22 px per letter plus 70 px: a box for a word of six letters about 200 px (two cells of
  100 px), for ten letters about 290 px. The cell size is the width of the diagram divided by
  its grid columns (or the height by its rows, whichever is smaller).
- One line of slide text needs about 70 px of height, so an `at` box for two lines about 140 px.

**Text that does not fit is reported.** `export.py` (and `?print` in the browser console)
warns with the slide number when text is cut off in a diagram box, reaches far past a
frameless box (`shape="none"`), runs out of its `at` box, off the slide or into the footer.
Fix those before looking at the pictures.

## Content library

These are complete sequences. Copy a block into a deck, keep its diagram and
`morph` name stable and change the inputs. Each slide is a stopping point you
can return to. The dots move during the transition. A cut, reduced motion or
export shows the chosen position immediately. Use [Diagrams](#diagrams-diagram-box-arrow)
for grid placement, bends and loops.

![Three stages of two transfers, then a review with a retry and approval](library.png)

### Where are things moving?

Use **path dots** for packets, material or parallel journeys. Here two batches
start together. Pause on the second slide to ask which one will arrive first.
The positions are illustrative. Use a chart for quantitative speed comparisons.

```html
<slide>
  <h1 morph="question">Which batch pulls ahead?</h1>
  <diagram grid="12 5" morph="transfer">
    <box name="a" at="0 1.5 2 2">Start</box>
    <box name="b" at="10 1.5 2 2">Finish</box>
    <arrow from="a" to="b" bend="0.22" dots=".08 .16"></arrow>
    <arrow from="a" to="b" bend="-0.22" dots=".08 .16"></arrow>
  </diagram>
</slide>
<slide>
  <h1 morph="question">Which batch pulls ahead?</h1>
  <diagram grid="12 5" morph="transfer">
    <box name="a" at="0 1.5 2 2">Start</box>
    <box name="b" at="10 1.5 2 2">Finish</box>
    <arrow from="a" to="b" bend="0.22" dots=".63 .71"></arrow>
    <arrow from="a" to="b" bend="-0.22" dots=".25 .33"></arrow>
  </diagram>
</slide>
<slide>
  <h1 morph="question">Which batch pulls ahead?</h1>
  <diagram grid="12 5" morph="transfer">
    <box name="a" at="0 1.5 2 2">Start</box>
    <box name="b" at="10 1.5 2 2">Finish</box>
    <arrow from="a" to="b" bend="0.22" dots=".88 .96"></arrow>
    <arrow from="a" to="b" bend="-0.22" dots=".46 .54"></arrow>
  </diagram>
</slide>
```

Set `dots` on an arrow to one or more positions from 0 (tail) to 1 (tip),
separated by spaces. Fractions follow the path length through bends, waypoints
and loops. Leave room for arrowheads. Matching arrows pair dots in list order.
Keep parallel arrows in the same order. A different number of dots crossfades.

### Which input changes the state?

Use a **graph walk with an input tape** for a process, a retry or an automaton.
Ask what changes after the first input. The outline returns to the same box,
but one more cell has been read. The next input moves the marker to another box.

```html
<slide>
  <h1 morph="review">What happens when an order needs revision?</h1>
  <diagram grid="10 4" morph="order" walk="check check send" tape="revise approve" step="0">
    <box name="check" at="1 2 2 1">Check</box>
    <box name="send" at="7 2 2 1">Send</box>
    <arrow from="check" to="check" loop="above">revise</arrow>
    <arrow from="check" to="send">approve</arrow>
  </diagram>
</slide>
<slide>
  <h1 morph="review">What happens when an order needs revision?</h1>
  <diagram grid="10 4" morph="order" walk="check check send" tape="revise approve" step="1">
    <box name="check" at="1 2 2 1">Check</box>
    <box name="send" at="7 2 2 1">Send</box>
    <arrow from="check" to="check" loop="above">revise</arrow>
    <arrow from="check" to="send">approve</arrow>
  </diagram>
</slide>
<slide>
  <h1 morph="review">What happens when an order needs revision?</h1>
  <diagram grid="10 4" morph="order" walk="check check send" tape="revise approve" step="2">
    <box name="check" at="1 2 2 1">Check</box>
    <box name="send" at="7 2 2 1">Send</box>
    <arrow from="check" to="check" loop="above">revise</arrow>
    <arrow from="check" to="send">approve</arrow>
  </diagram>
</slide>
```

| Diagram attribute | Meaning |
|---|---|
| `walk` | Start box name, then one box name per input. Separate names by spaces. Each pair needs exactly one directed arrow. Repeat a name for a self-loop. |
| `tape` | Space-separated input symbols or short words. Allow 110 px below the graph for the tape. |
| `step` | Number of inputs already read, starting at 0 (default). The last input read is filled and the current box outlined. |

Keep the walk and tape identical on successive slides and increment the step by
one for each move. Going back retraces that arrow. A jump across several steps
changes the selection without tracing a route. The walk illustrates a supplied
trace. It does not infer a transition from the arrow label or run an automaton.

## Transitions and morph

Between two consecutive slides there are three transitions. The `transition` attribute goes
on the **later** slide and applies in both directions:

| Value | Effect |
|---|---|
| `travel` | the camera travels sideways to the next slide (default; down, if the skin lays the slides out in a column, see Skins, "Which way the slides lie") |
| `stay` | the camera stays put, the slides crossfade in place |
| `cut` | hard cut, no animation |

With the system setting "reduce motion", every slide change is an immediate cut,
including explicit `travel`, `stay` and slides with morph pairs.

**Which one runs** on a slide without `transition`: if the two slides share morph pairs,
`stay` (see Morph below); otherwise the skin's default, which is `travel` unless the skin sets
another (`--ax-transition`, see Skins: a tube screen skin may redraw with `cut`). So the order
is: the slide's attribute, then morph pairs, then the skin, then `travel`. A skin never
overrides an attribute and never throws away a morph. A skin with its own default may also
play a short effect of its own during the change (Skins, "An effect during the slide change").

**Morph:** elements with the same `morph="name"` on two consecutive slides count as the same
thing. On the change, the element glides from the old to the new place and smoothly changes
size, colour, background, border colour and opacity on the way. Everything else crossfades.

```html
<slide>
  <h1 morph="title">Measurement</h1>
  <div morph="box" at="200 380 300 300" style="border: var(--ax-stroke) solid var(--ax-line)"></div>
</slide>
<slide>
  <h1 morph="title">Measurement</h1>
  <div morph="box" at="1120 260 560 560" style="background: var(--ax-accent)"></div>
</slide>
```

- If two slides have morph pairs, the camera stays put by default (`stay`), as in PowerPoint.
  With `transition="travel"` on the later slide it travels and the pairs glide along.
  A title pair alone, `<h1 morph>`, does not count: the camera still travels and the title
  glides along (with a skin whose default is `cut` it cuts, and the title does not glide).
- Names are unique per slide. A name that exists on only one of the two slides has no effect.
- Any HTML element, any whole `<svg>` and any single SVG shape can morph (see Path morph
  below).
- If the content is the same (say the same title), it stays still or glides. If it differs,
  the old content crossfades into the new while the box glides.
- Jumps over more than one slide are always hard cuts, even with morph.
- While the pair glides, a stand-in (a copy of the element) is drawn above both slides. It
  keeps the look of the original, including the text colours of a textured slide and what a
  skin draws for the slide's layout; skins style it as described under Skins ("Morph
  stand-ins").
- Some morphs take longer than `speed` (`<join>` between steps, `<matrix>` ↔ `<sankey>`, `<venn>` ↔ `<upset>`, `<radar>` → `<spiderweb>`, `<bars>` → `<graveyard>`, `<dendrogram>` → `<deadtree>`).
  With `stay` the rest keeps the usual pace: the slides crossfade during the first `speed` ms,
  simple pairs (say a title with new text) likewise. Only the chart takes its time. With
  `travel` the camera travels for as long as the longest morph.

### Path morph: one shape becomes another

If `morph` is on an **SVG shape** instead of the whole `<svg>`, the shape itself transforms:
a triangle becomes a circle, a star becomes a ring. Shapes are `<path>`, `<circle>`,
`<ellipse>`, `<rect>`, `<polygon>`, `<polyline>` and `<line>`, in any combination.

```html
<slide>
  <svg at="660 240 600 600" viewBox="0 0 100 100">
    <polygon morph="shape" points="50,10 93,85 7,85" style="fill: none; stroke: var(--ax-fg); stroke-width: 1.5"/>
  </svg>
</slide>
<slide>
  <svg at="660 240 600 600" viewBox="0 0 100 100">
    <circle morph="shape" cx="50" cy="50" r="40" style="fill: var(--ax-accent)"/>
  </svg>
</slide>
```

- The two shapes may sit in different `<svg>` elements with different size, position,
  `viewBox` and `transform`; the shape then travels there as well.
- Fill, stroke colour, stroke width and opacity blend smoothly. `none` fades in or out; this
  is how an outline becomes a filled area. Dash patterns (`stroke-dasharray`) only blend
  smoothly with the same number of values, otherwise they jump at the midpoint. Line caps,
  joins and `fill-rule` also jump at the midpoint.
- Paths with several parts (`M … Z M … Z`, say a ring with a hole): the parts pair up in
  order. If one shape lacks a part, it grows out of a point or shrinks into one.
- Open paths (line, wave) and closed shapes can be mixed.
- Put `morph` either on the whole `<svg>` or on shapes inside it, not on both. A shape whose
  partner is not a shape does not morph; the slides then only crossfade.
- The geometry must be in the attributes (`d`, `r`, `points` …), not in CSS.
- Text (`<text>`) and groups (`<g>`) in an SVG do not morph, even with `morph`; they crossfade
  with the slide.
- During the transition the shape lies above the rest of the slide content.
- Example: `examples/tour/` in the framework repo, section "Shapes".

## Live demos: `<demo>`

Copy `engine/demo-template.html` to `demos/progress.html` and use
`<demo src="demos/progress.html"></demo>`. Replace `draw` with your own scene.
The example follows the theme, restarts on entry, stops on exit and draws a fixed
frame for export or reduced motion. Use `still=` for a separate export image.

Same-origin demos can read `frameElement.alexplainState` on startup and listen for
`message` from `parent` with `data = {alexplain: true, type: 'slide', active, printing}`.
The engine repeats the state after load. Restart only on a change to active.
Both flags are false when preloaded or off screen. During export `printing` is true
and `active` false. Draw the still synchronously. A demo with a separate still
can be skipped entirely on export. Demos that ignore these messages keep their state.

```html
<slide>
  <demo src="demos/simulation.html"></demo>
</slide>
```

- The demo is a separate HTML page and runs as an embedded window (iframe) in the slide.
  Alone on a slide it fills the whole slide, with an `<h1>` the space below the title, with
  `at` a fixed box.
- The demo loads as soon as you reach the neighbouring slide. After that it stays loaded and
  keeps its state while paging back and forth.
- **Keyboard:** arrows and Space belong to the demo while a control (button, slider, input
  field) there has focus; a border in the accent colour shows this. A click on empty demo
  background, **Esc** or moving the mouse out of the demo gives them back to the talk.
  **PgUp/PgDn** (presenter clicker) always page. On every slide with a `<demo>` two arrow
  buttons sit in the bottom corners of the screen: a click pages back or on, whoever has the
  keys. They never take the focus, are not in the export or on paper, and look faded on the
  first and last slide.
  Demos that handle arrow keys on the whole page (say a canvas game) get `keys="demo"`: then
  all keys belong to them until Esc or mouse out. Keys of effects modules (see "Keys during
  the talk") apply in the demo by the same rule.
  All of this applies to demos from the same server (same-origin). Demos from other addresses
  cannot be observed by the engine; there only "mouse out" helps.
  They also get no clipboard access (copy and paste inside them is blocked); fullscreen works
  for all demos.
- Demos outside the talk folder (say `../docs/simulation.html`): set `ROOT` in `serve.py` to
  the common parent folder, otherwise they are not reachable.
- `still="assets/simulation.png"`: still image for print and export; it replaces the demo
  there. Without `still` the export shows the demo as it looks right after loading.
- **Theme to demos:** the engine sends every demo
  `{alexplain: true, type: 'theme', theme, colors, font, fonts}` via `postMessage`, on load
  and on every skin switch. A demo may listen to it, but need not. `theme` is
  `'dark'` or `'light'`, the side of the skin in force; `colors` holds the resolved colours `{bg, fg, muted, line, faint,
  accent, accent2}` (`--ax-bg` and friends, as the skin writes them, e.g. `#55595f`), so a demo
  follows the skin without knowing its name; `font` is the
  deck's font-family list and `fonts` the font faces of the families named in it (`{family,
  src, weight, style, unicodeRange}`, `src` with absolute URLs, ready for
  `new FontFace(family, src, ...)`). Same-origin demos can also read the last message
  synchronously as `frameElement.alexplainTheme`, already while their `<head>` runs, so the
  first paint can be in the deck's colours.

## Importing a web page as a demo

To put a page from a website on a slide (say `https://example.org/tools/widget.html`), run in
the talk folder:

```
python demo_import.py https://example.org/tools/widget.html            then add the slide below
python demo_import.py https://example.org/tools/widget.html --insert   also puts the slide into index.html
```

```html
<slide id="demo-widget">
  <demo src="demos/widget/index.html"></demo>
</slide>
```

- Standard library only. Without arguments (Run button) a dialog asks for the address or a
  local file. The source may be a local file too: `python demo_import.py C:\site\tools\widget.html`;
  its site root (for addresses starting with `/`) is found by trying the page's folder and its
  parents, or set with `--root C:\site`.
- **Result:** `demos/NAME/index.html` (NAME from the file name, or `--name`) plus everything the
  page loads from its own site, below it at the site's paths (`/assets/js/x.js` becomes
  `demos/NAME/assets/js/x.js`). The copy runs offline and from any server path. Other sites
  (fonts, CDNs) are not copied: the copy still loads them from the internet, and the output lists
  them. Canonical/og meta, favicons, `ld+json` and analytics are removed, a service worker
  registration is switched off. Links to other pages of the site become absolute addresses.
- **Read the output** (also kept in `demos/NAME/IMPORT.txt`): every copied file, every rewritten
  string in a script (a heuristic: a string starting with `/` is rewritten when that file exists
  on the site), links made absolute, and under **Unresolved** what looked like a reference but
  could not be followed, for example addresses put together at runtime. Fix those by hand in the
  copy if the page needs them (copy the files in, adjust the string). For a local source,
  addresses built from a fixed start and a variable (`` `/data/year-${y}.json` ``) take every
  matching file along; from the web they are only listed.
- `--insert` puts the slide after the last live slide, `--insert ID` or `--insert 5` after that
  slide. A slide that already shows the demo is not added twice. The previous file stays in
  `index.html.bak`.
- **Again with the same name** replaces `demos/NAME/` completely (changes made there are lost);
  the slide stays. A `demos/NAME/` that was not made by the import is left alone unless `--force`.
- If the page steers itself with the arrow keys, the output says so and the snippet gets
  `keys="demo"`. WebGL pages may need `still=` for the export.
- **Theming:** inside the deck the copy follows the deck's skin (dark or light and its colours),
  also on a skin switch, from the first paint on: the import adds `engine/demo-theme.js` and a configuration from a **profile** that
  knows how the site does its colours. Opened on its own (`demos/NAME/index.html`) the copy keeps
  its own look.
  - Profiles live in `engine/demo_profiles.json`. One is built in: `alber.me` (the tools of
    `https://alber.me/miscellaneous/`, matched by host or by their markup): the site's skin
    follows the deck's skin (a dark skin to the site's `grey`, a light one to `light`), its Pico
    and `--tool-*` colours become the deck colours, the deck
    font; header, footer and back pills are hidden; canvas tools redraw on the site's
    `themechange` event. A page of that site without its own theme switch (the dark-only
    fullscreen tools) stays dark: under a light skin it takes the dark colours of `slate`.
  - Every other page gets the **generic** profile: `color-scheme` (light/dark) for form
    controls and scrollbars, `data-theme="light|dark"` if the page has that attribute, and
    colour variables on `:root`, `html` or `body` with obvious names (`--bg`, `--text-color`,
    `--accent`, `--border`, ...). The output says what was mapped.
  - **Limits:** colours written into the page's CSS or scripts as fixed values (`#0b1017`,
    canvas and WebGL palettes, colormaps) stay as they are. How far a page follows depends on how
    much of its look runs through variables.
  - `--profile generic` or `--profile none` (no bridge) overrides the choice; `--zoom 1.5`
    enlarges the page inside the deck (CSS zoom, for pages made for small screens).
- **Writing a profile** for a site you import from often: add an entry to `profiles` in
  `engine/demo_profiles.json` (in the framework repo, so it travels with the engine):

  ```json
  {
    "name": "example.org",
    "hosts": ["example.org"],
    "markers": ["<html[^>]*\\sdata-site=", "/css/site\\.css"],
    "switchable": "localStorage\\.theme",
    "config": {
      "attrs": { "data-theme": "polarity", "data-skin": "theme" },
      "scheme": true,
      "vars": { "--page-bg": "bg", "--text": "fg", "--link": "accent", "--card": "fg 6% bg",
                "--on-link": "on accent", "--shadow": { "css": "none" } },
      "themes": { "light": { "vars": { "--card": "bg" } } },
      "font": ["--font-sans"],
      "hide": ["body > header", ".cookie-banner"],
      "event": "themechange"
    }
  }
  ```

  A profile matches by `hosts` (of the source address or the page's canonical link) or when all
  `markers` (regular expressions over the page's HTML) match; the first match wins. A page that
  does not match `switchable` has one look only and keeps its polarity (`"only": "dark"`). In
  `config`: `attrs` sets attributes on `<html>` (`"theme"`: dark/light, `"polarity"`:
  light/dark, or an object from theme name or polarity to a value); `scheme` sets
  `color-scheme`; `vars` sets CSS variables inline on `<html>` (so they win over the page's own
  rules); `themes` overrides `vars` per polarity, then per theme name (`null` unsets); `font`
  lists variables that get the deck's font (its font files are loaded into the page); `hide`
  lists selectors hidden in the deck; `event` is fired on `window` after every later change (a skin switch);
  `only` and `zoom` as above. Colour expressions: `bg`, `fg`, `muted`, `line`, `faint`,
  `accent`, `accent2` (the deck's colours), `#hex`, `transparent`, `black`, `white`, `on X`
  (`bg` or `fg`, whichever contrasts more with X) and `A N% B` (N percent of A, the rest B, e.g.
  `fg 8% bg`). Results are written as `#rrggbb` (with transparency as `rgba()`), so pages that
  parse their palette as hex keep working. After changing a profile, import the page again.

## Scatter plots: `<data>` and `<scatter>`

Data is declared once in the talk, directly in `<deck>`. Each slide then shows it with its own
mapping. Two consecutive charts with the same `morph` and the same data morph **point by
point**: each point glides to its new place, axes and ticks glide along.

```html
<deck>
  <data id="tours" src="assets/tours.csv" key="name"></data>

  <slide>
    <h1>Elevation gain over distance</h1>
    <scatter morph="tours" data="tours" x="distance" y="elevation log" y-label="Elevation gain"></scatter>
  </slide>
  <slide>
    <h1>By region</h1>
    <scatter morph="tours" data="tours" x="region" y="elevation log" color="duration" y-label="Elevation gain"></scatter>
  </slide>
</deck>
```

**`<data>`** (directly in `<deck>`, not in a slide):

| Attribute | Effect |
|---|---|
| `id="tours"` | name that `<scatter data="…">`, `<bars>`, `<pie>` and `<datatable data="…">` refer to |
| `src="assets/x.csv"` | CSV (separator `,` `;` or tab, first row = column names) or JSON (list of objects). With `;` the decimal comma (`1,5`) is accepted too. |
| `key="name"` | column that names a point: through it a point counts as the same on two slides, it appears at the top of the tooltip, and `highlight`/`label` refer to it. Without `key` the row number is used. |

Small data sets can be written directly as CSV inside the tag without `src`, one row per
record. A column counts as numeric if every non-empty value is a number, otherwise as text.

**`<scatter>`**: fills the free space of the slide like an image (below the title, in a
`split` column or in an `at` box).

| Attribute | Effect |
|---|---|
| `data="tours"` | which data (required) |
| `x="distance"`, `y="elevation"` | columns for the axes (required). The suffix ` log` makes the axis logarithmic (`y="elevation log"`). A text column gives a **categorical axis**: the points then sit side by side as a swarm (beeswarm), categories sorted alphabetically. |
| `color="duration"` | column for the colour. For numbers with a colour scale next to the plot (` log` works too), for text with a legend. Points without a value are pale. |
| `cmap="viridis"` | colormap for `color`: a built-in name, a JSON file (`cmap="assets/mine.json"`), your own stops (`cmap="#000 #d00"`) or `cmap="accent"`, see below. Default: the skin's |
| `size="distance"` | column for the point size (area proportional to the value) |
| `r="8"` | point radius in slide pixels. Choose smaller for thousands of points (`r="4"`) |
| `x-label`, `y-label`, `color-label` | axis titles; default is the column name, `x-label=""` hides it |
| `x-range="0 100"`, `y-range`, `color-range` | fixed ranges instead of automatic from the data |
| `where="year < 2020; region = Alps"` | only rows for which all conditions hold (`= != < <= > >=`, separated by `;`) |
| `highlight="W039, W067"` | these points (values of the `key` column) in the accent colour, on top |
| `label="W039, W067"` | label these points permanently |
| `shadow`, `shadow="off"` | soft drop shadow under the points. Without the attribute the skin decides: in `slate` on (the points stand out better on its mid grey), off in the light defaults that light skins build on. `shadow` forces it on, `shadow="off"` switches it off. Colour and strength from `--ax-shadow`. Fades in and out during a morph |
| `mark="density"` | density instead of points, see below. Default `points` |
| `bandwidth="0.5"` | only with `mark="density"`: smoothing as a factor on the automatic value (smaller = finer). Default `1` |
| `morph="tours"` | morph with the chart of the same name on the neighbouring slide |

- **Tooltip:** hovering over a point shows its name and the values of the displayed columns.
- **Morph:** only between charts with the same `data`. If an axis keeps the same numeric
  column, its ticks glide with the values; if the column changes, the ticks crossfade. Points
  that appear or disappear through `where` fade in or out. The colour scale does not depend on
  the filter, so a point keeps its colour. To other kinds: points fly into the segments of a
  `<pie>` (see Bars and pies) and fall onto the curves of a `<lines>` (see Curves).
- Axis ranges follow the points shown. If the axis should stand still while filtering, set
  `x-range`/`y-range`.
- **Colormaps:** without `cmap`, the skin's colormap (`--ax-cmap`) applies
  (see Colours and themes) and changes with the skin. Built in: `ax-teal` (dark teal
  to pale turquoise). From matplotlib: `viridis`, `plasma`, `magma`, `bone`, `pink`, `winter`,
  `coolwarm`, `managua`, `berlin`, `YlGnBu`, `GnBu`, `BuPu`, `PuRd`, `PuBuGn`. Reversed with
  `_r` (`magma_r`). An unknown name or a file that cannot be loaded gives a warning and falls
  back to `viridis`. Three more forms, the same for `<scatter>` and `<matrix>`:
  - `cmap="assets/mine.json"`: a JSON file with a `hex` list, e.g. the export of the colormap
    designer (alber.me/miscellaneous/tools/colormap-designer.html). Put it into `assets/`.
  - `cmap="#000 #d00"`: two or more colours (`#rgb` or `#rrggbb`, separated by spaces or
    commas), low to high, interpolated in between.
  - `cmap="accent"`: from the background to the accent colour; follows the skin. `accent_r` reverses it.
- Data colours are the only exception to "variables only". With `cmap=` the colormap stays
  the same on a skin switch (except `accent`), without it follows the skin. Axes, labels
  and points without `color` always follow the skin.
- **Density (`mark="density"`):** with two numeric axes a density cloud with four contour
  lines, with one text axis a **violin** per category (the counterpart to the beeswarm; all
  violins on the same scale, larger groups are wider). Drawn in the foreground colour;
  `color`, `size` and `cmap` have no effect here, there is no legend. Points from `highlight`
  and `label` remain visible as points, only they have a tooltip. The morph works as with
  points: the density flows along when axes change (it is recomputed in every frame from the
  gliding points). Between `points` and `density`, points and density crossfade; a beeswarm
  thus contracts into its violin.
- Up to about 10 000 points per chart the morph stays smooth, on a powerful machine up to
  about 20 000.
- Example: `examples/tour/` in the framework repo, section "Scatter plots".

## Bars and pies: `<bars>` and `<pie>`

Both read from `<data>` (see above). The data is **always wide**: one row per bar (or per
segment), one column per series or level. No long format, no reshaping.

```html
<data id="leisure" key="topic">
topic,very important,important,less important,unimportant
Nature,46,35,14,5
Sport,21,34,29,16
</data>

<bars data="modes" label="mode" value="2025"></bars>                                  simple
<bars data="leisure" label="topic" stack="very important, important, less important, unimportant"></bars>  stacked
<bars data="cycling" label="district" group="today target" err="today_lo today_hi"></bars>  grouped
<pie data="modes" label="mode" value="2025" hole="0.6" center="{sum} respondents"></pie>  column over rows
<pie data="leisure" row="Nature" of="very important, important, less important, unimportant"></pie>  row over columns
<pie data="budget" levels="area item" value="amount" focus="Food"></pie>  sunburst (levels as columns)
```

Column lists (`stack`, `group`, `of`, `err`) may contain commas but need not: without commas,
words are joined into the longest matching column name, so `stack="very important
important"` finds the column `very important`. With commas it is unambiguous.

**`<bars>`**: fills the free space of the slide like an image. Horizontal bars, names on the left.

| Attribute | Effect |
|---|---|
| `data="modes"` | which data (required) |
| `label="mode"` | column with the names of the bars; through it a bar counts as the same on two slides. Without it the `key` column of the `<data>` |
| `value="count"` | **simple bars**: one numeric column |
| `stack="a b c"` | **stacked**: one column per segment, numbers inside the segments (none in segments too narrow), legend at the top |
| `group="today target"` | **grouped**: bars side by side, the first series filled, further ones outlined, number at the end of the bar |
| `sort="desc"` | order: `desc` (largest at the top, default with `value`), `asc`, `none` (as in the data, default with `stack` and `group`) or a column name, optionally with direction (`sort="very important"`, `sort="count asc"`). By value means: with `stack` by the sum, with `group` by the first series. A numeric column without direction sorts descending, a text column ascending. |
| `highlight="Bike"` | highlight these rows (names, comma-separated): name in accent colour and larger, the rest grey. With `value` the bar becomes accent, with `stack`/`group` it keeps its colours. |
| `where="2020 > 0"` | only rows for which all conditions hold (as with `<scatter>`) |
| `values="off"` | hide the numbers on the bars; `values="1"` shows one decimal place. Default: as many places as the data has |
| `err="lo hi"` | error bars: column pair lower/upper. With `group` one pair per series, comma-separated (`err="today_lo today_hi, target_lo target_hi"`). Not with `stack`. |
| `range="0 100"` | fixed value range instead of automatic (the axis always includes 0: a range leaving it out is widened to 0, with a warning) |
| `value-label="Respondents"` | title of the value axis (horizontal at the bottom, on the left with `orient="v"`). Default with `value` the column name, otherwise none; `value-label=""` hides it. `x-label` is the old name and still works |
| `orient="v"` | vertical bars, names below |
| `legend="off"` | hide the legend with `stack`/`group` |
| `morph="name"` | morph with the chart of the same name on the neighbouring slide |

**`<pie>`**: pie, donut or half circle, names and percentages outside.

| Attribute | Effect |
|---|---|
| `data`, `label`, `where`, `highlight`, `morph` | as with `<bars>` |
| `value="share"` | one numeric column: one segment per row |
| (without `value`) | `label` alone counts the rows per category (`<pie data="people" label="transport_mode">`) |
| `row="Nature" of="a b c"` | one row (name from the `label` or `key` column), one segment per column |
| `hole="0.6"` | hole in the middle as a fraction of the radius: `0` pie (default), `0.6` donut. For the sunburst the disc in the middle, default `0.3` |
| `center="{sum} respondents"` | text in the hole (from about `hole="0.4"`); `{sum}` becomes the sum, large, the rest smaller below. `{max}` becomes the `max` of a gauge (`center="{sum} of {max}"`). For the sunburst with `focus` the sum of the node below its name |
| `start="-90" sweep="180"` | start angle and total angle in degrees, 0 = 12 o'clock, clockwise. `start="-90" sweep="180"` is a half circle (gauge) |
| `highlight="Bike"` | the segment moves out and becomes accent, the rest grey; `pull="off"` colours only |
| `pull="off"` | a highlighted segment stays in place (only coloured), and no room is kept around the pie for it to move out, so the pie is a little larger. Pie and donut only, not the sunburst |
| `max="100"` | **gauge**: one row's `value` against `max`, see below |
| `turn` | rotates the highlighted segment to 12 o'clock |
| `labels="off"` | hide names and percentages outside (for the sunburst: the names in the rings) |
| `levels="area item"` | **sunburst**: one column per level, from inside out, one row per leaf. `value` sums, without `value` the rows are counted. An empty cell ends the path (the leaf then sits further in). `label`, `row`, `of` do not apply here |
| `focus="Food"` | only with `levels`: zooms into this node; it becomes the disc in the middle (name and sum), its parts fill the ring. Ambiguous names as a path: `focus="Food / Supermarket"` |
| `zoom` | only with `levels`: zooming by mouse click during the talk. Clicking a segment with subdivisions zooms in, clicking a leaf further out zooms to its parent, clicking the disc in the middle zooms one level out (needs `hole` > 0). The zoom is transient: on leaving the slide and in print, `focus` from the HTML applies again. Arrow keys and clicker page as usual |

- **Gauge:** `<pie data="kpi" row="North" value="score" max="100">` (or `label` + `where`
  for the one row) draws the value as an accent segment and the rest up to `max` as a grey
  segment without name or percentage. The row's name stands outside the segment, the value
  in the middle (`center` defaults to `"{sum}"`; `{sum}` is the value, not value plus rest).
  Without `start`, `sweep`, `hole` a gauge is a half donut: `start="-90" sweep="180"
  hole="0.6"`. The segment does not move out (`pull="on"` if wanted). Several matching rows:
  warning, the first is used. A value above `max` fills the gauge, with a warning. Two
  gauges with the same `morph` blend: the segment grows or shrinks, the number counts.
- **Colours:** series or category i gets colour i from `--ax-series` (accent, darker accent,
  then greys). The colour is attached to the column or category, not to the position. A
  segment therefore keeps it when sorting and filtering. More than 5 series are allowed but
  give a warning: from the sixth on, the colours repeat. More than 6 segments in a pie:
  warning (use bars instead).
- **Negative values** work with `value` and `group`: the bar grows from 0 to the left (or
  downwards), the number sits at its end, beyond the error bar. With `stack` only values
  above 0 count.
- **Many bars:** if the names no longer fit side by side (say 40 years under vertical bars),
  only every second, third etc. is shown; highlighted ones always.
- **Morph:** two `<bars>` or two `<pie>` with the same `morph` and the same `data` morph bar
  by bar or segment by segment. Values, order, highlight, axis (the ticks glide with the
  scale) and filter blend smoothly; numbers count along. New bars grow from 0, disappearing
  ones shrink. In `<pie>` new categories grow from width 0 at their place, while hole,
  rotation and angle glide (pie → donut → half circle). With simple bars the bars pair up by
  row, so `value="2020"` → `value="2025"` shows the change.
- **Morph between kinds** (same `data`, same `morph`, in both directions):
  - `<pie label="mode" value="2025">` ↔ `<bars label="mode" value="2025">`: first a 100 %
    strip, then the pieces stand up one after another as bars (prettiest with `orient="v"`).
  - `<scatter>` ↔ `<pie label="mode">` (without `value`, counts rows): each point flies into
    its segment, then the area fills. Only works with points, not with `mark="density"`.
  - Sunburst ↔ sunburst with the same `levels`: zoom via `focus` as a slide sequence. With
    `zoom` a click zooms within the slide itself; the morph to the neighbouring slide then starts from the currently visible zoom.
    The same columns in a different order (`levels="region type"` → `levels="type region"`,
    both without `focus`): regrouping, the leaves travel along the ring.
- Otherwise (simple against stacked or grouped, horizontal against vertical, pie against
  stacked bars or sunburst) there is no chart morph. With `stay`, the slides crossfade.
- Example: `examples/tour/` in the framework repo, section "Bars and pies".

## Curves: `<lines>`

**`<lines>`** draws curves over a numeric axis: learning curves, trends over time, optionally
with **bands** (confidence, quantiles), as a **density** from raw values and as **stacked
areas** or a streamgraph (`stack`). The segments are straight; only the streamgraph is
smoothed.

```html
<!-- long: one row per measurement, series= names the column with the curves -->
<data id="learning" src="assets/learning.csv"></data>
<!-- round,method,minutes,q05,q95,q25,q75 -->
<lines data="learning" x="round" y="minutes" series="method" band="q05 q95, q25 q75" reveal></lines>

<!-- wide: every column in y= is a curve -->
<lines data="prices" x="month" y="Hokkaido, Butternut" y-label="Euro per kg"></lines>

<!-- density: the engine estimates the distribution of the values itself -->
<lines data="learning" density="minutes" series="method" where="round = 1" fill></lines>
```

| Attribute | Effect |
|---|---|
| `data="learning"` | which data (required) |
| `x="round"` | column for the horizontal axis, must contain numbers (required, except with `density`) |
| `y="minutes"` | one column: the values (long, with `series`). Several columns (`y="a, b"` or names one after another): each is a curve (wide) |
| `series="method"` | only with one column in `y`: the column whose values separate the curves. Without: one curve |
| `band="q05 q95, q25 q75"` | bands as column pairs (lower upper), comma-separated. Long: all pairs apply to every curve and nest inside each other, the widest outermost and lightest. Wide: one pair per column in `y`, in the same order |
| `density="minutes"` | instead of `x` and `y`: kernel density estimate (Gaussian) of the values of this column, one curve per series. Area under each curve 1, y axis "Density" from 0 |
| `bandwidth="1.5"` | only with `density`: factor on the bandwidth (default 1 = Silverman's rule of thumb). Larger: smoother |
| `fill` | area between curve and zero line lightly filled (mainly for `density`) |
| `where="round >= 8"` | only matching rows (as with `<scatter>`) |
| `highlight="Carving set"` | highlight curves (accent colour, thicker, on top), the rest recedes to grey. Several comma-separated |
| `range="0 100"` | range of the y axis; values beyond it are clipped at the edge. Default: from the data |
| `x-range="0 120"` | range of the x axis; curves end at the edge. Default: from the smallest to the largest x (with `density` three bandwidths more) |
| `x-label`, `y-label` | axis titles. Default: the column names (`y` only with one column), with `density` "Density"; `""` for none |
| `legend="off"` | no legend. From two curves on it otherwise sits above the plot |
| `reveal` | the curves grow from left to right on arriving on the slide (about 2 × `speed`). Not after a morph, not in print |
| `stack` | stacked areas from 0 instead of curves; y axis = the sum. `stack="percent"`: normalised to 100 % per x. `stack="wiggle"`: streamgraph (see below). `stack="zero"` = `stack` |
| `labels="inside"` | only with `stack`: the series names sit inside their bands, at the widest place, instead of the legend. A name without room is left out (warning) |
| `morph="name"` | morph with the `<lines>` or `<scatter>` of the same name on the neighbouring slide |

- **Averaging:** several rows with the same x in one curve (several runs, folds, people) are
  averaged, the band limits likewise. This is a display rule, not statistics: whoever wants
  the median or quantiles over the runs computes them beforehand and supplies them as columns
  (`y="median" band="q25 q75"`).
- **Colours:** curve i gets colour i from `--ax-series`, in the order in which the series first
  appear in the data; a curve therefore keeps its colour across `where`. Bands in the colour of
  their curve, translucent (outermost 12 %, each inner one 8 % more).
- **Density:** bandwidth after Silverman (0.9 · min(standard deviation, IQR / 1.34) · n^−1/5)
  per series, 200 sample points. A series with fewer than two distinct values gets a twentieth
  of the value span.
- **Morph** `<lines>` ↔ `<lines>`: curves pair up by their name and glide, bands likewise;
  curves on only one side fade. With the same x column the axes glide with the scale (`where`,
  `range`, `highlight` blend smoothly), otherwise (say curve → density) the curves glide from
  plot to plot.
- **Morph** `<scatter>` ↔ `<lines>` (same `data`, same `morph`, in both directions): each
  point falls onto its curve, at its x onto the mean; with `density` at its value onto the
  density. Then the curves grow from the left, the bands fade in and the points dissolve into
  the curves. The scatter needs points (not `mark="density"`); a point's series comes from
  `series`, with wide data from the column in the scatter's `y`.

**Stacked areas and streamgraph.** `<lines stack>` piles the series up, in data order from
the bottom; every band in its colour from `--ax-series`, thin lines in the background colour
between them, legend as for curves. The data stays the same (long or wide).

```html
<lines data="generation" x="month" y="gwh" series="source" stack></lines>
<lines data="generation" x="month" y="gwh" series="source" stack="percent"></lines>
<lines data="generation" x="month" y="gwh" series="source" stack="wiggle" labels="inside" highlight="Solar" y-label="GWh"></lines>
```

| Form | Baseline | y axis |
|---|---|---|
| `stack` | 0, straight segments | the sum; `range` applies |
| `stack="percent"` | 0, each x normalised to 100 % | 0 to 100 %, title "Share" (`y-label` changes it) |
| `stack="wiggle"` | minimised wiggle (Byron and Wattenberg), the river centred; smoothed with a monotone cubic that never overshoots, so no band gets negative | none: a scale bar on the right ("1000 GWh", one or a few tick steps; the unit is `y-label`, otherwise the `y` column) |

- **Order:** `stack` and `percent` keep the data order. `wiggle` orders inside out: by the x of
  each series' peak, the earliest innermost, the following ones alternately above and below
  (the lighter side first).
- **x values:** all series are sampled at the union of their x values. Within its own x range a
  series is interpolated linearly; before its first and after its last x it counts 0. Several
  rows per x are averaged as for curves.
- **Combinations:** negative values count 0 (warning). `band` is ignored (warning), `fill` is
  implied, `range` only applies to `stack`. `density` with `stack` stacks the densities.
  `highlight` paints that band in the accent colour and the rest in `--ax-faint`.
- **Morph** `<lines>` ↔ `<lines stack>` (same `data`, same `morph`): the curves rise onto the
  running totals while the y axis rescales, then the bands fill in below them and the curves
  give way. Backwards the other way round.
- **Morph** between the stack forms (`stack` ↔ `percent` ↔ `wiggle`): the band edges glide,
  the axis fades between the forms; for `wiggle` the bands may change order on the way.
  Names inside move with their bands.
- In print and export as vectors, always fully drawn.
- Example: `examples/tour/` in the framework repo, section "Curves".

## Diagrams: `<diagram>`, `<box>`, `<arrow>`

Boxes sit on a grid, arrows connect them. You decide the positions; there is no auto-layout.
Arrows dock onto the edge of their boxes by themselves.
For moving dots on an arrow (`dots`) or a diagram with a runner (`walk`, `tape`,
`step`), see the [content library](#content-library).

```html
<slide>
  <h1>From grain to bread</h1>
  <diagram grid="8 3">
    <box name="grain" at="0 1 2 1">Grain</box>
    <box name="flour" at="3 1 2 1">Flour</box>
    <box name="bread" at="6 1 2 1" class="accent">Bread</box>
    <arrow from="grain" to="flour">mill</arrow>
    <arrow from="flour" to="bread">bake</arrow>
  </diagram>
</slide>
```

**`<diagram>`**: fills the free space of the slide like an image (below the title, in a
`split` column or in an `at` box). The grid is scaled uniformly and centred; the cells stay
square.

| Attribute | Effect |
|---|---|
| `grid="8 3"` | grid: columns and rows. Without it, just large enough for all boxes. The whole grid is centred, not the boxes: empty columns on the right therefore push the diagram to the left. For a build-up over several slides set the same `grid` on all of them, otherwise the scale changes. |
| `morph="name"` | morph with the diagram of the same name on the neighbouring slide, box by box (see below) |
| `show-grid` | shows grid lines with numbers, as an aid for placement. Remove before the talk. |

**`<box>`**: a box, direct child of `<diagram>`. Content is arbitrary HTML, usually a word.
The text is 42 px (three quarters of the slide text) and wraps inside the box. **It keeps that
size when the diagram is scaled down** (in an `at` box, a `split` column, a large `grid`):
only the boxes shrink. Text that no longer fits is cut off at the box edge, and the export
warns about it. Rule of thumb: cells of at least about 110 px (the diagram's width divided by
its grid columns); see Layout recipes. A box with `shape="none"` has no frame and does not cut
its text off; text reaching far past it is reported too, since it may run into arrows.

| Attribute | Effect |
|---|---|
| `at="x y w h"` | position in **grid cells**: column, row, width, height, from the top left starting at 0. Fractions work (`at="3.5 1 2 1"`). `at="x y"` is one cell in size. Required. |
| `name="dough"` | name that arrows refer to and by which the box is recognised on the neighbouring slide. Do not use `id`. |
| `shape="round"` | shape: `rect` (default), `round` (rounded), `circle` (ellipse inside the box), `none` (text only) |
| `fill` | filled instead of outlined |
| `double` | double outline: a second line just inside the first, in the same colour (say for the accepting state of a state machine). Works with `rect`, `round` and `circle`, also together with `fill`; no effect with `shape="none"`. |
| `class="accent"` / `class="muted"` | accent colour / toned down (paler border and text); `accent-2` for the second accent colour |

Boxes keep a small distance from the grid lines, so two boxes in neighbouring cells do not
touch. For an arrow with a label between them, leave a free cell.

**`<arrow>`**: an arrow, direct child of `<diagram>`. The content is the label (leave empty
for none). It sits above horizontal and to the right of vertical arrows, beyond the apex of
a bent arrow and beyond a loop.

| Attribute | Effect |
|---|---|
| `from="flour" to="dough"` | start and end: `name` of a box or a grid point `"x y"` (say `from="0 2.5"` for an arrow coming in from the left). Required. The same box in both: a loop (see `loop`). |
| `route="hv"` | routing: `straight` (default), `hv` (first horizontal, then vertical, one bend), `vh` (first vertical, then horizontal) |
| `via="3.5 4.5; 3.5 0.5"` | waypoints (grid points, separated by `;`), say for a return arrow around other boxes. Takes precedence over `route` and `bend`. |
| `bend="0.25"` | curved arrow: a circular arc instead of the straight line. The number is how far the middle of the arc stands off the straight line, as a fraction of the distance between the two ends: `0.15` is a shallow bow, `0.25` a clear one, `0.5` a half circle; values beyond `1` or `-1` count as `1` or `-1`. Positive bends to the **left of the direction of the arrow** (upwards for an arrow running to the right), negative to the right. Takes precedence over `route`. |
| `loop="above"` | only with the same box in `from` and `to`: on which side of the box the loop sits: `above` (default, also without the attribute), `below`, `left`, `right`. |
| `head="both"` | heads: `end` (default), `both`, `none` (plain line) |
| `dashed` | dashed |
| `flip` | label on the other side: below or to the left of a straight arrow, on the inner side of a bent arrow, in the middle of a loop (there only a symbol fits) |
| `class="accent"` / `class="muted"` | accent colour / toned down; `accent-2` for the second accent colour |

- `straight` is straight: if two boxes sit side by side (their rows overlap), the arrow runs
  horizontally, one above the other vertically, otherwise diagonally from centre to centre.
  For clean right angles put boxes on the same row or column, or use `hv`/`vh`.
- **Several arrows on one side of a box** (one source, several targets, or the other way round)
  are spread evenly over that edge, in the order of their counterparts, so they do not cross;
  each stays straight (or keeps its `bend`). This only happens when all arrows on that side
  either leave the box or all arrive at it, and lead to at least two different boxes. A side
  with arrows in both directions (a cycle) and a side with a single arrow dock as described
  above. Arrows with `via`, `route="hv"`/`"vh"`, a loop or an end on a grid point are never
  moved and do not count for the spread.
- **Docking a single arrow by hand.** To take one arrow out of the spread or to fix where it
  docks, give it something explicit; the other arrows of that side are then spread without it:
  - `via="x y"` with one waypoint: the arrow leaves the box from its centre towards the
    waypoint, then runs on to the other end (a waypoint level with the middle of the box
    makes it leave horizontally).
  - an end on a grid point instead of the box name, say `from="3 2.25"`: the arrow starts
    exactly there (put the point on the edge of the box, for example on the grid line beside
    it). For the morph the arrow is then a different arrow from `from="src"`; use the same
    point on the neighbouring slide.
  - `route="hv"` or `route="vh"` for a right-angled elbow.
- Lines run straight through; they do not avoid other boxes. Where that is needed, use `via`
  or `bend`.
- **Curved arrows, loops, double outline**, say for a state machine:

  ```html
  <diagram grid="10 5">
    <box name="locked" at="2 1.75 2 2" shape="circle" double>Locked</box>
    <box name="unlocked" at="6 1.75 2 2" shape="circle">Unlocked</box>
    <arrow from="0.5 2.75" to="locked"></arrow>
    <arrow from="locked" to="unlocked" bend="0.25">coin</arrow>
    <arrow from="unlocked" to="locked" bend="0.25">push</arrow>
    <arrow from="locked" to="locked" loop="above">push</arrow>
    <arrow from="unlocked" to="unlocked" loop="above">coin</arrow>
  </diagram>
  ```

  - A pair of opposite arrows (`a` to `b` and `b` to `a`) gets the **same** `bend` on both:
    since the side counts from each arrow's own direction, the two bow apart into a lens and
    do not overlap. Two arrows in the same direction take opposite signs (`0.3` and `-0.3`).
  - A bent arrow runs between the same two points as the straight one would and leaves each
    box where the arc crosses its outline, with the usual small gap. The arc does not avoid
    other boxes.
  - A loop is a circle outside the box that dips into its outline, drawn clockwise (above:
    out on the left, back in on the right). Its size follows the box (radius 0.3 of the
    shorter side, at least 0.36 grid cells), so it needs about one free cell on that side,
    plus room for the label. `bend`, `via` and `route` have no effect on a loop.
  - The start arrow of a state machine is an arrow from a grid point (`from="0.5 2.75"`).
  - `export.py` and the browser console warn about a `bend` that is not a number, an unknown
    `loop` side, `loop` on an arrow between two different boxes, and `bend` next to `via`.
- **Morph:** two diagrams with the same `morph` on consecutive slides morph box by box. Boxes
  with the same `name` (without `name`: with the same text) glide to their new place and
  change colour and size; new boxes fade in, disappearing ones out. Arrows count as the same
  arrow if `from` and `to` are the same, and stay attached to their boxes on the way. This is
  how you build up a diagram over several slides: each slide repeats the whole diagram and
  adds or highlights something. A straight arrow that gets a `bend` on the next slide bends
  smoothly into the arc (and back); loops move with their box; a `double` outline that is new
  fades in.
- Formulas in boxes and as arrow labels: `<tex>` (see Formulas), or Unicode as in text
  (`<i>x</i>²`, `.serif`).
- Example: `examples/tour/` in the framework repo, section "Boxes and arrows" (the turnstile
  for bends, loops and the double outline).

## Tables: `<table>` and `<datatable>`

Small tables are written as a normal HTML `<table>` with `<tr>`, `<th>`, `<td>`. Tables are
the one place with smaller type, because rows of numbers need space. Columns that contain only
numbers are right-aligned automatically. Do not set borders, colours or widths yourself.

Larger tables come from `<data>` (see Scatter plots) as a `<datatable>`:

```html
<datatable data="tours" filter sort="distance_km desc" rows="12"
  columns="name = Tour, region = Region, distance_km = Distance in km"></datatable>
```

| Attribute | Effect |
|---|---|
| `data="tours"` | which data (required) |
| `columns="name = Tour, distance_km = Distance in km"` | columns in this order, comma-separated; `= Title` renames the column in the header row. Without it, all columns. |
| `sort="distance_km desc"` | initial sort, `asc` (default) or `desc`. Clicking a column title re-sorts during the talk, a second click reverses. |
| `rows="12"` | show at most this many rows. Without it, all; if they do not fit on the slide, the table scrolls with the mouse wheel. |
| `where="region = Alps"` | only rows for which all conditions hold (as with `<scatter>`) |
| `highlight="W039, W067"` | these rows (values of the `key` column) in the accent colour |
| `filter` | shows a **filter field** above the table. `filter="Summer"` pre-fills it. |

- **Filter field:** typing filters immediately. Several words must all occur in the displayed
  cells (case-insensitive). A condition such as `Distance in km > 20` or `distance_km > 20`
  filters by value; column name or column title both work, decimal comma too. Below the table
  it says how many rows match (`40 of 300`).
- While the filter field has focus, the keys belong to it. **Esc** gives them back to the
  talk (the filter stays). **PgUp/PgDn** (clicker) always page. On a slide change the field
  loses focus.
- Sorting and filtering do not change the width of the table: the column widths follow all
  rows, not only the displayed ones.
- Numbers follow the page's `lang` attribute (`lang="en"`: 1,234.5; `lang="de"` on `<html>` for the decimal comma: 1.234,5; English if
  `lang` is missing), per column with the same number of decimal places (at most three).
- Every row carries `data-key` with the value of the `key` column (without `key`: the row
  number), for custom CSS or effects modules.
- Example: `examples/tour/` in the framework repo, section "Tables".

## Joining tables: `<join>`

`<join>` shows how several tables are joined, in three steps with a morph in between. The
tables hang together as a chain: one row of the upper table belongs to several rows of the
lower one (one house has several visits, one visit has several rows of loot).

```html
<data id="houses" key="house">…</data>
<data id="visits" key="visit">…</data>        columns: visit, house, costume
<data id="loot">…</data>                      columns: visit, kind, amount (long)

<slide><join morph="j" step="sources" tables="houses = Houses, visits = Visits, loot = Loot"
  on="house, visit" pivot="kind amount"></join></slide>
<slide><join morph="j" step="joined" …same attributes…></join></slide>
<slide><join morph="j" step="wide" …same attributes…></join></slide>
```

| Step | Picture |
|---|---|
| `step="sources"` | the tables side by side, with their name above (default) |
| `step="joined"` | JOIN: one row per row of the last table, the columns of the upper ones copied in |
| `step="wide"` | pivot: one row per row of the second-to-last table, one column per name from the name column |

| Attribute | Effect |
|---|---|
| `tables="houses visits loot"` | the `<data>` from top to bottom (required, at least two). With commas they can be renamed for the heading: `tables="houses = Houses, visits"` |
| `on="house, visit"` | per pair of tables the joining column. If it is named differently below: `on="house = house_id, visit"`. Without it, the `key` column of the upper `<data>` |
| `pivot="kind amount"` | name column and value column for `step="wide"`. Several values for the same name are summed (text: joined with commas) |
| `columns="house = House, kind = Kind"` | as with `<datatable>`: selection, order, titles. Applies to the long and the wide table; the titles also in the source tables. New columns from the pivot sit where the name column is named (otherwise at the end) and can be renamed individually (`Choc = Chocolate`) |
| `where="kind != Lollipop"` | only rows of the long table for which all conditions hold (column names of the long table) |
| `highlight="H1"` | rows with this key in the accent colour, in all steps (in the sources also the rows they come from) |
| `left` | LEFT JOIN: rows of a lower table without a partner in the table above are kept (default: dropped, inner join). See below |
| `duration="5000"` | duration of the morph between two steps in ms (on either of the two slides, the larger value wins). Default: three times the deck's `speed` |
| `morph="name"` | morph with the `<join>` of the same name on the neighbouring slide (same `tables`) |

- **Morph** (in both directions, also across one step):
  - `sources` → `joined`: one wave per table, the lowest first. The rows of the lowest table
    glide into place. Then each table above copies its cells into all rows they belong to (one
    cell fans out into several rows). Where two keys meet, they briefly light up. Waiting
    tables step back until it is their turn.
  - `joined` → `wide`: row by row of the wide table: the values fly into their column, the
    names into the header row, duplicate header data merges.
  - Backwards the same motion runs in reverse. Two slides in the same step (say only
    `highlight` differs) morph in the normal time.
- **Type:** all steps have the same font size: at most that of tables (0.6 em), otherwise as
  large as lets the largest step fit. Below 16 px there is a warning; then shorten
  `where`/`columns`. Roughly 20 rows and 8 to 10 short columns fit on a slide with a heading.
- All steps sit on the same header row, so the wide table sits at the top if it is shorter.
- **Rows without a partner above:** without `left` they are dropped (inner join), in every
  step after `sources`. With `left` they stay (LEFT JOIN): the columns of the tables above
  remain empty, and the key that found no partner shows its own value in `--ax-muted` (also in
  the source table it comes from), so you can point at it ("this visit has no house").
  `highlight` on such a key works as usual. In the morph the row glides like the others; the
  empty copies have nothing to fly. In `step="wide"` a row whose partner is missing above the
  pivot table keeps its group as usual; rows that miss the row directly above the pivot table
  get one row per unknown key at the end of the wide table, the columns above empty and the key muted.
- Key columns in `--ax-accent-2`,
  numbers right-aligned, formatted after the page's `lang` attribute (en: 1,234.5; `lang="de"` on `<html>`: 1.234,5; English
  if `lang` is missing), rules as in tables. In print every step as vectors.
- Example: `examples/tour/` in the framework repo, section "Joining tables".

## Confusion matrix and Sankey: `<matrix>` and `<sankey>`

Both show how well something is recognised: actual classes against predicted ones. The data is
wide as with `<bars>`: one row per actual class, one column per predicted class, the count in
the cells. Both tags read the same data and morph into each other: every cell of the matrix
becomes its band in the Sankey.

```html
<data id="costumes" key="actual">
actual,Witch,Vampire,Ghost,Pumpkin
Witch,52,9,3,1
Vampire,11,34,4,1
Ghost,2,6,27,0
Pumpkin,1,0,2,17
</data>

<matrix morph="k" data="costumes" label="actual" x-label="recognised as" y-label="actual"></matrix>
<matrix morph="k" data="costumes" label="actual" norm="row" x-label="recognised as" y-label="actual"></matrix>
<sankey morph="k" data="costumes" label="actual" x-label="recognised as" y-label="actual"></sankey>
<sankey morph="k" data="costumes" label="actual" color="correct" x-label="recognised as" y-label="actual"></sankey>
```

**`<matrix>`**: square cells, row names on the left, column names at the top (long ones
rotate by 45°), the number in every cell. Fills the free space like an image.

**`<sankey>`**: actual classes on the left, predicted ones on the right, one bar (node) each
with name and sum; one band per cell, as wide as the count. Empty cells have no band.

| Attribute | Effect |
|---|---|
| `data="costumes"` | which data (required) |
| `label="actual"` | column with the names of the actual classes. Without it the `key` column of the `<data>` |
| `of="Witch Vampire Ghost"` | the columns of the predicted classes, in this order (like `stack` in `<bars>`, commas allowed). Without it all numeric columns |
| `x-label="recognised as"` | title of the predicted classes: above the matrix columns, above the right nodes in the Sankey. Default: none |
| `y-label="actual"` | title of the actual classes: left of the matrix (rotated), above the left nodes in the Sankey. Default: the name of the `label` column; `y-label=""` hides it |
| `highlight="Vampire"` | highlight these rows (names, comma-separated). Matrix: the other rows recede. Sankey: their bands and their node in accent colour, the rest grey |
| `values="off"` | no numbers (matrix: in the cells, Sankey: at the nodes); `values="1"` shows one decimal place |
| `duration="5000"` | duration of the morph between matrix and Sankey in ms (on either of the two slides, the larger value wins). Default: three times the deck's `speed` |
| `morph="name"` | morph with the `<matrix>` or `<sankey>` of the same name on the neighbouring slide (same `data`) |

Only `<matrix>`:

| Attribute | Effect |
|---|---|
| `norm="row"` | shares instead of counts, in percent: `row` per row (how much of a class goes where), `col` per column (what a prediction consists of), `all` against everything. Default `none` (counts) |
| `cmap="viridis"` | colormap of the cells, all forms as with `<scatter>`: built-in name, JSON file (`cmap="assets/mine.json"`), own stops (`cmap="#000 #d00"`), `cmap="accent"` (background to accent, `accent_r` reversed). Default: the skin's |

Only `<sankey>`:

| Attribute | Effect |
|---|---|
| `color="class"` | colour per actual class from `--ax-series` (default). A right node gets the colour of the row with the same name |
| `color="correct"` | correctly recognised (row and column have the same name; if none match, the diagonal, but only with as many rows as columns) in accent colour, errors grey. Without matching names and not square (say 3 houses × 6 kinds) there is no "correct": everything grey and a warning, then use `color="class"` |

- **Colours:** matrix cells after the skin's colormap (`--ax-cmap`): with
  counts and `norm="all"` against the largest cell, with `row`/`col` against 100 %. A row with
  60 % therefore does not look perfect. Numbers light or dark, whichever gives more contrast.
- **Morph** (in both directions):
  - `<matrix>` → `<sankey>`: first the column names glide to the right to their nodes (which
    stand ready, empty). Then row by row: each cell becomes as narrow as its band (a zero
    disappears in the process). Its ends run to the nodes, and the cell bends into the band.
    The row name glides along to the left node. The numbers in the cells fade out, the right
    nodes fill up and count along. Backwards the same motion in reverse.
  - `<matrix>` ↔ `<matrix>`: values and colours glide, `norm` changes the numbers by
    crossfade, numbers of the same kind count along.
  - `<sankey>` ↔ `<sankey>`: `color`, `highlight` and values glide.
  - Cells or classes on only one side (different `of`) fade out or in.
- More than 5 classes with `color="class"`: warning, the colours repeat. Roughly 8 to 10
  classes fit on a slide.
- In print and export as vectors.
- Example: `examples/tour/` in the framework repo, section "Confusion matrix and Sankey".

## Sets: `<venn>` and `<upset>`

Who belongs to which sets, and how many to which combination? The data has **one row per
element** and one column per set with 0 or 1 (also `yes`/`x`/`true`; empty counts as 0). Both
tags read the same data and morph into each other: every region of the Venn diagram becomes
its bar in the UpSet plot.

```html
<data id="kids" src="assets/kids.csv" key="kid"></data>
<!-- kid,age,Sweet,Sour,Costume
     K001,5,1,0,1 ... -->

<venn morph="m" data="kids" sets="Sweet Sour Costume"></venn>
<upset morph="m" data="kids" sets="Sweet Sour Costume"></upset>
<upset morph="m" data="kids" sets="Sweet Sour Costume" sort="degree" highlight="Sour"></upset>
```

Counting is **exclusive**: a kid with Sweet and Costume counts only in the region "Sweet and
Costume, not Sour". The numbers of all regions together add up to the elements that are in at
least one set. Rows in no set at all do not appear.

**`<venn>`**: schematic, not area-proportional (the numbers carry the size): two circles side
by side or three in a triangle, the number in every region, the set names outside. Each set
lightly tints its circle with its colour from `--ax-series`; overlaps become stronger. At most
3 sets; with more, `<venn>` reports an error; `<upset>` exists for that.

**`<upset>`**: at the top one bar per combination (only combinations with at least one
element), the number above it. Below, the dot matrix: one row per set; filled dots show which
sets the bar means. On the left the size of each set as a bar in its colour. Also works with
more than three sets (up to 10; with more than about 20 combinations it gets tight).

| Attribute | Effect |
|---|---|
| `data="kids"` | which data (required) |
| `sets="Sweet Sour Costume"` | the columns of the sets, in this order (required; commas allowed, like `stack` in `<bars>`) |
| `value="count"` | data already counted: one row per combination, the column names the count |
| `where="age >= 10"` | only matching rows (as with `<scatter>`) |
| `highlight="Sour"` | highlight regions or bars that lie in this set; `Sweet & Costume` means: in both (possibly also in others). Several comma-separated. The rest recedes |
| `values="off"` | no numbers; `values="1"` shows one decimal place |
| `duration="5000"` | duration of the morph between `<venn>` and `<upset>` in ms (on either of the two slides, the larger value wins). Default: three times the deck's `speed` |
| `morph="name"` | morph with the `<venn>` or `<upset>` of the same name on the neighbouring slide (same `data`, same `sets`) |

Only `<upset>`:

| Attribute | Effect |
|---|---|
| `sort="desc"` | bars by size, the largest on the left (default) |
| `sort="degree"` | first by number of sets (single sets on the left), then by size |

- **Morph** (in both directions):
  - `<venn>` → `<upset>`: the diagram moves into the free corner at the top left and shrinks.
    Then region by region (in the order of the bars) flies to its bar and becomes it; the
    number rides along to the tip of the bar. Empty regions fade out. Then each circle falls
    into the bar of its set below, the name glides along, and the dot row of this set fades in.
    Backwards the same motion in reverse.
  - `<venn>` ↔ `<venn>`: colours glide (`highlight`), numbers count (`where`).
  - `<upset>` ↔ `<upset>`: bars glide to their new place (`sort`), grow or shrink (`where`),
    combinations on only one side fade out or in.
- In print and export as vectors.
- Example: `examples/tour/` in the framework repo, section "Sets: Venn and UpSet".

## Radar and histogram: `<radar>` and `<histogram>`

**`<radar>`** (spider chart) compares a few things across several attributes. The data is wide
as with `<bars>`: **one row per polygon, one column per axis**.

```html
<data id="scores" key="costume">
costume,year,Scary,Comfy,Cheap,Crafting,Recognisable
Witch,2024,6,7,6,5,9
Vampire,2024,8,4,5,3,8
Witch,2025,7,6,5,6,9
</data>

<radar morph="r" data="scores" where="year = 2024" range="0 10"></radar>
<radar morph="r" data="scores" where="year = 2025" range="0 10" highlight="Witch"></radar>
```

| Attribute | Effect |
|---|---|
| `data="scores"` | which data (required) |
| `label="costume"` | column with the name of each polygon. Default: `key` of the data |
| `of="Scary Comfy Cheap"` | the axes, in this order clockwise from 12 o'clock (commas allowed). Default: all numeric columns except those named by `where`. At least 3 |
| `range="0 10"` | value range from the centre to the outer ring. Default: 0 to the next round number |
| `where="year = 2025"` | only matching rows (as with `<scatter>`) |
| `highlight="Witch"` | highlight a polygon (accent colour, stronger fill, on top), the rest recedes. Several comma-separated |
| `morph="name"` | morph with the `<radar>` of the same name on the neighbouring slide |

- Rings and spokes in `--ax-faint`, ring values along the top spoke. Polygons after
  `--ax-series` (a row keeps its colour across `where`), lightly filled. From two polygons on,
  a legend sits on the right. More than 5 polygons: warning.
- **Morph** `<radar>` ↔ `<radar>` with the same axes: values glide, rings move with the value
  range, rows on only one side shrink into the centre or grow out of it, colours glide
  (`highlight`). Different axes: no morph (crossfade).

**`<histogram>`** shows how raw data is distributed: the engine forms the bins itself. The data
has **one row per value**.

```html
<data id="bags" src="assets/bags.csv" key="kid"></data>
<!-- kid,grams,age
     K001,190,5 ... -->

<histogram morph="h" data="bags" x="grams" x-label="Grams per bag" y-label="Kids"></histogram>
<histogram morph="h" data="bags" x="grams" where="age >= 10" values></histogram>
```

| Attribute | Effect |
|---|---|
| `data="bags"` | which data (required) |
| `x="grams"` | the column with the values (required) |
| `bins="12"` | number of bins. Default: from the number of values (5 to 30). Without `range` the bins start and end on round numbers, so the count is approximate |
| `range="100 700"` | range of the bins; with `bins` exactly that many equally wide bins. Values outside are missing (warning) |
| `where="age >= 10"` | count only matching rows. The bins come from **all** rows, so they stay the same while filtering |
| `values` | count above each column (`values="off"` or omitted: none) |
| `x-label="Grams"`, `y-label="Kids"` | axis titles. Default: x the column name, y none |
| `morph="name"` | morph with the `<histogram>` of the same name on the neighbouring slide |

- Vertical columns without gaps (2 px joint) in the first colour from `--ax-series`, axes as
  with `<bars orient="v">`, the bin edges labelled below (with narrow bins every second etc.).
- **Morph** `<histogram>` ↔ `<histogram>`: columns grow and shrink in place (`where`), the
  count axis glides along. With different bins (`bins`, `range`) the columns glide one after
  another into their new width; that looks tidy but says less.
- In print and export as vectors.
- Example: `examples/tour/` in the framework repo, section "Radar and histogram".

## Dendrogram: `<dendrogram>`

A **dendrogram** shows the result of hierarchical clustering: which things join first and at
which height (distance). The data is not in `<data>` but as **Newick text inside the tag**:
parentheses for the groups, `Name:length` for every branch, semicolon at the end.

```html
<dendrogram morph="sweets" y-label="Distance" cut="0.6">
  (((Gummy bear:0.12,Wine gum:0.12):0.23,Liquorice:0.35):0.3,
   (Chocolate:0.15,Caramel:0.15):0.3);
</dendrogram>
```

| Attribute | Effect |
|---|---|
| `orient="v"` | `v`: root at the top, leaves at the bottom with names below (default). `up`: root at the bottom, leaves at the top with names above (grows like a tree). `h`: root on the left, leaves on the right with names beside them |
| `cut="0.6"` | dashed cut line at this height; the subtrees below it are the clusters and each gets a colour from `--ax-series` (from left to right). Without `cut` the whole tree is in `--ax-line` |
| `highlight="Lollipop, Sherbet"` | highlight leaves: name and the path to the root in the accent colour, the other names muted |
| `y-label="Distance"` | title of the height axis (with `orient="h"` it lies at the bottom). Default: none |
| `morph="name"` | morph with the `<dendrogram>` of the same name on the neighbouring slide |

- **Newick:** `(A:0.2,B:0.2):0.5` is a node with children A and B (branch lengths 0.2) and
  its own branch of length 0.5 upwards. If a length is missing, 1 applies. The leaves are in
  the order of the text. Names may contain spaces and non-ASCII letters; with a comma,
  parenthesis or colon in the name, put it in single quotes (`'Sweet, sour'`). Names of inner
  nodes (`(A,B)inner:1`) are allowed but not drawn. An error in the text is reported with the
  character position.
- **Heights:** all leaves stand on the baseline (height 0); a node sits at the height of its
  longest path downwards. In a tree from a clustering all paths are equally long; if they are
  not (by more than one per mille of the node height, so rounding to two or three digits does
  not matter), there is a warning, but it is drawn anyway.
- From `scipy` the text comes like this: print `to_tree(linkage)` recursively, for every node
  `(child1,child2):length` with `length = dist(parent) - dist(node)`, leaves as `name:dist(parent)`.
- Names below the leaves stand upright as long as they fit between the leaves, otherwise
  rotated by 90°. The height axis in `--ax-faint` with values in `--ax-muted`.
- **Morph** `<dendrogram>` ↔ `<dendrogram>`: the edges glide with their leaves (an edge
  belongs to the set of leaves below it). Edges that exist on only one side retract into their
  parent node and fade out. Names, cut line and axis glide along; also between `orient="v"`,
  `up` and `h`.
- In print and export as vectors.
- Example: `examples/tour/` in the framework repo, section "Dendrogram".

## Colours and themes

Use only these variables:

| Variable | Meaning |
|---|---|
| `var(--ax-bg)` | background |
| `var(--ax-fg)` | text |
| `var(--ax-muted)` | muted text |
| `var(--ax-line)` | lines, outlines |
| `var(--ax-faint)` | very restrained lines, helper grids |
| `var(--ax-accent)` | the accent colour |
| `var(--ax-accent-2)` | the second accent colour, even more sparingly (keys in `<join>`) |
| `var(--ax-stroke)` | default stroke width (4px) |
| `--ax-panel-smoke-…`, `--ax-panel-milk-…`, `--ax-panel-glass-…` (`-tint`, `-density`, `-image`, `-filter`, `-border`, `-radius`, `-shadow`, `-fg`, `-muted`; `--ax-panel-glass-halo`) | look of `.smoke`, `.milk` and `.glass`, the same in dark and light (see Panels over pictures). Set by the engine (density and text colours) and the skin (material), in a plain `:root`. A slide may read `var(--ax-panel-milk-tint)` and the like (a label on a panel), never set them |
| `var(--ax-panel-accent)` | the skin's accent made legible on a panel: lighter on `smoke` and `glass`, darker on `milk`. Set by the engine on the panel; read it inside one |
| `--ax-grain`, `--ax-clear` | a fine grain (a tiled noise picture) and an empty background layer, for a skin's panel layers and grounds |
| `--ax-series` | colours of the series in `<bars>`, the segments in `<pie>` and the classes in `<sankey>`, set by the skin per theme (accent, darker accent, then greys). Read by the engine; do not use in slides yourself |
| `--ax-cmap` | colormap of `<scatter>` and `<matrix>` without `cmap`: a colormap name (`ax-teal`, `plasma`, `_r` reversed) or a list of hex stops, low to high (`#c4efe8, #2fae9d, #123c37`). Set by the skin per theme; read by the engine |
| `--ax-grade` | palette that `<img grade>` matches photos toward: `#hex share, …` (a missing share counts 1). Set by the skin per theme; read by the engine |
| `--ax-texture-chapter`, `--ax-texture-title`, `--ax-texture-quote` | the texture of `<slide type="chapter">`, `"title"` and `"quote"`: `accent`, `neutral` or unset (no texture). `slate` sets only `--ax-texture-chapter: accent`. Set by the skin per theme (see Slide types) |
| `--ax-texture-accent`, `--ax-texture-neutral` | the two texture ramps, four colours each from shadow to highlight. Set by the skin, for dark and light at once (in a plain `:root`) or per theme (in the theme blocks) |
| `--ax-texture-params` | the skin's own texture scene: pattern (`kind`) and parameters, the syntax of `<deck texture-params>` (see Texture). Set by the skin, in `:root` or per theme |
| `--ax-axis` | colour of the axis lines, baselines and ticks of `<scatter>`, `<bars>`, `<histogram>`, `<lines>` and `<dendrogram>`; unset, they take `--ax-line`. Grid lines are `--ax-faint`. Set by the skin per theme (a skin may draw its axes as quietly as its grid); read by the engine |
| `--ax-shadow` | drop shadow under scatter points, or `none` (see `shadow` under Scatter plots). Set by the skin per theme |
| `--ax-ink`, `--ax-ink-style`, `--ax-ink-width` | the ink drawn during the talk (D, S; see Keys during the talk): its colour (unset: the slide's `--ax-accent`), its look (`pen`, unset; `marker`, `glow`, `chalk`, `pencil`) and its width in slide px (unset: the look's own, pen 6, marker 26, glow 7, chalk 12, pencil 4). Read on the slide, so the text colours of a textured slide may set an ink of their own. Set by the skin per theme |
| `--ax-slide-spacing` | `grid`: the slide spacing is rounded up to whole steps of `--ax-snap` (see Skins, "A drawing grid"); unset: off. Set by the skin in `:root`; read by the engine |
| `--ax-slide-clip` | `slide` (default) or `window`: where slides clip on screen, at their own edge or at the window edge (see Skins, "The bleed"). Set by the skin, in `:root` or per theme; read by the engine |
| `--ax-bleed-x`, `--ax-bleed-y`, `--ax-bleed` | set by the engine on the stage: the width of the strips beside the slide (x) or above and below it (y) when the screen is not 16:9, in slide px, and the larger of the two; `0px` on paper and in `?edit`. For a skin's decoration that reaches to the window edge. Do not set yourself |
| `--ax-slide-period` | set by the engine on the stage: the slide pitch along the flow in slide px (the slide, `gap` and the bleed on both sides; along y in a column), the same as `--ax-texture-period`; kept current on resize and on skin and flow switches; on paper and in `?edit` the slide's own length (`1920px`, `1080px` in a column). For a skin whose decoration repeats per slide (see Skins). Do not set yourself |
| `--ax-ramp-0` to `--ax-ramp-3` | set by the engine on `accent` and `neutral` textured slides, on the HUD while such a slide is current, and on `.ax-texture-css`: the slide's texture ramp, shadow to highlight. Read by skins, do not set yourself |
| `--ax-texture-x`, `--ax-texture-y`, `--ax-texture-period`, `--ax-texture-slide-x`, `--ax-texture-slide-y` | set by the engine on `.ax-texture-css` (`kind css`): pattern origin following the parallax, slide spacing, the first slide's left and top edge in the element (see Skins, "A texture drawn in CSS"). Do not set yourself |
| `--ax-flow` | `row` (default) or `column`: the slides left to right or top to bottom, paging moves the camera sideways or down (see Skins, "Which way the slides lie"). Set by the skin, in `:root` or per theme; read by the engine, which marks `<html data-ax-flow>` |
| `--ax-progress` | set by the engine on the HUD (`.ax-stage > .ax-hud`, and each page's `.ax-print-hud`): the share of the talk done, `0` on the first slide to `1` on the last, the width of the progress bar. For a skin that draws the bar itself. Do not set yourself |
| `--ax-block-rule`, `--ax-definition-rule`, `--ax-theorem-rule`, `--ax-proof-rule`, `--ax-block-bg`, `--ax-theorem-style`, `--ax-qed` | look of the blocks (see Blocks): width of the rule at the left (default `--ax-stroke`), its colour per kind (`--ax-muted`, `--ax-accent`, `transparent`), background (`transparent`), font style of a theorem's body (`italic`), fill of the end mark (`currentColor`; `transparent` gives an open box). Unset, they follow the colours of the slide. Set by the skin, in `:root` or per theme |
| `--ax-transition`, `--ax-turn-out`, `--ax-turn-hold` | the skin's default kind of slide change (`travel`, `stay`, `cut`), the wait before a cut and the hold for its own effect (see Skins, "An effect during the slide change"). Set by the skin, in `:root` or per theme; read by the engine |
| `--ax-turn-ms`, `--ax-turn-seed` | set by the engine while a slide change is marked, for the skin's effect: length of the mark in ms, a random number 0 to 1 per change. Do not set yourself |
| `--ax-quote-font`, `--ax-quote-size`, `--ax-quote-weight`, `--ax-quote-style`, `--ax-quote-mark`, `--ax-quote-mark-font`, `--ax-quote-mark-size`, `--ax-quote-mark-color`, `--ax-cite-font`, `--ax-cite-style` | look of `<slide type="quote">` (see Slide types): font, size (`1.2em`), weight (`300`) and style (`normal`) of the `<blockquote>`; the opening mark as CSS content (`"\201C"`, a curly opening quote, `none` for none), its font (`--ax-serif`), size (`2.6em`) and colour (`--ax-accent`); font and style of the `<cite>`. Unset, the base look of `alexplain.css`. Set by the skin, in `:root` or per theme |
| `--ax-ambient`, `--ax-ambient-spread`, `--ax-ambient-blur`, `--ax-ambient-saturate`, `--ax-ambient-lift` | glow of `<img ambient>`: opacity right at the picture, reach into the background, smoothing of its colours along the edge, colour boost, share by which its colours move toward the lightness of the background (in `slate`: 0.55, 320px, 120px, 1.2, 0.2; in its light defaults 0.5, 320px, 120px, 1.4, 0.7, pastel on white). Set by the skin per theme; a talk may override them, see below |

Dark and light are properties of a skin, not a switch of their own: a skin is either dark or
light (`skin="paper-dark"`, `skin="paper-light"`, see Skins), and the engine marks it on
`<html data-ax-theme="dark|light">`. The colours change only with the skin. The default skin
`slate` is dark; its light values stay in `alexplain.css` as the defaults a light skin builds on:

| Theme | Look | Colormap |
|---|---|---|
| `dark` | `slate`: white on mid slate grey, accent turquoise | `ax-teal` |
| `light` | defaults of light skins (what a partial light skin leaves out): slate text on white, accent dark teal, slate greys | stops from pale turquoise to deep teal |

A colormap that follows every skin: `cmap="accent"` on `<scatter>` or `<matrix>`
runs from `--ax-bg` to `--ax-accent` (see "Colormaps" under Scatter plots).

### Texture on section slides

Use the skin's default for a chapter. If the background looks different live and
in the export, compare the same skin in a clean browser profile with colour
extensions disabled. Check both foreground and background before overriding either.

Use texture only for chapter titles, breaks and transitions. Never behind
images, charts or other complex content, never with much text. Static: no animation except the
parallax while paging. Two ramps per skin, `accent` and `neutral`. All other slides stay plain.

```html
<slide type="chapter"><h2>Chapter 2</h2></slide>   the skin's texture (--ax-texture-chapter)
<slide texture="assets/ground.jpg">…</slide>        own image, full bleed, stands still
```

- Which ramp a chapter gets (and whether title and quote slides get one) is the skin's choice:
  `--ax-texture-chapter`, `--ax-texture-title`, `--ax-texture-quote` (see Slide types).
- **From before 0.61.0:** `<slide texture>` without a value and `texture="accent|neutral"` are
  gone; the linter says so. Write `<slide type="chapter">`.

- By default the texture is a relief of curved cells on a tilted grid, with drop shadows (other
  patterns: `kind`, below). It stands still; when paging it moves along more slowly than the
  slides (parallax). Several texture slides of the same colour in a row show one continuous
  surface that travels on while paging.
- Between a slide with and one without texture, the texture slides over the slide with a
  curved edge and a soft shadow (only with `travel`; with `stay` and `cut` there is no travel).
- On textured slides (`accent` and `neutral`) the text is light, also in a light skin, likewise footer
  and progress bar; the skin sets these colours. In `slate` (and `fjord`) `.accent` becomes
  white on `accent` and stays an accent colour on `neutral`.
- In the export the texture lies on the texture slides, still.
- **Slow motion: `motion`.** `texture-params="motion 1"` (or the same in the skin) lets the relief
  move slowly while a textured slide is on screen: `pleats` drift sideways, `rings` run outward,
  `rays` turn, `dots` swell in waves, `contours` flow; patterns of the extras decide for
  themselves. `motion` is the pace (0 still, the default; 1 the pace the pattern is made for; 2
  twice as fast). `sway` (0.3) swings the light to and fro with it, 0 keeps the light fixed. Still
  in print and export (the picture of `motion 0`), with the system setting "reduce motion" and
  with `?still` in the address. Drawn at most 30 times a second and only while the tab is visible.
  Shipped with motion: `fjord` (ripples run outward, the light swings) and `aurora` (the polar
  light drifts to the right and slowly changes, below). A skin that draws in CSS (`kind css`)
  animates itself (see Skins, "A texture drawn in CSS").
- **Patterns shipped as modules.** Besides the built-in patterns below, `engine/textures/`
  holds patterns loaded when named, written like those of the extras (see Extras). Today one:
  `aurora`, the lake at night of the `aurora` skin: sky and water from the ramp, the polar
  light in its own colours (green, violet, a faint red at the top; full on `accent`, 60 % on
  `neutral`), its rays and lit patches from 3D noise, so with `motion` they build up and fade.
  Own parameters: `drift` (9, slide px a second to the right), `evolve` (0.06, how fast the rays
  change), `reshape` (1, how far the folds of its hem change shape; 0 keeps them). It has no
  arc at the edge (`bulge 0`).
- **A relief with the skin's CSS over it: `overlay 1`.** The skin's `.ax-texture-css` windows
  (see Skins, "A texture drawn in CSS") are built as well and laid over the relief, clear unless
  the skin paints them; on paper the page carries the relief as a picture under them. `aurora`
  draws its hills, shore, stars and ground fog this way.
- Custom scene per talk: `<deck texture-params="…">`, a list of name and value, e.g.
  `texture-params="angle -0.3, cell 200, warp 1"`. The most important names:
  `kind` (the pattern, below), `cell` (grid size or pitch in px), `angle` (rotation of the
  pattern in radians, 0 = horizontal), `tilt` (how steep the relief is), `az`/`el` (direction
  and height of the light). All names with defaults and meaning
  are in `SCENE` in `engine/core/scene.js`; unknown names warn. Values to try out:
  `examples/tour/tune.html` in the framework repo; the "Copy values" field yields the finished
  line. The colours come from `--ax-texture-accent` and `--ax-texture-neutral` (four colours
  each from shadow to highlight; the same for dark and light or one pair per theme), set by the skin (see Skins).
- The skin may bring its own scene: `--ax-texture-params` (see Skins). Precedence: the talk's
  `<deck texture-params>` over the skin's values over the engine defaults, name by name. If the
  talk names a `kind` other than the skin's, the skin's values are dropped (they were made for
  its pattern). Talk values made for one pattern (`cell 150` of the pleats) also apply to
  another pattern of the skin, where they may mean something else: set only what the talk
  really needs.
- **Patterns: `kind`.** `texture-params="kind rings"` (or the same in the skin) swaps the relief
  for another pattern. Each kind starts from defaults of its own (`KIND_SCENE` in
  `engine/core/scene.js`), so the name alone looks right; all use the same ramp, light
  (`amb`, `sharp`, `exposure`, `gamma`, `az`, `el`, `pool`, `bokeh`), `parallax`, travel arc and
  export picture, and `angle` turns them. `tilt` is how steep the relief is (radians).

  | `kind` | Look | Own parameters (default; sensible range) |
  |---|---|---|
  | `pleats` | default: parallel folds like pleated paper, gently bent | `cell` pleat width (150; 60 to 400), `fold` 0 round wave to 1 crisp crease (0.7), `vary` depth variation per pleat (0.35; 0 to 1), `warp` bend along the pleats, in pleat widths (0.6; 0 to 3) |
  | `rings` | ripples around a few centres that flow into each other | `cell` ring spacing (120; 50 to 400), `spread` distance between centres in px (2600; 800 to 6000), `fold` (0.5), `vary` (0.25) |
  | `rays` | sunbursts of folded rays, the beams of neighbouring centres cross | `count` rays per centre (28; 8 to 60), `spread` (4200; 2000 to 8000), `fold` (1), `vary` (0.4) |
  | `dots` | a field of lit domes with soft shadows, their size swelling and shrinking | `cell` pitch (84; 40 to 200), `size` radius as a share of the pitch (0.28; 0.1 to 0.5), `vary` how much the size swells (0.9; 0 to 1), `spread` size of the swell in px (1300), `height` shadow length (9; up to about a third of `cell`) |
  | `contours` | terraced hills, a lit topographic map, higher terraces lighter | `cell` size of the hills (800; 300 to 2000), `steps` terraces (14; 4 to 30), `fold` 0 soft waves to 1 crisp steps (0.9), `vary` 0 lighter with height to 1 at random (0.15) |
  | `css` | no relief: the skin draws the textured slides with CSS (see Skins) | `parallax`, `window` `run` (one element per run of slides, default) or `slide` (one per slide) |

  A `kind` with another name is a pattern of the extras: `engine/extras/textures/<name>.js`,
  loaded when a skin or talk names it (see Extras). If it is not installed, a warning, and the
  textured slides stay flat until the name is fixed.

- At run time (tuning): `window.alexplain.tuneTexture({ kind: 'dots', cell: 60 })` sets values
  over skin and talk, `tuneTexture(null)` drops them; `tune.html` has a pattern select.

### Matching photos to the skin with `<img grade>`

Decide per image. Without `grade` an image
stays as delivered. With `grade` it is matched to the skin's colours (greys plus accent, the
skin's `--ax-grade`), anew on every skin switch. The file stays unchanged; the matching happens on load in the
browser.

```html
<img src="assets/photo.jpg" grade>              graded, default (cluster, full strength)
<img src="assets/photo.jpg" grade="0.5">        half as strong
<img src="assets/photo.jpg" grade="transport">  another method
```

| Method | Effect |
|---|---|
| `cluster` | default. Colours close to a skin colour move towards it, distant ones stay almost as they are. Brightness is largely preserved. |
| `global` | mean and spread of the colours move to those of the skin. Changes the mood of the whole image. |
| `transport` | the whole colour distribution is mapped onto the skin colours. Strongest, can invent colours. |

- Strength as a number from 0 to 1, combinable: `grade="global 0.7"`.
- Also applies to images in `<backdrop>` and `layout="full"`. Only sensible for photos and
  pixel images, not for SVG.
- Large photos cost a moment on load and on a skin switch (images over 3840 px are downscaled
  for that).
- Example: `examples/tour/` in the framework repo, sections "Colors and skins" (`#colors`) and
  "Slide types: title, chapter, quote" (`#texture`).

### Background around a picture with `<img ambient>`

The slide background takes up the
picture's colours around it, softly, like a television that lights the wall behind it: each
side in the colours of the nearest edge of the picture, strongest right at it, gone after
about 300 slide pixels.

```html
<img src="assets/photo.jpg" ambient>              default strength of the skin
<img src="assets/photo.jpg" ambient="0.5">        half as strong
<img src="assets/photo.jpg" ambient grade>        glow from the graded picture
```

- Strength as a number from 0 to 1, a share of the skin's strength (`--ax-ambient`). For
  stronger or wider glows in a whole talk, in a `<style>` after `alexplain.css`:
  `:root[data-ax-theme="dark"] { --ax-ambient: 0.7; --ax-ambient-spread: 400px; }` (the
  block of the skin's theme, `dark` or `light`). For one picture:
  `<img ambient style="--ax-ambient-spread: 200px">`.
- Works with automatic fit, `at`, `layout="split"`, a title, `grade` (the glow comes from the
  graded picture) and a skin switch (redone for the new colours). On light it is lifted to
  pastel, on dark it stays close to the picture's colours (in `slate`; `--ax-ambient-lift`).
- The glow fades out before the slide edge, so a picture close to the edge glows less on that
  side, and nothing of it reaches the neighbouring slide or the strips beside a non-16:9 slide.
- With `morph` on the picture (or on an element around it) the glow rides along with it.
- Meant for photos and other opaque pictures: a transparent PNG glows like its rectangle.
- No effect on `<video>`, on pictures in a `<backdrop>` or on a `layout="full"` slide (no
  background is left there); the engine warns. Example: `examples/tour/`, slide `#ambient`.

### Cutout photos on a white background

For cutouts such as product shots or people on a dark skin the
white becomes a bright card. Neither `grade` nor `ambient` takes it away, both treat the white
as part of the picture. Use the cutout with a transparent background (PNG or WebP with an
alpha channel): then it stands directly on the slide. Without `ambient` on it, since a
transparent picture glows like its rectangle. If only the white version exists, show it as a
card on purpose, with rounded corners (`<img style="border-radius: 0.5em">`) and some room
around it, or present that part with a light skin.

## Skins

A skin is the finished look of a talk, dark or light: text and line colours, accents, data colours (colormap,
series), the palette for `<img grade>`, the panels over pictures, the glow of `<img ambient>`, the two texture
ramps, the texture pattern, the text colours on textured slides and the design of the slide types. Technically it is one CSS file that the engine
loads directly after `alexplain.css`. There is no theme switch of its own: dark or light comes
with the skin's name, and the engine marks it on `<html data-ax-theme="dark|light">` together
with the stylesheet. `slate` (the default), `aurora` and `fjord` are dark only; every other
shipped skin comes dark and light, as two names from one file: `paper-dark` and `paper-light`
(both from `engine/skins/paper.css`, the name picks its block). The bare file name (`paper`)
still works as the dark side, but the linter asks you to name one. Skins of the extras:
`NAME` and `NAME-dark` are the dark side, `NAME-light` the light side. A skin of the talk's own
(below) is dark, or light if its file name ends in `-light.css`.

**Choosing one.** `<deck skin="paper-light">`. Without the attribute (or with `skin="slate"`) the
default skin `slate` applies; it lives inside `alexplain.css` and needs no file. For trying
out, `?skin=paper-light` in the address overrides the attribute for this page load (names only, no
paths). The engine waits for the skin's stylesheet before it reads any colour, so there is no
flash of the default look. A name that is not shipped is looked for among the skins of the
extras (`engine/extras/skins/<name>.css`, see Extras); if it is not there either, a warning
(also in the export's list) and `slate`. A file that cannot be loaded warns and falls back to
`slate`.

**Switching during the talk: Shift+T.** The next skin of the cycle wipes in softly from the top
right; graded pictures are already finished by then (no sweep with reduced motion or in print). The cycle is `<deck skins="…">`
(names or paths, in that order; values that are neither warn and drop out), without it every
shipped skin in the order of the list below (skins of the extras only when the start skin is
one, or when `skins` names them). The start skin (`<deck skin>`, `slate` without
it) always belongs to the cycle: if `skins` does not name it, it comes first. So
`<deck skins="comic-dark deco-light">` cycles `slate`, `comic-dark`, `deco-light`; to start in
`comic-dark`, write `skin="comic-dark"` as well. After the last one Shift+T wraps to the first. A press while a switch is
still running is ignored. Shift decides, not the letter's case: with caps lock on, T without
Shift does nothing (T alone has no function). In a demo that has the keyboard Shift+T
does nothing; in `?edit`
it previews the next skin without writing `<deck skin>` (only Write to deck in the panel writes).

The skin in force survives a reload of the page in this tab
(`sessionStorage`, key `alexplain-skin:<path of the page>`). Precedence on load: `?skin=` over
that stored skin over `<deck skin>`. The stored skin counts only while `<deck skin>` is still
what it was when it was stored and the skin is in the cycle or a shipped one (the Skin
select of `?edit` previews every shipped skin; a path counts only in the cycle); so after Write
to deck in `?edit` (or an edit of the file) puts a new `skin` into the file, that one wins.
`?skin=` sets the start skin and so the place in the cycle; a skin outside the cycle goes on
to the first entry.

After the start the engine fetches the stylesheets of the other skins of the cycle in idle
time and grades the `<img grade>` pictures ahead for the next skin of the cycle (only that one), so a
switch usually takes a tenth of a second; one pressed again at once, before that warm-up, may
take up to a second on a deck with many graded pictures.

**The shipped skins** (files in `engine/skins/`, except `slate`). `slate`, `aurora` and `fjord`
are dark only; every other one comes as `NAME-dark` and `NAME-light` (where the table says
Dark and Light, that is what the two sides look like). The default cycle runs `slate`,
`aurora`, `fjord`, then the pairs in this order, dark before light:

| Skin | Look |
|---|---|
| `slate` | default, dark only: white on mid slate grey, turquoise accent. Chapter slides: a few wide, soft pleats (`kind pleats`). Title slides (`type="title"`): a hairline frame with accent corner marks (only without a skin file) |
| `aurora` | dark only: night blue with wide dim fields of light, mint accent with a faint glow. Chapter slides: a lake at night, polar light over a far shore and its reflection in the water, a soft ground fog, stars; the scene drifts with the parallax, the title kept clear |
| `blueprint` | technical drawing. Dark: white line work on blueprint blue. Light: blue ink on drafting paper (section slides too, `neutral` on a pale sheet). A 24 px grid that charts, diagrams and panels snap to (`--ax-snap`), dimension lines under titles |
| `brutal` | neo-brutalism: a lime title band, hot magenta, square corners, thick borders, hard shadows. Chapter slides: a wall of flat blocks in a lime frame (`neutral` in light: white blocks on sand). Title slides: a card-coloured slab across the window in the same frame |
| `comic` | comic page: titles in yellow caption boxes with thick outlines and hard offset shadows, halftone dots, speech-bubble panels. Dark: the night edition. Chapter slides: a graded halftone in an outlined panel; `neutral` in light a page of panels with the text in a paper panel |
| `deco` | Art Deco: a double frame with stepped corners and quarter fans around every slide, on title slides a rising sun at the foot (thin rays, two rings, a gold half disc with a fan and hub), wide-tracked capitals. Dark: gold on black. Light: bronze on ivory. Chapter slides: lacquer with an inlay of fans (light: pale champagne and ivory stone with dark text) |
| `fjord` | dark only: cool blue-grey with an icy accent. Colours and, on chapter slides, a relief pattern of its own (`kind rings`, ripples); no other CSS. The commented reference skin |
| `glass` | frosted glass: a wall of soft colour fields, lists and tables on translucent blurred cards, large radii. Chapter slides: three sheets of glass from the top edge and three from the bottom, edges offset and lit, streaks of light drifting behind them with the parallax (light: frosted white sheets over pastel streaks, `neutral` pearl with dark text), the title kept clear |
| `paper` | editorial: warm paper, serif titles, fine rules, one restrained accent |
| `riso` | risograph print: blue ink and fluorescent pink on paper, grain, headings slightly out of register. Chapter slides: a two-drum print of screens and solid discs (light: the screens only at head and foot, the middle bare paper) |
| `scholar` | for talks with formulas, automata, definitions and theorems, before an audience used to LaTeX beamer. Light: near-black ink on warm white, a saturated deep blue accent kept clearly apart from the lighter grey of `muted`. Dark: off-white on charcoal, pale blue. One type family: all text, titles and the title lines of blocks included, in the deck's sans, hierarchy by weight (semibold titles with a hairline), the serif only inside formulas; booktabs tables with tabular figures, thin ink. Chapter slides: a flat navy sheet (`neutral` in light: pale paper) with a long rule above the title. Cuts between slides |
| `sketch` | hand-drawn: all text in handwriting, marker swipes behind titles, trembling outlines. Light: ink on paper. Dark: chalk on a board. Chapter slides: a ragged patch of hatching, open behind the title (red pencil or graphite; yellow or white chalk), text in the plain colours |
| `soft` | soft relief: each slide is one large recessed field, panels, tables, diagram boxes and list bullets come forward out of it; one blue accent. Chapter slides: one large raised pillow carrying the title, resting in a shallow well, one per slide (no parallax) |
| `terminal` | monospace throughout, the slides in a column (`--ax-flow: column`). Dark: green phosphor with scanlines; the text scrolls up in steps, and when a chapter slide scrolls in, the picture tears for a moment; the progress bar is a scrollbar on the right. Light: a printout on green-bar fan-fold paper, pulled upward, perforated between the pages |

**A skin of the talk's own.** A value with `/` or ending in `.css` is a path relative to
`index.html` (the same convention as `<deck fx>`): `<deck skin="skin/skin.css">` with the file
in the talk folder. The `?edit` panel shows it as "own: skin/skin.css".

**Writing a skin.** Start from a copy of `engine/skins/fjord.css`, which is the commented
reference. A minimal complete skin:

```css
/* skin/skin.css: a dark skin */
:root[data-ax-theme="dark"] {
  --ax-bg: #1b1f2a; --ax-fg: #f4f5f7; --ax-muted: #b4b9c4;
  --ax-line: #f4f5f7; --ax-faint: #444a58;
  --ax-accent: #f2b33d; --ax-accent-2: #c98a14;
  --ax-cmap: #3a2a0c, #9a6a12, #f2b33d, #fde2a6;
  --ax-series: #f2b33d, #a8750f, #b4b9c4, #7c8291, #4f5562;
  --ax-grade: #f4f5f7 1, #b4b9c4 2, #7c8291 2, #444a58 2, #1b1f2a 3, #f2b33d 1;
  --ax-texture-chapter: neutral;
  color-scheme: dark;
}
:root {
  --ax-texture-accent: #3d2700, #7a4d00, #8f5c00, #e0a640;
  --ax-texture-neutral: #0b0d12, #222632, #434959, #8a909c;
}
:is(slide, .ax-hud)[data-ax-texture="accent"] {
  --ax-fg: #ffffff; --ax-muted: #fde9c4; --ax-line: #ffffff; --ax-faint: #e0a640;
  --ax-accent: #ffffff; --ax-accent-2: #1b1f2a; color: var(--ax-fg);
}
:is(slide, .ax-hud)[data-ax-texture="neutral"] {
  --ax-fg: #ffffff; --ax-muted: #b4b9c4; --ax-line: #ffffff; --ax-faint: #444a58;
  --ax-accent: #f2b33d; --ax-accent-2: #c98a14; color: var(--ax-fg);
}
```

Rules:

- **Dark, light or both.** A dark skin has a `:root[data-ax-theme="dark"]` block, a light one a
  `:root[data-ax-theme="light"]` block (with `color-scheme: light`; a skin of the talk's own
  then lives in a file whose name ends in `-light.css`), with exactly these selectors (no extra
  classes, no `!important`): the skin wins over `slate` by load order alone. A skin that comes
  in both has both blocks and is listed as `NAME-dark` and `NAME-light` (shipped skins: in
  `SKINS` of `engine/core/skins.js`, via `BOTH`); the name picks the block. The texture ramps go
  into a plain `:root` block, the text colours on textured slides into the two
  `:is(slide, .ax-hud)[data-ax-texture="…"]` blocks.
- **May be partial.** Every variable the skin leaves out keeps its value from `slate` (in a
  light skin: slate's light defaults). Leave
  out the panel and ambient variables and you get slate's (as in the example above). If you
  change the texture ramps, set the two text blocks as well, or the text on textured slides
  keeps slate's colours.
- **Contrast targets** (WCAG ratio, for each theme the skin has): `--ax-fg` on `--ax-bg` at least 7,
  `--ax-muted` on `--ax-bg` at least 4.5, `--ax-accent` on `--ax-bg` at least 3; the text on a
  textured slide (white, or dark ink on a pale ramp in a light skin) at least 4.5 on the two
  middle colours of its ramp and on whatever a pattern of the skin's own puts behind it.
- **The default colormap runs one way.** The stops of `--ax-cmap` get steadily lighter or
  steadily darker (a value is read from the lightness), and the end next to the background
  still stands off it: every stop at least 1.3 : 1 on `--ax-bg`. In a light skin start with a
  mid tone, not a pastel. `tests/_selftest.mjs` checks this and the contrast targets for every
  file in `engine/skins/`, for each theme block it has.
- **Panels over pictures, outside the theme blocks.** `.smoke`, `.milk` and `.glass` look the same
  in dark and light, so their variables `--ax-panel-<role>-*` go into a plain `:root` block,
  never into a theme block (the selftest refuses that). The skin sets the material: `-tint`,
  `-image` (background layers over the tint), `-filter` (backdrop-filter), `-border`,
  `-radius`, `-shadow`, and for `glass` `--ax-panel-glass-density` and
  `--ax-panel-glass-halo` (a text-shadow). The engine sets `-density` and the text colours
  `-fg` and `-muted` of `smoke` and `milk`, which carry its promise of 7 : 1 for text and
  4.5 : 1 for `.muted` over any picture. A skin may raise that density, never lower it, and
  change `-fg`/`-muted` only within the same contrast; a tint that is not near black or
  white needs more than the engine's 70 %. `tests/_selftest.mjs` checks every file: the tint
  at its density over pure white and pure black, without the blur. Pseudo-elements on the
  panels are the skin's to add (a frame, tape). `engine/skins/fjord.css` shows the block with
  comments.
- **Private names.** A skin's own variables are called `--ax-<skinname>-*` (`--ax-riso-slab`,
  `--ax-glass-card`): they belong to that skin alone, the engine uses no such name and other
  skins leave them alone.
- **Every colour as a variable.** Everything with colour in the deck comes from the `--ax-*`
  variables (see the table above), so a skin needs no JS. Data colours too: `--ax-cmap` takes
  hex stops, so a skin needs no colormap file.
- **No web fonts**, nothing loaded from the internet. A skin may bundle one OFL font in its
  own folder (`engine/skins/<name>/`), with the licence text beside it, listed in
  `engine/fonts/FONTS.txt` (`sketch` does, with Architects Daughter). Otherwise fonts are the
  deck's business (`<deck font>`, `sans`, `sans-src`). Two shipped skins use a monospace font
  installed on the system: `terminal` sets all slide text
  in Consolas, Cascadia Mono, SF Mono, Menlo, DejaVu Sans Mono or Liberation Mono, the first one
  installed; `brutal` only the table head and the footer, in ui-monospace, Cascadia Mono or
  Consolas. Where none of them exists, both fall back to the deck's sans (Inter, or the font
  of `<deck sans>`/`sans-src`): the look stays, only less in character.
- **May add structural CSS** of its own besides the variables (it is a plain stylesheet).
  With the same specificity as `alexplain.css` it wins by load order.
- **Still.** A skin does not animate: nothing moves, blinks or loops while a slide is on
  screen. The one exception is an effect during the slide change, through the hook below
  (and the parallax of the texture while paging, which the engine does).
- **How slides change.** `--ax-transition: travel | stay | cut` in a plain `:root` block or
  per theme block: the default for slides without their own `transition` (see Transitions;
  the slide's attribute and morph pairs still win). Unset: `travel`. A paper look keeps
  `travel`, a screen that redraws may say `cut`. Read anew on every skin switch; a
  value that is none of the three warns once and counts as unset.
- **Which way the slides lie.** `--ax-flow: column` in a plain `:root` block or per theme
  block lays the slides out top to bottom instead of left to right, and paging moves the
  camera down: paper pulled upward, a terminal that scrolls. Unset (or `row`): the row, as
  always. Read anew on every skin switch (Shift+T, `setSkin()`, `?skin=`): the
  deck is laid out again at once, the camera stays on the current slide. A value that is
  neither warns once and counts as `row`. The engine marks the flow in force on
  `<html data-ax-flow="row|column">`, so the skin's CSS can differ per flow. What changes in
  a column:
  - Neighbours lie `gap` plus twice `--ax-bleed-y` apart (the strips above and below), so on
    a 4:3 screen the next slide starts where the strip ends; on a wide screen, with no strips
    above and below, they touch. `--ax-slide-spacing: grid` rounds the vertical spacing. The
    stage carries the pitch as `--ax-slide-period` (slide, gap and both strips), in a row as
    in a column: a sheet drawn per slide that should meet its neighbour is that long, a
    scroll by one slide moves that far (`terminal` does both).
  - `<backdrop>` bands and their layers stand still: parallax exists only in a row.
  - The relief of textured slides sticks to the slides (no parallax offset), and its edge
    stays straight while paging (no arc, no edge shadow). Runs of textured slides are runs
    along y. With `kind css` each `.ax-texture-css` is a run along y: `--ax-texture-period`
    is the vertical spacing, `--ax-texture-slide-y` the top of its first slide in it,
    `--ax-texture-slide-x` its left edge (the bleed), and the pattern origin
    `--ax-texture-x/-y` sticks to the slides (on paper: the origin of the standing camera,
    as in a row).
  - The HUD switches to the slide nearest to the camera along y, halfway through a travel.
  - Transitions, morph, the turn hook, the address, print, export and `?edit` work as in a row
    (on paper the pages stack as always).

  For a progress bar drawn as a scrollbar on the right the HUD carries `--ax-progress`, the
  share of the talk done (`0` to `1`; on paper each page's `.ax-print-hud`); the engine's own
  bar keeps setting its inner width inline, so a rule for a vertical bar overrides it:

  ```css
  :root { --ax-flow: column; }
  html[data-ax-flow="column"] .ax-progress {
    left: auto; right: calc(-1 * var(--ax-bleed-x)); top: calc(-1 * var(--ax-bleed-y));
    bottom: calc(-1 * var(--ax-bleed-y)); width: 10px; height: auto;
  }
  html[data-ax-flow="column"] .ax-progress > div {
    position: absolute; left: 0; right: 0; height: 120px; width: auto !important;
    top: calc(var(--ax-progress) * (100% - 120px)); background: var(--ax-accent);
  }
  ```
- **A drawing grid.** A skin that draws a grid on its slides sets `--ax-snap` to the grid's
  pitch in a plain `:root` block, e.g. `--ax-snap: 24px` (unset or `0`: off, the default).
  The grid counts from the slide's top left corner, so it is the same on every slide. The
  engine then puts on its lines, wherever the element sits on the slide:
  - `<bars>`, `<lines>`, `<histogram>`, `<scatter>`: the edges of the plot area (the axis
    lines). On a linear value axis the ticks and gridlines too, a whole number of cells
    apart: the axis gets a little shorter (at most 30 %) or its domain a little wider (only
    where it has air anyway; `range=`, `x-range=`, `y-range=` and the x axis of `<lines>`
    stay as they are and snap only if their ends allow it). Log axes snap only their edges.
    Bands of a category axis are whole cells, so are histogram bins; the long edges of
    single and stacked bars lie on lines (grouped bars do not).
  - `<matrix>`: cells of whole cells, the gaps between them centred on the lines.
  - `<diagram>`: a grid cell is a whole number of steps, the origin and every box edge lie
    on lines, the gutter between boxes is one step.
  - Elements placed with `at=` directly on a slide: every edge to the nearest line.
  - The slides themselves, if the skin also sets `--ax-slide-spacing: grid` (unset: off):
    their spacing on the canvas (slide, `gap` and the bleed on both sides) is rounded up to
    whole steps, so during a page turn the grids of two neighbouring slides meet without a
    jump, at any aspect ratio (on a 21:9 screen 2568 instead of 2560 px at 24 px). Laid out
    anew on a skin switch and on a resize. A texture drawn in CSS that repeats per
    slide then takes its tile from `--ax-texture-period`, not from the slide width plus twice
    the bleed.
  Text, the slide layout and the skin's own decoration are the skin's business: round
  heights and widths in its CSS (`calc-size(auto, round(up, size, 48px))`), set
  `--ax-pad-y` to a multiple of the pitch.
- **Its own texture pattern.** `--ax-texture-params` in a plain `:root` block (or per theme
  block, for a pattern per theme), the syntax of `<deck texture-params>`, quoted or not:
  `:root { --ax-texture-params: "kind pleats, cell 120, angle 0.3"; }` (patterns and
  parameters under Texture). Read anew on every skin switch; a value that does not
  parse warns once. The design rule stays: only section slides, never behind images or
  complex content, still apart from the parallax while paging, or a slow motion (`motion`)
  that stops in print, in the export and with "reduce motion".
- **A texture drawn in CSS.** `--ax-texture-params: "kind css"` switches the relief off; the
  skin paints `.ax-texture-css` instead. The engine puts these elements behind the slides:
  on screen one per window (a run of neighbouring textured slides of one colour), in world
  coordinates, covering the slides, the gaps between them and the bleed on wide screens,
  moving with the camera; on paper, in the export and in the `?edit` cells one per textured
  page. Each has `data-ax-texture="accent|neutral"`, the ramp of its colour as `--ax-ramp-0`
  to `--ax-ramp-3` (shadow to highlight), and the pattern origin as `--ax-texture-x` and
  `--ax-texture-y`, which follow the parallax while paging (the offset the relief would have;
  on paper that of the standing camera; on screen `--ax-texture-x` is written only if a
  stylesheet of the page names it, and only on the windows on screen, so a pattern without
  it, as in `soft`, costs nothing while paging; a rule for `.ax-texture-css` whose text the
  browser cannot read back, as with `-webkit-mask` next to `mask` holding `var()`, counts as
  naming it). Textured slides keep `data-ax-texture`, the text
  colours of the two blocks and the HUD colours. Unstyled, a window shows `--ax-ramp-1` flat.
  The edge does not bow during a travel; it moves straight with the slides.

  ```css
  :root { --ax-texture-params: "kind css"; }
  .ax-texture-css {
    background: radial-gradient(circle, var(--ax-ramp-2) 0 7px, transparent 8px)
        var(--ax-texture-x) var(--ax-texture-y) / 36px 36px,
      linear-gradient(160deg, var(--ax-ramp-1), var(--ax-ramp-0));
  }
  .ax-texture-css[data-ax-texture="neutral"] { /* rules of the neutral colour only */ }
  ```

  Put a repeating pattern at `var(--ax-texture-x) var(--ax-texture-y)` so it travels like the
  relief; a layer without the variables stands still on its window. Pseudo-elements of
  `.ax-texture-css` inherit the variables. Keep it calm: no animation, except a slow one that
  follows `motion`. With `motion` above 0 in the params the engine marks the root:
  `html[data-ax-texture-motion="run"]` while a textured window is on screen and the tab is
  visible, `"pause"` otherwise (hold the animation with `animation-play-state: paused`), and no
  mark at all in print, in the export, with `?still` and with "reduce motion" (then the
  picture must be the still one); the pace is `--ax-texture-motion` on the root (a number, 1
  the skin's own pace: `animation-duration: calc(60s / var(--ax-texture-motion, 1))`).

  Composed per slide (a calm zone behind the title, a disc in a corner, a drawing centred on
  the sheet): each `.ax-texture-css` also has `--ax-texture-period`, the distance from one
  slide's left edge to the next one's in world px (slide, `gap` and bleed included), and
  `--ax-texture-slide-x`, the left edge of the first slide of its window inside the element
  (`--ax-texture-slide-y` its top edge). So `calc(var(--ax-texture-slide-x) + n * var(--ax-texture-period))` is the left edge of
  the n-th slide of the window, and a layer of size `var(--ax-texture-period) 100%` at
  `var(--ax-texture-slide-x) 0`, `repeat-x`, repeats with the slides; such a layer stands still
  on its slides, it does not follow the parallax. On paper and in the `?edit` cells each page
  is a window of its own: `--ax-texture-slide-x` is `0px` there, `--ax-texture-period` the same
  as on screen. For one element per slide, add `window slide` to the params
  (`"kind css, window slide"`): then each `.ax-texture-css` covers one slide plus half the
  space to its neighbours in the run (the bleed at the ends of a run), and a pseudo-element
  can sit on the slide directly (`left: calc(var(--ax-texture-slide-x) + 860px)`). The
  pattern at `--ax-texture-x` stays continuous across the windows of a run.

  ```css
  :root { --ax-texture-params: "kind css"; }
  /* a disc at the left of every slide of a run */
  .ax-texture-css {
    background: radial-gradient(circle 60px at 60px 540px, var(--ax-ramp-3) 59px, transparent 60px)
        var(--ax-texture-slide-x) 0 / var(--ax-texture-period) 100% repeat-x,
      var(--ax-ramp-1);
  }
  ```

  **A pattern that travels without repainting.** A layer at
  `background-position: var(--ax-texture-x) …` is drawn anew on every frame of a travel. For a
  rich pattern, put it on a pseudo-element one tile wider than the window and move that by a
  transform; then paging only composites:

  ```css
  .ax-texture-css { overflow: hidden; background: var(--ax-ramp-1); }
  .ax-texture-css::before {
    content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: calc(100% + 400px);
    transform: translateX(calc(mod(var(--ax-texture-x), 400px) - 400px)); will-change: transform;
    background: radial-gradient(circle 40px, var(--ax-ramp-3) 39px, transparent 40px)
      0 var(--ax-texture-y) / 400px 200px repeat-x;
  }
  ```

  The title stays readable by placement, not by covering: section slides centre their text
  (y from about 410 to 670 slide px for up to three lines), so a pattern that travels
  sideways in a band above and a band below that zone never crosses it, at rest or while
  paging. `glass` and `aurora` work this way.

  The ramp `--ax-ramp-0` to `--ax-ramp-3` is also set on every `accent` and `neutral` slide
  itself and on the HUD while such a slide is current (with every `kind`), so decoration on
  the slide or on the HUD uses the same colours without repeating them.
- **The bleed.** On a screen that is not 16:9 the slide keeps 16:9 and strips are left beside
  it (wider screens) or above and below it (narrower ones). The stage carries their size in
  slide px: `--ax-bleed-x`, `--ax-bleed-y`, and `--ax-bleed`, the larger of the two (always
  one of them is `0px`); all three are `0px` on paper and in `?edit`. Neighbouring slides lie
  `gap` plus twice the bleed apart, so a slide's bleed ends where the next one's begins. A
  plain `var(--ax-bleed)` works where `calc()` and `max()` do not (`overflow-clip-margin` in
  Chrome). A decoration that reaches to the window edge also needs the slide to let it out:
  set `--ax-slide-clip: window` (`:root` or per theme; default `slide`) and on screen every
  slide clips at the window edge instead of its own, on each axis by that axis's bleed
  (`clip-path: inset(...)`, so nothing paints over a neighbour at 4:3 either); on paper and
  in `?edit` it clips at its edge as always. The slide then is a stacking context, so a child
  at `z-index: -1` lies above the slide's own background.

  ```css
  :root { --ax-slide-clip: window; }
  slide:not([data-ax-texture])::before {   /* a frame 30 px inside the window edge */
    content: ""; position: absolute; pointer-events: none;
    inset: calc(30px - var(--ax-bleed-y)) calc(30px - var(--ax-bleed-x));
    border: 2px solid var(--ax-line);
  }
  ```
- **Morph stand-ins.** During a morph the engine draws stand-ins, copies of the paired
  elements, as direct children of `.ax-morph`, outside the slides: a rule for `slide > h2`
  also needs `.ax-morph > h2` (as in `:is(slide, .ax-morph) > h2`). What a rule can no longer
  see through the slide is on the stand-in itself:

  | On the stand-in | Value |
  |---|---|
  | `data-ax-layout` | the `layout` of its slide (absent without one) |
  | `data-ax-bare` | present when its slide is `bare` or has a `type` |
  | `data-ax-type` | the `type` of its slide (`title`, `chapter`, `quote`; absent without) |
  | `data-ax-texture` | `accent`, `neutral` or `picture` when its slide has a texture (as on the slide) |
  | `data-ax-at` | the original's `at=` (the stand-in itself has none) |
  | `data-ax-first` | present when the original was the slide's first child (matched `slide > :first-child`) |
  | `data-ax-side` | `in` for the incoming stand-in of a pair with different content, `out` for the outgoing one (drawn above it), `both` for the single stand-in of a pair with the same content |
  | `--ax-fg`, `--ax-muted`, `--ax-line`, `--ax-faint`, `--ax-accent`, `--ax-accent-2` | as they are on its slide (differ on textured slides) |

  So `slide:not([layout]) > h2:first-child::after` becomes
  `.ax-morph > h2[data-ax-first]:not([data-ax-layout])::after` for the stand-in, and children
  or pseudo-elements coloured with the variables keep the slide's colours. Of a pair with
  different content the outgoing stand-in carries the old slide's marks and colours, the
  incoming one the new slide's; a single stand-in (same content) carries the old slide's
  until the middle of the morph, then the new one's (its own text, background and border
  colours blend smoothly). The stand-in also keeps the original's computed box and text
  styles (`display`, flex and `align-content`, font, `text-indent`, `font-variant-caps`,
  `font-feature-settings`, text decoration, padding, borders, background images, shadows),
  not `isolation` or `z-index`: set those for `.ax-morph > …` yourself. Boxes and arrow
  labels of a `<diagram>` morph get the same marks (a box on one side only: `in` or `out`).
  The engine fades the two stand-ins of a pair through their inline `opacity`; a skin that
  wants an exact cross-fade of two opaque bands keeps the incoming one solid under the
  fading outgoing one, which takes `!important` against the inline value:
  `.ax-morph > h1[data-ax-side="in"] { opacity: 1 !important; }` (`brutal`, `comic`).
- **The current slide on the HUD.** The HUD (`.ax-stage > .ax-hud`, footer and progress bar)
  is fixed to the window, outside the slides. For a frame drawn on it (`.ax-hud::before`)
  that skips some slides, it carries the current slide's essentials: `data-ax-layout` (its
  `layout`, absent without), `data-ax-bare` (also on a slide with a `type`), `data-ax-type` (its
  `type`, absent without), `data-ax-demo-only` (a slide that holds just one
  `<demo>`), `data-ax-picture` (a full picture: `layout="full"` or a picture texture), next to
  `data-ax-texture` and, on textured slides, the ramp. They change together with the text
  colours of the HUD: halfway through a travel, at once on a stay, a cut or a jump.
  `.ax-stage > .ax-hud:not([data-ax-demo-only], [data-ax-picture])::before` skips both. On
  paper and in `?edit` there is no window HUD; each page has its own copy
  (`.ax-print-hud`, absent on bare slides) inside its slide, so use the slide itself there:
  `slide[data-ax-demo-only]`, `slide[layout]`, `slide[bare]`, `slide[type]`. Every slide that holds just one
  `<demo>` carries `data-ax-demo-only` on screen, on paper and in `?edit` (the engine's
  own elements in the slide do not count); the engine's own CSS gives such slides no padding.
- The variables are explained in more detail at the top of `alexplain.css` ("Themes and
  skins"). The comment at the top of `fjord.css` lists its own contrast values as an example.

**An effect during the slide change.** While a slide change runs, the engine marks it, so a
skin can animate it with plain CSS keyframes (no JS):

| Where | Mark | When |
|---|---|---|
| `<html>` | `data-ax-turn="cut forward"`: the kind (`travel`, `stay`, `cut`) and the direction (`forward`, `back`, `jump`), separated by a space; match with `~=` | from the start of the change to its end |
| `<html>` | `--ax-turn-ms`: length of the whole mark, e.g. `270ms`; `--ax-turn-seed`: a random number from 0 to 1, new for every change | as long as `data-ax-turn` |
| the outgoing `<slide>` | `data-ax-turn="out"`, its own `--ax-turn-ms` | while its picture is up: a travel or stay, the whole change; a cut, the wait (`--ax-turn-out`) |
| the incoming `<slide>` | `data-ax-turn="in"`, its own `--ax-turn-ms` | from the cut (a travel or stay: from the start) for the change's own time, at least the hold |

Jumps (Home, End, number + Enter, the address, the overview) are cuts, marked `cut jump`. The
stage is `:root[data-ax-turn] .ax-stage`, the footer and progress bar `:root[data-ax-turn]
.ax-hud`; mark the slides themselves for content effects. The skin sets two times, in `:root`
or per theme:

- `--ax-turn-hold: 220ms`: the mark stays at least this long. A cut takes no time of its own,
  so without a hold it is not marked at all; with one the incoming slide carries
  `data-ax-turn="in"` for that long, and a keyframe animation of that length runs on it. It
  delays nothing: the new slide is there at once and the next key works at once. At most 1 s.
- `--ax-turn-out: 50ms`: before a cut the old picture stays up this long, marked `out`, for
  an effect such as the picture collapsing; then the camera cuts. This delays the change, so
  keep it under 100 ms (the engine caps it at 300 ms). A change while the mark is still on cuts at
  once, without a wait.

Unset (the default): no wait, no hold; a travel or stay is marked for its own time and a cut
not at all, so nothing looks or times differently from a skin without the hook. The engine
never sets the mark with reduced motion (the system setting "reduce motion"), in print, in the
export and in `?edit`, and not for a change that follows the one before within a third of a
second (a held arrow key): such changes run plainly. A new change ends the mark of the last
one at once, so nothing is left behind.

Rules for the effect, which the engine cannot check:

- **Short.** At most 300 ms in all (wait plus hold), and use `var(--ax-turn-ms)` as the
  duration so it follows the engine. Never `infinite`, never loop.
- **No large-area flashing** (photosensitivity). No full-screen luminance flips: do not
  animate the background of the stage or of a whole slide between dark and light, and nothing
  that repeats more often than three times per second. Brightening the slide's own content
  (text, lines) a little is fine; a line or a narrow band is fine.
- **Readable at the end.** When the effect ends, the slide looks exactly as without it: end
  every keyframe on the resting state (`none`), use `both` or `backwards` fill so the first
  frame does not jump.
- **Only the marked things**, through the selectors above, not every slide.

Example, a tube screen that redraws (dark) and paper that travels (light); this is
`tests/fixtures/skins/own/turn.css` (as a skin of the talk's own it is dark; the light block
shows what the light side of a skin that comes in both would set):

```css
:root[data-ax-theme="dark"] {
  --ax-transition: cut;
  --ax-turn-out: 50ms;
  --ax-turn-hold: 220ms;
}
/* the old picture collapses to a line during the wait */
:root[data-ax-turn~="cut"] slide[data-ax-turn="out"] {
  animation: crt-out var(--ax-turn-ms) steps(2, jump-start) both;
}
@keyframes crt-out { from { transform: scaleY(1); } to { transform: scaleY(0.03); } }
/* the new one is drawn from the top in steps, jitters, settles */
:root[data-ax-turn~="cut"] slide[data-ax-turn="in"] {
  --j: calc((var(--ax-turn-seed, 0.5) - 0.5) * 14px);
  animation: crt-in var(--ax-turn-ms) steps(1, jump-end) both;
}
@keyframes crt-in {
  0%   { clip-path: inset(0 0 75% 0); translate: 0 calc(var(--j) - 4px); filter: brightness(1.5); }
  16%  { clip-path: inset(0 0 50% 0); translate: 0 3px; filter: brightness(1.4); }
  32%  { clip-path: inset(0 0 25% 0); translate: 0 var(--j); filter: brightness(1.3); }
  48%  { clip-path: inset(0 0 0 0); translate: 0 -2px; filter: brightness(1.15); }
  84%  { clip-path: inset(0 0 0 0); translate: 0 0; filter: none; }
  100% { clip-path: none; translate: none; filter: none; }
}
/* the tear: the blocks of the slide pushed sideways, odd and even ones opposite */
:root[data-ax-turn~="cut"] slide[data-ax-turn="in"] > :not([class*="ax-"]) {
  --x: calc(14px + var(--ax-turn-seed, 0.5) * 26px);
  animation: crt-tear var(--ax-turn-ms) steps(1, jump-end) both;
}
:root[data-ax-turn~="cut"] slide[data-ax-turn="in"] > :not([class*="ax-"]):nth-child(even) {
  --x: calc(-12px - (1 - var(--ax-turn-seed, 0.5)) * 24px);
}
@keyframes crt-tear {
  0% { translate: var(--x) 0; } 16% { translate: calc(var(--x) * -0.6) 0; }
  32% { translate: calc(var(--x) * 0.3) 0; } 48% { translate: 0 0; } 100% { translate: none; }
}
```

The light block sets no `--ax-transition`, so on paper the slides travel; a paper skin could
mark `:root[data-ax-turn~="travel"] .ax-hud` to feed its edge, say. Single scanlines shifted by
different amounts need an SVG filter: a `filter: url("data:image/svg+xml,...#id")` from a data
URI works in a skin (a displacement map over row noise, as `terminal` does); the tear above
moves whole blocks. An effect only for some changes: the incoming slide's attributes are there
to match, so `:root[data-ax-turn~="cut"]:has(slide[data-ax-turn="in"][data-ax-texture]) .ax-stage`
plays only when the change enters a textured slide (`terminal-dark` tears the picture so).

**At run time** (scripts, demos): `window.alexplain.setSkin('fjord')` swaps the skin
(a shipped name such as `'paper-light'`, a path relative to the page, or `''`/`'slate'` for the default;
the theme on `<html data-ax-theme>` goes with it) and returns
a Promise with the name in force once the stylesheet is in and everything is redrawn;
`window.alexplain.skin` is the name in force, `window.alexplain.skins` the Shift+T cycle,
`window.alexplain.nextSkin()` does what Shift+T does (a Promise as well). Afterwards
`document` gets the event `alexplain:skin` (`detail.skin`), effects modules the hook `skin`
(see Effects modules), for Shift+T as for `setSkin`; when the theme changes with it, also the
hook `theme`. The skin set so is kept for a reload.

## Extras: a house look that stays private

Some looks belong to one organisation and should not be published with the framework: a
corporate skin, a licensed icon set, a pattern of its own. They go into the folder
`engine/extras/`, which the repository ignores (`.gitignore`). The engine finds them by name;
nothing has to be registered, and a talk without extras is not affected.

```
engine/extras/
  skins/<name>.css         a skin, chosen as <deck skin="<name>"> or ?skin=<name>
                           (<name>-light for its light side)
  skins/<name>/            its font and licence, if it bundles one
  textures/<kind>.js       a texture pattern, chosen as "kind <kind>" in texture-params
                           (engine/textures/ holds the shipped ones; a shipped name wins)
  icons.js                 the icon set of <icon> (built by icons.py)
  icons/svg/               the SVG files icons.py builds it from (not copied into talks)
```

- **Skins:** a name that is not a shipped skin is looked up as `engine/extras/skins/<name>.css`
  (lower case, digits and dashes). Such a skin is written like a shipped one (see Skins) and
  checked by `tests/_selftest.mjs` the same way when it is installed. The default Shift+T cycle
  holds only the shipped skins; name the extras in `<deck skins="…">` to cycle through them.
- **Texture patterns:** the module's default export is
  `{ params, defaults, uses, glsl }`: `params` its own parameters with their defaults
  (numbers), `defaults` its values of the engine's parameters, `uses` the names it reads, and
  `glsl` the GLSL source of `float relief_<kind>(vec2 p, vec3 L, vec2 toL, float aa, float cot)`
  (the comment above `fragment()` in `engine/texture.js` says what it gets and may use; `T()`
  is the time of `motion` in seconds, 0 when still, and the pattern must look as before at
  0). With `paint: true` in the export it paints the colour itself instead: `glsl` then defines
  `vec3 paint_<kind>(vec2 w, int k)`, the colour at world px `w` on a window of ramp `k` (0
  accent, 1 neutral; the ramps are `uRamp[k * 4 + i]`), as `engine/textures/aurora.js` does. It
  is loaded the first time a skin or talk names the kind; its parameters are known from then on.
- **Icons:** see Icons. `python icons.py` builds `engine/extras/icons.js` from
  `engine/extras/icons/svg/`.
- **Talks:** `new_deck.py` and `update_deck.py` copy the whole `engine/` folder, the extras
  included, so a talk keeps its house look like the rest of its engine. `standalone.py` bundles
  the skin, the patterns and, for a talk with an icon, the icon set.

## Panels over pictures: smoke, milk, glass

Three classes put text over a full-bleed picture. They turn any element into a panel; the
skin decides the material (blurred glass in `slate`, a printed slab in `riso`, a sticky note
in `sketch`), the engine decides how dense it is.

```html
<slide layout="full" bare>
  <img src="assets/photo.jpg" alt="">
  <div class="smoke" at="160 260 900 300">
    <p>A sentence over the photo</p>
    <p class="muted">and a quieter line</p>
  </div>
</slide>
```

| Class | What it does | Promise | When |
|---|---|---|---|
| `smoke` | darkens what lies behind it; light text | text at least 7 : 1, `.muted` 4.5 : 1, over any picture | text over a photo, a banner title (set bold with `<b>`) |
| `milk` | lightens what lies behind it; dark text | the same | text over a photo, also several paragraphs; an accent on it works |
| `glass` | an effect: as clear as the skin can make it, the coarse shapes of the picture stay visible; light text with a halo | none: how well it reads depends on the picture | a short word or title where the picture should take part |

- **Not tied to dark or light.** All three look the same in a dark and a light skin: over a
  photo the photo sets the colours, not the skin. Pick `smoke` or `milk` by the picture (a light, busy picture
  reads better under `milk`; both hold their contrast either way).
- **Any picture.** "Over any picture" means dark, light, a hard light-dark edge right under the
  text and busy colour; the skins are measured over all four. The density that takes is the
  skin's material: a near-black tint needs about 70 %, a coloured one more, an opaque slab
  (`brutal`, `comic`, `riso`, `paper`, `sketch`) is 94 to 100 %.
- **`glass` is an effect.** It keeps as much of the picture as the skin can; its text has a
  halo (a soft shadow) but no contrast promise, and over a light or busy picture it may not
  read well. Text that must be read goes on `smoke` or `milk`. The engine warns about a
  `glass` on a slide without a picture (no `layout="full"`, no `<img>`, `<video>`, `<demo>`
  or texture on it): `glass is an effect over a picture; without one it takes the slide's
  text colours and no halo; text belongs on smoke or milk`.
- **Without a picture** (the same slides the warning names) a `glass` keeps its panel but
  its text takes the slide's own colours (`--ax-fg`, `--ax-muted`, `--ax-accent`, so it
  follows the skin) and loses the halo. Where a skin sets the lines on bands (`brutal`, `riso`),
  the bands stay and keep their light text. In `soft`, all three panels on a slide without
  `layout="full"` become raised slabs in the skin's colours, without a halo.
- **No density control.** There is no variable for authors: a panel that is too dense is the
  other role or a different picture. The panel variables `--ax-panel-*` belong to the skin
  (see Skins); set on one panel they warn.
- On `layout="full"` all other children sit on top of the picture, placed freely with `at`
  or centred without `at`. An `<h1>` stays the title at the top left;
  `<h1><span class="glass">…</span></h1>` puts it on a panel.
- `class="accent"` on a panel becomes lighter (`smoke`, `glass`) or darker (`milk`) than the
  skin's accent, so that it stays legible: `var(--ax-panel-accent)`. For an accent label on
  `milk`: `<small style="background: var(--ax-panel-accent); color: var(--ax-panel-milk-tint); border-radius: 1em; padding: 0.15em 0.7em">…</small>`.
- Panels morph: a panel with `morph` glides to the next slide, also between the three
  classes (say `glass` to `milk`, `smoke` to `milk`): tint, blur, edge, corners and shadow
  blend where the skin gives both the same layers, the rest switches at the midpoint.
- In the export (PDF and PPTX) there is no blur; instead the panel is tinted more densely
  (`smoke` and `milk` 60 % plus half their density, `glass` 30 % more than on screen).

**From before 0.49.0.** `frost` and the colour-following `glass` are gone, without aliases;
the engine warns about each leftover. Every `frost` becomes `smoke` or `milk`, whichever
fits the look; a `glass` that carries running text becomes `smoke` or `milk` too (keep
`glass` for a word or a title where the picture should show). Delete density styles such as
`style="--ax-smoke: 30%"` and `:root { --ax-milk: 80%; }`: the variables `--ax-glass`,
`--ax-frost`, `--ax-glass-tint` and the other old `--ax-glass-*`, `--ax-smoke…` and
`--ax-milk…` are no longer read. `var(--ax-milk-accent)` is now `var(--ax-panel-accent)`,
`var(--ax-milk-tint)` is `var(--ax-panel-milk-tint)`, `--ax-glass-grain` is `--ax-grain`.

## Parallax: `<backdrop>`

A `<backdrop>` is a band behind or in front of the whole talk. When you page through, it
moves along at its own speed: slower at the back, faster at the front. That gives the depth
effect. The band sits directly in `<deck>`, not in a slide. Its content is **one tile**; the
engine repeats it endlessly across the whole talk.

```html
<deck>
  <backdrop layer="bg">
    <svg viewBox="0 0 1920 1080" fill="none" stroke="var(--ax-faint)" stroke-width="5">
      <path d="M0 830 C 480 730, 1440 930, 1920 830"/>
    </svg>
  </backdrop>
  <backdrop layer="fg">
    <svg viewBox="0 0 700 1080" fill="none" stroke="var(--ax-line)" stroke-width="8">
      <path d="M0 985 H700 M350 945 V1080"/>
    </svg>
  </backdrop>
  <slide> ... </slide>
</deck>
```

- `layer="bg"` lies behind the slides (factor 0.15), `layer="fg"` in front (factor 1.3). A
  number sets the factor directly: below 1 behind, above 1 in front, the smaller the further
  away (`layer="0.02"` for a moon that barely moves). The defaults for `bg` and `fg` are
  changed by `<deck parallax="0.15 1.3">`.
- The tile is the full slide height (1080) and keeps its aspect ratio. Inline SVG needs a
  `viewBox` for that; `viewBox="0 0 W 1080"` gives a tile of width W. An `<img>` works too,
  but then does not follow the skin.
- The band becomes **seamless** when the start and end of the tile match: lines end on the
  right at the same height at which they start on the left, curves additionally with the same
  slope.
- Use foreground bands sparingly and only at the edge (say at the bottom), otherwise they
  cover the content.
- If the camera stands still with `transition="stay"`, the bands still glide to their next
  position, so the landscape does not jump.
- Example: `examples/halloween/` in the framework repo, section "A night scene" (the bands
  run behind the whole deck).

## Sound: `<slide sound>` and `<player>`

```html
<slide sound="assets/creak.mp3"> ... </slide>
```

- The sound plays when you arrive on the slide with a **forward** step. Backwards it stays
  silent (otherwise it would play again on every step back), likewise on jumps (number +
  Enter, Home/End) and in the export.
- Formats: whatever the browser plays, so `mp3`, `ogg`, `wav`. Path relative to `index.html`.
- The sound comes without delay: the file is already loaded on the neighbouring slide. If the
  file is missing, the browser console and `export.py` warn.
- A sound on the very first slide does not play by itself: browsers play sounds only after a
  key has been pressed or a click made on the page once. From the second slide on that is
  always the case in a talk; after a reload (F5), page once. For the first slide, put an
  empty slide before it or use a `<player>`.
- `sound-volume="0.5"` (or `"50%"`): play more quietly. `sound-leave`: see below, the default
  here is `keep` (short noises simply run out).

**Player:** a button for playback, for music you start yourself.

```html
<slide id="intro" bare>
  <h2>Something's Brewing</h2>
  <player src="assets/song.mp3" volume="0.8" leave="duck">The Oil Remembers</player>
</slide>
```

- Round play/pause button in the accent colour, next to it the text from the tag (may be
  omitted), time, progress bar (click or drag to seek) and volume slider. A click on the
  speaker mutes all sounds, like **M**.
- **P** starts or pauses the first player of the current slide, without the mouse.
- Buttons take no focus: after a click, Space and arrows page on as usual. The slider gives
  the keyboard back as soon as it is released.
- `volume="0.8"` (or `"80%"`): initial value of the slider, default 1.
- `leave`: what happens on leaving the slide while the music is playing:

| Value | Effect |
|---|---|
| `stop` | fades out in 0.8 s and stops (default for the player) |
| `duck` | continues at a quarter of the volume, loud again when back on the slide |
| `keep` | continues unchanged (default for `<slide sound>`) |

- Width 18em at font size 0.6em; place freely with `at`, wider or narrower with
  `style="width: …"`. Colours from the skin (`--ax-accent`, `--ax-fg`, `--ax-faint`, `--ax-muted`).
- The file is loaded completely on reaching the neighbouring slide; seeking in the bar
  therefore works with any server. If the file is missing, console and `export.py` warn.
- In print and export the player's space stays empty.
- **M** mutes all sounds and unmutes them again; while muted, a crossed-out speaker sits at
  the top right.

## Export: PDF and PPTX

```
python export.py                 PDF and PPTX into export/ (the Run button works too)
python export.py --pdf           PDF only
python export.py --skin paper-light   in another skin, shipped or of the extras (default: the deck's own), say a light one for printing
python export.py --scale 2       PPTX images in 3840 × 2160 instead of 1920 × 1080
python export.py --log --json    messages additionally to export/<talk>.log and .json
python export.py --pptx --transitions   also inspect live slide changes
```

`--transitions` opens the live deck after export and saves one PNG per adjacent pair,
starting at `export/transitions/001-002.png` (JSON field `transitions`). It advances the
engine clock halfway through the change. Cuts show the destination. Independent CSS
animations and demo clocks keep running. Check timing and interaction live.

Read the complete report. A fixed `<lines>` range can hide peaks. Check clipping
warnings, arrow labels overlapping boxes or other labels, and invalid SVG paths.
Layout checks cover resting slides. They cannot verify a claim or detect every collision.

- Needs Chrome or Edge (runs invisibly in the background), nothing else.
- Every slide becomes one page, as it looks when you stand on it: with parallax bands in
  their place, footer and progress bar. Transitions and morph do not exist on paper.
- **PDF:** text, formulas, SVG, diagrams and scatter plots stay vectors (sharp, text searchable).
- The glow of `<img ambient>` is a small picture of its own and is exported as on screen.
- **PPTX:** every slide one image, not editable. Meant for other people's machines on which
  only PowerPoint runs. The images are additionally available as PNG in `export/png/`.
- **Contact sheet:** every PPTX export also writes `export/overview.png` with numbered
  thumbnails of the exported slides in order. After 60 slides the next sheets are
  `overview-2.png`, etc. With `--page sample.html` the first sheet is `sample-overview.png`.
  The `overviews` array in `--json` lists the sheets from this run. PDF-only runs skip them.
- Demos: set `still` if the state right after loading shows nothing.
- An inline `<svg>` may appear on several slides with the same ids in its `<defs>` (gradients,
  clip paths, masks, markers), as a morph pair does: live, in the morph and in the export it
  draws on every slide. Different elements with the same id on different slides draw wrongly
  (`url(#id)` always finds the first one); the engine warns about that.
- Tables with scroll bars appear as they stand on the slide: only the visible part. For the
  export, prefer setting `rows`.
- **Messages:** at the end `export.py` lists errors and warnings from the talk, with slide
  number: unknown tags, unknown or misspelt attributes on alexplain tags, invalid values
  (`layout="splt"`), arrows to boxes that do not exist, formulas that cannot be typeset,
  missing data columns, and text that does not fit (cut off in a diagram box, out of its `at`
  box, off the slide, into the footer; see Layout recipes). The same
  messages appear in the browser console (the layout ones with `?print` only, where every
  slide is laid out). `--log` writes them one per line into a file
  (without the terminal's line breaks), `--json` additionally title, slide count and output
  paths as JSON; both optionally with a custom file name (`--log messages.txt`). The output
  is always UTF-8, also in PowerShell.
- **Viewing slides without a browser** (say as an AI assistant): `python export.py --pptx`
  writes resting slides as `export/png/001.png` etc. Add `--transitions` for midpoints.
- Ctrl+P in the browser prints the same view. There, however, demos that have never been
  loaded are missing; `export.py` waits for everything.
- `export/` does not belong in the talk's repo (the template ships a `.gitignore`).

## Single file: a talk that runs from a double click

```
python standalone.py                       export/<folder name>.html (the Run button works too)
python standalone.py --out D:/stick --name my-talk   another folder and file name
python standalone.py --max-inline-mb 200   allow a larger file (default: stop above 100 MB)
python standalone.py --keep-comments       keep the HTML comments (default: removed)
```

For a conference that takes a file instead of your laptop: one HTML file, opened with a double
click (`file://`) in Chrome or Edge, without a server and without a network. It is the one build
step alexplain has, run once per talk when it is finished; the talk folder stays as it is (the
build writes nothing into it, not even for a moment, except the output file in `export/`).

- **In the file:** the engine, the skin, KaTeX for formulas, the glyph outlines for `write`, all fonts, every picture, data
  file, colormap, sound and demo the slides name (demos with their stylesheets, scripts, data
  and workers). Backup slides stay in and work with `?backup=`.
- **What it can do:** everything a talk does on the screen: navigation with the keyboard and a
  clicker (arrows, PgDn/PgUp, Space, B and `.` for black), F, H, P, M,
  morph, charts, formulas, demos with keyboard and the skin's colours, sounds and players. `#12`
  in the address works as usual.
- **Fixed at build time:** the skin, and with it dark or light. **Shift+T**, `?skin=`, **E** and `?edit` do nothing in the
  file, and the overview corner is gone. Change the skin in `index.html` and build again.
- **HTML comments are removed**, so speaker notes do not reach the organisers. `--keep-comments`
  keeps them (for a file only you use).
- **Size:** keep the file under about 100 MB. Up to there it opens in about a second; larger
  files load slowly and need a lot of memory. Above `--max-inline-mb` (default 100) the build
  stops and names the largest files. A video does not belong in the file: hand it in
  separately (the build warns about one).
- **Tested** in Chrome and Edge on Windows. Firefox and Safari are untested.
- **Does not work in the file:** anything that loads from the internet (a demo or a picture
  with an `http` address, a web font) needs a network in the hall; links to other local files
  (`<a href="notes.html">`; the build warns); a deck's own effects module that loads more
  files at run time; `?edit` and its saving.
- Why not just copy the folder: a browser loads neither the engine's modules nor data files,
  formulas and demo colours from a folder opened with a double click. The file carries all of
  that inside.
- Built from an older engine copy, the build stops: update the talk first with
  `update_deck.py` from the alexplain repo.

## Slide overview and reordering: `?edit`

```
python serve.py                  in the talk folder, then open index.html?edit
```

From the talk: press **E**, or choose "Slide overview" in the corner menu (see Keys during the
talk). Both open the overview on the current slide and keep the other URL parameters (`?dev`,
`?skin`).

- All slides as a grid of small cells, the order of `index.html`. Above every cell a badge:
  number, `#id`, the `transition` if set and, for slides in a chain, `chain 2/5`.
- **Chains:** consecutive slides joined by morph pairs other than the title (see Transitions
  and morph) get a bracket underneath, a thin line with short uprights at both ends; a chain
  that wraps to the next row gets one piece per row. Slides joined only by a title morph
  (`<h1 morph>`) form no chain and get a thin mark on the left edge instead.
- **Reordering:** drag a slide to a gap; a bar shows where it will land. A slide of a chain
  moves alone; the link handle at the left end of a chain's bracket moves the whole chain. If a move separates slides that morph into each other, the bar turns orange and
  says which morphs it breaks ("breaks morph 13 ↔ 14"); dropping is still allowed.
- **Selection:** a click selects a slide (dashed frame), Shift+click or Shift+arrows extend it
  to a range of neighbouring slides. Dragging a slide of the range moves the whole range.
- **Saving:** every change is written by `serve.py` to `index.html` at once; there is no save
  button. Slides move as whole blocks, `<slide>` to `</slide>` together with the comments and
  blank lines directly above them; everything else (`<data>` between slides, indentation, line
  endings) stays untouched. The previous version is kept as `index.html.bak` (one step,
  overwritten by the next change).
- **Live or reload:** almost every change shows at once: moves, backup, delete, duplicate,
  new and pasted slides, every slide property including type and texture (also a picture), every deck
  setting of the panel (speed is only written, the overview has no transitions) and source
  edits of slides without charts and the like (the grid glides; with "reduce motion" set in
  the system it jumps). The page reloads for new or edited slides with charts, tables,
  diagrams, formulas, demos or sound, which the engine sets up on load; the selection and the
  scroll position survive the reload.
- **Read-only:** served by anything but the deck's own `serve.py` (another server, `file://`),
  the overview only shows; the panel says so and every control is off (the Skin select
  still previews). Decks created before
  the overview have an older `serve.py`, and one older than the engine makes the panel say
  "serve.py is older than the engine: update it": `update_deck.py` replaces it if its `ROOT`
  line is still the template's (the old one goes to `serve.py.bak`), otherwise copy `serve.py`
  from the template and set `ROOT` again.
- **Changed elsewhere:** if `index.html` was changed on disk since the overview loaded (an
  editor, another tab), nothing is written; the panel says "reload the page" and turns every
  control off until you do.
- Demos are not loaded in the overview, their cells stay empty. `?print` wins over `?edit`.
- `<img grade>` and `<img ambient>` are graded and get their glow in the cells too, also in
  the preview of a source edit and on new slides.
- Needs CSS `zoom`: Chrome and Edge are fine, Firefox from version 126.

**The panel** on the right has four folds (open or closed is remembered per browser); the
info icon at the end of a row explains it.

- **Deck:** Skin: a select and the button **Write to deck**. The select is only a preview, as Shift+T: the skin shows at
  once, is kept for a reload in this tab (see Skins) and nothing is written; it shows the skin
  in view, also one from Shift+T, from the stored preview or from `?skin=`. Its entries are
  all shipped skin names (dark and light sides) plus the skins of the extras named in the file,
  the cycle or the view, and "own: path" for every skin file of the talk's own (in `skin`, in
  `skins` or in view). Write to deck writes the skin in view as `<deck skin>` (`slate`
  removes the attribute) and changes nothing else in the file; it is on only while the view
  differs from the file, and then the line under the select names the file's skin ("In the
  file: riso"; a name that is not shipped as "name (unknown)"). Back to the file's skin
  without writing: choose it in the select (a new tab starts from the file anyway).
  Ctrl+Z undoes a write and shows the old skin again. Read-only the select still previews,
  Write to deck stays off. The Shift+T cycle (`skins`) has no field here (a checkbox per skin
  would bloat the panel); write it in the source. Footer, Progress, Speed (empty = 1200 ms) and Font (Inter
  or serif), see `<deck>`: attributes.
  Text fields are written on Enter or when you leave them; Esc puts the old value back.
- **Slide:** Id, Transition (auto = no attribute), Layout, Type (none, title, chapter, quote;
  written as `<slide type>`, applied live; a picture texture set in the source shows as a note
  "texture: path" and is edited in the source), Bare and Backup (the same as a drop
  at the rule). With a range selected, a row shows the common value (mixed: nothing marked)
  and a change applies to every slide of the range; Id is then off. Duplicate copies the
  selection after itself without the ids, New after adds a slide with a heading and a
  sentence (the Text template), the arrow next to it opens the template chooser (see Slide
  templates below), Delete removes the selection from the file.
- **Source:** the slide's block as it stands in the file, shown without the common indent of its
  lines (put back on save) and with long lines wrapped softly. While you type, plain slides
  show the change in their cell; the others after saving. Ctrl+S saves, Ctrl+Z reverts to the
  saved text. Under the field, unknown tags and misspelt attributes are listed (as the browser
  console does on load). Selecting another slide or leaving the overview saves first. With a
  range selected the field is hidden.
- **Keys:** the table below.

**Slide templates.** The arrow next to New after (or Shift+N) opens a chooser with one tile
per template: a miniature of the slide in the current skin, its number and its name. A
click, Enter on the highlighted tile or its number (1 to 9, 0 for the tenth; the eleventh has
no key) inserts the
template after the selection (after its last slide for a range) and selects the new slide;
the arrows move the highlight, Esc, a click outside or another selection close it. Off in
read-only mode, like every control. Undo, redo and live or reload behave as for New after:
every template shows at once except Demo, which reloads the page.

| # | Template | What it is for |
|---|---|---|
| 1 | Text | heading and one sentence; what New after and N insert |
| 2 | List | heading and three short points |
| 3 | Statement | one centred sentence (`<h2>`), no title |
| 4 | Text and picture | `layout="split"`: picture left, a sentence right |
| 5 | Picture | heading and one picture with `ambient` |
| 6 | Picture with a panel | `layout="full" bare`, one sentence on a `smoke` panel placed with `at` |
| 7 | Picture with notes | `layout="full" bare`, three short `milk` and `smoke` notes placed with `at` |
| 8 | Section | `<slide type="chapter">` with an `<h2>` chapter title, in the look the skin gives chapters |
| 9 | Quote | `<slide type="quote">`: a `<blockquote>` and its `<cite>` |
| 10 | Two columns | `layout="split"` with a short text on each side, for a comparison |
| 11 | Demo | heading and a `<demo>` |

The sources follow the style rules above (no ids, colours only through variables); their
text is meant to be replaced. They live in `engine/core/templates.js`, as data, also for
scripts. Pictures in templates point at `engine/placeholder.svg`, a neutral landscape with a
dashed frame and a picture sign, and the demo at `engine/placeholder-demo.html`, a page that
says where your demo goes and follows the skin. Both ship with the engine, so a new slide
never shows a missing file; the path follows the engine folder the page links (`engine/` in
a talk). A placeholder left in the deck is reported, with its slide number, in the browser
console and by `export.py` ("placeholder picture from a template: replace src=..."), and in
the lint line under the source field. Replace the `src` with your own file.

**Clipboard.** Ctrl+C copies the selected slides as text (their source blocks), Ctrl+V pastes
`<slide>` blocks after the selection, also from another deck in another tab or from a text
editor. A pasted id that the deck already has is dropped; text without a `<slide>` block is
refused.

**Undo.** Ctrl+Z undoes the last change of the overview, Ctrl+Y redoes it, up to 100 steps
back. The history belongs to the browser tab and survives
reloads; it is dropped when the file is changed by other means. `index.html.bak` still holds
only the last step.

**Backup slides.** Under the grid runs a rule labelled "Backup". Slides dragged below it stay
in the file but are left out of the talk; dragging them back above the rule puts them back in.
In the file a backup slide is `<slide hidden ...>`, and backup slides sit at the end of
`<deck>`, after all live slides. The talk, the print view, PDF/PPTX export and `{total}` skip
them; morphs, sounds and textures behave as if they were not there (two live slides with a
backup slide between them are neighbours and morph). The overview shows every slide in file
order, backup slides dimmed with the badge "backup" and never in a chain. Where the pointer
is decides: above the rule the drop stays in the talk, anywhere below it (also the empty area
when there is no backup slide yet) it goes to the backup, on the rule itself the half you
point at decides. The bar then says "to backup" or "back into the talk". A move within the
talk or within the backup only reorders. A double click (or Enter) on a backup slide opens
the talk on that slide as a guest (`?backup=<id>`, see below). You can also write `hidden` by hand; a hidden slide in the middle of
the deck is skipped in the same way and shown dimmed where it is, left of the rule.

| Key | Effect |
|---|---|
| + / - | one column fewer / more: the cells always fill the width (also the slider in the panel; 2 to 10 columns, remembered per browser) |
| 0 | five columns |
| Shift+T | next skin of the cycle, without the sweep; a preview, `<deck skin>` is not written |
| Esc | leave a field of the panel; cancel a drag; otherwise leave the overview on the selected slide |
| click | select the slide (dashed frame; the address follows, except for a backup slide) |
| Shift+click, Shift+arrows | extend the selection to a range |
| double click | open that slide in the normal view (a backup slide as a guest, `?backup=`) |
| Enter | open the selected slide in the normal view |
| arrows | move the selection: left / right one slide, up / down one row; Home / End first / last |
| drag | move the slide, or the whole selected range |
| drag the link handle | move the whole chain |
| drop below the rule | make the slide a backup slide (above the rule: back into the talk) |
| Del | move the selection to the backup |
| Shift+Del | delete the selection from the file (Ctrl+Z undoes) |
| Ctrl+D | duplicate the selection (without ids) |
| N | new slide after the selection (the Text template) |
| Shift+N | template chooser; in it: arrows move, Enter or 1 to 9 and 0 insert, Esc closes |
| Ctrl+C / Ctrl+X / Ctrl+V | copy / cut / paste slides as text |
| Ctrl+Z / Ctrl+Y | undo / redo (Ctrl+Shift+Z also redoes); in the source field Ctrl+Z reverts unsaved text |
| Ctrl+S | save the source field |

The other talk keys (arrows, F and so on) are off in the overview.

## Importing PowerPoint

```
python pptx_import.py SOURCE.pptx                  all slides
python pptx_import.py SOURCE.pptx --slides 3,5-7   a selection
python pptx_import.py SOURCE.pptx --list           only list the slides
```

- Standard library only. Without arguments (Run button) a dialog asks for the `.pptx`.
- The result is a rough draft for reworking, not a finished deck: `pptx-NAME.html` holds only the
  imported slides (view it via `python serve.py`, then `/pptx-NAME.html`), `assets/pptx-NAME/` the
  images and chart data (CSV) from the file. Copy slides one by one into `index.html` and rework them.
- Drawn shapes become inline SVG, colours become `--ax-*` variables, text in shapes becomes
  `<foreignObject>`, titles `<h1>`, text placeholders `<p>`/`<ul>`. Charts arrive as CSV data plus a
  placeholder and a hint which tag to rebuild them with (`<bars>`, `<pie>`, `<lines>`, `<scatter>`).
  Whatever cannot be carried over is left as a hint in the result and in the output.
- Example: `tests/fixtures/pptx/` in the framework repo (`source.pptx` and its import `pptx-source.html`,
  the fixture of `tests/pptx_selftest.py`).

## Keys during the talk

| Key | Effect |
|---|---|
| → ↓ PgDn Space Enter | next slide |
| ← ↑ PgUp Shift+Space | previous slide |
| Home / End | first / last slide |
| number, then Enter | jump to that slide |
| Shift+T | next skin (`<deck skins>`, see Skins) |
| E | slide overview (`?edit`) on this slide |
| F | fullscreen on/off (F11 works too) |
| B or . | blank screen (empty canvas), again: back on |
| P | player on this slide: play/pause |
| M | mute all sounds, again: unmute |
| D | draw on the slide with the mouse or a pen, again: stop |
| S | show: draw ink that fades, again: stop |
| C | clear the ink of this slide |
| Z | undo the last stroke of D on this slide |
| Esc | stop drawing; take the keyboard back from a demo or a filter field |
| H or ? | key help (closes again with H, Esc or its X in the top right) |

**Corner menu.** Rest the mouse in the top left corner of the screen: a menu opens with every
action of the table above as a click, the key beside each entry (so it doubles as a reminder).
Previous / next / first / last slide, slide overview, next skin (only with `<deck skins>`),
fullscreen, blank screen, the player of this slide and mute (only in decks with sound), draw,
fading ink, clear, undo, the keys of effects modules (`api.key`, with their help text) and the
key help. A tick marks what is on (fullscreen, blank, mute, draw, fading ink, help). A click
runs the entry and closes the menu; the keyboard stays where it was, so a demo keeps its keys.
The menu sits above the blank screen, so blanking can be undone from it. The corner is
invisible until then, not on touch screens, not on paper and not in `?edit`; in a standalone
file it lacks the overview and the skin entries. Going to a slide by number is keys only.

**Drawing on a slide.** D switches drawing on: the mouse (or a pen, its pressure sets the width)
draws on the current slide, the cursor is a dot of the ink. S does the same with ink that fades:
it stands about a second after the last stroke is lifted, then fades out, all strokes of one
gesture together (a pointer that leaves a trace). D and S switch to each other; the same key
again, or Esc, stops. While drawing stays on, paging on draws on the next slide. The ink of D
stays on its slide: it travels with the slide and is there again when the talk comes back, also
after a reload or a visit to the overview (`?edit`) in the same browser tab (kept per slide, by
its `id` or else its text; a slide whose text was changed loses its ink). C clears the slide,
Z takes back its last stroke. Colour, look and
width are the skin's (`--ax-ink`, `--ax-ink-style`, `--ax-ink-width`, see Colours and themes):
a pen in most skins, `glow` in `aurora`, `fjord`, `glass-dark` and `terminal-dark`, a
highlighter in `riso`, a pencil in `blueprint` (yellow on blue, graphite on paper) and `sketch-light`,
chalk in `sketch-dark`.
A skin switch redraws the ink in the new look. Not on a slide with a `<demo>` (the demo keeps the
mouse), never on paper, in the export or in `?edit`; a morph does not carry the ink across, it
fades with its slide. While drawing, the mouse does not reach links, tooltips or table filters
on the slide.

Effects modules (`<deck fx>`) can assign further letter keys; they then appear in the key help
as well. Such keys also work in a demo as long as no control there has focus (not with
`keys="demo"`).

In fullscreen F5 does **not** reload the page, because clickers send F5 as "start"; outside
fullscreen as usual. Jumps over more than one slide are hard cuts, single steps travel across
the canvas.

## For scripts and demos: `window.alexplain`

`alexplain.index`, `.total`, `.theme`, `.skin`, `.go(i)`, `.next()`, `.prev()`,
`.setSkin(value)`, `.nextSkin()` (Promises, see Skins), `.skins`, `.sounds` (list `{src, slide, paused, volume, muted}` of all sounds and players), `.ink` (`{mode, slides}`: `'draw'`, `'show'` or `null`, and per slide `[kept, fading]` strokes; `null` in print and `?edit`).
`.total` and `.index` count the live slides only: backup slides (`<slide hidden>`) are not
part of the talk (in `?edit` both count every slide in file order; with `?backup=` they count
the guest too, at its place).
On every slide change `document` fires the event `alexplain:slide` with
`detail = {index, slide, kind, duration}` (transition kind and arrival time in ms),
after a skin switch `alexplain:skin` with `detail = {skin}`. `alexplain.ready` is a promise that resolves when fonts, data and
images are loaded. `.theme` (read-only) is `'dark'` or `'light'`, the side of the skin in force; it
changes only with the skin.

URL parameters: `?skin=fjord` starts in
that skin (names only, no paths; over the skin kept from the last visit; see Skins), `?print` shows the print view (all slides
one below the other, as in the export), `?print=5` only slide 5. `?dev` shows the slide number
and id small in the bottom right corner (`12 / 40  #intro`), also on `bare` slides and without
a `footer`; never in print. `?edit` opens the slide overview (see
[Slide overview and reordering](#slide-overview-and-reordering-edit)). `?speed=100` plays every transition in
100 ms, for checking a deck quickly; `?print` ignores it. `?backup=spare` (an id) or `?backup=6`
(position in the file, 1-based, backup slides counted) adds that backup slide to the talk for
this page load, as a guest at its place in the file, and starts on it; the arrows go on to the
live slides around it. Footer, progress bar, `?dev`, slide numbers and the address still count
the talk (the guest gets the number of the live slide before it), print leaves it out, and E
drops the parameter again. A position or id that is not a backup slide only warns. Parameters combine: `?dev&skin=paper-light`.

In the overview `alexplain.edit` exists. State: `.order` (slide ids in file order), `.hidden`
(`hidden[i]` true for a backup slide), `.rule` (gap index of the Backup rule), `.chains`
(`[{from, to}]`, 0-based, inclusive), `.selected` (index of the focused slide), `.selection`
(`[lo, hi]`), `.writable`, `.ready` (promise, resolves to `writable`), `.rev` (revision of the
file), `.deck` (the `<deck ...>` tag as text), `.sources` (the source block of every slide) and
`.history` (`{undo, redo}`, the number of steps). Writes: `.run(ops)` sends ops to `serve.py`,
updates the page or reloads it and returns a promise of the answer; the ops are
`{op: "move", from: [i, j], to: k}`, `{op: "set-attr", from: [i, j], name, value}` (value
`true`, `false` to remove, or a string; `target: "deck"` instead of `from` for the `<deck>`
tag), `{op: "replace", from: [i, i], source}`, `{op: "insert", to: k, source}` and
`{op: "delete", from: [i, j]}`; indices count in the order left by the op before.
`.post(ops)` sends without updating the page. `.opsFor(unit, k, belowRule)` gives the ops a
drop of `unit = {from, to}` at gap `k` sends (a `move`, then a `set-attr` of `hidden` at the
new position when the backup state changes; `belowRule` only matters at `k === rule`).
Further: `.select(i)`, `.extend(i)` (Shift+click), `.source(i)`, `.setSource(i, text)` (as
if typed), `.save()`, `.undo()`, `.redo()`, `.copyText()` (what Ctrl+C copies),
`.pasteText(text)` (a paste of that text), `.duplicate()`, `.newAfter()`, `.backup()`,
`.remove()` and `.section(name, open)` (open or close a fold of the panel: `deck`, `slide`,
`source`, `keys`). Templates: `.templates` (`[{id, label}]` in chooser order: `text`, `list`,
`statement`, `split`, `picture`, `panel`, `notes`, `section`, `columns`, `demo`),
`.newFrom(id)` (inserts that template after the selection, as a click in the chooser;
promise of the answer) and `.chooser(open)` (opens or closes the chooser, returns whether it
is open).

## Effects modules: `<deck fx>`

`<deck fx="name">` loads the module `engine/fx/name.js` at startup. A module brings its own
tags and attributes; what exists is listed in this section. Without `fx` the engine loads
none of it, and the module's tags count as unknown (warning). Separate several modules with
spaces. An unknown name gives a warning.

### `fx="halloween"`: spiders and ghosts

```html
<deck fx="halloween" cobwebs ghost-key="g" lightning-key="l" lightning-sound="assets/thunder.mp3">
  <slide><radar morph="pet" data="pets" range="0 10" highlight="Spider"></radar></slide>
  <slide><spiderweb morph="pet"></spiderweb></slide>

  <slide ghost="2" sound="assets/boo.mp3"><h2>Boo!</h2></slide>
  <slide lightning><h2 flicker>Thunderstorm</h2></slide>

  <slide><bars morph="rip" data="pumpkins" label="cause" value="count" orient="h" values></bars></slide>
  <slide><graveyard morph="rip"></graveyard></slide>

  <slide><dendrogram morph="clan" orient="up">((Vampire:0.2,Bat:0.2):0.5,Werewolf:0.7);</dendrogram></slide>
  <slide><deadtree morph="clan"></deadtree></slide>
</deck>
```

| Tag / attribute | Effect |
|---|---|
| `<spiderweb>` | a spider web with a spider on a thread, as large as the space it gets (like a chart). Spokes, ring threads sagging inwards, slightly irregular |
| `spokes="8"`, `rings="6"` | number of spokes and rings. Default: those of the `<radar>` with the same `morph` name, otherwise 8 and 6 |
| `seed="2"` | a different random pattern (default 1; the same stays the same, also in print) |
| `spider="off"` | without spider |
| `<graveyard>` | a graveyard: gravestones on a strip of earth with tufts of grass, slightly askew, a cross on the tallest (or the highlighted) one. With a `<bars>` of the same `morph` name: one stone per bar in its order from left to right, as tall as the value (the smallest at least a third of the tallest), the name as inscription, with `values` on the bar "† value" below. The type shrinks if the name does not fit |
| `stones="5"` | without a matching `<bars>`: that many nameless stones (default 5) |
| `cross="off"`, `grass="off"` | without cross, without grass |
| `moon="off"` | without moon. Otherwise a full moon with a faint halo stands at the top right behind the stones |
| `bat="off"` | without bat. Otherwise every 12 seconds a bat flies past the moon as a silhouette (the first shortly after arrival); in print it hangs still in front of the moon |
| `seed="2"` (on `<graveyard>`) | different tilts and tufts of grass |
| `<deadtree>` | a dead tree: crooked trunk on a strip of earth, bare branches with small twigs, bats hanging from some. With a `<dendrogram>` of the same `morph` name: one branch per edge, same branching and order, the root is the fork above the trunk, the leaf names sit at the tips (highlighted ones in accent colour, and a bat hangs there first). The tree grows in the direction of the dendrogram: from `orient="up"` (and `h`) it stands, from `orient="v"` it hangs from the ceiling. For a standing tree, draw the dendrogram with `orient="up"` |
| `leaves="7"` | without a matching `<dendrogram>`: that many nameless twigs (default 7) |
| `bats="2"`, `bats="off"` | number of bats. Default: a third of the leaves, 1 to 4; they prefer to hang from flat twigs |
| `labels="off"` | without leaf names |
| `flip="off"`, `flip="on"` | the tree hangs from the ceiling (trunk from above, crown downwards, no ground) or stands, regardless of how the dendrogram lies. Against its direction the morph flips the branches over |
| `seed="2"` (on `<deadtree>`) | different curvatures, tips, bat positions |
| `duration="5000"` | (on `<spiderweb>`/`<graveyard>`/`<deadtree>` or the chart before it) duration of the morph in ms. Default: three times `speed` |
| `<deck cobwebs>` | cobwebs fixed in the screen corners, above everything, swaying slightly; a small spider hangs in one of them. Without a value top right and bottom left, otherwise name the corners: `cobwebs="tl tr"` (`tl tr bl br`) |
| `<slide ghost="2">` | arriving on the slide with a forward step, that many half-transparent ghosts fly across the screen in wavy paths (about 2 to 3 s, in front of everything else). Not backwards, not on jumps, not in print. Only on slides that have it, never at random. Sound with `sound` (own file) |
| `<slide lightning>` | arriving on the slide with a forward step, lightning flashes: a jagged bolt with branches comes down from the top into the picture, plus two to three bursts of light over the whole screen in about 0.75 s, bright on `dark`, dark and weaker on `light`. Like `ghost` not backwards, not on jumps, never in print; combinable with `ghost`. With `lightning-sound` thunder comes with it |
| `<deck ghost-key="g">`, `ghost-key="g 3"` | **secret key:** the key sends ghosts past at any time (two without a number), like `<slide ghost>` |
| `<deck lightning-key="l">` | **secret key:** the key makes lightning flash at any time, like `<slide lightning>` |
| `<deck lightning-sound="assets/thunder.mp3">` | sound for every flash (key and `<slide lightning>`), from the start; M mutes it too. If the file is missing there is a warning, the lightning comes anyway |
| `flicker` | on any text element (`<h1 flicker>`, `<p flicker>`, `<box flicker>`): the text flickers like a broken lamp, irregular short dropouts with a slight glow. Several elements do not flicker in step. Never in print, not with "reduce motion" set in the system |
| `<datatable haunted="Hugo, Greta">` | **haunted rows:** the rows with these values of the `key` column twitch briefly every 7 to 11 seconds (offset, tilt, accent colour, spaced letters, briefly almost gone). Stays with the row while sorting and filtering. A key that does not exist does nothing (no warning) |
| `<slide flashlight>`, `flashlight="320"` | **flashlight:** the slide lies in the dark, a round cone of light follows the mouse (start: centre). The value is the radius in pixels (80 to 900, default 260). Fades in and out with the slide change (over `<deck speed>`; at once on jumps, with `transition="cut"` and with "reduce motion" set in the system). Corner cobwebs and ghosts stay visible above it; B and H cover everything. Never in print |
| `<scatter alive>`, `alive="0.5"` | **living points:** every one to three seconds a random point of the scatter plot twitches briefly, like an insect. The value is the frequency (`2` = twice as often, 0.1 to 3). Only on the current slide, never in print, not with `mark="density"` |

- **`<radar>` → `<spiderweb>`** (same `morph` name): names, ring values, legend and the other
  polygons fade out; the highlighted polygon (without `highlight` the first) contracts into a
  lump in the centre. The spokes swing into their web position and become threads. The rings
  travel onto their threads and then sag between the spokes. The lump grows legs and a head;
  the spider lowers itself on its thread and bounces. Backwards the same in reverse.
- **`<bars>` → `<graveyard>`** (same `morph` name; only horizontal bars with `value=`, i.e.
  `orient="h"` without `stack`/`group`, otherwise a warning): axes, grid and numbers fade out.
  Each bar rises around its foot end and glides into place, one after another, and becomes a
  gravestone (rounded top, in stone colour). The ground grows from the centre, the names
  travel onto the stones and tilt with them, grass grows, the values appear as "† value",
  finally the cross rises; behind it the moon rises. Backwards the same in reverse.
- **`<dendrogram>` → `<deadtree>`** (same `morph` name): axis, values, cut line and title fade
  out. The dendrogram stretches to the size of the crown (without rotation). Then every edge
  bends into its branch and thickens, from the root outwards; the colours turn to bark, the
  ground and the trunk grow, the names travel to the tips, small twigs sprout, finally the
  bats appear.
  Backwards the same in reverse.
- Colours from the skin: threads `--ax-muted`, spider `--ax-fg`, passing ghosts `--ax-fg` with
  eyes in `--ax-bg` (in a light skin light with a black outline and black eyes). On texture
  slides their colours apply.
- The secret keys appear in the H key help (whoever wants to hide them does not press H in
  front of the audience). They also work in an idle demo, see Keys during the talk.
- **Print and export:** everything still. `<spiderweb>`, `<graveyard>` and `<deadtree>` stand in
  their place, no fly-past, no lightning, no flicker, no haunting, no flashlight. The corner
  cobwebs stand still on every page because they are part of the look.
- Example: `examples/halloween/` in the framework repo (also the example for `<backdrop>`).
