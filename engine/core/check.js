// Checks the attributes of alexplain's own tags against what the engine reads,
// so a typo (layuot="split", to="tase") becomes a warning instead of silently
// doing nothing. No DOM access here; deck.js walks the elements.
import { skinProblem, skinsProblems } from './skins.js';
import { SLIDE_TYPES } from './slidetype.js';

// Attributes every element may carry, alexplain tags included.
const GLOBAL = new Set(['id', 'class', 'style', 'title', 'lang', 'hidden', 'morph', 'at']);

// Tag -> attributes the engine reads. Keep in step with engine/REFERENCE.md.
export const TAGS = {
  deck: ['skin', 'skins', 'font', 'sans', 'sans-src', 'footer', 'progress', 'speed', 'gap', 'parallax', 'fx', 'texture-params'],
  slide: ['type', 'bare', 'layout', 'transition', 'texture', 'sound', 'sound-volume', 'sound-leave'],
  backdrop: ['layer'],
  demo: ['src', 'still', 'keys'],
  data: ['src', 'key'],
  scatter: ['data', 'x', 'y', 'color', 'cmap', 'size', 'r', 'x-label', 'y-label', 'color-label',
            'x-range', 'y-range', 'color-range', 'where', 'highlight', 'label', 'mark', 'bandwidth', 'shadow'],
  bars: ['data', 'label', 'value', 'stack', 'group', 'sort', 'where', 'highlight', 'values', 'err', 'range',
         'x-label', 'value-label', 'orient', 'legend'],
  pie: ['data', 'label', 'value', 'row', 'of', 'levels', 'focus', 'where', 'hole', 'start', 'sweep', 'highlight', 'turn', 'labels', 'center', 'zoom', 'pull', 'max'],
  diagram: ['grid', 'show-grid', 'walk', 'tape', 'step'],
  box: ['name', 'shape', 'fill', 'double'],
  arrow: ['from', 'to', 'route', 'via', 'bend', 'loop', 'head', 'dashed', 'flip', 'dots'],
  datatable: ['data', 'columns', 'sort', 'rows', 'where', 'highlight', 'filter'],
  join: ['tables', 'step', 'on', 'pivot', 'columns', 'where', 'highlight', 'duration', 'left'],
  matrix: ['data', 'label', 'of', 'norm', 'x-label', 'y-label', 'highlight', 'values', 'cmap', 'duration'],
  sankey: ['data', 'label', 'of', 'color', 'x-label', 'y-label', 'highlight', 'values', 'duration'],
  venn: ['data', 'sets', 'value', 'where', 'highlight', 'values', 'duration'],
  upset: ['data', 'sets', 'value', 'where', 'highlight', 'values', 'sort', 'duration'],
  radar: ['data', 'label', 'of', 'range', 'where', 'highlight'],
  histogram: ['data', 'x', 'bins', 'range', 'where', 'values', 'x-label', 'y-label'],
  dendrogram: ['orient', 'cut', 'highlight', 'y-label'],
  lines: ['data', 'x', 'y', 'series', 'band', 'density', 'bandwidth', 'fill', 'where', 'highlight', 'legend',
          'x-label', 'y-label', 'range', 'x-range', 'reveal', 'stack', 'labels'],
  player: ['src', 'volume', 'leave'],
  tex: ['block'],
  icon: ['name', 'size', 'label', 'write'],
};

