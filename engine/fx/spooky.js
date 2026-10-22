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
// opts: { seed, cross, grass, fs, measure(text) -> px at fs }.
export function graveState(box, items, { seed = 1, cross = true, grass = true, fs = 17, measure = t => String(t).length * fs * 0.56 } = {}) {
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
  return { box, gy, stones, chosen: cross ? chosen : -1, tufts, seed, fs };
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

// The still graveyard as primitives. colors: { stone, line, ground, grass, ink }.
export function gravePrims(S, colors) {
  const prims = [];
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
// A bar without a stone (none with its key) fades in place.
export function makeGraveBlend(rects, names, other, S, colors, fs, measure = t => String(t).length * fs * 0.56) {
  const byKey = new Map(S.stones.map(s => [s.key, s]));
  const nameOf = new Map(names.map(nm => [nm.key, nm]));
  const n = rects.length;
  return t => {
    const prims = [], texts = [];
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
