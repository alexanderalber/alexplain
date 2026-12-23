// Warnings about the deck source. export.py prints every console warning that
// starts with "alexplain:", so the text has to stand on its own; the node goes
// along as a second argument for the browser's developer tools.

import { checkText, overflowMessage, overlaps, union } from './core/overflow.js';
import { TAGS, checkAttrs, checkBlock, checkPanel, closest, duplicateIds, placeholderKind, placeholderWarning } from './core/check.js';

export function warn(msg, node) {
  if (node) console.warn(`alexplain: ${slideOf(node)}${msg}`, node);
  else console.warn(`alexplain: ${msg}`);
}

// "Slide 3: " for a node on the third slide, "" outside slides.
export function slideOf(node) {
  const i = node?.closest?.('slide')?.dataset.axIndex;
  return i !== undefined ? `Slide ${Number(i) + 1}: ` : '';
}

// Unknown tags and unknown or misspelt attributes on alexplain's own tags.
// Runs once at boot, before the engine adds anything to the DOM.
export function checkDeck(deck) {
  const names = Object.keys(TAGS);
  for (const node of [deck, ...deck.querySelectorAll('*')]) {
    const tag = node.localName;
    if (tag === 'path' && node.hasAttribute('d') && CSS.supports('d', 'path("M0 0")')) {
      const d = node.getAttribute('d').trim().replace(/\s+/g, ' ');
      if (d && d !== 'none' && !CSS.supports('d', 'path(' + JSON.stringify(d) + ')'))
        warn(`invalid SVG path d="${d.slice(0, 90)}"`, node);
    }
    if (node instanceof HTMLUnknownElement && !names.includes(tag)) {
      const near = closest(tag, names);
      warn(`unknown tag <${tag}>` + (near ? ` (did you mean <${near}>?)` : ''), node);
      continue;
    }
    for (const msg of checkAttrs(tag, [...node.attributes].map(a => [a.name, a.value]))) warn(msg, node);
  }
  // Blocks (definition, theorem, proof) and look-alikes, as core/check.js reads them.
  for (const node of deck.querySelectorAll('slide [class]')) {
    const kids = [...node.childNodes].map(n => n.nodeType === 3 ? { text: n.data }
      : n.nodeType === 1 ? { tag: n.localName, block: n.hasAttribute('block'),
        lead: n.firstElementChild && ![...n.childNodes].slice(0, [...n.childNodes].indexOf(n.firstElementChild)).some(t => t.nodeType === 3 && t.data.trim()) ? n.firstElementChild.localName : null }
      : null).filter(Boolean);
    for (const msg of checkBlock({ tag: node.localName, classes: [...node.classList], kids })) warn(msg, node);
  }
  // Panels over pictures: frost, the old variables, glass without a picture.
  for (const node of deck.querySelectorAll('slide :is([class], [style])')) {
    const slide = node.closest('slide'), tex = slide.getAttribute('texture'), type = slide.getAttribute('type');
    // A slide type the skin gives a texture counts as one (as data-ax-texture in the CSS).
    const typed = !!type && ['accent', 'neutral'].includes(getComputedStyle(document.documentElement).getPropertyValue('--ax-texture-' + type).trim());
    const picture = (tex !== null && tex !== 'none') || typed || !!slide.querySelector('img, video, demo');
    for (const msg of checkPanel({ tag: node.localName, classes: [...node.classList], style: node.getAttribute('style') || '',
      full: slide.getAttribute('layout') === 'full', picture })) warn(msg, node);
  }
  // Placeholders of the ?edit templates that were never replaced.
  for (const node of deck.querySelectorAll('slide :is(img, demo)[src]')) {
    const kind = placeholderKind(node.getAttribute('src'));
    if (kind) warn(placeholderWarning(kind, node.getAttribute('src')), node);
  }
  const slides = [...deck.querySelectorAll('slide')];
  const items = slides.flatMap((s, i) => [...s.querySelectorAll('[id]')].map(n => ({ id: n.id, html: n.outerHTML, slide: i })));
  for (const { id, slides: on } of duplicateIds(items)) {
    warn(`id "${id}" is used for different elements on slides ${on.map(i => i + 1).join(', ')}: url(#${id}) and href="#${id}" always find the first one; give them different ids`);
  }
}

