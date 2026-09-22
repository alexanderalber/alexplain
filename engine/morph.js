// Transitions between neighbouring slides that need more than the camera:
//   stay   the camera cuts, the two slides cross-fade in place;
//   travel the camera moves (plain camera work, only listed here when there
//          are morph pairs riding along).
// Morph pairs are elements with the same morph="name" on both slides. While
// the transition runs, both originals are hidden and a stand-in glides from
// the old box to the new one, blending colours and opacity. The arithmetic
// lives in core/morph.js.
import { animate, lerp } from './core/tween.js';
import { matchPairs, mixColor, lerpRect, progressAlong } from './core/morph.js';
import { prepareScatterMorph } from './scatter.js';

// Taken over from the element as they are (the stand-in lives outside the
// slide and would otherwise lose what it inherits there).
const SNAP = ['display', 'flexDirection', 'alignItems', 'justifyContent', 'gap',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign', 'whiteSpace',
  'objectFit', 'objectPosition', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRadius',
  'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'boxShadow'];
// Blended between the old and the new element.
const MIX = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor',
  'borderLeftColor', 'fill', 'stroke'];

export function findPairs(fromSlide, toSlide) {
  const list = slide => [...slide.querySelectorAll('[morph]')].map(el => ({ name: el.getAttribute('morph'), item: el }));
  return matchPairs(list(fromSlide), list(toSlide));
}

// from / to: { slide, pose }. overlay: an element in the main layer at world
// origin. glide(e) is called on every frame of a stay transition (the camera
// has cut, the backdrops follow it here). onDone runs once, after the last
// frame or on finish(), and must put displaced slides back.
export function startTransition({ kind, pairs, from, to, overlay, duration, pose, glide = () => {}, onDone }) {
  const stay = kind === 'stay';
  const items = pairs.map(([a, b]) => prepare(a, b, stay ? to.pose : from.pose, from.slide, to, overlay));

  if (stay) {
    // Put the old slide on top of the new one.
    from.slide.style.left = to.pose.x + 'px';
    from.slide.style.top = to.pose.y + 'px';
  }

  function render(e) {
    for (const it of items) it.render(e);
    if (stay) {
      from.slide.style.opacity = String(1 - e);
      to.slide.style.opacity = String(e);
      glide(e);
    }
  }

  let done = false, anim = null;
  function finish() {
    if (done) return;
    done = true;
    anim?.cancel();
    for (const it of items) it.restore();
    if (stay) from.slide.style.opacity = to.slide.style.opacity = '';
    onDone();
  }

  if (stay) {
    render(0);
    anim = animate({ duration, onFrame: render, onDone: finish });
  } else {
    render(progressAlong(pose, from.pose, to.pose));
  }

  return {
    kind,
    update(p) { if (!stay && !done) render(progressAlong(p, from.pose, to.pose)); },
    finish,
  };
}

// One morph pair. originA is the world position the old slide has during the
// transition (its own pose for travel, the new slide's pose for stay).
function prepare(a, b, originA, fromSlide, to, overlay) {
  const ra = localRect(a, fromSlide), rb = localRect(b, to.slide);
  const A = { x: originA.x + ra.x, y: originA.y + ra.y, w: ra.w, h: ra.h };
  const B = { x: to.pose.x + rb.x, y: to.pose.y + rb.y, w: rb.w, h: rb.h };
  // Scatter plots morph point by point. A clone would show an empty canvas,
  // so without a scatter morph the pair is left to the slide cross-fade.
  if (a.localName === 'scatter' && b.localName === 'scatter') {
    return prepareScatterMorph(a, b, A, B, overlay) || { render() {}, restore() {} };
  }
  const sa = snapshot(a), sb = snapshot(b);
  // Same content: one stand-in that changes box and colour. Different
  // content: the old one fades out above the new one.
  const same = a.tagName === b.tagName && a.innerHTML === b.innerHTML;
  const clones = same ? [makeClone(b, sb)] : [makeClone(b, sb), makeClone(a, sa)];
  overlay.append(...clones);
  const hidden = [a, b].map(el => [el, el.style.visibility]);
  for (const [el] of hidden) el.style.visibility = 'hidden';

  return {
    render(e) {
      const r = lerpRect(A, B, e);
      const style = { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' };
      for (const p of MIX) style[p] = mixColor(sa[p], sb[p], e);
      const op = lerp(sa.opacity, sb.opacity, e);
      clones.forEach((c, k) => {
        Object.assign(c.style, style);
        c.style.opacity = String(same ? op : op * (k === 0 ? e : 1 - e));
      });
    },
    restore() {
      for (const c of clones) c.remove();
      for (const [el, v] of hidden) el.style.visibility = v;
    },
  };
}

// Box of el in slide pixels, relative to the top left corner of its slide.
function localRect(el, slide) {
  const r = el.getBoundingClientRect(), s = slide.getBoundingClientRect();
  const k = s.width / slide.offsetWidth || 1;
  return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
}

function snapshot(el) {
  const cs = getComputedStyle(el), out = { opacity: Number(cs.opacity) };
  for (const p of [...SNAP, ...MIX]) out[p] = cs[p];
  return out;
}

function makeClone(el, styles) {
  const c = el.cloneNode(true);
  for (const n of [c, ...c.querySelectorAll('[id]')]) n.removeAttribute('id');
  for (const f of c.querySelectorAll('iframe')) f.remove();   // would reload the demo
  c.removeAttribute('morph');
  c.removeAttribute('at');
  // The author's inline style goes: shorthands with var() (border: ... var(--ax-line))
  // do not reliably give way to the blended longhands in every browser, and
  // then the target colour shows from the first frame. Computed values only.
  c.removeAttribute('style');
  for (const p of SNAP) c.style[p] = styles[p];
  Object.assign(c.style, {
    position: 'absolute', margin: '0', boxSizing: 'border-box', transform: 'none', visibility: 'visible',
    maxWidth: 'none', maxHeight: 'none', minWidth: '0', minHeight: '0', flex: 'none', pointerEvents: 'none',
  });
  return c;
}
