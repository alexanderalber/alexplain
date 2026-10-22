// <lines>: reads the attributes into a spec for core/lines.js. Drawing, theme
// and morph are shared with <bars> and <pie> in chart.js; the reveal
// animation (attribute reveal) runs there too.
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
      if (unknown.length) throw new Error(`y: Spalte "${unknown.join('", "')}" fehlt in den Daten`);
      y = cols;
    }
    if (density) {
      for (const n of ['x', 'y', 'band']) if (el.hasAttribute(n)) problems.push(`${n}= gilt nicht zusammen mit density=; die Kurven kommen aus den Werten`);
    } else if (el.hasAttribute('bandwidth')) problems.push('bandwidth= gilt nur zusammen mit density=');
    if (y.length > 1 && el.hasAttribute('series')) problems.push('series= gilt nur mit einer Spalte in y=; mit mehreren ist jede Spalte eine Serie');
    const band = density ? { pairs: [], problems: [] } : parseErr(a('band'), table.columns);
    problems.push(...band.problems.map(p => p.replace('err=', 'band=')));
    let bandwidth = null;
    if (el.hasAttribute('bandwidth')) {
      const v = Number(String(a('bandwidth')).replace(',', '.'));
      if (v > 0) bandwidth = v; else problems.push(`bandwidth="${a('bandwidth')}": eine Zahl größer 0 erwartet (Faktor, 1 = Standard)`);
    }
    for (const n of ['range', 'x-range']) {
      if (el.hasAttribute(n) && !parseRange(a(n))) problems.push(`${n}="${a(n)}": zwei Zahlen erwartet, etwa ${n}="0 100"`);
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
    if (n > colors.series.length && !L.series.some(s => s.hl)) out.push(`${n} Serien, --ax-series hat ${colors.series.length} Farben; die Farben wiederholen sich`);
    return out;
  },
};
