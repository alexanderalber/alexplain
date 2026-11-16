// <h2 write>: the text is written by hand when its slide arrives, as manim's
// Write does: glyph after glyph the outline is drawn, then it fills and the
// outline fades. The text is set in AX Modern Serif from glyph outlines that
// glyphs.py (framework repo) reads from the bundled fonts; the browser cannot
// hand them out for a CSS font. deck.js imports this module only for a deck
// with a [write], and this module only the cuts the deck uses.
import { cutOf, writeText, layoutLine, contours, parseWrite, defaultMs, schedule, unitsOf, carriedOver } from './core/write.js';
import { warn } from './warn.js';

const NS = 'http://www.w3.org/2000/svg';
// The outline while it is drawn, in em units of the font (1000 per em).
const STROKE = 14;

// Literal paths, so engine/standalone.py bundles them.
const LOADERS = {
  regular: () => import('./fonts/modern-serif-regular.glyphs.js'),
  bold: () => import('./fonts/modern-serif-bold.glyphs.js'),
  italic: () => import('./fonts/modern-serif-italic.glyphs.js'),
  bolditalic: () => import('./fonts/modern-serif-bolditalic.glyphs.js'),
};
const fonts = new Map();
function loadCut(cut) {
  if (!fonts.has(cut)) fonts.set(cut, LOADERS[cut]().then(m => m.default).catch(e => {
    warn(`write: engine/fonts/modern-serif-${cut}.glyphs.js cannot be loaded (${e.message}); the text stays plain`);
    return null;
  }));
  return fonts.get(cut);
}

// Sets every [write] under deck as outlines; resolves to the controller once
// they are in. An element whose cut cannot be loaded shows its plain text.
export async function setupWrite(deck) {
  const items = [];
  for (const el of deck.querySelectorAll('[write]')) {
    const done = el.querySelector(':scope > svg.ax-write');   // set already (a copy of a set element)
    if (el.firstElementChild && !done) warn('write: only plain text is written; markup inside (<b>, <br> ...) is dropped', el);
    const text = writeText(done ? el.getAttribute('aria-label') : el.textContent);
    const parsed = parseWrite(el.getAttribute('write'));
    if (parsed.problem) warn(parsed.problem, el);
    if (!text) { warn('write: the element has no text', el); el.setAttribute('data-ax-write', ''); continue; }
    // The text stays readable for screen readers and in the source of the page.
    el.setAttribute('aria-label', text);
    const item = { el, text, ms: parsed.ms ?? null, glyphs: [], look: '', warned: false };
    await render(item);
    items.push(item);
  }
  return controller(items);
}

// (Re)sets an item in the cut and letter-spacing its element has now. A
// skin may change both (Shift+T); unchanged items are left alone.
async function render(item) {
  const { el, text } = item;
  const cs = getComputedStyle(el);
  const cut = cutOf(cs.fontWeight, cs.fontStyle);
  const font = await loadCut(cut);
  const spacing = font ? unitsOf(cs.letterSpacing, parseFloat(cs.fontSize), font.em) : 0;
  const look = `${cut} ${spacing}`;
  if (!font) { el.setAttribute('data-ax-write', cut); return; }
  if (look === item.look) return;
  item.look = look;
  const line = layoutLine(font, text, spacing);
  if (line.missing.length && !item.warned) {
    item.warned = true;
    warn(`write: AX Modern Serif has no glyph for ${line.missing.map(c => `"${c}"`).join(' ')}; a space stands there`, el);
  }

  const { em, ascent, descent } = font;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'ax-write');
  svg.setAttribute('viewBox', `0 ${-ascent} ${Math.max(1, line.width)} ${ascent + descent}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.style.width = (line.width / em) + 'em';
  svg.style.height = ((ascent + descent) / em) + 'em';
  svg.style.verticalAlign = (-descent / em) + 'em';
  item.glyphs = line.glyphs.map(g => {
    const group = document.createElementNS(NS, 'g');
    group.setAttribute('transform', `translate(${g.x} 0)`);
    const fill = document.createElementNS(NS, 'path');
    fill.setAttribute('d', g.d);
    fill.setAttribute('class', 'ax-write-fill');
    const strokes = contours(g.d).map(d => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('pathLength', '1');
      p.setAttribute('class', 'ax-write-stroke');
      p.setAttribute('stroke-width', String(STROKE));
      return p;
    });
    group.append(fill, ...strokes);
    svg.append(group);
    return { fill, strokes };
  });
  el.replaceChildren(svg);
  el.setAttribute('data-ax-write', cut);
}

function controller(items) {
  let running = [];
  const finish = () => { for (const a of running) a.cancel(); running = []; };
  // What a [write] element on a slide carries over: { morph name: text }.
  const written = slide => items.filter(it => slide?.contains(it.el) && it.el.getAttribute('morph'))
    .map(it => ({ morph: it.el.getAttribute('morph'), text: it.text }));
  return {
    count: items.length,
    // The elements of slide are written, starting after delay ms (the
    // change of slide). speed: the deck's speed, for the default duration.
    // before: the slide one step back, if the step was a single one forward;
    // an element that is the morph partner of a [write] with the same text
    // there stands written already.
    play(slide, { delay = 0, speed = 1200, before = null } = {}) {
      finish();
      const kept = written(before);
      for (const it of items) {
        if (!slide.contains(it.el)) continue;
        if (carriedOver(it.el.getAttribute('morph'), it.text, kept)) continue;
        const n = it.glyphs.length;
        const plan = schedule(n, it.ms ?? defaultMs(n, speed));
        it.glyphs.forEach((g, k) => {
          const timing = { delay: delay + plan[k].start, duration: plan[k].ms, fill: 'backwards' };
          // First half: the outline is drawn; second half: it fills, the outline fades.
          for (const p of g.strokes) running.push(p.animate([
            { strokeDashoffset: 1, strokeOpacity: 1, easing: 'ease-in-out' },
            { strokeDashoffset: 0, strokeOpacity: 1, offset: 0.5, easing: 'ease-in' },
            { strokeDashoffset: 0, strokeOpacity: 0 },
          ], timing));
          running.push(g.fill.animate([
            { fillOpacity: 0 },
            { fillOpacity: 0, offset: 0.5, easing: 'ease-out' },
            { fillOpacity: 1 },
          ], timing));
        });
      }
    },
    // Everything written at once (print, a step back, a jump).
    finish,
    // After a skin switch: cut and letter-spacing again, written.
    async refresh() {
      finish();
      for (const it of items) await render(it);
    },
  };
}
