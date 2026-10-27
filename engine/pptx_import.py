"""Imports slides from a PowerPoint file (.pptx) as alexplain slides.

    python pptx_import.py SOURCE.pptx [--slides 3,5-7] [--deck FOLDER]
    python pptx_import.py SOURCE.pptx --list

Without arguments (Run button) a dialog asks for the .pptx. The target is the
deck that holds this engine copy (in the framework repo: tests/fixtures/pptx).

The result is a rough draft for reworking, not a finished deck:
  pptx-NAME.html          a deck with only the imported slides, for viewing
                          (python serve.py, then /pptx-NAME.html) and for
                          copying out into index.html
  assets/pptx-NAME/       images and chart data (CSV) from the file

Drawn shapes become inline SVG, colours become theme variables, text in shapes
becomes <foreignObject>, titles <h1>, text placeholders <p>/<ul>. Whatever cannot
be carried over is left as a hint in the result and in the output.
Standard library only. Author's view: REFERENCE.md, "Importing PowerPoint".
"""
import argparse
import colorsys
import html
import json
import math
import pathlib
import posixpath
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

ENGINE = pathlib.Path(__file__).resolve().parent
PRESETS = json.loads((ENGINE / "pptx_presets.json").read_text(encoding="utf-8"))
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
W, H = 1920, 1080
FS = 56                  # --ax-fs in alexplain.css: the one text size, in slide pixels
EMU_PT = 12700
PICTURE_TYPES = {".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".bmp"}


def ln(el):
    return el.tag.rsplit("}", 1)[-1] if isinstance(el.tag, str) else ""


def kid(el, *path):
    """First child by local name, also across several levels: kid(sp, 'spPr', 'xfrm')."""
    for name in path:
        if el is None:
            return None
        el = next((c for c in el if ln(c) == name), None)
    return el


def list_of(el):
    return list(el) if el is not None else []


def kids(el, name):
    return [c for c in el if ln(c) == name] if el is not None else []


def num(v, default=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def fmt(v):
    s = f"{v:.1f}"
    s = s.rstrip("0").rstrip(".") if "." in s else s
    return "0" if s in ("-0", "") else s


def esc(s):
    return html.escape(s, quote=True)


def slug(name):
    s = re.sub(r"[^0-9a-zA-ZäöüÄÖÜß]+", "-", name.strip().lower()).strip("-")
    return s or "shape"


def media_name(target):
    """Safe file name for a media target: no folders, drive letters or streams.

    External targets stay raw in the relationships (C:evil.bat, name:stream,
    a/../../x.png), so only the last path segment is kept, its stem slugged and
    its extension reduced to letters and digits.
    """
    stem, ext = posixpath.splitext(re.split(r"[\\/]", target)[-1])
    ext = re.sub(r"[^0-9a-z]", "", ext.lower())
    return slug(stem) + ("." + ext if ext else "")


def inside(folder, name):
    """True if folder / name stays inside folder."""
    root = pathlib.Path(folder).resolve()
    return (root / name).resolve().is_relative_to(root)


# --- Package ----------------------------------------------------------------------

class Package:
    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        self.names = set(self.zip.namelist())
        self.cache = {}

    def exists(self, part):
        return part in self.names

    def read(self, part):
        return self.zip.read(part)

    def xml(self, part):
        if part not in self.cache:
            self.cache[part] = ET.fromstring(self.zip.read(part)) if part in self.names else None
        return self.cache[part]

    def rels(self, part):
        """{rId: (type suffix, target part)} of a part's relationships."""
        key = ("rels", part)
        if key not in self.cache:
            folder, name = posixpath.split(part)
            root = self.xml(posixpath.join(folder, "_rels", name + ".rels"))
            out = {}
            for r in (root if root is not None else []):
                target = r.get("Target", "")
                if r.get("TargetMode") != "External":
                    target = target[1:] if target.startswith("/") else posixpath.normpath(posixpath.join(folder, target))
                out[r.get("Id")] = (r.get("Type", "").rsplit("/", 1)[-1], target)
            self.cache[key] = out
        return self.cache[key]

    def rel_of_type(self, part, kind):
        return next((t for k, t in self.rels(part).values() if k == kind), None)


# --- Colours ----------------------------------------------------------------------

PRESET_COLORS = {"black": "000000", "white": "FFFFFF", "red": "FF0000", "green": "008000", "blue": "0000FF",
                 "yellow": "FFFF00", "gray": "808080", "grey": "808080", "darkGray": "A9A9A9",
                 "lightGray": "D3D3D3", "orange": "FFA500", "cyan": "00FFFF", "magenta": "FF00FF"}


def hex_rgb(h):
    h = (h or "000000")[-6:]
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def rgb_hex(c):
    return "".join(f"{round(max(0, min(1, v)) * 255):02X}" for v in c)


def to_lin(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def from_lin(v):
    v = max(0.0, min(1.0, v))
    return v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055


def oklab(c):
    r, g, b = (to_lin(v) for v in c)
    l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ** (1 / 3)
    m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ** (1 / 3)
    s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ** (1 / 3)
    return (0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
            1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
            0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)


class Color:
    def __init__(self, rgb, alpha=1.0, scheme=None, source=None):
        self.rgb, self.alpha, self.scheme = rgb, alpha, scheme
        self.source = source or rgb_hex(rgb)   # for the report: value before the modifiers


def modify(c, mods):
    """Apply DrawingML colour modifiers (lumMod, tint, shade, alpha ...)."""
    rgb, alpha = list(c.rgb), c.alpha
    for m in mods:
        name, v = ln(m), num(m.get("val"), 0) / 100000
        if name in ("tint", "shade"):
            lin = [to_lin(x) for x in rgb]
            lin = [1 - (1 - x) * v for x in lin] if name == "tint" else [x * v for x in lin]
            rgb = [from_lin(x) for x in lin]
        elif name in ("lumMod", "lumOff", "satMod", "satOff", "hueMod", "hueOff", "lum", "sat", "hue"):
            h, l, s = colorsys.rgb_to_hls(*rgb)
            if name == "lumMod": l *= v
            elif name == "lumOff": l += v
            elif name == "lum": l = v
            elif name == "satMod": s *= v
            elif name == "satOff": s += v
            elif name == "sat": s = v
            elif name == "hueMod": h = (h * v) % 1
            elif name == "hueOff": h = (h + num(m.get("val")) / 21600000) % 1
            elif name == "hue": h = num(m.get("val")) / 21600000
            rgb = list(colorsys.hls_to_rgb(h, max(0, min(1, l)), max(0, min(1, s))))
        elif name == "alpha":
            alpha = v
        elif name == "alphaMod":
            alpha *= v
        elif name == "alphaOff":
            alpha = max(0, min(1, alpha + v))
        elif name == "inv":
            rgb = [1 - x for x in rgb]
        elif name == "gray":
            y = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]
            rgb = [y, y, y]
        elif name == "comp":
            h, l, s = colorsys.rgb_to_hls(*rgb)
            rgb = list(colorsys.hls_to_rgb((h + 0.5) % 1, l, s))
    return Color(tuple(max(0, min(1, x)) for x in rgb), alpha, c.scheme, c.source)


class Palette:
    """Colours of the source and their mapping to alexplain's theme variables."""

    def __init__(self, scheme, clrmap):
        self.scheme, self.clrmap = scheme, clrmap
        self.bg = hex_rgb(scheme.get(clrmap.get("bg1", "lt1"), "FFFFFF"))
        self.fg = hex_rgb(scheme.get(clrmap.get("tx1", "dk1"), "000000"))
        self.accents = [hex_rgb(scheme.get("accent1", "6FE3D2")), hex_rgb(scheme.get("accent2", "0F8F80"))]
        self.used = {}      # (source, scheme, variable) -> count
        self.guessed = set()

    def settle(self, bg, roots):
        """Fix the background and derive foreground and accents from the colours actually used.

        Many templates colour everything by hand; the scheme colours then say little. The
        foreground is whichever of the two base colours (dk1/lt1) contrasts more with the
        background. Accent and second accent are the two most frequent chromatic colours
        on the slides.
        """
        self.bg = bg
        dark, light = hex_rgb(self.scheme.get("dk1", "000000")), hex_rgb(self.scheme.get("lt1", "FFFFFF"))
        lbg = oklab(bg)[0]
        self.fg = max((dark, light), key=lambda c: abs(oklab(c)[0] - lbg))
        clusters = []     # [lab, rgb, count]

        def colors(el):
            # Style references (<p:style>) almost always name accent1, even when the shape has its own colours.
            for c in el:
                if ln(c) == "style":
                    continue
                if ln(c) in COLOR_TAGS:
                    yield c
                else:
                    yield from colors(c)
        for root in roots:
            for el in colors(root):
                if el.get("val") == "phClr":
                    continue
                c = self.resolve_one(el)
                if c is None:
                    continue
                lab = oklab(c.rgb)
                if math.hypot(lab[1], lab[2]) <= 0.045:
                    continue
                hit = next((k for k in clusters if math.dist(k[0], lab) < 0.08), None)
                if hit:
                    hit[2] += 1
                else:
                    clusters.append([lab, c.rgb, 1])
        clusters.sort(key=lambda k: -k[2])
        for i, k in enumerate(clusters[:2]):
            self.accents[i] = k[1]
        if len(clusters) == 1:
            self.accents[1] = (-9, -9, -9)     # nothing becomes the second accent

    def resolve(self, el, ph=None):
        """Colour from an element that contains a colour element (solidFill, lnRef, ...)."""
        for c in list_of(el):
            if ln(c) in COLOR_TAGS:
                return self.resolve_one(c, ph)
        return None

    def resolve_one(self, c, ph=None):
        """One colour element (srgbClr, schemeClr, ...) including its modifiers."""
        name, scheme = ln(c), None
        if name == "srgbClr":
            base = hex_rgb(c.get("val"))
        elif name == "sysClr":
            base = hex_rgb(c.get("lastClr") or ("FFFFFF" if c.get("val") == "window" else "000000"))
        elif name == "prstClr":
            base = hex_rgb(PRESET_COLORS.get(c.get("val"), "808080"))
        elif name == "scrgbClr":
            base = tuple(from_lin(num(c.get(k)) / 100000) for k in ("r", "g", "b"))
        elif name == "hslClr":
            base = colorsys.hls_to_rgb(num(c.get("hue")) / 21600000, num(c.get("lum")) / 100000,
                                       num(c.get("sat")) / 100000)
        elif name == "schemeClr":
            scheme = c.get("val")
            if scheme == "phClr":
                return modify(ph, list(c)) if ph is not None else None
            base = hex_rgb(self.scheme.get(self.clrmap.get(scheme, scheme), "808080"))
        else:
            return None
        return modify(Color(tuple(base), 1.0, scheme), list(c))

    def role(self, color):
        """'fg', 'muted', 'faint', 'bg', 'accent' or 'accent-2'."""
        lab = oklab(color.rgb)
        chroma = math.hypot(lab[1], lab[2])
        if chroma > 0.045:
            d = [math.dist(lab, oklab(a)) for a in self.accents]
            if color.scheme in ("accent1", "accent2") and d[0 if color.scheme == "accent1" else 1] < 0.2:
                r = "accent" if color.scheme == "accent1" else "accent-2"
            else:
                r = "accent" if d[0] <= d[1] else "accent-2"
                if min(d) > 0.12:
                    self.guessed.add(color.source)
            return r
        lbg, lfg = oklab(self.bg)[0], oklab(self.fg)[0]
        span = lfg - lbg if abs(lfg - lbg) > 0.1 else (0.9 if lbg < 0.5 else -0.9)
        t = (lab[0] - lbg) / span
        if t < -0.12:
            self.guessed.add(color.source)
            return "faint"
        return "fg" if t >= 0.72 else "muted" if t >= 0.4 else "faint" if t >= 0.12 else "bg"

    def css(self, color, kind):
        """CSS value for fill/stroke (kind 'fill' or 'stroke')."""
        r = self.role(color)
        var = {"fg": "--ax-line" if kind == "stroke" else "--ax-fg", "muted": "--ax-muted", "faint": "--ax-faint",
               "bg": "--ax-bg", "accent": "--ax-accent", "accent-2": "--ax-accent-2"}[r]
        self.note(color, var)
        return f"var({var})"

    def text(self, color):
        """(class, style) for a text colour; the foreground stays unspecified."""
        r = self.role(color)
        if r == "fg":
            self.note(color, "Text")
            return "", ""
        if r == "bg":
            self.note(color, "--ax-bg")
            return "", "color:var(--ax-bg)"
        cls = "muted" if r == "faint" else r
        self.note(color, "." + cls)
        return cls, ""

    def note(self, color, target):
        key = ("#" + color.source, color.scheme or "", target)
        self.used[key] = self.used.get(key, 0) + 1


# --- Formulas and geometry --------------------------------------------------------

def builtins(w, h):
    g = {"l": 0, "t": 0, "r": w, "b": h, "w": w, "h": h, "hc": w / 2, "vc": h / 2,
         "ss": min(w, h), "ls": max(w, h), "cd2": 10800000, "cd4": 5400000, "cd8": 2700000,
         "3cd4": 16200000, "3cd8": 8100000, "5cd8": 13500000, "7cd8": 18900000}
    for n in (2, 3, 4, 5, 6, 8, 10, 12, 16, 32):
        g[f"wd{n}"], g[f"hd{n}"], g[f"ssd{n}"] = w / n, h / n, min(w, h) / n
    return g


def rad(a):
    return a / 60000 * math.pi / 180


def formula(f, g):
    parts = f.split()
    op, a = parts[0], [g[x] if x in g else num(x) for x in parts[1:]]
    a += [0.0] * (3 - len(a))
    x, y, z = a[:3]
    if op == "val": return x
    if op == "*/": return x * y / z if z else 0.0
    if op == "+-": return x + y - z
    if op == "+/": return (x + y) / z if z else 0.0
    if op == "?:": return y if x > 0 else z
    if op == "abs": return abs(x)
    if op == "at2": return math.degrees(math.atan2(y, x)) * 60000
    if op == "cat2": return x * math.cos(math.atan2(z, y))
    if op == "sat2": return x * math.sin(math.atan2(z, y))
    if op == "cos": return x * math.cos(rad(y))
    if op == "sin": return x * math.sin(rad(y))
    if op == "tan": return x * math.tan(rad(y))
    if op == "max": return max(x, y)
    if op == "min": return min(x, y)
    if op == "mod": return math.sqrt(x * x + y * y + z * z)
    if op == "pin": return x if y < x else z if y > z else y
    if op == "sqrt": return math.sqrt(max(0.0, x))
    raise ValueError(op)


def cust_definition(cust):
    """<a:custGeom> into the same format as pptx_presets.json."""
    def pt(p):
        return [p.get("x"), p.get("y")]
    d = {"av": [[g.get("name"), g.get("fmla")] for g in kids(kid(cust, "avLst"), "gd")],
         "gd": [[g.get("name"), g.get("fmla")] for g in kids(kid(cust, "gdLst"), "gd")], "paths": []}
    rect = kid(cust, "rect")
    if rect is not None:
        d["rect"] = [rect.get(k) for k in ("l", "t", "r", "b")]
    for p in kids(kid(cust, "pathLst"), "path"):
        cmds = []
        for c in p:
            n, pts = ln(c), [pt(x) for x in kids(c, "pt")]
            if n == "moveTo": cmds.append(["M", *pts[0]])
            elif n == "lnTo": cmds.append(["L", *pts[0]])
            elif n == "cubicBezTo": cmds.append(["C", *pts[0], *pts[1], *pts[2]])
            elif n == "quadBezTo": cmds.append(["Q", *pts[0], *pts[1]])
            elif n == "arcTo": cmds.append(["A", c.get("wR"), c.get("hR"), c.get("stAng"), c.get("swAng")])
            elif n == "close": cmds.append(["Z"])
        path = {"cmds": cmds}
        for k in ("w", "h"):
            if p.get(k):
                path[k] = int(p.get(k))
        for k in ("fill", "stroke"):
            if p.get(k) is not None:
                path[k] = p.get(k)
        d["paths"].append(path)
    return d


def arc_points(x0, y0, wr, hr, st, sw):
    """arcTo from (x0, y0) as cubic Beziers. Angles in DrawingML are visible angles on the ellipse."""
    if wr == 0 or hr == 0:
        return [], (x0, y0)
    def param(a):
        return math.atan2(math.sin(a) * wr, math.cos(a) * hr)
    a0, a1 = rad(st), rad(st + sw)
    t0 = param(a0)
    dt = param(a1) - t0
    if abs(sw) >= 21600000:
        dt = math.copysign(2 * math.pi, sw)
    elif sw > 0 and dt < 0:
        dt += 2 * math.pi
    elif sw < 0 and dt > 0:
        dt -= 2 * math.pi
    cx, cy = x0 - wr * math.cos(t0), y0 - hr * math.sin(t0)
    n = max(1, math.ceil(abs(dt) / (math.pi / 2) - 1e-9))
    step = dt / n
    k = 4 / 3 * math.tan(step / 4)
    out, t = [], t0
    for _ in range(n):
        t2 = t + step
        p1 = (cx + wr * (math.cos(t) - k * math.sin(t)), cy + hr * (math.sin(t) + k * math.cos(t)))
        p2 = (cx + wr * (math.cos(t2) + k * math.sin(t2)), cy + hr * (math.sin(t2) - k * math.cos(t2)))
        p3 = (cx + wr * math.cos(t2), cy + hr * math.sin(t2))
        out.append(("C", p1, p2, p3))
        t = t2
    return out, out[-1][3]


def build_geometry(defn, w, h, adjust):
    """Paths of a shape in local EMU: [{'subs': [[(op, points...)]], 'fill':, 'stroke':}], text rectangle."""
    g = builtins(w, h)
    for name, f in defn.get("av", []):
        g[name] = formula(adjust.get(name, f), g)
    for name, f in defn.get("gd", []):
        try:
            g[name] = formula(f, g)
        except (ValueError, ZeroDivisionError, OverflowError):
            g[name] = 0.0
    val = lambda v: g[v] if isinstance(v, str) and v in g else num(v)
    paths = []
    for p in defn["paths"]:
        pw, ph = p.get("w"), p.get("h")
        sx = w / pw if pw else 1.0
        sy = h / ph if ph else 1.0
        # Compute in path units, scale only when storing: arc angles apply in the path grid.
        S = lambda q: (q[0] * sx, q[1] * sy)
        subs, cur, pos = [], None, (0.0, 0.0)
        for c in p["cmds"]:
            op = c[0]
            if op == "M":
                pos = (val(c[1]), val(c[2]))
                cur = [("M", S(pos))]
                subs.append(cur)
                continue
            if cur is None:
                cur = [("M", S(pos))]
                subs.append(cur)
            if op == "L":
                pos = (val(c[1]), val(c[2]))
                cur.append(("L", S(pos)))
            elif op == "C":
                pts = [(val(c[i]), val(c[i + 1])) for i in (1, 3, 5)]
                cur.append(("C", *map(S, pts)))
                pos = pts[2]
            elif op == "Q":
                q1, q2 = (val(c[1]), val(c[2])), (val(c[3]), val(c[4]))
                c1 = (pos[0] + 2 / 3 * (q1[0] - pos[0]), pos[1] + 2 / 3 * (q1[1] - pos[1]))
                c2 = (q2[0] + 2 / 3 * (q1[0] - q2[0]), q2[1] + 2 / 3 * (q1[1] - q2[1]))
                cur.append(("C", S(c1), S(c2), S(q2)))
                pos = q2
            elif op == "A":
                segs, pos = arc_points(pos[0], pos[1], val(c[1]), val(c[2]), val(c[3]), val(c[4]))
                cur.extend((k, *map(S, pts)) for k, *pts in segs)
            elif op == "Z":
                cur.append(("Z",))
                cur = None
        paths.append({"subs": [s for s in subs if len(s) > 1], "fill": p.get("fill", "norm"),
                      "stroke": p.get("stroke", "true") not in ("0", "false")})
    rect = defn.get("rect")
    text = tuple(val(v) for v in rect) if rect else (0, 0, w, h)
    return paths, text


# --- Affine maps (a, b, c, d, e, f) as in SVG ----------------------------------------

def mul(m, n):
    a, b, c, d, e, f = m
    a2, b2, c2, d2, e2, f2 = n
    return (a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f)


def apply(m, p):
    return (m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5])


def translate(x, y):
    return (1, 0, 0, 1, x, y)


def scale(sx, sy):
    return (sx, 0, 0, sy, 0, 0)


def rotate(deg):
    a = math.radians(deg)
    return (math.cos(a), math.sin(a), -math.sin(a), math.cos(a), 0, 0)


class Box:
    def __init__(self, xfrm):
        off, ext = kid(xfrm, "off"), kid(xfrm, "ext")
        self.x, self.y = num(off.get("x")) if off is not None else 0, num(off.get("y")) if off is not None else 0
        self.w, self.h = num(ext.get("cx")) if ext is not None else 0, num(ext.get("cy")) if ext is not None else 0
        self.rot = num(xfrm.get("rot")) / 60000 if xfrm is not None else 0
        self.flip_h = xfrm is not None and xfrm.get("flipH") in ("1", "true")
        self.flip_v = xfrm is not None and xfrm.get("flipV") in ("1", "true")
        cho, che = kid(xfrm, "chOff"), kid(xfrm, "chExt")
        self.ch = (num(cho.get("x")), num(cho.get("y")), num(che.get("cx")), num(che.get("cy"))) \
            if cho is not None and che is not None else None

    def matrix(self):
        """Local coordinates (0..w, 0..h) to those of the parent element."""
        cx, cy = self.w / 2, self.h / 2
        m = translate(self.x + cx, self.y + cy)
        m = mul(m, rotate(self.rot))
        m = mul(m, scale(-1 if self.flip_h else 1, -1 if self.flip_v else 1))
        return mul(m, translate(-cx, -cy))

    def child_matrix(self):
        m = self.matrix()
        if self.ch and self.ch[2] and self.ch[3]:
            m = mul(m, scale(self.w / self.ch[2], self.h / self.ch[3]))
            m = mul(m, translate(-self.ch[0], -self.ch[1]))
        elif self.ch:
            m = mul(m, translate(-self.ch[0], -self.ch[1]))
        return m


# --- Slide -> SVG and HTML --------------------------------------------------------

DASHES = {"dot": [1, 3], "dash": [4, 3], "lgDash": [8, 3], "dashDot": [4, 3, 1, 3], "lgDashDot": [8, 3, 1, 3],
          "lgDashDotDot": [8, 3, 1, 3, 1, 3], "sysDash": [3, 1], "sysDot": [1, 1], "sysDashDot": [3, 1, 1, 1],
          "sysDashDotDot": [3, 1, 1, 1, 1, 1]}
HEAD_SIZE = {"sm": 2, "med": 3, "lg": 5}
SHADE = {"darken": 0.6, "darkenLess": 0.8, "lighten": 1.4, "lightenLess": 1.2}
COLOR_TAGS = ("srgbClr", "schemeClr", "sysClr", "prstClr", "scrgbClr", "hslClr")
FILLS = ("noFill", "solidFill", "gradFill", "blipFill", "pattFill", "grpFill")


class Deck:
    def __init__(self, path):
        self.path = pathlib.Path(path)
        self.pkg = Package(path)
        pres_part = "ppt/presentation.xml"
        self.pres = self.pkg.xml(pres_part)
        size = kid(self.pres, "sldSz")
        self.cx, self.cy = (num(size.get("cx")), num(size.get("cy"))) if size is not None else (12192000, 6858000)
        self.s = min(W / self.cx, H / self.cy)
        self.ox, self.oy = (W - self.cx * self.s) / 2, (H - self.cy * self.s) / 2
        rels = self.pkg.rels(pres_part)
        self.slides = [rels[s.get(R + "id")][1] for s in kids(kid(self.pres, "sldIdLst"), "sldId")]
        self.default_text = kid(self.pres, "defaultTextStyle")

    def masters(self, slide_part):
        layout = self.pkg.rel_of_type(slide_part, "slideLayout")
        master = self.pkg.rel_of_type(layout, "slideMaster") if layout else None
        theme = self.pkg.rel_of_type(master, "theme") if master else None
        return layout, master, theme


class SlideReader:
    def __init__(self, deck, number, palette_cache):
        self.deck, self.pkg, self.number = deck, deck.pkg, number
        self.part = deck.slides[number - 1]
        self.root = self.pkg.xml(self.part)
        self.layout, self.master, theme_part = deck.masters(self.part)
        self.layout_xml, self.master_xml = self.pkg.xml(self.layout), self.pkg.xml(self.master)
        theme = self.pkg.xml(theme_part)
        self.theme = theme
        scheme = {}
        for c in list_of(kid(theme, "themeElements", "clrScheme")):
            v = kid(c, "srgbClr")
            s = kid(c, "sysClr")
            scheme[ln(c)] = v.get("val") if v is not None else (s.get("lastClr") if s is not None else "000000")
        clrmap = dict(kid(self.master_xml, "clrMap").attrib) if kid(self.master_xml, "clrMap") is not None else {}
        over = kid(self.root, "clrMapOvr", "overrideClrMapping")
        if over is not None:
            clrmap = dict(over.attrib)
        fmt_scheme = kid(theme, "themeElements", "fmtScheme")
        self.fill_styles = list_of(kid(fmt_scheme, "fillStyleLst"))
        self.line_styles = list_of(kid(fmt_scheme, "lnStyleLst"))
        self.bg_styles = list_of(kid(fmt_scheme, "bgFillStyleLst"))
        key = (theme_part, tuple(sorted(clrmap.items())))
        if key not in palette_cache:
            pal = self.pal = Palette(scheme, clrmap)
            bg = self.background(self.root) or self.background(self.layout_xml) or self.background(self.master_xml)
            roots = [self.pkg.xml(deck.slides[n - 1]) for n in palette_cache.get("numbers", [number])]
            pal.settle(bg.rgb if bg else pal.bg, roots)
            palette_cache[key] = pal
        self.pal = palette_cache[key]
        self.notes, self.defs, self.gid, self.sizes = [], [], 0, []
        self.ph_in_svg = False
        self.names = {}
        self.media = {}          # target name -> part in the package
        self.charts = []
        self.bbox = [math.inf, math.inf, -math.inf, -math.inf]
        self.m0 = (deck.s, 0, 0, deck.s, deck.ox, deck.oy)

    # Hints for the author, collected per slide
    def warn(self, msg):
        if msg not in self.notes:
            self.notes.append(msg)

    def background(self, root):
        bg = kid(root, "cSld", "bg")
        if bg is None:
            return None
        pr = kid(bg, "bgPr")
        if pr is not None:
            f = kid(pr, "solidFill")
            if f is not None:
                return self.pal.resolve(f)
            g = kid(pr, "gradFill")
            if g is not None:
                return self.pal.resolve(kid(g, "gsLst", "gs"))
            return None
        ref = kid(bg, "bgRef")
        if ref is not None:
            idx = int(num(ref.get("idx")))
            col = self.pal.resolve(ref)
            style = self.bg_styles[idx - 1001] if 1001 <= idx < 1001 + len(self.bg_styles) else None
            if style is not None and ln(style) == "solidFill":
                return self.pal.resolve(style, col)
            return col
        return None

    # --- Placeholders from layout and master ---
    def placeholder_chain(self, ph):
        """Matching placeholder shapes in layout and master (for position and text style)."""
        out = []
        typ, idx = ph.get("type", "body"), ph.get("idx")
        for root in (self.layout_xml, self.master_xml):
            found = None
            for sp in root.iter():
                if ln(sp) != "sp":
                    continue
                p = kid(sp, "nvSpPr", "nvPr", "ph")
                if p is None:
                    continue
                if idx is not None and p.get("idx") == idx and root is self.layout_xml:
                    found = sp
                    break
                if p.get("type", "body") == typ or (typ in ("ctrTitle",) and p.get("type") == "title") \
                        or (typ == "subTitle" and p.get("type", "body") == "body"):
                    found = found or sp
            if found is not None:
                out.append(found)
        return out

    # --- Fill and line ---
    def style_ref(self, style, name):
        return kid(style, name) if style is not None else None

    def fill_of(self, sp_pr, style, group_fill):
        el = next((c for c in (sp_pr if sp_pr is not None else []) if ln(c) in FILLS), None)
        ph = None
        if el is None:
            ref = self.style_ref(style, "fillRef")
            if ref is None:
                return None
            idx = int(num(ref.get("idx")))
            ph = self.pal.resolve(ref)
            if idx == 0:
                return None
            lst = self.fill_styles if idx < 1000 else self.bg_styles
            i = idx - 1 if idx < 1000 else idx - 1001
            if not 0 <= i < len(lst):
                return ("solid", ph) if ph else None
            el = lst[i]
        return self.paint(el, ph, group_fill)

    def paint(self, el, ph=None, group_fill=None):
        n = ln(el)
        if n == "noFill":
            return None
        if n == "solidFill":
            c = self.pal.resolve(el, ph)
            return ("solid", c) if c else None
        if n == "gradFill":
            stops = []
            for gs in kids(kid(el, "gsLst"), "gs"):
                c = self.pal.resolve(gs, ph)
                if c:
                    stops.append((num(gs.get("pos")) / 100000, c))
            lin = kid(el, "lin")
            return ("grad", sorted(stops, key=lambda s: s[0]), num(lin.get("ang")) / 60000 if lin is not None else 90,
                    kid(el, "path") is not None) if stops else None
        if n == "pattFill":
            self.warn("pattern fill imported as a solid area")
            c = self.pal.resolve(kid(el, "fgClr"), ph)
            return ("solid", c) if c else None
        if n == "blipFill":
            blip = kid(el, "blip")
            return ("image", blip.get(R + "embed")) if blip is not None else None
        if n == "grpFill":
            return group_fill
        return None

    def line_of(self, sp_pr, style):
        ln_el = kid(sp_pr, "ln")
        ref = self.style_ref(style, "lnRef")
        base, ph = None, None
        if ref is not None:
            idx = int(num(ref.get("idx")))
            ph = self.pal.resolve(ref)
            if 1 <= idx <= len(self.line_styles):
                base = self.line_styles[idx - 1]
        if ln_el is None and base is None:
            return None

        def pick(name):
            for src in (ln_el, base):
                if src is not None and kid(src, name) is not None:
                    return kid(src, name)
            return None

        def attr(name):
            for src in (ln_el, base):
                if src is not None and src.get(name) is not None:
                    return src.get(name)
            return None
        fill_el = next((c for src in (ln_el, base) if src is not None for c in src if ln(c) in FILLS), None)
        if fill_el is None or ln(fill_el) == "noFill":
            return None
        if ln(fill_el) == "gradFill":
            color = self.pal.resolve(kid(fill_el, "gsLst", "gs"), ph)
        else:
            color = self.pal.resolve(fill_el if ln(fill_el) == "solidFill" else kid(fill_el, "fgClr"), ph)
        if color is None:
            return None
        width = max(num(attr("w"), 9525) * self.deck.s, 0.75)
        dash = pick("prstDash")
        dash = DASHES.get(dash.get("val")) if dash is not None else None
        cust = pick("custDash")
        if cust is not None:
            dash = [v for ds in kids(cust, "ds") for v in (num(ds.get("d")) / 100000, num(ds.get("sp")) / 100000)]
        cap = {"rnd": "round", "sq": "square"}.get(attr("cap") or "")
        join = "round" if pick("round") is not None else "bevel" if pick("bevel") is not None else None
        heads = {}
        for end in ("headEnd", "tailEnd"):
            e = kid(ln_el, end) if ln_el is not None else None
            if e is not None and e.get("type", "none") != "none":
                heads[end] = (e.get("type"), HEAD_SIZE.get(e.get("w", "med"), 3), HEAD_SIZE.get(e.get("len", "med"), 3))
        return {"color": color, "width": width, "dash": dash, "cap": cap, "join": join, "heads": heads}

    # --- Output helpers ---
    def grow(self, x, y, pad=0.0):
        b = self.bbox
        b[0], b[1] = min(b[0], x - pad), min(b[1], y - pad)
        b[2], b[3] = max(b[2], x + pad), max(b[3], y + pad)

    def fill_css(self, paint, shade=None):
        if paint is None:
            return "fill:none"
        if paint[0] == "solid":
            c = paint[1]
            s = f"fill:{self.pal.css(c, 'fill')}"
            if c.alpha < 0.999:
                s += f";fill-opacity:{c.alpha:.2f}"
            if shade and shade in SHADE:
                s += f";filter:brightness({SHADE[shade]})"
            return s
        if paint[0] == "grad":
            _, stops, ang, radial = paint
            self.gid += 1
            gid = f"pptx{self.number}-v{self.gid}"
            st = "".join(f'<stop offset="{fmt(p * 100)}%" style="stop-color:{self.pal.css(c, "fill")}'
                         + (f';stop-opacity:{c.alpha:.2f}' if c.alpha < 0.999 else "") + '"/>' for p, c in stops)
            if radial:
                self.defs.append(f'<radialGradient id="{gid}">{st}</radialGradient>')
            else:
                self.defs.append(f'<linearGradient id="{gid}" gradientTransform="rotate({fmt(ang)} .5 .5)">{st}</linearGradient>')
            return f"fill:url(#{gid})"
        return "fill:none"

    def stroke_css(self, line):
        if line is None:
            return ""
        s = f";stroke:{self.pal.css(line['color'], 'stroke')};stroke-width:{fmt(line['width'])}px"
        if line["color"].alpha < 0.999:
            s += f";stroke-opacity:{line['color'].alpha:.2f}"
        if line["dash"]:
            s += ";stroke-dasharray:" + " ".join(fmt(max(v, 0.01) * line["width"]) + "px" for v in line["dash"])
        if line["cap"]:
            s += f";stroke-linecap:{line['cap']}"
        if line["join"]:
            s += f";stroke-linejoin:{line['join']}"
        return s

    def path_d(self, subs, m, pad):
        out = []
        for sub in subs:
            for seg in sub:
                if seg[0] == "Z":
                    out.append("Z")
                    continue
                pts = [apply(m, p) for p in seg[1:]]
                for p in pts:
                    self.grow(p[0], p[1], pad)
                out.append(seg[0] + " ".join(f"{fmt(p[0])} {fmt(p[1])}" for p in pts))
        return "".join(out)

    def morph_key(self, name):
        n = self.names.get(name, 0) + 1
        self.names[name] = n
        return name if n == 1 else f"{name}-{n}"

    # --- Elements ---
    def shapes(self, tree, m, group_fill=None, out=None, depth=0):
        """All drawn elements of an spTree (including groups) as SVG lines."""
        out = [] if out is None else out
        for el in tree:
            n = ln(el)
            if n == "AlternateContent":
                branch = kid(el, "Fallback") if kid(el, "Fallback") is not None else kid(el, "Choice")
                if branch is not None:
                    self.shapes(branch, m, group_fill, out, depth)
                continue
            nv = next((c for c in el if ln(c).startswith("nv")), None)
            c_nv = kid(nv, "cNvPr") if nv is not None else None
            if c_nv is not None and c_nv.get("hidden") in ("1", "true"):
                continue
            name = c_nv.get("name", n) if c_nv is not None else n
            ph = kid(nv, "nvPr", "ph") if nv is not None else None
            if ph is not None and depth == 0 and n == "sp":
                # Titles become <h1>; text placeholders join the drawing only on slides that have one.
                if ph.get("type", "body") in ("title", "ctrTitle", "dt", "ftr", "sldNum", "hdr") or not self.ph_in_svg:
                    continue
            if n == "grpSp":
                pr = kid(el, "grpSpPr")
                box = Box(kid(pr, "xfrm"))
                gfill = next((self.paint(c, None, group_fill) for c in (pr if pr is not None else []) if ln(c) in FILLS), group_fill)
                inner = []
                self.shapes(el, mul(m, box.child_matrix()), gfill, inner, depth + 1)
                if inner:
                    out.append(f"<g><!-- {esc(name)} -->")
                    out.extend("  " + line for line in inner)
                    out.append("</g>")
            elif n in ("sp", "cxnSp"):
                out.extend(self.shape(el, m, name, group_fill, ph))
            elif n == "pic":
                out.extend(self.picture(el, m, name, ph))
            elif n == "graphicFrame":
                out.extend(self.frame(el, m, name))
            elif n == "contentPart":
                self.warn("freehand drawing (ink) not imported")
        return out

    def box_of(self, el, ph):
        pr = next((c for c in el if ln(c) in ("spPr", "grpSpPr")), None)
        xfrm = kid(pr, "xfrm") if pr is not None else kid(el, "xfrm")     # graphicFrame: p:xfrm directly
        if xfrm is None and ph is not None:
            for base in self.placeholder_chain(ph):
                xfrm = kid(base, "spPr", "xfrm")
                if xfrm is not None:
                    break
        return Box(xfrm) if xfrm is not None else None

    def shape(self, el, m, name, group_fill, ph=None):
        sp_pr, style = kid(el, "spPr"), kid(el, "style")
        box = self.box_of(el, ph)
        if box is None:
            return []
        local = mul(m, box.matrix())
        prst, cust = kid(sp_pr, "prstGeom"), kid(sp_pr, "custGeom")
        if cust is not None:
            defn, adjust = cust_definition(cust), {}
        else:
            kind = prst.get("prst", "rect") if prst is not None else "rect"
            defn = PRESETS.get(kind)
            if defn is None:
                self.warn(f"unknown shape \"{kind}\" imported as a rectangle")
                defn = PRESETS["rect"]
            adjust = {g.get("name"): g.get("fmla") for g in kids(kid(prst, "avLst"), "gd")}
        paths, text_rect = build_geometry(defn, box.w, box.h, adjust)
        fill = self.fill_of(sp_pr, style, group_fill)
        line = self.line_of(sp_pr, style)
        if kid(sp_pr, "effectLst") is not None and len(kid(sp_pr, "effectLst")) or kid(sp_pr, "scene3d") is not None:
            self.warn("shadows and effects dropped")
        out = []
        key = self.morph_key(slug(name[2:] if name.startswith("!!") else name))
        pad = line["width"] / 2 if line else 0
        clip = []
        if fill and fill[0] == "image":
            clip = self.image_fill(fill[1], paths, local, box)
            out.extend(clip)
            fill = None
        k = 0
        for p in paths:
            if not p["subs"]:
                continue
            shade = p["fill"] if p["fill"] in SHADE else None
            f = fill if p["fill"] != "none" else None
            stroke = line if p["stroke"] else None
            if f is None and stroke is None:
                continue
            d = self.path_d(p["subs"], local, pad)
            k += 1
            mk = key if k == 1 else f"{key}-{k}"
            out.append(f'<path\x00{mk}\x00 d="{d}" style="{self.fill_css(f, shade)}{self.stroke_css(stroke)}"/>')
        if line and line["heads"]:
            open_subs = [s for p in paths if p["stroke"] for s in p["subs"] if s[-1][0] != "Z"]
            if open_subs:
                out.extend(self.heads(open_subs, local, line, key))
        tx = kid(el, "txBody")
        if tx is not None:
            # Text box: created as one, or without fill and line, so text only.
            auto = (kid(el, "nvSpPr", "cNvSpPr") is not None and kid(el, "nvSpPr", "cNvSpPr").get("txBox") in ("1", "true"))                 or (not k and not clip)
            out.extend(self.text_box(tx, local, box, text_rect, style, ph, auto))
        if out:
            out.insert(0, f"<!-- {esc(name)} -->")
        return out

    def heads(self, subs, m, line, key):
        out, color = [], self.pal.css(line["color"], "stroke")
        w = line["width"]
        for end, sub, at_start in (("headEnd", subs[0], True), ("tailEnd", subs[-1], False)):
            if end not in line["heads"]:
                continue
            kind, fw, fl = line["heads"][end]
            pts = [apply(m, p) for seg in sub for p in seg[1:]]
            if len(pts) < 2:
                continue
            tip = pts[0] if at_start else pts[-1]
            ref = next((p for p in (pts[1:] if at_start else reversed(pts[:-1])) if math.dist(p, tip) > 0.01), None)
            if ref is None:
                continue
            ux, uy = tip[0] - ref[0], tip[1] - ref[1]
            L = math.hypot(ux, uy)
            ux, uy = ux / L, uy / L
            nx, ny = -uy, ux
            size = max(w, 4)      # thin lines get heads as for 2 pt
            hl, hw = fl * size, fw * size

            def P(a, b):
                x, y = tip[0] - ux * a + nx * b, tip[1] - uy * a + ny * b
                self.grow(x, y)
                return f"{fmt(x)} {fmt(y)}"
            if kind == "arrow":
                d, style = f"M{P(hl, hw / 2)}L{P(0, 0)}L{P(hl, -hw / 2)}", f"fill:none;stroke:{color};stroke-width:{fmt(w)}px;stroke-linejoin:round"
            elif kind == "stealth":
                d, style = f"M{P(0, 0)}L{P(hl, hw / 2)}L{P(hl * 0.6, 0)}L{P(hl, -hw / 2)}Z", f"fill:{color}"
            elif kind == "diamond":
                d, style = f"M{P(-hl / 2, 0)}L{P(0, hw / 2)}L{P(hl / 2, 0)}L{P(0, -hw / 2)}Z", f"fill:{color}"
            elif kind == "oval":
                k = 0.5523
                d = (f"M{P(-hl / 2, 0)}C{P(-hl / 2, hw / 2 * k)} {P(-hl / 2 * k, hw / 2)} {P(0, hw / 2)}"
                     f"C{P(hl / 2 * k, hw / 2)} {P(hl / 2, hw / 2 * k)} {P(hl / 2, 0)}"
                     f"C{P(hl / 2, -hw / 2 * k)} {P(hl / 2 * k, -hw / 2)} {P(0, -hw / 2)}"
                     f"C{P(-hl / 2 * k, -hw / 2)} {P(-hl / 2, -hw / 2 * k)} {P(-hl / 2, 0)}Z")
                style = f"fill:{color}"
            else:
                d, style = f"M{P(0, 0)}L{P(hl, hw / 2)}L{P(hl, -hw / 2)}Z", f"fill:{color}"
            out.append(f'<path\x00{key}-{"start" if at_start else "end"}\x00 d="{d}" style="{style}"/>')
        return out

    def image_fill(self, rid, paths, m, box):
        """Image fill of a shape: the image in the shape's box, clipped to its outline."""
        href = self.media_ref(rid)
        if href is None:
            return []
        self.gid += 1
        cid = f"pptx{self.number}-c{self.gid}"
        d = "".join(self.path_d(p["subs"], m, 0) for p in paths if p["fill"] != "none")
        self.defs.append(f'<clipPath id="{cid}"><path d="{d}"/></clipPath>')
        return self.image_elements(href, m, None, cid, box=(box.w, box.h))

    def image_elements(self, href, m, crop, clip=None, box=None):
        """<image> for a picture filling the local box (0..w, 0..h); crop (l, t, r, b) as fractions."""
        w, h = box if box else (1, 1)
        corners = [apply(m, p) for p in ((0, 0), (w, 0), (0, h), (w, h))]
        for p in corners:
            self.grow(*p)
        (x0, y0), (x1, y1), (x2, y2) = corners[0], corners[1], corners[2]
        ww, hh = math.dist((x0, y0), (x1, y1)), math.dist((x0, y0), (x2, y2))
        ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
        flip = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0) < 0
        tr = ""
        if abs(ang) > 0.01 or flip:
            tr = f' transform="translate({fmt(x0)} {fmt(y0)}) rotate({fmt(ang)})' + (" scale(1 -1)" if flip else "") + '"'
            x0 = y0 = 0
            if flip:
                y0 = -hh
        cp = f' clip-path="url(#{clip})"' if clip else ""
        if crop and any(abs(v) > 1e-4 for v in crop):
            l, t, r, b = crop
            vw, vh = max(1e-3, 1 - l - r), max(1e-3, 1 - t - b)
            return [f'<svg x="{fmt(x0)}" y="{fmt(y0)}" width="{fmt(ww)}" height="{fmt(hh)}"{tr} '
                    f'viewBox="{l:.4f} {t:.4f} {vw:.4f} {vh:.4f}" preserveAspectRatio="none">'
                    f'<image href="{href}" width="1" height="1" preserveAspectRatio="none"/></svg>']
        if clip:
            # Image fill of a shape: clip in slide coordinates, image in the shape's box.
            return [f'<g{cp}><image href="{href}" x="{fmt(x0)}" y="{fmt(y0)}" width="{fmt(ww)}" height="{fmt(hh)}"{tr} preserveAspectRatio="none"/></g>']
        return [f'<image href="{href}" x="{fmt(x0)}" y="{fmt(y0)}" width="{fmt(ww)}" height="{fmt(hh)}"{tr} preserveAspectRatio="none"/>']

    def media_ref(self, rid, prefer=None):
        rel = self.pkg.rels(self.part).get(prefer or rid) or self.pkg.rels(self.part).get(rid)
        if rel is None:
            return None
        target = rel[1]
        name = media_name(target)
        ext = posixpath.splitext(name)[1].lower()
        if ext not in PICTURE_TYPES:
            self.warn(f"image {name} has a format browsers do not show ({ext}); save it as PNG or SVG in PowerPoint and replace it")
        self.media[name] = target
        return f"{{ASSETS}}/{name}"

    def picture(self, el, m, name, ph):
        box = self.box_of(el, ph)
        if box is None:
            return []
        local = mul(m, box.matrix())
        blip_fill = kid(el, "blipFill")
        blip = kid(blip_fill, "blip")
        if blip is None:
            return []
        rid = blip.get(R + "embed")
        svg_rid = None
        for ext in blip.iter():
            if ln(ext) == "svgBlip":
                svg_rid = ext.get(R + "embed")
        if kid(kid(el, "nvPicPr"), "nvPr", "videoFile") is not None or \
                any(ln(x) in ("videoFile", "audioFile", "media") for x in el.iter()):
            self.warn(f"video or audio \"{name}\": only the poster image imported; embed the video as <video>")
        if any(ln(x) in ("duotone", "grayscl", "clrChange", "biLevel", "lum") for x in blip):
            self.warn(f"image effects on \"{name}\" (recolouring, brightness) dropped")
        href = self.media_ref(rid, svg_rid)
        if href is None:
            return []
        src = kid(blip_fill, "srcRect")
        crop = tuple(num(src.get(k)) / 100000 for k in ("l", "t", "r", "b")) if src is not None else None
        return [f"<!-- {esc(name)} -->"] + self.image_elements(href, local, crop, box=(box.w, box.h))

    def frame(self, el, m, name):
        box = self.box_of(el, None)
        if box is None:
            return []
        local = mul(m, box.matrix())
        data = kid(el, "graphic", "graphicData")
        uri = (data.get("uri") or "") if data is not None else ""
        if uri.endswith("/table"):
            self.tables.append((box, kid(data, "tbl"), local))
            return []
        if uri.endswith("/chart"):
            return self.chart(data, local, box, name)
        if uri.endswith("/diagram"):
            return self.smartart(data, mul(m, translate(box.x, box.y)), name)
        pic = next((x for x in data.iter() if ln(x) == "pic"), None) if data is not None else None
        if pic is not None:
            self.warn(f"embedded object \"{name}\" imported as its preview image")
            blip = kid(pic, "blipFill", "blip")
            href = self.media_ref(blip.get(R + "embed")) if blip is not None else None
            return self.image_elements(href, local, None, box=(box.w, box.h)) if href else []
        self.warn(f"object \"{name}\" ({uri.rsplit('/', 1)[-1] or 'unknown'}) not imported")
        return self.placeholder(local, box, f"not imported: {name}")

    def placeholder(self, m, box, label):
        corners = [apply(m, p) for p in ((0, 0), (box.w, 0), (box.w, box.h), (0, box.h))]
        for p in corners:
            self.grow(*p)
        d = "M" + "L".join(f"{fmt(x)} {fmt(y)}" for x, y in corners) + "Z"
        x0, y0 = corners[0]
        ww, hh = corners[1][0] - x0, corners[3][1] - y0
        return [f'<path d="{d}" style="fill:none;stroke:var(--ax-faint);stroke-width:3px;stroke-dasharray:12px 8px"/>',
                f'<foreignObject x="{fmt(x0)}" y="{fmt(y0)}" width="{fmt(ww)}" height="{fmt(hh)}" class="label">'
                f'<div class="muted">{esc(label)}</div></foreignObject>']

    def chart(self, data, m, box, name):
        rid = next((c.get(R + "id") for c in data if ln(c) == "chart"), None)
        part = self.pkg.rels(self.part).get(rid, (None, None))[1]
        root = self.pkg.xml(part) if part else None
        if root is None:
            return self.placeholder(m, box, f"Chart \"{name}\"")
        plot = next((x for x in root.iter() if ln(x) == "plotArea"), None)
        kinds = [ln(c) for c in plot if ln(c).endswith("Chart")] if plot is not None else []
        columns, header = {}, []

        def cache(ref):
            if ref is None:
                return []
            pts = [p for p in ref.iter() if ln(p) == "pt"]
            vals = {}
            for p in pts:
                v = kid(p, "v")
                vals[int(p.get("idx", 0))] = v.text if v is not None else ""
            return [vals.get(i, "") for i in range(max(vals) + 1)] if vals else []
        first = None
        for ser in (x for x in root.iter() if ln(x) == "ser"):
            title = "".join(t.text or "" for t in kid(ser, "tx").iter() if ln(t) == "v") if kid(ser, "tx") is not None else ""
            title = title or f"series{len(header) + 1}"
            cat = cache(kid(ser, "cat")) or cache(kid(ser, "xVal"))
            vals = cache(kid(ser, "val")) or cache(kid(ser, "yVal"))
            if first is None and cat:
                first = cat
                header.append("category" if kid(ser, "cat") is not None else "x")
                columns[header[-1]] = cat
            header.append(title)
            columns[title] = vals
        self.charts.append(1)
        csv_name = f"chart-{self.number}-{len(self.charts)}.csv"
        rows = max((len(v) for v in columns.values()), default=0)
        lines = [",".join(csv_cell(h) for h in header)]
        for i in range(rows):
            lines.append(",".join(csv_cell(columns[h][i] if i < len(columns[h]) else "") for h in header))
        self.csv[csv_name] = "\n".join(lines) + "\n"
        kind = ", ".join(kinds) or "?"
        hint = f"chart \"{name}\" ({kind}): data in {{ASSETS}}/{csv_name}"
        if "scatterChart" in kinds:
            hint += "; rebuild as <data> and <scatter>"
        else:
            hint += "; rebuild as <bars>, <pie>, <lines>, <scatter> (categorical axis), <datatable> or an image"
        self.warn(hint)
        return self.placeholder(m, box, f"Chart: {csv_name}")

    def smartart(self, data, m, name):
        dm = next((c.get(R + "dm") for c in data if ln(c) == "relIds"), None)
        dm_part = self.pkg.rels(self.part).get(dm, (None, None))[1]
        drawing = None
        if dm_part and self.pkg.xml(dm_part) is not None:
            ext = next((x for x in self.pkg.xml(dm_part).iter() if ln(x) == "dataModelExt"), None)
            if ext is not None:
                drawing = self.pkg.rels(self.part).get(ext.get("relId"), (None, None))[1]
        root = self.pkg.xml(drawing) if drawing else None
        if root is None:
            self.warn(f"SmartArt \"{name}\" without a stored drawing, not imported")
            return []
        self.warn(f"SmartArt \"{name}\" split into individual shapes")
        tree = kid(root, "spTree")
        out = []
        self.shapes(tree, m, None, out, 1)
        return [f"<g><!-- {esc(name)} (SmartArt) -->"] + ["  " + x for x in out] + ["</g>"]

    # --- Text ---
    def level_styles(self, lvl, tx, ph, kind):
        """List of lvlNpPr elements, from the most specific to the most general."""
        tag = f"lvl{lvl + 1}pPr"
        chain = [kid(tx, "lstStyle", tag)]
        if ph is not None:
            for base in self.placeholder_chain(ph):
                chain.append(kid(base, "txBody", "lstStyle", tag))
            styles = kid(self.master_xml, "txStyles")
            chain.append(kid(styles, "titleStyle" if kind == "title" else "bodyStyle", tag))
        else:
            chain.append(kid(self.deck.default_text, tag))
            chain.append(kid(self.master_xml, "txStyles", "otherStyle", tag))
        return [c for c in chain if c is not None]

    def paragraphs(self, tx, style, ph, kind="other"):
        """Paragraphs as dicts: runs [(text, bold, italic, underlined, super/subscript, colour, size)], bullet, alignment, level."""
        font_color = self.pal.resolve(kid(style, "fontRef")) if style is not None else None
        scale_ = 1.0
        fit = kid(tx, "bodyPr", "normAutofit")
        if fit is not None and fit.get("fontScale"):
            scale_ = num(fit.get("fontScale")) / 100000
        paras = []
        for p in kids(tx, "p"):
            ppr = kid(p, "pPr")
            lvl = int(num(ppr.get("lvl"))) if ppr is not None else 0
            chain = ([ppr] if ppr is not None else []) + self.level_styles(lvl, tx, ph, kind)

            def first(fn):
                for c in chain:
                    v = fn(c)
                    if v is not None:
                        return v
                return None
            algn = first(lambda c: c.get("algn")) or "l"
            bullet = first(lambda c: "none" if kid(c, "buNone") is not None else
                           "ol" if kid(c, "buAutoNum") is not None else "ul" if kid(c, "buChar") is not None else None)
            defaults = [kid(c, "defRPr") for c in chain if kid(c, "defRPr") is not None]

            def spacing(name):
                # (fraction of a line, points) from lnSpc/spcBef/spcAft
                el = first(lambda c: kid(c, name))
                if el is None:
                    return None
                pct, pts = kid(el, "spcPct"), kid(el, "spcPts")
                return (num(pct.get("val")) / 100000, None) if pct is not None else \
                    (None, num(pts.get("val")) / 100) if pts is not None else None
            geometry = {"marL": num(first(lambda c: c.get("marL"))) * self.deck.s,
                        "indent": num(first(lambda c: c.get("indent"))) * self.deck.s,
                        "lnSpc": spacing("lnSpc"), "spcBef": spacing("spcBef"), "spcAft": spacing("spcAft")}
            runs = []
            for r in p:
                n = ln(r)
                if n == "br":
                    runs.append(("\n", False, False, False, 0, None, None))
                    continue
                if n not in ("r", "fld"):
                    continue
                t = kid(r, "t")
                text = t.text if t is not None and t.text else ""
                rpr = kid(r, "rPr")
                props = ([rpr] if rpr is not None else []) + defaults

                def prop(name):
                    return next((x.get(name) for x in props if x.get(name) is not None), None)
                color = None
                for x in props:
                    f = kid(x, "solidFill")
                    if f is not None:
                        color = self.pal.resolve(f)
                        break
                color = color or font_color
                size = num(prop("sz"), 1800) / 100 * scale_
                runs.append((text, prop("b") in ("1", "true"), prop("i") in ("1", "true"),
                             prop("u") not in (None, "none"), int(num(prop("baseline"))), color, size))
            paras.append({"runs": runs, "algn": algn, "bullet": bullet if bullet != "none" else None, "lvl": lvl, **geometry})
        while paras and not any(r[0].strip() for r in paras[-1]["runs"]):
            paras.pop()
        while paras and not any(r[0].strip() for r in paras[0]["runs"]):
            paras.pop(0)
        return paras

    def runs_html(self, runs, base_cls=""):
        out = []
        for text, b, i, u, base, color, _ in runs:
            if text == "\n":
                out.append("<br>")
                continue
            s = esc(text.replace("\t", "    "))
            s = re.sub(r"(?<= ) |^ | $", "&nbsp;", s)
            s = re.sub(r"(&nbsp;) ", r"\1&nbsp;", s)
            if b: s = f"<b>{s}</b>"
            if i: s = f"<i>{s}</i>"
            if u: s = f"<u>{s}</u>"
            if base > 0: s = f"<sup>{s}</sup>"
            if base < 0: s = f"<sub>{s}</sub>"
            if color is not None:
                cls, style = self.pal.text(color)
                if cls and cls != base_cls:
                    s = f'<span class="{cls}">{s}</span>'
                elif style:
                    s = f'<span style="{style}">{s}</span>'
                elif base_cls and not cls:
                    s = f'<span style="color:var(--ax-fg)">{s}</span>'     # foreground inside coloured surroundings
            out.append(s)
        return "".join(out)

    def blocks_html(self, paras, base_algn=None, base_cls="", px=None):
        """Paragraphs to <p>, <ul>, <ol> (nested by level).

        px (font size in slide pixels) only for text in drawings: then indent and paragraph
        spacing come along from PowerPoint, otherwise the engine's style applies.
        """
        def gaps(p):
            if px is None:
                return ""
            out = []
            for name, css in (("spcBef", "margin-top"), ("spcAft", "margin-bottom")):
                v = p[name]
                if v:
                    d = v[0] * px * 1.2 if v[0] is not None else v[1] * EMU_PT * self.deck.s
                    if d > 0.5:
                        out.append(f"{css}:{fmt(d)}px")
            return ";".join(out)
        out, stack = [], []      # stack: [list tag, <li> open]

        def close():
            tag, open_li = stack.pop()
            out.append(("</li>" if open_li else "") + f"</{tag}>")
        align = {"l": "left", "ctr": "center", "r": "right", "just": "justify", "dist": "justify"}
        for p in paras:
            content = self.runs_html(p["runs"], base_cls) or "<br>"
            if p["bullet"]:
                # Deeper levels sit inside the open <li> of the level above.
                depth = p["lvl"] + 1
                while len(stack) > depth:
                    close()
                if len(stack) == depth and stack[-1][1]:
                    out.append("</li>")
                while len(stack) < depth:
                    stack.append([p["bullet"], False])
                    # Indent from PowerPoint: the bullets sit in the left margin (marL).
                    pad = f' style="padding-left:{fmt(p["marL"])}px"' if px is not None and len(stack) == 1 and p["marL"] else ""
                    out.append(f"<{p['bullet']}{pad}>")
                g = gaps(p)
                out.append(f'<li style="{g}">{content}' if g else f"<li>{content}")
                stack[-1][1] = True
            else:
                while stack:
                    close()
                st = [f"text-align:{align[p['algn']]}"] if base_algn and p["algn"] != base_algn else []
                if px is not None and (p["marL"] or p["indent"]):
                    st.append(f"margin-left:{fmt(p['marL'])}px;text-indent:{fmt(p['indent'])}px")
                if gaps(p):
                    st.append(gaps(p))
                st = f' style="{";".join(st)}"' if st else ""
                out.append(f"<p{st}>{content}</p>")
        while stack:
            close()
        return "".join(out)

    def text_box(self, tx, m, box, rect, style, ph, auto=False):
        paras = self.paragraphs(tx, style, ph)
        if not paras:
            return []
        body = kid(tx, "bodyPr")
        if ph is not None:
            # Placeholders inherit insets and anchoring from layout and master.
            merged = ET.Element("bodyPr")
            for src in [body] + [kid(b, "txBody", "bodyPr") for b in self.placeholder_chain(ph)]:
                for k, v in (src.attrib.items() if src is not None else []):
                    merged.attrib.setdefault(k, v)
                for c in (src if src is not None else []):
                    if kid(merged, ln(c)) is None:
                        merged.append(c)
            body = merged
        ins = [num(body.get(k), d) if body is not None else d
               for k, d in (("lIns", 91440), ("tIns", 45720), ("rIns", 91440), ("bIns", 45720))]
        l, t, r, b = rect
        l, t, r, b = l + ins[0], t + ins[1], r - ins[2], b - ins[3]
        if r < l:
            l = r = (l + r) / 2
        if b < t:
            t = b = (t + b) / 2
        c = apply(m, ((l + r) / 2, (t + b) / 2))
        sx, sy = math.hypot(m[0], m[1]), math.hypot(m[2], m[3])
        ww, hh = (r - l) * sx, (b - t) * sy
        ang = box.rot + (180 if box.flip_v else 0)
        vert = body.get("vert") if body is not None else None
        if vert in ("vert", "eaVert", "vert270"):
            ang += 90 if vert != "vert270" else -90
            ww, hh = hh, ww
            self.warn("vertical text imported as rotated text")
        x0, y0 = c[0] - ww / 2, c[1] - hh / 2
        for p in ((x0, y0), (x0 + ww, y0 + hh)):
            self.grow(*p)
        # Size: one per text box. Text in drawings is part of the drawing, it keeps its size
        # (in em of the slide font); close to 1em or .label it becomes the engine size.
        sizes = {}
        for p in paras:
            for run in p["runs"]:
                sizes[run[6]] = sizes.get(run[6], 0) + len(run[0])
        pt = max(sizes, key=sizes.get) if sizes else 18
        if len([s for s in sizes if s and abs(s - pt) / pt > 0.25]) > 0:
            self.warn("text box with several font sizes reduced to one size")
        ratio = (pt or 18) * EMU_PT * self.deck.s / FS
        cls, size_style = "", ""
        if abs(ratio - 0.75) <= 0.06:
            cls = "label"
        elif abs(ratio - 1) > 0.08:
            size_style = f"font-size:{ratio:.2f}em"
            self.sizes.append(ratio)
        colors = {}
        for p in paras:
            for run in p["runs"]:
                if run[5] is not None and run[0].strip():
                    k = self.pal.text(run[5])[0]
                    colors[k] = colors.get(k, 0) + len(run[0])
        text_cls = max(colors, key=colors.get) if colors else ""
        algns = [p["algn"] for p in paras]
        base_algn = max(set(algns), key=algns.count)
        anchor = (body.get("anchor") if body is not None else None) or "t"
        styles = []
        if anchor != "ctr":
            styles.append("justify-content:" + ("flex-end" if anchor == "b" else "flex-start"))
        if base_algn != "ctr":
            styles.append("text-align:" + {"l": "left", "r": "right"}.get(base_algn, "justify"))
        # A single-line text box stays single-line, even if the slide font runs wider.
        auto = auto or (body is not None and kid(body, "spAutoFit") is not None)
        one_line = auto and len(paras) == 1 and not any(r[0] == "\n" for r in paras[0]["runs"]) \
            and hh < 1.6 * (pt or 18) * EMU_PT * self.deck.s * 1.2
        if (body is not None and body.get("wrap") == "none") or one_line:
            styles.append("white-space:nowrap;align-items:" + {"ctr": "center", "r": "flex-end"}.get(base_algn, "flex-start"))
        tr = f' transform="rotate({fmt(ang)} {fmt(c[0])} {fmt(c[1])})"' if abs(ang % 360) > 0.01 else ""
        div_cls = f' class="{text_cls}"' if text_cls else ""
        div_style = f' style="{";".join(styles)}"' if styles else ""
        cls_attr = f' class="{cls}"' if cls else f' style="{size_style}"' if size_style else ""
        line_sp = [p["lnSpc"] for p in paras if p["lnSpc"]]
        if line_sp:
            v = max(set(line_sp), key=line_sp.count)
            lh = 1.2 * v[0] if v[0] is not None else v[1] / (pt or 18)
            if abs(lh - 1.2) > 0.02:
                styles.append(f"line-height:{lh:.2f}")
        content = self.blocks_html(paras, base_algn, text_cls, px=(pt or 18) * EMU_PT * self.deck.s)
        return [f'<foreignObject x="{fmt(x0)}" y="{fmt(y0)}" width="{fmt(ww)}" height="{fmt(hh)}"{cls_attr}{tr}>'
                f'<div{div_cls}{div_style}>{content}</div></foreignObject>']

    def table_html(self, tbl):
        rows = kids(tbl, "tr")
        first_row = (kid(tbl, "tblPr").get("firstRow") in ("1", "true")) if kid(tbl, "tblPr") is not None else False
        out = ["<table>"]
        for i, tr in enumerate(rows):
            cells = []
            for tc in kids(tr, "tc"):
                if tc.get("hMerge") in ("1", "true") or tc.get("vMerge") in ("1", "true"):
                    continue
                paras = self.paragraphs(kid(tc, "txBody"), None, None) if kid(tc, "txBody") is not None else []
                inner = "<br>".join(self.runs_html(p["runs"]) for p in paras)
                tag = "th" if first_row and i == 0 else "td"
                span = "".join(f' {a}="{tc.get(k)}"' for k, a in (("gridSpan", "colspan"), ("rowSpan", "rowspan")) if tc.get(k))
                cells.append(f"<{tag}{span}>{inner}</{tag}>")
            out.append("  <tr>" + "".join(cells) + "</tr>")
        out.append("</table>")
        return out

    # --- whole slide ---
    def slide_html(self):
        self.tables, self.csv = [], {}
        tree = kid(self.root, "cSld", "spTree")
        # Placeholders with text (title, body) become HTML, everything else SVG.
        title, bodies, pictures = None, [], []
        for el in tree:
            if ln(el) != "sp":
                continue
            ph = kid(el, "nvSpPr", "nvPr", "ph")
            if ph is None:
                continue
            typ = ph.get("type", "body")
            tx = kid(el, "txBody")
            if typ in ("dt", "ftr", "sldNum", "hdr"):
                continue
            paras = self.paragraphs(tx, kid(el, "style"), ph, "title" if typ in ("title", "ctrTitle") else "body") if tx is not None else []
            if typ in ("title", "ctrTitle") and title is None:
                title = (typ, paras)
            elif paras:
                bodies.append((el, ph, paras))
        # If the slide has a drawing, text placeholders belong inside it (position and size as
        # in PowerPoint); otherwise they become text in the slide font.
        self.ph_in_svg = any(ln(el) in ("pic", "grpSp", "cxnSp", "graphicFrame", "AlternateContent", "contentPart")
                             or (ln(el) == "sp" and kid(el, "nvSpPr", "nvPr", "ph") is None) for el in tree)
        if self.ph_in_svg:
            bodies = []
        drawn = self.shapes(tree, self.m0)
        items = [x for x in drawn if not x.startswith("<!--")]
        single = [x for x in items if x.startswith("<image ")]
        lines = []
        bg = self.background(self.root) or self.background(self.layout_xml)
        if bg is not None and self.pal.role(bg) != "bg":
            self.warn("custom slide background not imported")
        if title:
            text = "<br>".join(self.runs_html(p["runs"]) for p in title[1])
            tag = "h2" if title[0] == "ctrTitle" else "h1"
            lines.append(f"<{tag}\x00title\x00>{text}</{tag}>")
        placed = bool(items) or bool(self.tables)
        for el, ph, paras in bodies:
            html_ = self.blocks_html(paras)
            at = ""
            box = self.box_of(el, ph)
            if placed and box is not None:
                x, y = apply(self.m0, (box.x, box.y))
                at = f' at="{fmt(x)} {fmt(y)} {fmt(box.w * self.deck.s)} {fmt(box.h * self.deck.s)}"'
            if html_.startswith("<p>") and html_.count("<p") == 1:
                lines.append(html_.replace("<p>", f"<p{at}>", 1))
            else:
                lines.append(f'<div{at} style="text-align:left">{html_}</div>' if at else html_)
        full = False
        if len(items) == 1 and single and not self.defs:
            # Only one image: as <img>, edge to edge if it (almost) fills the slide.
            m = re.search(r'href="([^"]+)" x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"(.*)/>', single[0])
            if m and "transform" not in m.group(6):
                x, y, w, h = (float(m.group(i)) for i in range(2, 6))
                if w * h >= 0.9 * W * H:
                    # Not layout="full": that crops when the window is not 16:9.
                    self.warn('image fills the slide; for edge to edge (with cropping) set layout="full" and drop at')
                    lines.insert(0, f'<img src="{m.group(1)}" at="{fmt(x)} {fmt(y)} {fmt(w)} {fmt(h)}">')
                else:
                    lines.append(f'<img src="{m.group(1)}"' + (f' at="{fmt(x)} {fmt(y)} {fmt(w)} {fmt(h)}"' if title or bodies else "") + ">")
                items = []
        if items:
            b = self.bbox
            x0, y0 = max(0, math.floor(b[0] - 2)), max(0, math.floor(b[1] - 2))
            x1, y1 = min(W, math.ceil(b[2] + 2)), min(H, math.ceil(b[3] + 2))
            vb = f"{x0} {y0} {x1 - x0} {y1 - y0}"
            lines.append(f'<svg at="{vb}" viewBox="{vb}" overflow="visible">')
            if self.defs:
                lines.append("  <defs>" + "".join(self.defs) + "</defs>")
            lines.extend("  " + x for x in drawn)
            lines.append("</svg>")
        for box, tbl, m in self.tables:
            x, y = apply(m, (0, 0))
            t = self.table_html(tbl)
            t[0] = f'<table at="{fmt(x)} {fmt(y)}">'
            lines.extend(t)
        return lines, full

    def animations(self):
        timing = kid(self.root, "timing")
        if timing is None:
            return 0
        return sum(1 for x in timing.iter() if ln(x) == "cTn" and x.get("presetClass") in ("entr", "exit", "emph", "path"))

    def transition(self):
        kinds = set()
        for el in self.root.iter():
            if ln(el) == "transition":
                kinds.update(ln(c) for c in el)
        return "morph" if "morph" in kinds else "fade" if "fade" in kinds else None

    def notes_text(self):
        part = self.pkg.rel_of_type(self.part, "notesSlide")
        root = self.pkg.xml(part) if part else None
        if root is None:
            return ""
        for sp in root.iter():
            if ln(sp) == "sp" and (kid(sp, "nvSpPr", "nvPr", "ph") is not None
                                   and kid(sp, "nvSpPr", "nvPr", "ph").get("type") == "body"):
                return "\n".join("".join(t.text or "" for t in p.iter() if ln(t) == "t")
                                 for p in kids(kid(sp, "txBody"), "p")).strip()
        return ""

    def title_text(self):
        for sp in kid(self.root, "cSld", "spTree"):
            ph = kid(sp, "nvSpPr", "nvPr", "ph")
            if ph is not None and ph.get("type") in ("title", "ctrTitle"):
                return " ".join("".join((t.text or "") if ln(t) == "t" else " " for t in p.iter() if ln(t) in ("t", "br")) for p in kids(kid(sp, "txBody"), "p")).strip()
        return ""


