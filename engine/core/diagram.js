// Diagrams, DOM-free: grid attributes, box rectangles, arrow routes, label
// positions and the blend between two diagrams for the morph. Grid
// coordinates count cells from the top left corner (fractions allowed);
// everything else is slide pixels relative to the top left corner of the
// <diagram> box.
import { lerp } from './tween.js';
import { gridCeil, gridFloor, gridRound } from './snap.js';

export const SHAPES = ['rect', 'round', 'circle', 'none'];
export const ROUTES = ['straight', 'hv', 'vh'];
export const HEADS = ['end', 'both', 'none'];
export const LOOPS = ['above', 'below', 'left', 'right'];
// A bent arrow or a loop is a polyline of this many points along a circular
// arc, so heads, the morph and the export work on it as on any other route.
export const CURVE_POINTS = 33;
export const MAX_BEND = 1;

function nums(str) {
  const p = String(str ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  return p.length && p.every(Number.isFinite) ? p : null;
}

// "8 4" -> { cols: 8, rows: 4 }; else null.
export function parseGrid(str) {
  const p = nums(str);
  return p && p.length === 2 && p[0] > 0 && p[1] > 0 ? { cols: p[0], rows: p[1] } : null;
}

// Cells of a box: "x y w h", or "x y" for a single cell. null if unusable.
export function parseCells(str) {
  const p = nums(str);
  if (!p || (p.length !== 2 && p.length !== 4)) return null;
  const [x, y, w = 1, h = 1] = p;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

// End of an arrow: the name of a box, or a grid point "x y".
export function parseEnd(str) {
  const s = String(str ?? '').trim();
  if (!s) return null;
  const p = nums(s);
  return p && p.length === 2 ? { point: { x: p[0], y: p[1] } } : { name: s };
}

// Waypoints of an arrow: "x y; x y" (grid points). Unusable pairs are dropped.
export function parseVia(str) {
  return String(str ?? '').split(/[;,]/).map(nums).filter(p => p && p.length === 2).map(([x, y]) => ({ x, y }));
}

// bend="0.25": how far the arrow bulges, as a fraction of its length (the
// height of the arc over the chord). 0 without the attribute, null if it is
// not a number; clamped to +-MAX_BEND (0.5 is a half circle).
export function parseBend(str) {
  const s = String(str ?? '').trim();
  if (!s) return 0;
  const v = Number(s);
  return Number.isFinite(v) ? Math.max(-MAX_BEND, Math.min(MAX_BEND, v)) : null;
}

// Grid size from the content: the smallest whole grid holding every box and point.
export function extent(spec) {
  let cols = 1, rows = 1;
  for (const b of spec.boxes) if (b.cells) { cols = Math.max(cols, b.cells.x + b.cells.w); rows = Math.max(rows, b.cells.y + b.cells.h); }
  for (const a of spec.arrows) {
    for (const p of [a.from?.point, a.to?.point, ...(a.via || [])]) if (p) { cols = Math.max(cols, p.x); rows = Math.max(rows, p.y); }
  }
  return { cols: Math.ceil(cols - 1e-9), rows: Math.ceil(rows - 1e-9) };
}

// Keys pair boxes and arrows across two diagrams for the morph. A box goes by
// its name, else by its text; an arrow by its ends. Repeats get a counter.
function uniqueKeys(list) {
  const seen = new Map();
  return list.map(k => {
    const n = seen.get(k) || 0;
    seen.set(k, n + 1);
    return n ? `${k}#${n}` : k;
  });
}
export const boxKeys = boxes => uniqueKeys(boxes.map(b => (b.name ? 'n:' + b.name : 't:' + (b.text || ''))));
const endKey = e => (!e ? '?' : e.name ?? `${e.point.x},${e.point.y}`);
export const arrowKeys = arrows => uniqueKeys(arrows.map(a => endKey(a.from) + '>' + endKey(a.to)));

// --- Layout ------------------------------------------------------------------

// spec: { grid, boxes: [{ name, text, cells, shape }],
//         arrows: [{ from, to, via, route, bend, loop, head, flip, label: { w, h } | null }] }
// The grid is scaled uniformly into the element (w x h) and centred. Boxes
// keep a gutter to the cell lines, so neighbours do not touch.
// snap (core/snap.js, a skin's drawing grid): a cell is a whole number of
// grid steps, the diagram's origin and every box edge lie on grid lines and
// the gutter is one step (none for cells under four steps).
export function layoutDiagram(spec, size, { gap = 10, snap = null } = {}) {
  const grid = spec.grid || extent(spec);
  let u = Math.min(size.w / grid.cols, size.h / grid.rows);
  let ox = (size.w - grid.cols * u) / 2, oy = (size.h - grid.rows * u) / 2;
  let g = Math.min(u * 0.1, 20);
  const S = snap?.step;
  if (snap && u >= S) {
    u = Math.floor(u / S + 1e-6) * S;
    const fit = (ideal, room, o) => {
      const lo = gridCeil(0, S, o), hi = gridFloor(room, S, o);
      return lo <= hi ? Math.min(hi, Math.max(lo, gridRound(ideal, S, o))) : ideal;
    };
    ox = fit((size.w - grid.cols * u) / 2, size.w - grid.cols * u, snap.x);
    oy = fit((size.h - grid.rows * u) / 2, size.h - grid.rows * u, snap.y);
    g = u >= 4 * S ? S : 0;
  }
  const toPx = p => ({ x: ox + p.x * u, y: oy + p.y * u });
  // Box edges: on a grid, rounded to its lines (fractional cells too).
  const edge = (v, o) => (snap ? gridRound(v, S, o) : v);

  const boxes = new Map(), byName = new Map();
  boxKeys(spec.boxes).forEach((key, i) => {
    const b = spec.boxes[i];
    if (!b.cells) return;
    const c = b.cells;
    const x0 = edge(ox + c.x * u + g, snap?.x), y0 = edge(oy + c.y * u + g, snap?.y);
    const x1 = edge(ox + (c.x + c.w) * u - g, snap?.x), y1 = edge(oy + (c.y + c.h) * u - g, snap?.y);
    const rect = { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0),
      shape: SHAPES.includes(b.shape) ? b.shape : 'rect', index: i };
    boxes.set(key, rect);
    if (b.name && !byName.has(b.name)) byName.set(b.name, key);
  });

  const arrows = [];
  arrowKeys(spec.arrows).forEach((key, i) => {
    const a = spec.arrows[i];
    // An end is a box (by key, so the morph can follow it) or a fixed point.
    const end = e => {
      if (e?.point) return { rect: { ...toPx(e.point), w: 0, h: 0, shape: 'none' } };
      const k = e && byName.get(e.name);
      return k ? { box: k } : null;
    };
    const ends = [end(a.from), end(a.to)];
    if (!ends[0] || !ends[1]) return;
    // from and to the same box: a loop, above the box unless loop= says otherwise.
    const self = !!ends[0].box && ends[0].box === ends[1].box;
    const arrow = { key, index: i, ends, via: (a.via || []).map(toPx), route: ROUTES.includes(a.route) ? a.route : 'straight',
      bend: Number(a.bend) || 0, loop: self ? (LOOPS.includes(a.loop) ? a.loop : 'above') : null,
      head: HEADS.includes(a.head) ? a.head : 'end', flip: !!a.flip, label: a.label || null, gap, unit: u };
    placeArrow(arrow, k => boxes.get(k));
    arrows.push(arrow);
  });
  spreadArrows(arrows, k => boxes.get(k));

  return { grid, unit: u, origin: { x: ox, y: oy }, gutter: g, size, boxes, arrows };
}

// Route and label position of an arrow, given where its boxes are. A loop
// wins over everything else, via over bend, bend over route.
function placeArrow(arrow, rectOf, shift = { x: 0, y: 0 }) {
  const [a, b] = arrow.ends.map(e => (e.box ? rectOf(e.box) : moved(e.rect, shift)));
  const via = (arrow.via || []).map(p => moved(p, shift));
  const curve = arrow.loop ? loopRoute(a, arrow.loop, arrow.gap, 0.36 * (arrow.unit || 0)) : arrow.bend && !via.length ? bendRoute(a, b, arrow.bend, arrow.gap) : null;
  arrow.curved = !!curve;
  if (curve) {
    arrow.points = curve.points;
    // The label sits beyond the apex, on the outer side; flip: on the inner
    // side of a bent arrow, in the middle of a loop.
    arrow.at = !arrow.label ? null : arrow.flip && arrow.loop ? { ...curve.center }
      : beside(curve.apex, arrow.flip ? { x: -curve.out.x, y: -curve.out.y } : curve.out, arrow.label);
    return arrow;
  }
  arrow.points = route(a, b, arrow.route, arrow.gap, via);
  arrow.at = arrow.label ? labelAt(arrow.points, arrow.label, { flip: arrow.flip }) : null;
  return arrow;
}

const moved = (r, d) => ({ ...r, x: r.x + d.x, y: r.y + d.y });

// --- Routes ------------------------------------------------------------------

const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const inside = (r, p) => r.w > 0 && r.h > 0 && p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
// Inside the outline of the shape (the ellipse of a circle, else the rectangle).
function within(r, p) {
  if (r.shape !== 'circle') return inside(r, p);
  if (!(r.w > 0 && r.h > 0)) return false;
  const c = center(r), x = (p.x - c.x) / (r.w / 2), y = (p.y - c.y) / (r.h / 2);
  return x * x + y * y < 1;
}

// Distance from p (inside shape r) along the unit direction d to the outline.
export function exitDistance(r, p, d) {
  if (!r.w && !r.h) return 0;
  if (r.shape === 'circle') {
    const c = center(r), rx = r.w / 2, ry = r.h / 2;
    const px = (p.x - c.x) / rx, py = (p.y - c.y) / ry, dx = d.x / rx, dy = d.y / ry;
    const A = dx * dx + dy * dy, B = 2 * (px * dx + py * dy), C = px * px + py * py - 1;
    const disc = B * B - 4 * A * C;
    return disc < 0 || !A ? 0 : Math.max(0, (-B + Math.sqrt(disc)) / (2 * A));
  }
  let t = Infinity;
  if (d.x > 1e-9) t = Math.min(t, (r.x + r.w - p.x) / d.x);
  if (d.x < -1e-9) t = Math.min(t, (r.x - p.x) / d.x);
  if (d.y > 1e-9) t = Math.min(t, (r.y + r.h - p.y) / d.y);
  if (d.y < -1e-9) t = Math.min(t, (r.y - p.y) / d.y);
  return Number.isFinite(t) ? Math.max(0, t) : 0;
}

// Where the line from p towards q leaves shape r, plus a small gap.
function leave(r, p, q, gap) {
  const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
  if (!len) return { ...p };
  const d = { x: dx / len, y: dy / len };
  const t = exitDistance(r, p, d) + (r.w || r.h ? gap : 0);
  return { x: p.x + d.x * t, y: p.y + d.y * t };
}

// Polyline from tail to tip between two shapes (a point is a shape of size 0).
//   straight: side by side (rows overlap) a level line through the middle of
//             the overlap, stacked a plumb line, otherwise centre to centre;
//   hv / vh:  one bend, first horizontal then vertical, or the other way;
//   via:      through the given points, whatever the kind.
export function route(a, b, kind = 'straight', gap = 10, via = []) {
  const ca = center(a), cb = center(b);
  if (via.length) return [leave(a, ca, via[0], gap), ...via.map(p => ({ ...p })), leave(b, cb, via.at(-1), gap)];
  if (kind === 'hv' || kind === 'vh') {
    const corner = kind === 'hv' ? { x: cb.x, y: ca.y } : { x: ca.x, y: cb.y };
    const bent = Math.abs(ca.x - cb.x) > 1e-6 && Math.abs(ca.y - cb.y) > 1e-6;
    if (bent && !inside(a, corner) && !inside(b, corner)) return [leave(a, ca, corner, gap), corner, leave(b, cb, corner, gap)];
  }
  const [pa, pb] = anchors(a, b);
  return [leave(a, pa, pb, gap), leave(b, pb, pa, gap)];
}

// The points inside both shapes that a straight arrow runs between: the
// centres, moved onto a level (or plumb) line when the shapes sit side by
// side (or one above the other).
function anchors(a, b) {
  const ca = center(a), cb = center(b);
  const oy0 = Math.max(a.y, b.y), oy1 = Math.min(a.y + a.h, b.y + b.h);
  const ox0 = Math.max(a.x, b.x), ox1 = Math.min(a.x + a.w, b.x + b.w);
  const apartX = b.x >= a.x + a.w || a.x >= b.x + b.w, apartY = b.y >= a.y + a.h || a.y >= b.y + b.h;
  if (apartX && oy1 >= oy0) { const y = (oy0 + oy1) / 2; return [{ x: ca.x, y }, { x: cb.x, y }]; }
  if (apartY && ox1 >= ox0) { const x = (ox0 + ox1) / 2; return [{ x, y: ca.y }, { x, y: cb.y }]; }
  return [ca, cb];
}

// --- Curves ------------------------------------------------------------------

// A bent arrow: the circular arc over the chord between the anchors of a
// straight arrow, its apex bend * chord length away from the chord. Positive
// bends to the left of the direction of travel (upwards for an arrow running
// to the right), so the two arrows a -> b and b -> a with the same bend form
// a lens. The arc is cut where it crosses the outlines, plus the gap.
// Returns { points, apex, out } (out: unit vector to the outer side at the
// apex), or null when the ends coincide or the bend is 0.
// ends: the two points to run between instead of the anchors (spreadArrows).
export function bendRoute(a, b, bend, gap = 10, n = CURVE_POINTS, ends = null) {
  const [pa, pb] = ends || anchors(a, b);
  const dx = pb.x - pa.x, dy = pb.y - pa.y, c = Math.hypot(dx, dy);
  const s = Math.max(-MAX_BEND, Math.min(MAX_BEND, bend)) * c;
  if (c < 1e-6 || Math.abs(s) < 1e-6) return null;
  const left = { x: dy / c, y: -dx / c };
  const R = (c * c / 4 + s * s) / (2 * Math.abs(s)), k = s - Math.sign(s) * R;
  const O = { x: (pa.x + pb.x) / 2 + left.x * k, y: (pa.y + pb.y) / 2 + left.y * k };
  const a0 = Math.atan2(pa.y - O.y, pa.x - O.x);
  // On the screen y points down, so a bulge to the left of the direction of
  // travel is a turn clockwise in these coordinates (a growing angle).
  const sweep = 4 * Math.atan(2 * Math.abs(s) / c) * Math.sign(s);
  return cutArc(O, R, a0, sweep, a, b, gap, n);
}

// A loop from a box back to itself: a circle outside the box on the given
// side, dipping into the outline; drawn clockwise (for a loop above: out on
// the left, back in on the right). Its radius follows the box (0.3 of its
// shorter side) and is at least minR (layoutDiagram: 0.36 grid cells), so a
// loop on a flat box still has room for its head.
// Returns { points, apex, out, center }.
export function loopRoute(r, side = 'above', gap = 10, minR = 0, n = CURVE_POINTS) {
  const dir = { above: { x: 0, y: -1 }, below: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[side] || { x: 0, y: -1 };
  const c = center(r), R = Math.max(0.3 * Math.min(r.w, r.h), minR) || 24;
  const d = exitDistance(r, c, dir) + 0.55 * R;
  const O = { x: c.x + dir.x * d, y: c.y + dir.y * d };
  // Starts at the point of the circle deepest inside the box.
  return cutArc(O, R, Math.atan2(-dir.y, -dir.x), 2 * Math.PI, r, r, gap, n);
}

// n points along the arc around O (radius R, from angle a0 over sweep),
// without the parts inside shape a at its start and shape b at its end, and
// without a gap in front of each.
function cutArc(O, R, a0, sweep, a, b, gap, n) {
  const at = t => ({ x: O.x + R * Math.cos(a0 + sweep * t), y: O.y + R * Math.sin(a0 + sweep * t) });
  const len = R * Math.abs(sweep);
  let t0 = leaveAt(at, a, 0, 1), t1 = leaveAt(at, b, 1, 0);
  if (a.w || a.h) t0 += gap / len;
  if (b.w || b.h) t1 -= gap / len;
  if (t1 < t0) t0 = t1 = (t0 + t1) / 2;
  const points = Array.from({ length: n }, (_, i) => at(t0 + (t1 - t0) * i / (n - 1)));
  const apex = at((t0 + t1) / 2);
  return { points, apex, out: { x: (apex.x - O.x) / R, y: (apex.y - O.y) / R }, center: O };
}

// The parameter at which the curve, followed from `from` towards `to`, leaves shape r.
function leaveAt(at, r, from, to) {
  if (!within(r, at(from))) return from;
  const N = 64;
  let lo = from;
  for (let i = 1; i <= N; i++) {
    let hi = from + (to - from) * i / N;
    if (within(r, at(hi))) { lo = hi; continue; }
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (within(r, at(m))) lo = m; else hi = m; }
    return hi;
  }
  return to;
}

// --- Several arrows on one side ------------------------------------------------

// Runs after every arrow is routed on its own. Where two or more arrows to
// different counterparts dock on the same side of a box and all of them leave
// it (or all of them arrive), they are spread evenly over that edge, in the
// order of their counterparts, so they do not cross; each stays a straight
// line or its bend. A side with arrows in both directions keeps the rule of a
// single arrow, and so does a side with one arrow. Only straight or bent
// arrows between two different boxes take part: via, route hv/vh, a loop or an
// end on a grid point is an explicit choice and is left alone.
// rectOf(boxKey) -> rect. Mutates points, at and curved of the arrows it moves.

// Local frame of a side: n points out of the box, t along the edge.
const FRAMES = {
  right: { n: { x: 1, y: 0 }, t: { x: 0, y: 1 } },
  left: { n: { x: -1, y: 0 }, t: { x: 0, y: 1 } },
  bottom: { n: { x: 0, y: 1 }, t: { x: 1, y: 0 } },
  top: { n: { x: 0, y: -1 }, t: { x: 1, y: 0 } },
};
const dot = (p, d) => p.x * d.x + p.y * d.y;
const toXY = (F, u, v) => ({ x: u * F.n.x + v * F.t.x, y: u * F.n.y + v * F.t.y });

// u and v ranges of a rect in a frame, and its centre.
function local(r, F) {
  const us = [r.x * F.n.x + r.y * F.n.y, (r.x + r.w) * F.n.x + (r.y + r.h) * F.n.y];
  const vs = [r.x * F.t.x + r.y * F.t.y, (r.x + r.w) * F.t.x + (r.y + r.h) * F.t.y];
  const c = center(r);
  return { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs), cu: dot(c, F.n), cv: dot(c, F.t) };
}

