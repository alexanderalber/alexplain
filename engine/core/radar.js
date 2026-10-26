// Radar (spider) charts, DOM-free: the layout of one <radar> and the blend
// between two for the morph. Data is wide: one row per polygon, one column
// per axis. Coordinates are slide pixels relative to the top left corner of
// the box. Angles in radians, 0 = 12 o'clock, clockwise (as in core/chart.js).
//
// A layout keeps values, not points: every polygon is a list of values, one
// per axis, and the rings are tick values. The blend interpolates those and
// the value domain, so polygons and rings stay in step while the scale changes.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp } from './tween.js';
import { linearTicks, formatNumber, matchWhere } from './scatter.js';
import { seriesColor, mixRgb, polar, TAU } from './chart.js';

const FILL = 0.16, FILL_HI = 0.3;   // fill opacity of a polygon, normal and highlighted

// spec: { label: column | null (null: key of the data, else row number),
//   of: [columns] | null (null: number columns, see below),
//   range: [lo, hi] | null, where: [...], highlight: [row names] }
// box: { w, h }. opts: { fs, measure(text) -> px, locale }.
// Throws on unknown columns or fewer than three axes.
export function layoutRadar(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const nameCol = spec.label || table.key;
  if (spec.label && !table.columns.includes(spec.label)) throw new Error(`column "${spec.label}" missing in the data`);
  // Without of=, all number columns except the name and the columns of where=
  // (where="jahr = 2024" is not an axis).
  const filterCols = new Set((spec.where || []).map(w => w.col));
  const axes = spec.of?.length ? spec.of : table.columns.filter(c => c !== nameCol && !filterCols.has(c) && table.types[c] === 'number');
  for (const c of axes) if (!table.columns.includes(c)) throw new Error(`column "${c}" missing in the data`);
  if (axes.length < 3) throw new Error(`a radar needs at least three axes (numeric columns), here ${axes.length}; use <bars> otherwise`);
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

  // Rows: named by the label column, duplicates get a suffix.
  const seen = new Map();
  // Colour by first appearance over all rows, so it survives a where= between slides.
  // Keys count duplicates among the rows that pass where=, so the row "Hexe"
  // of one year pairs with "Hexe" of another.
  const all = table.rows.map((row, i) => ({ name: nameCol && row[nameCol] !== null ? String(row[nameCol]) : '#' + (i + 1), row,
    vals: axes.map(c => num(row[c])) }));
  const names = [...new Set(all.map(r => r.name))];
  const rows = all.filter(r => matchWhere(r.row, spec.where || []));
  for (const r of rows) {
    const n = seen.get(r.name) || 0;
    seen.set(r.name, n + 1);
    r.key = n ? `${r.name}#${n + 1}` : r.name;
  }
  if (!rows.length) throw new Error(all.length ? 'where= leaves no row' : 'no rows in the data');

  // Value domain: from 0 (or below, for negative values) to a round number;
  // the outer ring is its end. range= fixes it.
  let lo = 0, hi = 0;
  for (const r of rows) for (const v of r.vals) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (hi === lo) hi = lo + 1;
  let domain, tickVals, step;
  if (spec.range) {
    const t = linearTicks(spec.range[0], spec.range[1], { fixed: true, n: 4 });
    domain = [...spec.range]; step = t.step;
    tickVals = t.ticks.filter(v => v > domain[0] + 1e-9 && v <= domain[1] + 1e-9);
    if (!tickVals.length || Math.abs(tickVals.at(-1) - domain[1]) > step * 1e-6) tickVals.push(domain[1]);
  } else {
    const t = linearTicks(lo, hi, { n: 4 });
    step = t.step;
    const d0 = lo < 0 ? Math.floor(lo / step) * step : 0, d1 = Math.ceil(hi / step - 1e-9) * step;
    domain = [d0, d1];
    tickVals = [];
    for (let v = d0 + step; v <= d1 + step * 1e-6; v += step) tickVals.push(Math.round(v / step) * step);
  }
  const grouping = Math.max(...tickVals.map(Math.abs)) >= 10000;
  const rings = tickVals.map(v => ({ v, label: formatNumber(v, { step, locale, grouping }) }));

  const marked = new Set(spec.highlight || []);
  const isHi = r => marked.has(r.key) || marked.has(r.name);
  const anyHi = rows.some(isHi);

  // Size: axis names around the circle, a legend on the right when there is
  // more than one polygon.
  const n = axes.length, gap = fs * 0.5;
  const angles = axes.map((_, k) => k * TAU / n);
  const sw = fs * 0.8;
  const colorOf = r => names.indexOf(r.name);
  const legend = rows.length > 1 ? rows.map((r, i) => ({ key: r.key, text: r.name, i, c: colorOf(r) })) : [];
  const legendW = legend.length ? sw + gap * 0.7 + Math.max(...legend.map(it => measure(it.text))) + gap * 3 : 0;
  const nameW = axes.map(a => measure(a));
  // Horizontal room a name needs beyond the radius, by its angle.
  let sideW = 0, topH = fs * 0.6, botH = fs * 0.6;
  angles.forEach((a, k) => {
    const s = Math.sin(a), c = Math.cos(a);
    if (Math.abs(s) > 0.2) sideW = Math.max(sideW, nameW[k] + gap);
    else sideW = Math.max(sideW, nameW[k] / 2 - gap);
    if (c > 0.2) topH = Math.max(topH, fs * 1.3);
    if (c < -0.2) botH = Math.max(botH, fs * 1.3);
  });
  const R = Math.max(20, Math.min((box.w - legendW) / 2 - sideW - gap, (box.h - topH - botH) / 2 - gap));
  const groupW = 2 * (R + sideW + gap) + legendW;
  const cx = (box.w - groupW) / 2 + sideW + gap + R;
  const cy = topH + gap + R + ((box.h - topH - botH - 2 * gap - 2 * R) / 2);

  const axisLabels = axes.map((a, k) => {
    const ang = angles[k], s = Math.sin(ang), c = Math.cos(ang);
    const [x, y] = polar(cx, cy, R + gap * 1.1, ang);
    return { key: a, text: a, x, y: y - (c > 0.2 ? fs * 0.35 : c < -0.2 ? -fs * 0.35 : 0),
      anchor: Math.abs(s) <= 0.2 ? 'middle' : s > 0 ? 'start' : 'end' };
  });
  const lineH = fs * 1.5;
  const lx = cx + R + sideW + gap * 3, ly = cy - (legend.length - 1) * lineH / 2;
  legend.forEach((it, k) => {
    it.x = lx; it.y = ly + k * lineH;
    const hl = anyHi && isHi(rows[it.i]);
    it.color = !anyHi ? it.c : hl ? 'accent' : 'faint';
    it.tcolor = !anyHi ? 'fg' : hl ? 'accent' : 'muted';
  });
  const polys = rows.map((r, i) => {
    const hl = anyHi && isHi(r);
    return { key: r.key, name: r.name, vals: r.vals, color: !anyHi ? colorOf(r) : hl ? 'accent' : 'faint',
      fill: hl ? FILL_HI : anyHi ? 0.06 : FILL, w: hl ? 4.5 : 3, z: hl ? 1 : 0 };
  });

  return { kind: 'radar', box: { ...box }, fs, locale, cx, cy, R, axes: [...axes], angles, domain, rings,
    polys, axisLabels, legend, sw };
}

