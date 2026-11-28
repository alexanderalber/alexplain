// Pure helpers for the ?edit editor panel: undo/redo of the edit ops, slide
// source parsing, selection rules, clipboard blocks and the history.
// No DOM access here, so the Node selftests can import this file directly.
//
// The ops are those of engine/deckedit.py (endpoint /_alexplain/edit). They are
// applied in sequence; every index counts in the order current at that point.
// Indices are 0-based, ranges [i, j] inclusive, a gap k lies between slide
// k-1 and slide k (0 before the first slide, n after the last):
//   { op: 'move', from: [i, j], to: k }        (semantics of applyMove)
//   { op: 'set-attr', from: [i, j], name, value }  value true (bare attribute),
//                                               false / null (remove) or a string
//   { op: 'set-attr', target: 'deck', name, value }  the same on the <deck> tag
//   { op: 'replace', from: [i, i], source }    new source text of slide i
//   { op: 'insert', to: k, source }            new slide at gap k
//   { op: 'delete', from: [i, j] }

import { applyMove, rangeAfterMove } from './outline.js';
import { TAGS } from './check.js';

// --- Tags -------------------------------------------------------------------

const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;

// Offset just after the '>' closing the tag that starts at pos (quote aware),
// or -1 if it never closes.
function tagEnd(s, pos) {
  let quote = null;
  for (let p = pos; p < s.length; p++) {
    const c = s[p];
    if (quote) { if (c === quote) quote = null; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return p + 1;
  }
  return -1;
}

// The first opening tag in s (comments skipped) with its attributes and their
// spans: { start, end, name, attrs: [{ name, value, lead, end }] }, where lead
// is the start of the whitespace in front of the attribute. null if none.
function scanTag(s) {
  const re = /<!--|<([a-zA-Z][\w:-]*)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[0] === '<!--') {
      const c = s.indexOf('-->', m.index + 4);
      if (c < 0) return null;
      re.lastIndex = c + 3;
      continue;
    }
    const tag = { start: m.index, end: -1, name: m[1].toLowerCase(), attrs: [] };
    let p = re.lastIndex;
    for (;;) {
      const lead = p;
      while (p < s.length && /[\s/]/.test(s[p])) p++;
      if (p >= s.length) return null;
      if (s[p] === '>') { tag.end = p + 1; return tag; }
      const n = /^[^\s=>/]+/.exec(s.slice(p));
      if (!n) { p++; continue; }
      p += n[0].length;
      let value = true;
      const eq = /^\s*=\s*/.exec(s.slice(p));
      if (eq) {
        p += eq[0].length;
        const q = s[p];
        if (q === '"' || q === "'") {
          const c = s.indexOf(q, p + 1);
          if (c < 0) return null;
          value = s.slice(p + 1, c);
          p = c + 1;
        } else {
          const v = /^[^\s>]*/.exec(s.slice(p))[0];
          value = v;
          p += v.length;
        }
      }
      tag.attrs.push({ name: n[0].toLowerCase(), value, lead, end: p });
    }
  }
  return null;
}

// { name, attrs: Map<name, true | string> } of the first opening tag in
// source (comments skipped, quote aware, names lowercased, bare attribute ->
// true, name="v", name='v' and name=v). The first of duplicate attributes wins,
// as in the browser. null if source has no complete opening tag.
export function parseTag(source) {
  const t = scanTag(source);
  if (!t) return null;
  const attrs = new Map();
  for (const a of t.attrs) if (!attrs.has(a.name)) attrs.set(a.name, a.value);
  return { name: t.name, attrs };
}

// source without the id attribute of its first opening tag; the whitespace in
// front of it goes too, nothing else changes. For a pasted or duplicated slide
// that must not repeat an id.
export function stripId(source) {
  const t = scanTag(source);
  if (!t) return source;
  let out = source;
  for (const a of [...t.attrs].reverse()) {
    if (a.name === 'id') out = out.slice(0, a.lead) + out.slice(a.end);
  }
  return out;
}

// --- Plain slides -----------------------------------------------------------

const EXTRA = ['backdrop', 'demo', 'player', 'spiderweb', 'graveyard', 'deadtree', 'ghost', 'script', 'style'];
const SLIDE_FX = ['type', 'texture', 'sound', 'flashlight', 'lightning', 'ghost'];

// True if the slide can be re-rendered in the overview without a reload: no
// element the engine sets up on load (every tag of check.js TAGS except slide,
// plus backdrop, demo, player, the spooky effects, script, style) and no
// type, texture, sound, flashlight, lightning or ghost on the <slide> tag itself.
// Tags inside comments do not count, words in the text neither.
export function isPlain(source) {
  const bare = source.replace(COMMENT, '');
  const banned = new Set([...Object.keys(TAGS).filter(t => t !== 'slide'), ...EXTRA]);
  for (const m of bare.matchAll(/<([a-zA-Z][\w-]*)/g)) if (banned.has(m[1].toLowerCase())) return false;
  const t = parseTag(bare);
  if (t && t.name === 'slide' && SLIDE_FX.some(a => t.attrs.has(a))) return false;
  return true;
}

