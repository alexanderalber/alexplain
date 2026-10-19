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
      if (unknown.length) throw new Error(`of: Spalte "${unknown.join('", "')}" fehlt in den Daten`);
      of = cols;
    }
    if (el.hasAttribute('label') && !table.columns.includes(a('label'))) problems.push(`label="${a('label')}": Spalte fehlt in den Daten`);
    if (el.hasAttribute('range') && !parseRange(a('range'))) problems.push(`range="${a('range')}": zwei Zahlen erwartet, etwa range="0 10"`);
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
      ? [`${n} Zeilen, --ax-series hat ${colors.series.length} Farben; die Farben wiederholen sich`] : [];
    if (n > 5) out.push(`${n} Polygone sind schwer zu lesen; highlight= nehmen oder Zeilen weglassen`);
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
      else problems.push(`bins="${a('bins')}": ganze Zahl von 1 bis 200 erwartet`);
    }
    if (el.hasAttribute('range') && !parseRange(a('range'))) problems.push(`range="${a('range')}": zwei Zahlen erwartet, etwa range="0 100"`);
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
    return L.outside ? [`${L.outside} Werte liegen außerhalb von range= und fehlen im Histogramm`] : [];
  },
};
