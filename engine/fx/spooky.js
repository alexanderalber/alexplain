// Geometry of the Halloween effects, DOM-free (tests/_selftest.mjs checks it):
// spider webs, a spider, a ghost, and the two morphs radar -> web and
// histogram -> ghost as frames of drawing primitives (see engine/chart.js,
// markup()). engine/fx/halloween.js puts them into the page.
//
// Angles in radians, 0 = 12 o'clock, clockwise (as in core/chart.js).
import { lerp, easeInOutCubic as ease } from '../core/tween.js';
import { polar, mixRgb, TAU } from '../core/chart.js';
import { rng } from '../core/random.js';

const q = v => Math.round(v * 100) / 100;
const P = (x, y) => `${q(x)},${q(y)}`;
const clamp01 = x => Math.min(1, Math.max(0, x));
// Progress of a phase from t0 to t1 at time t, 0..1.
export const phase = (t, t0, t1) => clamp01((t - t0) / (t1 - t0));

// The seeded random generator lives in core/random.js (shared with <scatter alive>).
export { rng };

// --- Webs ---------------------------------------------------------------------
//
// A web state: { cx, cy, angles: [spoke directions], len: [spoke lengths],
//   rings: [[radius on spoke k] per ring], sag: 0..1, open: bool (a corner
//   web does not close its rings), alpha: [per ring] (optional) }.
// Rings run from spoke to spoke as quadratic curves whose control point is
// pulled towards the hub by sag, so 0 gives the straight rings of a radar.

// A web for a box: n spokes around the full circle (or between the angles
// a0..a1 when open), k rings, everything a little irregular from the seed.
export function webState({ cx, cy, R, spokes = 8, rings = 6, seed = 1, a0 = null, a1 = null }) {
  const rand = rng(seed), n = Math.max(3, Math.round(spokes)), k = Math.max(1, Math.round(rings));
  const open = a0 !== null && a1 !== null;
  const step = open ? (a1 - a0) / (n - 1) : TAU / n;
  const angles = Array.from({ length: n }, (_, i) => {
    const base = open ? a0 + i * step : i * step;
    const edge = open && (i === 0 || i === n - 1);
    return base + (edge ? 0 : (rand() - 0.5) * step * 0.34);
  });
  const len = angles.map(() => R * (1.02 + rand() * 0.1));
  const ringR = Array.from({ length: k }, (_, j) => {
    const f = k === 1 ? 1 : 0.2 + 0.8 * Math.pow(j / (k - 1), 0.92);
    return angles.map(() => R * f * (0.95 + rand() * 0.1));
  });
  return { cx, cy, angles, len, rings: ringR, sag: 1, open };
}

// The radar as a web state: straight spokes of length R, a ring per tick
// value at the same radius on every spoke, no sag.
export function radarState(G, angles, ringRadii) {
  return { cx: G.cx, cy: G.cy, angles: [...angles], len: angles.map(() => G.R), rings: ringRadii.map(r => angles.map(() => r)), sag: 0, open: false };
}

// Web states A and B with the same number of spokes blended at e. Rings pair
// from the outside in; a ring on one side only fades (alpha).
export function blendWeb(A, B, e, eSag = e) {
  const n = A.angles.length;
  const ka = A.rings.length, kb = B.rings.length, k = Math.max(ka, kb);
  const rings = [], alpha = [];
  for (let j = 0; j < k; j++) {
    const ja = ka - k + j, jb = kb - k + j;   // aligned at the outer ring
    const ra = A.rings[ja], rb = B.rings[jb];
    if (ra && rb) { rings.push(ra.map((r, i) => lerp(r, rb[i], e))); alpha.push(1); }
    else if (ra) { rings.push(ra.map(r => r)); alpha.push(1 - e); }
    else { rings.push(rb.map(r => r)); alpha.push(e); }
  }
  // Angles take the short way round.
  const angles = A.angles.map((a, i) => { let b = B.angles[i]; while (b - a > Math.PI) b -= TAU; while (a - b > Math.PI) b += TAU; return lerp(a, b, e); });
  return { cx: lerp(A.cx, B.cx, e), cy: lerp(A.cy, B.cy, e), angles, len: A.len.map((l, i) => lerp(l, B.len[i], e)),
    rings, alpha, sag: lerp(A.sag, B.sag, eSag), open: A.open && B.open, n };
}

// Path data of ring j of a web state: one quadratic per pair of neighbouring spokes.
export function ringPath(W, j) {
  const n = W.angles.length, r = W.rings[j];
  const pt = i => polar(W.cx, W.cy, r[i], W.angles[i]);
  let d = 'M' + P(...pt(0));
  const last = W.open ? n - 1 : n;
  for (let i = 0; i < last; i++) {
    const i2 = (i + 1) % n;
    const [x1, y1] = pt(i), [x2, y2] = pt(i2);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    // The thread sags towards the hub, more for long threads.
    const s = W.sag * 0.3;
    d += `Q${P(lerp(mx, W.cx, s), lerp(my, W.cy, s))} ${P(x2, y2)}`;
  }
  return d;
}

// A web state as primitives: spokes as lines, rings as paths.
export function webPrims(W, { rgb, w = 2, alpha = 1 } = {}) {
  const out = [];
  W.angles.forEach((a, i) => {
    const [x, y] = polar(W.cx, W.cy, W.len[i], a);
    out.push({ t: 'line', x1: q(W.cx), y1: q(W.cy), x2: q(x), y2: q(y), rgb, w, alpha });
  });
  W.rings.forEach((_, j) => {
    const al = alpha * (W.alpha ? W.alpha[j] : 1);
    if (al > 0.002) out.push({ t: 'path', d: ringPath(W, j), rgb, fill: 0, line: { rgb, w, alpha: 1 }, alpha: al });
  });
  return out;
}

// --- Spider -------------------------------------------------------------------

// Path data of an ellipse (four cubics).
export function ellipsePath(cx, cy, rx, ry) {
  const k = 0.5523;
  return `M${P(cx, cy - ry)}C${P(cx + k * rx, cy - ry)} ${P(cx + rx, cy - k * ry)} ${P(cx + rx, cy)}` +
    `C${P(cx + rx, cy + k * ry)} ${P(cx + k * rx, cy + ry)} ${P(cx, cy + ry)}` +
    `C${P(cx - k * rx, cy + ry)} ${P(cx - rx, cy + k * ry)} ${P(cx - rx, cy)}` +
    `C${P(cx - rx, cy - k * ry)} ${P(cx - k * rx, cy - ry)} ${P(cx, cy - ry)}Z`;
}

// A spider hanging head up at (x, y) (centre of the body), body radius s.
// legs 0..1 grows the legs, face 0..1 the eyes. thread: y where its thread
// starts (null: none). colors: { body, thread, eye }.
export function spiderPrims(x, y, s, { legs = 1, face = 1, thread = null, colors, alpha = 1, wiggle = 0 }) {
  const out = [];
  if (thread !== null && y - s > thread) {
    out.push({ t: 'line', x1: q(x), y1: q(thread), x2: q(x), y2: q(y - s * 1.6), rgb: colors.thread, w: Math.max(1.2, s * 0.09), alpha });
  }
  if (legs > 0.01) {
    // Four legs a side: thigh out and up to the knee, shin down to the foot;
    // the front pair reaches up, the back pair down. Angles in degrees from
    // the horizontal, positive downwards.
    const LEGS = [[-70, -10], [-38, 30], [-12, 62], [14, 95]];
    const rad = d => d * Math.PI / 180;
    for (const side of [-1, 1]) {
      LEGS.forEach(([up, low], i) => {
        const jig = wiggle * Math.sin(i * 1.9 + side * 1.3) * 12;
        const l1 = s * 1.15 * legs, l2 = s * 1.45 * legs;
        const hx = x + side * s * 0.35, hy = y - s * 0.35 + i * s * 0.22;
        const kx = hx + side * l1 * Math.cos(rad(up + jig)), ky = hy + l1 * Math.sin(rad(up + jig));
        const fx = kx + side * l2 * Math.cos(rad(low + jig)), fy = ky + l2 * Math.sin(rad(low + jig));
        out.push({ t: 'path', d: `M${P(hx, hy)}L${P(kx, ky)}L${P(fx, fy)}`, rgb: colors.body, fill: 0,
          line: { rgb: colors.body, w: Math.max(1.5, s * 0.15), alpha: 1, cap: true }, alpha });
      });
    }
  }
  out.push({ t: 'path', d: ellipsePath(x, y + s * 0.15, s * 0.9, s), rgb: colors.body, alpha });
  const hr = s * 0.55 * Math.min(1, 0.4 + legs * 0.6);
  out.push({ t: 'path', d: ellipsePath(x, y - s * 1.05, hr, hr * 0.92), rgb: colors.body, alpha });
  if (face > 0.01) {
    const er = s * 0.17;
    for (const side of [-1, 1]) out.push({ t: 'path', d: ellipsePath(x + side * hr * 0.42, y - s * 1.1, er, er * face), rgb: colors.eye, alpha });
  }
  return out;
}

