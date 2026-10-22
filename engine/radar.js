// <radar> and <histogram>: read the attributes into specs for core/radar.js
// and core/histogram.js. Drawing, theme and morph are shared with <bars> and
// <pie> in chart.js.
import { layoutRadar, resolveRadar, makeRadarBlend, radarMorphable } from './core/radar.js';
import { layoutHistogram, resolveHistogram, makeHistogramBlend, histogramMorphable } from './core/histogram.js';
import { splitColumns, parseValues } from './core/chart.js';
import { parseList, parseWhere, parseRange } from './core/scatter.js';

export const RADAR = {
  family: 'radar',
  spec(el, table) {
    const a = n => el.getAttribute(n), problems = [];
    let of = null;
    if (el.hasAttribute('of')) {
      const { cols, unknown } = splitColumns(a('of'), table.columns);
      if (unknown.length) throw new Error(`of: column "${unknown.join('", "')}" missing in the data`);
      of = cols;
    }
    if (el.hasAttribute('label') && !table.columns.includes(a('label'))) problems.push(`label="${a('label')}": column missing in the data`);
    if (el.hasAttribute('range') && !parseRange(a('range'))) problems.push(`range="${a('range')}": two numbers expected, e.g. range="0 10"`);
    return {
      spec: {
        label: el.hasAttribute('label') && table.columns.includes(a('label')) ? a('label') : null, of,
        range: parseRange(a('range')), where: parseWhere(a('where')), highlight: parseList(a('highlight')),
      },
      problems,
    };
  },
  layout: layoutRadar,
  resolve: resolveRadar,
  blend: makeRadarBlend,
  morphable: radarMorphable,
  problems(L, colors) {
    const n = L.polys.length;
    const out = n > colors.series.length && !L.polys.some(p => p.color === 'accent')
      ? [`${n} rows, --ax-series has ${colors.series.length} colours; the colours repeat`] : [];
    if (n > 5) out.push(`${n} polygons are hard to read; use highlight= or leave rows out`);
    return out;
  },
};

export const HISTOGRAM = {
  family: 'histogram',
  spec(el, table) {
    const a = n => el.getAttribute(n), problems = [];
    let bins = null;
    if (el.hasAttribute('bins')) {
      const v = Number(a('bins'));
      if (Number.isInteger(v) && v >= 1 && v <= 200) bins = v;
      else problems.push(`bins="${a('bins')}": whole number from 1 to 200 expected`);
    }
    if (el.hasAttribute('range') && !parseRange(a('range'))) problems.push(`range="${a('range')}": two numbers expected, e.g. range="0 100"`);
    return {
      spec: {
        x: a('x') || null, bins, range: parseRange(a('range')), where: parseWhere(a('where')),
        values: el.hasAttribute('values') ? parseValues(a('values')) : null,
        xLabel: el.hasAttribute('x-label') ? a('x-label') : null,
        yLabel: el.hasAttribute('y-label') ? a('y-label') : null,
      },
      problems,
    };
  },
  layout: layoutHistogram,
  resolve: resolveHistogram,
  blend: makeHistogramBlend,
  morphable: histogramMorphable,
  problems(L) {
    return L.outside ? [`${L.outside} values lie outside range= and are missing from the histogram`] : [];
  },
};
