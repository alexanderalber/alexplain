"""Checks engine/deckedit.py (slide reordering) and the edit endpoint of template/serve.py.

    python tests/deckedit_selftest.py

Works on examples/tour/index.html (read only) and on temporary copies, never
writes into the repo. Standard library only, exits non-zero on failure.
"""
import functools
import hashlib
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
N = 165   # slides of the tour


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
    e = raises(lambda: de.apply(html, ids, [{"op": "set-attr", "from": [0, 0], "name": "id", "value": ids[1]}]))
    check("set-attr id to an existing id -> 400", e is not None and e.status == 400)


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
    e = raises(lambda: de.apply(html, ids, [{"op": "frobnicate", "from": [0, 0], "to": 2}]))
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
    check("GET writable", status == 200 and payload == {"writable": True, "version": 2}, payload)
    body = json.dumps({"file": "/index.html", "slides": ids, "ops": [{"op": "move", "from": [0, 2], "to": 10}]})
    status, payload = de.handle("POST", "/_alexplain/edit", body.encode(), tmp)
    check("POST ok", status == 200 and payload["ok"] and f"Moved 3 slides, {N} slides" in payload["message"], payload)
    check("POST: .bak has the old content", read(tmp / "index.html.bak") == html)
    check("POST: file reordered", ids_of(read(page)) == ids[3:10] + ids[0:3] + ids[10:])
    write(page, html)
    ops = [{"op": "move", "from": [1, 1], "to": N}, {"op": "set-attr", "from": [N - 1, N - 1], "name": "hidden", "value": True}]
    status, payload = de.handle("POST", "/_alexplain/edit", json.dumps({"file": "/index.html", "slides": ids, "ops": ops}).encode(), tmp)
    check("POST move + set-attr message", status == 200 and payload["message"]
          == f"Moved 1 slide, 1 slide to the backup, {N} slides written to index.html.", payload)
    now = read(page)
    ops = [{"op": "set-attr", "from": [N - 1, N - 1], "name": "hidden", "value": False}]
    status, payload = de.handle("POST", "/_alexplain/edit", json.dumps({"file": "/index.html", "slides": ids_of(now), "ops": ops}).encode(), tmp)
    check("POST remove message", status == 200 and payload["message"]
          == f"1 slide back into the talk, {N} slides written to index.html.", payload)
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


SMALL = ('<html>\n<deck theme="dark">\n  <data id="d">1</data>\n\n'
         '  <slide id="a">\n    A\n  </slide>\n\n'
         '  <!-- about b -->\n  <slide id="b">B</slide>\n\n'
         '  <slide>C</slide>\n</deck>\n</html>\n')
NEW = '<slide id="n">N</slide>'


def ops(html, *op_list):
    return de.apply(html, ids_of(html), list(op_list))


def summary(html, *op_list):
    return de._apply(html, ids_of(html), list(op_list))[1]


def bad(html, *op_list):
    e = raises(lambda: ops(html, *op_list))
    return e is not None and e.status == 400


def test_rev_state(html):
    check("rev is sha1 of the utf-8 bytes", de._rev(read(TOUR)) == hashlib.sha1(TOUR.read_bytes()).hexdigest())
    check("rev is stable", de._rev(html) == de._rev(str(html)))
    check("rev changes with the content", de._rev(html) != de._rev(html + " "))
    st = de.state(html)
    check("state: deck tag", st["deck"] == '<deck skin="riso-dark" footer="alexplain · Tour | {n} / {total}" progress>',
          st["deck"])
    check("state: one source per slide", len(st["slides"]) == N and [s["id"] for s in st["slides"]] == ids_of(html))
    s0 = st["slides"][0]["source"]
    check("state: slide 0 source", s0.startswith('<slide id="title" type="title">') and s0.endswith("</slide>"), s0[:40])
    shapes = next(s["source"] for s in st["slides"] if s["id"] == "shapes")
    check("state: lead comment not in the source", shapes.startswith("<slide") and "Shapes: path morph" not in shapes)
    small = de.state(SMALL)["slides"]
    check("state: small deck sources", [s["source"] for s in small]
          == ['<slide id="a">\n    A\n  </slide>', '<slide id="b">B</slide>', "<slide>C</slide>"], small)


