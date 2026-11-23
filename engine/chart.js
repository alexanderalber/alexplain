// <bars>, <pie>, <join>, <matrix>, <sankey>, <venn>, <upset>, <radar>, <histogram>,
// <dendrogram> and <lines>: the DOM part they share. Each chart is one SVG, drawn from a frame
// (a list of shapes and texts) that core/bars.js, core/pie.js, core/join.js, core/matrix.js,
// core/sankey.js, core/venn.js, core/upset.js, core/radar.js, core/histogram.js,
// core/dendrogram.js or core/lines.js computes. Only SVG, no canvas: there
// are few elements, and print and export get vectors for free. Colours are
// read from the theme variables of the element (--ax-series and friends) and
// written as rgb, so the morph can blend them; a theme switch redraws.
//
// A sunburst with zoom zooms by click, in place (see zoomAt). The zoom is
// fleeting: leaving the slide, or printing, goes back to focus= from the HTML.
// So is the reveal of <lines reveal>: the curves grow when the slide comes up.
import { splitList, css } from './core/chart.js';
import { hitSunburst, zoomTarget } from './core/sunburst.js';
import { animate, easeInOutCubic } from './core/tween.js';
import { makeUnrollBlend } from './core/unroll.js';
import { makeDotsBlend } from './core/dots.js';
import { makeFallBlend } from './core/lines.js';
import { scatterSource, paint, pixelRatio } from './scatter.js';
import { parseColor } from './core/morph.js';
import { warn, slideOf } from './warn.js';
import { pageLocale } from './locale.js';
import { BARS } from './bars.js';
import { PIE } from './pie.js';
import { JOIN } from './join.js';
import { MATRIX, SANKEY } from './matrix.js';
import { VENN, UPSET } from './venn.js';
import { RADAR, HISTOGRAM } from './radar.js';
import { DENDROGRAM } from './dendrogram.js';
import { LINES } from './lines.js';
import { bandPath } from './core/sankey.js';
import { snapOf, snapKey } from './snap.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const KINDS = { bars: BARS, pie: PIE, join: JOIN, matrix: MATRIX, sankey: SANKEY, venn: VENN, upset: UPSET, radar: RADAR, histogram: HISTOGRAM, dendrogram: DENDROGRAM, lines: LINES };
export const CHART_TAGS = Object.keys(KINDS);
// Kinds of one family can morph into each other.
const family = k => k.family || (k === JOIN ? 'join' : 'chart');
const charts = new WeakMap();

export function setupCharts(deck, tables) {
  const speed = Number(deck.getAttribute('speed') || 1200);
  let current = null;
  const list = [...deck.querySelectorAll(CHART_TAGS.map(t => 'slide ' + t).join(', '))].map(el => {
    const c = new Chart(el, tables, KINDS[el.localName], { speed, current: () => current });
    charts.set(el, c);
    return c;
  });
  // Label widths change once the fonts are in. A chart on a far slide is
  // not drawn now; forgetting its key makes the next refresh redraw it.
  document.fonts?.ready.then(() => { for (const c of list) { c.layout = null; c.drawnKey = ''; c.draw(true); } });
  // A morph to the next slide has already taken the zoomed layout when this
  // fires, so it starts from what is on screen.
  document.addEventListener('alexplain:slide', e => {
    current = e.detail.slide;
    for (const c of list) if (c.slide !== current) c.unzoom(); else c.reveal();
  });
  return {
    ready: Promise.all(list.map(c => c.ready?.catch(() => {}))),
    // Cheap when nothing changed; slides far from the camera are skipped.
    refresh() { for (const c of list) c.draw(); },
    // Back to focus= from the HTML everywhere (print).
    unzoom() { for (const c of list) c.unzoom(); },
  };
}

// The theme colours as [r, g, b], read where the element sits (a textured
// slide sets its own). series: the list from --ax-series. Also for effect
// modules (api.colors).
export function theme(el) {
  const cs = getComputedStyle(el);
  const probe = document.createElement('span');
  document.body.append(probe);
  const rgb = v => {
    probe.style.color = '';
    probe.style.color = v;
    const c = parseColor(getComputedStyle(probe).color);
    return c ? c.slice(0, 3) : [128, 128, 128];
  };
  const v = n => cs.getPropertyValue('--ax-' + n).trim();
  const out = {};
  for (const n of ['fg', 'bg', 'muted', 'faint', 'line', 'accent']) out[n] = rgb(v(n));
  out.accent2 = rgb(v('accent-2'));
  out.axis = rgb(v('axis') || v('line'));   // --ax-axis, set by a skin; unset: the line colour
  out.series = splitList(v('series')).map(rgb);
  out.cmap = v('cmap');
  probe.remove();
  out.key = ['fg', 'bg', 'muted', 'faint', 'line', 'axis', 'accent', 'accent-2', 'series', 'cmap'].map(v).join('|');
  return out;
}

