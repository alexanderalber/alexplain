// Pure helpers for slide transitions and morph pairs. No DOM access here, so
// the Node selftests can import this file directly.
import { lerp } from './tween.js';

// Which transition runs between two neighbouring slides. It is set on the
// later slide of the pair and applies in both directions. Without an
// attribute: "stay" if the slides share morph pairs (like PowerPoint's morph),
// otherwise "travel" (the camera moves).
export const TRANSITIONS = ['travel', 'stay', 'cut'];
export function transitionKind(attr, hasPairs) {
  if (TRANSITIONS.includes(attr)) return attr;
  return hasPairs ? 'stay' : 'travel';
}

// Lists of {name, item}; returns [[fromItem, toItem], ...] for every name that
// occurs on both sides. The first element with a name wins.
export function matchPairs(fromList, toList) {
  const to = new Map();
  for (const { name, item } of toList) if (name && !to.has(name)) to.set(name, item);
  const seen = new Set(), pairs = [];
  for (const { name, item } of fromList) {
    if (!name || seen.has(name) || !to.has(name)) continue;
    seen.add(name);
    pairs.push([item, to.get(name)]);
  }
  return pairs;
}

// "rgb(1, 2, 3)", "rgba(1, 2, 3, 0.5)", "rgb(1 2 3 / 0.5)" -> [r, g, b, a], else null.
// Also "color(srgb 0.1 0.2 0.3 / 0.5)", which is how browsers report the
// result of color-mix(in srgb, ...) (the glass panels use it).
export function parseColor(str) {
  str = String(str || '').trim();
  const srgb = /^color\(srgb\s+([^)]*)\)$/.exec(str);
  const m = srgb || /^rgba?\(([^)]*)\)$/.exec(str);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (p.length < 3 || p.length > 4 || p.some(v => !Number.isFinite(v))) return null;
  const k = srgb ? 255 : 1;
  return [p[0] * k, p[1] * k, p[2] * k, p.length === 4 ? p[3] : 1];
}

// Blend two computed colours. A fully transparent side takes the colour of
// the other, so fading in does not pass through black. Anything that is not
// rgb() (none, url(...)) switches over halfway.
export function mixColor(a, b, t) {
  const ca = parseColor(a), cb = parseColor(b);
  if (!ca || !cb) return t < 0.5 ? a : b;
  if (ca[3] === 0) ca.splice(0, 3, ...cb.slice(0, 3));
  if (cb[3] === 0) cb.splice(0, 3, ...ca.slice(0, 3));
  const [r, g, bl, al] = ca.map((v, i) => lerp(v, cb[i], t));
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(bl)}, ${Math.round(al * 1000) / 1000})`;
}

// Blend two values that differ only in their numbers, such as the filters
// "blur(12px) saturate(1.4)" and "blur(30px) saturate(1.2)". Anything else
// switches over halfway.
export function mixNumbers(a, b, t) {
  const num = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
  a = String(a); b = String(b);
  if (a === b) return a;
  const na = a.match(num) || [], nb = b.match(num) || [];
  if (a.replace(num, '#') !== b.replace(num, '#') || na.length !== nb.length) return t < 0.5 ? a : b;
  let k = 0;
  return a.replace(num, () => { const v = lerp(Number(na[k]), Number(nb[k]), t); k++; return String(Math.round(v * 1000) / 1000); });
}

export const lerpRect = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });

// How far the camera has come on its way from pose a to pose b, 0..1. Taken
// from the pose itself rather than from a clock, so a morph stays in step
// with the camera even when the camera is retargeted mid-flight.
export function progressAlong(pose, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
  if (!len) return 1;
  return Math.max(0, Math.min(1, ((pose.x - a.x) * dx + (pose.y - a.y) * dy) / len));
}

// Blend two computed SVG paints. "none" counts as the other colour, fully
// transparent, so a fill can fade in from an outline.
export function mixPaint(a, b, t) {
  if (a === 'none' && b === 'none') return 'none';
  const clear = 'rgba(0, 0, 0, 0)';
  return mixColor(a === 'none' ? clear : a, b === 'none' ? clear : b, t);
}
