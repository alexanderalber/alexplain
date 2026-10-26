// Sunbursts, DOM-free: <pie levels="bereich posten" value="betrag">. The data
// stays wide, one row per leaf; the level columns name its path from the
// inside out. A row whose path ends early (empty cell) is a leaf further in.
//
// Two morphs: the same levels with another focus= zoom (interpolated are only
// the visible range and the depth, the rest follows), and the same level
// columns in another order regroup (the leaves glide along the ring, the inner
// rings fold away and open up again).
import { DEFAULT_LOCALE } from './locale.js';
import { lerp, easeInOutCubic as ease } from './tween.js';
import { matchWhere } from './scatter.js';
import { decimals } from './table.js';
import { clamp01, seriesColor, mixRgb, textOn, polar, arcPath, formatValue, fillCenter, TAU } from './chart.js';
import { fitPie } from './pie.js';

const LABEL = 0.7;    // text size in the rings, relative
const SEP = '\u0001';

// spec: { levels: [columns], value: column | null (null: count rows),
//   where: [...], focus: name | "a / b" | null, hole, start, sweep: degrees,
//   labels: bool, center: string | null }. box: { w, h }.
// opts: { fs, measure(text) -> px, locale }. Throws on unknown columns and
// on a focus that is not in the data.
export function layoutSunburst(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const levels = spec.levels;
  for (const c of [...levels, spec.value]) {
    if (c && !table.columns.includes(c)) throw new Error(`column "${c}" missing in the data`);
  }
  const cell = (row, c) => (row[c] === null || row[c] === undefined || String(row[c]).trim() === '' ? null : String(row[c]));

  // The tree. Colours of the inner ring by category over all rows, so they
  // survive a where= between slides.
  const cats = [...new Set(table.rows.map(r => cell(r, levels[0])).filter(v => v !== null))];
  const root = { key: '', name: '', depth: 0, path: {}, own: 0, kids: new Map(), parent: null };
  for (const row of table.rows) {
    if (!matchWhere(row, spec.where || [])) continue;
    const v = spec.value ? (typeof row[spec.value] === 'number' && row[spec.value] > 0 ? row[spec.value] : 0) : 1;
    let n = root;
    for (let d = 0; d < levels.length; d++) {
      const name = cell(row, levels[d]);
      if (name === null) break;
      if (!n.kids.has(name)) {
        n.kids.set(name, { key: n.key ? n.key + SEP + name : name, name, depth: d + 1, path: { ...n.path, [levels[d]]: name },
          own: 0, kids: new Map(), parent: n });
      }
      n = n.kids.get(name);
    }
    n.own += v;
  }
  const nodes = [];
  const sum = n => (n.value = n.own + [...n.kids.values()].reduce((s, k) => s + sum(k), 0));
  sum(root);
  const total = root.value || 1;
  const place = (n, x0, sib, top) => {
    n.x0 = x0; n.x1 = x0 + n.value / total;
    n.sib = sib;
    n.color = top < 0 ? null : top;
    n.leaf = n.kids.size === 0;
    // The leaf key does not depend on the order of the levels: regrouping
    // pairs leaves by their cells.
    n.leafKey = Object.keys(n.path).sort().map(c => c + '=' + n.path[c]).join(SEP);
    n.tw = measure(n.name) * LABEL;
    nodes.push(n);
    let x = x0 + n.own / total;
    [...n.kids.values()].forEach((k, i) => { place(k, x, i, n.depth === 0 ? cats.indexOf(k.name) : top); x = k.x1; });
  };
  place(root, 0, 0, -1);
  const maxDepth = Math.max(1, ...nodes.map(n => n.depth));

  // focus="Essen" (first match from the inside out) or "Essen / Supermarkt".
  let focus = root;
  if (spec.focus) {
    const parts = spec.focus.split('/').map(s => s.trim()).filter(Boolean);
    focus = parts.length > 1
      ? parts.reduce((n, name) => n?.kids.get(name) ?? null, root)
      : nodes.find(n => n.depth > 0 && n.name === parts[0]) ?? null;
    if (!focus) throw new Error(`focus="${spec.focus}" missing in the data`);
    if (focus.leaf) throw new Error(`focus="${spec.focus}" has no subdivision`);
  }

  const rad = d => d * Math.PI / 180;
  const start = rad(Number.isFinite(spec.start) ? spec.start : 0);
  const sweep = rad(Math.min(360, Math.max(1, Number.isFinite(spec.sweep) ? spec.sweep : 360)));
  const m = fs * 0.3;
  const { R, cx, cy } = fitPie({ x: 0, y: 0, ...box }, m, m, start, sweep);
  const hole = Math.min(0.9, Math.max(0, Number.isFinite(spec.hole) ? spec.hole : 0.3));
  return { sun: true, levels: [...levels], box: { ...box }, mx: m, my: m, fs, locale, cx, cy, R, hole, start, sweep,
    nodes, focus, maxDepth, labels: spec.labels !== false, center: spec.center ?? null,
    digits: decimals(nodes.filter(n => n.own > 0).map(n => n.own)) };
}