// The side of box r through which the line from p towards q leaves it, with
// the box's proportions taken out (a flat box is left through its long side
// when the counterpart is above it).
function sideOf(r, p, q) {
  const c = center(r), e = leave(r, p, q, 0);
  const dx = (e.x - c.x) / (r.w / 2 || 1), dy = (e.y - c.y) / (r.h / 2 || 1);
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
}

// Point on the outline of r on the given side at edge coordinate v.
function edgePoint(r, side, v) {
  const F = FRAMES[side], L = local(r, F);
  let u = L.u1;
  if (r.shape === 'circle') {
    const ru = (L.u1 - L.u0) / 2, rv = (L.v1 - L.v0) / 2 || 1, k = (v - L.cv) / rv;
    u = L.cu + ru * Math.sqrt(Math.max(0, 1 - k * k));
  }
  return toXY(F, u, v);
}

// Slot range along an edge: the whole edge, the middle 60 % on an ellipse.
function slotRange(r, side) {
  const L = local(r, FRAMES[side]);
  if (r.shape === 'circle') { const h = (L.v1 - L.v0) / 2 * 0.6; return [L.cv - h, L.cv + h]; }
  return [L.v0, L.v1];
}

const isBox = r => !!r && r.w > 0 && r.h > 0;
export const spreads = a => !a.loop && !(a.via && a.via.length) && a.route === 'straight'
  && !!a.ends[0].box && !!a.ends[1].box && a.ends[0].box !== a.ends[1].box;