def test_replace(html):
    ids = ids_of(html)
    b = de.slide_blocks(html)[3]
    src = '<slide id="list">\n    <h2>Replaced</h2>\n  </slide>'
    out = ops(html, {"op": "replace", "from": [3, 3], "source": src})
    check("replace: text changed", out == html[:b.open] + src + html[b.end:])
    check("replace: ids unchanged", ids_of(out) == ids)
    out = ops(html, {"op": "replace", "from": [3, 3], "source": "\n  " + src.replace("list", "renamed") + "  \n"})
    check("replace: stripped, id change reflected", ids_of(out) == ids[:3] + ["renamed"] + ids[4:]
          and out == html[:b.open] + src.replace("list", "renamed") + html[b.end:])
    check("replace: identical source changes nothing", ops(html, {"op": "replace", "from": [3, 3],
                                                                    "source": html[b.open:b.end]}) == html)
    for name, source in (("two slides", "<slide>a</slide><slide>b</slide>"), ("no slide", "<p>x</p>"),
                         ("garbage", "<slide <<"), ("empty", ""), ("not a string", 3),
                         ("unclosed", "<slide>a"), ("text after", "<slide>a</slide>x"),
                         ("stray </slide>", "<slide>a</slide>b</slide>"), ("comment in front", "<!-- c --><slide>a</slide>"),
                         ("</deck> inside", "<slide>a</deck></slide>")):
        check(f"replace refuses {name}", bad(html, {"op": "replace", "from": [3, 3], "source": source}))
    check("replace refuses a range", bad(html, {"op": "replace", "from": [3, 4], "source": src}))
    check("replace refuses an out-of-range slide", bad(html, {"op": "replace", "from": [N, N], "source": src}))
    check("replace refuses a duplicate id", bad(html, {"op": "replace", "from": [3, 3], "source": f'<slide id="{ids[0]}">x</slide>'}))
    check("summary replace", summary(html, {"op": "replace", "from": [3, 3], "source": src}) == "Replaced 1 slide")
    crlf = SMALL.replace("\n", "\r\n")
    out = ops(crlf, {"op": "replace", "from": [0, 0], "source": '<slide id="a">\n  X\n</slide>'})
    check("replace in a CRLF file writes CRLF", '<slide id="a">\r\n  X\r\n</slide>' in out
          and "\n" not in out.replace("\r\n", ""))


def test_insert(html):
    head = '<html>\n<deck theme="dark">\n  <data id="d">1</data>\n\n'
    a = '  <slide id="a">\n    A\n  </slide>'
    b = '\n\n  <!-- about b -->\n  <slide id="b">B</slide>'
    c = "\n\n  <slide>C</slide>"
    tail = "\n</deck>\n</html>\n"
    check("small deck pieces", head + a + b + c + tail == SMALL)
    n = "\n\n  " + NEW
    check("insert at 0", ops(SMALL, {"op": "insert", "to": 0, "source": NEW})
          == head[:-2] + n + "\n\n" + a + b + c + tail)
    check("insert before a lead comment", ops(SMALL, {"op": "insert", "to": 1, "source": NEW}) == head + a + n + b + c + tail)
    check("insert at n", ops(SMALL, {"op": "insert", "to": 3, "source": "\n " + NEW + "\n"}) == head + a + b + c + n + tail)
    check("insert ids", ids_of(ops(SMALL, {"op": "insert", "to": 2, "source": NEW})) == ["a", "b", "n", ""])
    tabs = '<deck>\n\t<slide id="a">A</slide>\n</deck>'
    check("insert indent from the previous slide (tab)", ops(tabs, {"op": "insert", "to": 1, "source": NEW})
          == '<deck>\n\t<slide id="a">A</slide>\n\n\t' + NEW + "\n</deck>")
    check("insert indent from the next slide at 0", ops(tabs, {"op": "insert", "to": 0, "source": NEW})
          == '<deck>\n\n\t' + NEW + '\n\t<slide id="a">A</slide>\n</deck>')
    mixed = '<deck>\n    <slide id="a">A</slide>\n  <slide id="b">B</slide>\n</deck>'
    check("insert indent prefers block k-1", ops(mixed, {"op": "insert", "to": 1, "source": NEW})
          == '<deck>\n    <slide id="a">A</slide>\n\n    ' + NEW + '\n  <slide id="b">B</slide>\n</deck>')
    check("insert into an empty deck", ops('<deck x>\n</deck>', {"op": "insert", "to": 0, "source": NEW})
          == '<deck x>\n\n  ' + NEW + '\n</deck>')
    check("insert into an empty deck with a comment left", ops('<deck>\n  <!-- c -->\n\n</deck>', {"op": "insert", "to": 0, "source": NEW})
          == '<deck>\n  <!-- c -->\n\n  ' + NEW + '\n\n</deck>')
    crlf = SMALL.replace("\n", "\r\n")
    out = ops(crlf, {"op": "insert", "to": 3, "source": '<slide>\n  X\n</slide>'})
    check("insert in a CRLF file writes CRLF", out.endswith("</slide>\r\n\r\n  <slide>\r\n  X\r\n</slide>\r\n</deck>\r\n</html>\r\n"))
    check("insert refuses a duplicate id", bad(SMALL, {"op": "insert", "to": 0, "source": '<slide id="b">x</slide>'}))
    check("insert refuses gap n + 1", bad(SMALL, {"op": "insert", "to": 4, "source": NEW}))
    check("insert refuses a missing gap", bad(SMALL, {"op": "insert", "source": NEW}))
    check("insert refuses two slides", bad(SMALL, {"op": "insert", "to": 0, "source": NEW + NEW.replace("n", "m")}))
    check("insert into the tour", ids_of(ops(html, {"op": "insert", "to": 5, "source": NEW}))
          == ids_of(html)[:5] + ["n"] + ids_of(html)[5:])
    check("summary insert", summary(SMALL, {"op": "insert", "to": 0, "source": NEW},
                                    {"op": "insert", "to": 0, "source": "<slide>x</slide>"}) == "Inserted 2 slides")


