// Dendrograms, DOM-free: a tree from Newick text, the layout of one
// <dendrogram> and the blend between two for the morph. Coordinates are
// slide pixels relative to the top left corner of the box.
//
// Every leaf sits on the baseline (height 0); a node sits as high as its
// longest way down to a leaf. Edges are elbows (parent, corner, child) and
// carry a key: the leaf name, or for an inner edge the set of leaves below
// it. Two layouts pair their edges by key, so a morph follows the leaves
// wherever the tree moves them.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp } from './tween.js';
import { linearTicks, formatNumber } from './scatter.js';
import { seriesColor, mixRgb } from './chart.js';

// parseNewick('((A:0.2,B:0.2):0.5,C:0.7);') -> { name, length, children }.
// A missing length is 1. Names may hold spaces and umlauts; with commas,
// parentheses or colons in them, quote them: 'Sweet, sour'. Throws with the
// character position.
export function parseNewick(text) {
  const s = String(text ?? '');
  let i = 0;
  const err = msg => { throw new Error(`character ${i + 1}: ${msg}`); };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const name = () => {
    ws();
    if (s[i] === "'") {
      i++;
      let out = '';
      for (;;) {
        if (i >= s.length) err("closing ' missing");
        if (s[i] === "'") { if (s[i + 1] === "'") { out += "'"; i += 2; continue; } i++; break; }
        out += s[i++];
      }
      return out.trim();
    }
    let out = '';
    while (i < s.length && !'(),:;'.includes(s[i])) out += s[i++];
    return out.replace(/\s+/g, ' ').trim();
  };
  const length = () => {
    ws();
    if (s[i] !== ':') return 1;
    i++; ws();
    const m = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(s.slice(i));
    if (!m) err('number expected after ":"');
    const v = Number(m[0]);
    if (v < 0) err('a branch length must not be negative');
    i += m[0].length;
    return v;
  };
  const subtree = () => {
    ws();
    const node = { name: '', length: 1, children: [] };
    if (s[i] === '(') {
      i++;
      node.children.push(subtree());
      ws();
      while (s[i] === ',') { i++; node.children.push(subtree()); ws(); }
      if (s[i] !== ')') err(i >= s.length ? '")" missing' : `")" or "," expected, not "${s[i]}"`);
      i++;
    }
    node.name = name();
    if (!node.children.length && !node.name) err(i >= s.length ? 'leaf name missing' : `leaf name missing before "${s[i]}"`);
    node.length = length();
    return node;
  };
  ws();
  if (i >= s.length) throw new Error('no tree; Newick text like ((A:1,B:1):2,C:3); expected');
  const root = subtree();
  ws();
  if (s[i] === ';') i++;
  ws();
  if (i < s.length) err(`trailing text after the tree: "${s.slice(i, i + 12)}"`);
  if (!root.children.length) throw new Error('a tree needs at least two leaves');
  return root;
}

