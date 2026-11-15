// The skin's drawing grid for the layouts (core/snap.js): --ax-snap read where
// the element sits, and where the element's top left corner lies on its
// slide, in stage pixels (the slide's 1920x1080, unaffected by the camera).
import { parseSnap } from './core/snap.js';

// { step, x, y } or null (no --ax-snap, or not on a slide). key: the same as
// a short string for layout caches ('' when off).
export function snapOf(el) {
  const step = parseSnap(getComputedStyle(el).getPropertyValue('--ax-snap'));
  const slide = step ? el.closest('slide') : null;
  if (!slide || !slide.offsetWidth) return null;
  const s = slide.getBoundingClientRect(), r = el.getBoundingClientRect();
  const k = s.width / slide.offsetWidth || 1;
  const q = v => Math.round(v * 100) / 100;
  return { step, x: q((r.left - s.left) / k + el.clientLeft), y: q((r.top - s.top) / k + el.clientTop) };
}

export const snapKey = snap => (snap ? `${snap.step}@${snap.x},${snap.y}` : '');
