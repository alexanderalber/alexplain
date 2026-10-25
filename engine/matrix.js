// <matrix> and <sankey>: read the attributes into specs for core/matrix.js
// and core/sankey.js. Drawing, theme and morph are shared with <bars> and
// <pie> in chart.js. Both draw the same flow layout, so a matrix unfolds
// into a sankey and back (makeFlowBlend).
import { layoutMatrix, resolveMatrix, NORMS } from './core/matrix.js';
import { layoutSankey, resolveSankey, makeFlowBlend, flowMorphable, COLORS } from './core/sankey.js';
import { splitColumns, parseValues } from './core/chart.js';
import { parseList } from './core/scatter.js';
import { loadColormap } from './cmap.js';

// The attributes both read.
function common(el, table, problems) {
  const a = n => el.getAttribute(n);
  let of = null;
  if (el.hasAttribute('of')) {
    const { cols, unknown } = splitColumns(a('of'), table.columns);
    if (unknown.length) throw new Error(`of: column "${unknown.join('", "')}" missing in the data`);
    of = cols;
  }
  if (el.hasAttribute('label') && !table.columns.includes(a('label'))) problems.push(`label="${a('label')}": column missing in the data`);
  return {
    label: el.hasAttribute('label') && table.columns.includes(a('label')) ? a('label') : null, of,
    highlight: parseList(a('highlight')),
    values: el.hasAttribute('values') ? parseValues(a('values')) : 'auto',
    xLabel: el.hasAttribute('x-label') ? a('x-label') : null,
    yLabel: el.hasAttribute('y-label') ? a('y-label') : null,
  };
}

// From matrix to sankey and back the cells unfold row by row and take
// longer than a slide change: three times speed, or duration= in ms (on
// either element, the larger wins). Within one kind speed.
function duration(a, b, speed) {
  const ms = [a, b].map(el => Number(el.getAttribute('duration'))).filter(v => Number.isFinite(v) && v > 0);
  if (ms.length) return Math.max(...ms);
  return a.localName === b.localName ? speed : 3 * speed;
}

const shared = {
  family: 'flow',
  blend: makeFlowBlend,
  morphable: flowMorphable,
  problems: L => L.problems,
  duration,
};

export const MATRIX = {
  ...shared,
  // cmap= may name a JSON file, fetched before the first layout.
  preload: el => loadColormap(el.getAttribute('cmap')),
  spec(el, table, loaded) {
    const problems = [], norm = el.getAttribute('norm') || 'none';
    if (!NORMS.includes(norm)) problems.push(`norm="${norm}": allowed are ${NORMS.join(', ')}`);
    const cmap = el.getAttribute('cmap') || null;
    return { spec: { ...common(el, table, problems), norm, cmap: cmap && { src: cmap, loaded: loaded ?? null } }, problems };
  },
  layout: layoutMatrix,
  resolve: resolveMatrix,
};

export const SANKEY = {
  ...shared,
  spec(el, table) {
    const problems = [], color = el.getAttribute('color') || 'class';
    if (!COLORS.includes(color)) problems.push(`color="${color}": allowed are ${COLORS.join(', ')}`);
    return { spec: { ...common(el, table, problems), color }, problems };
  },
  layout: layoutSankey,
  resolve: resolveSankey,
  problems(L, colors) {
    const n = L.mode === 'class' ? L.data.names.length : 0;
    const own = L.problems || [];
    return n > colors.series.length ? [...own, `${n} classes, --ax-series has ${colors.series.length} colours; the colours repeat`] : own;
  },
};
