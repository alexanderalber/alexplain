"""Checks engine/standalone.py (a deck as one HTML file that runs from file://).

    python tests/standalone_selftest.py [--edge] [--keep DIR]

Builds the tour and the player fixture into a temporary folder (never into the
repo) and checks:
  * statically: one file and nothing next to it, no HTML comment, no module
    script, every local reference answered from the embedded table, every CSS
    url() a data URL, the engine source unchanged by the build;
  * in headless Chrome (or Edge with --edge) over file://, the file alone in
    an empty folder: every slide walked with the arrow key, no console error,
    the slide count of the served tour, T switches the theme, Shift+T, E,
    ?edit and ?skin= do nothing, a formula typeset, the imported demo loads
    every part and follows the theme (theme bridge), a <data src> chart has
    its data, the player of the fixture plays (audio muted);
  * pixels: ten slides of different kinds, dark and light, against the served
    tour (http).
--keep DIR keeps the built files and the screenshots of differing slides.
Standard library only (the DevTools client of engine/export.py), exits
non-zero on failure.
"""
import functools
import http.server
import importlib.util
import json
import os
import pathlib
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

REPO = pathlib.Path(__file__).resolve().parent.parent
TOUR = REPO / "examples" / "tour"
PLAYER = REPO / "tests" / "fixtures" / "player"


