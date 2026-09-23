"""Ersetzt die Engine-Kopie eines Vortrags durch die aktuelle Engine aus diesem Repo.

    python update_deck.py VORTRAGSORDNER

Ohne Argument (Run-Button) fragt ein Dialog nach dem Vortragsordner. Die alte
Engine bleibt als engine.bak/ liegen, bis zum nächsten Update. Folien, Assets
und Demos werden nicht angefasst; fehlt ein Startskript der Vorlage (etwa
export.py in älteren Vorträgen), wird es ergänzt. Nur Standardbibliothek.
"""
import pathlib
import shutil
import sys

REPO = pathlib.Path(__file__).resolve().parent
ENGINE = REPO / "engine"
TEMPLATE = REPO / "template"
SCRIPTS = ["export.py", "pptx_import.py"]   # Startskripte der Vorlage, die ältere Vorträge noch nicht haben


def ask_folder():
    import tkinter
    from tkinter import filedialog
    root = tkinter.Tk()
    root.withdraw()
    path = filedialog.askdirectory(title="Vortragsordner wählen (enthält index.html und engine/)")
    root.destroy()
    return pathlib.Path(path) if path else None


def version(engine_dir: pathlib.Path):
    f = engine_dir / "VERSION"
    return f.read_text(encoding="utf-8").strip() if f.exists() else "?"


def update(deck: pathlib.Path):
    deck = deck.resolve()
    old = deck / "engine"
    if not (deck / "index.html").exists() or not old.is_dir():
        raise SystemExit(f"Abbruch: {deck} sieht nicht nach einem alexplain-Vortrag aus (index.html und engine/ fehlen).")
    before, after = version(old), version(ENGINE)
    backup = deck / "engine.bak"
    if backup.exists():
        shutil.rmtree(backup)
    old.rename(backup)
    shutil.copytree(ENGINE, old)
    print(f"Engine in {deck}: {before} -> {after}. Alte Engine liegt in engine.bak/.")
    for name in SCRIPTS:
        if not (deck / name).exists():
            shutil.copy2(TEMPLATE / name, deck / name)
            print(f"Ergänzt: {name}")


def main():
    deck = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ask_folder()
    if deck is None:
        print("Kein Ordner gewählt, nichts geändert.")
        return
    update(deck)


if __name__ == "__main__":
    main()
