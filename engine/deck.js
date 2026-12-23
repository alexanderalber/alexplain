// Builds the deck from <deck><slide>...</slide></deck>, runs the camera and
// the keyboard. Exposes window.alexplain for tests and for demos.

import { SLIDE_W, SLIDE_H, clamp, parseHash, formatHash, fillTemplate, parseAt,
         layoutSlides, widenRange, parseParallax, parseLayer, tileSpan, demoOnly, parseFlow, flowAxis, nearestSlide } from './core/nav.js';
import { Camera, lerpPose } from './core/tween.js';
import { transitionKind, cameraPairs } from './core/morph.js';
import { setupDemos, releaseFocus, themeMessage, deckFonts } from './demo.js';
import { findPairs, startTransition, registerMorph } from './morph.js';
import { loadTables } from './data.js';
import { setupScatters, scatterPlot } from './scatter.js';
import { setupDiagrams } from './diagram.js';
import { setupCharts, chartLayout, theme as themeColors, markup } from './chart.js';
import { setupTables } from './table.js';
import { setupTexture, setRamp } from './texture.js';
import { isBare, slideType } from './core/slidetype.js';
import { setupGrading } from './grade.js';
import { setupAmbient } from './ambient.js';
import { setupSounds } from './sound.js';
import { setupInk } from './ink.js';
import { warn, checkDeck, checkLayout } from './warn.js';
import { extendTags } from './core/check.js';
import { parseFontSources } from './core/font.js';
import { SKINS, DEFAULT_SKIN, parseSkin, skinUrl, skinTheme, skinKey, skinCycle, nextSkin, startSkinOf, storeSkin, storedSkin, parseSlideClip } from './core/skins.js';
import { parseSnap, snapAt, slideSpace, parseSlideSpacing } from './core/snap.js';
import { readTurnLook, turnPlan, turnDirection, MIN_GAP } from './core/turn.js';

export const VERSION = '0.68.0';

const HELP = [
  ['→ ↓ PgDn Space', 'next slide'],
  ['← ↑ PgUp', 'previous slide'],
  ['Home / End', 'first / last slide'],
  ['number + Enter', 'go to slide'],
  ['Shift+T', 'next skin'],
  ['E', 'slide overview (editing)'],
  ['F', 'fullscreen'],
  ['B or .', 'blank screen'],
  ['P', 'player on this slide: play/pause'],
  ['M', 'mute / unmute all sounds'],
  ['D', 'draw on the slide (again: stop)'],
  ['S', 'show: draw ink that fades (again: stop)'],
  ['C / Z', 'clear the ink of this slide / undo its last stroke'],
  ['Esc', 'stop drawing; take the keyboard back from a demo or filter field'],
  ['H or ?', 'this help'],
];

export async function boot() {
  const deck = document.querySelector('deck');
  if (!deck) return showError('alexplain: no <deck> element found.');
  // <deck skin="name"> (or ?skin=name): the skin's stylesheet is in before
  // anything reads a CSS variable. The deck stays invisible until .ax-ready.
  await setSkinSheet(startSkin(deck), { boot: true });
  // <deck fx="name">: effect modules from engine/fx/ (or a path to a module
  // of the deck's own) are loaded first, so their tags count as known.
  const names = (deck.getAttribute('fx') || '').split(/[\s,]+/).filter(Boolean);
  if (!names.length) return build(deck, []);
  return loadEffects(names).then(effects => build(deck, effects));
}

// --- Skin -------------------------------------------------------------------
// A skin is one stylesheet after alexplain.css that sets the theme variables
// (engine/core/skins.js, engine/skins/). It wins by load order alone, so its
// <link> goes directly after the one of alexplain.css. The skin's name gives
// the theme, <html data-ax-theme="dark|light">, set together with the sheet.
let skinName = DEFAULT_SKIN;   // the value in force ('slate', a shipped name or a path)
let skinLink = null;           // its <link>, null for slate
const brokenSkins = new Set();  // URLs of skin sheets that failed to load (not preloaded again)

// The skin in force is kept per page for this tab, under
// alexplain-skin:<path> as [<deck skin> at the time, skin] (core/skins.js).
const skinKeyOf = () => 'alexplain-skin:' + location.pathname;
// The single file of engine/standalone.py marks <html data-ax-standalone>:
// one skin, fixed at build time (no Shift+T, no ?skin=), no ?edit and no E.
// The other keys and everything else behave as in any deck.
const standalone = () => document.documentElement.hasAttribute('data-ax-standalone');
// The cycle of Shift+T, from the deck's attributes as they are now (?edit
// changes skin live). Standalone: the deck's skin alone.
const skinsOf = deck => skinCycle(standalone() ? deck.getAttribute('skin') || DEFAULT_SKIN : deck.getAttribute('skins'), deck.getAttribute('skin'));

// The skin to start with: ?skin= (names only, no paths) over the skin of the
// last visit in this tab (while <deck skin> is unchanged) over <deck skin>.
function startSkin(deck) {
  if (standalone()) return deck.getAttribute('skin') || '';
  let param = new URLSearchParams(location.search).get('skin');
  if (param !== null) {
    param = param.trim();
    if (!['default', 'builtin', 'extra'].includes(parseSkin(param).kind)) {
      warn(`?skin=${param}: unknown skin; the address takes names only (shipped: ${SKINS.join(', ')}; or one of engine/extras/skins/)`);
      param = null;
    }
  }
  let stored = null;
  try { stored = storedSkin(sessionStorage.getItem(skinKeyOf())); } catch {}
  return startSkinOf({ param, stored, attr: deck.getAttribute('skin') || '', cycle: skinsOf(deck) });
}