class Chart {
  constructor(el, tables, kind, { speed = 1200, current = () => null } = {}) {
    this.el = el;
    this.kind = kind;
    this.slide = el.closest('slide');
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.setAttribute('class', 'ax-chart');
    el.append(this.svg);
    this.layout = null;
    this.drawnKey = '';
    this.warned = new Set();
    this.zoomKey = null;   // key of the clicked focus, null: focus= from the HTML
    this.anim = null;
    this.revealing = false;
    this.speed = speed;
    if (kind.zoomable?.(el)) {
      // Only on the slide under the camera; hidden during a morph anyway.
      const at = e => (current() === this.slide ? this.zoomAt(e) : null);
      el.addEventListener('click', e => { const n = at(e); if (n) this.zoomTo(n); });
      el.addEventListener('pointermove', e => { el.style.cursor = at(e) ? 'pointer' : ''; });
    }
    // <dendrogram> carries its data as text inside the tag (inline); <join>
    // reads several tables (tables=), the others one (data=).
    if (kind.inline) {
      this.table = kind.inline(el);
      if (!this.table) { this.fail('no tree in the tag; Newick text like ((A:1,B:1):2,C:3); expected'); return; }
      this.ready = Promise.resolve().then(() => this.draw(true));
      return;
    }
    const ids = kind.sources ? kind.sources(el) : [el.getAttribute('data')];
    const missing = ids.find(id => !tables.get(id));
    if (missing !== undefined || !ids.length) { this.fail(`<data id="${missing ?? ''}"> not found`); return; }
    // kind.preload: anything else to fetch first (a colormap file), handed to spec().
    this.ready = Promise.all([kind.preload?.(el), ...ids.map(id => tables.get(id))])
      .then(([pre, ...ts]) => { this.extra = pre; this.table = kind.sources ? ts : ts[0]; this.draw(true); }).catch(err => this.fail(err.message));
  }

  fail(msg) {
    this.error = msg;
    console.error(`alexplain: ${slideOf(this.el)}<${this.el.localName}>: ${msg}`, this.el);
    this.el.dataset.axError = msg;
  }

  // A warning once per element and text.
  note(msg) {
    if (this.warned.has(msg)) return;
    this.warned.add(msg);
    warn(`<${this.el.localName}>: ${msg}`, this.el);
  }

  // Layout for the current size, or null (not loaded, not rendered, broken).
  measure() {
    if (!this.table || this.error) return null;
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    if (!w || !h) return null;
    const cs = getComputedStyle(this.svg);
    const fs = parseFloat(cs.fontSize) || 31, family = cs.fontFamily;
    // The font family is part of the key: a skin switched at run time may
    // bring another typeface (other label widths); the grid of a skin too.
    const snap = snapOf(this.el);
    const sizeKey = w + 'x' + h + ':' + fs + ':' + family + ':' + snapKey(snap);
    if (this.layout && this.sizeKey === sizeKey) return this.layout;
    const ctx = (Chart.ctx ??= document.createElement('canvas').getContext('2d'));
    ctx.font = `${fs}px ${family}`;
    try {
      const { spec, problems, sources } = this.kind.spec(this.el, this.table, this.extra);
      for (const p of problems) this.note(p);
      this.layout = this.kind.layout(sources ?? this.table, spec, { w, h },
        { fs, measure: t => ctx.measureText(String(t)).width, locale: pageLocale(), snap });
    } catch (err) { this.fail(err.message); return null; }
    if (this.zoomKey !== null && this.layout.sun) {
      const f = this.layout.nodes.find(nd => nd.key === this.zoomKey);
      if (f) this.layout.focus = f; else this.zoomKey = null;
    }
    this.sizeKey = sizeKey;
    return this.layout;
  }

  // What a click at the pointer event e would zoom to, or null.
  zoomAt(e) {
    const L = this.measure();
    if (!L?.sun) return null;
    const r = this.el.getBoundingClientRect(), k = r.width / this.el.offsetWidth || 1;
    return zoomTarget(L, hitSunburst(L, (e.clientX - r.left) / k - this.el.clientLeft, (e.clientY - r.top) / k - this.el.clientTop));
  }

