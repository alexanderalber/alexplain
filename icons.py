"""Builds the icon set of <icon> (engine/icon.js) from a folder of SVG files.

    python icons.py           build engine/extras/icons.js from engine/extras/icons/svg/
    python icons.py --check   only compare: exit 1 if the module is not what the SVGs give

The repository ships no icon set. A set is installed locally, in the
git-ignored folder engine/extras/ (see "Extras" in engine/REFERENCE.md): the
SVG files as published in engine/extras/icons/svg/ (subfolders count too),
with their LICENSE and a SOURCE.txt whose first line names the set. Without
that folder this script says so and does nothing.

The module holds per icon its viewBox and its parts, one per <path>/<circle>:
the path data made absolute (every subpath starts with M, so write.js can
split it into contours), translate() applied, a tone instead of a colour
(ink, bg, faint; alexplain.css colours them) and the fill rule. Names in
kebab-case from the file names (AddAlt.svg -> add-alt).
Standard library only; runs without arguments.
"""

import json
import re
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent
EXTRAS = ROOT / "engine" / "extras"
SOURCE = EXTRAS / "icons" / "svg"
TARGET = EXTRAS / "icons.js"
LICENCE = EXTRAS / "icons" / "LICENSE.txt"

# Colour in the SVG -> tone. A colour not listed stops the build, so a new
# colour upstream is noticed rather than drawn wrong.
TONES = {
    "#414141": "ink",        # the line work: currentColor
    "#000": "ink", "#000000": "ink", None: "ink",
    "#f0f0f0": "bg",         # light inner fields: the slide background
    "#fff": "bg", "#ffffff": "bg",
    "#ccced0": "faint",      # a mid grey: --ax-faint
}

SVGNS = "{http://www.w3.org/2000/svg}"
NUM = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
ARGS = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "T": 2, "A": 7, "Z": 0}


def kebab(name):
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", name).lower()


def tokens(d):
    """Path data -> [(command, [numbers])], arc flags read as single digits."""
    out, i, cmd = [], 0, None
    d = d.strip()
    while i < len(d):
        c = d[i]
        if c.isalpha():
            cmd = c
            i += 1
            out.append((cmd, []))
            continue
        if c in " ,\t\n\r":
            i += 1
            continue
        if cmd is None:
            raise ValueError(f"path data does not start with a command: {d[:30]!r}")
        args = out[-1][1]
        n = ARGS[cmd.upper()]
        if n == 0:
            raise ValueError(f"number after Z in {d[:40]!r}")
        if len(args) == n:          # an implicit repeat of the command
            # M becomes L, m becomes l (SVG rule)
            cmd = {"M": "L", "m": "l"}.get(cmd, cmd)
            out.append((cmd, []))
            args = out[-1][1]
        if cmd.upper() == "A" and len(args) % 7 in (3, 4):   # a flag: one digit
            if c not in "01":
                raise ValueError(f"arc flag {c!r} in {d[:40]!r}")
            args.append(float(c))
            i += 1
            continue
        m = NUM.match(d, i)
        if not m:
            raise ValueError(f"cannot read {d[i:i + 20]!r}")
        args.append(float(m.group()))
        i = m.end()
    return out


def fmt(v):
    s = f"{round(v, 3):.3f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def absolute(d, dx=0.0, dy=0.0):
    """Path data -> absolute commands (M L H V C S Q T A Z), moved by (dx, dy).
    Subpaths that are only a moveto are dropped."""
    x = y = sx = sy = 0.0
    subpaths, cur = [], []

    def close_sub():
        if any(c[0] != "M" for c in cur):
            subpaths.append(list(cur))
        cur.clear()

    for cmd, a in tokens(d):
        up, rel = cmd.upper(), cmd.islower()
        if up == "Z":
            cur.append(("Z", []))
            x, y = sx, sy
            continue
        if up == "M":
            close_sub()
            x, y = (x + a[0], y + a[1]) if rel else (a[0], a[1])
            sx, sy = x, y
            cur.append(("M", [x, y]))
            continue
        if not cur:   # a drawing command right after Z: starts at the subpath start
            cur.append(("M", [x, y]))
        if up == "H":
            x = x + a[0] if rel else a[0]
            cur.append(("L", [x, y]))
        elif up == "V":
            y = y + a[0] if rel else a[0]
            cur.append(("L", [x, y]))
        elif up == "A":
            ex, ey = (x + a[5], y + a[6]) if rel else (a[5], a[6])
            cur.append(("A", [a[0], a[1], a[2], a[3], a[4], ex, ey]))
            x, y = ex, ey
        else:
            pts = [(a[k] + (x if rel else 0), a[k + 1] + (y if rel else 0)) for k in range(0, len(a), 2)]
            cur.append((up, [v for p in pts for v in p]))
            x, y = pts[-1]
    close_sub()

    out = []
    for sub in subpaths:
        for cmd, a in sub:
            if cmd == "A":
                vals = [fmt(a[0]), fmt(a[1]), fmt(a[2]), str(int(a[3])), str(int(a[4])), fmt(a[5] + dx), fmt(a[6] + dy)]
            else:
                vals = [fmt(v + (dx if k % 2 == 0 else dy)) for k, v in enumerate(a)]
            out.append(cmd + " ".join(vals))
    return "".join(out)


