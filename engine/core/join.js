// <join>: how tables are joined, in three steps, DOM-free.
//
//   sources  the tables side by side, as they are stored;
//   joined   one row per row of the last table, the columns of the tables
//            above copied in (the long table of an SQL JOIN);
//   wide     pivoted: one row per row of the table above the pivot columns,
//            one column per name in the pivot name column.
//
// All steps come from the same data, and every cell carries its origin: refs
// (table, row, column of the source cells it shows) and rows (which source
// rows its row stands for, per table). A morph pairs cells whose refs meet
// and whose rows agree; one source cell can feed many targets (fan-out) and
// many sources one target (fan-in). All steps share one font size, the one
// at which the largest fits.
//
// Coordinates are slide pixels relative to the top left corner of the box.
import { DEFAULT_LOCALE } from './locale.js';
import { lerp, easeInOutCubic as ease } from './tween.js';
import { matchWhere } from './scatter.js';
import { decimals, formatCell } from './table.js';
import { splitColumns, mixRgb, clamp01 } from './chart.js';

export const STEPS = ['sources', 'joined', 'wide'];
export const MIN_FS = 16;   // below this, warn: too much for one slide
const ROW = 1.8;            // row height, in font sizes
const PAD = 0.9;            // cell padding left and right, as in <datatable>
const GAP = 1.6;            // between the source tables
const CAP = 1.5;            // caption above a source table
const SEP = '\u0001';
const ref = (T, r, c) => T + SEP + r + SEP + c;

// "houses = Houses, visits, loot" or "houses visits loot" -> [{ id, title }].
export function parseTables(str) {
  const s = String(str || '').trim();
  if (!s) return [];
  const parts = s.includes(',') || s.includes('=') ? s.split(',') : s.split(/\s+/);
  return parts.map(p => p.trim()).filter(Boolean).map(p => {
    const m = /^(.*?)\s*=\s*(.*)$/.exec(p);
    return m ? { id: m[1], title: m[2] } : { id: p, title: p };
  });
}

// "haus, besuch" or "haus = haus_id, besuch": one entry per pair of
// neighbouring tables, [left, right] (left in the upper table). Missing
// entries are null: then the key= of the upper <data> is used.
export function parseOn(str, pairs) {
  const parts = String(str || '').split(',').map(p => p.trim());
  return Array.from({ length: pairs }, (_, i) => {
    const p = parts[i];
    if (!p) return null;
    const m = /^(.*?)\s*=\s*(.*)$/.exec(p);
    return m ? [m[1], m[2]] : [p, p];
  });
}

const keyOf = v => (v === null || v === undefined || v === '' ? null : String(v));