// --- Ghost --------------------------------------------------------------------
//
// A ghost in the box { x, y, w, h }: the head is the top of a normal
// distribution (so a histogram of normal data turns into it naturally),
// shoulders at half height, the body flares a little towards a wavy hem.
// Points are given by u (0..1 across) and v (0 at the top curve, 1 at the hem).

const SIGMA = 0.26, SHOULDER = 0.5, ROUND = 0.32, FLARE = 0.14, HEM = 0.1, WAVES = 4;
const ARM = 0.085, ARM_Y = 0.58, ARM_H = 0.07;   // little arms: size, height, thickness (shares of w and h)
const bell = u => Math.exp(-0.5 * ((u - 0.5) / SIGMA) ** 2);
const B0 = bell(0);

export function ghostShape(box, { phase = 0, sway = 0 } = {}) {
  const { x, y, w, h } = box;
  // The bell, filled out (power ROUND < 1): round on top, steep at the sides.
  const top = u => y + h * SHOULDER * (1 - Math.pow(Math.max(0, (bell(u) - B0) / (1 - B0)), ROUND));
  const hem = u => y + h - h * HEM * (1 - Math.pow(Math.abs(Math.sin(Math.PI * WAVES * u + phase)), 0.75));
  // Horizontal position: the body is narrower at the top and flares out;
  // the outermost tenth on each side bulges into a little arm; sway bends
  // the lower body sideways (a flying ghost trails).
  const at = (u, yy) => {
    const v = clamp01((yy - y) / h);
    const edge = Math.max(0, (Math.abs(u - 0.5) * 2 - 0.85) / 0.15) ** 2 * Math.sign(u - 0.5);
    const arm = edge * ARM * w * Math.exp(-(((v - ARM_Y) / ARM_H) ** 2));
    return x + w / 2 + (u - 0.5) * w * (1 - FLARE + FLARE * v) + arm - sway * w * v * v;
  };
  return { box, top, hem, at };
}

// Outline of the part u0..u1 of a ghost as point list (u0 = 0, u1 = 1: the
// whole ghost): top curve, right side down, hem back, left side up. n:
// samples along the curves, k along the sides.
export function ghostPoints(G, u0 = 0, u1 = 1, n = 64, k = 40) {
  const m = Math.max(2, Math.ceil(n * (u1 - u0) - 1e-6));
  const pts = [];
  const side = (u, down) => {
    const a = G.top(u), b = G.hem(u);
    for (let i = 1; i < k; i++) { const yy = lerp(a, b, down ? i / k : 1 - i / k); pts.push([G.at(u, yy), yy]); }
  };
  for (let i = 0; i <= m; i++) { const u = lerp(u0, u1, i / m), yy = G.top(u); pts.push([G.at(u, yy), yy]); }
  side(u1, true);
  for (let i = m; i >= 0; i--) { const u = lerp(u0, u1, i / m), yy = G.hem(u); pts.push([G.at(u, yy), yy]); }
  side(u0, false);
  return pts;
}
export const ghostPath = (G, u0 = 0, u1 = 1, n = 64) => 'M' + ghostPoints(G, u0, u1, n).map(p => P(...p)).join('L') + 'Z';

// Eyes and mouth of a ghost: [{ cx, cy, rx, ry }]. open 0..1 opens them.
export function ghostFace(G, open = 1) {
  const { x, y, w, h } = G.box;
  const ey = y + h * 0.27, my = y + h * 0.41;
  const eye = u => ({ cx: G.at(u, ey), cy: ey, rx: w * 0.065, ry: w * 0.09 * open });
  return [eye(0.4), eye(0.6), { cx: G.at(0.5, my), cy: my, rx: w * 0.04 * open, ry: w * 0.055 * open }];
}

// The box of a ghost that fits into a box of size w x h, centred.
export function ghostBox(w, h) {
  const gh = Math.min(h * 0.92, w * 1.15), gw = gh * 0.74;
  return { x: (w - gw) / 2, y: (h - gh) / 2, w: gw, h: gh };
}

// A ghost as primitives. colors: { body, line, face }.
export function ghostPrims(G, colors, { open = 1, alpha = 1, line = 3 } = {}) {
  const out = [{ t: 'path', d: ghostPath(G), rgb: colors.body, line: { rgb: colors.line, w: line, alpha: 1 }, alpha }];
  if (open > 0.01) for (const f of ghostFace(G, open)) out.push({ t: 'path', d: ellipsePath(f.cx, f.cy, f.rx, f.ry), rgb: colors.face, alpha });
  return out;
}

// --- Morph: histogram -> ghost --------------------------------------------------
//
// The middle of the distribution melts into a ghost, the rest just goes.
// "Middle" (ghostCore): the columns whose centre lies within 1.5 standard
// deviations of the weighted mean (weights: the counts), at least three
// neighbouring columns around the tallest one, all of them when there are
// three or fewer. Returns [i0, i1], both included.
export function ghostCore(rects) {
  const n = rects.length;
  if (n <= 3) return [0, n - 1];
  const c = rects.map(r => (r.x0 + r.x1) / 2), w = rects.map(r => Math.max(0, r.y1 - r.y0));
  const sum = w.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return [0, n - 1];
  const mu = c.reduce((a, x, i) => a + x * w[i], 0) / sum;
  const sd = Math.sqrt(c.reduce((a, x, i) => a + (x - mu) ** 2 * w[i], 0) / sum);
  const top = w.indexOf(Math.max(...w));
  let i0 = top, i1 = top;
  while (i0 > 0 && Math.abs(c[i0 - 1] - mu) <= 1.5 * sd) i0--;
  while (i1 < n - 1 && Math.abs(c[i1 + 1] - mu) <= 1.5 * sd) i1++;
  // Too few: grow towards the taller neighbour, on a tie towards the shorter side.
  while (i1 - i0 < 2) {
    const left = i0 > 0 && (i1 === n - 1 || w[i0 - 1] > w[i1 + 1] || (w[i0 - 1] === w[i1 + 1] && top - i0 <= i1 - top));
    if (left) i0--; else i1++;
  }
  return [i0, i1];
}

// Normal cumulative distribution (Abramowitz and Stegun 7.1.26, error < 1.5e-7).
const Phi = z => {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return 0.5 * (1 + Math.sign(z) * erf);
};

