// <h2 write>: text written by hand, glyph by glyph (engine/write.js). The
// pure part: layout of a line from the glyph tables of glyphs.py, the parts
// of a glyph's path, the timing and the attribute. No DOM access here, so the
// Node selftests can import this file directly.

// The four cuts of AX Modern Serif with outlines (engine/fonts/*.glyphs.js).
export const CUTS = ['regular', 'bold', 'italic', 'bolditalic'];

// The cut for a computed font-weight and font-style.
export function cutOf(weight, style) {
  const bold = Number(weight) >= 600 || weight === 'bold' || weight === 'bolder';
  const italic = /italic|oblique/.test(String(style));
  return (bold ? 'bold' : '') + (italic ? 'italic' : '') || 'regular';
}

// The family whose outlines write a computed font-family: 'sans' (Inter,
// engine/fonts/inter.glyphs.js) if it starts with Inter, else 'serif' (AX
// Modern Serif). alexplain.css sets one of the two on every [write].
export function familyOf(fontFamily) {
  const first = String(fontFamily ?? '').split(',')[0].trim().replace(/^["']|["']$/g, '');
  return first.toLowerCase() === 'inter' ? 'sans' : 'serif';
}

// Inter: the weight (100 to 900) of a computed font-weight, as the browser
// asks the variable font for it, and whether it slants it (Inter is bundled
// upright only, so italic is the browser's synthetic oblique).
export function sansLook(weight, style) {
  const n = weight === 'bold' ? 700 : Number(weight);
  return {
    weight: Math.min(900, Math.max(100, Number.isFinite(n) ? n : 400)),
    oblique: /italic|oblique/.test(String(style)),
  };
}

// The slant of the browser's synthetic oblique (Chrome: x shifts by a
// quarter of the height above the baseline, about 14 degrees).
export const OBLIQUE = 0.25;

// The blend position of a weight in a variable font of glyphs.py (weights
// [low, default, high], avar [[from, to]]): -1 at low, 0 at default, 1 at high,
// through the axis map, as the browser normalizes the weight.
export function blendOf(font, weight) {
  const [lo, def, hi] = font.weights;
  const w = Math.min(hi, Math.max(lo, weight));
  const n = w < def ? (w - def) / (def - lo) : (w - def) / (hi - def);
  const map = font.avar;
  for (let k = 1; k < map.length; k++) {
    const [a, b] = map[k - 1], [c, d] = map[k];
    if (n <= c) return c === a ? d : b + (n - a) / (c - a) * (d - b);
  }
  return n;
}

const NUMBER = /-?(?:\d+\.?\d*|\.\d+)/g;
const round2 = v => String(Math.round(v * 100) / 100);

// A variable font of glyphs.py ({ weights, avar, glyphs: ch -> [[advances],
// path, path, path], kern: pair -> [values] }) at one weight, as layoutLine
// takes it: { em, ascent, descent, glyphs: ch -> [advance, path], kern }.
// Between two instances every number is their linear blend; the three paths
// have the same commands, number for number (glyphs.py checks that).
export function instanceAt(font, weight) {
  const t = blendOf(font, weight);
  const other = t < 0 ? 0 : 2, f = Math.abs(t);
  const mix = (base, end) => base + f * (end - base);
  const glyphs = {};
  for (const [ch, g] of Object.entries(font.glyphs)) {
    const advs = g[0], base = g[2];
    let d = base;
    if (f && base) {
      const ends = g[1 + other].match(NUMBER);
      let k = 0;
      // A minus that separated two numbers needs a space when the sign turns.
      d = base.replace(NUMBER, m => {
        const v = round2(mix(Number(m), Number(ends[k++])));
        return m[0] === '-' && v[0] !== '-' ? ' ' + v : v;
      });
    }
    glyphs[ch] = [mix(advs[1], advs[other]), d];
  }
  const kern = {};
  for (const [pair, v] of Object.entries(font.kern)) {
    const k = mix(v[1], v[other]);
    if (k) kern[pair] = k;
  }
  return { em: font.em, ascent: font.ascent, descent: font.descent, glyphs, kern };
}

// The text of the element as one line: white space collapsed, ends trimmed.
export const writeText = text => String(text ?? '').replace(/\s+/g, ' ').trim();

// A line of text set in font ({ em, ascent, descent, glyphs, kern }, see
// glyphs.py): [{ ch, x, d }] for every glyph with ink, the advance of the
// whole line and the characters the font lacks (each once, in order; they
// take the width of a space). Pair kerning between neighbours, f-ligatures.
// spacing: letter-spacing in em units of the font, added after every
// character as the browser does (the last one too); with it the browser sets
// no ligatures, and neither does this.
export function layoutLine(font, text, spacing = 0) {
  const chars = [...(spacing ? String(text) : ligatures(font, text))];
  const space = font.glyphs[' ']?.[0] ?? font.em / 3;
  const glyphs = [], missing = [];
  let x = 0;
  chars.forEach((ch, i) => {
    const g = font.glyphs[ch];
    if (!g) {
      if (!missing.includes(ch)) missing.push(ch);
      x += space + spacing;
      return;
    }
    if (g[1]) glyphs.push({ ch, x, d: g[1] });
    x += g[0] + spacing;
    const next = chars[i + 1];
    if (next !== undefined) x += font.kern[ch + next] || 0;
  });
  return { glyphs, width: x, missing };
}

// ff, fi, fl, ffi, ffl as one glyph each, where the font has it (TeX sets
// them so; the font's GSUB is not read, see glyphs.py).
const LIGATURES = [['ffi', 'ﬃ'], ['ffl', 'ﬄ'], ['ff', 'ﬀ'], ['fi', 'ﬁ'], ['fl', 'ﬂ']];
export function ligatures(font, text) {
  let out = String(text);
  for (const [seq, lig] of LIGATURES) if (font.glyphs[lig]) out = out.split(seq).join(lig);
  return out;
}

// The contours of a path as written by glyphs.py: each starts with an
// absolute M and ends with z. One path per contour lets every contour of a
// glyph be drawn at once, each along its own length.
export function contours(d) {
  return String(d).split(/(?=M)/).map(s => s.trim()).filter(Boolean);
}

// A computed letter-spacing ('normal', '-1.728px') in em units of a font
// of em units per em, at font size px.
export function unitsOf(letterSpacing, px, em) {
  const v = parseFloat(letterSpacing);
  return Number.isFinite(v) && px > 0 ? v / px * em : 0;
}

// True if an element with this morph name and text is the partner of a
// [write] with the same text on the slide before (kept: [{ morph, text }]):
// then the line stays written, it is not written a second time.
export function carriedOver(morph, text, kept) {
  return !!morph && kept.some(k => k.morph === morph && k.text === text);
}

// write="2500": the duration in ms of the whole line; no value: the default.
// { ms } or { problem }.
export function parseWrite(value) {
  const v = String(value ?? '').trim();
  if (v === '') return { ms: null };
  const n = Number(v.replace(/ms$/, ''));
  if (!Number.isFinite(n) || n <= 0) return { problem: `write="${value}": a duration in ms, say write="2000", or no value` };
  return { ms: Math.min(60000, Math.max(100, n)) };
}

// The duration of a line of n glyphs without a value, at deck speed
// `speed` (1200 by default): 1.7 s for a short line, 3.4 s from 15 glyphs
// on (manim's Write takes 1 and 2 s; on a slide that felt rushed); it
// follows <deck speed> and ?speed.
export const defaultMs = (n, speed = 1200) => (n < 15 ? 1700 : 3400) * speed / 1200;

// When each of n glyphs is written within total ms: glyph k starts lag
// glyph-durations after glyph k-1, lag = min(4 / n, 0.2) as in manim, so a
// short word overlaps less than a long line. [{ start, ms }].
export function schedule(n, total) {
  if (n <= 0) return [];
  const lag = Math.min(4 / n, 0.2);
  const ms = total / (1 + (n - 1) * lag);
  return Array.from({ length: n }, (_, k) => ({ start: k * lag * ms, ms }));
}
