// Scatter plots, DOM-free: attributes, scales, ticks, beeswarm, the layout of
// one plot and the blend between two plots for the morph. Coordinates are
// slide pixels relative to the top left corner of the <scatter> box.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp } from './tween.js';
import { sampleColormap } from './colormaps.js';
import { bandwidth, violinBandwidth, densityLine } from './density.js';
import { snapRect, snapScale, snapBands, shrinkPlot, gridRound } from './snap.js';

// --- Attributes -------------------------------------------------------------

// "hoehe" or "hoehe log" -> { col, log }; empty -> null.
export function parseAxis(str) {
  const p = String(str || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return null;
  const log = p.length > 1 && p.at(-1).toLowerCase() === 'log';
  return { col: (log ? p.slice(0, -1) : p).join(' '), log };
}

// "0 100" -> [0, 100]; anything else -> null.
export function parseRange(str) {
  const p = String(str || '').trim().split(/[\s;]+/).filter(Boolean).map(Number);
  return p.length === 2 && p.every(Number.isFinite) && p[0] !== p[1] ? p : null;
}

// "T4, T7" -> ['T4', 'T7'].
export function parseList(str) {
  return String(str || '').split(',').map(s => s.trim()).filter(Boolean);
}

// "hoehe > 100; region = Alpen" -> conditions that must all hold.
const OPS = ['<=', '>=', '!=', '=', '<', '>'];
export function parseWhere(str) {
  const out = [];
  for (const part of String(str || '').split(';')) {
    const m = /^\s*(.+?)\s*(<=|>=|!=|=|<|>)\s*(.*?)\s*$/.exec(part);
    if (!m || !OPS.includes(m[2])) continue;
    const raw = m[3].replace(/^["']|["']$/g, '');
    const n = Number(raw);
    out.push({ col: m[1], op: m[2], value: raw !== '' && Number.isFinite(n) ? n : raw });
  }
  return out;
}

export function matchWhere(row, conds) {
  return conds.every(({ col, op, value }) => {
    const v = row[col];
    if (v === null || v === undefined) return op === '!=';
    const a = typeof value === 'number' && typeof v === 'number' ? v : String(v);
    const b = typeof a === 'number' ? value : String(value);
    switch (op) {
      case '=': return a === b;
      case '!=': return a !== b;
      case '<': return a < b;
      case '<=': return a <= b;
      case '>': return a > b;
      default: return a >= b;
    }
  });
}

// --- Ticks and scales -------------------------------------------------------

export function niceStep(span, n = 5) {
  const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
}

const tidy = v => Number(v.toPrecision(12));

// Domain and the ticks inside it. Unless fixed, each end snaps out to the next
// tick when that is close (a third of a step), else it gets 3 % air, so a
// plot of 1962..2022 neither ends at 2030 nor cuts the last point in half.
export function linearTicks(lo, hi, { fixed = false, n = 5 } = {}) {
  if (lo === hi) { const d = Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
  const step = niceStep(hi - lo, n), air = (hi - lo) * 0.03;
  const f0 = Math.floor(lo / step) * step, c1 = Math.ceil(hi / step) * step;
  const d0 = fixed ? lo : lo - f0 <= step / 3 ? f0 : lo - air;
  const d1 = fixed ? hi : c1 - hi <= step / 3 ? c1 : hi + air;
  const ticks = [];
  for (let v = Math.ceil(d0 / step - 1e-9) * step; v <= d1 + step * 1e-9; v += step) ticks.push(tidy(v));
  return { domain: [tidy(d0), tidy(d1)], ticks, step };
}

// Powers of ten inside the domain; with fewer than two of them, 2 and 5
// between. Unless fixed, the domain gets 5 % air on each side (in log space).
export function logTicks(lo, hi, { fixed = false } = {}) {
  if (lo === hi) { lo /= 2; hi *= 2; }
  let l0 = Math.log10(lo), l1 = Math.log10(hi);
  if (!fixed) { const pad = (l1 - l0) * 0.05; l0 -= pad; l1 += pad; }
  const d0 = Math.pow(10, l0), d1 = Math.pow(10, l1);
  const inside = v => v >= d0 * (1 - 1e-9) && v <= d1 * (1 + 1e-9);
  let ticks = [];
  for (let e = Math.floor(l0); e <= Math.ceil(l1); e++) ticks.push(tidy(Math.pow(10, e)));
  ticks = ticks.filter(inside);
  if (ticks.length < 2) {
    ticks = [];
    for (let e = Math.floor(l0); e <= Math.ceil(l1); e++) for (const m of [1, 2, 5]) ticks.push(tidy(m * Math.pow(10, e)));
    ticks = ticks.filter(inside);
  }
  const every = Math.ceil(ticks.length / 8);
  return { domain: [d0, d1], ticks: ticks.filter((_, i) => i % every === 0), step: null };
}

// Value -> position for linear and log scales; null if not representable.
export function scaleValue(axis, v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const [d0, d1] = axis.domain, [p0, p1] = axis.range;
  if (axis.kind === 'log') {
    if (v <= 0) return null;
    return p0 + (Math.log10(v) - Math.log10(d0)) / (Math.log10(d1) - Math.log10(d0)) * (p1 - p0);
  }
  return p0 + (v - d0) / (d1 - d0) * (p1 - p0);
}

export function formatNumber(v, { step = null, locale = DEFAULT_LOCALE, grouping = false } = {}) {
  const opts = { useGrouping: grouping };
  if (step) {
    const dec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    opts.minimumFractionDigits = opts.maximumFractionDigits = Math.min(dec, 10);
  } else {
    opts.maximumSignificantDigits = 6;
  }
  return new Intl.NumberFormat(locale, opts).format(v);
}

// --- Beeswarm ---------------------------------------------------------------

// Offsets across the value axis so that circles of diameter d at the given
// values do not overlap. Greedy from the smallest value up, each circle takes
// the free offset closest to the centre line. Deterministic: ties go by
// input order. Only the last `window` circles are checked, which bounds the
// cost in very dense swarms (they get squeezed anyway).
export function beeswarm(values, d, window = 120) {
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b] || a - b);
  const off = new Array(values.length).fill(0);
  const placed = [];
  let start = 0;
  const d2 = d * d - 1e-6;
  for (const i of order) {
    const v = values[i];
    while (start < placed.length && values[placed[start]] < v - d) start++;
    const near = placed.slice(Math.max(start, placed.length - window));
    const cands = [0];
    for (const j of near) {
      const dy = v - values[j], dx = Math.sqrt(Math.max(0, d * d - dy * dy));
      cands.push(off[j] + dx, off[j] - dx);
    }
    cands.sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
    const free = c => near.every(j => { const dy = v - values[j], dx = c - off[j]; return dx * dx + dy * dy >= d2; });
    off[i] = cands.find(free) ?? 0;
    placed.push(i);
  }
  return off;
}

// --- Layout -------------------------------------------------------------------

// spec: { x, y, color, size: {col, log} | null; xRange, yRange, colorRange;
//   xLabel, yLabel, colorLabel: string | null (null = column name);
//   where: [...]; highlight, label: [keys]; key: column | null; r; stops;
//   mark: 'points' | 'density'; bandwidth: factor;
//   shadow: true | false | null (null = as the theme says) }
// box: { w, h }. opts: { fs (tick font px), measure(text) -> px, locale,
// snap }. snap (core/snap.js): the axis lines, the padding inside them and,
// on linear axes where the scale allows, the ticks on the skin's grid.
// Throws on unknown columns; the caller reports it.
export function layoutScatter(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const tickLen = 10, gap = 12, titleH = fs * 1.5;
  for (const k of ['x', 'y', 'color', 'size']) {
    const a = spec[k];
    if (a && !table.columns.includes(a.col)) throw new Error(`column "${a.col}" (${k}) missing in the data`);
  }
  if (!spec.x || !spec.y) throw new Error('x and y are required');

  // Keys: the key column, else the row number. Duplicates get a suffix.
  const seen = new Map();
  const all = table.rows.map((row, i) => {
    let key = spec.key && row[spec.key] !== null ? String(row[spec.key]) : '#' + (i + 1);
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    if (n) key += '#' + (n + 1);
    return { key, row };
  });
  const rows = all.filter(p => matchWhere(p.row, spec.where || []));

  // Categories of a text column over all rows (stable under filters), sorted
  // naturally: "T2" before "T10".
  const collator = new Intl.Collator(locale, { numeric: true });
  const categories = col => {
    const out = new Set();
    for (const { row } of all) if (row[col] !== null) out.add(String(row[col]));
    return [...out].sort(collator.compare);
  };
  const numeric = a => table.types[a.col] === 'number';
  // Axes span the rows shown; colour and size span all rows, so a point keeps
  // its colour when a filter changes between slides.
  const extent = (a, fixed, from = rows) => {
    if (fixed) return fixed;
    let lo = Infinity, hi = -Infinity;
    for (const { row } of from) {
      const v = row[a.col];
      if (typeof v === 'number' && (!a.log || v > 0)) { if (v < lo) lo = v; if (v > hi) hi = v; }
    }
    return lo <= hi ? [lo, hi] : (a.log ? [1, 10] : [0, 1]);
  };

  // Axes without geometry first: kind, domain, tick values and labels.
  function axisBase(a, fixed, title) {
    const base = { col: a.col, title: title ?? a.col };
    if (!numeric(a)) {
      const cats = categories(a.col);
      return { ...base, kind: 'band', cats, ticks: cats.map((c, i) => ({ v: i, label: c })) };
    }
    const [lo, hi] = extent(a, fixed);
    const t = a.log && lo > 0 ? logTicks(lo, hi, { fixed: !!fixed }) : linearTicks(lo, hi, { fixed: !!fixed });
    const grouping = Math.max(...t.ticks.map(Math.abs)) >= 10000;
    return { ...base, kind: a.log && lo > 0 ? 'log' : 'linear', domain: t.domain, step: t.step,
      ticks: t.ticks.map(v => ({ v, label: formatNumber(v, { step: t.step, locale, grouping }) })) };
  }
  const ax = axisBase(spec.x, spec.xRange, spec.xLabel);
  const ay = axisBase(spec.y, spec.yRange, spec.yLabel);

  // Colour and size.
  const stops = spec.stops || [[128, 128, 128]];
  let colorOf = () => null, legend = null;
  if (spec.color) {
    const c = spec.color, title = spec.colorLabel ?? c.col;
    if (numeric(c)) {
      const [lo, hi] = extent(c, spec.colorRange, all);
      const log = c.log && lo > 0;
      const t = log ? logTicks(lo, hi, { fixed: true }) : linearTicks(lo, hi, { fixed: true, n: 4 });
      const f = log ? v => (v > 0 ? (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : null)
                    : v => (hi === lo ? 0.5 : (v - lo) / (hi - lo));
      colorOf = row => (typeof row[c.col] === 'number' ? (x => (x === null ? null : sampleColormap(stops, x)))(f(row[c.col])) : null);
      const grouping = Math.max(Math.abs(lo), Math.abs(hi)) >= 10000;
      legend = { kind: 'bar', title, stops, ticks: t.ticks.map(v => ({ t: f(v), label: formatNumber(v, { step: t.step, locale, grouping }) })) };
    } else {
      const cats = categories(c.col);
      const at = i => sampleColormap(stops, cats.length > 1 ? i / (cats.length - 1) : 0.5);
      colorOf = row => (row[c.col] === null ? null : at(cats.indexOf(String(row[c.col]))));
      legend = { kind: 'swatch', title, items: cats.map((label, i) => ({ label, rgb: at(i) })) };
    }
  }
  // A density shows no colour and no size: only highlighted and labelled
  // points stay visible as points, so there is nothing for a legend.
  const density = spec.mark === 'density';
  if (density) legend = null;
  const r = spec.r ?? 8;
  let sizeOf = () => r, rMax = r;
  if (spec.size && numeric(spec.size)) {
    const [lo, hi] = extent(spec.size, null, all);
    sizeOf = row => (typeof row[spec.size.col] === 'number' && hi > lo ? r * Math.sqrt(lerp(0.25, 4, (row[spec.size.col] - lo) / (hi - lo))) : r);
    rMax = 2 * r;
  }

  // Margins from the label sizes.
  const maxW = list => Math.max(0, ...list.map(t => measure(t.label)));
  const left = maxW(ay.ticks) + tickLen + gap + (ay.title ? titleH : 0);
  const bottom = tickLen + gap + fs * 1.1 + (ax.title ? titleH : 0);
  let right = fs;
  if (legend?.kind === 'bar') {
    legend.w = 28;
    right = gap * 3 + legend.w + gap + maxW(legend.ticks) + (legend.title ? titleH : 0);
  } else if (legend) {
    right = gap * 3 + 2 * r + gap + Math.max(maxW(legend.items), legend.title ? measure(legend.title) : 0);
  }
  const top = fs * 0.6;
  let plot = { x: left, y: top, w: Math.max(10, box.w - left - right), h: Math.max(10, box.h - top - bottom) };
  let pad = rMax + 4;
  if (opts.snap) {
    const S = opts.snap.step;
    plot = snapRect(plot, opts.snap);
    pad = Math.ceil(pad / S - 1e-6) * S;
    for (const [a, k, fixed] of [[ax, 'x', spec.xRange], [ay, 'y', spec.yRange]]) {
      const len = k === 'x' ? plot.w : plot.h;
      // Ticks of a band axis sit at the bands' centres: bands of whole double cells.
      if (a.kind === 'band') { plot = shrinkPlot(plot, k, snapBands(len, a.cats.length, 2 * S)); continue; }
      if (a.kind !== 'linear') continue;
      const sc = snapScale(len - 2 * pad, a.domain, a.step, S, { fixed: !!fixed });
      if (sc) { a.domain = sc.domain; plot = shrinkPlot(plot, k, { len: sc.len + 2 * pad }); }
    }
  }
  const place = (a, p0, p1, padded) => {
    a.range = padded ? [p0 + pad * Math.sign(p1 - p0), p1 - pad * Math.sign(p1 - p0)] : [p0, p1];
    if (a.kind === 'band') {
      a.band = Math.abs(p1 - p0) / a.cats.length;
      for (const t of a.ticks) t.pos = p0 + (t.v + 0.5) * (p1 - p0) / a.cats.length;
    } else {
      for (const t of a.ticks) t.pos = scaleValue(a, t.v);
    }
  };
  place(ax, plot.x, plot.x + plot.w, ax.kind !== 'band');
  place(ay, plot.y + plot.h, plot.y, ay.kind !== 'band');
  ax.titlePos = { x: plot.x + plot.w / 2, y: box.h - fs * 0.3 };
  ay.titlePos = { x: fs * 1.05, y: plot.y + plot.h / 2 };
  if (legend?.kind === 'bar') {
    Object.assign(legend, { x: plot.x + plot.w + gap * 3, y: plot.y, h: plot.h });
    // On a grid the colour bar is one cell wide, its edges on lines.
    if (opts.snap) Object.assign(legend, { x: gridRound(legend.x, opts.snap.step, opts.snap.x), w: opts.snap.step });
    legend.titlePos = { x: box.w - fs * 0.3, y: plot.y + plot.h / 2 };
  } else if (legend) {
    const lh = fs * 1.3;
    const y0 = plot.y + plot.h / 2 - (legend.items.length + (legend.title ? 1 : 0)) * lh / 2 + lh / 2;
    legend.x = plot.x + plot.w + gap * 3;
    legend.titlePos = legend.title ? { x: legend.x, y: y0 } : null;
    legend.items.forEach((it, i) => { it.x = legend.x + r; it.y = y0 + (i + (legend.title ? 1 : 0)) * lh; it.r = r; });
  }

  // Points.
  const pos = (a, row) => (a.kind === 'band' ? a.ticks[a.cats.indexOf(String(row[a.col]))]?.pos ?? null
                                             : scaleValue(a, row[a.col]));
  const highlight = new Set(spec.highlight || []), labels = new Set(spec.label || []);
  const points = [];
  for (const { key, row } of rows) {
    const x = pos(ax, row), y = pos(ay, row);
    if (x === null || y === null) continue;
    points.push({ key, row, x, y, r: sizeOf(row), rgb: colorOf(row), accent: highlight.has(key), label: labels.has(key) });
  }
  // Density with one categorical axis: violins, and the points stay on the
  // centre line of their band instead of swarming.
  const bx = ax.kind === 'band', by = ay.kind === 'band';
  const factor = spec.bandwidth > 0 ? spec.bandwidth : 1;
  let violin = null;
  if (density && bx !== by) {
    const band = bx ? ax : ay, v = bx ? 'y' : 'x', groups = new Map();
    for (const p of points) {
      const g = String(p.row[band.col]);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(p[v]);
    }
    violin = { axis: bx ? 'x' : 'y', col: band.col, band: band.band, h: violinBandwidth([...groups.values()], factor) };
  } else {
    swarm(points, ax, ay, 2 * r + 2);
  }
  const bw = bandwidth(points, { bandX: bx ? ax.band : 0, bandY: by ? ay.band : 0, factor });
  points.sort((a, b) => a.accent - b.accent);
  return { box: { ...box }, plot, axes: { x: ax, y: ay }, points, legend, fs, cols: spec,
    mark: density ? 'density' : 'points', violin, bw, shadow: spec.shadow ?? null };
}

// Categorical axes: beeswarm across the band (one categorical axis) or a
// small grid per cell (both categorical).
function swarm(points, ax, ay, d) {
  const bx = ax.kind === 'band', by = ay.kind === 'band';
  if (!bx && !by) return;
  const groups = new Map();
  for (const p of points) {
    const g = (bx ? p.x : '') + '|' + (by ? p.y : '');
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(p);
  }
  for (const list of groups.values()) {
    if (bx && by) {
      const cols = Math.max(1, Math.round(Math.sqrt(list.length * ax.band / ay.band)));
      const rowsN = Math.ceil(list.length / cols);
      const s = Math.min(d, (ax.band * 0.9) / cols, (ay.band * 0.9) / rowsN);
      list.forEach((p, i) => {
        p.x += ((i % cols) - (cols - 1) / 2) * s;
        p.y += (Math.floor(i / cols) - (rowsN - 1) / 2) * s;
      });
      continue;
    }
    const band = bx ? ax.band : ay.band;
    const off = beeswarm(list.map(p => (bx ? p.y : p.x)), d);
    const most = Math.max(0, ...off.map(Math.abs)), lim = band * 0.45;
    const k = most > lim ? lim / most : 1;
    list.forEach((p, i) => { if (bx) p.x += off[i] * k; else p.y += off[i] * k; });
  }
}

// --- Blend (morph) ----------------------------------------------------------

// Colours of the points as concrete rgb, so they can be blended: the data
// colour, else fg (muted when the colour value is missing), highlighted
// points in the accent colour. shadow: [r, g, b, a] of the theme's drop
// shadow, or null when the theme has none; the attribute can still force it.
export function resolveFills(layout, { fg, accent, muted = fg, shadow = null }) {
  const none = layout.cols.color ? muted : fg;
  for (const p of layout.points) p.fill = p.accent ? accent : (p.rgb || none);
  layout.ink = fg;
  layout.shade = shadow || [0, 0, 0, 0.45];
  layout.shadowOn = (layout.shadow ?? !!shadow) ? 1 : 0;
  return layout;
}

// How an axis moves from layout A to layout B. 'scale': same numeric column
// and scale kind, so the scale itself is interpolated and ticks slide along
// with the values. 'lerp': everything is interpolated by position.
export function axisMode(a, b) {
  return a.col === b.col && a.kind === b.kind && a.kind !== 'band' ? 'scale' : 'lerp';
}

// Frames between layouts A and B: makeBlend(...) returns e => frame, e in
// 0..1. oa / ob: where each box's top left corner sits in the frame's
// coordinates. The point matching and everything that does not depend on e
// is done once, and the point objects are reused from frame to frame, so a
// morph of thousands of points stays cheap. With A === B and e = 1 the frame
// is simply the static picture.
export function makeBlend(A, B, oa, ob) {
  const same = A === B;
  const axes = {};
  for (const k of ['x', 'y']) {
    const a = A.axes[k], b = B.axes[k];
    const mode = same ? 'same' : axisMode(a, b);
    const log = a.kind === 'log';
    const u = v => (typeof v === 'number' && (!log || v > 0) ? (log ? Math.log10(v) : v) : NaN);
    axes[k] = { a, b, mode, u, ra: a.range.map(v => v + oa[k]), rb: b.range.map(v => v + ob[k]),
      ua: a.domain?.map(u), ub: b.domain?.map(u) };
  }

  // Points, matched by key. Points on one side only fade, and follow their axis.
  const inA = new Map(A.points.map(p => [p.key, p])), inB = new Map(B.points.map(p => [p.key, p]));
  const items = [];
  for (const q of A.points) if (!inB.has(q.key)) items.push({ q, p: null });
  for (const p of B.points) items.push({ q: inA.get(p.key) || null, p });
  const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  const points = items.map(({ q, p }) => {
    const src = p || q, it = { key: src.key, row: src.row, accent: src.accent, fill: src.fill, style: css(src.fill), r: src.r };
    it.u = { x: axes.x.u(src.row[axes.x.a.col]), y: axes.y.u(src.row[axes.y.a.col]) };
    it.mix = !!(q && p) && !same && q.fill.some((c, i) => c !== p.fill[i]);
    return it;
  });

  // Density: which points stay visible as dots (it.dot), the cloud over two
  // numeric axes and the violins. Both are computed per frame from where the
  // points are at that moment.
  const dotOf = (L, q) => (L.mark !== 'density' || q.accent || q.label ? 1 : 0);
  const dots = items.map(({ q, p }) => [q ? dotOf(A, q) : 0, p ? dotOf(B, p) : 0]);
  const cloudOf = L => (L.mark === 'density' && !L.violin ? 1 : 0);
  const cell = Math.min(8, Math.max(4, Math.min(A.bw.x, A.bw.y, B.bw.x, B.bw.y) / 3));
  const violins = violinBlends(A, B, items, oa, ob, same);

  return e => {
    const plot = {
      x: lerp(oa.x + A.plot.x, ob.x + B.plot.x, e), y: lerp(oa.y + A.plot.y, ob.y + B.plot.y, e),
      w: lerp(A.plot.w, B.plot.w, e), h: lerp(A.plot.h, B.plot.h, e),
    };
    const ticks = [], titles = [], at = {};
    for (const k of ['x', 'y']) {
      const { a, b, mode, ra, rb, ua, ub } = axes[k];
      const r0 = lerp(ra[0], rb[0], e), r1 = lerp(ra[1], rb[1], e);
      // Position of a value on the shared scale (mode 'scale'), or of a local
      // position of side A / B by its fraction along the axis.
      let byU = null;
      if (mode === 'scale') {
        const u0 = lerp(ua[0], ub[0], e), u1 = lerp(ua[1], ub[1], e), f = (r1 - r0) / (u1 - u0);
        byU = u => r0 + (u - u0) * f;
      }
      const fa = (r1 - r0) / (ra[1] - ra[0]), fb = (r1 - r0) / (rb[1] - rb[0]);
      const fromA = pos => r0 + (pos + oa[k] - ra[0]) * fa, fromB = pos => r0 + (pos + ob[k] - rb[0]) * fb;
      at[k] = { mode, byU, fromA, fromB };
      const tickU = t => axes[k].u(t.v);
      const labelsB = new Set(b.ticks.map(t => t.label));
      for (const t of a.ticks) {
        const both = mode !== 'lerp' && labelsB.has(t.label);
        ticks.push({ axis: k, label: t.label, alpha: both ? 1 : 1 - e,
          pos: mode === 'scale' ? byU(tickU(t)) : mode === 'same' ? t.pos + oa[k] : fromA(t.pos) });
      }
      if (!same) {
        const labelsA = new Set(a.ticks.map(t => t.label));
        for (const t of b.ticks) {
          if (mode !== 'lerp' && labelsA.has(t.label)) continue;
          ticks.push({ axis: k, label: t.label, alpha: e, pos: mode === 'scale' ? byU(tickU(t)) : fromB(t.pos) });
        }
      }
      const mid = { x: lerp(a.titlePos.x + oa.x, b.titlePos.x + ob.x, e), y: lerp(a.titlePos.y + oa.y, b.titlePos.y + ob.y, e) };
      if (a.title === b.title) { if (a.title) titles.push({ axis: k, text: a.title, ...mid, alpha: 1 }); }
      else {
        if (a.title) titles.push({ axis: k, text: a.title, ...mid, alpha: 1 - e });
        if (b.title) titles.push({ axis: k, text: b.title, ...mid, alpha: e });
      }
    }

    items.forEach(({ q, p }, i) => {
      const it = points[i];
      for (const k of ['x', 'y']) {
        const m = at[k];
        it[k] = m.mode === 'scale' ? m.byU(it.u[k])
          : q && p ? lerp(q[k] + oa[k], p[k] + ob[k], e)
          : q ? m.fromA(q[k]) : m.fromB(p[k]);
      }
      it.dot = q && p ? lerp(dots[i][0], dots[i][1], e) : dots[i][q ? 0 : 1];
      if (q && p) {
        it.alpha = 1;
        it.r = lerp(q.r, p.r, e);
        it.label = lerp(q.label ? 1 : 0, p.label ? 1 : 0, e);
        if (it.mix) {
          it.fill = q.fill.map((c, j) => Math.round(lerp(c, p.fill[j], e)));
          it.style = css(it.fill);
        }
      } else {
        it.alpha = q ? 1 - e : e;
        it.label = (q || p).label ? it.alpha : 0;
      }
    });

    const legends = [];
    if (A.legend) legends.push({ legend: A.legend, dx: same ? ob.x : oa.x, dy: same ? ob.y : oa.y, alpha: same ? 1 : 1 - e });
    if (B.legend && !same) legends.push({ legend: B.legend, dx: ob.x, dy: ob.y, alpha: e });
    const cloud = { alpha: lerp(cloudOf(A), cloudOf(B), e), cell,
      h: { x: lerp(A.bw.x, B.bw.x, e), y: lerp(A.bw.y, B.bw.y, e) } };
    // Drop shadow under the points: offset down and blurred, both in slide
    // pixels and growing with the point radius.
    const r = lerp(A.cols.r ?? 8, B.cols.r ?? 8, e);
    const shadow = { alpha: lerp(A.shadowOn, B.shadowOn, e), rgba: B.shade || A.shade, dy: Math.max(2, r * 0.4), blur: Math.max(2, r * 0.5) };
    return { plot, ticks, titles, points, legends, fs: B.fs, ink: B.ink || A.ink, cloud, shadow,
      violins: violins.map(v => v(e, points, plot)).filter(Boolean) };
  };
}

// Violins between layouts A and B: a list of e => violins-or-null. The same
// violins on both sides (same axis and column) stay; otherwise those of A
// fade out and those of B fade in. A violin's centre is its band on a side
// that has one, else the mean position of its points there, so a violin
// grows out of its points and shrinks back into them.
function violinBlends(A, B, items, oa, ob, same) {
  const va = A.violin, vb = B.violin, cfgs = [];
  if (va && vb && (same || (va.axis === vb.axis && va.col === vb.col))) cfgs.push({ v: vb, fade: () => 1 });
  else {
    if (va) cfgs.push({ v: va, fade: e => 1 - e });
    if (vb) cfgs.push({ v: vb, fade: e => e });
  }
  return cfgs.map(({ v, fade }) => {
    const k = v.axis, w = k === 'x' ? 'y' : 'x';
    const cat = items.map(({ q, p }) => { const c = (p || q).row[v.col]; return c === null || c === undefined ? null : String(c); });
    const groups = [...new Set(cat.filter(c => c !== null))];
    const isBand = L => L.axes[k].kind === 'band' && L.axes[k].col === v.col;
    const centres = (L, side, o) => {
      const out = new Map();
      if (isBand(L)) { for (const t of L.axes[k].ticks) out.set(t.label, t.pos + o[k]); return out; }
      const sum = new Map();
      items.forEach((it, i) => {
        const s = it[side];
        if (!s || cat[i] === null) return;
        const c = sum.get(cat[i]) || [0, 0];
        c[0] += s[k]; c[1]++;
        sum.set(cat[i], c);
      });
      for (const [g, [s, n]] of sum) out.set(g, s / n + o[k]);
      return out;
    };
    const ca = centres(A, 'q', oa), cb = centres(B, 'p', ob);
    const bandA = isBand(A) ? A.axes[k].band : v.band, bandB = isBand(B) ? B.axes[k].band : v.band;
    const hOf = L => (L.violin?.axis === k ? L.violin.h : L.bw[w]);
    const hA = hOf(A), hB = hOf(B);
    return (e, points, plot) => {
      const alpha = fade(e);
      if (alpha <= 0.002) return null;
      const lo = w === 'x' ? plot.x : plot.y, len = w === 'x' ? plot.w : plot.h;
      const step = 3, n = Math.ceil(len / step) + 1, h = lerp(hA, hB, e);
      const by = new Map(groups.map(g => [g, { values: [], weights: [] }]));
      points.forEach((it, i) => {
        if (cat[i] === null) return;
        const g = by.get(cat[i]);
        g.values.push(it[w]); g.weights.push(it.alpha);
      });
      let max = 0;
      const shapes = groups.map(g => {
        const c0 = ca.get(g) ?? cb.get(g), c1 = cb.get(g) ?? ca.get(g);
        const d = densityLine(by.get(g).values, by.get(g).weights, lo, n, step, h);
        for (const x of d) if (x > max) max = x;
        return { centre: lerp(c0, c1, e), half: d };
      });
      // One scale for all violins: the widest point of the widest violin
      // fills 90 % of its band, so bigger groups are wider.
      const s = max > 0 ? lerp(bandA, bandB, e) * 0.45 / max : 0;
      for (const sh of shapes) for (let i = 0; i < n; i++) sh.half[i] *= s;
      return { alpha, axis: k, lo, step, shapes };
    };
  });
}

export const blendScatter = (A, B, oa, ob, e) => makeBlend(A, B, oa, ob)(e);

