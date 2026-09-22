// Shapes as cubic Bézier curves and the morph between two of them. The
// approach is manim's: bring both shapes to the same number of subpaths and
// each subpath pair to the same number of curves, then move every control
// point in a straight line. On top of manim, closed subpaths are turned and
// reversed so that their points travel as short a way as possible (a
// triangle does not twist on its way into a circle). DOM-free.
//
// A subpath is { closed, pts } with pts = [x, y, x, y, ...]: the start
// anchor, then three points per curve (handle, handle, anchor). A shape is
// a list of subpaths.
import { lerp } from './tween.js';

export const curveCount = sub => (sub.pts.length - 2) / 6;

function lineTo(p, x, y) {
  const x0 = p[p.length - 2], y0 = p[p.length - 1];
  p.push(x0 + (x - x0) / 3, y0 + (y - y0) / 3, x0 + 2 * (x - x0) / 3, y0 + 2 * (y - y0) / 3, x, y);
}

function close(sub) {
  const p = sub.pts;
  if (p[p.length - 2] !== p[0] || p[p.length - 1] !== p[1]) lineTo(p, p[0], p[1]);
  sub.closed = true;
  return sub;
}

// --- reading ---------------------------------------------------------------

const NUM = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

// SVG path data to a shape. Covers the whole grammar (M L H V C S Q T A Z,
// relative forms, implicit repeats, "1.5.5", arc flags without separators).
// Like a browser, it keeps what it has read up to the first error.
export function parsePath(d) {
  d = String(d || '');
  let i = 0;
  const ws = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
  const more = () => { ws(); return i < d.length && /[\d.+-]/.test(d[i]); };
  const num = () => {
    ws(); NUM.lastIndex = i;
    const m = NUM.exec(d);
    if (!m) throw new Error('number');
    i = NUM.lastIndex;
    return Number(m[0]);
  };
  const flag = () => {
    ws();
    if (d[i] !== '0' && d[i] !== '1') throw new Error('flag');
    return d[i++] === '1';
  };

  const shape = [];
  let sub = null, x = 0, y = 0, sx = 0, sy = 0;
  let lastC = null, lastQ = null;   // control points for S and T
  const pen = () => {
    if (!sub) { sub = { closed: false, pts: [x, y] }; shape.push(sub); }
    return sub.pts;
  };
  const curve = (x1, y1, x2, y2, x3, y3) => { pen().push(x1, y1, x2, y2, x3, y3); x = x3; y = y3; };
  const line = (x3, y3) => { lineTo(pen(), x3, y3); x = x3; y = y3; };

  try {
    for (;;) {
      ws();
      if (i >= d.length) break;
      const c = d[i++];
      if (!/[MmLlHhVvCcSsQqTtAaZz]/.test(c)) break;
      const rel = c === c.toLowerCase(), C = c.toUpperCase();
      let first = true;
      do {
        const ox = rel ? x : 0, oy = rel ? y : 0;
        let nextC = null, nextQ = null;
        if (C === 'Z') {
          if (sub && curveCount(sub)) close(sub);
          x = sx; y = sy; sub = null;
        } else if (C === 'M' && first) {
          x = ox + num(); y = oy + num(); sx = x; sy = y; sub = null;
        } else if (C === 'M' || C === 'L') {
          line(ox + num(), oy + num());
        } else if (C === 'H') {
          line(ox + num(), y);
        } else if (C === 'V') {
          line(x, oy + num());
        } else if (C === 'C' || C === 'S') {
          let x1, y1;
          if (C === 'C') { x1 = ox + num(); y1 = oy + num(); }
          else if (lastC) { x1 = 2 * x - lastC[0]; y1 = 2 * y - lastC[1]; }
          else { x1 = x; y1 = y; }
          const x2 = ox + num(), y2 = oy + num(), x3 = ox + num(), y3 = oy + num();
          curve(x1, y1, x2, y2, x3, y3);
          nextC = [x2, y2];
        } else if (C === 'Q' || C === 'T') {
          let qx, qy;
          if (C === 'Q') { qx = ox + num(); qy = oy + num(); }
          else if (lastQ) { qx = 2 * x - lastQ[0]; qy = 2 * y - lastQ[1]; }
          else { qx = x; qy = y; }
          const x3 = ox + num(), y3 = oy + num();
          curve(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), x3 + 2 / 3 * (qx - x3), y3 + 2 / 3 * (qy - y3), x3, y3);
          nextQ = [qx, qy];
        } else if (C === 'A') {
          const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag();
          const x3 = ox + num(), y3 = oy + num();
          const cs = arcCurves(x, y, rx, ry, rot, large, sweep, x3, y3);
          if (cs === null) line(x3, y3);
          else for (let k = 0; k < cs.length; k += 6) curve(...cs.slice(k, k + 6));
        }
        lastC = nextC; lastQ = nextQ;
        first = false;
      } while (C !== 'Z' && more());
    }
  } catch { /* keep what was read */ }
  return shape.filter(s => curveCount(s) > 0);
}

