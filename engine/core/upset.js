// UpSet plots, DOM-free: one bar per combination of sets (counted
// exclusively, see core/venn.js), a dot matrix below that says which sets a
// bar stands for, and the size of every set as a bar on the left. Also the
// morphs of <venn> and <upset>: within one kind, and the Venn diagram that
// falls apart into its UpSet plot.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp, easeInOutCubic as ease } from './tween.js';
import { seriesColor, mixRgb, clamp01 } from './chart.js';
import { readSets, parseHighlight, isMarked, degree, formatCount, sameSets, comboName } from './venn.js';
import { pathData, rectShape, ellipseShape, transformShape, makeShapeBlend } from './path.js';
import { unease } from './join.js';

export const SORTS = ['desc', 'degree'];

// The combinations with at least one element, in the order of sort=: desc
// (largest first) or degree (by number of sets, then largest first).
export function combos(D, sort = 'desc') {
  const list = [];
  for (let m = 1; m < 1 << D.n; m++) if (D.counts[m] > 0) list.push(m);
  const bySize = (a, b) => D.counts[b] - D.counts[a] || degree(a) - degree(b) || a - b;
  return list.sort(sort === 'degree' ? (a, b) => degree(a) - degree(b) || bySize(a, b) : bySize);
}

// spec: { sets, value, where, highlight, values, sort }. box: { w, h }.
// opts: { fs, measure(text) -> px, locale }. Every part is an item with a
// key and a role, drawn in list order: rect, text or line.
export function layoutUpset(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const D = readSets(table, spec);
  const problems = [];
  const sort = SORTS.includes(spec.sort) ? spec.sort : 'desc';
  const { masks, unknown } = parseHighlight(spec.highlight || [], D.sets);
  if (unknown.length) problems.push(`highlight: unknown set "${unknown.join('", "')}" (sets= names ${D.sets.join(', ')})`);
  const any = masks.length > 0;
  const digits = typeof spec.values === 'number' ? spec.values : D.digits;
  const show = spec.values !== null;
  const fmt = v => formatCount(v, digits, locale);
  const list = combos(D, sort);
  const nS = D.n, nC = Math.max(1, list.length);

  // From the left: set sizes | bars of the sets | names | one column per combination.
  const gap = fs * 0.5;
  const nameW = Math.max(...D.sets.map(s => measure(s)));
  const numW = show ? Math.max(...D.size.map(v => measure(fmt(v)))) + gap * 0.5 : 0;
  const rowH = Math.max(fs * 0.9, Math.min(fs * 1.5, box.h * 0.42 / nS));
  const sbW = Math.max(fs * 3, Math.min(box.w * 0.2, fs * 8));
  const left = numW + sbW + gap + nameW + gap;
  const colW = Math.max(4, Math.min(fs * 4.2, (box.w - left) / nC));
  if (colW < fs * 0.8) problems.push(`${list.length} combinations are too many for the width; use where= or fewer sets`);
  const x0 = (box.w - (left + nC * colW)) / 2;
  const gx = x0 + left;                    // first column
  const base = box.h - nS * rowH - gap;    // bottom of the bars
  const top = show ? fs * 1.3 : fs * 0.3;
  const maxC = Math.max(1e-9, ...list.map(m => D.counts[m]));
  const maxS = Math.max(1e-9, ...D.size);
  const rowY = i => base + gap + (i + 0.5) * rowH;
  const sbX = x0 + numW + sbW;             // right end of the set bars
  const bw = colW * 0.62, dot = Math.min(rowH, colW) * 0.27;

  const items = [];
  items.push({ key: 'base', role: 'base', t: 'line', x1: gx, y1: base, x2: gx + nC * colW, y2: base, w: Math.max(1.5, fs * 0.05), color: 'faint' });
  list.forEach((m, k) => {
    const h = Math.max(1, D.counts[m] / maxC * (base - top)), cx = gx + (k + 0.5) * colW, hl = isMarked(m, masks);
    items.push({ key: 'b' + m, role: 'bar', mask: m, k, t: 'rect', x: cx - bw / 2, y: base - h, w: bw, h,
      color: !any ? 'fg' : hl ? 'accent' : 'faint', name: comboName(m, D.sets) });
    if (show) items.push({ key: 'v' + m, role: 'barNum', mask: m, k, t: 'text', x: cx, y: base - h - fs * 0.6, text: fmt(D.counts[m]),
      num: D.counts[m], digits, anchor: 'middle', size: 1, color: !any || hl ? 'fg' : 'muted' });
  });
  D.sets.forEach((s, i) => {
    const w = Math.max(1, D.size[i] / maxS * sbW), th = rowH * 0.6;
    items.push({ key: 's' + s, role: 'setBar', i, t: 'rect', x: sbX - w, y: rowY(i) - th / 2, w, h: th, color: i });
    if (show) items.push({ key: 'z' + s, role: 'setNum', i, t: 'text', x: sbX - w - gap * 0.4, y: rowY(i), text: fmt(D.size[i]),
      num: D.size[i], digits, anchor: 'end', size: 1, color: 'muted' });
    items.push({ key: 'n' + s, role: 'name', i, t: 'text', x: sbX + gap, y: rowY(i), text: s, anchor: 'start', size: 1, color: 'fg' });
  });
  // Dot matrix: empty dots first, then the lines that join the dots of a
  // column, then the full dots on top.
  const dots = [], lines = [], full = [];
  list.forEach((m, k) => {
    const cx = gx + (k + 0.5) * colW, hl = any && isMarked(m, masks);
    const rows = D.sets.map((_, i) => i).filter(i => m & (1 << i));
    D.sets.forEach((s, i) => {
      const on = (m & (1 << i)) !== 0;
      (on ? full : dots).push({ key: 'd' + m + ':' + i, role: 'dot', mask: m, i, k, t: 'rect', x: cx - dot, y: rowY(i) - dot, w: 2 * dot, h: 2 * dot, r: dot,
        color: !on ? 'faint' : hl ? 'accent' : 'fg' });
    });
    if (rows.length > 1) lines.push({ key: 'l' + m, role: 'line', mask: m, k, t: 'line', x1: cx, y1: rowY(rows[0]), x2: cx, y2: rowY(rows[rows.length - 1]),
      w: Math.max(2, dot * 0.55), color: hl ? 'accent' : 'fg', i: rows[rows.length - 1] });
  });
  items.push(...dots, ...lines, ...full);
  return { sets: 'upset', box: { ...box }, fs, locale, data: D, sort, items, marks: masks, combos: list, problems };
}

