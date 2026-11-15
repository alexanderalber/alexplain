// <scatter>: the DOM part. Points go on a canvas (thousands of them have to
// animate), axes, labels and legend into an SVG on top, so they stay sharp
// and follow the theme through var(--ax-*). The arithmetic lives in
// core/scatter.js; this file loads data, measures, draws and handles hover.
import { parseAxis, parseRange, parseList, parseWhere, layoutScatter, resolveFills, blendScatter, makeBlend,
         formatNumber } from './core/scatter.js';
import { densityGrid, contourSegments, CONTOUR_LEVELS } from './core/density.js';
import { sampleColormap, cmapStops, parseCmap } from './core/colormaps.js';
import { loadColormap } from './cmap.js';
import { parseColor } from './core/morph.js';
import { warn, slideOf } from './warn.js';
import { pageLocale } from './locale.js';
import { snapOf, snapKey } from './snap.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const plots = new WeakMap();
// For print and export the points go into the SVG as circles, otherwise a
// PDF would carry them as pixels.
let vector = false;

export function setupScatters(deck, tables) {
  const list = [...deck.querySelectorAll('slide scatter')].map(el => {
    const p = new Plot(el, tables);
    plots.set(el, p);
    return p;
  });
  // Plots on the current slide are drawn right away, the rest (neighbours
  // that just became visible) after `later` ms, so drawing thousands of
  // points does not stall the start of a transition.
  let timer = 0;
  return {
    ready: Promise.all(list.map(p => p.ready?.catch(() => {}))),
    setVector(on) {
      vector = on;
      for (const p of list) { p.hover(null); p.draw(true); }
    },
    refresh(slide, later = 0) {
      clearTimeout(timer);
      for (const p of list) if (p.el.closest('slide') === slide) p.draw();
      timer = setTimeout(() => { for (const p of list) p.draw(); }, later);
    },
    hideTips() { for (const p of list) p.hover(null); },
    // After a theme switch: plots without cmap= take the colormap of the theme.
    retheme() { for (const p of list) p.syncColormap()?.then(() => p.draw(true), () => {}); },
  };
}

function theme() {
  const cs = getComputedStyle(document.documentElement);
  const rgb = v => {
    const probe = document.createElement('span');
    probe.style.color = v;
    document.body.append(probe);
    const c = parseColor(getComputedStyle(probe).color);
    probe.remove();
    return c ? c.slice(0, 3) : [128, 128, 128];
  };
  const v = n => cs.getPropertyValue('--ax-' + n);
  const probe = document.createElement('span');
  probe.style.color = v('shadow');
  document.body.append(probe);
  const shadow = v('shadow').trim() === 'none' ? null : parseColor(getComputedStyle(probe).color);
  probe.remove();
  return { fg: rgb(v('fg')), bg: rgb(v('bg')), accent: rgb(v('accent')), muted: rgb(v('faint')), shadow,
    key: v('fg') + v('bg') + v('accent') + v('faint') + v('shadow') };
}

class Plot {
  constructor(el, tables) {
    this.el = el;
    this.canvas = document.createElement('canvas');
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.setAttribute('class', 'ax-scatter-axes');
    this.svg.innerHTML = '<g></g><circle class="ax-scatter-ring" r="0"></circle>';
    this.tip = document.createElement('div');
    this.tip.className = 'ax-scatter-tip';
    el.append(this.canvas, this.svg, this.tip);
    this.layout = null;
    this.drawnKey = '';
    const dataId = el.getAttribute('data');
    const table = tables.get(dataId);
    if (!table) { this.fail(`<data id="${dataId}"> not found`); return; }
    this.ready = Promise.all([table, this.syncColormap()]).then(([t]) => {
      this.table = t;
      this.draw(true);
    }).catch(err => this.fail(err.message));
    el.addEventListener('pointermove', e => this.hover(e));
    el.addEventListener('pointerleave', () => this.hover(null));
  }

  // cmap= or the default of the theme (--ax-cmap). Returns a promise when
  // the colormap changed, null otherwise. Only a JSON file needs loading;
  // measure() turns the name into stops (cmapStops).
  syncColormap() {
    const name = this.el.getAttribute('cmap') || getComputedStyle(this.el).getPropertyValue('--ax-cmap').trim() || 'viridis';
    if (name === this.cmapName) return null;
    this.cmapName = name;
    return loadColormap(name).then(loaded => {
      if (this.cmapName !== name) return;
      this.loaded = loaded;
      this.layout = null;
    });
  }

