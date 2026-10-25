// <lines>: reads the attributes into a spec for core/lines.js. Drawing, theme
// and morph are shared with <bars> and <pie> in chart.js; the reveal
// animation (attribute reveal) runs there too. stack piles the series up
// (core/lines.js, stackSeries).
import { layoutLines, resolveLines, makeLinesBlend, linesMorphable } from './core/lines.js';
import { splitColumns, parseErr } from './core/chart.js';
import { parseList, parseWhere, parseRange } from './core/scatter.js';

const on = (el, n) => el.hasAttribute(n) && el.getAttribute(n) !== 'off';

export const LINES = {
  family: 'lines',
  spec(el, table) {
    const a = n => el.getAttribute(n), problems = [];
    const density = el.hasAttribute('density') ? a('density') : null;
    let y = [];
    if (el.hasAttribute('y')) {
      const { cols, unknown } = splitColumns(a('y'), table.columns);
      if (unknown.length) throw new Error(`y: column "${unknown.join('", "')}" missing in the data`);
      y = cols;
    }
    if (density) {
      for (const n of ['x', 'y', 'band']) if (el.hasAttribute(n)) problems.push(`${n}= does not apply together with density=; the curves come from the values`);
    } else if (el.hasAttribute('bandwidth')) problems.push('bandwidth= only applies together with density=');
    if (y.length > 1 && el.hasAttribute('series')) problems.push('series= only applies with one column in y=; with several, each column is a series');
    const band = density ? { pairs: [], problems: [] } : parseErr(a('band'), table.columns);
    problems.push(...band.problems.map(p => p.replace('err=', 'band=')));
    let bandwidth = null;
    if (el.hasAttribute('bandwidth')) {
      const v = Number(String(a('bandwidth')).replace(',', '.'));
      if (v > 0) bandwidth = v; else problems.push(`bandwidth="${a('bandwidth')}": a number greater than 0 expected (factor, 1 = default)`);
    }
    for (const n of ['range', 'x-range']) {
      if (el.hasAttribute(n) && !parseRange(a(n))) problems.push(`${n}="${a(n)}": two numbers expected, e.g. ${n}="0 100"`);
    }
    // stack: from 0 (empty, zero), percent or wiggle; off: none.
    let stack = null;
    if (el.hasAttribute('stack')) {
      const v = String(a('stack')).trim();
      stack = { '': 'zero', on: 'zero', zero: 'zero', percent: 'percent', wiggle: 'wiggle', off: null }[v];
      if (stack === undefined) { problems.push(`stack="${v}": allowed are (empty), percent, wiggle`); stack = 'zero'; }
    }
    return {
      spec: {
        x: density ? null : a('x') || null, y: density ? [] : y,
        series: el.hasAttribute('series') && !(y.length > 1) ? a('series') : null,
        density, band: band.pairs, bandwidth, fill: on(el, 'fill'),
        where: parseWhere(a('where')), highlight: parseList(a('highlight')), legend: a('legend') !== 'off',
        xLabel: el.hasAttribute('x-label') ? a('x-label') : null,
        yLabel: el.hasAttribute('y-label') ? a('y-label') : null,
        range: parseRange(a('range')), xRange: parseRange(a('x-range')),
        stack, labels: a('labels') === 'inside' ? 'inside' : null,
      },
      problems,
    };
  },
  layout: layoutLines,
  resolve: resolveLines,
  blend: makeLinesBlend,
  morphable: linesMorphable,
  // The curves grow from the left when the slide comes up.
  reveal: el => on(el, 'reveal'),
  problems(L, colors) {
    const out = [...L.problems];
    const n = L.series.length;
    if (n > colors.series.length && !L.series.some(s => s.hl)) out.push(`${n} series, --ax-series has ${colors.series.length} colours; the colours repeat`);
    return out;
  },
};
