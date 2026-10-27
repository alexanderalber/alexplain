"""Checks engine/deckedit.py (slide reordering) and the edit endpoint of template/serve.py.

    python tests/deckedit_selftest.py

Works on examples/tour/index.html (read only) and on temporary copies, never
writes into the repo. Standard library only, exits non-zero on failure.
"""
import functools
import http.server
import importlib.util
import json
import pathlib
import re
import shutil
import sys
import tempfile
import threading
import urllib.error
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
TOUR = REPO / "examples" / "tour" / "index.html"
N = 151   # slides of the tour


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


de = load("deckedit", REPO / "engine" / "deckedit.py")
failed = 0


def check(name, ok, extra=""):
    global failed
    print(("ok   " if ok else "FAIL ") + name + (f"  ({extra})" if extra and not ok else ""))
    failed += not ok


def raises(fn):
    try:
        fn()
    except de.EditError as e:
        return e
    return None


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def ids_of(html):
    return [b.id for b in de.slide_blocks(html)]


def move(html, i, j, k):
    return de.apply(html, ids_of(html), [{"op": "move", "from": [i, j], "to": k}])


def test_apply_move():
    a = list("abcde")
    check("apply_move forward", de.apply_move(a, 0, 0, 3) == list("bcade"))
    check("apply_move backward", de.apply_move(a, 3, 4, 1) == list("adebc"))
    check("apply_move to the end", de.apply_move(a, 1, 2, 5) == list("adebc"))
    check("apply_move to the start", de.apply_move(a, 4, 4, 0) == list("eabcd"))
    check("apply_move no-op gaps i..j+1", all(de.apply_move(a, 1, 2, k) == a for k in (1, 2, 3)))
    check("apply_move bad range", raises(lambda: de.apply_move(a, 3, 5, 0)) is not None)
    check("apply_move bad gap", raises(lambda: de.apply_move(a, 0, 0, 6)) is not None)


def test_set_attr_tags():
    sa = de.set_attr
    check("set_attr add bare", sa('<slide id="a">', "hidden", True) == '<slide id="a" hidden>')
    check("set_attr add valued", sa('<slide id="a">', "transition", "stay") == '<slide id="a" transition="stay">')
    check("set_attr add to bare tag", sa("<slide>", "hidden", True) == "<slide hidden>")
    check("set_attr valued -> bare", sa('<slide hidden="x" id="a">', "hidden", True) == '<slide hidden id="a">')
    check("set_attr bare -> valued", sa('<slide hidden id="a">', "hidden", "x") == '<slide hidden="x" id="a">')
    check("set_attr remove bare", sa('<slide id="a" hidden bare>', "hidden", False) == '<slide id="a" bare>')
    check("set_attr remove valued", sa('<slide transition="stay" id="a">', "transition", None) == '<slide id="a">')
    check("set_attr remove missing unchanged", sa('<slide id="a" bare>', "hidden", False) == '<slide id="a" bare>')
    t = '<slide data-hidden="1" hidden-x id="a">'
    check("set_attr no false match on data-hidden / hidden-x", sa(t, "hidden", True) == t[:-1] + " hidden>"
          and sa(t, "hidden", False) == t)
    check("set_attr single-quoted value", sa("<slide transition='fade' id='a'>", "transition", "stay")
          == "<slide transition=\"stay\" id='a'>")
    check("set_attr bare value", sa("<slide transition=fade id=a>", "transition", None) == "<slide id=a>")
    check("set_attr quoted '>' inside value", sa('<slide title="a > b">', "hidden", True) == '<slide title="a > b" hidden>')
    check("set_attr trailing />", sa('<slide id="a"/>', "hidden", True) == '<slide id="a" hidden/>')
    check("set_attr trailing ' />'", sa('<slide id="a" />', "hidden", True) == '<slide id="a" hidden />')
    check("set_attr case-insensitive name", sa('<slide HIDDEN id="a">', "hidden", "x") == '<slide HIDDEN="x" id="a">'
          and sa('<slide HIDDEN id="a">', "hidden", False) == '<slide id="a">')
    check("set_attr duplicates collapse", sa('<slide hidden id="a" hidden>', "hidden", "x") == '<slide hidden="x" id="a">')
    check("set_attr escapes quotes", sa("<slide>", "title", 'say "hi"') == '<slide title="say &quot;hi&quot;">')
    check("set_attr multi-line tag", sa('<slide id="a"\r\n       bare>', "hidden", True) == '<slide id="a"\r\n       bare hidden>')
    for bad, what in ((("id", True), "id"), (("ID", "x"), "ID"), (("1x", True), "bad name"),
                      (("data hidden", True), "space in name"), (("hidden", 3), "number value"),
                      (("title", "a\nb"), "control character")):
        e = raises(lambda: sa("<slide>", *bad))
        check(f"set_attr refuses {what}", e is not None and e.status == 400)


