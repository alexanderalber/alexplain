"""Selftest of glyphs.py: the font reader on hand-made inputs, and the checked-in
glyph modules (engine/fonts/*.glyphs.js) against what the fonts give.

    python tests/glyphs_selftest.py

Standard library only, a few seconds.
"""
import struct
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))
import glyphs as G  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
passed = failed = 0


def check(name, ok, extra=''):
    global passed, failed
    if ok:
        passed += 1
        print(f'ok   {name}')
    else:
        failed += 1
        print(f'FAIL {name} {extra}')


def enc(n):
    """A charstring number (Type 2)."""
    if -107 <= n <= 107:
        return bytes([n + 139])
    if 108 <= n <= 1131:
        n -= 108
        return bytes([(n >> 8) + 247, n & 255])
    if -1131 <= n <= -108:
        n = -n - 108
        return bytes([(n >> 8) + 251, n & 255])
    return b'\x1c' + struct.pack('>h', n)


def charstring(*parts):
    out = b''
    for p in parts:
        out += b''.join(enc(v) for v in p) if isinstance(p, tuple) else bytes(p)
    return out


def outline(code, subrs=(), gsubrs=()):
    cff = G.CFF.__new__(G.CFF)
    cff.charstrings, cff.subrs, cff.gsubrs = [code], list(subrs), list(gsubrs)
    return cff.outline(0)


# --- charstrings ----------------------------------------------------------------------

# A square with the advance width in front: width 500, rmoveto 100 0, three lines, endchar.
sq = outline(charstring((500, 100, 0), [21], (300,), [6], (300,), [7], (-300,), [6], [14]))
check('charstring: width dropped, rmoveto, alternating hlineto/vlineto',
      sq == [[('M', 100, 0), ('L', 400, 0), ('L', 400, 300), ('L', 100, 300)]], sq)

# Stems and a hintmask: the mask bytes are skipped (2 stems -> 1 byte).
hm = outline(charstring((10, 20, 30, 40), [1], [19, 0xFF], (5, 5), [21], (10, 0), [5], [14]))
check('charstring: hstem, hintmask with its mask byte', hm == [[('M', 5, 5), ('L', 15, 5)]], hm)

# hvcurveto with a final extra argument, and a local subroutine (bias 107 for < 1240 subrs).
sub = charstring((0, 0), [21], [11])
cv = outline(charstring((-107,), [10], (10, 5, 5, 10, 3), [31], [14]), subrs=[sub])
check('charstring: callsubr with bias, hvcurveto with the last delta',
      cv == [[('M', 0, 0), ('C', 10, 0, 15, 5, 18, 15)]], cv)

# Two contours: the second moveto starts a new one (CFF goes on from the last point).
two = outline(charstring((0, 0), [21], (10, 0), [5], (5, 5), [21], (0, 10), [5], [14]))
check('charstring: a second moveto opens a second contour', len(two) == 2 and two[1][0] == ('M', 15, 5), two)

# seac (endchar with an accent) is refused, not drawn wrong.
try:
    outline(charstring((0, 0, 0, 65, 194), [14]))
    check('charstring: endchar with an accent (seac) is refused', False)
except ValueError:
    check('charstring: endchar with an accent (seac) is refused', True)

# --- glyf (quadratic outlines) ------------------------------------------------------------

def simple_glyph(contours):
    """glyf bytes of a simple glyph: contours of (x, y, on curve), coordinates as words."""
    pts = [p for c in contours for p in c]
    ends, k = [], -1
    for c in contours:
        k += len(c)
        ends.append(k)
    out = struct.pack('>hhhhh', len(contours), 0, 0, 0, 0) + struct.pack(f'>{len(ends)}H', *ends) + struct.pack('>H', 0)
    out += bytes(1 if on else 0 for _, _, on in pts)
    x = y = 0
    xs, ys = b'', b''
    for px, py, _ in pts:
        xs += struct.pack('>h', px - x)
        ys += struct.pack('>h', py - y)
        x, y = px, py
    return out + xs + ys


def glyf_of(*glyphs):
    g = G.Glyf.__new__(G.Glyf)
    g.glyf, g.loca = b'', [0]
    for b in glyphs:
        g.glyf += b
        g.loca.append(len(g.glyf))
    return g