// The join itself. sources: [{ id, title, table }] from top to bottom (each
// row of a lower table belongs to one row of the table above). spec: { on,
// pivot, columns, where, highlight, left }. Throws on unknown tables and
// columns. left: a row without a partner above is kept (LEFT JOIN); the
// columns of the tables above stay empty, except the key that failed, which
// shows its own value (row.miss: the index of the link that failed).
export function buildModel(sources, spec) {
  const n = sources.length, problems = [];
  if (n < 2) throw new Error('tables= needs at least two tables');
  const on = spec.on || [];
  const links = [];
  for (let i = 0; i < n - 1; i++) {
    const up = sources[i], down = sources[i + 1];
    let [left, right] = on[i] || [];
    if (!left) {
      left = right = up.table.key;
      if (!left || !down.table.columns.includes(left)) {
        throw new Error(`on= missing: which column links ${up.id} and ${down.id}?`);
      }
    }
    if (!up.table.columns.includes(left)) throw new Error(`on: column "${left}" missing in ${up.id}`);
    if (!down.table.columns.includes(right)) throw new Error(`on: column "${right}" missing in ${down.id}`);
    const index = new Map();
    let dup = 0;
    up.table.rows.forEach((row, r) => {
      const k = keyOf(row[left]);
      if (k === null) return;
      if (index.has(k)) dup++; else index.set(k, r);
    });
    if (dup) problems.push(`${up.id}: ${dup} duplicate values in "${left}", the first row wins in each case`);
    links.push({ left, right, index });
  }
  // With left: the source rows whose key finds no partner above ("T\u0001r").
  const missSource = new Set();
  if (spec.left) {
    sources.forEach((s, T) => {
      if (T === 0) return;
      const { right, index } = links[T - 1];
      s.table.rows.forEach((row, r) => { const k = keyOf(row[right]); if (k === null || !index.has(k)) missSource.add(T + SEP + r); });
    });
  }

  // Columns of the long table: all of the first table, then each lower one
  // without its join column (that is the key of the table above).
  const cols = [], used = new Set();
  sources.forEach((s, T) => {
    for (const col of s.table.columns) {
      if (T > 0 && col === links[T - 1].right) continue;
      const name = used.has(col) ? `${s.id}.${col}` : col;
      used.add(name);
      const link = T < n - 1 && col === links[T].left ? T : -1;
      const values = s.table.rows.map(r => r[col]);
      const numeric = s.table.types[col] === 'number';
      cols.push({ name, T, col, link, numeric, digits: numeric ? decimals(values) : 0 });
    }
  });
  const byName = new Map(cols.map(c => [c.name, c]));

  // Rows: one per row of the last table that finds its partners (inner join).
  // With left also the others: from the link that failed upwards idx is null.
  const rows = [];
  sources[n - 1].table.rows.forEach((row, r) => {
    const idx = new Array(n).fill(null);
    idx[n - 1] = r;
    let miss = -1;
    for (let i = n - 2; i >= 0; i--) {
      const k = keyOf(sources[i + 1].table.rows[idx[i + 1]][links[i].right]);
      const u = k === null ? undefined : links[i].index.get(k);
      if (u === undefined) {
        if (!spec.left) return;
        miss = i;
        break;
      }
      idx[i] = u;
    }
    const values = {};
    for (const c of cols) {
      if (idx[c.T] !== null) values[c.name] = sources[c.T].table.rows[idx[c.T]][c.col];
      else if (c.link === miss) values[c.name] = sources[miss + 1].table.rows[idx[miss + 1]][links[miss].right];
      else values[c.name] = null;
    }
    if (matchWhere(values, spec.where || [])) rows.push({ idx, values, miss });
  });

  // Highlight: rows whose join keys are named. In the sources, the rows a
  // highlighted long row comes from, and rows that carry the key themselves.
  const hl = new Set((spec.highlight || []).map(String));
  const keyCols = cols.filter(c => c.link >= 0);
  for (const row of rows) row.hl = keyCols.some(c => hl.has(keyOf(row.values[c.name])));
  const hlSource = new Set();
  for (const row of rows) if (row.hl) row.idx.forEach((r, T) => { if (r !== null) hlSource.add(T + SEP + r); });
  sources.forEach((s, T) => {
    const own = [T > 0 && links[T - 1].right, T < n - 1 && links[T].left].filter(Boolean);
    s.table.rows.forEach((row, r) => { if (own.some(c => hl.has(keyOf(row[c])))) hlSource.add(T + SEP + r); });
  });

  // Pivot: name column -> new columns, value column -> cells.
  let pivot = null;
  if (spec.pivot) {
    const { cols: pc, unknown } = splitColumns(spec.pivot, cols.map(c => c.name));
    if (unknown.length) throw new Error(`pivot: column "${unknown.join('", "')}" does not exist`);
    if (pc.length !== 2) throw new Error('pivot= needs two columns: names, then values (pivot="kind amount")');
    const [pn, pv] = pc.map(c => byName.get(c));
    if (pn.T !== pv.T || pn.T === 0) throw new Error('pivot: both columns must come from the same table below another one');
    const k = pn.T, names = [];
    // Rows that lost the pivot table itself (left, failed further down) have
    // nothing to show in the wide table.
    const inWide = rows.filter(row => row.idx[k] !== null);
    for (const row of inWide) {
      const nm = keyOf(row.values[pn.name]);
      if (nm !== null && !names.includes(nm)) names.push(nm);
    }
    // Groups: one per row of the table above, in order of appearance. Rows
    // without a partner there (left) group by their unknown key, at the end.
    const groups = new Map(), lost = new Map();
    const keyCol = cols.find(c => c.link === k - 1);
    for (const row of inWide) {
      const g = row.idx[k - 1];
      const map = g === null ? lost : groups;
      const id = g === null ? 'x' + SEP + keyOf(row.values[keyCol.name]) : g;
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(row);
    }
    pivot = { k, name: pn, value: pv, names, rows: inWide,
      groups: [...groups, ...lost].map(([g, list]) => ({ g, rows: list, hl: list.some(r => r.hl) })) };
  }

  const titles = new Map((spec.columns || []).map(c => [c.col, c.title]));
  return { sources, links, cols, rows, pivot, titles, hlSource, missSource, problems, n };
}

