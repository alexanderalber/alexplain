// Stand-ins ("ghosts") for the morph: a clone of an element that lives in
// the overlay outside its slide, with the computed styles it had there.
// Used by morph.js for single elements and by diagram.js for boxes.

// Taken over from the element as they are (the stand-in lives outside the
// slide and would otherwise lose what it inherits there or what a rule for
// slide > el gives it). Not isolation or z-index: a stand-in is positioned
// in the overlay, not in its slide's stacking order (a skin sets them on
// .ax-morph > el where a pseudo-element needs them).
import { isBare, slideType } from './core/slidetype.js';

export const SNAP = ['display', 'flexDirection', 'alignItems', 'justifyContent', 'alignContent', 'gap',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign', 'whiteSpace',
  // what a skin may put on text (capitals, a glow or deboss, a pen stroke,
  // an indent, small capitals, OpenType features, an underline):
  'textTransform', 'textShadow', 'wordSpacing', 'fontStretch', 'fontSynthesis', 'webkitTextStroke',
  'textIndent', 'fontVariantCaps', 'fontFeatureSettings',
  'textDecorationLine', 'textDecorationStyle', 'textDecorationThickness', 'textUnderlineOffset',
  'objectFit', 'objectPosition', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRadius',
  'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'boxShadow', 'backdropFilter'];
// Blended between the old and the new element.
export const MIX = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor',
  'borderLeftColor', 'fill', 'stroke'];
// The text colours a stand-in takes from its slide (they differ on textured
// slides), so children and pseudo-elements styled with them keep theirs.
export const SLIDE_VARS = ['--ax-fg', '--ax-muted', '--ax-line', '--ax-faint', '--ax-accent', '--ax-accent-2'];

export function snapshot(el) {
  const cs = getComputedStyle(el), out = { opacity: Number(cs.opacity) };
  for (const p of [...SNAP, ...MIX]) out[p] = cs[p];
  return out;
}

// What a stand-in keeps of the slide el sits on, which a skin rule for
// slide > el cannot see in the overlay: marks (the slide's layout, bare, type and
// texture, the original's at=, whether it was the slide's first child) and
// the text colours as resolved on that slide.
export function slideContext(el) {
  const slide = el.closest('slide');
  const cs = slide ? getComputedStyle(slide) : null;
  return {
    marks: {
      'data-ax-layout': slide?.getAttribute('layout') ?? null,
      'data-ax-bare': isBare(slide) ? '' : null,
      'data-ax-type': slideType(slide),
      'data-ax-texture': slide?.dataset.axTexture ?? null,
      'data-ax-at': el.getAttribute('at'),
      'data-ax-first': slide && el.parentElement === slide && !el.previousElementSibling ? '' : null,
    },
    vars: SLIDE_VARS.map(n => [n, cs ? cs.getPropertyValue(n).trim() : '']),
  };
}

// Puts a slide context on a stand-in (again: a single stand-in of a pair
// switches from the old slide's to the new one's at the middle).
export function applyContext(c, ctx) {
  for (const [k, v] of Object.entries(ctx.marks)) {
    if (v === null) c.removeAttribute(k); else c.setAttribute(k, v);
  }
  for (const [n, v] of ctx.vars) {
    if (v) c.style.setProperty(n, v); else c.style.removeProperty(n);
  }
}

// ctx: the slide context the stand-in starts with, el's own by default;
// side: its data-ax-side mark (in, out or both, core/morph.js standInSides).
export function makeClone(el, styles, ctx = slideContext(el), side = null) {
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
  applyContext(c, ctx);
  if (side) c.setAttribute('data-ax-side', side);
  return c;
}

// The context of a single stand-in for the pair a, b at progress e: the old
// slide's before the middle, the new one's from there on. Returns a function
// of e that applies it when it changes.
export function contextSwitch(c, ca, cb) {
  let late = false;
  return e => {
    if ((e >= 0.5) === late) return;
    late = e >= 0.5;
    applyContext(c, late ? cb : ca);
  };
}
