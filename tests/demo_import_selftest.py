"""Checks engine/demo_import.py (a web page imported as a demo) on the fake site in
tests/fixtures/demo-import/site/.

    python tests/demo_import_selftest.py

Imports into temporary decks only, never writes into the repo. Covers the
rewriting (HTML, CSS, import map, modules, workers, strings in scripts),
mirroring, removed and neutralised parts, the report of unresolved references,
the theme profile, re-import, --insert, a local and an http source (a local
http.server), and that the copy in examples/tour/demos/widget/ is what the
importer makes today. Standard library only, exits non-zero on failure.
"""
import contextlib
import functools
import http.server
import importlib.util
import io
import json
import pathlib
import re
import shutil
import sys
import tempfile
import threading

REPO = pathlib.Path(__file__).resolve().parent.parent
SITE = REPO / "tests" / "fixtures" / "demo-import" / "site"
PAGE = SITE / "tools" / "widget.html"
TOUR_COPY = REPO / "examples" / "tour" / "demos" / "widget"

spec = importlib.util.spec_from_file_location("demo_import", REPO / "engine" / "demo_import.py")
di = importlib.util.module_from_spec(spec)
spec.loader.exec_module(di)
failed = 0


def check(name, ok, extra=""):
    global failed
    print(("ok   " if ok else "FAIL ") + name + (f"  ({extra})" if extra and not ok else ""))
    failed += not ok


def new_deck(tmp, name="deck"):
    deck = tmp / name
    (deck / "engine").mkdir(parents=True)
    (deck / "index.html").write_text(
        '<!doctype html>\n<link rel="stylesheet" href="engine/alexplain.css">\n<deck>\n'
        '<slide id="a"><h1>A</h1></slide>\n<slide id="b"><h1>B</h1></slide>\n'
        '<slide id="spare" hidden><h1>C</h1></slide>\n</deck>\n', encoding="utf-8")
    return deck


def run(*args, **kw):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        report = di.run(*args, quiet=True, **kw)
    return report


def section(report, title):
    """Lines of one section of the report."""
    m = re.search(rf"^{re.escape(title)} \(\d+\):\n((?:  .*\n?)*)", report, re.M)
    return [l.strip() for l in m.group(1).splitlines()] if m else []


EXPECTED = {
    "assets/css/custom.css", "assets/css/extra.css", "assets/img/dot.svg", "assets/js/lib.js", "assets/js/mod.js",
    "assets/js/helper.js", "assets/js/two.js", "assets/js/worker.js", "assets/js/wlib.js", "assets/files/data.json",
    "assets/files/shape.json", "assets/files/series-2024.json", "assets/files/series-2025.json", "tools/local.json",
}


def files_of(folder):
    return {p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()} - {"index.html", di.MARK}


