r"""Imports a web page (a tool, a simulation, any HTML page) into this deck as a live demo.

    python demo_import.py https://example.org/tools/widget.html [--name widget]
    python demo_import.py C:\site\tools\widget.html [--root C:\site]
    python demo_import.py SOURCE --insert [after]     also put the slide into index.html

Without arguments (Run button) a dialog asks for the address or the file. The
target is the deck that holds this engine copy (in the framework repo:
examples/tour).

Result: demos/NAME/index.html (the page) with everything it loads from its own
site below it, at the site's paths (demos/NAME/assets/js/x.js for /assets/js/x.js).
References are rewritten so the copy runs from any server path:
  - HTML attributes, CSS url() and @import, the import map, import/export
    specifiers and new URL(x, import.meta.url): exact, relative to the file.
  - Other strings in JavaScript that start with "/" (fetch, Worker, built
    URLs, markup in template strings): heuristic. A string is rewritten when
    the file exists on the source site; it then points relative to the page
    (that is how fetch and Worker resolve them). Every such rewrite is listed.
  - Template strings with ${...} (built at runtime): the fixed prefix is
    rewritten; for a local source the files that match the pattern are
    mirrored, over http they are listed for doing by hand.
  - Links to other pages of the site become absolute addresses of the public
    site (from the source URL, or a local page's <link rel="canonical">).
Removed: canonical/og/twitter meta, favicons, manifest, ld+json, analytics.
Service worker registration is neutralised. Third-party hosts are listed, not
fetched (the copy still loads them from the internet).

Theme: the page gets the bridge engine/demo-theme.js plus a configuration from
a profile in engine/demo_profiles.json (matched by host or page markers) or,
for unknown pages, a generic one (polarity plus obviously named root colour
variables). Inside a deck the page then follows the deck's theme; opened on its
own it keeps its own look.

Re-import with the same name replaces demos/NAME/ completely (local changes
there are lost; the slide in index.html is left alone). Everything is listed
in the output and in demos/NAME/IMPORT.txt. Standard library only.
Author's view: REFERENCE.md, "Importing a web page as a demo".
"""
import argparse
import datetime
import html as htmlmod
import importlib.util
import json
import pathlib
import posixpath
import re
import shutil
import sys
import urllib.error
import urllib.parse
import urllib.request

ENGINE = pathlib.Path(__file__).resolve().parent
PROFILES = ENGINE / "demo_profiles.json"
USER_AGENT = "alexplain-demo-import/1.0 (Python urllib)"
MARK = "IMPORT.txt"
BRIDGE_ID = "alexplain-demo-theme"
HOST = "site.invalid"   # stands for the source site while resolving paths

ANALYTICS = re.compile(r"googletagmanager|google-analytics|/gtag/js|plausible\.io|goatcounter|umami|matomo|piwik|"
                       r"cloudflareinsights|clarity\.ms|hotjar|cdn\.segment|statcounter|simpleanalytics", re.I)
INLINE_ANALYTICS = re.compile(r"\bgtag\s*\(|\bdataLayer\b|\b_paq\b|goatcounter|\bplausible\s*\(|\bumami\b", re.I)
DROP_REL = {"canonical", "icon", "shortcut", "apple-touch-icon", "apple-touch-icon-precomposed", "mask-icon",
            "manifest", "alternate", "shortlink"}
PAGE_EXT = {"", ".html", ".htm", ".php", ".asp", ".aspx"}
URL_ATTRS = ("src", "href", "poster", "data", "action", "background")

TAG = re.compile(r"""<(/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>""", re.S)
ATTR = re.compile(r"""(\s+)([^\s"'>/=]+)(?:(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?""")
CSS_URL = re.compile(r"""url\(\s*(["']?)([^"')]*?)\1\s*\)""", re.I)
CSS_IMPORT = re.compile(r"""@import\s+(["'])([^"']+)\1""", re.I)
JS_IMPORT = [   # static ones only at the start of a statement
    re.compile(r"""(?:^|(?<=[;}\n]))[ \t]*import\s*(?:[\w$*{}\s,]+?\bfrom\s*)?(["'])([^"'\n]+)\1"""),
    re.compile(r"""(?:^|(?<=[;}\n]))[ \t]*export\s*[\w$*{}\s,]+?\bfrom\s*(["'])([^"'\n]+)\1"""),
    re.compile(r"""\bimport\s*\(\s*(["'`])([^"'`\n$]+)\1\s*\)"""),
]
JS_WORKER = re.compile(r"""\bnew\s+(?:Shared)?Worker\s*\(\s*(["'`])([^"'`\n$]+)\1""")
JS_META_URL = re.compile(r"""\bnew\s+URL\s*\(\s*(["'])([^"'\n]+)\1\s*,\s*import\.meta\.url""")
JS_IMPORT_SCRIPTS = re.compile(r"""(?<![\w.'"`$])importScripts\s*\(([^)]*)\)""")
JS_STRING = re.compile(r"""(["'`])([^"'`\n]*)\1""")
JS_SW = re.compile(r"""\bnavigator\s*\.\s*serviceWorker\s*\.\s*register\s*\(""")
SW_STUB = "(function () { return Promise.reject(new Error('service worker disabled in this demo copy')); })("
# A string that starts with "/" and a path character, up to its closing quote or a ${.
JS_ABS = re.compile(r"""(["'`])(/(?![/*])[\w.~%@+-][^\s"'`<>\\$()]*)(?=\1|\$\{)""")
# A relative file name with a typical data or media extension (page scripts only).
JS_REL = re.compile(r"""(["'])((?:\.\.?/)?[\w-]+(?:/[\w.-]+)*\.(?:json|csv|tsv|txt|xml|geojson|png|jpe?g|webp|gif|svg|"""
                    r"""avif|glb|gltf|obj|stl|wasm|bin|mp3|wav|ogg|mp4|webm|js|mjs|css|woff2?|ttf|otf))\1""", re.I)