// --- The steps as tables ---------------------------------------------------

// A table block in font-size units: columns [{ name, title, numeric, key,
// headRefs }], rows [{ id, ri, rows, hl, cells: { name: { text, refs, miss } } }].
// miss: a key without a partner above (left), drawn muted.
// Returns { w, h, place(x, y, fs) -> { cells, lines } }.
function block(prefix, columns, rows, mu, caption = null, tab = null) {
  const widths = columns.map(c => Math.max(mu(c.title), ...rows.map(r => (r.cells[c.name] ? mu(r.cells[c.name].text) : 0))) + 2 * PAD);
  const w = widths.reduce((a, b) => a + b, 0);
  const h = ROW * (rows.length + 1);
  const place = (x0, y0, fs) => {
    const cells = [], lines = [];
    const xs = [];
    let x = x0;
    for (const cw of widths) { xs.push(x); x += cw * fs; }
    const at = (j, text, numeric) => (numeric ? { x: xs[j] + (widths[j] - PAD) * fs, anchor: 'end' } : { x: xs[j] + PAD * fs, anchor: 'start' });
    if (caption) {
      cells.push({ id: 'cap' + SEP + prefix, row: prefix + SEP + 'cap', ri: -2, head: true, refs: ['cap' + SEP + prefix], rows: null,
        text: caption, x: x0 + PAD * fs, y: y0 - CAP * fs * 0.55, anchor: 'start', w: mu(caption) * fs, color: 'fg', key: false });
    }
    // One table (long, wide) has one header line, which slides between the steps.
    const head = prefix + SEP + '#', headLine = prefix === 'J' || prefix === 'W' ? 'head' : head;
    columns.forEach((c, j) => cells.push({ id: head + SEP + c.name, row: head, ri: -1, head: true, refs: c.headRefs, rows: null,
      text: c.title, y: y0 + ROW * fs / 2, ...at(j, c.title, c.numeric), w: mu(c.title) * fs, color: 'muted', key: c.key }));
    lines.push({ id: headLine, row: head, x1: x0, x2: x, y: y0 + ROW * fs, color: 'line' });
    rows.forEach((r, i) => {
      const y = y0 + ROW * fs * (i + 1.5);
      columns.forEach((c, j) => {
        const cell = r.cells[c.name];
        if (!cell || cell.text === '') return;
        cells.push({ id: r.id + SEP + c.name, row: r.id, ri: r.ri, head: false, refs: cell.refs, rows: r.rows,
          text: cell.text, y, ...at(j, cell.text, c.numeric), w: mu(cell.text) * fs,
          color: r.hl ? 'accent' : cell.miss ? 'muted' : c.key ? 'key' : 'fg', key: c.key, miss: !!cell.miss });
      });
      if (i < rows.length - 1) lines.push({ id: r.id, row: r.id, x1: x0, x2: x, y: y0 + ROW * fs * (i + 2), color: 'faint' });
    });
    for (const it of [...cells, ...lines]) it.tab = tab;
    return { cells, lines };
  };
  return { w, h, place };
}

const rowsOf = idx => Object.fromEntries(idx.map((r, T) => [T, [r]]).filter(([, [r]]) => r !== null));

// Column order of the long and the wide table: columns= picks and orders
// (unknown names are skipped), empty means all. extra: the pivot names, which
// go where columns= names them, or else where it names the name column at, or last.
function pick(names, columns, extra = [], at = null) {
  if (!columns?.length) return [...names, ...extra];
  const out = [], all = new Set([...names, ...extra]);
  for (const { col } of columns) {
    if (col === at) { for (const e of extra) if (!out.includes(e) && !columns.some(c => c.col === e)) out.push(e); continue; }
    if (all.has(col) && !out.includes(col)) out.push(col);
  }
  for (const e of extra) if (!out.includes(e)) out.push(e);
  return out;
}

