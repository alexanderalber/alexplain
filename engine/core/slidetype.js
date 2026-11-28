// Slide types by function: <slide type="title|chapter|quote">. DOM-light
// (only getAttribute/hasAttribute), so the selftest can use it.
//   title    the opening slide of a talk (or a closing one)
//   chapter  a section divider; the skin gives it its texture
//   quote    a quotation in large type, <blockquote> and <cite>
// The skin designs each type; all three hide footer and progress bar, as
// <slide bare> does.
export const SLIDE_TYPES = ['title', 'chapter', 'quote'];

// The type of a slide, or null (none or an unknown value).
export function slideType(slide) {
  const t = slide?.getAttribute?.('type');
  return SLIDE_TYPES.includes(t) ? t : null;
}

// Footer and progress bar stay off on this slide.
export const isBare = slide => !!slide && (slide.hasAttribute('bare') || slideType(slide) !== null);
