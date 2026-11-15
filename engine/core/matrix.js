// Confusion matrices, DOM-free: the data of <matrix> and <sankey> read from a
// wide table (one row per actual class, one column per recognised class),
// and the layout of a <matrix>.
//
// <matrix> and <sankey> are drawn from the same shape, a "flow layout"
// (see core/sankey.js for the sankey and the morph):
//   links   one per cell: a band from a left edge (x0, span a0..a1) to a
//           right edge (x1, span b0..b1) with curvature c. A matrix cell is
//           a band whose two spans are equal and whose curvature is 0, so
//           cell and band are the same thing with other parameters.
//   nodes   rectangles (the bars at both ends of a sankey; none in a matrix)
//   labels  texts with a key, so names glide from the matrix to the nodes
// Coordinates are slide pixels relative to the top left corner of the box.
import { DEFAULT_LOCALE } from './locale.js';
import { decimals } from './table.js';
import { formatValue, mixRgb, textOn } from './chart.js';
import { cmapStops, sampleColormap } from './colormaps.js';
import { gridCeil, gridFloor, gridRound } from './snap.js';

export const SEP = '\u0001';
export const NORMS = ['none', 'row', 'col', 'all'];

// spec: { label: column | null, of: [columns] | null }. Without of, all
// number columns except the name column. Returns { names, cols, v (v[i][j],
// rows by columns, empty cells 0), rowSum, colSum, total, digits }. Throws
// on unknown columns.
export function readFlows(table, spec) {
  const nameCol = spec.label || table.key;
  if (spec.label && !table.columns.includes(spec.label)) throw new Error(`column "${spec.label}" missing in the data`);
  let cols = spec.of?.length ? spec.of : table.columns.filter(c => c !== nameCol && table.types[c] === 'number');
  for (const c of cols) if (!table.columns.includes(c)) throw new Error(`column "${c}" missing in the data`);
  if (!cols.length) throw new Error('no numeric columns: of= names the columns of the predicted classes');
  const seen = new Map();
  const names = table.rows.map((row, i) => {
    const name = nameCol && row[nameCol] !== null ? String(row[nameCol]) : '#' + (i + 1);
    const n = seen.get(name) || 0;
    seen.set(name, n + 1);
    return n ? `${name}#${n + 1}` : name;
  });
  const num = x => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : 0);
  const v = table.rows.map(row => cols.map(c => num(row[c])));
  const rowSum = v.map(r => r.reduce((a, b) => a + b, 0));
  const colSum = cols.map((_, j) => v.reduce((a, r) => a + r[j], 0));
  const total = rowSum.reduce((a, b) => a + b, 0);
  return { names, cols: [...cols], v, rowSum, colSum, total, digits: decimals(v.flat()) };
}

// The diagonal: row i and column j are the same class when their names
// match; when no name matches at all, by position, but only in a square
// matrix (3 houses by 6 sorts have no diagonal). diagonal(F).none tells
// that there is no diagonal at all.
export function diagonal(F) {
  const byName = F.names.some(n => F.cols.includes(n));
  const square = F.names.length === F.cols.length;
  const fn = (i, j) => (byName ? F.names[i] === F.cols[j] : square && i === j);
  fn.none = !byName && !square;
  return fn;
}

// Number formats: { pct, digits }. A count, or a share shown as percent.
export function formatFlow(x, fmt, locale = DEFAULT_LOCALE) {
  return fmt.pct ? formatValue(x * 100, fmt.digits, locale) + ' %' : formatValue(x, fmt.digits, locale);
}

const key = (a, b) => a + SEP + b;