# --- sources -------------------------------------------------------------------

class HttpSource:
    def __init__(self, url):
        p = urllib.parse.urlsplit(url)
        self.origin = f"{p.scheme}://{p.netloc}"
        self.hosts = {p.netloc.lower()}
        self.page_path = p.path or "/"
        self.page_query = p.query
        self.public = self.origin
        self.root = None
        self.label = url
        self.cache, self.errors = {}, {}

    def get(self, path):
        if path not in self.cache:
            url = self.origin + path
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=30) as r:
                    self.cache[path] = r.read()
            except (urllib.error.URLError, OSError, ValueError) as e:
                self.cache[path] = None
                self.errors[path] = getattr(e, "code", None) or str(getattr(e, "reason", e))
        return self.cache[path]

    def listing(self, directory):
        return None   # a web server cannot be listed

    def where(self, path):
        return self.origin + path


class LocalSource:
    def __init__(self, file, root):
        self.file = file.resolve()
        self.root = root.resolve()
        self.page_path = "/" + self.file.relative_to(self.root).as_posix()
        self.page_query = ""
        self.origin = None
        self.hosts = set()
        self.public = None
        self.label = str(self.file)
        self.errors = {}

    def _file(self, path):
        rel = urllib.parse.unquote(path).lstrip("/")
        f = (self.root / rel).resolve()
        try:
            f.relative_to(self.root)
        except ValueError:
            return None
        return f

    def get(self, path):
        f = self._file(path)
        if f is None or not f.is_file():
            self.errors[path] = "no such file"
            return None
        return f.read_bytes()

    def listing(self, directory):
        f = self._file(directory)
        if f is None or not f.is_dir():
            return []
        return sorted(p.name for p in f.iterdir() if p.is_file())

    def where(self, path):
        f = self._file(path)
        return str(f) if f else path


def find_root(file):
    """The ancestor folder under which most root-absolute references of the page exist."""
    text = file.read_text(encoding="utf-8", errors="replace")
    refs = set(re.findall(r"""(?:src|href)\s*=\s*["'](/[^/"'][^"'?#]*)""", text))
    best, score = file.parent, 0
    for d in [file.parent, *file.parent.parents]:
        n = sum(1 for r in refs if (d / urllib.parse.unquote(r).lstrip("/")).is_file())
        if n > score:
            best, score = d, n
    return best, score, len(refs)


# --- the importer ----------------------------------------------------------------

def is_page(path):
    return path.endswith("/") or posixpath.splitext(path)[1].lower() in PAGE_EXT


def kind_of(path):
    ext = posixpath.splitext(path)[1].lower()
    return "css" if ext == ".css" else "classic" if ext in (".js", ".mjs") else "other"


def rel(path, from_dir, dot=False):
    """path relative to the folder from_dir (both site paths); dot: always start with ./ or ../."""
    r = posixpath.relpath(path, from_dir)
    if dot and not r.startswith("."):
        r = "./" + r
    return r


REGEX_BEFORE = set("(,=:[!&|?{};+-*%<>~^")


def comment_spans(text):
    """Spans of the comments in JavaScript text, so references inside them are left alone.

    A small scanner over strings, template literals (with ${...}), regular
    expression literals (a / after an operator or at the start of a line) and
    comments. If it gets lost (a string runs to the end), it returns no spans."""
    spans, i, n = [], 0, len(text)
    stack = []          # open template literals: brace depth of their ${
    depth = 0
    last = "\n"         # last significant character outside strings and comments
    while i < n:
        c = text[i]
        if c == "/" and text.startswith("//", i):
            j = text.find("\n", i)
            j = n if j < 0 else j
            spans.append((i, j))
            i = j
            continue
        if c == "/" and text.startswith("/*", i):
            j = text.find("*/", i + 2)
            j = n if j < 0 else j + 2
            spans.append((i, j))
            i = j
            continue
        if c in "'\"":
            j = i + 1
            while j < n and text[j] != c and text[j] != "\n":
                j += 2 if text[j] == "\\" else 1
            if j >= n or text[j] == "\n":
                return []
            i, last = j + 1, c
            continue
        if c == "`" or (c == "}" and stack and depth == stack[-1]):
            if c == "}":
                stack.pop()
                depth -= 1
            j = i + 1
            while j < n and text[j] != "`" and not text.startswith("${", j):
                j += 2 if text[j] == "\\" else 1
            if j >= n:
                return []
            if text[j] == "`":
                i, last = j + 1, "`"
            else:
                depth += 1
                stack.append(depth)
                i, last = j + 2, "{"
            continue
        if c == "/" and last in REGEX_BEFORE or c == "/" and last == "\n":
            j, cls = i + 1, False
            while j < n and text[j] != "\n" and (cls or text[j] != "/"):
                if text[j] == "\\":
                    j += 1
                elif text[j] == "[":
                    cls = True
                elif text[j] == "]":
                    cls = False
                j += 1
            if j < n and text[j] == "/":
                i, last = j + 1, "a"
                continue
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
        if not c.isspace():
            last = c
        i += 1
    return spans


def line_of(text, pos):
    return text.count("\n", 0, pos) + 1


