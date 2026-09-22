// Density plots, DOM-free: bandwidth, a kernel density estimate on a grid
// and its contour lines. The estimate is taken from point positions in slide
// pixels, so a morph gets a true density in every frame: the density of the
// points where they are at that moment.

// Robust spread of a list of numbers: min(standard deviation, IQR / 1.34).
export function spread(values) {
  const n = values.length;
  if (n < 2) return 0;
  let mean = 0;
  for (const v of values) mean += v;
  mean /= n;
  let ss = 0;
  for (const v of values) ss += (v - mean) ** 2;
  const sd = Math.sqrt(ss / (n - 1));
  const s = [...values].sort((a, b) => a - b);
  const q = f => { const i = f * (n - 1), j = Math.floor(i); return s[j] + (s[Math.min(j + 1, n - 1)] - s[j]) * (i - j); };
  const iqr = (q(0.75) - q(0.25)) / 1.34;
  return iqr > 0 ? Math.min(sd, iqr) : sd;
}

// Gaussian bandwidth per axis in slide pixels, Scott's rule for two
// dimensions (n^-1/6). band: width of a category band on that axis, or 0;
// across a band the points only sit in a swarm, so the kernel follows the
// band instead. factor scales the result (attribute bandwidth).
export function bandwidth(points, { bandX = 0, bandY = 0, factor = 1 } = {}) {
  const n = points.length, f = Math.pow(Math.max(n, 2), -1 / 6);
  const one = (k, band) => {
    if (band) return band * 0.12 * factor;
    const s = spread(points.map(p => p[k]));
    return Math.max(3, (s || 20) * f * factor);
  };
  return { x: one('x', bandX), y: one('y', bandY) };
}

