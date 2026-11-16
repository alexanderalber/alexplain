// The slide change as a skin sees it, DOM-free. A skin is CSS only, so it
// talks to the engine through variables (read in deck.js from the computed
// style of <deck>, anew on every theme and skin switch):
//
//   --ax-transition: cut      the default kind for slides without their own
//                             transition attribute: travel, stay or cut
//   --ax-turn-out: 60ms       cut only: the old picture stays up this long
//                             before the cut (the change waits for it)
//   --ax-turn-hold: 200ms     the mark stays at least this long, so a cut
//                             (which takes no time of its own) can play an
//                             effect on the incoming slide
//
// While a change runs, deck.js marks it (see turnPlan) and the skin animates
// the marked elements with CSS. Unset, a skin behaves as before: travel by
// default, no hold, no wait.

import { TRANSITIONS } from './morph.js';

// Upper bounds in ms. The wait before a cut delays every change, so it is
// kept short; the hold only keeps a mark, it delays nothing.
export const MAX_OUT = 300;
export const MAX_HOLD = 1000;
// Changes closer together than this run unmarked: holding an arrow key must
// not make an effect repeat faster than three times per second.
export const MIN_GAP = 334;

const unquote = v => String(v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();

// --ax-transition: 'travel' | 'stay' | 'cut'; '' when unset; null when the
// value is none of them (the caller warns and ignores it).
export function parseTransition(value) {
  const v = unquote(value).toLowerCase();
  if (!v) return '';
  return TRANSITIONS.includes(v) ? v : null;
}

// A CSS time as ms: "180ms", "0.18s", "180" (ms), unset -> 0. null when it
// does not parse or is negative. Clamped to max.
export function parseMs(value, max = Infinity) {
  const v = unquote(value).toLowerCase();
  if (!v) return 0;
  const m = /^(\d*\.?\d+(?:e[-+]?\d+)?)\s*(ms|s)?$/.exec(v);
  if (!m) return null;
  const ms = Number(m[1]) * (m[2] === 's' ? 1000 : 1);
  return Number.isFinite(ms) ? Math.min(max, Math.round(ms)) : null;
}

// The skin's three values from a getPropertyValue-like function, with the
// problems as text (one per bad value): { kind, out, hold, problems }.
export function readTurnLook(get) {
  const problems = [];
  const kind = parseTransition(get('--ax-transition'));
  if (kind === null) problems.push(`--ax-transition: "${unquote(get('--ax-transition'))}" is not travel, stay or cut; using travel`);
  const ms = (name, max) => {
    const v = parseMs(get(name), max);
    if (v === null) problems.push(`${name}: "${unquote(get(name))}" is not a time (e.g. 180ms); ignored`);
    return v ?? 0;
  };
  return { kind: kind || 'travel', out: ms('--ax-turn-out', MAX_OUT), hold: ms('--ax-turn-hold', MAX_HOLD), problems };
}

// "forward", "back" or "jump" for a change from slide from to slide to.
export function turnDirection(from, to, jump) {
  return jump || Math.abs(to - from) !== 1 ? 'jump' : to > from ? 'forward' : 'back';
}

// How a change is marked, or null when it is not marked at all.
//   kind      travel | stay | cut (jumps are cuts)
//   time      ms the change itself takes (camera or cross-fade; 0 for a cut)
//   out, hold the skin's --ax-turn-out and --ax-turn-hold in ms
//   quiet     no mark: reduced motion, print, ?edit, or a change that came
//             less than MIN_GAP after the one before (key repeat)
//   rushed    the change interrupts a running mark: no wait before the cut
// Returns { wait, outMs, inMs, total }:
//   wait   ms the old picture stays up before the camera cuts (cut only)
//   outMs  how long the outgoing slide is marked (from the start)
//   inMs   how long the incoming slide is marked (from the cut, or the start)
//   total  how long the mark on <html> stays
// A cut without wait and hold has nothing to show: null, exactly as before.
export function turnPlan({ kind, time = 0, out = 0, hold = 0, quiet = false, rushed = false }) {
  if (quiet) return null;
  if (kind === 'cut') {
    const wait = rushed ? 0 : out;
    if (!wait && !hold) return null;
    return { wait, outMs: wait, inMs: hold, total: wait + hold };
  }
  const t = Math.max(0, time);
  const inMs = Math.max(t, hold);
  return { wait: 0, outMs: t, inMs, total: inMs };
}