// spec: { orient: 'v' | 'up' | 'h', cut: number | null, highlight: [leaf names],
//   yLabel: string | null }. box: { w, h }. opts: { fs, measure(text) -> px, locale }.
// text: Newick text or a parsed tree. Throws on a broken tree.
export function layoutDendrogram(text, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const root = typeof text === 'string' ? parseNewick(text) : text;
  const problems = [];
  const vertical = spec.orient !== 'h', up = spec.orient === 'up';   // up: root at the bottom, names on top

  // Heights, leaf order (as written) and keys.
  const leaves = [], nodes = [], seen = new Map();
  let unevenBy = 0;
  const visit = (n, parent) => {
    const it = { name: n.name, length: n.length, parent, children: [], leaf: !n.children.length, h: 0 };
    nodes.push(it);
    if (it.leaf) {
      const k = seen.get(n.name) || 0;
      seen.set(n.name, k + 1);
      it.key = k ? `${n.name}#${k + 1}` : n.name;
      it.u = leaves.length;
      it.below = [it.key];
      leaves.push(it);
    } else {
      for (const c of n.children) it.children.push(visit(c, it));
      const tops = it.children.map(c => c.h + c.length);
      it.h = Math.max(...tops);
      unevenBy = Math.max(unevenBy, Math.max(...tops) - Math.min(...tops));
      it.u = it.children.reduce((s, c) => s + c.u, 0) / it.children.length;
      it.below = it.children.flatMap(c => c.below);
      it.key = [...it.below].sort().join('\u0001');
    }
    return it;
  };
  const top = visit(root, null);
  if (leaves.length < 2) throw new Error('a tree needs at least two leaves');
  const H = top.h;
  if (!(H > 0)) throw new Error('all branch lengths are 0; a tree needs lengths like A:0.5');
  // Rounded input (two or three decimals) is the normal case: a tenth of a
  // percent of the tree height still counts as equal.
  const uneven = unevenBy > 1e-3 * H;
  if (uneven) problems.push('the branches differ in length: the leaves still all sit at the bottom, each node at the height of its longest path');

  // Clusters below the cut, in leaf order, coloured from --ax-series.
  const cut = spec.cut !== null && spec.cut !== undefined ? spec.cut : null;
  if (cut !== null && (cut <= 0 || cut >= H)) problems.push(`cut="${cut}" is not between 0 and the height of the tree (${formatNumber(H, { locale })})`);
  const roots = cut === null ? [] : nodes.filter(n => n.h < cut && (!n.parent || n.parent.h >= cut)).sort((a, b) => a.u - b.u);
  roots.forEach((r, i) => { const mark = n => { n.cluster = i; n.children.forEach(mark); }; mark(r); });
  const clusters = roots.length;

  // Highlighted leaves and the way from each up to the root.
  const marked = new Set(spec.highlight || []);
  const anyHi = leaves.some(l => marked.has(l.key) || marked.has(l.name));
  for (const l of leaves) if (marked.has(l.key) || marked.has(l.name)) for (let n = l; n; n = n.parent) n.hl = true;

  // Axis ticks on the height scale.
  const t = linearTicks(0, H, { n: 5, fixed: true });
  const tickVals = t.ticks.filter(v => v >= -1e-9 && v <= H + 1e-9);
  const tickLabel = v => formatNumber(v, { step: t.step, locale, grouping: v >= 10000 });
  const tickW = Math.max(...tickVals.map(v => measure(tickLabel(v))));
  const labelW = Math.max(...leaves.map(l => measure(l.name)));
  const yTitle = spec.yLabel || null;
  const gap = fs * 0.5, titleH = fs * 1.6;

  let plot, rotated = false;
  if (vertical) {
    const n = leaves.length;
    const left = tickW + gap * 1.5 + (yTitle ? titleH : 0);
    // Leaf names below the baseline: upright when they fit between the
    // leaves, else turned by 90 degrees.
    const spacing0 = (box.w - left - gap) / n;
    rotated = labelW > spacing0 * 0.95;
    const right = rotated ? gap : Math.max(gap, labelW / 2 - spacing0 / 2 + gap * 0.5);
    const names = gap * 0.6 + (rotated ? labelW : fs * 1.1) + fs * 0.4;
    const top = up ? names : fs * 0.6;
    plot = { x: left, y: top, w: Math.max(10, box.w - left - right), h: Math.max(10, box.h - top - (up ? fs * 0.6 : names)) };
  } else {
    const left = Math.max(gap * 0.5, tickW / 2 + gap * 0.3);
    const right = gap * 0.6 + labelW + gap * 0.5;
    const bottom = gap + fs * 1.1 + (yTitle ? titleH : 0);
    plot = { x: left, y: fs * 0.6, w: Math.max(10, box.w - left - right), h: Math.max(10, box.h - fs * 0.6 - bottom) };
  }
  const n = leaves.length;
  const spacing = (vertical ? plot.w : plot.h) / n;
  // Position of a node: leaf index u along the baseline, height h up (v) or to the left (h).
  const pos = (u, h) => (vertical
    ? [plot.x + (u + 0.5) * spacing, up ? plot.y + plot.h * h / H : plot.y + plot.h - plot.h * h / H]
    : [plot.x + plot.w - plot.w * h / H, plot.y + (u + 0.5) * spacing]);
  for (const nd of nodes) [nd.x, nd.y] = pos(nd.u, nd.h);

  const color = nd => (nd.hl ? 'accent' : nd.cluster !== undefined ? nd.cluster : 'line');
  const edges = nodes.filter(nd => nd.parent).map(nd => {
    const p = nd.parent, corner = vertical ? [nd.x, p.y] : [p.x, nd.y];
    return { key: nd.key, leaf: nd.leaf, pts: [[p.x, p.y], corner, [nd.x, nd.y]], color: color(nd), w: nd.hl ? 4.5 : 3, z: nd.hl ? 1 : 0 };
  });
  const labels = leaves.map(l => {
    const hl = marked.has(l.key) || marked.has(l.name);
    const base = { key: l.key, text: l.name, color: hl ? 'accent' : anyHi ? 'muted' : 'fg' };
    if (up) return { ...base, x: l.x, y: plot.y - gap * 0.6 - (rotated ? 0 : fs * 0.5), anchor: rotated ? 'start' : 'middle', rot: rotated ? -90 : 0 };
    if (vertical) return { ...base, x: l.x, y: plot.y + plot.h + gap * 0.6 + (rotated ? 0 : fs * 0.5), anchor: rotated ? 'end' : 'middle', rot: rotated ? -90 : 0 };
    return { ...base, x: plot.x + plot.w + gap * 0.6, y: l.y, anchor: 'start', rot: 0 };
  });
  const ticks = tickVals.map(v => {
    const [x, y] = pos(0, v);
    return vertical
      ? { v, label: tickLabel(v), x1: plot.x, y1: y, x2: plot.x + plot.w, y2: y, tx: plot.x - fs * 0.5, ty: y, anchor: 'end' }
      : { v, label: tickLabel(v), x1: x, y1: plot.y, x2: x, y2: plot.y + plot.h, tx: x, ty: plot.y + plot.h + fs * 0.5 + fs * 0.55, anchor: 'middle' };
  });
  const axis = vertical
    ? { x1: plot.x, y1: plot.y, x2: plot.x, y2: plot.y + plot.h }
    : { x1: plot.x, y1: plot.y + plot.h, x2: plot.x + plot.w, y2: plot.y + plot.h };
  let cutLine = null;
  if (cut !== null) {
    const [x, y] = pos(0, Math.min(H, Math.max(0, cut)));
    cutLine = vertical ? { x1: plot.x, y1: y, x2: plot.x + plot.w, y2: y } : { x1: x, y1: plot.y, x2: x, y2: plot.y + plot.h };
  }
  const title = yTitle ? (vertical
    ? { text: yTitle, x: fs * 0.75, y: plot.y + plot.h / 2, rot: -90 }
    : { text: yTitle, x: plot.x + plot.w / 2, y: box.h - fs * 0.45, rot: 0 }) : null;

  return { kind: 'dendrogram', box: { ...box }, fs, locale, orient: up ? 'up' : vertical ? 'v' : 'h', plot, H, spacing, rotated,
    nodes: nodes.map(nd => ({ key: nd.key, name: nd.name, leaf: nd.leaf, x: nd.x, y: nd.y, h: nd.h, parent: nd.parent ? nd.parent.key : null,
      cluster: nd.cluster ?? null, hl: !!nd.hl })),
    edges, labels, ticks, axis, cut, cutLine, title, clusters, problems };
}