class Importer:
    def __init__(self, source):
        self.src = source
        self.page = source.page_path
        self.files = {}         # site path -> {"kind", "data", "from"}
        self.order = []         # site paths in the order found
        self.failed = {}        # site path -> [where]
        self.rewrites = []      # (where, old, new, note): heuristic JS string rewrites
        self.links = []         # (where, old, new): links to other pages made absolute
        self.unresolved = []    # (where, text, reason)
        self.external = {}      # host -> {where}
        self.removed = []       # (where, what)
        self.importmap = {}     # specifier -> site path
        self.css_texts = []     # every stylesheet text, for the generic profile
        self.html_attrs = {}
        self.keys = False       # the page reads arrow keys on the whole page
        self.icon = False       # an empty icon put in place of the page's own

    # resolving ---------------------------------------------------------------
    def site_ref(self, ref, base):
        """("site", path, suffix), ("external", url, host) or ("skip",)."""
        ref = htmlmod.unescape(ref.strip())
        if not ref or ref.startswith("#") or re.match(r"(data|blob|javascript|mailto|tel|about|chrome):", ref, re.I):
            return ("skip",)
        u = urllib.parse.urlsplit(urllib.parse.urljoin(f"http://{HOST}{base}", ref))
        host = u.netloc.lower()
        if host != HOST and host not in self.src.hosts and not (self.src.public and host == urllib.parse.urlsplit(self.src.public).netloc.lower()):
            return ("external", urllib.parse.urlunsplit(u), host)
        suffix = ("?" + u.query if u.query else "") + ("#" + u.fragment if u.fragment else "")
        path = posixpath.normpath(u.path) + ("/" if u.path.endswith("/") and u.path != "/" else "") if u.path else "/"
        if path.startswith("//"):
            path = "/" + path.lstrip("/")
        return ("site", path, suffix)

    def need(self, path, kind, where):
        """Fetches path once; True if it exists on the source site (then it is mirrored)."""
        if path in self.files:
            if kind == "module" and self.files[path]["kind"] == "classic":
                self.files[path]["kind"] = "module"
            return True
        if path in self.failed:
            self.failed[path].append(where)
            return False
        if path == self.page or is_page(path) or ".." in path.split("/"):
            self.failed[path] = [where]
            return False
        data = self.src.get(path)
        if data is None:
            self.failed[path] = [where]
            return False
        self.files[path] = {"kind": kind, "data": data, "from": where}
        self.order.append(path)
        return True

    def external_ref(self, host, where):
        self.external.setdefault(host, set()).add(where)

    def page_link(self, path, suffix, where, old):
        """A link to another page of the site: absolute address of the public site."""
        if path == self.page:
            return "index.html" + suffix
        if self.src.public:
            new = self.src.public + path + suffix
            self.links.append((where, old, new))
            return new
        self.unresolved.append((where, old, "link to another page of the site; public address unknown (no URL source, no canonical link)"))
        return old

    def url_value(self, value, kind, where, base=None, from_dir="/"):
        """New value of an HTML attribute or CSS url() that holds one URL."""
        r = self.site_ref(value, base or self.page)
        if r[0] == "skip":
            return value
        if r[0] == "external":
            if kind != "link":   # a link to another site loads nothing
                self.external_ref(r[2], where)
            return value
        _, path, suffix = r
        if is_page(path):
            return self.page_link(path, suffix, where, value)
        if self.need(path, kind if kind not in ("auto", "link") else kind_of(path), where):
            return rel(path, from_dir) + suffix
        self.unresolved.append((where, value, f"not found on the source site ({self.src.errors.get(path, 'missing')})"))
        return value

    # HTML ----------------------------------------------------------------------
    def rewrite_page(self, text):
        out, pos, n = [], 0, len(text)
        while True:
            i = text.find("<", pos)
            if i < 0:
                out.append(text[pos:])
                break
            out.append(text[pos:i])
            if text.startswith("<!--", i):
                j = text.find("-->", i + 4)
                j = n if j < 0 else j + 3
                out.append(text[i:j])
                pos = j
                continue
            m = TAG.match(text, i)
            if not m:
                out.append("<")
                pos = i + 1
                continue
            pos = m.end()
            closing, name, attrs = m.group(1), m.group(2).lower(), m.group(3)
            where = f"index.html:{line_of(text, i)}"
            if closing:
                out.append(m.group(0))
                continue
            if name in ("script", "style"):
                close = re.compile(rf"</{name}\s*>", re.I).search(text, pos)
                end = close.start() if close else n
                after = close.end() if close else n
                body = text[pos:end]
                res = self.element(name, m.group(0), attrs, body, where, line_of(text, pos))
                if res is None:
                    pos = self.drop(out, text, after)
                else:
                    out.append(res[0] + res[1] + (close.group(0) if close else ""))
                    pos = after
                continue
            new = self.tag(name, m.group(0), attrs, where)
            if new is None:
                pos = self.drop(out, text, pos)
            else:
                out.append(new)
        return "".join(out)

    @staticmethod
    def drop(out, text, pos):
        """Drops an element together with the indentation and line break around it."""
        if out and re.search(r"\n[ \t]*$", out[-1]):
            out[-1] = out[-1].rstrip(" \t")
            if text.startswith("\r\n", pos):
                return pos + 2
            if text.startswith("\n", pos):
                return pos + 1
        return pos

    @staticmethod
    def attrs_of(attrs):
        """[(name lower, value or None, span of the value in attrs or None)]"""
        res = []
        for m in ATTR.finditer(attrs):
            for g in (4, 5, 6):
                if m.group(g) is not None:
                    res.append((m.group(2).lower(), htmlmod.unescape(m.group(g)), m.span(g)))
                    break
            else:
                res.append((m.group(2).lower(), None, None))
        return res

    def tag(self, name, full, attrs, where):
        a = self.attrs_of(attrs)
        get = {k: v for k, v, _ in a}
        if name == "html":
            self.html_attrs = {k: (v if v is not None else "") for k, v, _ in a}
        if name == "link":
            rels = set((get.get("rel") or "").lower().split())
            if rels & DROP_REL:
                self.removed.append((where, f"<link rel=\"{get.get('rel')}\">"))
                if "icon" in rels and not self.icon:
                    self.icon = True   # opened on its own the copy would ask the server for /favicon.ico
                    return '<link rel="icon" href="data:,">'
                return None
        if name == "meta":
            prop = (get.get("property") or get.get("name") or "").lower()
            if prop.startswith(("og:", "twitter:")):
                self.removed.append((where, f"<meta {prop}>"))
                return None
        if name == "base":
            self.unresolved.append((where, full, "<base> in the page: relative references resolve against it; check by hand"))
        edits = []
        for k, v, span in a:
            if v is None or span is None:
                continue
            new = v
            if k in URL_ATTRS:
                if name == "link":
                    rels = set((get.get("rel") or "").lower().split())
                    as_ = (get.get("as") or "").lower()
                    kind = ("css" if "stylesheet" in rels or as_ == "style" else
                            "module" if "modulepreload" in rels else "classic" if as_ in ("script", "worker") else "auto")
                elif name in ("a", "area", "form"):
                    kind = "link"
                elif name == "script":
                    kind = "module" if (get.get("type") or "").lower().strip() == "module" else "classic"
                else:
                    kind = "auto"
                new = self.url_value(v, kind, where)
            elif k in ("srcset", "imagesrcset"):
                parts = []
                for item in v.split(","):
                    bits = item.strip().split(None, 1)
                    if bits:
                        bits[0] = self.url_value(bits[0], "other", where)
                    parts.append(" ".join(bits))
                new = ", ".join(parts)
            elif k == "style":
                new = self.rewrite_css(v, self.page, "/", where)
            if new != v:
                edits.append((span, new))
        return full[:1 + len(name)] + self.apply_edits(attrs, edits) + full[1 + len(name) + len(attrs):] if edits else full

    @staticmethod
    def apply_edits(attrs, edits):
        for (s, e), new in sorted(edits, reverse=True):
            new = new.replace("&", "&amp;") if "&" in attrs[s:e] and "&amp;" in attrs[s:e] else new
            new = new.replace('"', "&quot;") if s > 0 and attrs[s - 1] == '"' else new
            attrs = attrs[:s] + new + attrs[e:]
        return attrs

    def element(self, name, full, attrs, body, where, body_line):
        """(opening tag, body) of a <script> or <style>, or None to drop it."""
        a = self.attrs_of(attrs)
        get = {k: v for k, v, _ in a}
        if name == "style":
            return full, self.rewrite_css(body, self.page, "/", where, body_line)
        typ = (get.get("type") or "").lower().strip()
        if typ == "application/ld+json":
            self.removed.append((where, "<script type=\"application/ld+json\">"))
            return None
        src = get.get("src")
        if src is not None:
            r = self.site_ref(src, self.page)
            if r[0] == "external" and ANALYTICS.search(src):
                self.removed.append((where, f"analytics script {src}"))
                return None
            return self.tag("script", full, attrs, where), body
        if INLINE_ANALYTICS.search(body) and len(body) < 3000:
            self.removed.append((where, "inline analytics script"))
            return None
        if typ == "importmap":
            return full, self.rewrite_importmap(body, where)
        return full, self.rewrite_js(body, None, "module" if typ == "module" else "classic", "index.html", body_line)

    def rewrite_importmap(self, body, where):
        try:
            data = json.loads(body)
        except json.JSONDecodeError as e:
            self.unresolved.append((where, "<script type=\"importmap\">", f"not JSON ({e}); left unchanged"))
            return body

        def fix(mapping, scope):
            for key, value in list(mapping.items()):
                r = self.site_ref(value, self.page)
                if r[0] != "site":
                    if r[0] == "external":
                        self.external_ref(r[2], where)
                    continue
                path = r[1]
                if path.endswith("/"):
                    mapping[key] = rel(path, "/", dot=True) + "/"
                    self.importmap[key] = path
                    self.unresolved.append((where, f"import map {key!r} -> {value!r}",
                                            "prefix mapping: only modules imported through it are mirrored"))
                elif self.need(path, "module", where):
                    mapping[key] = rel(path, "/", dot=True) + r[2]
                    self.importmap[key] = path
                else:
                    self.unresolved.append((where, value, f"import map target not found ({self.src.errors.get(path, 'missing')})"))
        fix(data.get("imports", {}), None)
        for scope, mapping in data.get("scopes", {}).items():
            fix(mapping, scope)
        lead = re.match(r"\s*", body).group(0)
        trail = body[len(body.rstrip()):]
        return lead + json.dumps(data, indent=2, ensure_ascii=False).replace("\n", "\n" + lead.lstrip("\r\n")) + trail

    # CSS -----------------------------------------------------------------------
    def rewrite_css(self, text, base, from_dir, where, first_line=1):
        self.css_texts.append(text)
        edits = []
        for rx, kind in ((CSS_URL, "auto"), (CSS_IMPORT, "css")):
            for m in rx.finditer(text):
                ref = m.group(2)
                if not ref.strip() or ref.strip().startswith("#"):
                    continue
                w = f"{where.split(':')[0]}:{first_line + line_of(text, m.start()) - 1}"
                new = self.url_value(ref, kind, w, base, from_dir)
                if new != ref:
                    edits.append((m.span(2), new))
        for (s, e), new in sorted(edits, reverse=True):
            text = text[:s] + new + text[e:]
        return text

    # JavaScript ----------------------------------------------------------------
    def rewrite_js(self, text, path, kind, label, first_line=1):
        """text of a script; path is its site path, None for a script inside the page."""
        base = path or self.page
        here = posixpath.dirname(path) if path else "/"   # where relative paths in the file point from
        edits, taken = [], []
        if re.search(r"""addEventListener\(\s*['"]keydown['"]""", text) and re.search(r"Arrow(Left|Right|Up|Down)", text):
            self.keys = True

        def at(pos):
            return f"{label}:{first_line + line_of(text, pos) - 1}" if path is None else f"{path}:{line_of(text, pos)}"

        def edit(span, new):
            edits.append((span, new))
            taken.append(span)

        taken.extend(comment_spans(text))

        def free(span):
            return not any(s < span[1] and span[0] < e for s, e in taken)

        # Module specifiers: exact, relative to this file.
        for rx in JS_IMPORT:
            for m in rx.finditer(text):
                spec, span = m.group(2), m.span(2)
                if not free(span):
                    continue
                taken.append(span)
                if spec.startswith(("./", "../", "/")) or re.match(r"https?://", spec):
                    r = self.site_ref(spec, base)
                    if r[0] == "external":
                        self.external_ref(r[2], at(m.start()))
                    elif r[0] == "site":
                        if self.need(r[1], "module", at(m.start())):
                            new = rel(r[1], here, dot=True) + r[2]
                            if new != spec:
                                edit(span, new)
                        else:
                            self.unresolved.append((at(m.start()), spec, f"module not found ({self.src.errors.get(r[1], 'missing')})"))
                elif not any(spec == k or (k.endswith("/") and spec.startswith(k)) for k in self.importmap):
                    self.unresolved.append((at(m.start()), spec, "bare module specifier, not in the import map"))
        # new URL('x', import.meta.url): relative to this file.
        for m in JS_META_URL.finditer(text):
            spec, span = m.group(2), m.span(2)
            if not free(span):
                continue
            taken.append(span)
            r = self.site_ref(spec, base)
            if r[0] == "site" and self.need(r[1], kind_of(r[1]) if kind_of(r[1]) != "classic" else "module", at(m.start())):
                new = rel(r[1], here, dot=True) + r[2]
                if new != spec:
                    edit(span, new)
            elif r[0] == "site":
                self.unresolved.append((at(m.start()), spec, "new URL(..., import.meta.url): file not found"))
        # new Worker('x'): relative to the page (the document's address).
        for m in JS_WORKER.finditer(text):
            spec, span = m.group(2), m.span(2)
            if not free(span):
                continue
            taken.append(span)
            r = self.site_ref(spec, self.page)
            if r[0] == "external":
                self.external_ref(r[2], at(m.start()))
            elif r[0] == "site" and self.need(r[1], "worker", at(m.start())):
                new = rel(r[1], "/") + r[2]
                if new != spec:
                    edit(span, new)
                    self.rewrites.append((at(m.start()), spec, new, "Worker"))
            elif r[0] == "site":
                self.unresolved.append((at(m.start()), spec, "Worker script not found"))
        # importScripts('x') inside a worker file: relative to that file.
        for m in JS_IMPORT_SCRIPTS.finditer(text):
            for s in JS_STRING.finditer(m.group(1)):
                spec = s.group(2)
                span = (m.start(1) + s.start(2), m.start(1) + s.end(2))
                if not free(span) or not spec:
                    continue
                taken.append(span)
                if path is None:
                    if spec.startswith("/"):
                        r = self.site_ref(spec, self.page)
                        if r[0] == "site":
                            self.need(r[1], "worker", at(m.start()))
                    self.unresolved.append((at(m.start()), spec, "importScripts in page code (a blob worker?): its address "
                                            "is not the page's, left unchanged; build it with new URL(x, location.href)"))
                    continue
                r = self.site_ref(spec, base)
                if r[0] == "site" and self.need(r[1], "worker", at(m.start())):
                    new = rel(r[1], here) + r[2]
                    if new != spec:
                        edit(span, new)
                elif r[0] == "site":
                    self.unresolved.append((at(m.start()), spec, "importScripts: file not found"))
        # Service worker registration: neutralised.
        for m in JS_SW.finditer(text):
            if free(m.span()):
                edit(m.span(), SW_STUB)
                self.removed.append((at(m.start()), "navigator.serviceWorker.register(...) neutralised"))
        # Every other string that starts with "/": relative to the page.
        for m in JS_ABS.finditer(text):
            raw, span = m.group(2), m.span(2)
            if not free(span):
                continue
            where = at(m.start())
            template = text.startswith("${", m.end(2))
            if template and m.group(1) != "`":
                continue
            r = self.site_ref(raw, self.page)
            if r[0] != "site":
                continue
            p, suffix = r[1], r[2]
            attr = re.search(r"\b(href|src|action|poster)\s*=\s*$", text[max(0, m.start() - 12):m.start()])
            concat = re.match(r"\s*\+", text[m.end(2) + 1:]) and not template
            if raw.endswith("/") and not attr:
                if not (template or concat):
                    continue   # a folder on its own: no reference this script could load
                new = rel(p, "/") + "/"
                edit(span, new)
                self.rewrites.append((where, raw, new, "folder prefix, the rest is added at runtime: those files are not mirrored"))
                continue
            if template or concat:
                if template:
                    close = text.find("`", m.end(2))
                    whole = text[m.start(2):close if close >= 0 else m.end(2)]
                    pattern = re.sub(r"\$\{[^}]*\}", "*", whole)
                else:
                    whole, pattern = raw + " + ...", raw + "*"
                new = rel(p, "/")
                edit(span, new)
                got = self.glob(pattern, where)
                self.rewrites.append((where, raw, new, f"built at runtime ({pattern}): " +
                                      (f"{len(got)} matching file(s) mirrored" if got is not None else "files not mirrored")))
                if not got:
                    self.unresolved.append((where, whole, "address built at runtime: put the files it can take into the copy by hand"
                                            if got is None else "address built at runtime: no matching file on the source site"))
                continue
            if is_page(p):
                if attr or posixpath.splitext(p)[1]:
                    new = self.page_link(p, suffix, where, raw)
                    if new != raw:
                        edit(span, new)
                continue
            if self.need(p, kind_of(p), where):
                new = rel(p, "/") + suffix
                edit(span, new)
                self.rewrites.append((where, raw, new, ""))
            else:
                self.unresolved.append((where, raw, f"string looks like a file of the site, not found ({self.src.errors.get(p, 'missing')})"))
        # Relative file names in page scripts: relative to the page's old place.
        if path is None:
            for m in JS_REL.finditer(text):
                raw, span = m.group(2), m.span(2)
                if not free(span):
                    continue
                r = self.site_ref(raw, self.page)
                if r[0] == "site" and r[1] != self.page and self.src.get(r[1]) is not None and self.need(r[1], kind_of(r[1]), at(m.start())):
                    new = rel(r[1], "/")
                    if new != raw:
                        edit(span, new)
                        self.rewrites.append((at(m.start()), raw, new, "relative file name"))
        for (s, e), new in sorted(edits, reverse=True):
            text = text[:s] + new + text[e:]
        return text

    def glob(self, pattern, where):
        """Mirrors the files that match a pattern with * in the last segment; None if the source cannot be listed."""
        folder, name = posixpath.split(pattern)
        if "*" in folder:
            return None
        listing = self.src.listing(folder + "/")
        if listing is None:
            return None
        rx = re.compile("^" + ".*".join(map(re.escape, name.split("*"))) + "$")
        got = [f for f in listing if rx.match(f)]
        for f in got:
            self.need(folder + "/" + f, kind_of(f), where)
        return got

    # dependencies ---------------------------------------------------------------
    def process(self):
        done = set()
        while True:
            todo = [p for p in self.order if p not in done]
            if not todo:
                break
            for p in todo:
                done.add(p)
                f = self.files[p]
                if f["kind"] == "other":
                    continue
                text = f["data"].decode("utf-8", "surrogateescape")
                if f["kind"] == "css":
                    new = self.rewrite_css(text, p, posixpath.dirname(p), p)
                else:
                    new = self.rewrite_js(text, p, f["kind"], p)
                if new != text:
                    f["data"] = new.encode("utf-8", "surrogateescape")


