// Data tables for <data>: CSV/TSV or JSON in, one table out. DOM-free.
//
// A table is { columns: [name, ...], rows: [{name: value}, ...],
// types: {name: 'number' | 'text'} }. A column is 'number' when every
// non-empty cell reads as a number; empty cells become null.

// Split CSV text into records. The delimiter is whichever of ; tab , occurs
// most often in the header line. Quotes follow RFC 4180 ("" is a quote).
export function parseCSV(text) {
  text = String(text).replace(/^﻿/, '');
  const head = text.split(/\r?\n/, 1)[0];
  const count = c => head.split(c).length - 1;
  const delim = [';', '\t', ','].reduce((best, c) => (count(c) > count(best) ? c : best), ',');
  const records = [];
  let rec = [], cell = '', quoted = false, i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 2; continue; }
      if (ch === '"') { quoted = false; i++; continue; }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell === '') { quoted = true; i++; continue; }
    if (ch === delim) { rec.push(cell); cell = ''; i++; continue; }
    if (ch === '\r' || ch === '\n') {
      rec.push(cell); cell = '';
      if (rec.some(c => c.trim() !== '')) records.push(rec);
      rec = [];
      i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    cell += ch; i++;
  }
  rec.push(cell);
  if (rec.some(c => c.trim() !== '')) records.push(rec);
  return { records, delim };
}

// "1.5", "-3e4", and with ; as delimiter also the German "1,5". Else NaN.
export function readNumber(str, decimalComma = false) {
  let s = String(str).trim();
  if (decimalComma && /^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return NaN;
  return Number(s);
}

export function tableFromCSV(text) {
  const { records, delim } = parseCSV(text);
  if (!records.length) return { columns: [], rows: [], types: {} };
  const columns = records[0].map(c => c.trim());
  const cells = records.slice(1).map(r => Object.fromEntries(columns.map((c, k) => [c, (r[k] ?? '').trim()])));
  return typed(columns, cells, v => readNumber(v, delim === ';'));
}

// An array of objects. Column order is first appearance.
export function tableFromJSON(value) {
  const list = Array.isArray(value) ? value : [];
  const columns = [];
  for (const row of list) for (const c of Object.keys(row || {})) if (!columns.includes(c)) columns.push(c);
  const cells = list.map(r => Object.fromEntries(columns.map(c => [c, r?.[c] ?? ''])));
  return typed(columns, cells, v => (typeof v === 'number' ? v : readNumber(v)));
}

function typed(columns, cells, num) {
  const empty = v => v === null || v === undefined || v === '';
  const types = {};
  for (const c of columns) {
    const vals = cells.map(r => r[c]).filter(v => !empty(v));
    types[c] = vals.length && vals.every(v => Number.isFinite(num(v))) ? 'number' : 'text';
  }
  const rows = cells.map(r => Object.fromEntries(columns.map(c => {
    const v = r[c];
    if (empty(v)) return [c, null];
    return [c, types[c] === 'number' ? num(v) : String(v)];
  })));
  return { columns, rows, types };
}