// Colours as concrete rgb. theme: { fg, bg, muted, faint, line, accent, series }.
export function resolveDendrogram(L, theme) {
  const ref = c => (typeof c === 'number' ? seriesColor(theme.series, c) : theme[c]);
  for (const e of L.edges) e.rgb = ref(e.color);
  for (const l of L.labels) l.rgb = ref(l.color);
  L.ink = theme;
  return L;
}

// Any two dendrograms morph: edges pair by the leaves below them.
export const dendrogramMorphable = () => true;

// The tree of a layout at offset o, for effect modules (engine/fx/):
// { H, plot, nodes: [{ key, name, leaf, x, y, h, parent }], edges: [{ key, leaf, pts: [[x, y] x 3] }] }.
export function dendrogramPoints(L, o = { x: 0, y: 0 }) {
  return {
    H: L.H, orient: L.orient, plot: { ...L.plot, x: L.plot.x + o.x, y: L.plot.y + o.y },
    nodes: L.nodes.map(nd => ({ ...nd, x: nd.x + o.x, y: nd.y + o.y })),
    edges: L.edges.map(e => ({ key: e.key, leaf: e.leaf, pts: e.pts.map(([x, y]) => [x + o.x, y + o.y]) })),
  };
}

const q = v => Math.round(v * 100) / 100;
export const polyline = pts => (pts.length ? 'M' + pts.map(([x, y]) => `${q(x)},${q(y)}`).join('L') : '');

const pairBy = (as, bs, key) => {
  const inB = new Map(bs.map(x => [x[key], x])), inA = new Map(as.map(x => [x[key], x]));
  const out = [];
  for (const a of as) out.push([a, inB.get(a[key]) ?? null]);
  for (const b of bs) if (!inA.has(b[key])) out.push([null, b]);
  return out;
};
const lerpPt = (a, b, e) => [lerp(a[0], b[0], e), lerp(a[1], b[1], e)];
const shift = (p, o) => [p[0] + o.x, p[1] + o.y];

