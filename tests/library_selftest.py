"""Verify the documented content library live, in a single file and in export.

Run directly, or use --keep NEW_FOLDER to inspect the deck and screenshots.
"""
import argparse
import base64
import json
from pathlib import Path
import re
import shutil
import sys
import tempfile

from standalone_selftest import Page, ex, launch, sa

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import new_deck


def examples(deck):
    new_deck.create(deck)
    doc = (deck / "engine/REFERENCE.md").read_text(encoding="utf-8")
    chapter = doc.split("\n## Content library\n")[1].split("\n## Transitions and morph")[0]
    blocks = re.findall(r"```html\n(.*?)\n```", chapter, re.S)
    assert len(blocks) == 2 and (deck / "engine/library.png").exists()
    # A second use for both features without any custom drawing code.
    for step in range(3):
        blocks.append(f"""<slide>
          <h1 morph="read">Read a symbol, follow its transition</h1>
          <diagram grid="10 4" morph="machine" walk="q0 q1 q0" tape="a b" step="{step}">
            <box name="q0" shape="circle" at="1 1 2 2">0</box>
            <box name="q1" shape="circle" at="7 1 2 2">1</box>
            <arrow from="q0" to="q1" bend="0.2">a</arrow>
            <arrow from="q1" to="q0" bend="0.2">b</arrow>
          </diagram>
        </slide>""")
    for t in (0.25, 0.75):
        blocks.append(f"""<slide>
          <h1 morph="signal">A signal turns a corner</h1>
          <diagram grid="10 5" morph="wire">
            <arrow from="1 1" via="5 1; 5 4" to="9 4" dots="{t}"></arrow>
          </diagram>
        </slide>""")
    index = deck / "index.html"
    head = index.read_text(encoding="utf-8").split("<deck>")[0]
    index.write_text(head + "<deck>\n" + "\n".join(blocks) + "</deck></body></html>", encoding="utf-8")


def inspect_deck(page, url, out):
    page.open(url + "?speed=1000")
    assert page.js("alexplain.total") == 11
    page.js("window.clock = performance.now(); performance.now = () => window.clock")
    frames = "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))"

    def move(to, expected, token=None, elapsed=500):
        page.js(f"alexplain.go({to}); window.clock += {elapsed}; " + frames)
        dots = page.js("""[...document.querySelectorAll('.ax-diagram-morph .ax-path-dot')]
                          .map(c => [c.cx.baseVal.value, c.cy.baseVal.value])""")
        assert len(dots) == expected, (url, to, dots)
        if token:
            assert page.js("""document.querySelector('.ax-diagram-morph .ax-tape:not([hidden]) [aria-current]')
                              ?.textContent""") == token
        if to in (1, 4, 8, 10):
            (out / f"mid-{to}-{token or 'dots'}.png").write_bytes(base64.b64decode(page.shot()))
        page.js("window.clock += 1000; " + frames)
        page.settle(to)
        assert page.js("!document.querySelector('.ax-diagram-morph')")
        assert page.js("![...document.querySelectorAll('diagram')].some(d => d.style.visibility)")
        return dots

    def state(box, token):
        assert page.js("""(() => {
          const d = document.querySelectorAll('slide')[alexplain.index].querySelector('diagram');
          const y = d.querySelector('.ax-tape').getBoundingClientRect().top;
          return [...d.querySelectorAll('arrow')].every(a => a.getBoundingClientRect().bottom < y);
        })()""")
        assert page.js("""(() => {
          const d = document.querySelectorAll('slide')[alexplain.index].querySelector('diagram');
          const here = d.querySelector('box[data-ax-here]');
          return [here.getAttribute('name'), d.querySelector('[aria-current]')?.textContent || '',
                  getComputedStyle(here).outlineStyle];
        })()""") == [box, token, "solid"]

    def retrace(forward, backward):
        # Compare away from the midpoint to catch a runner going the wrong way.
        for p, q in zip(forward, backward, strict=True):
            assert abs(p[0] - q[0]) < 0.01 and abs(p[1] - q[1]) < 0.01, (p, q)

    start = page.js("document.querySelector('.ax-path-dot').cx.baseVal.value")
    a = move(1, 4, elapsed=350)
    end = page.js("document.querySelectorAll('slide')[1].querySelector('.ax-path-dot').cx.baseVal.value")
    assert start < a[0][0] < end
    retrace(a, move(0, 4, elapsed=650))
    move(1, 4)
    move(2, 4)
    move(3, 0)
    state("check", "")
    loop = move(4, 1, "revise", 350)
    state("check", "revise")
    retrace(loop, move(3, 1, "revise", 650))
    state("check", "")
    move(4, 1, "revise")
    edge = move(5, 1, "approve", 350)
    state("send", "approve")
    retrace(edge, move(4, 1, "approve", 650))
    state("check", "revise")
    move(5, 1, "approve")
    move(6, 0)
    upper = move(7, 1, "a")
    lower = move(8, 1, "b")
    assert upper[0][1] < lower[0][1]
    state("q0", "b")
    move(9, 0)
    assert abs(move(10, 1)[0][0] - page.js("document.querySelector('slide:last-of-type diagram').offsetWidth") / 2) < 1
    page.cdp.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-reduced-motion", "value": "reduce"}])
    try:
        page.need("matchMedia('(prefers-reduced-motion: reduce)').matches", 5, "reduced motion")
        page.js("alexplain.go(4)")
        page.settle(4)
        page.key("ArrowRight", vk=39)
        page.settle(5)
        state("send", "approve")
        assert page.js("!document.querySelector('.ax-diagram-morph')")
    finally:
        page.cdp.call("Emulation.setEmulatedMedia", features=[])
    assert not page.cdp.errors and not page.cdp.warnings, (page.errors(), page.cdp.warnings)


def check(deck):
    examples(deck)
    out = deck / "export"
    ex.export(deck, json_out=True, skin="paper-light")
    report = json.loads((out / (deck.name + ".json")).read_text(encoding="utf-8"))
    assert report["slides"] == 11 and not report["errors"] and not report["warnings"], report
    single = out / "library.html"
    assert not sa.build(deck, single)["warnings"]
    server, url = ex.start_server(deck)
    print(url)
    proc = None
    profile = ex.new_profile("library")
    try:
        proc, cdp = launch(ex.find_browser(), profile)
        page = Page(cdp)
        for kind, address in [("live", url), ("single", single.as_uri())]:
            folder = out / kind
            folder.mkdir()
            inspect_deck(page, address, folder)
        for shot in (out / "live").glob("mid-*.png"):
            assert shot.read_bytes() == (out / "single" / shot.name).read_bytes(), shot.name
    finally:
        if proc:
            proc.kill()
            proc.wait()
        server.shutdown()
        server.server_close()
        shutil.rmtree(profile, ignore_errors=True)
    print("Content library checks passed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--keep", type=Path)
    args = parser.parse_args()
    if args.keep:
        check(args.keep.resolve())
    else:
        with tempfile.TemporaryDirectory() as tmp:
            check(Path(tmp) / "Library")
