"""Creates a new alexplain deck: the template plus a copy of the engine.

    python new_deck.py TARGET_FOLDER

Without an argument (Run button) a dialog asks for the target folder. The folder
may be new or empty; an existing deck is never overwritten.
Standard library only.
"""
import pathlib
import shutil
import sys

REPO = pathlib.Path(__file__).resolve().parent
TEMPLATE = REPO / "template"
ENGINE = REPO / "engine"
_LEFTOVERS = shutil.ignore_patterns("__pycache__", "*.pyc", "*.bak")   # local leftovers, not part of a deck


def IGNORE(folder, names):
    """What copytree leaves out: local leftovers, and the SVG sources of an
    installed icon set (engine/extras/icons/svg/, only icons.py reads them;
    a deck needs the built engine/extras/icons.js)."""
    out = set(_LEFTOVERS(folder, names))
    if pathlib.Path(folder).as_posix().endswith("extras/icons"):
        out.add("svg")
    return out


def ask_folder():
    import tkinter
    from tkinter import filedialog
    root = tkinter.Tk()
    root.withdraw()
    path = filedialog.askdirectory(title="Folder for the new deck (new or empty)", mustexist=False)
    root.destroy()
    return pathlib.Path(path) if path else None


def create(target: pathlib.Path):
    target = target.resolve()
    if (target / "index.html").exists() or (target / "engine").exists():
        raise SystemExit(f"Aborted: {target} already contains a deck. Use update_deck.py for an engine update.")
    if target.exists() and (not target.is_dir() or any(target.iterdir())):
        raise SystemExit(f"Aborted: {target} exists and is not empty. Choose a new or empty folder.")
    target.mkdir(parents=True, exist_ok=True)
    shutil.copytree(TEMPLATE, target, dirs_exist_ok=True, ignore=IGNORE)
    shutil.copytree(ENGINE, target / "engine", ignore=IGNORE)
    index = target / "index.html"
    index.write_text(index.read_text(encoding="utf-8").replace("{{TITLE}}", target.name), encoding="utf-8")
    version = (ENGINE / "VERSION").read_text(encoding="utf-8").strip()
    print(f"New deck in {target} (engine {version}).")
    print(f"Start: python {target / 'serve.py'}")


def main():
    target = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ask_folder()
    if target is None:
        print("No folder chosen, nothing created.")
        return
    create(target)


if __name__ == "__main__":
    main()