// One step as blocks in font-size units.
function stepBlocks(M, step, mu, locale) {
  const { sources, links, cols, rows, pivot, titles, n } = M;
  const fmt = (v, numeric, digits) => formatCell(v, { numeric, digits, locale });
  const title = name => titles.get(name) ?? name;
  if (step === 'sources') {
    return sources.map((s, T) => {
      const keys = new Set([T > 0 && links[T - 1].right, T < n - 1 && links[T].left].filter(Boolean));
      const columns = s.table.columns.map(col => {
        const c = cols.find(k => k.T === T && k.col === col) || cols.find(k => k.link === T - 1 && links[T - 1].right === col);
        const numeric = s.table.types[col] === 'number';
        return { name: col, title: title(c ? c.name : col), numeric, key: keys.has(col), headRefs: [ref(T, '#', col)],
          digits: numeric ? decimals(s.table.rows.map(r => r[col])) : 0 };
      });
      const body = s.table.rows.map((row, r) => ({ id: T + SEP + r, ri: r, rows: { [T]: [r] }, hl: M.hlSource.has(T + SEP + r),
        cells: Object.fromEntries(columns.map(c => [c.name, { text: fmt(row[c.name], c.numeric, c.digits), refs: [ref(T, r, c.name)],
          miss: T > 0 && c.name === links[T - 1].right && M.missSource.has(T + SEP + r) }])) }));
      return block('S' + T, columns, body, mu, s.title, T);
    });
  }
  // Refs of a long cell; none for the empty copies of a left row.
  const keyRefs = (c, idx) => {
    const out = [];
    if (idx[c.T] !== null) out.push(ref(c.T, idx[c.T], c.col));
    if (c.link >= 0 && idx[c.link + 1] !== null) out.push(ref(c.link + 1, idx[c.link + 1], links[c.link].right));
    return out;
  };
  const headRefs = c => [ref(c.T, '#', c.col), ...(c.link >= 0 ? [ref(c.link + 1, '#', links[c.link].right)] : [])];
  const column = c => ({ name: c.name, title: title(c.name), numeric: c.numeric, key: c.link >= 0, headRefs: headRefs(c) });
  if (step === 'joined') {
    const shown = pick(cols.map(c => c.name), M.spec.columns).map(nm => cols.find(c => c.name === nm));
    const body = rows.map((row, i) => ({ id: 'J' + SEP + row.idx[n - 1], ri: i, rows: rowsOf(row.idx), hl: row.hl,
      cells: Object.fromEntries(shown.map(c => [c.name, { text: fmt(row.values[c.name], c.numeric, c.digits), refs: keyRefs(c, row.idx),
        miss: row.miss >= 0 && c.link === row.miss }])) }));
    return [block('J', shown.map(column), body, mu)];
  }
  // wide
  const { k, names, groups, name: pn, value: pv } = pivot;
  const base = cols.filter(c => c.T < k);
  const order = pick(base.map(c => c.name), M.spec.columns, names, pn.name);
  const columns = order.map(nm => {
    const c = base.find(b => b.name === nm);
    if (c) return column(c);
    const refs = [];
    for (const row of pivot.rows) if (keyOf(row.values[pn.name]) === nm) refs.push(ref(k, row.idx[k], pn.col));
    return { name: nm, title: title(nm), numeric: pv.numeric, key: false, headRefs: refs, pivot: true };
  });
  const body = groups.map((g, i) => {
    const first = g.rows[0].idx, rs = {};
    for (let T = 0; T < n; T++) {
      const list = [...new Set(g.rows.map(r => r.idx[T]))].filter(r => r !== null);
      if (list.length) rs[T] = list;
    }
    const cells = {};
    for (const c of base) {
      const refs = keyRefs(c, first);
      // The key of the group also stands for the key cells of all its rows below.
      if (c.link === k - 1) for (const r of g.rows) refs.push(ref(k, r.idx[k], links[k - 1].right));
      cells[c.name] = { text: fmt(g.rows[0].values[c.name], c.numeric, c.digits), refs: [...new Set(refs)], miss: g.rows[0].miss >= 0 && c.link === g.rows[0].miss };
    }
    for (const nm of names) {
      const hit = g.rows.filter(r => keyOf(r.values[pn.name]) === nm);
      if (!hit.length) continue;
      const vals = hit.map(r => r.values[pv.name]).filter(v => v !== null && v !== undefined);
      const v = pv.numeric ? vals.reduce((a, b) => a + b, 0) : vals.join(', ');
      cells[nm] = { text: fmt(v, pv.numeric, pv.digits), refs: hit.map(r => ref(k, r.idx[k], pv.col)) };
    }
    return { id: 'W' + SEP + g.g, ri: i, rows: rs, hl: g.hl, cells };
  });
  return [block('W', columns, body, mu)];
}

