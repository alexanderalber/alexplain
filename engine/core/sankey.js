// Sankey diagrams of a confusion matrix, DOM-free: actual classes on the
// left, recognised classes on the right, one band per cell, its width the
// count. Also the morphs of the flow layouts (core/matrix.js): matrix to
// matrix, sankey to sankey, and matrix to sankey, where every cell unfolds
// into its band. The blend interpolates parameters (edge positions, spans,
// curvature), never path points.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp, easeInOutCubic as ease } from './tween.js';
import { seriesColor, mixRgb, clamp01, formatValue } from './chart.js';
import { readFlows, diagonal, formatFlow, SEP } from './matrix.js';
import { unease } from './join.js';

export const COLORS = ['class', 'correct'];
const BAND = 0.85;   // opacity of a sankey band, so crossings stay readable

const key = (a, b) => a + SEP + b;

// spec: { label, of, color: 'class' | 'correct', xLabel, yLabel, highlight:
//   [row names], values: 'auto' | null | digits }.
// box: { w, h }. opts: { fs, measure(text) -> px, locale }.
export function layoutSankey(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const F = readFlows(table, spec);
  const nr = F.names.length, nc = F.cols.length;
  if (!nr) throw new Error('no rows in the data');
  const mode = COLORS.includes(spec.color) ? spec.color : 'class';
  const diag = diagonal(F);
  const marked = new Set(spec.highlight || []);
  const anyHi = F.names.some(n => marked.has(n));
  const fmt = spec.values === null ? null : { pct: false, digits: typeof spec.values === 'number' ? spec.values : F.digits };
  const xTitle = spec.xLabel ? spec.xLabel : null;
  const yTitle = spec.yLabel === null || spec.yLabel === undefined ? (spec.label || table.key || null) : spec.yLabel || null;

  // Columns from the left: name, count, node | bands | node, count, name.
  const gap = fs * 0.5, nw = Math.max(6, fs * 0.45);
  const cw = (sums) => (fmt ? Math.max(...sums.map(s => measure(formatValue(s, fmt.digits, locale)))) + gap * 0.6 : 0);
  const cwL = cw(F.rowSum), cwR = cw(F.colSum);
  const wL = Math.max(...F.names.map(n => measure(n))) + gap * 1.2 + cwL;
  const wR = Math.max(...F.cols.map(n => measure(n))) + gap * 1.2 + cwR;
  const top = xTitle || yTitle ? fs * 1.9 : fs * 0.3, bottom = fs * 0.3;
  const H = Math.max(10, box.h - top - bottom);
  // The bands are not stretched beyond a pleasant length.
  const span = Math.max(fs * 4, Math.min(box.w - wL - wR - 2 * nw, H * 1.7));
  const xL = (box.w - (wL + wR + 2 * nw + span)) / 2 + wL, xR = xL + nw + span;
  const ng = fs * 1.05;
  const k = F.total > 0 ? Math.max(0, Math.min((H - (nr - 1) * ng) / F.total, (H - (nc - 1) * ng) / F.total)) : 0;
  const stack = sums => {
    const hs = sums.map(s => s * k), all = hs.reduce((a, b) => a + b, 0) + ng * (sums.length - 1);
    let y = top + (H - all) / 2;
    return hs.map(h => { const at = y; y += h + ng; return at; });
  };
  const yL = stack(F.rowSum), yR = stack(F.colSum);

  // A class has the series colour of its row; a recognised class takes the
  // colour of the row with its name.
  const rowOf = n => F.names.indexOf(n);
  const nodes = [], labels = [], links = [];
  F.names.forEach((n, i) => {
    const hl = anyHi && marked.has(n);
    const color = anyHi ? (hl ? 'accent' : 'muted') : mode === 'class' ? i : 'muted';
    nodes.push({ key: key('L', n), side: 'L', i, x: xL, y: yL[i], w: nw, h: F.rowSum[i] * k, color });
  });
  F.cols.forEach((n, j) => {
    const r = rowOf(n);
    const color = !anyHi && mode === 'class' && r >= 0 ? r : 'muted';
    nodes.push({ key: key('R', n), side: 'R', j, x: xR, y: yR[j], w: nw, h: F.colSum[j] * k, color });
  });
  const offL = yL.slice(), offR = yR.slice();
  for (let i = 0; i < nr; i++) {
    for (let j = 0; j < nc; j++) {
      const h = F.v[i][j] * k, hl = anyHi && marked.has(F.names[i]), d = diag(i, j);
      const color = anyHi ? (hl ? 'accent' : 'faint') : mode === 'class' ? i : d ? 'accent' : 'faint';
      links.push({ key: key(F.names[i], F.cols[j]), ri: i, ci: j, value: F.v[i][j],
        x0: xL + nw, x1: xR, a0: offL[i], a1: offL[i] + h, b0: offR[j], b1: offR[j] + h, c: 1,
        color, alpha: BAND, z: (anyHi ? hl : mode === 'correct' && d) ? 1 : 0, num: null, fmt: null, text: null });
      offL[i] += h; offR[j] += h;
    }
  }
  const nameColor = n => (!anyHi ? 'fg' : marked.has(n) ? 'accent' : 'muted');
  F.names.forEach((n, i) => {
    const y = yL[i] + F.rowSum[i] * k / 2;
    labels.push({ key: key('r', n), text: n, x: xL - gap - cwL, y, anchor: 'end', rot: 0, size: 1, w: measure(n), color: nameColor(n) });
    if (fmt) labels.push({ key: key('nL', n), text: formatValue(F.rowSum[i], fmt.digits, locale), num: F.rowSum[i], fmt,
      x: xL - gap * 0.6, y, anchor: 'end', rot: 0, size: 1, w: 0, color: 'muted' });
  });
  F.cols.forEach((n, j) => {
    const y = yR[j] + F.colSum[j] * k / 2;
    labels.push({ key: key('c', n), j, text: n, x: xR + nw + gap + cwR, y, anchor: 'start', rot: 0, size: 1, w: measure(n), color: 'fg' });
    if (fmt) labels.push({ key: key('nR', n), text: formatValue(F.colSum[j], fmt.digits, locale), num: F.colSum[j], fmt,
      x: xR + nw + gap * 0.6, y, anchor: 'start', rot: 0, size: 1, w: 0, color: 'muted' });
  });
  const titleY = top - fs * 1.05;
  if (yTitle) labels.push({ key: 'yt', text: yTitle, x: xL + nw - (wL + nw) / 2, y: titleY, anchor: 'middle', rot: 0, size: 1, w: measure(yTitle), color: 'muted' });
  if (xTitle) labels.push({ key: 'xt', text: xTitle, x: xR + (wR + nw) / 2, y: titleY, anchor: 'middle', rot: 0, size: 1, w: measure(xTitle), color: 'muted' });

  const problems = mode === 'correct' && diag.none
    ? ['color="correct" needs the same names in rows and columns (or as many rows as columns); nothing is marked as it stands']
    : [];
  return { flow: 'sankey', box: { ...box }, fs, locale, mode, links, nodes, labels, data: F, problems };
}

