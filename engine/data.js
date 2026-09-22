// <data>: loads every table of the deck once. <scatter> and <datatable>
// both read from here. The parsing lives in core/data.js.
import { tableFromCSV, tableFromJSON } from './core/data.js';

// Map of id -> Promise of { columns, rows, types, key }. key is the column
// that names a row (key="..." on <data>), or null.
export function loadTables(deck) {
  const tables = new Map();
  for (const node of deck.querySelectorAll(':scope > data[id]')) {
    tables.set(node.id, loadTable(node).then(t => {
      const k = node.getAttribute('key');
      return { ...t, key: k && t.columns.includes(k) ? k : null };
    }));
  }
  return tables;
}

async function loadTable(node) {
  const src = node.getAttribute('src');
  const text = src ? await (await fetch(src)).text() : node.textContent;
  const json = /\.json(\?|$)/i.test(src || '') || /^\s*\[/.test(text);
  return json ? tableFromJSON(JSON.parse(text)) : tableFromCSV(text.replace(/^\s*\n/, ''));
}
