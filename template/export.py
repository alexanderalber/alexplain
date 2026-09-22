"""Exportiert diesen Vortrag nach export/: PDF und PPTX (ein Bild pro Folie).

Ohne Argumente lauffähig (Run-Button). Braucht Chrome oder Edge, sonst nur die
Standardbibliothek. Die eigentliche Arbeit macht engine/export.py; Optionen
(nur PDF, nur PPTX, Theme, Bildgröße) stehen dort:

    python export.py --help
"""
import pathlib
import runpy
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.argv[1:1] = [str(HERE)]
runpy.run_path(str(HERE / "engine" / "export.py"), run_name="__main__")
