// Line charts, DOM-free: curves with nested bands, kernel densities from raw
// values, the layout of one <lines>, the blend between two for the morph and
// the fall of scatter points onto the curves. Coordinates are slide pixels
// relative to the top left corner of the box.
//
// Data is long (one y column, series= names the series column) or wide (one
// y column per series). Rows with the same x within a series are averaged:
// several runs of the same thing give one curve. Segments are straight, no
// smoothing.
import { lerp, easeInOutCubic as ease } from './tween.js';
import { linearTicks, formatNumber, matchWhere, makeBlend } from './scatter.js';
import { seriesColor, mixRgb, clamp01, css } from './chart.js';
import { spread } from './density.js';

export const DENSITY_STEPS = 200;
const W = 4, W_HI = 5, W_DIM = 3;   // line widths: normal, highlighted, receding
const FILL = 0.2;                    // fill opacity from the baseline to the curve
// Opacity of band k, counted from the outermost (widest) one.
export const bandAlpha = k => 0.12 + 0.08 * k;

// --- Kernel density -----------------------------------------------------------

// Gaussian bandwidth by Silverman's rule of thumb, 0.9 min(sd, IQR / 1.34)
// n^-1/5, times factor. fallback for fewer than two values or no spread.
export function kdeBandwidth(values, factor = 1, fallback = 1) {
  const n = values.length, s = spread(values);
  return (n >= 2 && s > 0 ? 0.9 * s * Math.pow(n, -1 / 5) : fallback) * factor;
}

// Kernel density estimate of values at the positions xs (Gaussian kernel,
// bandwidth h, same units as the values). The area under it is 1.
export function kde(values, h, xs) {
  const k = 1 / (values.length * h * Math.sqrt(2 * Math.PI));
  return xs.map(x => {
    let s = 0;
    for (const v of values) { const z = (x - v) / h; if (z > -8 && z < 8) s += Math.exp(-0.5 * z * z); }
    return s * k;
  });
}

// --- Data ---------------------------------------------------------------------

// The value of a polyline pts ([{x, y}], sorted by x) at x, linear between
// points and flat beyond the ends.
export function valueAt(pts, x, k = 'y') {
  if (!pts.length) return null;
  if (x <= pts[0].x) return pts[0][k];
  if (x >= pts.at(-1).x) return pts.at(-1)[k];
  let i = 0, j = pts.length - 1;
  while (j - i > 1) { const m = (i + j) >> 1; if (pts[m].x <= x) i = m; else j = m; }
  const a = pts[i], b = pts[j];
  return b.x === a.x ? a[k] : a[k] + (b[k] - a[k]) * (x - a.x) / (b.x - a.x);
}

// Points of pts between lo and hi, with interpolated points at the borders.
// keys: the value fields to interpolate.
export function clipX(pts, lo, hi, keys = ['y']) {
  if (!pts.length) return pts;
  const at = x => { const p = { x }; for (const k of keys) p[k] = valueAt(pts, x, k); return p; };
  const out = [];
  if (lo > pts[0].x && lo < pts.at(-1).x) out.push(at(lo));
  for (const p of pts) if (p.x >= lo && p.x <= hi) out.push(p);
  if (hi < pts.at(-1).x && hi > pts[0].x) out.push(at(hi));
  return out;
}

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// Rows per x, averaged: y over the rows that have one, each band over the
// rows that have both ends. Returns { pts: [{x, y}], bands: [[{x, lo, hi}]] }.
function aggregate(rows, xCol, yCol, pairs) {
  const byX = new Map();
  for (const r of rows) {
    const x = num(r[xCol]);
    if (x === null) continue;
    if (!byX.has(x)) byX.set(x, []);
    byX.get(x).push(r);
  }
  const xs = [...byX.keys()].sort((a, b) => a - b);
  const mean = list => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);
  const pts = [];
  for (const x of xs) {
    const y = mean(byX.get(x).map(r => num(r[yCol])).filter(v => v !== null));
    if (y !== null) pts.push({ x, y });
  }
  const bands = pairs.map(([lo, hi]) => {
    const out = [];
    for (const x of xs) {
      const both = byX.get(x).filter(r => num(r[lo]) !== null && num(r[hi]) !== null);
      if (both.length) out.push({ x, lo: mean(both.map(r => r[lo])), hi: mean(both.map(r => r[hi])) });
    }
    return out;
  });
  return { pts, bands };
}

