"""Export the starter and the recipes in a fresh deck. Use --keep NEW_FOLDER for inspection."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import struct
import sys
import tempfile
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import new_deck


def check(deck):
    new_deck.create(deck)
    spec = importlib.util.spec_from_file_location("deck_export", deck / "engine/export.py")
    exporter = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(exporter)
    out = deck / "export"

    def render(page, count, sheets, **options):
        exporter.export(deck, page=page, json_out=out / "report.json", **options)
        report = json.loads((out / "report.json").read_text(encoding="utf-8"))
        assert not report["errors"] and not report["warnings"], report
        assert report["slides"] == count, report
        assert report["overviews"] == [str(out / name) for name in sheets], report
        for name, dimensions in sheets.items():
            png = (out / name).read_bytes()
            assert png.startswith(b"\x89PNG\r\n\x1a\n")
            assert struct.unpack(">II", png[16:24]) == dimensions
        if report["pptx"]:
            with zipfile.ZipFile(report["pptx"]) as slides:
                assert sum(n.startswith("ppt/media/") for n in slides.namelist()) == count

    render("index.html", 3, {"overview.png": (688, 448)})
    index = deck / "index.html"
    template = index.read_text(encoding="utf-8")
    reference = (deck / "engine/REFERENCE.md").read_text(encoding="utf-8")
    recipes = reference.split("\n## Visual recipes\n")[1].split("\n## Layout recipes\n")[0]
    blocks = re.findall(r"```html\n(.*?)\n```", recipes, re.S)
    before, after = template.split("<deck>")[0], template.split("</deck>")[1]
    index.write_text(before + "<deck>\n" + "\n".join(blocks) + "\n</deck>" + after, encoding="utf-8")
    render("index.html", 6, {"overview.png": (1024, 448)}, pdf=False)
    backup = '<slide hidden><p>Backup</p></slide>'
    sequence = "".join(f"<slide><p>{i}</p></slide>" for i in range(1, 62))
    (deck / "long.html").write_text(before + "<deck>" + backup + sequence + "</deck>" + after,
                                    encoding="utf-8")
    render("long.html", 61, {"long-overview.png": (1360, 3256), "long-overview-2.png": (352, 232)},
           pdf=False, scale=0.25, skin="paper-light")
    render("index.html", 6, {}, pptx=False)
    print("Overview checks passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--keep", type=Path)
    args = parser.parse_args()
    if args.keep:
        check(args.keep.resolve())
    else:
        with tempfile.TemporaryDirectory() as tmp:
            check(Path(tmp) / "Returns")
