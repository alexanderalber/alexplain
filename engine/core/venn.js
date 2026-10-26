// Sets, DOM-free: the data of <venn> and <upset> (one row per element, one
// 0/1 column per set, or counted already with value=), the exclusive
// regions, and the layout of a schematic Venn diagram of two or three sets.
// The layout of <upset> and the morphs live in core/upset.js.
//
// A region is a combination of sets, as a bit mask over the sets (bit i:
// inside set i), counted exclusively: an element with Sweets and Costume counts
// in the region "Sweets and Costume, not Sours" only. That is what UpSet shows
// as one bar, so a region and its bar are the same thing.
//
// Venn regions are drawn exactly: their outlines are arcs of the circles,
// written as cubic Béziers (shapes as in core/path.js), so a region can morph
// into a bar curve by curve. Coordinates are slide pixels relative to the
// top left corner of the box.
import { DEFAULT_LOCALE } from './locale.js';
import { seriesColor, mixRgb, textOn, formatValue } from './chart.js';
import { matchWhere } from './scatter.js';
import { decimals } from './table.js';
import { pathData } from './path.js';

export const MAX_VENN = 3;
export const MAX_SETS = 10;

// Cells that count as "in the set": numbers above 0, and a few words.
const YES = new Set(['1', 'x', 'ja', 'j', 'yes', 'y', 'true', 'wahr']);
export function member(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0;
  if (v === null || v === undefined) return false;
  return YES.has(String(v).trim().toLowerCase());
}

// spec: { sets: [columns], value: column | null, where: conditions }.
// Returns { sets, n, counts (counts[mask], mask 0 = in no set), size (per
// set), total (in at least one set), digits }. Throws on unknown columns.
export function readSets(table, spec) {
  const sets = spec.sets || [];
  if (sets.length < 2) throw new Error('sets= names fewer than two sets (columns with 0 and 1)');
  if (sets.length > MAX_SETS) throw new Error(`sets= names ${sets.length} sets, at most ${MAX_SETS} are possible`);
  for (const c of sets) if (!table.columns.includes(c)) throw new Error(`column "${c}" missing in the data`);
  if (spec.value && !table.columns.includes(spec.value)) throw new Error(`column "${spec.value}" missing in the data`);
  const n = sets.length, counts = new Array(1 << n).fill(0), weights = [];
  for (const row of table.rows) {
    if (spec.where?.length && !matchWhere(row, spec.where)) continue;
    let w = 1;
    if (spec.value) {
      w = row[spec.value];
      if (typeof w !== 'number' || !Number.isFinite(w)) continue;
      w = Math.max(0, w);
      weights.push(w);
    }
    let m = 0;
    sets.forEach((c, i) => { if (member(row[c])) m |= 1 << i; });
    counts[m] += w;
  }
  const size = sets.map((_, i) => counts.reduce((s, c, m) => s + (m & (1 << i) ? c : 0), 0));
  const total = counts.reduce((s, c, m) => s + (m ? c : 0), 0);
  return { sets: [...sets], n, counts, size, total, digits: spec.value ? decimals(weights) : 0 };
}

export const degree = m => { let d = 0; for (; m; m &= m - 1) d++; return d; };

// highlight="Sours, Sweets & Costume": each part names sets joined by &. A
// region (or bar) is marked when it lies inside all sets of one part.
// Returns { masks, unknown }.
export function parseHighlight(list, sets) {
  const masks = [], unknown = [];
  for (const part of list) {
    let m = 0;
    for (const name of part.split('&').map(s => s.trim()).filter(Boolean)) {
      const i = sets.indexOf(name);
      if (i < 0) unknown.push(name); else m |= 1 << i;
    }
    if (m) masks.push(m);
  }
  return { masks, unknown };
}
export const isMarked = (m, masks) => masks.some(h => (m & h) === h);

// The name of a combination: "Sweets & Costume".
export const comboName = (m, sets) => sets.filter((_, i) => m & (1 << i)).join(' & ');

export const formatCount = (v, digits, locale = DEFAULT_LOCALE) => formatValue(v, digits, locale);

// --- Geometry ------------------------------------------------------------------

const TAU = Math.PI * 2;
const at = (c, a) => [c.cx + c.r * Math.cos(a), c.cy + c.r * Math.sin(a)];
const inside = (c, x, y) => Math.hypot(x - c.cx, y - c.cy) < c.r;