// Widths of n box filters whose repeated application approximates a
// Gaussian of the given sigma (in cells). All odd.
export function boxesForGauss(sigma, n = 3) {
  const wIdeal = Math.sqrt(12 * sigma * sigma / n + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
  return Array.from({ length: n }, (_, i) => Math.max(1, i < m ? wl : wu));
}

// One box filter of odd width w along rows (dx = 1) or columns, in place.
// Values outside the grid count as zero, so mass near the edge leaks out as
// it would past the edge of the plot.
function boxPass(data, w, h, width, alongX, tmp) {
  const r = (width - 1) >> 1;
  if (r < 1) return;
  const len = alongX ? w : h, lines = alongX ? h : w, step = alongX ? 1 : w;  for (let l = 0; l < lines; l++) {
    const base = alongX ? l * w : l;
    let acc = 0;
    for (let i = 0; i < Math.min(r, len); i++) acc += data[base + i * step];
    for (let i = 0; i < len; i++) {
      if (i + r < len) acc += data[base + (i + r) * step];
      if (i - r - 1 >= 0) acc -= data[base + (i - r - 1) * step];
      tmp[i] = acc / width;
    }
    for (let i = 0; i < len; i++) data[base + i * step] = tmp[i];
  }
}

// Kernel density on a grid over rect ({x, y, w, h}, slide pixels), one cell
// every `cell` pixels. points: [{x, y, alpha}], alpha is the weight (a point
// fading in or out counts partly). h: {x, y} bandwidth in pixels. Each point
// is split over its four nearest cells, so the field moves smoothly with
// the points. Returns { cols, rows, cell, x, y, data, max }; the value of
// cell (i, j) belongs to the pixel position (x + (i + 0.5) cell, ...).
export function densityGrid(points, rect, cell, h) {
  const cols = Math.max(2, Math.ceil(rect.w / cell)), rows = Math.max(2, Math.ceil(rect.h / cell));
  const data = new Float32Array(cols * rows);
  for (const p of points) {
    const wgt = p.alpha ?? 1;
    if (!(wgt > 0)) continue;
    const gx = (p.x - rect.x) / cell - 0.5, gy = (p.y - rect.y) / cell - 0.5;
    const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j;
    const add = (ii, jj, v) => { if (ii >= 0 && jj >= 0 && ii < cols && jj < rows) data[jj * cols + ii] += v; };
    add(i, j, wgt * (1 - fx) * (1 - fy));
    add(i + 1, j, wgt * fx * (1 - fy));
    add(i, j + 1, wgt * (1 - fx) * fy);
    add(i + 1, j + 1, wgt * fx * fy);
  }
  const tmp = new Float32Array(Math.max(cols, rows));
  const bx = boxesForGauss(h.x / cell), by = boxesForGauss(h.y / cell);
  for (let k = 0; k < 3; k++) {
    boxPass(data, cols, rows, bx[k], true, tmp);
    boxPass(data, cols, rows, by[k], false, tmp);
  }
  let max = 0;
  for (const v of data) if (v > max) max = v;
  return { cols, rows, cell, x: rect.x, y: rect.y, data, max };
}

// One-dimensional density for a violin: values (slide pixels along the value
// axis) with weights, sampled from lo in n steps of `step` pixels, Gaussian
// bandwidth h pixels. Same binning and box filters as densityGrid.
export function densityLine(values, weights, lo, n, step, h) {
  const data = new Float32Array(n);
  values.forEach((v, k) => {
    const w = weights[k];
    if (!(w > 0)) return;
    const g = (v - lo) / step, i = Math.floor(g), f = g - i;
    if (i >= 0 && i < n) data[i] += w * (1 - f);
    if (i + 1 >= 0 && i + 1 < n) data[i + 1] += w * f;
  });
  const tmp = new Float32Array(n);
  for (const b of boxesForGauss(h / step)) boxPass(data, n, 1, b, true, tmp);
  return data;
}

// Violin bandwidth along the value axis: Scott's rule for one dimension,
// within each category, averaged by size. groups: lists of positions.
export function violinBandwidth(groups, factor = 1) {
  let sum = 0, n = 0;
  for (const g of groups) {
    if (g.length < 2) continue;
    const s = spread(g);
    if (!s) continue;
    sum += g.length * s * Math.pow(g.length, -1 / 5);
    n += g.length;
  }
  return Math.max(3, (n ? sum / n : 20) * factor);
}

// Contour line of the grid at value `level`, marching squares. Returns line
// segments [x0, y0, x1, y1] in slide pixels, not joined; drawn with round
// caps they read as one line.
export function contourSegments(grid, level) {
  const { cols, rows, cell, data } = grid, out = [];
  const px = i => grid.x + (i + 0.5) * cell, py = j => grid.y + (j + 0.5) * cell;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = data[j * cols + i], b = data[j * cols + i + 1];
      const c = data[(j + 1) * cols + i + 1], d = data[(j + 1) * cols + i];
      const code = (a >= level) | ((b >= level) << 1) | ((c >= level) << 2) | ((d >= level) << 3);
      if (code === 0 || code === 15) continue;
      const t = (u, v) => (level - u) / (v - u);
      // Crossing points on the four edges: top, right, bottom, left.
      const top = () => [px(i + t(a, b)), py(j)], right = () => [px(i + 1), py(j + t(b, c))];
      const bottom = () => [px(i + t(d, c)), py(j + 1)], left = () => [px(i), py(j + t(a, d))];
      const seg = (p, q) => out.push([p[0], p[1], q[0], q[1]]);
      const centre = (a + b + c + d) / 4 >= level;
      switch (code) {
        case 1: case 14: seg(left(), top()); break;
        case 2: case 13: seg(top(), right()); break;
        case 3: case 12: seg(left(), right()); break;
        case 4: case 11: seg(right(), bottom()); break;
        case 6: case 9: seg(top(), bottom()); break;
        case 7: case 8: seg(left(), bottom()); break;
        case 5: if (centre) { seg(left(), bottom()); seg(top(), right()); } else { seg(left(), top()); seg(right(), bottom()); } break;
        case 10: if (centre) { seg(left(), top()); seg(right(), bottom()); } else { seg(left(), bottom()); seg(top(), right()); } break;
      }
    }
  }
  return out;
}

// Levels of the contour lines, as fractions of the highest density.
export const CONTOUR_LEVELS = [0.2, 0.4, 0.6, 0.8];
