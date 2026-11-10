// <img ambient>: the slide background takes up the picture's colours around
// it. One small canvas per picture (class ax-ambient), a direct child of the
// slide behind everything else, painted from a thumbnail of the picture as it
// is shown (graded, if it has grade). Redone on a theme change and whenever
// the picture's place or the --ax-ambient-* variables change. The maths lives
// in core/ambient.js; this file measures, samples, paints and lends the glow
// to a morph.
import { parseAmbient, pictureRect, ambientField } from './core/ambient.js';
import { parseColor, lerpRect } from './core/morph.js';
import { SLIDE_W, SLIDE_H } from './core/nav.js';
import { warn } from './warn.js';

const THUMB = 64;   // longest side of the thumbnail the colours come from
const CELL = 6;     // slide pixels per glow pixel

const glows = new WeakMap();   // img -> canvas

// The glow of a picture, or null.
export function glowOf(img) {
  const g = glows.get(img);
  return g?.isConnected ? g : null;
}

export function setupAmbient(deck) {
  const warned = new WeakSet();
  let tainted = false;
  const once = (node, msg) => { if (!warned.has(node)) { warned.add(node); warn(msg, node); } };

  // The pictures that get a glow; warnings for the ones that cannot.
  function targets() {
    const out = [];
    for (const node of deck.querySelectorAll('[ambient]')) {
      if (node.closest('.ax-morph')) continue;
      if (node.localName !== 'img') continue;   // core/check.js warns
      const slide = node.closest('slide');
      if (!slide) { once(node, 'ambient has no effect outside a slide (in a <backdrop>, say)'); continue; }
      if (slide.getAttribute('layout') === 'full') { once(node, 'ambient has no effect on a layout="full" slide: no background is left to colour'); continue; }
      if (parseAmbient(node.getAttribute('ambient')) === null) continue;   // likewise
      out.push(node);
    }
    return out;
  }

  const num = (cs, name, fallback) => {
    const v = parseFloat(cs.getPropertyValue(name));
    return Number.isFinite(v) ? v : fallback;
  };

  function drop(img) {
    glows.get(img)?.remove();
    glows.delete(img);
  }

  // Where the picture is drawn and what the theme asks for, read in one go
  // (see apply). null when it cannot be told right now.
  function measure(img) {
    if (img.hasAttribute('grade') && !('axGraded' in img.dataset)) return null;   // grade.js comes first
    const slide = img.closest('slide');
    if (!slide || !img.isConnected || !img.complete || !img.naturalWidth) return null;
    const sr = slide.getBoundingClientRect(), ir = img.getBoundingClientRect();
    const k = sr.width / SLIDE_W;
    if (!(k > 0) || !(ir.width > 0) || !(ir.height > 0)) return null;   // not laid out
    const cs = getComputedStyle(img);
    const box = { x: (ir.left - sr.left) / k, y: (ir.top - sr.top) / k, w: ir.width / k, h: ir.height / k };
    return {
      slide, rect: pictureRect(box, img.naturalWidth, img.naturalHeight, cs.objectFit),
      strength: num(cs, '--ax-ambient', 0.5) * parseAmbient(img.getAttribute('ambient')),
      spread: num(cs, '--ax-ambient-spread', 320), blur: num(cs, '--ax-ambient-blur', 120),
      saturate: num(cs, '--ax-ambient-saturate', 1), lift: num(cs, '--ax-ambient-lift', 0),
      bg: (parseColor(getComputedStyle(deck).backgroundColor) || [0, 0, 0]).slice(0, 3),
    };
  }

  // Paint (or repaint) the glow of one picture from its measure m. Skips the
  // work when nothing it depends on has changed.
  function paint(img, m) {
    if (!m) return;   // not now (not graded or laid out yet): the old glow stays
    if (!(m.strength > 0)) { drop(img); return; }
    const { slide, rect, ...opts } = m;
    const key = [img.currentSrc || img.src, ...['x', 'y', 'w', 'h'].map(p => Math.round(rect[p])),
      opts.spread, opts.blur, opts.saturate, opts.lift, opts.strength, opts.bg.join()].join('|');
    let g = glowOf(img);
    if (g && g.dataset.axKey === key && g.parentNode === slide) return;

    const ratio = img.naturalWidth / img.naturalHeight || rect.w / rect.h || 1;
    const pw = Math.max(2, Math.round(ratio >= 1 ? THUMB : THUMB * ratio));
    const ph = Math.max(2, Math.round(ratio >= 1 ? THUMB / ratio : THUMB));
    const thumb = document.createElement('canvas');
    thumb.width = pw; thumb.height = ph;
    const tctx = thumb.getContext('2d', { willReadFrequently: true });
    tctx.imageSmoothingQuality = 'high';
    let pixels;
    try {
      tctx.drawImage(img, 0, 0, pw, ph);
      pixels = tctx.getImageData(0, 0, pw, ph).data;
    } catch (e) {
      if (!tainted) warn('ambient: the picture cannot be read (open the talk through serve.py, not as a file)', img);
      tainted = true;
      drop(img);
      return;
    }
    const f = ambientField({ pixels, pw, ph, rect, cell: CELL, slide: { w: SLIDE_W, h: SLIDE_H }, ...opts });
    if (!g) {
      g = document.createElement('canvas');
      g.className = 'ax-ambient';
      g.setAttribute('aria-hidden', 'true');
      glows.set(img, g);
    }
    g.width = f.width; g.height = f.height;
    g.getContext('2d').putImageData(new ImageData(f.data, f.width, f.height), 0, 0);
    Object.assign(g.style, { left: f.box.x + 'px', top: f.box.y + 'px', width: f.box.w + 'px', height: f.box.h + 'px' });
    g.dataset.axKey = key;
    if (g.parentNode !== slide) slide.append(g);
  }

  // Every glow for the current theme and layout; glows of pictures that are
  // gone (a slide rewritten in ?edit) go too. Slides far from the camera skip
  // their layout (content-visibility, .ax-far), so they are let out of that
  // for the moment of measuring. Resolves when all are painted.
  async function apply() {
    const list = targets();
    const keep = new Set(list.map(glowOf).filter(Boolean));
    for (const g of deck.querySelectorAll('slide > canvas.ax-ambient')) if (!keep.has(g)) g.remove();
    await Promise.all(list.map(img => img.decode().catch(() => {})));
    const far = [...new Set(list.map(img => img.closest('slide')))].filter(s => s?.classList.contains('ax-far'));
    for (const s of far) s.classList.remove('ax-far');
    const measures = list.map(measure);
    for (const s of far) s.classList.add('ax-far');
    list.forEach((img, k) => { try { paint(img, measures[k]); } catch (e) { console.error('alexplain: ambient:', e); } });
  }

  return { apply };
}

