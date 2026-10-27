// ?edit: the slide overview. All slides as a grid (print mode with
// html.ax-edit, CSS in alexplain.css), reorder by drag and drop. The new
// order is saved by the server in template/serve.py (engine/deckedit.py,
// endpoint /_alexplain/edit); without it the overview is read-only.
//
// Consecutive slides joined by camera morph pairs form a chain
// (core/outline.js). Dragging a slide moves that slide alone, the chain
// handle (a link emoji) on the first slide of a chain moves the whole chain.
//
// Backup slides (<slide hidden>) are shown dimmed, in DOM order. A rule
// ("Backup") sits after the last live slide, at gap L = ruleGap(hidden); it is
// a grid item of its own but gaps are still counted over slides only. The
// pointer's height decides (gapAt): above the rule the drop stays in the talk
// (k <= L), below it, down to the page end, it goes to the backup (k >= L; in
// an empty backup area k = n), on the rule its middle decides at k = L.
// The move (if any) is followed by a set-attr hidden for the moved slides at
// their new position, sent only when their state changes. Hidden slides
// never chain. The hash counts in the talk (live slides), as in the talk
// itself; a backup slide has no hash of its own.
//
// Selection: a click selects a slide (frame, hash), a double click or Enter
// opens it in the talk (a backup slide: the nearest live slide before it, the
// first if there is none), the arrow keys, Home and End move the selection.
//
// After the server has saved a drop, the same change is applied to the page
// (no reload): the slide elements are reordered in .ax-main, hidden is set or
// removed, the rule moves and every decoration (badges, chain frames,
// handles, link marks, panel counts) is built again from the DOM. The grid
// glides into its new order (FLIP, see flip()).
//
// window.alexplain.edit, for tests and later editor work (always the current
// state, also after a move):
//   order      ids of the slides in DOM order ("" for slides without id)
//   hidden     hidden[i] true for a backup slide
//   rule       gap index of the Backup rule (number of slides before it)
//   links      links[i] = { pairs, camera } between slides i and i + 1
//   chains     [{ from, to }], inclusive 0-based indices
//   selected   index of the selected slide
//   writable   true once the server has said it can write the file
//   ready      promise, resolves when the server has answered
//   select(i)  mark slide i (0-based) as current, scroll it into view
//   plan(unit, k)  planMove for unit = { from, to } and gap k (0..n)
//   drop(unit, k, belowRule)    planDrop for that drop (isBackupDrop decides
//                  the side; belowRule only matters at k === rule)
//   opsFor(unit, k, belowRule)  the ops such a drop sends
//   post(ops)  POST the ops to the server, returns the fetch promise

import { findPairs } from './morph.js';
import { cameraPairs } from './core/morph.js';
import { chains as chainsOf, unitAt, planMove, planDrop, ruleGap, isBackupDrop, applyMove } from './core/outline.js';
import { formatHash } from './core/nav.js';

const ENDPOINT = '/_alexplain/edit';
const ZOOM_KEY = 'alexplain.edit.zoom';
const MIN_CELL = 120, MAX_CELL = 960;
const PANEL_W = 260, PAD = 24, GAP = 20, ROW_GAP = 46;   // keep in step with the CSS
const RULE_SLACK = 6;                      // px around the rule that count as on it
const THRESHOLD = 6;                       // px before a press counts as a drag
const FLIP_MS = 300;                       // keep in step with .ax-edit-flip in the CSS
const LINK = '\u{1F517}';                  // the chain handle, a link emoji
const CHAIN_CLASSES = ['ax-edit-chained', 'ax-edit-chain-a', 'ax-edit-chain-b', 'ax-edit-chain-start', 'ax-edit-chain-end'];

