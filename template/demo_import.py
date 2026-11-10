"""Imports a web page (a tool, a simulation, any HTML page) into this deck as a live demo.

Runs without arguments (Run button): a dialog asks for the address or the file.
The result is demos/NAME/index.html with everything the page loads from its own
site, and the theme bridge that makes it follow the deck's theme. The actual
work is done by engine/demo_import.py; its options (--name, --root, --insert,
--profile, --zoom) are listed there:

    python demo_import.py --help
    python demo_import.py https://example.org/tools/widget.html
"""
import pathlib
import runpy
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.argv[1:1] = ["--deck", str(HERE)]
runpy.run_path(str(HERE / "engine" / "demo_import.py"), run_name="__main__")
