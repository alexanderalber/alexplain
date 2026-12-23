// <diagram>: boxes on a grid and arrows between them, explicit coordinates,
// no auto-layout. Boxes stay HTML (any content, theme colours through CSS),
// arrow lines go into an SVG underneath, arrow labels are the <arrow>
// elements themselves. The geometry lives in core/diagram.js.
import { parseGrid, parseCells, parseEnd, parseVia, parseBend, layoutDiagram, arrowPaths, makeDiagramBlend, boxKeys, arrowKeys } from './core/diagram.js';
import { parseDots, pathDots, diagramWalk, walkMove } from './core/diagram.js';
import { mixColor, standInSides } from './core/morph.js';
import { lerp } from './core/tween.js';
import { MIX, snapshot, makeClone, slideContext, contextSwitch } from './ghost.js';
import { warn } from './warn.js';
import { snapOf, snapKey } from './snap.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const diagrams = new WeakMap();

export function setupDiagrams(deck) {
  const list = [...deck.querySelectorAll('slide diagram')].map(el => {
    const d = new Diagram(el);
    diagrams.set(el, d);
    return d;
  });
  // Label sizes change once the fonts are in.
  document.fonts?.ready.then(() => { for (const d of list) d.draw(true); });
  return {
    // Cheap when nothing changed; slides far from the camera are skipped.
    refresh() { for (const d of list) d.draw(); },
  };
}

class Diagram {
  constructor(el) {
    this.el = el;
    this.boxes = [...el.querySelectorAll(':scope > box')];
    this.arrows = [...el.querySelectorAll(':scope > arrow')];
    const boxes = this.boxes.map(boxSpec), arrows = this.arrows.map(arrowSpec);
    this.boxKeys = boxKeys(boxes);
    this.arrowKeys = arrowKeys(arrows);
    this.dots = this.arrows.map(a => {
      const dots = parseDots(a.getAttribute('dots'));
      if (!dots) warn('<arrow dots>: give positions from 0 to 1, for example "0.2 0.5"', a);
      return dots || [];
    });
    const walk = diagramWalk(el.getAttribute('walk'), el.getAttribute('tape'), el.getAttribute('step'), boxes, arrows);
    if (walk?.error) warn('<diagram walk>: ' + walk.error, el);
    else if (walk) {
      this.walk = walk;
      this.boxes[this.boxKeys.indexOf(walk.here)].setAttribute('data-ax-here', '');
      this.tape = document.createElement('div');
      this.tape.className = 'ax-tape';
      for (const [i, text] of walk.cells.entries()) {
        const cell = document.createElement('span');
        cell.textContent = text;
        if (i < walk.step) cell.className = 'ax-read';
        if (i + 1 === walk.step) cell.setAttribute('aria-current', 'step');
        this.tape.append(cell);
      }
      el.append(this.tape);
    }
    for (const a of this.arrows) if (!a.textContent.trim() && !a.children.length) a.classList.add('ax-empty');
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.setAttribute('class', 'ax-diagram-lines');
    el.prepend(this.svg);
    this.drawnKey = '';
    for (const b of this.boxes) if (!parseCells(b.getAttribute('at'))) warn(`<box> without a valid at= (${b.textContent.trim() || b.getAttribute('name')})`, b);
    this.warned = new Set();
  }

  // Layout for the current size, or null while the slide is not rendered.
  measure() {
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    if (!w || !h) return null;
    const sizes = this.arrows.map(a => (a.classList.contains('ax-empty') ? null : { w: a.offsetWidth, h: a.offsetHeight }));
    const snap = snapOf(this.el);
    const key = `${w}x${h}:${sizes.map(s => (s ? s.w + 'x' + s.h : '-')).join(',')}:${snapKey(snap)}`;
    if (this.layout && this.sizeKey === key) return this.layout;
    const spec = {
      grid: parseGrid(this.el.getAttribute('grid')),
      boxes: this.boxes.map(boxSpec),
      arrows: this.arrows.map((a, i) => ({ ...arrowSpec(a), label: sizes[i] })),
    };
    this.layout = layoutDiagram(spec, { w, h: this.tape ? Math.max(1, h - 110) : h }, { snap });
    if (this.tape && !this.warned.has(this.tape) && (this.tape.offsetWidth > w || h <= 110)) {
      this.warned.add(this.tape);
      warn('<diagram tape>: too little space, use shorter entries or a larger diagram', this.el);
    }
    this.sizeKey = key;
    return this.layout;
  }

