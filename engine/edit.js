// ?edit: the slide overview. All slides as a grid (print mode with
// html.ax-edit, CSS in alexplain.css), reorder by drag and drop, an inspector
// panel on the right for the deck, the selected slide and its source. Every
// change is written by the server in template/serve.py (engine/deckedit.py,
// endpoint /_alexplain/edit, protocol version 2); without it the overview is
// read-only.
//
// Consecutive slides joined by camera morph pairs form a chain
// (core/outline.js). Dragging a slide moves that slide alone, the chain
// handle (a link icon) at the left end of a chain's bracket moves the whole chain.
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
// opens it in the talk (a backup slide as a guest, ?backup=), the arrow keys,
// Home and End move the selection.
//
// Server state: on start the page asks for its file (GET ?file=) and keeps
// rev (revision of the file), deck (the <deck ...> tag text) and sources (the
// source text of every slide, in DOM order). Every POST carries rev; the
// answer brings the new state. A 409 (the file changed on disk) puts the
// panel into "reload needed": everything disabled until the page is reloaded.
// All writes go through run(ops, { apply, reload }), one after the other.
//
// After the server has saved a change, the same change is applied to the page
// (liveApply): moves reorder the slide elements in .ax-main, inserts and
// deletes add or remove them (deck.js's arrays in step, print scaffold via
// ctx.scaffold), attributes are set on the elements or the <deck>, a source
// edit of a plain slide (core/editops.js isPlain) is rendered into its cell
// (renderSlide); then every decoration (badges, chain brackets, handles, link
// marks, panel counts) is built again from the DOM and the grid glides into
// its new order (FLIP, see flip()). What the engine sets up on load (texture,
// charts and other engine tags, sound, the rarer deck attributes) reloads the
// page instead; html.ax-edit-loading avoids a flash, selection and scroll
// position survive the reload (sessionStorage).
//
// Panel: header (counts, zoom), DECK (themes, skin: a preview select and
// Write to deck, footer, progress, speed, font), SLIDE (id, transition, layout, texture, bare, backup), SOURCE (the
// slide's HTML: live preview while typing for plain slides, Ctrl+S saves,
// Ctrl+Z reverts, lint line from core/check.js), KEYS, and the message line.
// The open state of each section is kept in localStorage.
//
// Templates: New after (N) inserts the first template of core/templates.js;
// the chevron next to it (Shift+N) opens the template chooser, a popover
// by the button (under it, above it or left of the panel, never over it)
// with one tile per template, each a real miniature of the
// template (a <slide> in the current theme, laid out by the same CSS as the
// cells, with ambient glows and the texture of a cell). Arrows move, Enter or
// a click inserts, digits pick directly (1 to 9, 0 the tenth), Esc, a click
// outside, any selection change and any other key close it. The tiles are
// built on opening and removed on closing, so they never count as slides.
// A template's src="engine/..." is pointed at the page's engine folder (the
// href of its alexplain.css link) and its lines are indented as the file's.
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
//   rev, deck  revision of the file and its <deck ...> tag text (null without server)
//   sources    copy of the slide sources from the server ([] without server)
//   ready      promise, resolves (to writable) when the server has answered
//   idle       promise, resolves when every queued write has finished
//   select(i)  mark slide i (0-based) as current, scroll it into view (an
//              unsaved source is saved first); returns a promise of success
//   plan(unit, k)  planMove for unit = { from, to } and gap k (0..n)
//   drop(unit, k, belowRule)    planDrop for that drop (isBackupDrop decides
//                  the side; belowRule only matters at k === rule)
//   opsFor(unit, k, belowRule)  the ops such a drop sends
//   post(ops)  POST the ops to the server, returns the fetch promise (state not taken)
//   run(ops)   POST, take the new state, reload; promise of the answer
//   source(i)  source text of slide i from the server
//   setSource(i, text)  select slide i and fill the source field as if typed (text in file form)
//              (the preview runs at once); promise
//   save()     Ctrl+S: write the source field; promise of success
//   section(name, open)  open or close a panel section (deck, slide, source, keys)
//   templates  [{ id, label }] of the slide templates, in chooser order
//   newFrom(id)  insert template id after the selection (as a click in the chooser)
//   chooser(open)  open (true) or close (false) the template chooser; true if it is open

import { findPairs } from './morph.js';
import { cameraPairs } from './core/morph.js';
import { chains as chainsOf, unitAt, planMove, planDrop, ruleGap, isBackupDrop, applyMove } from './core/outline.js';
import { formatHash, parseAt } from './core/nav.js';
import { parseTag, isPlain, splitBlocks, stripId, selectionRange, extendSelection, inverse,
         pushEntry, undoEntry, redoEntry, pruneHistory } from './core/editops.js';
import { TAGS, checkAttrs, closest, placeholderKind, placeholderWarning } from './core/check.js';
import { TEMPLATES, templateById, withEngine, indentSource, slideIndent } from './core/templates.js';
import { setupAmbient } from './ambient.js';
import { DEFAULT_SKIN, skinChoice } from './core/skins.js';

const ENDPOINT = '/_alexplain/edit';
const PROTOCOL = 2;                        // deckedit.py VERSION this engine needs
const ZOOM_KEY = 'alexplain.edit.cols';     // columns of the grid (the zoom)
const SEC_KEY = 'alexplain.edit.sec.';     // + section name: '1' open, '0' closed
const SEL_KEY = 'alexplain.edit.sel:';     // + page path: selection across a reload ({ a, f })
const HIST_KEY = 'alexplain.edit.history:'; // + page path: undo/redo history (JSON)
const TPL_COLS = 2;                        // tiles per row in the template chooser
const LIVE_ATTRS = new Set(['transition', 'layout', 'id', 'hidden', 'bare', 'texture']);   // slide set-attr applied without a reload
const LIVE_DECK = new Set(['themes', 'theme', 'skin', 'footer', 'progress', 'speed', 'font']);   // the same for <deck>
const SCROLL_KEY = 'alexplain.edit.scroll:';   // + page path: scroll position across a reload
const MIN_COLS = 2, MAX_COLS = 10, DEFAULT_COLS = 5;   // zoom steps: columns per row, the row always fills the width
const PAD = 24, GAP = 20, ROW_GAP = 46;    // keep in step with the CSS
const RULE_SLACK = 6;                      // px around the rule that count as on it
const THRESHOLD = 6;                       // px before a press counts as a drag
const FLIP_MS = 300;                       // keep in step with .ax-edit-flip in the CSS
const PREVIEW_MS = 150;                    // debounce of the source preview
const THEMES = ['dark', 'light'];
const CHAIN_CLASSES = ['ax-edit-chained', 'ax-edit-chain-start', 'ax-edit-chain-end'];
const BRACKET_GAP = 2;                     // px between a cell's bottom and its chain bracket

// Icons (inline SVG, stroke in currentColor).
const SVG = 'xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const ICON_LINK = `<svg ${SVG} viewBox="0 0 16 16" width="14" height="14" stroke-width="1.6"><path d="M6.6 9.4l2.8-2.8"/>`
  + '<path d="M7.3 4.6l1.1-1.1a2.7 2.7 0 0 1 3.8 3.8l-1.1 1.1"/><path d="M8.7 11.4l-1.1 1.1a2.7 2.7 0 0 1-3.8-3.8l1.1-1.1"/></svg>';
const ICON_CHEV = `<svg ${SVG} class="ax-edit-chev" viewBox="0 0 10 10" stroke-width="1.4"><path d="M3.5 2l3 3-3 3"/></svg>`;
const ICON_INFO = `<svg ${SVG} viewBox="0 0 14 14"><circle cx="7" cy="7" r="6" stroke-width="1.1"/><path d="M7 6.2v4M7 4v.1" stroke-width="1.3"/></svg>`;
const ICON_WARN = `<svg ${SVG} viewBox="0 0 14 14" stroke-width="1.3"><path d="M7 1.5L13 12.5H1z"/><path d="M7 5.5v3.2M7 10.6v.1"/></svg>`;
const ICON_COPY = `<svg ${SVG} viewBox="0 0 14 14" stroke-width="1.4"><rect x="5" y="5" width="7.5" height="7.5" rx="1.2"/><path d="M9 5V2.7A1.2 1.2 0 0 0 7.8 1.5H2.7A1.2 1.2 0 0 0 1.5 2.7v5.1A1.2 1.2 0 0 0 2.7 9H5"/></svg>`;
const ICON_PLUS = `<svg ${SVG} viewBox="0 0 14 14" stroke-width="1.5"><path d="M7 2.5v9M2.5 7h9"/></svg>`;
const ICON_X = `<svg ${SVG} viewBox="0 0 14 14" stroke-width="1.5"><path d="M3 3l8 8M11 3l-8 8"/></svg>`;
const ICON_DOWN = `<svg ${SVG} viewBox="0 0 14 14" stroke-width="1.5"><path d="M3.5 5.5L7 9l3.5-3.5"/></svg>`;

