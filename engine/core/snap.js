// Snapping to a drawing grid, DOM-free. A skin that draws a grid sets
// --ax-snap (the grid pitch in slide pixels, e.g. 24px); the cartesian charts
// and <diagram> then put their axis lines, gridlines and boxes on the lines
// of that grid. Unset or 0: off, nothing changes.
//
// A snap is { step, x, y }: the pitch, and where the top left corner of the
// laid-out box sits in stage pixels (the slide's 1920x1080, from its top left
// corner), so the lines land on the slide's grid wherever the box is.
// Coordinates handed in and out are box coordinates, as in the layouts.

const EPS = 1e-6;

// "24px", " 24 ", 24 -> 24; anything else (unset, 0, negative) -> 0 (off).
export function parseSnap(value) {
  const v = parseFloat(String(value ?? '').trim());
  return Number.isFinite(v) && v > 0 ? v : 0;
}

// The grid line at or below / at or above / nearest to v (box coordinates;
// o: the box's offset on that axis in stage pixels).
export const gridFloor = (v, s, o = 0) => Math.floor((v + o) / s + EPS) * s - o;
export const gridCeil = (v, s, o = 0) => Math.ceil((v + o) / s - EPS) * s - o;
export const gridRound = (v, s, o = 0) => Math.round((v + o) / s + EPS) * s - o;

// The rectangle { x, y, w, h } shrunk inward until all four edges lie on grid
// lines. Unchanged without snap, or when less than one cell would be left.
export function snapRect(r, snap) {
  if (!snap) return r;
  const s = snap.step;
  const x0 = gridCeil(r.x, s, snap.x), x1 = gridFloor(r.x + r.w, s, snap.x);
  const y0 = gridCeil(r.y, s, snap.y), y1 = gridFloor(r.y + r.h, s, snap.y);
  const out = { ...r };
  if (x1 - x0 >= s) Object.assign(out, { x: x0, w: x1 - x0 });
  if (y1 - y0 >= s) Object.assign(out, { y: y0, h: y1 - y0 });
  return out;
}

// A linear value axis whose start (the end where domain[0] sits) is already on
// a grid line, len pixels long, ticks every tickStep from the first multiple of
// tickStep in the domain. Returns { len, domain }: a length of whole cells
// (at most len) and a domain (containing the old one) at which every tick
// lands on a grid line and the far end on one too. The ticks' spacing becomes
// a whole number of cells.
//   fixed: the domain must not grow (range= of the author, an x axis that
//   ends at the data); then the spacing is chosen so that both ends land on
//   grid lines as well (1..10 with ticks 2, 4, ...: an even number of cells
//   per tick), otherwise null.
//   minShare: null rather than give up more than this share of the length.
// null: not possible (ticks closer than one cell, or the rules above); the
// caller keeps the axis as it is, its ends still on the grid.
export function snapScale(len, domain, tickStep, s, { fixed = false, minShare = 0.7 } = {}) {
  const [d0, d1] = domain || [];
  if (!(s > 0) || !(len > 0) || !(tickStep > 0) || !(d1 > d0)) return null;
  const t0 = Math.ceil(d0 / tickStep - 1e-9) * tickStep;
  const n = (d1 - d0) / tickStep;
  const near = (a, b) => Math.abs(a - b) <= tickStep * 1e-9;
  const whole = v => Math.abs(v - Math.round(v)) < 1e-6;
  if (fixed) {
    // Cells from the start to the first tick and to the end, for m cells per tick.
    for (let m = Math.floor(len / n / s + EPS); m >= 1; m--) {
      if (!whole((t0 - d0) / tickStep * m) || !whole(n * m)) continue;
      const need = Math.round(n * m) * s;
      return need < len * minShare ? null : { len: need, domain: [d0, d1] };
    }
    return null;
  }
  for (let m = Math.floor(len / n / s + EPS); m >= 1; m--) {
    const u = m * s / tickStep;                                 // pixels per unit
    const off = Math.ceil((t0 - d0) * u / s - EPS) * s;         // start to first tick, whole cells
    const lo = off === 0 ? d0 : t0 - off / u;
    const need = Math.ceil((d1 - lo) * u / s - EPS) * s;
    if (need > len + EPS) continue;
    if (need < len * minShare) return null;
    const hi = lo + need / u;
    return { len: need, domain: [lo, near(hi, d1) ? d1 : hi] };
  }
  return null;
}

// Bands of a category axis: the length of n bands of whole cells each, at most
// len; null when a band would be smaller than one cell.
export function snapBands(len, n, s) {
  if (!(s > 0) || !(n > 0)) return null;
  const band = Math.floor(len / n / s + EPS) * s;
  return band >= s ? { len: band * n, band } : null;
}

// The axis of a layout snapped along one direction. plot: { x, y, w, h } (on
// the grid already); axis 'x' keeps the left end, 'y' the bottom end (where the
// values start) and moves the top. Returns the new plot; sc as from snapScale
// or snapBands (null: the plot unchanged).
export function shrinkPlot(plot, axis, sc) {
  if (!sc) return plot;
  if (axis === 'x') return { ...plot, w: sc.len };
  return { ...plot, y: plot.y + plot.h - sc.len, h: sc.len };
}

// The space between two neighbouring slides on the canvas (from the right
// edge of one to the left edge of the next, world px): the deck's gap plus
// the bleed on both sides, so a neighbour never peeks in. With a drawing grid
// of step s the slide spacing (width + space) is rounded up to whole steps:
// the grid counts from each slide's corner, so the grids of two neighbours
// then meet mid-gap without a jump during a page turn.
// The rounding is the skin's choice: --ax-slide-spacing: grid (parsed here,
// a CSS string unquoted; anything else, unset included, is 'free').
export function parseSlideSpacing(value) {
  return String(value ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim() === 'grid' ? 'grid' : 'free';
}
export function slideSpace(gap, bleed, s = 0, width = 1920) {
  const space = gap + 2 * bleed;
  if (!(s > 0)) return space;
  return Math.ceil((width + space) / s - EPS) * s - width;
}

// at="x y w h" of a freely placed element ({ x, y, w?, h? }, slide pixels)
// with every edge on the nearest grid line, at least one step wide and high.
export function snapAt(at, s) {
  if (!(s > 0) || !at) return at;
  const x = gridRound(at.x, s), y = gridRound(at.y, s);
  if (at.w === undefined) return { x, y };
  return { x, y, w: Math.max(s, gridRound(at.x + at.w, s) - x), h: Math.max(s, gridRound(at.y + at.h, s) - y) };
}
