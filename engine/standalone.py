"""Builds a single HTML file of an alexplain deck that runs from a double click
(file://) in Chrome or Edge: no server, no network, no folder next to it.

    python standalone.py [DECK_FOLDER] [--out DIR] [--name NAME] [--max-inline-mb 100] [--keep-comments]

Without arguments (Run button) it builds the deck that holds this engine copy
into export/<deck folder name>.html inside the deck folder. In the framework
repo that is examples/tour.

For conferences that take a file instead of the speaker's laptop. The one
build step alexplain has, once per talk; the engine itself stays unbuilt.
What the file can and cannot do: engine/REFERENCE.md, "Single file".

  * The engine's ES modules become one classic script (module scripts do not
    load from file://). The engine is not changed: it reads the mark
    <html data-ax-standalone> this build sets (no ?edit, no E, no Shift+T, no
    ?skin=, one skin), and nothing in its source is rewritten.
  * alexplain.css, the skin, KaTeX and every font go in as data URLs.
  * Every file the deck names (pictures, data, colormaps, sounds, demo pages
    with what they use) goes into one table in the page. A small runtime
    answers fetch() from it, hands pictures to the page as data URLs (a blob:
    picture would taint the canvas of grade and ambient under file://) and
    loads demos as srcdoc frames, which share the deck's origin, so the theme
    bridge and the key hand-off keep working.
  * HTML comments (the speaker notes) are removed, unless --keep-comments.
    Backup slides stay.

Standard library only.
"""
import argparse
import base64
import json
import os
import re
import sys
import time
from pathlib import Path, PurePosixPath
from urllib.parse import unquote

ENGINE = Path(__file__).resolve().parent
EXCLUDE = ('edit.js',)    # ?edit is off in the file; the overview module is not bundled
MIME = {
    '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv', '.tsv': 'text/tab-separated-values',
    '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
    '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
}
TEXT_TYPES = ('text/', 'application/json', 'image/svg+xml')


class BuildError(Exception):
    pass


def default_deck():
    deck = ENGINE.parent
    if (deck / 'index.html').exists():
        return deck
    return ENGINE.parent / 'examples' / 'tour'   # framework repo


def mime_of(p):
    return MIME.get(Path(p).suffix.lower(), 'application/octet-stream')


def category(p):
    m = mime_of(p)
    if m.startswith('font/'):
        return 'fonts'
    if m.startswith('image/'):
        return 'images'
    if m.startswith(('audio/', 'video/')):
        return 'media'
    if m == 'text/html':
        return 'demos'
    if m == 'text/css':
        return 'css'
    return 'data'


def data_url(p):
    return f'data:{mime_of(p)};base64,' + base64.b64encode(p.read_bytes()).decode('ascii')


def rel(path, root):
    """POSIX path of path relative to root (may start with ../)."""
    return PurePosixPath(os.path.relpath(path, root).replace('\\', '/')).as_posix()


def local_file(value, base_dir):
    """The local file a relative URL names, or None (absolute URLs, data:, #, missing)."""
    v = (value or '').strip()
    if not v or re.match(r'^[a-zA-Z][\w+.-]*:', v) or v.startswith(('#', '//', '/')):
        return None
    v = v.split('#', 1)[0].split('?', 1)[0]
    if not v:
        return None
    p = (base_dir / unquote(v)).resolve()
    return p if p.is_file() else None


def script_safe(js):
    """JS text that can sit in an inline <script> (no </script, <script, <!--)."""
    js = re.sub(r'</(script)', r'\\x3C/\1', js, flags=re.I)
    js = re.sub(r'<(script)', r'\\x3C\1', js, flags=re.I)
    return js.replace('<!--', '\\x3C!--')


