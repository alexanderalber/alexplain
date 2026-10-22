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
    target.mkdir(parents=True, exist_ok=True)
    shutil.copytree(TEMPLATE, target, dirs_exist_ok=True)
    shutil.copytree(ENGINE, target / "engine")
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