export function spreadArrows(arrows, rectOf) {
  // 1. Every arrow end on a box, with the side it leaves through by itself.
  const byBox = new Map();
  for (const a of arrows) {
    if (!spreads(a)) continue;
    const R = a.ends.map(e => rectOf(e.box));
    if (!isBox(R[0]) || !isBox(R[1])) continue;
    const [pa, pb] = anchors(R[0], R[1]);
    [0, 1].forEach(i => {
      const box = a.ends[i].box, p = i ? pb : pa, q = i ? pa : pb;
      const end = { arrow: a, i, box, r: R[i], other: R[1 - i], otherKey: a.ends[1 - i].box, side: sideOf(R[i], p, q) };
      if (!byBox.has(box)) byBox.set(box, []);
      byBox.get(box).push(end);
    });
  }
  // 2. Per box and direction (i = 0 leaves, i = 1 arrives): the side most
  //    counterparts lie on also takes the ends whose counterparts lie beyond
  //    that edge. Then per side, if every end on it runs the same way and
  //    there are two or more counterparts: slots over the edge in the order of
  //    the counterparts (their angle seen from the middle of the edge).
  const slots = new Map();   // arrow -> [slot of end 0, slot of end 1]
  for (const ends of byBox.values()) {
    for (const i of [0, 1]) {
      const mine = ends.filter(e => e.i === i), count = {};
      for (const e of mine) (count[e.side] ||= new Set()).add(e.otherKey);
      const major = Object.keys(count).sort((x, y) => count[y].size - count[x].size)[0];
      if (!major || count[major].size < 2) continue;
      const F = FRAMES[major], L = local(mine[0].r, F);
      for (const e of mine) if (e.side !== major && dot(center(e.other), F.n) > L.u1) e.side = major;
    }
    for (const side of Object.keys(FRAMES)) {
      const list = ends.filter(e => e.side === side);
      if (new Set(list.map(e => e.i)).size !== 1) continue;
      const keys = [...new Set(list.map(e => e.otherKey))];
      if (keys.length < 2) continue;
      const F = FRAMES[side], r = list[0].r, L = local(r, F);
      const angle = k => {
        const o = center(list.find(e => e.otherKey === k).other);
        return Math.atan2(dot(o, F.t) - L.cv, dot(o, F.n) - L.u1);
      };
      keys.sort((x, y) => angle(x) - angle(y));
      const [v0, v1] = slotRange(r, side);
      const at = new Map(keys.map((k, j) => [k, v0 + (j + 1) / (keys.length + 1) * (v1 - v0)]));
      for (const e of list) {
        if (!slots.has(e.arrow)) slots.set(e.arrow, [null, null]);
        slots.get(e.arrow)[e.i] = { side, v: at.get(e.otherKey) };
      }
    }
  }
  // 3. Re-route the arrows with a slot at one end or both.
  for (const [a, S] of slots) placeSpread(a, a.ends.map(e => rectOf(e.box)), S);
}

