// Halloween effects for <deck fx="halloween">. Loaded only with that
// attribute; the geometry lives in fx/spooky.js (DOM-free), this file puts it
// into the page through the hooks of engine/fx/README.md:
//   <spiderweb spokes rings seed spider>  a web with a spider on its thread;
//                                   a <radar> with the same morph name turns into it
//   <deck cobwebs="tl tr bl br">    webs in the screen corners, above everything
//   <slide ghost="2">               arriving with a step forward, ghosts fly by
//   <slide lightning>               arriving with a step forward, lightning flashes
//   <deck ghost-key="g" lightning-key="l" lightning-sound="...">  the same on a key
//   flicker (on any text element)   the text flickers like a failing lamp
//   <datatable haunted="Hugo, Greta">   these rows glitch now and then
//   <slide flashlight="260">        the slide is dark, the mouse is a torch
//   <graveyard stones seed cross grass moon bat>  tombstones under the moon; a <bars orient="h"> turns into it
//   <deadtree seed bats labels leaves flip>  a dead tree with bats; a <dendrogram> turns into it
// Static drawings use classes (colours from halloween.css, so a theme switch
// needs no redraw); the morphs draw in rgb read from the same variables.
import { parseColor } from '../core/morph.js';
import { unease } from '../core/join.js';
import { radarGeometry, makeRadarBlend } from '../core/radar.js';
import { polar, formatValue } from '../core/chart.js';
import { barRects, makeBarsBlend } from '../core/bars.js';
import { dendrogramPoints, makeDendrogramBlend } from '../core/dendrogram.js';
import { makeTwitch, webState, radarState, spiderwebPrims, spiderRest, spiderPrims, makeWebBlend, ghostShape, ghostPrims,
         flyby, webPrims, lightningPattern, flashAlpha, boltLines, boltAlpha, rng, graveState, gravePrims, makeGraveBlend,
         treeFromPoints, randomTree, treeState, treePrims, makeTreeBlend, flierPaths } from './spooky.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const CORNERS = ['tl', 'tr', 'bl', 'br'];
const DEFAULT_CORNERS = ['tr', 'bl'];
let api;

export function setup(a) {
  api = a;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('./halloween.css', import.meta.url).href;
  const cssReady = new Promise(r => { css.onload = css.onerror = r; });
  document.head.append(css);

  api.extendTags('spiderweb', ['spokes', 'rings', 'seed', 'spider', 'duration'], { spider: ['', 'on', 'off'] });
  api.extendTags('graveyard', ['stones', 'seed', 'cross', 'grass', 'moon', 'bat', 'duration'],
    { cross: ['', 'on', 'off'], grass: ['', 'on', 'off'], moon: ['', 'on', 'off'], bat: ['', 'on', 'off'] });
  api.extendTags('deadtree', ['seed', 'bats', 'labels', 'leaves', 'flip', 'duration'], { labels: ['', 'on', 'off'], flip: ['', 'on', 'off'] });
  api.extendTags('deck', ['cobwebs', 'ghost-key', 'lightning-key', 'lightning-sound']);
  api.extendTags('slide', ['ghost', 'lightning', 'flashlight']);
  api.extendTags('box', ['flicker']);
  api.extendTags('datatable', ['haunted']);
  api.extendTags('scatter', ['alive']);

  const webs = [...api.deck.querySelectorAll('slide spiderweb')];
  const graves = [...api.deck.querySelectorAll('slide graveyard')];
  const trees = [...api.deck.querySelectorAll('slide deadtree')];
  for (const el of trees) {
    const v = el.getAttribute('bats');
    if (v !== null && v !== '' && v !== 'off' && !(Number(v) >= 0)) api.warn(`bats="${v}": expected a number or off`, el);
  }
  for (const el of [...webs, ...graves, ...trees]) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'axh-svg');
    el.append(svg);
  }
  const drawAll = () => { for (const el of webs) drawWeb(el); for (const el of graves) drawGraveyard(el);
    for (const el of trees) drawTree(el); };
  // Webs, graveyards and trees ask their chart (spokes, names), so they wait for the charts.
  api.waitFor(Promise.all([cssReady, api.charts]).then(drawAll));
  api.on('fit', drawAll);

  const cobwebs = setupCobwebs(cssReady);
  const alive = setupAlive();
  const lightning = setupLightning();
  setupGhostKey();
  setupFlicker();
  setupHaunted();
  const torch = setupFlashlight();

  api.registerMorph('radar', 'spiderweb', prepareWeb);
  api.registerMorph('bars', 'graveyard', prepareGraveyard);
  api.registerMorph('dendrogram', 'deadtree', prepareTree);

  api.on('slide', d => {
    alive.show(d.slide);
    // Single steps fade the dark with the slide change; jumps and cuts are instant like the change itself.
    // d.kind is the transition that runs: the slide's attribute, else the skin's default.
    torch.show(d.slide, !d.jump && d.kind !== null && d.kind !== 'cut');
    // The bat over a graveyard starts its round anew.
    for (const g of d.slide.querySelectorAll('graveyard .axh-flier')) restartAnimation(g);
    if (api.printing || d.step !== 1 || d.jump) return;
    if (d.slide.hasAttribute('lightning')) lightning.flash(d.index);
    if (!d.slide.hasAttribute('ghost')) return;
    const n = Number(d.slide.getAttribute('ghost') || 1);
    if (!Number.isFinite(n) || n < 1) { api.warn(`ghost="${d.slide.getAttribute('ghost')}": expected a number from 1 to 12`, d.slide); return; }
    flyBy(Math.min(12, Math.round(n)), d.index);
  });
  api.on('print', p => {
    alive.show(p.printing ? null : api.slides[api.index]);
    torch.show(p.printing ? null : api.slides[api.index]);
    if (!p.printing) return;
    for (const f of api.hud.querySelectorAll('.axh-flyby, .axh-flash, .axh-bolt')) f.remove();
    if (cobwebs) api.slides.forEach((_, i) => p.add(i, cobwebs.printCopy()));
  });
}

