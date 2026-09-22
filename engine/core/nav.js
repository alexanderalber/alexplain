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
// without changing the renderer. minStep[i] can widen the step from slide i
// to slide i+1 (see parallaxSteps).
export function layoutSlides(count, gap = 0, minStep = []) {
  const out = [];
  let x = 0;
  for (let i = 0; i < count; i++) {
    out.push({ x, y: 0, s: 1 });
    x += Math.max(SLIDE_W + gap, minStep[i] || 0);
  }
  return out;
}

// Parallax factor of layer="bg" | "fg" | number. 1 is the slide itself.
export const DEFAULT_PARALLAX = { bg: 0.5, fg: 1.5 };

// <deck parallax="0.5 1.5">: the factors for bg and fg.
export function parseParallax(str) {
  const [bg, fg] = String(str || '').trim().split(/[\s,]+/).map(Number);
  return {
    bg: bg > 0 && bg < 1 ? bg : DEFAULT_PARALLAX.bg,
    fg: fg > 1 ? fg : DEFAULT_PARALLAX.fg,
  };
}

export function parseLayer(value, factors = DEFAULT_PARALLAX) {
  const v = String(value || '').trim();
  if (v in factors) return factors[v];
  const f = Number(v);
  return v !== '' && Number.isFinite(f) && f > 0 ? f : null;
}

// A background layer (factor f < 1) lags behind the camera. The copy that
// belongs to the neighbouring slide sits at distance step * f, so it only
// stays out of sight at rest if step * f >= visible width. lags[i] is the
// smallest factor on slide i (1 if it has no background layer).
export function parallaxSteps(lags, visibleW) {
  return lags.slice(0, -1).map((f, i) => {
    const m = Math.min(f, lags[i + 1]);
    return m < 1 ? Math.ceil(visibleW / m) : 0;
  });
}

// Range of slides that must be rendered while the camera travels from a
// visible range towards slide `to`. A jump (more than one slide) is a cut, so
// only the target neighbourhood is needed.
export function widenRange(range, to, count, jump) {
  const lo = clamp(to - 1, count), hi = clamp(to + 1, count);
  if (jump || !range) return [lo, hi];
  return [Math.min(range[0], lo), Math.max(range[1], hi)];
}