// --- Clipboard --------------------------------------------------------------

// Offset of the next '<name' (followed by whitespace, '>' or '/') at or after
// pos outside comments, or -1. Same rule as _find_tag in deckedit.py.
function findTag(s, name, pos) {
  const re = new RegExp('<!--|<' + name + '(?=[\\s>/])', 'gi');
  re.lastIndex = pos;
  let m;
  while ((m = re.exec(s))) {
    if (m[0] !== '<!--') return m.index;
    const c = s.indexOf('-->', m.index + 4);
    if (c < 0) return -1;
    re.lastIndex = c + 3;
  }
  return -1;
}

// Clipboard text -> slide sources. If text is one or more <slide ...>...</slide>
// blocks with only whitespace and HTML comments around and between them, the
// blocks (each from '<slide' to the end of its '</slide>', the comments between
// them dropped); otherwise []. As in deckedit.py a '<slide' outside a comment
// opens a block and the first '</slide>' after it closes it (no nesting);
// comments inside a slide are kept. Tag names are case-insensitive.
export function splitBlocks(text) {
  const out = [];
  let p = 0;
  for (;;) {
    while (p < text.length && /\s/.test(text[p])) p++;
    if (p >= text.length) break;
    if (text.startsWith('<!--', p)) {
      const c = text.indexOf('-->', p + 4);
      if (c < 0) return [];
      p = c + 3;
      continue;
    }
    if (!/^<slide(?=[\s>/])/i.test(text.slice(p, p + 7))) return [];
    const open = tagEnd(text, p);
    if (open < 0) return [];
    const close = findTag(text, '/slide', open);
    if (close < 0) return [];
    const end = tagEnd(text, close);
    if (end < 0) return [];
    out.push(text.slice(p, end));
    p = end;
  }
  return out;
}

// --- Selection --------------------------------------------------------------

// The selected range [lo, hi] between anchor (where shift-selection started)
// and focus (the slide that moves with the keys), inclusive.
export const selectionRange = (anchor, focus) => [Math.min(anchor, focus), Math.max(anchor, focus)];

// Shift+arrow: the new focus one step in dir (+1 / -1), clamped to 0..n-1
// (n = slide count). The anchor stays; selectionRange(anchor, result) is the
// new selection.
export function extendSelection(anchor, focus, dir, n) {
  return Math.max(0, Math.min(n - 1, focus + Math.sign(dir)));
}

// --- Ops simulation and inverse ---------------------------------------------

// Normalised attribute value: true | string, or null for absent.
const norm = v => (v === undefined || v === null || v === false ? null : v);

// One simulated slide: its source, the attributes known so far (Map name ->
// true | string | null) and where to read the others: origin is the slide
// index before the ops (read via ctx), -1 for a slide that came in with a
// replace or insert (read from its source).
const entry = (source, attrs, origin) => ({ source, attrs, origin });

// Applies one op to list (array of entries) and deck (Map), in place.
function step(list, deck, op) {
  if (op.op === 'move') {
    list.splice(0, list.length, ...applyMove(list, op.from[0], op.from[1], op.to));
  } else if (op.op === 'set-attr') {
    const v = norm(op.value);
    if (op.target === 'deck') deck.set(op.name, v);
    else for (let s = op.from[0]; s <= op.from[1]; s++) list[s].attrs.set(op.name, v);
  } else if (op.op === 'replace') {
    list[op.from[0]] = entry(op.source, new Map(), -1);
  } else if (op.op === 'insert') {
    list.splice(op.to, 0, entry(op.source, new Map(), -1));
  } else if (op.op === 'delete') {
    list.splice(op.from[0], op.from[1] - op.from[0] + 1);
  } else throw new Error(`unknown op ${op.op}`);
}