// rects: the columns of the histogram ({ x0, x1, y0 top, y1 base, rgb }),
// other: the rest of its frame (axes, labels) as primitives, G: the target
// ghost, colors: its colours. Returns t => frame with t the linear time 0..1:
//   0 to 0.25    axes and labels fade
//   0 to 0.3     the outer columns sink and fade
//   0.03 to 0.14 the gaps between the middle columns close
//   0.1 to 0.42  the middle columns melt into one smooth shape: the steps blur, the top settles on the normal curve
//                fitted to the whole histogram
//   0.38 to 0.72 the bell becomes the ghost: head, sides, wavy hem; it takes
//                the ghost's colour and outline
//   0.7 to 0.86  eyes and mouth open
//   0.84 to 1    a little hop
// From the start the middle is one path whose points are interpolated, so
// it never shows strips.
export function makeGhostBlend(rects, other, G, colors, fs) {
  const n = rects.length;
  const [i0, i1] = ghostCore(rects);
  const core = rects.slice(i0, i1 + 1), outer = rects.filter((_, i) => i < i0 || i > i1);
  const base = Math.max(...rects.map(r => r.y1));
  // The normal curve fitted to all columns, in pixels.
  const h = rects.map(r => Math.max(0, r.y1 - r.y0)), c = rects.map(r => (r.x0 + r.x1) / 2);
  const sum = h.reduce((a, b) => a + b, 0) || 1;
  const pitch = n > 1 ? rects[1].x0 - rects[0].x0 : rects[0].x1 - rects[0].x0;
  const mu = c.reduce((a, x, i) => a + x * h[i], 0) / sum;
  const sd = Math.max(pitch / 2, Math.sqrt(c.reduce((a, x, i) => a + (x - mu) ** 2 * h[i], 0) / sum));
  const amp = sum * pitch / (sd * Math.sqrt(TAU));
  const bellAt = x => amp * Math.exp(-0.5 * ((x - mu) / sd) ** 2);
  // The steps of the middle columns blurred by a Gaussian of width sg; the
  // first and last step reach on to infinity, so the sides stay up.
  const cut = core.map((r, k) => k === 0 ? -Infinity : (core[k - 1].x1 + r.x0) / 2);
  const stepsAt = (x, sg) => core.reduce((a, r, k) => {
    const lo = cut[k], hi = k + 1 < core.length ? cut[k + 1] : Infinity;
    return a + (r.y1 - r.y0) * ((hi === Infinity ? 1 : Phi((hi - x) / sg)) - (lo === -Infinity ? 0 : Phi((lo - x) / sg)));
  }, 0);
  // The top edge as points: per column its bottom left corner (in the gap),
  // M + 1 points along its top, its bottom right corner.
  const M = 10, top = [];
  core.forEach((r, k) => {
    top.push({ x: r.x0, k, gap: true });
    for (let i = 0; i <= M; i++) top.push({ x: lerp(r.x0, r.x1, i / M), k, gap: false });
    top.push({ x: r.x1, k, gap: true });
  });
  const T = top.length, K = 24;
  const xL = core[0].x0, xR = core[core.length - 1].x1;
  // The melted middle at s (0: the columns, 1: the bell) with the gaps
  // closed by g, as a point list in
  // the order of ghostPoints: top, right side, base, left side.
  const shape = (s, g) => {
    const es = ease(s), sg = s * pitch * 0.9, toBell = ease(phase(s, 0.25, 1));
    const pts = top.map((p, i) => {
      const x = lerp(p.x, lerp(xL, xR, i / (T - 1)), es);
      const hh = s <= 0 ? core[p.k].y1 - core[p.k].y0 : lerp(stepsAt(x, sg), bellAt(x), toBell);
      return [x, base - (p.gap ? g * hh : hh)];
    });
    const [ax, ay] = pts[T - 1], [bx, by] = pts[0];
    for (let i = 1; i < K; i++) pts.push([ax, lerp(ay, base, i / K)]);
    for (let i = 0; i < T; i++) pts.push([lerp(xR, xL, i / (T - 1)), base]);
    for (let i = 1; i < K; i++) pts.push([bx, lerp(base, by, i / K)]);
    return pts;
  };
  return t => {
    const prims = [];
    const fade = 1 - ease(phase(t, 0, 0.25));
    if (fade > 0.002) for (const p of other) prims.push({ ...p, alpha: p.alpha * fade });
    const so = ease(phase(t, 0, 0.3));
    if (so < 1) for (const r of outer) {
      const hh = (r.y1 - r.y0) * (1 - 0.6 * so);
      prims.push({ t: 'rect', x: r.x0, y: r.y1 - hh, w: Math.max(0, r.x1 - r.x0), h: hh, rgb: r.rgb, alpha: 1 - so });
    }
    const hop = Math.sin(Math.PI * phase(t, 0.84, 1)) * G.box.h * 0.05;
    const g = hop ? ghostShape({ ...G.box, y: G.box.y - hop }) : G;
    const pg = ease(phase(t, 0.38, 0.72));
    const rgb = mixRgb(core[0].rgb, colors.body, ease(phase(t, 0.38, 0.7)));
    if (pg < 1) {
      let pts = shape(phase(t, 0.1, 0.42), ease(phase(t, 0.03, 0.14)));
      if (pg > 0) {
        const to = ghostPoints(g, 0, 1, T - 1, K);
        pts = pts.map(([x, y], i) => [lerp(x, to[i][0], pg), lerp(y, to[i][1], pg)]);
      }
      const li = ease(phase(t, 0.48, 0.72));
      prims.push({ t: 'path', d: 'M' + pts.map(p => P(...p)).join('L') + 'Z', rgb, line: { rgb: colors.line, w: 3 * li, alpha: li }, alpha: 1 });
    } else {
      prims.push({ t: 'path', d: ghostPath(g), rgb: colors.body, line: { rgb: colors.line, w: 3, alpha: 1 }, alpha: 1 });
    }
    const o = phase(t, 0.7, 0.86);
    // Eyes open with a slight overshoot.
    const open = o <= 0 ? 0 : o >= 1 ? 1 : 1 + 0.25 * Math.sin(Math.PI * o) * (o > 0.5 ? 1 : 0) - Math.pow(1 - o, 3);
    if (open > 0.01) for (const f of ghostFace(g, Math.max(0, open))) prims.push({ t: 'path', d: ellipsePath(f.cx, f.cy, f.rx, f.ry), rgb: colors.face, alpha: 1 });
    return { fs, prims };
  };
}

// --- Morph: radar -> spider web ------------------------------------------------
//
// from: { state (radarState), polys: [{ pts: [[x, y]], rgb, fill, w, chosen }],
//   other: [primitives that only fade: names, ticks, legend], ink: { faint } },
// to: { state (webState), spider: { x, y, s } | null }, colors: { web, body,
//   eye }. Returns t => frame with t the linear time 0..1:
//   0 to 0.2     names, ticks and legend fade; other polygons sink and fade
//   0.05 to 0.45 the chosen polygon draws together into a blob at the hub
//   0.15 to 0.7  spokes swing to the web, rings move to their threads,
//   0.35 to 0.8  the rings sag between the spokes
//   0.45 to 0.65 the blob grows legs and a head: a spider
//   0.65 to 1    it drops on its thread and bounces to rest
export function makeWebBlend(from, to, colors, fs) {
  const A = from.state, Bw = to.state, sp = to.spider;
  const hub = [Bw.cx, Bw.cy];
  return t => {
    const prims = [];
    const fade = 1 - ease(phase(t, 0, 0.2));
    const pw = ease(phase(t, 0.15, 0.7)), ps = ease(phase(t, 0.35, 0.8));
    const W = blendWeb(A, Bw, pw, ps);
    prims.push(...webPrims(W, { rgb: mixRgb(from.ink.faint, colors.web, pw), w: lerp(1.5, 2, pw) }));

    const pc = ease(phase(t, 0.05, 0.45));
    for (const p of from.polys) {
      if (!p.chosen || !sp) {
        const k = ease(phase(t, 0, 0.25));
        const pts = p.pts.map(([x, y]) => [lerp(x, A.cx, k * 0.6), lerp(y, A.cy, k * 0.6)]);
        if (k < 1) prims.push({ t: 'path', d: 'M' + pts.map(pt => P(...pt)).join('L') + 'Z', rgb: p.rgb, fill: p.fill,
          line: { rgb: p.rgb, w: p.w, alpha: 1 }, alpha: 1 - k });
        continue;
      }
      if (t >= 0.45) continue;
      // Towards a small round blob at the (moving) hub.
      const cx = lerp(A.cx, Bw.cx, pc), cy = lerp(A.cy, Bw.cy, pc);
      const pts = p.pts.map(([x, y]) => {
        const [bx, by] = polar(cx, cy, sp.s, Math.atan2(x - A.cx, -(y - A.cy)));
        return [lerp(x, bx, pc), lerp(y, by, pc)];
      });
      const rgb = mixRgb(p.rgb, colors.body, pc * pc);   // keeps its colour until it is small
      prims.push({ t: 'path', d: 'M' + pts.map(pt => P(...pt)).join('L') + 'Z', rgb, fill: lerp(p.fill, 1, pc),
        line: { rgb, w: p.w, alpha: 1 }, alpha: 1 });
    }
    if (fade > 0.002) for (const p of from.other) prims.push({ ...p, alpha: p.alpha * fade });

    if (sp && t >= 0.45) {
      const legs = ease(phase(t, 0.45, 0.65));
      // Drop with a damped bounce, exact rest at t = 1.
      const d = phase(t, 0.65, 1);
      const fall = d <= 0 ? 0 : 1 - Math.cos(d * Math.PI * 2.5) * Math.exp(-4.2 * d) * (1 - d);
      const y = lerp(hub[1], sp.y, fall), x = lerp(hub[0], sp.x, fall);
      prims.push(...spiderPrims(x, y, sp.s, { legs, face: legs, thread: d > 0 ? hub[1] : null,
        colors: { body: colors.body, thread: colors.web, eye: colors.eye }, wiggle: (1 - d) * legs }));
    }
    return { fs, prims };
  };
}

// The resting spider of a web: below the hub, on its thread.
export const spiderRest = W => {
  const R = Math.max(...W.len);
  return { x: W.cx, y: W.cy + R * 0.48, s: R * 0.065 };
};