// Colours as concrete rgb. theme: { fg, bg, muted, faint, line, accent, series }.
export function resolveRadar(L, theme) {
  const ref = c => (typeof c === 'number' ? seriesColor(theme.series, c) : theme[c]);
  for (const p of L.polys) p.rgb = ref(p.color);
  for (const it of L.legend) { it.rgb = ref(it.color); it.trgb = theme[it.tcolor]; }
  L.ink = theme;
  return L;
}

// Two radars morph when they have the same axes in the same order.
export const radarMorphable = (A, B) => A.axes.join('\u0001') === B.axes.join('\u0001');

// Path data of a closed polygon through [[x, y], ...].
export function polyPath(pts) {
  const q = v => Math.round(v * 100) / 100;
  return pts.length ? 'M' + pts.map(([x, y]) => `${q(x)},${q(y)}`).join('L') + 'Z' : '';
}

const pairUp = (as, bs) => {
  const inB = new Map(bs.map(x => [x.key, x])), inA = new Map(as.map(x => [x.key, x]));
  const out = [];
  for (const a of as) out.push([a, inB.get(a.key) || null]);
  for (const b of bs) if (!inA.has(b.key)) out.push([null, b]);
  return out;
};

// The geometry of a layout at offset o: centre, radius, domain. Used by the
// blend and by effect modules that start from a radar (engine/fx/).
export const radarGeometry = (L, o = { x: 0, y: 0 }) => ({ cx: L.cx + o.x, cy: L.cy + o.y, R: L.R, d0: L.domain[0], d1: L.domain[1] });