  // Zooms to node n in place. Layouts are never changed after the fact, only
  // replaced: a slide morph may still hold the old one.
  zoomTo(n) {
    const A = this.layout, B = { ...A, focus: n };
    this.zoomKey = n.key;
    this.layout = B;
    this.anim?.cancel();
    const o = { x: 0, y: 0 }, blend = this.kind.blend(A, B, o, o);
    this.anim = animate({ duration: this.speed, onFrame: e => { this.svg.innerHTML = markup(blend(e)); },
      onDone: () => { this.anim = null; } });
  }

  // Back to the state from the HTML: no click zoom, no reveal half done.
  unzoom() {
    if (this.revealing) {
      this.revealing = false;
      this.anim?.cancel();
      this.anim = null;
      this.drawnKey = '';
      this.draw(true);
    }
    if (this.zoomKey === null) return;
    this.zoomKey = null;
    this.anim?.cancel();
    this.anim = null;
    this.layout = null;
    this.drawnKey = '';
    this.draw(true);
  }

  // <lines reveal>: the curves grow from the left, after a short pause so a
  // travelling camera is mostly there. Not while a morph stand-in covers the
  // chart (it draws its own growth), not in print.
  reveal() {
    if (!this.kind.reveal?.(this.el) || this.el.style.visibility === 'hidden') return;
    const printing = () => document.documentElement.classList.contains('ax-print');
    if (printing()) return;
    this.draw();
    const L = this.measure();
    if (!L) return;
    this.anim?.cancel();
    this.revealing = true;
    const o = { x: 0, y: 0 }, pause = 0.25;
    this.anim = animate({ duration: this.speed * 2, ease: t => t,
      onFrame: t => {
        if (printing()) { this.unzoom(); return; }
        const R = { ...L, reveal: easeInOutCubic(Math.min(1, Math.max(0, (t - pause) / (1 - pause)))) };
        this.svg.innerHTML = markup(this.kind.blend(R, R, o, o)(1));
      },
      onDone: () => { this.anim = null; this.revealing = false; } });
  }

  resolve(L, colors) {
    this.kind.resolve(L, colors);
    for (const p of this.kind.problems(L, colors)) this.note(p);
  }

  draw(force = false) {
    if (this.el.closest('slide')?.classList.contains('ax-far')) return;
    const L = this.measure();
    if (!L) return;
    const colors = theme(this.el);
    const key = this.sizeKey + colors.key;
    if (!force && key === this.drawnKey) return;
    this.drawnKey = key;
    this.anim?.cancel();
    this.anim = null;
    this.revealing = false;
    this.resolve(L, colors);
    const o = { x: 0, y: 0 };
    this.svg.innerHTML = markup(this.kind.blend(L, L, o, o)(1));
  }
}

const n = v => Math.round(v * 10) / 10;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const op = a => (a < 0.999 ? ` opacity="${Math.round(a * 1000) / 1000}"` : '');