def test_set_attr_apply(html):
    ids = ids_of(html)
    ops = [{"op": "move", "from": [1, 1], "to": N}, {"op": "set-attr", "from": [N - 1, N - 1], "name": "hidden", "value": True}]
    out = de.apply(html, ids, ops)
    b = de.slide_blocks(out)
    check("move then set-attr: last slide is former slide 2", b[-1].id == ids[1], b[-1].id)
    check("move then set-attr: it carries hidden", re.search(r"\shidden[\s>]", b[-1].tag) is not None, b[-1].tag)
    check("move then set-attr: no other tag changed", [x.tag for x in b[:-1]]
          == [x.tag for x in de.slide_blocks(html) if x.id != ids[1]])
    check("set-attr keeps the count", len(b) == len(ids))
    back = de.apply(out, ids_of(out), [{"op": "set-attr", "from": [N - 1, N - 1], "name": "hidden", "value": False}])
    check("set-attr false removes it again", back == move(html, 1, 1, N))
    check("set-attr range", all('transition="stay"' in x.tag for x in de.slide_blocks(
        de.apply(html, ids, [{"op": "set-attr", "from": [2, 5], "name": "transition", "value": "stay"}]))[2:6]))
    crlf = html.replace("\r\n", "\n").replace("\n", "\r\n")
    out = de.apply(crlf, ids, [{"op": "set-attr", "from": [0, N - 1], "name": "hidden", "value": True}])
    check("set-attr CRLF stays CRLF", out.count("\r\n") == crlf.count("\r\n") and "\n" not in out.replace("\r\n", ""))
    check("set-attr only adds the attribute", len(out) == len(crlf) + N * len(" hidden")
          and out.replace(" hidden>", ">") == crlf)
    e = raises(lambda: de.apply(html, ids, [{"op": "set-attr", "from": [0, N], "name": "hidden", "value": True}]))
    check("set-attr bad range -> 400", e is not None and e.status == 400)
    e = raises(lambda: de.apply(html, ids, [{"op": "set-attr", "from": [0, 0], "name": "id", "value": "x"}]))
    check("set-attr id -> 400", e is not None and e.status == 400)


def test_scanner(html):
    blocks = de.slide_blocks(html)
    expect = re.findall(r'<slide id="([^"]*)"', html)
    check(f"tour: {N} blocks", len(blocks) == N, len(blocks))
    check("tour: ids match <slide id=", [b.id for b in blocks] == expect)
    shapes = next(b for b in blocks if b.id == "shapes")
    check("comment before shapes is owned by it", "<!-- Shapes: path morph -->" in html[shapes.start:shapes.end])
    check("blocks end with </slide>", all(html[b.start:b.end].endswith("</slide>") for b in blocks))
    check("blocks do not overlap", all(a.end <= b.start for a, b in zip(blocks, blocks[1:])))
    first = blocks[0]
    check("<data> before the first slide is not owned", "<data" not in html[first.start:first.end])
    trick = "<deck>\n<!-- <slide id=\"x\"> -->\n<slide id=\"a\">A</slide>\n<slide>B <!-- </slide> --></slide>\n</deck>"
    check("slides in comments are ignored", ids_of(trick) == ["a", ""])