  fail(msg) {
    this.error = msg;
    console.error(`alexplain: ${slideOf(this.el)}<scatter>: ${msg}`, this.el);
    this.el.dataset.axError = msg;
  }

  spec() {
    const a = n => this.el.getAttribute(n);
    const label = n => (this.el.hasAttribute(n) ? a(n) : null);
    return {
      x: parseAxis(a('x')), y: parseAxis(a('y')), color: parseAxis(a('color')), size: parseAxis(a('size')),
      xRange: parseRange(a('x-range')), yRange: parseRange(a('y-range')), colorRange: parseRange(a('color-range')),
      xLabel: label('x-label'), yLabel: label('y-label'), colorLabel: label('color-label'),
      where: parseWhere(a('where')), highlight: parseList(a('highlight')), label: parseList(a('label')),
      key: this.keyCol(), r: Number(a('r')) || 8, stops: this.stops,
      mark: a('mark') === 'density' ? 'density' : 'points', bandwidth: Number(a('bandwidth')) || 1,
      shadow: this.el.hasAttribute('shadow') ? a('shadow') !== 'off' : null,
    };
  }

  keyCol() { return this.table.key; }

  // Current layout for the element's box, or null (not loaded, not rendered).
  measure() {
    if (!this.table || this.error) return null;
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    if (!w || !h) return null;
    const cs = getComputedStyle(this.svg);
    const fs = parseFloat(cs.fontSize) || 31, family = cs.fontFamily;
    // cmap="accent" follows the theme, so a theme switch lays out anew. The
    // font family and the grid (--ax-snap) may change with the skin.
    const colors = parseCmap(this.cmapName)?.kind === 'accent' ? theme() : null;
    const snap = snapOf(this.el);
    const sizeKey = w + 'x' + h + ':' + fs + ':' + family + ':' + snapKey(snap) + (colors ? ':' + colors.key : '');
    if (this.layout && this.sizeKey === sizeKey) return this.layout;
    const ctx = this.canvas.getContext('2d');
    ctx.font = `${fs}px ${family}`;
    const { stops, problem } = cmapStops(this.cmapName, colors || {}, this.loaded);
    if (problem && problem !== this.problem) warn(`<scatter>: ${problem}`, this.el);
    this.problem = problem;
    this.stops = stops;
    try {
      this.layout = layoutScatter(this.table, this.spec(), { w, h },
        { fs, measure: t => ctx.measureText(String(t)).width, locale: pageLocale(), snap });
    } catch (err) { this.fail(err.message); return null; }
    this.sizeKey = sizeKey;
    return this.layout;
  }

  // Cheap when nothing changed since the last draw.
  draw(force = false) {
    if (this.el.closest('slide')?.classList.contains('ax-far')) return;
    const L = this.measure();
    if (!L) return;
    const colors = theme();
    const k = pixelRatio(this.el);
    const key = this.sizeKey + colors.key + k;
    if (!force && key === this.drawnKey) return;
    this.drawnKey = key;
    resolveFills(L, colors);
    const o = { x: 0, y: 0 };
    this.frame = blendScatter(L, L, o, o, 1);
    paint(this.canvas, this.svg, this.frame, { x: 0, y: 0, w: L.box.w, h: L.box.h }, k, vector);
  }

  hover(e) {
    const ring = this.svg.lastElementChild;
    const hide = () => { this.tip.classList.remove('ax-on'); ring.setAttribute('r', '0'); };
    if (!e || !this.frame || !this.layout) return hide();
    const r = this.el.getBoundingClientRect(), k = r.width / this.el.offsetWidth || 1;
    const x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k;
    let best = null, bd = Infinity;
    for (const p of this.frame.points) {
      if (p.dot < 0.5) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd && d <= (p.r + 10) ** 2) { bd = d; best = p; }
    }
    if (!best) return hide();
    ring.setAttribute('cx', best.x);
    ring.setAttribute('cy', best.y);
    ring.setAttribute('r', best.r + 5);
    this.tip.replaceChildren(...tipLines(best, this.layout.cols, this.layout.cols.key).map(t => {
      const d = document.createElement('div');
      d.textContent = t;
      return d;
    }));
    this.tip.classList.add('ax-on');
    const flip = best.x > this.layout.box.w * 0.6;
    this.tip.style.left = (flip ? best.x - best.r - 14 : best.x + best.r + 14) + 'px';
    this.tip.style.top = best.y + 'px';
    this.tip.classList.toggle('ax-flip', flip);
  }
}

