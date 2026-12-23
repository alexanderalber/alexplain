---
name: alexplain
description: Build talks and slides with alexplain (HTML presentation framework, <deck>/<slide>/<demo>/<scatter>/<bars>/<pie>/<diagram>/<datatable>). Use this skill when working in a folder that contains engine/alexplain.js or engine/REFERENCE.md, when slides, a talk, a presentation or a live demo inside a presentation are to be built or changed, or when a new alexplain deck is to be created.
---

# Building alexplain decks

1. **Find the deck folder:** the folder with `index.html` and `engine/`. If there is none yet,
   create one with `python <alexplain-repo>/new_deck.py <target-folder>`.
   **For a new deck, settle the font first**, before any slides exist: if a house font applies
   (for example on a company machine), embed it as described under "House font" in the
   deck folder's `AGENTS.md`.
2. **Read `engine/REFERENCE.md` in the deck folder** before writing slides. Start with
   Quickstart, Storyboard and Style. Plan the sequence, then consult Visual recipes,
   Content library (when present) and the tags you use. On older versions without Storyboard, follow the
   deck's own instructions. The reference is the only
   documentation, matches the deck's engine version and defines tags, attributes and
   style. Do not invent anything that is not in there.
3. Edit `index.html`, `assets/` and `demos/`. Keep generators in `tools/` with rebuild
   instructions in `README.md`. **Never change `engine/`**: if the engine
   lacks something, tell the user (it belongs in the alexplain repo) instead of rebuilding it
   inside the deck.
   To put a web page (for example a tool from a website) on a slide, import it with
   `python demo_import.py <address or file>` in the deck folder; details in REFERENCE.md,
   "Importing a web page as a demo".
4. **Check:** `python export.py --pptx` in the deck folder. It reports errors and warnings
   (typos in tags and attributes, arrows pointing nowhere, text that does not fit) with slide numbers and writes every
   slide as an image to `export/png/`. Review any overview sheets the export lists
   and inspect the changed slides before reporting done.
   `serve.py` is for humans: it opens a browser and runs until stopped, so do not start it in
   the foreground. Where available, use `--guide` for sections and `--transitions`
   for midpoints. Follow the reference's separate Factual review before handover.