// SVG arc (endpoint form) to cubic curves, at most a quarter turn each.
// Returns null for a zero radius (the arc is a straight line then).
export function arcCurves(x1, y1, rx, ry, angle, large, sweep, x2, y2) {
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry) return null;
  const phi = angle * Math.PI / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const xp = cos * dx + sin * dy, yp = -sin * dx + cos * dy;
  const lam = xp * xp / (rx * rx) + yp * yp / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const den = rx * rx * yp * yp + ry * ry * xp * xp;
  let k = Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
  if (large === sweep) k = -k;
  const cxp = k * rx * yp / ry, cyp = -k * ry * xp / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const ux = (xp - cxp) / rx, uy = (yp - cyp) / ry;
  const t0 = ang(1, 0, ux, uy);
  let dt = ang(ux, uy, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / n, h = 4 / 3 * Math.tan(step / 4);
  const at = t => [cx + rx * cos * Math.cos(t) - ry * sin * Math.sin(t), cy + rx * sin * Math.cos(t) + ry * cos * Math.sin(t)];
  const tangent = t => [-rx * cos * Math.sin(t) - ry * sin * Math.cos(t), -rx * sin * Math.sin(t) + ry * cos * Math.cos(t)];
  const out = [];
  for (let j = 0; j < n; j++) {
    const ta = t0 + j * step, tb = ta + step;
    const [ax, ay] = at(ta), [bx, by] = at(tb), [dax, day] = tangent(ta), [dbx, dby] = tangent(tb);
    out.push(ax + h * dax, ay + h * day, bx - h * dbx, by - h * dby, bx, by);
  }
  out[out.length - 2] = x2; out[out.length - 1] = y2;
  return out;
}

// --- the basic shapes, as the browser draws them ----------------------------

const KAPPA = 4 / 3 * (Math.SQRT2 - 1);

// Starts on the right and runs clockwise on screen, like the browser.
export function ellipseShape(cx, cy, rx, ry) {
  if (!(rx > 0 && ry > 0)) return [];
  const kx = KAPPA * rx, ky = KAPPA * ry;
  return [{ closed: true, pts: [
    cx + rx, cy,
    cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry,
    cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy,
    cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry,
    cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy,
  ] }];
}

// rx/ry are clamped to half the side, like the browser does.
export function rectShape(x, y, w, h, rx = 0, ry = rx) {
  if (!(w > 0 && h > 0)) return [];
  rx = Math.min(Math.max(rx, 0), w / 2); ry = Math.min(Math.max(ry, 0), h / 2);
  if (!rx || !ry) return polyShape([x, y, x + w, y, x + w, y + h, x, y + h], true);
  const kx = KAPPA * rx, ky = KAPPA * ry, r = x + w, b = y + h;
  const p = [x + rx, y];
  const corner = (...c) => p.push(...c);
  lineTo(p, r - rx, y); corner(r - rx + kx, y, r, y + ry - ky, r, y + ry);
  lineTo(p, r, b - ry); corner(r, b - ry + ky, r - rx + kx, b, r - rx, b);
  lineTo(p, x + rx, b); corner(x + rx - kx, b, x, b - ry + ky, x, b - ry);
  lineTo(p, x, y + ry); corner(x, y + ry - ky, x + rx - kx, y, x + rx, y);
  return [{ closed: true, pts: p }];
}

// Flat list of corners [x, y, x, y, ...]: polygon (closed) or polyline/line.
export function polyShape(xy, closed) {
  if (xy.length < 4) return [];
  const sub = { closed: false, pts: [xy[0], xy[1]] };
  for (let k = 2; k + 1 < xy.length; k += 2) lineTo(sub.pts, xy[k], xy[k + 1]);
  if (closed) close(sub);
  return [sub];
}