// spec: { tables: [{ id, title }], step, on, pivot, columns, where, highlight, left }.
// sources: [{ id, title, table }]. box: { w, h }. opts: { fs, measure, locale }.
// The font size is the largest that fits every step (at most opts.fs).
export function layoutJoin(sources, spec, box, opts = {}) {
  const fs0 = opts.fs ?? 34, locale = opts.locale ?? DEFAULT_LOCALE;
  const measure = opts.measure ?? (t => String(t).length * fs0 * 0.56);
  // Digits are measured as 0: the SVG draws tabular figures.
  const mu = t => measure(String(t).replace(/\d/g, '0')) / fs0;
  const M = buildModel(sources, spec);
  M.spec = spec;
  const step = spec.step || 'sources';
  if (!STEPS.includes(step)) throw new Error(`step="${step}": allowed are ${STEPS.join(', ')}`);
  if (step === 'wide' && !M.pivot) throw new Error('step="wide" needs pivot= (name column, value column)');
  const steps = STEPS.filter(s => s !== 'wide' || M.pivot);
  const all = Object.fromEntries(steps.map(s => [s, stepBlocks(M, s, mu, locale)]));
  const widthOf = bl => bl.reduce((a, b) => a + b.w, 0) + GAP * (bl.length - 1);
  // All steps share the header line: the tallest step is centred, the others
  // hang from the same top (the captions of the sources sit above it). A
  // shorter wide table so sits high, but nothing jumps in the morph.
  const heightOf = s => Math.max(...all[s].map(b => b.h)) + (s === 'sources' ? 2 * CAP : 0);
  let fs = Math.min(fs0, ...steps.map(s => box.h / heightOf(s)), ...steps.map(s => box.w / widthOf(all[s])));
  fs = Math.max(1, Math.floor(fs * 10) / 10);
  const problems = [...M.problems];
  if (fs < MIN_FS) problems.push(`font only ${Math.round(fs)} px: show fewer rows or columns (where=, columns=)`);

  const blocks = all[step];
  const tallest = Math.max(...steps.flatMap(s => all[s].map(b => b.h)));
  const W = widthOf(blocks) * fs, top = (box.h - tallest * fs) / 2;
  let x = (box.w - W) / 2;
  const cells = [], lines = [];
  for (const b of blocks) {
    const p = b.place(x, top, fs);
    cells.push(...p.cells);
    lines.push(...p.lines);
    x += (b.w + GAP) * fs;
  }
  return { join: true, step, rank: STEPS.indexOf(step), fs, box: { ...box }, cells, lines, problems,
    tables: sources.map(s => s.id).join(' ') };
}

// Colours as concrete rgb. theme: { fg, muted, faint, line, accent, accent2 }.
export function resolveJoin(L, theme) {
  const of = c => (c === 'key' ? theme.accent2 || theme.accent : theme[c]);
  for (const c of L.cells) c.rgb = of(c.color);
  for (const l of L.lines) l.rgb = of(l.color);
  L.ink = theme;
  return L;
}

// Two <join> can morph when they join the same tables.
export const joinMorphable = (A, B) => A.tables === B.tables;

// --- Morph -------------------------------------------------------------------

