"""Writes the glyph outlines of the bundled Computer Modern (engine/fonts/
modern-serif-*.woff) as ES modules for <h2 write>, the hand-written text of
engine/write.js.

    python glyphs.py [--check]

Without arguments (Run button) it writes engine/fonts/modern-serif-<cut>.glyphs.js
for the four cuts. --check writes nothing and fails if a module is not what
the fonts give (tests/glyphs_selftest.py runs it).

The browser cannot hand out the outlines of a CSS font, so they are read here
once, from the font files the engine already ships, and checked in. The
engine then only lays them out (advance widths plus pair kerning) and draws
them; text in a talk stays plain text. Only for the framework repo: a talk
never runs this.

Reads WOFF 1 (zlib) with CFF outlines (Type 2 charstrings), cmap formats 4
and 12, hmtx and pair kerning from GPOS (lookup type 2, formats 1 and 2, also
behind extension lookups). No GSUB: the f-ligatures are taken by their
Unicode code points instead. No hinting. Standard library only.
"""
import argparse
import struct
import sys
import zlib
from pathlib import Path

REPO = Path(__file__).resolve().parent
FONTS = REPO / 'engine' / 'fonts'
CUTS = ('regular', 'bold', 'italic', 'bolditalic')


# --- container -----------------------------------------------------------------

def read_woff(data):
    """{tag: bytes} of the tables of a WOFF 1 file (or a bare OTF/TTF)."""
    if data[:4] != b'wOFF':
        return read_sfnt(data)
    (num,) = struct.unpack_from('>H', data, 12)
    tables = {}
    for i in range(num):
        tag, off, comp, orig, _ = struct.unpack_from('>4sIIII', data, 44 + 20 * i)
        raw = data[off:off + comp]
        tables[tag.decode('latin-1')] = zlib.decompress(raw) if comp < orig else raw
    return tables


def read_sfnt(data):
    (num,) = struct.unpack_from('>H', data, 4)
    tables = {}
    for i in range(num):
        tag, _, off, length = struct.unpack_from('>4sIII', data, 12 + 16 * i)
        tables[tag.decode('latin-1')] = data[off:off + length]
    return tables


# --- simple tables ---------------------------------------------------------------

def read_cmap(t):
    """{codepoint: glyph id} from the best Unicode subtable."""
    (_, num) = struct.unpack_from('>HH', t, 0)
    subs = {}
    for i in range(num):
        pid, eid, off = struct.unpack_from('>HHI', t, 4 + 8 * i)
        subs[(pid, eid)] = off
    for key in ((3, 10), (0, 4), (3, 1), (0, 3), (0, 6), (0, 2), (0, 1), (0, 0)):
        if key in subs:
            off = subs[key]
            break
    else:
        raise ValueError('cmap: no Unicode subtable')
    (fmt,) = struct.unpack_from('>H', t, off)
    out = {}
    if fmt == 4:
        (segx2,) = struct.unpack_from('>H', t, off + 6)
        n = segx2 // 2
        ends = struct.unpack_from(f'>{n}H', t, off + 14)
        starts = struct.unpack_from(f'>{n}H', t, off + 16 + segx2)
        deltas = struct.unpack_from(f'>{n}h', t, off + 16 + 2 * segx2)
        roff_at = off + 16 + 3 * segx2
        ranges = struct.unpack_from(f'>{n}H', t, roff_at)
        for k in range(n):
            for c in range(starts[k], ends[k] + 1):
                if c == 0xFFFF:
                    continue
                if ranges[k] == 0:
                    g = (c + deltas[k]) & 0xFFFF
                else:
                    at = roff_at + 2 * k + ranges[k] + 2 * (c - starts[k])
                    (g,) = struct.unpack_from('>H', t, at)
                    if g:
                        g = (g + deltas[k]) & 0xFFFF
                if g:
                    out[c] = g
    elif fmt == 12:
        (n,) = struct.unpack_from('>I', t, off + 12)
        for k in range(n):
            a, b, g = struct.unpack_from('>III', t, off + 16 + 12 * k)
            for c in range(a, b + 1):
                out[c] = g + c - a
    else:
        raise ValueError(f'cmap: format {fmt} not supported')
    return out


def read_metrics(tables):
    (upem,) = struct.unpack_from('>H', tables['head'], 18)
    ascent, descent = struct.unpack_from('>hh', tables['hhea'], 4)
    (nmetrics,) = struct.unpack_from('>H', tables['hhea'], 34)
    (nglyphs,) = struct.unpack_from('>H', tables['maxp'], 4)
    hmtx = tables['hmtx']
    adv = [struct.unpack_from('>H', hmtx, 4 * i)[0] for i in range(nmetrics)]
    adv += [adv[-1]] * (nglyphs - nmetrics)
    return upem, ascent, descent, adv


