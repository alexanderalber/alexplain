// ?edit: the slide overview. All slides as a grid (print mode with
// html.ax-edit, CSS in alexplain.css), reorder by drag and drop. The new
// order is saved by the server in template/serve.py (engine/deckedit.py,
// endpoint /_alexplain/edit); without it the overview is read-only.
//
// Consecutive slides joined by camera morph pairs form a chain
// (core/outline.js). Dragging a slide moves that slide alone, the chain
// handle (a link emoji) on the first slide of a chain moves the whole chain.
//
// window.alexplain.edit, for tests and later editor work:
//   order      ids of the slides in DOM order ("" for slides without id)
//   links      links[i] = { pairs, camera } between slides i and i + 1
//   chains     [{ from, to }], inclusive 0-based indices
//   writable   true once the server has said it can write the file
//   ready      promise, resolves when the server has answered
//   select(i)  mark slide i (0-based) as current, scroll it into view
//   plan(unit, k)  planMove for unit = { from, to } and gap k (0..n)
//   post(ops)  POST the ops to the server, returns the fetch promise

import { findPairs } from './morph.js';
import { cameraPairs } from './core/morph.js';
import { chains as chainsOf, unitAt, planMove } from './core/outline.js';
import { parseHash, formatHash } from './core/nav.js';

const ENDPOINT = '/_alexplain/edit';
const ZOOM_KEY = 'alexplain.edit.zoom';
const MIN_CELL = 120, MAX_CELL = 960;
const PANEL_W = 260, PAD = 24, GAP = 20;   // keep in step with the CSS
const THRESHOLD = 6;                       // px before a press counts as a drag
const LINK = '\u{1F517}';                  // the chain handle, a link emoji

