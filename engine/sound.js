// <slide sound="assets/x.mp3">: a sound that plays when the talk arrives on
// the slide with a single step forward. Stepping back is silent (otherwise it
// would repeat on every look back), and so are jumps and print. The files of
// the current slide and its neighbours are loaded ahead, like demos.
import { warn } from './warn.js';

const problem = (src, slide) => warn(`sound="${src}": Datei lässt sich nicht laden (Pfad oder Format prüfen)`, slide);

// print: ?print (export.py). Nothing plays there, but missing files are still
// reported, so the export lists them.
export function setupSounds(slides, { print = false } = {}) {
  if (print) {
    for (const slide of slides) {
      const src = slide.getAttribute('sound');
      if (src) fetch(src, { method: 'HEAD' }).then(r => { if (!r.ok) problem(src, slide); }, () => problem(src, slide));
    }
    return { prepare() {}, arrive() {}, stop() {} };
  }
  const audio = new Map();   // slide -> Audio, created when first needed
  const get = slide => {
    const src = slide?.getAttribute('sound');
    if (!src) return null;
    let a = audio.get(slide);
    if (!a) {
      a = new Audio();
      a.preload = 'auto';
      a.addEventListener('error', () => problem(src, slide), { once: true });
      a.src = src;
      audio.set(slide, a);
    }
    return a;
  };
  return {
    // Load the sounds of slide i and its neighbours.
    prepare(i) { for (let k = i - 1; k <= i + 1; k++) get(slides[k]); },
    // Arrived on slide i coming from slide from.
    arrive(i, from) {
      if (from === null || i !== from + 1) return;
      const a = get(slides[i]);
      if (!a) return;
      a.currentTime = 0;
      // Browsers only play after the first key press or click on the page.
      a.play()?.catch?.(() => {});
    },
    // Silence everything (print).
    stop() { for (const a of audio.values()) a.pause(); },
  };
}