// Inner point of end i: its slot on the edge; else a level (plumb) line onto
// the other end's slot if this box spans it; else the centre.
function slotAnchor(R, S, i) {
  const s = S[i], r = R[i];
  if (s) return edgePoint(r, s.side, s.v);
  const t = S[1 - i];
  if (t) {
    const F = FRAMES[t.side], L = local(r, F), Lt = local(R[1 - i], F);
    if (L.u0 >= Lt.u1 && t.v > L.v0 && t.v < L.v1) return toXY(F, L.cu, t.v);
  }
  return center(r);
}

function placeSpread(a, R, S) {
  const pa = slotAnchor(R, S, 0), pb = slotAnchor(R, S, 1);
  if (a.bend) {
    const c = bendRoute(R[0], R[1], a.bend, a.gap, undefined, [pa, pb]);
    if (c) {
      a.curved = true;
      a.points = c.points;
      a.at = a.label ? beside(c.apex, a.flip ? { x: -c.out.x, y: -c.out.y } : c.out, a.label) : null;
      return;
    }
  }
  // A slot sits on the outline already: the gap goes along the line.
  const out = (i, p, q) => {
    if (!S[i]) return leave(R[i], p, q, a.gap);
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
    return { x: p.x + dx / len * a.gap, y: p.y + dy / len * a.gap };
  };
  a.curved = false;
  a.points = [out(0, pa, pb), out(1, pb, pa)];
  a.at = a.label ? labelAt(a.points, a.label, { flip: a.flip }) : null;
}

