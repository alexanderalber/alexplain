// Histograms, DOM-free: classes from raw values, the layout of one
// <histogram> and the blend between two for the morph. Data is long: one row
// per value. Coordinates are slide pixels relative to the top left corner of
// the box.
//
// The classes come from all rows, the counts from the rows that pass where=.
// So a filter keeps the classes, and the columns grow and shrink in place.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp } from './tween.js';
import { linearTicks, formatNumber, matchWhere } from './scatter.js';
import { seriesColor, mixRgb, formatValue } from './chart.js';
import { snapRect, snapScale, snapBands, shrinkPlot } from './snap.js';

const GAP = 2;   // px between neighbouring columns

// Edges of the classes for the numbers xs. bins: number of classes or null
// (Sturges, 5 to 30). range: [lo, hi] or null. With range and bins the
// classes split the range exactly, otherwise they start and end on round
// numbers. Returns { edges, step }.
export function binEdges(xs, { bins = null, range = null } = {}) {
  let lo = range ? range[0] : Math.min(...xs), hi = range ? range[1] : Math.max(...xs);
  if (!xs.length && !range) { lo = 0; hi = 1; }
  if (hi === lo) { lo -= 0.5; hi += 0.5; }
  const k = bins ?? Math.min(30, Math.max(5, Math.ceil(Math.log2(Math.max(1, xs.length)) + 1)));
  if (range && bins) {
    const step = (hi - lo) / k;
    return { edges: Array.from({ length: k + 1 }, (_, i) => (i === k ? hi : lo + i * step)), step };
  }
  const step = linearTicks(lo, hi, { n: k, fixed: true }).step;
  const e0 = range ? lo : Math.floor(lo / step + 1e-9) * step;
  let e1 = range ? hi : Math.ceil(hi / step - 1e-9) * step;
  if (e1 <= e0) e1 = e0 + step;
  const edges = [];
  for (let v = e0; v < e1 - step * 1e-6; v += step) edges.push(Math.round(v / step) * step);
  edges.push(range ? hi : Math.round(e1 / step) * step);
  return { edges, step };
}

// Counts per class; the last class includes its right edge. Values outside
// are not counted.
export function binCounts(xs, edges) {
  const k = edges.length - 1, out = new Array(k).fill(0);
  for (const x of xs) {
    if (x < edges[0] || x > edges[k]) continue;
    let i = 0, j = k;
    while (j - i > 1) { const m = (i + j) >> 1; if (x >= edges[m]) i = m; else j = m; }
    out[i]++;
  }
  return out;
}