def test_delete(html):
    check("delete single", ops(SMALL, {"op": "delete", "from": [2, 2]})
          == SMALL.replace("\n\n  <slide>C</slide>", ""))
    out = ops(SMALL, {"op": "delete", "from": [1, 1]})
    check("delete takes the lead comment along", out == SMALL.replace('\n\n  <!-- about b -->\n  <slide id="b">B</slide>', "")
          and "about b" not in out)
    check("delete range", ids_of(ops(html, {"op": "delete", "from": [2, 4]})) == ids_of(html)[:2] + ids_of(html)[5:])
    out = ops(SMALL, {"op": "delete", "from": [0, 2]})
    check("delete everything", out == '<html>\n<deck theme="dark">\n  <data id="d">1</data>\n</deck>\n</html>\n', out)
    check("insert into the emptied deck goes after the <data>", ops(out, {"op": "insert", "to": 0, "source": NEW})
          == '<html>\n<deck theme="dark">\n  <data id="d">1</data>\n\n  ' + NEW + '\n</deck>\n</html>\n')
    check("delete refuses a bad range", bad(SMALL, {"op": "delete", "from": [1, 3]}) and bad(SMALL, {"op": "delete", "from": [2, 1]}))
    check("summary delete", summary(SMALL, {"op": "delete", "from": [1, 1]}) == "Deleted 1 slide")


def test_deck_attr():
    st = lambda html: de.state(html)["deck"]
    check("deck attr: set theme", st(ops(SMALL, {"op": "set-attr", "target": "deck", "name": "theme", "value": "light"}))
          == '<deck theme="light">')
    out = ops(SMALL, {"op": "set-attr", "target": "deck", "name": "theme", "value": None})
    check("deck attr: remove theme", st(out) == "<deck>" and out == SMALL.replace(' theme="dark"', ""))
    check("deck attr: bare progress", st(ops(SMALL, {"op": "set-attr", "target": "deck", "name": "progress", "value": True}))
          == '<deck theme="dark" progress>')
    check("deck attr: refuses id", bad(SMALL, {"op": "set-attr", "target": "deck", "name": "id", "value": "x"}))
    check("deck attr: refuses another target", bad(SMALL, {"op": "set-attr", "target": "page", "name": "theme", "value": "x"}))
    check("deck attr: slides untouched", ops(SMALL, {"op": "set-attr", "target": "deck", "name": "theme", "value": "x"})
          .split("</data>")[1] == SMALL.split("</data>")[1])
    check("summary deck set", summary(SMALL, {"op": "set-attr", "target": "deck", "name": "themes", "value": "light dark"})
          == "Themes: light dark")
    check("summary deck skin", summary(SMALL, {"op": "set-attr", "target": "deck", "name": "skin", "value": "fjord"})
          == "Skin: fjord")
    check("summary deck skin removed", summary(SMALL.replace('<deck theme="dark">', '<deck theme="dark" skin="fjord">'),
                  {"op": "set-attr", "target": "deck", "name": "skin", "value": False})
          == "Skin: slate (default)")
    check("deck attr: skin written and removed", st(ops(SMALL, {"op": "set-attr", "target": "deck", "name": "skin", "value": "fjord"}))
          == '<deck theme="dark" skin="fjord">' and ops(ops(SMALL, {"op": "set-attr", "target": "deck", "name": "skin", "value": "fjord"}),
          {"op": "set-attr", "target": "deck", "name": "skin", "value": False}) == SMALL)
    check("summary deck progress on", summary(SMALL, {"op": "set-attr", "target": "deck", "name": "progress", "value": True})
          == "Progress bar on")
    check("summary deck font", summary(SMALL, {"op": "set-attr", "target": "deck", "name": "font", "value": "serif"})
          == "Font: serif")
    check("summary theme alone says nothing", summary(SMALL, {"op": "set-attr", "target": "deck", "name": "theme", "value": False})
          == "Nothing changed")