// Colours: the inner ring from --ax-series, further out the same colour
// towards the background, neighbours a little apart.
export function resolveSunburst(L, theme) {
  for (const n of L.nodes) {
    if (n.color === null) { n.rgb = theme.faint; n.text = theme.fg; continue; }
    const base = seriesColor(theme.series, n.color);
    n.rgb = n.depth === 1 ? base : mixRgb(base, theme.bg, Math.min(0.7, 0.2 * (n.depth - 1) + 0.12 * (n.sib % 2)));
    n.text = textOn(n.rgb, theme.fg, theme.bg);
  }
  L.ink = theme;
  return L;
}

const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));

// Two sunbursts morph when they have the same levels (zoom), or the same
// level columns in another order, both without focus (regroup).
export function sunMorphable(A, B) {
  if (sameList(A.levels, B.levels)) return true;
  return sameSet(A.levels, B.levels) && A.focus.depth === 0 && B.focus.depth === 0;
}

// Radii of a ring at depth dp relative to the focus: dp = 0 is the disc in the
// middle (radius c), dp = 1..D the rings out to R, dp = -1 has shrunk to
// nothing. Between whole numbers it slides, so a ring can become the disc.
export function ringAt(dp, D, c, R) {
  if (dp <= 0) return [0, c * clamp01(1 + dp)];
  const w = (R - c) / Math.max(D, 1e-6);
  if (dp < 1) return [c * dp, lerp(c, c + w, dp)];
  return [c + (dp - 1) * w, c + dp * w];
}

