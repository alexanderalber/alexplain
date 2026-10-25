// <pie>: reads the attributes into a spec for core/pie.js, or with levels= for
// core/sunburst.js. Drawing, theme and morph are shared with <bars> in chart.js.
import { layoutPie, resolvePie, makePieBlend } from './core/pie.js';
import { layoutSunburst, resolveSunburst, makeSunburstBlend, sunMorphable } from './core/sunburst.js';
import { splitColumns } from './core/chart.js';
import { parseList, parseWhere } from './core/scatter.js';

const MANY = 6;   // more slices than this are hard to read

export const PIE = {
  // Returns { spec, problems }; throws when the chart cannot be drawn.
  spec(el, table) {
    const a = n => el.getAttribute(n), problems = [];
    const columns = n => {
      const { cols, unknown } = splitColumns(a(n), table.columns);
      if (unknown.length) throw new Error(`${n}: column "${unknown.join('", "')}" missing in the data`);
      return cols;
    };
    let of = null, levels = null;
    if (el.hasAttribute('levels')) {
      levels = columns('levels');
      if (!levels.length) throw new Error('levels= names no column');
      for (const n of ['label', 'row', 'of']) if (el.hasAttribute(n)) problems.push(`${n}= and levels= together: using levels=`);
    } else if (el.hasAttribute('of')) {
      of = columns('of');
      if (el.hasAttribute('value')) problems.push('value= and of= together: using of=');
    }
    if (!levels && el.hasAttribute('focus')) problems.push('focus= only applies with levels=');
    if (!levels && el.hasAttribute('zoom')) problems.push('zoom only applies with levels=');
    if (levels && el.hasAttribute('max')) problems.push('max= does not apply with levels=');
    if (of && el.hasAttribute('max')) problems.push('max= and of= together: using of=, no gauge');
    if (levels && el.hasAttribute('pull')) problems.push('pull= only applies to a pie or donut, not with levels=');
    const num = n => {
      if (!el.hasAttribute(n)) return NaN;
      const v = Number(a(n));
      if (!Number.isFinite(v)) problems.push(`${n}="${a(n)}": number expected`);
      return v;
    };
    return {
      spec: {
        label: a('label') || null, value: of ? null : a('value') || null,
        row: el.hasAttribute('row') ? a('row') : null, of, levels,
        focus: levels && el.hasAttribute('focus') ? a('focus') : null,
        where: parseWhere(a('where')), highlight: parseList(a('highlight')),
        hole: num('hole'), start: num('start'), sweep: num('sweep'),
        turn: el.hasAttribute('turn') && a('turn') !== 'off',
        labels: a('labels') !== 'off',
        center: el.hasAttribute('center') ? a('center') : null,
        pull: el.hasAttribute('pull') ? a('pull') !== 'off' : null,
        max: levels ? NaN : num('max'),
      },
      problems,
    };
  },
  // <pie levels=… zoom>: a click zooms (chart.js).
  zoomable: el => el.hasAttribute('levels') && el.hasAttribute('zoom') && el.getAttribute('zoom') !== 'off',
  layout: (table, spec, box, opts) => (spec.levels ? layoutSunburst : layoutPie)(table, spec, box, opts),
  resolve: (L, theme) => (L.sun ? resolveSunburst : resolvePie)(L, theme),
  blend: (A, B, oa, ob) => (A.sun ? makeSunburstBlend : makePieBlend)(A, B, oa, ob),
  morphable: (A, B) => !!A.sun === !!B.sun && (!A.sun || sunMorphable(A, B)),
  problems(L, colors) {
    const out = [...(L.problems || [])];
    if (L.sun) {
      const n = Math.max(0, ...L.nodes.map(nd => (nd.color ?? -1) + 1));
      if (n > colors.series.length) out.push(`${n} categories in the inner ring, --ax-series has ${colors.series.length} colours; the colours repeat`);
      return out;
    }
    const used = L.items.filter(it => it.value > 0);
    if (used.length > MANY) out.push(`${used.length} slices are hard to read; use bars or group the small ones`);
    const n = Math.max(0, ...L.items.map(it => it.color + 1));
    if (n > colors.series.length) out.push(`${n} categories, --ax-series has ${colors.series.length} colours; the colours repeat`);
    return out;
  },
};