// A complete web with its spider as primitives (the static <spiderweb>).
export function spiderwebPrims(W, colors, { spider = true } = {}) {
  const out = webPrims(W, { rgb: colors.web, w: 2 });
  if (spider) {
    const sp = spiderRest(W);
    out.push(...spiderPrims(sp.x, sp.y, sp.s, { thread: W.cy, colors: { body: colors.body, thread: colors.web, eye: colors.eye } }));
  }
  return out;
}

// --- Fly-by -----------------------------------------------------------------
//
// n ghosts across a screen of width w and height h, from a seed: their
// paths as functions of the time in ms. Each: { size, t0, dur, at(ms) ->
// { x, y, rot, phase, flip, alpha } | null (not on screen) }.
export function flyby(n, w, h, seed = 1) {
  const rand = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const size = h * (0.16 + rand() * 0.1);
    const ltr = (i + Math.floor(rand() * 2)) % 2 === 0;
    const dur = 1700 + rand() * 1000, t0 = i * 320 + rand() * 300;
    const y0 = h * (0.2 + 0.6 * ((i + 0.5) / n)) + (rand() - 0.5) * h * 0.15;
    const amp = h * (0.05 + rand() * 0.06), waves = 1.2 + rand() * 0.8, ph = rand() * TAU;
    const alpha = 0.55 + rand() * 0.2;
    out.push({ size, t0, dur, ltr, at(ms) {
      const s = (ms - t0) / dur;
      if (s < 0 || s > 1) return null;
      const x0 = -size, x1 = w + size;
      const x = ltr ? lerp(x0, x1, s) : lerp(x1, x0, s);
      const y = y0 + amp * Math.sin(TAU * waves * s + ph);
      const slope = amp * TAU * waves * Math.cos(TAU * waves * s + ph) / (x1 - x0);
      // Fade in and out at the edges.
      const edge = Math.min(1, s / 0.08, (1 - s) / 0.08);
      return { x, y, rot: Math.atan(slope) * (ltr ? 1 : -1) * 0.8, phase: ms / 160, flip: !ltr, alpha: alpha * edge };
    } });
  }
  return out;
}


// --- <scatter alive>: twitching points ----------------------------------------
//
// Used by halloween.js; the plot itself comes from api.scatter(el).
//
// Every 1 to 3 s (divided by intensity) one random point jerks for about
// 300 ms, like an insect, then sits still again. The schedule is seeded, so a
// test can replay it. at(ms) gives the offsets of the points twitching at that
// moment, nextAt(ms) the start of the next twitch at or after ms.
export function makeTwitch(n, { intensity = 1, seed = 1, gap = [1000, 3000], dur = 300, amp = 2.5 } = {}) {
  const rand = rng(seed);
  const events = [];
  let t = 0;
  const more = until => {
    while (n > 0 && (!events.length || events.at(-1).t0 <= until)) {
      t += (gap[0] + rand() * (gap[1] - gap[0])) / Math.max(0.05, intensity);
      events.push({ i: Math.floor(rand() * n), t0: t, dur: dur * (0.8 + rand() * 0.5), amp: amp * (0.7 + rand() * 0.6),
        angle: rand() * 2 * Math.PI, f: 4 + Math.floor(rand() * 3) });
    }
  };
  return {
    n,
    nextAt(ms) {
      if (n === 0) return Infinity;
      more(ms);
      return events.find(ev => ev.t0 + ev.dur > ms)?.t0 ?? Infinity;
    },
    at(ms) {
      if (n === 0) return [];
      more(ms);
      const out = [];
      for (const ev of events) {
        const s = (ms - ev.t0) / ev.dur;
        if (s < 0 || s >= 1) continue;
        // A decaying wiggle along one direction with a little sideways shiver.
        const k = Math.sin(s * Math.PI * ev.f) * (1 - s) * ev.amp;
        const side = 0.35 * Math.sin(s * Math.PI * (ev.f + 3)) * (1 - s) * ev.amp;
        out.push({ i: ev.i, dx: k * Math.cos(ev.angle) - side * Math.sin(ev.angle), dy: k * Math.sin(ev.angle) + side * Math.cos(ev.angle) });
        if (out.length === 2) break;
      }
      return out;
    },
  };
}

// --- Lightning ------------------------------------------------------------------
//
// Used by halloween.js for <deck lightning-key> and <slide lightning>. Two or
// three strokes in about 750 ms, each with a sharp rise and an exponential
// fade; the first is the brightest. flashAlpha(P, ms) is the brightness 0..1 at
// ms after the start, 0 from P.end on.
export function lightningPattern(seed = 1) {
  const rand = rng(seed);
  const n = 2 + Math.floor(rand() * 2);
  const strokes = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const tau = 40 + rand() * 50;
    strokes.push({ t0: t, rise: 12 + rand() * 10, tau, peak: i === 0 ? 1 : 0.5 + rand() * 0.4 });
    t += 110 + rand() * 120;
  }
  const end = Math.min(800, Math.max(...strokes.map(s => s.t0 + s.rise + 5 * s.tau)));
  return { strokes, end };
}

export function flashAlpha(P, ms) {
  if (ms < 0 || ms >= P.end) return 0;
  let a = 0;
  for (const s of P.strokes) {
    const u = ms - s.t0;
    if (u < 0) continue;
    a = Math.max(a, u < s.rise ? s.peak * u / s.rise : s.peak * Math.exp(-(u - s.rise) / s.tau));
  }
  return a;
}

// The bolt of a lightning in a box w x h: a jagged channel from above the top
// edge down to 55 to 85 % of the height, with one or two side branches.
// Returns [[x, y], ...] lines, the main one first.
export function boltLines(w, h, seed = 1) {
  const rand = rng(seed * 7 + 1);
  const jag = (a, b, n, amp) => {
    const nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny) || 1;
    const pts = [a];
    let off = 0;
    for (let i = 1; i < n; i++) {
      off = off * 0.4 + (rand() - 0.5) * amp * l;
      const u = i / n;
      pts.push([lerp(a[0], b[0], u) + nx / l * off, lerp(a[1], b[1], u) + ny / l * off]);
    }
    pts.push(b);
    return pts;
  };
  const x0 = w * (0.2 + rand() * 0.6);
  const end = [x0 + (rand() - 0.5) * w * 0.25, h * (0.55 + rand() * 0.3)];
  const main = jag([x0, -h * 0.03], end, 26, 0.09);
  const out = [main];
  const k = 1 + Math.floor(rand() * 2);
  for (let i = 0; i < k; i++) {
    const from = main[6 + Math.floor(rand() * 12)];
    const side = rand() < 0.5 ? -1 : 1, len = h * (0.12 + rand() * 0.15);
    out.push(jag(from, [from[0] + side * len * 0.8, from[1] + len], 12, 0.12));
  }
  return out;
}

// How visible the bolt is at ms: fully on for 150 ms with each stroke (so that
// a video call at a few frames per second still catches it), then fading.
export function boltAlpha(P, ms) {
  if (ms < 0 || ms >= P.end) return 0;
  let a = 0;
  for (const s of P.strokes) {
    const u = ms - s.t0;
    if (u < 0) continue;
    a = Math.max(a, u < 150 ? 1 : Math.exp(-(u - 150) / 60));
  }
  return a;
}

// --- Graveyard: bars -> tombstones ---------------------------------------------------
//
// A stone stands on its foot (fx, fy) and leans by phi (radians, clockwise;
// 0 = upright, PI/2 = lying to the right like a horizontal bar). Its outline
// in local coordinates (foot at 0,0, up is -y): left side up, top, right side
// down. round 0 is a rectangle W x H, 1 a rounded tombstone; both have the
// same points, so the one lerps into the other.
const STONE_SIDE = 10, STONE_TOP = 24;
export function tombstonePoints(W, H, round = 1) {
  const a = Math.min(W / 2, H * 0.45) * round;   // height of the arch
  const pts = [];
  for (let i = 0; i <= STONE_SIDE; i++) pts.push([-W / 2, -(H - a) * i / STONE_SIDE]);
  for (let i = 1; i < STONE_TOP; i++) {
    const th = Math.PI * (1 - i / STONE_TOP);
    pts.push([W / 2 * Math.cos(th), -(H - a) - a * Math.sin(th)]);
  }
  for (let i = 0; i <= STONE_SIDE; i++) pts.push([W / 2, -(H - a) * (1 - i / STONE_SIDE)]);
  return pts;
}
// Local points placed at a pose { fx, fy, phi }.
export const posed = (pts, { fx, fy, phi }) => {
  const c = Math.cos(phi), s = Math.sin(phi);
  return pts.map(([x, y]) => [fx + x * c - y * s, fy + x * s + y * c]);
};
const polyPath = pts => 'M' + pts.map(p => P(...p)).join('L') + 'Z';