// --- <scatter alive>: twitching points ---------------------------------------------
//
// Now and then one point of the plot jerks like an insect (schedule from
// makeTwitch in spooky.js, points and repaint from api.scatter). Only on the
// current slide, not in print, not in a hidden tab, not with reduced motion.
// Between two twitches only a timer runs.
function setupAlive() {
  const items = [];
  for (const el of api.deck.querySelectorAll('slide scatter[alive]')) {
    const v = el.getAttribute('alive');
    const f = v === '' ? 1 : Math.min(3, Math.max(0.1, Number(v) || 0));
    if (!f) { api.warn(`alive="${v}": expected a number from 0.1 to 3`, el); continue; }
    if (el.getAttribute('mark') === 'density') { api.warn('alive only applies to points (mark="points")', el); continue; }
    items.push({ el, f, on: false, timer: 0, raf: 0, tw: null, t0: 0, twitching: false });
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = null;
  const clock = it => performance.now() - it.t0;
  function next(it) {
    if (!it.on) return;
    const plot = api.scatter(it.el);
    if (!plot) { it.timer = setTimeout(() => next(it), 500); return; }   // not drawn yet
    const n = plot.points.length;
    if (!it.tw || it.tw.n !== n) it.tw = makeTwitch(n, { intensity: it.f, seed: Number(it.el.closest('slide')?.dataset.axIndex || 0) + 1 });
    const at = it.tw.nextAt(clock(it));
    if (!Number.isFinite(at)) return;
    it.timer = setTimeout(() => run(it), Math.max(0, at - clock(it)));
  }
  function run(it) {
    if (!it.on) return;
    const plot = api.scatter(it.el);
    const hidden = !plot || it.el.style.visibility === 'hidden' || it.el.closest('slide')?.classList.contains('ax-far');
    const offs = hidden ? [] : it.tw.at(clock(it));
    if (!offs.length) {
      if (it.twitching) { it.twitching = false; plot?.repaint(); }
      next(it);
      return;
    }
    it.twitching = true;
    const pts = plot.points.slice();
    for (const o of offs) { const p = pts[o.i]; if (p) pts[o.i] = { ...p, x: p.x + o.dx, y: p.y + o.dy }; }
    plot.repaint(pts);
    it.raf = requestAnimationFrame(() => run(it));
  }
  function set(it, on) {
    on = on && !api.printing && !document.hidden && !reduced.matches;
    if (on === it.on) return;
    it.on = on;
    clearTimeout(it.timer);
    cancelAnimationFrame(it.raf);
    if (!on) {
      delete it.el.dataset.axAlive;
      if (it.twitching) { it.twitching = false; api.scatter(it.el)?.repaint(); }
      return;
    }
    it.el.dataset.axAlive = 'on';
    it.t0 = performance.now();
    next(it);
  }
  const show = slide => { shown = slide; for (const it of items) set(it, it.el.closest('slide') === slide); };
  if (items.length) document.addEventListener('visibilitychange', () => show(shown));
  return { show };
}

// --- Secret keys, lightning, flicker -------------------------------------------------

// <deck ghost-key="g 3">: the key sends ghosts flying by (3 of them, default 2).
function setupGhostKey() {
  const v = api.deck.getAttribute('ghost-key');
  if (v === null) return;
  const [k, num] = v.trim().split(/\s+/);
  const n = num === undefined ? 2 : Number(num);
  if (!k || !Number.isFinite(n) || n < 1) { api.warn(`<deck ghost-key="${v}">: expected a key and optionally a count, e.g. "g" or "g 3"`, api.deck); return; }
  api.key(k, d => flyBy(Math.min(12, Math.round(n)), d.index), 'Ghosts fly by');
}

// <deck lightning-key="l" lightning-sound="...">, <slide lightning>: a flash over
// everything (div.axh-flash in the HUD, brightness from lightningPattern), with
// the sound if there is one. Never in print.
function setupLightning() {
  const src = api.deck.getAttribute('lightning-sound');
  let audio = null;
  if (src) {
    audio = new Audio(src);
    audio.preload = 'auto';
    audio.addEventListener('error', () => api.warn(`lightning-sound="${src}": file not found or cannot be played`, api.deck), { once: true });
  }
  let count = 0;
  function flash(seed) {
    if (api.printing) return;
    for (const f of api.hud.querySelectorAll('.axh-flash, .axh-bolt')) f.remove();
    const box = document.createElement('div');
    box.className = 'axh-flash';
    const bolt = document.createElement('div');
    bolt.className = 'axh-bolt';
    bolt.append(document.createElementNS(SVGNS, 'svg'));
    api.hud.append(box, bolt);
    const n = seed * 17 + 3 + (count++) * 53;
    const P = lightningPattern(n);
    const w = bolt.offsetWidth, h = bolt.offsetHeight;
    bolt.firstChild.innerHTML = boltLines(w, h, n).map((pts, i) =>
      `<path d="M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L')}" stroke-width="${i ? 3 : 6}"/>`).join('');
    if (audio && !audio.error) {
      audio.muted = document.documentElement.classList.contains('ax-muted');
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }
    const t0 = performance.now();
    const frame = () => {
      if (!box.isConnected) return;
      const ms = performance.now() - t0;
      box.style.setProperty('--axh-a', flashAlpha(P, ms).toFixed(3));
      bolt.style.opacity = boltAlpha(P, ms).toFixed(3);
      if (ms < P.end) requestAnimationFrame(frame); else { box.remove(); bolt.remove(); }
    };
    frame();
    requestAnimationFrame(frame);
  }
  const k = api.deck.getAttribute('lightning-key');
  if (k !== null) {
    if (!k.trim()) api.warn('<deck lightning-key>: key missing, e.g. lightning-key="l"', api.deck);
    else api.key(k, d => flash(d.index), 'Lightning');
  }
  return { flash };
}

// flicker on any text element: CSS keyframes in halloween.css, each element
// with its own seeded length and offset so they do not flicker in step.
function setupFlicker() {
  const rand = rng(13);
  for (const el of api.deck.querySelectorAll('[flicker]')) {
    const dur = 4.5 + rand() * 3.5;
    el.style.setProperty('--axh-flicker-dur', dur.toFixed(2) + 's');
    el.style.setProperty('--axh-flicker-delay', (-rand() * dur).toFixed(2) + 's');
  }
}

// <datatable haunted="Hugo, Greta">: rows with these keys (data-key, see table.js)
// glitch now and then. One CSS rule per key, so a row stays haunted when the
// table sorts or filters and draws its rows anew. Keys that are not (yet) in
// the data do nothing, without a warning (data may come later).
function setupHaunted() {
  const rand = rng(29), rules = [];
  const quote = v => '"' + String(v).replace(/["\\]/g, '\\$&') + '"';
  [...api.deck.querySelectorAll('slide datatable[haunted]')].forEach((el, i) => {
    el.dataset.axhHaunted = String(i + 1);
    const keys = (el.getAttribute('haunted') || '').split(',').map(k => k.trim()).filter(Boolean);
    if (!keys.length) api.warn('haunted: expected the keys of the rows, e.g. haunted="Hugo, Greta"', el);
    for (const k of keys) {
      const dur = 7 + rand() * 4;
      rules.push(`datatable[data-axh-haunted="${i + 1}"] tr[data-key=${quote(k)}] > td { animation: axh-haunt ${dur.toFixed(2)}s steps(1, end) ${(-rand() * dur).toFixed(2)}s infinite; }`);
    }
  });
  if (!rules.length) return;
  const style = document.createElement('style');
  style.textContent = rules.join('\n');
  document.head.append(style);
}

// <slide flashlight="260">: the slide lies in the dark, a round light follows
// the mouse (start: the middle). div.axh-flashlight in the HUD with a radial
// mask; never in print. Radius in slide pixels, 80 to 900. On a single step
// the dark fades in and out over <deck speed> (data-axh-state in, on, out);
// jumps, cuts, print and reduced motion switch at once.
function setupFlashlight() {
  let box = null, torch = null, shown = null, raf = 0, size = 0, timer = 0;
  const at = { x: 0, y: 0 }, goal = { x: 0, y: 0 };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const speed = () => { const v = Number(api.deck.getAttribute('speed') || 1200); return Number.isFinite(v) && v > 0 ? v : 1200; };
  const radius = slide => {
    const v = slide.getAttribute('flashlight');
    if (v === '' || v === null) return 260;
    const r = Number(v);
    if (!Number.isFinite(r)) { api.warn(`flashlight="${v}": expected a radius in pixels (80 to 900)`, slide); return 260; }
    return Math.min(900, Math.max(80, r));
  };
  // The light follows the mouse with a little lag, one step per frame; the
  // loop stops when it has caught up.
  const place = () => {
    torch.style.transform = `translate3d(${(at.x - size / 2).toFixed(1)}px, ${(at.y - size / 2).toFixed(1)}px, 0)`;
    box.dataset.axhX = at.x.toFixed(1);
    box.dataset.axhY = at.y.toFixed(1);
  };
  const step = () => {
    raf = 0;
    if (!box) return;
    at.x += (goal.x - at.x) * 0.5;
    at.y += (goal.y - at.y) * 0.5;
    if (Math.abs(goal.x - at.x) < 0.5 && Math.abs(goal.y - at.y) < 0.5) { at.x = goal.x; at.y = goal.y; }
    place();
    if (at.x !== goal.x || at.y !== goal.y) raf = requestAnimationFrame(step);
  };
  const move = e => {
    if (!box || box.dataset.axhState === 'out') return;
    const r = box.getBoundingClientRect(), k = r.width / box.offsetWidth || 1;
    goal.x = (e.clientX - r.left) / k;
    goal.y = (e.clientY - r.top) / k;
    if (!raf) raf = requestAnimationFrame(step);
  };
  const drop = () => {
    clearTimeout(timer);
    timer = 0;
    if (box) { box.remove(); box = torch = null; }
  };
  // End of a fade: after fading out the box goes, after fading in it is simply on.
  const faded = () => {
    if (!box) return;
    if (box.dataset.axhState === 'out') drop();
    else if (box.dataset.axhState === 'in') box.dataset.axhState = 'on';
  };
  function show(slide, fade = false) {
    const on = slide && slide.hasAttribute('flashlight') && !api.printing;
    fade = fade && !reduced.matches && !api.printing;
    const ms = speed();
    if (!on) {
      window.removeEventListener('pointermove', move);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      shown = null;
      if (!box) return;
      if (!fade) { drop(); return; }
      if (box.dataset.axhState === 'out') return;
      box.style.setProperty('--axh-fade', ms + 'ms');
      box.dataset.axhState = 'out';
      clearTimeout(timer);
      timer = setTimeout(drop, ms + 100);
      return;
    }
    if (slide === shown) return;
    shown = slide;
    if (box && box.dataset.axhState === 'out') {
      // Back while the dark fades out: the same box fades in again.
      clearTimeout(timer);
      timer = 0;
      box.style.setProperty('--axh-fade', (fade ? ms : 0) + 'ms');
      box.dataset.axhState = fade ? 'in' : 'on';
      window.addEventListener('pointermove', move);
      timer = setTimeout(faded, (fade ? ms : 0) + 100);
    }
    if (!box) {
      box = document.createElement('div');
      box.className = 'axh-flashlight';
      box.dataset.axhState = fade ? 'out' : 'on';   // out = transparent, the start of the fade in
      torch = document.createElement('div');
      torch.className = 'axh-torch';
      box.append(torch);
      api.hud.append(box);
      box.addEventListener('transitionend', e => { if (e.target === e.currentTarget && e.propertyName === 'opacity') faded(); });
      window.addEventListener('pointermove', move);
      // Big enough that its dark edge covers the screen wherever the light is.
      size = 2 * Math.hypot(box.offsetWidth, box.offsetHeight) + 200;
      torch.style.setProperty('--axh-s', size + 'px');
      at.x = goal.x = box.offsetWidth / 2;
      at.y = goal.y = box.offsetHeight / 2;
      place();
      if (fade) {
        getComputedStyle(box).opacity;   // commit the transparent start, then fade in
        box.style.setProperty('--axh-fade', ms + 'ms');
        box.dataset.axhState = 'in';
        clearTimeout(timer);
        timer = setTimeout(faded, ms + 100);
      }
    }
    torch.style.setProperty('--axh-r', radius(slide) + 'px');
  }
  for (const s of api.slides) if (s.hasAttribute('flashlight')) radius(s);   // warn once at the start
  return { show };
}

// --- Drawing --------------------------------------------------------------------

const q = v => Math.round(v * 10) / 10;
// Primitives with class names in place of colours (rgb is a name from
// halloween.css: thread, spider, eye, ghost, ghost-line, ghost-face, stone, ...).
// Text needs the font size fs in px (size is relative to it, as in the charts).
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function classMarkup(prims, fs = 17) {
  const out = [];
  for (const p of prims) {
    const op = p.alpha < 0.999 ? ` opacity="${Math.round(p.alpha * 1000) / 1000}"` : '';
    if (p.t === 'line') {
      out.push(`<line x1="${q(p.x1)}" y1="${q(p.y1)}" x2="${q(p.x2)}" y2="${q(p.y2)}" class="axh-s-${p.rgb}" stroke-width="${q(p.w)}" stroke-linecap="round"${op}/>`);
    } else if (p.t === 'path') {
      const fill = (p.fill ?? 1) > 0.002, ln = p.line;
      const cls = [fill ? `axh-f-${p.rgb}` : '', ln ? `axh-s-${ln.rgb}` : ''].filter(Boolean).join(' ');
      const stroke = ln ? ` stroke-width="${q(ln.w)}" stroke-linejoin="round"${ln.cap ? ' stroke-linecap="round"' : ''}` : '';
      out.push(`<path d="${p.d}" class="${cls}"${fill ? '' : ' fill="none"'}${stroke}${op}/>`);
    } else if (p.t === 'text') {
      const rot = p.rot ? ` transform="rotate(${q(p.rot)} ${q(p.x)} ${q(p.y)})"` : '';
      out.push(`<text x="${q(p.x)}" y="${q(p.y)}" font-size="${q(fs * (p.size || 1))}" text-anchor="${p.anchor || 'start'}" dominant-baseline="central"` +
        ` class="axh-f-${p.rgb}"${rot}${op}>${esc(p.text)}</text>`);
    }
  }
  return out.join('');
}

// The colours of the effects as rgb where el sits, for the morphs.
function inks(el) {
  const probe = document.createElement('span');
  el.append(probe);
  const rgb = v => {
    probe.style.color = `var(--${v})`;
    const c = parseColor(getComputedStyle(probe).color);
    return c ? c.slice(0, 3) : [128, 128, 128];
  };
  const out = { web: rgb('axh-web'), body: rgb('axh-spider'), eye: rgb('axh-eye'),
    grave: { stone: rgb('axh-stone'), line: rgb('axh-stone-line'), ground: rgb('axh-ground'), grass: rgb('axh-grass'), ink: rgb('axh-inscription'), moon: rgb('axh-moon'), moonLine: rgb('axh-moon-line') },
    tree: { bark: rgb('axh-bark'), ground: rgb('axh-ground'), bat: rgb('axh-bat'), eye: rgb('axh-bat-eye'), tag: rgb('axh-tag'), tagHl: rgb('axh-tag-hl') } };
  probe.remove();
  return out;
}

const NAMES = { web: 'thread', body: 'spider', eye: 'eye' };
const GHOST_NAMES = { body: 'ghost', line: 'ghost-line', face: 'ghost-face' };
const GRAVE_NAMES = { stone: 'stone', line: 'stone-line', ground: 'ground', grass: 'grass', ink: 'inscription', moon: 'moon', moonLine: 'moon-line' };
const TREE_NAMES = { bark: 'bark', ground: 'ground', bat: 'bat', eye: 'bat-eye', tag: 'tag', tagHl: 'tag-hl' };

// The chart (<radar>, <bars>) an effect tag morphs with: same morph name,
// nearest slide first.
const partnerRadar = el => partnerChart(el, 'radar');
function partnerChart(el, tag) {
  const name = el.getAttribute('morph');
  if (!name) return null;
  const at = api.slides.indexOf(el.closest('slide'));
  const list = [...api.deck.querySelectorAll(`slide ${tag}[morph]`)].filter(r => r.getAttribute('morph') === name)
    .sort((r1, r2) => Math.abs(api.slides.indexOf(r1.closest('slide')) - at) - Math.abs(api.slides.indexOf(r2.closest('slide')) - at));
  for (const r of list) { const L = api.chart(r); if (L) return L; }
  return null;
}

// The web state of a <spiderweb> at offset o (frame coordinates).
function webOf(el, o = { x: 0, y: 0 }) {
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h) return null;
  const num = (n, d) => { const v = Number(el.getAttribute(n)); return el.hasAttribute(n) && Number.isFinite(v) && v > 0 ? v : d; };
  const L = !el.hasAttribute('spokes') || !el.hasAttribute('rings') ? partnerRadar(el) : null;
  const spokes = Math.min(24, Math.max(3, Math.round(num('spokes', L ? L.axes.length : 8))));
  const rings = Math.min(20, Math.max(1, Math.round(num('rings', L ? L.rings.length : 6))));
  const R = Math.min(w, h) / 2 * 0.86;
  return webState({ cx: o.x + w / 2, cy: o.y + h / 2, R, spokes, rings, seed: num('seed', 1) });
}
const hasSpider = el => el.getAttribute('spider') !== 'off';

function drawWeb(el) {
  const W = webOf(el);
  if (!W) return;
  el.querySelector(':scope > .axh-svg').innerHTML = classMarkup(spiderwebPrims(W, NAMES, { spider: hasSpider(el) }));
}

// --- <graveyard> -------------------------------------------------------------------
//
// The stones come from the <bars orient="h" value=...> with the same morph
// name (one per bar, its name as inscription, its value as "† value" when the
// bars show values); without one, stones="5" plain stones.

const fontOf = svg => {
  const cs = getComputedStyle(svg), fs = parseFloat(cs.fontSize) || 17;
  const ctx = (fontOf.ctx ??= document.createElement('canvas').getContext('2d'));
  const font = `${fs}px ${cs.fontFamily}`;
  return { fs, measure: t => { ctx.font = font; return ctx.measureText(String(t)).width; } };
};

function graveItems(el, L) {
  if (L) {
    if (!barRects(L)) { api.warn('<graveyard>: tombstones only from horizontal bars with value= (orient="h")', el); return null; }
    const names = new Map(L.names.map(nm => [nm.key, nm.text]));
    return L.bars.map(b => ({ key: b.row, name: names.get(b.row) ?? b.row, value: b.value, hl: b.big > 1,
      label: L.digits === null ? null : formatValue(b.value, L.digits, L.locale) }));
  }
  const v = Number(el.getAttribute('stones') || 5);
  const n = Number.isFinite(v) ? Math.min(30, Math.max(1, Math.round(v))) : 5;
  const rand = rng(Number(el.getAttribute('seed')) || 1);
  return Array.from({ length: n }, (_, i) => ({ key: '#' + i, name: '', value: 0.4 + rand() * 0.6, hl: false, label: null }));
}

function graveOf(el, o = { x: 0, y: 0 }, font = null) {
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h) return null;
  const items = graveItems(el, partnerChart(el, 'bars'));
  if (!items) return null;
  const { fs, measure } = font || fontOf(el.querySelector(':scope > .axh-svg'));
  const seed = Number(el.getAttribute('seed'));
  return graveState({ x: o.x, y: o.y, w, h }, items, { seed: Number.isFinite(seed) && seed ? seed : 1, fs, measure,
    cross: el.getAttribute('cross') !== 'off', grass: el.getAttribute('grass') !== 'off', moon: el.getAttribute('moon') !== 'off' });
}

function drawGraveyard(el) {
  const svg = el.querySelector(':scope > .axh-svg');
  const S = graveOf(el);
  if (!S) return;
  svg.innerHTML = classMarkup(gravePrims(S, GRAVE_NAMES), S.fs) + (S.moon && el.getAttribute('bat') !== 'off' ? flierMarkup(S.moon) : '');
}

// A bat flying across the moon now and then (halloween.css: axh-fly), a
// silhouette; in print it hangs still in front of the moon.
function flierMarkup(M) {
  const f = flierPaths(M.r * 0.42), px = v => Math.round(v * 10) / 10 + 'px';
  const style = `--axh-x0: ${px(M.cx - M.r * 4.2)}; --axh-y0: ${px(M.cy + M.r * 0.7)}; --axh-x1: ${px(M.cx + M.r * 4.2)}; --axh-y1: ${px(M.cy - M.r * 0.6)};` +
    ` --axh-xm: ${px(M.cx - M.r * 0.2)}; --axh-ym: ${px(M.cy + M.r * 0.1)}`;
  return `<g class="axh-flier" style="${style}"><g class="axh-flier-bob"><path class="axh-flier-wing" d="${f.left}"/>` +
    `<path class="axh-flier-wing" d="${f.right}"/><path d="${f.body}"/></g></g>`;
}

// <bars orient="h"> -> <graveyard>.
function prepareGraveyard(a, b, A, B, overlay) {
  const L = api.chart(a);
  if (!L) return null;
  const [oa, ob] = offsets(A, B);
  const rects = barRects(L, oa);
  if (!rects) return null;
  const font = { fs: L.fs, measure: fontOf(a.querySelector('svg.ax-chart') || a).measure };
  const S = graveOf(b, ob, font);
  if (!S) return null;
  const ids = new Set(L.bars.map(x => x.id)), nameSet = new Set(L.names.map(nm => nm.text));
  const names = L.names.map(nm => ({ t: 'text', key: nm.key, x: nm.x + oa.x, y: nm.y + oa.y, text: nm.text, anchor: nm.anchor, size: nm.size, rgb: nm.rgb, alpha: 1 }));
  const other = makeBarsBlend(L, L, oa, oa)(1).prims.filter(p => !(p.t === 'rect' && ids.has(p.id)) && !(p.t === 'text' && p.anchor === 'end' && nameSet.has(p.text)));
  const blend = makeGraveBlend(rects, names, other, S, inks(b).grave, L.fs, font.measure);
  // The bat waits for the morph to end.
  return standIn(a, b, A, B, overlay, blend, () => { for (const f of b.querySelectorAll('.axh-flier')) restartAnimation(f); });
}

// --- <deadtree> --------------------------------------------------------------------
//
// The branches come from the <dendrogram> with the same morph name (one per
// edge, the leaf names at the tips); without one, leaves="7" nameless twigs.

function treeOf(el, o = { x: 0, y: 0 }, font = null, L = partnerChart(el, 'dendrogram')) {
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h) return null;
  const num = n => { const v = Number(el.getAttribute(n)); return Number.isFinite(v) ? v : null; };
  // It grows the way the dendrogram points: standing from orient="up" (or "h"), hanging from "v".
  const f = el.getAttribute('flip');
  const seed = num('seed') || 1, flip = f === 'off' ? false : f === 'on' || f === '' ? true : !(L && L.orient === 'v');
  const b = el.getAttribute('bats');
  const bats = b === null || b === '' ? null : b === 'off' ? 0 : Number.isFinite(Number(b)) ? Math.max(0, Number(b)) : null;
  const T = L ? treeFromPoints(dendrogramPoints(L)) : randomTree(Math.min(30, Math.max(2, num('leaves') ?? 7)), seed);
  const { fs, measure } = font || fontOf(el.querySelector(':scope > .axh-svg'));
  return treeState({ x: o.x, y: o.y, w, h }, T, { seed, flip, bats, labels: el.getAttribute('labels') !== 'off', fs, measure });
}

