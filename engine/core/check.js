// Checks the attributes of alexplain's own tags against what the engine reads,
// so a typo (layuot="split", to="tase") becomes a warning instead of silently
// doing nothing. No DOM access here; deck.js walks the elements.

// Attributes every element may carry, alexplain tags included.
const GLOBAL = new Set(['id', 'class', 'style', 'title', 'lang', 'hidden', 'morph', 'at']);

// Tag -> attributes the engine reads. Keep in step with engine/REFERENCE.md.
export const TAGS = {
  deck: ['theme', 'themes', 'font', 'sans', 'sans-src', 'footer', 'progress', 'speed', 'gap', 'parallax', 'fx', 'texture-params'],
  slide: ['bare', 'layout', 'transition', 'texture', 'sound', 'sound-volume', 'sound-leave'],
  backdrop: ['layer'],
  demo: ['src', 'still', 'keys'],
  data: ['src', 'key'],
  scatter: ['data', 'x', 'y', 'color', 'cmap', 'size', 'r', 'x-label', 'y-label', 'color-label',
            'x-range', 'y-range', 'color-range', 'where', 'highlight', 'label', 'mark', 'bandwidth', 'shadow'],
  bars: ['data', 'label', 'value', 'stack', 'group', 'sort', 'where', 'highlight', 'values', 'err', 'range',
         'x-label', 'value-label', 'orient', 'legend'],
  pie: ['data', 'label', 'value', 'row', 'of', 'levels', 'focus', 'where', 'hole', 'start', 'sweep', 'highlight', 'turn', 'labels', 'center', 'zoom'],
  diagram: ['grid', 'show-grid'],
  box: ['name', 'shape', 'fill'],
  arrow: ['from', 'to', 'route', 'via', 'head', 'dashed', 'flip'],
  datatable: ['data', 'columns', 'sort', 'rows', 'where', 'highlight', 'filter'],
  join: ['tables', 'step', 'on', 'pivot', 'columns', 'where', 'highlight', 'duration'],
  matrix: ['data', 'label', 'of', 'norm', 'x-label', 'y-label', 'highlight', 'values', 'cmap', 'duration'],
  sankey: ['data', 'label', 'of', 'color', 'x-label', 'y-label', 'highlight', 'values', 'duration'],
  venn: ['data', 'sets', 'value', 'where', 'highlight', 'values', 'duration'],
  upset: ['data', 'sets', 'value', 'where', 'highlight', 'values', 'sort', 'duration'],
  radar: ['data', 'label', 'of', 'range', 'where', 'highlight'],
  histogram: ['data', 'x', 'bins', 'range', 'where', 'values', 'x-label', 'y-label'],
  dendrogram: ['orient', 'cut', 'highlight', 'y-label'],
  lines: ['data', 'x', 'y', 'series', 'band', 'density', 'bandwidth', 'fill', 'where', 'highlight', 'legend',
          'x-label', 'y-label', 'range', 'x-range', 'reveal'],
  player: ['src', 'volume', 'leave'],
};

// "tag attr" -> allowed values, for attributes with a fixed set of values.
const VALUES = {
  'deck theme': ['grey', 'dark', 'light'],
  'deck font': ['serif'],
  'slide layout': ['full', 'split'],
  'slide transition': ['travel', 'stay', 'cut'],
  'slide sound-leave': ['keep', 'duck', 'stop'],
  'player leave': ['keep', 'duck', 'stop'],
  'box shape': ['rect', 'round', 'circle', 'none'],
  'arrow route': ['straight', 'hv', 'vh'],
  'arrow head': ['end', 'both', 'none'],
  'demo keys': ['demo'],
  'scatter mark': ['points', 'density'],
  'scatter shadow': ['', 'on', 'off'],
  'bars orient': ['h', 'v'],
  'bars legend': ['', 'on', 'off'],
  'pie turn': ['', 'on', 'off'],
  'pie labels': ['', 'on', 'off'],
  'pie zoom': ['', 'on', 'off'],
  'join step': ['sources', 'joined', 'wide'],
  'matrix norm': ['none', 'row', 'col', 'all'],
  'sankey color': ['class', 'correct'],
  'upset sort': ['desc', 'degree'],
  'dendrogram orient': ['v', 'up', 'h'],
  'lines fill': ['', 'on', 'off'],
  'lines legend': ['', 'on', 'off'],
  'lines reveal': ['', 'on', 'off'],
};

// Effect modules (engine/fx/, loaded by <deck fx>) bring tags and attributes
// of their own: extendTags('ghost', ['speed']) adds a tag, extendTags('slide',
// ['ghost']) an attribute to an existing one. values maps an attribute to its
// allowed values, as in VALUES: { mode: ['a', 'b'] }. Runs before checkDeck.
export function extendTags(tag, attrs = [], values = {}) {
  const list = TAGS[tag] || (TAGS[tag] = []);
  for (const a of attrs) if (!list.includes(a)) list.push(a);
  for (const [attr, allowed] of Object.entries(values)) {
    if (!list.includes(attr)) list.push(attr);
    VALUES[`${tag} ${attr}`] = [...allowed];
  }
}

// Attributes that moved elsewhere: "tag attr" -> hint.
const MOVED = {
  'deck texture': 'gibt es nicht mehr, die Textur steht jetzt pro Folie: <slide texture>',
};

// Warnings for one element: attrs is a list of [name, value]. Returns strings.
export function checkAttrs(tag, attrs) {
  const known = TAGS[tag];
  if (!known) return [];
  const out = [];
  for (const [name, value] of attrs) {
    if (GLOBAL.has(name) || name.startsWith('data-') || name.startsWith('aria-')) continue;
    if (!known.includes(name)) {
      if (MOVED[`${tag} ${name}`]) { out.push(`<${tag}>: ${name} ${MOVED[`${tag} ${name}`]}`); continue; }
      const near = closest(name, known);
      out.push(`<${tag}>: unbekanntes Attribut ${name}` + (near ? ` (gemeint: ${near}?)` : ''));
      continue;
    }
    const allowed = VALUES[`${tag} ${name}`];
    if (allowed && !allowed.includes(String(value).trim())) {
      out.push(`<${tag} ${name}="${value}">: erlaubt sind ${allowed.join(', ')}`);
    }
  }
  return out;
}

// The known name within edit distance 2, or null.
export function closest(word, names) {
  let best = null, bestD = 3;
  for (const n of names) {
    const d = editDistance(word, n);
    if (d < bestD) { best = n; bestD = d; }
  }
  return best;
}

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
