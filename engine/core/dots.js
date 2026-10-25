// Scatter -> pie, DOM-free: every point flies to a place inside its slice of
// a <pie label="…"> that counts rows, then the slices fill in. Both read the
// same <data>, so a point and a counted row are the same row object.
import { lerp, easeInOutCubic as ease } from './tween.js';
import { clamp01, mixRgb, polar, TAU } from './chart.js';
import { makeBlend } from './scatter.js';
import { makePieBlend, PULL } from './pie.js';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

// Places for n dots in a disc (hole > 0: a ring) from a Vogel spiral, sorted
// by angle: then the k-th dot in slice order lands in its slice. r is a share
// of the radius (hole..1), a an angle 0..2 pi from the start of the pie.
export function pieSpots(n, hole = 0) {
  const out = [];
  for (let i = 0; i < n; i++) out.push({ r: Math.sqrt(hole * hole + (1 - hole * hole) * (i + 0.5) / n), a: (i * GOLDEN) % TAU });
  return out.sort((p, q) => p.a - q.a);
}

// A fixed pseudo-random delay per dot, so the flight is staggered the same
// way every time.
const delayOf = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return (x - Math.floor(x)) * 0.35; };

// makeDotsBlend(S, P, os, op) returns e => { scatter, pie }: e = 0 is the
// scatter S, e = 1 the pie P (colours resolved). scatter is a scatter frame
// (see core/scatter.js), pie a chart frame (see engine/chart.js).
export function makeDotsBlend(S, P, os, op) {
  const scatter = makeBlend(S, S, os, os);
  const pieF = makePieBlend(P, P, op, op)(1);

  // Rows of the pie in slice order; inside a slice from left to right as the
  // points stand in the scatter, so the dots cross little on their way.
  const first = scatter(1).points;
  const x = new Map(first.map(p => [p.row, p.x]));
  const rows = [];
  for (const it of P.items) {
    if (it.frac <= 0) continue;
    const list = it.rows.map((row, i) => [row, i]).sort(([a, i], [b, j]) => (x.get(a) ?? Infinity) - (x.get(b) ?? Infinity) || i - j);
    const mid = P.start + P.rot + (it.f0 + it.frac / 2) * P.sweep;
    const pull = it.pull ? polar(0, 0, PULL * P.R, mid) : [0, 0];
    for (const [row] of list) rows.push({ row, it, pull });
  }
  const n = rows.length, spots = pieSpots(n, P.hole);
  const rDot = Math.min(S.cols.r ?? 8, 0.42 * P.R * Math.sqrt(Math.PI * (1 - P.hole ** 2) / Math.max(1, n)));
  const inner = P.hole * P.R + rDot, outer = P.R - rDot;
  const target = new Map();
  rows.forEach(({ row, it, pull }, k) => {
    const s = spots[k], rr = inner + (outer - inner) * (P.hole < 1 ? (s.r - P.hole) / (1 - P.hole) : 0);
    const [tx, ty] = polar(P.cx + op.x + pull[0], P.cy + op.y + pull[1], rr, P.start + P.rot + s.a / TAU * P.sweep);
    target.set(row, { x: tx, y: ty, rgb: it.rgb, delay: delayOf(k) });
  });
  const css = c => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

  return e => {
    const f = scatter(1);
    const axes = 1 - clamp01(e / 0.3), gone = 1 - clamp01((e - 0.8) / 0.2);
    for (const it of f.points) {
      const t = target.get(it.row);
      it.label *= axes;
      if (!t) { it.alpha = axes; continue; }
      const ti = ease(clamp01((clamp01(e / 0.7) - t.delay) / 0.65));
      it.x = lerp(it.x, t.x, ti);
      it.y = lerp(it.y, t.y, ti);
      it.r = lerp(it.r, rDot, ti);
      it.style = css(mixRgb(it.fill, t.rgb, ti));
      it.alpha = gone;
    }
    for (const t of [...f.ticks, ...f.titles, ...f.legends]) t.alpha *= axes;
    f.axisAlpha = axes;
    f.shadow.alpha *= axes;
    const fill = clamp01((e - 0.55) / 0.35), labels = clamp01((e - 0.75) / 0.25);
    return { scatter: f, pie: { fs: pieF.fs, prims: pieF.prims.map(p => ({ ...p, alpha: p.alpha * (p.t === 'text' ? labels : fill) })) } };
  };
}
