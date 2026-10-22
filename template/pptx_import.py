"""Imports slides from a PowerPoint file (.pptx) into this deck as a rough draft.

Runs without arguments (Run button): a dialog asks for the .pptx. The result is
pptx-NAME.html next to index.html, for viewing and copying out, with images in
assets/pptx-NAME/. The actual work is done by engine/pptx_import.py; its options
(selected slides only, list only) are listed there:

    python pptx_import.py --help
"""
import pathlib
import runpy
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.argv[1:1] = ["--deck", str(HERE)]
runpy.run_path(str(HERE / "engine" / "pptx_import.py"), run_name="__main__")
