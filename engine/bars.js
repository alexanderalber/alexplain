// <bars>: reads the attributes into a spec for core/bars.js. Drawing, theme
// and morph are shared with <pie> in chart.js.
import { layoutBars, resolveBars, makeBarsBlend, barsMorphable } from './core/bars.js';
import { splitColumns, parseErr, parseValues } from './core/chart.js';
import { parseList, parseWhere, parseRange } from './core/scatter.js';

export const BARS = {
  // Returns { spec, problems }; throws when the chart cannot be drawn.
  spec(el, table) {
    const a = n => el.getAttribute(n), problems = [];
    const given = ['value', 'stack', 'group'].filter(n => el.hasAttribute(n));
    if (!given.length) throw new Error('value, stack oder group fehlt');
    if (given.length > 1) problems.push(`nur eines von value, stack, group angeben; es gilt ${given[0]}`);
    const mode = given[0];
    const { cols: series, unknown } = splitColumns(a(mode), table.columns);
    if (unknown.length) throw new Error(`${mode}: Spalte "${unknown.join('", "')}" fehlt in den Daten`);
    if (mode === 'value' && series.length > 1) {
      problems.push('value= nimmt eine Spalte, für mehrere stack= oder group= nehmen');
      series.length = 1;
    }
    const err = parseErr(a('err'), table.columns);
    problems.push(...err.problems);
    if (err.pairs.length && mode === 'stack') problems.push('err= gilt nicht für gestapelte Balken');
    if (err.pairs.length > series.length) problems.push('err= hat mehr Spaltenpaare als Serien');
    if (el.hasAttribute('range') && !parseRange(a('range'))) problems.push(`range="${a('range')}": zwei Zahlen erwartet, etwa range="0 100"`);
    return {
      spec: {
        label: a('label') || null, mode, series,
        sort: el.hasAttribute('sort') ? a('sort') : null,
        where: parseWhere(a('where')), highlight: parseList(a('highlight')),
        values: el.hasAttribute('values') ? parseValues(a('values')) : 'auto',
        err: err.pairs, range: parseRange(a('range')),
        // value-label names the value axis in either orientation; x-label is the old name.
        xLabel: el.hasAttribute('value-label') ? a('value-label') : el.hasAttribute('x-label') ? a('x-label') : null,
        orient: a('orient') === 'v' ? 'v' : 'h', legend: a('legend') !== 'off',
      },
      problems,
    };
  },
  layout: layoutBars,
  resolve: resolveBars,
  blend: makeBarsBlend,
  morphable: barsMorphable,
  problems(L, colors) {
    const n = L.mode === 'value' ? 1 : Math.max(0, ...L.bars.map(b => b.s + 1));
    return n > colors.series.length ? [`${n} Serien, --ax-series hat ${colors.series.length} Farben: ab Serie ${colors.series.length + 1} wiederholen sich die Farben (kein Fehler, nur schwerer zu unterscheiden)`] : [];
  },
};