// makeRadarBlend(A, B, oa, ob) returns e => frame (see engine/chart.js).
// With A === B and e = 1 it is the static chart.
export function makeRadarBlend(A, B, oa, ob) {
  if (A !== B && !radarMorphable(A, B)) return null;
  const polys = pairUp(A.polys, B.polys), legend = pairUp(A.legend, B.legend);
  const inA = new Set(A.rings.map(t => t.label)), inB = new Set(B.rings.map(t => t.label));
  const fs = B.fs, angles = B.angles;
  return e => {
    const ink = B.ink || A.ink;
    const cx = lerp(A.cx + oa.x, B.cx + ob.x, e), cy = lerp(A.cy + oa.y, B.cy + ob.y, e), R = lerp(A.R, B.R, e);
    const d0 = lerp(A.domain[0], B.domain[0], e), d1 = lerp(A.domain[1], B.domain[1], e);
    const rad = v => R * Math.max(0, (v - d0) / (d1 - d0));
    const ring = r => polyPath(angles.map(a => polar(cx, cy, r, a)));
    const under = [], shapes = [], texts = [];

    // Rings at the tick values, the same label on both sides slides with the scale.
    const tick = (t, alpha) => {
      const r = rad(t.v);
      if (r > R * 1.001 + 0.5) alpha *= Math.max(0, 1 - (r - R) / (R * 0.2));
      under.push({ t: 'path', d: ring(r), rgb: ink.faint, fill: 0, line: { rgb: ink.faint, w: 1.5, alpha: 1 }, alpha });
      const [x, y] = polar(cx, cy, r, 0);
      texts.push({ t: 'text', x: x - fs * 0.25, y: y + fs * 0.42, text: t.label, anchor: 'end', size: 0.75, rgb: ink.muted, alpha });
    };
    for (const t of A.rings) tick(t, A === B || inB.has(t.label) ? 1 : 1 - e);
    if (A !== B) for (const t of B.rings) if (!inA.has(t.label)) tick(t, e);
    for (const a of angles) {
      const [x, y] = polar(cx, cy, R, a);
      under.push({ t: 'line', x1: cx, y1: cy, x2: x, y2: y, rgb: ink.faint, w: 1.5, alpha: 1 });
    }

    // Polygons. One side only: it shrinks into the centre and fades.
    const list = polys.map(([a, b]) => {
      const src = a || b;
      const k = a && b ? e : a ? 1 - e : e;
      const vals = src.vals.map((v, i) => (a && b ? lerp(a.vals[i], b.vals[i], e) : lerp(d0, v, k)));
      const rgb = a && b ? mixRgb(a.rgb, b.rgb, e) : src.rgb;
      return { z: a && b ? lerp(a.z, b.z, e) : src.z, prim: { t: 'path', id: src.key, d: polyPath(vals.map((v, i) => polar(cx, cy, rad(v), angles[i]))),
        rgb, fill: a && b ? lerp(a.fill, b.fill, e) : src.fill,
        line: { rgb, w: a && b ? lerp(a.w, b.w, e) : src.w, alpha: 1 }, alpha: a && b ? 1 : k } };
    });
    list.sort((p, q) => p.z - q.z);
    for (const p of list) shapes.push(p.prim);

    // Axis names: same axes on both sides, they ride along with the circle.
    B.axisLabels.forEach((lb, k) => {
      const la = A.axisLabels[k];
      texts.push({ t: 'text', x: lerp(la.x + oa.x, lb.x + ob.x, e), y: lerp(la.y + oa.y, lb.y + ob.y, e), text: lb.text,
        anchor: e < 0.5 ? la.anchor : lb.anchor, size: 1, rgb: ink.fg, alpha: 1 });
    });

    // Legend: a swatch per polygon.
    const sw = lerp(A.sw, B.sw, e);
    for (const [a, b] of legend) {
      const src = a || b, o = a ? oa : ob;
      const x = a && b ? lerp(a.x + oa.x, b.x + ob.x, e) : src.x + o.x;
      const y = a && b ? lerp(a.y + oa.y, b.y + ob.y, e) : src.y + o.y;
      const alpha = a && b ? 1 : a ? 1 - e : e;
      shapes.push({ t: 'rect', x, y: y - sw / 2, w: sw, h: sw, rgb: a && b ? mixRgb(a.rgb, b.rgb, e) : src.rgb, alpha });
      texts.push({ t: 'text', x: x + sw + fs * 0.35, y, text: src.text, anchor: 'start', size: 1,
        rgb: a && b ? mixRgb(a.trgb, b.trgb, e) : src.trgb, alpha });
    }
    return { fs, prims: [...under, ...shapes, ...texts] };
  };
}
