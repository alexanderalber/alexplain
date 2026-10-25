// cmap= for <scatter> and <matrix>: fetches a colormap given as a JSON file
// (a "hex" list, as the colormap designer on alber.me exports it), relative
// to the page. Everything else (names, hex lists, accent) is resolved without
// loading by cmapStops in core/colormaps.js, which also reports problems.
import { parseCmap, colormapFromHex } from './core/colormaps.js';

const cache = new Map();

// Promise of the file's stops, or null: no file named, or it could not be
// loaded or read (cmapStops then reports it).
export function loadColormap(str) {
  const p = parseCmap(str);
  if (p?.kind !== 'file') return Promise.resolve(null);
  if (!cache.has(p.url)) {
    cache.set(p.url, fetch(p.url).then(r => (r.ok ? r.json() : null))
      .then(j => colormapFromHex(j?.hex), () => null));
  }
  return cache.get(p.url);
}
