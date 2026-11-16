// <img grade>: the picture is graded toward the palette of the theme
// (--ax-grade), once per theme, and swapped in as a blob URL. The maths lives
// in core/grade.js; this file decodes, caches and swaps.
import { parsePalette, parseGrade, sampleLab, makeGrade, buildLattice, applyLattice } from './core/grade.js';

const MAX_SIDE = 3840;   // enough for a full-bleed picture on a 4K screen
const LATTICE = 33;

export function setupGrading(deck) {
  const sources = new Map();   // src -> Promise<{ canvas, pixels, sample, alpha }>
  const results = new Map();   // src|spec|palette -> Promise<url>

  function source(src) {
    if (!sources.has(src)) {
      sources.set(src, (async () => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let alpha = false;
        for (let i = 3; i < pixels.data.length && !alpha; i += 4) alpha = pixels.data[i] < 255;
        return { canvas, pixels, sample: sampleLab(pixels.data), alpha };
      })());
    }
    return sources.get(src);
  }

  async function grade(src, spec, palette) {
    const s = await source(src);
    const lat = buildLattice(makeGrade(s.sample, palette, spec), LATTICE);
    const out = new ImageData(new Uint8ClampedArray(s.pixels.data), s.pixels.width, s.pixels.height);
    applyLattice(lat, LATTICE, out.data);
    s.canvas.getContext('2d').putImageData(out, 0, 0);
    const blob = await new Promise(r => (s.alpha ? s.canvas.toBlob(r, 'image/png') : s.canvas.toBlob(r, 'image/jpeg', 0.95)));
    return URL.createObjectURL(blob);
  }

  // What the pictures need in the current theme: [{img, src, spec, text, palette, key}].
  // palette: another --ax-grade text instead of the one in force (deck.js
  // grades ahead for the next skin with it).
  function plan(palette = null) {
    return [...deck.querySelectorAll('img[grade]')].map(img => {
      const src = img.dataset.axSrc || (img.dataset.axSrc = img.getAttribute('src'));
      const spec = parseGrade(img.getAttribute('grade'));
      const text = palette ?? getComputedStyle(img).getPropertyValue('--ax-grade').trim();
      return { img, src, spec, text, palette: parsePalette(text), key: [src, spec?.mode, spec?.strength, text].join('|') };
    });
  }
  const run = j => {
    if (!results.has(j.key)) results.set(j.key, grade(j.src, j.spec, j.palette));
    return results.get(j.key);
  };

  // Grade every <img grade> for the current theme. Pictures show once graded
  // (see the CSS); on a theme switch the old grade stays until the new one is
  // there. Resolves when all are done and decoded.
  function apply() {
    const jobs = [];
    for (const j of plan()) {
      const { img, key, src } = j;
      const done = url => {
        if (img.dataset.axWant !== key) return null;
        if (url) img.src = url;
        img.dataset.axGraded = '';
        return img.decode().catch(() => {});
      };
      if (img.dataset.axWant === key) continue;
      img.dataset.axWant = key;
      if (!j.spec || !j.palette) {
        console.warn('alexplain: grade=', img.getAttribute('grade'), j.spec ? 'without a palette (--ax-grade)' : 'not understood', img);
        done(src);
        continue;
      }
      jobs.push(run(j).then(done, err => { console.error('alexplain: grade:', src, err); return done(src); }));
    }
    return Promise.all(jobs);
  }

  // Grade ahead for other themes (a plan() taken while they were set), one
  // picture at a time, so T later finds everything ready.
  async function warm(jobs) {
    for (const j of jobs) {
      if (!j.spec || !j.palette || results.has(j.key)) continue;
      await new Promise(r => setTimeout(r, 50));
      await run(j).catch(() => {});
    }
  }

  return { apply, plan, warm };
}
