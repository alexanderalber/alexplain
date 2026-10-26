// Pies and donuts, DOM-free: the layout of one <pie> and the blend between
// two for the morph. The blend interpolates parameters (shares per category,
// start, sweep, hole, radius, rotation), never path points: arcs stay arcs.
// Angles in radians, 0 = 12 o'clock, clockwise.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp } from './tween.js';
import { matchWhere } from './scatter.js';
import { decimals } from './table.js';
import { clamp01, seriesColor, mixRgb, polar, arcPath, sectorBounds, nearAngle, formatPercent,
         formatValue } from './chart.js';

export const PULL = 0.08;   // a highlighted slice moves out by this share of the radius
const BIG = 1.25;    // text size of its label, relative

// spec: { label: column | null, value: column | null, row: name | null,
//   of: [columns] | null, where: [...], hole: 0..0.95, start, sweep: degrees,
//   highlight: [names], turn: bool, labels: bool, center: string | null,
//   pull: bool | null (null: on, off for a gauge), max: number (NaN: none) }
// Three ways to fill it: label + value (one slice per row), label alone (rows
// counted per category), row + of (one row, one slice per column). A fourth
// with max=: a gauge, one row's value against max, the rest up to max as a
// grey slice with the key REST.
// box: { w, h }. opts: { fs, measure(text) -> px, locale }. Throws on
// unknown columns or rows; the caller reports it.
export function layoutPie(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  for (const c of [spec.label, spec.value, ...(spec.of || [])]) {
    if (c && !table.columns.includes(c)) throw new Error(`column "${c}" missing in the data`);
  }
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
  const nameCol = spec.label || table.key;
  const all = table.rows.map((row, i) => ({ row, name: nameCol && row[nameCol] !== null ? String(row[nameCol]) : '#' + (i + 1) }));

  const gauge = !spec.of?.length && Number.isFinite(spec.max);
  const problems = [];
  let items;
  if (gauge) {
    if (!spec.value) throw new Error('a gauge (max=) needs value=');
    if (!(spec.max > 0)) throw new Error(`max="${spec.max}": must be above 0`);
    let rows = all.filter(r => matchWhere(r.row, spec.where || []));
    if (spec.row !== null && spec.row !== undefined) {
      rows = rows.filter(r => r.name === spec.row);
      if (!rows.length) throw new Error(`row "${spec.row}" missing in the data`);
    }
    if (!rows.length) throw new Error('no row left for the gauge (where=)');
    if (rows.length > 1) problems.push(`a gauge shows one row, ${rows.length} rows match: using "${rows[0].name}" (narrow with row= or where=)`);
    const hit = rows[0], raw = num(hit.row[spec.value]);
    if (raw > spec.max) problems.push(`${spec.value} of "${hit.name}" is ${raw}, above max=${spec.max}: the gauge is full`);
    const v = Math.min(raw, spec.max);
    const cats = [...new Set(all.map(r => r.name))];
    items = [{ key: GAUGE, name: hit.name, value: v, color: cats.indexOf(hit.name), rows: [hit.row] },
      { key: REST, name: '', value: spec.max - v, color: 0, rows: [], rest: true }];
  } else if (spec.of?.length) {
    if (spec.row === null || spec.row === undefined) throw new Error('of= needs row= (which row)');
    const hit = all.find(r => r.name === spec.row);
    if (!hit) throw new Error(`row "${spec.row}" missing in the data`);
    items = spec.of.map((col, s) => ({ key: col, name: col, value: num(hit.row[col]), color: s, rows: [hit.row] }));
  } else {
    // Colour by category over all rows, so it survives a where= between slides.
    const cats = [...new Set(all.map(r => r.name))];
    const rows = all.filter(r => matchWhere(r.row, spec.where || []));
    if (spec.value) {
      const seen = new Map();
      items = rows.map(r => {
        const n = seen.get(r.name) || 0;
        seen.set(r.name, n + 1);
        return { key: n ? `${r.name}#${n + 1}` : r.name, name: r.name, value: num(r.row[spec.value]), color: cats.indexOf(r.name), rows: [r.row] };
      });
    } else {
      if (!spec.label) throw new Error('label or value missing');
      const count = new Map();
      for (const r of rows) { if (!count.has(r.name)) count.set(r.name, []); count.get(r.name).push(r.row); }
      items = cats.filter(c => count.has(c)).map(c => ({ key: c, name: c, value: count.get(c).length, color: cats.indexOf(c), rows: count.get(c) }));
    }
  }

  const total = items.reduce((s, it) => s + it.value, 0);
  // A gauge: the value slice is always the highlight, the rest never.
  const marked = gauge ? new Set([GAUGE]) : new Set(spec.highlight || []);
  const anyHi = items.some(it => marked.has(it.key) || (!gauge && marked.has(it.name)));
  const pullOn = spec.pull ?? !gauge;
  let acc = 0;
  for (const it of items) {
    it.frac = total > 0 ? it.value / total : 0;
    it.f0 = acc; acc += it.frac;
    it.hl = anyHi && (marked.has(it.key) || (!gauge && marked.has(it.name)));
    it.pull = it.hl && pullOn ? 1 : 0;
    it.ref = !anyHi ? it.color : it.hl ? 'accent' : 'faint';
  }

  // A gauge without start, sweep and hole is a half donut.
  const given = (n, dflt) => (Number.isFinite(spec[n]) ? spec[n] : gauge ? dflt : NaN);
  const rad = d => d * Math.PI / 180;
  const start = rad(Number.isFinite(given('start', -90)) ? given('start', -90) : 0);
  const sweep = rad(Math.min(360, Math.max(1, Number.isFinite(given('sweep', 180)) ? given('sweep', 180) : 360)));
  // turn: the (first) highlighted slice turns to 12 o'clock.
  let rot = 0;
  const first = items.find(it => it.hl);
  if (spec.turn && first) rot = nearAngle(-(start + (first.f0 + first.frac / 2) * sweep), 0);

  // Radius and centre: the sector (turned) fits the box, with room around it
  // for the labels and for a slice that moves out.
  const labels = spec.labels !== false;
  const labelW = labels ? Math.max(measure(formatPercent(1, locale)), ...items.map(it => measure(it.name))) * BIG + fs * 0.8 : fs * 0.3;
  const labelH = labels ? fs * 2.6 * BIG : fs * 0.3;
  // pull="off": no slice moves out, so no room is kept for one.
  const room = pullOn ? PULL : 0;
  const { R, cx, cy } = fitPie({ x: 0, y: 0, ...box }, labelW, labelH, start + rot, sweep, room);
  const hole = Math.min(0.95, Math.max(0, given('hole', 0.6) || 0));

  // mode: how the slices came about, for the morph into bars and dots.
  const mode = gauge ? 'gauge' : spec.of?.length ? 'of' : spec.value ? 'value' : 'count';
  // {sum} of a gauge is its value, not value plus rest; the middle shows it
  // unless center= says otherwise.
  return { mode, row: spec.of?.length ? spec.row : null, box: { ...box }, mx: labelW, my: labelH, fs, locale, cx, cy, R, hole, start, sweep, rot, items, labels,
    room, center: spec.center ?? (gauge ? '{sum}' : null), total: gauge ? items[0].value : total, max: gauge ? spec.max : null,
    digits: decimals(gauge ? [items[0].value, spec.max] : items.map(it => it.value)), problems };
}

