// <icon name="alert">: the DOM-free part of engine/icon.js. Names, sizes and
// the drawing plan of an icon written by hand (write).
import { closest } from './check.js';
import { contours } from './write.js';

// The module every <icon> draws from: the installed set (icons.py builds it;
// the repository ships none, see "Extras" in REFERENCE.md).
export const ICON_MODULE = 'engine/extras/icons.js';

// A name as the author may write it -> the key in the set: AddAlt, add-alt,
// add_alt, "add alt" and addalt all find add-alt.
const squash = s => String(s ?? '').toLowerCase().replace(/[\s_-]+/g, '');

// The icon of a name in a set ({ name: [x, y, w, h, parts] }):
// { name, icon } or { problem } (with a suggestion when one is near).
export function findIcon(set, value) {
  const raw = String(value ?? '').trim();
  if (!raw) return { problem: '<icon>: name="..." is missing (the gallery lists the names: engine/extras/icons/index.html)' };
  if (Object.hasOwn(set, raw)) return { name: raw, icon: set[raw] };
  const key = squash(raw);
  const hit = Object.keys(set).find(n => squash(n) === key);
  if (hit) return { name: hit, icon: set[hit] };
  const near = closest(raw.toLowerCase(), Object.keys(set));
  return { problem: `<icon name="${raw}">: no such icon${near ? ` (did you mean ${near}?)` : ''}; the names are in engine/extras/icons/index.html` };
}

// size="2": the icon's edge in em (1 without the attribute). { em } or { em: 1, problem }.
export function parseIconSize(value) {
  const v = String(value ?? '').trim();
  if (v === '') return { em: 1 };
  const n = Number(v.replace(/em$/, ''));
  if (!Number.isFinite(n) || n <= 0) return { em: 1, problem: `<icon size="${value}">: a number, the edge in em (size="2" is twice the text size)` };
  return { em: Math.min(50, n) };
}

// An icon -> { viewBox, parts: [{ tone, d, rule, contours }] }. Every part
// is one filled shape; contours are its subpaths, the strokes of write.
export function iconShape(icon) {
  const [x, y, w, h, parts] = icon;
  return {
    viewBox: `${x} ${y} ${w} ${h}`, size: Math.max(w, h),
    parts: parts.map(([tone, d, rule]) => ({ tone, d, rule: rule || 'nonzero', contours: contours(d) })),
  };
}

// The timing of an icon written by hand. Its contours are drawn one after
// another (plan: schedule() of write, one slot per contour, in the order of
// the file); a part fills once its last contour is drawn, and its outlines
// fade while it fills. Per part { start, end, fillFrom, strokes: [{ start,
// drawn }] }, all in ms from the start: a stroke runs from start, is fully
// drawn at drawn, and fades from fillFrom to end with the fill.
export function iconPlan(counts, plan) {
  let k = 0;
  return counts.map(n => {
    const slots = plan.slice(k, k + n);
    k += n;
    if (!slots.length) return { start: 0, end: 0, fillFrom: 0, strokes: [] };
    const last = slots[slots.length - 1];
    const start = slots[0].start, end = last.start + last.ms, fillFrom = last.start + last.ms / 2;
    return { start, end, fillFrom, strokes: slots.map(s => ({ start: s.start, drawn: s.start + s.ms / 2 })) };
  });
}
