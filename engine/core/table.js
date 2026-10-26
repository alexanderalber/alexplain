// Tables for <datatable>, DOM-free: columns, sorting, the live filter and
// cell formatting. Works on the tables from core/data.js.
import { DEFAULT_LOCALE } from './locale.js';
import { parseWhere, matchWhere, formatNumber } from './scatter.js';
import { readNumber } from './data.js';

// "name, strecke_km = Strecke in km" -> [{ col, title }]. Empty: every column.
export function parseColumns(str, columns) {
  const list = String(str || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!list.length) return columns.map(col => ({ col, title: col }));
  return list.map(s => {
    const m = /^(.*?)\s*=\s*(.*)$/.exec(s);
    return m ? { col: m[1], title: m[2] } : { col: s, title: s };
  });
}

// "strecke_km desc" -> { col, desc }; empty -> null.
export function parseSort(str) {
  const p = String(str || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length) return null;
  const dir = p.at(-1).toLowerCase();
  const desc = dir === 'desc', explicit = desc || dir === 'asc';
  return { col: (explicit && p.length > 1 ? p.slice(0, -1) : p).join(' '), desc };
}

// Digits after the decimal point that show every value of a column, at most 3.
export function decimals(values) {
  let d = 0;
  for (const v of values) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    while (d < 3 && Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) > 1e-6 * Math.max(1, Math.abs(v * 10 ** d))) d++;
  }
  return d;
}

export function formatCell(v, { numeric, digits = 0, locale = DEFAULT_LOCALE }) {
  if (v === null || v === undefined || v === '') return '';
  if (!numeric || typeof v !== 'number') return String(v);
  return formatNumber(v, { step: 10 ** -digits, locale, grouping: Math.abs(v) >= 10000 });
}

// What the audience types into the filter field. A condition in the syntax
// of where ("strecke_km > 20", column name or column title) filters by value;
// anything else is a search: every word must occur in one of the shown cells.
// An unfinished condition ("strecke_km >") filters nothing yet.
export function makeFilter(query, heads) {
  const q = String(query || '').trim();
  if (!q) return () => true;
  if (/[<>=]/.test(q)) {
    const byName = new Map();
    for (const h of heads) for (const n of [h.col, h.title]) byName.set(n.toLocaleLowerCase(), h.col);
    const conds = parseWhere(q).filter(c => c.value !== '' && byName.has(c.col.toLocaleLowerCase()))
      .map(c => ({ ...c, col: byName.get(c.col.toLocaleLowerCase()), value: typeof c.value === 'string' && Number.isFinite(readNumber(c.value, true)) ? readNumber(c.value, true) : c.value }));
    return conds.length ? row => matchWhere(row, conds) : () => true;
  }
  const words = q.toLocaleLowerCase().split(/\s+/);
  return (row, text) => words.every(w => text.includes(w));
}

// Stable sort; empty cells last in both directions.
export function sortRows(rows, sort, collator = new Intl.Collator(DEFAULT_LOCALE, { numeric: true })) {
  if (!sort) return rows.slice();
  const s = sort.desc ? -1 : 1;
  return rows.map((row, i) => ({ row, i })).sort((p, q) => {
    const a = p.row[sort.col], b = q.row[sort.col];
    const ea = a === null || a === undefined, eb = b === null || b === undefined;
    if (ea || eb) return ea === eb ? p.i - q.i : ea ? 1 : -1;
    const c = typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
    return c * s || p.i - q.i;
  }).map(x => x.row);
}

// Everything the DOM needs to draw one <datatable>.
// spec: { columns: [{col, title}], where, highlight, key, sort, limit, query, locale }
// Returns { heads, rows: [{ key, cells, accent }], shown, matched, total }, or
// throws on unknown columns.
export function buildTable(table, spec) {
  const locale = spec.locale || DEFAULT_LOCALE;
  const missing = spec.columns.filter(c => !table.columns.includes(c.col)).map(c => c.col);
  if (spec.sort && !table.columns.includes(spec.sort.col)) missing.push(spec.sort.col);
  if (missing.length) throw new Error(`column ${missing.map(c => `"${c}"`).join(', ')} does not exist`);
  const heads = spec.columns.map(({ col, title }) => {
    const numeric = table.types[col] === 'number';
    return { col, title, numeric, digits: numeric ? decimals(table.rows.map(r => r[col])) : 0,
      sort: spec.sort?.col === col ? (spec.sort.desc ? 'desc' : 'asc') : null };
  });
  const line = new Map(table.rows.map((r, n) => [r, n + 1]));
  const base = table.rows.filter(r => matchWhere(r, spec.where || []));
  const cellsOf = row => heads.map(h => formatCell(row[h.col], { numeric: h.numeric, digits: h.digits, locale }));
  const keep = makeFilter(spec.query, heads);
  const matched = sortRows(base, spec.sort, new Intl.Collator(locale, { numeric: true }))
    .map(row => ({ row, cells: cellsOf(row) }))
    .filter(x => keep(x.row, x.cells.join('\u0001').toLocaleLowerCase()));
  const high = new Set(spec.highlight || []);
  const limit = spec.limit > 0 ? spec.limit : Infinity;
  const rows = matched.slice(0, limit).map(({ row, cells }) => {
    const key = spec.key ? String(row[spec.key] ?? '') : String(line.get(row));
    return { key, cells, accent: high.has(key) };
  });
  return { heads, rows, shown: rows.length, matched: matched.length, total: base.length };
}
