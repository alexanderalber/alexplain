# CLAUDE.md: alexplain (framework repo)

Presentation framework in the browser. This repo is the **framework**; talks live elsewhere
and get a copy of `engine/` via `new_deck.py`. Whoever is working on a talk is in the wrong
repo and should read `engine/REFERENCE.md` in the talk folder.

**Public repo** (github.com/alexanderalber/alexplain, public since 2026-11-29, MIT). Nothing company-specific is
checked in: no corporate skin, colours, patterns or icon sets, no company or product names, also not in comments,
tests, the changelog or commit messages. Such things live in the git-ignored `engine/extras/` (see "Extras" in
`engine/REFERENCE.md`), which is not part of the repo. Nothing from talks (no talk content), no private or
confidential data, no photos of third parties checked in here.

## Status

Version history: `CHANGELOG.md`. Current plan and open points: local working notes
(`HANDOFF.md`, gitignored).

- Non-goals: editable PPTX export, presenter view, running-text layouts, web fonts/CDNs,
  auto-layout for graphs.

## Rules

- **Git: one branch.** Commit directly on `main`, no feature branches and no merge commits, as long as
  nobody else works on the repo (user, 2026-11-24; overrides the global habit of branch plus `merge --no-ff`).
  Push to `origin/main` after a finished step.
- No build step, no bundler, no npm dependencies. Vanilla JS as ES modules.
  The one documented exception to "no third-party code": the vendored KaTeX in
  `engine/vendor/katex/` for `<tex>` formulas, an unchanged local copy (see `SOURCE.txt` there
  for version, origin and hashes, which the selftest checks; `.gitattributes` keeps the files
  byte for byte). No CDN, no npm at run time, loaded only by decks with a formula
  (`engine/tex.js`). No other third-party code. No icon set is bundled: `icons.py` builds one into the
  git-ignored `engine/extras/icons.js` from SVG files in `engine/extras/icons/svg/`. The one documented exception to "no build
  step": `engine/standalone.py` bundles a finished talk once into a single HTML file for
  `file://` (stdlib, no engine bundle checked in, the engine source never rewritten, only its
  mark `<html data-ax-standalone>` read; keep dynamic imports literal). Fonts are not code and follow their own rule:
  OFL only, bundled with the licence text, listed in `engine/fonts/FONTS.txt` (see skins below).
- **Every colour is a CSS variable** (`--ax-*`). Nothing that has colour may bypass this.
  Only exception: data colours from colormaps (`engine/core/colormaps.js`).
- **Themes and skins.** Two themes only, `dark` and `light` (T switches). Their look is a
  **skin**: one CSS file loaded after `alexplain.css` (`<deck skin>`, `?skin=`; resolution and
  the list of shipped names in `engine/core/skins.js`, which must match the files in
  `engine/skins/`). The default skin `slate` is inline in `alexplain.css` and always loaded, so
  a skin may be partial. A skin sets, in `:root[data-ax-theme="dark"]` and
  `[data-ax-theme="light"]`, the `--ax-*` colours plus `--ax-cmap` (colormap name or hex
  stops), `--ax-series` (series colours for `<bars>`/`<pie>`), `--ax-grade` (palette for
  `<img grade>`), `--ax-texture` (default colour of `<slide texture>`: `accent`/`neutral`),
  `--ax-shadow` (shadow under scatter points or `none`), glass and ambient; in `:root` the
  theme-independent texture ramps `--ax-texture-accent`/`--ax-texture-neutral`; and the text
  colours on textured slides (`:is(slide, .ax-hud)[data-ax-texture="accent|neutral"]`). The
  full list is in the comment at the top of `alexplain.css`; `engine/skins/fjord.css` is the
  commented reference skin. Contrast targets per skin and mode: fg/bg at least 7, muted/bg
  4.5, accent/bg 3. No web fonts in a skin: nothing loaded from the internet; a skin may bundle
  one OFL font in its own folder (`engine/skins/<name>/`), with the licence text, listed in
  `engine/fonts/FONTS.txt` (`sketch` does, with Architects Daughter).
