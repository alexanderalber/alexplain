// Skins: a skin is a finished look, dark or light; there is no theme switch
// of its own. One CSS file loaded after alexplain.css. DOM-free; deck.js
// inserts the stylesheet and marks <html data-ax-theme> with the skin's
// theme, edit.js offers the list.
//
// <deck skin="fjord">       a skin shipped in engine/skins/fjord.css (dark)
// <deck skin="paper-light"> a skin that comes dark and light: one file,
//                           engine/skins/paper.css, with a block per theme;
//                           the name picks one (paper-dark, paper-light)
// <deck skin="house">       any other name: a skin of the extras,
//                           engine/extras/skins/house.css (git-ignored, see
//                           "Extras" in REFERENCE.md), house-light its light
//                           side; if it is not there, a warning and slate
// <deck skin="skin/own.css">  a file of the deck's own, relative to its
//                             index.html (a value with "/" or ending in .css,
//                             the same convention as <deck fx>); dark, or
//                             light if the file name ends in -light.css
// <deck skin="slate"> or none: the default skin, inline in alexplain.css.
// ?skin=NAME in the URL overrides the attribute, names only (no paths).
// <deck skins="slate comic deco">: the cycle of Shift+T (skinCycle); the
// skin in force survives a reload of the page (startSkinOf).

// The default skin; it needs no file.
export const DEFAULT_SKIN = 'slate';

// The shipped skins: the default first, then the ones that are dark only,
// then the ones that come dark and light. Each name but slate is a file
// engine/skins/<file>.css (skinFile).
const DARK_ONLY = ['aurora', 'fjord'];
const BOTH = ['blueprint', 'brutal', 'comic', 'deco', 'glass', 'paper', 'riso', 'scholar', 'sketch', 'soft', 'terminal'];
export const SKINS = ['slate', ...DARK_ONLY, ...BOTH.flatMap(n => [n + '-dark', n + '-light'])];

// The file a skin name lives in: the name without -dark or -light.
export const skinFile = name => String(name ?? '').trim().replace(/-(dark|light)$/, '');