// A cross standing on the top of a stone of width W and height H (local),
// grown to the share g of its height.
function crossPoints(W, H, g = 1) {
  const t = W * 0.075, top = -W * 0.55, bar = -W * 0.36, arm = W * 0.22;
  return [[-t, 2], [-t, bar + t], [-arm, bar + t], [-arm, bar - t], [-t, bar - t], [-t, top],
          [t, top], [t, bar - t], [arm, bar - t], [arm, bar + t], [t, bar + t], [t, 2]].map(([x, y]) => [x, -H + y * g]);
}

// The graveyard for a box { x, y, w, h }. items: [{ key, name, label, value, hl }]
// (name: inscription, label: the value as text or null). Stones stand evenly
// across the width on the ground line at 86 % of the height, height from the
// value (at least a third of the tallest), slightly out of line and leaning
// (from seed). The cross stands on the highlighted stone, else the tallest.
// The moon (moon: true) stands top right behind the stones.
// opts: { seed, cross, grass, moon, fs, measure(text) -> px at fs }.
export function graveState(box, items, { seed = 1, cross = true, grass = true, moon = false, fs = 17, measure = t => String(t).length * fs * 0.56 } = {}) {
  const rand = rng(seed);
  const n = Math.max(1, items.length);
  const gy = box.y + box.h * 0.86, sink = Math.max(4, box.h * 0.012);
  const slot = box.w * 0.9 / n;
  const W = Math.min(slot * 0.7, box.h * 0.32);
  const Hmax = box.h * 0.62;
  const vmax = Math.max(1e-9, ...items.map(it => Math.abs(it.value)));
  const stones = items.map((it, i) => {
    const H = Math.max(W * 0.9, Hmax * (0.34 + 0.66 * Math.abs(it.value) / vmax));
    const fx = box.x + box.w * 0.05 + (i + 0.5) * slot + (rand() - 0.5) * slot * 0.14;
    const phi = (rand() - 0.5) * 0.12;
    const tw = Math.max(1, measure(it.name));
    const size = Math.min(0.9, Math.max(0.38, W * 0.8 / tw));
    return { key: it.key, name: it.name, label: it.label ?? null, hl: !!it.hl, fx, fy: gy + sink, phi, W, H, size };
  });
  let chosen = stones.findIndex(s => s.hl);
  if (chosen < 0 && stones.length) chosen = stones.reduce((b, s, i) => (s.H > stones[b].H ? i : b), 0);
  const tufts = [];
  if (grass) {
    const at = x => {
      const k = 3 + Math.floor(rand() * 2), len = box.h * (0.025 + rand() * 0.02);
      tufts.push({ x, y: gy + 2, blades: Array.from({ length: k }, (_, j) => ({ dx: (j - (k - 1) / 2) * len * 0.35 + (rand() - 0.5) * len * 0.2, len: len * (0.7 + rand() * 0.5) })) });
    };
    for (const s of stones) { at(s.fx - s.W / 2 - box.h * 0.012); at(s.fx + s.W / 2 + box.h * 0.012); }
    for (let i = 0; i < Math.round(box.w / 220); i++) at(box.x + rand() * box.w);
  }
  const m = moon ? { cx: box.x + box.w * 0.84, cy: box.y + box.h * 0.2, r: Math.min(box.h * 0.13, box.w * 0.08) } : null;
  return { box, gy, stones, chosen: cross ? chosen : -1, tufts, seed, fs, moon: m };
}

// The ground: a band from the ground line to the bottom, slightly wavy on top,
// grown from the middle to the share g of the width.
function groundPath(S, g = 1) {
  const { box, gy } = S, cx = box.x + box.w / 2, half = box.w * 0.53 * g;
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const x = cx - half + 2 * half * i / 40;
    pts.push([x, gy + Math.sin(x / box.w * 9 + S.seed) * box.h * 0.006]);
  }
  pts.push([cx + half, box.y + box.h], [cx - half, box.y + box.h]);
  return polyPath(pts);
}

// Inscription of a stone: the name, below it "† value" (when there is one).
function graveText(s, fs, colors, alpha) {
  const deg = s.phi * 180 / Math.PI;
  const [[x, y]] = posed([[0, -s.H * 0.52]], s);
  const out = [{ t: 'text', x, y, text: s.name, anchor: 'middle', size: s.size, rgb: colors.ink, alpha, rot: deg }];
  if (s.label !== null) {
    const [[vx, vy]] = posed([[0, -s.H * 0.52 + fs * s.size * 1.25]], s);
    out.push({ t: 'text', x: vx, y: vy, text: '† ' + s.label, anchor: 'middle', size: s.size * 0.8, rgb: colors.ink, alpha: alpha * 0.85, rot: deg });
  }
  return out;
}

function tuftPrims(S, colors, grow = 1) {
  const out = [];
  if (grow <= 0.01) return out;
  for (const t of S.tufts) for (const b of t.blades) {
    out.push({ t: 'line', x1: t.x, y1: t.y, x2: t.x + b.dx * grow, y2: t.y - b.len * grow, rgb: colors.grass, w: 2, alpha: 1 });
  }
  return out;
}

const stoneLine = (colors, k = 1) => ({ rgb: colors.line, w: 2.5 * k, alpha: k });
const crossPrim = (s, colors, g = 1) => ({ t: 'path', d: polyPath(posed(crossPoints(s.W, s.H, g), s)), rgb: colors.stone, line: stoneLine(colors), alpha: 1 });

// The moon with a faint halo, risen by the share g (0: below its place, gone).
function moonPrims(S, colors, g = 1) {
  const M = S.moon;
  if (!M || g <= 0.002) return [];
  const cy = M.cy + (1 - g) * M.r * 0.8;
  return [...[1.75, 1.5, 1.28, 1.12].map(k => ({ t: 'path', d: ellipsePath(M.cx, cy, M.r * k, M.r * k), rgb: colors.moon, alpha: 0.035 * g })),
    { t: 'path', d: ellipsePath(M.cx, cy, M.r, M.r), rgb: colors.moon, line: { rgb: colors.moonLine, w: 2, alpha: 1 }, alpha: g }];
}

// A bat in flight, wings spread, centred on (0, 0), span 2s, as path data:
// body and the two wings (the wings flap in halloween.css, about y = 0).
export function flierPaths(s) {
  const wing = [[0.08, -0.06], [0.3, -0.26], [0.62, -0.3], [1, -0.12], [0.82, 0], [0.68, -0.06], [0.54, 0.08], [0.38, 0], [0.22, 0.1], [0.08, 0.06]];
  const path = pts => 'M' + pts.map(([u, v]) => P(u * s, v * s)).join('L') + 'Z';
  return { body: ellipsePath(0, 0.02 * s, 0.1 * s, 0.17 * s) + path([[-0.08, -0.1], [-0.11, -0.28], [-0.02, -0.14], [0.02, -0.14], [0.11, -0.28], [0.08, -0.1]]),
    left: path(wing.map(([u, v]) => [-u, v])), right: path(wing) };
}

// The still graveyard as primitives. colors: { stone, line, ground, grass, ink, moon, moonLine }.
export function gravePrims(S, colors) {
  const prims = [...moonPrims(S, colors)];
  S.stones.forEach((s, i) => {
    prims.push({ t: 'path', d: polyPath(posed(tombstonePoints(s.W, s.H, 1), s)), rgb: colors.stone, line: stoneLine(colors), alpha: 1 });
    if (i === S.chosen) prims.push(crossPrim(s, colors));
  });
  prims.push({ t: 'path', d: groundPath(S), rgb: colors.ground, alpha: 1 });
  prims.push(...tuftPrims(S, colors));
  for (const s of S.stones) prims.push(...graveText(s, S.fs, colors, 1));
  return prims;
}