function tipLines(p, spec, keyCol) {
  const lines = [keyCol ? String(p.row[keyCol]) : p.key];
  // One line per column shown, named like its axis where the axis has a title.
  const cols = new Map();
  for (const k of ['x', 'y', 'color', 'size']) {
    const c = spec[k]?.col;
    if (c && c !== keyCol && !cols.has(c)) cols.set(c, spec[k + 'Label'] || c);
  }
  const lang = pageLocale();
  for (const [c, name] of cols) {
    const v = p.row[c];
    lines.push(`${name}: ${typeof v === 'number' ? formatNumber(v, { locale: lang, grouping: Math.abs(v) >= 10000 }) : v ?? '–'}`);
  }
  return lines;
}

// For effect modules (api.scatter): the drawn points of a plot and a way to
// repaint it with other points. Null while the plot is not drawn or in print.
export function scatterPlot(el) {
  const p = plots.get(el);
  if (!p || !p.frame || !p.layout || vector) return null;
  const L = p.layout;
  return {
    points: p.frame.points,
    repaint(points) { paint(p.canvas, p.svg, points ? { ...p.frame, points } : p.frame, { x: 0, y: 0, w: L.box.w, h: L.box.h }, pixelRatio(el), vector); },
  };
}

export function pixelRatio(el) {
  const r = el.getBoundingClientRect();
  return (r.width / (el.offsetWidth || 1) || 1) * (window.devicePixelRatio || 1);
}

// Draw one frame. rect: the area the canvas covers, in frame coordinates.
// k: device pixels per slide pixel. vector: points as SVG circles instead.
export function paint(canvas, svg, frame, rect, k, vector = false) {
  const under = densityLayer(frame);
  if (vector) {
    canvas.width = canvas.height = 0;
    svg.firstElementChild.innerHTML = under.markup() + shadowed(frame, circles(frame)) + scene(frame);
    return;
  }
  const pad = 40;
  const W = Math.ceil((rect.w + 2 * pad) * k), H = Math.ceil((rect.h + 2 * pad) * k);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  Object.assign(canvas.style, { left: rect.x - pad + 'px', top: rect.y - pad + 'px', width: rect.w + 2 * pad + 'px', height: rect.h + 2 * pad + 'px' });
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.setTransform(k, 0, 0, k, (pad - rect.x) * k, (pad - rect.y) * k);
  under.draw(ctx);
  drawShadow(ctx, frame, W, H, [k, 0, 0, k, (pad - rect.x) * k, (pad - rect.y) * k]);
  // One path per point: a shared path would merge overlapping points and is
  // slower to fill once it holds thousands of circles.
  let style = '', alpha = -1;
  for (const p of frame.points) {
    const a = p.alpha * p.dot * 0.85;
    if (a <= 0.002) continue;
    if (p.style !== style) ctx.fillStyle = style = p.style;
    if (a !== alpha) ctx.globalAlpha = alpha = a;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  svg.firstElementChild.innerHTML = scene(frame);
}

// Drop shadows under the points, on two scratch canvases the size of the
// plot's canvas: the points in the shadow colour, blurred and moved down,
// then the points themselves cut out, so the shadow does not darken the
// semi-transparent points from below. Browsers without ctx.filter get none.
let scratch = null;
function drawShadow(ctx, f, W, H, m) {
  const s = f.shadow;
  if (!s || s.alpha <= 0.002 || !('filter' in ctx)) return;
  scratch ??= [document.createElement('canvas'), document.createElement('canvas')];
  for (const c of scratch) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const [a, b] = scratch.map(c => c.getContext('2d'));
  const dots = (g, opacity) => {
    let alpha = -1;
    for (const p of f.points) {
      const o = p.alpha * p.dot * opacity;
      if (o <= 0.002) continue;
      if (o !== alpha) g.globalAlpha = alpha = o;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, 2 * Math.PI);
      g.fill();
    }
    g.globalAlpha = 1;
  };
  a.setTransform(1, 0, 0, 1, 0, 0);
  a.clearRect(0, 0, W, H);
  a.setTransform(...m);
  a.fillStyle = `rgb(${s.rgba.slice(0, 3)})`;
  dots(a, 1);
  b.setTransform(1, 0, 0, 1, 0, 0);
  b.clearRect(0, 0, W, H);
  b.filter = `blur(${s.blur * m[0]}px)`;
  b.globalAlpha = s.alpha * (s.rgba[3] ?? 1);
  b.drawImage(scratch[0], 0, s.dy * m[0]);
  b.filter = 'none';
  b.globalCompositeOperation = 'destination-out';
  b.setTransform(...m);
  dots(b, 0.85);
  b.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(scratch[1], 0, 0);
  ctx.restore();
}