// Where two circles cross, as angles on each.
function crossings(p, q) {
  const dx = q.cx - p.cx, dy = q.cy - p.cy, d = Math.hypot(dx, dy);
  if (d >= p.r + q.r || d <= Math.abs(p.r - q.r) || d === 0) return [];
  const a = (p.r * p.r - q.r * q.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, p.r * p.r - a * a));
  const mx = p.cx + a * dx / d, my = p.cy + a * dy / d;
  return [[mx + h * dy / d, my - h * dx / d], [mx - h * dy / d, my + h * dx / d]];
}

// Appends the arc of circle c from angle a to b (either direction) to pts as
// cubics, at most a quarter turn each.
function arcTo(pts, c, a, b) {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / (Math.PI / 2) - 1e-9));
  for (let k = 0; k < n; k++) {
    const s = a + (b - a) * k / n, e = a + (b - a) * (k + 1) / n;
    const t = 4 / 3 * Math.tan((e - s) / 4) * c.r;
    const [x0, y0] = at(c, s), [x3, y3] = at(c, e);
    pts.push(x0 - t * Math.sin(s), y0 + t * Math.cos(s), x3 + t * Math.sin(e), y3 - t * Math.cos(e), x3, y3);
  }
}

// The regions of a set of circles: mask -> shape (a list of closed
// subpaths, usually one). Every arc between two crossings borders two
// regions: the one inside its circle and the one outside.
export function vennRegions(circles) {
  const n = circles.length, arcs = [];
  const angles = circles.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    for (const [x, y] of crossings(circles[i], circles[j])) {
      angles[i].push(Math.atan2(y - circles[i].cy, x - circles[i].cx));
      angles[j].push(Math.atan2(y - circles[j].cy, x - circles[j].cx));
    }
  }
  circles.forEach((c, i) => {
    const as = angles[i].sort((a, b) => a - b);
    const list = as.length ? as.map((a, k) => [a, k + 1 < as.length ? as[k + 1] : as[0] + TAU]) : [[0, TAU]];
    for (const [a0, a1] of list) {
      if (a1 - a0 < 1e-9) continue;
      const [x, y] = at(c, (a0 + a1) / 2);
      let m = 0;
      circles.forEach((o, j) => { if (j !== i && inside(o, x, y)) m |= 1 << j; });
      arcs.push({ i, a0, a1, outer: m });
    }
  });
  const out = new Map();
  for (let m = 1; m < 1 << n; m++) {
    const mine = arcs.filter(a => (m & (1 << a.i) ? a.outer === (m & ~(1 << a.i)) : a.outer === m));
    if (mine.length) out.set(m, chain(mine, circles));
  }
  return out;
}

// Joins arcs end to end into closed subpaths.
function chain(arcs, circles) {
  const left = arcs.slice(), subs = [];
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3 * (1 + Math.abs(p[0]) + Math.abs(p[1])) ;
  while (left.length) {
    const first = left.shift(), c0 = circles[first.i];
    const start = at(c0, first.a0), pts = [...start];
    arcTo(pts, c0, first.a0, first.a1);
    let end = at(c0, first.a1);
    for (let guard = 0; guard < 64 && !near(end, start); guard++) {
      const k = left.findIndex(a => near(at(circles[a.i], a.a0), end) || near(at(circles[a.i], a.a1), end));
      if (k < 0) break;
      const a = left.splice(k, 1)[0], c = circles[a.i];
      const fwd = near(at(c, a.a0), end);
      arcTo(pts, c, fwd ? a.a0 : a.a1, fwd ? a.a1 : a.a0);
      end = at(c, fwd ? a.a1 : a.a0);
    }
    // Closes exactly on the start point.
    pts[pts.length - 2] = start[0]; pts[pts.length - 1] = start[1];
    subs.push({ closed: true, pts });
  }
  return subs;
}

// The point of a region farthest from its outline (so the number has the
// most room), found on a grid; slightly pulled towards the middle of the box.
function labelPoint(m, circles, b) {
  let best = null, bestScore = -Infinity;
  const N = 48, mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, span = Math.max(b.x1 - b.x0, b.y1 - b.y0);
  for (let gy = 0; gy <= N; gy++) for (let gx = 0; gx <= N; gx++) {
    const x = b.x0 + (b.x1 - b.x0) * gx / N, y = b.y0 + (b.y1 - b.y0) * gy / N;
    let mask = 0, clear = Infinity;
    circles.forEach((c, i) => {
      const d = Math.hypot(x - c.cx, y - c.cy);
      if (d < c.r) mask |= 1 << i;
      clear = Math.min(clear, Math.abs(d - c.r));
    });
    if (mask !== m) continue;
    const score = clear - 0.08 * Math.hypot(x - mx, y - my) * (clear / span + 0.5);
    if (score > bestScore) { bestScore = score; best = { x, y, clear }; }
  }
  return best;
}