def csv_cell(v):
    v = "" if v is None else str(v)
    return f'"{v.replace(chr(34), chr(34) * 2)}"' if any(c in v for c in ',"\n') else v


# --- Flow ----------------------------------------------------------------------------

def parse_range(spec, total):
    if not spec:
        return list(range(1, total + 1))
    out = []
    for part in spec.replace(" ", "").split(","):
        if "-" in part:
            a, b = part.split("-", 1)
            out.extend(range(int(a or 1), int(b or total) + 1))
        elif part:
            out.append(int(part))
    bad = [n for n in out if not 1 <= n <= total]
    if bad:
        raise SystemExit(f"Aborted: there is no slide {bad[0]} (1 to {total}).")
    return list(dict.fromkeys(out))


def listing(deck):
    cache = {}
    print(f"{deck.path.name}: {len(deck.slides)} slides")
    for i in range(1, len(deck.slides) + 1):
        r = SlideReader(deck, i, cache)
        tree = kid(r.root, "cSld", "spTree")
        counts = {}
        for el in tree.iter():
            n = ln(el)
            if n in ("sp", "pic", "grpSp", "cxnSp", "graphicFrame"):
                counts[n] = counts.get(n, 0) + 1
        parts = [f"{v} {k}" for k, v in counts.items()]
        anim = r.animations()
        if anim:
            parts.append(f"{anim} animations")
        tr = r.transition()
        if tr:
            parts.append(f"transition {tr}")
        hidden = " (hidden)" if r.root.get("show") in ("0", "false") else ""
        print(f"  {i:3d}{hidden}  {r.title_text()[:50] or '(no title)':50s}  {', '.join(parts)}")