// Colours as concrete rgb: a number is a series index, a name a theme colour.
export function resolveSankey(L, theme) {
  const ref = c => (typeof c === 'number' ? seriesColor(theme.series, c) : theme[c]);
  for (const l of L.links) l.rgb = ref(l.color);
  for (const n of L.nodes) n.rgb = ref(n.color);
  for (const t of L.labels) t.rgb = theme[t.color];
  L.ink = theme;
  return L;
}

// Two flow layouts morph when they read the same data (chart.js checks it).
export const flowMorphable = () => true;

// --- Frames ------------------------------------------------------------------

// A band as a primitive (engine/chart.js draws it with bandPath).
const band = (l, o, rgb, alpha, g = l) => ({ t: 'band', x0: g.x0 + o.x, x1: g.x1 + o.x, a0: g.a0 + o.y, a1: g.a1 + o.y,
  b0: g.b0 + o.y, b1: g.b1 + o.y, c: g.c, rgb, alpha });

// The outline of a band as path data: straight edges at x0 and x1, the long
// sides as cubics whose handles reach c times halfway. c = 0 gives straight
// sides, a cell; c = 1 the usual S of a sankey.
export function bandPath({ x0, x1, a0, a1, b0, b1, c }) {
  const q = v => Math.round(v * 100) / 100;
  const k = c * (x1 - x0) / 2, p = (x, y) => `${q(x)},${q(y)}`;
  return `M${p(x0, a0)}C${p(x0 + k, a0)} ${p(x1 - k, b0)} ${p(x1, b0)}L${p(x1, b1)}C${p(x1 - k, b1)} ${p(x0 + k, a1)} ${p(x0, a1)}Z`;
}