def test_moves(html):
    ids = ids_of(html)
    n = len(ids)
    out = move(html, 0, 0, 3)
    check("move forward", ids_of(out) == ids[1:3] + ids[0:1] + ids[3:])
    out = move(html, 10, 10, 2)
    check("move backward", ids_of(out) == ids[:2] + [ids[10]] + ids[2:10] + ids[11:])
    s = ids.index("shapes")
    out = move(html, s, s + 2, 0)
    check("move range of 3", ids_of(out) == ids[s:s + 3] + ids[:s] + ids[s + 3:])
    check("comment travels with shapes", out.index("<!-- Shapes: path morph -->") < out.index('<slide id="title"'))
    check("move to end", ids_of(move(html, 0, 0, n))[-1] == ids[0])
    check("no-op move is byte-identical", move(html, 5, 7, 6) == html and move(html, 5, 7, 8) == html)
    out = de.apply(html, ids, [{"op": "move", "from": [0, 0], "to": 3}, {"op": "move", "from": [2, 2], "to": 0}])
    check("ops apply in sequence", out == html)
    check("same length after move", len(move(html, 3, 9, 30)) == len(html))
    check("sorted spans unchanged", sorted(re.findall(r"<slide.*?</slide>", move(html, 3, 9, 30), re.S))
          == sorted(re.findall(r"<slide.*?</slide>", html, re.S)))


def test_crlf(html):
    crlf = html.replace("\r\n", "\n").replace("\n", "\r\n")
    out = move(crlf, 2, 3, 0)
    check("CRLF stays CRLF", out.count("\r\n") == crlf.count("\r\n") and "\n" not in out.replace("\r\n", ""))
    b = de.slide_blocks(crlf)
    check("CRLF: head and tail byte-identical", out[:b[0].start] == crlf[:b[0].start] and out[b[-1].end:] == crlf[b[-1].end:])
    check("CRLF: untouched slides identical", out[b[4].start:] == crlf[b[4].start:])


def test_errors(html, tmp):
    ids = ids_of(html)
    e = raises(lambda: de.apply(html, ids[:-1], []))
    check("count mismatch -> EditError 409", e is not None and e.status == 409)
    bad = list(ids)
    bad[3] = "nope"
    e = raises(lambda: de.apply(html, bad, [{"op": "move", "from": [0, 0], "to": 2}]))
    check("id mismatch -> EditError", e is not None and e.status == 409)
    e = raises(lambda: de.apply(html, ids, [{"op": "delete", "from": [0, 0], "to": 2}]))
    check("unknown op -> EditError", e is not None and e.status == 400)
    e = raises(lambda: de.apply(html, ids, [{"op": "move", "from": [0, N], "to": 2}]))
    check("bad index -> EditError", e is not None)

    page = tmp / "index.html"
    body = json.dumps({"file": "/index.html", "slides": bad, "ops": [{"op": "move", "from": [0, 0], "to": 2}]})
    status, payload = de.handle("POST", "/_alexplain/edit", body.encode(), tmp)
    check("handle mismatch -> 409, nothing written",
          status == 409 and not payload["ok"] and read(page) == html and not (tmp / "index.html.bak").exists(), status)