def convert(source, deck_dir, spec=None):
    source, deck_dir = pathlib.Path(source).resolve(), pathlib.Path(deck_dir).resolve()
    deck = Deck(source)
    numbers = parse_range(spec, len(deck.slides))
    stem = slug(source.stem)
    assets_rel = f"assets/pptx-{stem}"
    assets = deck_dir / assets_rel
    cache, readers, blocks = {"numbers": numbers}, [], []
    for n in numbers:
        r = SlideReader(deck, n, cache)
        lines, full = r.slide_html()
        readers.append((n, r, lines, full))
    # Morph: on slides with the PowerPoint transition "Morph", pair shapes of the same name.
    keys = []
    for n, r, lines, full in readers:
        keys.append(set(re.findall(r"\x00([^\x00]+)\x00", "\n".join(lines))))
    morph_pairs = [set() for _ in readers]
    for i in range(1, len(readers)):
        n, r = readers[i][0], readers[i][1]
        if r.transition() == "morph" and readers[i - 1][0] == n - 1:
            common = keys[i] & keys[i - 1]
            morph_pairs[i] |= common
            morph_pairs[i - 1] |= common
    media, notes_all = {}, []
    for i, (n, r, lines, full) in enumerate(readers):
        text = "\n".join(lines)
        text = re.sub(r"\x00([^\x00]+)\x00", lambda m: f' morph="{m.group(1)}"' if m.group(1) in morph_pairs[i] else "", text)
        text = text.replace("{ASSETS}", assets_rel)
        attrs = [f'id="pptx-{n}"']
        if full:
            attrs.append('layout="full"')
        tr = r.transition()
        if tr == "fade":
            attrs.append('transition="stay"')
        anim = r.animations()
        if anim:
            r.warn(f"{anim} animation effects in PowerPoint; build them in alexplain as a sequence of slides with morph")
        head = [f"<!-- PowerPoint slide {n}" + (" (hidden in PowerPoint)" if r.root.get("show") in ("0", "false") else "")
                + (f", transition {tr}" if tr else "") + " -->"]
        notes = r.notes_text()
        if notes:
            head.append("<!-- Notes: " + html.escape(notes, quote=False).replace("--", "- -").replace("\n", "\n     ") + " -->")
        for w in r.notes:
            head.append("<!-- Hint: " + html.escape(w.replace("{ASSETS}", assets_rel), quote=False).replace("--", "- -") + " -->")
            notes_all.append((n, w.replace("{ASSETS}", assets_rel)))
        body = "\n".join("  " + x for x in text.split("\n"))
        blocks.append("\n".join("  " + x for x in head) + f"\n  <slide {' '.join(attrs)}>\n" + "\n".join("  " + x for x in body.split("\n")) + "\n  </slide>")
        media.update(r.media)
        for name, content in r.csv.items():
            assets.mkdir(parents=True, exist_ok=True)
            (assets / name).write_text(content, encoding="utf-8")
    if media:
        assets.mkdir(parents=True, exist_ok=True)
        for name, part in media.items():
            if not deck.pkg.exists(part):
                continue
            if not inside(assets, name):
                print(f"  Warning: image {name!r} skipped, its path leaves {assets_rel}/", file=sys.stderr)
                continue
            (assets / name).write_bytes(deck.pkg.read(part))
    pal = next((r.pal for _, r, _, _ in readers), None)
    report = []
    if pal:
        rows = {}
        for (src, scheme, target), count in pal.used.items():
            label = src + (f" ({scheme})" if scheme else "")
            rows.setdefault(target, []).append((count, label))
        for target in sorted(rows):
            items = sorted(rows[target], reverse=True)
            report.append(f"Colour {target:12s} " + ", ".join(f"{label} {c}x" for c, label in items[:6])
                          + (f" and {len(items) - 6} more" if len(items) > 6 else ""))
        sizes = [x for _, r, _, _ in readers for x in r.sizes]
        if sizes:
            span = f"{min(sizes):.2f}" + (f" to {max(sizes):.2f}" if max(sizes) - min(sizes) > 0.005 else "")
            report.append(f"Text in drawings keeps its size: {span} em "
                          f"(1em is the slide font, .label 0.75em)")
        if pal.guessed:
            report.append("Colour guessed (no matching theme colour): " + ", ".join("#" + g for g in sorted(pal.guessed)))
    version = (ENGINE / "VERSION").read_text(encoding="utf-8").strip()
    engine_rel = posixpath.relpath((ENGINE).as_posix(), deck_dir.as_posix()) if ENGINE.drive == deck_dir.drive else ENGINE.as_posix()
    out = deck_dir / f"pptx-{stem}.html"
    summary = "\n".join("    " + x for x in report)
    page = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Import: {esc(source.name)}</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="{engine_rel}/alexplain.css">
  <script type="module" src="{engine_rel}/alexplain.js"></script>
