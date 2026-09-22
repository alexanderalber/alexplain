// Path morph: an SVG shape (path, circle, ellipse, rect, polygon, polyline,
// line) with morph="name" turns into the shape of the same name on the
// neighbouring slide. This file reads geometry and paint from the DOM and
// draws the stand-in; the curve arithmetic lives in core/path.js.
import { lerp } from './core/tween.js';
import { mixPaint } from './core/morph.js';
import { parsePath, ellipseShape, rectShape, polyShape, transformShape, shapeBounds, makeShapeBlend, pathData } from './core/path.js';

const SVG = 'http://www.w3.org/2000/svg';
const SHAPES = ['path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line'];
export const isShape = el => el.namespaceURI === SVG && SHAPES.includes(el.localName);
// Anything inside an <svg> (a shape, <g>, <text>): a clone outside it would not draw.
export const inSvg = el => el.namespaceURI === SVG && el.localName !== 'svg';

// The shape in its own user units, from the attributes.
function geometry(el) {
  const v = name => el[name].baseVal.value;
  const points = () => {
    const list = el.points, xy = [];
    for (let k = 0; k < list.numberOfItems; k++) { const p = list.getItem(k); xy.push(p.x, p.y); }
    return xy;
  };
  switch (el.localName) {
    case 'path': return parsePath(el.getAttribute('d'));
    case 'circle': return ellipseShape(v('cx'), v('cy'), v('r'), v('r'));
    case 'ellipse': {
      const rx = el.hasAttribute('rx') ? v('rx') : v('ry'), ry = el.hasAttribute('ry') ? v('ry') : v('rx');
      return ellipseShape(v('cx'), v('cy'), rx, ry);
    }
    case 'rect': {
      const rx = el.hasAttribute('rx') ? v('rx') : v('ry'), ry = el.hasAttribute('ry') ? v('ry') : v('rx');
      return rectShape(v('x'), v('y'), v('width'), v('height'), rx, ry);
    }
    case 'polygon': return polyShape(points(), true);
    case 'polyline': return polyShape(points(), false);
    case 'line': return polyShape([v('x1'), v('y1'), v('x2'), v('y2')], false);
  }
  return [];
}

// Matrix from the shape's user units to world pixels, given where its slide
// sits in the world (origin). Includes viewBox, transform attributes and the
// current camera, which the division by the slide's scale takes out again.
function toWorld(el, slide, origin) {
  const m = el.getScreenCTM(), s = slide.getBoundingClientRect();
  const k = s.width / slide.offsetWidth || 1;
  return [m.a / k, m.b / k, m.c / k, m.d / k, (m.e - s.left) / k + origin.x, (m.f - s.top) / k + origin.y];
}

function paint(el, m) {
  const cs = getComputedStyle(el), scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const dash = cs.strokeDasharray === 'none' ? null : cs.strokeDasharray.split(/[\s,]+/).map(v => parseFloat(v) * scale);
  return {
    fill: cs.fill, stroke: cs.stroke, width: parseFloat(cs.strokeWidth) * scale,
    opacity: Number(cs.opacity), fillOpacity: Number(cs.fillOpacity), strokeOpacity: Number(cs.strokeOpacity),
    cap: cs.strokeLinecap, join: cs.strokeLinejoin, miter: cs.strokeMiterlimit, rule: cs.fillRule,
    dash: dash && dash.some(v => v > 0) ? dash : null,
  };
}

// Same arguments as prepare() in morph.js. Returns { render(e), restore() }.
export function prepareShapeMorph(a, b, originA, fromSlide, to, overlay) {
  const ma = toWorld(a, fromSlide, originA), mb = toWorld(b, to.slide, to.pose);
  const A = transformShape(geometry(a), ma), B = transformShape(geometry(b), mb);
  if (!A.length && !B.length) return { render() {}, restore() {} };
  const blend = makeShapeBlend(A, B);
  const pa = paint(a, ma), pb = paint(b, mb);
  // Without a stroke on one side, its width is taken from the other side.
  if (pa.stroke === 'none') pa.width = pb.width;
  if (pb.stroke === 'none') pb.width = pa.width;

  const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
  svg.setAttribute('class', 'ax-shape-morph');
  // Every frame lies inside the box around both shapes' control points. The
  // stand-in gets exactly that box (plus room for the stroke): with a tiny
  // box and overflow, Chrome left antialiased edge pixels behind.
  const box = shapeBounds([...A, ...B]), pad = 2 * Math.max(pa.width, pb.width) + 4;
  const x = box.x0 - pad, y = box.y0 - pad, w = box.x1 - box.x0 + 2 * pad, h = box.y1 - box.y0 + 2 * pad;
  svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  Object.assign(svg.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  svg.append(path);
  overlay.append(svg);
  const hidden = [a, b].map(el => [el, el.style.visibility]);
  for (const [el] of hidden) el.style.visibility = 'hidden';

  function render(e) {
    const p = e < 0.5 ? pa : pb, st = path.style;
    path.setAttribute('d', pathData(blend(e)));
    st.fill = mixPaint(pa.fill, pb.fill, e);
    st.stroke = mixPaint(pa.stroke, pb.stroke, e);
    st.strokeWidth = lerp(pa.width, pb.width, e) + 'px';
    st.opacity = String(lerp(pa.opacity, pb.opacity, e));
    st.fillOpacity = String(lerp(pa.fillOpacity, pb.fillOpacity, e));
    st.strokeOpacity = String(lerp(pa.strokeOpacity, pb.strokeOpacity, e));
    Object.assign(st, { strokeLinecap: p.cap, strokeLinejoin: p.join, strokeMiterlimit: p.miter, fillRule: p.rule });
    // Dashes blend when both sides have the same pattern length, else they switch halfway.
    const dash = pa.dash && pb.dash && pa.dash.length === pb.dash.length
      ? pa.dash.map((v, k) => lerp(v, pb.dash[k], e)) : p.dash;
    st.strokeDasharray = dash ? dash.map(v => v + 'px').join(' ') : 'none';
  }

  render(0);
  return {
    render,
    restore() {
      svg.remove();
      for (const [el, v] of hidden) el.style.visibility = v;
    },
  };
}