export function resolveUpset(L, theme) {
  const ref = c => (typeof c === 'number' ? seriesColor(theme.series, c) : theme[c]);
  for (const it of L.items) it.rgb = ref(it.color);
  L.ink = theme;
  return L;
}

// --- Frames ------------------------------------------------------------------

const shift = (shape, o) => transformShape(shape, [1, 0, 0, 1, o.x, o.y]);

function itemPrim(it, o, alpha = 1) {
  if (it.t === 'rect') return { t: 'rect', x: it.x + o.x, y: it.y + o.y, w: it.w, h: it.h, r: it.r, rgb: it.rgb, alpha };
  if (it.t === 'line') return { t: 'line', x1: it.x1 + o.x, y1: it.y1 + o.y, x2: it.x2 + o.x, y2: it.y2 + o.y, w: it.w, rgb: it.rgb, alpha };
  return { t: 'text', x: it.x + o.x, y: it.y + o.y, text: it.text, anchor: it.anchor, size: it.size, rgb: it.rgb, alpha };
}

// A Venn diagram, its parts given one transform (scale s about the box
// origin, then shifted by o) and per-part opacities.
function vennPrims(V, o, s = 1, { region = () => 1, circle = () => 1, label = () => 1 } = {}) {
  const m = [s, 0, 0, s, o.x, o.y], P = (x, y) => [x * s + o.x, y * s + o.y];
  const regions = [], outlines = [], texts = [];
  for (const g of V.regions) {
    const a = region(g);
    if (a <= 0) continue;
    regions.push({ t: 'path', d: pathData(transformShape(g.shape, m)), rgb: g.rgb, alpha: a });
    if (g.text !== null) {
      const [x, y] = P(g.x, g.y);
      texts.push({ t: 'text', x, y, text: g.text, anchor: 'middle', size: g.size * Math.max(s, 0.55), rgb: g.trgb, alpha: a });
    }
  }
  for (const c of V.circles) {
    const a = circle(c);
    if (a <= 0) continue;
    outlines.push({ t: 'path', d: pathData(transformShape(ellipseShape(c.cx, c.cy, c.r, c.r), m)), rgb: c.rgb, alpha: 1, fill: 0,
      line: { rgb: c.rgb, w: V.stroke, alpha: a } });
  }
  for (const t of V.labels) {
    const a = label(t);
    if (a <= 0) continue;
    const [x, y] = P(t.x, t.y);
    texts.push({ t: 'text', x, y, text: t.text, anchor: t.anchor, size: Math.max(s, 0.7), rgb: t.rgb, alpha: a });
  }
  return { regions, outlines, texts };
}