// makeSunburstBlend(A, B, oa, ob) returns e => frame, see makePieBlend.
export function makeSunburstBlend(A, B, oa, ob) {
  const regroup = !sameList(A.levels, B.levels);
  const key = regroup ? 'leafKey' : 'key';
  const inA = new Map(A.nodes.map(n => [regroup && !n.leaf ? '\u0002' + n.key : n[key], n]));
  const inB = new Map(B.nodes.map(n => [regroup && !n.leaf ? '\u0003' + n.key : n[key], n]));
  const pairs = [...inA].map(([k, n]) => [n, inB.get(k) || null]);
  for (const [k, n] of inB) if (!inA.has(k)) pairs.push([null, n]);
  const fs = B.fs;
  return e => {
    const ink = B.ink || A.ink;
    const start = lerp(A.start, B.start, e), sweep = lerp(A.sweep, B.sweep, e);
    const box = { x: lerp(oa.x, ob.x, e), y: lerp(oa.y, ob.y, e), w: lerp(A.box.w, B.box.w, e), h: lerp(A.box.h, B.box.h, e) };
    const { R, cx, cy } = fitPie(box, lerp(A.mx, B.mx, e), lerp(A.my, B.my, e), start, sweep);
    const c = R * lerp(A.hole, B.hole, e);
    const v0 = lerp(A.focus.x0, B.focus.x0, e), v1 = lerp(A.focus.x1, B.focus.x1, e);
    const d = lerp(A.focus.depth, B.focus.depth, e);
    const DA = A.maxDepth - A.focus.depth, DB = B.maxDepth - B.focus.depth, D = lerp(DA, DB, e);
    const angle = x => start + clamp01((x - v0) / (v1 - v0)) * sweep;
    const sep = { rgb: ink.bg, w: 2.5 };
    const shapes = [], texts = [];
    const label = (n, ri, ro, a0, a1, alpha) => {
      const arc = (a1 - a0) * (ri + ro) / 2;
      const fit = clamp01((arc - n.tw - fs * 0.4) / (fs * 0.5)) * clamp01((ro - ri - fs * LABEL * 1.4) / (fs * 0.3));
      if (fit * alpha <= 0.01) return;
      const [x, y] = polar(cx, cy, (ri + ro) / 2, (a0 + a1) / 2);
      texts.push({ t: 'text', x, y, text: n.name, anchor: 'middle', size: LABEL, rgb: n.text, alpha: fit * alpha });
    };

    for (const [p, q] of pairs) {
      const src = q || p;
      if (src.depth === 0) continue;
      const x0 = lerp((p || q).x0, (q || p).x0, e), x1 = lerp((p || q).x1, (q || p).x1, e);
      const rgb = p && q ? mixRgb(p.rgb, q.rgb, e) : src.rgb;
      if (!regroup) {
        // Zoom: rings follow the depth, parents of the focus shrink away.
        const dp = src.depth - d, alpha = (p && q ? 1 : p ? 1 - e : e) * (dp < 0 ? clamp01(1 + dp) : 1);
        const a0 = angle(x0), a1 = angle(x1);
        if (alpha <= 0.002 || a1 - a0 < 1e-4) continue;
        const [ri, ro] = ringAt(dp, D, c, R);
        shapes.push({ t: 'path', d: arcPath(cx, cy, ri, ro, a0, a1), rgb, alpha, sep });
        const la = lerp(p && A.labels ? 1 : 0, q && B.labels ? 1 : 0, e);
        if (dp > 0.5) label(src, ri, ro, a0, a1, la * clamp01((dp - 0.5) * 2));
        continue;
      }
      // Regroup: leaves glide along the ring, clockwise ones outside, the
      // others inside, so they pass each other; the inner rings fold in and
      // open up again in the new order.
      const a0 = start + x0 * sweep, a1 = start + x1 * sweep;
      if (src.leaf) {
        const [ai, ao] = p ? ringAt(p.depth, DA, c, R) : ringAt(q.depth, DB, c, R);
        const [bi, bo] = q ? ringAt(q.depth, DB, c, R) : [ai, ao];
        let ri = lerp(ai, bi, e), ro = lerp(ao, bo, e);
        const delta = p && q ? (q.x0 - p.x0) * TAU : 0;
        let o = Math.sin(Math.PI * e) * (delta > 0 ? 0.2 : -0.3) * R * Math.min(1, Math.abs(delta) / 0.6);
        o = Math.max(o, c + 2 - ri);
        ri += o; ro += o;
        const alpha = p && q ? 1 : p ? 1 - e : e;
        shapes.push({ t: 'path', d: arcPath(cx, cy, ri, ro, a0, a1), rgb, alpha, sep });
        if (p && A.labels) label(p, ri, ro, a0, a1, alpha * (1 - clamp01(4 * e)));
        if (q && B.labels) label(q, ri, ro, a0, a1, alpha * clamp01(4 * e - 3));
        continue;
      }
      const L = p ? A : B, k = p ? ease(clamp01(2 * e)) : ease(clamp01(2 * e - 1));
      const [ri, ro0] = ringAt(src.depth, p ? DA : DB, c, R);
      const ro = p ? lerp(ro0, ri + 1, k) : lerp(ri + 1, ro0, k);
      const alpha = p ? 1 - clamp01((k - 0.8) / 0.2) : clamp01(k / 0.2);
      shapes.push({ t: 'path', d: arcPath(cx, cy, ri, ro, a0, a1), rgb, alpha, sep });
      if (L.labels) label(src, ri, ro, a0, a1, alpha * (p ? 1 - clamp01(4 * e) : clamp01(4 * e - 3)));
    }

    // The middle: the focus with its name and total, or at the root the
    // center= text. Another focus fades over halfway.
    const middle = (L, alpha) => {
      const n = L.focus;
      if (alpha <= 0.01) return;
      const tpl = L.center ?? (n.depth ? '{sum}' : null);
      const lines = [];
      if (n.depth) lines.push({ text: n.name, size: 0.8, rgb: n.text });
      if (tpl !== null) {
        const t = tpl.trim() || '{sum}';
        if (!t.includes('{sum}') || n.depth) lines.push({ text: fillCenter(t, n.value, L.digits, L.locale), size: 1, rgb: n.depth ? n.text : ink.fg });
        else {
          const rest = t.replace('{sum}', '').trim();
          lines.push({ text: formatValue(n.value, L.digits, L.locale), size: Math.min(1.8, (c * 1.1) / (fs * 2.2)), rgb: ink.fg });
          if (rest) lines.push({ text: rest, size: 1, rgb: ink.muted });
        }
      }
      const hgt = lines.reduce((s, l) => s + l.size * fs * 1.2, 0);
      let y = cy - hgt / 2;
      for (const l of lines) {
        texts.push({ t: 'text', x: cx, y: y + l.size * fs * 0.6, text: l.text, anchor: 'middle', size: l.size, rgb: l.rgb, alpha });
        y += l.size * fs * 1.2;
      }
    };
    if (A.focus.key === B.focus.key && A.center === B.center) middle(B, 1);
    else { middle(A, 1 - clamp01(2 * e)); middle(B, clamp01(2 * e - 1)); }
    return { fs, prims: [...shapes, ...texts] };
  };
}

// --- Zoom by click (<pie levels=… zoom>) -------------------------------------

// The node under the point (x, y) in chart pixels, as the sunburst stands
// (focus L.focus): the disc in the middle is the focus, the rings its parts.
// null: beside the chart, or on a gap (a focus with a value of its own).
export function hitSunburst(L, x, y) {
  const dx = x - L.cx, dy = y - L.cy, r = Math.hypot(dx, dy);
  const f = L.focus, c = L.R * L.hole;
  if (r <= c) return f;
  if (r > L.R) return null;
  const rel = ((Math.atan2(dx, -dy) - L.start) % TAU + TAU) % TAU;
  if (rel > L.sweep + 1e-9) return null;
  const v = f.x0 + (rel / L.sweep) * (f.x1 - f.x0);
  const D = L.maxDepth - f.depth;
  const depth = f.depth + Math.min(D, Math.max(1, Math.ceil((r - c) / ((L.R - c) / D))));
  return L.nodes.find(n => n.depth === depth && n.x0 <= v && v < n.x1) ?? null;
}

// Where a click on n goes: the disc zooms out one level, a node with parts
// zooms in, a leaf further out zooms into its parent. null: nothing to do.
export function zoomTarget(L, n) {
  if (!n) return null;
  if (n === L.focus) return n.parent;
  if (!n.leaf) return n;
  return n.parent !== L.focus ? n.parent : null;
}