// spec: { x: column, bins: number | null, range: [lo, hi] | null, where:
//   [...], values: null | 'auto' | digits (numbers above the columns),
//   xLabel, yLabel: string | null (null: default; x the column, y none) }
// box: { w, h }. opts: { fs, measure(text) -> px, locale, snap } (snap: see
// core/snap.js).
export function layoutHistogram(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  if (!spec.x) throw new Error('x= missing: the column with the values');
  if (!table.columns.includes(spec.x)) throw new Error(`column "${spec.x}" missing in the data`);
  const val = row => (typeof row[spec.x] === 'number' && Number.isFinite(row[spec.x]) ? row[spec.x] : null);
  const all = table.rows.map(val).filter(v => v !== null);
  if (!all.length) throw new Error(`no numbers in column "${spec.x}"`);
  const { edges, step } = binEdges(all, { bins: spec.bins, range: spec.range });
  const xs = table.rows.filter(r => matchWhere(r, spec.where || [])).map(val).filter(v => v !== null);
  const counts = binCounts(xs, edges);
  const outside = xs.filter(x => x < edges[0] || x > edges.at(-1)).length;

  // Count axis: whole numbers.
  const max = Math.max(1, ...counts);
  const t = linearTicks(0, max, { n: 5 });
  const yStep = Math.max(1, t.step);
  const y1 = Math.max(yStep, Math.ceil(t.domain[1] / yStep - 1e-9) * yStep);
  const yTicks = [];
  for (let v = 0; v <= y1 + 1e-9; v += yStep) yTicks.push({ v, label: formatNumber(v, { step: yStep, locale, grouping: y1 >= 10000 }) });

  const xTitle = spec.xLabel === null || spec.xLabel === undefined ? spec.x : spec.xLabel || null;
  const yTitle = spec.yLabel || null;
  const digits = spec.values === null || spec.values === undefined ? null : typeof spec.values === 'number' ? spec.values : 0;
  const xStepDigits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const xLabel = v => formatNumber(v, { step: 10 ** -Math.min(3, xStepDigits + (Math.abs(step * 10 ** xStepDigits - Math.round(step * 10 ** xStepDigits)) > 1e-6 ? 1 : 0)), locale, grouping: Math.abs(v) >= 10000 });

  const gap = fs * 0.5, titleH = fs * 1.6;
  const tickW = Math.max(...yTicks.map(k => measure(k.label)));
  const left = tickW + gap * 1.5 + (yTitle ? titleH : 0);
  const lastW = measure(xLabel(edges.at(-1)));
  const right = Math.max(gap, lastW / 2 + gap * 0.5);
  const top = digits !== null ? fs * 1.4 : fs * 0.6;
  const bottom = gap + fs * 1.1 + (xTitle ? titleH : 0);
  let plot = { x: left, y: top, w: Math.max(10, box.w - left - right), h: Math.max(10, box.h - top - bottom) };
  const k = edges.length - 1;
  // On a grid: edges on grid lines, bins whole cells, count ticks on lines.
  if (opts.snap) {
    const S = opts.snap.step;
    plot = snapRect(plot, opts.snap);
    const sb = snapBands(plot.w, k, S);
    if (sb) plot = shrinkPlot(plot, 'x', sb);
    const sy = snapScale(plot.h, [0, y1], yStep, S, { fixed: true });
    if (sy) plot = shrinkPlot(plot, 'y', sy);
  }
  const bw = plot.w / k;
  const bins = counts.map((n, i) => ({ i, lo: edges[i], hi: edges[i + 1], n, x0: plot.x + i * bw, x1: plot.x + (i + 1) * bw }));
  // Every m-th edge gets a label, so they do not collide.
  const labW = Math.max(...edges.map(v => measure(xLabel(v))));
  const every = Math.max(1, Math.ceil((labW + gap * 1.5) / bw));
  const xTicks = edges.map((v, i) => ({ v, i, x: plot.x + i * bw, label: xLabel(v) })).filter(tk => tk.i % every === 0);

  return { kind: 'histogram', box: { ...box }, fs, locale, plot, edges, step, bins, yDomain: [0, y1], yTicks, xTicks,
    xTitle, yTitle, digits, color: 0, outside,
    xTitlePos: { x: plot.x + plot.w / 2, y: box.h - fs * 0.45 }, yTitlePos: { x: fs * 0.75, y: plot.y + plot.h / 2 } };
}

export function resolveHistogram(L, theme) {
  L.rgb = seriesColor(theme.series, L.color);
  L.ink = theme;
  return L;
}

// Any two histograms morph; columns pair by position, so equal classes
// (where=, other data) give the clean case.
export const histogramMorphable = () => true;

// The columns of a layout as rectangles in frame coordinates (offset o):
// [{ x0, x1, y0 (top), y1 (base), n }]. For effect modules (engine/fx/).
export function histogramRects(L, o = { x: 0, y: 0 }) {
  const { plot, yDomain } = L;
  return L.bins.map(b => {
    const y1 = plot.y + plot.h + o.y, y0 = y1 - plot.h * b.n / yDomain[1];
    return { x0: b.x0 + GAP / 2 + o.x, x1: b.x1 - GAP / 2 + o.x, y0, y1, n: b.n };
  });
}

const pairBy = (as, bs, key) => {
  const inB = new Map(bs.map(x => [x[key], x])), inA = new Map(as.map(x => [x[key], x]));
  const out = [];
  for (const a of as) out.push([a, inB.get(a[key]) ?? null]);
  for (const b of bs) if (!inA.has(b[key])) out.push([null, b]);
  return out;
};