// m = [a, b, c, d, e, f] as in SVG's matrix(): x' = a x + c y + e, y' = b x + d y + f.
export function transformShape(shape, [a, b, c, d, e, f]) {
  return shape.map(s => {
    const p = s.pts.slice();
    for (let k = 0; k < p.length; k += 2) {
      const x = p[k], y = p[k + 1];
      p[k] = a * x + c * y + e; p[k + 1] = b * x + d * y + f;
    }
    return { closed: s.closed, pts: p };
  });
}

export function pathData(shape) {
  const r = v => Math.round(v * 100) / 100;
  return shape.map(({ closed, pts }) => {
    let s = `M${r(pts[0])} ${r(pts[1])}`;
    for (let k = 2; k < pts.length; k += 6) {
      s += `C${r(pts[k])} ${r(pts[k + 1])} ${r(pts[k + 2])} ${r(pts[k + 3])} ${r(pts[k + 4])} ${r(pts[k + 5])}`;
    }
    return closed ? s + 'Z' : s;
  }).join('');
}

// --- alignment ---------------------------------------------------------------

// Rough curve length: mean of chord and control polygon.
function curveLength(p, k) {
  const dist = (i, j) => Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]);
  return (dist(k, k + 6) + dist(k, k + 2) + dist(k + 2, k + 4) + dist(k + 4, k + 6)) / 2;
}

// Splits curve k of p into n pieces of equal parameter length (de Casteljau).
function splitCurve(p, k, n, out) {
  let c = p.slice(k, k + 8);
  for (let j = n; j > 1; j--) {
    const t = 1 / j, L = (a, b) => lerp(a, b, t);
    const ab = [L(c[0], c[2]), L(c[1], c[3])], bc = [L(c[2], c[4]), L(c[3], c[5])], cd = [L(c[4], c[6]), L(c[5], c[7])];
    const abc = [L(ab[0], bc[0]), L(ab[1], bc[1])], bcd = [L(bc[0], cd[0]), L(bc[1], cd[1])];
    const m = [L(abc[0], bcd[0]), L(abc[1], bcd[1])];
    out.push(...ab, ...abc, ...m);
    c = [...m, ...bcd, ...cd, c[6], c[7]];
  }
  out.push(c[2], c[3], c[4], c[5], c[6], c[7]);
}

// Brings a subpath to n curves. Unlike manim (which splits every curve
// equally often), the extra splits go to the longest pieces, so a long side
// gets more points than a short one.
export function refine(sub, n) {
  const have = curveCount(sub);
  if (have >= n) return sub;
  const len = [], parts = [];
  for (let c = 0; c < have; c++) { len.push(curveLength(sub.pts, 6 * c) + 1e-9); parts.push(1); }
  for (let extra = n - have; extra > 0; extra--) {
    let best = 0;
    for (let c = 1; c < have; c++) if (len[c] / parts[c] > len[best] / parts[best]) best = c;
    parts[best]++;
  }
  const out = [sub.pts[0], sub.pts[1]];
  for (let c = 0; c < have; c++) splitCurve(sub.pts, 6 * c, parts[c], out);
  return { closed: sub.closed, pts: out };
}


// How many curves a subpair gets: a common multiple of both counts while
// that stays small (then a triangle meets a circle at matching places and
// the morph stays symmetric), and at least MIN_CURVES for a smooth middle.
const MIN_CURVES = 12, MAX_CURVES = 60;
export function curvesFor(na, nb) {
  const gcd = (x, y) => (y ? gcd(y, x % y) : x);
  const hi = Math.max(na, nb, 1);
  let n = na && nb ? na / gcd(na, nb) * nb : hi;
  if (n > MAX_CURVES) n = hi;
  return n * Math.max(1, Math.ceil(MIN_CURVES / n));
}

const pointSub = (x, y, n, closed) => ({ closed, point: true, pts: Array.from({ length: 2 + 6 * n }, (_, k) => (k % 2 ? y : x)) });

// Box around all points, handles included (so every curve of the shape lies inside).
export function shapeBounds(shape) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { pts } of shape) for (let k = 0; k < pts.length; k += 2) {
    x0 = Math.min(x0, pts[k]); x1 = Math.max(x1, pts[k]);
    y0 = Math.min(y0, pts[k + 1]); y1 = Math.max(y1, pts[k + 1]);
  }
  return { x0, y0, x1, y1 };
}