# --- theme profiles ------------------------------------------------------------------

def load_profiles():
    return json.loads(PROFILES.read_text(encoding="utf-8"))["profiles"]


def choose_profile(forced, source, page_html):
    """(profile name, config or None, how it was chosen)."""
    profiles = load_profiles()
    if forced:
        if forced in ("generic", "none"):
            return forced, None, "--profile"
        for p in profiles:
            if p["name"] == forced:
                return p["name"], p["config"], "--profile"
        raise SystemExit(f"Aborted: unknown profile {forced!r}; known: generic, none, " + ", ".join(p["name"] for p in profiles))
    for p in profiles:
        if source.hosts & set(p.get("hosts", [])):
            return p["name"], with_only(p, page_html), "host " + ", ".join(sorted(source.hosts & set(p["hosts"])))
        if p.get("markers") and all(re.search(m, page_html, re.I | re.S) for m in p["markers"]):
            return p["name"], with_only(p, page_html), "page markers"
    return "generic", None, "no profile matched"


def with_only(profile, page_html):
    """The profile's config; "only" added for a page without the profile's theme switch
    (pattern "switchable"): such a page keeps the polarity of its <html data-theme>."""
    config = dict(profile["config"])
    rx = profile.get("switchable")
    if rx and not re.search(rx, page_html, re.I | re.S):
        m = re.search(r"""<html[^>]*\sdata-theme\s*=\s*["']?(light|dark)""", page_html, re.I)
        config["only"] = m.group(1).lower() if m else "dark"
    return config


