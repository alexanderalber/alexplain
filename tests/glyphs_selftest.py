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

check('python glyphs.py --check: the checked-in modules are up to date', G.main(['--check']) == 0)

print(f'\n{failed} failed, {passed} ok' if failed else f'\nall ok ({passed} checks)')
sys.exit(1 if failed else 0)
