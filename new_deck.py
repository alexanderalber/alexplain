"""Legt einen neuen alexplain-Vortrag an: Vorlage plus Kopie der Engine.

    python new_deck.py ZIELORDNER

Ohne Argument (Run-Button) fragt ein Dialog nach dem Zielordner. Der Ordner
darf neu oder leer sein; ein bestehender Vortrag wird nie überschrieben.
Nur Standardbibliothek.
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
    path = filedialog.askdirectory(title="Ordner für den neuen Vortrag (neu oder leer)", mustexist=False)
    root.destroy()
    return pathlib.Path(path) if path else None


def create(target: pathlib.Path):
    target = target.resolve()
    if (target / "index.html").exists() or (target / "engine").exists():
        raise SystemExit(f"Abbruch: {target} enthält schon einen Vortrag. Für ein Engine-Update update_deck.py benutzen.")
    target.mkdir(parents=True, exist_ok=True)
    shutil.copytree(TEMPLATE, target, dirs_exist_ok=True)
    shutil.copytree(ENGINE, target / "engine")
    index = target / "index.html"
    index.write_text(index.read_text(encoding="utf-8").replace("{{TITLE}}", target.name), encoding="utf-8")
    version = (ENGINE / "VERSION").read_text(encoding="utf-8").strip()
    print(f"Neuer Vortrag in {target} (Engine {version}).")
    print(f"Starten: python {target / 'serve.py'}")


def main():
    target = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ask_folder()
    if target is None:
        print("Kein Ordner gewählt, nichts angelegt.")
        return
    create(target)


if __name__ == "__main__":
    main()