// The series of a <lines>, before layout. spec as for layoutLines. Returns
// { series: [{ key, color (index), pts, bands: [{ id, pts }], values }], rows,
// problems }. rows: the rows that passed where= (for the fall of points).
export function readLines(table, spec) {
  const has = c => table.columns.includes(c);
  const ys = spec.y || [], pairs = spec.band || [];
  for (const c of [spec.x, spec.series, spec.density, ...ys, ...pairs.flat()]) {
    if (c && !has(c)) throw new Error(`Spalte "${c}" fehlt in den Daten`);
  }
  const rows = table.rows.filter(r => matchWhere(r, spec.where || []));
  const problems = [];
  // Series in the order they first appear in all rows, so a series keeps its
  // colour when where= drops another one.
  const groups = col => {
    const keys = [];
    for (const r of table.rows) if (r[col] !== null && r[col] !== undefined && !keys.includes(String(r[col]))) keys.push(String(r[col]));
    return keys.map((key, i) => ({ key, color: i, rows: rows.filter(r => r[col] !== null && String(r[col]) === key) }));
  };

  if (spec.density) {
    const list = spec.series ? groups(spec.series) : [{ key: spec.density, color: 0, rows }];
    const series = list.map(s => ({ key: s.key, color: s.color, values: s.rows.map(r => num(r[spec.density])).filter(v => v !== null) }))
      .filter(s => s.values.length);
    if (!series.length) throw new Error(`keine Zahlen in der Spalte "${spec.density}"`);
    return { series, rows, problems };
  }

  if (!spec.x) throw new Error('x= fehlt: die Spalte für die waagrechte Achse');
  if (table.types[spec.x] !== 'number') throw new Error(`x="${spec.x}": die Spalte muss Zahlen enthalten`);
  if (!ys.length) throw new Error('y= oder density= fehlt');
  let list;
  if (ys.length > 1) {
    // Wide: one series per column; band pair k belongs to series k.
    if (pairs.length && pairs.length !== ys.length) problems.push(`band= hat ${pairs.length} Spaltenpaare, y= ${ys.length} Spalten; ein Paar pro Spalte erwartet`);
    list = ys.map((c, i) => ({ key: c, color: i, rows, y: c, pairs: pairs[i] ? [pairs[i]] : [] }));
  } else if (spec.series) {
    list = groups(spec.series).map(s => ({ ...s, y: ys[0], pairs }));
  } else {
    list = [{ key: ys[0], color: 0, rows, y: ys[0], pairs }];
  }
  const series = [];
  for (const s of list) {
    const { pts, bands } = aggregate(s.rows, spec.x, s.y, s.pairs);
    if (!pts.length) {
      if (ys.length > 1) throw new Error(`keine Zahlen in der Spalte "${s.y}"`);
      continue;
    }
    series.push({ key: s.key, color: s.color, pts, bands: s.pairs.map((p, k) => ({ id: p.join('\u0001'), pts: bands[k] })).filter(b => b.pts.length) });
  }
  if (!series.length) throw new Error(`keine Zahlen in der Spalte "${ys[0]}"`);
  return { series, rows, problems };
}

// --- Layout -------------------------------------------------------------------