def circle(cx, cy, r):
    return f"M{cx - r} {cy}A{r} {r} 0 1 0 {cx + r} {cy}A{r} {r} 0 1 0 {cx - r} {cy}Z"


TRANSLATE = re.compile(r"^\s*translate\(\s*(" + NUM.pattern + r")(?:[\s,]+(" + NUM.pattern + r"))?\s*\)\s*$")


def parse_icon(path):
    root = ET.parse(path).getroot()
    box = [float(v) for v in root.get("viewBox").replace(",", " ").split()]
    parts = []

    def walk(el, fill, rule, dx, dy):
        t = el.get("transform")
        if t:
            m = TRANSLATE.match(t)
            if not m:
                raise ValueError(f"{path.name}: transform {t!r} is not a translate()")
            dx, dy = dx + float(m.group(1)), dy + float(m.group(2) or 0)
        fill = el.get("fill", fill)
        rule = el.get("fill-rule", rule)
        tag = el.tag.replace(SVGNS, "")
        if tag == "path":
            d = absolute(el.get("d"), dx, dy)
        elif tag == "circle":
            d = absolute(circle(float(el.get("cx", 0)), float(el.get("cy", 0)), float(el.get("r"))), dx, dy)
        elif tag in ("svg", "g"):
            for child in el:
                walk(child, fill, rule, dx, dy)
            return
        else:
            raise ValueError(f"{path.name}: <{tag}> is not supported")
        key = fill.lower() if fill else None
        if key not in TONES:
            raise ValueError(f"{path.name}: colour {fill} has no tone (add it to TONES)")
        if d:
            part = {"d": d, "tone": TONES[key]}
            if rule == "evenodd":
                part["rule"] = "evenodd"
            parts.append(part)

    walk(root, None, None, 0.0, 0.0)
    return {"box": [fmt(v) for v in box], "parts": parts}


def build(set_dir):
    icons = {}
    for f in sorted(set_dir.rglob("*.svg")):
        name = kebab(f.stem)
        if name in icons:
            raise ValueError(f"two icons are called {name}")
        icons[name] = parse_icon(f)
    source = (set_dir / "SOURCE.txt").read_text(encoding="utf-8").strip().splitlines()[0]
    lines = [
        f"// Icon set for <icon> (engine/icon.js): {source}",
        "// Licence: icons/LICENSE.txt beside this file. Generated by icons.py in the",
        "// framework repo from engine/extras/icons/svg/; do not edit.",
        "// name -> [viewBox x, y, w, h, parts]; part: [tone, path data, fill rule ('' = nonzero)].",
        "// Paths absolute, every subpath starts with M. Tones: ink (currentColor), bg, faint.",
        "export default {",
    ]
    for name in sorted(icons):
        ic = icons[name]
        parts = ", ".join(json.dumps([p["tone"], p["d"], p.get("rule", "")]) for p in ic["parts"])
        lines.append(f"  {json.dumps(name)}: [{', '.join(ic['box'])}, [{parts}]],")
    lines.append("};")
    return "\n".join(lines) + "\n", len(icons)


def main():
    check = "--check" in sys.argv[1:]
    if not SOURCE.is_dir():
        print(f"No icon set installed ({SOURCE.relative_to(ROOT)} is missing); nothing to do.")
        sys.exit(0)
    text, n = build(SOURCE)
    lic_src = SOURCE / "LICENSE"
    same = TARGET.is_file() and TARGET.read_text(encoding="utf-8") == text
    lic_same = LICENCE.is_file() and LICENCE.read_bytes() == lic_src.read_bytes()
    if check:
        if not (same and lic_same):
            print(f"{TARGET.relative_to(ROOT)}: not current, run python icons.py")
            sys.exit(1)
        print(f"{TARGET.relative_to(ROOT)}: current ({n} icons)")
        sys.exit(0)
    TARGET.write_text(text, encoding="utf-8", newline="\n")
    shutil.copyfile(lic_src, LICENCE)
    print(f"{TARGET.relative_to(ROOT)}: {n} icons, {len(text.encode()) // 1024} KB")


if __name__ == "__main__":
    main()