# --- CFF -------------------------------------------------------------------------

def cff_index(b, pos):
    """([bytes], position after the INDEX)."""
    (count,) = struct.unpack_from('>H', b, pos)
    if count == 0:
        return [], pos + 2
    osize = b[pos + 2]
    offs = []
    for i in range(count + 1):
        p = pos + 3 + i * osize
        offs.append(int.from_bytes(b[p:p + osize], 'big'))
    base = pos + 3 + (count + 1) * osize - 1
    return [b[base + offs[i]:base + offs[i + 1]] for i in range(count)], base + offs[-1]


def cff_real(b, i):
    s = ''
    while True:
        byte = b[i]
        i += 1
        for nib in (byte >> 4, byte & 15):
            if nib == 15:
                return float(s or 0), i
            s += '0123456789.EE?-'[nib] if nib != 12 else 'E-'
            if nib == 11:
                s = s[:-1] + 'E'


def cff_dict(b):
    """{operator: [operands]}; two-byte operators as 1200 + second byte."""
    out, ops, i = {}, [], 0
    while i < len(b):
        v = b[i]
        if v <= 21:
            op = 1200 + b[i + 1] if v == 12 else v
            i += 2 if v == 12 else 1
            out[op], ops = ops, []
        elif v == 28:
            ops.append(struct.unpack_from('>h', b, i + 1)[0]); i += 3
        elif v == 29:
            ops.append(struct.unpack_from('>i', b, i + 1)[0]); i += 5
        elif v == 30:
            x, i = cff_real(b, i + 1); ops.append(x)
        elif 32 <= v <= 246:
            ops.append(v - 139); i += 1
        elif 247 <= v <= 250:
            ops.append((v - 247) * 256 + b[i + 1] + 108); i += 2
        elif 251 <= v <= 254:
            ops.append(-(v - 251) * 256 - b[i + 1] - 108); i += 2
        else:
            raise ValueError(f'CFF dict: byte {v}')
    return out


def bias(subrs):
    n = len(subrs)
    return 107 if n < 1240 else 1131 if n < 33900 else 32768