const f = v => Math.round(v * 10) / 10;

// SVG path data: the line and the filled heads. The line stops inside each
// head, so the stroke does not blunt the tip. A head is as long as size, or
// 0.6 of the run it sits on if that is shorter: the last segment of an elbow,
// the whole of a curve (a polyline without a corner). On a curve the head
// points along the chord over its own length, so it does not look kinked.
export function arrowPaths(points, head = 'end', size = 24) {
  let pts = points.map(p => ({ ...p }));
  const heads = [];
  const tip = () => {
    const run = lastRun(pts);
    if (!run) return;
    const L = Math.min(size, run * 0.6), W = L * 0.42;
    const p = pts.at(-1), q = backAlong(pts, L).point;
    const dx = p.x - q.x, dy = p.y - q.y, len = Math.hypot(dx, dy);
    if (!len) return;
    const ux = dx / len, uy = dy / len;
    const bx = p.x - ux * L, by = p.y - uy * L;
    heads.push(`M${f(p.x)} ${f(p.y)}L${f(bx - uy * W)} ${f(by + ux * W)}L${f(bx + uy * W)} ${f(by - ux * W)}Z`);
    const cut = backAlong(pts, L * 0.7);
    pts = [...pts.slice(0, cut.index + 1), cut.point];
  };
  if (points.length > 1 && (head === 'end' || head === 'both')) tip();
  if (points.length > 1 && head === 'both') { pts.reverse(); tip(); pts.reverse(); }
  return { line: 'M' + pts.map(p => `${f(p.x)} ${f(p.y)}`).join('L'), heads };
}