export const GAUGE = '\u0001value', REST = '\u0001rest';   // keys of a gauge's two slices

// Radius and centre of a sector from angle a0 over sweep, as large as fits in
// box (x, y, w, h) with margins mx, my around it, and room for a slice that
// moves out by the share pull of the radius.
export function fitPie(box, mx, my, a0, sweep, pull = PULL) {
  const b = sectorBounds(a0, sweep);
  const bw = (b.x1 - b.x0) * (1 + pull), bh = (b.y1 - b.y0) * (1 + pull);
  const R = Math.max(10, Math.min((box.w - 2 * mx) / bw, (box.h - 2 * my) / bh));
  return { R, cx: box.x + box.w / 2 - (b.x0 + b.x1) / 2 * R, cy: box.y + box.h / 2 - (b.y0 + b.y1) / 2 * R };
}

export function resolvePie(L, theme) {
  for (const it of L.items) it.rgb = typeof it.ref === 'number' ? seriesColor(theme.series, it.ref) : theme[it.ref];
  L.ink = theme;
  return L;
}

// Keys of A in their order; keys only in B go in after their predecessor in B.
export function unionKeys(A, B) {
  const keys = A.map(d => d.key);
  B.forEach((d, i) => {
    if (keys.includes(d.key)) return;
    keys.splice(i ? keys.indexOf(B[i - 1].key) + 1 : 0, 0, d.key);
  });
  return keys;
}