function center(pts) {
  const b = shapeBounds([{ pts }]);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

// The same subpath, starting at anchor s, optionally run backwards.
function turn(pts, s, back) {
  let q = pts;
  if (back) {
    q = [];
    for (let k = pts.length - 2; k >= 0; k -= 2) q.push(pts[k], pts[k + 1]);
  }
  if (!s) return q;
  const body = q.slice(2);   // 3n points, the last one equals the first anchor
  const cut = 6 * s;
  const r = [...body.slice(cut), ...body.slice(0, cut)];
  return [r[r.length - 2], r[r.length - 1], ...r];
}

// One subpath pair: b runs backwards if back is set, then the closed side
// (b if it is closed, else a) gets the start that lets the points travel
// least. Both sides are compared around their own centre, so where the
// shapes are does not matter.
function match(a, b, back) {
  const bp = back ? turn(b.pts, 0, true) : b.pts;
  const turnA = !b.closed && a.closed;
  const fixed = turnA ? bp : a.pts, free = turnA ? a.pts : bp;
  const [fx, fy] = center(fixed), [gx, gy] = center(free);
  const n = (free.length - 2) / 6;
  let best = free, bestCost = Infinity;
  for (let s = 0; s < (turnA || b.closed ? n : 1); s++) {
    const q = turn(free, s, false);
    let cost = 0;
    for (let k = 0; k < q.length && cost < bestCost; k += 2) {
      cost += ((q[k] - gx) - (fixed[k] - fx)) ** 2 + ((q[k + 1] - gy) - (fixed[k + 1] - fy)) ** 2;
    }
    if (cost < bestCost) { bestCost = cost; best = q; }
  }
  return {
    a: { closed: a.closed, pts: turnA ? best : a.pts },
    b: { closed: b.closed, pts: turnA ? bp : best },
    cost: bestCost,
  };
}

// Two shapes -> two shapes with the same number of subpaths and the same
// number of curves per subpath pair. Subpaths pair up in order; one without
// partner meets a point that sits at the same place relative to the other
// shape's box, so it grows out of (or shrinks into) that spot. Whether B
// runs backwards is decided once for all its subpaths: turning single ones
// around would change which areas a nonzero fill covers (holes would fill).
export function alignShapes(A, B) {
  if (!A.length && !B.length) return [[], []];
  const ba = A.length ? shapeBounds(A) : null, bb = B.length ? shapeBounds(B) : null;
  const place = (sub, from, to) => {
    const [x, y] = center(sub.pts);
    if (!to) return [x, y];
    const fx = from.x1 > from.x0 ? (x - from.x0) / (from.x1 - from.x0) : 0.5;
    const fy = from.y1 > from.y0 ? (y - from.y0) / (from.y1 - from.y0) : 0.5;
    return [lerp(to.x0, to.x1, fx), lerp(to.y0, to.y1, fy)];
  };
  const pairs = [];
  for (let k = 0; k < Math.max(A.length, B.length); k++) {
    const a = A[k], b = B[k];
    const n = curvesFor(a ? curveCount(a) : 0, b ? curveCount(b) : 0);
    pairs.push([
      a ? refine(a, n) : pointSub(...place(b, bb, ba), n, b.closed),
      b ? refine(b, n) : pointSub(...place(a, ba, bb), n, a.closed),
    ]);
  }
  let best = null;
  for (const back of [false, true]) {
    const out = pairs.map(([a, b]) => (a.point || b.point
      ? { a, b: back ? { closed: b.closed, pts: turn(b.pts, 0, true) } : b, cost: 0 }
      : match(a, b, back)));
    const cost = out.reduce((s, m) => s + m.cost, 0);
    if (!best || cost < best.cost) best = { out, cost };
  }
  return [best.out.map(m => m.a), best.out.map(m => m.b)];
}

// t -> shape, for a morph from A to B. The alignment is done once.
export function makeShapeBlend(A, B) {
  const [a, b] = alignShapes(A, B);
  return t => a.map((s, k) => ({
    closed: s.closed && b[k].closed,
    pts: s.pts.map((v, j) => lerp(v, b[k].pts[j], t)),
  }));
}
