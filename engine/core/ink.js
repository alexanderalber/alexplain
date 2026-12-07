// Ink on a slide during the talk (D draws, S shows: ink that fades), the
// DOM-free part; engine/ink.js draws. Strokes live in slide pixels
// (1920 x 1080), each point { x, y, w } with w the width factor (pen pressure).

// The looks a skin picks with --ax-ink-style, and their default width in
// slide px (--ax-ink-width overrides it).
export const INK_STYLES = ['pen', 'marker', 'glow', 'chalk', 'pencil'];
export const INK_WIDTH = { pen: 6, marker: 26, glow: 7, chalk: 12, pencil: 4 };
// Ink of S: it stands FADE_HOLD ms after the pen is lifted, then fades out in FADE_MS.
export const FADE_HOLD = 1200;
export const FADE_MS = 800;

// --ax-ink-style: one of INK_STYLES; unset gives pen.
export function parseInkStyle(value) {
  const v = String(value ?? '').trim().replace(/^["']|["']$/g, '').toLowerCase();
  if (!v) return { style: 'pen' };
  if (INK_STYLES.includes(v)) return { style: v };
  return { style: 'pen', problem: `--ax-ink-style: ${v} is unknown (${INK_STYLES.join(', ')}); using pen` };
}

// --ax-ink-width: a width in slide px ("8" or "8px", 1 to 80); unset gives
// the style's default.
export function parseInkWidth(value, style = 'pen') {
  const v = String(value ?? '').trim();
  const fallback = INK_WIDTH[style] ?? INK_WIDTH.pen;
  if (!v) return { width: fallback };
  const m = /^(\d+(?:\.\d+)?)(px)?$/.exec(v);
  const n = m ? Number(m[1]) : NaN;
  if (!(n >= 1 && n <= 80)) return { width: fallback, problem: `--ax-ink-width: ${v} is not a width in px from 1 to 80; using ${fallback}` };
  return { width: n };
}

// The mode after a press of D (draw) or S (show): the same key again ends it,
// the other one switches.
export const nextMode = (mode, pressed) => (mode === pressed ? null : pressed);

// The width factor of a point: the pressure of a pen (0..1), 1 for a mouse
// or a finger (their pressure is a constant 0.5 while pressed).
export const pressureWidth = (pen, pressure) => (pen ? 0.35 + 1.3 * Math.max(0, Math.min(1, Number(pressure) || 0)) : 1);

// Adds p to the stroke unless it lies closer than gap to the last point
// (pointer events come faster than the hand moves). True if added.
export function addPoint(points, p, gap = 1.5) {
  const last = points.at(-1);
  if (last && Math.hypot(p.x - last.x, p.y - last.y) < gap) return false;
  points.push(p);
  return true;
}

// The smoothed stroke as quadratic pieces { x0, y0, cx, cy, x1, y1, w }: a
// curve through the midpoints between the points, with the points as
// control points; the first piece starts at the first point, the last ends
// at the last one. One point is a dot (all three the same), two a line.
export function inkPieces(points) {
  const n = points.length;
  if (!n) return [];
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  if (n === 1) { const p = points[0]; return [{ x0: p.x, y0: p.y, cx: p.x, cy: p.y, x1: p.x, y1: p.y, w: p.w ?? 1 }]; }
  if (n === 2) {
    const [a, b] = points, m = mid(a, b);
    return [{ x0: a.x, y0: a.y, cx: m.x, cy: m.y, x1: b.x, y1: b.y, w: ((a.w ?? 1) + (b.w ?? 1)) / 2 }];
  }
  const out = [];
  for (let i = 1; i < n - 1; i++) {
    const s = i === 1 ? points[0] : mid(points[i - 1], points[i]);
    const e = i === n - 2 ? points[n - 1] : mid(points[i], points[i + 1]);
    out.push({ x0: s.x, y0: s.y, cx: points[i].x, cy: points[i].y, x1: e.x, y1: e.y, w: points[i].w ?? 1 });
  }
  return out;
}

// Opacity of ink that fades, ms after the pen was lifted: 1 while it stands,
// then down to 0; null once it is gone.
export function fadeAlpha(age) {
  if (age <= FADE_HOLD) return 1;
  const t = (age - FADE_HOLD) / FADE_MS;
  if (t >= 1) return null;
  return 1 - t * t * (3 - 2 * t);
}

// An rgb colour mixed toward white by share t (0..1): the light core of glow.
export const towardWhite = ([r, g, b], t) => [r, g, b].map(c => Math.round(c + (255 - c) * t));

// "rgb(1, 2, 3)" or "rgba(1, 2, 3, 0.5)" or "rgb(1 2 3 / 0.5)" (a computed
// colour) to [r, g, b, a]; null if it is none of these.
export function parseRgb(text) {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(String(text ?? '').trim());
  if (!m) return null;
  let a = m[4] === undefined ? 1 : parseFloat(m[4]);
  if (m[4]?.endsWith('%')) a /= 100;
  return [Number(m[1]), Number(m[2]), Number(m[3]), a];
}

// --- Keeping the ink of D across a page load ---------------------------------
// The overview (?edit) is another page load, so is a reload: the ink of D is
// kept per tab (sessionStorage) and found again by slide, not by position
// (?edit may reorder): a slide's key is its id, else a hash of its text, with
// a count for slides of the same text.
export function slideKeys(slides) {
  const seen = new Map();
  return slides.map(({ id, text }) => {
    let k = id ? '#' + id : 't' + textHash(String(text ?? '').replace(/\s+/g, ' ').trim());
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return n ? `${k}~${n}` : k;
  });
}
// FNV-1a, 32 bit, as 8 hex digits.
export function textHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
// { key: [stroke, ...] } as text: each stroke { pen, pts } with the points
// flat and rounded to 0.1 px ([x, y, w, x, y, w, ...]).
export function packInk(byKey) {
  const out = {};
  for (const [k, strokes] of Object.entries(byKey)) {
    if (!strokes.length) continue;
    out[k] = strokes.map(s => ({ pen: !!s.pen, p: s.pts.flatMap(q => [q.x, q.y, q.w ?? 1].map(v => Math.round(v * 10) / 10)) }));
  }
  return JSON.stringify(out);
}
// The reverse; {} for anything that is not such text.
export function unpackInk(text) {
  let data;
  try { data = JSON.parse(text); } catch { return {}; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out = {};
  for (const [k, list] of Object.entries(data)) {
    if (!Array.isArray(list)) continue;
    const strokes = [];
    for (const s of list) {
      const p = Array.isArray(s?.p) ? s.p : [];
      if (!p.length || p.length % 3 || !p.every(Number.isFinite)) continue;
      const pts = [];
      for (let i = 0; i < p.length; i += 3) pts.push({ x: p[i], y: p[i + 1], w: p[i + 2] });
      strokes.push({ pen: !!s.pen, pts, fade: false });
    }
    if (strokes.length) out[k] = strokes;
  }
  return out;
}