def check_copy(label, deck, report, local=True):
    out = deck / "demos" / "widget"
    page = (out / "index.html").read_text(encoding="utf-8")
    expected = EXPECTED if local else EXPECTED - {"assets/files/series-2024.json", "assets/files/series-2025.json"}
    check(f"{label}: mirrored files", files_of(out) == expected, sorted(files_of(out) ^ expected))
    check(f"{label}: HTML attributes and CSS in the page relative to index.html",
          'href="assets/css/custom.css"' in page and 'src="assets/js/lib.js"' in page
          and "url(assets/img/dot.svg)" in page and 'src="assets/img/dot.svg"' in page)
    check(f"{label}: import map points at the copy", '"widget-mod": "./assets/js/mod.js"' in page)
    check(f"{label}: strings in page scripts relative to the page",
          "new Worker('assets/js/worker.js')" in page and "fetch(`assets/files/series-${YEAR}.json`)" in page
          and "fetch('tools/local.json')" in page)
    check(f"{label}: links to other pages absolute", 'href="https://example.org/privacy.html"' in page or not local)
    check(f"{label}: canonical, og, manifest, ld+json, analytics removed, the icon replaced by an empty one",
          not re.search(r'rel="(canonical|manifest)"|og:|ld\+json|googletagmanager|dataLayer|dot\.svg" type', page)
          and page.count('<link rel="icon" href="data:,">') == 1)
    check(f"{label}: service worker registration neutralised",
          "navigator.serviceWorker.register(" not in page and "service worker disabled in this demo copy" in page)
    check(f"{label}: unresolved strings left as they were", "'/assets/files/missing.json'" in page)
    css = (out / "assets/css/custom.css").read_text(encoding="utf-8")
    check(f"{label}: CSS relative to the stylesheet", '@import "extra.css"' in css and "url(../img/dot.svg)" in css)
    mod = (out / "assets/js/mod.js").read_text(encoding="utf-8")
    check(f"{label}: module specifiers relative to the module", "from './helper.js'" in mod and "from './two.js'" in mod
          and "new URL('../files/shape.json', import.meta.url)" in mod)
    check(f"{label}: importScripts relative to the worker",
          "importScripts('wlib.js')" in (out / "assets/js/worker.js").read_text(encoding="utf-8"))
    lib = (out / "assets/js/lib.js").read_text(encoding="utf-8")
    check(f"{label}: strings in a script file relative to the page, comments untouched",
          "fetch('assets/files/data.json')" in lib and "'/assets/js/nothere.js'" in lib)
    m = re.search(r'<script type="application/json" id="alexplain-demo-theme">(.*?)</script>', page, re.S)
    config = json.loads(m.group(1)) if m else {}
    check(f"{label}: theme bridge before </head>, profile alber.me by page markers",
          m is not None and page.index(m.group(0)) < page.index("</head>") and 'src="../../engine/demo-theme.js"' in page
          and 'src="../../engine/core/demotheme.js"' in page and config.get("event") == "themechange"
          and "body > header" in config.get("hide", []) and "only" not in config
          and "Theme: profile alber.me (page markers)" in report, report.split("Theme:")[-1][:200])
    unresolved = "\n".join(section(report, "Unresolved, fix by hand if it matters"))
    check(f"{label}: report lists the unresolved strings", "/assets/files/missing.json" in unresolved and "/sw.js" in unresolved, unresolved)
    check(f"{label}: report leaves comments out", "nothere" not in report)
    check(f"{label}: report lists the third-party host", any(l.startswith("fonts.example.com") for l in
          section(report, "Third-party hosts, not fetched (the copy loads them from the internet)")))
    rewrites = "\n".join(section(report, "JavaScript strings rewritten (heuristic, check these)"))
    check(f"{label}: report lists the rewritten strings", "'/assets/js/worker.js'" in rewrites and "'/assets/files/data.json'" in rewrites
          and ("2 matching file(s) mirrored" in rewrites if local else "files not mirrored" in rewrites), rewrites)
    check(f"{label}: IMPORT.txt holds the report", (out / di.MARK).read_text(encoding="utf-8").strip() == report.strip())


