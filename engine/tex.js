// <tex>: formulas, typeset by KaTeX. KaTeX is the one piece of third-party
// code in the engine: a local copy in engine/vendor/katex/ (see SOURCE.txt
// there), no CDN, no build step. deck.js imports this module, and this
// module KaTeX with its stylesheet and fonts, only for a deck that contains
// a <tex>; a deck without formulas fetches none of it.
import { texSource, texOptions, texProblem, texTagProblem } from './core/tex.js';
import { warn } from './warn.js';

const DIR = new URL('./vendor/katex/', import.meta.url);

let loading = null;
function loadKatex() {
  return (loading ||= Promise.all([
    // A literal path, so engine/standalone.py can bundle it (same URL as DIR).
    import('./vendor/katex/katex.mjs').then(m => m.default),
    stylesheet(new URL('katex.min.css', DIR).href),
  ]).then(([katex]) => katex));
}

function stylesheet(href) {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error('katex.min.css is missing'));
    document.head.append(link);
  });
}

// Typesets every <tex> under root. changed() runs when the formulas are in
// and again when their fonts are, since both change sizes (deck.js redraws
// the diagrams, whose arrow labels are measured). Resolves when the fonts
// are loaded, so the export and the print view never show a fallback font.
export async function setupTex(root, changed = () => {}) {
  const all = () => [...root.querySelectorAll('tex')];
  let katex;
  try { katex = await loadKatex(); }
  catch (e) {
    warn(`<tex>: KaTeX cannot be loaded from engine/vendor/katex/ (${e.message}); the formulas show their source`);
    for (const el of all()) showSource(el, sourceOf(el));
    changed();
    return;
  }
  for (const el of all()) typeset(el, katex);
  changed();
  await loadFonts();
  changed();
}

// The source is read from the element's text once and kept in data-ax-tex:
// typesetting again (a copy of a typeset element, say a backdrop tile) gives
// the same result, and the element says what it shows.
function sourceOf(el) {
  if (!el.hasAttribute('data-ax-tex')) el.setAttribute('data-ax-tex', texSource(el.textContent));
  return el.getAttribute('data-ax-tex');
}

function typeset(el, katex) {
  const fresh = !el.hasAttribute('data-ax-tex');
  if (!fresh && el.classList.contains('ax-tex-error')) return;   // reported and marked already
  // An element inside the author's text: the HTML parser took "<b" for a tag
  // and the rest of the formula is gone. Typesetting what is left would hide that.
  const tag = fresh ? el.firstElementChild : null;
  const src = sourceOf(el);
  if (tag) { warn(`<tex>: ${texTagProblem(tag.localName)}`, el); showSource(el, src); return; }
  if (!src) { if (fresh) warn('<tex> is empty', el); el.replaceChildren(); return; }
  try {
    katex.render(src, el, texOptions(el.hasAttribute('block')));
    // For screen readers; the typeset spans are aria-hidden.
    el.setAttribute('role', 'math');
    el.setAttribute('aria-label', src);
  } catch (e) {
    if (fresh) warn(`<tex>: ${texProblem(e.message)}`, el);
    showSource(el, src);
  }
}

// A formula that cannot be typeset shows its source, marked (alexplain.css).
function showSource(el, src) {
  el.textContent = src;
  el.classList.add('ax-tex-error');
}

// KaTeX's stylesheet declares 20 font faces and the browser would fetch each
// one only when a formula in view needs it, which is too late for the print
// view. All of them are loaded here (about 300 kB, local files).
async function loadFonts() {
  const faces = [...document.fonts].filter(f => /^["']?KaTeX_/.test(f.family));
  if (!faces.length) { warn('<tex>: katex.min.css declares no fonts'); return; }
  const failed = [];
  await Promise.all(faces.map(f => f.load().catch(() => failed.push(f.family.replace(/["']/g, '')))));
  if (failed.length) warn(`<tex>: fonts cannot be loaded from engine/vendor/katex/fonts/ (${[...new Set(failed)].join(', ')})`);
}