// The same for SVG (print and export): an SVG filter on the group of circles,
// in the colour resolved from --ax-shadow like the points themselves.
let shadowId = 0;
function shadowed(f, markup) {
  const s = f.shadow;
  if (!s || s.alpha <= 0.002 || !markup) return markup;
  const id = 'ax-shadow-' + (++shadowId);
  return `<defs><filter id="${id}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur in="SourceAlpha" stdDeviation="${n(s.blur)}"/><feOffset dy="${n(s.dy)}" result="o"/>` +
    `<feFlood flood-color="rgb(${s.rgba.slice(0, 3)})" flood-opacity="${n(s.alpha * (s.rgba[3] ?? 1) * 100) / 100}"/><feComposite in2="o" operator="in"/>` +
    `<feComposite in2="SourceAlpha" operator="out" result="s"/>` +
    `<feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>` +
    `<g filter="url(#${id})">${markup}</g>`;
}

// Density under the points: the cloud (a kernel density as an image, in the
// theme's foreground colour, with contour lines) and the violins. Both are
// clipped to the plot. draw(ctx) paints on the canvas, markup() gives the
// same as SVG for print and export.
let clipId = 0;
function densityLayer(f) {
  const { plot, cloud } = f, parts = [];
  let image = null;
  if (cloud.alpha > 0.002 && f.points.length) {
    const grid = densityGrid(f.points, plot, cloud.cell, cloud.h);
    if (grid.max > 0) {
      const c = document.createElement('canvas');
      c.width = grid.cols; c.height = grid.rows;
      const cx = c.getContext('2d'), img = cx.createImageData(grid.cols, grid.rows), ink = f.ink || [128, 128, 128];
      for (let i = 0; i < grid.data.length; i++) {
        const o = i * 4;
        img.data[o] = ink[0]; img.data[o + 1] = ink[1]; img.data[o + 2] = ink[2];
        img.data[o + 3] = Math.round(255 * 0.55 * cloud.alpha * Math.min(1, grid.data[i] / grid.max));
      }
      cx.putImageData(img, 0, 0);
      image = { canvas: c, x: grid.x, y: grid.y, w: grid.cols * grid.cell, h: grid.rows * grid.cell };
      const d = [];
      for (const level of CONTOUR_LEVELS) {
        for (const s of contourSegments(grid, level * grid.max)) d.push(`M${n(s[0])} ${n(s[1])}L${n(s[2])} ${n(s[3])}`);
      }
      if (d.length) parts.push({ cls: 'ax-scatter-density', d: d.join(''), alpha: cloud.alpha });
    }
  }
  for (const v of f.violins) {
    const d = [];
    for (const { centre, half } of v.shapes) {
      let i0 = 0, i1 = half.length - 1;
      while (i0 < i1 && half[i0] < 0.5) i0++;
      while (i1 > i0 && half[i1] < 0.5) i1--;
      if (i1 <= i0) continue;
      const pt = (i, side) => {
        const pos = v.lo + i * v.step, off = centre + side * half[i];
        return v.axis === 'x' ? `${n(off)} ${n(pos)}` : `${n(pos)} ${n(off)}`;
      };
      const path = [];
      for (let i = i0; i <= i1; i++) path.push(pt(i, 1));
      for (let i = i1; i >= i0; i--) path.push(pt(i, -1));
      d.push('M' + path.join('L') + 'Z');
    }
    if (d.length) parts.push({ cls: 'ax-scatter-violin', d: d.join(''), alpha: v.alpha });
  }
  return {
    draw(ctx) {
      if (!image && !parts.length) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(plot.x, plot.y, plot.w, plot.h);
      ctx.clip();
      if (image) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(image.canvas, image.x, image.y, image.w, image.h);
      }
      const ink = `rgb(${f.ink || [128, 128, 128]})`;
      ctx.strokeStyle = ctx.fillStyle = ink;
      ctx.lineWidth = 2;
      ctx.lineCap = ctx.lineJoin = 'round';
      for (const p of parts) {
        const path = new Path2D(p.d);
        if (p.cls === 'ax-scatter-violin') { ctx.globalAlpha = 0.25 * p.alpha; ctx.fill(path); }
        ctx.globalAlpha = 0.9 * p.alpha;
        ctx.stroke(path);
      }
      ctx.restore();
    },
    markup() {
      if (!image && !parts.length) return '';
      const id = 'ax-clip-' + (++clipId), out = [];
      out.push(`<defs><clipPath id="${id}"><rect x="${n(plot.x)}" y="${n(plot.y)}" width="${n(plot.w)}" height="${n(plot.h)}"/></clipPath></defs><g clip-path="url(#${id})">`);
      if (image) out.push(`<image href="${image.canvas.toDataURL()}" x="${n(image.x)}" y="${n(image.y)}" width="${n(image.w)}" height="${n(image.h)}" preserveAspectRatio="none"/>`);
      for (const p of parts) out.push(`<path class="${p.cls}" d="${p.d}"${p.alpha < 1 ? ` opacity="${n(p.alpha * 100) / 100}"` : ''}/>`);
      out.push('</g>');
      return out.join('');
    },
  };
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n = v => Math.round(v * 10) / 10;