// The cells of two steps that show the same thing. Same id (the same step
// twice): one to one. Else by refs, where the rows agree for every table
// both know (a header agrees with everything).
export function pairCells(A, B) {
  const pairs = [], doneA = new Set(), doneB = new Set();
  const byId = new Map(B.map(c => [c.id, c]));
  for (const a of A) {
    const b = byId.get(a.id);
    if (b) { pairs.push([a, b]); doneA.add(a); doneB.add(b); }
  }
  const byRef = new Map();
  for (const b of B) if (!doneB.has(b)) for (const r of b.refs) { if (!byRef.has(r)) byRef.set(r, []); byRef.get(r).push(b); }
  const agree = (a, b) => {
    if (!a.rows || !b.rows) return true;
    for (const T in a.rows) if (b.rows[T] && !a.rows[T].some(r => b.rows[T].includes(r))) return false;
    return true;
  };
  for (const a of A) {
    if (doneA.has(a)) continue;
    const seen = new Set();
    for (const r of a.refs) for (const b of byRef.get(r) || []) {
      if (seen.has(b) || !agree(a, b)) continue;
      seen.add(b);
      pairs.push([a, b]);
    }
  }
  return pairs;
}

// e is eased (easeInOutCubic) by whoever drives the morph; the staggered
// timing needs the clock behind it.
export function unease(e) {
  if (e <= 0) return 0;
  if (e >= 1) return 1;
  return e < 0.5 ? Math.cbrt(e / 4) : 1 - Math.cbrt(2 * (1 - e)) / 2;
}

// Timing, in the linear time t of the morph (0..1).
const HEAD = 0.25;    // headers fly first, in 0..HEAD
const FIRST = 0.1;    // the first row leaves here
const FLY = 0.24;     // flight time of one cell
const SUB = 0.04;     // per table: the lowest table leaves first
const START = 0.02;   // from the sources: the first wave starts here
const OVERLAP = 0.45; // share of a wave that runs while the next one starts
const WAIT = 0.35;    // opacity of source tables while they wait for their wave
const FLASH = 0.12;   // keys light up after they met
const FADE = 0.12;
const BEND = 0.14;    // paths bow sideways by this share of their length
const LIFT = 0.06;    // a flying cell grows a little on its way

// makeJoinBlend(A, B, oa, ob) returns e => frame (primitives, see
// engine/chart.js). From a later step to an earlier one it plays the forward
// morph backwards, so fan-out and fan-in stay what they are.
export function makeJoinBlend(A, B, oa, ob) {
  if (A === B) {
    const fr = staticFrame(A, oa);
    return () => fr;
  }
  if (A.rank > B.rank) { const f = forward(B, A, ob, oa); return e => f(1 - e); }
  return forward(A, B, oa, ob);
}

function staticFrame(L, o) {
  const prims = [];
  for (const l of L.lines) prims.push({ t: 'line', x1: l.x1 + o.x, x2: l.x2 + o.x, y1: l.y + o.y, y2: l.y + o.y, rgb: l.rgb, w: 2, alpha: 1 });
  for (const c of L.cells) prims.push(text(c, c.x + o.x, c.y + o.y, c.anchor, c.rgb, 1, 1));
  return { fs: L.fs, prims };
}

const text = (c, x, y, anchor, rgb, size, alpha) => ({ t: 'text', x, y, text: c.text, anchor, size, rgb, alpha });
const left = c => (c.anchor === 'end' ? c.x - c.w : c.anchor === 'middle' ? c.x - c.w / 2 : c.x);
const tableOf = c => Math.max(-1, ...c.refs.map(r => Number(r.split(SEP)[0])).filter(Number.isFinite));