  draw(force = false) {
    if (this.el.closest('slide')?.classList.contains('ax-far')) return;
    const L = this.measure();
    if (!L || (!force && this.drawnKey === this.sizeKey)) return;
    this.drawnKey = this.sizeKey;
    this.boxes.forEach((b, i) => {
      const r = L.boxes.get(this.boxKeys[i]);
      b.style.display = r ? '' : 'none';
      if (r) Object.assign(b.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    });
    const byIndex = new Map(L.arrows.map(a => [a.index, a]));
    this.arrows.forEach((el, i) => {
      const a = byIndex.get(i);
      if (!a && !this.warned.has(el)) {
        this.warned.add(el);
        warn(`<arrow from="${el.getAttribute('from')}" to="${el.getAttribute('to')}">: no box with this name and no grid point`, el);
      }
      el.style.visibility = a?.at ? '' : 'hidden';
      if (a?.at) Object.assign(el.style, { left: a.at.x + 'px', top: a.at.y + 'px' });
    });
    const out = [];
    if (this.el.hasAttribute('show-grid')) out.push(gridMarkup(L));
    for (const a of L.arrows) out.push(arrowMarkup(a.points, this.arrows[a.index], stroke(this.el)));
    for (const a of L.arrows) out.push(dotMarkup(a.points, this.dots[a.index]));
    this.svg.innerHTML = out.join('');
  }
}

// The text of a box, by which a box without a name is recognised. A formula
// counts by its source, typeset or not (KaTeX replaces the text of a <tex>
// after the diagram is set up), whatever its line breaks.
function boxText(b) {
  if (!b.querySelector('tex')) return b.textContent.trim();
  const c = b.cloneNode(true);
  for (const t of c.querySelectorAll('tex')) t.textContent = (t.getAttribute('data-ax-tex') ?? t.textContent).replace(/\s+/g, ' ').trim();
  return c.textContent.trim();
}

function boxSpec(b) {
  return { name: b.getAttribute('name') || '', text: boxText(b), cells: parseCells(b.getAttribute('at')), shape: b.getAttribute('shape') || 'rect' };
}

function arrowSpec(a) {
  return { from: parseEnd(a.getAttribute('from')), to: parseEnd(a.getAttribute('to')), via: parseVia(a.getAttribute('via')), route: a.getAttribute('route') || 'straight',
    bend: parseBend(a.getAttribute('bend')) || 0, loop: (a.getAttribute('loop') || '').trim(),
    head: a.getAttribute('head') || 'end', flip: a.hasAttribute('flip') };
}

function stroke(el) {
  return parseFloat(getComputedStyle(el).getPropertyValue('--ax-stroke')) || 4;
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function dotMarkup(points, fractions, opacity = 1) {
  return pathDots(points, fractions).map(p =>
    `<circle class="ax-path-dot" cx="${p.x}" cy="${p.y}" r="15" opacity="${opacity}"/>`).join('');
}

// One arrow as an SVG group. The group takes the classes of the <arrow>
// (accent) and its colour is currentColor, so line and head follow the theme.
function arrowMarkup(points, el, w, style = '') {
  const { line, heads } = arrowPaths(points, el.getAttribute('head') || 'end', 6 * w);
  const cls = ['ax-arrow', ...el.classList].filter(c => c !== 'ax-empty').join(' ');
  const dash = el.hasAttribute('dashed') ? ` stroke-dasharray="${2.5 * w} ${2 * w}"` : '';
  return `<g class="${esc(cls)}"${style}><path class="ax-arrow-line" d="${line}"${dash}/>` +
    heads.map(d => `<path class="ax-arrow-head" d="${d}"/>`).join('') + '</g>';
}

// show-grid: cell lines and their numbers, for placing boxes while writing.
function gridMarkup(L) {
  const { grid, unit: u, origin: o } = L, out = [];
  for (let i = 0; i <= grid.cols; i++) {
    out.push(`<path d="M${o.x + i * u} ${o.y}v${grid.rows * u}"/>`);
    if (i < grid.cols) out.push(`<text x="${o.x + i * u + 6}" y="${o.y - 8}">${i}</text>`);
  }
  for (let j = 0; j <= grid.rows; j++) {
    out.push(`<path d="M${o.x} ${o.y + j * u}h${grid.cols * u}"/>`);
    if (j < grid.rows) out.push(`<text x="${o.x - 8}" y="${o.y + j * u + 30}" text-anchor="end">${j}</text>`);
  }
  return `<g class="ax-diagram-grid">${out.join('')}</g>`;
}

// --- Morph ------------------------------------------------------------------

// Stand-in for a pair of <diagram> elements with the same morph name. A, B:
// their boxes in world coordinates. Boxes pair up by name (else by text),
// arrows by their ends. Returns null when a side is not laid out.
export function prepareDiagramMorph(a, b, A, B, overlay) {
  const da = diagrams.get(a), db = diagrams.get(b);
  if (!da || !db) return null;
  const La = da.measure(), Lb = db.measure();
  if (!La || !Lb) return null;
  const U = { x: Math.min(A.x, B.x), y: Math.min(A.y, B.y) };
  U.w = Math.max(A.x + A.w, B.x + B.w) - U.x;
  U.h = Math.max(A.y + A.h, B.y + B.h) - U.y;
  const box = document.createElement('div');
  box.className = 'ax-diagram-morph';
  Object.assign(box.style, { left: U.x + 'px', top: U.y + 'px', width: U.w + 'px', height: U.h + 'px' });
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('class', 'ax-diagram-lines');
  box.append(svg);
  overlay.append(box);
  const blend = makeDiagramBlend(La, Lb, { x: A.x - U.x, y: A.y - U.y }, { x: B.x - U.x, y: B.y - U.y });
  const w = stroke(a);

  // Ghosts for boxes and arrow labels, made once, positioned every frame.
  const byKey = (keys, list) => new Map(keys.map((k, i) => [k, list[i]]));
  const boxEls = [byKey(da.boxKeys, da.boxes), byKey(db.boxKeys, db.boxes)];
  const arrowEls = [byKey(da.arrowKeys, da.arrows), byKey(db.arrowKeys, db.arrows)];
  const ghosts = new Map();
  function ghostsFor(kind, key, ea, eb) {
    const id = kind + key;
    if (!ghosts.has(id)) {
      const sa = ea && snapshot(ea), sb = eb && snapshot(eb);
      const same = ea && eb && ea.innerHTML === eb.innerHTML;
      // <box double> on one side only: the ring is CSS on the attribute, not
      // a blended style, so the stand-in carries the attribute and fades the
      // ring through --ax-ring (1: it comes, -1: it goes).
      const ring = same && ea.hasAttribute('double') !== eb.hasAttribute('double') ? (eb.hasAttribute('double') ? 1 : -1) : 0;
      // Each stand-in carries the marks and text colours of its slide
      // (ghost.js); a single one of a pair those of the old slide until the
      // middle, then the new one's.
      const ca = ea && slideContext(ea), cb = eb && slideContext(eb);
      const list = [], [sideB, sideA] = standInSides(same);
      if (eb) list.push({ el: makeClone(eb, sb, same ? ca : cb, sideB), side: 'b' });
      if (ea && !same) list.push({ el: makeClone(ea, sa, ca, sideA), side: 'a' });
      for (const g of list) {
        g.el.style.visibility = 'visible';
        // Labels are centred on their point, like the originals.
        if (kind !== 'b:') g.el.style.transform = 'translate(-50%, -50%)';
        if (ring) g.el.setAttribute('double', '');
        box.append(g.el);
      }
      ghosts.set(id, { list, sa: sa || sb, sb: sb || sa, same, ring, context: same ? contextSwitch(list[0].el, ca, cb) : () => {} });
    }
    return ghosts.get(id);
  }
  const colorOf = (d, key) => {
    const g = d.svg.querySelectorAll('g.ax-arrow')[d.layout.arrows.findIndex(x => x.key === key)];
    return g ? getComputedStyle(g).color : null;
  };
  const arrowColors = new Map();
  const move = walkMove(da.walk, db.walk);
  const tapes = [da, db].map((d, i) => {
    if (!d.tape) return null;
    const copy = d.tape.cloneNode(true), r = i ? B : A;
    copy.style.left = (r.x - U.x + r.w / 2) + 'px';
    copy.style.bottom = (U.y + U.h - r.y - r.h) + 'px';
    box.append(copy);
    return copy;
  });

  const hidden = [a, b].map(el => [el, el.style.visibility]);
  for (const [el] of hidden) el.style.visibility = 'hidden';

  function render(e) {
    const f = blend(e);
    const current = e < 0.5 ? da.walk : db.walk;
    if (move) {
      // The input on the traversed edge stays selected throughout the move,
      // also on rewind. Keep a single readable tape even when the frame shifts.
      const active = move.reverse ? e > 0.9 : e >= 0.1;
      tapes.forEach((tape, i) => {
        tape.hidden = Boolean(i) !== active;
        tape.style.left = (lerp(A.x + A.w / 2, B.x + B.w / 2, e) - U.x) + 'px';
        tape.style.bottom = (U.y + U.h - lerp(A.y + A.h, B.y + B.h, e)) + 'px';
      });
    } else {
      if (tapes[0]) tapes[0].style.opacity = String(1 - e);
      if (tapes[1]) tapes[1].style.opacity = String(e);
    }
    for (const x of f.boxes) {
      const g = ghostsFor('b:', x.key, x.a && boxEls[0].get(x.key), x.b && boxEls[1].get(x.key));
      const style = { left: x.rect.x + 'px', top: x.rect.y + 'px', width: x.rect.w + 'px', height: x.rect.h + 'px' };
      for (const p of MIX) style[p] = mixColor(g.sa[p], g.sb[p], e);
      style.borderRadius = e < 0.5 ? g.sa.borderRadius : g.sb.borderRadius;
      g.context(e);
      for (const { el, side } of g.list) {
        Object.assign(el.style, style);
        if (da.walk || db.walk) el.toggleAttribute('data-ax-here', x.key === current?.here && (!move || e < 0.1 || e > 0.9));
        const own = g.same || !(x.a && x.b) ? 1 : side === 'b' ? e : 1 - e;
        el.style.opacity = String(x.alpha * own * lerp(g.sa.opacity, g.sb.opacity, e));
        if (g.ring) el.style.setProperty('--ax-ring', String(g.ring > 0 ? e : 1 - e));
      }
    }
    const lines = [], dots = [];
    const seen = new Set();
    for (const x of f.arrows) {
      const ea = x.a && arrowEls[0].get(x.key), eb = x.b && arrowEls[1].get(x.key);
      if (!arrowColors.has(x.key)) arrowColors.set(x.key, [colorOf(da, x.key), colorOf(db, x.key)]);
      const [ca, cb] = arrowColors.get(x.key);
      const color = ca && cb ? mixColor(ca, cb, e) : ca || cb;
      lines.push(arrowMarkup(x.points, eb || ea, w, ` style="color:${color}" opacity="${Math.round(x.alpha * 1000) / 1000}"`));
      const start = ea ? da.dots[x.a.index] : [], end = eb ? db.dots[x.b.index] : [];
      if (start.length === end.length) {
        dots.push(dotMarkup(x.points, start.map((t, i) => lerp(t, end[i], e))));
      } else {
        dots.push(dotMarkup(x.points, start, 1 - e), dotMarkup(x.points, end, e));
      }
      if (move && x.a?.index === move.index) dots.push(dotMarkup(x.points, [move.reverse ? 1 - e : e], Math.min(1, 10 * e, 10 * (1 - e))));
      const labelEl = eb || ea;
      if (labelEl.classList.contains('ax-empty') || !x.at) continue;
      const g = ghostsFor('a:' + (ea && eb ? '' : x.a ? 'a' : 'b'), x.key, ea, eb);
      seen.add(g);
      g.context(e);
      for (const { el, side } of g.list) {
        Object.assign(el.style, { left: x.at.x + 'px', top: x.at.y + 'px', width: '', height: '', color: mixColor(g.sa.color, g.sb.color, e) });
        const own = g.same || !(ea && eb) ? 1 : side === 'b' ? e : 1 - e;
        el.style.opacity = String(x.alpha * own);
      }
    }
    // Labels whose arrow is not in this frame stay invisible.
    for (const [id, g] of ghosts) if (id.startsWith('a:') && !seen.has(g)) for (const { el } of g.list) el.style.opacity = '0';
    svg.innerHTML = lines.join('') + dots.join('');
  }

  render(0);
  return {
    render,
    restore() {
      box.remove();
      for (const [el, v] of hidden) el.style.visibility = v;
    },
  };
}