// makeHistogramBlend(A, B, oa, ob) returns e => frame (see engine/chart.js).
// With A === B and e = 1 it is the static chart. Parameters are
// interpolated: plot box, count domain, column edges and counts.
export function makeHistogramBlend(A, B, oa, ob) {
  const bins = pairBy(A.bins, B.bins, 'i');
  const yIn = (L, t) => L.yTicks.some(k => k.label === t.label);
  const xTicks = pairBy(A.xTicks, B.xTicks, 'label');
  const fs = B.fs;
  return e => {
    const ink = B.ink || A.ink;
    const plot = { x: lerp(A.plot.x + oa.x, B.plot.x + ob.x, e), y: lerp(A.plot.y + oa.y, B.plot.y + ob.y, e),
      w: lerp(A.plot.w, B.plot.w, e), h: lerp(A.plot.h, B.plot.h, e) };
    const y1 = lerp(A.yDomain[1], B.yDomain[1], e);
    const ypos = v => plot.y + plot.h - plot.h * v / y1;
    const under = [], shapes = [], over = [], texts = [];

    const yTick = (t, alpha) => {
      const y = ypos(t.v);
      if (y < plot.y - 1) alpha *= Math.max(0, 1 - (plot.y - y) / (fs * 2));
      under.push({ t: 'line', x1: plot.x, x2: plot.x + plot.w, y1: y, y2: y, rgb: ink.faint, w: 1.5, alpha });
      texts.push({ t: 'text', x: plot.x - fs * 0.5, y, text: t.label, anchor: 'end', size: 1, rgb: ink.muted, alpha });
    };
    for (const t of A.yTicks) yTick(t, A === B || yIn(B, t) ? 1 : 1 - e);
    if (A !== B) for (const t of B.yTicks) if (!yIn(A, t)) yTick(t, e);

    const base = plot.y + plot.h;
    for (const [a, b] of xTicks) {
      const src = a || b, o = a ? oa : ob;
      const x = a && b ? lerp(a.x + oa.x, b.x + ob.x, e) : src.x + o.x;
      texts.push({ t: 'text', x, y: base + fs * 0.5 + fs * 0.55, text: src.label, anchor: 'middle', size: 1, rgb: ink.muted,
        alpha: a && b ? 1 : a ? 1 - e : e });
    }

    const rgb = mixRgb(A.rgb, B.rgb, e);
    for (const [a, b] of bins) {
      const src = a || b, o = a && b ? null : a ? oa : ob;
      const x0 = a && b ? lerp(a.x0 + oa.x, b.x0 + ob.x, e) : src.x0 + o.x;
      const x1 = a && b ? lerp(a.x1 + oa.x, b.x1 + ob.x, e) : src.x1 + o.x;
      const n = a && b ? lerp(a.n, b.n, e) : a ? lerp(a.n, 0, e) : lerp(0, b.n, e);
      const alpha = a && b ? 1 : a ? 1 - e : e;
      const top = ypos(n);
      shapes.push({ t: 'rect', id: 'bin' + src.i, x: x0 + GAP / 2, y: top, w: Math.max(0, x1 - x0 - GAP), h: base - top, rgb, alpha });
      const on = lerp(A.digits === null ? 0 : 1, B.digits === null ? 0 : 1, e) * alpha;
      if (on > 0.002 && n > 0.5) {
        texts.push({ t: 'text', x: (x0 + x1) / 2, y: top - fs * 0.6, text: formatValue(n, 0, A.locale), anchor: 'middle', size: 0.85, rgb: ink.fg, alpha: on });
      }
    }
    over.push({ t: 'line', x1: plot.x, x2: plot.x + plot.w, y1: base, y2: base, rgb: ink.axis ?? ink.line, w: 2, alpha: 1 });

    const title = (getText, getPos, rot) => {
      const ta = getText(A), tb = getText(B);
      const pa = getPos(A), pb = getPos(B);
      const pos = { x: lerp(pa.x + oa.x, pb.x + ob.x, e), y: lerp(pa.y + oa.y, pb.y + ob.y, e) };
      const put = (text, alpha) => text && texts.push({ t: 'text', ...pos, text, anchor: 'middle', size: 1, rgb: ink.muted, alpha, rot });
      if (ta === tb) put(ta, 1); else { put(ta, 1 - e); put(tb, e); }
    };
    title(L => L.xTitle, L => L.xTitlePos, 0);
    title(L => L.yTitle, L => L.yTitlePos, -90);
    return { fs, prims: [...under, ...shapes, ...over, ...texts] };
  };
}
