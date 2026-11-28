"""Replaces a deck's engine copy with the current engine from this repo.

    python update_deck.py DECK_FOLDER

Without an argument (Run button) a dialog asks for the deck folder. The old
engine stays in engine.bak/ until the next update. Slides, assets and demos
are left alone; if a start script from the template is missing (for example
export.py in older decks), it is added. An unchanged serve.py from before the
slide overview endpoint (/_alexplain/edit) is replaced by the template's, the
old one stays in serve.py.bak. A serve.py with the endpoint is never replaced;
if it still listens with the default backlog, a note says so. Standard
library only.
"""
import pathlib
import shutil
import sys

REPO = pathlib.Path(__file__).resolve().parent
ENGINE = REPO / "engine"
TEMPLATE = REPO / "template"
_LEFTOVERS = shutil.ignore_patterns("__pycache__", "*.pyc", "*.bak")   # local leftovers, not part of a deck


def IGNORE(folder, names):
    """What copytree leaves out: local leftovers, and the SVG sources of an
    installed icon set (engine/extras/icons/svg/, only icons.py reads them;
    a deck needs the built engine/extras/icons.js)."""
    out = set(_LEFTOVERS(folder, names))
    if pathlib.Path(folder).as_posix().endswith("extras/icons"):
        out.add("svg")
    return out
SCRIPTS = ["export.py", "pptx_import.py", "demo_import.py", "standalone.py"]   # template start scripts that older decks may not have yet


def ask_folder():
    import tkinter
    from tkinter import filedialog
    root = tkinter.Tk()
    root.withdraw()
    path = filedialog.askdirectory(title="Choose the deck folder (contains index.html and engine/)")
    root.destroy()
    return pathlib.Path(path) if path else None


def version(engine_dir: pathlib.Path):
    f = engine_dir / "VERSION"
    return f.read_text(encoding="utf-8").strip() if f.exists() else "?"


def update(deck: pathlib.Path):
    deck = deck.resolve()
    old = deck / "engine"
    if not (deck / "index.html").exists() or not old.is_dir():
        raise SystemExit(f"Aborted: {deck} does not look like an alexplain deck (index.html and engine/ missing).")
    before, after = version(old), version(ENGINE)
    backup = deck / "engine.bak"
    if backup.exists():
        shutil.rmtree(backup)
    old.rename(backup)
    shutil.copytree(ENGINE, old, ignore=IGNORE)
    print(f"Engine in {deck}: {before} -> {after}. The old engine is in engine.bak/.")
    for name in SCRIPTS:
        if not (deck / name).exists():
            shutil.copy2(TEMPLATE / name, deck / name)
            print(f"Added: {name}")
    update_serve(deck)


def update_serve(deck: pathlib.Path):
    """Replaces a serve.py without the edit endpoint if its ROOT line is the template's."""
    serve, template = deck / "serve.py", TEMPLATE / "serve.py"
    if not serve.exists():
        return
    text = serve.read_text(encoding="utf-8")
    if "_alexplain/" in text:
        if "request_queue_size" not in text:
            print("Note: serve.py listens with the default backlog of 5, which can refuse part of a burst of "
                  f"module requests on Windows; {template} sets 128 (class Server). Copy it over (and set ROOT "
                  "again if you changed it), or leave it if the deck loads fine.")
        return
    root_line = next(l for l in template.read_text(encoding="utf-8").splitlines() if l.startswith("ROOT ="))
    if any(l.rstrip() == root_line.rstrip() for l in text.splitlines()):
        shutil.copy2(serve, deck / "serve.py.bak")
        shutil.copy2(template, serve)
        print("Updated: serve.py (slide overview endpoint), the old one is in serve.py.bak")
    else:
        print("Note: serve.py has a custom ROOT and was left alone. Reordering in ?edit needs the "
              f"/_alexplain/ endpoint from {template}: copy it over and set ROOT again.")


def main():
    deck = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ask_folder()
    if deck is None:
        print("No folder chosen, nothing changed.")
        return
    update(deck)


if __name__ == "__main__":
    main()