// A morph pair whose elements are, or hold, pictures with a glow: the glows
// ride along with the stand-in instead of staying behind. Each glow becomes a
// copy in world pixels behind the slides (host: the main layer), placed
// relative to its element's box and scaled with it; the old one fades out,
// the new one in. A, B: the boxes of a and b in world pixels. null if neither
// has a glow.
export function prepareAmbientMorph(a, b, A, B, host) {
  const parts = [];
  for (const [el, side] of [[a, 0], [b, 1]]) {
    const imgs = el.localName === 'img' ? [el] : [...el.querySelectorAll('img')];
    const slide = el.closest('slide');
    if (!slide) continue;
    const local = localBox(el, slide);
    for (const img of imgs) {
      const g = glowOf(img);
      if (!g || !local.w || !local.h) continue;
      const gx = parseFloat(g.style.left), gy = parseFloat(g.style.top), gw = parseFloat(g.style.width), gh = parseFloat(g.style.height);
      const c = document.createElement('canvas');
      c.className = 'ax-ambient ax-ambient-ghost';
      c.width = g.width; c.height = g.height;
      c.getContext('2d').drawImage(g, 0, 0);
      host.append(c);
      parts.push({ g, c, side, rel: { x: (gx - local.x) / local.w, y: (gy - local.y) / local.h, w: gw / local.w, h: gh / local.h } });
      g.style.visibility = 'hidden';
    }
  }
  if (!parts.length) return null;
  return {
    render(e) {
      const r = lerpRect(A, B, e);
      for (const p of parts) {
        Object.assign(p.c.style, {
          left: r.x + p.rel.x * r.w + 'px', top: r.y + p.rel.y * r.h + 'px',
          width: p.rel.w * r.w + 'px', height: p.rel.h * r.h + 'px',
          opacity: String(p.side ? e : 1 - e),
        });
      }
    },
    restore() {
      for (const p of parts) { p.c.remove(); p.g.style.visibility = ''; }
    },
  };
}

// Box of el in slide pixels, relative to its slide (as in morph.js).
function localBox(el, slide) {
  const r = el.getBoundingClientRect(), s = slide.getBoundingClientRect();
  const k = s.width / SLIDE_W || 1;
  return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
}
