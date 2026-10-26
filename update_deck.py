"""Replaces a deck's engine copy with the current engine from this repo.

    python update_deck.py DECK_FOLDER

Without an argument (Run button) a dialog asks for the deck folder. The old
engine stays in engine.bak/ until the next update. Slides, assets and demos
are left alone; if a start script from the template is missing (for example
export.py in older decks), it is added. Standard library only.
"""
import pathlib
import shutil
import sys

REPO = pathlib.Path(__file__).resolve().parent
ENGINE = REPO / "engine"
TEMPLATE = REPO / "template"
IGNORE = shutil.ignore_patterns("__pycache__", "*.pyc", "*.bak")   # local leftovers, not part of a deck
SCRIPTS = ["export.py", "pptx_import.py"]   # template start scripts that older decks may not have yet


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


def main():
    deck = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ask_folder()
    if deck is None:
        print("No folder chosen, nothing changed.")
        return
    update(deck)


if __name__ == "__main__":
    main()