def test_id_attr():
    out = ops(SMALL, {"op": "set-attr", "from": [1, 1], "name": "id", "value": "bee_2"})
    check("id rename", ids_of(out) == ["a", "bee_2", ""] and out == SMALL.replace('id="b"', 'id="bee_2"'))
    check("id on a slide without one", ids_of(ops(SMALL, {"op": "set-attr", "from": [2, 2], "name": "id", "value": "c"}))
          == ["a", "b", "c"])
    check("id removed", ids_of(ops(SMALL, {"op": "set-attr", "from": [0, 0], "name": "id", "value": False})) == ["", "b", ""])
    check("id rename to itself unchanged", ops(SMALL, {"op": "set-attr", "from": [1, 1], "name": "id", "value": "b"}) == SMALL)
    check("id duplicate refused", bad(SMALL, {"op": "set-attr", "from": [1, 1], "name": "id", "value": "a"}))
    check("id case differs is allowed", ids_of(ops(SMALL, {"op": "set-attr", "from": [1, 1], "name": "id", "value": "A"}))[1] == "A")
    for value in ("1x", "a b", "", "a.b", True, 3):
        check(f"id bad value {value!r} refused", bad(SMALL, {"op": "set-attr", "from": [1, 1], "name": "id", "value": value}))
    check("id range of 2 refused", bad(SMALL, {"op": "set-attr", "from": [0, 1], "name": "id", "value": "x"}))
    check("summary rename", summary(SMALL, {"op": "set-attr", "from": [1, 1], "name": "id", "value": "x"}) == "Renamed 1 slide")


def test_chain(html):
    ids = ids_of(SMALL)
    out = ops(SMALL, {"op": "insert", "to": 0, "source": NEW},          # n a b c
              {"op": "move", "from": [0, 0], "to": 4},                    # a b c n
              {"op": "delete", "from": [1, 1]},                           # a c n
              {"op": "set-attr", "from": [2, 2], "name": "hidden", "value": True})
    check("chain: indices in current order", ids_of(out) == ["a", "", "n"], ids_of(out))
    check("chain: hidden on the inserted slide", de.slide_blocks(out)[2].tag == '<slide id="n" hidden>')
    check("chain: summary order", summary(SMALL, {"op": "set-attr", "from": [0, 0], "name": "hidden", "value": True},
                                          {"op": "replace", "from": [2, 2], "source": "<slide>D</slide>"},
                                          {"op": "set-attr", "from": [1, 1], "name": "id", "value": "x"},
                                          {"op": "delete", "from": [0, 0]},
                                          {"op": "insert", "to": 0, "source": NEW},
                                          {"op": "move", "from": [0, 0], "to": 2})
          == "Moved 1 slide, inserted 1 slide, deleted 1 slide, replaced 1 slide, renamed 1 slide, 1 slide to the backup")
    check("chain: a late bad op writes nothing", raises(lambda: de.apply(SMALL, ids, [
        {"op": "delete", "from": [0, 0]}, {"op": "delete", "from": [2, 2]}])) is not None)
    check("chain: duplicate created by insert then rename refused", bad(SMALL, {"op": "insert", "to": 0, "source": NEW},
                                                                       {"op": "set-attr", "from": [1, 1], "name": "id", "value": "n"}))


