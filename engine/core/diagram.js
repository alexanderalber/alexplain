// Diagrams, DOM-free: grid attributes, box rectangles, arrow routes, label
// positions and the blend between two diagrams for the morph. Grid
// coordinates count cells from the top left corner (fractions allowed);
// everything else is slide pixels relative to the top left corner of the
// <diagram> box.
import { lerp } from './tween.js';

export const SHAPES = ['rect', 'round', 'circle', 'none'];
export const ROUTES = ['straight', 'hv', 'vh'];
export const HEADS = ['end', 'both', 'none'];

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
//         arrows: [{ from, to, via, route, head, flip, label: { w, h } | null }] }
// The grid is scaled uniformly into the element (w x h) and centred. Boxes
// keep a gutter to the cell lines, so neighbours do not touch.
export function layoutDiagram(spec, size, { gap = 10 } = {}) {
  const grid = spec.grid || extent(spec);
  const u = Math.min(size.w / grid.cols, size.h / grid.rows);
  const ox = (size.w - grid.cols * u) / 2, oy = (size.h - grid.rows * u) / 2;
  const g = Math.min(u * 0.1, 20);
  const toPx = p => ({ x: ox + p.x * u, y: oy + p.y * u });

  const boxes = new Map(), byName = new Map();
  boxKeys(spec.boxes).forEach((key, i) => {
    const b = spec.boxes[i];
    if (!b.cells) return;
    const c = b.cells;
    const rect = { x: ox + c.x * u + g, y: oy + c.y * u + g, w: Math.max(0, c.w * u - 2 * g), h: Math.max(0, c.h * u - 2 * g),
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
    const arrow = { key, index: i, ends, via: (a.via || []).map(toPx), route: ROUTES.includes(a.route) ? a.route : 'straight',
      head: HEADS.includes(a.head) ? a.head : 'end', flip: !!a.flip, label: a.label || null, gap };
    placeArrow(arrow, k => boxes.get(k));
    arrows.push(arrow);
  });

  return { grid, unit: u, origin: { x: ox, y: oy }, gutter: g, size, boxes, arrows };
}

// Route and label position of an arrow, given where its boxes are.
function placeArrow(arrow, rectOf, shift = { x: 0, y: 0 }) {
  const [a, b] = arrow.ends.map(e => (e.box ? rectOf(e.box) : moved(e.rect, shift)));
  arrow.points = route(a, b, arrow.route, arrow.gap, (arrow.via || []).map(p => moved(p, shift)));
  arrow.at = arrow.label ? labelAt(arrow.points, arrow.label, { flip: arrow.flip }) : null;
  return arrow;
}

const moved = (r, d) => ({ ...r, x: r.x + d.x, y: r.y + d.y });

// --- Routes ------------------------------------------------------------------

const center = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const inside = (r, p) => r.w > 0 && r.h > 0 && p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;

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
  const oy0 = Math.max(a.y, b.y), oy1 = Math.min(a.y + a.h, b.y + b.h);
  const ox0 = Math.max(a.x, b.x), ox1 = Math.min(a.x + a.w, b.x + b.w);
  const apartX = b.x >= a.x + a.w || a.x >= b.x + b.w, apartY = b.y >= a.y + a.h || a.y >= b.y + b.h;
  let pa = ca, pb = cb;
  if (apartX && oy1 >= oy0) { const y = (oy0 + oy1) / 2; pa = { x: ca.x, y }; pb = { x: cb.x, y }; }
  else if (apartY && ox1 >= ox0) { const x = (ox0 + ox1) / 2; pa = { x, y: ca.y }; pb = { x, y: cb.y }; }
  return [leave(a, pa, pb, gap), leave(b, pb, pa, gap)];
}

const f = v => Math.round(v * 10) / 10;

// SVG path data: the line and the filled heads. The line stops inside each
// head, so the stroke does not blunt the tip.
export function arrowPaths(points, head = 'end', size = 24) {
  const pts = points.map(p => ({ ...p }));
  const heads = [];
  const tip = (i, j) => {
    const p = pts[i], q = pts[j], dx = p.x - q.x, dy = p.y - q.y, len = Math.hypot(dx, dy);
    if (!len) return;
    const ux = dx / len, uy = dy / len, L = Math.min(size, len * 0.6), W = L * 0.42;
    const bx = p.x - ux * L, by = p.y - uy * L;
    heads.push(`M${f(p.x)} ${f(p.y)}L${f(bx - uy * W)} ${f(by + ux * W)}L${f(bx + uy * W)} ${f(by - ux * W)}Z`);
    pts[i] = { x: p.x - ux * L * 0.7, y: p.y - uy * L * 0.7 };
  };
  if (points.length > 1 && (head === 'end' || head === 'both')) tip(pts.length - 1, pts.length - 2);
  if (points.length > 1 && head === 'both') tip(0, 1);
  return { line: 'M' + pts.map(p => `${f(p.x)} ${f(p.y)}`).join('L'), heads };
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
  const off = gap + Math.abs(n.x) * size.w / 2 + Math.abs(n.y) * size.h / 2;
  return { x: mid.x + n.x * off, y: mid.y + n.y * off };
}

// --- Morph -------------------------------------------------------------------

// Blend between two diagram layouts. oa, ob: where each diagram sits in the
// common frame. Boxes on both sides glide; boxes on one side fade. An arrow
// on both sides has its points interpolated (a route with fewer points is
// padded first, so a straight line bends smoothly into an elbow); an arrow on
// one side is routed afresh every frame between the gliding boxes, so it
// stays attached while it fades in or out.
// Returns e => { boxes: [{ key, rect, a, b, alpha }], arrows: [{ key, points, at, a, b, alpha }] }
// where a / b are the layout entries of each side (or undefined).
export function makeDiagramBlend(A, B, oa, ob) {
  const keys = [...A.boxes.keys(), ...[...B.boxes.keys()].filter(k => !A.boxes.has(k))];
  const arrowsA = new Map(A.arrows.map(x => [x.key, x])), arrowsB = new Map(B.arrows.map(x => [x.key, x]));
  const arrowKeysAll = [...arrowsA.keys(), ...[...arrowsB.keys()].filter(k => !arrowsA.has(k))];

  return e => {
    const rects = new Map(), boxes = [];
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
        const pa = padPoints(a.points, n).map(p => moved(p, oa)), pb = padPoints(b.points, n).map(p => moved(p, ob));
        const points = pa.map((p, i) => ({ x: lerp(p.x, pb[i].x, e), y: lerp(p.y, pb[i].y, e) }));
        // A label on one side only stays at its place and fades with its side.
        const at = a.at && b.at ? { x: lerp(a.at.x + oa.x, b.at.x + ob.x, e), y: lerp(a.at.y + oa.y, b.at.y + ob.y, e) }
          : a.at ? moved(a.at, oa) : b.at ? moved(b.at, ob) : null;
        arrows.push({ key, points, at, a, b, alpha: 1 });
        continue;
      }
      // Routed afresh; ends at fixed points belong to the side they come from.
      const [x, shift] = a ? [a, oa] : [b, ob];
      const r = placeArrow({ ...x }, k => rects.get(k), shift);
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