// ctx: { slides, ids, current, themes, setTheme, add(i, node) }. add appends
// a node to slide i the way print mode does, so it goes away with the print
// nodes. themes and setTheme are the deck's T cycle.
export function setupEdit({ slides, ids, current = 0, themes = [], setTheme = null, add }) {
  const n = slides.length;
  const root = document.documentElement;
  const links = [];
  for (let i = 0; i + 1 < n; i++) {
    const pairs = findPairs(slides[i], slides[i + 1]);
    links.push({ pairs: pairs.length, camera: cameraPairs(pairs).length });
  }
  const chains = chainsOf(links);
  let writable = false;
  let busy = false;      // a request is running: no new drags
  let selected = current;

  // --- Badges, chain frames, links -----------------------------------------
  slides.forEach((slide, i) => {
    const badge = el('div', 'ax-edit-badge');
    badge.append(el('b', '', String(i + 1)));
    if (ids[i]) badge.append(el('span', 'ax-edit-id', '#' + ids[i]));
    const tr = slide.getAttribute('transition');
    if (tr) badge.append(el('span', 'ax-edit-tr', tr));
    const c = chains.findIndex(c => c.from <= i && i <= c.to);
    if (c >= 0) {
      const ch = chains[c];
      slide.classList.add('ax-edit-chained', c % 2 ? 'ax-edit-chain-b' : 'ax-edit-chain-a');
      if (i === ch.from) slide.classList.add('ax-edit-chain-start');
      if (i === ch.to) slide.classList.add('ax-edit-chain-end');
      badge.append(el('span', 'ax-edit-pos', `chain ${i - ch.from + 1}/${ch.to - ch.from + 1}`));
      if (i === ch.from) {
        const handle = el('div', 'ax-edit-handle', LINK);
        handle.dataset.axChain = String(c);
        handle.title = `Drag the whole chain (slides ${ch.from + 1}-${ch.to + 1})`;
        add(i, handle);
      }
    } else if (i > 0 && links[i - 1].pairs > 0) {
      // Title-only morph from the previous slide: no chain, a faint mark.
      const mark = el('div', 'ax-edit-link');
      mark.title = `title morph from slide ${i}`;
      add(i, mark);
    }
    add(i, badge);
  });

  // --- Side panel --------------------------------------------------------
  const panel = el('aside', 'ax-edit-panel');
  const state = el('p', 'ax-edit-state', 'Asking the server ...');
  const zoomBox = el('label', 'ax-edit-zoom', 'Zoom ');
  const slider = document.createElement('input');
  Object.assign(slider, { type: 'range', min: MIN_CELL, max: MAX_CELL, step: 10 });
  zoomBox.append(slider);
  const msg = el('div', 'ax-edit-msg');
  const keys = el('dl', 'ax-edit-keys');
  for (const [k, v] of [['+ / -', 'zoom in / out'], ['0', 'default zoom'], ['T', 'switch theme'], ['Esc', 'leave the overview'],
    ['click', 'open that slide'], ['drag', 'move the slide'], [LINK + ' handle', 'move the whole chain']]) {
    keys.append(el('dt', '', k), el('dd', '', v));
  }
  panel.append(el('h2', 'ax-edit-title', 'Slide overview'),
    el('p', 'ax-edit-counts', `${n} slides, ${chains.length} ${chains.length === 1 ? 'chain' : 'chains'}`),
    state, zoomBox, keys, msg);
  const marker = el('div', 'ax-edit-marker');
  const warnText = el('div', 'ax-edit-warn');
  marker.append(warnText);
  const ghost = el('div', 'ax-edit-ghost');
  document.body.append(panel, marker, ghost);

  function say(text, kind = '') {
    msg.textContent = text;
    msg.dataset.kind = kind;
  }

  // --- Zoom ----------------------------------------------------------------
  // The cell width in screen px; --ax-edit-scale = cell / 1920 is the CSS zoom
  // of a slide (CSS cannot divide a length by a length).
  const defaultCell = () => {
    const avail = window.innerWidth - PANEL_W - 2 * PAD;
    return clampCell(Math.floor((avail - 4 * GAP) / 5));
  };
  const clampCell = w => Math.max(MIN_CELL, Math.min(MAX_CELL, Math.round(w)));
  let cell = Number(localStorage.getItem(ZOOM_KEY)) || defaultCell();
  function setCell(w, save = true) {
    cell = clampCell(w);
    root.style.setProperty('--ax-edit-cell', cell + 'px');
    root.style.setProperty('--ax-edit-scale', String(cell / 1920));
    slider.value = String(cell);
    if (save) localStorage.setItem(ZOOM_KEY, String(cell));
  }
  setCell(cell, false);
  slider.addEventListener('input', () => setCell(Number(slider.value)));

  // --- Leaving -------------------------------------------------------------
  // The other parameters stay as written (?dev, not ?dev=).
  function leave(i) {
    const q = location.search.replace(/^\?/, '').split('&').filter(p => p && p.split('=')[0] !== 'edit').join('&');
    location.href = location.pathname + (q ? '?' + q : '') + formatHash(i, ids);
  }
  function select(i) {
    if (!(i >= 0 && i < n)) return;
    slides[selected]?.classList.remove('ax-edit-selected');
    selected = i;
    slides[i].classList.add('ax-edit-selected');
    history.replaceState(null, '', location.pathname + location.search + formatHash(i, ids));
    slides[i].scrollIntoView({ block: 'nearest' });
  }
  slides[selected]?.classList.add('ax-edit-selected');
  requestAnimationFrame(() => slides[selected]?.scrollIntoView({ block: 'nearest' }));

  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target instanceof HTMLInputElement && e.key !== 'Escape') return;
    const k = e.key;
    if (k === 'Escape') { if (drag) cancelDrag(); else leave(parseHash(location.hash, ids) ?? selected); }
    else if (k === '+' || k === '=') setCell(cell * 1.2);
    else if (k === '-') setCell(cell / 1.2);
    else if (k === '0') { localStorage.removeItem(ZOOM_KEY); setCell(defaultCell(), false); }
    else if ((k === 't' || k === 'T') && setTheme && themes.length) {
      // No sweep: a view transition over the whole grid is slow and adds nothing.
      setTheme(themes[(themes.indexOf(root.dataset.axTheme) + 1) % themes.length]);
    }
    else return;
    e.preventDefault();
  });

  // --- Dragging ------------------------------------------------------------
  // drag: { unit, x0, y0, id, started, target } while the button is down.
  let drag = null;
  const plan = (unit, k) => planMove(n, chains, unit, k);

  // Gap under the pointer: the nearest slide, left half = before it, right
  // half = after it. Returns { k, x, top, bottom } (marker in client px).
  function gapAt(x, y) {
    let best = -1, bestD = Infinity, rect = null;
    slides.forEach((s, i) => {
      const r = s.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = dy * 4 + dx;   // rows count more, so a row end wins over the next row
      if (d < bestD) { bestD = d; best = i; rect = r; }
    });
    if (best < 0) return null;
    const after = x > (rect.left + rect.right) / 2;
    const k = best + (after ? 1 : 0);
    let mx = after ? rect.right + GAP / 2 : rect.left - GAP / 2;
    // Between two slides of one row the marker sits in the middle of the gap.
    const other = after ? slides[best + 1] : slides[best - 1];
    if (other) {
      const o = other.getBoundingClientRect();
      if (Math.abs(o.top - rect.top) < 2) mx = after ? (rect.right + o.left) / 2 : (o.right + rect.left) / 2;
    }
    return { k, x: mx, top: rect.top, bottom: rect.bottom };
  }

  function showTarget() {
    const g = drag.target;
    const p = g && plan(drag.unit, g.k);
    drag.plan = p;
    if (!p || p.noop) { marker.classList.remove('ax-on'); return; }
    Object.assign(marker.style, { left: g.x + 'px', top: g.top + 'px', height: (g.bottom - g.top) + 'px' });
    warnText.textContent = p.breaks.map(b => `breaks morph ${b.a + 1} ↔ ${b.b + 1}`).join('\n');
    marker.classList.toggle('ax-edit-breaks', p.breaks.length > 0);
    marker.classList.add('ax-on');
  }

  function unitClass(on) {
    for (let i = drag.unit.from; i <= drag.unit.to; i++) slides[i].classList.toggle('ax-edit-dragging', on);
  }

  function cancelDrag() {
    if (!drag) return;
    if (drag.started) unitClass(false);
    marker.classList.remove('ax-on');
    ghost.classList.remove('ax-on');
    root.classList.remove('ax-edit-moving');
    drag = null;
  }

  let scrollTick = null, lastXY = null;
  function autoScroll() {
    scrollTick = null;
    if (!drag?.started || !lastXY) return;
    const y = lastXY[1], edge = 60;
    const v = y < edge ? -(edge - y) : y > window.innerHeight - edge ? y - (window.innerHeight - edge) : 0;
    if (!v) return;
    window.scrollBy(0, v / 2);
    drag.target = gapAt(...lastXY);
    showTarget();
    scrollTick = requestAnimationFrame(autoScroll);
  }

  function onDown(e) {
    if (e.button !== 0 || drag) return;
    const slide = e.currentTarget;
    const i = slides.indexOf(slide);
    const handle = e.target.closest?.('.ax-edit-handle');
    const unit = handle ? unitAt(i, chains) : { from: i, to: i };
    drag = { unit, i, x0: e.clientX, y0: e.clientY, id: e.pointerId, started: false, target: null, plan: null };
    slide.setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < THRESHOLD) return;
      if (!writable || busy) {
        say(busy ? 'Saving, wait a moment.' : 'Read-only: reordering needs serve.py.', 'warn');
        drag.blocked = true;
        return;
      }
      drag.started = true;
      unitClass(true);
      const u = drag.unit;
      ghost.textContent = u.from === u.to ? `slide ${u.from + 1}` : `slides ${u.from + 1}-${u.to + 1}`;
      ghost.classList.add('ax-on');
      root.classList.add('ax-edit-moving');
    }
    Object.assign(ghost.style, { left: e.clientX + 'px', top: e.clientY + 'px' });
    lastXY = [e.clientX, e.clientY];
    drag.target = gapAt(e.clientX, e.clientY);
    showTarget();
    if (!scrollTick) scrollTick = requestAnimationFrame(autoScroll);
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    cancelDrag();
    if (!d.started) {
      if (!d.blocked && e.type === 'pointerup') leave(d.i);
      return;
    }
    if (e.type !== 'pointerup' || !d.plan || d.plan.noop) return;
    save([{ op: 'move', from: d.plan.from, to: d.plan.to }]);
  }
  for (const s of slides) {
    s.addEventListener('pointerdown', onDown);
    s.addEventListener('pointermove', onMove);
    s.addEventListener('pointerup', onUp);
    s.addEventListener('pointercancel', onUp);
    s.addEventListener('dragstart', e => e.preventDefault());
  }
  window.addEventListener('scroll', () => { if (drag?.started && lastXY) { drag.target = gapAt(...lastXY); showTarget(); } });

  // --- Server ----------------------------------------------------------------
  // ids are read from the DOM again, so a test can check what was sent.
  const order = () => slides.map(s => s.id || '');
  function post(ops) {
    return fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: location.pathname, slides: order(), ops }),
    });
  }
  async function save(ops) {
    busy = true;
    root.classList.add('ax-edit-busy');
    say('Saving ...');
    try {
      const res = await post(ops);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) { say(data.message || 'Saved.', 'ok'); location.reload(); return; }
      say(data.message || `Server error ${res.status}.`, 'error');
    } catch (e) {
      say(`Could not reach the server: ${e.message}`, 'error');
    }
    busy = false;
    root.classList.remove('ax-edit-busy');
  }

  const ready = fetch(ENDPOINT, { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : { writable: false }))
    .catch(() => ({ writable: false }))
    .then(data => {
      writable = data?.writable === true;
      state.textContent = writable ? 'Drag to reorder' : 'Read-only: reordering needs serve.py';
      state.dataset.kind = writable ? 'ok' : 'warn';
      root.classList.toggle('ax-edit-writable', writable);
      if (data?.message) say(data.message, writable ? '' : 'warn');
      return writable;
    });

  return {
    get order() { return order(); },
    links, chains,
    get writable() { return writable; },
    ready,
    select, plan, post,
  };
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
