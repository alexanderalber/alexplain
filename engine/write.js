// <h2 write>: the text is written by hand when its slide arrives, as manim's
// Write does: glyph after glyph the outline is drawn, then it fills and the
// outline fades. The text is set in AX Modern Serif from glyph outlines that
// glyphs.py (framework repo) reads from the bundled fonts; the browser cannot
// hand them out for a CSS font. deck.js imports this module only for a deck
// with a [write], and this module only the cuts the deck uses.
import { cutOf, writeText, layoutLine, contours, parseWrite, defaultMs, schedule } from './core/write.js';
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

// Sets every [write] under deck as outlines; resolves to the controller once
// they are in. An element whose cut cannot be loaded shows its plain text.
export async function setupWrite(deck) {
  const items = [];
  const els = [...deck.querySelectorAll('[write]')];
  const cuts = new Map();
  for (const el of els) {
    const cs = getComputedStyle(el);
    const cut = cutOf(cs.fontWeight, cs.fontStyle);
    if (!cuts.has(cut)) cuts.set(cut, LOADERS[cut]().then(m => m.default).catch(e => {
      warn(`write: engine/fonts/modern-serif-${cut}.glyphs.js cannot be loaded (${e.message}); the text stays plain`);
      return null;
    }));
    const font = await cuts.get(cut);
    const item = font ? render(el, font) : null;
    if (item) items.push(item);
    el.setAttribute('data-ax-write', cut);
  }
  return controller(items);
}

function render(el, font) {
  if (el.firstElementChild && !el.querySelector('svg.ax-write')) warn('write: only plain text is written; markup inside (<b>, <br> ...) is dropped', el);
  const text = writeText(el.getAttribute('aria-label') ?? el.textContent);
  const parsed = parseWrite(el.getAttribute('write'));
  if (parsed.problem) warn(parsed.problem, el);
  if (!text) { warn('write: the element has no text', el); return null; }
  const line = layoutLine(font, text);
  if (line.missing.length) warn(`write: AX Modern Serif has no glyph for ${line.missing.map(c => `"${c}"`).join(' ')}; a space stands there`, el);

  const { em, ascent, descent } = font;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'ax-write');
  svg.setAttribute('viewBox', `0 ${-ascent} ${Math.max(1, line.width)} ${ascent + descent}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.style.width = (line.width / em) + 'em';
  svg.style.height = ((ascent + descent) / em) + 'em';
  svg.style.verticalAlign = (-descent / em) + 'em';
  const glyphs = line.glyphs.map(g => {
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
  // The text stays readable for screen readers and in the source of the page.
  el.setAttribute('aria-label', text);
  el.replaceChildren(svg);
  return { el, glyphs, ms: parsed.ms ?? null };
}

function controller(items) {
  let running = [];
  const finish = () => { for (const a of running) a.cancel(); running = []; };
  return {
    count: items.length,
    // The elements of slide are written, starting after delay ms (the
    // change of slide). speed: the deck's speed, for the default duration.
    play(slide, { delay = 0, speed = 1200 } = {}) {
      finish();
      for (const it of items) {
        if (!slide.contains(it.el)) continue;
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
  };
}