ROLES = [   # (role, colour expression, pattern over the variable name without --), first match wins
    ("accent2", "accent2", r"(accent|primary|brand)[-_]?(2|two|alt)|secondary[-_]?accent"),
    ("muted", "muted", r"muted|subtle|\bdim\b|secondary|faded|-soft$"),
    ("line", "fg 30% bg", r"border|line|rule|divider|stroke|outline|grid"),
    ("accent", "accent", r"accent|primary|brand|link|highlight"),
    ("bg", "bg", r"^(bg|background|page[-_]?bg|surface|paper|canvas|base)$|^(bg|background)[-_]|[-_](bg|background)$"),
    ("fg", "fg", r"^(fg|text|ink|foreground|colou?r|body[-_]?colou?r)$|^(fg|text)[-_]colou?r$|[-_](fg|text|ink)$"),
]
COLOURISH = re.compile(r"^\s*(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|oklab\(|lab\(|lch\(|color\(|white\b|black\b)", re.I)


def generic_config(css_texts, html_attrs):
    """Configuration for an unknown page, and a list of what was mapped."""
    names = {}
    for css in css_texts:
        for m in re.finditer(r"([^{}]+)\{([^{}]*)\}", css):
            sel = m.group(1).strip().lower()
            if not re.search(r"(^|[\s,]):root\b|(^|[\s,])html\b|(^|[\s,])body\b", sel):
                continue
            for d in re.finditer(r"(--[\w-]+)\s*:\s*([^;]+)", m.group(2)):
                if COLOURISH.match(d.group(2)):
                    names.setdefault(d.group(1), d.group(2).strip())
    vars_, mapped = {}, []
    for name in names:
        bare = name[2:].lower()
        for role, expr, rx in ROLES:
            if re.search(rx, bare):
                vars_[name] = expr
                mapped.append(f"{name} -> {expr}")
                break
    config = {"scheme": True, "vars": vars_}
    if html_attrs.get("data-theme") in ("light", "dark"):
        config["attrs"] = {"data-theme": "polarity"}
        mapped.append("data-theme on <html> -> light/dark")
    return config, mapped


