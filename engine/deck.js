// Builds the deck from <deck><slide>...</slide></deck>, runs the camera and
// the keyboard. Exposes window.alexplain for tests and for demos.

import { SLIDE_W, SLIDE_H, clamp, parseHash, formatHash, fillTemplate, parseAt,
         layoutSlides, widenRange } from './core/nav.js';
import { Camera } from './core/tween.js';
import { setupDemos, releaseFocus } from './demo.js';

export const VERSION = '0.1.0';

const HELP = [
  ['→ ↓ Bild↓ Leertaste', 'nächste Folie'],
  ['← ↑ Bild↑', 'vorige Folie'],
  ['Pos1 / Ende', 'erste / letzte Folie'],
  ['Zahl + Enter', 'zu Folie springen'],
  ['T', 'Theme wechseln'],
  ['F', 'Vollbild'],
  ['B oder .', 'Bild aus (leere Fläche)'],
  ['Esc', 'Tastatur aus der Demo zurückholen'],
  ['H oder ?', 'diese Hilfe'],
];

export function boot() {
  const deck = document.querySelector('deck');
  if (!deck) return showError('alexplain: kein <deck>-Element gefunden.');

  const slides = [...deck.querySelectorAll(':scope > slide')];
  if (!slides.length) return showError('alexplain: <deck> enthält keine <slide>.');
  const ids = slides.map(s => s.id || '');
  const total = slides.length;
  const duration = Number(deck.getAttribute('speed') || 700);
  const userGap = Number(deck.getAttribute('gap') || 0);
  let poses = layoutSlides(total, userGap);

  // --- DOM skeleton -----------------------------------------------------
  const stage = el('div', 'ax-stage');
  const world = el('div', 'ax-world');
  const layer = el('div', 'ax-layer');
  const hud = el('div', 'ax-hud');
  world.append(layer);
  stage.append(world, hud);
  deck.append(stage);

  function placeSlides() {
    slides.forEach((slide, i) => {
      slide.style.left = poses[i].x + 'px';
      slide.style.top = poses[i].y + 'px';
    });
  }
  slides.forEach((slide, i) => { slide.dataset.axIndex = String(i); layer.append(slide); });
  placeSlides();

  for (const node of layer.querySelectorAll('[at]')) {
    const at = parseAt(node.getAttribute('at'));
    if (!at) { console.warn('alexplain: ungültiges at=', node.getAttribute('at'), node); continue; }
    Object.assign(node.style, { left: at.x + 'px', top: at.y + 'px' });
    if (at.w !== undefined) Object.assign(node.style, { width: at.w + 'px', height: at.h + 'px' });
  }

  // --- HUD --------------------------------------------------------------
  const footerTpl = deck.getAttribute('footer');
  const footer = el('div', 'ax-footer');
  if (footerTpl !== null) {
    // "left | right" splits the footer into two ends.
    for (const part of footerTpl.split('|')) footer.append(el('span'));
    hud.append(footer);
  }
  const progress = el('div', 'ax-progress');
  progress.append(el('div'));
  if (deck.hasAttribute('progress')) hud.append(progress);
  const gotoBox = el('div', 'ax-goto');
  const blank = el('div', 'ax-blank');
  const help = el('div', 'ax-help');
  help.innerHTML = '<table>' + HELP.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('') + '</table>';
  hud.append(gotoBox, blank, help);

  // --- Scaling ----------------------------------------------------------
  // The slide keeps its 16:9 and is scaled to fit. On screens with another
  // aspect ratio the leftover strips are "bleed": full-bleed pictures (and
  // later background layers) extend into them, via --ax-bleed-x/-y. The gap
  // between slides grows with the bleed, so a neighbour never peeks in.
  let bleedX = 0;
  function fit() {
    const W = deck.clientWidth, H = deck.clientHeight;
    if (!W || !H) return;
    const s = Math.min(W / SLIDE_W, H / SLIDE_H);
    stage.style.transform = `translate(${(W - SLIDE_W * s) / 2}px, ${(H - SLIDE_H * s) / 2}px) scale(${s})`;
    const bx = Math.ceil(Math.max(0, (W / s - SLIDE_W) / 2));
    const by = Math.ceil(Math.max(0, (H / s - SLIDE_H) / 2));
    stage.style.setProperty('--ax-bleed-x', bx + 'px');
    stage.style.setProperty('--ax-bleed-y', by + 'px');
    if (bx !== bleedX) {
      bleedX = bx;
      poses = layoutSlides(total, userGap + 2 * bx);
      placeSlides();
      if (camera) camera.moveTo(poses[current], { instant: !camera.moving, duration });
    }
  }

  // --- Theme ------------------------------------------------------------
  // themes="grey light" is the cycle for the T key; theme="..." the start.
  const themes = (deck.getAttribute('themes') || 'grey light').split(/\s+/).filter(Boolean);
  const startTheme = deck.getAttribute('theme');
  if (startTheme && !themes.includes(startTheme)) themes.unshift(startTheme);
  const themeKey = 'alexplain-theme:' + location.pathname;
  const savedTheme = sessionStorage.getItem(themeKey);
  let theme = themes.includes(savedTheme) ? savedTheme : (startTheme || themes[0]);
  function setTheme(t) {
    theme = t;
    document.documentElement.dataset.axTheme = t;
    sessionStorage.setItem(themeKey, t);
    demos?.broadcast({ type: 'theme', theme: t });
  }

  // --- Camera and navigation ---------------------------------------------
  let current = 0;
  let range = null;
  let camera = null;
  camera = new Camera({
    apply: pose => {
      layer.style.transform = `scale(${pose.s}) translate(${-pose.x}px, ${-pose.y}px)`;
    },
    onSettle: () => { range = widenRange(null, current, total, true); markVisible(); },
  });

  function markVisible() {
    slides.forEach((s, i) => s.classList.toggle('ax-far', i < range[0] || i > range[1]));
  }

  function go(i, { instant = false } = {}) {
    i = clamp(i, total);
    if (i === current && !instant) return;
    const jump = instant || Math.abs(i - current) > 1;
    current = i;
    releaseFocus();
    range = widenRange(range, i, total, jump);
    markVisible();
    camera.moveTo(poses[i], { duration, instant: jump });
    update();
  }

  function update() {
    const n = current + 1;
    if (footerTpl !== null) {
      footerTpl.split('|').forEach((part, k) => { footer.children[k].textContent = fillTemplate(part.trim(), n, total); });
    }
    progress.firstChild.style.width = (total > 1 ? (current / (total - 1)) * 100 : 100) + '%';
    hud.classList.toggle('ax-bare', slides[current].hasAttribute('bare'));
    history.replaceState(null, '', formatHash(current, ids));
    demos.prepare(current);
    document.dispatchEvent(new CustomEvent('alexplain:slide', { detail: { index: current, slide: slides[current] } }));
  }

  const demos = setupDemos(slides, { onNav: a => (a === 'next' ? go(current + 1) : go(current - 1)) });
  setTheme(theme);

  // --- Keyboard -------------------------------------------------------------
  let digits = '';
  function setDigits(d) {
    digits = d;
    gotoBox.textContent = '→ ' + d;
    gotoBox.classList.toggle('ax-on', d !== '');
  }

  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    const k = e.key;

    if (/^[0-9]$/.test(k)) { setDigits(digits + k); e.preventDefault(); return; }
    if (digits && k === 'Enter') { go(Number(digits) - 1); setDigits(''); e.preventDefault(); return; }
    if (digits && (k === 'Escape' || k === 'Backspace')) { setDigits(k === 'Backspace' ? digits.slice(0, -1) : ''); e.preventDefault(); return; }

    let handled = true;
    switch (k) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case 'Enter':
        go(current + 1); break;
      case ' ':
        go(current + (e.shiftKey ? -1 : 1)); break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp':
        go(current - 1); break;
      case 'Home': go(0); break;
      case 'End': go(total - 1); break;
      case 't': case 'T':
        setTheme(themes[(themes.indexOf(theme) + 1) % themes.length]); break;
      case 'f': case 'F': toggleFullscreen(); break;
      case 'b': case 'B': case '.': blank.classList.toggle('ax-on'); break;
      case 'h': case 'H': case '?': help.classList.toggle('ax-on'); break;
      case 'Escape': help.classList.remove('ax-on'); blank.classList.remove('ax-on'); handled = false; break;
      case 'F5':
        // Clickers send F5 to "start the show". In fullscreen that would
        // reload the page mid-talk; outside fullscreen F5 reloads as usual.
        if (document.fullscreenElement) break;
        handled = false; break;
      default: handled = false;
    }
    if (handled) e.preventDefault();
  });

  window.addEventListener('hashchange', () => {
    const i = parseHash(location.hash, ids);
    if (i !== null && i !== current) go(i, { instant: true });
  });

  // Hide the pointer after a moment of stillness.
  let idleTimer = 0;
  window.addEventListener('mousemove', () => {
    document.body.classList.remove('ax-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => document.body.classList.add('ax-idle'), 2500);
  });

  // --- Start --------------------------------------------------------------
  deck.classList.add('ax-ready');
  fit();
  new ResizeObserver(fit).observe(deck);
  const start = parseHash(location.hash, ids);
  current = start ?? 0;
  range = widenRange(null, current, total, true);
  markVisible();
  camera.moveTo(poses[current], { instant: true });
  update();
  console.info(`alexplain ${VERSION}: ${total} Folien`);

  window.alexplain = {
    version: VERSION,
    get index() { return current; },
    get total() { return total; },
    get theme() { return theme; },
    get moving() { return camera.moving; },
    go: i => go(i),
    next: () => go(current + 1),
    prev: () => go(current - 1),
    setTheme,
  };
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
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
