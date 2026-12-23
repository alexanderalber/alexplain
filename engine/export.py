"""Exports an alexplain deck as PDF and as PPTX (one image per slide).

    python export.py [DECK_FOLDER] [--pdf] [--pptx] [--skin paper-light] [--scale 2] [--page NAME.html]

Without arguments (Run button) it exports the deck that holds this engine copy,
in both formats, to export/ inside the deck folder. In the framework repo that
is examples/tour. --page exports another page of the folder, for example the
PowerPoint import fixture: python engine/export.py tests/fixtures/pptx --pptx --page pptx-source.html

Needs Chrome or Edge, otherwise only the standard library. The browser runs
invisibly (headless) and shows the page with ?print: the same print view that
Ctrl+P uses in the browser. The server comes from the deck's serve.py, so a
ROOT changed there applies here as well.

PDF: text and diagrams stay vectors, scatter plots too.
PPTX: every slide is an image, not editable (on purpose, see REFERENCE.md).
"""
import argparse
import base64
import functools
import http.server
import importlib.util
import json
import os
import pathlib
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import zipfile
from xml.sax.saxutils import escape

ENGINE = pathlib.Path(__file__).resolve().parent
BROWSERS = [
    r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
    r"%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
    r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "google-chrome", "chromium", "chromium-browser", "microsoft-edge",
]
W, H = 1920, 1080


def default_deck():
    deck = ENGINE.parent
    if (deck / "index.html").exists():
        return deck
    return ENGINE.parent / "examples" / "tour"   # framework repo


def find_browser():
    for b in BROWSERS:
        p = os.path.expandvars(b)
        if os.path.isabs(p) and os.path.exists(p):
            return p
        if not os.path.isabs(p) and shutil.which(p):
            return shutil.which(p)
    raise SystemExit("No Chrome or Edge found. Export needs one of the two.")


# --- Server -------------------------------------------------------------------

class QuietServer(http.server.ThreadingHTTPServer):
    request_queue_size = 128   # a burst of module requests (see template/serve.py)

    def handle_error(self, request, client_address):
        # The browser closes its keep-alive connections when it ends, and drops a
        # transfer when a page is left: nothing went wrong, the export is complete.
        if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


def start_server(deck, page="index.html"):
    """Server as in the deck's serve.py (ROOT, MIME types), on a free port."""
    root, handler = deck, http.server.SimpleHTTPRequestHandler
    serve = deck / "serve.py"
    if serve.exists():
        spec = importlib.util.spec_from_file_location("alexplain_deck_serve", serve)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        root, handler = pathlib.Path(mod.ROOT), mod.Handler

    class Quiet(handler):
        def log_message(self, *args):
            pass

    server = QuietServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(root)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    rel = (deck / page).resolve().relative_to(root.resolve()).as_posix()
    return server, f"http://127.0.0.1:{server.server_address[1]}/{rel}"


# --- DevTools protocol over a minimal WebSocket client ------------------------

