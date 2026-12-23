"""Exercise review tools on a temporary deck with intentional mistakes."""
import json
from pathlib import Path
import shutil
import sys
import tempfile

from standalone_selftest import Page, ex, launch, sa

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import new_deck


def check(deck):
    assert "Factual review" in ex.guide("")
    assert "derived" in ex.guide("factual review")
    new_deck.create(deck)
    index = deck / "index.html"
    head = index.read_text(encoding="utf-8").split("<deck>")[0]
    (deck / "demos").mkdir(exist_ok=True)
    shutil.copy(deck / "engine/demo-template.html", deck / "demos/progress.html")
    source = head + """<style>body > span[style] { color: var(--ax-fg) !important }</style>
<deck>
<slide type="chapter"><h2>Chapter</h2></slide>
<slide><demo src="demos/progress.html"></demo></slide>
<slide><diagram grid="10 4"><box name="a" at="0 1 4 2">A</box>
<box name="b" at="6 1 4 2">B</box>
<arrow from="a" to="b">This long label clearly overlaps both boxes</arrow></diagram></slide>
<data id="test" key="x">
x,y
0,1
1,22
2,3
</data>
<slide><lines data="test" x="x" y="y" range="0 10"></lines></slide>
<slide><svg viewBox="0 0 100 100"><path d="M1 1Lbad"/></svg></slide>
</deck></body></html>"""
    index.write_text(source, encoding="utf-8")
    ex.export(deck, pdf=False, transitions=True, scale=0.25, json_out=True)
    out = deck / "export"
    report = json.loads((out / "Review.json").read_text(encoding="utf-8"))
    assert len(report["transitions"]) == 4
    assert all(Path(name).read_bytes().startswith(b"\x89PNG") for name in report["transitions"])
    warnings = "\n".join(report["warnings"])
    for message in ["Slide 3: arrow label", "Slide 4: <lines>", "Slide 5: invalid SVG"]:
        assert message in warnings, warnings
    assert all("Slide 5:" in e for e in report["errors"]), report["errors"]

    index.write_text(source.split("<slide><diagram")[0] + "</deck></body></html>", encoding="utf-8")
    single = out / "review.html"
    assert not sa.build(deck, single)["warnings"]
    server, url = ex.start_server(deck)
    print(url)
    proc = None
    profile = ex.new_profile("review")
    try:
        proc, cdp = launch(ex.find_browser(), profile)
        page = Page(cdp)
        frame = "document.querySelector('demo iframe')"
        value = frame + ".contentDocument?.querySelector('output')?.value"
        page.open(url + "?print")
        assert page.js(value) == "75%"
        for address in [url, single.as_uri()]:
            page.open(address)
            ramp = page.js("document.querySelector('slide').style.getPropertyValue('--ax-ramp-1')")
            assert ramp == "rgb(17 101 91)", ramp
            page.need(value + " === '0%'", 5, "preload")
            for i in [1, 0, 1]:
                page.js(f"alexplain.go({i})")
                page.settle(i)
                condition = f"parseInt({value}) > 0" if i else f"{value} === '0%'"
                page.need(condition, 5, "entry or exit")
            assert not page.errors(), page.errors()
    finally:
        if proc:
            proc.kill()
            proc.wait()
        server.shutdown()
        server.server_close()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        check(Path(tmp) / "Review")
    print("Review checks passed")