// spec: { x, y: [columns] (one: long or single, several: wide), series:
//   column | null, density: column | null (instead of x and y), band: [[lo,
//   hi], ...], bandwidth: factor | null, fill: bool, where: [...], highlight:
//   [series], legend: bool, xLabel, yLabel: string | null (null: default),
//   range: [lo, hi] | null (y), xRange: [lo, hi] | null }
// box: { w, h }. opts: { fs, measure(text) -> px, locale }.
export function layoutLines(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? 'de';
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const { series: raw, rows, problems } = readLines(table, spec);
  const density = !!spec.density;

  // x domain: the data, or x-range. A density reaches three bandwidths past
  // the outermost values, sampled in DENSITY_STEPS steps.
  let x0, x1;
  if (density) {
    const all = raw.flatMap(s => s.values);
    const lo = Math.min(...all), hi = Math.max(...all);
    const factor = spec.bandwidth > 0 ? spec.bandwidth : 1;
    const fallback = (hi - lo) / 20 || Math.abs(lo) * 0.1 || 1;
    for (const s of raw) s.h = kdeBandwidth(s.values, factor, fallback);
    const reach = 3 * Math.max(...raw.map(s => s.h));
    [x0, x1] = spec.xRange || [lo - reach, hi + reach];
    const xs = Array.from({ length: DENSITY_STEPS + 1 }, (_, i) => x0 + (x1 - x0) * i / DENSITY_STEPS);
    for (const s of raw) {
      const d = kde(s.values, s.h, xs);
      s.pts = xs.map((x, i) => ({ x, y: d[i] }));
      s.bands = [];
    }
  } else if (spec.xRange) {
    [x0, x1] = spec.xRange;
    for (const s of raw) {
      s.pts = clipX(s.pts, x0, x1);
      for (const b of s.bands) b.pts = clipX(b.pts, x0, x1, ['lo', 'hi']);
    }
  } else {
    x0 = Math.min(...raw.map(s => s.pts[0].x));
    x1 = Math.max(...raw.map(s => s.pts.at(-1).x));
  }
  const series = raw.filter(s => s.pts.length);
  if (!series.length) throw new Error('keine Werte im Bereich von x-range=');
  const tx = linearTicks(x0, x1, { fixed: true });

  // y domain: curves and bands, a density from 0.
  let ylo = Infinity, yhi = -Infinity;
  for (const s of series) {
    for (const p of s.pts) { ylo = Math.min(ylo, p.y); yhi = Math.max(yhi, p.y); }
    for (const b of s.bands) for (const p of b.pts) { ylo = Math.min(ylo, p.lo, p.hi); yhi = Math.max(yhi, p.lo, p.hi); }
  }
  if (density || spec.fill) { ylo = Math.min(ylo, 0); yhi = Math.max(yhi, 0); }
  const ty = spec.range ? linearTicks(spec.range[0], spec.range[1], { fixed: true }) : linearTicks(ylo, yhi);
  const ticks = t => {
    const grouping = Math.max(...t.ticks.map(Math.abs)) >= 10000;
    return t.ticks.map(v => ({ v, label: formatNumber(v, { step: t.step, locale, grouping }) }));
  };

  // Bands from the outside in: the widest one is drawn first and lightest.
  for (const s of series) {
    const width = b => b.pts.reduce((sum, p) => sum + Math.abs(p.hi - p.lo), 0) / b.pts.length;
    s.bands.sort((a, b) => width(b) - width(a));
    s.bands.forEach((b, k) => { b.alpha = bandAlpha(k); });
  }

  // Highlight: those series in the accent colour, the rest recedes.
  const marked = new Set(spec.highlight || []);
  const anyHi = series.some(s => marked.has(s.key));
  for (const s of series) {
    s.name = s.key;
    s.hl = anyHi && marked.has(s.key);
    s.paint = !anyHi ? s.color : s.hl ? 'accent' : 'faint';
    s.w = !anyHi ? W : s.hl ? W_HI : W_DIM;
  }

  const xCol = density ? spec.density : spec.x;
  const def = (v, d) => (v === null || v === undefined ? d : v || null);
  const xTitle = def(spec.xLabel, xCol);
  const yTitle = def(spec.yLabel, density ? 'Dichte' : (spec.y || []).length === 1 ? spec.y[0] : null);

  // Margins from the text sizes; the legend above the plot, as with <bars>.
  const gap = fs * 0.5, titleH = fs * 1.6, sw = fs * 1.2, lineH = fs * 1.5;
  const xTicks = ticks(tx), yTicks = ticks(ty);
  const tickW = Math.max(0, ...yTicks.map(k => measure(k.label)));
  const left = tickW + gap * 1.5 + (yTitle ? titleH : 0);
  const legend = series.length > 1 && spec.legend !== false
    ? series.map(s => ({ key: s.key, text: s.name, paint: s.paint, w: sw + gap * 0.7 + measure(s.name), hl: s.hl })) : [];
  let lx = left, ly = 0, lines = legend.length ? 1 : 0;
  for (const it of legend) {
    if (lx > left && lx + it.w > box.w) { lx = left; ly += lineH; lines++; }
    it.x = lx; it.y = ly + lineH / 2;
    lx += it.w + gap * 2;
  }
  const top = lines ? lines * lineH + gap : fs * 0.6;
  const right = Math.max(gap, measure(xTicks.at(-1)?.label ?? '') / 2 + gap * 0.5);
  const bottom = gap + fs * 1.1 + (xTitle ? titleH : 0);
  const plot = { x: left, y: top, w: Math.max(10, box.w - left - right), h: Math.max(10, box.h - top - bottom) };

  return {
    kind: 'lines', box: { ...box }, fs, locale, plot, density, xCol, seriesCol: spec.series && (spec.y || []).length <= 1 ? spec.series : null,
    rows: new Set(rows), series, legend, sw, fill: !!spec.fill, problems,
    x: { domain: tx.domain, ticks: xTicks, title: xTitle, titlePos: { x: plot.x + plot.w / 2, y: box.h - fs * 0.45 } },
    y: { domain: ty.domain, ticks: yTicks, title: yTitle, titlePos: { x: fs * 0.75, y: plot.y + plot.h / 2 } },
  };
}