# A square (on-curve points only), and a rounded shape: two off-curve points in a row
# have their midpoint on the curve; a contour that starts off curve starts at an on one.
sq_g = glyf_of(simple_glyph([[(0, 0, True), (100, 0, True), (100, 100, True), (0, 100, True)]]))
check('glyf: lines, the closing line left to z', sq_g.outline(0) == [[('M', 0, 0), ('L', 100, 0), ('L', 100, 100), ('L', 0, 100)]], sq_g.outline(0))
rd = glyf_of(simple_glyph([[(0, 100, False), (0, 0, True), (100, 0, False), (100, 100, False)]])).outline(0)
check('glyf: implied on-curve midpoint, start at an on-curve point, closing curve kept',
      rd == [[('M', 0, 0), ('Q', 100, 0, 100, 50), ('Q', 100, 100, 50, 100), ('Q', 0, 100, 0, 0)]], rd)

# A component: the square again, moved by (10, -5) and scaled by 0.5 (F2Dot14).
comp = struct.pack('>hhhhh', -1, 0, 0, 0, 0) + struct.pack('>HHhhh', 0x1 | 0x2 | 0x8, 0, 10, -5, 8192)
cg = glyf_of(simple_glyph([[(0, 0, True), (100, 0, True), (100, 100, True), (0, 100, True)]]), comp).outline(1)
check('glyf: a component with offset and scale', cg == [[('M', 10, -5), ('L', 60, -5), ('L', 60, 45), ('L', 10, 45)]], cg)
pm = struct.pack('>hhhhh', -1, 0, 0, 0, 0) + struct.pack('>HHBB', 0, 0, 1, 2)
try:
    glyf_of(simple_glyph([[(0, 0, True)]]), pm).outline(1)
    check('glyf: a component placed by matching points is refused', False)
except ValueError:
    check('glyf: a component placed by matching points is refused', True)

# --- dicts and paths ----------------------------------------------------------------------

d = G.cff_dict(bytes([139 + 5, 17, 28, 0x12, 0x34, 247, 0, 251, 0, 18, 30, 0x1a, 0x5f, 12, 7]))
check('CFF dict: small, short, 2-byte numbers and a real, one- and two-byte operators',
      d[17] == [5] and d[18] == [0x1234, 108, -108] and abs(d[1207][0] - 1.5) < 1e-9, d)

p = G.path_d([[('M', 10, 0), ('L', 20, 0), ('C', 20, 10, 10, 10, 10, 5)], [('M', 0, 0), ('L', 1.25, 0)]])
check('path: absolute M per contour, relative rest, y flipped, z after each contour',
      p == 'M10 0l10 0c0-10-10-10-10-5zM0 0l1.2 0z', p)

# --- the fonts and the modules ----------------------------------------------------------------

tables = G.read_woff((G.FONTS / 'modern-serif-regular.woff').read_bytes())
upem, ascent, descent, adv = G.read_metrics(tables)
cmap = G.read_cmap(tables['cmap'])
check('regular: 1000 units per em, cmap with Latin and Greek', upem == 1000 and ord('A') in cmap and ord('α') in cmap and ord('ﬁ') in cmap)
kern = G.read_kerning(tables['GPOS'])
check('regular: GPOS kerning of AV is -111 (cmr10)', kern.get((cmap[ord('A')], cmap[ord('V')])) == -111, kern.get((cmap[ord('A')], cmap[ord('V')])))

font = G.build('regular')
check('regular: every glyph of the set has an outline or is a space',
      all(d or ch.isspace() or ch in '​⁠' or ord(ch) in range(0x2000, 0x2010) for ch, (_, d) in font['glyphs'].items()),
      [ch for ch, (_, d) in font['glyphs'].items() if not d])

inter = G.build_inter()
check('Inter: three instances, every character with three paths of the same commands',
      all(len(a) == 3 and len(ds) == 3 for a, ds in inter['glyphs'].values()) and 'ß' in inter['glyphs'] and 'Ł' in inter['glyphs'])
check('Inter: no ligature glyphs (Inter has no liga)', not any(0xFB00 <= ord(c) <= 0xFB04 for c in inter['glyphs']))
check('Inter: kerning of the lookups added up, "AV" -140 at weight 400 (as HarfBuzz)', inter['kern'].get('AV', [0, 0, 0])[1] == -140, inter['kern'].get('AV'))
r = G.inter_ranges()
check('Inter: the unicode-ranges of alexplain.css, two files', set(r) == {'latin', 'latin-ext'} and (0, 0xFF) in r['latin'], r.keys())

check('python glyphs.py --check: the checked-in modules are up to date', G.main(['--check']) == 0)

print(f'\n{failed} failed, {passed} ok' if failed else f'\nall ok ({passed} checks)')
sys.exit(1 if failed else 0)