// rects: the bars ({ key, foot, end, c0, c1, rgb }: foot and end on the value
// axis, c0..c1 across, frame pixels; from barRects in core/bars.js), names:
// their names as text primitives with key, other: the rest of the bar frame,
// S: graveState, colors as for gravePrims, measure as for graveState.
// Returns t => frame, t the linear time 0..1:
//   0 to 0.2     axes, ticks and values fade
//   0.1 to 0.55  each bar swings up around its foot and glides to its place
//                (one after the other), taking the stone's size
//   0.3 to 0.7   bar colour -> stone colour; 0.45 to 0.8 the outline appears
//   0.35 to 0.7  the ground grows from the middle
//   0.45 to 0.85 the names move onto the stones and lean with them
//   0.5 to 0.8   rectangle -> tombstone
//   0.7 to 0.9   grass grows, the values appear as "† value"
//   0.8 to 1     the cross rises
//   0.55 to 0.9  the moon rises behind the stones (when there is one)
// A bar without a stone (none with its key) fades in place.
export function makeGraveBlend(rects, names, other, S, colors, fs, measure = t => String(t).length * fs * 0.56) {
  const byKey = new Map(S.stones.map(s => [s.key, s]));
  const nameOf = new Map(names.map(nm => [nm.key, nm]));
  const n = rects.length;
  return t => {
    const prims = [...moonPrims(S, colors, ease(phase(t, 0.55, 0.9)))], texts = [];
    const fade = 1 - ease(phase(t, 0, 0.2));
    if (fade > 0.002) for (const p of other) prims.push({ ...p, alpha: (p.alpha ?? 1) * fade });
    const col = ease(phase(t, 0.3, 0.7)), li = ease(phase(t, 0.45, 0.8)), round = ease(phase(t, 0.5, 0.8));
    const q = ease(phase(t, 0.45, 0.85)), v = ease(phase(t, 0.7, 0.9)), c = ease(phase(t, 0.8, 1));
    rects.forEach((r, i) => {
      const s = byKey.get(r.key);
      const nm = nameOf.get(r.key);
      if (!s) {
        if (fade > 0.002) prims.push({ t: 'rect', x: Math.min(r.foot, r.end), y: r.c0, w: Math.abs(r.end - r.foot), h: r.c1 - r.c0, rgb: r.rgb, alpha: fade });
        if (nm && fade > 0.002) texts.push({ ...nm, alpha: (nm.alpha ?? 1) * fade });
        return;
      }
      const d = n > 1 ? i / (n - 1) * 0.12 : 0;
      const p = ease(phase(t, 0.1 + d, 0.43 + d));
      const from = { fx: r.foot, fy: (r.c0 + r.c1) / 2, phi: r.end >= r.foot ? Math.PI / 2 : -Math.PI / 2 };
      const pose = { fx: lerp(from.fx, s.fx, p), fy: lerp(from.fy, s.fy, p), phi: lerp(from.phi, s.phi, p) };
      const W = lerp(r.c1 - r.c0, s.W, p), H = lerp(Math.abs(r.end - r.foot), s.H, p);
      prims.push({ t: 'path', d: polyPath(posed(tombstonePoints(W, H, round), pose)), rgb: mixRgb(r.rgb, colors.stone, col),
        line: li > 0.01 ? stoneLine(colors, li) : null, alpha: 1 });
      if (S.stones[S.chosen] === s && c > 0.01) prims.push(crossPrim(s, colors, c));
      if (nm) {
        const sz = nm.size || 1, tw = measure(nm.text) * sz;
        const mid = nm.anchor === 'end' ? nm.x - tw / 2 : nm.anchor === 'start' ? nm.x + tw / 2 : nm.x;
        const [end] = graveText(s, fs, colors, 1);
        texts.push({ t: 'text', x: lerp(mid, end.x, q), y: lerp(nm.y, end.y, q), text: s.name, anchor: 'middle', size: lerp(sz, s.size, q),
          rgb: mixRgb(nm.rgb, colors.ink, q), alpha: 1, rot: end.rot * q });
      }
      if (v > 0.01) texts.push(...graveText(s, fs, colors, v).slice(nm ? 1 : 0));
    });
    const g = ease(phase(t, 0.35, 0.7));
    if (g > 0.005) prims.push({ t: 'path', d: groundPath(S, g), rgb: colors.ground, alpha: 1 });
    prims.push(...tuftPrims(S, colors, ease(phase(t, 0.7, 0.9))));
    return { fs, prims: [...prims, ...texts] };
  };
}

// --- Dead tree --------------------------------------------------------------------
//
// A tree for <deadtree>: { nodes: [{ key, name, leaf, h, parent, s, hl }], H }
// with h the height (0 at the leaves, H at the root, as in a dendrogram) and s
// the place across the crown, -1 (left) to 1 (right). treeFromPoints makes it
// from a dendrogram, randomTree from a seed.

const BRANCH_N = 13;   // points per branch; an elbow of the dendrogram is sampled to as many

// From dendrogramPoints (core/dendrogram.js): s is where a node sits across
// the dendrogram (x, or y on its side), so the morph does not cross branches.
export function treeFromPoints(D) {
  const across = D.orient === 'h' ? nd => nd.y : nd => nd.x;
  const xs = D.nodes.filter(nd => nd.leaf).map(across);
  const lo = Math.min(...xs), hi = Math.max(...xs), span = hi - lo || 1;
  return { H: D.H, nodes: D.nodes.map(nd => ({ key: nd.key, name: nd.name, leaf: nd.leaf, h: nd.h, parent: nd.parent,
    hl: !!nd.hl, s: 2 * (across(nd) - lo) / span - 1 })) };
}

// A tree with n nameless leaves: neighbours join at random, one pair after
// the other, a little higher each time.
export function randomTree(n, seed = 1) {
  const rand = rng(seed);
  n = Math.max(2, Math.round(n));
  const list = Array.from({ length: n }, (_, i) => ({ key: '#' + i, name: '', leaf: true, h: 0, kids: [], s: 2 * i / (n - 1) - 1 }));
  let h = 0;
  while (list.length > 1) {
    const i = Math.floor(rand() * (list.length - 1));
    h += 0.3 + rand() * 0.7;
    const kids = [list[i], list[i + 1]];
    const node = { key: kids.map(k => k.key).join('+'), name: '', leaf: false, h, kids, s: (kids[0].s + kids[1].s) / 2 };
    for (const k of kids) k.parent = node.key;
    list.splice(i, 2, node);
  }
  const root = list[0], nodes = [];
  const visit = nd => { nodes.push({ key: nd.key, name: nd.name, leaf: nd.leaf, h: nd.h, parent: nd.parent ?? null, s: nd.s, hl: false }); nd.kids.forEach(visit); };
  visit(root);
  return { H: root.h, nodes };
}

// A crooked branch from p0 to p1: a cubic bent to one side, with one kink, as
// n points (the ends exact).
export function branchPoints(p0, p1, rand, n = BRANCH_N, bend = 0.16) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const k1 = (rand() - 0.5) * 2 * bend * len, k2 = (rand() - 0.5) * 2 * bend * len;
  const c1 = [p0[0] + dx / 3 + nx * k1, p0[1] + dy / 3 + ny * k1], c2 = [p0[0] + dx * 2 / 3 + nx * k2, p0[1] + dy * 2 / 3 + ny * k2];
  const j = 3 + Math.floor(rand() * Math.max(1, n - 6)), kink = (rand() - 0.5) * 0.12 * len;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), v = 1 - u;
    const b = [v * v * v * p0[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p1[0],
               v * v * v * p0[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p1[1]];
    const w = i > 0 && i < n - 1 ? Math.max(0, 1 - Math.abs(i - j) / 2.5) : 0;
    pts.push([b[0] + nx * kink * w, b[1] + ny * kink * w]);
  }
  return pts;
}

// A polyline (an elbow) as n points along it, every corner one of them, so
// that it can turn into a branch point by point.
export function samplePolyline(pts, n = BRANCH_N) {
  const segs = [];
  for (let i = 1; i < pts.length; i++) segs.push(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = segs.reduce((s, v) => s + v, 0);
  if (!(total > 0)) return Array.from({ length: n }, () => [...pts[0]]);
  // Points per segment by length, at least one for each that has a length.
  let left = n - 1;
  const counts = segs.map((l, i) => {
    if (i === segs.length - 1) return left;
    const rest = segs.slice(i + 1).filter(v => v > 0).length;
    const k = Math.min(left - rest, Math.max(l > 0 ? 1 : 0, Math.round((n - 1) * l / total)));
    left -= k;
    return k;
  });
  const out = [[...pts[0]]];
  counts.forEach((k, i) => {
    for (let j = 1; j <= k; j++) out.push([lerp(pts[i][0], pts[i + 1][0], j / k), lerp(pts[i][1], pts[i + 1][1], j / k)]);
  });
  return out;
}

// A branch as a closed outline: widths from w0 at the start to w1 at the end.
// With both 0 it runs along the line and back (then a stroke shows it).
export function branchPolygon(pts, w0, w1) {
  const n = pts.length, left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const hw = lerp(w0, w1, n > 1 ? i / (n - 1) : 0) / 2;
    left.push([pts[i][0] - dy * hw, pts[i][1] + dx * hw]);
    right.push([pts[i][0] + dy * hw, pts[i][1] - dx * hw]);
  }
  return [...left, ...right.reverse()];
}