// spec: { label, of, norm: 'none' | 'row' | 'col' | 'all', xLabel, yLabel
//   (null: default, '' none), highlight: [row names], values: 'auto' | null
//   | digits, cmap: null | a cmap= string | { src, loaded } (loaded: the
//   stops of a JSON file, engine/cmap.js) }.
// box: { w, h }. opts: { fs, measure(text) -> px, locale, snap (core/snap.js) }.
export function layoutMatrix(table, spec, box, opts = {}) {
  const fs = opts.fs ?? 31, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs * 0.56);
  const F = readFlows(table, spec);
  const norm = NORMS.includes(spec.norm) ? spec.norm : 'none';
  const nr = F.names.length, nc = F.cols.length;
  if (!nr) throw new Error('no rows in the data');
  const share = (i, j) => {
    const d = norm === 'row' ? F.rowSum[i] : norm === 'col' ? F.colSum[j] : F.total;
    return d > 0 ? F.v[i][j] / d : 0;
  };
  const shown = (i, j) => (norm === 'none' ? F.v[i][j] : share(i, j));
  // Colour: counts and shares of all against the largest cell, shares of a
  // row or column against 1, so a row at 60 % does not look perfect.
  let max = 0;
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) max = Math.max(max, shown(i, j));
  const tOf = x => (norm === 'row' || norm === 'col' ? x : max > 0 ? x / max : 0);
  const fmt = spec.values === null ? null
    : { pct: norm !== 'none', digits: typeof spec.values === 'number' ? spec.values : norm !== 'none' ? 0 : F.digits };

  const xTitle = spec.xLabel ? spec.xLabel : null;
  const yTitle = spec.yLabel === null || spec.yLabel === undefined ? (spec.label || table.key || null) : spec.yLabel || null;
  const marked = new Set(spec.highlight || []);
  const anyHi = F.names.some(n => marked.has(n));

  // Margins from the text sizes. Column names that do not fit their cell
  // turn by 45 degrees. An axis title gets its own slot of one line plus a
  // gap, so the turned y-title keeps a gap from the widest row name.
  const gap = fs * 0.5;
  const rowW = Math.max(...F.names.map(n => measure(n)));
  const colW = Math.max(...F.cols.map(n => measure(n)));
  const titleW = fs + gap;
  const left = (yTitle ? titleW : 0) + rowW + gap;
  const fit = top => Math.max(8, Math.min((box.w - left - gap) / nc, (box.h - top - gap) / nr, fs * 7));
  let colH = fs * 1.5, turn = false;
  let cell = fit((xTitle ? titleW : 0) + colH);
  if (colW > cell * 0.92) {
    turn = true;
    colH = colW * Math.SQRT1_2 + fs * 1.1;
    cell = fit((xTitle ? titleW : 0) + colH);
  }
  const top = (xTitle ? titleW : 0) + colH;
  let gx = (box.w - (left + nc * cell)) / 2 + left, gy = (box.h - (top + nr * cell)) / 2 + top;
  // On a grid (opts.snap, core/snap.js): cells of whole grid steps, the
  // matrix's corner on a grid line, so the gaps between cells are centred
  // on grid lines.
  const snap = opts.snap;
  if (snap && cell >= snap.step) {
    const S = snap.step;
    cell = Math.floor(cell / S + 1e-6) * S;
    const place = (ideal, lo, room, o) => {
      const a = gridCeil(lo, S, o), b = gridFloor(room, S, o);
      return a <= b ? Math.min(b, Math.max(a, gridRound(ideal, S, o))) : ideal;
    };
    gx = place((box.w - (left + nc * cell)) / 2 + left, left, box.w - nc * cell, snap.x);
    gy = place((box.h - (top + nr * cell)) / 2 + top, top, box.h - nr * cell, snap.y);
  }
  const g = Math.max(2, cell * 0.04);

  const links = [];
  const size = Math.min(1.35, cell / (fs * 3.2));
  for (let i = 0; i < nr; i++) {
    const dim = anyHi && !marked.has(F.names[i]);
    for (let j = 0; j < nc; j++) {
      const x0 = gx + j * cell + g / 2, y0 = gy + i * cell + g / 2, x = shown(i, j);
      links.push({ key: key(F.names[i], F.cols[j]), ri: i, ci: j, value: F.v[i][j],
        x0, x1: x0 + cell - g, a0: y0, a1: y0 + cell - g, b0: y0, b1: y0 + cell - g, c: 0,
        color: { t: tOf(x) }, dim, alpha: 1, z: 0,
        num: x, fmt, text: fmt ? formatFlow(x, fmt, locale) : null, size });
    }
  }
  const labels = [];
  F.names.forEach((n, i) => {
    const hl = anyHi && marked.has(n);
    labels.push({ key: key('r', n), text: n, x: gx - gap, y: gy + (i + 0.5) * cell, anchor: 'end', rot: 0, size: 1,
      w: measure(n), color: !anyHi ? 'fg' : hl ? 'accent' : 'muted' });
  });
  F.cols.forEach((n, j) => {
    const cx = gx + (j + 0.5) * cell;
    labels.push(turn
      ? { key: key('c', n), text: n, x: cx - fs * 0.2, y: gy - gap, anchor: 'start', rot: -45, size: 1, w: measure(n), color: 'fg' }
      : { key: key('c', n), text: n, x: cx, y: gy - gap - fs * 0.45, anchor: 'middle', rot: 0, size: 1, w: measure(n), color: 'fg' });
  });
  if (xTitle) labels.push({ key: 'xt', text: xTitle, x: gx + nc * cell / 2, y: gy - colH - fs / 2, anchor: 'middle', rot: 0, size: 1, w: measure(xTitle), color: 'muted' });
  if (yTitle) labels.push({ key: 'yt', text: yTitle, x: gx - gap - rowW - gap - fs / 2, y: gy + nr * cell / 2, anchor: 'middle', rot: -90, size: 1, w: measure(yTitle), color: 'muted' });

  return { flow: 'matrix', box: { ...box }, fs, locale, norm, links, nodes: [], labels, cmap: spec.cmap || null,
    data: F, problems: [] };
}

// Colours as concrete rgb. theme: { fg, bg, muted, faint, accent, series,
// cmap (--ax-cmap: a name or hex stops) }. Cells take the colormap (data colours, the
// one exception to the theme variables; cmap="accent" is built from the
// theme here, so it follows a theme switch); cells of rows that are not
// highlighted sink towards the background.
export function resolveMatrix(L, theme) {
  const c = typeof L.cmap === 'string' ? { src: L.cmap, loaded: null } : L.cmap || { src: null, loaded: null };
  const { stops, problem } = cmapStops(c.src, theme, c.loaded);
  L.problems = problem ? [problem] : [];
  for (const l of L.links) {
    const base = sampleColormap(stops, l.color.t);
    l.rgb = l.dim ? mixRgb(base, theme.bg, 0.75) : base;
    l.trgb = l.dim ? textOn(l.rgb, theme.muted, theme.bg) : textOn(l.rgb, theme.fg, theme.bg);
  }
  for (const t of L.labels) t.rgb = theme[t.color];
  L.ink = theme;
  return L;
}