def bridge(config, engine_rel):
    text = json.dumps(config, indent=1, ensure_ascii=False).replace("</", "<\\/")
    return (f"<!-- alexplain demo_import: theme bridge, only active inside a deck (engine/demo-theme.js) -->\n"
            f"<script type=\"application/json\" id=\"{BRIDGE_ID}\">{text}</script>\n"
            f"<script src=\"{engine_rel}/core/demotheme.js\"></script>\n"
            f"<script src=\"{engine_rel}/demo-theme.js\"></script>\n")


def inject(page, block):
    m = re.search(r"</head\s*>", page, re.I)
    if m:
        return page[:m.start()] + block + page[m.start():]
    m = re.search(r"<body[^>]*>", page, re.I) or re.search(r"<html[^>]*>", page, re.I)
    at = m.end() if m else 0
    return page[:at] + "\n" + block + page[at:]


# --- deck side ------------------------------------------------------------------------

def slug(text):
    s = re.sub(r"[^A-Za-z0-9_-]+", "-", text).strip("-").lower()
    return s or "demo"


def snippet(name, keys):
    return (f'<slide id="demo-{name}">\n'
            f'  <demo src="demos/{name}/index.html"{" keys=\"demo\"" if keys else ""}></demo>\n'
            f'</slide>')