def load(name):
    spec = importlib.util.spec_from_file_location(name, REPO / "engine" / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


sa = load("standalone")
ex = load("export")
failed = 0
count = 0


def check(name, ok, extra=""):
    global failed, count
    count += 1
    print(("ok   " if ok else "FAIL ") + name + (f"  ({extra})" if extra and not ok else ""), flush=True)
    failed += not ok


# --- Static ------------------------------------------------------------------------

def static_checks(label, out, deck):
    html = out.read_text("utf-8")
    check(f"{label}: one file, nothing next to it", [p.name for p in out.parent.iterdir()] == [out.name],
          str([p.name for p in out.parent.iterdir()]))
    check(f"{label}: no HTML comment (speaker notes)", "<!--" not in html)
    # A literal <script in the file is a real tag (script_safe escapes the rest);
    # demo pages sit in the JSON table with < written as backslash-u003c.
    check(f"{label}: no module script", not re.search(r'(<|\\u003c)script\b[^>]*?type\s*=\s*\\?["\']?module', html, re.I))
    check(f"{label}: marked data-ax-standalone", bool(re.search(r"<html\b[^>]*data-ax-standalone", html)))
    m = re.search(r'<script type="application/json" id="ax-standalone-files">(.*?)</script>', html, re.S)
    keys = set(json.loads(m.group(1))) if m else set()
    markup = sa.RAW.sub("", html)
    bad = []
    for am in re.finditer(r'\s([\w-]+)\s*=\s*"([^"]*)"', markup):
        name, v = am.group(1).lower(), am.group(2)
        if name in ("href", "src") and re.match(r"(?i)\s*(file:|\.\.?/)", v):
            bad.append(f"{name}={v[:60]}")
        p = sa.local_file(v, deck) if name in sa.FILE_ATTRS + ("data-sa-src", "data-sa-poster") else None
        if p and sa.rel(p, deck) not in keys:
            bad.append(f"{name}={v[:60]} (not in the table)")
    for tag in re.finditer(r"<script\b[^>]*>", html, re.I):
        if re.search(r"\ssrc\s*=", tag.group(0)):
            bad.append(tag.group(0)[:80])
    for tag in re.finditer(r"<link\b[^>]*>", markup, re.I):
        if re.search(r'\shref\s*=\s*"(?!data:)', tag.group(0)):
            bad.append(tag.group(0)[:80])
    for style in re.finditer(r"<style\b[^>]*>(.*?)</style>", html, re.S | re.I):
        bad += [u[:60] for u in re.findall(r'url\(\s*["\']?([^"\')]+)', style.group(1)) if not u.startswith(("data:", "#", "%23"))]
    check(f"{label}: every local reference in the table, url() and <link>/<script> only data URLs", not bad, "; ".join(bad[:5]))
    return html


# --- Browser -----------------------------------------------------------------------

def launch(exe, profile):
    proc = subprocess.Popen([exe, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={profile}",
                             "--window-size=1920,1080", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
                             "--disable-extensions", "--mute-audio", "--autoplay-policy=no-user-gesture-required", "about:blank"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    port_file = pathlib.Path(profile) / "DevToolsActivePort"
    for _ in range(150):
        if port_file.exists() and port_file.read_text().strip():
            try:
                port = port_file.read_text().split()[0]
                targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5))
                cdp = ex.CDP(next(t for t in targets if t["type"] == "page")["webSocketDebuggerUrl"])
                for d in ("Runtime", "Log", "Page"):
                    cdp.call(d + ".enable")
                cdp.call("Emulation.setDeviceMetricsOverride", width=1920, height=1080, deviceScaleFactor=1, mobile=False)
                return proc, cdp
            except (OSError, StopIteration, ValueError, RuntimeError):
                pass
        time.sleep(0.1)
    proc.kill()
    raise SystemExit("Browser does not start (no DevTools connection).")


class Page:
    def __init__(self, cdp):
        self.cdp = cdp

    def js(self, expr):
        return self.cdp.js(expr)

    def wait(self, expr, timeout=10.0):
        end = time.time() + timeout
        while time.time() < end:
            try:
                if self.js(expr):
                    return True
            except RuntimeError:
                pass
            time.sleep(0.05)
        return False

    def open(self, url):
        self.cdp.errors.clear()
        self.cdp.warnings.clear()
        self.cdp.call("Page.navigate", url=url)
        time.sleep(0.2)
        ok = self.wait("document.readyState === 'complete' && !!window.alexplain", 30)
        return ok and self.js("window.alexplain.ready.then(() => true)")

    def settle(self):
        time.sleep(0.05)
        self.wait("!window.alexplain.moving", 6)

    def key(self, key, code=None, vk=0, shift=False, text=None):
        p = {"key": key, "code": code or key, "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk, "modifiers": 8 if shift else 0}
        if text:
            p["text"] = text
        self.cdp.call("Input.dispatchKeyEvent", type="keyDown", **p)
        self.cdp.call("Input.dispatchKeyEvent", type="keyUp", **p)

    def shot(self):
        return self.cdp.call("Page.captureScreenshot", format="png")["data"]

    def errors(self):
        return "; ".join(e[:200] for e in self.cdp.errors[:4])


def index_of(page, sel):
    return page.js(f"(() => {{ const s = document.querySelector('.ax-main > slide:is({sel})'); return s ? Number(s.dataset.axIndex) : -1; }})()")


WIDGET = "document.querySelector('slide#demo-import iframe')"
WIDGET_STATE = f"""(() => {{ const f = {WIDGET}, d = f.contentDocument, r = d && d.documentElement;
  if (!r || !f.contentWindow.__axDemo) return null;
  return {{ srcdoc: f.hasAttribute('srcdoc'), skin: r.dataset.skin, marked: r.hasAttribute('data-alexplain-demo'),
    changes: f.contentWindow.themeChanges, parts: [...d.querySelectorAll('#status li')].map(l => l.textContent).sort().join(', ') }}; }})()"""
WIDGET_ALL = "data: ok, lib: ok, module asset: ok, module: ok, relative: ok, series: ok, worker: ok"


def tour_checks(page, url, served_total):
    p = page
    check("tour: loads over file://", p.open(url + "?theme=light"))
    info = p.js("({ total: alexplain.total, skin: alexplain.skin, theme: alexplain.theme })")
    check("tour: slide count as served", info["total"] == served_total, f"{info['total']} vs {served_total}")
    check("tour: the deck's skin (riso)", info["skin"] == "riso", info["skin"])
    check("tour: no console error on load", not p.cdp.errors, p.errors())

    # Formula, <data src> chart, demo with theme bridge.
    check("tour: a formula typeset by KaTeX", p.wait("document.querySelectorAll('tex .katex').length > 0"))
    i = index_of(p, ":has(scatter[data=hikes])")
    p.js(f"alexplain.go({i})"); p.settle()
    chart = p.js(f"""(() => {{ const s = document.querySelector('slide[data-ax-index="{i}"] scatter'), c = s.querySelector('canvas');
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let k = 3; k < px.length; k += 4) if (px[k]) n++;
      return {{ error: s.dataset.axError || '', painted: n }}; }})()""")
    check("tour: <data src> scatter has its data (painted, canvas not tainted)", not chart["error"] and chart["painted"] > 500, json.dumps(chart))
    p.js(f"alexplain.go({index_of(p, '#demo-import')})"); p.settle()
    p.wait(f"(() => {{ const s = {WIDGET_STATE}; return s && s.parts.split(', ').length >= 7; }})()", 10)
    s = p.js(WIDGET_STATE) or {}
    check("tour: imported demo loads every part from the file (srcdoc)", s.get("srcdoc") and s.get("parts") == WIDGET_ALL, json.dumps(s))
    check("tour: demo starts in the deck theme (bridge, frameElement)", s.get("skin") == "light" and s.get("marked"), json.dumps(s))
    p.key("t", "KeyT", 84, text="t")
    p.wait("alexplain.theme === 'dark' && !alexplain.moving", 5)
    p.wait(f"(({WIDGET_STATE}) || {{}}).changes === 1", 3)
    s = p.js(WIDGET_STATE) or {}
    check("tour: T switches the theme", p.js("alexplain.theme") == "dark")
    check("tour: the theme message reaches the demo (one themechange, skin grey)", s.get("changes") == 1 and s.get("skin") == "grey", json.dumps(s))
    counter = index_of(p, "#demo")
    p.js(f"alexplain.go({counter})"); p.settle()
    p.wait(f"!!document.querySelector('slide#demo iframe').contentDocument?.getElementById('n')", 5)
    p.wait("document.querySelector('slide#demo iframe').contentDocument.documentElement.dataset.theme === 'dark'", 3)
    check("tour: a demo listening to messages gets the theme (counter.html)",
          p.js("document.querySelector('slide#demo iframe').contentDocument.documentElement.dataset.theme") == "dark")

    # Switches that are off.
    p.key("T", "KeyT", 84, shift=True, text="T"); time.sleep(0.8)
    check("tour: Shift+T keeps the skin", p.js("alexplain.skin") == "riso" and p.js("alexplain.skins.join()") == "riso",
          p.js("alexplain.skins.join()"))
    href = p.js("location.href")
    p.key("e", "KeyE", 69, text="e"); time.sleep(0.8)
    check("tour: E does not open the overview", p.js("location.href") == href and not p.js("document.documentElement.classList.contains('ax-edit')"))
    check("tour: no overview corner, E and Shift+T not in the help",
          p.js("!document.querySelector('.ax-edit-corner') && !/Shift\\+T|slide overview/.test(document.querySelector('.ax-help')?.textContent || '')"))
    check("tour: no console error after the keys", not p.cdp.errors, p.errors())
    p.open(url + "?edit")
    check("tour: ?edit does nothing", p.js("!document.documentElement.classList.contains('ax-edit') && !alexplain.edit && alexplain.total") == served_total)
    p.open(url + "?skin=red")
    check("tour: ?skin=red does nothing", p.js("alexplain.skin") == "riso" and not p.cdp.warnings, p.js("alexplain.skin"))

    # Every slide with the arrow key.
    p.open(url + "?speed=100")
    total, stuck = p.js("alexplain.total"), None
    for k in range(1, total):
        p.key("ArrowRight", vk=39)
        if not p.wait(f"alexplain.index === {k}", 5):
            stuck = k
            break
        p.settle()
    check(f"tour: every slide walked with the arrow key ({total})", stuck is None, f"stuck before slide {stuck}: index {p.js('alexplain.index')}")
    time.sleep(0.5)
    check("tour: no console error on the walk", not p.cdp.errors, p.errors())


def player_checks(page, url):
    p = page
    check("player: loads over file://", p.open(url))
    p.key("p", "KeyP", 80, text="p")
    playing = p.wait("(() => { const a = document.querySelector('slide#duck audio, slide#duck player audio'); "
                     "return a && !a.paused && a.currentTime > 0.3; })()", 6)
    check("player: P plays the player (sound from the file)", playing, json.dumps(p.js("alexplain.sounds")))
    tone = index_of(p, "#tone")
    p.js(f"alexplain.go({tone - 1})"); p.settle()
    p.key("ArrowRight", vk=39); p.settle()
    ok = p.wait(f"alexplain.sounds.some(s => s.slide === {tone} && !s.paused)", 6)
    check("player: <slide sound> plays on stepping onto its slide", ok, json.dumps(p.js("alexplain.sounds")))
    check("player: no console error", not p.cdp.errors, p.errors())


# --- Pixels against the served tour -----------------------------------------------------

KINDS = [("title", ":first-child"), ("section (texture)", "[texture]"), ("scatter", ":has(scatter[data])"),
         ("bars", ":has(bars)"), ("pie", ":has(pie)"), ("diagram", ":has(diagram)"), ("formula", ":has(tex)"),
         ("table", ":has(table)"), ("graded picture", ":has(img[grade])"), ("demo", "#demo-import")]

DIFF = """((a, b) => Promise.all([a, b].map(src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/png;base64,' + src; })))
  .then(([x, y]) => { const c = document.createElement('canvas'); c.width = x.width; c.height = x.height; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(x, 0, 0); const p = g.getImageData(0, 0, c.width, c.height).data; g.clearRect(0, 0, c.width, c.height); g.drawImage(y, 0, 0);
    const q = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, big = 0, max = 0;
    for (let k = 0; k < p.length; k += 4) { let m = 0; for (let j = 0; j < 3; j++) { const d = Math.abs(p[k + j] - q[k + j]); sum += d; if (d > m) m = d; } if (m > 24) big++; if (m > max) max = m; }
    return { mean: sum / (p.length / 4 * 3), changed: big / (p.length / 4), max }; }))"""


def shoot(page, url, indices, demo_index):
    page.open(url)
    out = {}
    for i in indices:
        page.js(f"alexplain.go({i})")
        page.settle()
        page.js("document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))")
        time.sleep(1.8 if i == demo_index else 0.7)
        if i == demo_index:
            # The widget lists its parts in the order they finish loading, which
            # differs between runs (async); sorted, the two pictures compare.
            page.js(f"""(() => {{ const u = {WIDGET}.contentDocument.getElementById('status');
              [...u.children].sort((a, b) => a.textContent.localeCompare(b.textContent)).forEach(li => u.append(li));
              return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }})()""")
        out[i] = page.shot()
    return out, list(page.cdp.errors)


def pixel_checks(page, http_url, file_url, keep):
    page.open(http_url)
    picks = []
    for label, sel in KINDS:
        i = index_of(page, sel)
        if i >= 0 and i not in [k for _, k in picks]:
            picks.append((label, i))
    indices = sorted(i for _, i in picks)
    demo = index_of(page, "#demo-import")
    for theme in ("dark", "light"):
        served, e1 = shoot(page, f"{http_url}?theme={theme}&speed=100", indices, demo)
        built, e2 = shoot(page, f"{file_url}?theme={theme}&speed=100", indices, demo)
        check(f"pixels {theme}: no console error, served and built", not e1 and not e2, "; ".join((e1 + e2)[:3]))
        page.cdp.call("Page.navigate", url="about:blank")
        time.sleep(0.2)
        for label, i in picks:
            d = page.js(f"{DIFF}({json.dumps(served[i])}, {json.dumps(built[i])})")
            same = d["mean"] < 0.3 and d["changed"] < 0.002
            print(f"     {theme:5} slide {i + 1:3} {label:18} mean {d['mean']:.3f}, max {d['max']:3}, changed {d['changed'] * 100:.3f} %", flush=True)
            check(f"pixels {theme}: {label} (slide {i + 1}) as served", same, json.dumps(d))
            if keep and not same:
                import base64
                for tag, data in (("served", served[i]), ("built", built[i])):
                    (keep / f"{theme}-{i + 1:03}-{tag}.png").write_bytes(base64.b64decode(data))


# --- Run ---------------------------------------------------------------------------------

def tiny_wav(seconds=20, rate=8000):
    n = seconds * rate
    return b"RIFF" + struct.pack("<I", 36 + n) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate, 1, 8) \
        + b"data" + struct.pack("<I", n) + bytes([128]) * n


def serve_repo():
    class Handler(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript",
                          ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json",
                          ".csv": "text/csv; charset=utf-8", ".html": "text/html; charset=utf-8"}

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(REPO)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f"http://127.0.0.1:{server.server_address[1]}"


def main():
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    args = sys.argv[1:]
    keep = pathlib.Path(args[args.index("--keep") + 1]).resolve() if "--keep" in args else None
    exe = ex.find_browser()
    if "--edge" in args:
        exe = next((os.path.expandvars(b) for b in ex.BROWSERS if "msedge" in b and os.path.exists(os.path.expandvars(b))), exe)
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="alexplain-standalone-"))
    engine_before = {p: p.read_bytes() for p in (REPO / "engine").rglob("*.js")}
    proc = server = None
    try:
        # Build: the tour from the repo, the player fixture from a copy that has long.wav.
        tour_out = tmp / "tour" / "tour.html"
        r = sa.build(TOUR, tour_out, log=lambda m: None)
        print(f"     tour: {r['bytes'] / 1e6:.2f} MB in {r['seconds']} s, {r['comments_stripped']} comments removed", flush=True)
        check("tour: built without warnings", not r["warnings"], "; ".join(r["warnings"]))
        fx = tmp / "src" / "tests" / "fixtures" / "player"
        shutil.copytree(REPO / "engine", tmp / "src" / "engine", ignore=shutil.ignore_patterns("__pycache__", "*.py"))
        fx.mkdir(parents=True)
        shutil.copy2(PLAYER / "index.html", fx / "index.html")
        (fx / "long.wav").write_bytes(tiny_wav())
        player_out = tmp / "player" / "player.html"
        sa.build(fx, player_out, log=lambda m: None)
        try:
            sa.build(fx, tmp / "small" / "x.html", max_mb=0.5, log=lambda m: None)
            limit = ""
        except sa.BuildError as e:
            limit = str(e)
        check("--max-inline-mb: a file over the limit stops the build with the large files named",
              "more than --max-inline-mb 0.5" in limit and "long.wav" in limit and not (tmp / "small").exists(), limit)
        static_checks("tour", tour_out, TOUR)
        static_checks("player", player_out, fx)
        check("the build leaves the engine source alone", all(p.read_bytes() == b for p, b in engine_before.items()))

        server, base = serve_repo()
        profile = tempfile.mkdtemp(prefix="alexplain-cdp-")
        proc, cdp = launch(exe, profile)
        page = Page(cdp)
        print(f"     browser: {pathlib.Path(exe).name}", flush=True)
        http_url = f"{base}/examples/tour/index.html"
        page.open(http_url)
        served_total = page.js("alexplain.total")
        t = time.time()
        page.open(tour_out.as_uri())
        print(f"     tour over file:// ready in {time.time() - t:.2f} s", flush=True)
        tour_checks(page, tour_out.as_uri(), served_total)
        player_checks(page, player_out.as_uri())
        if keep:
            keep.mkdir(parents=True, exist_ok=True)
        pixel_checks(page, http_url, tour_out.as_uri(), keep)
        if keep:
            for f in (tour_out, player_out):
                shutil.copy2(f, keep / f.name)
    finally:
        if proc:
            try:
                cdp.call("Browser.close")
            except Exception:
                pass
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
            shutil.rmtree(profile, ignore_errors=True)
        if server:
            server.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)
    print(f"{count} checks. " + ("All good." if not failed else f"{failed} check(s) failed."))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
