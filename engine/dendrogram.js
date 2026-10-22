// <dendrogram>: reads the attributes into a spec for core/dendrogram.js. The
// tree itself is Newick text inside the tag, taken out of the DOM before the
// first drawing (inline). Drawing, theme and morph are shared with <bars> and
// <pie> in chart.js.
import { layoutDendrogram, resolveDendrogram, makeDendrogramBlend, dendrogramMorphable } from './core/dendrogram.js';
import { parseList } from './core/scatter.js';

export const DENDROGRAM = {
  family: 'dendrogram',
  // The text of the element, removed so that it never shows. Comments and
  // child elements are left alone.
  inline(el) {
    let text = '';
    for (const n of [...el.childNodes]) if (n.nodeType === Node.TEXT_NODE) { text += n.textContent; n.remove(); }
    return text.trim();
  },
  spec(el) {
    const a = n => el.getAttribute(n), problems = [];
    let cut = null;
    if (el.hasAttribute('cut')) {
      const v = Number(String(a('cut')).replace(',', '.'));
      if (Number.isFinite(v)) cut = v;
      else problems.push(`cut="${a('cut')}": eine Zahl erwartet, die Höhe des Schnitts`);
    }
    return {
      spec: {
        orient: ['h', 'up'].includes(a('orient')) ? a('orient') : 'v', cut, highlight: parseList(a('highlight')),
        yLabel: el.hasAttribute('y-label') ? a('y-label') : null,
      },
      problems,
    };
  },
  layout: layoutDendrogram,
  resolve: resolveDendrogram,
  blend: makeDendrogramBlend,
  morphable: dendrogramMorphable,
  problems(L, colors) {
    const out = [...L.problems];
    if (L.clusters > colors.series.length) out.push(`${L.clusters} Cluster unter dem Schnitt, --ax-series hat ${colors.series.length} Farben; die Farben wiederholen sich`);
    return out;
  },
};
