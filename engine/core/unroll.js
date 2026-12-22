// Pie <-> bars, DOM-free: the ring of a <pie> unrolls into a straight strip.
// Every slice keeps its place along the strip while the curvature runs to 0,
// so arcs never wobble the way a morph of path points would.
//
// A pie over rows becomes a 100 % strip, then each piece becomes a simple bar.
// A strip is a centre line with an anchor (the middle of its length), the
// tangent angle th there and a curvature k (1 / radius, > 0 turns clockwise
// on screen, like the pie). Angles as in chart.js for the pie (0 = 12 o'clock),
// screen angles (atan2) for the strip.
import { lerp, easeInOutCubic as ease } from './tween.js';
import { clamp01, mixRgb, polar, nearAngle } from './chart.js';
import { makePieBlend, PULL } from './pie.js';
import { makeBarsBlend } from './bars.js';

// Point of the centre line at arc offset u from the anchor: [x, y, angle].
export function stripPoint(mx, my, th, k, u) {
  if (Math.abs(k) < 1e-9) return [mx + u * Math.cos(th), my + u * Math.sin(th), th];
  const t = th + k * u;
  return [mx + (Math.sin(t) - Math.sin(th)) / k, my - (Math.cos(t) - Math.cos(th)) / k, t];
}

const q = v => Math.round(v * 100) / 100;

// Outline of the part s0..s1 of a strip (s from its start), as path data.
// strip: { mx, my, th, k, len, w }.
export function stripPath({ mx, my, th, k, len, w }, s0, s1) {
  if (s1 - s0 < 0.05 || w < 0.05) return '';
  const n = Math.max(2, Math.ceil(Math.abs(k) * (s1 - s0) / 0.03) + 1);
  const outer = [], inner = [];
  for (let i = 0; i < n; i++) {
    const [x, y, t] = stripPoint(mx, my, th, k, lerp(s0, s1, i / (n - 1)) - len / 2);
    const nx = -Math.sin(t) * w / 2, ny = Math.cos(t) * w / 2;   // towards the centre of the curve
    outer.push(`${q(x - nx)},${q(y - ny)}`);
    inner.push(`${q(x + nx)},${q(y + ny)}`);
  }
  return `M${outer.join('L')}L${inner.reverse().join('L')}Z`;
}

// A rectangle of length len along angle th and thickness w around (cx, cy).
export function rectPath(cx, cy, len, w, th) {
  const c = Math.cos(th), s = Math.sin(th);
  return 'M' + [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const x = a * len / 2, y = b * w / 2;
    return `${q(cx + x * c - y * s)},${q(cy + x * s + y * c)}`;
  }).join('L') + 'Z';
}

// Match by row. A pie over columns has no simple bar counterpart.
export function unrollPairs(P, B) {
  if (P.mode === 'of' || B.mode !== 'value') return null;
  const pairs = [];
  for (const it of P.items) {
    const bar = it.frac > 0 ? B.bars.find(b => b.id === it.key) : null;
    if (bar) pairs.push({ it, bar });
  }
  return pairs.length ? pairs : null;
}

