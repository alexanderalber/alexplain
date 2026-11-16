// Warnings about the deck source. export.py prints every console warning that
// starts with "alexplain:", so the text has to stand on its own; the node goes
// along as a second argument for the browser's developer tools.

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
    const slide = node.closest('slide'), tex = slide.getAttribute('texture');
    const picture = (tex !== null && tex !== 'none') || !!slide.querySelector('img, video, demo');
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
