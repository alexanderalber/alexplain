// <h2 write>: the text is written by hand when its slide arrives, as manim's
// Write does: glyph after glyph the outline is drawn, then it fills and the
// outline fades. The text is set in the deck's font, Inter or AX Modern Serif
// (alexplain.css, --ax-write-font), from glyph outlines that glyphs.py (framework repo) reads from the
// bundled fonts; the browser cannot hand them out for a CSS font. deck.js
// imports this module only for a deck with a [write], and this module only
// the cuts the deck uses.
import { cutOf, familyOf, sansLook, instanceAt, OBLIQUE, writeText, layoutLine, contours, parseWrite, defaultMs, schedule, unitsOf, carriedOver } from './core/write.js';
import { iconPlan } from './core/icon.js';
import { warn } from './warn.js';

const NS = 'http://www.w3.org/2000/svg';
// The outline while it is drawn, in thousandths of an em.
const STROKE = 14;

// Literal paths, so engine/standalone.py bundles them.
const LOADERS = {
  regular: () => import('./fonts/modern-serif-regular.glyphs.js'),
  bold: () => import('./fonts/modern-serif-bold.glyphs.js'),
  italic: () => import('./fonts/modern-serif-italic.glyphs.js'),
  bolditalic: () => import('./fonts/modern-serif-bolditalic.glyphs.js'),
  inter: () => import('./fonts/inter.glyphs.js'),
};
const FILES = { inter: 'inter' };
const fonts = new Map();
function loadCut(cut) {
  if (!fonts.has(cut)) fonts.set(cut, LOADERS[cut]().then(m => m.default).catch(e => {
    warn(`write: engine/fonts/${FILES[cut] ?? 'modern-serif-' + cut}.glyphs.js cannot be loaded (${e.message}); the text stays plain`);
    return null;
  }));
  return fonts.get(cut);
}

// Inter at one weight, blended once per weight.
const sans = new Map();
function loadSans(weight) {
  if (!sans.has(weight)) sans.set(weight, loadCut('inter').then(f => f && instanceAt(f, weight)));
  return sans.get(weight);
}

// The outlines an element is written in: { cut, font, name, oblique }; font
// null if they cannot be loaded.
async function fontFor(cs) {
  if (familyOf(cs.fontFamily) === 'sans') {
    const { weight, oblique } = sansLook(cs.fontWeight, cs.fontStyle);
    return { cut: `sans-${weight}${oblique ? '-oblique' : ''}`, font: await loadSans(weight), name: 'Inter', oblique };
  }
  const cut = cutOf(cs.fontWeight, cs.fontStyle);
  return { cut, font: await loadCut(cut), name: 'AX Modern Serif', oblique: false };
}

// Sets every [write] under deck as outlines; resolves to the controller once
// they are in. An element whose cut cannot be loaded shows its plain text.
export async function setupWrite(deck) {
  const items = [];
  for (const el of deck.querySelectorAll('[write]')) {
    if (el.localName === 'icon') {
      const item = iconItem(el, el.getAttribute('write'));
      if (item) items.push(item);
      continue;
    }
    if (mixed(el)) {
      const item = await lineItem(el);
      if (item) items.push(item);
      continue;
    }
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
  const { cut, font, name, oblique } = await fontFor(cs);
  const spacing = font ? unitsOf(cs.letterSpacing, parseFloat(cs.fontSize), font.em) : 0;
  const look = `${cut} ${spacing}`;
  if (!font) { el.setAttribute('data-ax-write', cut); return; }
  if (look === item.look) return;
  item.look = look;
  const line = layoutLine(font, text, spacing);
  if (line.missing.length && !item.warned) {
    item.warned = true;
    warn(`write: ${name} has no glyph for ${line.missing.map(c => `"${c}"`).join(' ')}; a space stands there`, el);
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
    // Synthetic oblique as the browser draws it: slanted about the baseline.
    group.setAttribute('transform', oblique ? `matrix(1 0 ${-OBLIQUE} 1 ${g.x} 0)` : `translate(${g.x} 0)`);
    const fill = document.createElementNS(NS, 'path');
    fill.setAttribute('d', g.d);
    fill.setAttribute('class', 'ax-write-fill');
    const strokes = contours(g.d).map(d => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('pathLength', '1');
      p.setAttribute('class', 'ax-write-stroke');
      p.setAttribute('stroke-width', String(STROKE * em / 1000));
      return p;
    });
    group.append(fill, ...strokes);
    svg.append(group);
    return { fill, strokes };
  });
  el.replaceChildren(svg);
  el.setAttribute('data-ax-write', cut);
}

// <icon write>: the icon as engine/icon.js drew it, each part with its
// outlines (one stroke per contour) on top. Its text for carrying over with
// morph is its name. null for an icon that has no drawing (unknown name).
function iconItem(el, value) {
  const parsed = parseWrite(value);
  if (parsed.problem) warn(parsed.problem, el);
  const svg = el.querySelector(':scope > svg.ax-icon');
  if (!svg) { el.setAttribute('data-ax-write', ''); return null; }
  const [, , w, h] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  const width = STROKE / 1000 * Math.max(w, h);   // as thick as on text of the same size
  svg.querySelectorAll('.ax-write-stroke').forEach(p => p.remove());   // a copy of a set icon
  const parts = [...svg.querySelectorAll(':scope > path')].map(fill => {
    const strokes = contours(fill.getAttribute('d')).map(d => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('pathLength', '1');
      p.setAttribute('class', 'ax-write-stroke');
      p.setAttribute('stroke-width', String(width));
      return p;
    });
    svg.append(...strokes);
    return { fill, strokes };
  });
  el.setAttribute('data-ax-write', 'icon');
  return { el, icon: true, text: 'icon:' + el.getAttribute('data-ax-icon'), ms: parsed.ms ?? null, parts };
}

