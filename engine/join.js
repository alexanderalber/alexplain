// <join>: reads the attributes into a spec for core/join.js. Drawing, theme
// and morph are shared with <bars> and <pie> in chart.js; the tables come
// from several <data> (tables=), not one.
import { layoutJoin, resolveJoin, makeJoinBlend, joinMorphable, parseTables, parseOn, STEPS } from './core/join.js';
import { parseColumns } from './core/table.js';
import { parseList, parseWhere } from './core/scatter.js';

export const JOIN = {
  // The <data> ids, top table first.
  sources: el => parseTables(el.getAttribute('tables')).map(t => t.id),
  // tables: the loaded tables in the order of sources(). Returns { spec, problems }.
  spec(el, tables) {
    const a = n => el.getAttribute(n), problems = [];
    const list = parseTables(a('tables'));
    if (list.length < 2) throw new Error('tables= names fewer than two <data>');
    const step = a('step') || 'sources';
    if (!STEPS.includes(step)) throw new Error(`step="${step}": allowed are ${STEPS.join(', ')}`);
    return {
      spec: {
        tables: list, step, on: parseOn(a('on'), list.length - 1),
        pivot: a('pivot') || null,
        columns: el.hasAttribute('columns') ? parseColumns(a('columns'), []) : null,
        where: parseWhere(a('where')), highlight: parseList(a('highlight')),
        left: el.hasAttribute('left') && a('left') !== 'off',
      },
      problems,
      sources: list.map((t, i) => ({ id: t.id, title: t.title, table: tables[i] })),
    };
  },
  layout: (sources, spec, box, opts) => layoutJoin(sources, spec, box, opts),
  resolve: resolveJoin,
  blend: makeJoinBlend,
  morphable: joinMorphable,
  problems: L => L.problems,
  // From one step to another the morph takes longer than a slide change: the
  // rows go one after the other. duration= in ms on either <join>, the larger
  // wins; else three times speed. Within one step (highlight=, where=) speed.
  duration(a, b, speed) {
    const ms = [a, b].map(el => Number(el.getAttribute('duration'))).filter(v => Number.isFinite(v) && v > 0);
    if (ms.length) return Math.max(...ms);
    const step = el => el.getAttribute('step') || 'sources';
    return step(a) === step(b) ? speed : 3 * speed;
  },
};
