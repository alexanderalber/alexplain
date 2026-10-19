// Stand-ins ("ghosts") for the morph: a clone of an element that lives in
// the overlay outside its slide, with the computed styles it had there.
// Used by morph.js for single elements and by diagram.js for boxes.

// Taken over from the element as they are (the stand-in lives outside the
// slide and would otherwise lose what it inherits there).
export const SNAP = ['display', 'flexDirection', 'alignItems', 'justifyContent', 'gap',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign', 'whiteSpace',
  'objectFit', 'objectPosition', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRadius',
  'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'boxShadow', 'backdropFilter'];
// Blended between the old and the new element.
export const MIX = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor',
  'borderLeftColor', 'fill', 'stroke'];

export function snapshot(el) {
  const cs = getComputedStyle(el), out = { opacity: Number(cs.opacity) };
  for (const p of [...SNAP, ...MIX]) out[p] = cs[p];
  return out;
}

export function makeClone(el, styles) {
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