function drawTree(el) {
  const S = treeOf(el);
  if (!S) return;
  el.querySelector(':scope > .axh-svg').innerHTML = classMarkup(treePrims(S, TREE_NAMES), S.fs);
}

// <dendrogram> -> <deadtree>.
function prepareTree(a, b, A, B, overlay) {
  const L = api.chart(a);
  if (!L) return null;
  const [oa, ob] = offsets(A, B);
  const S = treeOf(b, ob, { fs: L.fs, measure: fontOf(a.querySelector('svg.ax-chart') || a).measure }, L);
  if (!S) return null;
  const sh = ([x, y]) => [x + oa.x, y + oa.y];
  const edges = L.edges.map(e => ({ key: e.key, pts: e.pts.map(sh), rgb: e.rgb, w: e.w }));
  const labels = L.labels.map(l => ({ t: 'text', key: l.key, x: l.x + oa.x, y: l.y + oa.y, text: l.text, anchor: l.anchor, rot: l.rot, size: 1, rgb: l.rgb, alpha: 1 }));
  const isLabel = p => labels.some(l => l.text === p.text && Math.abs(l.x - p.x) < 0.01 && Math.abs(l.y - p.y) < 0.01);
  const other = makeDendrogramBlend(L, L, oa, oa)(1).prims.filter(p => p.t !== 'path' && !(p.t === 'text' && isLabel(p)));
  const blend = makeTreeBlend(edges, labels, other, S, inks(b).tree, L.fs);
  return standIn(a, b, A, B, overlay, blend);
}

