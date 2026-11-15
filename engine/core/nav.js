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

// Camera position for every slide: one row, left to right (flow row, the
// default), or one column, top to bottom (flow column). gap: the space
// between two neighbours along the flow. The camera carries a scale as well,
// so free 2D placement and zoom can come later without changing the renderer.
export function layoutSlides(count, gap = 0, flow = 'row') {
  const out = [];
  for (let i = 0; i < count; i++) out.push(flow === 'column' ? { x: 0, y: i * (SLIDE_H + gap), s: 1 } : { x: i * (SLIDE_W + gap), y: 0, s: 1 });
  return out;
}

// The skin's --ax-flow: row (unset) or column, a CSS string unquoted.
// Anything else is row, with a problem to warn about.
export function parseFlow(value) {
  const v = String(value ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  if (v === '' || v === 'row') return { flow: 'row', problem: null };
  if (v === 'column') return { flow: 'column', problem: null };
  return { flow: 'row', problem: `--ax-flow: "${v}" is not row or column; using row` };
}

// What the flow lines the slides up along: the axis, the slide's length on
// it, and the bleed that spaces neighbours apart (the strip on that axis).
export function flowAxis(flow, bleedX, bleedY) {
  return flow === 'column' ? { axis: 'y', length: SLIDE_H, bleed: bleedY } : { axis: 'x', length: SLIDE_W, bleed: bleedX };
}

// The slide nearest to the camera pose along the flow (poses evenly spaced,
// as layoutSlides lays them out), clamped to count slides; 0 without two poses.
export function nearestSlide(pose, poses, flow = 'row', count = poses.length) {
  if (!pose || poses.length < 2) return 0;
  const a = flow === 'column' ? 'y' : 'x';
  return clamp(Math.round((pose[a] - poses[0][a]) / (poses[1][a] - poses[0][a])), count);
}

// A slide whose only content is one <demo>: it gets no padding, the demo
// fills it (data-ax-demo-only). children: the slide's element children as
// { tag, cls } (cls: the class attribute). The engine's own children (a
// class ax-..., say the print HUD or a picture texture) do not count, so the
// answer is the same on screen, on paper and in ?edit.
export function demoOnly(children) {
  const own = children.filter(c => !String(c.cls ?? '').split(/\s+/).some(k => k.startsWith('ax-')));
  return own.length === 1 && own[0].tag === 'demo';
}

// Parallax factor of layer="bg" | "fg" | number. 1 is the slides themselves.
export const DEFAULT_PARALLAX = { bg: 0.15, fg: 1.3 };

// <deck parallax="0.15 1.3">: the factors for bg and fg.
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

// A backdrop band in a layer with factor f: where it has to start and how
// many tiles of width w it needs, so that every camera pose between the first
// and the last slide sees band, bleed strips included. Tiles are aligned to
// x = 0, so the pattern does not depend on the deck length.
export function tileSpan(poses, f, w, visibleW) {
  const bleed = Math.max(0, (visibleW - SLIDE_W) / 2);
  const xs = poses.map(p => p.x * f);
  const lo = Math.min(...xs) - bleed, hi = Math.max(...xs) + SLIDE_W + bleed;
  const left = Math.floor(lo / w) * w;
  return { left, count: Math.ceil((hi - left) / w) };
}

// Range of slides that must be rendered while the camera travels from a
// visible range towards slide `to`. A jump (more than one slide) is a cut, so
// only the target neighbourhood is needed.
export function widenRange(range, to, count, jump) {
  const lo = clamp(to - 1, count), hi = clamp(to + 1, count);
  if (jump || !range) return [lo, hi];
  return [Math.min(range[0], lo), Math.max(range[1], hi)];
}