def test_handle_v2(html, tmp):
    page = tmp / "index.html"
    write(page, html)
    ids = ids_of(html)

    def call(method, path, data=None):
        raw = b"" if data is None else json.dumps(data).encode()
        return de.handle(method, path, raw, tmp)
    status, payload = call("GET", "/_alexplain/edit?file=/index.html")
    check("GET ?file: state", status == 200 and payload["version"] == 2 and payload["rev"] == de._rev(html)
          and payload["deck"].startswith("<deck ") and len(payload["slides"]) == N, status)
    check("GET ?file=/nope.html -> 404", call("GET", "/_alexplain/edit?file=/nope.html")[0] == 404)
    check("GET ?file outside root -> 403", call("GET", "/_alexplain/edit?file=/../x.html")[0] == 403)
    rev = payload["rev"]
    status, payload = call("POST", "/_alexplain/edit", {"file": "/index.html", "rev": "0" * 40, "slides": ids,
                                                        "ops": [{"op": "move", "from": [0, 0], "to": 2}]})
    check("POST wrong rev -> 409, nothing written", status == 409 and payload == {"ok": False, "message":
          "The file changed on disk since the page was loaded: reload the page."} and read(page) == html, payload)
    status, payload = call("POST", "/_alexplain/edit", {"file": "/index.html", "rev": rev, "slides": ["x"], "ops": []})
    check("POST right rev, wrong slides -> 409", status == 409 and "reload the page" in payload["message"], payload)
    status, payload = call("POST", "/_alexplain/edit", {"file": "/index.html", "rev": 5, "slides": ids, "ops": []})
    check("POST non-string rev -> 400", status == 400)
    status, payload = call("POST", "/_alexplain/edit", {"file": "/index.html", "rev": rev, "slides": ids,
                                                        "ops": [{"op": "delete", "from": [0, 0]}]})
    now = page.read_bytes()
    check("POST right rev: new rev = sha1 of the file", status == 200 and payload["rev"] == hashlib.sha1(now).hexdigest()
          and payload["rev"] != rev, payload.get("message"))
    check("POST answer: message and state", payload["message"] == f"Deleted 1 slide, {N - 1} slides written to index.html."
          and [s["id"] for s in payload["slides"]] == ids[1:] and payload["deck"] == de.state(html)["deck"], payload["message"])
    status, again = call("POST", "/_alexplain/edit", {"file": "/index.html", "rev": rev, "slides": ids, "ops": []})
    check("POST with the old rev -> 409", status == 409 and page.read_bytes() == now)
    status, same = call("POST", "/_alexplain/edit", {"file": "/index.html", "rev": payload["rev"], "slides": ids[1:], "ops": []})
    check("POST nothing changed: state of the unchanged file", status == 200 and same["message"]
          == "Nothing changed, index.html unchanged." and same["rev"] == payload["rev"] and same["slides"] == payload["slides"], same)
    write(page, SMALL)
    status, payload = call("POST", "/_alexplain/edit", {"file": "/index.html", "slides": ["a", "b", ""],
                                                        "ops": [{"op": "delete", "from": [0, 1]}]})
    check("POST message singular for 1 slide", payload.get("message") == "Deleted 2 slides, 1 slide written to index.html.", payload)
    for name, op in (("replace", {"op": "replace", "from": [0, 0], "source": "<slide>a</slide><slide>b</slide>"}),
                     ("insert", {"op": "insert", "to": 0, "source": "<p>x</p>"})):
        before = read(page)
        status, _ = call("POST", "/_alexplain/edit", {"file": "/index.html", "slides": ids_of(before), "ops": [op]})
        check(f"POST bad {name} -> 400, nothing written", status == 400 and read(page) == before)
    write(page, html)


