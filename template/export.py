"""Exports this deck to export/: PDF and PPTX (one image per slide).

Runs without arguments (Run button). Needs Chrome or Edge, otherwise only the
standard library. The actual work is done by engine/export.py; its options
(PDF only, PPTX only, theme, image size) are listed there:

    python export.py --help
"""
import pathlib
import runpy
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.argv[1:1] = [str(HERE)]
runpy.run_path(str(HERE / "engine" / "export.py"), run_name="__main__")