def json_safe(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')


def html_attr(v):
    return v.replace('&', '&amp;').replace('"', '&quot;')


class Stats:
    """Bytes per category (as read from disk), for the report."""

    def __init__(self):
        self.raw = {}
        self.files = {}

    def add(self, cat, n, p=None):
        self.raw[cat] = self.raw.get(cat, 0) + n
        if p is not None:
            self.files[str(p)] = n


# --- CSS ------------------------------------------------------------------------

CSS_URL = re.compile(r'url\(\s*([\'"]?)([^\'")]+)\1\s*\)')
CSS_IMPORT = re.compile(r'@import\s+(?:url\(\s*)?([\'"])([^\'"]+)\1\s*\)?\s*;')


def inline_css(css, base_dir, stats, seen=None):
    """CSS with local @import inlined and every local url() as a data URL."""
    seen = seen if seen is not None else set()

    def imp(m):
        p = local_file(m.group(2), base_dir)
        if not p or p in seen:
            return m.group(0)
        seen.add(p)
        return inline_css(p.read_text('utf-8'), p.parent, stats, seen)

    def url(m):
        p = local_file(m.group(2), base_dir)
        if not p:
            return m.group(0)
        stats.add(category(p), p.stat().st_size, p)
        return f'url("{data_url(p)}")'

    return CSS_URL.sub(url, CSS_IMPORT.sub(imp, css))


# --- ES modules to one classic script -----------------------------------------------

IMPORT_STMT = re.compile(
    r'''^[ \t]*import\s+(?P<what>\{[^}]*\}|\*\s+as\s+[\w$]+|[\w$]+(?:\s*,\s*\{[^}]*\})?)\s*from\s*(?P<q>['"])(?P<spec>[^'"]+)(?P=q)[ \t]*;?''',
    re.M)
IMPORT_BARE = re.compile(r'''^[ \t]*import\s*(?P<q>['"])(?P<spec>[^'"]+)(?P=q)[ \t]*;?''', re.M)
LITERAL_DYN = re.compile(r'(?<![\w$.])import\s*\(\s*([\'"])([^\'"]+)\1\s*\)')
DYN_IMPORT = re.compile(r'(?<![\w$.])import\s*\(')
META_URL = re.compile(r'\bimport\.meta\.url\b')
EXPORT_DECL = re.compile(r'^([ \t]*)export\s+(?=(?:async\s+)?function\b|class\b|const\b|let\b|var\b)', re.M)
DECL_NAME = re.compile(r'(?:async\s+)?function\s*\*?\s*([\w$]+)|class\s+([\w$]+)|(?:const|let|var)\s+([\w$]+)')
EXPORT_LIST = re.compile(r'^[ \t]*export\s*\{([^}]*)\}\s*(from\s*[\'"][^\'"]+[\'"])?\s*;?', re.M)
EXPORT_DEFAULT = re.compile(r'^([ \t]*)export\s+default\s+', re.M)


def braces(what):
    """{ a, b as c } of an import as a destructuring pattern { a, b: c }."""
    out = []
    for part in what.strip()[1:-1].split(','):
        part = part.strip()
        if not part:
            continue
        if ' as ' in part:
            a, b = [s.strip() for s in part.split(' as ')]
            out.append(f'{a}: {b}')
        else:
            out.append(part)
    return '{ ' + ', '.join(out) + ' }'


class Bundler:
    """An ES module graph as one classic script with a small registry. Keys are
    paths relative to root (the deck folder). At run time the registry resolves
    keys against the page, so import.meta.url and import() with a computed URL
    (the fx modules) still work. Handles the forms the engine uses: named,
    namespace and default imports, export declarations, export lists, export
    default; a form it does not know stops the build."""

    def __init__(self, root, import_map=None, exclude=()):
        self.root = root
        self.import_map = import_map or {}
        self.exclude = set(exclude)
        self.mods = {}
        self.order = []
        self.dropped = set()

    def resolve(self, spec, from_dir):
        if spec in self.import_map:
            return self.import_map[spec]
        if spec.startswith(('./', '../', '/')):
            return (from_dir / spec).resolve()
        raise BuildError(f'bare module specifier {spec!r} without an import map entry')

    def add(self, path, stack=(), source=None):
        """Adds the module at path; with source, that text stands for it (an
        inline module: path only names it, nothing is read or written)."""
        path = Path(path).resolve()
        key = rel(path, self.root)
        if key in self.mods:
            return key
        if source is None and not path.is_file():
            raise BuildError(f'module {key} is missing')
        self.mods[key] = None   # against re-entry (cycles are fine: the registry caches)
        src = path.read_text('utf-8') if source is None else source

        def req(spec):
            return f'__req({json.dumps(self.add(self.resolve(spec, path.parent), stack + (key,)))})'

        def static_import(m):
            what, r = m.group('what').strip(), req(m.group('spec'))
            if what.startswith('{'):
                return f'const {braces(what)} = {r};'
            if what.startswith('*'):
                return f'const {what.split()[-1]} = {r};'
            if ',' in what:
                dflt, rest = what.split(',', 1)
                return f'const {dflt.strip()} = {r}.default, {braces(rest.strip())} = {r};'
            return f'const {what} = {r}.default;'

        src = IMPORT_STMT.sub(static_import, src)
        src = IMPORT_BARE.sub(lambda m: req(m.group('spec')) + ';', src)
        # import('./literal.js') is bundled (unless excluded); every import(
        # goes through the registry, which also serves computed URLs.
        for m in LITERAL_DYN.finditer(src):
            try:
                dep = self.resolve(m.group(2), path.parent)
            except BuildError:
                continue
            if dep.name in self.exclude or rel(dep, self.root) in self.exclude:
                self.dropped.add(rel(dep, self.root))
                continue
            self.add(dep, stack + (key,))
        src = DYN_IMPORT.sub(f'__ax.dyn({json.dumps(key)}, ', src)
        src = META_URL.sub(f'__ax.url({json.dumps(key)})', src)

        names = []
        text = src

        def decl(m):
            d = DECL_NAME.match(text[m.end():m.end() + 200])
            if not d:
                raise BuildError(f'{key}: unsupported export near {text[m.end():m.end() + 60]!r}')
            names.append((d.group(1) or d.group(2) or d.group(3),) * 2)
            return m.group(1)

        src = EXPORT_DECL.sub(decl, src)

        def elist(m):
            if m.group(2):
                raise BuildError(f'{key}: "export {{...}} from" is not supported')
            for part in m.group(1).split(','):
                part = part.strip()
                if part:
                    local, _, exported = part.partition(' as ')
                    names.append(((exported or local).strip(), local.strip()))
            return ''

        src = EXPORT_LIST.sub(elist, src)
        if EXPORT_DEFAULT.search(src):
            src = EXPORT_DEFAULT.sub(r'\1const __default = ', src, count=1)
            names.append(('default', '__default'))
        if re.search(r'^\s*export\b', src, re.M):
            raise BuildError(f'{key}: an export the bundler does not understand')
        exports = ', '.join(f'{json.dumps(e)}: {loc}' for e, loc in names)
        self.mods[key] = src + f'\nreturn {{ {exports} }};'
        self.order.append(key)
        return key

    def output(self, registry, run=()):
        parts = ['(function (__ax) {\n"use strict";\n__ax.define({\n']
        for key in self.order:
            parts.append(f'{json.dumps(key)}: function (__req) {{\n{self.mods[key]}\n}},\n')
        parts.append('});\n')
        parts += [f'__ax.require({json.dumps(k)});\n' for k in run]
        parts.append(f'}})({registry});\n')
        return script_safe(''.join(parts))


# --- Runtime of the deck page -------------------------------------------------------

RUNTIME = r'''
(function () {
  'use strict';
  var tableEl = document.getElementById('ax-standalone-files');
  var files = tableEl ? JSON.parse(tableEl.textContent) : {};   // key -> [mime, 't'|'b', text or base64]
  if (tableEl) tableEl.remove();
  var base = document.baseURI;
  var abs = function (u, b) { try { return new URL(u, b || base).href.split('#')[0].split('?')[0]; } catch (e) { return null; } };
  var byUrl = new Map();
  Object.keys(files).forEach(function (k) { byUrl.set(abs(k), k); });
  function keyOf(u, b) { var a = abs(u, b); return a && byUrl.has(a) ? byUrl.get(a) : null; }
  function bytes(key) {
    var f = files[key];
    if (f[1] === 't') return f[2];
    var s = atob(f[2]), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  function blobOf(key) { return new Blob([bytes(key)], { type: files[key][0] }); }
  var blobs = new Map(), dataUrls = new Map();
  function blobUrl(key) {
    if (!blobs.has(key)) blobs.set(key, URL.createObjectURL(blobOf(key)));
    return blobs.get(key);
  }
  // Pictures as data URLs: under file:// a blob: picture taints a canvas
  // (grade and ambient read pixels), a data: one does not.
  function dataUrl(key) {
    if (!dataUrls.has(key)) {
      var f = files[key];
      dataUrls.set(key, f[1] === 't' ? 'data:' + f[0] + ';charset=utf-8,' + encodeURIComponent(f[2]) : 'data:' + f[0] + ';base64,' + f[2]);
    }
    return dataUrls.get(key);
  }
  function asset(u) { var k = keyOf(u); return !k ? u : /^image\//.test(files[k][0]) ? dataUrl(k) : blobUrl(k); }

  // fetch() of a file in the table is answered from memory.
  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : input && input.url;
    var k = u ? keyOf(String(u)) : null;
    if (!k) return realFetch(input, init);
    var head = init && String(init.method || '').toUpperCase() === 'HEAD';
    return Promise.resolve(new Response(head ? null : blobOf(k), { status: 200, headers: { 'Content-Type': files[k][0] } }));
  };

  // A demo page as a srcdoc document: it shares the deck's origin (a blob:
  // or file: frame does not under file://), so the theme bridge and the keys
  // work. The demo runtime restores the #hash of src.
  function load(iframe, src) {
    src = String(src || '');
    var k = keyOf(src), i = src.indexOf('#');
    iframe.srcdoc = String(bytes(k)).replace('"__AX_DEMO_URL__"', JSON.stringify(abs(k)))
      .replace('"__AX_DECK_URL__"', JSON.stringify(abs('./'))).replace('"__AX_DEMO_HASH__"', JSON.stringify(i >= 0 ? src.slice(i) : ''));
  }
  // Stylesheets the engine links at run time (skin, KaTeX, fx) and demo
  // frames: the property setters map files of the table.
  function hook(proto, prop, map) {
    var d = Object.getOwnPropertyDescriptor(proto, prop);
    Object.defineProperty(proto, prop, { configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { var r = map(this, String(v)); if (r !== undefined) d.set.call(this, r); } });
  }
  hook(HTMLLinkElement.prototype, 'href', function (el, v) { return asset(v); });
  hook(HTMLIFrameElement.prototype, 'src', function (el, v) {
    var k = keyOf(v);
    if (!k || files[k][0] !== 'text/html') return v;
    load(el, v);
  });

  // Module registry of the bundled engine.
  var defs = {}, cache = {};
  function url(key) { return new URL(key, base).href; }
  function require(key) {
    if (!(key in cache)) {
      if (!defs[key]) throw new Error('alexplain standalone: module ' + key + ' is not in the file');
      cache[key] = null;
      cache[key] = defs[key](require);
    }
    return cache[key];
  }
  function dyn(from, spec) {
    try {
      var a = new URL(spec, url(from)).href;
      var key = Object.keys(defs).find(function (k) { return url(k) === a; });
      if (key) return Promise.resolve().then(function () { return require(key); });
    } catch (e) {}
    return Promise.reject(new TypeError('alexplain standalone: module not in the file: ' + spec));
  }

  // Attributes that name files, swapped before the engine starts.
  document.querySelectorAll('[data-sa-src],[data-sa-poster]').forEach(function (el) {
    ['src', 'poster'].forEach(function (a) {
      var v = el.getAttribute('data-sa-' + a);
      if (v === null) return;
      el.removeAttribute('data-sa-' + a);
      el.setAttribute(a, asset(v));
    });
  });
  document.querySelectorAll('[still],slide[sound],slide[texture]').forEach(function (el) {
    ['still', 'sound', 'texture'].forEach(function (a) {
      var v = el.getAttribute(a);
      if (v && keyOf(v)) el.setAttribute(a, asset(v));
    });
  });
  var deck = document.querySelector('deck[sans-src]');
  if (deck) deck.setAttribute('sans-src', deck.getAttribute('sans-src').split(',').map(function (part) {
    var w = part.trim().split(/\s+/);
    if (w[0] && keyOf(w[0])) w[0] = asset(w[0]);
    return w.join(' ');
  }).join(', '));

  window.__axStandalone = {
    files: files, keyOf: keyOf, bytes: bytes, url: url, dyn: dyn, require: require,
    define: function (d) { Object.keys(d).forEach(function (k) { defs[k] = d[k]; }); },
  };
})();
'''

# First script of every demo page (a srcdoc frame of the deck). The deck fills
# in the three placeholders. fetch, XHR and workers read the deck's table (same
# origin, so parent.__axStandalone is readable).
DEMO_RUNTIME = r'''
(function () {
  'use strict';
  var DEMO = "__AX_DEMO_URL__", DECK = "__AX_DECK_URL__", HASH = "__AX_DEMO_HASH__";
  if (HASH && location.hash !== HASH) { try { history.replaceState(history.state, '', location.href.split('#')[0] + HASH); } catch (e) {} }
  var sa = null;
  try { sa = window.parent && window.parent.__axStandalone; } catch (e) { sa = null; }
  var keyOf = function (u) { try { return sa ? sa.keyOf(new URL(u, DEMO).href) : null; } catch (e) { return null; } };
  var blob = function (k) { return new Blob([sa.bytes(k)], { type: sa.files[k][0] }); };
  window.__axDemo = { url: function (key) { return new URL(key, DECK).href; } };
  if (!sa) return;
  var realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : input && input.url;
    var k = u ? keyOf(String(u)) : null;
    if (!k) return realFetch(input, init);
    return Promise.resolve(new Response(blob(k), { status: 200, headers: { 'Content-Type': sa.files[k][0] } }));
  };
  var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) {
    var k = keyOf(String(u)), args = Array.prototype.slice.call(arguments);
    if (k) args[1] = URL.createObjectURL(blob(k));
    return open.apply(this, args);
  };
  // A worker gets its script and what it importScripts() or fetch()es from the table.
  var RealWorker = window.Worker;
  if (RealWorker) window.Worker = function (u, opts) {
    var k = keyOf(String(u));
    if (!k) return new RealWorker(u, opts);
    var table = {};
    Object.keys(sa.files).forEach(function (key) { if (sa.files[key][1] === 't') table[new URL(key, DECK).href] = sa.files[key]; });
    var pre = '(function(){var T=' + JSON.stringify(table) + ',B=' + JSON.stringify(new URL(String(u), DEMO).href) + ';'
      + 'var r=function(u){try{return new URL(u,B).href}catch(e){return null}};'
      + 'var b=function(x){return URL.createObjectURL(new Blob([x[2]],{type:x[0]}))};'
      + 'var I=self.importScripts;self.importScripts=function(){I.apply(self,Array.prototype.map.call(arguments,function(u){var x=T[r(u)];return x?b(x):u}))};'
      + 'var F=self.fetch;self.fetch=function(u,i){var x=T[r(String(u&&u.url||u))];return x?Promise.resolve(new Response(new Blob([x[2]],{type:x[0]}))):F(u,i)};'
      + '})();\n';
    return new RealWorker(URL.createObjectURL(new Blob([pre + sa.bytes(k)], { type: 'text/javascript' })), opts);
  };
})();
'''

# Registry for the module scripts of a demo page (bundled like the engine).
DEMO_MODULES = r'''
(function () {
  var defs = {}, cache = {};
  function req(k) { if (!(k in cache)) { cache[k] = null; cache[k] = defs[k](req); } return cache[k]; }
  window.__axDemoModules = {
    url: window.__axDemo.url,
    dyn: function (from, spec) {
      try {
        var a = new URL(spec, window.__axDemo.url(from)).href;
        var k = Object.keys(defs).find(function (k) { return window.__axDemo.url(k) === a; });
        if (k) return Promise.resolve().then(function () { return req(k); });
      } catch (e) {}
      return import(spec);
    },
    define: function (d) { Object.keys(d).forEach(function (k) { defs[k] = d[k]; }); },
    require: req,
  };
})();
'''


# --- HTML ---------------------------------------------------------------------------

TAG = re.compile(r'<(?P<name>[a-zA-Z][\w-]*)(?P<attrs>(?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|\'[^\']*\'|[^\s>]+))?)*)\s*(?P<close>/?)>', re.S)
ATTR = re.compile(r'([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+)))?')
RAW = re.compile(r'(<(script|style|textarea)\b.*?</\2\s*>)', re.S | re.I)


def attrs_of(s):
    return {m.group(1).lower(): next((g for g in m.groups()[1:] if g is not None), '') for m in ATTR.finditer(s)}


def outside_raw(html, fn):
    """fn applied to the HTML outside <script>, <style> and <textarea> elements."""
    parts = RAW.split(html)
    return ''.join(p if k % 3 == 1 else fn(p) for k, p in enumerate(parts) if k % 3 != 2)


def strip_comments(html):
    """HTML without comments (outside script/style/textarea); returns (html, count)."""
    n = [0]

    def strip(part):
        n[0] += len(re.findall(r'<!--.*?-->', part, flags=re.S))
        # A comment on lines of its own goes with them; inside a line only
        # the comment goes (the spaces around it may separate words).
        part = re.sub(r'^[ \t]*<!--(?:(?!-->).)*-->[ \t]*\r?\n', '', part, flags=re.S | re.M)
        return re.sub(r'<!--.*?-->', '', part, flags=re.S)

    return outside_raw(html, strip), n[0]


class FileTable:
    """The files that go into the page: key (path relative to the deck) -> [mime, kind, payload]."""

    def __init__(self, root, stats):
        self.root = root
        self.stats = stats
        self.entries = {}

    def add(self, p, cat=None, text=None, mime=None, force=False):
        key = rel(p, self.root)
        if key in self.entries and not force:
            return key
        mime = mime or mime_of(p)
        if text is None and mime.startswith(TEXT_TYPES):
            text = p.read_text('utf-8')
        if text is not None:
            self.entries[key] = [mime, 't', text]
            n = len(text.encode('utf-8'))
        else:
            b = p.read_bytes()
            self.entries[key] = [mime, 'b', base64.b64encode(b).decode('ascii')]
            n = len(b)
        self.stats.add(cat or category(p), n, p)
        return key


def build_demo(path, root, table, stats, keep_comments, warn):
    """A demo page with its stylesheets, classic scripts and pictures inlined,
    its module scripts bundled, and the demo runtime first in <head>."""
    html = path.read_text('utf-8')
    d = path.parent
    import_map = {}
    modules = []   # Path, or (text,) of an inline module

    def importmap(m):
        try:
            spec = json.loads(m.group(2))
        except ValueError:
            warn(f'demo {rel(path, root)}: the import map is not JSON; left alone')
            return m.group(0)
        for k, v in (spec.get('imports') or {}).items():
            if p := local_file(v, d):
                import_map[k] = p
        return ''

    html = re.sub(r'<script\b([^>]*\btype\s*=\s*["\']?importmap["\']?[^>]*)>(.*?)</script>', importmap, html, flags=re.S | re.I)

    def script(m):
        a = attrs_of(m.group(1))
        typ = a.get('type', '').lower()
        p = local_file(a.get('src'), d) if 'src' in a else None
        if typ == 'module':
            if 'src' in a and not p:
                return m.group(0)
            modules.append(p or (m.group(2),))
            return ''
        if typ not in ('', 'text/javascript', 'application/javascript') or not p:
            return m.group(0)
        stats.add('demos', p.stat().st_size, p)
        return '<script>' + script_safe(p.read_text('utf-8')) + '</script>'

    html = re.sub(r'<script\b([^>]*)>(.*?)</script>', script, html, flags=re.S | re.I)

    def link(m):
        a = attrs_of(m.group(0)[5:-1])
        p = local_file(a.get('href'), d)
        if 'stylesheet' not in a.get('rel', '').lower() or not p:
            return m.group(0)
        stats.add('demos', p.stat().st_size, p)
        return '<style>' + inline_css(p.read_text('utf-8'), p.parent, stats).replace('</style', '<\\/style') + '</style>'

    html = re.sub(r'<link\b[^>]*>', link, html, flags=re.I)
    html = re.sub(r'(<style\b[^>]*>)(.*?)(</style>)', lambda m: m.group(1) + inline_css(m.group(2), d, stats) + m.group(3), html, flags=re.S | re.I)

    def attr_url(m):
        name, q, v = m.group(1), m.group(2), m.group(3)
        if name.strip().lower() == 'href' and not re.search(r'\.(svg|png|jpe?g|webp|gif|avif)$', v, re.I):
            return m.group(0)
        p = local_file(v, d)
        if not p:
            return m.group(0)
        stats.add(category(p), p.stat().st_size, p)
        return f'{name}={q}{data_url(p)}{q}'

    def attrs(part):
        part = re.sub(r'(\s(?:src|poster|href))\s*=\s*(["\'])([^"\']*)\2', attr_url, part, flags=re.I)
        return re.sub(r'(\sstyle\s*=\s*")([^"]*)(")', lambda m: m.group(1) + inline_css(m.group(2), d, stats) + m.group(3), part)

    html = outside_raw(html, attrs)

    # Module scripts: one classic script at the end of <body> (module scripts
    # are deferred, so they run after the classic ones there too).
    if modules:
        b = Bundler(root, import_map=import_map)
        keys = []
        for i, m in enumerate(modules):
            if isinstance(m, Path):
                keys.append(b.add(m))
                continue
            # A name beside the page, so its imports resolve from there; the
            # file itself never exists.
            keys.append(b.add(d / f'__inline_module_{i}.js', source=m[0]))
        stats.add('demos', sum(len(s or '') for s in b.mods.values()))
        tail = (f'<script>{script_safe(DEMO_MODULES)}</script>'
                f'<script>{b.output("window.__axDemoModules", run=keys)}</script>')
        i = html.lower().rfind('</body>')
        html = html[:i] + tail + html[i:] if i >= 0 else html + tail

    if not keep_comments:
        html, _ = strip_comments(html)
    rt = f'<script>{script_safe(DEMO_RUNTIME)}</script>'
    m = re.search(r'<head\b[^>]*>', html, re.I)
    html = html[:m.end()] + rt + html[m.end():] if m else rt + html
    # Files the page may load at run time (data, JSON, workers): its folder, text only.
    for p in sorted(d.rglob('*')):
        if p.is_file() and p != path and not p.name.startswith('.') and '__pycache__' not in p.parts \
                and mime_of(p).startswith(TEXT_TYPES) and p.stat().st_size < 5_000_000:
            table.add(p, cat='demos')
    return html


# --- The deck -----------------------------------------------------------------------

FILE_ATTRS = ('src', 'poster', 'still', 'sound', 'texture', 'cmap', 'sans-src', 'href', 'style')


def build(deck_dir, out_file, keep_comments=False, max_mb=100.0, log=print):
    """Builds out_file from deck_dir/index.html; returns a report (dict).
    Raises BuildError on anything the file could not do right."""
    t0 = time.time()
    deck_dir = Path(deck_dir).resolve()
    index = deck_dir / 'index.html'
    if not index.exists():
        raise BuildError(f'{deck_dir} contains no index.html')
    html = index.read_text('utf-8')
    stats = Stats()
    table = FileTable(deck_dir, stats)
    warnings = []

    def warn(msg):
        warnings.append(msg)
        log('warning: ' + msg)

    # The engine, from its module script tag.
    m = re.search(r'<script\b[^>]*type\s*=\s*["\']module["\'][^>]*src\s*=\s*["\']([^"\']*alexplain\.js)["\'][^>]*>\s*</script>[ \t]*\n?', html, re.I)
    entry = local_file(m.group(1), deck_dir) if m else None
    if not entry:
        raise BuildError('index.html has no <script type="module" src=".../alexplain.js"> that names an existing file')
    engine = entry.parent
    html = html[:m.start()] + html[m.end():]
    if re.search(r'<script\b[^>]*type\s*=\s*["\']?module', html, re.I):
        raise BuildError('index.html has a module script besides the engine; the build bundles only the engine')
    version = (engine / 'VERSION').read_text().strip() if (engine / 'VERSION').exists() else '?'
    deck_js = engine / 'deck.js'
    if not deck_js.exists() or 'data-ax-standalone' not in deck_js.read_text('utf-8'):
        raise BuildError(f'the engine copy in {engine} predates the single file (no data-ax-standalone in deck.js); '
                         'update it first: python update_deck.py DECK_FOLDER in the alexplain repo')

    deck_m = re.search(r'<deck\b([^>]*)>', html)
    if not deck_m:
        raise BuildError('index.html has no <deck>')
    deck_attrs = attrs_of(deck_m.group(1))
    skin = deck_attrs.get('skin', '').strip()
    has_tex = bool(re.search(r'<tex\b', RAW.sub('', html)))
    # [write]: its module and glyph outlines (about 0.2 MB a cut) only for a deck that writes.
    has_write = bool(re.search(r'<[a-z][\w-]*\b[^>]*?\swrite(?=[\s=/>])', RAW.sub('', html), re.I))

    # <icon>: the installed set (engine/extras/icons.js) only for a deck with an icon, and only if there is one.
    has_icons = bool(re.search(r'<icon\b', RAW.sub('', html))) and (engine / 'extras' / 'icons.js').is_file()

    # The mark the engine reads: one skin, no ?edit, no E, no Shift+T, no ?skin=.
    html, n = re.subn(r'<html\b', '<html data-ax-standalone', html, count=1, flags=re.I)
    if not n:
        raise BuildError('index.html has no <html> element')

    # JavaScript: the engine (KaTeX only for a deck with formulas), fx modules.
    bundler = Bundler(deck_dir, exclude=EXCLUDE + (() if has_tex else ('tex.js',)) + (() if has_write else ('write.js',))
                       + (() if has_icons else ('extras/icons.js', rel(engine / 'extras' / 'icons.js', deck_dir))))
    entry_key = bundler.add(entry)
    # Texture kinds of engine/textures/ and engine/extras/textures/ (texture.js imports them by a computed name).
    for p in sorted((engine / 'textures').glob('*.js')) + sorted((engine / 'extras' / 'textures').glob('*.js')):
        bundler.add(p)
    for fx in re.split(r'[\s,]+', deck_attrs.get('fx', '').strip()):
        if not fx:
            continue
        p = local_file(fx, deck_dir) if ('/' in fx or re.search(r'\.m?js$', fx)) else engine / 'fx' / f'{fx}.js'
        if not p or not p.exists():
            raise BuildError(f'<deck fx="{fx}">: module not found')
        bundler.add(p)
        css = p.with_suffix('.css')
        if css.exists():
            table.add(css, cat='css', text=inline_css(css.read_text('utf-8'), css.parent, stats))
    if has_tex and not any(k.endswith('vendor/katex/katex.mjs') for k in bundler.order):
        raise BuildError('the deck has <tex>, but KaTeX was not bundled (engine/tex.js must import it by a literal path)')
    js = bundler.output('window.__axStandalone', run=[entry_key])
    for k in bundler.order:
        stats.add('katex' if '/katex/' in k else 'engine', len(bundler.mods[k].encode('utf-8')))

    # CSS: linked stylesheets inline; the skin and KaTeX's CSS in the table
    # (the engine links them, the runtime hands them over).
    def css_link(mm):
        a = attrs_of(mm.group(0)[5:-1])
        p = local_file(a.get('href'), deck_dir)
        if 'stylesheet' not in a.get('rel', '').lower() or not p:
            return mm.group(0)
        stats.add('css', p.stat().st_size, p)
        return '<style>' + inline_css(p.read_text('utf-8'), p.parent, stats).replace('</style', '<\\/style') + '</style>'

    html = re.sub(r'<link\b[^>]*>', css_link, html, flags=re.I)
    html = re.sub(r'(<style\b[^>]*>)(.*?)(</style>)', lambda mm: mm.group(1) + inline_css(mm.group(2), deck_dir, stats) + mm.group(3), html, flags=re.S | re.I)
    if skin and skin != 'slate':
        # A name is its file without -dark/-light (paper-light lives in paper.css, core/skins.js).
        stem = re.sub(r'-(dark|light)$', '', skin)
        sp = local_file(skin, deck_dir) if ('/' in skin or skin.endswith('.css')) else engine / 'skins' / f'{stem}.css'
        if sp and not sp.exists() and not ('/' in skin or skin.endswith('.css')):
            sp = engine / 'extras' / 'skins' / f'{stem}.css'   # a skin of the extras (see REFERENCE.md, Extras)
        if not sp or not sp.exists():
            raise BuildError(f'<deck skin="{skin}">: stylesheet not found')
        table.add(sp, cat='css', text=inline_css(sp.read_text('utf-8'), sp.parent, stats))
    if has_tex:
        kc = engine / 'vendor' / 'katex' / 'katex.min.css'
        table.add(kc, cat='css', text=inline_css(kc.read_text('utf-8'), kc.parent, stats))

    # Files the deck names. src/poster of elements the browser loads by itself
    # become data-sa-*, so nothing is requested before the runtime swaps them.
    def tag(mm):
        name, attrs = mm.group('name').lower(), mm.group('attrs')
        if not attrs:
            return mm.group(0)

        def one(am):
            an, q, v = am.group(1), am.group(2), am.group(3)
            low = an.lower()
            if low not in FILE_ATTRS:
                return am.group(0)
            if low == 'style':
                return f'{an}={q}{inline_css(v, deck_dir, stats)}{q}'
            if low == 'href':
                if name == 'a' and local_file(v, deck_dir):
                    warn(f'<a href="{v}">: a local file; the link will not work in the single file')
                if name not in ('image', 'use'):
                    return am.group(0)
            if low == 'sans-src':
                for part in v.split(','):
                    w = part.strip().split()
                    if w and (p := local_file(w[0], deck_dir)):
                        table.add(p, cat='fonts')
                return am.group(0)
            p = local_file(v, deck_dir)
            if not p:
                return am.group(0)
            if name == 'demo' and low == 'src':
                text = build_demo(p, deck_dir, table, stats, keep_comments, warn)
                table.add(p, cat='demos', text=text, mime='text/html', force=True)
                return am.group(0)
            if mime_of(p).startswith('video/'):
                warn(f'{rel(p, deck_dir)}: a video ({p.stat().st_size / 1e6:.1f} MB) in the file; better hand it in separately')
            table.add(p)
            if low in ('src', 'poster') and name not in ('data', 'player', 'demo'):
                return f'data-sa-{low}={q}{v}{q}'
            if low == 'href':
                return f'{an}={q}{data_url(p)}{q}'
            return am.group(0)

        new = re.sub(r'([^\s=>/]+)\s*=\s*(["\'])(.*?)\2', one, attrs, flags=re.S)
        return f'<{mm.group("name")}{new}{mm.group("close")}>'

    body = html.find('<body')
    html = html[:body] + outside_raw(html[body:], lambda part: TAG.sub(tag, part))

    # HTML comments are the speaker notes: they do not go to the organisers.
    comments = 0
    if not keep_comments:
        html, comments = strip_comments(html)

    generator = f'<meta name="generator" content="alexplain {html_attr(version)} engine/standalone.py, {time.strftime("%Y-%m-%d %H:%M")}">\n'
    html = re.sub(r'(<head\b[^>]*>[ \t]*\n?)', lambda mm: mm.group(1) + generator, html, count=1, flags=re.I)
    tail = (f'<script type="application/json" id="ax-standalone-files">{json_safe(table.entries)}</script>\n'
            f'<script>{script_safe(RUNTIME)}</script>\n<script>{js}</script>\n')
    i = html.lower().rfind('</body>')
    html = html[:i] + tail + html[i:] if i >= 0 else html + tail

    data = html.encode('utf-8')
    if len(data) > max_mb * 1e6:
        big = sorted(stats.files.items(), key=lambda kv: -kv[1])[:5]
        raise BuildError(f'the file would be {len(data) / 1e6:.0f} MB, more than --max-inline-mb {max_mb:g}. '
                         'Large files: ' + ', '.join(f'{rel(Path(f), deck_dir)} ({n / 1e6:.1f} MB)' for f, n in big)
                         + '. Shrink them (a video belongs outside the file), or raise the limit; '
                         'above about 100 MB a file loads slowly and needs a lot of memory.')
    out_file = Path(out_file)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    out_file.write_bytes(data)
    return {
        'deck': str(deck_dir), 'out': str(out_file), 'engine': version, 'bytes': len(data),
        'raw_by_category': dict(sorted(stats.raw.items())), 'modules': len(bundler.order),
        'files_in_table': len(table.entries), 'comments_stripped': comments, 'skin': skin or 'slate',
        'formulas': has_tex, 'not_bundled': sorted(bundler.dropped), 'warnings': warnings,
        'seconds': round(time.time() - t0, 2),
    }


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8', errors='replace', line_buffering=True)
    ap = argparse.ArgumentParser(description='Build a single HTML file of an alexplain deck that runs from a double click (file://).')
    ap.add_argument('deck', nargs='?', type=Path, default=None, help='deck folder (default: the one holding this engine)')
    ap.add_argument('--out', type=Path, help='output folder (default: export/ in the deck folder)')
    ap.add_argument('--name', help='file name without .html (default: the deck folder name)')
    ap.add_argument('--max-inline-mb', type=float, default=100.0, help='stop if the file would be larger (default 100)')
    ap.add_argument('--keep-comments', action='store_true', help='keep HTML comments, i.e. speaker notes (default: removed)')
    ap.add_argument('--json', action='store_true', help='print the report as JSON')
    a = ap.parse_args(argv)
    deck = (a.deck or default_deck()).resolve()
    out = (a.out or deck / 'export') / f'{a.name or deck.name}.html'
    try:
        r = build(deck, out, keep_comments=a.keep_comments, max_mb=a.max_inline_mb)
    except BuildError as e:
        print('Build failed: ' + str(e), file=sys.stderr)
        return 1
    if a.json:
        print(json.dumps(r, indent=2))
        return 0
    parts = ', '.join(f'{k} {v / 1e6:.2f}' for k, v in r['raw_by_category'].items())
    print(f"Single file: {r['out']}")
    print(f"  {r['bytes'] / 1e6:.1f} MB (MB read: {parts}); skin {r['skin']}, "
          f"{r['comments_stripped']} comments removed, {r['seconds']} s")
    print('  Open it with a double click in Chrome or Edge. The skin is fixed.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
