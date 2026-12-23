"""Checks engine/standalone.py (a deck as one HTML file that runs from file://).

    python tests/standalone_selftest.py [--edge] [--keep DIR]

Builds the tour and the player fixture into a temporary folder (never into the
repo) and checks:
  * the tour built twice at the same time: both succeed, and the deck and engine
    folders see no write at any time (audit hook) and stay byte for byte the same;
  * statically: one file and nothing next to it, no HTML comment, no module
    script, every local reference answered from the embedded table, every CSS
    url() a data URL, the engine source unchanged by the build;
  * in headless Chrome (or Edge with --edge) over file://, the file alone in
    an empty folder: every slide walked with the arrow key, no console error,
    the slide count of the served tour, T, Shift+T, E,
    ?edit and ?skin= do nothing, a formula typeset, the imported demo loads
    every part and starts in the deck's theme (theme bridge), a <data src> chart has
    its data, the player of the fixture plays (audio muted);
  * pixels: ten slides of different kinds, in the tour's skin, against the served
    tour (http).
--keep DIR keeps the built files and the screenshots of differing slides.
Standard library only (the DevTools client of engine/export.py), exits
non-zero on failure. A step that cannot go on (a script error in the page,
a condition that does not come true in time) aborts the run with the whole
story: the test line, the expression, the exception text and the page state.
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
import traceback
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
last_check = None


def check(name, ok, extra=""):
    global failed, count, last_check
    count += 1
    last_check = name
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
    ex.guard_profile(profile, proc.pid)
    port_file = pathlib.Path(profile) / "DevToolsActivePort"
    for _ in range(150):
        if port_file.exists() and port_file.read_text().strip():
            try:
                port = port_file.read_text().split()[0]
                targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5))
                cdp = ex.CDP(next(t for t in targets if t["type"] == "page")["webSocketDebuggerUrl"])
                for d in ("Runtime", "Log", "Page", "Inspector"):
                    cdp.call(d + ".enable")
                cdp.call("Emulation.setDeviceMetricsOverride", width=1920, height=1080, deviceScaleFactor=1, mobile=False)
                return proc, cdp
            except (OSError, StopIteration, ValueError, RuntimeError):
                pass
        time.sleep(0.1)
    proc.kill()
    raise SystemExit("Browser does not start (no DevTools connection).")


class Abort(Exception):
    """A step that cannot go on; the message tells the whole story."""


def short(expr, n=400):
    expr = " ".join(expr.split())
    return expr if len(expr) <= n else expr[:n] + f" ... ({len(expr)} chars)"


class Page:
    def __init__(self, cdp):
        self.cdp = cdp
        # Main-frame navigations and renderer crashes, for the abort report:
        # a page that went away under the test explains a missing alexplain.
        self.events = []
        handle = cdp._event

        def event(msg):
            m, p = msg.get("method"), msg.get("params", {})
            if m == "Page.frameNavigated" and not p.get("frame", {}).get("parentId"):
                self.events.append(f"{time.strftime('%H:%M:%S')} navigated to {p['frame'].get('url', '')[:120]}")
            elif m == "Inspector.targetCrashed":
                self.events.append(f"{time.strftime('%H:%M:%S')} RENDERER CRASHED")
            elif m == "Inspector.detached":
                self.events.append(f"{time.strftime('%H:%M:%S')} DevTools detached: {p.get('reason')}")
            handle(msg)
        cdp._event = event

    def js(self, expr):
        """The value of expr (promises awaited); a script error raises Abort
        with the expression and the full exception (text and stack)."""
        r = self.cdp.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            exc = d.get("exception", {})
            desc = str(exc.get("description") or exc.get("value") or "")
            raise Abort(f"script error in the page\n  expression: {short(expr)}\n  text: {d.get('text')}"
                        f" (line {d.get('lineNumber', 0) + 1}, column {d.get('columnNumber', 0) + 1})\n"
                        f"  exception: " + desc.replace("\n", "\n    "))
        return r["result"].get("value")

    def poll(self, expr, timeout):
        """(True, value) once expr is truthy, else (False, last value or error)."""
        end, last = time.time() + timeout, None
        while True:
            try:
                last = self.js(expr)
                if last:
                    return True, last
            except Abort as e:
                last = str(e)
            if time.time() >= end:
                return False, last
            time.sleep(0.05)   # poll interval, not a wait for the page

    def wait(self, expr, timeout=10.0):
        return self.poll(expr, timeout)[0]

    def need(self, expr, timeout, what):
        """Waits until expr is truthy; Abort after timeout seconds."""
        ok, last = self.poll(expr, timeout)
        if not ok:
            raise Abort(f"{what}: not within {timeout} s\n  condition: {short(expr)}\n  last result: {short(str(last), 800)}")
        return last

    def navigate(self, url):
        """Page.navigate, then wait until the new document is there (the old
        one carries a mark that a new document does not have)."""
        self.cdp.errors.clear()
        self.cdp.warnings.clear()
        try:
            self.js("window.__axOldDocument = true")
        except Abort:
            pass
        r = self.cdp.call("Page.navigate", url=url)
        if r.get("errorText"):
            raise Abort(f"navigation to {url} failed: {r['errorText']}")
        self.need("!window.__axOldDocument", 30, f"new document for {url}")

    def open(self, url):
        """Navigates to a deck and waits until alexplain.ready; Abort if not."""
        self.navigate(url)
        self.need("document.readyState === 'complete' && !!window.alexplain", 30, f"deck {url} (window.alexplain)")
        ready = self.js("Promise.race([window.alexplain.ready.then(() => true), new Promise(r => setTimeout(() => r(false), 30000))])")
        if not ready:
            raise Abort(f"deck {url}: alexplain.ready not resolved within 30 s")
        return True

    def settle(self, index=None):
        """After go(i) or a key: until slide index is current (if given) and
        nothing moves. go() and the key handler start a move synchronously."""
        cond = "!window.alexplain.moving" if index is None else f"window.alexplain.index === {index} && !window.alexplain.moving"
        self.need(cond, 10, "deck to settle")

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

    def state(self):
        """The page as far as it can be read, for the abort report."""
        try:
            st = self.cdp.call("Runtime.evaluate", returnByValue=True, expression=(
                "({ href: location.href, readyState: document.readyState, alexplain: typeof window.alexplain,"
                " index: window.alexplain ? window.alexplain.index : null, moving: window.alexplain ? window.alexplain.moving : null })"))
            st = st.get("result", {}).get("value")
        except Exception as e:
            st = f"cannot be read ({e})"
        lines = [f"  page: {st}"]
        lines += [f"  console error: {e[:300]}" for e in self.cdp.errors[-6:]]
        lines += [f"  event: {e}" for e in self.events[-6:]]
        return "\n".join(lines)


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
    check("tour: loads over file://", p.open(url))
    info = p.js("({ total: alexplain.total, skin: alexplain.skin, theme: alexplain.theme })")
    check("tour: slide count as served", info["total"] == served_total, f"{info['total']} vs {served_total}")
    check("tour: the deck's skin (riso-dark), dark", info["skin"] == "riso-dark" and info["theme"] == "dark", json.dumps(info))
    check("tour: no console error on load", not p.cdp.errors, p.errors())

    # Formula, <data src> chart, demo with theme bridge.
    check("tour: a formula typeset by KaTeX", p.wait("document.querySelectorAll('tex .katex').length > 0"))
    i = index_of(p, ":has(scatter[data=hikes])")
    p.js(f"alexplain.go({i})"); p.settle(i)
    chart = p.js(f"""(() => {{ const s = document.querySelector('slide[data-ax-index="{i}"] scatter'), c = s.querySelector('canvas');
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let k = 3; k < px.length; k += 4) if (px[k]) n++;
      return {{ error: s.dataset.axError || '', painted: n }}; }})()""")
    check("tour: <data src> scatter has its data (painted, canvas not tainted)", not chart["error"] and chart["painted"] > 500, json.dumps(chart))
    demo = index_of(p, '#demo-import')
    p.js(f"alexplain.go({demo})"); p.settle(demo)
    p.wait(f"(() => {{ const s = {WIDGET_STATE}; return s && s.parts.split(', ').length >= 7; }})()", 10)
    s = p.js(WIDGET_STATE) or {}
    check("tour: imported demo loads every part from the file (srcdoc)", s.get("srcdoc") and s.get("parts") == WIDGET_ALL, json.dumps(s))
    check("tour: demo starts in the deck theme (bridge, frameElement; dark is the site's grey), no themechange needed",
          s.get("skin") == "grey" and s.get("marked") and s.get("changes") == 0, json.dumps(s))
    p.key("t", "KeyT", 84, text="t"); time.sleep(0.8)
    check("tour: T does nothing (no theme switch)", p.js("alexplain.theme") == "dark" and p.js("alexplain.skin") == "riso-dark")
    counter = index_of(p, "#demo")
    p.js(f"alexplain.go({counter})"); p.settle(counter)
    p.wait(f"!!document.querySelector('slide#demo iframe').contentDocument?.getElementById('n')", 5)
    p.wait("document.querySelector('slide#demo iframe').contentDocument.documentElement.dataset.theme === 'dark'", 3)
    check("tour: a demo listening to messages gets the theme (counter.html)",
          p.js("document.querySelector('slide#demo iframe').contentDocument.documentElement.dataset.theme") == "dark")

    # Switches that are off. Proof of absence needs a fixed wait: the time a
    # wrong reaction (skin sweep, navigation to ?edit) would take to show.
    p.key("T", "KeyT", 84, shift=True, text="T"); time.sleep(0.8)
    check("tour: Shift+T keeps the skin", p.js("alexplain.skin") == "riso-dark" and p.js("alexplain.skins.join()") == "riso-dark",
          p.js("alexplain.skins.join()"))
    href = p.js("location.href")
    p.key("e", "KeyE", 69, text="e"); time.sleep(0.8)
    check("tour: E does not open the overview", p.js("location.href") == href and not p.js("document.documentElement.classList.contains('ax-edit')"))
    check("tour: corner menu there, E and Shift+T neither in it nor in the help",
          p.js("!!document.querySelector('.ax-menu') && !/Shift\\+T|slide overview/i.test((document.querySelector('.ax-help')?.textContent || '')"
               " + (document.querySelector('.ax-menu')?.textContent || ''))"))
    check("tour: no console error after the keys", not p.cdp.errors, p.errors())
    p.open(url + "?edit")
    check("tour: ?edit does nothing", p.js("!document.documentElement.classList.contains('ax-edit') && !alexplain.edit && alexplain.total") == served_total)
    p.open(url + "?skin=fjord")
    check("tour: ?skin=fjord does nothing", p.js("alexplain.skin") == "riso-dark" and not p.cdp.warnings, p.js("alexplain.skin"))

    # Every slide with the arrow key.
    p.open(url + "?speed=100")
    total, stuck = p.js("alexplain.total"), None
    for k in range(1, total):
        p.key("ArrowRight", vk=39)
        if not p.wait(f"alexplain.index === {k}", 5):
            stuck = k
            break
        p.settle(k)
    check(f"tour: every slide walked with the arrow key ({total})", stuck is None, f"stuck before slide {stuck}: index {p.js('alexplain.index')}")
    time.sleep(0.5)   # grace for late (async) errors of the last slides: absence again
    check("tour: no console error on the walk", not p.cdp.errors, p.errors())


def player_checks(page, url):
    p = page
    check("player: loads over file://", p.open(url))
    p.key("p", "KeyP", 80, text="p")
    playing = p.wait("(() => { const a = document.querySelector('slide#duck audio, slide#duck player audio'); "
                     "return a && !a.paused && a.currentTime > 0.3; })()", 6)
    check("player: P plays the player (sound from the file)", playing, json.dumps(p.js("alexplain.sounds")))
    tone = index_of(p, "#tone")
    p.js(f"alexplain.go({tone - 1})"); p.settle(tone - 1)
    p.key("ArrowRight", vk=39); p.settle(tone)
    ok = p.wait(f"alexplain.sounds.some(s => s.slide === {tone} && !s.paused)", 6)
    check("player: <slide sound> plays on stepping onto its slide", ok, json.dumps(p.js("alexplain.sounds")))
    check("player: no console error", not p.cdp.errors, p.errors())


# --- Pixels against the served tour -----------------------------------------------------

KINDS = [("title", ":first-child"), ("section (texture)", "[type=chapter]"), ("scatter", ":has(scatter[data])"),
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
        page.settle(i)
        page.js("document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))")
        if i == demo_index:
            # Served and built alike (window.__axDemo exists only in the built one).
            page.need(f"[...({WIDGET}?.contentDocument?.querySelectorAll('#status li') || [])].length >= 7", 15,
                      "imported demo to list every part")
        # Arrival effects and picture decoding have no done signal in the
        # engine; served and built get the same settle time.
        time.sleep(0.7)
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
    for theme in ("dark",):   # the tour's skin, riso-dark; the built file cannot switch it
        served, e1 = shoot(page, f"{http_url}?speed=100", indices, demo)
        built, e2 = shoot(page, f"{file_url}?speed=100", indices, demo)
        check(f"pixels {theme}: no console error, served and built", not e1 and not e2, "; ".join((e1 + e2)[:3]))
        page.navigate("about:blank")
        for label, i in picks:
            d = page.js(f"{DIFF}({json.dumps(served[i])}, {json.dumps(built[i])})")
            same = d["mean"] < 0.3 and d["changed"] < 0.002
            print(f"     {theme:5} slide {i + 1:3} {label:18} mean {d['mean']:.3f}, max {d['max']:3}, changed {d['changed'] * 100:.3f} %", flush=True)
            check(f"pixels {theme}: {label} (slide {i + 1}) as served", same, json.dumps(d))
            if keep and not same:
                import base64
                for tag, data in (("served", served[i]), ("built", built[i])):
                    (keep / f"{theme}-{i + 1:03}-{tag}.png").write_bytes(base64.b64decode(data))


# --- The source stays untouched -------------------------------------------------

WRITES = {"active": False, "seen": []}


def _audit(event, args):
    """Notes every write the build process makes while WRITES is active: opens
    for writing, new folders, removals and renames (Python's audit events)."""
    if not WRITES["active"] or event not in ("open", "os.mkdir", "os.remove", "os.rename", "os.replace", "os.rmdir"):
        return
    if event == "open":
        path, mode, flags = (tuple(args) + (None, None))[:3]
        if not isinstance(path, (str, bytes, os.PathLike)):
            return
        writing = (isinstance(mode, str) and any(c in mode for c in "wax+")) or \
                  (mode is None and isinstance(flags, int) and flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT))
        if not writing:
            return
    WRITES["seen"].append((event, os.fsdecode(args[0]) if isinstance(args[0], (str, bytes, os.PathLike)) else str(args[0])))


