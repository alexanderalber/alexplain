// <datatable>: a table from <data>, with sortable columns and an optional
// live filter field. Also marks number columns in hand-written <table>s so
// they align right. The logic lives in core/table.js.
import { parseColumns, parseSort, buildTable } from './core/table.js';
import { parseWhere, parseList } from './core/scatter.js';
import { readNumber } from './core/data.js';
import { slideOf } from './warn.js';
import { pageLocale } from './locale.js';

export function setupTables(deck, tables) {
  for (const el of deck.querySelectorAll('slide datatable')) new DataTable(el, tables);
  for (const t of deck.querySelectorAll('slide table')) if (!t.closest('datatable')) alignNumbers(t);
}

class DataTable {
  constructor(el, tables) {
    this.el = el;
    const a = n => el.getAttribute(n);
    this.sort = parseSort(a('sort'));
    this.locale = pageLocale();
    if (el.hasAttribute('filter')) {
      this.input = document.createElement('input');
      Object.assign(this.input, { type: 'text', className: 'ax-filter', placeholder: 'Filter', value: a('filter') || '',
        spellcheck: false, autocomplete: 'off' });
      this.input.addEventListener('input', () => {
        // Keep the block from jumping while the audience watches it shrink:
        // on the first keystroke, width and height stay as they are.
        if (!this.el.style.minHeight) this.el.style.minHeight = this.el.offsetHeight + 'px';
        this.render();
        this.scroll.scrollTop = 0;
      });
      el.append(this.input);
    }
    this.scroll = document.createElement('div');
    this.scroll.className = 'ax-table-scroll';
    this.table = document.createElement('table');
    this.scroll.append(this.table);
    this.count = document.createElement('div');
    this.count.className = 'ax-table-count';
    el.append(this.scroll, this.count);
    // A click on a column title sorts by it; a second click reverses.
    this.table.addEventListener('click', e => {
      const th = e.target.closest('th');
      if (!th || !this.data) return;
      const col = th.dataset.col;
      this.sort = { col, desc: this.sort?.col === col ? !this.sort.desc : false };
      this.render();
    });
    const t = tables.get(a('data'));
    if (!t) { this.fail(`<data id="${a('data')}"> not found`); return; }
    t.then(data => { this.data = data; this.render(); }).catch(err => this.fail(err.message));
    // Column widths are measured with the real font.
    document.fonts?.ready.then(() => { this.widths = null; if (this.data) this.render(); });
  }

  // Width of every column over all rows (not just the ones on screen), so
  // sorting and filtering never change the width of the table.
  measureWidths(heads, spec) {
    const all = buildTable(this.data, { ...spec, query: '', limit: 0 });
    const cs = getComputedStyle(this.table);
    const fs = parseFloat(cs.fontSize) || 34;
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`;
    // Digits are tabular in the table (font-variant-numeric) and canvas knows
    // no tabular figures, so measure every digit as the widest one of this
    // font. With tabular figures that is any digit; a font without them (a
    // handwriting face of a skin) then still gets columns wide enough.
    const wide = [...'0123456789'].reduce((a, d) => (ctx.measureText(d).width > ctx.measureText(a).width ? d : a), '0');
    const w = t => ctx.measureText(String(t).replace(/\d/g, wide)).width;
    return heads.map((h, i) => Math.ceil(Math.max(w(h.title + ' ↓'), ...all.rows.map(r => w(r.cells[i]))) + 1.8 * fs + 2));
  }

  fail(msg) {
    console.error(`alexplain: ${slideOf(this.el)}<datatable>: ${msg}`, this.el);
    this.el.dataset.axError = msg;
  }

  render() {
    const a = n => this.el.getAttribute(n);
    const spec = {
      columns: parseColumns(a('columns'), this.data.columns), where: parseWhere(a('where')),
      highlight: parseList(a('highlight')), key: this.data.key, sort: this.sort,
      limit: Number(a('rows')) || 0, query: this.input?.value, locale: this.locale,
    };
    let T;
    try {
      T = buildTable(this.data, spec);
      this.widths ||= this.measureWidths(T.heads, spec);
    } catch (err) { this.fail(err.message); return; }
    const cols = document.createElement('colgroup');
    for (const w of this.widths) {
      const col = document.createElement('col');
      col.style.width = w + 'px';
      cols.append(col);
    }
    this.table.style.width = this.widths.reduce((s, w) => s + w, 0) + 'px';
    const cell = (tag, text, cls) => {
      const c = document.createElement(tag);
      c.textContent = text;
      if (cls) c.className = cls;
      return c;
    };
    const head = document.createElement('tr');
    for (const h of T.heads) {
      const th = cell('th', h.title, [h.numeric && 'ax-num', h.sort && 'ax-sorted-' + h.sort].filter(Boolean).join(' '));
      th.dataset.col = h.col;
      head.append(th);
    }
    const body = document.createElement('tbody');
    for (const r of T.rows) {
      const tr = document.createElement('tr');
      tr.dataset.key = String(r.key);   // for own CSS and effect modules
      if (r.accent) tr.className = 'ax-accent';
      r.cells.forEach((text, i) => tr.append(cell('td', text, T.heads[i].numeric ? 'ax-num' : '')));
      body.append(tr);
    }
    const thead = document.createElement('thead');
    thead.append(head);
    this.table.replaceChildren(cols, thead, body);
    // "40 of 300" when the filter hides rows, "10 of 300" when rows= cuts
    // the list, both when both apply. Nothing when every row is on screen.
    const n = v => new Intl.NumberFormat(this.locale).format(v);
    this.count.textContent = T.matched < T.total
      ? `${n(T.matched)} of ${n(T.total)}` + (T.shown < T.matched ? `, ${n(T.shown)} shown` : '')
      : T.shown < T.total ? `${n(T.shown)} of ${n(T.total)}` : '';
  }
}

// Hand-written tables: a column whose cells are all numbers aligns right.
function alignNumbers(table) {
  const rows = [...table.rows];
  const width = Math.max(0, ...rows.map(r => r.cells.length));
  for (let c = 0; c < width; c++) {
    const body = rows.map(r => r.cells[c]).filter(x => x && x.tagName === 'TD' && x.textContent.trim() !== '');
    if (!body.length || !body.every(x => Number.isFinite(readNumber(x.textContent.replace(/[\s .](?=\d{3}\b)/g, ''), true)))) continue;
    for (const r of rows) r.cells[c]?.classList.add('ax-num');
  }
}