function restartAnimation(svg) {
  svg.style.animation = 'none';
  void svg.getBoundingClientRect();
  svg.style.animation = '';
}

// --- Morphs ------------------------------------------------------------------

const union = (A, B) => {
  const U = { x: Math.min(A.x, B.x), y: Math.min(A.y, B.y) };
  U.w = Math.max(A.x + A.w, B.x + B.w) - U.x;
  U.h = Math.max(A.y + A.h, B.y + B.h) - U.y;
  return U;
};

// The stand-in: one SVG over both boxes, originals hidden while it runs. The
// engine hands an eased e; the choreography runs in linear time.
function standIn(a, b, A, B, overlay, blend, after = () => {}) {
  const U = union(A, B);
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'ax-chart-morph axh-morph');
  Object.assign(svg.style, { left: U.x + 'px', top: U.y + 'px', width: U.w + 'px', height: U.h + 'px' });
  overlay.append(svg);
  const hidden = [a, b].map(el => [el, el.style.visibility]);
  for (const [el] of hidden) el.style.visibility = 'hidden';
  const render = e => { svg.innerHTML = api.markup(blend(unease(e))); };
  render(0);
  const speed = Number(api.deck.getAttribute('speed') || 1200);
  const ms = [a, b].map(el => Number(el.getAttribute('duration'))).filter(v => Number.isFinite(v) && v > 0);
  return {
    render,
    restore() { svg.remove(); for (const [el, v] of hidden) el.style.visibility = v; after(); },
    duration: ms.length ? Math.max(...ms) : 3 * speed,
  };
}
const offsets = (A, B) => { const U = union(A, B); return [{ x: A.x - U.x, y: A.y - U.y }, { x: B.x - U.x, y: B.y - U.y }]; };