// A frame as SVG markup. Font sizes are written out in pixels, so a stand-in
// outside the slide looks the same.
export function markup({ fs, prims }) {
  const out = [];
  for (const p of prims) {
    if (p.alpha <= 0.002) continue;
    if (p.t === 'rect') {
      if (p.w <= 0.05 || p.h <= 0.05) continue;
      // The outline lies inside the rectangle, so outlined and filled bars
      // have the same size.
      const fill = p.fill ?? 1, s = fill < 0.999 ? Math.min(p.stroke || 0, p.w / 2, p.h / 2) : 0;
      const paint = s > 0 ? ` fill-opacity="${Math.round(fill * 1000) / 1000}" stroke="${css(p.rgb)}" stroke-width="${n(s)}"` : '';
      const rx = p.r ? ` rx="${n(p.r)}"` : '';
      out.push(`<rect x="${n(p.x + s / 2)}" y="${n(p.y + s / 2)}" width="${n(p.w - s)}" height="${n(p.h - s)}"${rx}` +
        ` fill="${css(p.rgb)}"${paint}${op(p.alpha)}/>`);
    } else if (p.t === 'path') {
      if (!p.d) continue;
      const sep = p.sep ? ` stroke="${css(p.sep.rgb)}" stroke-width="${n(p.sep.w)}" stroke-linejoin="round"` : '';
      // fill: opacity of the fill (0: outline only); line: an outline { rgb, w, alpha, cap (round ends) }.
      const fo = p.fill ?? 1, ln = p.line;
      const line = ln && ln.alpha > 0.002 && ln.w > 0.05
        ? ` stroke="${css(ln.rgb)}" stroke-width="${n(ln.w)}"` + (ln.alpha < 0.999 ? ` stroke-opacity="${Math.round(ln.alpha * 1000) / 1000}"` : '')
          + (ln.cap ? ' stroke-linecap="round" stroke-linejoin="round"' : '') : '';
      if (fo <= 0.002 && !line) continue;
      const fill = fo <= 0.002 ? 'none' : css(p.rgb) + (fo < 0.999 ? `" fill-opacity="${Math.round(fo * 1000) / 1000}` : '');
      out.push(`<path d="${p.d}" fill="${fill}"${sep}${line}${op(p.alpha)}/>`);
    } else if (p.t === 'band') {
      if (Math.max(p.a1 - p.a0, p.b1 - p.b0) <= 0.05 || p.x1 - p.x0 <= 0.05) continue;
      out.push(`<path d="${bandPath(p)}" fill="${css(p.rgb)}"${op(p.alpha)}/>`);
    } else if (p.t === 'line') {
      // dash: a stroke-dasharray ("12 9") for dashed lines.
      const dash = p.dash ? ` stroke-dasharray="${p.dash}"` : '';
      out.push(`<line x1="${n(p.x1)}" y1="${n(p.y1)}" x2="${n(p.x2)}" y2="${n(p.y2)}" stroke="${css(p.rgb)}" stroke-width="${p.w}"${dash}${op(p.alpha)}/>`);
    } else if (p.t === 'text') {
      const rot = p.rot ? ` transform="rotate(${p.rot} ${n(p.x)} ${n(p.y)})"` : '';
      out.push(`<text x="${n(p.x)}" y="${n(p.y)}" font-size="${n(fs * (p.size || 1))}" text-anchor="${p.anchor || 'start'}"` +
        ` dominant-baseline="central" fill="${css(p.rgb)}"${rot}${op(p.alpha)}>${esc(p.text)}</text>`);
    }
  }
  return out.join('');
}

// --- Morph ------------------------------------------------------------------

// Stand-in for a pair of charts with the same morph name. A, B: their boxes
// in world coordinates. Returns null when the two cannot morph (other data,
// chart types that do not fit, not drawn); the slides then cross-fade.
// <bars> and <pie> of one kind morph bar by bar and slice by slice; a pie
// and bars unroll into each other (core/unroll.js). Two <join> morph cell by
// cell (core/join.js) and ask for a longer duration. A <matrix> and a
// <sankey> morph within their kind and into each other (core/sankey.js), as
// do a <venn> and an <upset> (core/upset.js). Two <dendrogram> morph edge by
// edge, paired by the leaves below each edge (core/dendrogram.js). Two
// <lines> morph curve by curve, paired by series (core/lines.js).
export function prepareChartMorph(a, b, A, B, overlay) {
  const ca = charts.get(a), cb = charts.get(b);
  const data = c => (c.kind.inline ? '' : c.kind.sources ? c.kind.sources(c.el).join(' ') : c.el.getAttribute('data'));
  if (!ca || !cb || data(ca) !== data(cb)) return null;
  if (family(ca.kind) !== family(cb.kind)) return null;
  const La = ca.measure(), Lb = cb.measure();
  if (!La || !Lb) return null;
  if (ca.kind === cb.kind && !ca.kind.morphable(La, Lb)) return null;
  if (ca.kind !== cb.kind && (La.sun || Lb.sun)) return null;
  ca.resolve(La, theme(a)); cb.resolve(Lb, theme(b));
  const U = union(A, B);
  const oa = { x: A.x - U.x, y: A.y - U.y }, ob = { x: B.x - U.x, y: B.y - U.y };
  let blend;
  if (ca.kind === cb.kind || ['flow', 'sets'].includes(family(ca.kind))) blend = ca.kind.blend(La, Lb, oa, ob);
  else if (ca.kind === PIE) blend = makeUnrollBlend(La, Lb, oa, ob);
  else { const f = makeUnrollBlend(Lb, La, ob, oa); blend = f && (e => f(1 - e)); }
  if (!blend) return null;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'ax-chart-morph' + (ca.kind === JOIN ? ' ax-join-morph' : ['flow', 'sets'].includes(family(ca.kind)) ? ' ax-flow-morph' : ''));
  place(svg, U);
  overlay.append(svg);
  const restore = hide(a, b);
  const render = e => { svg.innerHTML = markup(blend(e)); };
  render(0);
  const speed = Number(a.closest('deck')?.getAttribute('speed') || 1200);
  return { render, restore() { svg.remove(); restore(); }, duration: ca.kind.duration?.(a, b, speed) };
}

