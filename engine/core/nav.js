// Pure helpers for navigation and slide geometry. No DOM access here, so the
// Node selftests can import this file directly.

export const SLIDE_W = 1920;
export const SLIDE_H = 1080;

export const clamp = (i, n) => Math.max(0, Math.min(n - 1, i));

// "#12" -> index 11, "#intro" -> index of the slide with that id, else null.
export function parseHash(hash, ids) {
  const h = decodeURIComponent(String(hash || '').replace(/^#/, ''));
  if (!h) return null;
  if (/^\d+$/.test(h)) return clamp(Number(h) - 1, ids.length);
  const i = ids.indexOf(h);
  return i >= 0 ? i : null;
}

export function formatHash(i, ids) {
  return '#' + (ids[i] ? encodeURIComponent(ids[i]) : String(i + 1));
}

export function fillTemplate(tpl, n, total) {
  return String(tpl).replace(/\{n\}/g, String(n)).replace(/\{total\}/g, String(total));
}

// at="x y w h" or at="x y", in slide pixels (1920x1080). Returns null if unusable.
export function parseAt(str) {
  const parts = String(str || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (parts.length !== 2 && parts.length !== 4) return null;
  if (parts.some(v => !Number.isFinite(v))) return null;
  const [x, y, w, h] = parts;
  return parts.length === 4 ? { x, y, w, h } : { x, y };
}

// Camera position for every slide. Today: one row, left to right. The camera
// carries a scale as well, so free 2D placement and zoom can come later
// without changing the renderer.
export function layoutSlides(count, gap = 0) {
  const out = [];
  for (let i = 0; i < count; i++) out.push({ x: i * (SLIDE_W + gap), y: 0, s: 1 });
  return out;
}

// Range of slides that must be rendered while the camera travels from a
// visible range towards slide `to`. A jump (more than one slide) is a cut, so
// only the target neighbourhood is needed.
export function widenRange(range, to, count, jump) {
  const lo = clamp(to - 1, count), hi = clamp(to + 1, count);
  if (jump || !range) return [lo, hi];
  return [Math.min(range[0], lo), Math.max(range[1], hi)];
}