function staticFrame(L, o) {
  if (L.sets === 'venn') {
    const { regions, outlines, texts } = vennPrims(L, o);
    return { fs: L.fs, prims: [...regions, ...outlines, ...texts] };
  }
  return { fs: L.fs, prims: L.items.map(it => itemPrim(it, o)) };
}

const byKey = list => new Map(list.map(x => [x.key, x]));
function pairUp(as, bs) {
  const inB = byKey(bs), inA = byKey(as), out = [];
  for (const a of as) out.push([a, inB.get(a.key) || null]);
  for (const b of bs) if (!inA.has(b.key)) out.push([null, b]);
  return out;
}

// A number that counts from p to q, else the text of the nearer side.
const countText = (p, q, s, locale) => (Number.isFinite(p.num) && Number.isFinite(q.num) && p.text !== q.text
  ? formatCount(lerp(p.num, q.num, s), Math.max(p.digits, q.digits), locale) : s < 0.5 ? p.text : q.text);

// Two items of the same key at s.
function mixItems(p, q, op, oq, s, locale) {
  const L = (a, b) => lerp(a, b, s), rgb = mixRgb(p.rgb, q.rgb, s);
  if (p.t === 'rect') return { t: 'rect', x: L(p.x + op.x, q.x + oq.x), y: L(p.y + op.y, q.y + oq.y), w: L(p.w, q.w), h: L(p.h, q.h),
    r: p.r || q.r ? L(p.r || 0, q.r || 0) : 0, rgb, alpha: 1 };
  if (p.t === 'line') return { t: 'line', x1: L(p.x1 + op.x, q.x1 + oq.x), y1: L(p.y1 + op.y, q.y1 + oq.y),
    x2: L(p.x2 + op.x, q.x2 + oq.x), y2: L(p.y2 + op.y, q.y2 + oq.y), w: L(p.w, q.w), rgb, alpha: 1 };
  return { t: 'text', x: L(p.x + op.x, q.x + oq.x), y: L(p.y + op.y, q.y + oq.y), text: countText(p, q, s, locale),
    anchor: q.anchor, size: L(p.size, q.size), rgb, alpha: 1 };
}

// makeSetBlend(A, B, oa, ob) returns e => frame, or null when the two
// cannot morph (other sets). Same kind: everything at once. Venn and upset:
// the diagram falls apart into its bars (spill); upset to venn plays that
// backwards.
export function makeSetBlend(A, B, oa, ob) {
  if (A === B) { const fr = staticFrame(A, oa); return () => fr; }
  if (!sameSets(A, B)) return null;
  if (A.sets === B.sets) return A.sets === 'venn' ? directVenn(A, B, oa, ob) : directUpset(A, B, oa, ob);
  if (A.sets === 'upset') { const f = spill(B, A, ob, oa); return e => f(1 - e); }
  return spill(A, B, oa, ob);
}

export const setsMorphable = (A, B) => sameSets(A, B);