// A bat hanging head down from (x, y), length s, grown to g: wings folded
// round the body, two ears, two eyes.
const BAT = [[0.04, 0.05], [0.17, 0.12], [0.27, 0.25], [0.31, 0.44], [0.27, 0.53], [0.29, 0.62], [0.21, 0.75], [0.13, 0.82],
  [0.16, 1], [0.06, 0.9], [0, 0.92]];
export function batPrims(b, colors, g = 1) {
  if (g <= 0.01) return [];
  const s = b.s * g, at = ([u, v]) => [b.x + u * s * 0.72, b.y + v * s];
  const half = BAT.slice(0, -1);
  const pts = [...half, BAT.at(-1), ...[...half].reverse().map(([u, v]) => [-u, v])].map(at);
  return [
    { t: 'line', x1: b.x, y1: b.y, x2: b.x, y2: b.y + 0.08 * s, rgb: colors.bat, w: Math.max(1.5, s * 0.05), alpha: 1 },
    { t: 'path', d: polyPath(pts), rgb: colors.bat, alpha: 1 },
    { t: 'path', d: ellipsePath(b.x - 0.05 * s, b.y + 0.8 * s, 0.03 * s, 0.028 * s) + ellipsePath(b.x + 0.05 * s, b.y + 0.8 * s, 0.03 * s, 0.028 * s),
      rgb: colors.eye, alpha: 1 },
  ];
}