// Text that does not fit: cut off in a diagram box, out of its at= box, off
// the slide, into the footer. Measured on paper (?print, which export.py
// loads), where every slide is laid out with a footer of its own; on screen
// the far slides are not laid out at all. One warning per element.
const GROUP = 'diagram > box, diagram > arrow, [at], p, li, h1, h2, h3, h4, h5, h6, td, th, figcaption, blockquote, small, .small, dt, dd, div, slide';
const SKIP = 'svg, demo, script, style, template, .katex-mathml, .ax-print-back, .ax-print-front, .ax-print-hud, [layer]';

export function checkLayout(slides) {
  const range = document.createRange();
  for (const slide of slides) {
    const sr = slide.getBoundingClientRect(), k = sr.width / slide.offsetWidth;
    if (!k || !sr.height) continue;
    const local = r => ({ l: (r.left - sr.left) / k, t: (r.top - sr.top) / k, r: (r.right - sr.left) / k, b: (r.bottom - sr.top) / k });
    const foot = slide.querySelector(':scope > .ax-print-hud > .ax-footer');
    const footer = foot && foot.textContent.trim() ? local(foot.getBoundingClientRect()) : null;
    const frame = { l: 0, t: 0, r: slide.offsetWidth, b: slide.offsetHeight };
    for (const diagram of slide.querySelectorAll('diagram')) {
      const boxes = [...diagram.querySelectorAll(':scope > box')];
      const labels = [...diagram.querySelectorAll(':scope > arrow:not(.ax-empty)')];
      const rect = el => local(el.getBoundingClientRect());
      const name = el => el.getAttribute('name') || el.textContent.trim().slice(0, 50);
      for (const [i, label] of labels.entries()) {
        if (getComputedStyle(label).visibility === 'hidden') continue;
        const area = rect(label);
        for (const other of [...boxes, ...labels.slice(0, i)]) {
          if (overlaps(area, rect(other)))
            warn(`arrow label "${name(label)}" overlaps ${other.localName} "${name(other)}". Try flip or leave more room.`, label);
        }
      }
    }
    const groups = new Map();
    const walk = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (!t.data.trim()) continue;
      const p = t.parentElement;
      if (!p || p.closest(SKIP)) continue;
      range.selectNodeContents(t);
      const rects = [...range.getClientRects()].map(local);
      if (!rects.length) continue;
      const g = p.closest(GROUP) || slide;
      const e = groups.get(g);
      if (e) e.rects.push(...rects); else groups.set(g, { rects });
    }
    // A scrolling or clipping element (a <datatable>, a demo-like widget)
    // hides its overflow on purpose; only the diagram box is checked.
    const clips = new Map();
    const clipped = el => {
      if (!el || el === slide) return false;
      if (clips.has(el)) return clips.get(el);
      const o = getComputedStyle(el);
      const v = (!el.matches('diagram > box') && (o.overflowX !== 'visible' || o.overflowY !== 'visible')) || clipped(el.parentElement);
      clips.set(el, v);
      return v;
    };
    for (const [el, { rects }] of groups) {
      if (clipped(el)) continue;
      const u = union(rects);
      const box = el.closest('diagram > box');
      let inner = null;
      if (box) {
        const b = local(box.getBoundingClientRect()), cl = box.clientLeft, ct = box.clientTop;
        inner = { l: b.l + cl, t: b.t + ct, r: b.l + cl + box.clientWidth, b: b.t + ct + box.clientHeight };
      }
      const label = box?.getAttribute('shape') === 'none';
      const at = el.closest('[at]:not(diagram > box)');
      const hit = checkText(u, { box: label ? null : inner, label: label ? inner : null,
        at: at && at !== slide ? local(at.getBoundingClientRect()) : null, slide: frame, footer });
      if (hit) warn(overflowMessage(hit.kind, el.textContent, hit.s), el);
    }
  }
}