// Points as SVG markup, in the order the canvas paints them.
function circles(f) {
  const out = [];
  for (const p of f.points) {
    const a = p.alpha * p.dot;
    if (a <= 0.002) continue;
    out.push(`<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(p.r)}" fill="${p.style}" fill-opacity="${n(a * 85) / 100}"/>`);
  }
  return out.join('');
}

// The SVG part of a frame as markup: axis lines, ticks, titles, labels, legends.
function scene(f) {
  const { plot, fs } = f, tick = 10, gap = 12, out = [];
  const x0 = plot.x, y1 = plot.y + plot.h;
  const axis = f.axisAlpha ?? 1;   // the morph into a pie fades the axes
  if (axis > 0.01) out.push(`<path class="ax-scatter-axis" d="M${n(x0)} ${n(plot.y)} V${n(y1)} H${n(x0 + plot.w)}"${axis < 1 ? ` opacity="${n(axis * 100) / 100}"` : ''}/>`);
  for (const t of f.ticks) {
    if (t.alpha <= 0.01 || t.pos === null) continue;
    const op = t.alpha < 1 ? ` opacity="${n(t.alpha * 100) / 100}"` : '';
    if (t.axis === 'x') {
      out.push(`<g${op}><path class="ax-scatter-axis" d="M${n(t.pos)} ${n(y1)} v${tick}"/>` +
        `<text x="${n(t.pos)}" y="${n(y1 + tick + gap + fs * 0.8)}" text-anchor="middle">${esc(t.label)}</text></g>`);
    } else {
      out.push(`<g${op}><path class="ax-scatter-axis" d="M${n(x0)} ${n(t.pos)} h${-tick}"/>` +
        `<text x="${n(x0 - tick - gap)}" y="${n(t.pos + fs * 0.35)}" text-anchor="end">${esc(t.label)}</text></g>`);
    }
  }
  for (const t of f.titles) {
    if (t.alpha <= 0.01) continue;
    const op = t.alpha < 1 ? ` opacity="${n(t.alpha * 100) / 100}"` : '';
    const rot = t.axis === 'y' ? ` transform="rotate(-90 ${n(t.x)} ${n(t.y)})"` : '';
    out.push(`<text x="${n(t.x)}" y="${n(t.y)}" text-anchor="middle"${rot}${op}>${esc(t.text)}</text>`);
  }
  for (const p of f.points) {
    const a = p.label * p.alpha;
    if (a <= 0.01) continue;
    out.push(`<text class="ax-scatter-label" x="${n(p.x + p.r + 8)}" y="${n(p.y - p.r - 4)}"${a < 1 ? ` opacity="${n(a * 100) / 100}"` : ''}>${esc(p.key)}</text>`);
  }
  for (const { legend: L, dx, dy, alpha } of f.legends) {
    if (alpha <= 0.01) continue;
    out.push(`<g transform="translate(${n(dx)} ${n(dy)})"${alpha < 1 ? ` opacity="${n(alpha * 100) / 100}"` : ''}>${legendMarkup(L, fs)}</g>`);
  }
  return out.join('');
}

