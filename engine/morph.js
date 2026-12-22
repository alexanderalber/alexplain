// Transitions between neighbouring slides that need more than the camera:
//   stay   the camera cuts, the two slides cross-fade in place;
//   travel the camera moves (plain camera work, only listed here when there
//          are morph pairs riding along).
// Morph pairs are elements with the same morph="name" on both slides. While
// the transition runs, both originals are hidden and a stand-in glides from
// the old box to the new one, blending colours and opacity. The arithmetic
// lives in core/morph.js.
import { animate, lerp, easeInOutCubic } from './core/tween.js';
import { matchPairs, mixColor, mixLayers, lerpRect, progressAlong, standInSides, proofOpacities } from './core/morph.js';
import { prepareScatterMorph } from './scatter.js';
import { prepareDiagramMorph } from './diagram.js';
import { prepareChartMorph, prepareDotsMorph, prepareFallMorph, CHART_TAGS } from './chart.js';
import { isShape, inSvg, prepareShapeMorph } from './shape.js';
import { MIX, snapshot, makeClone, slideContext, contextSwitch } from './ghost.js';
import { prepareAmbientMorph } from './ambient.js';

const LAYERED = ['backdropFilter', 'boxShadow', 'backgroundImage', 'borderRadius'];

// Morphs between tags the engine does not know itself, registered by effect
// modules (engine/fx/): registerMorph('radar', 'spiderweb', prepare). They are
// asked before the built-in cases. prepare(a, b, A, B, overlay) gets the two
// elements, their boxes in world pixels ({x, y, w, h}, A for a on the old
// slide, B for b on the new one) and the overlay to put stand-ins into. It
// returns { render(e), restore() } with e from 0 (a) to 1 (b), or null when
// this pair cannot morph (then the slides cross-fade). A morph registered for
// one direction also serves the other one, played backwards.
const custom = [];
export function registerMorph(tagA, tagB, prepare) {
  custom.push({ a: String(tagA).toLowerCase(), b: String(tagB).toLowerCase(), prepare });
}

function customMorph(a, b) {
  const ta = a.localName, tb = b.localName;
  const fwd = custom.find(m => m.a === ta && m.b === tb);
  if (fwd) return (A, B, overlay) => fwd.prepare(a, b, A, B, overlay);
  const back = custom.find(m => m.a === tb && m.b === ta);
  if (!back) return null;
  return (A, B, overlay) => {
    const it = back.prepare(b, a, B, A, overlay);
    return it && { render: e => it.render(1 - e), restore: () => it.restore(), duration: it.duration };
  };
}

export function findPairs(fromSlide, toSlide) {
  const list = slide => [...slide.querySelectorAll('[morph]')].map(el => ({ name: el.getAttribute('morph'), item: el }));
  return matchPairs(list(fromSlide), list(toSlide));
}

// from / to: { slide, pose }. overlay: an element in the main layer at world
// origin. glide(e) is called on every frame of a stay transition (the camera
// has cut, the backdrops follow it here). onDone runs once, after the last
// frame or on finish(), and must put displaced slides back.
// A stand-in may ask for more time ({ duration } in ms, <join> does); the
// transition then takes the longest, and returns it, so a travelling camera
// can take as long.
export function startTransition({ kind, pairs, from, to, overlay, duration, pose, glide = () => {}, onDone }) {
  const stay = kind === 'stay';
  const items = pairs.map(([a, b]) => prepare(a, b, stay ? to.pose : from.pose, from.slide, to, overlay));
  const speed = duration;
  duration = Math.max(duration, ...items.map(it => it.duration || 0));
  // With stay and a long stand-in, everything else keeps its usual pace:
  // plain pairs (a title with new text) and the cross-fade of the slides run
  // in the first speed ms, while the long stand-ins take their time. A
  // cross-fade of two texts stretched to three times speed lingers half
  // transparent and looks restless. Travel stays tied to the camera.
  const long = items.map(it => (it.duration || 0) > speed);
  const share = speed / duration;
  // Clear the theorem's path before it glides into or out of a proof.
  const proof = stay && pairs.some(([a, b]) => a.matches('.theorem') && b.matches('.theorem'))
    && (from.slide.querySelector('.proof') || to.slide.querySelector('.proof'));

  if (stay) {
    // Put the old slide on top of the new one.
    from.slide.style.left = to.pose.x + 'px';
    from.slide.style.top = to.pose.y + 'px';
  }

  // e: travel progress along the camera path; t: linear time of a stay.
  function render(e) {
    for (const it of items) it.render(e);
  }
  function renderStay(t) {
    const phase = Math.min(1, t / share);
    const quick = easeInOutCubic(phase), slow = easeInOutCubic(t);
    items.forEach((it, k) => it.render(long[k] ? slow : quick));
    const [outgoing, incoming] = proof ? proofOpacities(phase) : [1 - quick, quick];
    from.slide.style.opacity = String(outgoing);
    to.slide.style.opacity = String(incoming);
    glide(quick);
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
    renderStay(0);
    anim = animate({ duration, ease: t => t, onFrame: renderStay, onDone: finish });
  } else {
    render(progressAlong(pose, from.pose, to.pose));
  }

  return {
    kind, duration,
    update(p) { if (!stay && !done) render(progressAlong(p, from.pose, to.pose)); },
    finish,
  };
}