sys.addaudithook(_audit)


def source_untouched_builds(out_a, out_b):
    """Builds the tour twice at the same time; checks that neither fails, that
    the source tree (deck and engine) is byte for byte the same afterwards, and
    that no write went into it at any time (not even a file written and removed
    again, as the inline demo modules once were). Returns the first report."""
    roots = [TOUR.resolve(), (REPO / "engine").resolve()]

    def tree():
        return {p: p.read_bytes() for r in roots for p in r.rglob("*") if p.is_file() and "__pycache__" not in p.parts}

    before = tree()
    results, errors = {}, []

    def run(out):
        try:
            results[out] = sa.build(TOUR, out, log=lambda m: None)
        except Exception as e:
            errors.append(f"{type(e).__name__}: {e}")

    WRITES["seen"].clear()
    WRITES["active"] = True
    try:
        threads = [threading.Thread(target=run, args=(o,)) for o in (out_a, out_b)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=300)
    finally:
        WRITES["active"] = False
    check("two builds of the tour at the same time both succeed", not errors and len(results) == 2, "; ".join(errors))
    inside = sorted({p for _, p in WRITES["seen"]
                     if any(pathlib.Path(os.path.abspath(p)).is_relative_to(r) for r in roots)})
    check("the build writes nothing into the deck or engine folder, not even for a moment", not inside, "; ".join(inside[:5]))
    after = tree()
    check("the deck and engine folders are byte for byte the same after the builds",
          after == before, "; ".join(str(p) for p in sorted(set(after) ^ set(before) | {p for p in before if after.get(p) != before[p]})[:5]))
    if errors:
        raise Abort("the tour does not build: " + "; ".join(errors))
    return results[out_a]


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

    # Match the exporter's queue size for simultaneous module requests.
    server = ex.QuietServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(REPO)))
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
    global failed
    proc = server = page = None
    try:
        # Build: the tour from the repo, the player fixture from a copy that has long.wav.
        tour_out = tmp / "tour" / "tour.html"
        r = source_untouched_builds(tour_out, tmp / "tour-twin" / "tour.html")
        print(f"     tour: {r['bytes'] / 1e6:.2f} MB in {r['seconds']} s, {r['comments_stripped']} comments removed", flush=True)
        check("tour: built without warnings", not r["warnings"], "; ".join(r["warnings"]))
        shutil.rmtree(tmp / "tour-twin", ignore_errors=True)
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
        ex.sweep_profiles()
        profile = ex.new_profile("standalone")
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
    except Exception as e:
        # Anything that stops the run: one report with all there is to know,
        # then the same orderly end (browser closed, temp folder gone).
        failed += 1
        here = pathlib.Path(__file__).name
        frames = [f for f in traceback.extract_tb(e.__traceback__) if pathlib.Path(f.filename).name == here]
        where = "\n  at ".join(f"line {f.lineno} in {f.name}: {f.line}" for f in frames) or "?"
        print(f"FAIL aborted after check {count} ({last_check or 'none yet'})\n  at {where}", flush=True)
        print(f"  {type(e).__name__}: " + str(e).replace("\n", "\n  "), flush=True)
        if not isinstance(e, Abort):
            traceback.print_exc(file=sys.stdout)
        if page:
            print(page.state(), flush=True)
        if keep:
            keep.mkdir(parents=True, exist_ok=True)
            for f in (tmp / "tour" / "tour.html", tmp / "player" / "player.html"):
                if f.exists():
                    shutil.copy2(f, keep / f.name)
            if page:
                try:
                    import base64
                    (keep / "abort.png").write_bytes(base64.b64decode(page.shot()))
                except Exception:
                    pass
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
