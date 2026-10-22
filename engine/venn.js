// <venn> and <upset>: read the attributes into specs for core/venn.js and
// core/upset.js. Drawing, theme and morph are shared with <bars> and <pie>
// in chart.js. Both count the same regions, so a Venn diagram falls apart
// into its UpSet plot and back (makeSetBlend).
import { layoutVenn, resolveVenn } from './core/venn.js';
import { layoutUpset, resolveUpset, makeSetBlend, setsMorphable, SORTS } from './core/upset.js';
import { splitColumns, parseValues } from './core/chart.js';
import { parseList, parseWhere } from './core/scatter.js';

// The attributes both read.
function common(el, table, problems) {
  const a = n => el.getAttribute(n);
  if (!el.hasAttribute('sets')) throw new Error('sets= missing: the columns of the sets (0 or 1 each)');
  const { cols, unknown } = splitColumns(a('sets'), table.columns);
  if (unknown.length) throw new Error(`sets: column "${unknown.join('", "')}" missing in the data`);
  let value = null;
  if (el.hasAttribute('value')) {
    if (table.columns.includes(a('value'))) value = a('value');
    else problems.push(`value="${a('value')}": column missing in the data, counting instead`);
  }
  return {
    sets: cols, value,
    where: parseWhere(a('where')),
    highlight: parseList(a('highlight')),
    values: el.hasAttribute('values') ? parseValues(a('values')) : 'auto',
  };
}

// From venn to upset and back the regions fly one after the other and take
// longer than a slide change: three times speed, or duration= in ms (on
// either element, the larger wins). Within one kind speed.
function duration(a, b, speed) {
  const ms = [a, b].map(el => Number(el.getAttribute('duration'))).filter(v => Number.isFinite(v) && v > 0);
  if (ms.length) return Math.max(...ms);
  return a.localName === b.localName ? speed : 3 * speed;
}

const shared = {
  family: 'sets',
  blend: makeSetBlend,
  morphable: setsMorphable,
  problems: L => L.problems,
  duration,
};

export const VENN = {
  ...shared,
  spec(el, table) {
    const problems = [];
    return { spec: common(el, table, problems), problems };
  },
  layout: layoutVenn,
  resolve: resolveVenn,
};

export const UPSET = {
  ...shared,
  spec(el, table) {
    const problems = [], sort = el.getAttribute('sort') || 'desc';
    if (!SORTS.includes(sort)) problems.push(`sort="${sort}": allowed are ${SORTS.join(', ')}`);
    return { spec: { ...common(el, table, problems), sort }, problems };
  },
  layout: layoutUpset,
  resolve: resolveUpset,
};