// makeUnrollBlend(P, B, op, ob) returns u => frame: u = 0 is the pie P,
// u = 1 the bars B (layouts with colours resolved). op / ob: where each box's
// top left corner sits in frame coordinates. null when they cannot morph.
export function makeUnrollBlend(P, B, op, ob) {
  const pairs = unrollPairs(P, B);
  if (!pairs) return null;
  const pieF = makePieBlend(P, P, op, op)(1), barF = makeBarsBlend(B, B, ob, ob)(1);
  const paired = new Set(pairs.map(p => p.it.key)), pairedBars = new Set(pairs.map(p => p.bar.id));

  // The ring: centre line halfway between hole and rim, anchored in the middle
  // of its length. A highlighted slice sits moved out; it moves back in.
  const off = P.start + P.rot, Rm = P.R * (1 + P.hole) / 2, W0 = P.R * (1 - P.hole);
  const S0 = P.sweep * Rm, ph = off + P.sweep / 2;
  const [mx0, my0] = polar(P.cx + op.x, P.cy + op.y, Rm, ph);
  const sep0 = 3 + 4 * P.hole;
  for (const p of pairs) {
    const mid = off + (p.it.f0 + p.it.frac / 2) * P.sweep;
    p.pull = p.it.pull ? polar(0, 0, PULL * P.R, mid) : [0, 0];
    p.s = [p.it.f0 * S0, (p.it.f0 + p.it.frac) * S0];
  }

  // The bars: positions on the value axis in frame coordinates.
  const h = B.orient === 'h', ax = B.axis, ov = h ? ob.x : ob.y, oc = h ? ob.y : ob.x;
  const pos = v => ov + ax.p0 + (v - ax.domain[0]) / (ax.domain[1] - ax.domain[0]) * (ax.p1 - ax.p0);
  const thBar = h ? 0 : -Math.PI / 2;
  const at = (v, c) => (h ? [v, c] : [c, v]);

  // Everything that is not a paired slice or bar fades: pie labels at once,
  // bar axes, names and the other bars at the end.
  const pieExtra = pieF.prims.filter(p => !(p.t === 'path' && paired.has(p.key)));
  const barExtra = barF.prims.filter(p => !(p.t === 'rect' && pairedBars.has(p.id)));
  const fade = (list, alpha) => list.map(p => ({ ...p, alpha: p.alpha * alpha(p) }));

  // A 100 % strip across the middle of the plot, as thick as a bar.
  const pl = B.plot, bar = pairs[0].bar;
  const end = { mx: ob.x + pl.x + pl.w / 2, my: ob.y + pl.y + pl.h / 2, len: pl.w, w: bar.c1 - bar.c0 };
  for (const p of pairs) p.e = [p.it.f0 * end.len, (p.it.f0 + p.it.frac) * end.len];
  // Turn the short way; from 6 o'clock (a full ring) the strip opens upwards.
  const th1 = nearAngle(0, ph - 1e-6);

  const ringToStrip = t => {
    const len = lerp(S0, end.len, t), w = lerp(W0, end.w, t);
    const strip = { mx: lerp(mx0, end.mx, t), my: lerp(my0, end.my, t), th: lerp(ph, th1, t), k: (1 - t) / Rm, len, w };
    return pairs.map(p => {
      const s0 = lerp(p.s[0], p.e[0], t), s1 = lerp(p.s[1], p.e[1], t);
      const d = stripPath({ ...strip, mx: strip.mx + p.pull[0] * (1 - t), my: strip.my + p.pull[1] * (1 - t) }, s0, s1);
      return { t: 'path', d, rgb: p.it.rgb, alpha: 1, sep: { rgb: B.ink.bg, w: lerp(sep0, 2, t) } };
    });
  };

  return u => {
    if (u <= 0) return pieF;
    if (u >= 1) return barF;
    const pieA = 1 - clamp01(u / 0.1), sliceA = 1 - clamp01(u / 0.3);
    const barA = clamp01((u - 0.8) / 0.2);
    let shapes;
    if (u <= 0.5) shapes = ringToStrip(ease(u * 2));
    else {
      // The pieces leave the strip one after the other, stand up (senkrecht)
      // or slide (waagrecht) and become their bars.
      const t2 = u * 2 - 1, n = pairs.length;
      shapes = pairs.map((p, i) => {
        const ti = ease(clamp01((t2 - (n > 1 ? 0.4 * i / (n - 1) : 0)) / 0.6));
        const b = p.bar, v0 = pos(b.v0), v1 = pos(b.v1);
        const [bx, by] = at((v0 + v1) / 2, oc + (b.c0 + b.c1) / 2);
        const sx = end.mx - end.len / 2 + (p.e[0] + p.e[1]) / 2;
        const d = rectPath(lerp(sx, bx, ti), lerp(end.my, by, ti), lerp(p.e[1] - p.e[0], Math.abs(v1 - v0), ti),
          lerp(end.w, b.c1 - b.c0, ti), lerp(0, thBar, ti));
        return { t: 'path', d, rgb: mixRgb(p.it.rgb, b.rgb, ti), alpha: 1, sep: { rgb: B.ink.bg, w: 2 * (1 - ti) } };
      });
    }
    const pies = fade(pieExtra, p => (p.t === 'path' ? sliceA : pieA));
    const bars = fade(barExtra, () => barA);
    const isText = p => p.t === 'text';
    return { fs: B.fs, prims: [...bars.filter(p => !isText(p)), ...pies.filter(p => !isText(p)), ...shapes,
      ...bars.filter(isText), ...pies.filter(isText)] };
  };
}