const text = (t, x, y, anchor, rot, rgb, alpha, str = t.text) => ({ t: 'text', x, y, text: str, anchor, rot, size: t.size, rgb, alpha });
const cellText = (l, o, alpha, str = l.text, g = l) => ({ t: 'text', x: (g.x0 + g.x1) / 2 + o.x, y: (g.a0 + g.a1 + g.b0 + g.b1) / 4 + o.y,
  text: str, anchor: 'middle', size: l.size, rgb: l.trgb, alpha });
const zOrder = (a, b) => a.z - b.z;

function staticFrame(L, o) {
  const prims = [];
  for (const l of [...L.links].sort(zOrder)) prims.push(band(l, o, l.rgb, l.alpha));
  for (const n of L.nodes) prims.push({ t: 'rect', x: n.x + o.x, y: n.y + o.y, w: n.w, h: n.h, rgb: n.rgb, alpha: 1 });
  for (const l of L.links) if (l.text !== null) prims.push(cellText(l, o, 1));
  for (const t of L.labels) prims.push(text(t, t.x + o.x, t.y + o.y, t.anchor, t.rot, t.rgb, 1));
  return { fs: L.fs, prims };
}

// Edge geometry at s between two bands (with their offsets).
const lerpGeom = (p, q, op, oq, s) => ({ x0: lerp(p.x0 + op.x, q.x0 + oq.x, s), x1: lerp(p.x1 + op.x, q.x1 + oq.x, s),
  a0: lerp(p.a0 + op.y, q.a0 + oq.y, s), a1: lerp(p.a1 + op.y, q.a1 + oq.y, s),
  b0: lerp(p.b0 + op.y, q.b0 + oq.y, s), b1: lerp(p.b1 + op.y, q.b1 + oq.y, s), c: lerp(p.c, q.c, s) });
const ZERO = { x: 0, y: 0 };

// The left edge of a text, for texts whose anchors differ.
const leftOf = t => (t.anchor === 'end' ? t.x - t.w : t.anchor === 'middle' ? t.x - t.w / 2 : t.x);

// A label between p (in A) and q (in B) at s.
function glide(p, q, op, oq, s, alpha = 1, str, sx = s, sy = s) {
  let x0 = p.x, x1 = q.x, anchor = p.anchor;
  if (p.anchor !== q.anchor) { x0 = leftOf(p); x1 = leftOf(q); anchor = 'start'; }
  return text(p, lerp(x0 + op.x, x1 + oq.x, sx), lerp(p.y + op.y, q.y + oq.y, sy), anchor, lerp(p.rot, q.rot, s),
    mixRgb(p.rgb, q.rgb, s), alpha, str ?? (s < 0.5 ? p.text : q.text));
}

// A number between two labels or cells: counts along when both show the
// same kind of number, else the old fades out and the new one in.
function numbers(p, q, s, locale) {
  if (p.text === q.text) return [[p.text, 1]];
  if (p.fmt && q.fmt && p.fmt.pct === q.fmt.pct && Number.isFinite(p.num) && Number.isFinite(q.num)) {
    return [[formatFlow(lerp(p.num, q.num, s), s < 1 ? { ...q.fmt, digits: Math.max(p.fmt.digits, q.fmt.digits) } : q.fmt, locale), 1]];
  }
  return [[p.text, clamp01(1 - 2 * s)], [q.text, clamp01(2 * s - 1)]];
}

