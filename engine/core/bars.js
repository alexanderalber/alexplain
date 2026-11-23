// Bar charts, DOM-free: the layout of one <bars> and the blend between two
// for the morph. Data is always wide: one row per bar, one column per series.
// Coordinates are slide pixels relative to the top left corner of the box.
//
// A layout keeps values, not rectangles: every bar is a span v0..v1 on the
// value axis plus a span c0..c1 across it. The blend interpolates those and
// the axis domain, so bars and ticks stay in step while the scale changes.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp } from './tween.js';
import { linearTicks, formatNumber, matchWhere } from './scatter.js';
import { decimals } from './table.js';
import { seriesColor, textOn, mixRgb, formatValue, clamp01 } from './chart.js';
import { snapRect, snapScale, snapBands, shrinkPlot, gridRound } from './snap.js';

const BIG = 1.2;   // text size of highlighted rows, relative

// spec: { label: column | null (null: key of the data, else row number),
//   mode: 'value' | 'stack' | 'group', series: [columns], sort: string | null,
//   where: [...], highlight: [names], values: 'auto' | null | digits,
//   err: [[lo, hi], ...] (one pair per series), range: [a, b] | null,
//   xLabel: string | null (null: default), orient: 'h' | 'v', legend: bool }
// box: { w, h }. opts: { fs, measure(text) -> px, locale, snap }.
// snap (core/snap.js): plot edges, gridlines and the bars' long edges on the
// skin's grid. Throws on unknown columns; the caller reports it.
export function layoutBars(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const { mode, series } = spec;
  const err = spec.err || [];
  if (!series.length) throw new Error('value, stack or group missing');
  for (const c of [spec.label, ...series, ...err.flat()]) {
    if (c && !table.columns.includes(c)) throw new Error(`column "${c}" missing in the data`);
  }
  const num = (row, c) => (typeof row[c] === 'number' && Number.isFinite(row[c]) ? row[c] : 0);

  // Rows: named by the label column, duplicates get a suffix.
  const nameCol = spec.label || table.key;
  const seen = new Map();
  const all = table.rows.map((row, i) => {
    const name = nameCol && row[nameCol] !== null ? String(row[nameCol]) : '#' + (i + 1);
    const n = seen.get(name) || 0;
    seen.set(name, n + 1);
    return { key: n ? `${name}#${n + 1}` : name, name, row };
  });
  const total = r => series.reduce((s, c) => s + Math.max(0, num(r.row, c)), 0);
  const metric = r => (mode === 'stack' ? total(r) : num(r.row, series[0]));
  const rows = sortBars(all.filter(r => matchWhere(r.row, spec.where || [])),
    spec.sort ?? (mode === 'value' ? 'desc' : 'none'), metric, table, locale);

  // Digits of the numbers on the bars: fixed, or as many as the values need.
  const shown = rows.flatMap(r => series.map(c => num(r.row, c)));
  const digits = spec.values === null ? null : typeof spec.values === 'number' ? spec.values : decimals(shown);

  // Value axis: always includes 0, bars grow from there.
  let lo = 0, hi = 0;
  for (const r of rows) {
    if (mode === 'stack') hi = Math.max(hi, total(r));
    else for (const c of series) { const v = num(r.row, c); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (const pair of err) for (const c of pair) if (typeof r.row[c] === 'number') { lo = Math.min(lo, r.row[c]); hi = Math.max(hi, r.row[c]); }
  }
  if (hi === lo) hi = lo + 1;
  // range= fixes the domain but cannot cut off the 0 the bars grow from.
  const r = spec.range && [Math.min(...spec.range), Math.max(...spec.range)];
  const t = r ? linearTicks(Math.min(0, r[0]), Math.max(0, r[1]), { fixed: true }) : linearTicks(lo, hi);
  const grouping = Math.max(...t.ticks.map(Math.abs)) >= 10000;
  const ticks = t.ticks.map(v => ({ v, label: formatNumber(v, { step: t.step, locale, grouping }) }));
  const title = spec.xLabel === null || spec.xLabel === undefined ? (mode === 'value' ? series[0] : null) : spec.xLabel || null;

  const marked = new Set(spec.highlight || []);
  const isHi = r => marked.has(r.key) || marked.has(r.name);
  const anyHi = rows.some(isHi);
  const ends = digits !== null && mode !== 'stack';
  const endLabel = v => formatValue(v, digits, locale);

  // Margins from the text sizes.
  const gap = fs * 0.5, h = spec.orient !== 'v';
  const legend = mode !== 'value' && spec.legend !== false
    ? series.map((col, s) => ({ col, s, text: col, outline: mode === 'group' && s > 0 })) : [];
  const sw = fs * 0.8;
  for (const it of legend) it.w = sw + gap * 0.7 + measure(it.text);
  const nameW = Math.max(0, ...rows.map(r => measure(r.name) * (isHi(r) ? BIG : 1)));
  const endW = ends ? Math.max(0, ...rows.flatMap(r => series.map(c => measure(endLabel(num(r.row, c))) * (isHi(r) ? BIG : 1)))) : 0;
  const tickW = Math.max(0, ...ticks.map(k => measure(k.label)));
  const titleH = title ? fs * 1.6 : 0;

  let plot;
  const lineH = fs * 1.5;
  const legendRows = x0 => {
    let x = x0, y = 0, lines = legend.length ? 1 : 0;
    for (const it of legend) {
      if (x > x0 && x + it.w > box.w) { x = x0; y += lineH; lines++; }
      it.x = x; it.y = y + lineH / 2;
      x += it.w + gap * 2;
    }
    return lines * lineH;
  };
  // A bar below 0 carries its number on the far side: room for it there too.
  const below = t.domain[0] < 0;
  let nameShift = 0;
  if (h) {
    const left = nameW + gap * 1.5 + (ends && below ? endW + gap : 0);
    nameShift = ends && below ? endW + gap : 0;
    const legendH = legendRows(left);
    const top = legendH ? legendH + gap : fs * 0.3;
    const right = ends ? endW + gap * 1.5 : Math.max(gap, measure(ticks.at(-1).label) / 2);
    const bottom = gap + fs * 1.1 + titleH;
    plot = { x: left, y: top, w: Math.max(10, box.w - left - right), h: Math.max(10, box.h - top - bottom) };
  } else {
    const left = tickW + gap * 1.5 + titleH;
    const legendH = legendRows(left);
    const top = (legendH ? legendH + gap : 0) + (ends ? fs * 1.4 : fs * 0.6);
    nameShift = ends && below ? fs * 1.2 : 0;
    const bottom = gap + fs * (anyHi ? BIG : 1) * 1.2 + nameShift;
    plot = { x: left, y: top, w: Math.max(10, box.w - left - gap), h: Math.max(10, box.h - top - bottom) };
  }
  // On a grid: the plot's edges on grid lines, the value axis scaled so its
  // ticks are too, the bands whole cells.
  const snap = opts.snap || null, S = snap?.step;
  if (snap) {
    plot = snapRect(plot, snap);
    const sc = snapScale(h ? plot.w : plot.h, t.domain, t.step, S, { fixed: !!r });
    if (sc) { t.domain = sc.domain; plot = shrinkPlot(plot, h ? 'x' : 'y', sc); }
    // What the bands give up is split before and after them, in whole cells.
    const sb = snapBands(h ? plot.h : plot.w, Math.max(1, rows.length), S);
    if (sb) {
      const shift = Math.floor(((h ? plot.h : plot.w) - sb.len) / 2 / S) * S;
      plot = h ? { ...plot, y: plot.y + shift, h: sb.len } : { ...plot, x: plot.x + shift, w: sb.len };
    }
  }
  const axis = h
    ? { domain: t.domain, p0: plot.x, p1: plot.x + plot.w, ticks, title, titlePos: { x: plot.x + plot.w / 2, y: box.h - fs * 0.45 } }
    : { domain: t.domain, p0: plot.y + plot.h, p1: plot.y, ticks, title, titlePos: { x: fs * 0.75, y: plot.y + plot.h / 2 } };

  // Bars, error bars and names.
  const n = Math.max(1, rows.length);
  const band = (h ? plot.h : plot.w) / n;
  const start = h ? plot.y : plot.x;
  const thick = Math.min(band * 0.7, fs * 2.4);
  // On a grid, the long edges of a bar lie on grid lines (not those of
  // grouped bars: whole cells would make them too thin or close the gap).
  const co = snap ? (h ? snap.y : snap.x) : 0;
  const edges = (a, b) => {
    if (!snap || band < 2 * S) return [a, b];
    const a1 = gridRound(a, S, co);
    return [a1, Math.max(a1 + S, gridRound(b, S, co))];
  };
  const bars = [], errs = [], names = [];
  rows.forEach((r, i) => {
    const c = start + (i + 0.5) * band, hl = isHi(r);
    const colorOf = s => (!anyHi ? s : !hl ? 'faint' : mode === 'value' ? 'accent' : s);
    const add = (col, s, v0, v1, c0, c1) => {
      // With one series a bar is its row, so value="2020" morphs into value="2025".
      const b = { id: mode === 'value' ? r.key : r.key + '\u0001' + col, row: r.key, col, s, v0, v1, value: num(r.row, col), c0, c1,
        outline: mode === 'group' && s > 0, color: colorOf(s), big: hl ? BIG : 1, dim: anyHi && !hl };
      b.textW = digits === null ? 0 : measure(endLabel(b.value));
      bars.push(b);
      const pair = err[s];
      if (pair && mode !== 'stack' && typeof r.row[pair[0]] === 'number' && typeof r.row[pair[1]] === 'number') {
        errs.push({ id: b.id, lo: r.row[pair[0]], hi: r.row[pair[1]], c: (c0 + c1) / 2, cap: (c1 - c0) * 0.3, dim: b.dim });
      }
      return b;
    };
    if (mode === 'stack') {
      let acc = 0;
      const [e0, e1] = edges(c - thick / 2, c + thick / 2);
      series.forEach((col, s) => { const v = Math.max(0, num(r.row, col)); add(col, s, acc, acc + v, e0, e1); acc += v; });
    } else if (mode === 'value') {
      add(series[0], 0, 0, num(r.row, series[0]), ...edges(c - thick / 2, c + thick / 2));
    } else {
      const k = series.length, sub = Math.min(band * 0.8 / (k + 0.15 * (k - 1)), fs * 1.6), g = sub * 0.15;
      const c0 = c - (k * sub + (k - 1) * g) / 2;
      series.forEach((col, s) => add(col, s, 0, num(r.row, col), c0 + s * (sub + g), c0 + s * (sub + g) + sub));
    }
    const at = h ? { x: plot.x - gap - nameShift, y: c, anchor: 'end' } : { x: c, y: plot.y + plot.h + nameShift + gap + fs * 0.6 * (hl ? BIG : 1), anchor: 'middle' };
    names.push({ key: r.key, i, text: r.name, ...at, size: hl ? BIG : 1, color: !anyHi ? 'fg' : hl ? 'accent' : 'muted' });
  });
  // Crowded names (many bars, years as categories): only every m-th one is
  // shown, highlighted ones always, like the edge labels of a histogram.
  const nameSpan = h ? fs * 1.15 : Math.max(0, ...names.map(r => measure(r.text) * r.size)) + gap;
  const every = Math.max(1, Math.ceil(nameSpan / band));
  const kept = every === 1 ? names : names.filter(r => r.i % every === 0 || r.size > 1);

  return { box: { ...box }, fs, mode, orient: h ? 'h' : 'v', plot, axis, bars, errs, names: kept, legend, sw, digits, ends, locale };
}

// sort: "none", "desc" / "asc" (by value, total or first series), or a column
// with an optional direction ("frage", "anzahl asc"). A column without
// direction sorts numbers descending, text ascending. Empty cells go last.
export function sortBars(rows, sort, metric, table, locale = DEFAULT_LOCALE) {
  const p = String(sort || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length || (p.length === 1 && p[0] === 'none')) return rows;
  const dir = p.at(-1).toLowerCase(), explicit = dir === 'asc' || dir === 'desc';
  const col = (explicit ? p.slice(0, -1) : p).join(' ');
  let get, desc;
  if (!col) { get = metric; desc = dir === 'desc'; }
  else if (table.columns.includes(col)) { get = r => r.row[col]; desc = explicit ? dir === 'desc' : table.types[col] === 'number'; }
  else throw new Error(`sort="${sort}": column "${col}" missing in the data`);
  const collator = new Intl.Collator(locale, { numeric: true });
  return rows.map((r, i) => [r, i]).sort(([a, i], [b, j]) => {
    const va = get(a), vb = get(b);
    if (va === null || vb === null) return (va === null) - (vb === null) || i - j;
    const d = typeof va === 'number' && typeof vb === 'number' ? va - vb : collator.compare(String(va), String(vb));
    return (desc ? -d : d) || i - j;
  }).map(([r]) => r);
}

// Colours as concrete rgb, so they can be blended. theme: { fg, bg, muted,
// faint, line, accent, series: [[r, g, b], ...] }. A colour reference is a
// series index or the name of a theme colour.
export function resolveBars(L, theme) {
  const ref = c => (typeof c === 'number' ? seriesColor(theme.series, c) : theme[c]);
  for (const b of L.bars) {
    b.rgb = ref(b.color);
    b.text = b.dim ? textOn(b.rgb, theme.muted, theme.bg) : textOn(b.rgb, theme.fg, theme.bg);
  }
  for (const r of L.names) r.rgb = ref(r.color);
  for (const it of L.legend) it.rgb = seriesColor(theme.series, it.s);
  L.ink = theme;
  return L;
}

// The bars of a horizontal <bars value=...> in frame pixels, for effect
// modules (the graveyard): { key, value, foot, end, c0, c1, rgb, hl } with foot
// at 0 on the value axis, end at the value, c0..c1 across. null for other
// kinds of bars (vertical, stacked, grouped).
export function barRects(L, o = { x: 0, y: 0 }) {
  if (L.orient !== 'h' || L.mode !== 'value') return null;
  const { domain: [d0, d1], p0, p1 } = L.axis;
  const pos = v => p0 + (v - d0) / (d1 - d0) * (p1 - p0) + o.x;
  const zero = Math.min(Math.max(0, d0), d1);
  return L.bars.map(b => ({ key: b.row, value: b.value, foot: pos(zero), end: pos(b.v1), c0: b.c0 + o.y, c1: b.c1 + o.y, rgb: b.rgb, hl: b.big > 1 }));
}

// Bars A and B can morph when they share type and direction.
export const barsMorphable = (A, B) => A.mode === B.mode && A.orient === B.orient;

const pairUp = (as, bs, key) => {
  const inB = new Map(bs.map(x => [x[key], x])), inA = new Map(as.map(x => [x[key], x]));
  const out = [];
  for (const a of as) out.push([a, inB.get(a[key]) || null]);
  for (const b of bs) if (!inA.has(b[key])) out.push([null, b]);
  return out;
};

// makeBarsBlend(A, B, oa, ob) returns e => frame (a list of drawing
// primitives, see engine/chart.js). oa / ob: where each box's top left corner
// sits in frame coordinates. With A === B and e = 1 it is the static chart.
export function makeBarsBlend(A, B, oa, ob) {
  const h = A.orient === 'h', vk = h ? 'x' : 'y', ck = h ? 'y' : 'x';
  const bars = pairUp(A.bars, B.bars, 'id'), names = pairUp(A.names, B.names, 'key');
  const errs = pairUp(A.errs, B.errs, 'id'), legend = pairUp(A.legend, B.legend, 'col');
  const inA = new Set(A.axis.ticks.map(t => t.label)), inB = new Set(B.axis.ticks.map(t => t.label));
  const fs = B.fs;
  return e => {
    const ink = B.ink || A.ink;
    const d0 = lerp(A.axis.domain[0], B.axis.domain[0], e), d1 = lerp(A.axis.domain[1], B.axis.domain[1], e);
    const p0 = lerp(A.axis.p0 + oa[vk], B.axis.p0 + ob[vk], e), p1 = lerp(A.axis.p1 + oa[vk], B.axis.p1 + ob[vk], e);
    const pos = v => p0 + (v - d0) / (d1 - d0) * (p1 - p0);
    const plot = { x: lerp(A.plot.x + oa.x, B.plot.x + ob.x, e), y: lerp(A.plot.y + oa.y, B.plot.y + ob.y, e),
      w: lerp(A.plot.w, B.plot.w, e), h: lerp(A.plot.h, B.plot.h, e) };
    const c0 = h ? plot.y : plot.x, c1 = h ? plot.y + plot.h : plot.x + plot.w;
    const line = (v, a, b) => (h ? { x1: v, x2: v, y1: a, y2: b } : { x1: a, x2: b, y1: v, y2: v });
    const rect = (va, vb, ca, cb) => {
      const [x0, x1] = [Math.min(va, vb), Math.max(va, vb)], [y0, y1] = [Math.min(ca, cb), Math.max(ca, cb)];
      return h ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: y0, y: x0, w: y1 - y0, h: x1 - x0 };
    };
    const at = (v, c) => (h ? { x: v, y: c } : { x: c, y: v });
    const under = [], shapes = [], over = [], texts = [];

    // Grid and ticks: the same label on both sides slides with the scale.
    const tickText = (t, alpha) => {
      const p = pos(t.v);
      under.push({ t: 'line', ...line(p, c0, c1), rgb: ink.faint, w: 1.5, alpha });
      texts.push({ t: 'text', ...(h ? { x: p, y: c1 + fs * 0.5 + fs * 0.55 } : { x: c0 - fs * 0.5, y: p }), text: t.label,
        anchor: h ? 'middle' : 'end', size: 1, rgb: ink.muted, alpha });
    };
    for (const t of A.axis.ticks) tickText(t, A === B || inB.has(t.label) ? 1 : 1 - e);
    if (A !== B) for (const t of B.axis.ticks) if (!inA.has(t.label)) tickText(t, e);
    const zero = pos(Math.min(Math.max(0, d0), d1));
    over.push({ t: 'line', ...line(zero, c0, c1), rgb: ink.axis ?? ink.line, w: 2, alpha: 1 });

    // Titles of the value axis.
    const tp = { x: lerp(A.axis.titlePos.x + oa.x, B.axis.titlePos.x + ob.x, e), y: lerp(A.axis.titlePos.y + oa.y, B.axis.titlePos.y + ob.y, e) };
    const title = (text, alpha) => text && texts.push({ t: 'text', ...tp, text, anchor: 'middle', size: 1, rgb: ink.muted, alpha, rot: h ? 0 : -90 });
    if (A.axis.title === B.axis.title) title(A.axis.title, 1);
    else { title(A.axis.title, 1 - e); title(B.axis.title, e); }

    // Bars. One side only: it shrinks into its base and fades.
    const gapPx = 1.5;
    for (const [a, b] of bars) {
      const s = a && b ? null : a ? 'a' : 'b', o = s === 'b' ? ob : oa;
      const src = a || b;
      const v0 = a && b ? lerp(a.v0, b.v0, e) : src.v0;
      const v1 = a && b ? lerp(a.v1, b.v1, e) : s === 'a' ? lerp(a.v1, a.v0, e) : lerp(b.v0, b.v1, e);
      const cc0 = a && b ? lerp(a.c0 + oa[ck], b.c0 + ob[ck], e) : src.c0 + o[ck];
      const cc1 = a && b ? lerp(a.c1 + oa[ck], b.c1 + ob[ck], e) : src.c1 + o[ck];
      const alpha = s === 'a' ? 1 - e : s === 'b' ? e : 1;
      let pa = pos(v0), pb = pos(v1);
      // Stacked segments keep a small seam between each other.
      if (A.mode === 'stack' && Math.abs(pb - pa) > 4 * gapPx) { const sg = Math.sign(pb - pa); pa += sg * gapPx; pb -= sg * gapPx; }
      const rgb = a && b ? mixRgb(a.rgb, b.rgb, e) : src.rgb;
      const fill = a && b ? lerp(a.outline ? 0 : 1, b.outline ? 0 : 1, e) : src.outline ? 0 : 1;
      shapes.push({ t: 'rect', id: src.id, ...rect(pa, pb, cc0, cc1), rgb, fill, stroke: 3, alpha });

      const value = a && b ? lerp(a.value, b.value, e) : src.value;
      const digits = (e < 0.5 ? (a ? A : B) : (b ? B : A)).digits;
      if (digits === null && A.digits === null && B.digits === null) continue;
      const text = formatValue(value, digits ?? A.digits ?? B.digits, A.locale);
      const big = a && b ? lerp(a.big, b.big, e) : src.big;
      const on = lerp(A.digits === null ? 0 : 1, B.digits === null ? 0 : 1, e) * alpha;
      const cm = (cc0 + cc1) / 2;
      if (A.mode === 'stack') {
        // Inside the segment, where it fits.
        const len = Math.abs(pb - pa), room = Math.abs(cc1 - cc0);
        const tw = (h ? src.textW : fs) + fs * 0.5, th = (h ? fs : src.textW) + fs * 0.2;
        const fit = clamp01((len - tw) / (fs * 0.4)) * clamp01((room - th) / (fs * 0.2));
        const trgb = a && b ? mixRgb(a.text, b.text, e) : src.text;
        if (fit > 0) texts.push({ t: 'text', ...at((pa + pb) / 2, cm), text, anchor: 'middle', size: 0.9, rgb: trgb, alpha: on * fit });
      } else {
        // Beyond the bar and its error bar, on the side the bar points to.
        const [eLo, eHi] = errEnds(errs, src.id, e);
        const sgn = v1 < 0 ? -1 : 1;
        const end = sgn < 0 ? Math.min(v1, eLo) : Math.max(v1, eHi);
        const p = pos(end) + (h ? sgn * fs * 0.4 : -sgn * fs * 0.8 * big);
        const dim = a && b ? lerp(a.dim ? 1 : 0, b.dim ? 1 : 0, e) : src.dim ? 1 : 0;
        texts.push({ t: 'text', ...at(p, cm), text, anchor: h ? (sgn < 0 ? 'end' : 'start') : 'middle', size: big,
          rgb: mixRgb(ink.fg, ink.muted, dim), alpha: on });
      }
    }

    // Error bars: thin line with caps.
    for (const [a, b] of errs) {
      const src = a || b, o = a ? oa : ob;
      const lo = a && b ? lerp(a.lo, b.lo, e) : src.lo, hi = a && b ? lerp(a.hi, b.hi, e) : src.hi;
      const c = a && b ? lerp(a.c + oa[ck], b.c + ob[ck], e) : src.c + o[ck];
      const cap = a && b ? lerp(a.cap, b.cap, e) : src.cap;
      const alpha = a && b ? 1 : a ? 1 - e : e;
      const dim = a && b ? lerp(a.dim ? 1 : 0, b.dim ? 1 : 0, e) : src.dim ? 1 : 0;
      const rgb = mixRgb(ink.fg, ink.muted, dim);
      over.push({ t: 'line', ...(h ? { x1: pos(lo), x2: pos(hi), y1: c, y2: c } : { x1: c, x2: c, y1: pos(lo), y2: pos(hi) }), rgb, w: 2.5, alpha });
      for (const v of [lo, hi]) over.push({ t: 'line', ...line(pos(v), c - cap / 2, c + cap / 2), rgb, w: 2.5, alpha });
    }

    // Names of the rows.
    for (const [a, b] of names) {
      const src = a || b, o = a ? oa : ob;
      const x = a && b ? lerp(a.x + oa.x, b.x + ob.x, e) : src.x + o.x;
      const y = a && b ? lerp(a.y + oa.y, b.y + ob.y, e) : src.y + o.y;
      texts.push({ t: 'text', x, y, text: src.text, anchor: src.anchor, size: a && b ? lerp(a.size, b.size, e) : src.size,
        rgb: a && b ? mixRgb(a.rgb, b.rgb, e) : src.rgb, alpha: a && b ? 1 : a ? 1 - e : e });
    }

    // Legend above the plot: a swatch per series, outlined for outlined bars.
    const sw = lerp(A.sw, B.sw, e);
    for (const [a, b] of legend) {
      const src = a || b, o = a ? oa : ob;
      const x = a && b ? lerp(a.x + oa.x, b.x + ob.x, e) : src.x + o.x;
      const y = a && b ? lerp(a.y + oa.y, b.y + ob.y, e) : src.y + o.y;
      const alpha = a && b ? 1 : a ? 1 - e : e;
      const rgb = a && b ? mixRgb(a.rgb, b.rgb, e) : src.rgb;
      shapes.push({ t: 'rect', x, y: y - sw / 2, w: sw, h: sw, rgb, fill: a && b ? lerp(a.outline ? 0 : 1, b.outline ? 0 : 1, e) : src.outline ? 0 : 1, stroke: 3, alpha });
      texts.push({ t: 'text', x: x + sw + fs * 0.35, y, text: src.text, anchor: 'start', size: 1, rgb: ink.muted, alpha });
    }
    return { fs, prims: [...under, ...shapes, ...over, ...texts] };
  };
}

// The far end of the error bar of a bar, for placing its number beyond it.
// Outer ends of a bar's error bar at e: [lo, hi]; none: [Infinity, -Infinity].
function errEnds(pairs, id, e) {
  for (const [a, b] of pairs) {
    if ((a || b).id !== id) continue;
    return a && b ? [lerp(a.lo, b.lo, e), lerp(a.hi, b.hi, e)] : [(a || b).lo, (a || b).hi];
  }
  return [Infinity, -Infinity];
}