// <radar> -> <spiderweb>.
function prepareWeb(a, b, A, B, overlay) {
  const L = api.chart(a);
  if (!L) return null;
  const [oa, ob] = offsets(A, B);
  const W = webOf(b, ob);
  if (!W || W.angles.length !== L.angles.length) return null;
  const G = radarGeometry(L, oa);
  const rad = v => G.R * Math.max(0, (v - G.d0) / (G.d1 - G.d0));
  const state = radarState(G, L.angles, L.rings.map(r => rad(r.v)));
  const chosen = L.polys.find(p => p.color === 'accent') || L.polys[0];
  const polys = L.polys.map(p => ({ pts: p.vals.map((v, k) => polar(G.cx, G.cy, rad(v), L.angles[k])), rgb: p.rgb, fill: p.fill, w: p.w,
    chosen: p === chosen, z: p.z })).sort((p1, p2) => p1.z - p2.z);
  // Names, ticks and legend come from the radar's own frame, they only fade.
  const other = makeRadarBlend(L, L, oa, oa)(1).prims.filter(p => p.t === 'text' || p.t === 'rect');
  const ink = inks(b);
  const blend = makeWebBlend({ state, polys, other, ink: L.ink }, { state: W, spider: hasSpider(b) ? spiderRest(W) : null },
    { web: ink.web, body: ink.body, eye: ink.eye }, L.fs);
  return standIn(a, b, A, B, overlay, blend);
}

