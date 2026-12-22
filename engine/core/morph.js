// Pure helpers for slide transitions and morph pairs. No DOM access here, so
// the Node selftests can import this file directly.
import { lerp } from './tween.js';

// Which transition runs between two neighbouring slides. It is set on the
// later slide of the pair and applies in both directions. Without an
// attribute: "stay" if the slides share morph pairs (like PowerPoint's morph),
// otherwise the skin's default (--ax-transition, core/turn.js), "travel"
// (the camera moves) without one. Morph pairs come before the skin: a skin
// changes the look, it does not throw away a morph the author built.
export const TRANSITIONS = ['travel', 'stay', 'cut'];
export function transitionKind(attr, hasPairs, fallback = 'travel') {
  if (TRANSITIONS.includes(attr)) return attr;
  if (hasPairs) return 'stay';
  return TRANSITIONS.includes(fallback) ? fallback : 'travel';
}

// The pairs that decide the camera: a title pair (a <h1 morph> directly in
// its <slide> on both sides) does not count, so a slide title alone never
// forces "stay"; it still morphs and glides along with the travel. Works on
// anything with localName and parentElement, so the selftests pass plain objects.
export const isTitle = el => el?.localName === 'h1' && el.parentElement?.localName === 'slide';
export function cameraPairs(pairs) {
  return pairs.filter(([a, b]) => !(isTitle(a) && isTitle(b)));
}

// For a moving theorem, leave the middle third free of surrounding text.
export function proofOpacities(phase) {
  return [Math.max(0, 1 - 3 * phase), Math.max(0, 3 * phase - 2)];
}

// Which side of the change each stand-in of a pair shows, as its
// data-ax-side mark, in the order the engine makes them: different content
// gets two, the incoming one (the new element, first) and the outgoing one
// (the old element, above it); the same content one that is both.
export function standInSides(same) {
  return same ? ['both'] : ['in', 'out'];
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
// result of color-mix(in srgb, ...) (the panels .smoke, .milk, .glass use it).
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

// Blend two computed values made of comma-separated layers, such as box
// shadows ("rgba(0, 0, 0, 0.3) 0px 3px 8px -3px, ...") or background images
// (gradients and url()s). Layer by layer: colours blend like mixColor
// (rgb() and rgba() count as the same shape), the numbers between them like
// mixNumbers. A layer whose shape differs, or that holds a url() that
// changes, switches over halfway; so does the whole value when the number of
// layers differs. So the panels .smoke, .milk and .glass morph into each
// other: shadow, sheen, blur and radius glide where the skin gives them the
// same number of layers, only the grain switches.
const COLOR = /(?:rgba?|color)\([^()]*\)/g;
function splitTop(s) {
  const out = []; let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim());
  return out;
}
function mixLayer(a, b, t) {
  if (a === b) return a;
  const snap = t < 0.5 ? a : b;
  if (/url\(/.test(a + b)) return snap;
  const ca = a.match(COLOR) || [], cb = b.match(COLOR) || [];
  const ka = a.replace(COLOR, '§'), kb = b.replace(COLOR, '§');
  if (ca.length !== cb.length || ca.some((c, i) => !parseColor(c) || !parseColor(cb[i]))) return snap;
  const num = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
  if (ka.replace(num, '#') !== kb.replace(num, '#')) return snap;
  let k = 0;
  return mixNumbers(ka, kb, t).replace(/§/g, () => { const c = mixColor(ca[k], cb[k], t); k++; return c; });
}
export function mixLayers(a, b, t) {
  a = String(a); b = String(b);
  if (a === b) return a;
  const la = splitTop(a), lb = splitTop(b);
  if (la.length !== lb.length) return t < 0.5 ? a : b;
  return la.map((x, i) => mixLayer(x, lb[i], t)).join(', ');
}

export const lerpRect =(a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });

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