// The folder of the engine as the page links it (engine/ in a talk,
// ../../engine/ in the framework's examples), for the templates' placeholders.
function engineDir() {
  const link = [...document.querySelectorAll('link[rel~="stylesheet"][href]')].find(l => /(^|\/)alexplain\.css([?#].*)?$/.test(l.getAttribute('href')));
  const href = link?.getAttribute('href').replace(/[?#].*$/, '');
  return href ? href.slice(0, href.length - 'alexplain.css'.length) : 'engine/';
}

// Tooltip texts (engine/REFERENCE.md semantics). HTML, code in <code>.
const TIP = {
  themes: 'Which themes the talk has, in the order the T key cycles through them. The first one (tagged "start") is the theme the talk opens in. Written as <code>&lt;deck themes&gt;</code>; takes effect at once.',
  footer: 'Footer on every slide except <code>bare</code> ones, written as <code>&lt;deck footer&gt;</code>. <code>|</code> separates the left and right end; <code>{n}</code> is the slide number, <code>{total}</code> the count without backup slides. Empty = no footer. Applied after a reload.',
  progress: 'Thin progress bar along the bottom edge, written as <code>&lt;deck progress&gt;</code>. Applied after a reload.',
  speed: 'Duration of a slide change in ms (travel and crossfade), written as <code>&lt;deck speed&gt;</code>; empty = 1200. Some morphs (join steps, matrix to Sankey, Venn to UpSet) take three times as long. Applied after a reload.',
  font: 'Whole talk in Inter or in Computer Modern, written as <code>&lt;deck font="serif"&gt;</code>. Applied after a reload.',
  id: 'Name of the slide, written as <code>&lt;slide id&gt;</code>. Appears in the address (<code>#name</code>) and is more stable than a number. Letters, digits, <code>-</code> and <code>_</code>, starting with a letter; unique in the deck.',
  transition: 'Transition from the previous slide to this one (both directions): travel sideways, stay and crossfade, or cut. Auto = stay when the two slides have morph pairs, else the default of the skin (travel unless the skin sets --ax-transition). Written as <code>&lt;slide transition&gt;</code>.',
  layout: 'Full: the first <code>&lt;img&gt;</code> or <code>&lt;video&gt;</code> fills the whole slide, an <code>&lt;h1&gt;</code> sits on top. Split: two columns, one child element each, an <code>&lt;h1&gt;</code> above. Written as <code>&lt;slide layout&gt;</code>.',
  skin: 'The look of both themes: colours, data colours, panels over pictures, textures. Slate is the default; the others are files in <code>engine/skins/</code>, a path to a .css file of the talk\'s own goes in the source. The select only previews (as Shift+T; kept for a reload in this tab). <b>Write to deck</b> writes the skin in view as <code>&lt;deck skin&gt;</code>; while the two differ, the skin in the file is named below.',
  texture: 'Textured background, for section slides only. Theme: the colour the skin picks for the current theme; accent and neutral are the skin\'s two texture colours. Written as <code>&lt;slide texture&gt;</code>; an image path is possible in the source. Applied after a reload.',
  bare: 'Hides footer and progress bar on this slide, for title and closing slides. Written as <code>&lt;slide bare&gt;</code>. Applied after a reload.',
  backup: 'Keeps the slide in the file but out of the talk, print and export, written as <code>&lt;slide hidden&gt;</code>. Same as dropping it below the Backup rule: the slide moves there.',
  source: 'The slide\'s HTML as it stands in the file. Plain slides preview while you type; slides with charts, tables, formulas, demos, texture or sound show the change after saving (reload). Ctrl+S writes it back, Ctrl+Z reverts to the saved text; unknown tags and attributes are listed below the field.',
};

// ctx: { slides, ids, hidden, current, themes, setTheme, setSkin, add(i, node), renumber() }. add
// appends a node to slide i the way print mode does, so it goes away with the
// print nodes. themes and setTheme are the deck's T cycle (themes is changed
// in place when the Themes checkboxes are written). slides and ids include the
// backup slides, hidden[i] marks them. slides, ids and hidden are the deck's
// own arrays: a move reorders them in place, so deck.js sees the new order
// too; renumber() then refills the print footers and progress bars.
// setSkin(value) swaps the deck's skin at run time (deck.js), for the Skin select
// (a preview) and after a write of <deck skin>; cycleSkin() goes to the next
// skin of the Shift+T cycle; skinNow() is the skin in force, skinList() that cycle.
// restyle() grades new <img grade> and paints the <img ambient> glows again
// after slide content changed live. textureCss() is true while the skin draws
// textured slides itself (texture kind css), for the template miniatures.
export function setupEdit({ slides, ids, hidden = [], current = 0, themes = [], setTheme = null, setSkin = null, cycleSkin = null,
  skinNow = () => DEFAULT_SKIN, skinList = () => [], add, renumber = () => {},
  adopt = s => s, scaffold = () => {}, scaffoldAll = () => {}, printTextures = () => {}, retexture = null, textureCss = () => false, restyle = () => {} }) {
  let n = slides.length;   // changes with a live insert or delete
  const root = document.documentElement;
  const deckEl = document.querySelector('deck');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let links = [], chains = [], L = 0, backups = 0, talkIds = [];
  let writable = false;
  let stale = false;     // 409: the file changed on disk, nothing more until a reload
  let rev = null, deckTag = null, sources = [];
  let busy = false;      // a request or an animation is running: no new drags
  let queue = Promise.resolve();   // writes run one after the other
  let answered = false;  // the server has answered the first GET
  // Selection: anchor (where a Shift selection started) and selected (the
  // focus, which the keys move); the slides selectionRange(anchor, selected).
  const clampI = i => Math.max(0, Math.min(n - 1, i));
  let kept = null;
  try { kept = JSON.parse(sessionStorage.getItem(SEL_KEY + location.pathname)); } catch { kept = null; }
  sessionStorage.removeItem(SEL_KEY + location.pathname);
  const keptOk = kept && Number.isInteger(kept.a) && Number.isInteger(kept.f);
  let selected = clampI(keptOk ? kept.f : current);
  let anchor = clampI(keptOk ? kept.a : selected);
  const range = () => selectionRange(anchor, selected);
  // History of the writes (core/editops.js), mirrored to sessionStorage.
  let hist = { undo: [], redo: [] };
  const saveHist = () => { try { sessionStorage.setItem(HIST_KEY + location.pathname, JSON.stringify(hist)); } catch { /* full */ } };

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

  // --- Badges, chain classes, links -----------------------------------------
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
        slide.classList.add('ax-edit-chained');
        if (i === ch.from) slide.classList.add('ax-edit-chain-start');
        if (i === ch.to) slide.classList.add('ax-edit-chain-end');
        badge.append(el('span', 'ax-edit-pos', `chain ${i - ch.from + 1}/${ch.to - ch.from + 1}`));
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
    rule.parentNode.append(brackets);
    placeBrackets();
    counts.textContent = `${n - backups} ${n - backups === 1 ? 'slide' : 'slides'}, `
      + (backups ? `${backups} backup, ` : '') + `${chains.length} ${chains.length === 1 ? 'chain' : 'chains'}`;
  }

  // --- Chain brackets ------------------------------------------------------
  // Under every chain a bracket (a line with short uprights at both ends),
  // one piece per row the chain runs through; the first piece carries the
  // link handle at its left end, which drags the whole chain. In a box of
  // their own at the end of .ax-main, placed from the cell rects: again
  // after every decorate, zoom, resize and glide.
  const brackets = el('div', 'ax-edit-brackets');
  function placeBrackets() {
    brackets.replaceChildren();
    if (!brackets.isConnected) return;
    const box = brackets.parentNode.getBoundingClientRect();
    chains.forEach((ch, c) => {
      const runs = [];
      for (let i = ch.from; i <= ch.to; i++) {
        const r = slides[i].getBoundingClientRect(), last = runs[runs.length - 1];
        if (last && Math.abs(last.top - r.top) < 2) { last.right = r.right; last.bottom = Math.max(last.bottom, r.bottom); }
        else runs.push({ top: r.top, left: r.left, right: r.right, bottom: r.bottom });
      }
      runs.forEach((run, k) => {
        const b = el('div', 'ax-edit-bracket');
        b.dataset.axChain = String(c);
        Object.assign(b.style, { left: (run.left - box.left) + 'px', top: (run.bottom - box.top + BRACKET_GAP) + 'px',
          width: (run.right - run.left) + 'px' });
        if (k === 0) {
          const handle = el('div', 'ax-edit-handle');
          handle.innerHTML = ICON_LINK;
          handle.dataset.axChain = String(c);
          handle.title = `Drag the whole chain (slides ${ch.from + 1}-${ch.to + 1})`;
          wireHandle(handle);
          b.append(handle);
        }
        brackets.append(b);
      });
    });
  }
  window.addEventListener('resize', () => placeBrackets());

  // --- Backup rule ---------------------------------------------------------
  const rule = el('div', 'ax-edit-rule');
  rule.append(el('b', '', 'Backup'), el('span', '', 'drop slides here to keep them out of the talk'));

  // --- Side panel: header --------------------------------------------------
  const panel = el('aside', 'ax-edit-panel');
  const counts = el('p', 'ax-edit-counts');
  const state = el('p', 'ax-edit-state', 'Asking the server ...');
  const zoomBox = el('label', 'ax-edit-zoom', 'Zoom ');
  const slider = document.createElement('input');
  // Steps are columns per row; the slider runs right to left so that right = larger cells.
  Object.assign(slider, { type: 'range', min: MIN_COLS, max: MAX_COLS, step: 1, dir: 'rtl' });
  slider.title = 'Columns per row';
  zoomBox.append(slider);
  const msg = el('div', 'ax-edit-msg');
  panel.append(el('h2', 'ax-edit-title', 'Slide overview'), counts, state, zoomBox);

  // Panel building blocks. Every control row is label | control | info icon.
  const controls = [];   // inputs and buttons that need a writable server
  const ctl = node => { controls.push(node); return node; };
  function info(html) {
    const s = el('span', 'ax-edit-info');
    s.tabIndex = 0;
    s.innerHTML = ICON_INFO;
    const box = el('span', 'ax-edit-info-box');
    box.setAttribute('role', 'tooltip');
    box.innerHTML = html;
    s.append(box);
    s.addEventListener('click', e => e.preventDefault());   // in a <summary>: no toggle
    s.addEventListener('mousedown', e => e.preventDefault());   // no focus: the grid keys keep working
    return s;
  }
  function row(label, control, tip, forId) {
    const r = el('div', 'ax-edit-row');
    const l = el(forId ? 'label' : 'span', 'ax-edit-label', label);
    if (forId) l.htmlFor = forId;
    r.append(l, control, info(tip));
    return r;
  }
  function field(id, type = 'text') {
    const f = ctl(document.createElement('input'));
    Object.assign(f, { type, id, className: 'ax-edit-field', spellcheck: false, autocomplete: 'off' });
    return f;
  }
  // Segmented control: buttons for values (labels), one pressed. set(v)
  // presses the button of v (none for an unknown value), pick(fn) gets the
  // clicked value.
  function seg(name, values) {
    const box = el('div', 'ax-edit-seg');
    box.dataset.axName = name;
    const buttons = values.map(v => {
      const b = ctl(el('button', '', v));
      b.type = 'button';
      b.dataset.axValue = v;
      b.setAttribute('aria-pressed', 'false');
      box.append(b);
      return b;
    });
    let onPick = () => {};
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      b.blur();   // the grid keys keep working
      if (b.getAttribute('aria-pressed') !== 'true') onPick(b.dataset.axValue);
    });
    return {
      node: box,
      set(v) { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.axValue === v)); },
      pick(fn) { onPick = fn; },
    };
  }
  function toggle(id) {
    const t = ctl(document.createElement('input'));
    Object.assign(t, { type: 'checkbox', id, className: 'ax-edit-switch' });
    return t;
  }
  // A text field written on Enter or blur when its value changed; Esc puts
  // the last value back. commit(value) returns a promise.
  function commitOn(f, commit) {
    f.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); f.blur(); }
      else if (e.key === 'Escape') { f.value = f.dataset.axValue ?? ''; }
    });
    f.addEventListener('blur', () => { if (f.value !== (f.dataset.axValue ?? '')) commit(f.value.trim()); });
  }
  const setField = (f, v) => { f.value = v; f.dataset.axValue = v; };
  const sections = {};
  function section(name, title, open) {
    const d = el('details', 'ax-edit-sec');
    d.dataset.axSec = name;
    const stored = localStorage.getItem(SEC_KEY + name);
    d.open = stored === null ? open : stored === '1';
    const s = el('summary', 'ax-edit-sec-h');
    s.addEventListener('mousedown', e => e.preventDefault());   // no focus: the grid keys keep working
    s.innerHTML = ICON_CHEV;
    const t = el('span', 'ax-edit-sec-t', title);
    s.append(t);
    d.append(s);
    d.addEventListener('toggle', () => localStorage.setItem(SEC_KEY + name, d.open ? '1' : '0'));
    panel.append(d);
    sections[name] = d;
    return { d, s, t };
  }

  // --- DECK ------------------------------------------------------------------
  const deckSec = section('deck', 'Deck', true);
  const themeBox = el('div', 'ax-edit-inline');
  const themeChecks = {};
  for (const t of THEMES) {
    const l = el('label', 'ax-edit-check');
    const c = ctl(document.createElement('input'));
    c.type = 'checkbox';
    c.dataset.axTheme = t;
    l.append(c, document.createTextNode(' ' + t));
    themeBox.append(l);
    themeChecks[t] = c;
  }
  themeBox.addEventListener('change', e => { e.target.blur(); writeThemes(e.target.dataset.axTheme); });
  // Skin (core/skins.js skinChoice): the select is a preview like Shift+T, it
  // shows the skin in view and works without a writable server too; Write to
  // deck writes that skin as <deck skin>, on only while it is not the file's.
  // Below them, while the two differ, the skin the file names.
  const fSkin = document.createElement('select');
  Object.assign(fSkin, { id: 'ax-edit-f-skin', className: 'ax-edit-field' });
  const wSkin = el('button', 'ax-edit-btn ax-edit-btn-write', 'Write to deck');
  Object.assign(wSkin, { type: 'button', id: 'ax-edit-w-skin', title: 'Write the skin in view to the file, as <deck skin>' });
  wSkin.dataset.axAction = 'write-skin';
  const skinFile = el('span', 'ax-edit-note ax-edit-skin-file');
  const skinBox = el('div', 'ax-edit-skin');
  skinBox.append(fSkin, wSkin, skinFile);
  fSkin.addEventListener('change', () => {
    fSkin.blur();
    const v = fSkin.value;
    if (v && setSkin) setSkin(v);   // fillSkin follows on alexplain:skin
  });
  wSkin.addEventListener('click', () => { wSkin.blur(); writeSkin(); });
  document.addEventListener('alexplain:skin', () => fillSkin());
  const fFooter = field('ax-edit-f-footer');
  const fProgress = toggle('ax-edit-f-progress');
  const fSpeed = field('ax-edit-f-speed', 'number');
  Object.assign(fSpeed, { min: 1, step: 100 });
  fSpeed.classList.add('ax-edit-num');
  const speedBox = el('span', 'ax-edit-inline ax-edit-tight');
  speedBox.append(fSpeed, document.createTextNode(' ms'));
  const progressBox = el('div');
  progressBox.append(fProgress);
  const fFont = seg('font', ['Inter', 'serif']);
  deckSec.d.append(row('Themes', themeBox, TIP.themes), row('Skin', skinBox, TIP.skin, fSkin.id), row('Footer', fFooter, TIP.footer, fFooter.id),
    row('Progress', progressBox, TIP.progress, fProgress.id), row('Speed', speedBox, TIP.speed, fSpeed.id),
    row('Font', fFont.node, TIP.font));

  // --- SLIDE -----------------------------------------------------------------
  const slideSec = section('slide', 'Slide', true);
  const fId = field('ax-edit-f-id');
  const fTr = seg('transition', ['auto', 'travel', 'stay', 'cut']);
  const fLayout = seg('layout', ['auto', 'full', 'split']);
  const fTex = seg('texture', ['none', 'theme', 'accent', 'neutral']);
  const texNote = el('span', 'ax-edit-note');
  const texBox = el('div', 'ax-edit-inline ax-edit-tight');
  texBox.append(fTex.node, texNote);
  const fBare = toggle('ax-edit-f-bare');
  const fBackup = toggle('ax-edit-f-backup');
  const switches = el('div', 'ax-edit-switches');
  switches.append(row('Bare', fBare, TIP.bare, fBare.id), row('Backup', fBackup, TIP.backup, fBackup.id));
  const btns = el('div', 'ax-edit-btns');
  let tplButton = null;   // the chevron that opens the template chooser
  for (const [label, cls, act, title, icon] of [['Duplicate', '', 'duplicate', 'Copies after the selection, without ids (Ctrl+D)', ICON_COPY],
    ['New after', '', 'new', 'A new slide after the selection (N)', ICON_PLUS],
    ['Delete', 'ax-edit-btn-danger', 'delete', 'Delete the selection from the file (Shift+Del; Ctrl+Z undoes)', ICON_X]]) {
    const b = ctl(el('button', 'ax-edit-btn' + (cls ? ' ' + cls : '')));
    b.type = 'button';
    b.dataset.axAction = act;
    b.title = title;
    b.innerHTML = icon;
    b.append(label);
    b.addEventListener('click', () => { b.blur(); ({ duplicate, new: newAfter, delete: removeSel })[act](); });
    if (act !== 'new') { btns.append(b); continue; }
    // New after and the chevron that opens the template chooser, as one split button.
    const more = tplButton = ctl(el('button', 'ax-edit-btn ax-edit-btn-more'));
    more.type = 'button';
    more.dataset.axAction = 'templates';
    more.title = 'New slide from a template (Shift+N)';
    more.setAttribute('aria-haspopup', 'listbox');
    more.setAttribute('aria-expanded', 'false');
    more.innerHTML = ICON_DOWN;
    more.addEventListener('mousedown', e => e.preventDefault());   // no focus: the grid keys keep working
    more.addEventListener('click', () => { more.blur(); if (tplOpen()) closeChooser(); else openChooser(); });
    const pair = el('span', 'ax-edit-split');
    pair.append(b, more);
    btns.append(pair);
  }
  slideSec.d.append(row('Id', fId, TIP.id, fId.id), row('Transition', fTr.node, TIP.transition),
    row('Layout', fLayout.node, TIP.layout), row('Texture', texBox, TIP.texture), switches, btns);

  // --- SOURCE ----------------------------------------------------------------
  const srcSec = section('source', 'Source', true);
  const srcNote = el('small', 'ax-edit-src-note');
  const unsaved = el('span', 'ax-edit-unsaved', 'unsaved');
  srcNote.append(unsaved, el('span', 'ax-edit-src-sep', ' · '), 'Ctrl+S saves, Ctrl+Z reverts');
  srcSec.s.append(srcNote, info(TIP.source));
  const src = ctl(el('textarea', 'ax-edit-src'));
  Object.assign(src, { spellcheck: false, rows: 14 });
  src.setAttribute('wrap', 'soft');
  const srcHint = el('p', 'ax-edit-src-none');
  const lintLine = el('p', 'ax-edit-lint');
  const lintText = el('span');
  lintLine.innerHTML = ICON_WARN;
  lintLine.append(lintText);
  srcSec.d.append(src, srcHint, lintLine);

  // --- KEYS ------------------------------------------------------------------
  const keysSec = section('keys', 'Keys', false);
  const keys = el('dl', 'ax-edit-keys');
  for (const [k, v] of [['+ / -', 'one column fewer / more'], ['0', 'five columns'], ['T', 'switch theme'],
    ['Shift+T', 'next skin (not written)'], ['Esc', 'leave a field / leave the overview'],
    ['click', 'select the slide'], ['Shift+click', 'extend the selection'], ['double-click', 'open that slide'],
    ['Enter', 'open the selected slide'], ['arrows', 'move the selection'], ['Shift+arrows', 'extend the selection'],
    ['Home / End', 'first / last slide'], ['drag', 'move the slide (or the selection)'],
    ['chain handle', 'move the whole chain'], ['rule', 'drop below = backup'],
    ['Del', 'move the selection to the backup'], ['Shift+Del', 'delete the selection (Ctrl+Z undoes)'],
    ['Ctrl+D', 'duplicate'], ['N', 'new slide after the selection'], ['Shift+N', 'new slide from a template'],
    ['Ctrl+C / X / V', 'copy / cut / paste slides as text'],
    ['Ctrl+Z / Ctrl+Y', 'undo / redo'], ['Ctrl+S', 'save the source field']]) {
    keys.append(el('dt', '', k), el('dd', '', v));
  }
  keysSec.d.append(keys);
  const msgBox = el('div', 'ax-edit-sec ax-edit-msgbox');
  msgBox.append(msg);
  panel.append(msgBox);

  const marker = el('div', 'ax-edit-marker');
  const notes = el('div', 'ax-edit-notes');
  const warnText = el('div', 'ax-edit-warn');
  const changeText = el('div', 'ax-edit-change');
  notes.append(warnText, changeText);
  marker.append(notes);
  const ghost = el('div', 'ax-edit-ghost');
  document.body.append(panel, marker, ghost);

  // --- Template chooser --------------------------------------------------------
  // A popover by the chevron of New after (placeChooser): a header and one tile per
  // template (real miniature plus number and label). The tiles are built on
  // opening (current theme, font, texture) and dropped on closing. tplActive:
  // the tile the arrows move, -1 while closed.
  const ENGINE_DIR = engineDir();
  const chooser = el('div', 'ax-edit-tpls');
  chooser.hidden = true;
  chooser.setAttribute('role', 'listbox');
  chooser.setAttribute('aria-label', 'Slide templates');
  const tplHead = el('div', 'ax-edit-tpls-h');
  tplHead.append(el('b', '', 'New slide after the selection'), el('small', '', '1-9, arrows, Enter, Esc'));
  const tplList = el('div', 'ax-edit-tpls-list');
  chooser.append(tplHead, tplList);
  chooser.addEventListener('mousedown', e => e.preventDefault());   // no focus: the keys stay with the grid
  document.body.append(chooser);
  let tplActive = -1;
  const tplOpen = () => !chooser.hidden;
  // A template's source as it goes into this file: placeholders in this
  // page's engine folder, lines indented like the file's slides.
  const templateSource = t => indentSource(withEngine(t.source, ENGINE_DIR), slideIndent(sources) ?? '  ');
  // The miniature of template t: its <slide>, laid out by the slide CSS and
  // shrunk to the tile (CSS zoom, as the cells). A texture slide gets the
  // print picture of a cell with the theme's texture, else its colour ramp.
  function miniature(t) {
    const view = el('div', 'ax-edit-tpl-view');
    const nu = new DOMParser().parseFromString(withEngine(t.source, ENGINE_DIR), 'text/html').body.querySelector('slide');
    if (!nu) return view;
    const s = document.importNode(nu, true);
    placeAt(s);
    if (s.hasAttribute('texture')) {
      const v = s.getAttribute('texture');
      const kind = v === 'accent' || v === 'neutral' ? v : getComputedStyle(root).getPropertyValue('--ax-texture').trim() === 'neutral' ? 'neutral' : 'accent';
      s.dataset.axTexture = kind;
      // A cell's texture of that colour as it is (a picture, or with kind css
      // the skin's .ax-texture-css with its ramp), else a gradient of the ramp.
      const cell = slides.map(c => c.dataset.axTexture === kind && c.querySelector(':scope > .ax-print-texture')).find(Boolean);
      const tex = cell ? cell.cloneNode(false) : el('div', 'ax-print-texture');
      if (!cell && textureCss()) { tex.classList.add('ax-texture-css'); tex.dataset.axTexture = kind; }
      else if (!cell) tex.style.backgroundImage = `linear-gradient(150deg, var(--ax-texture-${kind}))`;
      s.append(tex);
    }
    view.append(s);
    return view;
  }
  function openChooser() {
    if (tplOpen()) return true;
    if (!canWrite()) { run([]); return false; }   // run says why (read-only, reload needed)
    tplList.replaceChildren();
    const deckFont = deckEl ? getComputedStyle(deckEl).getPropertyValue('--ax-font') : '';
    if (deckFont) chooser.style.setProperty('--ax-font', deckFont);
    TEMPLATES.forEach((t, k) => {
      const b = el('button', 'ax-edit-tpl');
      b.type = 'button';
      b.dataset.axTemplate = t.id;
      b.setAttribute('role', 'option');
      b.title = `${t.label}: ${t.hint}`;
      const cap = el('span', 'ax-edit-tpl-cap');
      cap.append(el('kbd', '', k < 9 ? String(k + 1) : k === 9 ? '0' : ''), el('span', '', t.label));
      b.append(miniature(t), cap);
      b.addEventListener('mouseenter', () => activate(k));
      b.addEventListener('click', () => pickTemplate(k));
      tplList.append(b);
    });
    chooser.hidden = false;
    tplButton?.setAttribute('aria-expanded', 'true');
    tplButton?.classList.add('ax-on');
    placeChooser();
    activate(0);
    // Glows of <img ambient> in the miniatures: each view is a deck of its own.
    for (const v of tplList.querySelectorAll('.ax-edit-tpl-view')) {
      if (v.querySelector('img[ambient]')) setupAmbient(v).apply().catch(() => {});
    }
    return true;
  }
  function closeChooser() {
    if (!tplOpen()) return;
    chooser.hidden = true;
    tplList.replaceChildren();
    tplActive = -1;
    tplButton?.setAttribute('aria-expanded', 'false');
    tplButton?.classList.remove('ax-on');
  }
  // Under the button, right edge on the panel's content edge; above it if
  // there is no room below. With room on neither side it flies out to the
  // left of the panel, level with the button, so it never covers the button
  // (a second click on it closes); it scrolls inside if the window is too low.
  function placeChooser() {
    const b = (tplButton || panel).getBoundingClientRect(), p = panel.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(panel).paddingRight) || 16;
    chooser.style.maxHeight = (innerHeight - 16) + 'px';
    chooser.style.right = Math.max(8, innerWidth - p.right + pad) + 'px';
    chooser.classList.remove('ax-edit-tpls-side');
    const h = chooser.offsetHeight, gap = 6;
    if (b.bottom + gap + h <= innerHeight - 8) chooser.style.top = (b.bottom + gap) + 'px';
    else if (b.top - gap - h >= 8) chooser.style.top = (b.top - gap - h) + 'px';
    else {
      chooser.classList.add('ax-edit-tpls-side');
      chooser.style.right = Math.max(8, innerWidth - p.left + gap) + 'px';
      chooser.style.top = Math.max(8, Math.min(b.top - 40, innerHeight - 8 - h)) + 'px';
    }
  }
  function activate(k) {
    const tiles = [...tplList.children];
    if (!tiles.length) return;
    tplActive = Math.max(0, Math.min(tiles.length - 1, k));
    tiles.forEach((t, i) => { t.classList.toggle('ax-edit-tpl-active', i === tplActive); t.setAttribute('aria-selected', String(i === tplActive)); });
    tiles[tplActive].scrollIntoView({ block: 'nearest' });
  }
  function pickTemplate(k) {
    const t = TEMPLATES[k];
    closeChooser();
    return t ? newFrom(t.id) : null;
  }
  // Keys while the chooser is open, before the grid's own handler (capture).
  // Any key it does not use closes it and goes on to the grid.
  window.addEventListener('keydown', e => {
    if (!tplOpen()) return;
    const k = e.key, mod = e.ctrlKey || e.metaKey || e.altKey;
    const take = () => { e.preventDefault(); e.stopPropagation(); };
    if (!mod && k === 'Escape') { take(); closeChooser(); }
    else if (!mod && (k === 'ArrowLeft' || k === 'ArrowRight')) { take(); activate(tplActive + (k === 'ArrowRight' ? 1 : -1)); }
    else if (!mod && (k === 'ArrowUp' || k === 'ArrowDown')) {
      take();
      const next = tplActive + (k === 'ArrowDown' ? TPL_COLS : -TPL_COLS);
      if (next >= 0 && next < TEMPLATES.length) activate(next);
    }
    else if (!mod && k === 'Home') { take(); activate(0); }
    else if (!mod && k === 'End') { take(); activate(TEMPLATES.length - 1); }
    else if (!mod && k === 'Enter') { take(); pickTemplate(tplActive); }
    else if (!mod && /^[0-9]$/.test(k)) {
      take();
      const i = k === '0' ? 9 : Number(k) - 1;
      if (i < TEMPLATES.length) pickTemplate(i);
    }
    else if (!mod && (k === 'n' || k === 'N') && e.shiftKey) { take(); closeChooser(); }
    else if (k !== 'Shift' && k !== 'Control' && k !== 'Alt' && k !== 'Meta') closeChooser();
  }, true);
  // A press anywhere outside the chooser (and its button) closes it.
  document.addEventListener('pointerdown', e => {
    if (tplOpen() && !chooser.contains(e.target) && !tplButton?.contains(e.target)) closeChooser();
  }, true);
  window.addEventListener('resize', () => { if (tplOpen()) placeChooser(); });

  analyse();
  decorate();

  function say(text, kind = '') {
    msg.textContent = text;
    msg.dataset.kind = kind;
  }

  // --- Zoom ----------------------------------------------------------------
  // The zoom is a number of columns: the cell width is what fills the row at
  // that count, so the grid always uses the whole width. --ax-edit-scale =
  // cell / 1920 is the CSS zoom of a slide (CSS cannot divide a length by a
  // length). Resizing the window keeps the columns and refits the cells.
  const panelW = () => parseFloat(getComputedStyle(root).getPropertyValue('--ax-edit-panel-w')) || 400;
  const clampCols = c => Math.max(MIN_COLS, Math.min(MAX_COLS, Math.round(c) || DEFAULT_COLS));
  // clientWidth, not innerWidth: the scrollbar takes its share, and a row that
  // is one px too wide would wrap to one column fewer.
  const cellFor = c => Math.max(40, Math.floor((root.clientWidth - panelW() - 2 * PAD - (c - 1) * GAP) / c) - 1);
  let cols = clampCols(Number(localStorage.getItem(ZOOM_KEY)) || DEFAULT_COLS);
  let cell = cellFor(cols);
  function setCols(c, save = true) {
    cols = clampCols(c);
    cell = cellFor(cols);
    root.style.setProperty('--ax-edit-cell', cell + 'px');
    root.style.setProperty('--ax-edit-scale', String(cell / 1920));
    slider.value = String(cols);
    if (save) localStorage.setItem(ZOOM_KEY, String(cols));
    placeBrackets();
  }
  setCols(cols, false);
  window.addEventListener('resize', () => setCols(cols, false));
  slider.addEventListener('input', () => setCols(Number(slider.value)));

  // --- Selection and leaving -----------------------------------------------
  // The hash counts in the talk: the talk index of grid slide i; for a backup
  // slide the nearest live slide before it (the first if there is none).
  function toTalk(i) {
    let c = 0;
    for (let s = 0; s < i; s++) if (!hidden[s]) c++;
    return hidden[i] ? Math.max(0, c - 1) : c;
  }
  // t is a talk index. The other parameters stay as written (?dev, not ?dev=).
  // guest: ?backup=<id or file position> opens the talk on that backup slide.
  function leaveTalk(t, guest = null) {
    const q = location.search.replace(/^\?/, '').split('&').filter(p => p && !['edit', 'backup'].includes(p.split('=')[0]))
      .concat(guest === null ? [] : ['backup=' + encodeURIComponent(guest)]).join('&');
    location.href = location.pathname + (q ? '?' + q : '') + (guest === null ? formatHash(t, talkIds) : '');
  }
  // Leaving with an unsaved source field saves it first (and stays if that
  // fails). A backup slide opens as a guest in the talk.
  const leave = async i => { if (await flush()) leaveTalk(toTalk(i), hidden[i] ? (/^\d*$/.test(ids[i]) ? String(i + 1) : ids[i]) : null); };
  // Frame on slide i, the hash follows (not for a backup slide: it has no
  // place in the talk, the hash stays). scroll: bring it into view. The
  // panel shows the slide.
  // shift: only the focus moves, the anchor stays (a range).
  function select(i, scroll = true, { shift = false } = {}) {
    if (!(i >= 0 && i < n)) return;
    closeChooser();
    selected = i;
    if (!shift) anchor = i;
    mark();
    if (!hidden[i]) history.replaceState(null, '', location.pathname + location.search + formatHash(toTalk(i), talkIds));
    if (scroll) slides[i].scrollIntoView({ block: 'nearest' });
    fillSlide();
    fillSource();
  }
  // Classes: .ax-edit-selected on every selected slide, .ax-edit-focus on the focus.
  function mark() {
    const [lo, hi] = range();
    slides.forEach((s, k) => {
      s.classList.toggle('ax-edit-selected', k >= lo && k <= hi);
      s.classList.toggle('ax-edit-focus', k === selected);
    });
  }
  // Anchor a, focus f at once (after a move, an insert, an undo).
  function setRange(a, f, scroll = false) {
    anchor = clampI(a);
    select(clampI(f), scroll, { shift: true });
  }
  // The selection by its elements before a change, back as indices after it
  // (an element that is gone counts as the slide now at its old index).
  function keepSelection() {
    const a = slides[anchor], f = slides[selected], ai = anchor, fi = selected;
    return () => {
      const na = slides.indexOf(a), nf = slides.indexOf(f);
      setRange(na >= 0 ? na : ai, nf >= 0 ? nf : fi);
    };
  }
  // select() for the user: an unsaved source field is saved first; if that
  // fails the selection stays. Promise of success.
  async function choose(i, scroll = true, opts = {}) {
    if (!(i >= 0 && i < n)) return false;
    if ((i !== selected || anchor !== selected) && !(await flush())) return false;
    select(i, scroll, opts);
    return true;
  }
  mark();
  // After a reload the old scroll position comes back; otherwise the
  // selection is brought into view.
  const keptScroll = sessionStorage.getItem(SCROLL_KEY + location.pathname);
  sessionStorage.removeItem(SCROLL_KEY + location.pathname);
  requestAnimationFrame(() => {
    if (keptScroll !== null && Number.isFinite(Number(keptScroll))) window.scrollTo(0, Number(keptScroll));
    else slides[selected]?.scrollIntoView({ block: 'nearest' });
  });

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

  // Keys. Only the listed Ctrl combinations are taken (Ctrl+R, Ctrl+P and
  // the rest stay the browser's). A focused control in the panel keeps its
  // keys (Ctrl+S still saves the source field), Esc leaves it.
  window.addEventListener('keydown', e => {
    const k = e.key, ctrl = e.ctrlKey || e.metaKey, low = k.length === 1 ? k.toLowerCase() : k, shift = e.shiftKey;
    if (ctrl && !e.altKey && low === 's') { e.preventDefault(); save(); return; }
    const t = e.target;
    if (t instanceof Element && t !== document.body && t.closest('.ax-edit-panel')) {
      if (k === 'Escape' && !ctrl) { e.preventDefault(); t.blur?.(); }
      return;
    }
    if (e.altKey || drag && k !== 'Escape') return;
    if (ctrl) {
      if (low === 'z' && !shift) undo();
      else if (low === 'y' || (low === 'z' && shift)) redo();
      else if (low === 'd' && !shift) duplicate();
      else if (low === 'c' && !shift) copy();
      else if (low === 'x' && !shift) cut();
      else if (low === 'v' && !shift) paste();
      else return;
      e.preventDefault();
      return;
    }
    const step = (f, extend) => choose(f, true, { shift: extend });
    if (k === 'Escape') { if (drag) cancelDrag(); else leave(selected); }
    else if (k === 'Enter') leave(selected);
    else if (k === 'ArrowLeft') step(shift ? extendSelection(anchor, selected, -1, n) : Math.max(0, selected - 1), shift);
    else if (k === 'ArrowRight') step(shift ? extendSelection(anchor, selected, 1, n) : Math.min(n - 1, selected + 1), shift);
    else if (k === 'ArrowUp' || k === 'ArrowDown') step(rowNeighbour(selected, k === 'ArrowDown' ? 1 : -1), shift);
    else if (k === 'Home') step(0, shift);
    else if (k === 'End') step(n - 1, shift);
    else if (k === 'Delete') { if (shift) removeSel(); else backupSel(); }
    else if (low === 'n' && !shift) newAfter();
    else if (low === 'n') openChooser();
    else if (k === '+' || k === '=') setCols(cols - 1);
    else if (k === '-') setCols(cols + 1);
    else if (k === '0') { localStorage.removeItem(ZOOM_KEY); setCols(DEFAULT_COLS, false); }
    // No sweep for T and Shift+T: a view transition over the whole grid is
    // slow and adds nothing. Shift+T previews the next skin of the cycle; it
    // does not write <deck skin> (Write to deck does).
    else if (low === 't' && shift && cycleSkin) cycleSkin({ sweep: false });
    else if (low === 't' && !shift && setTheme && themes.length) {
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
    // A slide inside a selection of several drags the whole selection
    // (chains do not count for it), any other slide itself; the chain handle
    // (on the bracket, see wireHandle) its chain.
    const [lo, hi] = range();
    const unit = hi > lo && i >= lo && i <= hi ? { from: lo, to: hi } : { from: i, to: i };
    startDrag(e, slide, unit, slide);
  }
  function startDrag(e, slide, unit, target) {
    drag = { unit, slide, x0: e.clientX, y0: e.clientY, id: e.pointerId, started: false, target: null, plan: null };
    target.setPointerCapture(e.pointerId);
    // No focus change by the press (preventDefault): a field in the panel
    // loses its focus here, so it is written before the selection moves.
    if (document.activeElement?.closest?.('.ax-edit-panel')) document.activeElement.blur();
    e.preventDefault();
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < THRESHOLD) return;
      if (!writable || stale || busy) {
        say(busy ? 'Saving, wait a moment.' : stale ? 'Reload the page first.' : 'Read-only: reordering needs serve.py.', 'warn');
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
      if (!d.blocked && e.type === 'pointerup') choose(slides.indexOf(d.slide), false, { shift: e.shiftKey });
      return;
    }
    if (e.type !== 'pointerup' || !d.plan || d.plan.noop) return;
    commitDrop(d.plan);
  }
  function wire(s) {
    s.addEventListener('pointerdown', onDown);
    s.addEventListener('pointermove', onMove);
    s.addEventListener('pointerup', onUp);
    s.addEventListener('pointercancel', onUp);
    s.addEventListener('dblclick', e => leave(slides.indexOf(e.currentTarget)));
    s.addEventListener('dragstart', e => e.preventDefault());
  }
  slides.forEach(wire);
  // The chain handle: a press drags the chain (a click selects its first slide).
  function wireHandle(h) {
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0 || drag) return;
      const ch = chains[Number(h.dataset.axChain)];
      if (!ch) return;
      if (document.activeElement?.closest?.('.ax-edit-panel')) document.activeElement.blur();
      startDrag(e, slides[ch.from], { from: ch.from, to: ch.to }, h);
      e.preventDefault();
    });
    h.addEventListener('pointermove', onMove);
    h.addEventListener('pointerup', onUp);
    h.addEventListener('pointercancel', onUp);
    h.addEventListener('dragstart', e => e.preventDefault());
  }
  window.addEventListener('scroll', () => { if (drag?.started && lastXY) { drag.target = gapAt(...lastXY); showTarget(); } });

  // --- Applying a saved drop to the page --------------------------------------
  // The same change the server made to the file: the unit moves to gap k,
  // hidden is set or removed on it, then everything is derived anew. slides,
  // ids and hidden are reordered in place (deck.js holds the same arrays).
  function apply(p) {
    const [i, j] = p.from;
    const unit = slides.slice(i, j + 1);
    const back = keepSelection();
    const before = reduced.matches ? null : rects();
    if (p.hide !== null) for (const s of unit) s.toggleAttribute('hidden', p.hide);
    if (p.move) reorder(applyMove(slides, i, j, p.to));
    renumber();
    analyse();
    decorate();
    back();
    if (before) flip(before, unit);
  }
  // Reorder in .ax-main: the rule goes out first, the slides go back in a
  // row behind a placeholder where the first slide stood.
  function reorder(next) {
    rule.remove();
    const mark = document.createComment('');
    slides[0].before(mark);
    mark.after(...next);
    mark.remove();
    slides.splice(0, n, ...next);
  }
  // A drop of the selection keeps the moved range selected (keepSelection).
  const commitDrop = p => run(p.ops, { apply: () => apply(p) });

  // Ops applied to the page without a reload, if every op allows that:
  //   move, delete;
  //   set-attr on slides of transition, layout, id, hidden and bare (bare
  //   rebuilds the print scaffold of the slide);
  //   set-attr on <deck> of themes, theme, skin (swapped by deck.js),
  //   footer, progress (every scaffold rebuilt), speed (only written,
  //   nothing to show), font (CSS);
  //   replace and insert of a plain slide (isPlain), a replace with the same
  //   hidden and texture.
  // Otherwise 'reload': texture, sound and the other deck attributes, and
  // slides with charts, tables, demos and the like, are set up by the engine
  // on load. old: the sources before the ops. After an insert the inserted
  // slides are selected, after a delete the slide now at its first index;
  // otherwise the selection stays on its slides. The grid glides (FLIP).
  function liveApply(ops, old) {
    let list = old.slice();
    for (const op of ops) {
      if (op.op === 'move') list = applyMove(list, op.from[0], op.from[1], op.to);
      else if (op.op === 'set-attr' && op.target === 'deck') { if (!LIVE_DECK.has(op.name)) return 'reload'; }
      else if (op.op === 'set-attr') { if (!LIVE_ATTRS.has(op.name) || (op.name === 'texture' && !retexture)) return 'reload'; }
      else if (op.op === 'replace') {
        if (!sameSetup(list[op.from[0]], op.source)) return 'reload';
        list[op.from[0]] = op.source;
      } else if (op.op === 'insert') {
        if (!plainSlide(op.source) || splitBlocks(op.source).length !== 1) return 'reload';
        list.splice(op.to, 0, op.source);
      } else if (op.op === 'delete') list.splice(op.from[0], op.from[1] - op.from[0] + 1);
      else return 'reload';
    }
    const back = keepSelection();
    const before = reduced.matches ? null : rects();
    const moved = [], fresh = [], tex = [];
    let deckScaffold = false;
    for (const op of ops) {
      if (op.op === 'move') {
        moved.push(...slides.slice(op.from[0], op.from[1] + 1));
        reorder(applyMove(slides, op.from[0], op.from[1], op.to));
      } else if (op.op === 'set-attr' && op.target === 'deck') {
        if (op.name === 'themes' || op.name === 'theme') {
          themes.splice(0, themes.length, ...themeList(deckAttrs()));
          if (setTheme && !themes.includes(root.dataset.axTheme)) setTheme(themes[0]);
        } else {
          setAttrOn(deckEl, op.name, op.value);
          if (op.name === 'footer' || op.name === 'progress') deckScaffold = true;
          if (op.name === 'skin' && setSkin) setSkin(op.value === false ? '' : String(op.value));
        }
      } else if (op.op === 'set-attr') {
        for (let k = op.from[0]; k <= op.from[1]; k++) {
          setAttrOn(slides[k], op.name, op.value);
          if (op.name === 'bare') fresh.push(slides[k]);
          if (op.name === 'texture') tex.push(slides[k]);
        }
      } else if (op.op === 'replace') {
        const s = slides[op.from[0]], had = s.hasAttribute('texture');
        renderSlide(op.from[0], op.source);
        fresh.push(s);
        if (had || s.hasAttribute('texture')) tex.push(s);
      } else if (op.op === 'insert') {
        const s = makeSlide(op.source);
        rule.remove();
        if (op.to < slides.length) slides[op.to].before(s); else slides[slides.length - 1].after(s);
        slides.splice(op.to, 0, s);
        fresh.push(s);
        if (s.hasAttribute('texture')) tex.push(s);
      } else {
        for (const s of slides.splice(op.from[0], op.from[1] - op.from[0] + 1)) { if (s === srcSlide) srcSlide = null; s.remove(); }
      }
    }
    n = slides.length;
    // Texture: the scene learns the new value (texture.js), then the still
    // pictures of the print pages follow.
    for (const s of new Set(tex)) if (s.isConnected) retexture(s, s.getAttribute('texture'));
    if (tex.length) printTextures();
    if (deckScaffold) scaffoldAll();
    else for (const s of fresh) { const k = slides.indexOf(s); if (k >= 0) scaffold(k); }
    renumber();
    analyse();
    decorate();
    restyle();
    const after = selAfter(ops);
    if (after) setRange(after[0], after[1]); else back();
    if (before) flip(before, [...moved, ...fresh.filter(s => before.has(s))]);
    return null;
  }
  // Two sources the page can swap without a reload (bare and texture are
  // rebuilt live; a change of hidden moves the rule, which a reload does).
  function sameSetup(a, b) {
    if (typeof a !== 'string' || !plainSlide(a) || !plainSlide(b)) return false;
    return parseTag(a)?.attrs.get('hidden') === parseTag(b)?.attrs.get('hidden');
  }
  // isPlain, with <slide texture> allowed when texture.js can redo it live.
  const TEXTURE_ATTR = /^(\s*<slide\b(?:[^>"']|"[^"]*"|'[^']*')*?)\s+texture(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?(?=[\s/>])/i;
  const plainSlide = src => isPlain(retexture ? src.replace(TEXTURE_ATTR, '$1') : src);

  // FLIP: First (rects before the change), Last (rects after it), Invert
  // (each moved element is put back with a transform, no transition), Play
  // (the transform is removed under a transition). A slide is shrunk with CSS
  // zoom, and a translate on a zoomed element counts in its own unzoomed px
  // (1920 per slide width) while getBoundingClientRect gives screen px, so the
  // offsets of a slide are divided by its scale; the rule is not zoomed.
  const rects = () => new Map([...slides, rule].map(e => [e, e.getBoundingClientRect()]));
  let flipTimer = null, flipping = [];
  // The brackets hide while the grid glides (html.ax-edit-gliding) and are
  // placed again at the end.
  function endFlip() {
    clearTimeout(flipTimer);
    flipTimer = null;
    const was = flipping.length > 0;
    for (const e of flipping) { e.classList.remove('ax-edit-flip', 'ax-edit-lifted'); e.style.transform = ''; e.style.transition = ''; }
    flipping = [];
    root.classList.remove('ax-edit-gliding');
    if (was) placeBrackets();
  }
  function flip(before, lifted = []) {
    endFlip();
    const scale = cell / 1920;
    for (const [e, a] of before) {
      if (!e.isConnected) continue;   // deleted
      const b = e.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const z = e === rule ? 1 : scale;
      e.style.transition = 'none';
      e.style.transform = `translate(${dx / z}px, ${dy / z}px)`;
      flipping.push(e);
    }
    if (!flipping.length) return;
    root.classList.add('ax-edit-gliding');
    void root.offsetWidth;   // the inverted positions are laid out first
    for (const e of flipping) {
      e.classList.add('ax-edit-flip');
      if (lifted.includes(e)) e.classList.add('ax-edit-lifted');   // the moved slides glide on top
      e.style.transition = '';
      e.style.transform = '';
    }
    flipTimer = setTimeout(endFlip, FLIP_MS + 80);
  }

  // --- Rendering a slide source into its cell --------------------------------
  // The <slide> of source replaces slide i's attributes and content: engine
  // attributes (data-ax-*), engine classes (ax-*) and engine children (class
  // ax-print-* or ax-edit-*) stay, as do the engine's left/top. preview: id and
  // hidden stay as they are (the server still knows the old ones, and the
  // rule does not move while typing). at= becomes left/top/width/height as
  // on load. The caller runs analyse() and decorate().
  function renderSlide(i, source, preview = false) {
    const nu = new DOMParser().parseFromString(source, 'text/html').body.querySelector('slide');
    if (!nu) return false;
    const s = slides[i];
    const keep = preview ? { id: s.getAttribute('id'), hidden: s.getAttribute('hidden') } : {};
    const { left, top } = s.style;
    const own = [...s.classList].filter(c => c.startsWith('ax-'));
    for (const a of [...s.attributes]) if (!a.name.startsWith('data-ax-')) s.removeAttribute(a.name);
    for (const a of nu.attributes) if (a.name !== 'class' && !a.name.startsWith('data-ax-')) s.setAttribute(a.name, a.value);
    if (preview) for (const [k, v] of Object.entries(keep)) { if (v === null) s.removeAttribute(k); else s.setAttribute(k, v); }
    s.className = [...nu.classList, ...own].join(' ');
    Object.assign(s.style, { left, top });
    const engine = c => c.nodeType === 1 && [...c.classList].some(k => k.startsWith('ax-print-') || k.startsWith('ax-edit-'));
    for (const c of [...s.childNodes]) if (!engine(c)) c.remove();
    const first = s.firstChild;
    for (const c of [...nu.childNodes]) s.insertBefore(document.importNode(c, true), first);
    placeAt(s);
    return true;
  }
  // at= becomes left/top/width/height, as on load.
  function placeAt(s) {
    for (const node of s.querySelectorAll('[at]:not(diagram > *)')) {
      const at = parseAt(node.getAttribute('at'));
      if (!at) continue;
      Object.assign(node.style, { left: at.x + 'px', top: at.y + 'px' });
      if (at.w !== undefined) Object.assign(node.style, { width: at.w + 'px', height: at.h + 'px' });
    }
  }
  // A new slide element from a source (insert): parsed, at= placed, a fresh
  // data-ax-index (adopt, deck.js), the pointer handlers. null if no <slide>.
  function makeSlide(source) {
    const nu = new DOMParser().parseFromString(source, 'text/html').body.querySelector('slide');
    if (!nu) return null;
    const s = adopt(document.importNode(nu, true));
    placeAt(s);
    wire(s);
    return s;
  }

  // Warnings for a slide source: not exactly one <slide> block, unknown tags,
  // unknown or misspelt attributes of alexplain's tags (as checkDeck in warn.js).
  function lint(text) {
    if (splitBlocks(text).length !== 1) return ['the field must hold exactly one <slide>...</slide>'];
    const s = new DOMParser().parseFromString(text, 'text/html').body.querySelector('slide');
    if (!s) return ['no <slide> found'];
    const names = Object.keys(TAGS), out = [];
    for (const node of [s, ...s.querySelectorAll('*')]) {
      const tag = node.localName;
      if (node instanceof HTMLUnknownElement && !names.includes(tag)) {
        const near = closest(tag, names);
        out.push(`unknown tag <${tag}>` + (near ? ` (did you mean <${near}>?)` : ''));
        continue;
      }
      out.push(...checkAttrs(tag, [...node.attributes].map(a => [a.name, a.value])));
      const kind = (tag === 'img' || tag === 'demo') && placeholderKind(node.getAttribute('src'));
      if (kind) out.push(placeholderWarning(kind, node.getAttribute('src')));
    }
    return [...new Set(out)];
  }

  // --- Server ----------------------------------------------------------------
  // ids are read from the DOM again, so a test can check what was sent.
  const order = () => slides.map(s => s.id || '');
  function post(ops) {
    return fetch(ENDPOINT, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: location.pathname, ...(rev ? { rev } : {}), slides: order(), ops }),
    });
  }
  function take(data, countChanges = false) {
    if (typeof data?.rev !== 'string') return;
    rev = data.rev;
    deckTag = typeof data.deck === 'string' ? data.deck : null;
    sources = Array.isArray(data.slides) ? data.slides.map(s => String(s.source)) : [];
    if (!countChanges && sources.length !== n) console.error(`alexplain ?edit: the server knows ${sources.length} slides, the page ${n}`);
  }
  const canWrite = () => writable && !stale && rev !== null;
  function setStale(text) {
    stale = true;
    say(text || 'The file changed on disk: reload the page.', 'error');
    root.classList.add('ax-edit-stale');
    enable();
  }
  // The reload after a change the page cannot show live. The selection
  // comes back from sessionStorage (also for a backup slide, which has no hash).
  function reload(a = anchor, f = selected) {
    sessionStorage.setItem(SEL_KEY + location.pathname, JSON.stringify({ a, f }));
    sessionStorage.setItem(SCROLL_KEY + location.pathname, String(window.scrollY));
    saveHist();
    location.reload();
  }
  // Posts ops, takes the new state, then apply(data, oldSources) (may return
  // 'reload') or, with reload: true, reloads the page (with the selection
  // sel = [anchor, focus] if given). One write at a time (queue). Promise of
  // the answer ({ ok: false, message } on failure). The panel is refilled
  // afterwards, so a refused change shows the old value again.
  // History: unless record is false (undo, redo), a write that changed the
  // file goes onto the undo list with its inverse, computed before the post
  // from the state the ops start from. done(data, beforeRev) runs after a
  // success, before apply or the reload.
  function run(ops, { apply: then = null, reload: again = false, sel = null, record = true, done = null } = {}) {
    const job = queue.then(async () => {
      if (!canWrite()) {
        const text = stale ? 'Reload the page first.' : 'Read-only: editing needs serve.py.';
        say(text, stale ? 'error' : 'warn');
        fillDeck();
        fillSlide();
        return { ok: false, message: text };
      }
      busy = true;
      root.classList.add('ax-edit-busy');
      say('Saving ...');
      let wait = 0, data = {};
      const beforeRev = rev, old = sources.slice();
      let inv = null;
      if (record) {
        const dAttrs = deckAttrs();
        try {
          inv = inverse(ops, { sources: old, attr: (i, name) => attrOf(i, name), deckAttr: name => dAttrs.get(name) ?? null });
        } catch (e) { console.error(e); }
      }
      try {
        const res = await post(ops);
        data = await res.json().catch(() => ({}));
        if (res.status === 409) { setStale(data.message); data.ok = false; }
        else if (res.ok && data.ok) {
          take(data, ops.some(o => o.op === 'insert' || o.op === 'delete'));
          say(data.message || 'Saved.', 'ok');
          if (inv && rev !== beforeRev) { hist = pushEntry(hist, { beforeRev, afterRev: rev, ops, inverse: inv }); saveHist(); }
          if (done) done(data, beforeRev);
          let how = again ? 'reload' : null;
          try { if (!how && then) how = then(data, old); } catch (e) { console.error(e); how = 'reload'; }
          if (how === 'reload') { if (sel) reload(sel[0], sel[1]); else reload(); return data; }
          wait = flipping.length ? FLIP_MS + 80 : 0;   // no new drag while the grid is still moving
        } else {
          data.ok = false;
          say(data.message || `Server error ${res.status}.`, 'error');
        }
      } catch (e) {
        data = { ok: false, message: `Could not reach the server: ${e.message}` };
        say(data.message, 'error');
      }
      fillDeck();
      fillSlide();
      fillSource();
      await new Promise(r => setTimeout(r, wait));
      busy = false;
      root.classList.remove('ax-edit-busy');
      return data;
    });
    queue = job.catch(() => {});
    return job;
  }

  // --- Panel: values and writes ----------------------------------------------
  // Attributes of the <deck> tag (true for a bare one), from the server's tag
  // text or, without a server, from the page.
  function deckAttrs() {
    if (deckTag) return parseTag(deckTag)?.attrs || new Map();
    return new Map([...(deckEl?.attributes || [])].map(a => [a.name, a.value === '' ? true : a.value]));
  }
  // Attributes of slide i's tag, from its source (from the page without a server).
  function slideAttrs(i) {
    if (sources[i] !== undefined) return parseTag(sources[i])?.attrs || new Map();
    return new Map([...slides[i].attributes].filter(a => !a.name.startsWith('data-ax-') && a.name !== 'class')
      .map(a => [a.name, a.value === '' ? true : a.value]));
  }
  // One attribute of slide i before a write: true (bare), a string or null.
  const attrOf = (i, name) => { const v = slideAttrs(i).get(name); return v === undefined ? null : v; };
  const str = v => (typeof v === 'string' ? v : '');
  // The T cycle as deck.js reads it: themes (default "dark light"), the
  // start theme (theme) first.
  function themeList(attrs) {
    const list = (typeof attrs.get('themes') === 'string' ? attrs.get('themes') : 'dark light').split(/\s+/).filter(Boolean);
    const start = str(attrs.get('theme'));
    return start ? [start, ...list.filter(t => t !== start)] : list;
  }

  function fillDeck() {
    const a = deckAttrs();
    const list = themeList(a);
    for (const t of THEMES) {
      const c = themeChecks[t];
      c.checked = list.includes(t);
      c.parentNode.querySelector('.ax-edit-start')?.remove();
      if (t === THEMES.find(x => list.includes(x))) c.parentNode.append(el('span', 'ax-edit-start', 'start'));
    }
    fillSkin();
    setField(fFooter, str(a.get('footer')));
    fProgress.checked = a.has('progress');
    setField(fSpeed, str(a.get('speed')));
    fFont.set(a.get('font') === 'serif' ? 'serif' : 'Inter');
  }
  // The Skin row: the select on the skin in view (its options rebuilt only
  // when the list changes), Write to deck on while the view is not the file's
  // skin and the server can write, the file's skin named while they differ.
  const skinNowChoice = () => skinChoice({ file: str(deckAttrs().get('skin')), view: skinNow(), cycle: skinList() });
  function fillSkin() {
    const c = skinNowChoice();
    const have = [...fSkin.options].map(o => o.value + '=' + o.textContent).join('|');
    if (have !== c.options.map(o => o.value + '=' + o.label).join('|')) fSkin.replaceChildren(...c.options.map(o => new Option(o.label, o.value)));
    fSkin.value = c.value;
    wSkin.disabled = !canWrite() || !c.differs;
    wSkin.classList.toggle('ax-on', c.differs);
    skinFile.hidden = !c.differs;
    skinFile.textContent = c.differs ? 'In the file: ' + c.fileLabel : '';
    skinBox.classList.toggle('ax-edit-skin-differs', c.differs);
  }
  // Write to deck: the skin in view into <deck skin> (slate removes the
  // attribute). liveApply sets the attribute and calls setSkin with the same
  // skin, which stores it for a reload with the new attribute: the preview is
  // then simply the file's skin again.
  function writeSkin() {
    const c = skinNowChoice();
    if (!c.differs) { fillSkin(); return Promise.resolve({ ok: false, message: 'The file has this skin already.' }); }
    return writeDeck('skin', c.write);
  }
  // The selected slide, or the common values of a selected range: a mixed
  // segment shows no pressed button, a mixed switch is off and dimmed.
  function fillSlide() {
    const [lo, hi] = range(), i = selected, multi = hi > lo;
    const all = [];
    for (let k = lo; k <= hi; k++) all.push(slideAttrs(k));
    const common = f => { const v = f(all[0]); return all.every(a => f(a) === v) ? v : null; };
    slideSec.t.textContent = multi ? `Slides ${lo + 1}-${hi + 1} (${hi - lo + 1} selected)`
      : `Slide ${i + 1}` + (ids[i] ? ` · #${ids[i]}` : '') + (hidden[i] ? ' · backup' : '');
    setField(fId, multi ? '' : ids[i] || '');
    fTr.set(common(a => str(a.get('transition')) || 'auto'));
    fLayout.set(common(a => str(a.get('layout')) || 'auto'));
    const tex = common(a => { const t = a.get('texture'); return t === undefined ? 'none' : t === true || t === '' ? 'theme' : t; });
    const custom = tex !== null && !['none', 'theme', 'accent', 'neutral'].includes(tex);
    fTex.set(tex);
    texNote.textContent = custom ? 'custom: ' + tex : '';
    const bare = common(a => a.has('bare'));
    fBare.checked = bare === true;
    fBare.classList.toggle('ax-edit-mixed', bare === null);
    const back = all.every((_, k) => hidden[lo + k]) ? true : all.every((_, k) => !hidden[lo + k]) ? false : null;
    fBackup.checked = back === true;
    fBackup.classList.toggle('ax-edit-mixed', back === null);
    fId.disabled = !canWrite() || multi;
  }

  // Themes: always written in the fixed order dark, light (the first
  // checked one is the start theme, so a first write normalises the file);
  // the last one cannot go. theme= is dropped.
  function writeThemes(changed) {
    const a = deckAttrs();
    const next = THEMES.filter(t => themeChecks[t].checked);
    if (!next.length) {
      themeChecks[changed].checked = true;
      say('At least one theme.', 'warn');
      return Promise.resolve({ ok: false, message: 'At least one theme.' });
    }
    const ops = [{ op: 'set-attr', target: 'deck', name: 'themes', value: next.join(' ') }];
    if (a.has('theme')) ops.push({ op: 'set-attr', target: 'deck', name: 'theme', value: false });
    return run(ops, { apply: () => {
      themes.splice(0, themes.length, ...next);
      if (setTheme && !themes.includes(root.dataset.axTheme)) setTheme(themes[0]);
    } });
  }
  // Footer and progress rebuild the print scaffolds, font switches the CSS,
  // speed is only written (liveApply).
  const writeDeck = (name, value) => {
    const ops = [{ op: 'set-attr', target: 'deck', name, value }];
    return run(ops, { apply: (data, old) => liveApply(ops, old) });
  };
  commitOn(fFooter, v => writeDeck('footer', v === '' ? false : v));
  commitOn(fSpeed, v => {
    if (v !== '' && !(Number(v) > 0)) { say('Speed: a number of ms above 0.', 'warn'); fillDeck(); return; }
    writeDeck('speed', v === '' ? false : String(Number(v)));
  });
  fProgress.addEventListener('change', () => { fProgress.blur(); writeDeck('progress', fProgress.checked); });
  fFont.pick(v => writeDeck('font', v === 'serif' ? 'serif' : false));

  // Slide attributes. An unsaved source field is saved first.
  const setAttrOn = (s, name, value) => (value === false ? s.removeAttribute(name) : s.setAttribute(name, value === true ? '' : value));
  // One set-attr over the whole selection (id: a single slide only);
  // liveApply decides between live and reload.
  async function writeSlide(name, value) {
    if (!(await flush())) { fillSlide(); return { ok: false }; }
    const [lo, hi] = range();
    if (name === 'id' && hi > lo) return { ok: false };
    const ops = [{ op: 'set-attr', from: [lo, hi], name, value }];
    return run(ops, { apply: (data, old) => liveApply(ops, old) });
  }
  commitOn(fId, v => writeSlide('id', v === '' ? false : v));
  fTr.pick(v => writeSlide('transition', v === 'auto' ? false : v));
  fLayout.pick(v => writeSlide('layout', v === 'auto' ? false : v));
  fTex.pick(v => writeSlide('texture', v === 'none' ? false : v === 'theme' ? true : v));
  fBare.addEventListener('change', () => { fBare.blur(); writeSlide('bare', fBare.checked); });
  // Backup: the same as a drop at the rule, so the slide also moves there.
  fBackup.addEventListener('change', async () => {
    fBackup.blur();
    if (!(await flush())) { fillSlide(); return; }
    const [lo, hi] = range();
    const p = drop({ from: lo, to: hi }, L, fBackup.checked);
    if (p.noop) { fillSlide(); return; }
    commitDrop(p);
  });

  // --- Source field ------------------------------------------------------------
  // srcSlide: the slide element the field belongs to (its index changes with a
  // move). base: the saved text the field was filled with (undefined without
  // a server); the field is dirty when its text differs from it. A change by
  // the server (set-attr) refills a field that is not dirty. previewed: the
  // cell shows the unsaved text.
  let srcSlide = null, base = undefined, previewed = false, previewTimer = null, srcIndent = '', srcEol = '\n', shown = '';
  const srcIndex = () => slides.indexOf(srcSlide);
  const saved = () => base;
  // The file indents every line of a block but the first (which starts at
  // <slide); the field shows the block without that common indent and puts
  // it back on the way out, so the file keeps its layout. Lines are soft
  // wrapped in the field (CSS), nothing is inserted into the text. A CRLF
  // file keeps its CRLF: the textarea turns every line break into \n, the
  // way out puts the file's line break back. shown is the field's text right
  // after filling (as the textarea gives it back); while the field still
  // holds it, it stands for base unchanged (also a line of only spaces).
  const indentOf = s => {
    const lines = s.split('\n').slice(1).filter(l => l.trim());
    if (!lines.length) return '';
    let ind = lines[0].match(/^[ \t]*/)[0];
    for (const l of lines) while (ind && !l.startsWith(ind)) ind = ind.slice(0, -1);
    return ind;
  };
  const fromFile = (s, ind) => s.split(/\r?\n/).map((l, i) => (i && l.startsWith(ind) ? l.slice(ind.length) : l)).join('\n');
  const toFile = (s, ind, eol) => s.split('\n').map((l, i) => (i && l.trim() ? ind + l : l)).join(eol);
  const fieldText = () => (base !== undefined && src.value === shown ? base : toFile(src.value, srcIndent, srcEol));
  const dirty = () => srcSlide !== null && base !== undefined && fieldText() !== base;
  // With several slides selected the field is gone (srcSlide null).
  function fillSource(force = false) {
    const [lo, hi] = range();
    const s = hi > lo ? null : slides[selected];
    if (!force && s === srcSlide && dirty()) return;
    if (previewed && srcSlide && srcSlide !== s) restorePreview();
    srcSlide = s;
    base = s ? sources[selected] : undefined;
    srcIndent = base === undefined ? '' : indentOf(base);
    srcEol = base?.includes('\r\n') ? '\r\n' : '\n';
    src.value = base === undefined ? '' : fromFile(base, srcIndent);
    shown = src.value;
    previewed = false;
    srcState();
  }
  // Note, hint and lint for the field's current text.
  function srcState() {
    const d = dirty();
    unsaved.hidden = !d;
    srcNote.querySelector('.ax-edit-src-sep').hidden = !d;
    srcNote.hidden = !canWrite();
    const text = fieldText(), old = saved();
    const [lo, hi] = range();
    if (hi > lo) {
      srcHint.textContent = `${hi - lo + 1} slides selected, pick one to edit its source`;
      srcHint.hidden = false;
      src.hidden = true;
      srcNote.hidden = true;
      lintLine.hidden = true;
      return;
    }
    if (old === undefined) {
      srcHint.textContent = answered && !writable ? 'The source needs serve.py.' : '';
      srcHint.hidden = !srcHint.textContent;
      src.hidden = !writable;
      lintLine.hidden = true;
      return;
    }
    src.hidden = false;
    const plain = isPlain(old) && isPlain(text);
    srcHint.textContent = plain ? '' : plainSlide(old) && plainSlide(text) ? 'preview after save' : 'preview after save (this slide needs a reload)';
    srcHint.hidden = plain;
    const warns = lint(text);
    lintText.textContent = warns.join('\n');
    lintLine.hidden = !warns.length;
  }
  // The saved text back into the cell after a preview.
  function restorePreview() {
    const i = srcIndex();
    previewed = false;
    if (i < 0 || sources[i] === undefined || !isPlain(sources[i])) return;
    renderSlide(i, sources[i], true);
    analyse();
    decorate();
    restyle();
  }
  function preview() {
    clearTimeout(previewTimer);
    previewTimer = null;
    const i = srcIndex(), old = saved(), text = fieldText();
    srcState();
    if (i < 0 || old === undefined) return;
    if (text === old) { if (previewed) restorePreview(); return; }
    if (!isPlain(old) || !isPlain(text)) { if (previewed) restorePreview(); return; }
    if (splitBlocks(text).length !== 1) return;   // half typed: the last preview stays
    if (renderSlide(i, text, true)) { previewed = true; analyse(); decorate(); restyle(); }
  }
  // Ctrl+Z with unsaved text: back to the saved text, the cell too.
  function revert() {
    clearTimeout(previewTimer);
    const old = saved();
    if (old === undefined) return;
    src.value = fromFile(old, srcIndent);
    shown = src.value;
    if (previewed) restorePreview();
    srcState();
  }
  // Ctrl+S: writes the field. A plain slide is rendered live, anything else
  // (or a change of bare, hidden or texture, which the engine sets up on
  // load) reloads. Promise of success; true when there is nothing to save.
  async function save() {
    if (!dirty()) return true;
    clearTimeout(previewTimer);
    const s = srcSlide, i = srcIndex(), old = saved();
    const data = await run([{ op: 'replace', from: [i, i], source: fieldText() }], { apply: (d, before) => {
      const k = slides.indexOf(s);
      const how = liveApply([{ op: 'replace', from: [k, k], source: sources[k] }], before);
      if (how) return how;
      previewed = false;
      select(slides.indexOf(s), false);
      fillSource(true);
    } });
    return !!data?.ok;
  }
  const flush = () => (dirty() ? save() : Promise.resolve(true));

  // --- Actions on the selection ------------------------------------------------
  // Insert and delete are applied live for plain slides (liveApply); the
  // others reload, with the selection passed along (sel).
  // Del: the selection to the backup, as a drop below the rule.
  async function backupSel() {
    if (!(await flush())) return null;
    const [lo, hi] = range();
    const p = drop({ from: lo, to: hi }, L, true);
    if (p.noop) { say('Already in the backup.'); return null; }
    return commitDrop(p);
  }
  // Shift+Del, the Delete button: out of the file. Then the slide now at lo.
  async function removeSel() {
    if (!(await flush())) return null;
    const [lo, hi] = range();
    if (hi - lo + 1 >= n) { say('Not every slide: at least one has to stay.', 'warn'); return null; }
    const at = Math.min(lo, n - (hi - lo + 1) - 1);
    const ops = [{ op: 'delete', from: [lo, hi] }];
    return run(ops, { sel: [at, at], apply: (data, old) => liveApply(ops, old) });
  }
  // Inserts sources after the selection, then selects them.
  function insertAfter(list) {
    const k = range()[1] + 1;
    const ops = list.map((source, m) => ({ op: 'insert', to: k + m, source }));
    return run(ops, { sel: [k, k + list.length - 1], apply: (data, old) => liveApply(ops, old) });
  }
  // Ctrl+D: copies of the selection without their ids.
  async function duplicate() {
    if (!(await flush())) return null;
    const [lo, hi] = range();
    if (!sources.length) return run([]);   // says why it cannot
    return insertAfter(sources.slice(lo, hi + 1).map(stripId));
  }
  // N: a new slide after the selection, from the first template (Text).
  const newAfter = () => newFrom(TEMPLATES[0].id);
  // A new slide from template id after the selection (the chooser).
  async function newFrom(id) {
    const t = templateById(id);
    if (!t) { say(`No template "${id}".`, 'warn'); return { ok: false, message: `No template "${id}".` }; }
    if (!(await flush())) return null;
    return insertAfter([templateSource(t)]);
  }
  // The text Ctrl+C copies: the sources of the selection, a blank line between.
  const copyText = () => { const [lo, hi] = range(); return sources.slice(lo, hi + 1).join('\n\n'); };
  async function copy() {
    if (!sources.length) { say('Copying needs serve.py.', 'warn'); return false; }
    const [lo, hi] = range();
    try {
      await navigator.clipboard.writeText(copyText());
      say(`Copied ${hi - lo + 1} ${hi > lo ? 'slides' : 'slide'}.`, 'ok');
      return true;
    } catch (e) { say(`Could not copy: ${e.message}`, 'error'); return false; }
  }
  async function cut() { return (await copy()) ? removeSel() : null; }
  // Ctrl+V: the <slide> blocks of text after the selection. Ids from the
  // clipboard stay unless the deck (or an earlier block) already has them.
  async function pasteText(text) {
    const blocks = splitBlocks(String(text ?? ''));
    if (!blocks.length) { say('Clipboard holds no <slide> blocks.', 'warn'); return { ok: false }; }
    if (!(await flush())) return { ok: false };
    const taken = new Set(ids.filter(Boolean));
    const list = blocks.map(b => {
      const id = parseTag(b)?.attrs.get('id');
      if (typeof id !== 'string' || !id) return b;
      if (taken.has(id)) return stripId(b);
      taken.add(id);
      return b;
    });
    return insertAfter(list);
  }
  async function paste() {
    let text;
    try { text = await navigator.clipboard.readText(); } catch (e) { say(`Could not read the clipboard: ${e.message}`, 'error'); return null; }
    return pasteText(text);
  }

  // --- Undo and redo -------------------------------------------------------------
  // The entry's inverse (undo) or its ops (redo), applied live where
  // liveApply can, else with a reload. The revisions of the neighbouring
  // entries follow the new rev, so the history stays usable when an inverse
  // gives the same slides with different bytes.
  async function undo() {
    if (dirty()) { revert(); return { ok: true, message: 'Source field reverted.' }; }
    const r = undoEntry(hist, rev);
    if (!r) { say('Nothing to undo.'); return { ok: false, message: 'Nothing to undo.' }; }
    return travel(r, r.entry.inverse, 'Undone', h => {
      const rd = h.redo, u = h.undo;
      rd[rd.length - 1] = { ...rd[rd.length - 1], beforeRev: rev };
      if (u.length) u[u.length - 1] = { ...u[u.length - 1], afterRev: rev };
    });
  }
  async function redo() {
    if (dirty()) { say('Save or revert the source field first.', 'warn'); return { ok: false }; }
    const r = redoEntry(hist, rev);
    if (!r) { say('Nothing to redo.'); return { ok: false, message: 'Nothing to redo.' }; }
    return travel(r, r.entry.ops, 'Redone', h => {
      const u = h.undo, rd = h.redo;
      u[u.length - 1] = { ...u[u.length - 1], afterRev: rev };
      if (rd.length) rd[rd.length - 1] = { ...rd[rd.length - 1], beforeRev: rev };
    });
  }
  function travel(r, ops, word, fix) {
    return run(ops, {
      record: false, sel: selAfter(ops),
      done: data => {
        hist = { undo: r.h.undo.slice(), redo: r.h.redo.slice() };
        fix(hist);
        saveHist();
        say(`${word}: ${data.message || ''}`.trim(), 'ok');
      },
      apply: (data, old) => liveApply(ops, old),
    });
  }
  // Selection after ops that reload: the inserted slides, else the slide at
  // the first deleted index, else the selection as it is.
  function selAfter(ops) {
    const ins = ops.filter(o => o.op === 'insert').map(o => o.to);
    if (ins.length) return [Math.min(...ins), Math.max(...ins)];
    const del = ops.find(o => o.op === 'delete');
    if (del) return [del.from[0], del.from[0]];
    return null;
  }
  src.addEventListener('input', () => {
    srcState();
    clearTimeout(previewTimer);
    previewTimer = setTimeout(preview, PREVIEW_MS);
  });
  src.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !src.readOnly) {
      e.preventDefault();
      src.setRangeText('  ', src.selectionStart, src.selectionEnd, 'end');
      src.dispatchEvent(new Event('input'));
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && dirty()) {
      e.preventDefault();
      revert();
    }
  });

  // Controls on only with a writable server and no 409.
  function enable() {
    const on = canWrite();
    for (const c of controls) { if (c === src) c.readOnly = !on; else c.disabled = !on; }
    fId.disabled = !on || range()[1] > range()[0];
    fillSkin();
    srcState();
  }

  fillDeck();
  fillSlide();
  enable();

  const ready = fetch(ENDPOINT + '?file=' + encodeURIComponent(location.pathname), { headers: { Accept: 'application/json' } })
    .then(r => (r.ok ? r.json() : { writable: false }))
    .catch(() => ({ writable: false }))
    .then(data => {
      answered = true;
      writable = data?.writable === true;
      let note = data?.message || '';
      if (writable && !(Number(data.version) >= PROTOCOL && typeof data.rev === 'string')) {
        writable = false;
        note = 'serve.py is older than the engine: update it.';
      }
      if (writable) {
        take(data);
        let stored = null;
        try { stored = JSON.parse(sessionStorage.getItem(HIST_KEY + location.pathname)); } catch { stored = null; }
        const okH = stored && Array.isArray(stored.undo) && Array.isArray(stored.redo);
        hist = pruneHistory(okH ? stored : { undo: [], redo: [] }, rev);
        saveHist();
      }
      state.textContent = writable ? '' : 'Read-only: editing needs serve.py';
      state.hidden = writable;
      state.dataset.kind = writable ? '' : 'warn';
      root.classList.toggle('ax-edit-writable', writable);
      if (note) say(note, writable ? '' : 'warn');
      fillDeck();
      fillSlide();
      fillSource(true);
      enable();
      return writable;
    });

  return {
    get order() { return order(); },
    get hidden() { return hidden.slice(); },
    get rule() { return L; },
    get links() { return links; },
    get chains() { return chains; },
    get selected() { return selected; },
    get selection() { return range(); },
    get history() { return { undo: hist.undo.length, redo: hist.redo.length }; },
    get writable() { return writable; },
    get rev() { return rev; },
    get deck() { return deckTag; },
    get sources() { return sources.slice(); },
    // Waits until no write is queued any more, also for writes that a
    // finished one starts (a set-attr after saving the source field first).
    get idle() {
      return (async () => {
        let q;
        do { q = queue; await q; await new Promise(r => setTimeout(r, 0)); } while (q !== queue);
      })();
    },
    ready,
    select: (i, scroll = true, opts = {}) => choose(i, scroll, opts),
    extend: i => choose(i, true, { shift: true }),
    undo, redo, duplicate, newAfter, newFrom, copyText, pasteText,
    templates: TEMPLATES.map(({ id, label }) => ({ id, label })),
    chooser(open) { if (open) openChooser(); else closeChooser(); return tplOpen(); },
    backup: backupSel, remove: removeSel,
    plan, drop, opsFor, post, run,
    source: i => sources[i] ?? null,
    async setSource(i, text) {
      if (!(await choose(i))) return false;
      src.value = fromFile(text, srcIndent);   // text as it would stand in the file
      preview();
      return true;
    },
    save,
    section(name, open) {
      const d = sections[name];
      if (!d) return false;
      d.open = !!open;
      localStorage.setItem(SEC_KEY + name, d.open ? '1' : '0');
      return true;
    },
  };
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