// Colours as concrete rgb. theme: { fg, bg, muted, faint, line, accent, series }.
export function resolveLines(L, theme) {
  const ref = c => (typeof c === 'number' ? seriesColor(theme.series, c) : theme[c]);
  for (const s of L.series) s.rgb = ref(s.paint);
  for (const it of L.legend) { it.rgb = ref(it.paint); it.trgb = it.hl ? theme.fg : theme.muted; }
  L.ink = theme;
  return L;
}

// Any two <lines> morph; series pair by name.
export const linesMorphable = () => true;

// --- Blend --------------------------------------------------------------------

const pairBy = (as, bs, key) => {
  const inB = new Map(bs.map(x => [x[key], x])), inA = new Map(as.map(x => [x[key], x]));
  const out = [];
  for (const a of as) out.push([a, inB.get(a[key]) ?? null]);
  for (const b of bs) if (!inA.has(b[key])) out.push([null, b]);
  return out;
};

// Samples of two polylines a and b (or one of them) for the morph, as lists
// of the same length: [{x, ...keys}] on side a and on side b. scale: both
// share the x column, so they are sampled at the union of their x values
// (a curve that ends earlier stays at its end point). Otherwise at the union
// of their positions as fractions of each curve's own x extent.
function samples(a, b, keys, scale) {
  if (!a || !b) return [a || b, a || b];
  const span = p => [p[0].x, p.at(-1).x];
  const [a0, a1] = span(a), [b0, b1] = span(b);
  const frac = (x, lo, hi) => (hi > lo ? (x - lo) / (hi - lo) : 0);
  const us = scale
    ? [...new Set([...a, ...b].map(p => p.x))].sort((p, q) => p - q)
    : [...new Set([...a.map(p => frac(p.x, a0, a1)), ...b.map(p => frac(p.x, b0, b1))])].sort((p, q) => p - q);
  const side = (pts, lo, hi) => us.map(u => {
    const x = scale ? Math.min(hi, Math.max(lo, u)) : lo + u * (hi - lo);
    const p = { x };
    for (const k of keys) p[k] = valueAt(pts, x, k);
    return p;
  });
  return [side(a, a0, a1), side(b, b0, b1)];
}

const r1 = v => Math.round(v * 10) / 10;
const polyline = pts => pts.map((p, i) => (i ? 'L' : 'M') + r1(p[0]) + ',' + r1(p[1])).join('');

// Cuts a pixel polyline [[x, y]] (x growing) at x = cut, with an
// interpolated end point.
function cutAt(pts, cut) {
  if (!pts.length || pts.at(-1)[0] <= cut) return pts;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p[0] <= cut) { out.push(p); continue; }
    const q = pts[i - 1];
    if (q && cut - q[0] > 0.05) { const t = (cut - q[0]) / (p[0] - q[0] || 1); out.push([cut, q[1] + (p[1] - q[1]) * t]); }
    break;
  }
  return out;
}