def test_server_v2(html, tmp):
    serve = load("alexplain_test_serve2", REPO / "template" / "serve.py")
    serve.ROOT = tmp
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(serve.Handler, directory=str(tmp)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    stderr, sys.stderr = sys.stderr, open(tmp / "server2.log", "w")
    try:
        with urllib.request.urlopen(base + "/_alexplain/edit?file=/index.html", timeout=10) as r:
            got = json.loads(r.read())
        check("server: GET ?file state", got.get("version") == 2 and got.get("rev") == de._rev(html)
              and got["slides"][0]["source"].startswith('<slide id="title" type="title">'), got.get("rev"))
        body = json.dumps({"file": "/index.html", "rev": got["rev"], "slides": [s["id"] for s in got["slides"]],
                           "ops": [{"op": "insert", "to": 1, "source": NEW}]}).encode()
        req = urllib.request.Request(base + "/_alexplain/edit", data=body,
                                     headers={"Content-Type": "application/json", "Origin": base})
        with urllib.request.urlopen(req, timeout=10) as r:
            ans = json.loads(r.read())
        check("server: POST with rev", ans.get("ok") and ans["rev"] == hashlib.sha1((tmp / "index.html").read_bytes()).hexdigest()
              and [s["id"] for s in ans["slides"]][:3] == [ids_of(html)[0], "n", ids_of(html)[1]], ans.get("message"))
        req = urllib.request.Request(base + "/_alexplain/edit", data=body,
                                     headers={"Content-Type": "application/json", "Origin": base})
        try:
            urllib.request.urlopen(req, timeout=10)
            status = 200
        except urllib.error.HTTPError as e:
            status = e.code
        check("server: same POST again (stale rev) -> 409", status == 409, status)
    finally:
        sys.stderr.close()
        sys.stderr = stderr
        server.shutdown()
        server.server_close()


def eols(text):
    """(CRLF count, bare LF count, \\r\\r\\n count) of text."""
    crlf = text.count("\r\n")
    return crlf, text.count("\n") - crlf, text.count("\r\r\n")


def only_eol(text, eol):
    crlf, lf, rr = eols(text)
    return rr == 0 and (lf == 0 if eol == "\r\n" else crlf == 0)


def test_eol(lf, tmp):
    """Every write op on the tour as LF and as CRLF: the line breaks of the file stay
    as they are, and the CRLF result is the LF result with CRLF line breaks. Run on
    explicit copies, so the line breaks of the checkout do not matter."""
    crlf = lf.replace("\n", "\r\n")
    ids = ids_of(lf)
    src3 = de.state(lf)["slides"][3]["source"]
    edited = src3.replace("</li>", " edited</li>", 1)
    cases = {
        "replace": [{"op": "replace", "from": [3, 3], "source": edited}],
        "replace with a CRLF source": [{"op": "replace", "from": [3, 3], "source": edited.replace("\n", "\r\n")}],
        "set-attr": [{"op": "set-attr", "from": [2, 5], "name": "hidden", "value": True}],
        "set-attr id": [{"op": "set-attr", "from": [3, 3], "name": "id", "value": "zz"}],
        "move": [{"op": "move", "from": [2, 4], "to": 20}],
        "duplicate": [{"op": "insert", "to": 4, "source": src3.replace(' id="list"', "")}],
        "duplicate of a CRLF source": [{"op": "insert", "to": 4, "source": src3.replace(' id="list"', "").replace("\n", "\r\n")}],
        "new": [{"op": "insert", "to": 4, "source": '<slide>\n    <h2>New</h2>\n  </slide>'}],
        "insert at the end": [{"op": "insert", "to": N, "source": '<slide>\n  <h2>End</h2>\n</slide>'}],
        "delete": [{"op": "delete", "from": [2, 3]}],
        "deck attr": [{"op": "set-attr", "target": "deck", "name": "skin", "value": "fjord"}],
        "deck attr removed": [{"op": "set-attr", "target": "deck", "name": "progress", "value": False}],
    }
    page = tmp / "index.html"
    for name, op_list in cases.items():
        want = de.apply(lf, ids, op_list)
        check(f"eol LF {name}: stays LF", want != lf and only_eol(want, "\n"), eols(want))
        for label, text, eol in (("CRLF", crlf, "\r\n"), ("CRLF without final line break", crlf.rstrip("\r\n"), "\r\n")):
            write(page, text)
            st = de.state(text)
            body = json.dumps({"file": "/index.html", "rev": st["rev"], "slides": ids, "ops": op_list}).encode()
            status, payload = de.handle("POST", "/_alexplain/edit", body, tmp)
            out = read(page)
            expect = want.replace("\n", "\r\n") if label == "CRLF" else want.rstrip("\n").replace("\n", "\r\n")
            check(f"eol {label} {name}: line breaks kept, same edit as in LF", status == 200 and out == expect
                  and only_eol(out, eol), (status, eols(out)))
            check(f"eol {label} {name}: .bak and answer", read(tmp / "index.html.bak") == text
                  and payload["rev"] == de._rev(out) and payload["slides"] == de.state(out)["slides"])
    # The panel: the field shows the source with LF; unchanged it sends the source as
    # the server gave it, edited it sends the file's line break (edit.js toFile).
    for label, text in (("LF", lf), ("CRLF", crlf)):
        st = de.state(text)
        write(page, text)
        same = [{"op": "replace", "from": [k, k], "source": st["slides"][k]["source"]} for k in (0, 3, 40, N - 1)]
        status, payload = de.handle("POST", "/_alexplain/edit", json.dumps(
            {"file": "/index.html", "rev": st["rev"], "slides": ids, "ops": same}).encode(), tmp)
        check(f"eol {label}: replace with the unchanged sources writes nothing", status == 200
              and payload["message"].startswith("Nothing changed") and payload["rev"] == st["rev"] and read(page) == text, payload)
        old = st["slides"][3]["source"]
        out = de.apply(text, ids, [{"op": "replace", "from": [3, 3], "source": old.replace("</li>", " x</li>", 1)}])
        check(f"eol {label}: undo of a replace (old source back) is byte-identical",
              de.apply(out, ids, [{"op": "replace", "from": [3, 3], "source": old}]) == text)
    # Mixed line breaks: CRLF up to slide 50, LF after it. Every op keeps the line
    # breaks of the untouched text; a replace takes those of the slide it replaces.
    cut = de.slide_blocks(lf)[50].start
    mixed = lf[:cut].replace("\n", "\r\n") + lf[cut:]
    for name, op_list in cases.items():
        if name.startswith(("replace", "duplicate", "new", "insert")):
            continue
        out = de.apply(mixed, ids, op_list)
        check(f"eol mixed {name}: line break counts kept", eols(out)[1:] == eols(mixed)[1:]
              and (name.startswith("delete") or eols(out)[0] == eols(mixed)[0]), eols(out))
    for k, eol, kind in ((3, "\r\n", "CRLF"), (60, "\n", "LF")):
        old = de.state(mixed)["slides"][k]["source"]
        for src in (old.replace(">", "> x", 2), old.replace(">", "> x", 2).replace("\r\n", "\n").replace("\n", "\r\n")):
            out = de.apply(mixed, ids, [{"op": "replace", "from": [k, k], "source": src}])
            b = de.slide_blocks(out)[k]
            check(f"eol mixed: replace of slide {k} keeps its {kind}",
                  only_eol(out[b.open:b.end], eol) and out[:b.open] == mixed[:b.open] and eols(out)[2] == 0, eols(out[b.open:b.end]))
            check(f"eol mixed: undo of slide {k} byte-identical", de.apply(out, ids, [{"op": "replace", "from": [k, k], "source": old}]) == mixed)
        check(f"eol mixed: unchanged slide {k} writes nothing",
              de.apply(mixed, ids, [{"op": "replace", "from": [k, k], "source": old}]) == mixed)
    write(page, lf)
    (tmp / "index.html.bak").unlink()


def main():
    # The tour as LF, whatever the checkout has (core.autocrlf): the checks below
    # compare against LF text; test_eol runs the write ops on LF and CRLF copies.
    html = read(TOUR).replace("\r\n", "\n")
    test_apply_move()
    test_set_attr_tags()
    test_set_attr_apply(html)
    test_scanner(html)
    test_moves(html)
    test_crlf(html)
    test_rev_state(html)
    test_replace(html)
    test_insert(html)
    test_delete(html)
    test_deck_attr()
    test_id_attr()
    test_chain(html)
    with tempfile.TemporaryDirectory() as d:
        tmp = pathlib.Path(d) / "tour"
        shutil.copytree(TOUR.parent, tmp, ignore=shutil.ignore_patterns("assets", "*.bak"))
        (tmp / "engine").mkdir()
        shutil.copy2(REPO / "engine" / "deckedit.py", tmp / "engine" / "deckedit.py")   # as in a real deck
        write(tmp / "index.html", html)
        test_eol(html, tmp)
        test_errors(html, tmp)
        test_handle(html, tmp)
        write(tmp / "index.html", html)
        test_server(html, tmp)
        write(tmp / "index.html", html)
        test_handle_v2(html, tmp)
        test_server_v2(html, tmp)
    print("All good." if not failed else f"{failed} failures.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