// Length of the polyline from its end back to the last corner (a turn of
// more than 30 degrees), or to its start.
function lastRun(pts) {
  let run = 0, ux = 0, uy = 0;
  for (let i = pts.length - 1; i > 0; i--) {
    const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y, len = Math.hypot(dx, dy);
    if (!len) continue;
    if (run && (dx * ux + dy * uy) / len < 0.866) break;
    run += len; ux = dx / len; uy = dy / len;
  }
  return run;
}

// The point d back along the polyline from its end (its start if the line
// is shorter), and the index of the last point before it.
function backAlong(pts, d) {
  for (let i = pts.length - 1; i > 0; i--) {
    const p = pts[i], q = pts[i - 1], len = Math.hypot(p.x - q.x, p.y - q.y);
    if (len >= d && len > 0) return { index: i - 1, point: { x: p.x + (q.x - p.x) * d / len, y: p.y + (q.y - p.y) * d / len } };
    d -= len;
  }
  return { index: 0, point: { ...pts[0] } };
}

// Fractions refer to distance, including all legs and sampled arcs.
export function pathDots(points, fractions) {
  if (!fractions.length || !points.length) return [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return fractions.map(t => backAlong(points, length * (1 - t)).point);
}

export function parseDots(value) {
  if (value == null) return [];
  const p = nums(value);
  return p && p.every(t => t >= 0 && t <= 1) ? p : null;
}

// Cells are read left to right. State zero precedes the first input.
export function diagramWalk(walk, tape, step, boxes, arrows) {
  if (walk == null && tape == null && step == null) return null;
  const words = s => (s || '').trim().split(/\s+/).filter(Boolean);
  const names = words(walk), cells = words(tape), n = Number(step ?? 0);
  if (!cells.length || names.length !== cells.length + 1)
    return { error: 'give one box name for the start and one per tape entry' };
  if (!Number.isInteger(n) || n < 0 || n > cells.length || step?.trim() === '')
    return { error: 'step must be an integer from 0 to ' + cells.length };
  const edges = [];
  for (const [i, name] of names.entries()) {
    if (boxes.filter(b => b.name === name && b.cells).length !== 1)
      return { error: 'expected one placed box named ' + name };
    if (!i) continue;
    const prev = names[i - 1];
    const matches = arrows.filter(a => a.from?.name === prev && a.to?.name === name);
    if (matches.length !== 1) return { error: 'expected one arrow from ' + prev + ' to ' + name };
    edges.push(arrows.indexOf(matches[0]));
  }
  return { names, cells, edges, step: n, here: 'n:' + names[n] };
}

// Always use the authored edge, including when both directions exist.
export function walkMove(a, b) {
  if (!a || !b || Math.abs(a.step - b.step) !== 1 ||
      a.names.join(' ') !== b.names.join(' ') || a.cells.join(' ') !== b.cells.join(' ')) return null;
  return { index: a.edges[Math.min(a.step, b.step)], reverse: a.step > b.step };
}

// Centre of a label of size {w, h} that sits beside point p in the unit
// direction n, just clear of it.
function beside(p, n, size, gap = 12) {
  const off = gap + Math.abs(n.x) * size.w / 2 + Math.abs(n.y) * size.h / 2;
  return { x: p.x + n.x * off, y: p.y + n.y * off };
}

// Centre of a label of size {w, h} next to the longest segment: above a
// level segment, right of a plumb one, just clear of the line. flip: the
// other side.
export function labelAt(points, size, { flip = false, gap = 12 } = {}) {
  let k = 0, best = -1;
  for (let i = 0; i + 1 < points.length; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    if (len > best) { best = len; k = i; }
  }
  const p = points[k], q = points[k + 1] || p;
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const d = { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  let n = { x: d.y, y: -d.x };
  const plumb = Math.abs(d.y) > Math.abs(d.x);
  if (plumb ? n.x < 0 : n.y > 0) n = { x: -n.x, y: -n.y };
  if (flip) n = { x: -n.x, y: -n.y };
  return beside(mid, n, size, gap);
}

// --- Morph -------------------------------------------------------------------

// Blend between two diagram layouts. oa, ob: where each diagram sits in the
// common frame. Boxes on both sides glide; boxes on one side fade. An arrow
// on both sides has its points interpolated (a route with fewer points is
// padded first, so a straight line bends smoothly into an elbow; next to a
// curve it gets the curve's number of points, spread evenly, so it bends
// smoothly into the arc); an arrow on one side is routed afresh every frame
// between the gliding boxes, together with the other arrows of its side (so
// spreadArrows treats it as on its own slide), and stays attached while it
// fades in or out.
// Returns e => { boxes: [{ key, rect, a, b, alpha }], arrows: [{ key, points, at, a, b, alpha }] }
// where a / b are the layout entries of each side (or undefined).
export function makeDiagramBlend(A, B, oa, ob) {
  const keys = [...A.boxes.keys(), ...[...B.boxes.keys()].filter(k => !A.boxes.has(k))];
  const arrowsA = new Map(A.arrows.map(x => [x.key, x])), arrowsB = new Map(B.arrows.map(x => [x.key, x]));
  const arrowKeysAll = [...arrowsA.keys(), ...[...arrowsB.keys()].filter(k => !arrowsA.has(k))];

  return e => {
    const rects = new Map(), boxes = [], done = new Map();
    // All arrows of one side between the boxes of this frame (once per frame and side).
    const fresh = (L, shift, side) => {
      if (!done.has(side)) {
        const list = L.arrows.map(x => placeArrow({ ...x }, k => rects.get(k), shift));
        spreadArrows(list, k => rects.get(k));
        done.set(side, new Map(list.map(x => [x.key, x])));
      }
      return done.get(side);
    };
    for (const key of keys) {
      const a = A.boxes.get(key), b = B.boxes.get(key);
      const ra = a && moved(a, oa), rb = b && moved(b, ob);
      const rect = ra && rb
        ? { x: lerp(ra.x, rb.x, e), y: lerp(ra.y, rb.y, e), w: lerp(ra.w, rb.w, e), h: lerp(ra.h, rb.h, e), shape: e < 0.5 ? ra.shape : rb.shape }
        : ra || rb;
      rects.set(key, rect);
      boxes.push({ key, rect, a, b, alpha: a && b ? 1 : a ? 1 - e : e });
    }
    const arrows = [];
    for (const key of arrowKeysAll) {
      const a = arrowsA.get(key), b = arrowsB.get(key);
      if (a && b) {
        const n = Math.max(a.points.length, b.points.length);
        const pad = a.curved || b.curved ? spreadPoints : padPoints;
        const pa = pad(a.points, n).map(p => moved(p, oa)), pb = pad(b.points, n).map(p => moved(p, ob));
        const points = pa.map((p, i) => ({ x: lerp(p.x, pb[i].x, e), y: lerp(p.y, pb[i].y, e) }));
        // A label on one side only stays at its place and fades with its side.
        const at = a.at && b.at ? { x: lerp(a.at.x + oa.x, b.at.x + ob.x, e), y: lerp(a.at.y + oa.y, b.at.y + ob.y, e) }
          : a.at ? moved(a.at, oa) : b.at ? moved(b.at, ob) : null;
        arrows.push({ key, points, at, a, b, alpha: 1 });
        continue;
      }
      // Routed afresh, together with the other arrows of its side, so it is
      // spread as on its own slide; ends at fixed points belong to that side.
      const r = (a ? fresh(A, oa, 'a') : fresh(B, ob, 'b')).get(key);
      arrows.push({ key, points: r.points, at: r.at, a, b, alpha: a ? 1 - e : e });
    }
    return { boxes, arrows };
  };
}

// The polyline with n points: the longest segment is split in half until
// there are enough. The shape stays the same.
export function padPoints(points, n) {
  const out = points.map(p => ({ ...p }));
  while (out.length < n && out.length > 1) {
    let k = 0, best = -1;
    for (let i = 0; i + 1 < out.length; i++) {
      const len = Math.hypot(out[i + 1].x - out[i].x, out[i + 1].y - out[i].y);
      if (len > best) { best = len; k = i; }
    }
    out.splice(k + 1, 0, { x: (out[k].x + out[k + 1].x) / 2, y: (out[k].y + out[k + 1].y) / 2 });
  }
  return out;
}

// The polyline with n points, spread evenly: every corner stays, and each
// segment gets its share of the extra points by its length, at equal steps.
// The partner of a sampled curve in the morph. The shape stays the same.
export function spreadPoints(points, n) {
  const segs = points.length - 1, extra = n - points.length;
  if (segs < 1 || extra <= 0) return points.map(p => ({ ...p }));
  const lens = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  const total = lens.reduce((x, y) => x + y, 0) || 1;
  const share = lens.map(l => extra * l / total), add = share.map(Math.floor);
  const rest = share.map((v, i) => [v - add[i], i]).sort((x, y) => y[0] - x[0] || x[1] - y[1]);
  for (let k = 0, left = extra - add.reduce((x, y) => x + y, 0); k < left; k++) add[rest[k][1]]++;
  const out = [{ ...points[0] }];
  for (let i = 0; i < segs; i++) {
    const p = points[i], q = points[i + 1];
    for (let j = 1; j <= add[i]; j++) { const t = j / (add[i] + 1); out.push({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) }); }
    out.push({ ...q });
  }
  return out;
}