// A [write] line of text and <icon> elements (nothing else inside): true.
// Already set (a copy of a set line): its runs are there.
function mixed(el) {
  if (el.querySelector(':scope > .ax-write-run')) return true;
  const kids = [...el.children];
  return kids.length > 0 && kids.every(k => k.localName === 'icon');
}

// <li write><icon name="alert"></icon> Alarm</li>: every text run becomes a
// span written as a line of its own, every icon an icon item; the line writes
// them one after another, left to right, in one go. A space at the edge of a
// run (between it and an icon) stays as a margin of a space's width.
async function lineItem(el) {
  const parsed = parseWrite(el.getAttribute('write'));
  if (parsed.problem) warn(parsed.problem, el);
  const members = [];
  const label = [];
  for (const node of [...el.childNodes]) {
    if (node.nodeType === 1 && node.localName === 'icon') {
      if (node.hasAttribute('write')) warn('write: an <icon> inside a written line is written with the line; its own write is ignored', node);
      const it = iconItem(node, '');
      if (it) members.push(it);
      label.push(node.getAttribute('label') || '');
      continue;
    }
    let span = node;
    if (node.nodeType === 3) {
      const raw = node.textContent;
      const text = writeText(raw);
      if (!text) continue;
      span = document.createElement('span');
      span.className = 'ax-write-run';
      span.setAttribute('data-ax-text', text);
      if (/^\s/.test(raw)) span.style.marginLeft = '0.333em';
      if (/\s$/.test(raw)) span.style.marginRight = '0.333em';
      node.replaceWith(span);
    } else if (!node.classList?.contains('ax-write-run')) continue;
    const text = span.getAttribute('data-ax-text');
    const item = { el: span, text, ms: null, glyphs: [], look: '', warned: false };
    await render(item);
    members.push(item);
    label.push(text);
  }
  if (!members.length) { el.setAttribute('data-ax-write', ''); return null; }
  const text = label.filter(Boolean).join(' ');
  if (text) el.setAttribute('aria-label', text);
  el.setAttribute('data-ax-write', 'line');
  return { el, line: true, members, text: 'line:' + members.map(m => m.text).join('|'), ms: parsed.ms ?? null };
}

// The units of an item that write.js draws one after another: glyphs of a
// text, contours of an icon.
const unitsOfItem = it => (it.icon ? it.parts.reduce((n, p) => n + p.strokes.length, 0) : it.glyphs.length);

function controller(items) {
  let running = [];
  const finish = () => { for (const a of running) a.cancel(); running = []; };
  // What a [write] element on a slide carries over: { morph name: text }.
  const written = slide => items.filter(it => slide?.contains(it.el) && it.el.getAttribute('morph'))
    .map(it => ({ morph: it.el.getAttribute('morph'), text: it.text }));
  // A text: glyph k in slot k of plan ([{ start, ms }]). First half: the
  // outline is drawn; second half: it fills, the outline fades.
  function playGlyphs(it, plan, delay) {
    it.glyphs.forEach((g, k) => {
      const timing = { delay: delay + plan[k].start, duration: plan[k].ms, fill: 'backwards' };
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

  // An icon: its contours are drawn one after another, each part fills when
  // its last contour is drawn, and its outlines fade meanwhile (core/icon.js).
  function playIcon(it, slots, delay) {
    const counts = it.parts.map(p => p.strokes.length);
    const plan = iconPlan(counts, slots);
    it.parts.forEach((part, i) => {
      const t = plan[i];
      const span = Math.max(1, t.end - t.start);
      const fade = (t.fillFrom - t.start) / span;
      running.push(part.fill.animate([
        { fillOpacity: 0 },
        { fillOpacity: 0, offset: fade, easing: 'ease-out' },
        { fillOpacity: 1 },
      ], { delay: delay + t.start, duration: span, fill: 'backwards' }));
      part.strokes.forEach((p, k) => {
        const s = t.strokes[k];
        const len = Math.max(1, t.end - s.start);
        const drawn = Math.min(1, (s.drawn - s.start) / len);
        const from = Math.max(drawn, (t.fillFrom - s.start) / len);
        running.push(p.animate([
          { strokeDashoffset: 1, strokeOpacity: 1, easing: 'ease-in-out' },
          { strokeDashoffset: 0, strokeOpacity: 1, offset: drawn },
          { strokeDashoffset: 0, strokeOpacity: 1, offset: from, easing: 'ease-in' },
          { strokeDashoffset: 0, strokeOpacity: 0 },
        ], { delay: delay + s.start, duration: len, fill: 'backwards' }));
      });
    });
  }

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
        if (it.icon || it.line) {
          const parts = it.line ? it.members : [it];
          const total = parts.reduce((n, m) => n + unitsOfItem(m), 0);
          const plan = schedule(total, it.ms ?? defaultMs(total, speed));
          let k = 0;
          for (const m of parts) {
            const n = unitsOfItem(m), slots = plan.slice(k, k + n);
            k += n;
            if (m.icon) playIcon(m, slots, delay);
            else playGlyphs(m, slots, delay);
          }
          continue;
        }
        const n = it.glyphs.length;
        playGlyphs(it, schedule(n, it.ms ?? defaultMs(n, speed)), delay);
      }
    },
    // Everything written at once (print, a step back, a jump).
    finish,
    // After a skin switch: cut and letter-spacing again, written.
    async refresh() {
      finish();
      for (const it of items) {
        if (it.line) { for (const m of it.members) if (!m.icon) await render(m); }
        else if (!it.icon) await render(it);
      }
    },
  };
}