const byKey = list => new Map(list.map(x => [x.key, x]));
function pairUp(as, bs) {
  const inB = byKey(bs), inA = byKey(as), out = [];
  for (const a of as) out.push([a, inB.get(a.key) || null]);
  for (const b of bs) if (!inA.has(b.key)) out.push([null, b]);
  return out;
}

// makeFlowBlend(A, B, oa, ob) returns e => frame. The same kind morphs in
// one go (values, norm=, color=, highlight=); a matrix and a sankey unfold
// into each other row by row. From sankey to matrix the unfolding plays
// backwards.
export function makeFlowBlend(A, B, oa, ob) {
  if (A === B) { const fr = staticFrame(A, oa); return () => fr; }
  if (A.flow === B.flow) return direct(A, B, oa, ob);
  if (A.flow === 'sankey') { const f = unfold(B, A, ob, oa); return e => f(1 - e); }
  return unfold(A, B, oa, ob);
}

function direct(A, B, oa, ob) {
  const links = pairUp(A.links, B.links), nodes = pairUp(A.nodes, B.nodes), labels = pairUp(A.labels, B.labels);
  const locale = B.locale;
  return e => {
    if (e <= 0) return staticFrame(A, oa);
    if (e >= 1) return staticFrame(B, ob);
    const shapes = [], texts = [];
    for (const [p, q] of links) {
      if (p && q) {
        const g = lerpGeom(p, q, oa, ob, e);
        shapes.push({ z: e < 0.5 ? p.z : q.z, prim: band(p, ZERO, mixRgb(p.rgb, q.rgb, e), lerp(p.alpha, q.alpha, e), g) });
        if (p.text !== null && q.text !== null) {
          for (const [str, a] of numbers(p, q, e, locale)) if (a > 0) texts.push({ ...cellText(p, ZERO, a, str, g), rgb: mixRgb(p.trgb, q.trgb, e) });
        } else if (p.text !== null || q.text !== null) {
          const l = p.text !== null ? p : q, a = p.text !== null ? 1 - e : e;
          texts.push({ ...cellText(l, ZERO, a, l.text, g), rgb: mixRgb(p.trgb ?? q.trgb, q.trgb ?? p.trgb, e) });
        }
      } else {
        const l = p || q, o = p ? oa : ob;
        shapes.push({ z: l.z, prim: band(l, o, l.rgb, l.alpha * (p ? 1 - e : e)) });
        if (l.text !== null) texts.push(cellText(l, o, p ? 1 - e : e));
      }
    }
    shapes.sort(zOrder);
    const rects = [];
    for (const [p, q] of nodes) {
      if (p && q) rects.push({ t: 'rect', x: lerp(p.x + oa.x, q.x + ob.x, e), y: lerp(p.y + oa.y, q.y + ob.y, e), w: lerp(p.w, q.w, e), h: lerp(p.h, q.h, e), rgb: mixRgb(p.rgb, q.rgb, e), alpha: 1 });
      else { const n = p || q, o = p ? oa : ob; rects.push({ t: 'rect', x: n.x + o.x, y: n.y + o.y, w: n.w, h: n.h, rgb: n.rgb, alpha: p ? 1 - e : e }); }
    }
    for (const [p, q] of labels) {
      if (p && q) for (const [str, a] of numbers(p, q, e, locale)) texts.push(glide(p, q, oa, ob, e, a, str));
      else { const t = p || q, o = p ? oa : ob; texts.push(text(t, t.x + o.x, t.y + o.y, t.anchor, t.rot, t.rgb, p ? 1 - e : e)); }
    }
    return { fs: B.fs, prims: [...shapes.map(s => s.prim), ...rects, ...texts] };
  };
}