def test_handle(html, tmp):
    page = tmp / "index.html"
    ids = ids_of(html)
    status, payload = de.handle("GET", "/_alexplain/edit", b"", tmp)
    check("GET writable", status == 200 and payload == {"writable": True, "version": 1}, payload)
    body = json.dumps({"file": "/index.html", "slides": ids, "ops": [{"op": "move", "from": [0, 2], "to": 10}]})
    status, payload = de.handle("POST", "/_alexplain/edit", body.encode(), tmp)
    check("POST ok", status == 200 and payload["ok"] and f"Moved 3 slides, {N} slides" in payload["message"], payload)
    check("POST: .bak has the old content", read(tmp / "index.html.bak") == html)
    check("POST: file reordered", ids_of(read(page)) == ids[3:10] + ids[0:3] + ids[10:])
    write(page, html)
    ops = [{"op": "move", "from": [1, 1], "to": N}, {"op": "set-attr", "from": [N - 1, N - 1], "name": "hidden", "value": True}]
    status, payload = de.handle("POST", "/_alexplain/edit", json.dumps({"file": "/index.html", "slides": ids, "ops": ops}).encode(), tmp)
    check("POST move + set-attr message", status == 200 and payload["message"]
          == f"Moved 1 slide, set hidden on 1 slide, {N} slides written to index.html.", payload)
    now = read(page)
    ops = [{"op": "set-attr", "from": [N - 1, N - 1], "name": "hidden", "value": False}]
    status, payload = de.handle("POST", "/_alexplain/edit", json.dumps({"file": "/index.html", "slides": ids_of(now), "ops": ops}).encode(), tmp)
    check("POST remove message", status == 200 and payload["message"]
          == f"Removed hidden from 1 slide, {N} slides written to index.html.", payload)
    write(page, html)

    def post(data):
        raw = data if isinstance(data, bytes) else json.dumps(data).encode()
        return de.handle("POST", "/_alexplain/edit", raw, tmp)[0]
    op = [{"op": "move", "from": [0, 0], "to": 2}]
    check("path outside root -> 403", post({"file": "/../outside.html", "slides": ids, "ops": op}) == 403)
    check("non-html file -> 403", post({"file": "/serve.py", "slides": ids, "ops": op}) == 403)
    check("missing file -> 404", post({"file": "/nope.html", "slides": ids, "ops": op}) == 404)
    check("bad JSON -> 400", post(b"{not json") == 400)
    check("unknown op -> 400", post({"file": "/index.html", "slides": ids, "ops": [{"op": "x"}]}) == 400)
    check("file unchanged after errors", read(page) == html)


def test_server(html, tmp):
    serve = load("alexplain_test_serve", REPO / "template" / "serve.py")
    serve.ROOT = tmp
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(serve.Handler, directory=str(tmp)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    ids = ids_of(html)
    stderr, sys.stderr = sys.stderr, open(tmp / "server.log", "w")   # keep the server's lines out of the report

    def request(path, data=None, headers=None):
        req = urllib.request.Request(base + path, data=data, headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=10) as r:
                return r.status, r.headers, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.headers, e.read()
    try:
        status, headers, raw = request("/_alexplain/edit")
        check("server: GET endpoint", status == 200 and json.loads(raw).get("writable") is True
              and headers.get("Cache-Control") == "no-store", status)
        body = json.dumps({"file": "/index.html", "slides": ids, "ops": [{"op": "move", "from": [5, 5], "to": 0}]}).encode()
        jh = {"Content-Type": "application/json"}
        status, _, raw = request("/_alexplain/edit", body, {**jh, "Origin": "http://evil.example"})
        check("server: foreign Origin -> 403", status == 403 and read(tmp / "index.html") == html, status)
        status, _, raw = request("/_alexplain/edit", body, {**jh, "Origin": base})
        check("server: POST reorders", status == 200 and ids_of(read(tmp / "index.html"))[0] == ids[5], raw)
        status, _, raw = request("/index.html")
        check("server: GET /index.html still served", status == 200 and b"<deck" in raw, status)
        status, _, _ = request("/other", b"x")
        check("server: other POST -> 501", status == 501, status)
    finally:
        sys.stderr.close()
        sys.stderr = stderr
        server.shutdown()
        server.server_close()


def main():
    html = read(TOUR)
    test_apply_move()
    test_set_attr_tags()
    test_set_attr_apply(html)
    test_scanner(html)
    test_moves(html)
    test_crlf(html)
    with tempfile.TemporaryDirectory() as d:
        tmp = pathlib.Path(d) / "tour"
        shutil.copytree(TOUR.parent, tmp, ignore=shutil.ignore_patterns("assets", "*.bak"))
        (tmp / "engine").mkdir()
        shutil.copy2(REPO / "engine" / "deckedit.py", tmp / "engine" / "deckedit.py")   # as in a real deck
        test_errors(html, tmp)
        test_handle(html, tmp)
        write(tmp / "index.html", html)
        test_server(html, tmp)
    print("All good." if not failed else f"{failed} failures.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