def main():
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="alexplain-demo-import-"))
    try:
        # The JavaScript comment scanner.
        js = "var a = 1 / 2; // c '/x.js'\n/* b '/y.js' */ var r = /a\\/c'[/]/g; var s = `t ${ \"/q\" + {a: 1}.a } /* n */ `; f('/z')\n"
        spans = [js[s:e] for s, e in di.comment_spans(js)]
        check("comment scanner: line and block comments, not regexes or template literals", spans == ["// c '/x.js'", "/* b '/y.js' */"], spans)
        check("comment scanner: lost in a broken string -> no spans", di.comment_spans("a = 'open\n// x") == [])

        # Local source, root found automatically.
        root, score, total = di.find_root(PAGE)
        check("site root found from the page's references", root == SITE and score >= 3, (root, score, total))
        deck = new_deck(tmp)
        report = run(str(PAGE), deck)
        check_copy("local", deck, report)
        check("local: slide snippet in the report", '<demo src="demos/widget/index.html"></demo>' in report)

        # Re-import replaces the copy completely.
        stray = deck / "demos" / "widget" / "assets" / "stray.txt"
        stray.write_text("left over", encoding="utf-8")
        report2 = run(str(PAGE), deck)
        copy_line = next((l for l in report2.splitlines() if l.startswith("Copy:")), "")
        check("re-import: replaced, stray file gone", not stray.exists() and "replaced the previous import (17 files)" in copy_line, copy_line)
        foreign = deck / "demos" / "own"
        foreign.mkdir()
        (foreign / "index.html").write_text("mine", encoding="utf-8")
        try:
            run(str(PAGE), deck, name="own")
            refused = False
        except SystemExit as e:
            refused = "was not made by demo_import" in str(e)
        check("a folder demo_import did not make is not replaced", refused and (foreign / "index.html").read_text() == "mine")
        run(str(PAGE), deck, name="own", force=True)
        check("--force replaces it", (foreign / di.MARK).exists())

        # --insert through deckedit.
        r1 = run(str(PAGE), deck, insert="")
        html = (deck / "index.html").read_text(encoding="utf-8")
        ids = re.findall(r'<slide id="([^"]+)"', html)
        check("--insert: after the last live slide", ids == ["a", "b", "demo-widget", "spare"] and "Inserted as slide 3" in r1, ids)
        r2 = run(str(PAGE), deck, insert="a")
        check("--insert again: not twice", "Not inserted: slide 3 #demo-widget already shows" in r2
              and re.findall(r'<slide id="([^"]+)"', (deck / "index.html").read_text(encoding="utf-8")) == ids)
        deck2 = new_deck(tmp, "deck2")
        run(str(PAGE), deck2, insert="a")
        check("--insert a: after slide a", re.findall(r'<slide id="([^"]+)"', (deck2 / "index.html").read_text(encoding="utf-8"))
              == ["a", "demo-widget", "b", "spare"])

        # Generic profile for an unknown page.
        rg = run(str(SITE / "tools" / "plain.html"), deck)
        page = (deck / "demos" / "plain" / "index.html").read_text(encoding="utf-8")
        config = json.loads(re.search(r'id="alexplain-demo-theme">(.*?)</script>', page, re.S).group(1))
        check("generic profile: obvious root colours mapped, others not", config.get("vars") == {
            "--bg": "bg", "--text-color": "fg", "--accent": "accent", "--border": "fg 30% bg"}
            and config.get("attrs") == {"data-theme": "polarity"} and "profile generic" in rg, config)
        rn = run(str(SITE / "tools" / "plain.html"), deck, name="plain-none", profile="none")
        check("--profile none: no bridge", "alexplain-demo-theme" not in (deck / "demos" / "plain-none" / "index.html").read_text(encoding="utf-8")
              and "no bridge" in rn)

        # A page without its own theme switch stays in its polarity.
        dark_only = tmp / "darksite" / "tools" / "dark.html"
        shutil.copytree(SITE, tmp / "darksite")
        dark_only.write_text(re.sub(r"<script>\(function\(\)\{var P=.*?</script>", "", PAGE.read_text(encoding="utf-8"), count=1, flags=re.S),
                             encoding="utf-8")
        rd = run(str(dark_only), deck)
        cfg = json.loads(re.search(r'id="alexplain-demo-theme">(.*?)</script>', (deck / "demos" / "dark" / "index.html")
                                   .read_text(encoding="utf-8"), re.S).group(1))
        check("no theme switch in the page: only dark", cfg.get("only") == "dark" and "exists dark only" in rd)

        # http source: the same site through a local server.
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(SITE))
        handler.func.log_message = lambda *a: None
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{srv.server_address[1]}/tools/widget.html"
            deck3 = new_deck(tmp, "deck3")
            rh = run(url, deck3)
            check_copy("http", deck3, rh, local=False)
            check("http: links absolute to the source address", f'href="http://127.0.0.1:{srv.server_address[1]}/privacy.html"'
                  in (deck3 / "demos" / "widget" / "index.html").read_text(encoding="utf-8"))
            check("http: runtime-built address reported for doing by hand",
                  any("series-${YEAR}.json" in l and "by hand" in l for l in section(rh, "Unresolved, fix by hand if it matters")))
            try:
                run(url.replace("widget", "nothere"), deck3)
                missing = False
            except SystemExit as e:
                missing = "cannot be loaded" in str(e)
            check("http: a missing page aborts", missing)
        finally:
            srv.shutdown()

        # The tour's copy is what the importer makes today (IMPORT.txt aside).
        deck4 = tmp / "examples" / "tour"
        deck4.mkdir(parents=True)
        shutil.copy2(REPO / "examples" / "tour" / "index.html", deck4 / "index.html")
        run(str(PAGE), deck4, name="widget")
        fresh = deck4 / "demos" / "widget"
        same = files_of(fresh) == files_of(TOUR_COPY) and all(
            (fresh / f).read_bytes().replace(b"\r\n", b"\n") == (TOUR_COPY / f).read_bytes().replace(b"\r\n", b"\n")
            for f in files_of(fresh) | {"index.html"})
        check("examples/tour/demos/widget is up to date (else: python engine/demo_import.py "
              "tests/fixtures/demo-import/site/tools/widget.html --deck examples/tour --name widget)", same)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print("All good." if not failed else f"{failed} check(s) failed.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
