// Pure helpers for the ?edit outline (all slides as a grid, reorder by drag).
// No DOM access here, so the Node selftests can import this file directly.
//
// Consecutive slides joined by camera-relevant morph pairs form a chain and
// move as a unit. The DOM side counts the pairs per neighbour link with
// matchPairs and cameraPairs (core/morph.js) and hands them in as
// links[i] = { pairs, camera } for slides i and i+1 (camera = pairs that are
// not title pairs). Only camera > 0 chains two slides.
//
// Indices are 0-based. A gap index k lies between slide k-1 and slide k:
// 0 is before the first slide, n after the last.

// Maximal runs of slides joined by camera > 0, as [{ from, to }] with
// inclusive indices and to > from. Single slides are not chains.
export function chains(links) {
  const out = [];
  let start = -1;
  for (let i = 0; i <= links.length; i++) {
    const joined = i < links.length && links[i] && links[i].camera > 0;
    if (joined && start < 0) start = i;
    if (!joined && start >= 0) { out.push({ from: start, to: i }); start = -1; }
  }
  return out;
}

// The draggable unit containing slide i: its chain, or the slide alone.
export function unitAt(i, chainList) {
  const c = chainList.find(c => c.from <= i && i <= c.to);
  return c ? { from: c.from, to: c.to } : { from: i, to: i };
}

// True if moving range i..j to gap k changes nothing: k === i, k === j + 1
// or k inside the range (i < k <= j).
const isNoop = (i, j, k) => k >= i && k <= j + 1;

// Pure list reorder, returns a new array. The contiguous range i..j
// (inclusive, indices in the ORIGINAL order) moves to gap k, also counted in
// the ORIGINAL order (0 = before the first item, items.length = after the
// last). For i <= k <= j + 1 the result is an unchanged copy.
// Examples: applyMove([a,b,c,d,e], 1, 2, 4) -> [a,d,b,c,e],
//           applyMove([a,b,c,d,e], 3, 3, 1) -> [a,d,b,c,e].
// The Python side implements the same semantics; keep them in step.
export function applyMove(items, i, j, k) {
  if (isNoop(i, j, k)) return items.slice();
  const range = items.slice(i, j + 1);
  if (k < i) return [...items.slice(0, k), ...range, ...items.slice(k, i), ...items.slice(j + 1)];
  return [...items.slice(0, i), ...items.slice(j + 1, k), ...range, ...items.slice(k)];
}

// What dragging unit = { from, to } to gap k (0..n) does. Returns
// { from: [i, j], to: k, noop, breaks }, where breaks lists the chained
// neighbour links the move separates, as { a, b } (slide indices in the
// original order, b = a + 1, sorted by a):
//   - a chained link on either side of the unit (the unit is only part of a
//     chain, e.g. a single slide taken out of its middle or off its end);
//   - the link at gap k if k lies strictly inside a chain.
// Dragging a whole chain never breaks that chain. A noop breaks nothing.
export function planMove(n, chainList, unit, k) {
  const i = unit.from, j = unit.to;
  const noop = isNoop(i, j, k);
  const plan = { from: [i, j], to: k, noop, breaks: [] };
  if (noop) return plan;
  // Link a (between slides a and a + 1) is chained if one chain spans both.
  const chained = a => a >= 0 && a + 1 < n && chainList.some(c => c.from <= a && a + 1 <= c.to);
  const links = new Set();
  if (chained(i - 1)) links.add(i - 1);
  if (chained(j)) links.add(j);
  if (chained(k - 1)) links.add(k - 1);
  plan.breaks = [...links].sort((x, y) => x - y).map(a => ({ a, b: a + 1 }));
  return plan;
}