def load_deckedit():
    spec = importlib.util.spec_from_file_location("alexplain_deckedit", ENGINE / "deckedit.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def insert_slide(deck, name, source, after):
    """Puts the slide into index.html through deckedit's insert op. Returns a sentence for the report."""
    de = load_deckedit()
    index = deck / "index.html"
    raw = index.read_bytes().decode("utf-8")
    blocks = de.slide_blocks(raw)
    src = f'demos/{name}/index.html'
    for n, b in enumerate(blocks, 1):
        if src in raw[b.open:b.end]:
            return f"Not inserted: slide {n}{' #' + b.id if b.id else ''} already shows {src}."
    ids = [b.id for b in blocks]
    sid = f"demo-{name}"
    if sid in ids:
        k = 2
        while f"{sid}-{k}" in ids:
            k += 1
        source = source.replace(f'id="{sid}"', f'id="{sid}-{k}"', 1)
        sid = f"{sid}-{k}"
    if after == "":
        live = [n for n, b in enumerate(blocks) if not re.search(r"\shidden(\s|>|=|/)", b.tag, re.I)]
        k = live[-1] + 1 if live else len(blocks)
    elif after.isdigit():
        k = int(after)
        if not 0 <= k <= len(blocks):
            raise SystemExit(f"Aborted: --insert {after}: the deck has {len(blocks)} slides.")
    else:
        if after not in ids:
            raise SystemExit(f"Aborted: --insert {after}: no slide with that id.")
        k = ids.index(after) + 1
    try:
        new = de.apply(raw, ids, [{"op": "insert", "to": k, "source": source}])
    except de.EditError as e:
        raise SystemExit(f"Aborted: the slide cannot be inserted: {e.message}")
    shutil.copy2(index, deck / "index.html.bak")
    index.write_bytes(new.encode("utf-8"))
    return f"Inserted as slide {k + 1} (#{sid}) of index.html; the previous file is index.html.bak."


# --- main ---------------------------------------------------------------------------------

def engine_dir(deck):
    """The engine folder the deck loads (from its alexplain.css link), else deck/engine."""
    text = (deck / "index.html").read_text(encoding="utf-8", errors="replace")
    m = re.search(r"""href=["']([^"']*?)/?alexplain\.css["']""", text)
    return (deck / m.group(1)).resolve() if m and m.group(1) else deck / "engine"


def shown(path):
    """A path for the report: relative to the working folder when below it, so that
    reports in a repository do not carry the paths of one machine."""
    if re.match(r"https?://", str(path)):
        return str(path)
    p = pathlib.Path(path).resolve()
    try:
        return p.relative_to(pathlib.Path.cwd().resolve()).as_posix()
    except ValueError:
        return str(p)


def default_deck():
    deck = ENGINE.parent
    if (deck / "index.html").exists():
        return deck
    return ENGINE.parent / "examples" / "tour"   # framework repo


def ask_source():
    import tkinter
    from tkinter import filedialog, simpledialog
    root = tkinter.Tk()
    root.withdraw()
    text = simpledialog.askstring("Import a web page as a demo",
                                  "Address of the page (https://...).\nLeave empty to choose a local HTML file.", parent=root)
    if text is None:
        root.destroy()
        return None
    if not text.strip():
        text = filedialog.askopenfilename(title="HTML page to import", filetypes=[("HTML", "*.html *.htm"), ("All files", "*.*")])
    root.destroy()
    return text.strip() or None


def run(source_arg, deck, name=None, root=None, profile=None, insert=None, force=False, zoom=None, quiet=False):
    """Imports one page. Returns the report text (also written to demos/NAME/IMPORT.txt)."""
    deck = pathlib.Path(deck).resolve()
    if not (deck / "index.html").exists():
        raise SystemExit(f"Aborted: {deck} is not a deck folder (no index.html).")
    notes = []
    if re.match(r"https?://", source_arg, re.I):
        src = HttpSource(source_arg)
        data = src.get(src.page_path)
        if data is None:
            raise SystemExit(f"Aborted: {source_arg} cannot be loaded ({src.errors.get(src.page_path)}).")
    else:
        file = pathlib.Path(source_arg)
        if not file.is_file():
            raise SystemExit(f"Aborted: {file} does not exist.")
        if root:
            site_root = pathlib.Path(root)
        else:
            site_root, score, total = find_root(file)
            notes.append(f"Site root: {shown(site_root)} (found by trying the page's folder and its parents: "
                         f"{score} of {total} root-absolute references exist there; --root DIR to set it)")
        src = LocalSource(file, site_root)
        data = file.read_bytes()
    page_text = data.decode("utf-8", "surrogateescape")
    if src.public is None:
        m = (re.search(r"""<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)""", page_text, re.I)
             or re.search(r"""<meta[^>]*property=["']og:url["'][^>]*content=["']([^"']+)""", page_text, re.I))
        if m and re.match(r"https?://", m.group(1)):
            u = urllib.parse.urlsplit(m.group(1))
            src.public = f"{u.scheme}://{u.netloc}"
            src.hosts = {u.netloc.lower()}
            notes.append(f"Public site (for links to other pages): {src.public}, from the page's canonical link")

    stem = posixpath.basename(src.page_path.rstrip("/"))
    stem = posixpath.splitext(stem)[0] if stem and stem.lower() not in ("index.html", "index.htm") else posixpath.basename(posixpath.dirname(src.page_path.rstrip("/"))) or "page"
    name = slug(name or stem)
    out = deck / "demos" / name
    if out.exists():
        if not (out / MARK).exists() and not force:
            raise SystemExit(f"Aborted: {out} exists and was not made by demo_import (no {MARK}). "
                             "Choose another --name, or --force to replace it.")
    imp = Importer(src)
    page = imp.rewrite_page(page_text)
    imp.process()

    pname, config, how = choose_profile(profile, src, page_text)
    mapped = []
    if pname == "generic":
        config, mapped = generic_config(imp.css_texts, imp.html_attrs)
    if zoom:
        config = dict(config or {}, zoom=zoom)
    if config is not None:
        engine_rel = posixpath.relpath(engine_dir(deck).as_posix(), out.as_posix())
        page = inject(page, bridge(config, engine_rel))
    if not imp.icon and not re.search(r"""<link[^>]*rel=["']?[^"'>]*\bicon\b""", page, re.I):
        page = inject(page, '<link rel="icon" href="data:,">\n')

    replaced = 0
    if out.exists():
        replaced = sum(1 for p in out.rglob("*") if p.is_file())
        shutil.rmtree(out)
    out.mkdir(parents=True)
    (out / "index.html").write_bytes(page.encode("utf-8", "surrogateescape"))
    size = len(page.encode("utf-8", "surrogateescape"))
    for p in imp.order:
        dest = out / urllib.parse.unquote(p).lstrip("/")
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(imp.files[p]["data"])
        size += len(imp.files[p]["data"])

    snip = snippet(name, imp.keys)
    lines = [f"alexplain demo_import, {datetime.datetime.now():%Y-%m-%d %H:%M}",
             f"Source: {shown(src.label)}" + (f"  (site root {shown(src.root)})" if src.root else ""),
             *notes,
             f"Copy: demos/{name}/index.html plus {len(imp.order)} file(s), {size / 1024:.0f} kB"
             + (f"; replaced the previous import ({replaced} files)" if replaced else ""),
             "Re-import with the same --name replaces demos/{0}/ completely; the slide in index.html stays.".format(name)]

    def section(title, items):
        if items:
            lines.append("")
            lines.append(f"{title} ({len(items)}):")
            lines.extend("  " + i for i in items)

    section("Mirrored from the source site", [f"{p}   ({imp.files[p]['kind']}, from {imp.files[p]['from']})" for p in imp.order])
    section("Removed", [f"{w}: {what}" for w, what in imp.removed])
    section("JavaScript strings rewritten (heuristic, check these)", [f"{w}: {o!r} -> {n!r}" + (f"  [{note}]" if note else "") for w, o, n, note in imp.rewrites])
    section("Links to other pages, now absolute", [f"{w}: {o} -> {n}" for w, o, n in imp.links])
    section("Third-party hosts, not fetched (the copy loads them from the internet)",
            [f"{h}: {', '.join(sorted(ws))}" for h, ws in sorted(imp.external.items())])
    section("Unresolved, fix by hand if it matters", list(dict.fromkeys(f"{w}: {t!r}: {why}" for w, t, why in imp.unresolved)))
    lines.append("")
    if config is None:
        lines.append("Theme: no bridge (--profile none); the page keeps its own look in the deck.")
    else:
        lines.append(f"Theme: profile {pname} ({how})." + ("" if pname != "generic" else
                     " Mapped: " + ("; ".join(mapped) if mapped else "nothing but the colour scheme (no obviously named colour variables found)")))
        if config.get("only"):
            lines.append(f"  The page has no theme switch of its own, so it exists {config['only']} only: in a deck theme of the "
                         f"other polarity it takes the deck's {config['only']} colours.")
        if pname == "generic":
            lines.append("  For a better fit write a profile in engine/demo_profiles.json (see REFERENCE.md).")
    if imp.keys:
        lines.append("Keys: the page listens for arrow keys on the whole page, so the snippet has keys=\"demo\" (heuristic).")
    lines += ["", "Slide:", snip]
    if insert is not None:
        lines += ["", insert_slide(deck, name, snip, insert)]
    report = "\n".join(lines)
    (out / MARK).write_text(report + "\n", encoding="utf-8")
    if not quiet:
        print(report)
    return report


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if not stream.isatty():
            stream.reconfigure(encoding="utf-8", line_buffering=True)
    ap = argparse.ArgumentParser(description="Import a web page into this deck as a live demo (demos/NAME/)")
    ap.add_argument("source", nargs="?", help="address (https://...) or local HTML file (without: dialog)")
    ap.add_argument("--name", help="folder name under demos/ (default: the page's file name)")
    ap.add_argument("--root", help="local source: the site's root folder (default: found automatically)")
    ap.add_argument("--deck", type=pathlib.Path, help="deck folder (default: the one holding this engine)")
    ap.add_argument("--profile", help="theme profile by name, 'generic' or 'none' (default: matched automatically)")
    ap.add_argument("--insert", nargs="?", const="", metavar="AFTER",
                    help="also put the slide into index.html: after this slide id or number (default: after the last live slide)")
    ap.add_argument("--zoom", type=float, help="enlarge the page inside the deck, e.g. 1.5")
    ap.add_argument("--force", action="store_true", help="replace demos/NAME/ even if demo_import did not make it")
    a = ap.parse_args(argv)
    source = a.source or ask_source()
    if not source:
        print("Nothing chosen, nothing imported.")
        return
    run(source, a.deck or default_deck(), name=a.name, root=a.root, profile=a.profile, insert=a.insert, force=a.force, zoom=a.zoom)


if __name__ == "__main__":
    main()