// "tag attr" -> allowed values, for attributes with a fixed set of values.
const VALUES = {
  'deck font': ['serif'],
  'slide layout': ['full', 'split'],
  'slide transition': ['travel', 'stay', 'cut'],
  'slide sound-leave': ['keep', 'duck', 'stop'],
  'player leave': ['keep', 'duck', 'stop'],
  'box shape': ['rect', 'round', 'circle', 'none'],
  'arrow route': ['straight', 'hv', 'vh'],
  'arrow head': ['end', 'both', 'none'],
  'arrow loop': ['above', 'below', 'left', 'right'],
  'demo keys': ['demo'],
  'scatter mark': ['points', 'density'],
  'scatter shadow': ['', 'on', 'off'],
  'bars orient': ['h', 'v'],
  'bars legend': ['', 'on', 'off'],
  'pie turn': ['', 'on', 'off'],
  'pie labels': ['', 'on', 'off'],
  'pie zoom': ['', 'on', 'off'],
  'pie pull': ['', 'on', 'off'],
  'join step': ['sources', 'joined', 'wide'],
  'join left': ['', 'on', 'off'],
  'matrix norm': ['none', 'row', 'col', 'all'],
  'sankey color': ['class', 'correct'],
  'upset sort': ['desc', 'degree'],
  'dendrogram orient': ['v', 'up', 'h'],
  'lines fill': ['', 'on', 'off'],
  'lines legend': ['', 'on', 'off'],
  'lines reveal': ['', 'on', 'off'],
  'lines stack': ['', 'zero', 'percent', 'wiggle', 'off'],
  'lines labels': ['inside', 'legend'],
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

// Plain HTML tags the engine reads attributes of. Only these attributes are
// checked there (values, a misspelling close to them); everything else is HTML.
const MEDIA = { img: ['grade', 'ambient'], video: [] };
const HTML_MEDIA = new Set(['src', 'alt', 'srcset', 'sizes', 'width', 'height', 'loading', 'decoding', 'crossorigin',
  'usemap', 'ismap', 'referrerpolicy', 'fetchpriority', 'name', 'align', 'border', 'draggable', 'tabindex',
  'poster', 'preload', 'autoplay', 'loop', 'muted', 'controls', 'playsinline', 'role']);

// <img ambient="0.5">: a number from 0 to 1, or no value. Same rule as
// parseAmbient in core/ambient.js.
const AMBIENT = /^\s*((0|1)(\.\d*)?|\.\d+)?\s*$/;

function checkMedia(tag, attrs) {
  const out = [];
  for (const [name, value] of attrs) {
    if (GLOBAL.has(name) || HTML_MEDIA.has(name) || /^(data-|aria-|on)/.test(name)) continue;
    if (name === 'ambient') {
      if (tag !== 'img') out.push(`<${tag}>: ambient has no effect here, only on <img>`);
      else if (!AMBIENT.test(value) || Number(value) > 1) out.push(`<img ambient="${value}">: a number from 0 to 1, or no value`);
      continue;
    }
    if (MEDIA[tag].includes(name)) continue;
    const near = closest(name, MEDIA.img);
    if (near) out.push(`<${tag}>: unknown attribute ${name} (did you mean ${near}?)`);
  }
  return out;
}

// <arrow>: bend is a number; loop needs the same box at both ends; attributes
// that lose against another one (the order is loop, via, bend, route, as in
// core/diagram.js placeArrow) are named, so nobody wonders why nothing bends.
function checkArrow(attrs) {
  const a = new Map(attrs.map(([name, value]) => [name, String(value ?? '').trim()]));
  const out = [];
  const bend = a.has('bend'), numeric = bend && a.get('bend') !== '' && Number.isFinite(Number(a.get('bend')));
  if (bend && !numeric) out.push(`<arrow bend="${a.get('bend')}">: a number, say 0.25 (negative: to the other side)`);
  const point = /^-?[\d.]+[\s,]+-?[\d.]+$/.test(a.get('from') || '');
  const self = a.has('from') && a.get('from') === a.get('to') && !point;
  if (a.has('loop') && !self) out.push('<arrow loop>: a loop needs the same box in from and to');
  if (self) {
    const lost = ['bend', 'via', 'route'].filter(n => a.has(n));
    if (lost.length) out.push(`<arrow>: ${lost.join(', ')} ${lost.length > 1 ? 'have' : 'has'} no effect on a loop (from and to are the same box)`);
  } else if (bend && a.has('via')) out.push('<arrow>: bend has no effect together with via');
  return out;
}

// <deck>: skin is a shipped skin (core/skins.js) or a path to a .css file
// of the deck's own, skins a list of those (the Shift+T cycle).
function checkDeckAttrs(attrs) {
  const out = [];
  for (const [name, value] of attrs) {
    if (name === 'skin') {
      const p = skinProblem(value);
      if (p) out.push(p);
    }
    if (name === 'skins') out.push(...skinsProblems(value));
  }
  return out;
}

// <slide type>: title, chapter or quote. <slide texture>: the path of a
// picture only; the colours moved to the slide types (texture.js). A bare
// word would be loaded as a picture and only show up as a 404, so it is
// named here.
function checkSlideTexture(attrs) {
  const out = [];
  for (const [name, value] of attrs) {
    const v = String(value ?? '').trim();
    if (name === 'type' && !SLIDE_TYPES.includes(v)) {
      out.push(`<slide type="${v}">: allowed are ${SLIDE_TYPES.join(', ')}`);
    }
    if (name !== 'texture') continue;
    if (!v || v === 'accent' || v === 'neutral') {
      out.push(`<slide texture${v ? `="${v}"` : ''}>: a textured section slide is now <slide type="chapter"> (the skin picks its texture); texture takes only the path of a picture`);
    } else if (v !== 'none' && !/[/.]/.test(v)) {
      out.push(`<slide texture="${v}">: give the path of a picture, such as assets/ground.jpg`);
    }
  }
  return out;
}

// Attributes that moved elsewhere: "tag attr" -> hint.
const MOVED = {
  'deck texture': 'no longer exists, the texture is now set per slide: <slide texture>',
  'deck theme': 'no longer exists: a skin is dark or light, name that one (skin="paper-light"; slate, aurora and fjord are dark only)',
  'deck themes': 'no longer exists: a skin is dark or light, name that one (skin="paper-light"); Shift+T goes through <deck skins>',
};

// Warnings for one element: attrs is a list of [name, value]. Returns strings.
export function checkAttrs(tag, attrs) {
  const known = TAGS[tag];
  if (MEDIA[tag] && !known) return checkMedia(tag, attrs);
  if (!known) return [];
  const out = [];
  for (const [name, value] of attrs) {
    if (GLOBAL.has(name) || name.startsWith('data-') || name.startsWith('aria-')) continue;
    if (!known.includes(name)) {
      if (MOVED[`${tag} ${name}`]) { out.push(`<${tag}>: ${name} ${MOVED[`${tag} ${name}`]}`); continue; }
      const near = closest(name, known);
      out.push(`<${tag}>: unknown attribute ${name}` + (near ? ` (did you mean ${near}?)` : ''));
      continue;
    }
    const allowed = VALUES[`${tag} ${name}`];
    if (allowed && !allowed.includes(String(value).trim())) {
      out.push(`<${tag} ${name}="${value}">: allowed are ${allowed.join(', ')}`);
    }
  }
  if (tag === 'arrow') out.push(...checkArrow(attrs));
  if (tag === 'deck') out.push(...checkDeckAttrs(attrs));
  if (tag === 'slide') out.push(...checkSlideTexture(attrs));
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

// The placeholders the slide templates of ?edit point at (core/templates.js):
// 'picture' for engine/placeholder.svg, 'demo' for engine/placeholder-demo.html,
// whatever folder the engine sits in (../../engine/ in the framework's
// examples); null for any other src.
const PLACEHOLDERS = { 'placeholder.svg': 'picture', 'placeholder-demo.html': 'demo' };
export function placeholderKind(src) {
  const m = /(?:^|\/)engine\/([\w.-]+?)(?:[?#].*)?$/.exec(String(src ?? '').trim());
  return (m && PLACEHOLDERS[m[1]]) || null;
}

// The warning for a placeholder left on a slide (deck load, ?edit source field).
export const placeholderWarning = (kind, src) => `placeholder ${kind} from a template: replace src="${src}" with your own`;

// Ids that repeat across slides with different elements. items: [{ id, html,
// slide }] in document order (html: the element's outerHTML). An <svg> copied
// onto two slides for a morph repeats its <defs> ids identically, which is
// fine; with different content, url(#id) and href="#id" on the later slide
// find the first element and draw the wrong gradient, clip path or marker.
// Returns [{ id, slides: [slide indices, ascending] }].
export function duplicateIds(items) {
  const by = new Map();
  for (const it of items) {
    if (!it.id) continue;
    if (!by.has(it.id)) by.set(it.id, []);
    by.get(it.id).push(it);
  }
  const out = [];
  for (const [id, list] of by) {
    if (list.length < 2 || list.every(it => it.html === list[0].html)) continue;
    out.push({ id, slides: [...new Set(list.map(it => it.slide))].sort((a, b) => a - b) });
  }
  return out;
}

// Blocks (<div class="definition|theorem|proof">, alexplain.css): mistakes
// that look silently wrong on the slide rather than broken. block: { tag,
// classes, kids } with kids the child nodes in order, { text } for a text
// node, { tag, block, lead } for an element (block: it has the attribute
// block, as <tex block>; lead: the tag of its first child when no text comes
// before that). Returns warnings (strings).
export const BLOCKS = ['definition', 'theorem', 'proof'];
// Class names that look like a block but are none: what they belong to.
const BLOCK_LIKE = {
  lemma: 'theorem', corollary: 'theorem', proposition: 'theorem', claim: 'theorem', conjecture: 'theorem',
  example: 'definition', remark: 'definition', notation: 'definition',
};
const isBody = k => ['p', 'ul', 'ol', 'div', 'table'].includes(k.tag) || (k.tag === 'tex' && k.block);
export function checkBlock({ tag, classes, kids = [] }) {
  const kind = BLOCKS.find(b => classes.includes(b));
  const out = [];
  if (!kind) {
    // class="lemma" alone, or a typo (class="theorm"): plain text, no block.
    for (const c of classes) {
      const near = BLOCK_LIKE[c] || (c.length > 3 && closest(c, BLOCKS));
      if (near) { out.push(`<${tag} class="${c}">: no such block, the text shows plain; use class="${near}" (blocks: ${BLOCKS.join(', ')}; the title is yours)`); break; }
    }
    return out;
  }
  const name = `<${tag} class="${kind}">`;
  // A <p> cannot hold the <p> of its body: the parser ends the block there.
  if (tag === 'p') out.push(`${name}: a block must be a <div>; a <p> ends at the first <p> of its body, which then falls out of the block`);
  const els = kids.filter(k => k.tag);
  const first = els[0];
  const textBefore = first ? kids.slice(0, kids.indexOf(first)).some(k => k.text?.trim()) : false;
  if (first && !textBefore) {
    if (/^h[1-6]$/.test(first.tag)) out.push(`${name}: the title is an <${first.tag}>; write it as a leading <b> (<b>${kind === 'proof' ? 'Proof.' : 'Theorem 1'}</b>), a heading loses the title look`);
    else if (first.tag === 'strong' && kind === 'proof') out.push(`${name}: the title is a <strong>; only a leading <b> becomes the italic title of a proof`);
    else if (first.tag === 'p' && first.lead === 'b' && kind !== 'definition') out.push(`${name}: the title <b> sits inside a <p>, so it ${kind === 'proof' ? 'stays bold and upright' : 'turns italic'}; put the <b> first in the block and the body after it in <p>`);
  }
  if (kind === 'definition') return out;
  const bodyAt = kids.findIndex(isBody);
  if (bodyAt < 0 && kind === 'theorem' && kids.some(k => k.text?.trim())) {
    out.push(`${name}: the statement is bare text, so it is not set in italic; put it in a <p> after the title <b>`);
  }
  if (bodyAt >= 0 && kids.slice(bodyAt).some(k => k.text?.trim())) {
    out.push(kind === 'proof'
      ? `${name}: text after its first <p> or list is outside them, so it lands after the end mark; put it in a <p>`
      : `${name}: text after its first <p> or list is outside them, so it is not set in italic; put it in a <p>`);
  }
  return out;
}

// Panels over pictures (alexplain.css, "Panels over pictures"; 0.49.0):
// .smoke and .milk carry text, .glass is a clear effect. panel: { tag,
// classes, style, full, picture } with style the style attribute, full: its
// slide has layout="full", picture: the slide holds a picture of its own (an
// <img>, <video>, <demo> or a texture), something a glass can lie over.
// Returns warnings (strings).
export const PANELS = ['smoke', 'milk', 'glass'];
// Variables of the panels before 0.49.0; none of them is read any more.
// --ax-glass-* is now the private namespace of the skin glass, so only the
// old names count, not every --ax-glass-*.
const OLD_PANEL_VARS = /--ax-(?:frost|smoke|milk)(?:-[\w-]*)?(?![\w-])|--ax-glass(?:-(?:blur|tint|fg|muted|sheen|edge|hi|lo|shadow|grain|clear|accent))?(?![\w-])/g;
export function checkPanel({ tag, classes = [], style = '', full = false, picture = false }) {
  const out = [];
  if (classes.includes('frost')) {
    out.push(`<${tag} class="frost">: frost is gone (0.49.0); text over a picture goes on class="smoke" (darkens, light text) or class="milk" (lightens, dark text); class="glass" is the clear effect`);
  }
  if (classes.includes('glass') && !full && !picture) {
    out.push(`<${tag} class="glass">: glass is an effect over a picture; without one it takes the slide's text colours and no halo; text belongs on smoke or milk`);
  }
  for (const name of new Set(String(style).match(OLD_PANEL_VARS) || [])) {
    const now = { '--ax-glass-grain': '--ax-grain', '--ax-glass-clear': '--ax-clear' }[name]
      || (name.endsWith('-accent') ? '--ax-panel-accent' : null);
    out.push(now ? `<${tag} style>: ${name} is gone (0.49.0); use ${now}`
      : `<${tag} style>: ${name} is no longer read (0.49.0): the panels take their look from the skin and have no density of their own; remove it`);
  }
  // Reading them (var(--ax-panel-milk-tint)) is fine; setting one on an element is not.
  for (const name of new Set([...String(style).matchAll(/(--ax-panel-(?:smoke|milk|glass)-[\w-]+)\s*:/g)].map(m => m[1]))) {
    out.push(`<${tag} style>: ${name} belongs to the skin, not to one panel (it would break the 7:1 of smoke and milk); remove it`);
  }
  return out;
}
