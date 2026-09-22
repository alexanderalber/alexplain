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
export function parseColor(str) {
  const m = /^rgba?\(([^)]*)\)$/.exec(String(str || '').trim());
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (p.length < 3 || p.length > 4 || p.some(v => !Number.isFinite(v))) return null;
  return [p[0], p[1], p[2], p.length === 4 ? p[3] : 1];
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