function forward(A, B, oa, ob) {
  const fs = B.fs;
  const pairs = pairCells(A.cells, B.cells).map(([a, b]) => ({ a, b }));
  const nT = 1 + Math.max(0, ...[...A.cells, ...B.cells].map(tableOf));

  // Which row of B a row of A goes to (for cells of A that fly into a header).
  const target = new Map();
  for (const p of pairs) if (!p.a.head && !p.b.head) target.set(p.a.row, Math.min(target.get(p.a.row) ?? Infinity, p.b.ri));
  const slot = p => (p.b.head && p.a.head ? -1 : p.b.head ? target.get(p.a.row) ?? 0 : p.b.ri);
  const slots = [...new Set(pairs.map(slot).filter(k => k >= 0))].sort((x, y) => x - y);
  const rank = new Map(slots.map((k, i) => [k, i]));
  if (A.step === 'sources' && B.step !== 'sources') {
    // From the sources: one wave per table, the lowest first. Its rows slide
    // into place, then each table above copies its cells into every row they
    // belong to, and the keys light up where they meet. Within a wave the
    // source rows go one after the other, all copies of a row at once, so
    // each fans out on its own.
    const len = (1 - FLASH - START) / (nT - (nT - 1) * OVERLAP), fly = Math.min(FLY, len * 0.45);
    const rowsIn = new Map();
    for (const p of pairs) if (!p.a.head) rowsIn.set(p.a.tab, Math.max(rowsIn.get(p.a.tab) ?? 0, p.a.ri + 1));
    for (const p of pairs) {
      const w = nT - 1 - Math.max(0, tableOf(p.a));
      const r = p.a.head ? 0 : p.a.ri + 1;
      p.t0 = START + w * len * (1 - OVERLAP) + (len - fly) * r / Math.max(1, rowsIn.get(p.a.tab) ?? 1);
      p.t1 = p.t0 + fly;
    }
  } else {
    // Else row by row of the target (the long rows of one wide row together),
    // headers first, and within a row the lowest table first.
    const maxSub = SUB * (nT - 1);
    const span = Math.max(0, 1 - FLASH - FIRST - FLY - maxSub);
    for (const p of pairs) {
      const k = slot(p), sub = SUB * (nT - 1 - Math.max(0, tableOf(p.a)));
      if (k < 0) { p.t0 = 0; p.t1 = HEAD; continue; }
      p.t0 = FIRST + (slots.length > 1 ? span * rank.get(k) / (slots.length - 1) : 0) + sub;
      p.t1 = p.t0 + FLY;
    }
  }

  // Per cell: its pairs; per row: when it starts to leave and when it is full.
  const outOf = new Map(), into = new Map();
  for (const p of pairs) {
    if (!outOf.has(p.a)) outOf.set(p.a, []);
    outOf.get(p.a).push(p);
    if (!into.has(p.b)) into.set(p.b, []);
    into.get(p.b).push(p);
  }
  const leave = new Map(), gone = new Map(), first = new Map(), full = new Map();
  for (const p of pairs) {
    leave.set(p.a.row, Math.min(leave.get(p.a.row) ?? 1, p.t0));
    gone.set(p.a.row, Math.max(gone.get(p.a.row) ?? 0, p.t0));
    first.set(p.b.row, Math.min(first.get(p.b.row) ?? 1, p.t1));
    full.set(p.b.row, Math.max(full.get(p.b.row) ?? 0, p.t1));
  }
  // From the sources, the tables that wait for their wave step back (they lie
  // under the rows arriving) and come forward when it is their turn.
  const turn = new Map();
  if (A.step === 'sources' && B.step !== 'sources') {
    for (const p of pairs) if (p.a.tab !== null) turn.set(p.a.tab, Math.min(turn.get(p.a.tab) ?? 1, p.t0));
  }
  const wait = (it, t) => {
    const k = turn.get(it.tab);
    if (k === undefined || k <= START + 1e-9) return 1;
    return 1 - (1 - WAIT) * clamp01((t - START) / 0.08) * (1 - clamp01((t - (k - 0.08)) / 0.08));
  };
  // A caption goes with the header of its table.
  const rowOf = c => (c.ri === -2 ? c.row.slice(0, -3) + '#' : c.row);
  const loneA = A.cells.filter(c => !outOf.has(c)), loneB = B.cells.filter(c => !into.has(c));
  // Keys that several cells run into light up once the last has arrived.
  const flash = new Map();
  for (const [b, list] of into) if (b.key && !b.head && list.length > 1) flash.set(b, Math.max(...list.map(p => p.t1)));

  const linesB = new Map(B.lines.map(l => [l.id, l])), linesA = new Set(A.lines.map(l => l.id));

  return e => {
    const t = unease(e);
    if (t <= 0) return staticFrame(A, oa);
    if (t >= 1) return staticFrame(B, ob);
    const ink = B.ink || A.ink;
    const under = [], glow = [], texts = [], moving = [];

    // Lines: the same line in both steps slides, the others fade with their rows.
    const te = ease(t);
    for (const l of A.lines) {
      const m = linesB.get(l.id);
      if (m) {
        under.push({ t: 'line', x1: lerp(l.x1 + oa.x, m.x1 + ob.x, te), x2: lerp(l.x2 + oa.x, m.x2 + ob.x, te),
          y1: lerp(l.y + oa.y, m.y + ob.y, te), y2: lerp(l.y + oa.y, m.y + ob.y, te), rgb: mixRgb(l.rgb, m.rgb, te), w: 2, alpha: 1 });
        continue;
      }
      const t0 = gone.get(l.row) ?? 0;
      const alpha = (1 - clamp01((t - t0) / FADE)) * wait(l, t);
      under.push({ t: 'line', x1: l.x1 + oa.x, x2: l.x2 + oa.x, y1: l.y + oa.y, y2: l.y + oa.y, rgb: l.rgb, w: 2, alpha });
    }
    for (const l of B.lines) {
      if (linesA.has(l.id)) continue;
      const t1 = first.get(l.row) ?? 1 - FLASH;
      const alpha = clamp01((t - (t1 - FADE)) / FADE);
      under.push({ t: 'line', x1: l.x1 + ob.x, x2: l.x2 + ob.x, y1: l.y + ob.y, y2: l.y + ob.y, rgb: l.rgb, w: 2, alpha });
    }

    // Cells of only one step fade with their row.
    for (const c of loneA) {
      const t0 = leave.get(rowOf(c)) ?? (c.head ? 0 : FIRST);
      texts.push(text(c, c.x + oa.x, c.y + oa.y, c.anchor, c.rgb, 1, (1 - clamp01((t - t0) / FADE)) * wait(c, t)));
    }
    for (const c of loneB) {
      const t1 = full.get(c.row) ?? (c.head ? HEAD : 1 - FLASH);
      texts.push(text(c, c.x + ob.x, c.y + ob.y, c.anchor, c.rgb, 1, clamp01((t - (t1 - FADE)) / FADE)));
    }

    // A source cell stays until its last copy has left; a target shows once
    // the first has arrived. In between, every pair is a flying copy.
    for (const [a, list] of outOf) {
      if (list.some(p => t < p.t0)) texts.push(text(a, a.x + oa.x, a.y + oa.y, a.anchor, a.rgb, 1, wait(a, t)));
    }
    for (const [b, list] of into) {
      if (!list.some(p => t >= p.t1)) continue;
      let size = 1;
      const tf = flash.get(b);
      if (tf !== undefined && t > tf && t < tf + FLASH) {
        const k = Math.sin(Math.PI * (t - tf) / FLASH);
        size = 1 + 0.14 * k;
        const w = b.w * size + fs * 0.5, h = fs * 1.3, x = left(b) + ob.x - fs * 0.25 - b.w * (size - 1) * (b.anchor === 'end' ? 1 : 0);
        glow.push({ t: 'rect', x, y: b.y + ob.y - h / 2, w, h, r: h / 2, rgb: ink.accent2 || ink.accent, alpha: 0.32 * k });
      }
      texts.push(text(b, b.x + ob.x, b.y + ob.y, b.anchor, b.rgb, size, 1));
    }
    for (const p of pairs) {
      if (t < p.t0 || t >= p.t1) continue;
      const s = ease((t - p.t0) / (p.t1 - p.t0)), { a, b } = p;
      let ax, bx, anchor;
      if (a.anchor === b.anchor) { ax = a.x; bx = b.x; anchor = a.anchor; }
      else { ax = left(a); bx = left(b); anchor = 'start'; }
      const x0 = ax + oa.x, y0 = a.y + oa.y, x1 = bx + ob.x, y1 = b.y + ob.y;
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
      const cx = (x0 + x1) / 2 + dy / len * BEND * len, cy = (y0 + y1) / 2 - dx / len * BEND * len;
      const u = 1 - s;
      moving.push(text(a, u * u * x0 + 2 * u * s * cx + s * s * x1, u * u * y0 + 2 * u * s * cy + s * s * y1, anchor,
        mixRgb(a.rgb, b.rgb, s), 1 + LIFT * Math.sin(Math.PI * s), 1));
    }
    return { fs, prims: [...under, ...glow, ...texts, ...moving] };
  };
}