- Design rule for texture: only section slides, never behind images or complex content,
  still apart from the parallax while paging, or a slow motion through `motion` in the scene
  (still in print, export, `?still` and with reduced motion; the picture at time 0 is the still
  one), two ramps per skin (accent and neutral).
- DOM-free logic belongs in `engine/core/` so that `tests/_selftest.mjs` can check it.
- **`engine/REFERENCE.md` is the only author documentation** (for humans, Claude, Copilot).
  Every visible change to tags, attributes or keys must be reflected there, in the same commit.
  `skill/SKILL.md` and `template/AGENTS.md` only point to it and stay thin.
- On changes to the engine, bump `engine/VERSION` and `VERSION` in `engine/deck.js` together.
- Export: `python engine/export.py examples/tour` (needs Chrome/Edge).
- Python scripts standard library only (no venv needed), runnable without arguments.

## Tests

- `node tests/_selftest.mjs`: pure logic.
- `python tests/glyphs_selftest.py`: the font reader of `glyphs.py` (CFF charstrings, GPOS kerning) and
  `glyphs.py --check`: the glyph outlines for `write` in `engine/fonts/*.glyphs.js` match the fonts. After
  changing `glyphs.py` run `python glyphs.py` and commit the modules with it.
- `python icons.py --check`: `engine/extras/icons.js` matches the SVG files in `engine/extras/icons/svg/`
  (only with an installed set; without, it says so and exits 0).
- **Extras:** run the tests with and without `engine/extras/` (rename it for the run). Without extras every test
  must pass; the selftest checks installed extras skins like shipped ones, `browser_check` runs its icon and folds
  checks only when they are installed.
- `python tests/pptx_selftest.py`: PowerPoint import (`engine/pptx_import.py`). Builds
  `tests/fixtures/pptx/source.pptx` by hand and imports it to `tests/fixtures/pptx/pptx-source.html`;
  commit both afterwards. Images to look at: `python engine/export.py tests/fixtures/pptx --pptx --page pptx-source.html`.
- `python tests/demo_import_selftest.py`: web page import (`engine/demo_import.py`) on the fake site in
  `tests/fixtures/demo-import/site/`, local and over http; also checks that `examples/tour/demos/widget/` is current.
- `python tests/deckedit_selftest.py`: slide reordering (`engine/deckedit.py`) and the `/_alexplain/edit`
  endpoint of `template/serve.py`, on temporary copies of the tour.
- `python tests/standalone_selftest.py`: single-file build (`engine/standalone.py`): builds the tour and
  the player fixture into a temporary folder, checks them statically and in headless Chrome over `file://`
  (walk, keys that are off, formula, demo theme bridge, data, player), and ten slides pixel for pixel
  against the served tour in both themes (about 2 min; `--edge`, `--keep DIR`).
- `node tests/browser_check.mjs`: starts its own static server and headless Chrome/Edge via the
  DevTools protocol, checks navigation, theme, demo focus, parallax, morph, path morph, written text, scatter plots, bars and pies, diagrams, formulas (`--only tex`, on `tests/fixtures/tex/`), tables, matrix and Sankey, Venn and UpSet, player and sound, print view, slide overview, console errors; screenshots go to
  `tests/_shots/` (gitignored). Look at the screenshots after layout changes.
- Quick by default (about a minute: nav, walk with `?speed=100`, theme, morph, bands, hash, print, fixtures, edit), `--full` before a release or a commit of engine changes. Sections run side by side in 3 tabs (`--jobs N`). While working on one area run only its sections: `node tests/browser_check.mjs --only edit` (comma list, names from `--list`, quick set marked). By default only section slides, one slide per chart kind and the named shots are screenshotted; `--shots all` shoots every slide.