// --- Matrix to sankey ------------------------------------------------------

// Timing in the linear time t of the morph (0..1), see unfold.
const SETUP = 0.2;    // column names and titles move to the right, in 0..SETUP
const FIRST = 0.1;    // the first row leaves here
const FLY = 0.36;     // one cell's way into its band
const SQUEEZE = 0.3;  // share of it in which the cell thins to its band
const RIPPLE = 0.025; // within a row, column after column
const END = 0.97;     // the last cell has arrived here
const FADE = 0.12;

// The matrix M unfolds into the sankey S. Row by row (the order of the
// rows of S), each cell stretches into its band: its left edge runs to its
// share of the left node, its right edge to its share of the right node,
// and it bends into the S of a sankey. The column names go first, so the
// bands arrive at labelled nodes; the row name rides with its row. The
// numbers in the cells fade as they leave, the right nodes fill and count
// up as their bands arrive.
function unfold(M, S, om, os) {
  const nr = Math.max(1, ...S.links.map(l => l.ri + 1)), nc = Math.max(1, ...S.links.map(l => l.ci + 1));
  const step = Math.max(0, END - FIRST - FLY - RIPPLE * (nc - 1)) / Math.max(1, nr - 1);
  const rowLen = FLY + RIPPLE * (nc - 1);
  const rowStart = i => FIRST + i * step;
  const inS = byKey(S.links), inM = byKey(M.links);
  const pairs = M.links.filter(l => inS.has(l.key)).map(m => {
    const s = inS.get(m.key);
    return { m, s, t0: rowStart(s.ri) + s.ci * RIPPLE };
  });
  const loneM = M.links.filter(l => !inS.has(l.key)), loneS = S.links.filter(l => !inM.has(l.key));
  const rowName = new Map(S.nodes.filter(n => n.side === 'L').map(n => [n.key.split(SEP)[1], n.i]));
  const rowOfLabel = t => (t.key.startsWith('r' + SEP) || t.key.startsWith('nL' + SEP) ? rowName.get(t.key.split(SEP)[1]) : undefined);
  const labels = pairUp(M.labels, S.labels);
  const rightNodes = S.nodes.filter(n => n.side === 'R'), leftNodes = S.nodes.filter(n => n.side === 'L');
  const rightByName = new Map(rightNodes.map(n => [n.key.split(SEP)[1], n]));
  const locale = S.locale;

  return e => {
    const t = unease(e);
    if (t <= 0) return staticFrame(M, om);
    if (t >= 1) return staticFrame(S, os);
    const s0 = ease(clamp01(t / SETUP));
    const rowS = i => ease(clamp01((t - rowStart(i)) / rowLen));
    const done = [], waiting = [], flying = [], under = [], rects = [], texts = [];
    const arrived = new Map();   // per column of S: count arrived so far, and the most advanced arrival

    for (const p of pairs) {
      const u = clamp01((t - p.t0) / FLY), { m, s: q } = p;
      // Two moves: the cell first thins to the width of its band, in place
      // (a zero vanishes here), then its ends run to the nodes and it bends.
      // Stretching a whole cell at once reads as a smear.
      const u1 = clamp01(u / SQUEEZE), u2 = clamp01((u - SQUEEZE * 0.8) / (1 - SQUEEZE * 0.8));
      const mid = (m.a0 + m.a1) / 2, h = (q.a1 - q.a0) / 2;
      const thin = { x0: m.x0, x1: m.x1, a0: mid - h, a1: mid + h, b0: mid - h, b1: mid + h, c: 0 };
      const g = lerpGeom(lerpGeom(m, thin, ZERO, ZERO, ease(u1)), q, om, os, ease(u2));
      g.c = q.c * (1 - Math.pow(1 - u2, 2.2));
      const prim = band(m, ZERO, mixRgb(m.rgb, q.rgb, ease(clamp01(u / 0.6))), lerp(m.alpha, q.alpha, ease(u2)), g);
      (u <= 0 ? waiting : u >= 1 ? done : flying).push({ z: q.z, prim });
      if (m.text !== null) {
        const a = 1 - clamp01(u / (SQUEEZE * 0.7));
        if (a > 0) texts.push(cellText(m, ZERO, a, m.text, g));
      }
      const arr = clamp01((u - 0.55) / 0.45);
      const c = arrived.get(q.ci) || { n: 0, top: 0 };
      c.n += q.value * arr; c.top = Math.max(c.top, arr);
      arrived.set(q.ci, c);
    }
    for (const l of loneM) {
      const a = 1 - clamp01(t / SETUP);
      waiting.push({ z: 0, prim: band(l, om, l.rgb, l.alpha * a) });
      if (l.text !== null) texts.push(cellText(l, om, a));
    }
    for (const l of loneS) done.push({ z: l.z, prim: band(l, os, l.rgb, l.alpha * clamp01((t - (END - FADE)) / FADE)) });
    done.sort(zOrder); flying.sort(zOrder);

    // Left nodes appear with their row; right nodes are an empty slot at
    // first and fill from the top as the bands arrive.
    for (const n of leftNodes) {
      const a = clamp01((rowS(n.i) - 0.5) / 0.4);
      rects.push({ t: 'rect', x: n.x + os.x, y: n.y + os.y, w: n.w, h: n.h, rgb: n.rgb, alpha: a });
    }
    for (const n of rightNodes) {
      const total = S.data.colSum[n.j], got = arrived.get(n.j)?.n || 0;
      under.push({ t: 'rect', x: n.x + os.x, y: n.y + os.y, w: n.w, h: n.h, rgb: S.ink.faint, alpha: 0.45 * s0 });
      if (total > 0 && got > 0) rects.push({ t: 'rect', x: n.x + os.x, y: n.y + os.y, w: n.w, h: n.h * got / total, rgb: n.rgb, alpha: 1 });
    }

    for (const [p, q] of labels) {
      const key = (p || q).key;
      if (key.startsWith('nR' + SEP)) {
        const n = rightByName.get(key.split(SEP)[1]), c = n && arrived.get(n.j);
        const a = clamp01((c?.top || 0) * 2.5);
        if (a > 0) texts.push(text(q, q.x + os.x, q.y + os.y, q.anchor, q.rot, q.rgb, a, formatValue(Math.round(c.n * 10 ** q.fmt.digits) / 10 ** q.fmt.digits, q.fmt.digits, locale)));
        continue;
      }
      const i = rowOfLabel(p || q);
      if (key.startsWith('nL' + SEP)) {
        const a = i === undefined ? 0 : clamp01((rowS(i) - 0.75) / 0.25);
        if (a > 0) texts.push(text(q, q.x + os.x, q.y + os.y, q.anchor, q.rot, q.rgb, a));
        continue;
      }
      const s = i !== undefined ? rowS(i) : s0;
      // Column names go right above the matrix first, then down: straight
      // across they would run over the cells. The rightmost leaves first,
      // so they do not pile up in the corner.
      if (p && q && key.startsWith('c' + SEP)) {
        const j = q.j ?? 0, u = clamp01((t - (nc - 1 - j) * SETUP * 0.2) / (SETUP * 0.8));
        texts.push(glide(p, q, om, os, ease(u), 1, undefined, ease(clamp01(u * 1.6)), ease(clamp01(u * 1.6 - 0.6))));
      }
      else if (p && q) texts.push(glide(p, q, om, os, s));
      else if (p) texts.push(text(p, p.x + om.x, p.y + om.y, p.anchor, p.rot, p.rgb, 1 - s0));
      else texts.push(text(q, q.x + os.x, q.y + os.y, q.anchor, q.rot, q.rgb, clamp01((t - (END - FADE)) / FADE)));
    }
    return { fs: S.fs, prims: [...under, ...done.map(d => d.prim), ...waiting.map(d => d.prim), ...flying.map(d => d.prim), ...rects, ...texts] };
  };
}