// Same sets, so the same regions: colours blend, numbers count.
function directVenn(A, B, oa, ob) {
  const inB = byKey(B.regions), locale = B.locale;
  const pairs = A.regions.map(g => [g, inB.get(g.key)]).filter(([, h]) => h)
    .map(([g, h]) => ({ g, h, f: makeShapeBlend(shift(g.shape, oa), shift(h.shape, ob)) }));
  const circles = A.circles.map((c, k) => ({ c, d: B.circles[k],
    f: makeShapeBlend(shift(ellipseShape(c.cx, c.cy, c.r, c.r), oa), shift(ellipseShape(B.circles[k].cx, B.circles[k].cy, B.circles[k].r, B.circles[k].r), ob)) }));
  const labels = pairUp(A.labels, B.labels);
  return e => {
    if (e <= 0) return staticFrame(A, oa);
    if (e >= 1) return staticFrame(B, ob);
    const regions = [], outlines = [], texts = [];
    for (const { g, h, f } of pairs) {
      const rgb = mixRgb(g.rgb, h.rgb, e);
      regions.push({ t: 'path', d: pathData(f(e)), rgb, alpha: 1 });
      if (g.text !== null && h.text !== null) {
        texts.push({ t: 'text', x: lerp(g.x + oa.x, h.x + ob.x, e), y: lerp(g.y + oa.y, h.y + ob.y, e),
          text: g.text === h.text ? h.text : formatCount(lerp(g.count, h.count, e), Math.max(g.digits, h.digits), locale),
          anchor: 'middle', size: lerp(g.size, h.size, e), rgb: mixRgb(g.trgb, h.trgb, e), alpha: 1 });
      }
    }
    for (const { c, d, f } of circles) {
      const rgb = mixRgb(c.rgb, d.rgb, e);
      outlines.push({ t: 'path', d: pathData(f(e)), rgb, alpha: 1, fill: 0, line: { rgb, w: lerp(A.stroke, B.stroke, e), alpha: 1 } });
    }
    for (const [p, q] of labels) {
      if (p && q) texts.push(mixItems(p, q, oa, ob, e, locale));
      else { const t = p || q, o = p ? oa : ob; texts.push({ ...itemPrim(t, o, p ? 1 - e : e) }); }
    }
    return { fs: B.fs, prims: [...regions, ...outlines, ...texts] };
  };
}

// Bars slide to their new place (sort=), grow and shrink (where=), take
// their new colours (highlight=); combinations on one side only fade.
function directUpset(A, B, oa, ob) {
  const pairs = pairUp(A.items, B.items), locale = B.locale;
  return e => {
    if (e <= 0) return staticFrame(A, oa);
    if (e >= 1) return staticFrame(B, ob);
    const prims = [];
    for (const [p, q] of pairs) {
      if (p && q) prims.push(mixItems(p, q, oa, ob, e, locale));
      else prims.push(itemPrim(p || q, p ? oa : ob, p ? 1 - e : e));
    }
    return { fs: B.fs, prims };
  };
}

// --- Venn to upset -------------------------------------------------------------

// Timing in the linear time t of the morph (0..1), see spill.
const ASIDE = 0.2;    // the diagram moves into the empty corner, 0..ASIDE
const FLY = 0.26;     // one region's way into its bar
const LAST = 0.66;    // the last region has arrived here
const SHAPE = 0.4;    // share of a region's way in which it turns into a block, in place
const ARC = 0.12;     // the block flies on a low arc, this share of its way high
const CIRCLE = 0.58;  // the first circle leaves for its set bar
const CSTEP = 0.09;   // one circle after the other
const CFLY = 0.22;
const ROW = 0.14;     // a row of the dot matrix fades in
const FADE = 0.12;