class CDP:
    def __init__(self, ws_url):
        u = urllib.parse.urlparse(ws_url)
        self.sock = socket.create_connection((u.hostname, u.port), timeout=120)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((f"GET {u.path} HTTP/1.1\r\nHost: {u.hostname}:{u.port}\r\n"
                           "Upgrade: websocket\r\nConnection: Upgrade\r\n"
                           f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        data = b""
        while b"\r\n\r\n" not in data:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("DevTools connection refused")
            data += chunk
        head, self.buf = data.split(b"\r\n\r\n", 1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise RuntimeError("DevTools connection refused: " + head.split(b"\r\n")[0].decode())
        self.seq = 0
        self.errors = []
        self.warnings = []

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(max(65536, n - len(self.buf)))
            if not chunk:
                raise RuntimeError("DevTools connection ended")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _send(self, payload, opcode=1):
        head = bytes([0x80 | opcode])
        n = len(payload)
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", n)
        mask = os.urandom(4)
        masked = (int.from_bytes(payload, "big") ^ int.from_bytes((mask * (n // 4 + 1))[:n], "big")).to_bytes(n, "big") if n else b""
        self.sock.sendall(head + mask + masked)

    def _message(self):
        parts = []
        while True:
            b0, b1 = self._read(2)
            n = b1 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            payload = self._read(n)
            opcode = b0 & 0x0F
            if opcode == 9:
                self._send(payload, 10)
                continue
            if opcode == 8:
                raise RuntimeError("DevTools connection closed")
            if opcode in (0, 1, 2):
                parts.append(payload)
                if b0 & 0x80:
                    return json.loads(b"".join(parts))

    def call(self, method, **params):
        self.seq += 1
        self._send(json.dumps({"id": self.seq, "method": method, "params": params}).encode())
        while True:
            msg = self._message()
            if msg.get("id") == self.seq:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error'].get('message')}")
                return msg.get("result", {})
            self._event(msg)

    def _event(self, msg):
        m, p = msg.get("method"), msg.get("params", {})
        if m == "Runtime.exceptionThrown":
            d = p["exceptionDetails"]
            self.errors.append(d.get("exception", {}).get("description") or d.get("text"))
        elif m == "Runtime.consoleAPICalled" and p.get("type") == "error":
            self.errors.append(" ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", [])))
        elif m == "Runtime.consoleAPICalled" and p.get("type") == "warning":
            # Only the engine's own warnings; their first argument is the whole message.
            first = str((p.get("args") or [{}])[0].get("value", ""))
            if first.startswith("alexplain:"):
                self.warnings.append(first)
        elif m == "Log.entryAdded" and p["entry"].get("level") == "error":
            self.errors.append(p["entry"].get("text", "") + " " + p["entry"].get("url", ""))

    def js(self, expr):
        r = self.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in r:
            d = r["exceptionDetails"]
            raise RuntimeError(d.get("exception", {}).get("description") or d.get("text"))
        return r["result"].get("value")


# --- Browser profiles -------------------------------------------------------------
# Each run gets a Chrome profile alexplain-cdp-* in the temp folder (the same
# rules as tests/cdp_profile.mjs). guard_profile starts a small detached
# watchdog on a pipe from this process: when the process ends in any way (also
# killed hard, where no handler runs), the pipe closes and the watchdog ends
# the browser (by a handle taken at the start) and every other process of that
# profile, and deletes the folder. A go-between that exits at once starts it,
# so it is no descendant of this process: `timeout` from Git Bash kills the
# whole tree, a direct child included. sweep_profiles removes leftovers of
# earlier runs: folders with exactly this prefix, untouched for more than a
# day, not named on the command line of a running browser process.

PROFILE_PREFIX = "alexplain-cdp-"
_GUARDS = []   # the watchdogs' pipes stay open as long as this process lives

_WATCHDOG = r'''
import os, shutil, subprocess, sys, time
profile, pid = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 0
handle = None
if pid and os.name == "nt":
    # A handle to the browser itself, taken while it surely is ours: it still
    # names that process when this one acts, however late.
    import ctypes
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.OpenProcess.restype = ctypes.c_void_p
    handle = k32.OpenProcess(0x0001 | 0x00100000 | 0x1000, False, pid) or None
try:
    sys.stdin.buffer.read()
except Exception:
    pass
if os.path.exists(profile):
    time.sleep(0.5)   # a normal end may still be deleting it
if os.path.exists(profile):
    name = os.path.basename(profile.rstrip("\\/"))
    try:
        if handle:
            k32.TerminateProcess(ctypes.c_void_p(handle), 1)
            k32.WaitForSingleObject(ctypes.c_void_p(handle), 5000)
        elif pid and os.name != "nt":
            os.kill(pid, 9)
    except Exception:
        pass
    try:
        if os.name == "nt":
            subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                            "Get-CimInstance Win32_Process -Filter \"name='chrome.exe' or name='msedge.exe'\" | "
                            "Where-Object { $_.CommandLine -match '" + name + "(?![\\w-])' } | "
                            "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=30, creationflags=0x08000000)
        else:
            subprocess.run(["pkill", "-KILL", "-f", "user-data-dir=" + profile], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass
    for _ in range(20):
        shutil.rmtree(profile, ignore_errors=True)
        if not os.path.exists(profile):
            break
        time.sleep(0.5)
'''


def new_profile(tag=""):
    """A fresh, empty profile folder alexplain-cdp-[tag-]<random> in the temp folder."""
    return tempfile.mkdtemp(prefix=PROFILE_PREFIX + (tag + "-" if tag else ""))


# The go-between: starts the watchdog on its own stdin (the pipe) and exits.
_BETWEEN = r'''
import os, subprocess, sys
kw = {"creationflags": 0x00000008 | 0x00000200 | 0x08000000} if os.name == "nt" else {"start_new_session": True}
subprocess.Popen([sys.executable, "-c", *sys.argv[1:]], stdin=sys.stdin,
                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True, **kw)
'''


def guard_profile(profile, pid=None):
    """Starts the watchdog for profile (see above); pid: the browser's process."""
    kw = {"creationflags": 0x00000008 | 0x00000200 | 0x08000000} if os.name == "nt" else {"start_new_session": True}
    try:
        dog = subprocess.Popen([sys.executable, "-c", _BETWEEN, _WATCHDOG, str(profile), str(pid or 0)], stdin=subprocess.PIPE,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True, **kw)
        _GUARDS.append(dog)
    except OSError:
        pass


def _browser_command_lines():
    try:
        if os.name == "nt":
            out = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command",
                                  "Get-CimInstance Win32_Process -Filter \"name='chrome.exe' or name='msedge.exe'\" | "
                                  "ForEach-Object { $_.CommandLine }"],
                                 capture_output=True, text=True, timeout=30, creationflags=0x08000000).stdout
        else:
            out = subprocess.run(["ps", "-eo", "args"], capture_output=True, text=True, timeout=30).stdout
        return out.lower()
    except (OSError, subprocess.SubprocessError):
        return None   # unknown: every folder counts as in use


def sweep_profiles(dry=False):
    """Removes leftovers of earlier runs (see above); returns their names
    (dry: only lists them)."""
    import re
    root, now = pathlib.Path(tempfile.gettempdir()), time.time()
    try:
        old = [p for p in root.iterdir() if p.name.startswith(PROFILE_PREFIX) and p.is_dir()
               and now - p.stat().st_mtime > 86400]
    except OSError:
        return []
    if not old:
        return []
    used = _browser_command_lines()
    if used is None:
        return []
    gone = []
    for p in old:
        if not re.fullmatch(r"[\w-]+", p.name) or re.search(re.escape(p.name.lower()) + r"(?![\w-])", used):
            continue
        if not dry:
            shutil.rmtree(p, ignore_errors=True)
            if p.exists():
                continue
        gone.append(p.name)
    return gone


def open_browser(exe, profile):
    proc = subprocess.Popen([exe, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={profile}",
                             f"--window-size={W},{H}", "--hide-scrollbars", "--no-first-run",
                             "--no-default-browser-check", "--disable-extensions", "--mute-audio", "about:blank"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    guard_profile(profile, proc.pid)
    port_file = pathlib.Path(profile) / "DevToolsActivePort"
    for _ in range(150):
        if port_file.exists() and port_file.read_text().strip():
            port = port_file.read_text().split()[0]
            try:
                targets = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5))
                page = next(t for t in targets if t["type"] == "page")
                return proc, CDP(page["webSocketDebuggerUrl"])
            except (OSError, StopIteration, ValueError):
                pass
        time.sleep(0.1)
    proc.kill()
    raise SystemExit("Browser does not start (no DevTools connection).")


# --- PPTX: one image per slide --------------------------------------------------

NS = ('xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"')
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
CT = "application/vnd.openxmlformats-officedocument"
EMU_W, EMU_H = 12192000, 6858000   # 16:9, 13.333 x 7.5 inches
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
EMPTY_TREE = ('<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
              '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/>'
              '<a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>{}</p:spTree>')


def rels(items):
    return (XML + f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + "".join(f'<Relationship Id="{i}" Type="{t}" Target="{target}"/>' for i, t, target in items)
            + "</Relationships>")


def theme_xml():
    colors = [("dk1", "000000"), ("lt1", "FFFFFF"), ("dk2", "1B1E23"), ("lt2", "C9CFD2"),
              ("accent1", "6FE3D2"), ("accent2", "0F8F80"), ("accent3", "AAB1B6"), ("accent4", "7B8187"),
              ("accent5", "55595F"), ("accent6", "22262B"), ("hlink", "0F8F80"), ("folHlink", "5D646B")]
    clr = "".join(f'<a:{n}><a:srgbClr val="{v}"/></a:{n}>' for n, v in colors)
    font = '<a:latin typeface="Inter"/><a:ea typeface=""/><a:cs typeface=""/>'
    fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
    line = '<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'
    effect = '<a:effectStyle><a:effectLst/></a:effectStyle>'
    return (XML + '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="alexplain">'
            f'<a:themeElements><a:clrScheme name="alexplain">{clr}</a:clrScheme>'
            f'<a:fontScheme name="alexplain"><a:majorFont>{font}</a:majorFont><a:minorFont>{font}</a:minorFont></a:fontScheme>'
            f'<a:fmtScheme name="alexplain"><a:fillStyleLst>{fill * 3}</a:fillStyleLst><a:lnStyleLst>{line * 3}</a:lnStyleLst>'
            f'<a:effectStyleLst>{effect * 3}</a:effectStyleLst><a:bgFillStyleLst>{fill * 3}</a:bgFillStyleLst></a:fmtScheme>'
            '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>')


def write_pptx(path, pngs, title):
    n = len(pngs)
    z = zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED)
    ct = [f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="{CT}.presentationml.slide+xml"/>' for i in range(1, n + 1)]
    z.writestr("[Content_Types].xml", XML +
               '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
               '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'
               f'<Override PartName="/ppt/presentation.xml" ContentType="{CT}.presentationml.presentation.main+xml"/>'
               f'<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="{CT}.presentationml.slideMaster+xml"/>'
               f'<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="{CT}.presentationml.slideLayout+xml"/>'
               f'<Override PartName="/ppt/theme/theme1.xml" ContentType="{CT}.theme+xml"/>'
               '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
               f'<Override PartName="/docProps/app.xml" ContentType="{CT}.extended-properties+xml"/>'
               + "".join(ct) + "</Types>")
    z.writestr("_rels/.rels", rels([
        ("rId1", f"{REL}/officeDocument", "ppt/presentation.xml"),
        ("rId2", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"),
        ("rId3", f"{REL}/extended-properties", "docProps/app.xml")]))
    z.writestr("docProps/core.xml", XML +
               '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
               'xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>' + escape(title) + '</dc:title>'
               '<dc:creator>alexplain</dc:creator></cp:coreProperties>')
    z.writestr("docProps/app.xml", XML +
               '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
               f'<Application>alexplain</Application><Slides>{n}</Slides></Properties>')
    ids = "".join(f'<p:sldId id="{255 + i}" r:id="rId{i + 2}"/>' for i in range(1, n + 1))
    z.writestr("ppt/presentation.xml", XML + f'<p:presentation {NS}>'
               '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
               f'<p:sldIdLst>{ids}</p:sldIdLst><p:sldSz cx="{EMU_W}" cy="{EMU_H}"/>'
               '<p:notesSz cx="6858000" cy="9144000"/></p:presentation>')
    z.writestr("ppt/_rels/presentation.xml.rels", rels(
        [("rId1", f"{REL}/slideMaster", "slideMasters/slideMaster1.xml"), ("rId2", f"{REL}/theme", "theme/theme1.xml")]
        + [(f"rId{i + 2}", f"{REL}/slide", f"slides/slide{i}.xml") for i in range(1, n + 1)]))
    z.writestr("ppt/theme/theme1.xml", theme_xml())
    clr_map = ('bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" '
               'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"')
    z.writestr("ppt/slideMasters/slideMaster1.xml", XML + f'<p:sldMaster {NS}><p:cSld>{EMPTY_TREE.format("")}</p:cSld>'
               f'<p:clrMap {clr_map}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>'
               '</p:sldMaster>')
    z.writestr("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels(
        [("rId1", f"{REL}/slideLayout", "../slideLayouts/slideLayout1.xml"), ("rId2", f"{REL}/theme", "../theme/theme1.xml")]))
    z.writestr("ppt/slideLayouts/slideLayout1.xml", XML + f'<p:sldLayout {NS} type="blank" preserve="1">'
               f'<p:cSld name="Blank">{EMPTY_TREE.format("")}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>')
    z.writestr("ppt/slideLayouts/_rels/slideLayout1.xml.rels", rels(
        [("rId1", f"{REL}/slideMaster", "../slideMasters/slideMaster1.xml")]))
    for i, png in enumerate(pngs, 1):
        pic = (f'<p:pic><p:nvPicPr><p:cNvPr id="2" name="Slide {i}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/>'
               '</p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch>'
               f'</p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{EMU_W}" cy="{EMU_H}"/></a:xfrm>'
               '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>')
        z.writestr(f"ppt/slides/slide{i}.xml", XML + f'<p:sld {NS}><p:cSld>{EMPTY_TREE.format(pic)}</p:cSld>'
                   '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>')
        z.writestr(f"ppt/slides/_rels/slide{i}.xml.rels", rels(
            [("rId1", f"{REL}/slideLayout", "../slideLayouts/slideLayout1.xml"),
             ("rId2", f"{REL}/image", f"../media/image{i}.png")]))
        z.write(png, f"ppt/media/image{i}.png", compress_type=zipfile.ZIP_STORED)
    z.close()


# --- Flow ---------------------------------------------------------------------------

def write_overviews(cdp, url, deck, page, pngs):
    """Reduce the actual PPTX frames in the same browser, one decoded image at a time."""
    sheets = []
    prefix = "" if page == "index.html" else pathlib.Path(page).stem + "-"
    # Resolve relative to the deck folder even for --page subfolder/foo.html.
    base = urllib.parse.urljoin(url, "../" * (len(pathlib.Path(page).parts) - 1) + "./")
    for start in range(0, len(pngs), 60):
        batch = pngs[start:start + 60]
        urls = [base + urllib.parse.quote(p.relative_to(deck).as_posix()) for p in batch]
        data = cdp.js("""(async (urls, start) => {
            const cols = Math.min(4, Math.ceil(Math.sqrt(urls.length)));
            const canvas = document.createElement('canvas');
            canvas.width = cols * 336 + 16;
            canvas.height = Math.ceil(urls.length / cols) * 216 + 16;
            const ctx = canvas.getContext('2d');
            const style = getComputedStyle(document.documentElement);
            ctx.fillStyle = style.getPropertyValue('--ax-bg');
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = style.getPropertyValue('--ax-fg');
            ctx.strokeStyle = style.getPropertyValue('--ax-muted');
            ctx.font = '14px sans-serif';
            ctx.imageSmoothingQuality = 'high';
            for (const [i, url] of urls.entries()) {
                const img = new Image();
                img.src = url;
                await img.decode();
                const x = 16 + i % cols * 336, y = 16 + Math.floor(i / cols) * 216;
                ctx.fillText(start + i + 1, x, y + 13);
                ctx.strokeRect(x - .5, y + 19.5, 321, 181);
                ctx.drawImage(img, x, y + 20, 320, 180);
            }
            return canvas.toDataURL().split(',')[1];
        })(""" + json.dumps(urls) + f", {start})")
        suffix = f"-{len(sheets) + 1}" if start else ""
        target = deck / "export" / f"{prefix}overview{suffix}.png"
        target.write_bytes(base64.b64decode(data))
        sheets.append(str(target))
        print(f"  Overview: {target}")
    return sheets


def shipped_skins():
    """The skin names of this engine copy: the shipped ones as
    engine/core/skins.js lists them (slate, the dark-only ones, NAME-dark and
    NAME-light for the rest) and, for every skin of the extras,
    engine/extras/skins/NAME.css (git-ignored, see REFERENCE.md), NAME,
    NAME-dark and NAME-light."""
    here = pathlib.Path(__file__).resolve().parent
    src = (here / "core" / "skins.js").read_text(encoding="utf-8")
    def listed(var):
        m = re.search(r"const " + var + r" = \[([^\]]*)\]", src)
        return re.findall(r"'([a-z0-9-]+)'", m.group(1)) if m else []
    names = ["slate"] + listed("DARK_ONLY") + [n + s for n in listed("BOTH") for s in ("-dark", "-light")]
    for p in sorted((here / "extras" / "skins").glob("*.css")):
        names += [p.stem, p.stem + "-dark", p.stem + "-light"]
    return names


def open_deck(cdp, url):
    cdp.js("window.__axPreviousPage = true")
    cdp.call("Page.navigate", url=url)
    for _ in range(300):
        if cdp.js("!window.__axPreviousPage && document.readyState === 'complete' && !!window.alexplain"):
            break
        time.sleep(0.1)
    else:
        raise SystemExit(f"Deck does not load: {url}")
    cdp.js("window.alexplain.ready")


def transition_frames(cdp, url, folder, total):
    """Step the live engine's clock, including morph pairs with a longer duration."""
    open_deck(cdp, url)
    folder.mkdir(exist_ok=True)
    for old in folder.iterdir():
        if re.fullmatch(r"\d{3,}-\d{3,}\.png", old.name) and old.is_file():
            old.unlink()
    cdp.js("""(() => {
        const clock = window.__axReview = { now: performance.now(), duration: 0 };
        performance.now = () => clock.now;
        document.addEventListener('alexplain:slide', e => {
            clock.duration = e.detail.duration;
            clock.cut = e.detail.kind === 'cut';
        });
        clock.midpoint = async () => {
            // A skin can delay a cut with a real timer for its outgoing effect.
            if (clock.cut && clock.duration) await new Promise(r => setTimeout(r, clock.duration));
            return clock.step(clock.duration / 2);
        };
        clock.step = ms => {
            clock.now += ms;
            return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
        };
    })()""")
    frames = []
    for i in range(1, total):
        cdp.js(f"alexplain.go({i}); __axReview.midpoint()")
        target = folder / f"{i:03d}-{i + 1:03d}.png"
        target.write_bytes(base64.b64decode(cdp.call("Page.captureScreenshot", format="png")["data"]))
        frames.append(str(target))
        cdp.js("__axReview.step(__axReview.duration / 2 + 1000)")
    print(f"  Transitions: {len(frames)} images in {folder}")
    return frames


def locate_error(error, warnings):
    """Match Chromium's path diagnostics to source checks, only for a unique slide."""
    if "<path> attribute d:" in error:
        slides = {n for warning in warnings
                  for n, path in re.findall(r'alexplain: Slide (\d+): invalid SVG path d="(.+)"', warning)
                  if f'"{path}"' in error}
        if len(slides) == 1:
            return f"Slide {slides.pop()}: {error}"
    return error


def export(deck, pdf=True, pptx=True, scale=1.0, page="index.html", log=None, json_out=None, skin=None,
           transitions=False):
    deck = deck.resolve()
    if not (deck / page).exists():
        raise SystemExit(f"Aborted: {deck} contains no {page}.")
    out = deck / "export"
    out.mkdir(exist_ok=True)
    # A page other than index.html (for example a PowerPoint import) gets its own names.
    name = deck.name if page == "index.html" else pathlib.Path(page).stem
    # --log / --json without a file name: next to the output.
    log = out / f"{name}.log" if log is True else pathlib.Path(log) if log else None
    json_out = out / f"{name}.json" if json_out is True else pathlib.Path(json_out) if json_out else None
    sweep_profiles()
    profile = new_profile("export")
    server, url = start_server(deck, page)
    proc = None
    try:
        print_url = url + "?print" + (f"&skin={skin}" if skin else "")
        print(f"  Export server: {print_url}")
        proc, cdp = open_browser(find_browser(), profile)
        for d in ("Runtime", "Log", "Page"):
            cdp.call(d + ".enable")
        cdp.call("Emulation.setDeviceMetricsOverride", width=W, height=H, deviceScaleFactor=scale, mobile=False)
        open_deck(cdp, print_url)
        total = cdp.js("window.alexplain.total")
        title = cdp.js("document.title") or name
        print(f"{name}: {total} slides")
        if pdf:
            r = cdp.call("Page.printToPDF", printBackground=True, preferCSSPageSize=True,
                         marginTop=0, marginBottom=0, marginLeft=0, marginRight=0)
            target = out / f"{name}.pdf"
            target.write_bytes(base64.b64decode(r["data"]))
            print(f"  PDF:  {target}")
        overviews = []
        if pptx:
            pngdir = out / ("png" if page == "index.html" else f"{name}-png")
            if pngdir.exists():
                shutil.rmtree(pngdir)
            pngdir.mkdir()
            pngs = []
            for i in range(total):
                cdp.js(f"window.alexplain.printOnly({i}); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
                data = cdp.call("Page.captureScreenshot", format="png")["data"]
                png = pngdir / f"{i + 1:03d}.png"
                png.write_bytes(base64.b64decode(data))
                pngs.append(png)
            cdp.js("window.alexplain.printOnly(null)")
            target = out / f"{name}.pptx"
            write_pptx(target, pngs, title)
            print(f"  PPTX: {target}  (images in {pngdir})")
            overviews = write_overviews(cdp, url, deck, page, pngs)
        frames = []
        if transitions:
            folder = out / ("transitions" if page == "index.html" else f"{name}-transitions")
            frames = transition_frames(cdp, url + (f"?skin={skin}" if skin else ""), folder, total)
        warnings = list(dict.fromkeys(cdp.warnings))
        errors = list(dict.fromkeys(locate_error(e, warnings) for e in cdp.errors))
        for e in errors:
            print("  Error in deck:", e, file=sys.stderr)
        for w in warnings:
            print("  Warning:", w, file=sys.stderr)
        # Machine-readable report next to the output: one line per message in
        # the log (no wrapping, no colours), everything as JSON. For sessions
        # that read the result instead of watching the terminal.
        report = {"deck": str(deck), "title": title, "slides": total, "pdf": str(out / f"{name}.pdf") if pdf else None,
                  "pptx": str(out / f"{name}.pptx") if pptx else None, "overviews": overviews,
                  "transitions": frames, "errors": errors, "warnings": warnings}
        if log:
            lines = [f"{name}: {total} slides"] + [f"Error: {e}" for e in errors] + [f"Warning: {w}" for w in warnings]
            log.write_text("\n".join(lines) + "\n", encoding="utf-8")
            print(f"  Log:  {log}")
        if json_out:
            json_out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"  JSON: {json_out}")
        print(f"  Review: {len(errors)} errors, {len(warnings)} warnings")
    finally:
        if proc:
            proc.kill()
            proc.wait()
        server.shutdown()
        server.server_close()
        shutil.rmtree(profile, ignore_errors=True)


def guide(topic):
    """Look up headings in this engine copy, including in an updated deck."""
    lines = (ENGINE / "REFERENCE.md").read_text(encoding="utf-8").splitlines()
    headings = []
    fenced = False
    for i, line in enumerate(lines):
        if line.startswith("```"):
            fenced = not fenced
        if not fenced and line.startswith(("## ", "### ")):
            headings.append((i, line.lstrip("# ").replace("`", "")))
    key = topic.strip().casefold()
    matches = [(i, title) for i, title in headings if key in title.casefold()]
    exact = [h for h in matches if h[1].casefold() == key]
    matches = exact or matches
    if not matches:
        raise SystemExit("No matching section. Use --guide to list headings.")
    if not key or len(matches) > 1:
        return "\n".join(title for _, title in matches)
    start = matches[0][0]
    end = next((i for i, _ in headings if i > start), len(lines))
    return "\n".join(lines[start:end]).strip()


def main():
    # UTF-8 on both streams, also in a terminal: PowerShell 5 reads a native
    # program's output as UTF-8 by default, while Python would write the ANSI
    # code page and mangle umlauts. Line buffering keeps messages and progress
    # in order when the output is piped (an editor task, an agent's shell).
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8", errors="replace", line_buffering=True)
    ap = argparse.ArgumentParser(description="Export an alexplain deck as PDF and PPTX")
    ap.add_argument("deck", nargs="?", type=pathlib.Path, default=None, help="deck folder (default: the one holding this engine)")
    ap.add_argument("--pdf", action="store_true", help="PDF only")
    ap.add_argument("--pptx", action="store_true", help="PPTX only")
    ap.add_argument("--transitions", action="store_true", help="also save a live midpoint PNG for each slide change")
    ap.add_argument("--guide", nargs="?", const="", metavar="TOPIC", help="list or read reference sections without exporting")
    ap.add_argument("--skin", choices=shipped_skins(), help="another skin for the export, e.g. paper-light (default: the deck's own)")
    ap.add_argument("--scale", type=float, default=1.0, help="image size for PPTX: 1 = 1920x1080, 2 = 3840x2160")
    ap.add_argument("--page", default="index.html", help="another page in the deck folder, e.g. pptx-source.html (images go to export/pptx-source-png/)")
    ap.add_argument("--log", nargs="?", const=True, metavar="FILE", help="also write the messages to a text file, one per line (without a name: export/<deck>.log)")
    ap.add_argument("--json", nargs="?", const=True, metavar="FILE", help="result and messages as JSON (without a name: export/<deck>.json)")
    a = ap.parse_args()
    if a.guide is not None:
        print(guide(a.guide))
        return
    both = not a.pdf and not a.pptx
    export(a.deck or default_deck(), pdf=a.pdf or both, pptx=a.pptx or both, scale=a.scale, page=a.page,
           log=a.log, json_out=a.json, skin=a.skin, transitions=a.transitions)


if __name__ == "__main__":
    main()