</head>
<body>
<!--
  Raw import from {esc(source.name)} (slides {esc(spec or 'all')}), engine/pptx_import.py, alexplain {version}.
  Do not present this directly: copy slides one by one into index.html and rework them,
  see engine/REFERENCE.md, section "Importing PowerPoint".
  Colours of the source and what they became:
{summary}
-->
<deck themes="grey light dark" footer="Import: {esc(source.name)} | PowerPoint slide {{n}}">
{chr(10).join(blocks)}
</deck>
</body>
</html>
"""
    if len(numbers) != len(deck.slides) or numbers != list(range(1, len(deck.slides) + 1)):
        page = page.replace("PowerPoint slide {n}", "{n} of {total}")
    out.write_text(page, encoding="utf-8")
    return out, numbers, notes_all, report, media


# --- Fitting text --------------------------------------------------------------------
# The slide font (Inter) runs wider than Aptos, Calibri or Arial. Without adjustment,
# text wraps more often and spills out of its boxes. So the result is measured once in
# the browser (Chrome/Edge, as in export.py) and text that does not fit is shrunk: at
# most down to FIT_MIN of the size from PowerPoint.

FIT_MIN = 0.7
FIT_JS = """(async () => {
  const out = [], fos = [...document.querySelectorAll('slide foreignObject')];
  // Measure only once the font has really loaded: with the fallback font more fits on a line.
  const text = fos.map(fo => fo.textContent).join(' ');
  for (const family of new Set(fos.map(fo => getComputedStyle(fo).fontFamily)))
    for (const style of ['', 'bold ', 'italic ']) await document.fonts.load(style + '16px ' + family, text);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  for (const fo of fos) {
    const div = fo.firstElementChild;
    if (!div) { out.push(1); continue; }
    // Align to the top so overflow only goes downwards and scrollHeight sees it. Width is
    // measured on the children: single-line text that sticks out over both edges when centred.
    const keep = div.style.justifyContent;
    div.style.justifyContent = 'flex-start';
    const fs0 = parseFloat(getComputedStyle(fo).fontSize);
    const over = () => div.scrollHeight > div.clientHeight + 1
      || [...div.children].some(c => c.scrollWidth > div.clientWidth + 1);
    let k = 1;
    while (over() && k > %s + 0.001) { k -= 0.025; fo.style.fontSize = (fs0 * k) + 'px'; }
    div.style.justifyContent = keep;
    out.push([Math.round(k * 1000) / 1000, fo.closest('slide').dataset.axIndex]);
  }
  return out;
})()""" % FIT_MIN


def fit_text(page_path, deck_dir):
    """Measures the page in the browser and shrinks overflowing text. Returns the number of
    shrunk text boxes, or None if there is no browser."""
    import shutil
    import tempfile
    import time
    sys.path.insert(0, str(ENGINE))
    import export
    try:
        exe = export.find_browser()
    except SystemExit:
        return None
    server, url = export.start_server(pathlib.Path(deck_dir), page_path.name)
    profile = tempfile.mkdtemp(prefix="alexplain-fit-")
    proc, cdp = export.open_browser(exe, profile)
    try:
        cdp.call("Runtime.enable")
        cdp.call("Page.navigate", url=url + "?print")
        for _ in range(300):
            if cdp.js("document.readyState === 'complete' && !!window.alexplain"):
                break
            time.sleep(0.1)
        cdp.js("window.alexplain.ready")
        factors = cdp.js(FIT_JS)
    finally:
        proc.kill()
        proc.wait()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
    text = page_path.read_text(encoding="utf-8")
    tags = list(re.finditer(r"<foreignObject [^>]*>", text))
    if len(tags) != len(factors):
        return 0
    # Equally sized texts on a slide stay equally sized: all get the smallest factor.
    def size_key(tag):
        fs = re.search(r'style="font-size:([\d.]+)em"', tag)
        return fs.group(1) if fs else "label" if 'class="label"' in tag else "1"
    least = {}
    for m, (k, slide_i) in zip(tags, factors):
        key = (slide_i, size_key(m.group(0)))
        least[key] = min(k, least.get(key, 1))
    changed, parts, last = 0, [], 0
    for m, (_, slide_i) in zip(tags, factors):
        tag = m.group(0)
        k = least[(slide_i, size_key(tag))]
        if k < 0.999:
            size = 0.75 if 'class="label"' in tag else 1.0
            fs = re.search(r'style="font-size:([\d.]+)em"', tag)
            if fs:
                size = float(fs.group(1))
            tag = re.sub(r' class="label"| style="font-size:[\d.]+em"', "", tag)
            tag = tag.replace("<foreignObject ", f'<foreignObject style="font-size:{math.floor(size * k * 0.98 * 1000) / 1000:g}em" ', 1)   # rounded down, with slack: otherwise a line break flips
            changed += 1
        parts.append(text[last:m.start()] + tag)
        last = m.end()
    page_path.write_text("".join(parts) + text[last:], encoding="utf-8")
    return changed


def ask_file():
    import tkinter
    from tkinter import filedialog
    root = tkinter.Tk()
    root.withdraw()
    path = filedialog.askopenfilename(title="Import PowerPoint file", filetypes=[("PowerPoint", "*.pptx")])
    root.destroy()
    return pathlib.Path(path) if path else None


def default_deck():
    deck = ENGINE.parent
    if (deck / "index.html").exists():
        return deck
    return ENGINE.parent / "tests" / "fixtures" / "pptx"   # framework repo


def main(argv=None):
    for stream in (sys.stdout, sys.stderr):
        if not stream.isatty():
            stream.reconfigure(encoding="utf-8", line_buffering=True)
    ap = argparse.ArgumentParser(description="Import slides from a .pptx as an alexplain rough draft")
    ap.add_argument("pptx", nargs="?", type=pathlib.Path, help="PowerPoint file (without: file dialog)")
    ap.add_argument("--slides", help="only these slides, e.g. 3,5-7 (default: all)")
    ap.add_argument("--deck", type=pathlib.Path, help="deck folder for the result (default: the one holding this engine)")
    ap.add_argument("--list", action="store_true", help="only list what the file contains")
    ap.add_argument("--no-fit", action="store_true", help="do not fit text in the browser (otherwise done with Chrome/Edge)")
    a = ap.parse_args(argv)
    source = a.pptx or ask_file()
    if source is None:
        print("No file chosen, nothing imported.")
        return
    if not source.exists():
        raise SystemExit(f"Aborted: {source} does not exist.")
    if a.list:
        listing(Deck(source))
        return
    target = a.deck or default_deck()
    out, numbers, notes, report, media = convert(source, target, a.slides)
    print(f"{source.name}: {len(numbers)} {'slide' if len(numbers) == 1 else 'slides'} imported to {out}")
    if media:
        print(f"  {len(media)} images to {out.parent / ('assets/pptx-' + slug(source.stem))}")
    for line in report:
        print(" ", line)
    if not a.no_fit:
        n = fit_text(out, target)
        print("  Text not fitted: no Chrome/Edge found" if n is None else
              f"  Text in {n} boxes shrunk so it fits its boxes (the slide font runs wider)"
              if n else "  Text fits its boxes everywhere")
    grouped = {}          # the same hint on many slides: one line
    for n, msg in notes:
        grouped.setdefault(msg, []).append(n)
    for msg, ns in grouped.items():
        print(f"  Hint, {'slide' if len(ns) == 1 else 'slides'} {', '.join(map(str, ns))}: {msg}")
    print(f"View: python serve.py, then /{out.name}; as images: python export.py --pptx --page {out.name}")


if __name__ == "__main__":
    main()