// The Venn diagram V falls apart into the upset plot U. First the diagram
// moves into the empty corner above the set bars and shrinks to fit. Then
// region after region (in the order of the bars, left to right) flies to
// its bar and turns into it, its number riding along to the top of the bar;
// empty regions fade. Then each circle collapses into the bar of its set
// below, its name gliding along, and the row of dots of that set fades in.
function spill(V, U, ov, ou) {
  const items = U.items, locale = U.locale;
  const bars = items.filter(it => it.role === 'bar');
  const nb = Math.max(1, bars.length), step = Math.max(0, LAST - ASIDE - FLY) / Math.max(1, nb - 1);

  // The corner: left of the first column, above the set bars.
  const firstBar = Math.min(...bars.map(b => b.x), U.box.w);
  const base = items.find(it => it.role === 'base');
  const corner = { x0: 0, y0: 0, x1: Math.min(firstBar, base ? base.x1 : firstBar) - U.fs * 0.6, y1: (base ? base.y1 : U.box.h / 2) - U.fs * 0.4 };
  const vb = vennBounds(V);
  const s = Math.min(1, (corner.x1 - corner.x0) / (vb.x1 - vb.x0), (corner.y1 - corner.y0) / (vb.y1 - vb.y0));
  const cx = (corner.x0 + corner.x1) / 2 + ou.x, cy = (corner.y0 + corner.y1) / 2 + ou.y;
  const vx = (vb.x0 + vb.x1) / 2, vy = (vb.y0 + vb.y1) / 2;
  // Transform of the diagram at p (0: where it is, 1: in the corner): scale
  // k about the box origin, then shift by o, so its centre runs straight.
  const pose = p => {
    const k = lerp(1, s, p);
    return { k, o: { x: lerp(vx + ov.x, cx, p) - vx * k, y: lerp(vy + ov.y, cy, p) - vy * k } };
  };
  const end = pose(1);
  const M = [end.k, 0, 0, end.k, end.o.x, end.o.y];
  const P = (x, y) => [x * end.k + end.o.x, y * end.k + end.o.y];

  const byMask = new Map(V.regions.map(g => [g.mask, g]));
  const flights = bars.map((b, k) => {
    const g = byMask.get(b.mask);
    const num = items.find(it => it.role === 'barNum' && it.mask === b.mask);
    if (!g) return { b, num, t0: LAST - FLY };
    const from = transformShape(g.shape, M);
    const [x, y] = P(g.x, g.y);
    // The block the region first turns into, in place: as wide as the bar
    // (at most half the region), as tall as the bar (at most most of the region).
    const rb = bounds(from), w0 = Math.min(b.w, (rb.x1 - rb.x0) * 0.5), h0 = Math.min(b.h, (rb.y1 - rb.y0) * 0.6);
    const block = { x: x - w0 / 2, y: y - h0 / 2, w: w0, h: h0 };
    return { b, g, num, t0: ASIDE + k * step, block, f: makeShapeBlend(from, rectShape(block.x, block.y, w0, h0)), x, y,
      size: g.size * Math.max(end.k, 0.55) };
  });
  const flown = new Set(flights.filter(f => f.g).map(f => f.g.mask));
  const setBars = items.filter(it => it.role === 'setBar');
  const circles = V.circles.map(c => {
    const bar = setBars.find(b => b.i === c.i);
    const from = transformShape(ellipseShape(c.cx, c.cy, c.r, c.r), M);
    const t0 = CIRCLE + c.i * CSTEP;
    return { c, bar, t0, f: bar ? makeShapeBlend(from, shift(rectShape(bar.x, bar.y, bar.w, bar.h), ou)) : null };
  });
  const circleT = i => circles[i]?.t0 ?? CIRCLE;
  const labelOf = new Map(V.labels.map(t => [t.key, t]));

  return e => {
    const t = unease(e);
    if (t <= 0) return staticFrame(V, ov);
    if (t >= 1) return staticFrame(U, ou);
    const a = ease(clamp01(t / ASIDE)), at = pose(a);
    const started = f => f.g && t >= f.t0;
    // The diagram, still whole: regions that have not left, circles that
    // have not collapsed, names that have not moved.
    const still = vennPrims(V, at.o, at.k, {
      region: g => (flown.has(g.mask) ? (t < (flights.find(f => f.g === g)?.t0 ?? 1) ? 1 : 0) : 1 - clamp01((t - ASIDE * 0.5) / FADE)),
      circle: c => (t < circleT(c.i) ? 1 : 0),
      label: l => (t < circleT(V.labels.indexOf(l)) ? 1 : 0),
    });
    const landed = [], flying = [], texts = [], under = [], over = [];

    for (const f of flights) {
      if (!f.g) {   // a bar without a region: fades in at the end
        const fa = clamp01((t - (1 - FADE)) / FADE);
        landed.push(itemPrim(f.b, ou, fa));
        if (f.num) texts.push(itemPrim(f.num, ou, fa));
        continue;
      }
      if (!started(f)) continue;
      // Two moves: the region turns into a block where it is, then the
      // block flies to its bar and grows into it. In one move the region
      // wobbled through odd blobs on its way.
      const u = clamp01((t - f.t0) / FLY), u1 = ease(clamp01(u / SHAPE)), u2 = ease(clamp01((u - SHAPE) / (1 - SHAPE)));
      const rgb = mixRgb(f.g.rgb, f.b.rgb, ease(u));
      const B = f.b, K = f.block, tx = B.x + ou.x, ty = B.y + ou.y;
      const r = { x: lerp(K.x, tx, u2), y: lerp(K.y, ty, u2) - Math.sin(Math.PI * u2) * ARC * Math.abs(tx - K.x), w: lerp(K.w, B.w, u2), h: lerp(K.h, B.h, u2) };
      const prim = u < SHAPE ? { t: 'path', d: pathData(f.f(u1)), rgb, alpha: 1 } : { t: 'rect', ...r, rgb, alpha: 1 };
      (u >= 1 ? landed : flying).push(prim);
      if (f.num && f.g.text !== null) {
        // The number rises above its block, then rides on top of it.
        const n = f.num, gapY = n.y + ou.y - ty;
        const nx = u < SHAPE ? f.x : r.x + r.w / 2, ny = u < SHAPE ? lerp(f.y, K.y + gapY, u1) : r.y + gapY;
        texts.push({ t: 'text', x: nx, y: ny, text: f.g.count === n.num ? n.text : countText({ ...n, num: f.g.count, digits: f.g.digits, text: f.g.text }, n, u2, locale),
          anchor: 'middle', size: lerp(f.size, n.size, u1), rgb: mixRgb(f.g.trgb, n.rgb, u1), alpha: 1 });
      }
    }

    // Circles collapse into the bars of their sets; the names glide along.
    for (const { c, bar, t0, f } of circles) {
      if (t < t0 || !f) continue;
      const u = clamp01((t - t0) / CFLY), su = ease(u);
      over.push({ t: 'path', d: pathData(f(su)), rgb: mixRgb(c.rgb, bar.rgb, su), alpha: 1, fill: ease(clamp01((u - 0.5) / 0.4)),
        line: { rgb: c.rgb, w: lerp(V.stroke, 0, su), alpha: 1 - ease(clamp01((u - 0.5) / 0.5)) } });
      const l = labelOf.get('n' + c.name), q = items.find(it => it.role === 'name' && it.i === c.i);
      if (l && q) {
        const [x0, y0] = P(l.x, l.y);
        // Centred over its circle, left-aligned in its row: the left edge glides.
        const k0 = Math.max(end.k, 0.7);
        texts.push({ t: 'text', x: lerp(x0 - l.w / 2 * k0, q.x + ou.x, su), y: lerp(y0, q.y + ou.y, su), text: q.text,
          anchor: 'start', size: lerp(Math.max(end.k, 0.7), q.size, su), rgb: mixRgb(l.rgb, q.rgb, su), alpha: 1 });
      }
      const num = items.find(it => it.role === 'setNum' && it.i === c.i);
      if (num) texts.push(itemPrim(num, ou, clamp01((u - 0.7) / 0.3)));
    }

    // The base line comes with the first bar, the dot rows with their set,
    // the lines that join the dots at the end. Item order is drawing order
    // (empty dots, lines, full dots).
    for (const it of items) {
      if (it.role === 'base') under.push(itemPrim(it, ou, clamp01((t - ASIDE) / FADE)));
      else if (it.role === 'dot') under.push(itemPrim(it, ou, clamp01((t - circleT(it.i) - CFLY * 0.6) / ROW)));
      else if (it.role === 'line') under.push(itemPrim(it, ou, clamp01((t - (1 - FADE * 1.2)) / FADE)));
    }
    return { fs: U.fs, prims: [...still.regions, ...landed, ...under, ...still.outlines, ...over, ...flying, ...still.texts, ...texts] };
  };
}

function bounds(shape) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { pts } of shape) for (let k = 0; k < pts.length; k += 2) {
    x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]); y0 = Math.min(y0, pts[k + 1]); y1 = Math.max(y1, pts[k + 1]);
  }
  return { x0, y0, x1, y1 };
}

function vennBounds(V) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of V.circles) {
    x0 = Math.min(x0, c.cx - c.r); x1 = Math.max(x1, c.cx + c.r); y0 = Math.min(y0, c.cy - c.r); y1 = Math.max(y1, c.cy + c.r);
  }
  for (const t of V.labels) {
    const w = (t.w ?? t.text.length * V.fs * 0.56) / 2;
    x0 = Math.min(x0, t.x - w); x1 = Math.max(x1, t.x + w); y0 = Math.min(y0, t.y - V.fs * 0.6); y1 = Math.max(y1, t.y + V.fs * 0.6);
  }
  return { x0, y0, x1, y1 };
}

