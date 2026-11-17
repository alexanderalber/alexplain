# This folder is an alexplain deck

Slides live in `index.html`, images and data in `assets/`, live demos in `demos/`.
`engine/` is a copy of the framework: **do not edit it**, it gets replaced with `update_deck.py`
from the alexplain repo.

**Before any work on the slides, read `engine/REFERENCE.md` from the top through "Layout
recipes"** (style, skeleton, slide layouts, text, `at`, the recipes), **then the sections for
what you use** (say Diagrams, Tables, Morph); the contents at the top link them. It lists every
tag and attribute, the style and the rules, and matches exactly the engine version in
`engine/VERSION`. What is not in there does not exist.

Start: `python serve.py` (standard library only), opens the browser and runs until stopped.

A web page as a live demo (say a tool from a website): `python demo_import.py <address or file>`
copies it to `demos/` and prints the slide; see `engine/REFERENCE.md`, "Importing a web page as a demo".

Check without a browser: `python export.py --pptx` reports errors and warnings with slide numbers
(including text that does not fit its box or runs into the footer) and writes every slide as an
image to `export/png/`. Look at the changed slides there.

## House font

For a new deck, before the first slides, find out whether a house font applies (for example on
a company machine). When in doubt, ask the user. If so:

1. Find the font files on the machine. Which file belongs to which font name is in the registry:
   ```powershell
   'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts', 'HKCU:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts' |
     ForEach-Object { (Get-ItemProperty $_ -ErrorAction SilentlyContinue).PSObject.Properties } |
     Where-Object Name -match '<font name>' | Select-Object Name, Value
   ```
   Relative file names live in `C:\Windows\Fonts`, otherwise the full path is given (usually
   under `%LOCALAPPDATA%\Microsoft\Windows\Fonts`). If nothing turns up, ask the user for the
   files. Never download fonts from the internet.
2. Copy the regular weight to `assets/fonts/`, the bold one only if the slides use `<b>`.
   File names without spaces.
3. Declare it in `index.html`, paths relative to `index.html` (file names here are only an example):
   ```html
   <deck sans-src="assets/fonts/HouseFont-Regular.ttf, assets/fonts/HouseFont-Bold.ttf bold">
   ```
4. Run `python export.py --pptx`: no warning about `sans-src`, and the new font (not Inter) is
   visible in `export/png/`. Letter widths differ from Inter, so check full lines and boxes.

The font files are licensed: never put them in a public repository. If the deck folder is a git
repo that goes public, add `assets/fonts/` to `.gitignore`.
Details: `engine/REFERENCE.md`, section "Custom font".