// makeLinesBlend(A, B, oa, ob) returns e => frame (see engine/chart.js). With
// A === B and e = 1 it is the static chart. L.reveal (0..1, default 1) draws
// the curves and bands only up to that share of the plot width (<lines
// reveal>). Every primitive carries a role ('axis', 'fill', 'band', 'curve',
// 'legend'), so the fall of scatter points can time the parts separately.
export function makeLinesBlend(A, B, oa, ob) {
  const same = A === B;
  const scale = same || (A.xCol === B.xCol && A.density === B.density);
  const fs = B.fs;
  // Per series pair: the samples of the curve and of each band pair.
  const series = pairBy(A.series, B.series, 'key').map(([a, b]) => {
    const [pa, pb] = samples(a?.pts, b?.pts, ['y'], scale);
    const bands = pairBy(a?.bands || [], b?.bands || [], 'id').map(([ba, bb]) => {
      const [sa, sb] = samples(ba?.pts, bb?.pts, ['lo', 'hi'], scale);
      return { ba, bb, sa, sb };
    });
    return { a, b, pa, pb, bands };
  });
  const legend = pairBy(A.legend, B.legend, 'key');
  const yIn = (L, t) => L.y.ticks.some(k => k.label === t.label);
  const xIn = (L, t) => L.x.ticks.some(k => k.label === t.label);

  return e => {
    const ink = B.ink || A.ink;
    const plot = { x: lerp(A.plot.x + oa.x, B.plot.x + ob.x, e), y: lerp(A.plot.y + oa.y, B.plot.y + ob.y, e),
      w: lerp(A.plot.w, B.plot.w, e), h: lerp(A.plot.h, B.plot.h, e) };
    const X0 = lerp(A.x.domain[0], B.x.domain[0], e), X1 = lerp(A.x.domain[1], B.x.domain[1], e);
    const Y0 = lerp(A.y.domain[0], B.y.domain[0], e), Y1 = lerp(A.y.domain[1], B.y.domain[1], e);
    const X = v => plot.x + (v - X0) / (X1 - X0) * plot.w;
    const Yraw = v => plot.y + plot.h - (v - Y0) / (Y1 - Y0) * plot.h;
    const Y = v => Math.min(plot.y + plot.h, Math.max(plot.y, Yraw(v)));
    // Fractions of a side's own plot (morph between different x columns).
    const fx = (L, v) => (v - L.x.domain[0]) / (L.x.domain[1] - L.x.domain[0]);
    const fy = (L, v) => Math.min(1, Math.max(0, (v - L.y.domain[0]) / (L.y.domain[1] - L.y.domain[0])));
    const at = (p, q, k) => {
      if (scale) return [X(p && q ? lerp(p.x, q.x, e) : (p || q).x), Y(p && q ? lerp(p[k], q[k], e) : (p || q)[k])];
      const [Ls, Lt] = p && q ? [A, B] : p ? [A, A] : [B, B], s = p || q, t = q || p;
      return [plot.x + lerp(fx(Ls, s.x), fx(Lt, t.x), p && q ? e : 0) * plot.w,
              plot.y + plot.h - lerp(fy(Ls, s[k]), fy(Lt, t[k]), p && q ? e : 0) * plot.h];
    };
    const line = (pa, pb, k) => (pa || pb).map((_, i) => at(pa && pa[i], pb && pb[i], k));
    const reveal = lerp(A.reveal ?? 1, B.reveal ?? 1, e);
    const cut = plot.x + plot.w * clamp01(reveal) + 1e-6;
    const under = [], fills = [], bands = [], curves = [], over = [], texts = [];

    // Grid at the y ticks, labels on the left.
    const yTick = (t, alpha) => {
      const y = Yraw(t.v);
      if (y < plot.y - 1 || y > plot.y + plot.h + 1) alpha *= Math.max(0, 1 - Math.min(Math.abs(plot.y - y), Math.abs(y - plot.y - plot.h)) / (fs * 2));
      if (alpha <= 0.002) return;
      under.push({ t: 'line', role: 'axis', x1: plot.x, x2: plot.x + plot.w, y1: y, y2: y, rgb: ink.faint, w: 1.5, alpha });
      texts.push({ t: 'text', role: 'axis', x: plot.x - fs * 0.5, y, text: t.label, anchor: 'end', size: 1, rgb: ink.muted, alpha });
    };
    for (const t of A.y.ticks) yTick(t, same || yIn(B, t) ? 1 : 1 - e);
    if (!same) for (const t of B.y.ticks) if (!yIn(A, t)) yTick(t, e);
    // x ticks below: with a shared x column the labels slide with the scale.
    const base = plot.y + plot.h;
    const xTick = (L, t, alpha) => {
      const x = scale ? X(t.v) : plot.x + fx(L, t.v) * plot.w;
      texts.push({ t: 'text', role: 'axis', x, y: base + fs * 0.5 + fs * 0.55, text: t.label, anchor: 'middle', size: 1, rgb: ink.muted, alpha });
    };
    for (const t of A.x.ticks) xTick(A, t, same || (scale && xIn(B, t)) ? 1 : 1 - e);
    if (!same) for (const t of B.x.ticks) if (!(scale && xIn(A, t))) xTick(B, t, e);
    over.push({ t: 'line', role: 'axis', x1: plot.x, x2: plot.x + plot.w, y1: base, y2: base, rgb: ink.line, w: 2, alpha: 1 });

    // Series: fill, bands, curve. Highlighted ones last, so they lie on top.
    const zero = Y(Math.min(Math.max(0, Y0), Y1));
    const fillOn = lerp(A.fill ? 1 : 0, B.fill ? 1 : 0, e);
    const order = [...series].sort((p, q) => ((p.b || p.a).hl ? 1 : 0) - ((q.b || q.a).hl ? 1 : 0));
    for (const { a, b, pa, pb, bands: bs } of order) {
      const alpha = a && b ? 1 : a ? 1 - e : e;
      const rgb = a && b ? mixRgb(a.rgb, b.rgb, e) : (a || b).rgb;
      const w = a && b ? lerp(a.w, b.w, e) : (a || b).w;
      const pts = cutAt(line(a && pa, b && pb, 'y'), cut);
      if (pts.length < 2) continue;
      if (fillOn > 0.002) {
        fills.push({ t: 'path', role: 'fill', d: polyline([[pts[0][0], zero], ...pts, [pts.at(-1)[0], zero]]) + 'Z', rgb, fill: FILL * fillOn, alpha });
      }
      for (const { ba, bb, sa, sb } of bs) {
        const hi = cutAt(line(ba && sa, bb && sb, 'hi'), cut), lo = cutAt(line(ba && sa, bb && sb, 'lo'), cut);
        if (hi.length < 2) continue;
        const k = ba && bb ? lerp(ba.alpha, bb.alpha, e) : (ba || bb).alpha;
        const ba2 = ba && bb ? 1 : ba ? 1 - e : e;
        bands.push({ t: 'path', role: 'band', d: polyline([...hi, ...lo.reverse()]) + 'Z', rgb, fill: k, alpha: alpha * ba2 });
      }
      curves.push({ t: 'path', role: 'curve', key: (a || b).key, d: polyline(pts), rgb, fill: 0, line: { rgb, w, alpha: 1, cap: true }, alpha });
    }

    // Axis titles.
    const title = (getText, getPos, rot) => {
      const ta = getText(A), tb = getText(B), pa = getPos(A), pb = getPos(B);
      const pos = { x: lerp(pa.x + oa.x, pb.x + ob.x, e), y: lerp(pa.y + oa.y, pb.y + ob.y, e) };
      const put = (text, alpha) => text && texts.push({ t: 'text', role: 'axis', ...pos, text, anchor: 'middle', size: 1, rgb: ink.muted, alpha, rot });
      if (ta === tb) put(ta, 1); else { put(ta, 1 - e); put(tb, e); }
    };
    title(L => L.x.title, L => L.x.titlePos, 0);
    title(L => L.y.title, L => L.y.titlePos, -90);

    // Legend above the plot: a short line per series.
    const sw = lerp(A.sw, B.sw, e);
    for (const [a, b] of legend) {
      const src = a || b, o = a ? oa : ob;
      const x = a && b ? lerp(a.x + oa.x, b.x + ob.x, e) : src.x + o.x;
      const y = a && b ? lerp(a.y + oa.y, b.y + ob.y, e) : src.y + o.y;
      const alpha = a && b ? 1 : a ? 1 - e : e;
      const rgb = a && b ? mixRgb(a.rgb, b.rgb, e) : src.rgb;
      over.push({ t: 'path', role: 'legend', d: polyline([[x + W / 2, y], [x + sw - W / 2, y]]), rgb, fill: 0, line: { rgb, w: W, alpha: 1, cap: true }, alpha });
      texts.push({ t: 'text', role: 'legend', x: x + sw + fs * 0.35, y, text: src.text, anchor: 'start', size: 1,
        rgb: a && b ? mixRgb(a.trgb, b.trgb, e) : src.trgb, alpha });
    }
    return { fs, prims: [...under, ...fills, ...bands, ...curves, ...over, ...texts] };
  };
}