// ctx: { slides, ids, hidden, current, themes, setTheme, add(i, node), renumber() }. add
// appends a node to slide i the way print mode does, so it goes away with the
// print nodes. themes and setTheme are the deck's T cycle. slides and ids
// include the backup slides, hidden[i] marks them. slides, ids and hidden are
// the deck's own arrays: a move reorders them in place, so deck.js sees the
// new order too; renumber() then refills the print footers and progress bars.
export function setupEdit({ slides, ids, hidden = [], current = 0, themes = [], setTheme = null, add, renumber = () => {} }) {
  const n = slides.length;
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let links = [], chains = [], L = 0, backups = 0, talkIds = [];
  let writable = false;
  let busy = false;      // a request or an animation is running: no new drags
  let selected = Math.max(0, Math.min(n - 1, current));

  // Everything derived from the DOM: hidden, ids, links, chains, the rule.
  // Again after every move.
  function analyse() {
    slides.forEach((s, i) => { hidden[i] = s.hasAttribute('hidden'); ids[i] = s.id || ''; });
    hidden.length = ids.length = n;
    L = ruleGap(hidden);
    backups = hidden.filter(Boolean).length;
    talkIds = ids.filter((_, i) => !hidden[i]);
    links = [];
    for (let i = 0; i + 1 < n; i++) {
      if (hidden[i] || hidden[i + 1]) { links.push({ pairs: 0, camera: 0 }); continue; }   // backups never chain
      const pairs = findPairs(slides[i], slides[i + 1]);
      links.push({ pairs: pairs.length, camera: cameraPairs(pairs).length });
    }
    chains = chainsOf(links);
  }

  // --- Badges, chain frames, links -----------------------------------------
  // decorate() removes what it built last time and builds it again.
  let deco = [];
  function decorate() {
    for (const node of deco) node.remove();
    deco = [];
    const put = (i, node) => { add(i, node); deco.push(node); };
    slides.forEach((slide, i) => {
      slide.classList.remove(...CHAIN_CLASSES);
      const badge = el('div', 'ax-edit-badge');
      badge.append(el('b', '', String(i + 1)));
      if (ids[i]) badge.append(el('span', 'ax-edit-id', '#' + ids[i]));
      if (hidden[i]) badge.append(el('span', 'ax-edit-backup', 'backup'));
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
          put(i, handle);
        }
      } else if (i > 0 && links[i - 1].pairs > 0) {
        // Title-only morph from the previous slide: no chain, a faint mark.
        const mark = el('div', 'ax-edit-link');
        mark.title = `title morph from slide ${i}`;
        put(i, mark);
      }
      put(i, badge);
    });
    // The rule after the last live slide.
    if (L < n) slides[L].before(rule); else slides[n - 1].after(rule);
    counts.textContent = `${n - backups} ${n - backups === 1 ? 'slide' : 'slides'}, `
      + (backups ? `${backups} backup, ` : '') + `${chains.length} ${chains.length === 1 ? 'chain' : 'chains'}`;
  }

  // --- Backup rule ---------------------------------------------------------
  const rule = el('div', 'ax-edit-rule');
  rule.append(el('b', '', 'Backup'), el('span', '', 'drop slides here to keep them out of the talk'));

  // --- Side panel --------------------------------------------------------
  const panel = el('aside', 'ax-edit-panel');
  const counts = el('p', 'ax-edit-counts');
  const state = el('p', 'ax-edit-state', 'Asking the server ...');
  const zoomBox = el('label', 'ax-edit-zoom', 'Zoom ');
  const slider = document.createElement('input');
  Object.assign(slider, { type: 'range', min: MIN_CELL, max: MAX_CELL, step: 10 });
  zoomBox.append(slider);
  const msg = el('div', 'ax-edit-msg');
  const keys = el('dl', 'ax-edit-keys');
  for (const [k, v] of [['+ / -', 'zoom in / out'], ['0', 'default zoom'], ['T', 'switch theme'], ['Esc', 'leave the overview'],
    ['click', 'select the slide'], ['double-click', 'open that slide'], ['Enter', 'open the selected slide'],
    ['arrows', 'move the selection'], ['drag', 'move the slide'], [LINK + ' handle', 'move the whole chain'],
    ['rule', 'drop below = backup']]) {
    keys.append(el('dt', '', k), el('dd', '', v));
  }
  panel.append(el('h2', 'ax-edit-title', 'Slide overview'), counts, state, zoomBox, keys, msg);
  const marker = el('div', 'ax-edit-marker');
  const notes = el('div', 'ax-edit-notes');
  const warnText = el('div', 'ax-edit-warn');
  const changeText = el('div', 'ax-edit-change');
  notes.append(warnText, changeText);
  marker.append(notes);
  const ghost = el('div', 'ax-edit-ghost');
  document.body.append(panel, marker, ghost);

  analyse();
  decorate();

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

  // --- Selection and leaving -----------------------------------------------
  // The hash counts in the talk: the talk index of grid slide i; for a backup
  // slide the nearest live slide before it (the first if there is none).
  function toTalk(i) {
    let c = 0;
    for (let s = 0; s < i; s++) if (!hidden[s]) c++;
    return hidden[i] ? Math.max(0, c - 1) : c;
  }
  // t is a talk index. The other parameters stay as written (?dev, not ?dev=).
  function leaveTalk(t) {
    const q = location.search.replace(/^\?/, '').split('&').filter(p => p && p.split('=')[0] !== 'edit').join('&');
    location.href = location.pathname + (q ? '?' + q : '') + formatHash(t, talkIds);
  }
  const leave = i => leaveTalk(toTalk(i));
  // Frame on slide i, the hash follows (not for a backup slide: it has no
  // place in the talk, the hash stays). scroll: bring it into view.
  function select(i, scroll = true) {
    if (!(i >= 0 && i < n)) return;
    for (const s of slides) s.classList.remove('ax-edit-selected');
    selected = i;
    slides[i].classList.add('ax-edit-selected');
    if (!hidden[i]) history.replaceState(null, '', location.pathname + location.search + formatHash(toTalk(i), talkIds));
    if (scroll) slides[i].scrollIntoView({ block: 'nearest' });
  }
  slides[selected]?.classList.add('ax-edit-selected');
  requestAnimationFrame(() => slides[selected]?.scrollIntoView({ block: 'nearest' }));

  // The slide in the row above (dir -1) or below (+1) of slide i whose middle
  // is nearest in x; i itself if there is no such row. Rows come from the
  // rects, so the rule (a row of its own) and a short last row are handled.
  function rowNeighbour(i, dir) {
    const r = slides[i].getBoundingClientRect(), cx = (r.left + r.right) / 2;
    const rs = slides.map(s => s.getBoundingClientRect());
    let rowTop = null;
    for (const b of rs) {
      if (dir > 0 ? b.top > r.top + 1 : b.top < r.top - 1) {
        if (rowTop === null || (dir > 0 ? b.top < rowTop : b.top > rowTop)) rowTop = b.top;
      }
    }
    if (rowTop === null) return i;
    let best = i, bestD = Infinity;
    rs.forEach((b, k) => {
      if (Math.abs(b.top - rowTop) > 1) return;
      const d = Math.abs((b.left + b.right) / 2 - cx);
      if (d < bestD) { bestD = d; best = k; }
    });
    return best;
  }

  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target instanceof HTMLInputElement && e.key !== 'Escape') return;
    const k = e.key;
    if (k === 'Escape') { if (drag) cancelDrag(); else leave(selected); }
    else if (drag) return;
    else if (k === 'Enter') leave(selected);
    else if (k === 'ArrowLeft') select(Math.max(0, selected - 1));
    else if (k === 'ArrowRight') select(Math.min(n - 1, selected + 1));
    else if (k === 'ArrowUp' || k === 'ArrowDown') select(rowNeighbour(selected, k === 'ArrowDown' ? 1 : -1));
    else if (k === 'Home') select(0);
    else if (k === 'End') select(n - 1);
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
  const drop = (unit, k, belowRule) => planDrop(n, chains, hidden, unit, k, isBackupDrop(k, L, belowRule));
  const opsFor = (unit, k, belowRule) => drop(unit, k, belowRule).ops;

  // Gap under the pointer, as { k, below, x, top, bottom } (marker in client
  // px; below: the drop lands in the backup). The rule splits the page:
  //   - above the rule: the nearest slide left of the rule (index < L), left
  //     half = before it, right half = after it, so k <= L, never a backup;
  //   - on the rule (its box plus RULE_SLACK): k = L, the side of its middle
  //     decides between the end of the talk and the start of the backup;
  //   - below the rule, down to the page end: the nearest backup slide in the
  //     same way (k >= L), or k = n if there is none yet (the marker then
  //     stands in the empty area under the rule).
  function gapAt(x, y) {
    const rr = rule.getBoundingClientRect();
    if (y >= rr.top - RULE_SLACK && y <= rr.bottom + RULE_SLACK) return ruleTarget(y > (rr.top + rr.bottom) / 2, rr);
    const below = y > rr.bottom;
    const lo = below ? L : 0, hi = below ? n : L;
    let best = -1, bestD = Infinity, rect = null;
    for (let i = lo; i < hi; i++) {
      const r = slides[i].getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const d = dy * 4 + dx;   // rows count more, so a row end wins over the next row
      if (d < bestD) { bestD = d; best = i; rect = r; }
    }
    if (best < 0) return ruleTarget(below, rr);
    const after = x > (rect.left + rect.right) / 2;
    const k = best + (after ? 1 : 0);
    let mx = after ? rect.right + GAP / 2 : rect.left - GAP / 2;
    // Between two slides of one row the marker sits in the middle of the gap.
    const other = after ? slides[best + 1] : slides[best - 1];
    if (other) {
      const o = other.getBoundingClientRect();
      if (Math.abs(o.top - rect.top) < 2) mx = after ? (rect.right + o.left) / 2 : (o.right + rect.left) / 2;
    }
    return { k, below, x: mx, top: rect.top, bottom: rect.bottom };
  }
  // k = L on the given side of the rule: the marker next to the slide on that
  // side, or, with none there, in the empty area under (or over) the rule.
  function ruleTarget(below, rr) {
    const side = below ? (L < n ? slides[L] : null) : (L > 0 ? slides[L - 1] : null);
    if (side) {
      const r = side.getBoundingClientRect();
      return { k: L, below, x: below ? r.left - GAP / 2 : r.right + GAP / 2, top: r.top, bottom: r.bottom };
    }
    const h = cell * 9 / 16, top = below ? rr.bottom + ROW_GAP / 2 : rr.top - ROW_GAP / 2 - h;
    return { k: L, below, x: rr.left + GAP / 2, top, bottom: top + h };
  }

  function showTarget() {
    const g = drag.target;
    const p = g && planDrop(n, chains, hidden, drag.unit, g.k, g.below);
    drag.plan = p;
    rule.classList.toggle('ax-on', !!p && !p.noop && g.below);   // the pointer is below the rule
    if (!p || p.noop) { marker.classList.remove('ax-on'); return; }
    Object.assign(marker.style, { left: g.x + 'px', top: g.top + 'px', height: (g.bottom - g.top) + 'px' });
    warnText.textContent = p.breaks.map(b => `breaks morph ${b.a + 1} ↔ ${b.b + 1}`).join('\n');
    changeText.textContent = p.hide === true ? 'to backup' : p.hide === false ? 'back into the talk' : '';
    marker.classList.toggle('ax-edit-breaks', p.breaks.length > 0);
    marker.classList.toggle('ax-edit-left', g.x < 160);   // near the left edge the notes would be cut off
    marker.classList.add('ax-on');
  }

  function unitClass(on) {
    for (let i = drag.unit.from; i <= drag.unit.to; i++) slides[i].classList.toggle('ax-edit-dragging', on);
  }

  function cancelDrag() {
    if (!drag) return;
    if (drag.started) unitClass(false);
    marker.classList.remove('ax-on');   // marker and ghost fade out (CSS)
    rule.classList.remove('ax-on');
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

  // A press without movement is a click: it selects. The browser counts the
  // clicks itself and fires dblclick on the second one, which opens the slide.
  function onDown(e) {
    if (e.button !== 0 || drag) return;
    const slide = e.currentTarget;
    const i = slides.indexOf(slide);
    const handle = e.target.closest?.('.ax-edit-handle');
    const unit = handle ? unitAt(i, chains) : { from: i, to: i };
    drag = { unit, slide, x0: e.clientX, y0: e.clientY, id: e.pointerId, started: false, target: null, plan: null };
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
      if (!d.blocked && e.type === 'pointerup') select(slides.indexOf(d.slide), false);
      return;
    }
    if (e.type !== 'pointerup' || !d.plan || d.plan.noop) return;
    save(d.plan);
  }
  for (const s of slides) {
    s.addEventListener('pointerdown', onDown);
    s.addEventListener('pointermove', onMove);
    s.addEventListener('pointerup', onUp);
    s.addEventListener('pointercancel', onUp);
    s.addEventListener('dblclick', e => leave(slides.indexOf(e.currentTarget)));
    s.addEventListener('dragstart', e => e.preventDefault());
  }
  window.addEventListener('scroll', () => { if (drag?.started && lastXY) { drag.target = gapAt(...lastXY); showTarget(); } });

  // --- Applying a saved drop to the page --------------------------------------
  // The same change the server made to the file: the unit moves to gap k,
  // hidden is set or removed on it, then everything is derived anew. slides,
  // ids and hidden are reordered in place (deck.js holds the same arrays).
  function apply(p) {
    const [i, j] = p.from;
    const unit = slides.slice(i, j + 1);
    const sel = slides[selected];
    const next = p.move ? applyMove(slides, i, j, p.to) : slides.slice();
    const before = reduced.matches ? null : rects();
    if (p.hide !== null) for (const s of unit) s.toggleAttribute('hidden', p.hide);
    // Reorder in .ax-main: the rule goes out first, the slides go back in a
    // row behind a placeholder where the first slide stood.
    rule.remove();
    const anchor = document.createComment('');
    slides[0].before(anchor);
    anchor.after(...next);
    anchor.remove();
    slides.splice(0, n, ...next);
    renumber();
    analyse();
    decorate();
    select(slides.indexOf(sel), false);
    if (before) flip(before, unit);
  }

  // FLIP: First (rects before the change), Last (rects after it), Invert
  // (each moved element is put back with a transform, no transition), Play
  // (the transform is removed under a transition). A slide is shrunk with CSS
  // zoom, and a translate on a zoomed element counts in its own unzoomed px
  // (1920 per slide width) while getBoundingClientRect gives screen px, so the
  // offsets of a slide are divided by its scale; the rule is not zoomed.
  const rects = () => new Map([...slides, rule].map(e => [e, e.getBoundingClientRect()]));
  let flipTimer = null, flipping = [];
  function endFlip() {
    clearTimeout(flipTimer);
    flipTimer = null;
    for (const e of flipping) { e.classList.remove('ax-edit-flip', 'ax-edit-lifted'); e.style.transform = ''; e.style.transition = ''; }
    flipping = [];
  }
  function flip(before, lifted = []) {
    endFlip();
    const scale = cell / 1920;
    for (const [e, a] of before) {
      const b = e.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const z = e === rule ? 1 : scale;
      e.style.transition = 'none';
      e.style.transform = `translate(${dx / z}px, ${dy / z}px)`;
      flipping.push(e);
    }
    if (!flipping.length) return;
    void root.offsetWidth;   // the inverted positions are laid out first
    for (const e of flipping) {
      e.classList.add('ax-edit-flip');
      if (lifted.includes(e)) e.classList.add('ax-edit-lifted');   // the moved slides glide on top
      e.style.transition = '';
      e.style.transform = '';
    }
    flipTimer = setTimeout(endFlip, FLIP_MS + 80);
  }

  // --- Server ----------------------------------------------------------------
  // ids are read from the DOM again, so a test can check what was sent.
  const order = () => slides.map(s => s.id || '');
  function post(ops) {
    return fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: location.pathname, slides: order(), ops }),
    });
  }
  async function save(p) {
    busy = true;
    root.classList.add('ax-edit-busy');
    say('Saving ...');
    let wait = 0;
    try {
      const res = await post(p.ops);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        say(data.message || 'Saved.', 'ok');
        try { apply(p); } catch (e) { console.error(e); location.reload(); return; }
        wait = flipping.length ? FLIP_MS + 80 : 0;   // no new drag while the grid is still moving
      } else say(data.message || `Server error ${res.status}.`, 'error');
    } catch (e) {
      say(`Could not reach the server: ${e.message}`, 'error');
    }
    setTimeout(() => { busy = false; root.classList.remove('ax-edit-busy'); }, wait);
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
    get hidden() { return hidden.slice(); },
    get rule() { return L; },
    get links() { return links; },
    get chains() { return chains; },
    get selected() { return selected; },
    get writable() { return writable; },
    ready,
    select, plan, drop, opsFor, post,
  };
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
