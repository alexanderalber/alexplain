"""Übernimmt Folien aus einer PowerPoint-Datei (.pptx) als Rohfassung in diesen Vortrag.

Ohne Argumente lauffähig (Run-Button): Ein Dialog fragt nach der .pptx. Ergebnis ist
pptx-NAME.html neben index.html, zum Ansehen und Herauskopieren, Bilder nach
assets/pptx-NAME/. Die eigentliche Arbeit macht engine/pptx_import.py; Optionen
(nur bestimmte Folien, nur auflisten) stehen dort:

    python pptx_import.py --help
"""
import pathlib
import runpy
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.argv[1:1] = ["--deck", str(HERE)]
runpy.run_path(str(HERE / "engine" / "pptx_import.py"), run_name="__main__")