// --- Scatter -> lines -----------------------------------------------------------

// Where each row of a <lines> lands on its curve, in frame coordinates
// (offset o): Map row -> { x, y, rgb }. A row belongs to the series of its
// series column, or (wide) to the series of the scatter's y column; it lands
// at its x on the averaged curve, or for a density at its value on the
// density. Rows that did not pass where= of the lines get none.
export function fallTargets(L, o, yCol = null) {
  const { plot } = L;
  const X = v => plot.x + o.x + (v - L.x.domain[0]) / (L.x.domain[1] - L.x.domain[0]) * plot.w;
  const Y = v => plot.y + o.y + plot.h - (v - L.y.domain[0]) / (L.y.domain[1] - L.y.domain[0]) * plot.h;
  const byKey = new Map(L.series.map(s => [s.key, s]));
  const out = new Map();
  for (const row of L.rows) {
    const s = L.seriesCol ? byKey.get(row[L.seriesCol] === null ? '' : String(row[L.seriesCol]))
      : byKey.get(yCol) ?? (L.series.length === 1 ? L.series[0] : null);
    const x = num(row[L.xCol]);
    if (!s || x === null || x < L.x.domain[0] || x > L.x.domain[1]) continue;
    out.set(row, { x: X(x), y: Y(valueAt(s.pts, x)), rgb: s.rgb });
  }
  return out;
}