// The theme of a skin value: light for a name (or a file name) that ends in
// -light, else dark.
export const skinTheme = value => (/-light(\.css)?$/i.test(String(value ?? '').trim().split(/[?#]/)[0]) ? 'light' : 'dark');

// A name a skin of the extras may have: lower case, digits and dashes.
export const isSkinName = value => /^[a-z][a-z0-9-]*$/.test(String(value ?? '').trim());

// A value names a file of the deck's own (not a shipped skin).
export const isSkinPath = value => {
  const s = String(value ?? '').trim();
  return s.includes('/') || /\.css$/i.test(s);
};

// What a skin value means:
//   { kind: 'default' }             empty or slate: nothing to load
//   { kind: 'builtin', name }       a shipped skin; the bare file name of
//                                   one that comes dark and light (paper)
//                                   is its dark side, with bare: true
//   { kind: 'extra', name }         another name: engine/extras/skins/<file>.css
//                                   (deck.js warns and keeps slate if it is missing)
//   { kind: 'path', path }          a file of the deck's own
//   { kind: 'unknown', name }       none of these (not a name, not a path): warn, keep slate
export function parseSkin(value) {
  const s = String(value ?? '').trim();
  if (!s || s === DEFAULT_SKIN) return { kind: 'default' };
  if (isSkinPath(s)) return { kind: 'path', path: s };
  if (SKINS.includes(s)) return { kind: 'builtin', name: s };
  if (BOTH.includes(s)) return { kind: 'builtin', name: s + '-dark', bare: true };
  if (isSkinName(s)) return { kind: 'extra', name: s };
  return { kind: 'unknown', name: s };
}

// The stylesheet URL for a skin value, or null (slate, empty, unknown).
// engineBase: URL of the engine folder (ending in "/"); pageBase: the deck's
// index.html (document.baseURI). fromUrl: the value comes from ?skin=, where
// only names count (no paths from the address bar).
export function skinUrl(value, engineBase, pageBase, { fromUrl = false } = {}) {
  const p = parseSkin(value);
  if (p.kind === 'builtin') return new URL(`skins/${skinFile(p.name)}.css`, engineBase).href;
  if (p.kind === 'extra') return new URL(`extras/skins/${skinFile(p.name)}.css`, engineBase).href;
  if (p.kind === 'path' && !fromUrl) return new URL(p.path, pageBase).href;
  return null;
}

// The warning for a <deck skin> value that is neither a name nor a path,
// null otherwise (whether a name of the extras exists only shows when
// deck.js loads it). Used by check.js.
export function skinProblem(value) {
  const p = parseSkin(value);
  if (p.bare) return `<deck skin="${skinFile(p.name)}">: the skin comes dark and light, name one: ${p.name} or ${skinFile(p.name)}-light (using ${p.name})`;
  return p.kind === 'unknown'
    ? `<deck skin="${p.name}">: unknown skin; shipped are ${SKINS.join(', ')}, a skin of engine/extras/skins/, or a path to a .css file of the deck's own`
    : null;
}

// The warnings for a <deck skins> list: one per entry that is neither a name
// nor a path. Used by check.js.
export function skinsProblems(value) {
  return String(value ?? '').split(/\s+/).filter(Boolean).filter(v => parseSkin(v).kind === 'unknown')
    .map(v => `<deck skins="${String(value).trim()}">: unknown skin ${v}; shipped are ${SKINS.join(', ')}, a skin of engine/extras/skins/, or a path to a .css file of the deck's own`);
}

// The name a skin value stands for: slate for '' and slate, the dark side for
// the bare name of a shipped skin that comes dark and light, else the value.
export function skinKey(value) {
  const p = parseSkin(value);
  return p.kind === 'default' ? DEFAULT_SKIN : p.kind === 'builtin' ? p.name : String(value).trim();
}

// The cycle of Shift+T. <deck skins="slate comic deco">: those, in that order
// (shipped names, names of the extras or paths, separated by spaces; values
// that are neither and repeats drop out). Without the attribute, or with nothing usable in it: every
// shipped skin. The start skin (<deck skin>, slate without it) is always part
// of the cycle; if the list does not name it, it goes first.
export function skinCycle(skinsAttr, startSkin) {
  const list = [];
  for (const v of String(skinsAttr ?? '').split(/\s+/).filter(Boolean)) {
    if (parseSkin(v).kind === 'unknown') continue;
    const k = skinKey(v);
    if (!list.includes(k)) list.push(k);
  }
  const cycle = list.length ? list : [...SKINS];
  const start = parseSkin(startSkin).kind === 'unknown' ? DEFAULT_SKIN : skinKey(startSkin);
  if (!cycle.includes(start)) cycle.unshift(start);
  return cycle;
}

// The skin after current in the cycle, wrapping around; a current skin that
// is not in the cycle (?skin= of another one) goes to the first entry.
export function nextSkin(cycle, current) {
  if (!cycle.length) return skinKey(current);
  return cycle[(cycle.indexOf(skinKey(current)) + 1) % cycle.length];
}

// The skin a reload starts in: ?skin= (names only, already checked
// by the caller) over the stored one over <deck skin>. stored is what
// storedSkin() read back: [attr, skin], the skin chosen while <deck skin> was
// attr. It counts only while the attribute is still the same (Write to deck
// in ?edit or an edit of the file wins) and the skin is in the cycle or a
// shipped one (the ?edit Skin select previews every shipped skin; its paths
// are those of the cycle).
export function startSkinOf({ param = null, stored = null, attr = '', cycle = [] } = {}) {
  if (param) return param;
  const a = String(attr ?? '').trim();
  if (Array.isArray(stored) && stored.length === 2 && String(stored[0]) === a) {
    const k = skinKey(stored[1]);
    if (cycle.includes(k) || SKINS.includes(k)) return k;
  }
  return a;
}

// The Skin row of the ?edit panel. The select is a preview (as Shift+T): it
// shows the skin in view; Write to deck puts that one into <deck skin>.
//   file   the <deck skin> of the file ('' without the attribute)
//   view   the skin in force (deck.js; never an unknown name, that falls back to slate)
//   cycle  the Shift+T cycle (skinCycle), whose paths become options too
// Returns { value, options: [{ value, label }], differs, file, fileLabel, write }:
// value the option to show (the skin in view), options the shipped skins plus
// one entry per skin of the extras ("name") and per path ("own: path") of the
// file, the cycle and the view (unknown names
// are no option: choosing one would only show slate), differs true while the
// view is not the file's skin, file and fileLabel the file's skin and how the
// panel names it, write the value for set-attr skin (false for slate: no attribute).
export function skinChoice({ file = '', view = DEFAULT_SKIN, cycle = [] } = {}) {
  const fileKey = skinKey(file), viewKey = skinKey(view);
  const options = SKINS.map(k => ({ value: k, label: k }));
  for (const v of [fileKey, ...cycle, viewKey]) {
    const k = skinKey(v);
    const kind = parseSkin(k).kind;
    if ((kind === 'path' || kind === 'extra') && !options.some(o => o.value === k)) options.push({ value: k, label: kind === 'path' ? 'own: ' + k : k });
  }
  const unknown = parseSkin(fileKey).kind === 'unknown';
  return { value: viewKey, options, differs: fileKey !== viewKey, file: fileKey,
    fileLabel: unknown ? `${fileKey} (unknown)` : fileKey, write: viewKey === DEFAULT_SKIN ? false : viewKey };
}

// sessionStorage text <-> [attr, skin]; null for anything else.
export const storeSkin = (attr, skin) => JSON.stringify([String(attr ?? '').trim(), skinKey(skin)]);
export function storedSkin(text) {
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'string') ? v : null;
  } catch { return null; }
}

// --ax-slide-clip, set by a skin: where slides clip on screen, at their own
// edge (slide, the default) or at the window edge (window). A CSS string is
// unquoted first; anything else counts as slide, with a problem to warn about.
export function parseSlideClip(value) {
  const v = String(value ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  if (v === '' || v === 'slide') return { clip: 'slide', problem: null };
  if (v === 'window') return { clip: 'window', problem: null };
  return { clip: 'slide', problem: `--ax-slide-clip: "${v}" is not slide or window; using slide` };
}