// Stand-in for a <scatter> and a <pie> that counts rows (label= without
// value=), in either order: the points fly into their slices. Points on a
// canvas as in the scatter, the pie in an SVG below.
export function prepareDotsMorph(a, b, A, B, overlay) {
  const flip = a.localName === 'pie';
  const [se, pe, SB, PB] = flip ? [b, a, B, A] : [a, b, A, B];
  const pc = charts.get(pe);
  if (!pc || se.getAttribute('data') !== pe.getAttribute('data')) return null;
  const S = scatterSource(se), P = pc.measure();
  if (!S || !P || P.sun || P.mode !== 'count' || S.mark !== 'points') return null;
  pc.resolve(P, theme(pe));
  const U = union(A, B);
  const f = makeDotsBlend(S, P, { x: SB.x - U.x, y: SB.y - U.y }, { x: PB.x - U.x, y: PB.y - U.y });
  const box = document.createElement('div');
  box.className = 'ax-scatter-morph';
  place(box, U);
  const under = document.createElementNS(SVGNS, 'svg');
  under.setAttribute('class', 'ax-chart');
  const canvas = document.createElement('canvas');
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'ax-scatter-axes');
  svg.innerHTML = '<g></g>';
  box.append(under, canvas, svg);
  overlay.append(box);
  const restore = hide(a, b), k = pixelRatio(se);
  const render = e => {
    const fr = f(flip ? 1 - e : e);
    under.innerHTML = markup(fr.pie);
    paint(canvas, svg, fr.scatter, { x: 0, y: 0, w: U.w, h: U.h }, k);
  };
  render(0);
  return { render, restore() { box.remove(); restore(); } };
}

// Stand-in for a <scatter> and a <lines> on the same data, in either order:
// the points fall onto their curves, then the curves grow and the points
// dissolve into them (core/lines.js). Points on a canvas as in the scatter,
// the lines in an SVG below.
export function prepareFallMorph(a, b, A, B, overlay) {
  const flip = a.localName === 'lines';
  const [se, le, SB, LB] = flip ? [b, a, B, A] : [a, b, A, B];
  const lc = charts.get(le);
  if (!lc || se.getAttribute('data') !== le.getAttribute('data')) return null;
  const S = scatterSource(se), L = lc.measure();
  if (!S || !L || S.mark !== 'points') return null;
  lc.resolve(L, theme(le));
  const U = union(A, B);
  const f = makeFallBlend(S, L, { x: SB.x - U.x, y: SB.y - U.y }, { x: LB.x - U.x, y: LB.y - U.y });
  const box = document.createElement('div');
  box.className = 'ax-scatter-morph';
  place(box, U);
  const under = document.createElementNS(SVGNS, 'svg');
  under.setAttribute('class', 'ax-chart');
  const canvas = document.createElement('canvas');
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'ax-scatter-axes');
  svg.innerHTML = '<g></g>';
  box.append(under, canvas, svg);
  overlay.append(box);
  const restore = hide(a, b), k = pixelRatio(se);
  const render = e => {
    const fr = f(flip ? 1 - e : e);
    under.innerHTML = markup(fr.lines);
    paint(canvas, svg, fr.scatter, { x: 0, y: 0, w: U.w, h: U.h }, k);
  };
  render(0);
  return { render, restore() { box.remove(); restore(); } };
}

// The layout of a drawn chart with its colours resolved for where it sits,
// or null (not a chart, not loaded, broken). For effect modules (api.chart):
// a morph from a <radar> to an own tag starts from this.
export function chartLayout(el) {
  const c = charts.get(el);
  const L = c?.measure();
  if (!L) return null;
  c.resolve(L, theme(el));
  return L;
}

const union = (A, B) => {
  const U = { x: Math.min(A.x, B.x), y: Math.min(A.y, B.y) };
  U.w = Math.max(A.x + A.w, B.x + B.w) - U.x;
  U.h = Math.max(A.y + A.h, B.y + B.h) - U.y;
  return U;
};
const place = (el, U) => Object.assign(el.style, { left: U.x + 'px', top: U.y + 'px', width: U.w + 'px', height: U.h + 'px' });

// Hides the originals while the stand-in runs; returns the undo.
function hide(...els) {
  const hidden = els.map(el => [el, el.style.visibility]);
  for (const [el] of hidden) el.style.visibility = 'hidden';
  return () => { for (const [el, v] of hidden) el.style.visibility = v; };
}
