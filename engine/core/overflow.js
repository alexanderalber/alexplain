// Text that does not fit, DOM-free. Rectangles are { l, t, r, b } in slide
// pixels. warn.js measures the slides on paper (?print, which export.py
// loads) and asks these functions what to report.

const TOL = 2;      // px; anti-aliasing and rounding are not a problem
const AT_TOL = 12;  // px, out of an at= box (see checkText)

// How far `inner` sticks out of `outer` on each side, or null if it fits.
export function spill(inner, outer, tol = TOL) {
  const s = { l: outer.l - inner.l, t: outer.t - inner.t, r: inner.r - outer.r, b: inner.b - outer.b };
  return Object.values(s).some(v => v > tol) ? s : null;
}

// Do two rectangles overlap by more than tol on both axes?
export function overlaps(a, b, tol = TOL) {
  return Math.min(a.r, b.r) - Math.max(a.l, b.l) > tol && Math.min(a.b, b.b) - Math.max(a.t, b.t) > tol;
}

export function union(rects) {
  let u = null;
  for (const r of rects) {
    if (r.r - r.l <= 0 && r.b - r.t <= 0) continue;
    u = u ? { l: Math.min(u.l, r.l), t: Math.min(u.t, r.t), r: Math.max(u.r, r.r), b: Math.max(u.b, r.b) } : { ...r };
  }
  return u;
}

// "the right edge by 14 px, the bottom edge by 6 px"
export function sides(s) {
  const names = { l: 'left', t: 'top', r: 'right', b: 'bottom' };
  return Object.entries(s).filter(([, v]) => v > TOL).map(([k, v]) => `the ${names[k]} edge by ${Math.round(v)} px`).join(', ');
}

// A short quote of the text for the message.
export function quote(text, max = 40) {
  const t = text.replace(/\s+/g, ' ').trim();
  return '"' + (t.length > max ? t.slice(0, max - 1) + '…' : t) + '"';
}

// The messages. kind: box (a <box> of a <diagram> cuts it off), label (it
// reaches past a frameless box), at (it runs
// out of an element placed with at=), slide (out of the slide), footer.
export function overflowMessage(kind, text, s) {
  const q = quote(text);
  if (kind === 'box') return `<box> ${q}: the text does not fit and is cut off (${sides(s)}). Box text keeps its size when the diagram shrinks: give the box more cells, the diagram more room, or shorten the text`;
  if (kind === 'label') return `<box shape="none"> ${q}: the text reaches past its box (${sides(s)}) and may run into arrows or other boxes: give the box more cells or the diagram more room`;
  if (kind === 'at') return `text ${q} runs out of its at= box (${sides(s)}): make the box larger or the text shorter`;
  if (kind === 'slide') return `text ${q} runs off the slide (${sides(s)}) and is cut off`;
  if (kind === 'footer') return `text ${q} runs into the footer: shorten it, or give the content above less height`;
  return `text ${q} does not fit`;
}

// One element's text against its frames. frames: { box, label, at, slide, footer },
// each a rectangle or null. At most one problem per element, the innermost.
export function checkText(u, frames) {
  if (!u) return null;
  if (frames.box) { const s = spill(u, frames.box); if (s) return { kind: 'box', s }; }
  // A frameless box does not clip; its text only runs into its neighbours.
  if (frames.label) { const s = spill(u, frames.label, AT_TOL); if (s) return { kind: 'label', s }; }
  // An at= box usually has no frame of its own: a few pixels over (the
  // limits of a sum sign) do not show; a line too many does.
  if (frames.at) { const s = spill(u, frames.at, AT_TOL); if (s) return { kind: 'at', s }; }
  if (frames.slide) { const s = spill(u, frames.slide); if (s) return { kind: 'slide', s }; }
  if (frames.footer && overlaps(u, frames.footer)) return { kind: 'footer', s: null };
  return null;
}