// makePieBlend(A, B, oa, ob) returns e => frame, see makeBarsBlend.
export function makePieBlend(A, B, oa, ob) {
  const inA = new Map(A.items.map(it => [it.key, it])), inB = new Map(B.items.map(it => [it.key, it]));
  const keys = unionKeys(A.items, B.items).map(k => [inA.get(k) || null, inB.get(k) || null]);
  const offA = A.start + A.rot, offB = nearAngle(B.start + B.rot, offA);
  const fs = B.fs;
  return e => {
    const ink = B.ink || A.ink;
    // The sector is fitted into the box anew in every frame, so it stays
    // inside while it opens from a half circle to a full one.
    const hole = lerp(A.hole, B.hole, e), sweep = lerp(A.sweep, B.sweep, e);
    let a = lerp(offA, offB, e);
    const box = { x: lerp(oa.x, ob.x, e), y: lerp(oa.y, ob.y, e), w: lerp(A.box.w, B.box.w, e), h: lerp(A.box.h, B.box.h, e) };
    const { R, cx, cy } = fitPie(box, lerp(A.mx, B.mx, e), lerp(A.my, B.my, e), a, sweep, lerp(A.room ?? PULL, B.room ?? PULL, e));
    const sep = { rgb: ink.bg, w: 3 + 4 * hole };
    const shapes = [], texts = [];
    const onA = A.labels ? 1 : 0, onB = B.labels ? 1 : 0;
    for (const [p, q] of keys) {
      const frac = lerp(p ? p.frac : 0, q ? q.frac : 0, e), w = frac * sweep;
      const a0 = a, a1 = a + w, mid = a + w / 2;
      a = a1;
      if (w < 1e-4) continue;
      const src = p || q;
      const hl = lerp(p?.hl ? 1 : 0, q?.hl ? 1 : 0, e);
      const pull = lerp(p ? p.pull ?? (p.hl ? 1 : 0) : 0, q ? q.pull ?? (q.hl ? 1 : 0) : 0, e);
      const [x, y] = polar(cx, cy, pull * PULL * R, mid);
      const rgb = p && q ? mixRgb(p.rgb, q.rgb, e) : src.rgb;
      shapes.push({ t: 'path', key: src.key, d: arcPath(x, y, hole * R, R, a0, a1), rgb, alpha: 1, sep });

      // Label outside: name above, share below; a slice too thin fades it.
      // The rest of a gauge has none, its value slice only the name (the
      // value stands in the middle).
      if (src.rest) continue;
      const thin = clamp01((frac - 0.015) / 0.02);
      const on = lerp(p ? onA : q ? onB : 0, q ? onB : onA, e) * thin;
      if (on <= 0.01) continue;
      const big = 1 + (BIG - 1) * hl, s = Math.sin(mid), c = Math.cos(mid);
      const side = Math.abs(s) < 0.35;
      const [lx, ly] = polar(x, y, R + fs * (side ? 1.5 : 0.8), mid);
      const anchor = s > 0.35 ? 'start' : s < -0.35 ? 'end' : 'middle';
      const shift = side ? (c > 0 ? -1 : 1) * fs * 0.4 * big : 0;
      const name = (e < 0.5 ? p || q : q || p).name;
      const pa = A.mode === 'gauge' ? 0 : onA, pb = B.mode === 'gauge' ? 0 : onB;
      const share = lerp(p ? pa : q ? pb : 0, q ? pb : pa, e) * thin;
      const lift = fs * 0.55 * big * clamp01(share / on);
      texts.push({ t: 'text', key: src.key, x: lx, y: ly + shift - lift, text: name, anchor, size: big, rgb: ink.muted, alpha: on });
      if (share > 0.01) texts.push({ t: 'text', key: src.key, x: lx, y: ly + shift + fs * 0.6 * big, text: formatPercent(frac, A.locale), anchor, size: big,
        rgb: mixRgb(ink.fg, ink.accent, hl), alpha: share });
    }

    // Text in the middle: "{sum}" counts along with the total, "{max}" is
    // the maximum of a gauge (counting too between two gauges).
    const total = lerp(A.total, B.total, e), digits = Math.max(A.digits, B.digits);
    const both = A.max !== null && A.max !== undefined && B.max !== null && B.max !== undefined;
    const maxText = L => {
      const m = both && e < 1 ? Math.round(lerp(A.max, B.max, e) * 10 ** digits) / 10 ** digits : L.max ?? A.max ?? B.max ?? 0;
      return formatValue(m, digits, A.locale);
    };
    const room = clamp01((hole - 0.3) / 0.15);
    const center = (tpl, alpha, L = B) => {
      if (tpl === null || alpha <= 0.01) return;
      const t = (tpl.trim() || '{sum}').replaceAll('{max}', maxText(L));
      if (!t.includes('{sum}')) { texts.push({ t: 'text', x: cx, y: cy, text: t, anchor: 'middle', size: 1, rgb: ink.fg, alpha }); return; }
      const rest = t.replace('{sum}', '').trim();
      const size = Math.min(1.8, (hole * R * 1.1) / (fs * 2.2));
      const n = formatValue(e < 1 ? Math.round(total * 10 ** digits) / 10 ** digits : B.total, digits, A.locale);
      texts.push({ t: 'text', x: cx, y: cy - (rest ? fs * 0.45 : 0), text: n, anchor: 'middle', size, rgb: ink.fg, alpha });
      if (rest) texts.push({ t: 'text', x: cx, y: cy + fs * size * 0.55 + fs * 0.1, text: rest, anchor: 'middle', size: 1, rgb: ink.muted, alpha });
    };
    if (A.center === B.center) center(A.center, room);
    else { center(A.center, room * (1 - e), A); center(B.center, room * e, B); }
    return { fs, prims: [...shapes, ...texts] };
  };
}