class CFF:
    def __init__(self, b):
        hdr = b[2]
        _, pos = cff_index(b, hdr)                 # names
        tops, pos = cff_index(b, pos)
        _, pos = cff_index(b, pos)                 # strings
        self.gsubrs, _ = cff_index(b, pos)
        top = cff_dict(tops[0])
        if 1230 in top:
            raise ValueError('CFF: CID-keyed fonts are not supported')
        self.charstrings, _ = cff_index(b, top[17][0])
        size, off = top[18]
        priv = cff_dict(b[off:off + size])
        self.subrs = cff_index(b, off + priv[19][0])[0] if 19 in priv else []

    def outline(self, gid):
        """The glyph as a list of contours, each [('M', x, y), ('L', x, y) | ('C', x1, y1, x2, y2, x, y), ...]."""
        st = {'x': 0.0, 'y': 0.0, 'stems': 0, 'width': False, 'contours': [], 'done': False}
        self._run(self.charstrings[gid], st, [], 0)
        return [c for c in st['contours'] if len(c) > 1]

    def _run(self, code, st, stack, depth):
        if depth > 10:
            raise ValueError('CFF: subroutines nested too deep')
        cs = st['contours']

        def move(dx, dy):
            st['x'] += dx; st['y'] += dy
            cs.append([('M', st['x'], st['y'])])

        def line(dx, dy):
            st['x'] += dx; st['y'] += dy
            cs[-1].append(('L', st['x'], st['y']))

        def curve(a, b, c, d, e, f):
            x1, y1 = st['x'] + a, st['y'] + b
            x2, y2 = x1 + c, y1 + d
            st['x'], st['y'] = x2 + e, y2 + f
            cs[-1].append(('C', x1, y1, x2, y2, st['x'], st['y']))

        def width(n_args):
            # the first stack-clearing operator may carry the advance width first
            if not st['width'] and len(stack) > n_args:
                del stack[0]
            st['width'] = True

        i = 0
        while i < len(code):
            v = code[i]
            if v >= 32 or v == 28:
                if v == 28:
                    stack.append(struct.unpack_from('>h', code, i + 1)[0]); i += 3
                elif v <= 246:
                    stack.append(v - 139); i += 1
                elif v <= 250:
                    stack.append((v - 247) * 256 + code[i + 1] + 108); i += 2
                elif v <= 254:
                    stack.append(-(v - 251) * 256 - code[i + 1] - 108); i += 2
                else:
                    stack.append(struct.unpack_from('>i', code, i + 1)[0] / 65536); i += 5
                continue
            i += 1
            if v in (1, 3, 18, 23):                       # hstem vstem hstemhm vstemhm
                width(len(stack) // 2 * 2)
                st['stems'] += len(stack) // 2
                stack.clear()
            elif v in (19, 20):                           # hintmask cntrmask
                width(len(stack) // 2 * 2)
                st['stems'] += len(stack) // 2
                stack.clear()
                i += (st['stems'] + 7) // 8
            elif v == 21:                                 # rmoveto
                width(2); move(stack[0], stack[1]); stack.clear()
            elif v == 22:                                 # hmoveto
                width(1); move(stack[0], 0); stack.clear()
            elif v == 4:                                  # vmoveto
                width(1); move(0, stack[0]); stack.clear()
            elif v == 5:                                  # rlineto
                for k in range(0, len(stack) - 1, 2):
                    line(stack[k], stack[k + 1])
                stack.clear()
            elif v in (6, 7):                             # hlineto vlineto
                horiz = v == 6
                for a in stack:
                    line(a, 0) if horiz else line(0, a)
                    horiz = not horiz
                stack.clear()
            elif v == 8:                                  # rrcurveto
                for k in range(0, len(stack) - 5, 6):
                    curve(*stack[k:k + 6])
                stack.clear()
            elif v == 24:                                 # rcurveline
                k = 0
                while k + 6 <= len(stack) - 2:
                    curve(*stack[k:k + 6]); k += 6
                line(stack[k], stack[k + 1]); stack.clear()
            elif v == 25:                                 # rlinecurve
                k = 0
                while k + 2 <= len(stack) - 6:
                    line(stack[k], stack[k + 1]); k += 2
                curve(*stack[k:k + 6]); stack.clear()
            elif v in (26, 27):                           # vvcurveto hhcurveto
                s = list(stack); stack.clear()
                first = s.pop(0) if len(s) % 4 else 0
                for k in range(0, len(s) - 3, 4):
                    a, b, c, d = s[k:k + 4]
                    if v == 26:
                        curve(first, a, b, c, 0, d)
                    else:
                        curve(a, first, b, c, d, 0)
                    first = 0
            elif v in (30, 31):                           # vhcurveto hvcurveto
                s = list(stack); stack.clear()
                horiz = v == 31
                k = 0
                while k + 4 <= len(s):
                    last = s[k + 4] if len(s) - k == 5 else 0
                    a, b, c, d = s[k:k + 4]
                    if horiz:
                        curve(a, 0, b, c, last, d)
                    else:
                        curve(0, a, b, c, d, last)
                    horiz = not horiz
                    k += 4
            elif v == 10 or v == 29:                      # callsubr callgsubr
                subrs = self.subrs if v == 10 else self.gsubrs
                n = int(stack.pop()) + bias(subrs)
                self._run(subrs[n], st, stack, depth + 1)
                if st['done']:
                    return
            elif v == 11:                                 # return
                return
            elif v == 14:                                 # endchar
                if len(stack) in (4, 5):
                    raise ValueError('CFF: endchar with accent (seac) is not supported')
                width(0)
                stack.clear()
                st['done'] = True
                return
            elif v == 12:                                 # escape: flex and arithmetic
                w = code[i]; i += 1
                s = list(stack); stack.clear()
                if w == 35:                               # flex
                    curve(*s[0:6]); curve(*s[6:12])
                elif w == 34:                             # hflex
                    curve(s[0], 0, s[1], s[2], s[3], 0)
                    curve(s[4], 0, s[5], -s[2], s[6], 0)
                elif w == 36:                             # hflex1
                    y0 = st['y']
                    curve(s[0], s[1], s[2], s[3], s[4], 0)
                    curve(s[5], 0, s[6], s[7], s[8], y0 - st['y'] - s[7])
                elif w == 37:                             # flex1
                    x0, y0 = st['x'], st['y']
                    dx = sum(s[0:10:2]); dy = sum(s[1:10:2])
                    curve(*s[0:6])
                    if abs(dx) > abs(dy):
                        curve(s[6], s[7], s[8], s[9], s[10], y0 - (st['y'] + s[7] + s[9]))
                    else:
                        curve(s[6], s[7], s[8], s[9], x0 - (st['x'] + s[6] + s[8]), s[10])
                else:
                    raise ValueError(f'CFF: operator 12 {w} not supported')
            else:
                raise ValueError(f'CFF: operator {v} not supported')


# --- GPOS pair kerning --------------------------------------------------------------

def coverage(t, off):
    fmt, n = struct.unpack_from('>HH', t, off)
    if fmt == 1:
        return list(struct.unpack_from(f'>{n}H', t, off + 4))
    out = []
    for k in range(n):
        a, b, _ = struct.unpack_from('>HHH', t, off + 4 + 6 * k)
        out.extend(range(a, b + 1))
    return out


def classdef(t, off):
    (fmt,) = struct.unpack_from('>H', t, off)
    out = {}
    if fmt == 1:
        start, n = struct.unpack_from('>HH', t, off + 2)
        for k, c in enumerate(struct.unpack_from(f'>{n}H', t, off + 6)):
            out[start + k] = c
    else:
        (n,) = struct.unpack_from('>H', t, off + 2)
        for k in range(n):
            a, b, c = struct.unpack_from('>HHH', t, off + 4 + 6 * k)
            for g in range(a, b + 1):
                out[g] = c
    return out


def value_size(fmt):
    return 2 * bin(fmt).count('1')


def x_advance(t, off, fmt):
    """XAdvance of a ValueRecord (0 if the format has none)."""
    if not fmt & 4:
        return 0
    skip = 2 * bin(fmt & 3).count('1')
    return struct.unpack_from('>h', t, off + skip)[0]


def read_kerning(t):
    """{(left gid, right gid): x advance adjustment} of the kern feature."""
    _, script_off, feat_off, lookup_off = struct.unpack_from('>IHHH', t, 0)
    (nfeat,) = struct.unpack_from('>H', t, feat_off)
    lookups = set()
    for k in range(nfeat):
        tag, off = struct.unpack_from('>4sH', t, feat_off + 2 + 6 * k)
        if tag == b'kern':
            (n,) = struct.unpack_from('>H', t, feat_off + off + 2)
            lookups.update(struct.unpack_from(f'>{n}H', t, feat_off + off + 4))
    (nlook,) = struct.unpack_from('>H', t, lookup_off)
    pairs = {}
    for li in sorted(lookups):
        if li >= nlook:
            continue
        (loff,) = struct.unpack_from('>H', t, lookup_off + 2 + 2 * li)
        base = lookup_off + loff
        ltype, _, nsub = struct.unpack_from('>HHH', t, base)
        for s in range(nsub):
            (soff,) = struct.unpack_from('>H', t, base + 6 + 2 * s)
            sub, typ = base + soff, ltype
            if typ == 9:
                _, typ, ext = struct.unpack_from('>HHI', t, sub)
                sub += ext
            if typ != 2:
                continue
            fmt, cov_off, vf1, vf2 = struct.unpack_from('>HHHH', t, sub)
            cov = coverage(t, sub + cov_off)
            s1, s2 = value_size(vf1), value_size(vf2)
            if fmt == 1:
                (nsets,) = struct.unpack_from('>H', t, sub + 8)
                for k, left in enumerate(cov[:nsets]):
                    (ps,) = struct.unpack_from('>H', t, sub + 10 + 2 * k)
                    ps += sub
                    (npv,) = struct.unpack_from('>H', t, ps)
                    for j in range(npv):
                        at = ps + 2 + j * (2 + s1 + s2)
                        (right,) = struct.unpack_from('>H', t, at)
                        v = x_advance(t, at + 2, vf1)
                        pairs.setdefault((left, right), v)   # the first lookup that has the pair wins
            elif fmt == 2:
                c1_off, c2_off, n1, n2 = struct.unpack_from('>HHHH', t, sub + 8)
                cd1, cd2 = classdef(t, sub + c1_off), classdef(t, sub + c2_off)
                rec = s1 + s2
                rights = {}
                for g, c in cd2.items():
                    rights.setdefault(c, []).append(g)
                for left in cov:
                    c1 = cd1.get(left, 0)
                    for c2 in range(1, n2):              # class 0 on the right: every other glyph, never kerned here
                        v = x_advance(t, sub + 16 + (c1 * n2 + c2) * rec, vf1)
                        if v:
                            for right in rights.get(c2, []):
                                pairs.setdefault((left, right), v)
    return pairs


# --- output -------------------------------------------------------------------------

def num(v):
    r = round(v)
    return str(r) if abs(v - r) < 0.05 else f'{v:.1f}'


def path_d(contours):
    """SVG path data, y flipped (SVG grows downwards). Each contour starts with
    an absolute M (after a Z the pen is back at the contour's start, while CFF
    goes on from its last point); the rest is relative, which is shorter."""
    parts = []
    for c in contours:
        x = y = 0.0
        for k, seg in enumerate(c):
            pts = seg[1:]
            if k == 0:
                parts.append('M' + ' '.join(num(v if j % 2 == 0 else -v) for j, v in enumerate(pts)))
            else:
                rel = [v - (x if j % 2 == 0 else y) for j, v in enumerate(pts)]
                parts.append(seg[0].lower() + ' '.join(num(v if j % 2 == 0 else -v) for j, v in enumerate(rel)))
            x, y = pts[-2], pts[-1]
        parts.append('z')
    return ''.join(parts).replace(' -', '-')


def wanted(cp):
    """The characters a talk writes by hand: printable Latin, Latin-1 and Latin Extended-A,
    Greek, general punctuation, arrows and the mathematical operators of the subset, and
    the ligatures ff, fi, fl, ffi, ffl (engine/core/write.js puts them in, as TeX does)."""
    return (0x20 <= cp <= 0x7E or 0xA0 <= cp <= 0x17F or 0x370 <= cp <= 0x3FF
            or 0x2010 <= cp <= 0x205F or 0x2190 <= cp <= 0x21FF or 0x2200 <= cp <= 0x22FF
            or 0xFB00 <= cp <= 0xFB04)


def build(cut):
    tables = read_woff((FONTS / f'modern-serif-{cut}.woff').read_bytes())
    upem, ascent, descent, adv = read_metrics(tables)
    cmap = {cp: g for cp, g in read_cmap(tables['cmap']).items() if wanted(cp)}
    cff = CFF(tables['CFF '])
    glyphs = {}
    for cp in sorted(cmap):
        g = cmap[cp]
        glyphs[chr(cp)] = (adv[g], path_d(cff.outline(g)))
    kern = read_kerning(tables['GPOS']) if 'GPOS' in tables else {}
    by_gid = {}
    for cp, g in cmap.items():
        by_gid.setdefault(g, []).append(chr(cp))
    pairs = {}
    for (l, r), v in kern.items():
        if v and l in by_gid and r in by_gid:
            for a in by_gid[l]:
                for b in by_gid[r]:
                    pairs[a + b] = v
    return {'em': upem, 'ascent': ascent, 'descent': -descent, 'glyphs': glyphs, 'kern': pairs}


def js_string(s):
    out = []
    for ch in s:
        if ch in '\\\'':
            out.append('\\' + ch)
        elif ord(ch) < 0x20 or 0x7F <= ord(ch) <= 0x9F or ch in '  ':
            out.append(f'\\u{ord(ch):04x}')
        else:
            out.append(ch)
    return "'" + ''.join(out) + "'"


def module(cut, font):
    lines = [
        f'// Glyph outlines of AX Modern Serif {cut} (CMU Serif, SIL Open Font License 1.1,',
        '// see FONTS.txt), for <h2 write> (engine/write.js). Generated by glyphs.py in',
        '// the framework repo from the .woff beside this file; do not edit.',
        '// Units: em units of the font; y grows downwards, the baseline is 0.',
        '// glyphs: character -> [advance width, SVG path]; kern: pair -> adjustment.',
        'export default {',
        f"  em: {font['em']}, ascent: {font['ascent']}, descent: {font['descent']},",
        '  glyphs: {',
    ]
    for ch, (a, d) in font['glyphs'].items():
        lines.append(f'    {js_string(ch)}: [{a}, {js_string(d)}],')
    lines.append('  },')
    lines.append('  kern: {')
    items = sorted(font['kern'].items())
    for k in range(0, len(items), 8):
        lines.append('    ' + ' '.join(f'{js_string(p)}: {v},' for p, v in items[k:k + 8]))
    lines.append('  },')
    lines.append('};')
    return '\n'.join(lines) + '\n'


def target(cut):
    return FONTS / f'modern-serif-{cut}.glyphs.js'


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--check', action='store_true', help='write nothing, fail if a module is out of date')
    args = ap.parse_args(argv)
    stale = []
    for cut in CUTS:
        font = build(cut)
        text = module(cut, font)
        path = target(cut)
        if args.check:
            if not path.exists() or path.read_text(encoding='utf-8') != text:
                stale.append(path.name)
            continue
        path.write_text(text, encoding='utf-8', newline='\n')
        print(f'{path.relative_to(REPO)}: {len(font["glyphs"])} glyphs, {len(font["kern"])} kerning pairs, '
              f'{len(text.encode()) // 1024} kB')
    if stale:
        print('out of date (run python glyphs.py): ' + ', '.join(stale))
        return 1
    if args.check:
        print('glyph modules are up to date')
    return 0


if __name__ == '__main__':
    sys.exit(main())