// --- Corner webs ------------------------------------------------------------------

function setupCobwebs(cssReady) {
  if (!api.deck.hasAttribute('cobwebs')) return null;
  const raw = (api.deck.getAttribute('cobwebs') || '').trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
  const bad = raw.filter(c => !CORNERS.includes(c));
  if (bad.length) api.warn(`<deck cobwebs="${api.deck.getAttribute('cobwebs')}">: allowed are ${CORNERS.join(', ')}`, api.deck);
  const corners = raw.length ? [...new Set(raw.filter(c => CORNERS.includes(c)))] : DEFAULT_CORNERS;
  const S = 300;   // size of the box of one web in slide pixels
  const make = () => corners.map((c, i) => {
    const box = document.createElement('div');
    box.className = `axh-cobweb axh-${c}`;
    const W = webState({ cx: -12, cy: -12, R: S * 0.86, spokes: 6, rings: 6, seed: 11 + i * 7, a0: Math.PI / 2 + 0.04, a1: Math.PI - 0.04 });
    let inner = classMarkup(webPrims(W, { rgb: 'thread', w: 1.5 }));
    // The first web at the top has a small spider on a thread.
    if (c[0] === 't' && corners.findIndex(k => k[0] === 't') === i) {
      const [ax, ay] = polar(W.cx, W.cy, W.rings[3][2], W.angles[2]);
      const s = 9, len = 120, dy = 26;
      const spider = classMarkup(spiderPrims(ax, ay + len, s, { colors: NAMES }));
      inner += `<line class="axh-s-thread axh-dangle-thread" x1="${q(ax)}" y1="${q(ay)}" x2="${q(ax)}" y2="${q(ay + len - s * 1.6)}" stroke-width="1.4"` +
        ` style="transform-origin: ${q(ax)}px ${q(ay)}px; --axh-k: ${((len - s * 1.6 + dy) / (len - s * 1.6)).toFixed(3)}"/>` +
        `<g class="axh-dangle-spider" style="--axh-dy: ${dy}px">${spider}</g>`;
    }
    box.innerHTML = `<svg viewBox="0 0 ${S} ${S}">${inner}</svg>`;
    return box;
  });
  const keyframes = document.createElement('style');
  keyframes.textContent = '@keyframes axh-dangle-thread { from { transform: scaleY(1); } to { transform: scaleY(var(--axh-k)); } }' +
    '@keyframes axh-dangle-spider { from { transform: translateY(0); } to { transform: translateY(var(--axh-dy)); } }';
  document.head.append(keyframes);
  cssReady.then(() => api.hud.append(...make()));
  return {
    // A still copy for a printed page.
    printCopy() {
      const wrap = document.createElement('div');
      wrap.className = 'axh-print-cobwebs';
      wrap.append(...make());
      return wrap;
    },
  };
}

