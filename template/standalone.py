"""Builds this deck as one HTML file that runs from a double click (file://),
for a conference that takes a file instead of your laptop.

Runs without arguments (Run button). Standard library only. The result is
export/<folder name>.html. The actual work is done by engine/standalone.py;
its options (output folder, file name, size limit, keeping comments) are
listed there:

    python standalone.py --help
"""
import pathlib
import runpy
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.argv[1:1] = [str(HERE)]
runpy.run_path(str(HERE / "engine" / "standalone.py"), run_name="__main__")