// Swap the skin stylesheet for value (a shipped name, a path relative to the
// page, or ''/slate for the default). Resolves once the new sheet has loaded
// (or failed: then a warning, and slate). The old link goes only after the
// new one is in, so nothing flashes. Returns the name in force.
async function setSkinSheet(value, { boot = false } = {}) {
  const v = String(value ?? '').trim();
  const p = parseSkin(v);
  const url = skinUrl(v, new URL('./', import.meta.url).href, document.baseURI);
  const old = skinLink;
  if (!url) {
    // slate, or an unknown name (at boot check.js warns about <deck skin>)
    if (p.kind === 'unknown' && !boot) warn(`skin ${v}: unknown skin (${SKINS.join(', ')}, or a path to a .css file); using slate`);
    old?.remove();
    skinLink = null;
    return markSkin(DEFAULT_SKIN);
  }
  if (old && old.href === url) return markSkin(v);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.dataset.axSkin = v;
  const ok = await new Promise(resolve => {
    link.addEventListener('load', () => resolve(true), { once: true });
    link.addEventListener('error', () => resolve(false), { once: true });
    link.href = url;
    const base = [...document.querySelectorAll('link[rel~="stylesheet"][href]')]
      .find(l => l !== old && /(^|\/)alexplain\.css([?#].*)?$/.test(l.getAttribute('href')));
    if (base) base.after(link); else document.head.append(link);
  });
  if (!ok) {
    old?.remove();
    brokenSkins.add(url);
    link.remove();
    skinLink = null;
    markSkin(DEFAULT_SKIN);
    warn(p.kind === 'path' ? `<deck skin="${v}">: stylesheet cannot be loaded (check the path, relative to index.html); using slate`
      : p.kind === 'extra' ? `skin ${v}: unknown skin, neither shipped (${SKINS.join(', ')}) nor installed as engine/extras/skins/${v}.css; using slate`
      : `skin ${v}: engine/skins/${v}.css cannot be loaded; using slate`);
    return skinName;
  }
  // The theme flips in the same frame as the old sheet goes.
  markSkin(v);
  old?.remove();
  skinLink = link;
  return skinName;
}
// The skin in force and its theme on <html>.
function markSkin(v) {
  skinName = skinKey(v);
  document.documentElement.dataset.axTheme = skinTheme(skinName);
  return skinName;
}

// [{ name, mod }] for every module that loaded and has a setup(api).
async function loadEffects(names) {
  const out = [];
  for (const name of names) {
    const own = /\.m?js$/i.test(name) || name.includes('/');
    if (!own && !/^[a-z][a-z0-9-]*$/.test(name)) { warn(`<deck fx="${name}">: invalid name of an effects module`); continue; }
    const url = own ? new URL(name, document.baseURI).href : new URL(`./fx/${name}.js`, import.meta.url).href;
    try {
      const mod = await import(url);
      if (typeof mod.setup !== 'function') warn(`<deck fx="${name}">: module has no function setup(api)`);
      else out.push({ name, mod });
    } catch (e) {
      warn(own ? `<deck fx="${name}">: module cannot be loaded (${e.message})`
        : `<deck fx="${name}">: unknown effects module ${name} (engine/fx/${name}.js is missing or has an error: ${e.message})`);
    }
  }
  return out;
}

function build(deck, effects) {
  // ?print shows the print layout on screen (export.py uses it), ?skin=fjord
  // starts in that skin (see boot), ?dev shows slide number and id, ?edit the slide
  // overview (engine/edit.js, built on the print layout; ?print wins).
  // ?speed=100 overrides <deck speed> for this page load (for checking a deck
  // quickly); it is written into the attribute so every module that reads
  // speed (charts, morphs, fx) follows. Ignored in print.
  const params = new URLSearchParams(location.search);
  const printParam = params.get('print');
  const editParam = printParam === null && params.has('edit') && !standalone();
  const speedParam = Number(params.get('speed'));
  if (printParam === null && params.has('speed') && Number.isFinite(speedParam) && speedParam > 0) {
    deck.setAttribute('speed', String(Math.max(1, speedParam)));
  }
  // Backup slides (<slide hidden>) are not part of the talk: not in slides,
  // not counted in total, not in the hash, not printed or exported, and no
  // texture, sound or demo is set up for them. They stay in <deck>, outside
  // the .ax-main layer, hidden by CSS; checkDeck still sees them. Morph pairs
  // are found between neighbours in slides, so a backup slide between two
  // live ones does not come between them. Only ?edit shows every slide, in
  // DOM order; there slides and ids count backups too (hidden[i] marks them).
  // ?backup=6 or ?backup=spare (position in the file, 1-based, or id): that
  // backup slide joins the talk for this page load as a guest, at its place in
  // the file, and the talk starts on it (a double click in ?edit opens a backup
  // slide so). Footer, progress, hash and slide numbers still count the talk;
  // the guest counts as the live slide before it and is not printed.
  const all = [...deck.querySelectorAll(':scope > slide')];
  const guestParam = printParam === null && !editParam ? params.get('backup') : null;
  const guestSlide = guestParam === null ? null : /^\d+$/.test(guestParam) ? all[Number(guestParam) - 1] : all.find(s => s.id === guestParam);
  const guest = guestSlide?.hasAttribute('hidden') ? guestSlide : null;
  if (guestParam !== null && !guest) warn(`?backup=${guestParam}: there is no backup slide with that position or id`);
  const slides = editParam ? all : all.filter(s => !s.hasAttribute('hidden') || s === guest);
  const backdrops = [...deck.querySelectorAll(':scope > backdrop')];
  if (!slides.length) return showError(all.length ? 'alexplain: every <slide> in <deck> is hidden (backup).' : 'alexplain: <deck> contains no <slide>.');
  const ids = slides.map(s => s.id || '');
  const hidden = slides.map(s => s.hasAttribute('hidden'));
  // The talk's ids (live slides only): the hash always counts in the talk.
  const talkIds = ids.filter((_, i) => !hidden[i]);
  const total = slides.length;
  // With a guest the talk's numbers skip it: live[t] is the index of talk
  // slide t, talkNo(i) the 1-based talk number of slide i (the guest: that of
  // the live slide before it, 1 if there is none), talkTotal the talk's length.
  const live = slides.map((_, i) => i).filter(i => !hidden[i]);
  const talkTotal = guest ? live.length : total;
  const talkNo = i => (guest ? Math.max(1, live.filter(k => k <= i).length) : i + 1);
  // The hash of slide i: in the talk's numbering; the guest's id, or none.
  const hashOf = i => (!guest ? formatHash(i, ids) : !hidden[i] ? formatHash(talkNo(i) - 1, talkIds)
    : ids[i] ? '#' + encodeURIComponent(ids[i]) : '');
  // A hash to a slide index (null if it names none).
  const fromHash = h => {
    if (!guest) return parseHash(h, ids);
    if (guest.id && decodeURIComponent(String(h).replace(/^#/, '')) === guest.id) return slides.indexOf(guest);
    const t = parseHash(h, talkIds);
    return t === null || !live.length ? null : live[t];
  };
  const duration = Number(deck.getAttribute('speed') || 1200);
  // Until the overview is built nothing of the deck is painted (CSS), so a
  // reload after a move does not flash the single slide view first.
  if (editParam) document.documentElement.classList.add('ax-edit-loading');
  const userGap = Number(deck.getAttribute('gap') || 0);

  // --- DOM skeleton -----------------------------------------------------
  const stage = el('div', 'ax-stage');
  const world = el('div', 'ax-world');
  const layer = el('div', 'ax-layer ax-main');
  const overlay = el('div', 'ax-morph');
  const hud = el('div', 'ax-hud');
  world.append(layer);
  stage.append(world, hud);
  deck.append(stage);
  slides.forEach((slide, i) => { slide.dataset.axIndex = String(i); layer.append(slide); });
  // A slide that holds nothing but one <demo> is marked data-ax-demo-only
  // (alexplain.css gives it no padding; skins and the HUD read it). The
  // engine's own children (class ax-*) do not count, so the mark holds on
  // paper and in ?edit too; set again where a slide gets new content.
  const markDemo = slide => slide.toggleAttribute('data-ax-demo-only',
    demoOnly([...slide.children].map(c => ({ tag: c.localName, cls: c.getAttribute('class') }))));
  all.forEach(markDemo);
  // Backup slides (outside ?edit) move behind the stage, so document order
  // (querySelectorAll('slide')) still starts with the talk.
  for (const s of all) if (s.parentNode === deck) deck.append(s);

  // --- Effect modules ---------------------------------------------------------
  // Each module's setup(api) runs here, before the deck is checked, so tags
  // and attributes it declares with extendTags count as known. See engine/fx/README.md.
  let current = 0;
  let printed = null;   // print mode: nodes added for print, removed afterwards
  const hooks = { slide: [], theme: [], skin: [], print: [], fit: [] };
  const emit = (name, arg) => {
    for (const fn of hooks[name]) { try { fn(arg); } catch (e) { console.error(e); } }
  };
  const fxWaits = [];
  let chartsDone;
  const chartsReady = new Promise(r => { chartsDone = r; });
  // Keys an effect module adds with api.key: one letter each, listed in the
  // H help. RESERVED mirrors the switch in the keydown handler below.
  const moduleKeys = new Map();
  const moduleHelp = new Map();   // key -> its help text, for the menu
  const helpRows = HELP.filter(([k]) => !standalone() || (k !== 'E' && k !== 'Shift+T'));
  const RESERVED = new Set(['t', 'e', 'f', 'b', '.', 'h', '?', 'p', 'm', 'd', 's', 'c', 'z', ' ', 'enter', 'escape', 'backspace', 'home', 'end', 'f5']);
  const api = {
    version: VERSION, deck, slides, hud, overlay,
    get index() { return current; },
    get theme() { return document.documentElement.dataset.axTheme || 'dark'; },
    get skin() { return skinName; },
    get printing() { return printed !== null; },
    on(name, fn) {
      if (!hooks[name]) throw new Error(`alexplain fx: unknown event ${name} (${Object.keys(hooks).join(', ')})`);
      hooks[name].push(fn);
    },
    waitFor(promise) { fxWaits.push(Promise.resolve(promise).catch(e => console.error(e))); },
    get charts() { return chartsReady; },
    chart: chartLayout, colors: themeColors, markup, scatter: scatterPlot,
    warn, extendTags, registerMorph,
    // key('g', fn, 'ghosts'): fn({ index, slide }) runs on that key, never
    // in print. Letters and punctuation only; the engine's own keys and the
    // digits (slide numbers) stay reserved. The first module to claim a key keeps it.
    key(k, fn, help = '') {
      k = String(k ?? '').trim().toLowerCase();
      if (k.length !== 1 || /[0-9\s]/.test(k) || RESERVED.has(k)) { warn(`api.key("${k}"): key is reserved or not a single letter or punctuation key`); return false; }
      if (moduleKeys.has(k)) { warn(`api.key("${k}"): key already taken by a module`); return false; }
      moduleKeys.set(k, fn);
      moduleHelp.set(k, String(help ?? '').trim());
      helpRows.push([k.toUpperCase(), help]);
      return true;
    },
  };
  // true when a module key was handled (also called for keys inside a demo).
  const moduleKey = k => {
    const fn = moduleKeys.get(String(k).toLowerCase());
    if (!fn || printed) return false;
    try { fn({ index: current, slide: slides[current] }); } catch (e) { console.error(e); }
    return true;
  };
  for (const { name, mod } of effects) {
    try { mod.setup(api); } catch (e) { warn(`<deck fx="${name}">: setup failed: ${e.message}`); }
  }
  checkDeck(deck);
  layer.append(overlay);
  const texture = setupTexture(deck, slides, { world });
  const grading = setupGrading(deck);
  const ambient = setupAmbient(deck);
  const sansLoaded = setupSans(deck);
  const tables = loadTables(deck);
  const scatters = setupScatters(deck, tables);
  const diagrams = setupDiagrams(deck);
  // <tex>: formulas. The module, and with it the vendored KaTeX, is fetched
  // only by a deck that has one. The diagrams are drawn again when the
  // formulas are typeset and when their fonts are in (arrow labels change size).
  const formulas = deck.querySelector('tex')
    ? import('./tex.js').then(m => m.setupTex(deck, () => diagrams.refresh())).catch(e => {
      // Without the module the formulas would stay hidden (alexplain.css): show their source.
      warn(`<tex>: engine/tex.js cannot be loaded (${e.message}); the formulas show their source`);
      for (const t of deck.querySelectorAll('tex:not([data-ax-tex])')) { t.setAttribute('data-ax-tex', t.textContent.trim()); t.classList.add('ax-tex-error'); }
    })
    : Promise.resolve();
  // <icon>: icons of the installed set (engine/icon.js, engine/extras/icons.js). The module and
  // the set are fetched only by a deck that has one; the boxes have their size
  // already (alexplain.css), so nothing moves when the drawings arrive.
  const icons = deck.querySelector('icon')
    ? import('./icon.js').then(m => m.setupIcons(deck)).catch(e => {
      warn(`<icon>: engine/icon.js cannot be loaded (${e.message}); the icons stay empty`);
      for (const n of deck.querySelectorAll('icon:not([data-ax-icon])')) n.setAttribute('data-ax-icon', '');
    })
    : Promise.resolve();
  // [write]: text and icons written by hand when their slide arrives
  // (engine/write.js), after the icons are drawn. The module and the glyph
  // outlines are fetched only by a deck that has one.
  const writing = deck.querySelector('[write]')
    ? icons.then(() => import('./write.js')).then(m => m.setupWrite(deck)).catch(e => {
      // Without the module the text would stay hidden (alexplain.css): show it plain.
      warn(`write: engine/write.js cannot be loaded (${e.message}); the text stays plain`);
      for (const n of deck.querySelectorAll('[write]:not([data-ax-write])')) n.setAttribute('data-ax-write', '');
      return null;
    })
    : Promise.resolve(null);
  const charts = setupCharts(deck, tables);
  charts.ready.then(() => chartsDone());
  setupTables(deck, tables);
  const sounds = setupSounds(deck, slides, { print: printParam !== null || editParam });

  // --- Parallax backdrops ---------------------------------------------------
  // <backdrop layer="bg|fg|factor"> is a band across the whole deck. Its
  // children form one tile, which is repeated as often as needed. Each factor
  // gets a layer of its own; the camera shifts it by -x * factor.
  const factors = parseParallax(deck.getAttribute('parallax'));
  const layers = [{ el: layer, f: 1 }];
  const bands = [];
  for (const node of backdrops) {
    const f = parseLayer(node.getAttribute('layer') || 'bg', factors);
    if (f === null || f === 1) { warn(`invalid layer="${node.getAttribute('layer')}"`, node); node.remove(); continue; }
    let lay = layers.find(l => l.f === f);
    if (!lay) { lay = { el: el('div', 'ax-layer'), f }; layers.push(lay); }
    lay.el.append(node);
    const band = { el: node, f, tile: [...node.children] };
    bands.push(band);
    for (const img of node.querySelectorAll('img')) img.addEventListener('load', () => fillBand(band));
  }
  // Paint order follows depth: slow layers behind the slides, fast ones in front.
  layers.sort((a, b) => a.f - b.f);
  world.append(...layers.map(l => l.el));

  // Lay the tile out once, measure it, then repeat it across the span the
  // camera can show in this layer.
  function fillBand(band) {
    const { el: node, f, tile } = band;
    node.replaceChildren(...tile);
    // Period of the tile: scrollWidth ends at the last child's right edge, but
    // the next copy starts its (negative) margin-right earlier, since tiles
    // overlap by 1 px (alexplain.css). Counting with scrollWidth left the band
    // a few px short of the last slide when the span was a whole number of tiles.
    const overlap = Math.min(0, parseFloat(getComputedStyle(tile.at(-1) || node).marginRight) || 0);
    const w = node.scrollWidth + overlap;
    if (w <= 0) return;
    const span = tileSpan(poses, f, w, SLIDE_W + 2 * bleedX);
    node.style.left = span.left + 'px';
    for (let k = 1; k < span.count; k++) {
      for (const t of tile) {
        const c = t.cloneNode(true);
        for (const n of [c, ...c.querySelectorAll('[id]')]) n.removeAttribute('id');
        node.append(c);
      }
    }
  }

  let poses = [];
  let bleedX = 0, bleedY = 0;
  let space = 0;   // between neighbouring slides, see layoutAll
  // The skin's --ax-flow (read on every theme and skin switch): row, the
  // slides left to right, or column, top to bottom. <html data-ax-flow>
  // carries it for the skin's CSS. Parallax exists only in a row: in a
  // column the backdrop layers stand still and the relief sticks to the slides.
  let flow = 'row';
  const flowWarned = new Set();
  function readFlow() {
    const { flow: f, problem } = parseFlow(getComputedStyle(deck).getPropertyValue('--ax-flow'));
    if (problem && !flowWarned.has(problem)) { flowWarned.add(problem); warn(`skin ${skinName}: ${problem}`); }
    return f;
  }
  // The space between neighbours along flow f: from the bleed on that axis.
  const spaceOf = f => { const a = flowAxis(f, bleedX, bleedY); return slideSpace(userGap, a.bleed, snapStep(), a.length); };
  // The step the slide spacing is rounded to: a skin's drawing grid
  // (--ax-snap), if the skin asks for it with --ax-slide-spacing: grid; 0
  // otherwise. Opt-in: a skin whose texture counts on the old spacing (a
  // tile of slide plus twice the bleed) would otherwise shift on wide screens.
  const snapStep = () => {
    const cs = getComputedStyle(deck);
    return parseSlideSpacing(cs.getPropertyValue('--ax-slide-spacing')) === 'grid' ? parseSnap(cs.getPropertyValue('--ax-snap')) : 0;
  };
  // The slides in a row (or a column), the deck's gap plus the bleed on both
  // sides apart; with a drawing grid the spacing is whole grid steps
  // (core/snap.js), so the grids of two neighbours meet without a jump
  // during a page turn.
  function layoutAll() {
    const a = flowAxis(flow, bleedX, bleedY);
    space = spaceOf(flow);
    poses = layoutSlides(slides.length, space, flow);   // ?edit may add or remove slides
    placeSlides();
    bands.forEach(fillBand);
    // The slide pitch along the flow (slide, gap and both bleeds), for the
    // skin's CSS; on paper alexplain.css sets the slide's own length.
    stage.style.setProperty('--ax-slide-period', (a.length + space) + 'px');
    texture.layout(poses, a.bleed, a.length + space, flow);
  }
  // After a skin or theme switch: a new flow or drawing grid may change the
  // layout. The camera stays on the current slide; on paper the page
  // scaffolds (the backdrop copies count by the poses) are made anew.
  function relayout() {
    const f = readFlow();
    root.dataset.axFlow = f;
    if (f === flow && spaceOf(f) === space) return;
    flow = f;
    endTurn();
    endTransition();
    layoutAll();
    if (printed) slides.forEach((s, i) => printScaffold(s, i));
    else camera.moveTo(poses[current], { instant: true });
  }
  function placeSlides() {
    slides.forEach((slide, i) => {
      slide.style.left = poses[i].x + 'px';
      slide.style.top = poses[i].y + 'px';
    });
  }
  // Transforms of the parallax layers only; the main layer follows the camera.
  // In a column they stand still (the camera's x is 0 there).
  function applyParallax(pose) {
    texture.setPose(pose);
    const y = flow === 'column' ? 0 : pose.y;
    for (const l of layers) if (l.f !== 1) l.el.style.transform = `scale(${pose.s}) translate(${-pose.x * l.f}px, ${-y * l.f}px)`;
  }

  const root = document.documentElement;
  root.dataset.axFlow = flow;
  layoutAll();

  // Boxes in a <diagram> count at= in grid cells, see diagram.js. A skin
  // with a drawing grid (--ax-snap) puts the edges of elements placed on a
  // slide on its lines; a skin switch places them anew.
  function placeAt(first = false) {
    const step = parseSnap(getComputedStyle(deck).getPropertyValue('--ax-snap'));
    for (const node of layer.querySelectorAll('[at]:not(diagram > *)')) {
      let at = parseAt(node.getAttribute('at'));
      if (!at) { if (first) warn(`invalid at="${node.getAttribute('at')}"`, node); continue; }
      if (step && node.parentElement?.localName === 'slide') at = snapAt(at, step);
      Object.assign(node.style, { left: at.x + 'px', top: at.y + 'px' });
      if (at.w !== undefined) Object.assign(node.style, { width: at.w + 'px', height: at.h + 'px' });
    }
  }
  placeAt(true);

  // --- HUD --------------------------------------------------------------
  const footerTpl = deck.getAttribute('footer');
  const footer = el('div', 'ax-footer');
  if (footerTpl !== null) {
    // "left | right" splits the footer into two ends.
    for (const part of footerTpl.split('|')) footer.append(el('span'));
    hud.append(footer);
  }
  // tpl: the template to fill, by default the deck's current one (?edit
  // rewrites <deck footer> live); {total} counts the current slides (with a
  // guest: the talk, see talkNo).
  const fillFooter = (node, i, tpl = deck.getAttribute('footer') ?? '') => tpl.split('|').forEach((part, k) => {
    if (node.children[k]) node.children[k].textContent = fillTemplate(part.trim(), talkNo(i), guest ? talkTotal : slides.length);
  });
  // ?dev: slide number and id in the bottom right corner, for development,
  // also on bare slides and without a footer. Never on paper.
  const dev = params.has('dev') ? el('div', 'ax-dev') : null;
  if (dev) hud.append(dev);
  // E or the menu in the top left corner opens the slide overview (?edit) on
  // this slide; the other parameters (?dev, ?theme) stay, ?backup goes.
  function openEdit() {
    const q = location.search.replace(/^\?/, '').split('&').filter(p => p && p.split('=')[0] !== 'backup').join('&');
    location.href = location.pathname + '?' + (q ? q + '&' : '') + 'edit' + hashOf(current);
  }
  // The menu in the top left corner (built further down, after blank, help
  // and ink exist): every key of the talk as a click, with its key beside it.
  const menu = printParam === null && !editParam ? el('div', 'ax-menu') : null;
  if (menu) hud.append(menu);
  // Slides with a <demo>: arrows in the bottom corners, always shown, to
  // page on with the mouse while the demo holds the keyboard. The button
  // never takes focus, so the keys stay where they were.
  const pager = printParam === null && !editParam ? ['prev', 'next'].map(dir => {
    const b = el('button', 'ax-pager ax-pager-' + dir);
    b.type = 'button';
    b.tabIndex = -1;
    b.setAttribute('aria-label', dir === 'prev' ? 'Previous slide' : 'Next slide');
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => { e.stopPropagation(); go(current + (dir === 'prev' ? -1 : 1)); });
    hud.append(b);
    return b;
  }) : null;
  const progress = el('div', 'ax-progress');
  progress.append(el('div'));
  // The share of the talk done at slide i, 0..1: the bar's width, and
  // --ax-progress on the HUD for a skin that draws the bar itself.
  const progressShare = i => {
    const n = guest ? talkTotal : slides.length, k = talkNo(i) - 1;
    return n > 1 ? k / (n - 1) : 1;
  };
  const progressWidth = i => (progressShare(i) * 100) + '%';
  const markProgress = (node, i) => node.style.setProperty('--ax-progress', String(+progressShare(i).toFixed(4)));
  if (deck.hasAttribute('progress')) hud.append(progress);
  const gotoBox = el('div', 'ax-goto');
  const blank = el('div', 'ax-blank');
  const help = el('div', 'ax-help');
  // Built as text, not HTML: effects modules add rows via api.key(key, fn, help).
  const helpTable = document.createElement('table');
  for (const [k, v] of helpRows) {
    const tr = helpTable.insertRow();
    tr.insertCell().textContent = k;
    tr.insertCell().textContent = v;
  }
  // A big X in the top right corner closes the help (as H, ? and Esc do).
  const helpClose = el('button', 'ax-help-close');
  helpClose.type = 'button';
  helpClose.tabIndex = -1;
  helpClose.setAttribute('aria-label', 'Close the help');
  helpClose.addEventListener('mousedown', e => e.preventDefault());
  helpClose.addEventListener('click', e => { e.stopPropagation(); help.classList.remove('ax-on'); });
  help.append(helpClose, helpTable);
  hud.append(gotoBox, blank, help);
  // D and S: ink on the current slide (engine/ink.js), during the talk only.
  const ink = printParam === null && !editParam ? setupInk({ slides, warn }) : null;

  // The actions behind the keys, shared by the keyboard and the menu.
  const toggleBlank = () => blank.classList.toggle('ax-on');
  const toggleHelp = () => help.classList.toggle('ax-on');
  const hasSound = !!deck.querySelector('slide[sound], slide player');
  // The menu's entries, built anew each time it opens (the state marks and
  // the player entry depend on the moment). Groups are split by a line.
  function menuEntries() {
    const talking = !printed;
    const canSkin = !standalone() && nextSkin(skinsOf(deck), skinName) !== skinName;
    const groups = [
      [
        ['Previous slide', '←', () => go(current - 1)],
        ['Next slide', '→', () => go(current + 1)],
        ['First slide', 'Home', () => go(guest ? live[0] ?? 0 : 0)],
        ['Last slide', 'End', () => go(guest ? live.at(-1) ?? 0 : total - 1)],
      ],
      [
        !standalone() && talking && ['Slide overview', 'E', openEdit],
        canSkin && ['Next skin', 'Shift+T', () => cycleSkin()],
        ['Fullscreen', 'F', toggleFullscreen, !!document.fullscreenElement],
        ['Blank screen', 'B', toggleBlank, blank.classList.contains('ax-on')],
      ],
      hasSound && talking ? [
        slides[current]?.querySelector('player') && ['Player: play / pause', 'P', () => sounds.toggleHere(current)],
        ['Mute all sounds', 'M', () => sounds.toggleMute(), document.documentElement.classList.contains('ax-muted')],
      ] : [],
      ink && talking ? [
        ['Draw', 'D', () => ink.press('draw'), ink.mode === 'draw'],
        ['Draw fading ink', 'S', () => ink.press('show'), ink.mode === 'show'],
        ['Clear the ink', 'C', () => ink.clear()],
        ['Undo the last stroke', 'Z', () => ink.undo()],
      ] : [],
      talking ? [...moduleKeys.keys()].map(k => [moduleHelp.get(k) || 'Key ' + k.toUpperCase(), k.toUpperCase(), () => moduleKey(k)]) : [],
      [['Key help', 'H', toggleHelp, help.classList.contains('ax-on')]],
    ];
    return groups.map(g => g.filter(Boolean)).filter(g => g.length);
  }
  if (menu) {
    // A 64 x 64 screen-pixel zone; resting on it opens the panel (CSS
    // :hover with a short delay), a click on an entry runs it and shuts the
    // panel until the mouse has left. Buttons never take focus, so the keys
    // stay where they were (a demo keeps its keyboard).
    const panel = el('div', 'ax-menu-panel');
    panel.setAttribute('role', 'menu');
    menu.append(panel);
    const fill = () => {
      panel.replaceChildren();
      menuEntries().forEach((group, n) => {
        if (n) panel.append(el('div', 'ax-menu-sep'));
        for (const [label, keyName, run, on] of group) {
          const b = el('button', 'ax-menu-item' + (on ? ' ax-on' : ''));
          b.type = 'button';
          b.tabIndex = -1;
          b.setAttribute('role', on === undefined ? 'menuitem' : 'menuitemcheckbox');
          if (on !== undefined) b.setAttribute('aria-checked', String(on));
          const name = el('span');
          name.textContent = label;
          const kbd = el('kbd');
          kbd.textContent = keyName;
          b.append(name, kbd);
          b.addEventListener('mousedown', e => e.preventDefault());
          b.addEventListener('click', e => {
            e.stopPropagation();
            menu.classList.add('ax-menu-shut');
            try { run(); } catch (err) { console.error(err); }
          });
          panel.append(b);
        }
      });
    };
    menu.addEventListener('pointerenter', fill);
    menu.addEventListener('pointerleave', () => menu.classList.remove('ax-menu-shut'));
    fill();
  }

  // --- Scaling ----------------------------------------------------------
  // The slide keeps its 16:9 and is scaled to fit. On screens with another
  // aspect ratio the leftover strips are "bleed": full-bleed pictures (and
  // later background layers) extend into them, via --ax-bleed-x/-y. The gap
  // between slides grows with the bleed, so a neighbour never peeks in.
  function fit() {
    if (printed) return;
    const W = deck.clientWidth, H = deck.clientHeight;
    if (!W || !H) return;
    const s = Math.min(W / SLIDE_W, H / SLIDE_H);
    stage.style.transform = `translate(${(W - SLIDE_W * s) / 2}px, ${(H - SLIDE_H * s) / 2}px) scale(${s})`;
    const bx = Math.ceil(Math.max(0, (W / s - SLIDE_W) / 2));
    const by = Math.ceil(Math.max(0, (H / s - SLIDE_H) / 2));
    stage.style.setProperty('--ax-bleed-x', bx + 'px');
    stage.style.setProperty('--ax-bleed-y', by + 'px');
    // The larger of the two (one is always 0): a plain var() where calc()
    // and max() do not work (overflow-clip-margin in Chrome).
    stage.style.setProperty('--ax-bleed', Math.max(bx, by) + 'px');
    stage.style.setProperty('--ax-scale', String(s));
    ink?.fit(s);
    if (camera) { scatters.refresh(slides[current], duration); diagrams.refresh(); charts.refresh(); emit('fit'); }
    // A row is spaced by the side strips; a column by the strips above and
    // below, and its bands (tiled across the width) follow the side strips.
    const changed = bx !== bleedX || (flow === 'column' && by !== bleedY);
    bleedY = by;
    if (changed) {
      bleedX = bx;
      endTurn();
      endTransition();
      layoutAll();
      if (camera) camera.moveTo(poses[current], { instant: !camera.moving, duration });
    }
  }

  // --- Theme ------------------------------------------------------------
  // The theme (dark or light) is the skin's: setSkinSheet marks it on <html>
  // with the sheet. It changes only with the skin.
  let theme = document.documentElement.dataset.axTheme || 'dark';
  let relooked = false;   // the first relook fires the theme event once
  let graded = null;      // grading for the current colours, see grade.js
  // <img ambient> glows (ambient.js) follow the graded pixels, so they are
  // painted after grading; the first time once everything is loaded and laid
  // out (ready below), from then on with every skin switch and ?edit change.
  let glowing = false;
  const restyle = () => (graded = glowing ? grading.apply().then(() => ambient.apply()) : grading.apply());
  let themeMove = null;   // the running skin sweep
  // Everything that holds resolved colours follows the variables in force:
  // demos, texture, scatter plots, charts, graded pictures and their glows,
  // print pictures of the relief, effect modules. After a skin switch.
  function relook() {
    const was = theme;
    theme = document.documentElement.dataset.axTheme || 'dark';
    demos?.broadcast(themeMessage(theme));
    relayout();
    readClip();
    texture.update();
    markTexture();
    scatters.retheme();
    scatters.refresh(slides[current], 0);
    diagrams.refresh();
    charts.refresh();
    restyle();
    ink?.relook();
    if (printed) printTextures();
    readTurn();
    if (theme !== was || !relooked) emit('theme', theme);
    relooked = true;
    return graded;
  }
  // The skin at run time: setSkin('fjord'), a path relative to the page, or
  // '' / 'slate' for the default. Resolves with the name in force once the
  // stylesheet is in and everything is redrawn. Fires the module event skin
  // (and theme, if the skin's theme differs) and alexplain:skin on document.
  // The skin is kept for a reload (skinKeyOf). Calls run one after the other.
  // sweep (Shift+T): the new skin sweeps in from the top right, as on
  // alber.me: the browser snapshots the old look, the new one is revealed
  // under a soft moving mask (view transition, CSS in alexplain.css).
  let skinJob = Promise.resolve();
  function setSkin(value, { sweep = false } = {}) {
    const job = skinJob.then(() => swapSkin(value, sweep));
    skinJob = job.catch(() => {});
    return job;
  }
  async function swapSkin(value, sweep) {
    const apply = async () => {
      const name = await setSkinSheet(value);
      placeAt();
      relook();
      // [write] in the cut and letter-spacing of the new skin.
      await writing.then(w => w?.refresh());
      await graded;
      return name;
    };
    let name;
    if (!sweep || !document.startViewTransition || printed || matchMedia('(prefers-reduced-motion: reduce)').matches) name = await apply();
    else {
      // The sheet is fetched before the old look is snapshotted, so the
      // frozen frame of the transition only waits for the swap and the
      // grading (at most 1.5 s).
      await preloadSkin(value);
      let vt;
      const swapped = new Promise(resolve => {
        vt = document.startViewTransition(() => {
          const p = apply();
          resolve(p);
          return Promise.race([p, new Promise(r => setTimeout(r, 1500))]);
        });
      });
      const done = themeMove = vt.finished.catch(() => {}).then(() => { if (themeMove === done) themeMove = null; });
      name = await swapped;
    }
    try { sessionStorage.setItem(skinKeyOf(), storeSkin(deck.getAttribute('skin'), name)); } catch {}
    if (!printed) warmAhead();
    emit('skin', name);
    document.dispatchEvent(new CustomEvent('alexplain:skin', { detail: { skin: name } }));
    return name;
  }
  // Shift+T: the next skin of the cycle. A press while a switch is still
  // running is ignored (the sweep of the one before is still on screen).
  let skinSwitch = null;
  function cycleSkin({ sweep = true } = {}) {
    if (skinSwitch) return skinSwitch;
    const to = nextSkin(skinsOf(deck), skinName);
    skinSwitch = setSkin(to, { sweep }).finally(() => { skinSwitch = null; });
    return skinSwitch;
  }
  // The stylesheet of a skin into the HTTP cache, without applying it (a
  // fetch at low priority; a <link rel=preload> would make the browser warn
  // about every skin not used soon). One promise per URL, never rejects. A
  // sheet that already failed to load is not fetched again (its warning is
  // out; a second request would only add a second console error).
  const preloaded = new Map();
  function preloadSkin(value) {
    const url = skinUrl(value, new URL('./', import.meta.url).href, document.baseURI);
    if (!url || brokenSkins.has(url)) return Promise.resolve();
    if (!preloaded.has(url)) preloaded.set(url, fetch(url, { priority: 'low' }).then(r => r.blob()).catch(() => {}));
    return preloaded.get(url);
  }

  // --- Camera and navigation ---------------------------------------------
  let range = null;
  let camera = null;
  let transition = null;
  camera = new Camera({
    apply: pose => {
      texture.setCamera(pose);
      markTexture(pose);
      layer.style.transform = `scale(${pose.s}) translate(${-pose.x}px, ${-pose.y}px)`;
      if (transition?.kind !== 'stay') applyParallax(pose);   // stay: the backdrops glide, see go()
      transition?.update(pose);
    },
    onSettle: () => {
      if (transition?.kind === 'travel') endTransition();
      range = widenRange(null, current, total, true);
      markVisible();
      if (turn?.kind === 'travel') turnChanged();
    },
  });

  // --- The mark of a slide change, for the skin (core/turn.js) ------------
  // A skin is CSS only. It sets the default kind of change (--ax-transition)
  // and, for an effect of its own, a wait before a cut (--ax-turn-out) and a
  // hold (--ax-turn-hold). While a change runs the engine marks it:
  //   <html data-ax-turn="cut forward">  kind (travel, stay, cut) and
  //       direction (forward, back, jump), --ax-turn-ms the whole mark's
  //       length, --ax-turn-seed a random number 0..1, new for every change
  //   <slide data-ax-turn="out">  the outgoing slide while its picture is up:
  //       during a travel or stay the whole change, before a cut the wait
  //   <slide data-ax-turn="in">   the incoming slide, from the cut (or the
  //       start of a travel or stay) for the change's time, at least the hold
  // Each marked slide has --ax-turn-ms of its own: how long its mark lasts.
  // No mark with reduced motion, in print and ?edit, and for a change less
  // than MIN_GAP ms after the one before (key repeat): effects never run
  // more often than three times a second.
  let turnLook = { kind: 'travel', out: 0, hold: 0 };
  const turnWarned = new Set();
  // The skin's values, anew after every theme and skin switch (relook).
  function readTurn() {
    const cs = getComputedStyle(deck);
    turnLook = readTurnLook(n => cs.getPropertyValue(n));
    for (const p of turnLook.problems) if (!turnWarned.has(p)) { turnWarned.add(p); warn(`skin ${skinName}: ${p}`); }
  }
  // --ax-slide-clip: window (the skin's, read on every theme and skin
  // switch): the stage is marked and alexplain.css lets every slide clip at
  // the window edge on screen instead of its own.
  const clipWarned = new Set();
  function readClip() {
    const { clip, problem } = parseSlideClip(getComputedStyle(deck).getPropertyValue('--ax-slide-clip'));
    if (problem && !clipWarned.has(problem)) { clipWarned.add(problem); warn(`skin ${skinName}: ${problem}`); }
    if (clip === 'window') stage.dataset.axSlideClip = 'window'; else delete stage.dataset.axSlideClip;
  }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let turn = null;            // { kind, from, to, timers, move, changing, held, fromFar }
  let lastChange = -Infinity; // performance.now() of the last change, marked or not
  const markSlide = (slide, phase, ms) => {
    slide.dataset.axTurn = phase;
    slide.style.setProperty('--ax-turn-ms', ms + 'ms');
  };
  const unmarkSlide = slide => {
    if (!slide.dataset.axTurn) return;
    delete slide.dataset.axTurn;
    slide.style.removeProperty('--ax-turn-ms');
  };
  // Starts the mark of a change; move() does the camera work, at once or
  // after the wait (cut). from, to: slide indices.
  function startTurn(plan, kind, dir, from, to, move) {
    const t = turn = { kind, from: slides[from], to: slides[to], timers: [], move, changing: kind !== 'cut', held: false, fromFar: false };
    root.dataset.axTurn = `${kind} ${dir}`;
    root.style.setProperty('--ax-turn-ms', plan.total + 'ms');
    root.style.setProperty('--ax-turn-seed', Math.random().toFixed(3));
    const arrive = () => {
      t.move = null;
      move();
      if (turn !== t) return;   // the camera work ended the mark (a resize)
      if (kind === 'cut') unmarkOut(t);
      if (plan.inMs > 0) markSlide(t.to, 'in', plan.inMs);
      t.timers.push(setTimeout(() => { t.held = true; turnEnds(t); }, kind === 'cut' ? plan.inMs : turnLook.hold));
    };
    if (plan.outMs > 0) {
      markSlide(t.from, 'out', plan.outMs);
      // A jump has put the old slide out of view (.ax-far): it stays up.
      if (plan.wait > 0 && t.from.classList.contains('ax-far')) { t.fromFar = true; t.from.classList.remove('ax-far'); }
    }
    if (plan.wait > 0) t.timers.push(setTimeout(arrive, plan.wait));
    else arrive();
  }
  function unmarkOut(t) {
    unmarkSlide(t.from);
    if (t.fromFar) {
      t.fromFar = false;
      const k = slides.indexOf(t.from);
      t.from.classList.toggle('ax-far', !range || k < range[0] || k > range[1]);
    }
  }
  // The camera work of a travel or stay is over.
  function turnChanged() {
    const t = turn;
    if (!t || t.move) return;
    t.changing = false;
    unmarkOut(t);
    turnEnds(t);
  }
  function turnEnds(t) {
    if (turn === t && !t.changing && t.held) endTurn();
  }
  // Ends the mark at once; a cut still waiting is made now. Safe to call
  // any time (a new change, print, a resize).
  function endTurn() {
    const t = turn;
    if (!t) return;
    turn = null;
    for (const id of t.timers) clearTimeout(id);
    t.move?.();
    unmarkOut(t);
    unmarkSlide(t.to);
    delete root.dataset.axTurn;
    root.style.removeProperty('--ax-turn-ms');
    root.style.removeProperty('--ax-turn-seed');
  }

  function markVisible() {
    if (printed) return;   // on paper every slide is rendered
    slides.forEach((s, i) => s.classList.toggle('ax-far', i < range[0] || i > range[1]));
    scatters.refresh(slides[current], duration);
    diagrams.refresh();
    charts.refresh();
  }

  function endTransition() { transition?.finish(); transition = null; }
  const unit = i => ({ slide: slides[i], pose: poses[i] });

  function go(i, { instant = false } = {}) {
    i = clamp(i, total);
    if (i === current && !instant) return;
    // A change while the last one is still marked: no wait before its cut.
    const rushed = turn !== null;
    endTurn();
    endTransition();
    const from = current;
    const jump = instant || Math.abs(i - from) > 1;
    current = i;
    releaseFocus();
    if (layer.contains(document.activeElement)) document.activeElement.blur();   // a table filter
    scatters.hideTips();
    range = widenRange(range, i, total, jump);
    markVisible();
    // A single step uses the transition set on the later slide of the pair,
    // in both directions; without one morph pairs stay, else the skin's
    // default (--ax-transition, travel without). Jumps are always cuts.
    // Keep an adjacent step a step for sound and effect hooks, even when it cuts.
    const cut = jump || reducedMotion.matches;
    const pairs = cut ? [] : findPairs(slides[from], slides[i]);
    const kind = cut ? 'cut' : transitionKind(slides[Math.max(from, i)].getAttribute('transition'), cameraPairs(pairs).length > 0, turnLook.kind);
    let time = duration;
    if (kind === 'stay' || (kind === 'travel' && pairs.length)) {
      // With stay the camera cuts, but the backdrops still glide over, so
      // the landscape does not jump.
      const start = { ...camera.pose }, end = poses[i];
      const t = startTransition({ kind, pairs, from: unit(from), to: unit(i), overlay, duration, pose: camera.pose,
        glide: e => applyParallax(lerpPose(start, end, e)),
        onDone: () => { if (transition === t) transition = null; placeSlides(); applyParallax(camera.pose); if (kind === 'stay') turnChanged(); } });
      transition = t;
      time = t.duration;
    }
    const move = () => camera.moveTo(poses[i], { duration: time, instant: kind !== 'travel' });
    const now = performance.now();
    const plan = turnPlan({ kind, time: kind === 'cut' ? 0 : time, out: turnLook.out, hold: turnLook.hold, rushed,
      quiet: printed !== null || editParam || reducedMotion.matches || now - lastChange < MIN_GAP });
    lastChange = now;
    if (plan) startTurn(plan, kind, turnDirection(from, i, jump), from, i, move);
    else move();
    update(from, jump, kind, kind === 'cut' ? plan?.wait || 0 : time);
  }

  // Footer and progress bar take the text colours of a textured slide: of
  // the slide nearest to the camera, so they switch halfway through a travel.
  // With them the HUD carries that slide's essentials, for a skin's frame
  // drawn on it: data-ax-layout, data-ax-bare, data-ax-type, data-ax-demo-only,
  // data-ax-picture (layout full or a picture texture) and the ramp of a
  // textured slide (--ax-ramp-0..3, texture.js puts it on the slide).
  let hudKey = '';
  function markTexture(pose = camera?.pose) {
    let i = current;
    if (pose && poses.length > 1) i = nearestSlide(pose, poses, flow, total);
    const s = slides[i], k = s?.dataset.axTexture;
    hud.dataset.axTexture = k === 'accent' || k === 'neutral' ? k : '';
    if (!s) return;
    const layout = s.getAttribute('layout');
    const ramp = [0, 1, 2, 3].map(n => s.style.getPropertyValue('--ax-ramp-' + n));
    const key = [i, layout, isBare(s), slideType(s), s.hasAttribute('data-ax-demo-only'), k, ...ramp].join('|');
    if (key === hudKey) return;
    hudKey = key;
    if (layout === null) hud.removeAttribute('data-ax-layout'); else hud.setAttribute('data-ax-layout', layout);
    hud.toggleAttribute('data-ax-bare', isBare(s));
    const type = slideType(s);
    if (type) hud.setAttribute('data-ax-type', type); else hud.removeAttribute('data-ax-type');
    hud.toggleAttribute('data-ax-demo-only', s.hasAttribute('data-ax-demo-only'));
    hud.toggleAttribute('data-ax-picture', layout === 'full' || k === 'picture');
    setRamp(hud, ramp.every(Boolean) ? ramp : null);
  }

  // from: the slide before (null at the start); jump: not a single step;
  // kind: the transition that runs (travel, stay, cut; null at the start);
  // arrive: ms until the new slide stands (the camera's travel, a crossfade).
  function update(from = null, jump = true, kind = null, arrive = 0) {
    if (footerTpl !== null) fillFooter(footer, current);
    if (dev) dev.textContent = `${talkNo(current)} / ${talkTotal}` + (ids[current] ? `  #${ids[current]}` : '') + (guest === slides[current] ? '  backup' : '');
    progress.firstChild.style.width = progressWidth(current);
    markProgress(hud, current);
    hud.classList.toggle('ax-bare', isBare(slides[current]));
    if (pager) {
      hud.toggleAttribute('data-ax-has-demo', !!slides[current].querySelector('demo'));
      pager[0].disabled = current <= 0;
      pager[1].disabled = current >= total - 1;
    }
    history.replaceState(null, '', hashOf(current) || location.pathname + location.search);
    if (!editParam && printParam === null && !printed) demos.prepare(current);
    sounds.prepare(current);
    if (!printed) { sounds.show(current); sounds.arrive(current, jump ? null : from); }
    if (!printed && !editParam) write(from, jump, arrive);
    if (!printed) ink?.show(current);
    document.dispatchEvent(new CustomEvent('alexplain:slide', { detail: { index: current, slide: slides[current], kind, duration: arrive } }));
    emit('slide', { index: current, slide: slides[current], from, step: from === null ? 0 : current - from, jump, kind });
  }

  // [write] on the new slide is written once it stands: at the start and
  // after a single step forward. A step back, a jump or "reduce motion" in
  // the system show it written at once, as on paper.
  function write(from, jump, arrive) {
    const i = current;
    writing.then(w => {
      if (!w || printed || i !== current) return;
      if ((from !== null && (jump || i < from)) || reducedMotion.matches) w.finish();
      else w.play(slides[i], { delay: arrive, speed: duration, before: from === i - 1 ? slides[from] : null });
    });
  }

  const demos = setupDemos(slides, { onNav: a => (a === 'next' ? go(current + 1) : go(current - 1)), onKey: moduleKey });
  relook();

  // --- Print and export ----------------------------------------------------
  // Printing (Ctrl+P, or ?print for export.py) stacks the slides one per page,
  // each as it looks when the camera stands on it: backdrops at their parallax
  // offset, footer and progress bar of its own, scatter points as SVG.
  // Transitions do not exist on paper.
  function enterPrint() {
    if (printed) return;
    endTurn();
    endTransition();
    printed = [];
    demos.print(true);
    ink?.stop();
    document.documentElement.classList.add('ax-print');
    help.classList.remove('ax-on');
    blank.classList.remove('ax-on');
    for (const s of slides) s.classList.remove('ax-far');
    diagrams.refresh();
    charts.unzoom();
    charts.refresh();
    scatters.setVector(true);
    const behind = bands.filter(b => b.f < 1).sort((a, b) => a.f - b.f);
    const before = bands.filter(b => b.f > 1).sort((a, b) => a.f - b.f);
    texture.pause();
    sounds.stop();
    writing.then(w => w?.finish());
    printTex = [];
    printTextures();
    slides.forEach((slide, i) => printScaffold(slide, i));
    guest?.classList.add('ax-print-hidden');   // a backup slide stays off paper
    // Effect modules put still versions of their effects onto the pages.
    emit('print', { printing: true, add: (i, node) => { slides[i].append(node); printed.push(node); } });
  }
  // The print scaffold of slide i (its place in the grid): backdrop copies at
  // its parallax offset, footer and progress bar from the deck's CURRENT
  // attributes (?edit changes footer, progress and bare live). An old
  // scaffold of the slide goes first. A slide past the laid-out poses (added
  // in ?edit) gets the pose the row layout would give it. In a column the
  // bands stand still: no offset.
  const SCAFFOLD = ['ax-print-back', 'ax-print-front', 'ax-print-hud'];
  const poseX = i => (flow === 'column' ? 0 : poses[i] ? poses[i].x : poses.length > 1 ? poses[0].x + i * (poses[1].x - poses[0].x) : 0);
  function printScaffold(slide, i) {
    markDemo(slide);
    for (const c of [...slide.children]) {
      if (!SCAFFOLD.some(k => c.classList.contains(k))) continue;
      c.remove();
      const k = printed ? printed.indexOf(c) : -1;
      if (k >= 0) printed.splice(k, 1);
    }
    const add = node => { slide.append(node); printed?.push(node); };
    const behind = bands.filter(b => b.f < 1).sort((a, b) => a.f - b.f);
    const before = bands.filter(b => b.f > 1).sort((a, b) => a.f - b.f);
    for (const [list, cls] of [[behind, 'ax-print-back'], [before, 'ax-print-front']]) {
      if (!list.length) continue;
      const box = el('div', cls);
      for (const b of list) {
        const c = b.el.cloneNode(true);
        for (const n of [c, ...c.querySelectorAll('[id]')]) n.removeAttribute('id');
        c.style.left = (parseFloat(b.el.style.left) - poseX(i) * b.f) + 'px';
        box.append(c);
      }
      add(box);
    }
    if (isBare(slide)) return;
    const h = el('div', 'ax-hud ax-print-hud');
    markProgress(h, i);
    const tpl = deck.getAttribute('footer');
    if (tpl !== null) {
      const f = el('div', 'ax-footer');
      for (const _ of tpl.split('|')) f.append(el('span'));
      fillFooter(f, i, tpl);
      h.append(f);
    }
    if (deck.hasAttribute('progress')) {
      const p = progress.cloneNode(true);
      p.firstChild.style.width = progressWidth(i);
      h.append(p);
    }
    add(h);
  }
  // ?edit: a slide element made from a source gets a fresh data-ax-index
  // past every existing one (printTextures and the texture count by it; a
  // new slide has no texture scene, texture.printUrl gives null for it).
  let nextIndex = slides.length;
  const adopt = slide => { slide.dataset.axIndex = String(nextIndex++); markDemo(slide); return slide; };
  // The texture of each slide, still: the relief as a picture, or with kind
  // css an .ax-texture-css of the page that the skin paints (with overlay
  // both: the picture as its background image), at the pattern
  // offset of the standing camera. Again after a theme or skin switch in
  // print mode (?edit has T): the skin picks the colour per slide type.
  let printTex = [];
  // printTex and the texture count by the index a slide had at the start
  // (data-ax-index): ?edit reorders slides in place after a move.
  function printTextures() {
    slides.forEach(slide => {
      const i = Number(slide.dataset.axIndex);
      const look = texture.printLook(i);
      let t = printTex[i];
      if (!look) { t?.remove(); printTex[i] = null; return; }
      if (!t) { t = printTex[i] = el('div'); slide.append(t); printed.push(t); }
      t.className = look.css ? 'ax-print-texture ax-texture-css' : 'ax-print-texture';
      if (look.css) {
        // The page is a window of its own: its slide starts at 0.
        t.dataset.axTexture = look.css;
        t.style.backgroundImage = '';
        t.style.setProperty('--ax-texture-x', look.x.toFixed(2) + 'px');
        // In a column the pattern sticks to the slides: the origin above the page.
        if (look.y === undefined) t.style.removeProperty('--ax-texture-y'); else t.style.setProperty('--ax-texture-y', look.y.toFixed(2) + 'px');
        t.style.setProperty('--ax-texture-period', look.period + 'px');
        t.style.setProperty('--ax-texture-slide-x', '0px');
        setRamp(t, look.ramp);
        // overlay: the relief as a picture under the skin's CSS.
        if (look.url) t.style.backgroundImage = `url("${look.url}")`;
      } else {
        delete t.dataset.axTexture;
        for (const n of ['--ax-texture-x', '--ax-texture-y', '--ax-texture-period', '--ax-texture-slide-x']) t.style.removeProperty(n);
        setRamp(t, null);
        t.style.backgroundImage = `url("${look.url}")`;
      }
    });
  }
  // ?edit after a move: footer and progress bar of each page for its new place.
  function renumber() {
    slides.forEach((slide, i) => {
      const h = slide.querySelector(':scope > .ax-print-hud');
      if (h) markProgress(h, i);
      const f = h?.querySelector('.ax-footer');
      if (f && deck.hasAttribute('footer')) fillFooter(f, i);
      const p = h?.querySelector('.ax-progress > div');
      if (p) p.style.width = progressWidth(i);
    });
  }
  function leavePrint() {
    if (!printed || printParam !== null || editParam) return;
    for (const n of printed) n.remove();
    printed = null;
    demos.print(false);
    guest?.classList.remove('ax-print-hidden');
    document.documentElement.classList.remove('ax-print');
    emit('print', { printing: false });
    scatters.setVector(false);
    texture.resume();
    fit();
    markVisible();
  }
  // Show one page only (export.py takes a picture of each), null for all.
  function printOnly(i) {
    slides.forEach((s, k) => s.classList.toggle('ax-print-hidden', i !== null && k !== i));
  }
  window.addEventListener('beforeprint', enterPrint);
  window.addEventListener('afterprint', leavePrint);

  // Everything the slides need: fonts, data, pictures, typeset formulas; in
  // print mode also the demos. Resolves after the next frame has been painted.
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const images = [...deck.querySelectorAll('img')].map(img => img.decode().catch(() => {}));
  const ready = Promise.all([sansLoaded, document.fonts.ready, scatters.ready, charts.ready, ...images, graded, texture.ready(), formulas, icons, writing, ...fxWaits])
    .then(() => { glowing = true; return ambient.apply(); })
    .then(() => (printParam !== null ? demos.loadAll() : null))
    .then(() => {
      if (printParam === null && !editParam) return;
      enterPrint();
      if (editParam) {
        // The overview module is loaded only here, so a talk never fetches it.
        // The stage shows once the grid is laid out and scrolled (edit.js
        // scrolls in its first frame, this frame callback runs after it).
        const root = document.documentElement;
        root.classList.add('ax-edit');
        return import('./edit.js').then(({ setupEdit }) => {
          window.alexplain.edit = setupEdit({ slides, ids, hidden, current, setSkin, cycleSkin, renumber, adopt,
            skinNow: () => skinName, skinList: () => skinsOf(deck),
            scaffold: i => printScaffold(slides[i], i), scaffoldAll: () => slides.forEach(printScaffold), printTextures,
            retexture: slide => texture.retexture(Number(slide.dataset.axIndex), slide),
            textureCss: () => texture.cssDrawn,
            restyle,
            add: (i, node) => { slides[i].append(node); printed.push(node); } });
        }).finally(() => requestAnimationFrame(() => root.classList.remove('ax-edit-loading')));
      }
      const n = Number(printParam);
      if (printParam && n >= 1 && n <= total) printOnly(n - 1);
    })
    .then(frame)
    // Text that does not fit, on paper only: there every slide is laid out
    // (export.py loads ?print and reports the warnings).
    .then(() => { if (printParam !== null && !editParam) checkLayout(slides); return true; });
  // The stylesheets of the other skins of the Shift+T cycle, once the
  // browser is idle, so a switch does not wait for the network.
  if (printParam === null) ready.then(() => (window.requestIdleCallback || (f => setTimeout(f, 200)))(() => {
    for (const v of skinsOf(deck)) if (v !== skinName) preloadSkin(v);
  }));
  // Then grade the pictures for the next skin of the Shift+T cycle ahead
  // (again after a skin switch): grading is most of what a skin switch costs
  // (on the tour about 0.6 to 0.8 s of main thread for a skin not graded
  // yet, 0.1 to 0.2 s with every picture ready). Nothing is painted.
  ready.then(() => warmAhead());
  async function warmAhead() {
    if (printParam !== null || editParam) return;
    if (!deck.querySelector('img[grade]')) return;
    const next = nextSkin(skinsOf(deck), skinName);
    if (next === skinName) return;
    const text = await skinPalette(next, skinTheme(next));
    if (text) grading.warm(grading.plan(text));
  }
  // The --ax-grade of a skin in theme t without applying it: read in a
  // hidden blank frame that loads alexplain.css and the skin's sheet (both
  // from the cache by now). '' if it cannot be read.
  function skinPalette(value, t) {
    const sheet = [...document.querySelectorAll('link[rel~="stylesheet"][href]')]
      .find(l => /(^|\/)alexplain\.css([?#].*)?$/.test(l.getAttribute('href')));
    if (!sheet) return Promise.resolve('');
    const url = skinUrl(value, new URL('./', import.meta.url).href, document.baseURI);
    const attr = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return new Promise(resolve => {
      const f = document.createElement('iframe');
      f.setAttribute('aria-hidden', 'true');
      f.tabIndex = -1;
      f.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;border:0;visibility:hidden';
      f.className = 'ax-palette-probe';   // kept off paper (alexplain.css): printed, it added a blank page
      f.addEventListener('load', () => {
        let text = '';
        try { text = getComputedStyle(f.contentDocument.documentElement).getPropertyValue('--ax-grade').trim(); } catch {}
        f.remove();
        resolve(text);
      }, { once: true });
      f.srcdoc = `<!doctype html><html data-ax-theme="${attr(t)}"><head><link rel="stylesheet" href="${attr(sheet.href)}">`
        + (url ? `<link rel="stylesheet" href="${attr(url)}">` : '') + '</head></html>';
      document.body.append(f);
    });
  }

  // --- Keyboard -------------------------------------------------------------
  let digits = '';
  function setDigits(d) {
    digits = d;
    gotoBox.textContent = '→ ' + d;
    gotoBox.classList.toggle('ax-on', d !== '');
  }

  window.addEventListener('keydown', e => {
    if (editParam) return;   // edit.js has keys of its own
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target;
    const k = e.key;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
      // A field on a slide (the filter of a table) keeps its keys, except the
      // ones a talk depends on: Esc hands the keyboard back to the deck,
      // PageUp/PageDown (the clicker) always turn the page.
      if (!layer.contains(t)) return;
      if (k === 'Escape') t.blur();
      else if (k === 'PageDown' || k === 'PageUp') go(current + (k === 'PageDown' ? 1 : -1));
      else return;
      e.preventDefault();
      return;
    }

    if (/^[0-9]$/.test(k)) { setDigits(digits + k); e.preventDefault(); return; }
    if (digits && k === 'Enter') { go(guest ? live[clamp(Number(digits) - 1, talkTotal)] : Number(digits) - 1); setDigits(''); e.preventDefault(); return; }
    if (digits && (k === 'Escape' || k === 'Backspace')) { setDigits(k === 'Backspace' ? digits.slice(0, -1) : ''); e.preventDefault(); return; }

    let handled = true;
    switch (k) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case 'Enter':
        go(current + 1); break;
      case ' ':
        go(current + (e.shiftKey ? -1 : 1)); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp':
        go(current - 1); break;
      case 'Home': go(guest ? live[0] ?? 0 : 0); break;
      case 'End': go(guest ? live.at(-1) ?? 0 : total - 1); break;
      case 't': case 'T':
        // Shift decides, not the case: caps lock gives "T" without Shift.
        if (e.shiftKey && !standalone()) cycleSkin(); else handled = false;
        break;
      case 'e': case 'E': if (!printed && !standalone()) openEdit(); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 'b': case 'B': case '.': toggleBlank(); break;
      case 'h': case 'H': case '?': toggleHelp(); break;
      case 'p': case 'P': if (!printed) sounds.toggleHere(current); break;
      case 'm': case 'M': if (!printed) sounds.toggleMute(); break;
      case 'd': case 'D': if (!printed) ink?.press('draw'); break;
      case 's': case 'S': if (!printed) ink?.press('show'); break;
      case 'c': case 'C': if (!printed) ink?.clear(); break;
      case 'z': case 'Z': if (!printed) ink?.undo(); break;
      case 'Escape': help.classList.remove('ax-on'); blank.classList.remove('ax-on'); ink?.off(); handled = false; break;
      case 'F5':
        // Clickers send F5 to "start the show". In fullscreen that would
        // reload the page mid-talk; outside fullscreen F5 reloads as usual.
        if (document.fullscreenElement) break;
        handled = false; break;
      default: handled = moduleKey(k);
    }
    if (handled) e.preventDefault();
  });

  // Editing the address to #some-id makes the browser scroll that element
  // into view: <deck> clips with overflow hidden but is still scrollable, so
  // the camera's picture slid out of the screen. Only the camera moves here;
  // any scroll offset of the frame is undone at once (the scroll box of a
  // <datatable> scrolls on its own and is not part of the frame).
  const frameScroll = t => t === document || t === deck || t === stage || t === world
    || (t instanceof Element && t.parentNode && (t.matches('.ax-layer') || t.localName === 'slide'));
  document.addEventListener('scroll', e => {
    if (printed || !frameScroll(e.target)) return;
    const n = e.target === document ? document.scrollingElement : e.target;
    if (n && (n.scrollLeft || n.scrollTop)) { n.scrollLeft = 0; n.scrollTop = 0; }
  }, true);

  window.addEventListener('hashchange', () => {
    const i = fromHash(location.hash);
    if (i !== null && i !== current) go(i, { instant: true });
  });

  // --- Start --------------------------------------------------------------
  deck.classList.add('ax-ready');
  fit();
  new ResizeObserver(fit).observe(deck);
  // In ?edit the hash still counts in the talk (live slides): map it to the
  // grid index; an id of a backup slide is found among all ids.
  // With a guest the talk starts on it, unless the hash names a live slide.
  let start = editParam ? parseHash(location.hash, talkIds) : fromHash(location.hash);
  if (guest && (start === null || !location.hash.replace(/^#/, ''))) start = slides.indexOf(guest);
  if (editParam) {
    const grid = slides.map((_, i) => i).filter(i => !hidden[i]);
    start = start !== null && grid.length ? grid[start] : parseHash(location.hash, ids);
  }
  current = start ?? 0;
  range = widenRange(null, current, total, true);
  markVisible();
  camera.moveTo(poses[current], { instant: true });
  update();
  console.info(`alexplain ${VERSION}: ${total} slides`);

  window.alexplain = {
    version: VERSION,
    get index() { return current; },
    get total() { return total; },
    get theme() { return theme; },
    get skin() { return skinName; },
    get moving() { return camera.moving || transition !== null || themeMove !== null || turn !== null; },
    go: i => go(i),
    next: () => go(current + 1),
    prev: () => go(current - 1),
    setSkin,
    // The next skin of the Shift+T cycle (and the cycle itself).
    nextSkin: () => cycleSkin(),
    get skins() { return skinsOf(deck); },
    // Scene parameters of the texture, for tuning: tuneTexture({ cell: 540 }),
    // tuneTexture({ kind: 'rings' }); tuneTexture(null) drops the tuning.
    tuneTexture: p => texture.tune(p),
    // Sounds and players: [{ src, slide, paused, volume, muted }].
    get sounds() { return sounds.state(); },
    // Ink of D and S: { mode, slides: [[kept, fading], ...] }.
    get ink() { return ink ? { mode: ink.mode, slides: ink.state() } : null; },
    ready,
    printOnly,
  };
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
}

// <deck sans="Name">: a locally installed font instead of Inter.
// <deck sans-src="...">: font files from the deck folder, so the deck looks
// the same on machines without that font. Inter stays the fallback for both.
// Resolves when the files are in (or have failed, with a warning).
function setupSans(deck) {
  const name = deck.getAttribute('sans')?.replace(/"/g, '').trim();
  const { faces, problems } = parseFontSources(deck.getAttribute('sans-src'));
  for (const msg of problems) warn(msg);
  const families = [faces.length ? "'AX Deck Sans'" : '', name ? `"${name}"` : ''].filter(Boolean);
  if (!families.length) return Promise.resolve();
  document.documentElement.style.setProperty('--ax-sans', `${families.join(', ')}, 'Inter', system-ui, sans-serif`);
  return Promise.all(faces.map(({ src, weight, style }) => {
    const url = `url("${new URL(src, document.baseURI)}")`;
    const face = new FontFace('AX Deck Sans', url, { weight, style, display: 'block' });
    document.fonts.add(face);
    deckFonts.push({ family: 'AX Deck Sans', src: url, weight: weight || '', style: style || '', unicodeRange: '' });
    return face.load().catch(() => {
      document.fonts.delete(face);
      warn(`sans-src: font file ${src} cannot be loaded (check path or format: woff2, woff, ttf, otf)`);
    });
  }));
}

function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function showError(msg) {
  console.error(msg);
  const box = el('div', 'ax-error');
  box.textContent = msg;
  document.body.append(box);
}