// --- Fly-by ----------------------------------------------------------------------

let flights = 0;
function flyBy(n, seed) {
  const hud = api.hud, cs = getComputedStyle(hud);
  const bx = parseFloat(cs.getPropertyValue('--ax-bleed-x')) || 0, by = parseFloat(cs.getPropertyValue('--ax-bleed-y')) || 0;
  const w = hud.offsetWidth + 2 * bx, h = hud.offsetHeight + 2 * by;
  const box = document.createElement('div');
  box.className = 'axh-flyby';
  box.style.inset = `${-by}px ${-bx}px`;
  hud.append(box);
  const list = flyby(n, w, h, seed * 31 + 7 + (flights++) * 101).map(f => {
    const svg = document.createElementNS(SVGNS, 'svg');
    const gw = f.size * 0.74, pad = f.size * 0.3;
    svg.setAttribute('width', gw + 2 * pad);
    svg.setAttribute('height', f.size + 2 * pad);
    svg.setAttribute('viewBox', `${-pad} ${-pad} ${gw + 2 * pad} ${f.size + 2 * pad}`);
    svg.style.opacity = '0';
    box.append(svg);
    return { f, svg, gw, pad };
  });
  const t0 = performance.now();
  const end = Math.max(...list.map(({ f }) => f.t0 + f.dur));
  const frame = () => {
    if (!box.isConnected) return;
    const ms = performance.now() - t0;
    for (const { f, svg, gw, pad } of list) {
      const s = f.at(ms);
      if (!s) { svg.style.opacity = '0'; continue; }
      const G = ghostShape({ x: 0, y: 0, w: gw, h: f.size }, { phase: s.phase, sway: 0.1 });
      svg.innerHTML = classMarkup(ghostPrims(G, GHOST_NAMES, { line: 2.5 }));
      svg.style.opacity = String(s.alpha);
      svg.style.transform = `translate(${s.x - gw / 2 - pad}px, ${s.y - f.size / 2 - pad}px) rotate(${s.rot}rad)${s.flip ? ' scaleX(-1)' : ''}`;
    }
    if (ms < end) requestAnimationFrame(frame); else box.remove();
  };
  requestAnimationFrame(frame);
}