function bounds(shape) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { pts } of shape) for (let k = 0; k < pts.length; k += 2) {
    x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); y0 = Math.min(y0, pts[k + 1]); y1 = Math.max(y1, pts[k + 1]);
  }
  return { x0, y0, x1, y1 };
}

// spec: { sets, value, where, highlight: [parts], values: 'auto' | null |
// digits }. box: { w, h }. opts: { fs, measure(text) -> px, locale }.
// Two sets side by side, three in a triangle (two above, one below). Not
// area-proportional: the numbers carry the sizes.
export function layoutVenn(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const D = readSets(table, spec);
  if (D.n > MAX_VENN) throw new Error(`${D.n} sets: <venn> draws at most ${MAX_VENN}, for more there is <upset>`);
  const problems = [];
  const { masks, unknown } = parseHighlight(spec.highlight || [], D.sets);
  if (unknown.length) problems.push(`highlight: unknown set "${unknown.join('", "')}" (sets= names ${D.sets.join(', ')})`);
  const digits = typeof spec.values === 'number' ? spec.values : D.digits;
  const show = spec.values !== null;

  // Room for a name above (and with three sets below) the circles.
  const lab = fs * 1.9, pad = fs * 0.3;
  const three = D.n === 3, k3 = Math.sqrt(3) / 2;
  const r = three
    ? Math.max(10, Math.min((box.w - 2 * pad) / 3, (box.h - 2 * lab) / (2 + k3)))
    : Math.max(10, Math.min((box.w - 2 * pad) / 3, (box.h - lab - pad) / 2));
  const d = r;   // distance of the centres
  const cx = box.w / 2;
  let circles;
  if (three) {
    const top = (box.h - (2 * r + d * k3)) / 2 + r;
    circles = [{ cx: cx - d / 2, cy: top }, { cx: cx + d / 2, cy: top }, { cx, cy: top + d * k3 }];
  } else {
    const cy = (box.h + lab - pad) / 2;
    circles = [{ cx: cx - d / 2, cy }, { cx: cx + d / 2, cy }];
  }
  circles = circles.map((c, i) => ({ ...c, r, i, key: 's' + D.sets[i], name: D.sets[i] }));

  const shapes = vennRegions(circles);
  const regions = [];
  for (const [m, shape] of shapes) {
    const b = bounds(shape), p = labelPoint(m, circles, b) || { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, clear: fs };
    const count = D.counts[m];
    regions.push({ key: 'm' + m, mask: m, shape, d: pathData(shape), count, marked: isMarked(m, masks),
      x: p.x, y: p.y, size: Math.max(0.8, Math.min(1.35, p.clear / (fs * 0.9))),
      text: show ? formatCount(count, digits, locale) : null, digits });
  }
  regions.sort((a, b) => degree(a.mask) - degree(b.mask) || a.mask - b.mask);
  const labels = circles.map(c => {
    const below = three && c.i === 2;
    return { key: 'n' + c.name, text: c.name, x: c.cx, y: below ? c.cy + r + fs * 0.95 : c.cy - r - fs * 0.95,
      anchor: 'middle', size: 1, w: measure(c.name), color: 'fg' };
  });
  return { sets: 'venn', box: { ...box }, fs, locale, data: D, circles, regions, labels, marks: masks,
    stroke: Math.max(2, fs * 0.09), problems };
}

const FILL = 0.3;   // each set tints its circle by this share of its colour

// Colours as concrete rgb. A region is the background tinted by the colour
// of every set it lies in (as if the circles were translucent); highlighted
// regions take the accent, the others sink towards the background.
export function resolveVenn(L, theme) {
  const any = L.marks.length > 0;
  for (const g of L.regions) {
    let c = theme.bg;
    for (let i = 0; i < L.data.n; i++) if (g.mask & (1 << i)) c = mixRgb(c, seriesColor(theme.series, i), FILL);
    if (any) c = g.marked ? mixRgb(theme.bg, theme.accent, 0.85) : mixRgb(c, theme.bg, 0.55);
    g.rgb = c;
    g.trgb = g.count === 0 || (any && !g.marked) ? textOn(c, theme.muted, theme.fg, theme.bg) : textOn(c, theme.fg, theme.bg);
  }
  for (const c of L.circles) c.rgb = any ? theme.muted : seriesColor(theme.series, c.i);
  for (const t of L.labels) t.rgb = theme[t.color];
  L.ink = theme;
  return L;
}

// Two <venn> morph when they draw the same sets.
export const sameSets = (A, B) => A.data.sets.join('\u0001') === B.data.sets.join('\u0001');