let gradientId = 0;
function legendMarkup(L, fs) {
  const out = [];
  if (L.kind === 'bar') {
    const id = 'ax-cbar-' + (++gradientId);
    const stops = [];
    for (let i = 0; i <= 16; i++) {   // top = high values
      const c = sampleColormap(L.stops, 1 - i / 16);
      stops.push(`<stop offset="${n(i * 100 / 16)}%" stop-color="rgb(${c})"/>`);
    }
    out.push(`<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.join('')}</linearGradient></defs>`);
    out.push(`<rect x="${n(L.x)}" y="${n(L.y)}" width="${L.w}" height="${n(L.h)}" fill="url(#${id})"/>`);
    for (const t of L.ticks) {
      if (t.t === null || t.t < -1e-9 || t.t > 1 + 1e-9) continue;
      const y = L.y + L.h * (1 - t.t);
      out.push(`<path class="ax-scatter-axis" d="M${n(L.x + L.w)} ${n(y)} h8"/><text x="${n(L.x + L.w + 20)}" y="${n(y + fs * 0.35)}">${esc(t.label)}</text>`);
    }
    if (L.title) out.push(`<text x="${n(L.titlePos.x)}" y="${n(L.titlePos.y)}" text-anchor="middle" transform="rotate(-90 ${n(L.titlePos.x)} ${n(L.titlePos.y)})">${esc(L.title)}</text>`);
  } else {
    if (L.titlePos) out.push(`<text x="${n(L.titlePos.x)}" y="${n(L.titlePos.y + fs * 0.35)}">${esc(L.title)}</text>`);
    for (const it of L.items) {
      out.push(`<circle cx="${n(it.x)}" cy="${n(it.y)}" r="${it.r}" fill="rgb(${it.rgb})"/><text x="${n(it.x + it.r + 12)}" y="${n(it.y + fs * 0.35)}">${esc(it.label)}</text>`);
    }
  }
  return out.join('');
}

// --- Morph ------------------------------------------------------------------

// For the morph from a scatter into a pie (chart.js): the layout with its
// colours resolved, or null when the plot is not drawn.
export function scatterSource(el) {
  const p = plots.get(el);
  const L = p?.measure();
  if (!L) return null;
  resolveFills(L, theme());
  p.hover(null);
  return L;
}

// Stand-in for a pair of <scatter> elements with the same morph name. A, B:
// their boxes in world coordinates. Returns null when the two cannot morph
// (other data, not drawn yet); the slides then simply cross-fade.
export function prepareScatterMorph(a, b, A, B, overlay) {
  const pa = plots.get(a), pb = plots.get(b);
  if (!pa || !pb || a.getAttribute('data') !== b.getAttribute('data')) return null;
  const La = pa.measure(), Lb = pb.measure();
  if (!La || !Lb) return null;
  const colors = theme();
  resolveFills(La, colors); resolveFills(Lb, colors);
  const k = pixelRatio(a);
  const U = { x: Math.min(A.x, B.x), y: Math.min(A.y, B.y) };
  U.w = Math.max(A.x + A.w, B.x + B.w) - U.x;
  U.h = Math.max(A.y + A.h, B.y + B.h) - U.y;
  const box = document.createElement('div');
  box.className = 'ax-scatter-morph';
  Object.assign(box.style, { left: U.x + 'px', top: U.y + 'px', width: U.w + 'px', height: U.h + 'px' });
  const canvas = document.createElement('canvas');
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'ax-scatter-axes');
  svg.innerHTML = '<g></g>';
  box.append(canvas, svg);
  overlay.append(box);
  const blend = makeBlend(La, Lb, { x: A.x - U.x, y: A.y - U.y }, { x: B.x - U.x, y: B.y - U.y });
  const hidden = [a, b].map(el => [el, el.style.visibility]);
  for (const [el] of hidden) el.style.visibility = 'hidden';
  pa.hover(null); pb.hover(null);
  return {
    render(e) { paint(canvas, svg, blend(e), { x: 0, y: 0, w: U.w, h: U.h }, k); },
    restore() {
      box.remove();
      for (const [el, v] of hidden) el.style.visibility = v;
    },
  };
}