// A fixed pseudo-random delay per point (0 .. 0.35), as in core/dots.js.
const delayOf = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return (x - Math.floor(x)) * 0.35; };

// makeFallBlend(S, L, os, ol) returns e => { scatter, lines }: e = 0 is the
// scatter S, e = 1 the lines L (colours resolved on both). The scatter axes
// fade (0 .. 0.3), the points fly to their place on the curve, staggered
// (0.1 .. 0.75), the curves grow from the left (0.5 .. 0.85), the bands
// come in (0.7 .. 1) and the points dissolve into the curves (0.8 .. 1).
// scatter is a scatter frame (core/scatter.js), lines a chart frame.
export function makeFallBlend(S, L, os, ol) {
  const scatter = makeBlend(S, S, os, os);
  const full = makeLinesBlend(L, L, ol, ol)(1);
  const target = fallTargets(L, ol, S.axes.y.col);
  const delay = new Map();
  [...target.keys()].forEach((row, k) => delay.set(row, delayOf(k)));
  const grown = new Map();
  const curvesAt = r => {
    const k = Math.round(r * 200) / 200;
    if (!grown.has(k)) { const R = { ...L, reveal: k }; grown.set(k, makeLinesBlend(R, R, ol, ol)(1).prims.filter(p => p.role === 'curve' || p.role === 'fill')); }
    return grown.get(k);
  };

  return e => {
    const f = scatter(1);
    const axes = 1 - clamp01(e / 0.3), gone = 1 - clamp01((e - 0.8) / 0.2), fly = clamp01((e - 0.1) / 0.65);
    for (const it of f.points) {
      const t = target.get(it.row);
      it.label *= axes;
      if (!t) { it.alpha = axes; continue; }
      const ti = ease(clamp01((fly - delay.get(it.row)) / 0.65));
      it.x = lerp(it.x, t.x, ti);
      it.y = lerp(it.y, t.y, ti);
      it.style = css(mixRgb(it.fill, t.rgb, ti));
      it.alpha = gone;
    }
    for (const t of [...f.ticks, ...f.titles, ...f.legends]) t.alpha *= axes;
    f.axisAlpha = axes;
    f.shadow.alpha *= axes;
    const frame = clamp01((e - 0.15) / 0.3), grow = ease(clamp01((e - 0.5) / 0.35)), band = clamp01((e - 0.7) / 0.3);
    const prims = [];
    for (const p of full.prims) {
      if (p.role === 'band') prims.push({ ...p, alpha: p.alpha * band });
      else if (p.role !== 'curve' && p.role !== 'fill') prims.push({ ...p, alpha: p.alpha * frame });
    }
    if (grow > 0) prims.push(...curvesAt(grow));
    // Back into the drawing order: under the curves come grid, fills and bands.
    const rank = { axis: 0, fill: 1, band: 2, curve: 3, legend: 4 };
    const order = p => (p.t === 'text' ? 6 : p.t === 'line' && p.role === 'axis' && p.w === 2 ? 5 : rank[p.role]);
    prims.sort((p, q) => order(p) - order(q));
    return { scatter: f, lines: { fs: full.fs, prims } };
  };
}