// makeDendrogramBlend(A, B, oa, ob) returns e => frame (see engine/chart.js).
// With A === B and e = 1 it is the still chart. Edges on one side only fade
// while they pull back into their parent node; labels and ticks on one side
// fade in place.
export function makeDendrogramBlend(A, B, oa, ob) {
  const edges = pairBy(A.edges, B.edges, 'key'), labels = pairBy(A.labels, B.labels, 'key'), ticks = pairBy(A.ticks, B.ticks, 'label');
  const fs = B.fs;
  const seg = (a, b, e) => ({ x1: lerp(a.x1 + oa.x, b.x1 + ob.x, e), y1: lerp(a.y1 + oa.y, b.y1 + ob.y, e), x2: lerp(a.x2 + oa.x, b.x2 + ob.x, e), y2: lerp(a.y2 + oa.y, b.y2 + ob.y, e) });
  const one = (s, o) => ({ x1: s.x1 + o.x, y1: s.y1 + o.y, x2: s.x2 + o.x, y2: s.y2 + o.y });
  return e => {
    const ink = B.ink || A.ink;
    const under = [], shapes = [], texts = [];
    for (const [a, b] of ticks) {
      const g = a && b ? seg(a, b, e) : one(a || b, a ? oa : ob), src = a || b, alpha = a && b ? 1 : a ? 1 - e : e;
      under.push({ t: 'line', ...g, rgb: ink.faint, w: 1.5, alpha });
      const tx = a && b ? lerp(a.tx + oa.x, b.tx + ob.x, e) : src.tx + (a ? oa : ob).x;
      const ty = a && b ? lerp(a.ty + oa.y, b.ty + ob.y, e) : src.ty + (a ? oa : ob).y;
      texts.push({ t: 'text', x: tx, y: ty, text: src.label, anchor: e < 0.5 && a ? a.anchor : (b || a).anchor, size: 1, rgb: ink.muted, alpha });
    }
    under.push({ t: 'line', ...seg(A.axis, B.axis, e), rgb: ink.axis ?? ink.line, w: 2, alpha: 1 });
    if (A.cutLine || B.cutLine) {
      const g = A.cutLine && B.cutLine ? seg(A.cutLine, B.cutLine, e) : one(A.cutLine || B.cutLine, A.cutLine ? oa : ob);
      under.push({ t: 'line', ...g, rgb: ink.muted, w: 2.5, dash: '12 9', alpha: A.cutLine && B.cutLine ? 1 : A.cutLine ? 1 - e : e });
    }
    const list = edges.map(([a, b]) => {
      const src = a || b;
      let pts, rgb, w, alpha, z;
      if (a && b) {
        pts = a.pts.map((p, i) => lerpPt(shift(p, oa), shift(b.pts[i], ob), e));
        rgb = mixRgb(a.rgb, b.rgb, e); w = lerp(a.w, b.w, e); alpha = 1; z = lerp(a.z, b.z, e);
      } else {
        const o = a ? oa : ob, k = a ? e : 1 - e, root = shift(src.pts[0], o);
        pts = src.pts.map(p => lerpPt(shift(p, o), root, k));
        rgb = src.rgb; w = src.w; alpha = 1 - k; z = src.z;
      }
      return { z, prim: { t: 'path', id: src.key, d: polyline(pts), rgb, fill: 0, line: { rgb, w, alpha: 1, cap: true }, alpha } };
    });
    list.sort((p, r) => p.z - r.z);
    for (const p of list) shapes.push(p.prim);
    for (const [a, b] of labels) {
      const src = a || b, o = a ? oa : ob;
      const x = a && b ? lerp(a.x + oa.x, b.x + ob.x, e) : src.x + o.x;
      const y = a && b ? lerp(a.y + oa.y, b.y + ob.y, e) : src.y + o.y;
      texts.push({ t: 'text', x, y, text: src.text, anchor: a && b && e >= 0.5 ? b.anchor : src.anchor, rot: a && b ? lerp(a.rot, b.rot, e) : src.rot,
        size: 1, rgb: a && b ? mixRgb(a.rgb, b.rgb, e) : src.rgb, alpha: a && b ? 1 : a ? 1 - e : e });
    }
    const ta = A.title, tb = B.title;
    const put = (t, pos, alpha) => t && texts.push({ t: 'text', x: pos.x, y: pos.y, text: t.text, anchor: 'middle', size: 1, rgb: ink.muted, alpha, rot: t.rot });
    if (ta && tb) {
      const pos = { x: lerp(ta.x + oa.x, tb.x + ob.x, e), y: lerp(ta.y + oa.y, tb.y + ob.y, e) };
      if (ta.text === tb.text) put({ ...tb, rot: lerp(ta.rot, tb.rot, e) }, pos, 1); else { put(ta, pos, 1 - e); put(tb, pos, e); }
    } else {
      put(ta, { x: ta?.x + oa.x, y: ta?.y + oa.y }, 1 - e);
      put(tb, { x: tb?.x + ob.x, y: tb?.y + ob.y }, e);
    }
    return { fs, prims: [...under, ...shapes, ...texts] };
  };
}