// The tree in a box { x, y, w, h }. T from treeFromPoints or randomTree.
// Standing (flip, the default) the trunk rises from a strip of ground near the
// bottom and the crown spreads above it; hanging, the trunk comes down from
// the top edge and the crown hangs below. A node sits on an ellipse round the
// fork, the further out the lower its height; leaves a little uneven (seed).
// opts: { seed, flip, bats (number, or null: a third of the leaves, 1 to 4),
//   labels (leaf names at the tips), fs, measure(text) -> px at fs }.
export function treeState(box, T, { seed = 1, flip = true, bats = null, labels = true, fs = 17, measure = t => String(t).length * fs * 0.56 } = {}) {
  const rand = rng(seed);
  const cx = box.x + box.w / 2, up = flip ? -1 : 1;
  const gy = box.y + box.h * 0.9;
  const fork = flip ? [cx, gy - box.h * 0.22] : [cx, box.y + box.h * 0.16];
  const Rx = box.w * 0.4, Ry = box.h * 0.6;
  const H = T.H > 0 ? T.H : 1;
  const nodes = T.nodes.map(nd => ({ ...nd, n: 0, depth: 0 }));
  const byKey = new Map(nodes.map(nd => [nd.key, nd]));
  for (const nd of nodes) if (nd.leaf) for (let p = nd; p; p = byKey.get(p.parent)) p.n++;
  // Across the crown, neighbours from far apart in the tree get more room
  // (else the tips of two big limbs meet in the middle); inner nodes sit
  // between their children.
  const lv = nodes.filter(nd => nd.leaf).sort((p, r) => p.s - r.s);
  const line = nd => { const out = new Set(); for (let p = nd; p; p = byKey.get(p.parent)) out.add(p.key); return out; };
  let acc = 0;
  lv.forEach((nd, i) => {
    if (i) { const seen = line(lv[i - 1]); let p = nd; while (p && !seen.has(p.key)) p = byKey.get(p.parent); acc += 1 + 1.5 * ((p ? p.h : H) / H) ** 2; }
    nd.s = acc;
  });
  for (const nd of lv) nd.s = acc ? 2 * nd.s / acc - 1 : 0;
  for (const nd of [...nodes].filter(nd => !nd.leaf).sort((p, r) => p.h - r.h)) {
    const kids = nodes.filter(c => c.parent === nd.key);
    nd.s = kids.reduce((t, c) => t + c.s, 0) / kids.length;
  }
  for (const nd of nodes) {
    const r = (1 - nd.h / H) ** 0.8 * (nd.leaf ? 1 - rand() * 0.12 : 1);
    const th = nd.s * 1.15 + (nd.parent ? (rand() - 0.5) * 0.08 : 0);
    nd.x = nd.parent ? cx + Rx * r * Math.sin(th) : fork[0];
    nd.y = nd.parent ? fork[1] + up * Ry * r * Math.cos(th) : fork[1];
    for (let p = byKey.get(nd.parent); p; p = byKey.get(p.parent)) nd.depth++;
  }
  const maxDepth = Math.max(1, ...nodes.map(nd => nd.depth));
  const wk = Math.min(box.w, box.h) * 0.011, wTip = Math.max(2, fs * 0.12);
  const width = nd => wTip + wk * Math.sqrt(nd.n);
  const root = nodes.find(nd => !nd.parent);
  const branches = nodes.filter(nd => nd.parent).map(nd => {
    const p = byKey.get(nd.parent);
    return { key: nd.key, leaf: nd.leaf, depth: nd.depth, pts: branchPoints([p.x, p.y], [nd.x, nd.y], rand),
      w0: width(nd) * 1.1, w1: nd.leaf ? wTip * 0.5 : width(nd) * 0.85 };
  });
  const base = flip ? [cx, gy + Math.max(4, box.h * 0.012)] : [cx, box.y - box.h * 0.04];
  const trunk = { pts: branchPoints(base, fork, rand, BRANCH_N, 0.05), w0: width(root) * 1.7, w1: width(root) * 1.15 };
  const joints = nodes.filter(nd => !nd.leaf).map(nd => ({ key: nd.key, x: nd.x, y: nd.y, r: (nd.parent ? width(nd) * 0.85 : width(root) * 1.15) / 2 }));

  // Bats: on the highlighted leaves first, then on the flattest twigs (a bat
  // does not hang from one that points up), a little at random.
  const leaves = branches.filter(b => b.leaf);
  const steep = b => { const [p, e] = [b.pts[0], b.pts.at(-1)]; return Math.abs(e[1] - p[1]) / (Math.hypot(e[0] - p[0], e[1] - p[1]) || 1); };
  const want = bats === null ? Math.min(4, Math.max(1, Math.round(leaves.length / 3))) : Math.max(0, Math.min(leaves.length, Math.round(bats)));
  const order = leaves.map(b => ({ b, k: (byKey.get(b.key).hl ? -2 : 0) + (flip ? steep(b) : 0) + rand() * 0.4 })).sort((p, r) => p.k - r.k).map(p => p.b);
  const bs = Math.max(fs * 1.2, Math.min(box.h * 0.11, box.w * 0.06));
  const batAt = new Map();
  const batList = order.slice(0, want).map(b => {
    // Standing, a bat hangs below the outer part of its branch; hanging, below the tip.
    const at = flip ? b.pts[Math.round((b.pts.length - 1) * 0.62)] : b.pts.at(-1);
    const bat = { key: b.key, x: at[0], y: at[1] + (flip ? 2 : 0), s: bs };
    batAt.set(b.key, bat);
    return bat;
  }).sort((p, r) => p.x - r.x);

  // Names beyond the tips, along the direction of the branch (hanging, below the bat).
  const tags = !labels ? [] : leaves.filter(b => byKey.get(b.key).name).map(b => {
    const nd = byKey.get(b.key), e = b.pts.at(-1), f = b.pts.at(-3);
    if (!flip && batAt.has(b.key)) return { key: b.key, text: nd.name, x: e[0], y: e[1] + bs * 1.05 + fs * 0.6, anchor: 'middle', hl: nd.hl, size: 0.8 };
    let dx = e[0] - f[0], dy = e[1] - f[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const gap = fs * 0.5, anchor = dx > 0.55 ? 'start' : dx < -0.55 ? 'end' : 'middle';
    return { key: b.key, text: nd.name, x: e[0] + dx * gap, y: e[1] + dy * gap + (anchor === 'middle' ? (dy < 0 ? -1 : 1) * fs * 0.45 : 0),
      anchor, hl: nd.hl, size: 0.8 };
  });
  // Names that touch move apart: the upper one up (standing) or the lower one down (hanging).
  const span = g => { const w = measure(g.text) * g.size, x0 = g.anchor === 'start' ? g.x : g.anchor === 'end' ? g.x - w : g.x - w / 2; return [x0, x0 + w]; };
  const stack = [...tags].sort((p, r) => (flip ? r.y - p.y : p.y - r.y));
  for (let i = 1; i < stack.length; i++) {
    const g = stack[i], [a0, a1] = span(g), lh = fs * g.size * 1.15;
    for (let j = 0; j < i; j++) {
      const h = stack[j], [b0, b1] = span(h);
      if (a1 > b0 - fs * 0.3 && b1 > a0 - fs * 0.3 && Math.abs(g.y - h.y) < lh - 1e-6) { g.y = h.y - (flip ? lh : -lh); j = -1; }
    }
  }
  // Twigs: short dead shoots off the longer branches, for looks.
  const twigs = [];
  for (const b of branches) {
    const len = Math.hypot(b.pts.at(-1)[0] - b.pts[0][0], b.pts.at(-1)[1] - b.pts[0][1]);
    const n = Math.min(3, Math.floor(len / (box.h * 0.13)));
    for (let i = 0; i < n; i++) {
      const u = 0.3 + (i + rand()) / n * 0.5, at = Math.round(u * (b.pts.length - 1));
      const p = b.pts[at], q = b.pts[Math.min(b.pts.length - 1, at + 1)], r0 = b.pts[Math.max(0, at - 1)];
      const dir = Math.atan2(q[1] - r0[1], q[0] - r0[0]) + (i % 2 ? 1 : -1) * (0.45 + rand() * 0.35);
      const l = Math.min(len * 0.34, box.h * 0.1) * (0.6 + rand() * 0.4);
      twigs.push({ pts: branchPoints(p, [p[0] + Math.cos(dir) * l, p[1] + Math.sin(dir) * l], rand, 5, 0.25),
        w0: Math.max(1.5, lerp(b.w0, b.w1, at / (b.pts.length - 1)) * 0.38), w1: 0.5 });
    }
  }
  return { box, gy, seed, fs, flip, fork, twigs, base, trunk, branches, joints, bats: batList, tags, maxDepth };
}

const barkLine = colors => ({ rgb: colors.bark, w: 1.5, alpha: 1, cap: true });
const branchPrim = (pts, w0, w1, rgb, line) => ({ t: 'path', d: polyPath(branchPolygon(pts, w0, w1)), rgb, line, alpha: 1 });
const twigPrim = (w, colors, g = 1) => branchPrim(w.pts.map(p => [lerp(w.pts[0][0], p[0], g), lerp(w.pts[0][1], p[1], g)]), w.w0 * g, w.w1 * g, colors.bark, null);
const jointPrim = (j, r, colors) => ({ t: 'path', d: ellipsePath(j.x, j.y, r, r), rgb: colors.bark, alpha: 1 });
const tagPrim = (g, colors) => ({ t: 'text', x: g.x, y: g.y, text: g.text, anchor: g.anchor, size: g.size, rgb: g.hl ? colors.tagHl : colors.tag, alpha: 1 });

// The still tree as primitives. colors: { bark, ground, bat, eye, tag, tagHl }.
export function treePrims(S, colors) {
  const prims = [];
  if (S.flip) prims.push({ t: 'path', d: groundPath(S), rgb: colors.ground, alpha: 1 });
  prims.push(branchPrim(S.trunk.pts, S.trunk.w0, S.trunk.w1, colors.bark, barkLine(colors)));
  for (const b of S.branches) prims.push(branchPrim(b.pts, b.w0, b.w1, colors.bark, barkLine(colors)));
  for (const w of S.twigs) prims.push(twigPrim(w, colors));
  for (const j of S.joints) prims.push(jointPrim(j, j.r, colors));
  for (const b of S.bats) prims.push(...batPrims(b, colors));
  for (const g of S.tags) prims.push(tagPrim(g, colors));
  return prims;
}

// edges: the dendrogram's edges in frame pixels ({ key, pts: elbow, rgb, w }),
// labels: its leaf names as text primitives with key, other: the rest of its
// frame (axis, ticks, cut line, title), S: treeState, colors as for
// treePrims. The tree grows the way the dendrogram points (orient up: it
// stands; v: it hangs); there is no turn. Returns t => frame, t linear 0..1:
//   0 to 0.2     axis, ticks and title fade
//   0.05 to 0.3  the dendrogram stretches onto the crown
//   0.25 to 0.55 edge colours -> bark
//   0.25 to 0.75 each edge bends into its branch and thickens, from the root out
//   0.35 to 0.65 the ground grows; 0.4 to 0.7 the trunk grows from the fork
//   0.45 to 0.75 the forks round off
//   0.5 to 0.8   the names move to the tips (with labels="off" they fade early)
//   0.65 to 0.85 twigs sprout
//   0.8 to 1     the bats appear, one after the other
export function makeTreeBlend(edges, labels, other, S, colors, fs) {
  const byKey = new Map(S.branches.map(b => [b.key, b]));
  const tagOf = new Map(S.tags.map(g => [g.key, g]));
  // Where the dendrogram goes: its box stretched onto the crown's.
  const all = edges.flatMap(e => e.pts);
  const rx = all.map(p => p[0]), ry = all.map(p => p[1]);
  const crown = S.branches.flatMap(b => [b.pts[0], b.pts.at(-1)]);
  const cxs = crown.map(p => p[0]), cys = crown.map(p => p[1]);
  const span = v => Math.max(1, Math.max(...v) - Math.min(...v)), mid = v => (Math.max(...v) + Math.min(...v)) / 2;
  const fit = (a, b) => Math.min(3, Math.max(0.2, span(a) / span(b)));
  const sx = fit(cxs, rx), sy = fit(cys, ry);
  const fitted = (p, m) => [lerp(p[0], mid(cxs) + (p[0] - mid(rx)) * sx, m), lerp(p[1], mid(cys) + (p[1] - mid(ry)) * sy, m)];
  const sampled = new Map(edges.map(e => [e.key, samplePolyline(e.pts)]));
  return t => {
    const prims = [], texts = [];
    const fade = 1 - ease(phase(t, 0, 0.2));
    if (fade > 0.002) for (const p of other) prims.push({ ...p, alpha: (p.alpha ?? 1) * fade });
    const m = ease(phase(t, 0.05, 0.3)), col = ease(phase(t, 0.25, 0.55));
    const g = ease(phase(t, 0.35, 0.65)), tr = ease(phase(t, 0.4, 0.7)), jo = ease(phase(t, 0.45, 0.75)), tw = ease(phase(t, 0.65, 0.85));
    if (S.flip && g > 0.005) prims.push({ t: 'path', d: groundPath(S, g), rgb: colors.ground, alpha: 1 });
    if (tr > 0.005) {
      const pts = S.trunk.pts.map(p => [lerp(S.fork[0], p[0], tr), lerp(S.fork[1], p[1], tr)]);
      prims.push(branchPrim(pts, S.trunk.w0 * tr, S.trunk.w1 * tr, colors.bark, barkLine(colors)));
    }
    for (const e of edges) {
      const b = byKey.get(e.key), from = sampled.get(e.key).map(p => fitted(p, m));
      if (!b) {   // no branch for this edge: it fades
        if (fade > 0.002) prims.push({ ...branchPrim(from, 0, 0, e.rgb, { rgb: e.rgb, w: e.w, alpha: 1, cap: true }), alpha: fade });
        continue;
      }
      const d = b.depth / S.maxDepth * 0.12;
      const p = ease(phase(t, 0.25 + d / 2, 0.63 + d));
      const rgb = mixRgb(e.rgb, colors.bark, col);
      const pts = from.map((f, i) => [lerp(f[0], b.pts[i][0], p), lerp(f[1], b.pts[i][1], p)]);
      prims.push(branchPrim(pts, b.w0 * p, b.w1 * p, rgb, { rgb, w: lerp(e.w, 1.5, p), alpha: 1, cap: true }));
    }
    if (tw > 0.005) for (const w of S.twigs) prims.push(twigPrim(w, colors, tw));
    if (jo > 0.005) for (const j of S.joints) prims.push(jointPrim(j, j.r * jo, colors));
    S.bats.forEach((bt, i) => {
      const t0 = 0.8 + (S.bats.length > 1 ? i / (S.bats.length - 1) * 0.08 : 0);
      prims.push(...batPrims(bt, colors, ease(phase(t, t0, t0 + 0.12))));
    });
    const ql = ease(phase(t, 0.5, 0.8));
    for (const l of labels) {
      const [x, y] = fitted([l.x, l.y], m), end = tagOf.get(l.key), rot = lerp(l.rot || 0, 0, m);
      if (!end) {
        const a = 1 - ease(phase(t, 0.05, 0.3));
        if (a > 0.002) texts.push({ ...l, x, y, rot, alpha: a });
        continue;
      }
      if (ql >= 1) { texts.push(tagPrim(end, colors)); continue; }
      texts.push({ t: 'text', x: lerp(x, end.x, ql), y: lerp(y, end.y, ql), text: l.text, anchor: ql < 0.5 ? l.anchor : end.anchor,
        size: lerp(l.size || 1, end.size, ql), rgb: mixRgb(l.rgb, end.hl ? colors.tagHl : colors.tag, ql), alpha: 1, rot });
    }
    return { fs, prims: [...prims, ...texts] };
  };
}