// The ops that undo ops when applied right after them. ctx describes the state
// BEFORE ops: { sources: string[], attr(i, name), deckAttr(name) }, where attr
// and deckAttr return the current value (true | string | null) of slide i or
// of the <deck>. The ops are simulated forward; each one is inverted against
// the state at its step and the inverses come back in reverse order:
//   move [i, j] -> k   the moved range (rangeAfterMove) back to where it was:
//                      gap i for a forward move, gap j + 1 for a backward one
//                      (gaps count in the order after the move); a noop move
//                      has no inverse
//   set-attr           one set-attr per run of slides with equal old values,
//                      absent as false (the deck likewise)
//   replace            replace with the old source
//   insert k           delete [k, k]
//   delete [i, j]      inserts of the old sources at gaps i, i+1, ... (ascending)
// The browser keeps the result for Ctrl+Z. Attributes of slides that came in
// with replace or insert are read from their source (parseTag). A set-attr
// does not rewrite the simulated source, so a later replace or delete in the
// same ops restores the source as it was before the batch; the set-attr
// inverses that follow it put the attributes right again.
export function inverse(ops, ctx) {
  const list = ctx.sources.map((s, i) => entry(s, new Map(), i));
  const deck = new Map();
  const read = (e, name) => {
    if (e.attrs.has(name)) return e.attrs.get(name);
    if (e.origin >= 0) return norm(ctx.attr(e.origin, name));
    const t = parseTag(e.source);
    return norm(t && t.attrs.get(name));
  };
  const groups = [];
  for (const op of ops) {
    const inv = [];
    if (op.op === 'move') {
      const [i, j] = op.from, k = op.to;
      if (!(k >= i && k <= j + 1)) {
        inv.push({ op: 'move', from: rangeAfterMove(i, j, k), to: k < i ? j + 1 : i });
      }
    } else if (op.op === 'set-attr' && op.target === 'deck') {
      const old = deck.has(op.name) ? deck.get(op.name) : norm(ctx.deckAttr(op.name));
      inv.push({ op: 'set-attr', target: 'deck', name: op.name, value: old === null ? false : old });
    } else if (op.op === 'set-attr') {
      let run = null;
      for (let s = op.from[0]; s <= op.from[1]; s++) {
        const old = read(list[s], op.name);
        const value = old === null ? false : old;
        if (run && run.value === value) run.from[1] = s;
        else inv.push(run = { op: 'set-attr', from: [s, s], name: op.name, value });
      }
    } else if (op.op === 'replace') {
      inv.push({ op: 'replace', from: [op.from[0], op.from[0]], source: list[op.from[0]].source });
    } else if (op.op === 'insert') {
      inv.push({ op: 'delete', from: [op.to, op.to] });
    } else if (op.op === 'delete') {
      for (let s = op.from[0]; s <= op.from[1]; s++) inv.push({ op: 'insert', to: s, source: list[s].source });
    }
    groups.push(inv);
    step(list, deck, op);
  }
  return groups.reverse().flat();
}

// ops applied to state = { sources: string[], attrs: Map[], deck?: Map },
// where attrs[i] holds every attribute of slide i (name -> true | string),
// e.g. sources.map(s => parseTag(s).attrs). Returns a new state
// { sources, attrs, deck }; the input is not changed. set-attr changes attrs
// only (the source is not rewritten, the server does that); replace and insert
// take the attrs of the new source from parseTag. The tests check with it that
// applyOps([...ops, ...inverse(ops, ctx)], state) gives state back.
export function applyOps(ops, state) {
  const list = state.sources.map((s, i) => entry(s, new Map(state.attrs[i]), -1));
  const deck = new Map(state.deck || []);
  for (const op of ops) {
    step(list, deck, op);
    if (op.op === 'replace' || op.op === 'insert') {
      const e = list[op.op === 'replace' ? op.from[0] : op.to], t = parseTag(e.source);
      e.attrs = new Map(t ? t.attrs : []);
    }
  }
  const clean = m => new Map([...m].filter(([, v]) => v !== null));
  return { sources: list.map(e => e.source), attrs: list.map(e => clean(e.attrs)), deck: clean(deck) };
}

// --- History ----------------------------------------------------------------
// h = { undo: [], redo: [] } with entries { beforeRev, afterRev, ops, inverse }
// (revisions of the deck file before and after the ops). Plain data, so the
// browser can keep it in sessionStorage as JSON; every function returns a new
// object and leaves h alone.

export const HISTORY_CAP = 100;

// h with entry on top of undo (at most HISTORY_CAP entries, the oldest go)
// and redo cleared.
export function pushEntry(h, entry) {
  return { undo: [...h.undo, entry].slice(-HISTORY_CAP), redo: [] };
}

// Ctrl+Z at file revision rev: { h, entry } with the top undo entry moved to
// redo, if its afterRev is rev; otherwise null (nothing to undo, or the file
// is not where the entry left it).
export function undoEntry(h, rev) {
  const e = h.undo[h.undo.length - 1];
  if (!e || e.afterRev !== rev) return null;
  return { h: { undo: h.undo.slice(0, -1), redo: [...h.redo, e] }, entry: e };
}

// Ctrl+Y at file revision rev: { h, entry } with the top redo entry moved back
// to undo, if its beforeRev is rev; otherwise null.
export function redoEntry(h, rev) {
  const e = h.redo[h.redo.length - 1];
  if (!e || e.beforeRev !== rev) return null;
  return { h: { undo: [...h.undo, e].slice(-HISTORY_CAP), redo: h.redo.slice(0, -1) }, entry: e };
}

// h itself if it still fits file revision rev (the top undo entry's afterRev,
// or with an empty undo list the top redo entry's beforeRev, is rev; an empty
// history always fits), otherwise an empty history: the file was changed by
// other means.
export function pruneHistory(h, rev) {
  const u = h.undo[h.undo.length - 1], r = h.redo[h.redo.length - 1];
  if (u ? u.afterRev === rev : (!r || r.beforeRev === rev)) return h;
  return { undo: [], redo: [] };
}