// One morph pair. originA is the world position the old slide has during the
// transition (its own pose for travel, the new slide's pose for stay).
function prepare(a, b, originA, fromSlide, to, overlay) {
  const none = { render() {}, restore() {} };
  const own = customMorph(a, b);
  if (own) {
    const [A, B] = worldRects(a, b, originA, fromSlide, to);
    return own(A, B, overlay) || none;
  }
  // SVG shapes morph curve by curve. Other parts of an SVG (<g>, <text>), or
  // a shape paired with anything else, get no stand-in (a clone outside its
  // <svg> would not draw); the slides fade.
  if (inSvg(a) || inSvg(b)) {
    return isShape(a) && isShape(b) ? prepareShapeMorph(a, b, originA, fromSlide, to, overlay) : none;
  }
  const [A, B] = worldRects(a, b, originA, fromSlide, to);
  // Scatter plots morph point by point. A clone would show an empty canvas,
  // so without a scatter morph the pair is left to the slide cross-fade.
  if (a.localName === 'scatter' && b.localName === 'scatter') {
    return prepareScatterMorph(a, b, A, B, overlay) || none;
  }
  // Diagrams morph box by box and arrow by arrow.
  if (a.localName === 'diagram' && b.localName === 'diagram') {
    return prepareDiagramMorph(a, b, A, B, overlay) || none;
  }
  // Bar charts and pies morph bar by bar and slice by slice, and unroll
  // into each other; the points of a scatter fly into the slices of a pie;
  // the cells of a <join> fly from one step to the next; a <matrix> unfolds
  // into a <sankey>; the points of a scatter fall onto the curves of a <lines>.
  const chart = el => CHART_TAGS.includes(el.localName);
  const kinds = [a.localName, b.localName].sort().join();
  if (kinds === 'pie,scatter') return prepareDotsMorph(a, b, A, B, overlay) || none;
  if (kinds === 'lines,scatter') return prepareFallMorph(a, b, A, B, overlay) || none;
  if (chart(a) && chart(b)) {
    return prepareChartMorph(a, b, A, B, overlay) || none;
  }
  const sa = snapshot(a), sb = snapshot(b);
  // Same content: one stand-in that changes box and colour. Different
  // content: the old one fades out above the new one. Each stand-in carries
  // the marks and text colours of its slide (ghost.js); a single one those of
  // the old slide until the middle, then the new one's.
  const same = a.tagName === b.tagName && a.innerHTML === b.innerHTML;
  const ca = slideContext(a), cb = slideContext(b), side = standInSides(same);
  const clones = same ? [makeClone(b, sb, ca, side[0])] : [makeClone(b, sb, cb, side[0]), makeClone(a, sa, ca, side[1])];
  const context = same ? contextSwitch(clones[0], ca, cb) : () => {};
  overlay.append(...clones);
  // An inline <svg> is hidden with opacity: its clones lose their ids, so
  // their url(#id) still points at the originals' <defs>, and a clip path
  // whose shapes are visibility: hidden clips everything away.
  const hidden = [a, b].map(el => {
    const prop = el.localName === 'svg' || el.querySelector('svg') ? 'opacity' : 'visibility';
    return [el, prop, el.style[prop]];
  });
  for (const [el, prop] of hidden) el.style[prop] = prop === 'opacity' ? '0' : 'hidden';
  // Glows of <img ambient> ride along, behind the slides (ambient.js).
  const glow = prepareAmbientMorph(a, b, A, B, overlay.parentNode);

  return {
    render(e) {
      const r = lerpRect(A, B, e);
      const style = { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' };
      for (const p of MIX) style[p] = mixColor(sa[p], sb[p], e);
      // Panels (.smoke, .milk, .glass) into each other: blur, shadow, sheen and corners glide.
      for (const p of LAYERED) style[p] = mixLayers(sa[p], sb[p], e);
      const op = lerp(sa.opacity, sb.opacity, e);
      clones.forEach((c, k) => {
        Object.assign(c.style, style);
        c.style.opacity = String(same ? op : op * (k === 0 ? e : 1 - e));
      });
      context(e);
      glow?.render(e);
    },
    restore() {
      glow?.restore();
      for (const c of clones) c.remove();
      for (const [el, prop, v] of hidden) el.style[prop] = v;
    },
  };
}

// Boxes of a (on the old slide) and b (on the new one) in world pixels.
function worldRects(a, b, originA, fromSlide, to) {
  const ra = localRect(a, fromSlide), rb = localRect(b, to.slide);
  return [{ x: originA.x + ra.x, y: originA.y + ra.y, w: ra.w, h: ra.h },
          { x: to.pose.x + rb.x, y: to.pose.y + rb.y, w: rb.w, h: rb.h }];
}

// Box of el in slide pixels, relative to the top left corner of its slide.
function localRect(el, slide) {
  const r = el.getBoundingClientRect(), s = slide.getBoundingClientRect();
  const k = s.width / slide.offsetWidth || 1;
  return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k };
}
