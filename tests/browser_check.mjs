// Drives the example decks in headless Chrome/Edge over the DevTools protocol
// and checks navigation, theme, demo focus handling, morphs, charts, print, the
// fixtures in tests/fixtures/, the slide overview (?edit) and console errors.
//
// Run: node tests/browser_check.mjs                  the quick set (about a minute):
//                                                    nav, walk, theme, morph, bands,
//                                                    hash, print, the fixture sections,
//                                                    demo-import, skins, turn, flow, edit, edit-writable
//      node tests/browser_check.mjs --full           every section (before a release or a
//                                                    commit of engine changes)
//      node tests/browser_check.mjs --list           names of the sections, (quick) marked
//      node tests/browser_check.mjs --only edit      only these sections, comma list allowed
//                                                    (--only edit,print; "charts" = scatter to stack)
//      node tests/browser_check.mjs --jobs N         N sections side by side in tabs (default 3)
//      node tests/browser_check.mjs --shots all      screenshot every slide of the walks too
// No npm packages needed.
//
// Each section runs in a tab of its own (a fresh browser context, so no shared
// sessionStorage/localStorage, its own CDP session) and sets up the page it
// needs itself (loads its deck, draws every chart, uses the temp copy for
// edit-writable, built once). Up to --jobs sections run at once, handed out
// from a queue that starts with the long ones; sections in SERIAL (none so
// far) run alone at the end. Every ok/FAIL line starts with [section], since
// lines of parallel sections interleave. After each section its own
// console-error and engine-warning checks and a line "--- section <name>:
// <seconds> s"; at the end the times of all sections. A section that throws
// counts as one failure, the rest goes on. The walk runs with ?speed=100
// (coverage only); sections that check timing keep the deck's speed.
//
// Screenshots go to tests/_shots/ (emptied on a --full run, kept otherwise).
// Shot by default: every named screenshot of a check (morph midpoints, themes,
// texture, bands, print, every fixture, edit-*), and of the per-slide walks
// only the section and title slides (texture, or bare without layout) and the
// first slide of each chart kind. --shots all adds every other walk slide
// (tour-NN, night-NN, colors-light-NN, and the charts-NN walk with travels
// instead of cuts), as before 0.39.1. Pixel checks read their own 1 x 1
// screenshots and do not depend on this.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { inflateSync } from 'node:zlib';
import { AsyncLocalStorage } from 'node:async_hooks';
import { profilePath, guardProfile, sweepProfiles } from './cdp_profile.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(REPO, 'tests', '_shots');
// What of the extras (engine/extras/, git-ignored, see "Extras" in REFERENCE.md)
// is installed: the sections that need it check it, the rest runs without.
const EXTRAS = {
  icons: existsSync(join(REPO, 'engine', 'extras', 'icons.js')),
  folds: existsSync(join(REPO, 'engine', 'extras', 'textures', 'folds.js')),
};
const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.csv': 'text/csv' };

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Every section runs in its own context: its own tab (DevTools target in its
// own browser context, so no shared storage), CDP session, console-error and
// warning buffers. AsyncLocalStorage carries it through every await, so the
// helpers below (cdp, js, check, errors, warnings) need no extra argument.
const als = new AsyncLocalStorage();
const outer = { name: '', sessionId: null, errors: [], warnings: [], mockId: null };
const cur = () => als.getStore() || outer;
const bySession = new Map();   // sessionId -> context of the section running there

let failed = 0, passed = 0;
function check(name, ok, extra = '') {
  const s = cur().name;
  console.log(ok ? 'ok  ' : 'FAIL', s ? `[${s}]` : '', name, ok ? '' : extra);
  if (ok) passed++; else failed++;
}

// A tenth of a second of silence as WAV, for <slide sound> in tests/fixtures/fx
// (no audio file in the repo).
function tinyWav(n = 800) {
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}

// --- arguments ---------------------------------------------------------------
const argv = process.argv.slice(2);
const argOf = name => {
  const eq = argv.find(a => a.startsWith(name + '='));
  if (eq) return eq.slice(name.length + 1);
  const i = argv.indexOf(name);
  return i < 0 ? null : (argv[i + 1] ?? '');
};
const LIST = argv.includes('--list');
const ONLY = argOf('--only');
const SHOTS_ALL = argOf('--shots') === 'all';
const FULL = argv.includes('--full');
const JOBS = Math.max(1, Number(argOf('--jobs')) || 3);

// --- static server and browser (started after the arguments are read) ------
let server, base, browser, profile, ws;
async function start() {
  server = createServer(async (req, res) => {
    if (req.url.split('?')[0] === '/tests/fixtures/fx/tone.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(tinyWav()); return; }
    if (req.url.split('?')[0] === '/tests/fixtures/halloween/thunder.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(tinyWav()); return; }
    if (req.url.split('?')[0] === '/tests/fixtures/player/long.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(tinyWav(8000 * 20)); return; }
    const path = join(REPO, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const body = await readFile(path);
      res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const exe = BROWSERS.find(p => existsSync(p));
  if (!exe) { console.log('No Chrome/Edge found.'); process.exit(2); }
  // Leftovers of aborted runs go first; a watchdog (cdp_profile.mjs) ends this
  // run's browser and deletes its profile even if the run is killed.
  sweepProfiles();
  profile = profilePath();
  const port = 9300 + (process.pid % 500);
  browser = spawn(exe, [`--headless=new`, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--window-size=1920,1080', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    // Headless Chrome on a machine without a detected mouse reports (hover: none),
    // which hides the overview corner: declare a hovering fine pointer.
    '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
    // Several tabs run at once: none of them may be throttled as a background tab.
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    // The checks read the player's state, not the speakers: no sound from the tour's players.
    '--mute-audio',
    'about:blank'],
    { stdio: 'ignore' });
  guardProfile(profile);
  let version;
  for (let i = 0; i < 50 && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); }
  }
  // One connection to the browser; each section's tab is a flat session on it.
  ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  // A closed connection would leave every pending command waiting for ever:
  // say why and fail them, so the run ends.
  ws.addEventListener('close', ev => {
    if (ev.code === 1000 && !pending.size) return;   // the end of the run
    console.log(`DevTools connection closed (code ${ev.code}${ev.reason ? ', ' + ev.reason : ''}), ${pending.size} command(s) pending`);
    for (const [id, done] of pending) { done({ error: { message: `connection closed (code ${ev.code})` } }); pending.delete(id); }
  });
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    const c = bySession.get(msg.sessionId);
    if (!c) return;
    if (msg.method === 'Runtime.exceptionThrown') c.errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') c.errors.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'warning' && String(msg.params.args[0]?.value).startsWith('alexplain:')) c.warnings.push(msg.params.args[0].value);
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') c.errors.push(msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
  });
}

let seq = 0;
const pending = new Map();
// errors and warnings of the running section (arrays of its context).
const perSection = key => new Proxy([], {
  get(_, p) { const a = cur()[key]; const v = a[p]; return typeof v === 'function' ? v.bind(a) : v; },
  set(_, p, v) { cur()[key][p] = v; return true; },
});
const errors = perSection('errors');
const warnings = perSection('warnings');
// A command to the running section's tab (to the browser outside a section).
function cdp(method, params = {}, sessionId = cur().sessionId) {
  if (ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error(`${method}: connection closed`));
  const id = ++seq;
  ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
  return new Promise((res, rej) => pending.set(id, m => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result))));
}
async function js(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function key(k, code = k) {
  const vk = { ArrowRight: 39, ArrowLeft: 37, PageDown: 34, PageUp: 33, Escape: 27, Enter: 13, t: 84, End: 35, Home: 36, ArrowUp: 38, ArrowDown: 40 }[k] || k.charCodeAt(0);
  const text = k.length === 1 ? k : undefined;
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
}
async function settle() {
  for (let i = 0; i < 60; i++) { if (!(await js('window.alexplain.moving'))) return; await sleep(50); }
}
async function shot(name) {
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(SHOTS, name + '.png'), Buffer.from(data, 'base64'));
}
// The page as a PDF, read as a stream in chunks: a whole tour in a skin with
// grain is too large for one DevTools message (the connection drops).
async function printPdf() {
  const { stream } = await cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, transferMode: 'ReturnAsStream' });
  const parts = [];
  for (;;) {
    const r = await cdp('IO.read', { handle: stream, size: 1 << 20 });
    parts.push(Buffer.from(r.data, r.base64Encoded ? 'base64' : 'latin1'));
    if (r.eof) break;
  }
  await cdp('IO.close', { handle: stream });
  return Buffer.concat(parts);
}
// Waits until expr is true in the page; an evaluation that throws (the page
// is still loading or reloading) counts as not yet. Throws after ms with what
// it waited for, so a page that never boots aborts its section with a reason
// instead of a TypeError on the next line. Loads under the full run's load
// take seconds (the tour in ?edit grades every picture before
// alexplain.edit exists), so the limit is generous: the usual wait is short.
async function waitFor(expr, what = expr, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await js(`!!(${expr})`).catch(() => false)) return true;
    await sleep(100);
  }
  throw new Error(`timed out after ${ms / 1000} s waiting for ${what} (${await js('location.href').catch(e => e.message)})`);
}
// A promise of the page (alexplain.ready, alexplain.edit.ready), with a limit.
const awaitPage = (expr, ms = 30000) => js(`Promise.race([${expr}, new Promise((_, no) => setTimeout(() => no(new Error('${expr} not settled after ${ms / 1000} s')), ${ms}))])`);
// After a load or reload: cond (the new page, e.g. !window.__axMark) and the
// deck object are there, then its ready has resolved.
async function deckReady(cond = 'true') {
  await waitFor(`(${cond}) && window.alexplain`, `the deck (${cond})`);
  return awaitPage('window.alexplain.ready');
}
// There is no theme switch: a skin is dark or light by its name. themeTo
// goes to the other side of the skin in force: NAME-dark <-> NAME-light, a
// path x.css <-> x-light.css (the fixtures have such companions that import
// x.css), slate <-> SLATE_LIGHT (slate's light defaults as a path skin).
// aurora and fjord have no light side and stay. Waits for the sweep.
const SLATE_LIGHT = '/tests/fixtures/skins/own/slate-light.css';
function sideOf(skin, t) {
  if (/-(dark|light)$/.test(skin)) return skin.replace(/-(dark|light)$/, '-' + t);
  if (skin === 'slate' || skin === SLATE_LIGHT) return t === 'light' ? SLATE_LIGHT : 'slate';
  if (/\.css$/.test(skin)) return t === 'light' ? skin.replace(/(-light)?\.css$/, '-light.css') : skin.replace(/-light\.css$/, '.css');
  return skin;
}
async function themeTo(name, { sweep = false } = {}) {
  if ((await js('document.documentElement.dataset.axTheme')) === name) return;
  const to = sideOf(await js('window.alexplain.skin'), name);
  await js(`window.alexplain.setSkin(${JSON.stringify(to)}, { sweep: ${sweep} }).then(() => true)`);
  await sleep(50); await settle();
}
async function toggleTheme() { await themeTo((await js('document.documentElement.dataset.axTheme')) === 'dark' ? 'light' : 'dark', { sweep: true }); }
async function open(path, hash = '') {
  await cdp('Page.navigate', { url: `${base}/examples/${path}/index.html${hash}` });
  await waitFor('window.alexplain', `the deck ${path}`);
  await js('document.fonts.ready.then(() => true)');
}
// Colour [r, g, b] of one screen pixel: a 1 x 1 screenshot, decoded by hand
// (one row of one pixel, so every PNG filter leaves the bytes as they are).
async function pixelAt(x, y) {
  const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip: { x, y, width: 1, height: 1, scale: 1 } });
  const png = Buffer.from(data, 'base64'), idat = [];
  for (let o = 8; o < png.length;) {
    const len = png.readUInt32BE(o);
    if (png.toString('ascii', o + 4, o + 8) === 'IDAT') idat.push(png.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  return [raw[1], raw[2], raw[3]];
}
// A whole PNG screenshot as { w, h, bpp, px } (all five row filters).
function decodePNG(buf) {
  let o = 8, w, h, ct;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; }
    if (type === 'IDAT') idat.push(d);
    o += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[y * stride + x] = v & 255;
    }
  }
  return { w, h, bpp, px };
}
async function click(x, y) {
  for (const type of ['mousePressed', 'mouseReleased'])
    await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
// Two clicks in a row: the browser fires dblclick on the second one.
async function dblclick(x, y) {
  for (const clickCount of [1, 2])
    for (const type of ['mousePressed', 'mouseReleased'])
      await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount });
}

// --- shared helpers of the sections -------------------------------------------
const idx = id => js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === '${id}')`);
const tx = sel => js(`new DOMMatrix(getComputedStyle(document.querySelector('${sel}')).transform).e`);
const goId = id => js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === '${id}'))`);
const deckSpeed = () => js(`Number(document.querySelector('deck').getAttribute('speed') || 1200)`);
// Morph leftovers: stand-ins, slide opacities, hidden originals ('0 0 0' when clean).
const clean = `[document.querySelector('.ax-morph').children.length,
  [...document.querySelectorAll('slide')].filter(s => s.style.opacity !== '').length,
  [...document.querySelectorAll('[morph]')].filter(e => e.style.visibility !== '').length].join(' ')`;
const openUrl = async url => {
  await cdp('Page.navigate', { url });
  await deckReady('document.readyState === "complete"');
};
// Controlled time for reads in the middle of a change. The tweens
// (core/tween.js) read performance.now() on every frame; CLOCK replaces it in
// the page (once per load) with a clock that __axFreeze() holds, __axStep(ms)
// moves on and __axThaw() lets run again. midway(start, ms) freezes it, runs
// start() (which begins a change), waits until the deck moves, steps ms ahead
// and returns once two frames have rendered at that time: the state ms into
// the change, however late frames or DevTools round trips come under load
// (a wall-clock sleep could land at the start or after the end). thaw() lets
// the change run to its end.
const CLOCK = `(() => { if (window.__axVt) return true;
  const real = performance.now.bind(performance), vt = window.__axVt = { frozen: false, t: 0, off: 0 };
  performance.now = () => vt.frozen ? vt.t : real() + vt.off;
  window.__axFreeze = () => { vt.t = real() + vt.off; vt.frozen = true; };
  window.__axStep = ms => { vt.t += ms; };
  window.__axThaw = () => { vt.off = vt.t - real(); vt.frozen = false; };
  return true; })()`;
const frames2 = 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
async function midway(start, ms) {
  await js(CLOCK); await js('__axFreeze()');
  await start();
  for (let i = 0; i < 100 && !(await js('window.alexplain.moving')); i++) await sleep(20);
  await js(`(__axStep(${ms}), ${frames2})`);
}
async function thaw() { await js('(__axStep(1e5), __axThaw(), true)'); await settle(); }
// Boxes of the visible rects and paths of an SVG, in page pixels, sorted.
const boxesOf = sel => `[...document.querySelector('${sel}').querySelectorAll('rect, path')].filter(e => e.getAttribute('opacity') !== '0')
  .map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v)).join(','); }).sort().join(' ')`;
const textsOf = sel => `[...document.querySelector('${sel}').querySelectorAll('text')].filter(e => e.getAttribute('opacity') !== '0')
  .map(e => { const r = e.getBoundingClientRect(); return e.textContent + '@' + [r.left, r.top].map(v => Math.round(v)).join(','); }).sort().join(' ')`;
const solid = sel => `[...document.querySelector('${sel}').querySelectorAll('rect, path')].filter(e => e.getAttribute('opacity') !== '0')
  .map(e => e.getBoundingClientRect()).filter(r => r.width >= 0.5 && r.height >= 0.5)
  .map(r => [r.left, r.top, r.width, r.height].map(v => Math.round(v)).join(',')).sort().join(' ')`;
// Same boxes within a pixel: rectangles are written to 0.1 px, paths to 0.01 px.
const near = (a, b) => {
  const [ba, ta] = a.split(' | '), [bb, tb] = b.split(' | ');
  const nums = s => s.split(/[ ,]/).filter(Boolean).map(Number);
  const na = nums(ba), nb = nums(bb);
  return ta === tb && na.length === nb.length && na.every((v, i) => Math.abs(v - nb[i]) <= 1);
};

// Colours of the skin in force, read from the computed variables rather than
// hard-coded, so a palette change does not break the checks. rgbOf: a CSS
// colour as 'rgb(r,g,b)' (no blanks, the way the charts write fill=);
// cssVar: a variable on an element (default the root).
const rgbOf = value => js(`(() => { const s = document.createElement('span'); s.style.color = ${JSON.stringify(value)}; document.body.append(s);
  const c = getComputedStyle(s).color.match(/[\\d.]+/g).slice(0, 3).join(','); s.remove(); return 'rgb(' + c + ')'; })()`);
const cssVar = (name, sel = ':root') => js(`getComputedStyle(document.querySelector('${sel}')).getPropertyValue('${name}').trim()`);
// The top of the theme's colormap (--ax-cmap): its last hex stop, or the last
// stop of a named map.
const NAMED_TOP = { 'ax-teal': 'rgb(200,245,238)' };
const cmapTopOf = async () => {
  const cm = await cssVar('--ax-cmap'), stops = cm.split(/[\s,]+/).filter(t => t.startsWith('#'));
  return stops.length >= 2 ? rgbOf(stops.at(-1)) : (NAMED_TOP[cm] || 'unknown map ' + cm);
};

// The tour is loaded (any slide, no query string); loads it otherwise.
async function ensureTour() {
  if (await js(`location.pathname === '/examples/tour/index.html' && !location.search && !!window.alexplain`).catch(() => false)) return;
  await open('tour');
}

// Talk indices worth a screenshot by default: section and title slides
// (type, texture, or bare without layout) and the first slide of each chart kind.
const KEEP = `(() => { const slides = [...document.querySelectorAll('.ax-main > slide')];
  const keep = new Set(slides.map((s, i) => s.hasAttribute('texture') || s.hasAttribute('type') || (s.hasAttribute('bare') && !s.hasAttribute('layout')) ? i : -1));
  for (const k of ['scatter', 'bars', 'pie', 'join', 'matrix', 'sankey', 'venn', 'upset', 'radar', 'histogram', 'dendrogram', 'lines', 'diagram', 'datatable'])
    keep.add(slides.findIndex(s => s.querySelector(k)));
  keep.delete(-1); return [...keep].sort((a, b) => a - b); })()`;

// Every slide of the open deck one step after the other (each transition runs
// once), screenshots as prefix-NN-id (all with --shots all, else KEEP).
async function walkDeck(prefix, pause) {
  const total = await js('window.alexplain.total');
  const keep = new Set(SHOTS_ALL ? [] : await js(KEEP));
  await js('window.alexplain.go(0)'); await settle();
  for (let i = 0; i < total; i++) {
    await js(`window.alexplain.go(${i})`); await settle();
    if (!SHOTS_ALL && !keep.has(i)) continue;
    await sleep(pause);
    const id = await js(`document.querySelectorAll('.ax-main > slide')[${i}].id || ''`);
    await shot(prefix + String(i + 1).padStart(2, '0') + (id ? '-' + id : ''));
  }
}

// The tour with every chart and scatter plot drawn: charts are drawn only on
// slides near the camera, so every slide has to be the current one once.
// Kept until the next page load (window.__axDrawn).
async function drawnTour() {
  if (await js(`location.pathname === '/examples/tour/index.html' && !location.search && window.__axDrawn === true`).catch(() => false)) return;
  await open('tour');
  await js('window.alexplain.ready');
  const n = await js('window.alexplain.total');
  if (SHOTS_ALL) {
    // As before 0.39.1: step through every slide, screenshots from "charts" on.
    const firstChart = await idx('charts');
    for (let i = 0; i < n; i++) {
      await js(`window.alexplain.go(${i})`); await settle(); await sleep(i < firstChart ? 150 : 250);
      if (i >= firstChart) await shot('charts-' + String(i + 1).padStart(2, '0') + '-' + (await js(`document.querySelectorAll('slide')[${i}].id`)));
    }
  } else {
    // Cuts instead (jumps of two slides, even ones first, then the odd ones):
    // every slide is current once without riding 150 travels (walk does that).
    // A <lines reveal> left by a cut keeps its half-grown curves while its slide
    // is far (they are redrawn when it comes near), so those slides are left by
    // a single step, which draws them complete, as the old walk did.
    const order = [...Array(n).keys()].sort((a, b) => (a % 2) - (b % 2) || a - b);
    const reveals = await js(`[...document.querySelectorAll('.ax-main > slide')].map(s => !!s.querySelector('lines[reveal]'))`);
    for (const i of order) {
      await js(`window.alexplain.go(${i})`);
      if (reveals[i]) { await js(`window.alexplain.go(${i + 1 < n ? i + 1 : i - 1})`); await settle(); }
    }
    await settle(); await sleep(250);
  }
  await js('window.__axDrawn = true');
}

// From the fx section on, play() of media elements is mocked on every new
// page of the section's tab (the tab is closed with the section).
async function mockPlay() {
  const c = cur();
  if (c.mockId) return;
  c.mockId = (await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `HTMLMediaElement.prototype.play = function () {
    (window.__played ||= []).push(this.src.split('/').pop()); return Promise.resolve(); };` })).identifier;
}

// ?edit helpers.
const TOUR = 165;   // slides of examples/tour
// The overview is up (after a load or reload; cond: this is the new page).
const waitEdit = async (cond = 'true') => {
  await waitFor(`(${cond}) && window.alexplain && window.alexplain.edit`, `the overview (${cond})`);
  return awaitPage('window.alexplain.edit.ready');
};
// The Skin select of the panel set to v (a preview), then wait for the
// alexplain:skin event of that switch: the panel has filled its Skin row by
// then (its own listener was added first).
const pickSkin = async v => {
  await js(`(() => { window.__axPick = null; document.addEventListener('alexplain:skin', e => { window.__axPick = e.detail.skin; }, { once: true });
    const f = document.querySelector('#ax-edit-f-skin'); f.value = ${JSON.stringify(v)}; f.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await waitFor(`window.__axPick === ${JSON.stringify(v)} && document.querySelector('#ax-edit-f-skin').value === ${JSON.stringify(v)}`, `the preview of ${v}`);
};
const slideAt = (i, fx = 0.5) => js(`(() => { const r = document.querySelectorAll('slide')[${i}].getBoundingClientRect();
  return [r.left + r.width * ${fx}, r.top + r.height / 2]; })()`);
// Press at a, ten moves to b, release at b unless hold.
const dragTo = async ([x0, y0], [x1, y1], hold = false) => {
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0 });
  await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1 });
  for (let t = 1; t <= 10; t++) {
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * t / 10, y: y0 + (y1 - y0) * t / 10, button: 'left', buttons: 1 });
    await sleep(30);
  }
  if (!hold) await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', buttons: 0, clickCount: 1 });
};

// edit-writable: template/serve.py's Handler on a temp copy of the tour plus
// engine (and tests/fixtures/backup), built on first use, once per run.
let writable = null, writableBuilt = null;
function writableServer() { return (writableBuilt ||= buildWritable()); }
async function buildWritable() {
  const tmp = join(tmpdir(), 'alexplain-edit-' + process.pid);
  const deckDir = join(tmp, 'examples', 'tour');
  writable = { tmp, deckDir, port: null, py: null };
  await copyTour(tmp);
  await cp(join(REPO, 'tests', 'fixtures', 'backup'), join(tmp, 'tests', 'fixtures', 'backup'), { recursive: true });
  Object.assign(writable, await serveCopy(tmp));
  return writable;
}
// The tour plus engine in the folder tmp (examples/tour, engine), as the repo
// has them; removed at the end of the run (extraDirs).
const extraDirs = [];
async function copyTour(tmp) {
  const deckDir = join(tmp, 'examples', 'tour');
  extraDirs.push(tmp);
  await mkdir(deckDir, { recursive: true });
  for (const name of ['index.html', 'assets', 'demos']) await cp(join(REPO, 'examples', 'tour', name), join(deckDir, name), { recursive: true });
  await cp(join(REPO, 'engine'), join(tmp, 'engine'), { recursive: true, filter: s => !s.includes('__pycache__') });
}
// template/serve.py's Handler on the folder tmp, in a python process of its
// own: { py, port }, port null if python is missing or the server did not
// start. A section that only reads (ambient) gets a second one on a copy of its own, so it does not
// crowd edit-writable's server (with both on one, connections were refused).
const extraServers = [];
async function serveCopy(tmp) {
  const serverPy = [
    'import functools, http.server, importlib.util, pathlib, sys',
    'spec = importlib.util.spec_from_file_location("serve", sys.argv[1])',
    'mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)',
    'root = pathlib.Path(sys.argv[2]); mod.HERE = root; mod.ROOT = root',
    // serve.py's own Server (listen backlog 128) and Handler (keep-alive):
    // the ?edit sections load the tour over a few connections, not over one
    // per file (with HTTP/1.0 a --full run left about 2000 sockets in
    // TIME_WAIT, and its occasional net::ERR_NO_BUFFER_SPACE named files of
    // these sections).
    'srv = mod.Server(("127.0.0.1", 0), functools.partial(mod.Handler, directory=str(root)))',
    'print(srv.server_address[1], flush=True)',
    'srv.serve_forever()',
  ].join('\n');
  let py = null;
  const port = await new Promise(res => {
    try { py = spawn('python', ['-c', serverPy, join(REPO, 'template', 'serve.py'), tmp], { stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch { res(null); return; }
    const t = setTimeout(() => res(null), 10000);
    py.on('error', () => { clearTimeout(t); res(null); });
    py.on('exit', () => { clearTimeout(t); res(null); });
    py.stdout.once('data', d => { clearTimeout(t); res(Number(String(d).trim()) || null); });
  });
  return { py, port };
}

// --- sections ------------------------------------------------------------------
const SECTIONS = [];
const section = (name, run) => SECTIONS.push({ name, run });
const GROUPS = { charts: ['scatter', 'diagrams', 'tables', 'bars', 'join', 'matrix', 'venn', 'radar', 'dendrogram', 'lines', 'stack'] };

section('nav', async () => {
  // Tour (examples/tour): basics, demos, morph, path morph, themes, texture;
  // its chart parts are checked further down.
  await open('tour');

  const total = await js('window.alexplain.total');
  check('deck loaded', total > 5, `total=${total}`);
  check('theme dark at start', (await js('document.documentElement.dataset.axTheme')) === 'dark');
  await key('Home'); await settle();
  check('Home -> first slide', (await js('window.alexplain.index')) === 0);
  await key('ArrowRight'); await settle();
  check('arrow right -> slide 2', (await js('window.alexplain.index')) === 1);
  check('hash follows', (await js('location.hash')) === '#heading');
  await key('ArrowLeft'); await settle();
  check('arrow left -> slide 1', (await js('window.alexplain.index')) === 0);
  await key('1'); await key('0'); await key('Enter'); await settle();
  check('10 + Enter -> slide 10', (await js('window.alexplain.index')) === 9);

  // Rapid presses: retargeting must end exactly on the last target.
  await key('Home'); await settle();
  for (let i = 0; i < 4; i++) await key('ArrowRight');
  await settle();
  const pose = await js(`getComputedStyle(document.querySelector('.ax-main')).transform`);
  check('rapid paging lands on slide 5', (await js('window.alexplain.index')) === 4 && pose.includes('-7680'), pose);

  // The HUD knows the current slide (tests/fixtures/skins/hooks.html): layout,
  // bare, a demo-only slide, a full picture and the ramp of a textured slide;
  // switched with its text colours (halfway through a travel), at once after a jump.
  await openUrl(`${base}/tests/fixtures/skins/hooks.html`);
  const hudMarks = `(() => { const h = document.querySelector('.ax-stage > .ax-hud');
    return ['data-ax-layout', 'data-ax-bare', 'data-ax-demo-only', 'data-ax-picture'].filter(a => h.hasAttribute(a)).map(a => a.slice(8) + '=' + h.getAttribute(a))
      .concat(getComputedStyle(h).getPropertyValue('--ax-ramp-1').trim() ? ['ramp'] : []).join(' '); })()`;
  const marks = {};
  for (const id of ['plain', 'tex', 'split', 'demo', 'bare', 'full', 'pic']) { await goId(id); await settle(); marks[id] = await js(hudMarks); }
  check('HUD: data-ax-layout, -bare, -demo-only, -picture and the ramp of the current slide', JSON.stringify(marks) === JSON.stringify({
    plain: '', tex: 'bare= ramp', split: 'layout=split', demo: 'demo-only=', bare: 'bare=', full: 'layout=full picture=', pic: 'picture=' }), JSON.stringify(marks));
  const tex1 = await js(`[getComputedStyle(document.querySelector('slide#tex')).getPropertyValue('--ax-ramp-1').trim(),
    getComputedStyle(document.querySelector('slide#plain')).getPropertyValue('--ax-ramp-1').trim()]`);
  check('the ramp is on a textured slide (and not on a plain one)', /^rgb/.test(tex1[0]) && tex1[1] === '', JSON.stringify(tex1));
  await goId('demo'); await settle();
  await goId('bare'); await sleep(150);
  const early = await js(hudMarks);
  await sleep(900);
  const late = await js(hudMarks);
  await settle();
  check('HUD during a travel: the old slide\'s marks before the middle, the new one\'s after', early === 'demo-only=' && late === 'bare=', JSON.stringify([early, late]));
  const jumped = await js(`(() => { window.alexplain.go(${await idx('split')}); return ${hudMarks}; })()`);
  check('HUD after a jump: the new slide\'s marks at once', jumped === 'layout=split', jumped);
  await settle();
});

section('walk', async () => {
  // Every slide of both example decks, one step at a time: each transition
  // runs once (console errors are checked at the end). Coverage only, no
  // timing, so with ?speed=100 (every transition in 100 ms); walkDeck waits
  // on alexplain.moving after each step.
  await open('tour', '?speed=100');
  check('walk: ?speed=100 overrides <deck speed>', (await deckSpeed()) === 100);
  await walkDeck('tour-', 150);
  await open('halloween', '?speed=100');
  await walkDeck('night-', 100);
});

section('theme', async () => {
  await ensureTour();
  // No theme switch: T alone does nothing; the theme is the skin's.
  const was = await js('window.alexplain.skin + " " + document.documentElement.dataset.axTheme');
  await key('t'); await sleep(300); await settle();
  check('T alone changes nothing (no theme switch)', (await js('window.alexplain.skin + " " + document.documentElement.dataset.axTheme')) === was && was === 'riso-dark dark', was);
  await toggleTheme();
  check('riso-light: the theme is light', (await js('window.alexplain.theme + " " + document.documentElement.dataset.axTheme')) === 'light light');
  await shot('theme-light');
  await toggleTheme();
  check('riso-dark: back to dark', (await js('document.documentElement.dataset.axTheme')) === 'dark');
});

section('demos', async () => {
  await ensureTour();
  // Demo focus.
  await js(`window.alexplain.go(${await js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === 'demo')`)})`);
  await settle(); await sleep(800);
  const demoIdx = await js('window.alexplain.index');
  // Centre of the +1 button in page coordinates.
  const btn = await js(`(() => { const f = document.querySelector('slide#demo iframe');
    const r = f.getBoundingClientRect(), b = f.contentDocument.getElementById('plus').getBoundingClientRect();
    const s = r.width / f.offsetWidth; return [r.left + (b.left + b.width / 2) * s, r.top + (b.top + b.height / 2) * s]; })()`);
  const counter = `document.querySelector('slide#demo iframe').contentDocument.getElementById('n').textContent`;
  await click(btn[0], btn[1]);
  await sleep(300);
  const before = Number(await js(counter));
  check('click in demo gives it the focus', (await js(`document.activeElement.tagName`)) === 'IFRAME');
  const frame = await js(`[document.querySelector('slide#demo demo').classList.contains('ax-has-keys'), getComputedStyle(document.querySelector('slide#demo demo'), '::after').borderTopColor, document.hasFocus()].join(' ')`);
  check('accent frame visible', frame.startsWith('true') && !frame.includes('rgba(0, 0, 0, 0)'), frame);
  await key('ArrowRight'); await sleep(100);
  check('arrow in demo does not page', (await js('window.alexplain.index')) === demoIdx);
  check('arrow in demo counts', (await js(counter)) === String(before + 1));
  await key('Escape'); await sleep(100);
  check('Esc takes the focus back', (await js(`document.activeElement.tagName`)) !== 'IFRAME');
  check('accent frame gone again', !(await js(`document.querySelector('slide#demo demo').classList.contains('ax-has-keys')`)));
  await key('ArrowRight'); await settle();
  check('afterwards the arrow pages again', (await js('window.alexplain.index')) === demoIdx + 1);
  await key('ArrowLeft'); await settle(); await sleep(100);
  await click(btn[0], btn[1]); await sleep(100);
  await key('PageDown'); await settle();
  check('PgDn in demo pages anyway', (await js('window.alexplain.index')) === demoIdx + 1);
  await key('ArrowLeft'); await settle(); await sleep(100);
  await click(btn[0], btn[1]); await sleep(100);
  await click(300, 900); await sleep(100);   // empty demo background
  check('click on demo background: frame gone', !(await js(`document.querySelector('slide#demo demo').classList.contains('ax-has-keys')`)));
  await key('ArrowRight'); await settle();
  check('click beside controls: arrow pages again', (await js('window.alexplain.index')) === demoIdx + 1);

  // Demo learned the theme.
  await toggleTheme(); await sleep(200);
  check('demo receives the theme via postMessage', (await js(`document.querySelector('slide#demo iframe').contentDocument.documentElement.dataset.theme`)) === 'light');
  await themeTo('dark');

  // Pager: arrows in the bottom corners on slides with a <demo>, always shown.
  await goId('demo'); await settle();
  const pagerAt = dir => js(`(() => { const b = document.querySelector('.ax-stage > .ax-hud > .ax-pager-${dir}');
    if (getComputedStyle(b).display === 'none') return null; const r = b.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2, r.left, r.bottom, innerWidth, innerHeight]; })()`);
  const nextAt = await pagerAt('next'), prevAt = await pagerAt('prev');
  check('pager: both arrows shown on a demo slide, in the bottom corners', !!nextAt && !!prevAt && prevAt[0] < 120 && nextAt[0] > nextAt[4] - 120
    && nextAt[3] > nextAt[5] - 60, JSON.stringify([prevAt, nextAt]));
  await shot('pager');
  await click(btn[0], btn[1]); await sleep(100);
  await click(nextAt[0], nextAt[1]); await settle();
  check('pager: a click on the right arrow pages on, even while the demo holds the keys', (await js('window.alexplain.index')) === demoIdx + 1);
  check('pager: no arrows on a slide without a demo', (await pagerAt('next')) === null || !!(await js(`document.querySelectorAll('slide')[window.alexplain.index].querySelector('demo')`)));
  await goId('demo'); await settle();
  await click(prevAt[0], prevAt[1]); await settle();
  check('pager: the left arrow pages back, the button takes no focus', (await js('window.alexplain.index')) === demoIdx - 1
    && (await js('document.activeElement.localName')) !== 'button');
});

section('demo-import', async () => {
  // A page imported with engine/demo_import.py (examples/tour/demos/widget/, from
  // tests/fixtures/demo-import/site/): everything it loads comes from the copy,
  // and the theme bridge makes it follow the deck in every theme, from the
  // first paint on, with the site's header and footer hidden.
  const W = `document.querySelector('slide#demo-import iframe')`;
  const state = () => js(`(() => { const f = ${W}, d = f.contentDocument, w = f.contentWindow, r = d.documentElement;
    const deck = getComputedStyle(document.documentElement);
    const hex = c => '#' + c.match(/\\d+/g).slice(0, 3).map(v => Number(v).toString(16).padStart(2, '0')).join('');
    const px = d.getElementById('swatch').getContext('2d').getImageData(50, 50, 1, 1).data;
    return { skin: r.dataset.skin, polarity: r.dataset.theme, marked: r.hasAttribute('data-alexplain-demo'),
      bg: hex(getComputedStyle(d.body).backgroundColor), deckBg: deck.getPropertyValue('--ax-bg').trim(),
      swatch: '#' + [...px].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''), accent: deck.getPropertyValue('--ax-accent').trim(),
      chrome: [...d.querySelectorAll('body > header, body > footer')].map(e => getComputedStyle(e).display).join(' '),
      font: getComputedStyle(d.body).fontFamily, changes: w.themeChanges,
      parts: [...d.querySelectorAll('#status li')].map(l => l.textContent).sort().join(', ') }; })()`);
  const ALL = 'data: ok, lib: ok, module asset: ok, module: ok, relative: ok, series: ok, worker: ok';
  const waitParts = async () => { for (let i = 0; i < 50 && (await state().catch(() => ({ parts: '' }))).parts.split(', ').length < 7; i++) await sleep(100); };

  // Started in light: the bridge reads the deck's theme while the page's <head>
  // runs, so the canvas has the deck's accent without any themechange event.
  await openUrl(`${base}/examples/tour/index.html?skin=riso-light`);
  await goId('demo-import'); await settle();
  await js(`new Promise(r => { const f = ${W}; if (f.contentDocument?.readyState === 'complete' && f.contentWindow.themeChanges !== undefined) r(); else f.addEventListener('load', () => r(), { once: true }); })`);
  await waitParts();
  let s = await state();
  check('demo-import: every part of the copy loads (lib, data, series, relative, worker, module, module asset)', s.parts === ALL, s.parts);
  check('demo-import: first paint already in the deck theme (no themechange needed)', s.skin === 'light' && s.swatch === s.accent && s.changes === 0, JSON.stringify(s));
  // T cycles dark light: from light that is dark, then light again. The
  // alber.me profile maps the deck's dark to the site's skin grey.
  for (let k = 1; k <= 2; k++) {
    await toggleTheme(); await sleep(300);
    const theme = await js('window.alexplain.theme');
    s = await state();
    check(`demo-import ${theme}: one themechange per switch`, s.changes === k, s.changes);
    check(`demo-import ${theme}: skin and polarity, page background = deck background, canvas re-read its palette`,
      s.skin === (theme === 'dark' ? 'grey' : 'light') && s.polarity === theme && s.bg === s.deckBg && s.swatch === s.accent && s.marked, JSON.stringify(s));
    check(`demo-import ${theme}: header and footer hidden, deck font`, s.chrome === 'none none' && /Inter/.test(s.font), JSON.stringify([s.chrome, s.font]));
    await shot(`demo-import-${theme}`);
  }

  // Opened on its own the copy keeps its own look and works the same.
  await cdp('Page.navigate', { url: `${base}/examples/tour/demos/widget/index.html` });
  for (let i = 0; i < 50 && (await js(`document.querySelectorAll('#status li').length`).catch(() => 0)) < 7; i++) await sleep(100);
  const own = await js(`(() => { const r = document.documentElement; return { skin: r.dataset.skin, marked: r.hasAttribute('data-alexplain-demo'),
    bg: getComputedStyle(document.body).backgroundColor, header: getComputedStyle(document.querySelector('body > header')).display,
    style: r.getAttribute('style') || '', parts: [...document.querySelectorAll('#status li')].map(l => l.textContent).sort().join(', ') }; })()`);
  check('demo-import standalone: own look (own skin, header shown, nothing set by the bridge), every part loads',
    own.skin === 'dark' && !own.marked && own.bg === 'rgb(16, 32, 48)' && own.header !== 'none' && !own.style.includes('--') && own.parts === ALL, JSON.stringify(own));
  await shot('demo-import-standalone');
});

section('ultrawide', async () => {
  await ensureTour();
  // Ultra-wide window: the full-bleed picture fills the strips, the
  // neighbours stay out of sight.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === 'image'))`); await settle(); await sleep(200);
  const wide = await js(`(() => {
    const img = document.querySelector('slide#image img').getBoundingClientRect();
    const next = document.querySelector('slide#image-with-title').getBoundingClientRect();
    const prev = document.querySelector('slide#list').getBoundingClientRect();
    return { l: img.left, r: img.right, t: img.top, b: img.bottom, next: next.left, prev: prev.right };
  })()`);
  check('ultra-wide: picture fills the strips', wide.l <= 0 && wide.r >= 2560 && wide.t <= 0 && wide.b >= 1080, JSON.stringify(wide));
  check('ultra-wide: neighbours invisible', wide.next >= 2560 && wide.prev <= 0, JSON.stringify(wide));
  await shot('ultrawide-full');
  await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === 'heading'))`); await settle(); await sleep(200);
  await shot('ultrawide-text');

  // --ax-bleed (the larger bleed) and --ax-slide-clip: window, on
  // tests/fixtures/skins/hooks.html (own/hooks.css: a band along the window
  // edge on plain slides); the slide spacing (gap 40 plus twice the bleed),
  // rounded to whole steps by a skin with --ax-snap (own/grid.css).
  await openUrl(`${base}/tests/fixtures/skins/hooks.html`);
  const bleeds = () => js(`(() => { const s = getComputedStyle(document.querySelector('.ax-stage'));
    return ['--ax-bleed-x', '--ax-bleed-y', '--ax-bleed'].map(n => s.getPropertyValue(n).trim()).join(' '); })()`);
  const clipOf = id => js(`(() => { const s = getComputedStyle(document.querySelector('slide#${id}')); return s.overflow + ' ' + s.clipPath; })()`);
  const spacing = () => js(`(() => { const s = [...document.querySelectorAll('.ax-main > slide')]; return parseFloat(s[1].style.left) - parseFloat(s[0].style.left); })()`);
  const onPlace = () => js(`Math.round(document.querySelector('slide#plain').getBoundingClientRect().left)`);
  const accentRgb = await rgbOf(await cssVar('--ax-accent'));
  const edge = (await pixelAt(10, 540)).join();
  check('ultra-wide: --ax-bleed-x/-y and --ax-bleed (the larger) on the stage', (await bleeds()) === '320px 0px 320px', await bleeds());
  const clip = await clipOf('plain');
  check('--ax-slide-clip: window: a plain slide clips at the window edge, per axis, and paints its band into the bleed',
    /^visible inset\(0px -320px\)$/.test(clip) && `rgb(${edge})` === accentRgb, JSON.stringify([clip, edge, accentRgb]));
  check('slide spacing: slide, gap 40 and twice the bleed', (await spacing()) === 2600, String(await spacing()));
  await js(`window.alexplain.setSkin('own/grid.css')`); await sleep(200);
  const snapped = { sp: await spacing(), left: await onPlace(), clip: await clipOf('plain'), edge: (await pixelAt(10, 540)).join(), bg: await rgbOf(await cssVar('--ax-bg')) };
  check('--ax-snap: 24px: the slide spacing rounded up to whole steps (2616), the camera on the slide again; slate clip at the slide edge',
    snapped.sp === 2616 && snapped.left === 320 && snapped.clip === 'hidden none' && `rgb(${snapped.edge})` === snapped.bg, JSON.stringify(snapped));
  // --ax-snap without --ax-slide-spacing: grid: the spacing stays (blueprint sets both).
  await js(`(document.documentElement.style.setProperty('--ax-slide-spacing', 'free'), window.alexplain.setSkin(window.alexplain.skin), true)`); await sleep(200);
  const free = { sp: await spacing(), left: await onPlace() };
  await js(`(document.documentElement.style.removeProperty('--ax-slide-spacing'), true)`);
  check('--ax-snap alone (no --ax-slide-spacing: grid): the spacing is not rounded', free.sp === 2600 && free.left === 320, JSON.stringify(free));
  await js(`window.alexplain.setSkin('own/hooks.css')`); await sleep(200);
  check('back to a skin without a grid: the spacing is gap plus bleed again', (await spacing()) === 2600 && (await onPlace()) === 320);
  // 4:3: the bleed above and below; the clip lets out only that axis.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const tall = { b: await bleeds(), clip: await clipOf('plain'), sp: await spacing() };
  check('4:3: --ax-bleed is the y bleed, the window clip only above and below, the spacing gap only', tall.b === '0px 180px 180px'
    && /^visible inset\(-180px 0px\)$/.test(tall.clip) && tall.sp === 1960, JSON.stringify(tall));
  await shot('ultrawide-hooks-4-3');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  await openUrl(`${base}/tests/fixtures/skins/hooks.html?print`);
  const paper = { clip: await clipOf('plain'), b: await bleeds() };
  check('--ax-slide-clip: window on paper: the slide clips at its edge, no bleed', paper.clip === 'hidden none' && paper.b === '0px 0px 0px', JSON.stringify(paper));
});

section('morph', async () => {
  await ensureTour();
  await goId('morph-a'); await settle();
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const id of ['morph-b', 'morph-travel', 'morph-b', 'morph-a']) {
    await goId(id);
    check('reduced motion: cut to ' + id, await js(`location.hash === '#${id}' && !alexplain.moving && (${clean}) === '0 0 0'`));
  }
  await cdp('Emulation.setEmulatedMedia', { features: [] });
  // Morph, stay (default): camera cuts, stand-ins glide, originals hidden.
  const boxLeft = `document.querySelector('.ax-morph div') ? document.querySelector('.ax-morph div').getBoundingClientRect().left : null`;
  await js(`window.alexplain.go(${await idx('morph-a')})`); await settle(); await sleep(100);
  const mainA = await tx('.ax-main');
  // Read mid-change with the clock held (midway): a wall-clock sleep landed
  // near the end of the glide under load (box at 1110.9).
  const halfMs = Math.round((await deckSpeed()) * 0.5);
  await midway(() => key('ArrowRight'), halfMs);
  const midStay = { cam: await tx('.ax-main'), box: await js(boxLeft), n: await js(`document.querySelector('.ax-morph').children.length`), moving: await js('window.alexplain.moving') };
  check('morph stay: camera cuts at once', midStay.cam !== mainA && midStay.moving, JSON.stringify(midStay));
  check('morph stay: box glides', midStay.box > 210 && midStay.box < 1110 && midStay.n >= 3, JSON.stringify(midStay));
  await shot('morph-stay-mid');
  await thaw();
  check('morph stay: cleaned up afterwards', (await js(clean)) === '0 0 0', await js(clean));
  const endBox = await js(`document.querySelector('slide#morph-b [morph=box]').getBoundingClientRect().left`);
  check('morph stay: box at its target', Math.abs(endBox - 1120) < 1, String(endBox));

  // Morph, travel: camera moves, the stand-in rides along.
  await midway(() => key('ArrowRight'), halfMs);
  const midTravel = { moving: await js('window.alexplain.moving'), n: await js(`document.querySelector('.ax-morph').children.length`), box: await js(boxLeft) };
  check('morph travel: ride with stand-in', midTravel.moving && midTravel.n === 1 && midTravel.box > 170 && midTravel.box < 1110, JSON.stringify(midTravel));
  await shot('morph-travel-mid');
  await thaw();
  check('morph travel: cleaned up afterwards', (await js(clean)) === '0 0 0', await js(clean));

  // Hammering the keys through morphs must leave nothing behind.
  await js(`window.alexplain.go(${await idx('morph-a')})`); await settle();
  await key('ArrowRight'); await sleep(60); await key('ArrowRight'); await sleep(60); await key('ArrowLeft'); await sleep(60); await key('ArrowLeft');
  await settle(); await sleep(100);
  check('morph: rapid paging leaves nothing behind', (await js(clean)) === '0 0 0' && (await js('window.alexplain.index')) === await idx('morph-a'), await js(clean));
  const placed = await js(`[...document.querySelectorAll('slide')].every((s, i, all) => i === 0 || parseFloat(s.style.left) > parseFloat(all[i - 1].style.left))`);
  check('morph: every slide back in its place', placed);

  // morph-a -> morph-b in every shipped skin (engine/core/skins.js SKINS;
  // dark, one change each, switched at run time): the stand-ins are up
  // mid-morph and gone after, no console error. Skins restyle text and boxes,
  // and the stand-ins copy those styles. At ?speed=400 to keep it short;
  // morph-a is reached by a jump (a step back from morph-b would run the
  // morph once more). Most of the time is setSkin grading the tour's pictures.
  // The stand-ins are counted in the same task as next(): they are made there,
  // and the grading ahead after a switch can block the main thread for longer
  // than the morph lasts, so a sample after a sleep could find it over.
  await openUrl(`${base}/examples/tour/index.html?speed=400`);
  const skins = await js(`import('/engine/core/skins.js').then(m => m.SKINS)`);
  const morphErrFrom = errors.length, bad = [];
  const a = await idx('morph-a');
  for (const s of skins) {
    await js(`window.alexplain.setSkin(${JSON.stringify(s)})`);
    await js('window.alexplain.go(0)'); await js(`window.alexplain.go(${a})`); await settle(); await sleep(50);
    const mid = await js(`(() => { window.alexplain.next(); return document.querySelector('.ax-morph').children.length; })()`);
    await settle(); await sleep(50);
    const after = await js(clean);
    if (!(mid >= 3 && after === '0 0 0' && (await js('window.alexplain.skin')) === s)) bad.push({ s, mid, after });
  }
  check(`morph-a -> morph-b in every shipped skin (${skins.length}): stand-ins mid-morph, cleaned up after, no console errors`,
    skins.length > 2 && bad.length === 0 && errors.length === morphErrFrom, JSON.stringify([bad, errors.slice(morphErrFrom)]));

  // brutal and comic keep the incoming title stand-in opaque mid-morph
  // (.ax-morph > h1[data-ax-side="in"] { opacity: 1 !important }), so the band
  // or caption box stays solid while the outgoing one fades above it. The
  // stand-ins carry data-ax-side (in, out); the incoming one comes first, so
  // the outgoing one is drawn above it. Time is frozen at the middle of the morph
  // (performance.now held, which the tween reads); slate is the control, where
  // both stand-ins fade.
  await openUrl(`${base}/tests/fixtures/skins/morph-title.html`);
  const realNow = await js(CLOCK);
  const titleMid = async skin => {
    await js(`window.alexplain.setSkin(${JSON.stringify(skin)})`); await sleep(150);
    await goId('one'); await settle(); await sleep(50);
    await js('__axFreeze()'); await goId('two');
    await js('__axStep(500)'); await sleep(250);
    const r = await js(`[...document.querySelector('.ax-morph').children].filter(c => c.localName === 'h1')
      .map(c => ({ text: c.textContent.trim(), side: c.getAttribute('data-ax-side'), op: Number(getComputedStyle(c).opacity), inline: Number(c.style.opacity || 1) }))`);
    if (skin === 'brutal' || skin === 'comic') await shot(`morph-title-mid-${skin}`);
    await js('__axStep(5000)'); await js('__axThaw()'); await settle(); await sleep(50);
    return r;
  };
  const tm = {};
  for (const s of ['slate', 'brutal', 'comic']) tm[s] = await titleMid(s);
  const inOut = l => [l.find(c => c.text.startsWith('A second')) || {}, l.find(c => c.text.startsWith('The first')) || {}];
  const half = v => v > 0.2 && v < 0.8;
  const [sIn, sOut] = inOut(tm.slate);
  check('morph title, slate (control): frozen mid-morph, two title stand-ins, the incoming one first, marked in and out, both half faded',
    realNow && tm.slate.length === 2 && tm.slate[0] === sIn && sIn.side === 'in' && sOut.side === 'out' && half(sIn.op) && half(sOut.op), JSON.stringify(tm.slate));
  for (const s of ['brutal', 'comic']) {
    const [i, o] = inOut(tm[s]);
    check(`morph title, ${s}: frozen mid-morph, the incoming title stand-in (data-ax-side in) is opaque under the fading outgoing one`,
      tm[s].length === 2 && tm[s][0] === i && i.side === 'in' && i.op === 1 && half(i.inline) && half(o.op), JSON.stringify(tm[s]));
  }

  // Stand-ins know their slide (tests/fixtures/skins/hooks.html, own/hooks.css):
  // markers and the text colours of the slide they come from; a single
  // stand-in switches from the old slide's to the new one's at the middle.
  // "plain" -> "tex": two title stand-ins (different text), one for the muted
  // line (same text, gets at= on "tex"); "tex2" -> "split": one h2.
  await openUrl(`${base}/tests/fixtures/skins/hooks.html?speed=2000`);
  const standIns = () => js(`[...document.querySelector('.ax-morph').children].map(c => { const cs = getComputedStyle(c);
    return { tag: c.localName, text: c.textContent.trim(), layout: c.getAttribute('data-ax-layout'), bare: c.hasAttribute('data-ax-bare'),
      tex: c.getAttribute('data-ax-texture'), at: c.getAttribute('data-ax-at'), first: c.hasAttribute('data-ax-first'),
      fg: cs.getPropertyValue('--ax-fg').trim(), muted: cs.getPropertyValue('--ax-muted').trim(), accent: cs.getPropertyValue('--ax-accent').trim(),
      align: cs.alignContent, deco: cs.textDecorationLine, outline: cs.outlineStyle, outlineColor: cs.outlineColor }; })`);
  const varsOf = id => js(`(() => { const s = getComputedStyle(document.querySelector('slide#${id}'));
    return { fg: s.getPropertyValue('--ax-fg').trim(), muted: s.getPropertyValue('--ax-muted').trim(), accent: s.getPropertyValue('--ax-accent').trim() }; })()`);
  const vPlain = await varsOf('plain'), vTex = await varsOf('tex');
  // Read with the clock held (midway), at 400 and 1600 of the 2000 ms: by
  // wall clock a read held up for some 400 ms under load found the morph over
  // (no stand-ins left, moving false; a 500 ms long task before the second
  // read reproduces it).
  const later = ms => js(`(__axStep(${ms}), ${frames2})`);
  await goId('plain'); await settle();
  await midway(() => goId('tex'), 400);
  const m1 = await standIns();
  await later(1200);
  const m2 = await standIns();
  await thaw();
  const by = (list, text) => list.find(c => c.text === text) || {};
  const [hOut, hIn, p1, p2] = [by(m1, 'Plain title'), by(m1, 'Textured title'), by(m1, 'a muted line'), by(m2, 'a muted line')];
  check('stand-ins: the outgoing title has the old slide\'s marks and colours, the incoming one the new slide\'s',
    vPlain.muted !== vTex.muted && hOut.first && !hOut.tex && hOut.fg === vPlain.fg && hOut.muted === vPlain.muted
    && hIn.first && hIn.tex === 'accent' && hIn.fg === vTex.fg && hIn.muted === vTex.muted && hIn.accent === vTex.accent
    && !hIn.layout && hIn.bare && !hIn.at, JSON.stringify([vPlain, vTex, hOut, hIn]));
  check('stand-ins: skin rules on the marks apply (first child, textured slide) and the copied text decoration',
    hOut.outline === 'dashed' && hIn.outline === 'dashed' && hOut.deco === 'underline' && hIn.outlineColor === (await rgbOf(vTex.accent)).replace(/,/g, ', '),
    JSON.stringify([hOut, hIn]));
  check('stand-ins: a single one carries the old slide until the middle, the new one after (marks, at=, colours); align-content kept',
    m1.length === 3 && m2.length === 3 && !p1.tex && !p1.at && !p1.first && p1.muted === vPlain.muted && p1.align === 'center'
    && p2.tex === 'accent' && p2.at === '400 640 1120 120' && p2.muted === vTex.muted && p2.align === 'center', JSON.stringify([p1, p2]));
  await goId('tex2'); await settle();
  await midway(() => goId('split'), 400);
  const s1 = await standIns();
  await later(1200);
  const s2 = await standIns();
  await thaw();
  check('stand-ins: data-ax-layout and data-ax-texture from the slide of the moment (textured run -> split)',
    s1.length === 1 && s1[0].tex === 'accent' && !s1[0].layout && s1[0].first && s2.length === 1 && s2[0].layout === 'split' && !s2[0].tex && s2[0].first,
    JSON.stringify([s1, s2]));
  check('stand-ins: cleaned up afterwards', (await js(clean)) === '0 0 0', await js(clean));
});

section('panels', async () => {
  // slate's panels (the engine's defaults), not the tour's own skin.
  await open('tour', '?skin=slate');
  // glass: as clear as possible, an effect: a little blur and tint, a halo
  // on the text, grain and sheen as background layers, a light edge; above
  // the full picture.
  await goId('glass'); await settle();
  const glass = await js(`(() => {
    const g = document.querySelector('slide#glass .glass'), r = g.getBoundingClientRect(), cs = getComputedStyle(g);
    return [cs.backdropFilter, g.contains(document.elementFromPoint(r.left + 20, r.top + 20)), cs.backgroundColor, cs.textShadow !== 'none',
      cs.backgroundImage.startsWith('url("data:image/svg+xml') && cs.backgroundImage.includes('linear-gradient'), (cs.boxShadow.match(/inset/g) || []).length].join(' | ');
  })()`);
  check('panels: glass is clear (slate: blur 5px, tint 14 %), lies above the picture, halo, grain and sheen, light edge',
    /^blur\(5px\) saturate\(1\.25\) \| true \| color\(srgb [\d.e-]+ [\d.e-]+ [\d.e-]+ \/ 0\.14\) \| true \| true \| 2$/.test(glass), glass);
  // The morph from glass to milk mixes blur and tint; read at half the change on a frozen clock.
  const half = (await deckSpeed()) / 2;
  await midway(() => key('ArrowRight'), half);
  const mid = await js(`(() => { const c = document.querySelector('.ax-morph > div');
    return c ? [c.style.backdropFilter, c.style.backgroundColor, c.style.boxShadow.includes('inset'), document.querySelector('slide#glass').style.opacity !== ''].join(' | ') : 'no clone'; })()`);
  const blur = Number((/blur\(([\d.]+)px\)/.exec(mid) || [])[1]), alpha = Number((/rgba\([^)]*, ([\d.]+)\)/.exec(mid) || [])[1]);
  check('panels morph glass -> milk: the stand-in mixes blur and tint, the slides cross-fade',
    blur > 5 && blur < 30 && alpha > 0.14 && alpha < 0.7 && /\| true \| true$/.test(mid), mid);
  await shot('panels-glass-milk-mid');
  await thaw();
  check('panels morph glass -> milk: cleaned up afterwards', (await js(clean)) === '0 0 0', await js(clean));
  await shot('panels-glass-milk');
  await goId('glass-title'); await settle();
  check('panels: a child without at lies above the full picture', await js(`(() => {
    const p = document.querySelector('slide#glass-title p.milk'), r = p.getBoundingClientRect();
    return p.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  })()`));

  // smoke and milk do not follow the theme: the computed look of all three is the same in both.
  const look = () => js(`[...document.querySelectorAll('slide#glass-shapes :is(.smoke, .milk, .glass)')].map(e => { const s = getComputedStyle(e);
    return [e.className, s.backdropFilter, s.borderRadius, s.backgroundColor, s.color, s.boxShadow, s.textShadow].join(' ~ '); }).join(' | ')`);
  const theme0 = await js('document.documentElement.dataset.axTheme || ""');
  await js(`document.documentElement.dataset.axTheme = 'dark'`);
  const lookDark = await look();
  await js(`document.documentElement.dataset.axTheme = 'light'`);
  const lookLight = await look();
  await js(`document.documentElement.dataset.axTheme = ${JSON.stringify(theme0)}`);
  check('panels: smoke, milk and glass the same in dark and light', lookDark === lookLight, lookDark + ' / ' + lookLight);
  check('panels: slate smoke and milk at the engine density 70 %, blur 30px, corners 24px',
    /smoke ~ blur\(30px\) saturate\(1\.3\) ~ 24px ~ color\(srgb [^/]+\/ 0\.7\) ~ rgb\(255, 255, 255\)/.test(lookDark)
    && /milk ~ blur\(30px\) saturate\(1\.4\) ~ 24px ~ color\(srgb 1 1 1 \/ 0\.7\) ~ rgb\(17, 19, 23\)/.test(lookDark), lookDark);
  const accents = await js(`[...document.querySelectorAll('slide#glass-shapes .accent')].map(e => getComputedStyle(e).color).join(' | ')`);
  check('panels: accent lighter on smoke, darker on milk', (([a, b]) => a && b && a !== b)(accents.split(' | ')), accents);
  // smoke -> milk: the tint glides from dark to light at the same blur.
  await goId('smoke'); await settle();
  await midway(() => key('ArrowRight'), half);
  const bannerMid = await js(`(() => { const c = document.querySelector('.ax-morph > div');
    return c ? [c.style.backdropFilter, c.style.backgroundColor, c.style.boxShadow.includes('inset')].join(' | ') : 'no clone'; })()`);
  const red = Number((/rgba?\((\d+)/.exec(bannerMid) || [])[1]);
  check('panels morph smoke -> milk: the tint glides from dark to light, blur and edge stay', /^blur\(30px\)/.test(bannerMid) && red > 30 && red < 225 && bannerMid.endsWith('true'), bannerMid);
  await shot('panels-smoke-milk-mid');
  await thaw();
  await shot('panels-milk');
});

// The promise of smoke and milk, measured from pixels: text 7:1 and .muted
// 4.5:1 over a light picture and over a hard light-dark edge under the text
// (tests/fixtures/panels/), in skins of every material (glass, a coloured
// tint, a phosphor window, a sticky note, a printed slab), in both themes;
// and the panel looks the same in dark and light. A pixel counts when the
// text covers at least half of it (from a shot with and one without the
// text); its contrast is the text colour against the shot without text.
section('panel-contrast', async () => {
  const lum = ([r, g, b]) => [r, g, b].map(c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
    .reduce((a, c, k) => a + c * [0.2126, 0.7152, 0.0722][k], 0);
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const probe = id => js(`(() => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    return [...document.querySelectorAll('slide#${id} :is(.smoke, .milk)')].map(p => {
      const group = muted => { const rects = []; let col;
        for (const el of p.querySelectorAll(muted ? '.muted' : 'p:not(.muted)')) {
          col = rgb(getComputedStyle(el).color);
          const rg = document.createRange(); rg.selectNodeContents(el);
          for (const q of rg.getClientRects()) rects.push([q.x, q.y, q.width, q.height]);
        }
        return { col, rects }; };
      const r = p.getBoundingClientRect();
      return { role: p.classList.contains('smoke') ? 'smoke' : 'milk', box: [r.x, r.y, r.width, r.height], text: group(false), muted: group(true) };
    });
  })()`);
  const worst = (withT, noT, L) => {
    const tl = lum(L.col); let min = Infinity, n = 0;
    for (const [x, y, w, h] of L.rects) for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(noT.h, Math.ceil(y + h)); yy++)
      for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(noT.w, Math.ceil(x + w)); xx++) {
        const i = (yy * noT.w + xx) * noT.bpp;
        let best = 0, cov = 0;
        for (let k = 0; k < 3; k++) { const d = Math.abs(L.col[k] - noT.px[i + k]); if (d > best) { best = d; cov = Math.abs(withT.px[i + k] - noT.px[i + k]) / d; } }
        if (best < 12 || cov < 0.5) continue;
        n++; min = Math.min(min, ratio(tl, lum([noT.px[i], noT.px[i + 1], noT.px[i + 2]])));
      }
    return n ? min : 0;
  };
  const screen = async () => decodePNG(Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const grounds = {};
  // slate is dark only; the others by their two names.
  for (const skin of ['slate', 'blueprint', 'terminal', 'sketch', 'riso']) for (const theme of (skin === 'slate' ? ['dark'] : ['dark', 'light'])) for (const id of ['bright', 'edge']) {
    const name = skin === 'slate' ? skin : `${skin}-${theme}`;
    // A fresh load each time (the same address with another hash would only travel there).
    await cdp('Page.navigate', { url: 'about:blank' });
    await openUrl(`${base}/tests/fixtures/panels/index.html?skin=${name}#${id}`);
    await settle();
    await waitFor(`[...document.images].every(i => i.complete) && document.fonts.status === 'loaded' && window.alexplain.skin === '${name}'`, `panels ${name} ${id}`);
    await js(frames2);
    // The lint slides of the fixture warn on purpose, the same on every load:
    // frost, an old variable and a glass on a plain slide and on texture="none";
    // not the glass over the texture, over the picture of a split slide or on
    // layout="full".
    if (skin === 'slate' && theme === 'dark' && id === 'bright') {
      const w = [...new Set(warnings)];
      check('panel lint: frost, --ax-smoke inline and glass without a picture warn; glass over a texture, a picture or on layout="full" does not',
        w.length === 4 && w.some(m => /<p class="frost">: frost is gone/.test(m)) && w.some(m => /<p style>: --ax-smoke is no longer read/.test(m))
        && w.some(m => /Slide 3: <p class="glass">: glass is an effect over a picture/.test(m))
        && w.some(m => /Slide 6: <div class="glass">: glass is an effect over a picture/.test(m)), w.join(' / '));
    }
    // The CSS for a glass without a picture picks the same slides as the lint:
    // there the slide's text colours (also .muted) and no halo, elsewhere the
    // light glass text with the halo.
    if (skin === 'slate' && id === 'bright') {
      const g = await js(`[...document.querySelectorAll('slide .glass')].map(e => {
        const s = e.closest('slide'), ss = getComputedStyle(s), cs = getComputedStyle(e), m = e.querySelector('.muted');
        const col = v => { const d = document.createElement('i'); d.style.color = v; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
        const plain = cs.color === col(ss.getPropertyValue('--ax-fg')) && cs.textShadow === 'none' && (!m || getComputedStyle(m).color === col(ss.getPropertyValue('--ax-muted')));
        const lit = cs.color === 'rgb(255, 255, 255)' && cs.textShadow !== 'none';
        return s.id + ':' + (plain ? 'theme' : lit ? 'glass' : 'other ' + cs.color + ' ' + cs.textShadow);
      }).join(' ')`);
      check(`panels ${theme}: glass without a picture takes the slide's colours and no halo, exactly where the lint warns`,
        g === 'lint:theme lint-texture:glass lint-picture:glass lint-none:theme lint-full:glass', g);
    }
    warnings.length = 0;
    const panels = await probe(id);
    const withT = await screen();
    await js(`(() => { const s = document.createElement('style'); s.id = 'ax-hide-text'; s.textContent = 'slide :is(.smoke, .milk), slide :is(.smoke, .milk) * { color: transparent !important; text-shadow: none !important; }'; document.head.append(s); return 1; })()`);
    await js(frames2);
    const noT = await screen();
    const vals = panels.map(p => ({ role: p.role, text: worst(withT, noT, p.text), muted: worst(withT, noT, p.muted), box: p.box }));
    const fmt = vals.map(v => `${v.role} ${v.text.toFixed(1)}/${v.muted.toFixed(1)}`).join(', ');
    check(`panel contrast ${skin} ${theme} ${id}: smoke and milk text >= 7, muted >= 4.5 (${fmt})`,
      vals.length === 2 && vals.every(v => v.text >= 7 && v.muted >= 4.5), JSON.stringify(vals));
    // The panels' pixels (without text) in this theme, for the comparison of the two themes.
    const crop = vals.map(v => { const [x, y, w, h] = v.box.map(Math.round), out = [];
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const i = (yy * noT.w + xx) * noT.bpp; out.push(noT.px[i], noT.px[i + 1], noT.px[i + 2]); }
      return out; }).flat();
    const key2 = `${skin} ${id}`;
    if (theme === 'dark') grounds[key2] = crop;
    else {
      const a = grounds[key2]; let max = a && a.length === crop.length ? 0 : Infinity;
      if (max === 0) for (let k = 0; k < crop.length; k++) max = Math.max(max, Math.abs(crop[k] - a[k]));
      check(`panel contrast ${skin} ${id}: smoke and milk look the same in dark and light (largest pixel difference ${max})`, max <= 4, String(max));
    }
    if (skin === 'riso' || skin === 'sketch') await shot(`panel-contrast-${skin}-${theme}-${id}`);
  }
});

section('deeplink', async () => {
  // Deep link.
  await open('tour', '#serif');
  check('deep link #serif', (await js('document.querySelectorAll("slide")[window.alexplain.index].id')) === 'serif');
});

section('shapes', async () => {
  await ensureTour();
  // Path morph (tour, shapes): SVG shapes turn into each other, curve by curve.
  const formIdx = idx;
  const formClean = `[document.querySelectorAll('.ax-shape-morph').length, document.querySelector('.ax-morph').children.length,
    [...document.querySelectorAll('[morph]')].filter(e => e.style.visibility !== '').length].join(' ')`;
  // The stand-in starts exactly on the shape it leaves: checks the mapping
  // from user units (viewBox, transform) to world pixels, in both directions.
  const startsOn = step => js(`(() => {
    const own = document.querySelectorAll('slide')[window.alexplain.index].querySelector('[morph=shape]').getBoundingClientRect();
    window.alexplain.${step}();
    const p = document.querySelector('.ax-shape-morph path');
    if (!p) return 'no stand-in';
    const r = p.getBoundingClientRect();
    const mid = Math.max(Math.abs(r.left + r.width / 2 - own.left - own.width / 2), Math.abs(r.top + r.height / 2 - own.top - own.height / 2));
    return (mid > 0.5 ? 999 : Math.max(own.width - r.width, own.height - r.height)).toFixed(2);
  })()`);
  // The browser's box of the turned square is that of the square without its
  // round corners, wider by 2 * rx * (sqrt 2 - 1), rx = 6 units of 4.8 px.
  const loose = 2 * 6 * 4.8 * (Math.SQRT2 - 1);
  for (const [id, step, extra] of [['triangle', 'next', 0], ['circle', 'next', 0], ['square', 'prev', loose], ['ring', 'prev', 0]]) {
    await js(`window.alexplain.go(${await formIdx(id)})`); await settle(); await sleep(100);
    const off = await startsOn(step);
    check(`path morph: starts exactly on the shape (${id}, ${step})`, Math.abs(Number(off) - extra) < 0.6, off);
    await settle();
  }
  await js(`window.alexplain.go(${await formIdx('triangle')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  const formMid = await js(`[document.querySelectorAll('.ax-shape-morph').length,
    [...document.querySelectorAll('[morph=shape], [morph=dot]')].filter(e => e.style.visibility === 'hidden').length,
    (document.querySelector('.ax-shape-morph path').getAttribute('d').match(/C/g) || []).length,
    window.alexplain.moving].join(' ')`);
  check('path morph: two stand-ins, originals hidden, twelve curves', formMid === '2 4 12 true', formMid);
  await shot('shapes-morph-triangle-circle');
  await settle();
  check('path morph: cleaned up afterwards', (await js(formClean)) === '0 0 0', await js(formClean));
  await js(`window.alexplain.go(${await formIdx('star')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  const ringMid = await js(`document.querySelector('.ax-shape-morph path').getAttribute('d').split('M').length - 1`);
  check('path morph: ring has two subpaths mid-morph', ringMid === 2, String(ringMid));
  await shot('shapes-morph-star-ring');
  await settle();
  await key('ArrowRight'); await sleep(500);
  await shot('shapes-morph-ring-wave');
  await settle();
  await key('ArrowRight'); await sleep(400);
  const lineMid = await js(`[window.alexplain.moving, document.querySelectorAll('.ax-shape-morph').length, document.querySelector('.ax-shape-morph path').style.strokeDasharray].join(' ')`);
  check('path morph travel: ride with stand-in', /^true 1 /.test(lineMid), lineMid);
  await shot('shapes-morph-wave-line');
  await settle();
  await js(`window.alexplain.go(${await formIdx('triangle')})`); await settle();
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowRight']) { await key(k); await sleep(70); }
  await settle(); await sleep(100);
  check('path morph: rapid paging leaves nothing behind', (await js(formClean)) === '0 0 0', await js(formClean));
  await themeTo('light'); await sleep(200);
  await js(`window.alexplain.go(${await formIdx('triangle')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  await shot('shapes-morph-light');
  await settle();
  await themeTo('dark'); await sleep(100);
});

section('colors', async () => {
  await ensureTour();
  // Themes (tour, colours): graded pictures and colormap follow T.
  await js('window.alexplain.ready');
  const gradedSrcs = () => js(`[...document.querySelectorAll('slide img[grade]')].map(i => i.hasAttribute('data-ax-graded') && i.src.startsWith('blob:') ? i.src : 'x').join(' ')`);
  const cmapTop = () => js(`(document.querySelector('slide#colormap scatter stop')?.getAttribute('stop-color') || '').replace(/\s/g, '')`);
  await js(`window.alexplain.go(${await idx('colormap')})`); await settle(); await sleep(200);
  const dark = await gradedSrcs(), cmDark = await cmapTop(), wantDark = await cmapTopOf();
  check('theme dark: pictures graded, colormap from --ax-cmap (slate: ax-teal)', !dark.includes('x') && cmDark === wantDark, `${dark} ${cmDark} ${wantDark}`);
  await toggleTheme(); await js('window.alexplain.ready'); await sleep(300);
  const light = await gradedSrcs(), cmLight = await cmapTop(), wantLight = await cmapTopOf();
  check('T to light: graded anew, colormap from --ax-cmap (slate: hex stops)', !light.includes('x') && light !== dark && cmLight === wantLight && cmLight !== cmDark,
    `${light} ${cmLight} ${wantLight}`);
  // The light theme on the colour slides: every slide with --shots all, else KEEP.
  const keepLight = SHOTS_ALL ? null : new Set(await js(KEEP));
  for (let i = await idx('colors'), last = await idx('diagram'); i <= last; i++) {
    if (keepLight && !keepLight.has(i)) continue;
    await js(`window.alexplain.go(${i})`); await settle(); await sleep(200);
    await shot('colors-light-' + String(i + 1).padStart(2, '0') + '-' + (await js(`document.querySelectorAll('slide')[${i}].id`)));
  }
  await toggleTheme(); await sleep(300);
  check('T back to dark: grading from the cache', (await js('document.documentElement.dataset.axTheme')) === 'dark' && (await gradedSrcs()) === dark);
});

section('ambient', async () => {
  // <img ambient>: a glow canvas behind the picture in its colours, fading to
  // the plain background before the slide edge; follows grade and T, rides
  // along in a morph, is printed, and comes back after a ?edit preview.
  const glowInfo = sel => js(`(() => { const s = document.querySelector('${sel}'), g = [...s.querySelectorAll(':scope > canvas.ax-ambient')];
    return g.map(c => { const cs = getComputedStyle(c); return { w: c.width, h: c.height, z: cs.zIndex, pos: cs.position, vis: cs.visibility,
      key: c.dataset.axKey, left: parseFloat(c.style.left), top: parseFloat(c.style.top), cw: parseFloat(c.style.width), ch: parseFloat(c.style.height) }; }); })()`);
  // The screen pixel at slide point (x, y) of the current slide.
  const at = async (sel, x, y) => {
    const p = await js(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(), k = r.width / 1920; return [Math.round(r.left + ${x} * k), Math.round(r.top + ${y} * k)]; })()`);
    return pixelAt(p[0], p[1]);
  };
  const bgRgb = () => js(`getComputedStyle(document.querySelector('deck')).backgroundColor.match(/[\\d.]+/g).slice(0, 3).map(Number)`);
  const diff = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

  // The tour slide in both themes, in the default skin (slate: a plain
  // background, so the edge of the glow can be read against it; the tour's
  // own skin, riso, lays grain over the ground).
  await open('tour', '?skin=slate');
  await js('window.alexplain.ready');
  await js(`window.alexplain.go(${await idx('ambient')})`); await settle(); await sleep(200);
  const keys = [];
  for (const theme of ['dark', 'light']) {
    await themeTo(theme); await sleep(300);
    const g = await glowInfo('slide#ambient');
    const img = await js(`(() => { const s = document.querySelector('slide#ambient'), r = document.querySelector('slide#ambient img').getBoundingClientRect(), q = s.getBoundingClientRect();
      return { x: r.left - q.left, y: r.top - q.top, w: r.width, h: r.height }; })()`);
    const bg = await bgRgb();
    const near = await at('slide#ambient', img.x - 30, img.y + img.h / 2);
    const corner = await at('slide#ambient', 6, 540);
    check(`ambient (${theme}): one glow canvas behind the picture, picture plus spread on every side`, g.length === 1 && g[0].z === '-1' && g[0].pos === 'absolute'
      && Math.abs(g[0].left - (img.x - 320)) < 1 && Math.abs(g[0].cw - (img.w + 640)) < 1, JSON.stringify({ g, img }));
    check(`ambient (${theme}): next to the picture the background is tinted, at the slide edge it is plain`, diff(near, bg) >= 6 && diff(corner, bg) <= 2,
      JSON.stringify({ near, corner, bg }));
    keys.push(g[0]?.key);
    await shot('ambient-' + theme);
  }
  check('ambient: repainted for every theme', new Set(keys).size === 2, JSON.stringify(keys));
  await themeTo('dark');

  // Fixture: at near the edge with grade, split, morph, warnings.
  const fx = `${base}/tests/fixtures/ambient/index.html`;
  await openUrl(fx + '#edge'); await settle(); await sleep(200);
  const edge = await glowInfo('slide#edge');
  const edgePx = await at('slide#edge', 2, 570), edgeBg = await bgRgb(), nearPx = await at('slide#edge', 400, 270);
  check('ambient at=: glow of the graded picture, faded to nothing at the slide edge', edge.length === 1 && /^blob:/.test(edge[0].key)
    && diff(edgePx, edgeBg) <= 2 && diff(nearPx, edgeBg) >= 3, JSON.stringify({ edge, edgePx, nearPx, edgeBg }));
  await shot('ambient-edge');
  await js(`window.alexplain.go(${await idx('split')})`); await settle(); await sleep(200);
  const split = await glowInfo('slide#split');
  check('ambient split: one glow per picture', split.length === 2, JSON.stringify(split));
  for (const theme of ['dark', 'light']) { await themeTo(theme); await sleep(300); await shot('ambient-split-' + theme); }
  await themeTo('dark');
  check('ambient: warnings for <video>, layout="full" and a value out of range', ['<video>', 'layout="full"', 'ambient="2"'].every(w => warnings.some(m => m.includes('ambient') && m.includes(w))),
    JSON.stringify(warnings.filter(w => w.includes('ambient'))));
  for (let i = warnings.length - 1; i >= 0; i--) if (/ambient/.test(warnings[i])) warnings.splice(i, 1);

  // Morph: the glows ride along behind the slides and are cleaned up.
  const ghosts = `document.querySelectorAll('.ax-layer > canvas.ax-ambient-ghost').length`;
  const glowClean = `[document.querySelectorAll('.ax-ambient-ghost').length, [...document.querySelectorAll('slide > canvas.ax-ambient')].filter(c => c.style.visibility !== '').length].join(' ')`;
  await js(`window.alexplain.go(${await idx('move-a')})`); await settle(); await sleep(200);
  const speed = await deckSpeed();
  await midway(() => js('window.alexplain.next()'), speed / 2);
  const stayMid = await js(`({ ghosts: ${ghosts}, hidden: [...document.querySelectorAll('slide > canvas.ax-ambient')].filter(c => c.style.visibility === 'hidden').length, moving: window.alexplain.moving })`);
  check('ambient morph (stay): two glow copies ride along, the originals hidden', stayMid.moving && stayMid.ghosts === 2 && stayMid.hidden === 2, JSON.stringify(stayMid));
  await shot('ambient-morph-stay-mid');
  await thaw(); await sleep(100);
  check('ambient morph (stay): cleaned up afterwards', (await js(glowClean)) === '0 0' && (await js(clean)) === '0 0 0', await js(glowClean));
  await midway(() => js('window.alexplain.next()'), speed / 2);
  const travelMid = await js(`({ ghosts: ${ghosts}, moving: window.alexplain.moving })`);
  check('ambient morph (travel): glow copies ride along', travelMid.ghosts === 2 && travelMid.moving, JSON.stringify(travelMid));
  await shot('ambient-morph-travel-mid');
  await thaw(); await sleep(100);
  check('ambient morph (travel): cleaned up afterwards', (await js(glowClean)) === '0 0' && (await js(clean)) === '0 0 0', await js(glowClean));
  await shot('ambient-move-c');

  // Print: every glow is on its page.
  await openUrl(fx + '?print');
  const printed = await js(`[...document.querySelectorAll('slide')].map(s => s.querySelectorAll(':scope > canvas.ax-ambient').length).join(' ')`);
  check('ambient ?print: glows on their pages (none on full and the warning slide)', printed === '1 2 1 1 1 0 0', printed);
  await js(`window.alexplain.printOnly(${await idx('edge')})`); await sleep(150);
  const pEdge = await at('slide#edge', 400, 270), pBg = await bgRgb();
  check('ambient ?print: tinted next to the picture', diff(pEdge, pBg) >= 3, JSON.stringify({ pEdge, pBg }));
  await shot('ambient-print-edge');
  for (let i = warnings.length - 1; i >= 0; i--) if (/ambient/.test(warnings[i])) warnings.splice(i, 1);

  // ?edit: glows in the cells; a source preview gets its glow, also for a new picture.
  // A copy of its own: edit-writable, running beside it, changes its copy of the
  // tour (moves, template slides with placeholders that would warn here).
  const ownDir = join(tmpdir(), 'alexplain-ambient-' + process.pid);
  await copyTour(ownDir);
  const own = await serveCopy(ownDir);
  if (own.py) extraServers.push(own.py);
  const pyPort = own.port;
  if (!pyPort) { console.log('skip ambient in ?edit writable: python not found or the serve.py server did not start'); return; }
  await openUrl(`http://127.0.0.1:${pyPort}/examples/tour/index.html?edit`);
  await waitEdit(); await sleep(300);
  const E = 'window.alexplain.edit';
  const ai = await idx('ambient'), hi = await idx('heading');
  const cell = i => js(`(() => { const s = document.querySelectorAll('.ax-main > slide')[${i}], img = s.querySelector('img[ambient]'), g = s.querySelector(':scope > canvas.ax-ambient');
    return { glow: !!g, n: s.querySelectorAll(':scope > canvas.ax-ambient').length, key: g?.dataset.axKey || '', img: !!img, graded: !!img?.hasAttribute('data-ax-graded') }; })()`);
  const c0 = await cell(ai);
  check('ambient ?edit: the cell shows the glow', c0.glow && c0.n === 1, JSON.stringify(c0));
  await js(`document.querySelectorAll('.ax-main > slide')[${ai}].scrollIntoView({ block: 'center' })`); await sleep(150);
  await shot('ambient-edit-cell');
  const srcA = await js(`${E}.source(${ai})`);
  await js(`${E}.select(${ai})`);
  await js(`${E}.setSource(${ai}, ${JSON.stringify(srcA.replace("picture's colours", 'picture&rsquo;s colours, previewed'))})`);
  let c1;
  for (let i = 0; i < 40; i++) { c1 = await cell(ai); if (c1.glow && c1.n === 1) break; await sleep(50); }
  const h1 = await js(`document.querySelectorAll('.ax-main > slide')[${ai}].querySelector('h1').textContent`);
  check('ambient ?edit: a source preview keeps the glow (painted anew for the new picture element)', h1.includes('previewed') && c1.glow && c1.n === 1, JSON.stringify({ h1, c1 }));
  await js(`${E}.setSource(${ai}, ${JSON.stringify(srcA)})`); await sleep(300);
  const srcH = await js(`${E}.source(${hi})`);
  await js(`${E}.select(${hi})`);
  await js(`${E}.setSource(${hi}, ${JSON.stringify(srcH.replace(/<p>[^<]*<\/p>/, '<img src="assets/crate.webp" ambient grade alt="">'))})`);
  let c2;
  for (let i = 0; i < 40; i++) { c2 = await cell(hi); if (c2.glow) break; await sleep(50); }
  check('ambient ?edit: a picture with ambient and grade typed into the source is graded and glows in the preview', c2.img && c2.glow && c2.graded && /^blob:/.test(c2.key), JSON.stringify(c2));
  await js(`document.querySelectorAll('.ax-main > slide')[${hi}].scrollIntoView({ block: 'center' })`); await sleep(150);
  await shot('ambient-edit-preview');
  await js(`${E}.setSource(${hi}, ${JSON.stringify(srcH)})`); await sleep(300);
  const c3 = await cell(hi);
  check('ambient ?edit: back to the saved source, the glow is gone', !c3.img && !c3.glow, JSON.stringify(c3));
});

section('texture', async () => {
  // The relief (a canvas behind the stage) of the default skin, slate; the
  // tour's own skin, riso, draws its texture in CSS (kind css, section skins).
  await open('tour', '?skin=slate');
  // Texture (tour, texture): only on textured slides, in the skin's accent or
  // neutral ramp, still, parallax. The colours come from the skin's variables
  // (--ax-texture-chapter, --ax-texture-accent/-neutral, --ax-bg), not
  // hard-coded. The neutral ramp: this test gives quotes the neutral texture
  // (--ax-texture-quote inline on <html>, read on the next skin switch).
  await js(`(document.documentElement.style.setProperty('--ax-texture-quote', 'neutral'), true)`);
  await themeTo('light');
  const texIdx = idx;
  // Pixel (x, y) of the screen, from a screenshot, as [r, g, b].
  const pixel = async (x, y) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip: { x, y, width: 1, height: 1, scale: 1 } });
    return js(`new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 1;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0); r([...g.getImageData(0, 0, 1, 1).data].slice(0, 3)); }; i.src = 'data:image/png;base64,${data}'; })`);
  };
  const goSettle = async i => { await js(`window.alexplain.go(${i})`); await settle(); await sleep(150); };
  // The two ramps as [[r, g, b] x 4]; a pixel belongs to the ramp whose
  // polyline (RGB) it lies nearer to, and must lie close to it.
  const R = await js(`(() => { const cs = getComputedStyle(document.documentElement), out = {};
    for (const k of ['accent', 'neutral']) out[k] = cs.getPropertyValue('--ax-texture-' + k).split(',').map(c => { const s = document.createElement('span');
      s.style.color = c.trim(); document.body.append(s); const v = getComputedStyle(s).color.match(/[\\d.]+/g).slice(0, 3).map(Number); s.remove(); return v; });
    return out; })()`);
  const segDist = (q, a, b) => { const d = b.map((v, i) => v - a[i]), l2 = d.reduce((t, v) => t + v * v, 0) || 1;
    const t = Math.max(0, Math.min(1, d.reduce((u, v, i) => u + v * (q[i] - a[i]), 0) / l2));
    return Math.hypot(...q.map((v, i) => v - (a[i] + t * d[i]))); };
  const rampDist = (q, r) => Math.min(...r.slice(1).map((b, i) => segDist(q, r[i], b)));
  const on = (q, k) => { const other = k === 'accent' ? 'neutral' : 'accent'; return rampDist(q, R[k]) < 30 && rampDist(q, R[k]) < rampDist(q, R[other]); };
  const tell = q => `${q} accent ${rampDist(q, R.accent).toFixed(1)} neutral ${rampDist(q, R.neutral).toFixed(1)}`;
  const bgPx = async () => (await rgbOf(await cssVar('--ax-bg'))).slice(4, -1);
  check('texture: both ramps of the skin have four colours', R.accent.length === 4 && R.neutral.length === 4, JSON.stringify(R));
  let px;
  await goSettle(0);
  px = await pixel(300, 300);
  const bgLight = await bgPx();
  check('texture: normal slide in the background of light', String(px) === bgLight, `${px} ${bgLight}`);
  const defLight = await cssVar('--ax-texture-chapter');
  await goSettle(await texIdx('chapter'));
  const tex1 = await pixel(300, 300);
  check(`texture: <slide type="chapter"> in the skin's ramp (${defLight}) in light, canvas behind the stage`, on(tex1, defLight) && await js(`(() => { const t = document.querySelector('.ax-texture.ax-on'); return !!t && t.parentElement.tagName === 'DECK'
    && !!(t.compareDocumentPosition(document.querySelector('.ax-stage')) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), tell(tex1));
  const fgOn = await rgbOf(await cssVar('--ax-fg', 'slide#chapter'));
  check('texture: type and footer in the textured colours', (await js(`getComputedStyle(document.querySelector('slide#chapter h2')).color`)).replace(/\s/g, '') === fgOn
    && fgOn !== (await rgbOf(await cssVar('--ax-fg'))) && (await js(`document.querySelector('.ax-hud').dataset.axTexture`)) === defLight, fgOn);
  const texShot = `document.querySelector('.ax-texture canvas').toDataURL()`;
  const still1 = await js(texShot); await sleep(1000);
  check('texture: stands still', still1 === (await js(texShot)));
  await shot('texture-light-02');
  // The other patterns (kind, engine/core/scene.js), tuned in on the same
  // slide: each draws something else, in the same ramp; tuneTexture(null)
  // brings the deck's pattern back, the very same picture. With the extras
  // installed, their folds too (loaded when named).
  const kind0 = await js(`import('/engine/texture.js').then(m => m.PARAMS.kind)`);
  for (const kind of ['pleats', 'rings', 'rays', 'dots', 'contours', ...(EXTRAS.folds ? ['folds'] : [])].filter(k => k !== kind0)) {
    await js(`window.alexplain.tuneTexture({ kind: '${kind}' })`); await sleep(kind === 'folds' ? 600 : 150);
    const q = await pixel(300, 300);
    check(`texture: kind ${kind} draws, in the ramp`, (await js(texShot)) !== still1 && on(q, defLight), tell(q));
    await shot(`texture-kind-${kind}`);
  }
  await js(`window.alexplain.tuneTexture(null)`); await sleep(150);
  check(`texture: tuneTexture(null) brings the deck's pattern (${kind0}) back unchanged`, (await js(texShot)) === still1);
  await goSettle(await texIdx('chapter-2'));
  const tex2 = await pixel(300, 300);
  check('texture: parallax, two textured slides show different spots', on(tex2, defLight) && String(tex1) !== String(tex2), `${tell(tex1)} / ${tell(tex2)}`);
  await js(`window.alexplain.go(${await texIdx('chapter')})`); await sleep(500);
  px = await pixel(960, 540);
  check('texture: the ramp between two textured slides even mid-ride', on(px, defLight), tell(px));
  await settle();
  await js(`window.alexplain.go(${await texIdx('texture')})`); await sleep(550);
  await shot('texture-light-ride');
  await settle();
  await goSettle(await texIdx('quote'));
  px = await pixel(300, 300);
  check('texture: --ax-texture-quote: neutral puts <slide type="quote"> in the neutral ramp in light', on(px, 'neutral'), tell(px));
  await goSettle(await texIdx('texture-image'));
  check('texture: picture behind the slide', await js(`!!document.querySelector('slide#texture-image > img.ax-texture-picture') && document.querySelector('slide#texture-image').dataset.axTexture === 'picture'`));
  await themeTo('dark'); await sleep(200);
  const defDark = await cssVar('--ax-texture-chapter');
  await goSettle(await texIdx('chapter'));
  px = await pixel(300, 300);
  check(`texture: <slide type="chapter"> in the skin's ramp (${defDark}) in dark`, on(px, defDark), tell(px));
  await shot('texture-dark-chapter');
  await goSettle(await texIdx('quote'));
  px = await pixel(300, 300);
  check('texture: the quote in the neutral ramp in dark too', on(px, 'neutral'), tell(px));
  await js(`(document.documentElement.style.removeProperty('--ax-texture-quote'), true)`);
  await goSettle(0);
  px = await pixel(300, 300);
  const bgDark = await bgPx();
  check('texture: normal slide in the background of dark', String(px) === bgDark && bgDark !== bgLight, `${px} ${bgDark}`);
});

section('texture-motion', async () => {
  // texture-params motion (engine/texture.js "Motion"): the relief moves with
  // the clock while a textured slide is on screen, is still with ?still and
  // with motion 0, and paper gets the picture of time 0. fjord (rings) and
  // aurora (kind aurora, a painting kind of engine/textures/, with the skin's
  // CSS laid over it: overlay) carry motion 1. The clock is held (CLOCK), so
  // only __axStep moves it.
  const load = async q => {
    await cdp('Page.navigate', { url: 'about:blank' });
    await open('tour', q);
    await awaitPage('window.alexplain.ready'); await settle(); await sleep(400);
  };
  const canvasShot = `document.querySelector('.ax-texture.ax-on canvas')?.toDataURL() ?? null`;
  const step = async ms => { await js(`(__axStep(${ms}), true)`); await js(frames2); await js(frames2); };
  const PARAMS = expr => js(`import('/engine/texture.js').then(m => m.PARAMS.${expr})`);
  for (const skin of ['fjord', 'aurora']) {
    await load(`?skin=${skin}#colors`);
    await js(CLOCK); await js('__axFreeze()'); await step(50);
    check(`texture-motion: ${skin} carries motion 1`, (await PARAMS('motion')) === 1, String(await PARAMS('motion')));
    const a = await js(canvasShot); await step(3000);
    const b = await js(canvasShot);
    check(`texture-motion: ${skin}: the relief moves with the clock on a chapter`, !!a && a !== b);
    await js(`window.alexplain.tuneTexture({ motion: 0 })`); await step(50);
    const c = await js(canvasShot); await step(3000);
    check(`texture-motion: ${skin}: motion 0 stands still`, c === (await js(canvasShot)));
    await js(`window.alexplain.tuneTexture(null)`);
    await shot(`texture-motion-${skin}`);
    await load(`?skin=${skin}&still#colors`);
    await js(CLOCK); await js('__axFreeze()'); await step(50);
    const d = await js(canvasShot); await step(3000);
    check(`texture-motion: ${skin}: ?still stands still`, !!d && d === (await js(canvasShot)));
  }
  // aurora: the kind is loaded from engine/textures/, the skin's windows lie
  // over the relief, clear (overlay), with hills and stars of their own.
  await load('?skin=aurora#colors');
  check('texture-motion: aurora: kind aurora, overlay 1', (await PARAMS('kind')) === 'aurora' && (await PARAMS('overlay')) === 1);
  check('texture-motion: aurora: CSS windows over the canvas, clear', await js(`(() => { const w = document.querySelector('.ax-texture-windows.ax-on > .ax-texture-css.ax-overlay');
    return !!w && getComputedStyle(w).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(w, '::before').content !== 'none' && !!document.querySelector('.ax-texture.ax-on canvas'); })()`));
  // kind css (riso): the engine marks the root for the skin's own animations.
  await load('?skin=riso-dark#colors');
  check('texture-motion: kind css with motion 0: no mark on the root', await js(`!('axTextureMotion' in document.documentElement.dataset)`));
  await js(`window.alexplain.tuneTexture({ motion: 2 })`); await sleep(100);
  check('texture-motion: kind css with motion: run on a chapter, the pace as --ax-texture-motion', await js(`document.documentElement.dataset.axTextureMotion === 'run'
    && getComputedStyle(document.documentElement).getPropertyValue('--ax-texture-motion').trim() === '2'`));
  await js('window.alexplain.go(0)'); await settle();
  check('texture-motion: kind css with motion: pause off the textured slides', await js(`document.documentElement.dataset.axTextureMotion === 'pause'`));
  // Paper: aurora's pages carry the picture of the relief under the skin's CSS.
  await cdp('Page.navigate', { url: 'about:blank' });
  await openUrl(`${base}/examples/tour/index.html?print&skin=aurora`);
  await awaitPage('window.alexplain.ready'); await sleep(600);
  check('texture-motion: aurora on paper: picture and CSS on the page, no motion mark', await js(`(() => { const t = document.querySelector('slide#colors > .ax-print-texture');
    return !!t && t.classList.contains('ax-texture-css') && /^url\\("data:image\\/png/.test(t.style.backgroundImage) && !('axTextureMotion' in document.documentElement.dataset); })()`));
});

section('bands', async () => {
  // Parallax bands (examples/halloween, the night scene): one layer per factor,
  // sorted by depth, each shifted by factor * camera; the bands cover the
  // screen on the first and the last slide, also on an ultra-wide screen;
  // during a stay morph the camera cuts but the bands glide.
  await cdp('Page.navigate', { url: `${base}/examples/halloween/index.html` });
  await waitFor('window.alexplain', 'the halloween deck');
  await js('document.fonts.ready.then(() => true)');
  // Layers only: .ax-world also holds .ax-texture-windows (kind css), first.
  const factors = await js(`[...document.querySelectorAll('.ax-world > .ax-layer')].map(l => l.classList.contains('ax-main') ? 1 : Number(l.querySelector('backdrop').getAttribute('layer').replace('bg', 0.15).replace('fg', 1.3))).join(' ')`);
  check('bands: layers sorted by depth', factors === '0.02 0.06 0.15 1 1.3', factors);
  const layerTx = () => js(`[...document.querySelectorAll('.ax-layer:not(.ax-main)')].map(l => new DOMMatrix(getComputedStyle(l).transform).e)`);
  await js(`window.alexplain.go(${await idx('bands')})`); await settle();
  const mainX = await tx('.ax-main'), lx = await layerTx();
  check('bands: shift = factor x camera', [0.02, 0.06, 0.15, 1.3].every((ff, n) => Math.abs(lx[n] - ff * mainX) < 1), `${mainX} ${lx}`);
  const covered = w => js(`[...document.querySelectorAll('backdrop')].every(b => { const r = b.getBoundingClientRect(); return r.left <= 0 && r.right >= ${w}; })`);
  await js('window.alexplain.go(0)'); await settle();
  check('bands: cover the first slide', await covered(1920));
  await js('window.alexplain.go(window.alexplain.total - 1)'); await settle();
  check('bands: cover the last slide', await covered(1920));
  await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300); await settle();
  check('bands: cover the last slide ultra-wide', await covered(2560));
  await js('window.alexplain.go(0)'); await settle();
  check('bands: cover the first slide ultra-wide', await covered(2560));
  await shot('night-ultrawide');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300); await settle();
  await js(`window.alexplain.go(${await idx('depth')})`); await settle();
  await key('ArrowRight'); await sleep(350);
  await shot('night-on-the-way');
  await settle();
  await js(`window.alexplain.go(${await idx('dot-small')})`); await settle();
  const bandBefore = (await layerTx())[2];
  await key('ArrowRight'); await sleep(350);
  const mid = (await layerTx())[2], camMid = await tx('.ax-main');
  await shot('night-morph-mid');
  await settle();
  const after = (await layerTx())[2], camEnd = await tx('.ax-main');
  check('bands: with stay the camera cuts, the band glides', camMid === camEnd && mid < bandBefore && mid > after && Math.abs(after - 0.15 * camEnd) < 1, `${bandBefore} ${mid} ${after} ${camMid} ${camEnd}`);
  for (let i = 0; i < 8; i++) { await js('window.alexplain.go(0)'); await js('window.alexplain.go(1)'); }
  await key('End'); await settle();
});

section('ink', async () => {
  // D draws on the slide, S shows ink that fades, C clears, Z undoes, Esc
  // stops (engine/ink.js). Strokes by mouse; a look of each style is shot.
  await open('tour', '#heading');
  await settle();
  const i = await js('window.alexplain.index');
  const ink = () => js('JSON.stringify(window.alexplain.ink)').then(JSON.parse);
  // A wavy stroke across the middle of the current slide, from fx0 to fx1 of its width.
  const scribble = async (fx0 = 0.3, fx1 = 0.7, fy = 0.6) => {
    const r = await js(`(() => { const r = document.querySelectorAll('slide')[window.alexplain.index].getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
    const pt = t => [r[0] + r[2] * (fx0 + (fx1 - fx0) * t), r[1] + r[3] * (fy + 0.08 * Math.sin(t * 2 * Math.PI))];
    let [x, y] = pt(0);
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    for (let k = 1; k <= 24; k++) { [x, y] = pt(k / 24); await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }); await sleep(8); }
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await sleep(80);
    return pt(0.25);   // a point on the line (the crest of the wave)
  };
  check('ink: off at start, no canvas', (await ink()).mode === null && await js(`!document.querySelector('canvas.ax-ink')`));
  check('ink: D, S, C, Z in the help', await js(`['D', 'S', 'C / Z'].every(k => [...document.querySelectorAll('.ax-help td')].some(td => td.textContent === k))`));
  const at = await js(`(() => { const r = document.querySelectorAll('slide')[window.alexplain.index].getBoundingClientRect();
    return [Math.round(r.left + r.width * 0.4), Math.round(r.top + r.height * 0.52)]; })()`);
  const before = await pixelAt(...at);
  // Without D the mouse draws nothing.
  await scribble();
  await js('getSelection().removeAllRanges(), true');
  check('ink: no stroke without D', (await ink()).slides[i][0] === 0);
  await key('d');
  check('ink: D draws, the current slide takes the pointer', (await ink()).mode === 'draw'
    && await js(`!!document.querySelectorAll('slide')[window.alexplain.index].querySelector(':scope > canvas.ax-ink.ax-ink-on')`));
  check('ink: a cursor of its own while drawing', await js(`getComputedStyle(document.querySelector('canvas.ax-ink-on')).cursor.startsWith('url(')`));
  const on = await scribble();
  await sleep(50);
  const after = await pixelAt(Math.round(on[0]), Math.round(on[1]));
  const was = await pixelAt(...at);
  check('ink: a stroke is kept and painted', (await ink()).slides[i][0] === 1 && JSON.stringify(after) !== JSON.stringify(before), JSON.stringify([before, after, was]));
  await shot('ink-slate');
  await key('z'); await sleep(80);
  check('ink: Z takes the stroke back', (await ink()).slides[i][0] === 0);
  await scribble(); await scribble(0.2, 0.5, 0.4);
  await key('c'); await sleep(80);
  check('ink: C clears the slide', (await ink()).slides[i][0] === 0);
  await scribble();
  await key('ArrowRight'); await settle();
  check('ink: drawing stays on while paging, on the new slide', (await ink()).mode === 'draw'
    && await js(`!!document.querySelectorAll('slide')[window.alexplain.index].querySelector(':scope > canvas.ax-ink-on') && document.querySelectorAll('canvas.ax-ink-on').length === 1`));
  check('ink: an empty pad goes when the talk moves on', await js(`document.querySelectorAll('canvas.ax-ink').length`) === 2);
  await key('ArrowLeft'); await settle();
  check('ink: the stroke is still there after coming back', (await ink()).slides[i][0] === 1);
  // S: ink that fades after the lift.
  await key('s');
  check('ink: S switches to show', (await ink()).mode === 'show');
  await scribble(0.2, 0.6, 0.35);
  check('ink: S ink is fading, D ink stays', JSON.stringify((await ink()).slides[i]) === '[1,1]', JSON.stringify((await ink()).slides[i]));
  await sleep(2400);
  check('ink: S ink is gone after about 2 s', JSON.stringify((await ink()).slides[i]) === '[1,0]', JSON.stringify((await ink()).slides[i]));
  await key('s');
  check('ink: S again stops', (await ink()).mode === null && await js(`!document.querySelector('canvas.ax-ink-on')`));
  await key('d'); await key('Escape');
  check('ink: Esc stops drawing', (await ink()).mode === null);
  // No ink on a slide with a demo.
  await goId('demo'); await settle();
  await key('d');
  check('ink: no canvas on a slide with a demo', await js(`!document.querySelectorAll('slide')[window.alexplain.index].querySelector('canvas.ax-ink')`));
  await key('Escape');
  // Paper: drawing ends, the canvases are hidden.
  await js(`window.alexplain.go(${i})`); await settle();
  await key('d');
  await js(`window.dispatchEvent(new Event('beforeprint'))`);
  check('ink: printing ends drawing and hides the ink', (await ink()).mode === null
    && await js(`[...document.querySelectorAll('canvas.ax-ink')].every(c => getComputedStyle(c).display === 'none')`));
  await js(`window.dispatchEvent(new Event('afterprint'))`); await settle();
  // The looks, one shot per style (they follow a skin switch).
  for (const [skin, name] of [['aurora', 'glow'], ['riso-light', 'marker'], ['sketch-dark', 'chalk'], ['sketch-light', 'pencil'], ['comic-light', 'pen']]) {
    await js(`window.alexplain.setSkin('${skin}').then(() => true)`); await settle();
    await key('d');
    await key('c');
    await scribble(0.25, 0.75, 0.55);
    await key('Escape');
    await sleep(100);
    await shot(`ink-${name}`);
  }
  check('ink: a stroke in each look', (await ink()).slides[i][0] === 1);
  // The ink of D is kept for the tab across a page load (the overview and back), by slide.
  await js(`window.alexplain.go(${i + 1})`); await settle();
  await key('d'); await scribble(); await scribble(0.2, 0.5, 0.4); await key('Escape');
  // Read-only ?edit on the plain test server: its probe for the write endpoint 404s.
  const editErrFrom = errors.length;
  await open('tour', '?edit#heading'); await waitFor('window.alexplain?.edit', 'the overview');
  await js('window.alexplain.edit.ready.then(() => true)');
  for (let k = errors.length - 1; k >= editErrFrom; k--) if (/_alexplain\/edit|status of 404/.test(errors[k])) errors.splice(k, 1);
  await open('tour', '#heading'); await js('window.alexplain.ready.then(() => true)'); await settle();
  const back = (await ink()).slides;
  check('ink: kept across ?edit and back, per slide', back[i][0] === 1 && back[i + 1][0] === 2 && await js(`document.querySelectorAll('canvas.ax-ink').length`) === 2, JSON.stringify(back.slice(i, i + 2)));
  await key('c');
  await open('tour', '#heading'); await js('window.alexplain.ready.then(() => true)'); await settle();
  check('ink: C clears for the next load too', JSON.stringify((await ink()).slides.slice(i, i + 2)) === '[[0,0],[2,0]]', JSON.stringify((await ink()).slides.slice(i, i + 2)));
});

section('hash', async () => {
  // Editing only the hash of an open deck (#3 -> #join-sources) is a fragment
  // navigation: the browser scrolls <deck> to the element with that id and
  // the picture went blank. The deck must hold its frame at scroll 0.
  await open('tour', '#3');
  await js('window.alexplain.ready');
  await cdp('Page.navigate', { url: `${base}/examples/tour/index.html#join-sources` });
  await sleep(400); await settle(); await sleep(100);
  const hashJump = await js(`JSON.stringify({ i: window.alexplain.index, want: [...document.querySelectorAll('slide')].findIndex(s => s.id === 'join-sources'),
    scroll: [document.scrollingElement, ...document.querySelectorAll('deck, .ax-stage, .ax-world, .ax-layer, slide')].reduce((m, n) => m + Math.abs(n.scrollLeft) + Math.abs(n.scrollTop), 0),
    seen: (() => { const r = document.querySelector('slide#join-sources').getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top); })() })`);
  const hj = JSON.parse(hashJump);
  check('address changed to #id: right slide, no scroll offset', hj.i === hj.want && hj.scroll === 0 && hj.seen === '0,0', hashJump);
  await shot('hash-jump');
});

section('scatter', async () => {
  await drawnTour();
  // Scatter plots: drawn on every slide, morph point by point, tooltip on
  // hover, redraw on theme change.
  const drawn = await js(`[...document.querySelectorAll('scatter')].map(s => [s.closest('slide').id, s.dataset.axError || '',
    s.querySelector('canvas').width, s.querySelectorAll('svg text').length].join(':')).join(' ')`);
  check('scatter: all drawn, no errors', drawn.split(' ').every(d => { const [, err, w, n] = d.split(':'); return !err && w > 0 && n > 0; }), drawn);
  const swarm = await js(`(() => { const s = document.querySelector('slide#region scatter'); return s.querySelectorAll('svg text').length; })()`);
  check('scatter: categorical axis labelled', swarm >= 5, String(swarm));

  const scIdx = idx;
  const morphClean = `[document.querySelectorAll('.ax-scatter-morph').length, [...document.querySelectorAll('scatter')].filter(e => e.style.visibility !== '').length].join(' ')`;
  await js(`window.alexplain.go(${await scIdx('color')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  const scMid = await js(`[document.querySelectorAll('.ax-scatter-morph').length, document.querySelector('slide#region scatter').style.visibility, window.alexplain.moving].join(' ')`);
  check('scatter morph: stand-in running', scMid === '1 hidden true', scMid);
  await shot('scatter-morph-beeswarm-mid');
  await settle();
  check('scatter morph: cleaned up afterwards', (await js(morphClean)) === '0 0', await js(morphClean));
  await js(`window.alexplain.go(${await scIdx('cloud-a')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(450);
  await shot('scatter-morph-cloud-mid');
  await settle();
  check('scatter morph 5000 points: cleaned up', (await js(morphClean)) === '0 0', await js(morphClean));

  // Density: beeswarm to violins, points to cloud, cloud to cloud with other
  // axes. The density is recomputed in every frame of the morph.
  const densityParts = id => js(`(() => { const s = document.querySelector('slide#${id} scatter');
    return [s.dataset.axError || '', s.querySelector('canvas').width > 0, s.querySelectorAll('svg text.ax-scatter-label').length].join(':'); })()`);
  check('density: violins drawn, highlights labelled', (await densityParts('violins')) === ':true:2', await densityParts('violins'));
  check('density: cloud drawn', (await densityParts('cloud-density')) === ':true:0', await densityParts('cloud-density'));
  for (const [from, name] of [['region', 'violins'], ['cloud-b', 'cloud-points-density'], ['cloud-density', 'cloud-density-axes']]) {
    await js(`window.alexplain.go(${await scIdx(from)})`); await settle(); await sleep(100);
    await key('ArrowRight'); await sleep(450);
    await shot('scatter-morph-' + name + '-mid');
    await settle();
    check(`density morph ${name}: cleaned up`, (await js(morphClean)) === '0 0', await js(morphClean));
  }

  // Hover: sweep the mouse across the plot until the tooltip shows.
  await js(`window.alexplain.go(${await scIdx('distance')})`); await settle(); await sleep(100);
  let tip = '';
  for (let y = 300; y < 900 && !tip; y += 23) {
    for (let x = 300; x < 1800 && !tip; x += 9) {
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      if (x % 90 === 30) tip = await js(`(() => { const t = document.querySelector('slide#distance .ax-scatter-tip'); return t.classList.contains('ax-on') ? t.textContent : ''; })()`);
    }
  }
  check('scatter: tooltip on hover', /^W\d{3}Distance in km: [\d.,]+Elevation in m: [\d,]+$/.test(tip), tip);
  await shot('scatter-tooltip');
  await key('ArrowRight'); await settle();
  check('scatter: tooltip gone after slide change', !(await js(`document.querySelector('slide#distance .ax-scatter-tip').classList.contains('ax-on')`)));
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  await toggleTheme(); await sleep(200);
  await shot('scatter-light');
  await themeTo('dark'); await sleep(100);
});

section('diagrams', async () => {
  await drawnTour();
  // Diagrams: boxes on the grid, arrows attached to them, morph box by box.
  const dia = await js(`[...document.querySelectorAll('diagram')].map(d => [d.closest('slide').id,
    [...d.querySelectorAll(':scope > box')].every(b => b.style.display === 'none' || parseFloat(b.style.width) > 0),
    d.querySelectorAll('.ax-arrow').length, d.querySelectorAll(':scope > arrow').length].join(':')).join(' ')`);
  check('diagram: boxes placed, every arrow drawn', dia.split(' ').every(x => { const [, ok, n, m] = x.split(':'); return ok === 'true' && n === m; }), dia);
  // The arrow grain -> flour runs level between the two boxes and stops short of them.
  const gapChain = await js(`(() => { const d = document.querySelector('slide#chain diagram');
    const k = d.querySelector('[name=grain]').getBoundingClientRect(), m = d.querySelector('[name=flour]').getBoundingClientRect();
    const p = d.querySelector('.ax-arrow-line').getBoundingClientRect();
    return [p.left - k.right, m.left - p.right, Math.abs((p.top + p.bottom) / 2 - (k.top + k.bottom) / 2)].map(v => Math.round(v)).join(' '); })()`);
  const [g1, g2, dy] = gapChain.split(' ').map(Number);
  check('diagram: arrow docks level onto both boxes', g1 >= 0 && g1 < 30 && g2 >= 0 && g2 < 40 && dy <= 2, gapChain);
  const label = await js(`(() => { const d = document.querySelector('slide#chain diagram');
    const a = d.querySelector('arrow').getBoundingClientRect(), p = d.querySelector('.ax-arrow-line').getBoundingClientRect();
    return a.bottom <= p.top && a.left > d.querySelector('[name=grain]').getBoundingClientRect().right - 40; })()`);
  check('diagram: label above the arrow', label);

  const diaClean = `[document.querySelectorAll('.ax-diagram-morph').length, [...document.querySelectorAll('diagram')].filter(e => e.style.visibility !== '').length].join(' ')`;
  const diaIdx = idx;
  await js(`window.alexplain.go(${await diaIdx('build-1')})`); await settle(); await sleep(100);
  await midway(() => key('ArrowRight'), 500);
  const diaMid = await js(`(() => { const m = document.querySelector('.ax-diagram-morph');
    if (!m) return 'no stand-in';
    const yeast = [...m.children].find(c => c.textContent === 'Yeast');
    return [m.querySelectorAll('.ax-arrow').length, yeast ? Number(yeast.style.opacity).toFixed(1) : '-', window.alexplain.moving].join(' '); })()`);
  check('diagram morph: stand-in, new box fades in', /^[34] 0\.[1-9] true$/.test(diaMid), diaMid);
  await shot('diagram-morph-mid');
  await thaw();
  check('diagram morph: cleaned up afterwards', (await js(diaClean)) === '0 0', await js(diaClean));
  await key('ArrowRight'); await sleep(500);
  await shot('diagram-morph-mid-2');
  await settle();
  await key('ArrowLeft'); await sleep(80); await key('ArrowLeft'); await sleep(80); await key('ArrowRight');
  await settle(); await sleep(100);
  check('diagram morph: rapid paging leaves nothing behind', (await js(diaClean)) === '0 0' && (await js(clean)) === '0 0 0', (await js(diaClean)) + ' / ' + (await js(clean)));

  // Curved arrows: bends, loops and the double outline (slides turnstile-1/2 and curved).
  await js(`window.alexplain.go(${await diaIdx('turnstile-2')})`); await settle(); await sleep(150);
  const rectOf = `e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2 }; }`;
  const turn = await js(`(() => { const d = document.querySelector('slide#turnstile-2 diagram'), R = ${rectOf};
    const box = n => R(d.querySelector('[name=' + n + ']')), lines = [...d.querySelectorAll('.ax-arrow-line')], labels = [...d.querySelectorAll(':scope > arrow')];
    const pts = l => l.getAttribute('d').split('L').length;
    return { locked: box('locked'), unlocked: box('unlocked'), lines: lines.map(R), labels: labels.map(R), n: lines.map(pts),
      heads: [...d.querySelectorAll('.ax-arrow-head')].map(R).map(h => Math.round(Math.hypot(h.r - h.l, h.b - h.t))),
      ring: getComputedStyle(d.querySelector('[name=locked]'), '::after').borderTopWidth + ' ' + getComputedStyle(d.querySelector('[name=locked]'), '::after').borderTopStyle,
      noRing: getComputedStyle(d.querySelector('[name=unlocked]'), '::after').content }; })()`);
  // Arrows in source order: start, coin (bent up), push (bent down), loop on locked, loop on unlocked.
  const [, coin, push, loopL, loopU] = turn.lines, [, coinT, pushT, loopLT] = turn.labels;
  check('diagram bend: a pair of opposite arrows forms a lens between the states', turn.n[1] > 20 && turn.n[2] > 20
    && coin.b < turn.locked.cy && push.t > turn.locked.cy && coin.l > turn.locked.cx && coin.r < turn.unlocked.cx
    && Math.abs((coin.t + push.b) / 2 - turn.locked.cy) < 4, JSON.stringify([turn.n, coin, push]));
  check('diagram bend: labels beyond the apex, on the outer side', coinT.b <= coin.t + 2 && pushT.t >= push.b - 2
    && Math.abs(coinT.cx - (turn.locked.cx + turn.unlocked.cx) / 2) < 3, JSON.stringify([coinT, pushT]));
  check('diagram loop: above its state, label beyond it', loopL.b <= turn.locked.t + 30 && loopL.t < turn.locked.t - 60 && Math.abs(loopL.cx - turn.locked.cx) < 12
    && Math.abs(loopU.cx - turn.unlocked.cx) < 12 && loopLT.b <= loopL.t + 2 && Math.abs(loopLT.cx - turn.locked.cx) < 3, JSON.stringify([loopL, loopU, loopLT, turn.locked]));
  check('diagram curves: heads as large as on straight arrows', turn.heads.length === 5 && Math.max(...turn.heads) - Math.min(...turn.heads) <= 8 && Math.min(...turn.heads) >= 24, String(turn.heads));
  check('diagram double: second outline inside the first, only with the attribute', turn.ring === '4px solid' && turn.noRing === 'none', JSON.stringify([turn.ring, turn.noRing]));
  await shot('diagram-turnstile');
  // Morph: the straight arrow bends, the loops are routed afresh and fade in.
  await key('ArrowLeft'); await settle(); await sleep(100);
  // Read with the clock held (midway): the ring's opacity is --ax-ring,
  // which the morph's tween sets per frame, so it holds with the clock.
  await midway(() => key('ArrowRight'), Math.round((await deckSpeed()) * 0.45));
  const bendMid = await js(`(() => { const m = document.querySelector('.ax-diagram-morph'); if (!m) return null;
    const g = [...m.querySelectorAll('.ax-arrow')], R = ${rectOf};
    return { n: g.length, pts: g.map(x => x.querySelector('.ax-arrow-line').getAttribute('d').split('L').length), op: g.map(x => Number(x.getAttribute('opacity'))),
      h: g.map(x => { const r = R(x.querySelector('.ax-arrow-line')); return Math.round(r.b - r.t); }), boxes: m.querySelectorAll('box').length,
      ring: Number(getComputedStyle(m.querySelector('box[double]'), '::after').opacity) }; })()`);
  check('diagram bend morph: straight line half bent, new curves and the double outline fading in', bendMid && bendMid.n === 5 && bendMid.pts[1] > 20 && bendMid.h[1] > 8 && bendMid.h[1] < coin.b - coin.t - 4
    && bendMid.op[1] === 1 && bendMid.op[2] > 0 && bendMid.op[2] < 1 && bendMid.op[3] > 0 && bendMid.op[3] < 1 && bendMid.boxes === 2 && bendMid.ring > 0 && bendMid.ring < 1, JSON.stringify([bendMid, coin.b - coin.t]));
  await shot('diagram-bend-morph-mid');
  await thaw();
  check('diagram bend morph: cleaned up afterwards', (await js(diaClean)) === '0 0', await js(diaClean));
  await js(`window.alexplain.go(${await diaIdx('curved')})`); await settle(); await sleep(150);
  const curved = await js(`(() => { const d = document.querySelector('slide#curved diagram'), R = ${rectOf};
    const lines = [...d.querySelectorAll('.ax-arrow-line')].map(R), box = n => R(d.querySelector('[name=' + n + ']'));
    const ring = n => getComputedStyle(d.querySelector('[name=' + n + ']'), '::after'), edge = n => getComputedStyle(d.querySelector('[name=' + n + ']'));
    return { lines, a: box('a'), c: box('c'), heads: d.querySelectorAll('.ax-arrow-head').length,
      rings: ['a', 'b', 'c'].map(n => ring(n).borderTopColor === (n === 'c' ? edge(n).color : edge(n).borderTopColor)),
      differ: ring('c').borderTopColor !== edge('c').borderTopColor, radius: ring('b').borderTopLeftRadius }; })()`);
  // Source order: a>b up, a>b down, b<>c, loop left of a, loop above c, loop right of c, loop below c.
  check('diagram loops on every side of a box', curved.lines[3].r <= curved.a.l + 2 && curved.lines[4].b <= curved.c.t + 2 && curved.lines[5].l >= curved.c.r - 2 && curved.lines[6].t >= curved.c.b - 2
    && curved.heads === 8, JSON.stringify(curved));
  check('diagram double: ring in the border colour, the background colour on a filled box', curved.rings.every(Boolean) && curved.differ && parseFloat(curved.radius) > 0, JSON.stringify(curved));
  await shot('diagram-curved-dark');
  await toggleTheme(); await sleep(200);
  await shot('diagram-curved-light');
  const ringLight = await js(`(() => { const d = document.querySelector('slide#curved diagram'), c = n => getComputedStyle(d.querySelector('[name=' + n + ']'), '::after').borderTopColor;
    return [c('a') === getComputedStyle(d.querySelector('[name=a]')).borderTopColor, c('c') === getComputedStyle(d.querySelector('[name=c]')).color].join(); })()`);
  check('diagram double: follows the theme', ringLight === 'true,true', ringLight);
  await themeTo('dark'); await sleep(100);

  await toggleTheme(); await sleep(200);
  await js(`window.alexplain.go(${await diaIdx('lines')})`); await settle(); await sleep(100);
  await shot('diagram-light');
  await themeTo('dark'); await sleep(100);

  // Several arrows on one side (tests/fixtures/diagram-spread): spread over the
  // edge, no crossings, also in the middle of a morph that adds two of them.
  const crossingsIn = sel => `(() => { const root = ${sel}; if (!root) return null;
    const lines = [...root.querySelectorAll('.ax-arrow-line')].map(l => l.getAttribute('d').slice(1).split('L').map(s => s.split(' ').map(Number)));
    const o = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    const x = (p, q, r, s) => o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0;
    let n = 0;
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
      const A = lines[i], B = lines[j];
      if (A.some((p, k) => k && B.some((q, m) => m && x(A[k - 1], p, B[m - 1], q)))) n++;
    }
    const starts = lines.map(l => Math.round(l[0][1]));
    return { arrows: lines.length, n, distinct: new Set(starts).size }; })()`;
  await openUrl(`${base}/tests/fixtures/diagram-spread/index.html#report`);
  await waitFor(`document.querySelectorAll('slide#report .ax-arrow-line').length === 4`, 'the arrows of #report');
  const rep = await js(crossingsIn(`document.querySelector('slide#report diagram')`));
  check('diagram spread: fan-out of four arrows leaves the source at four points, no crossings', rep && rep.arrows === 4 && rep.n === 0 && rep.distinct === 4, JSON.stringify(rep));
  await shot('diagram-spread');
  await js(`window.alexplain.go(${await idx('grow-1')})`); await settle();
  await midway(() => key('ArrowRight'), Math.round((await deckSpeed()) * 0.5));
  await waitFor(`document.querySelectorAll('.ax-diagram-morph .ax-arrow-line').length === 4`, 'the stand-in of grow-1 to grow-2');
  const grow = await js(crossingsIn(`document.querySelector('.ax-diagram-morph')`));
  check('diagram spread morph: new arrows on one side spread with the others, no crossings on the way', grow && grow.arrows === 4 && grow.n === 0 && grow.distinct === 4, JSON.stringify(grow));
  await shot('diagram-spread-morph-mid');
  await thaw();
  const grown = await js(crossingsIn(`document.querySelector('slide#grow-2 diagram')`));
  check('diagram spread morph: lands without crossings', grown && grown.arrows === 4 && grown.n === 0, JSON.stringify(grown));
});

section('tex', async () => {
  // <tex> formulas (engine/tex.js, vendored KaTeX in engine/vendor/katex/), on tests/fixtures/tex.
  const texUrl = `${base}/tests/fixtures/tex/index.html`;
  const katexFonts = `[...document.fonts].filter(f => /KaTeX_/.test(f.family)).map(f => f.status)`;
  await openUrl(texUrl);
  // Straight after ready, without waiting any longer: typeset, fonts in.
  const first = await js(`(() => { const all = [...document.querySelectorAll('tex')], ok = all.filter(t => !t.classList.contains('ax-tex-error') && t.id !== 'empty');
    return { n: all.length, typeset: ok.every(t => t.querySelector(':scope > .katex, :scope > .katex-display > .katex') && t.hasAttribute('data-ax-tex')),
      visible: all.every(t => getComputedStyle(t).visibility === 'visible'), fonts: ${katexFonts},
      css: [...document.querySelectorAll('link[rel=stylesheet]')].filter(l => l.href.endsWith('/engine/vendor/katex/katex.min.css')).length,
      woff2: performance.getEntriesByType('resource').filter(r => /vendor\\/katex\\/fonts\\//.test(r.name)).every(r => r.name.endsWith('.woff2')),
      label: document.querySelector('tex').getAttribute('aria-label') }; })()`);
  check('tex: every formula typeset when the deck is ready, none hidden', first.n >= 25 && first.typeset && first.visible && first.css === 1
    && first.label === 'e^{i\\pi} + 1 = 0', JSON.stringify(first));
  check('tex: KaTeX fonts loaded before ready (20 faces, woff2 only)', first.fonts.length === 20 && first.fonts.every(s => s === 'loaded') && first.woff2, JSON.stringify(first.fonts));

  // Size and baseline next to Inter, colour from the text around.
  const inline = await js(`(() => { const t = document.querySelector('#probe'), p = t.parentNode, k = t.querySelector('.katex');
    const mark = document.createElement('span'); mark.style.cssText = 'display:inline-block;width:0;height:0'; p.append(mark);
    const base = mark.getBoundingClientRect().bottom; mark.remove();
    const strut = k.querySelector('.katex-strut'), li = document.querySelector('li.accent'), mu = document.querySelector('li.muted');
    const col = e => getComputedStyle(e).color;
    return { text: parseFloat(getComputedStyle(p).fontSize), tex: parseFloat(getComputedStyle(k).fontSize), family: getComputedStyle(k).fontFamily.split(',')[0],
      base, strut: strut.getBoundingClientRect().bottom, valign: getComputedStyle(strut).verticalAlign,
      accent: col(li) === col(li.querySelector('.katex .mord')) && col(li) !== col(p), muted: col(mu) === col(mu.querySelector('.katex .mord')),
      small: parseFloat(getComputedStyle(document.querySelector('small .katex')).fontSize) / parseFloat(getComputedStyle(document.querySelector('small')).fontSize),
      h1: !!document.querySelector('slide#inline > h1 .katex') }; })()`);
  check('tex inline: 1.15 times the text size next to Inter, also in <small> and in a heading', Math.abs(inline.tex / inline.text - 1.15) < 0.001
    && Math.abs(inline.small - 1.15) < 0.001 && inline.family === 'KaTeX_Main' && inline.h1, JSON.stringify(inline));
  check('tex inline: on the baseline of the line', Math.abs(inline.base - inline.strut) <= 1.5, JSON.stringify(inline));
  check('tex inline: takes the colour of .accent and .muted', inline.accent && inline.muted, JSON.stringify(inline));
  await shot('tex-inline');
  // The theme switches without typesetting again.
  const html0 = await js(`document.querySelector('slide#inline').innerHTML`);
  const col0 = await js(`getComputedStyle(document.querySelector('#probe .mord')).color`);
  await toggleTheme(); await sleep(150);
  check('tex: T recolours the formulas, nothing typeset again', (await js(`document.querySelector('slide#inline').innerHTML`)) === html0
    && (await js(`getComputedStyle(document.querySelector('#probe .mord')).color`)) !== col0);
  await shot('tex-inline-light');
  await themeTo('dark'); await sleep(100);

  // Block formulas, and the source whatever its indentation.
  await goId('block'); await settle(); await sleep(150);
  const block = await js(`(() => { const R = e => e.getBoundingClientRect(), q = document.querySelector('#quad'), i = document.querySelector('#inpara');
    const k = R(q.querySelector('.katex-html')), slide = R(q.closest('slide')), line = R(i.parentNode), f = R(i);
    return { display: getComputedStyle(q).display, src: q.getAttribute('data-ax-tex'), centre: (k.left + k.right) / 2 - (slide.left + slide.right) / 2,
      ownLine: f.top > line.top + 40 && f.bottom < line.bottom - 40 && f.width > 0.9 * line.width, matrix: document.querySelectorAll('#matrix .mtable').length }; })()`);
  check('tex block: display style, centred, the source without the indentation of the file', block.display === 'block' && Math.abs(block.centre) < 2
    && block.src === 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' && block.matrix === 3, JSON.stringify(block));
  check('tex block: inside a paragraph it takes a line of its own', block.ownLine, JSON.stringify(block));
  await shot('tex-block');

  // What the HTML parser hands on: "<" and "&" as text when a space (or anything but a name) follows.
  await goId('parser'); await settle(); await sleep(150);
  const parser = await js(`Object.fromEntries([...document.querySelectorAll('slide#parser tex')].map(t => [t.id, [t.getAttribute('data-ax-tex'), t.classList.contains('ax-tex-error'), t.querySelectorAll('.katex').length]]))`);
  const typeset = id => parser[id] && !parser[id][1] && parser[id][2] === 1;
  check('tex and HTML: "a < b", \\lt, &lt; and > all work', parser['lt-space'][0] === 'a < b' && parser['lt-cmd'][0] === 'a \\lt b' && parser['lt-ent'][0] === 'a < b'
    && parser.gt[0] === 'a > b' && ['lt-space', 'lt-cmd', 'lt-ent', 'gt'].every(typeset), JSON.stringify(parser));
  check('tex and HTML: & in a matrix works bare (with or without spaces) and as &amp;', parser['amp-space'][0].includes('1 & 2') && parser['amp-tight'][0].includes('1&2')
    && parser['amp-ent'][0] === parser['amp-space'][0] && parser['amp-letter'][0].includes('a&b') && ['amp-space', 'amp-tight', 'amp-ent', 'amp-letter'].every(typeset), JSON.stringify(parser));
  check('tex and HTML: & directly before lt or copy is taken for an entity', parser['amp-legacy'][0] === '\\begin{matrix} x< \\\\ y\u00a9 \\end{matrix}', JSON.stringify(parser['amp-legacy']));
  const part = await js(`(() => { const s = document.querySelector('#colored .accent'), d = document.createElement('i'); d.style.color = 'var(--ax-accent)'; document.querySelector('slide#parser').append(d);
    const acc = getComputedStyle(d).color; d.remove(); return [getComputedStyle(s).color === acc, s.textContent, getComputedStyle(document.querySelector('#colored .mord')).color !== acc].join(); })()`);
  check('tex: \\htmlClass{accent}{...} colours a part with the theme', part === 'true,b,true', part);
  await shot('tex-parser');

  // In a table and in a diagram: the label is measured after typesetting.
  await goId('places'); await settle(); await sleep(200);
  const places = await js(`(() => { const R = e => e.getBoundingClientRect(), d = document.querySelector('slide#places diagram');
    const lab = R(d.querySelector('arrow')), line = R(d.querySelector('.ax-arrow-line')), boxes = [...d.querySelectorAll('box')];
    return { cells: document.querySelectorAll('slide#places td .katex').length, labW: Math.round(lab.width), dx: (lab.left + lab.right) / 2 - (line.left + line.right) / 2,
      above: lab.bottom <= line.top + 1 && line.top - lab.bottom < 30, shown: boxes.map(b => getComputedStyle(b).display !== 'none' && R(b).width > 0).join(),
      inBox: boxes.slice(0, 2).every(b => { const k = R(b.querySelector('.katex')), r = R(b); return k.left > r.left && k.right < r.right && Math.abs((k.top + k.bottom) / 2 - (r.top + r.bottom) / 2) < 12; }),
      vis: d.querySelector('arrow').style.visibility }; })()`);
  check('tex in a table cell and in boxes (also a box known only by its formula)', places.cells === 2 && places.shown === 'true,true,true' && places.inBox, JSON.stringify(places));
  check('tex as an arrow label: centred above its arrow at its typeset size', places.labW > 150 && Math.abs(places.dx) < 12 && places.above && places.vis === '', JSON.stringify(places));
  await shot('tex-places');

  // Morph: the same formula glides as one stand-in, a different one crossfades.
  await goId('sum-a'); await settle(); await sleep(150);
  const sumA = await js(`document.querySelector('slide#sum-a tex[morph]').getBoundingClientRect().left`);
  const sumB = await js(`(() => { const a = document.querySelector('slide#sum-a tex[morph]'), b = document.querySelector('slide#sum-b tex[morph]'); return [a.innerHTML === b.innerHTML, a.getAttribute('at'), b.getAttribute('at')].join('|'); })()`);
  await midway(() => key('ArrowRight'), Math.round((await deckSpeed()) * 0.5));
  const mid = await js(`(() => { const o = [...document.querySelector('.ax-morph').children].filter(c => c.querySelector('.katex'));
    return o.map(c => [c.localName, Number(c.style.opacity).toFixed(2), Math.round(c.getBoundingClientRect().left), c.getAttribute('data-ax-tex') || c.querySelector('tex').getAttribute('data-ax-tex')].join(' ')); })()`);
  const glide = mid.filter(m => m.startsWith('tex ')), fade = mid.filter(m => m.startsWith('p '));
  check('tex morph: the same formula is one stand-in that glides', sumB.startsWith('true|') && glide.length === 1 && glide[0].split(' ')[1] === '1.00'
    && Number(glide[0].split(' ')[2]) < sumA - 40, JSON.stringify([sumA, sumB, mid]));
  check('tex morph: two different formulas crossfade', fade.length === 2 && fade.every(m => { const o = Number(m.split(' ')[1]); return o > 0.05 && o < 0.95; })
    && fade[0].includes('frac') !== fade[1].includes('frac'), JSON.stringify(mid));
  await shot('tex-morph-mid');
  await thaw(); await sleep(100);
  check('tex morph: cleaned up afterwards', (await js(clean)) === '0 0 0', await js(clean));

  // Computer Modern around it: the formula has the size of the text.
  await goId('serif'); await settle(); await sleep(150);
  const serif = await js(`(() => { const t = document.querySelector('#serif-probe'), tw = [...document.querySelectorAll('tex.twin')];
    return [parseFloat(getComputedStyle(t.querySelector('.katex')).fontSize) / parseFloat(getComputedStyle(t.parentNode).fontSize),
      tw[0].getAttribute('data-ax-tex') === tw[1].getAttribute('data-ax-tex') && tw[0].innerHTML === tw[1].innerHTML && tw[0].getAttribute('data-ax-tex') === '\\\\frac{a}{b}']; })()`);
  check('tex next to .serif: the size of the text', Math.abs(serif[0] - 1) < 0.001, JSON.stringify(serif));
  check('tex: the same source with other line breaks gives the same HTML', serif[1] === true, JSON.stringify(serif));
  await shot('tex-serif');

  // Errors: a warning with the slide number each, the source shown and marked, no exception.
  await goId('errors'); await settle(); await sleep(150);
  const errs = await js(`Object.fromEntries([...document.querySelectorAll('slide#errors tex')].map(t => [t.id, [t.classList.contains('ax-tex-error'), t.textContent, t.querySelectorAll('.katex').length, getComputedStyle(t).textDecorationLine]]))`);
  check('tex errors: the source is shown, marked', errs.bad[0] && errs.bad[1] === '\\frac{a}{b' && errs.bad[2] === 0 && errs.bad[3] === 'underline'
    && errs.unknown[0] && errs.unknown[1] === 'a + \\nosuchcommand' && errs.tag[0] && errs.tag[1] === 'a' && !errs.empty[0] && errs.empty[1] === '', JSON.stringify(errs));
  const want = [/^alexplain: Slide 8: <tex>: Unexpected end of input.*\\frac\{a\}\{b$/, /^alexplain: Slide 8: <tex>: Undefined control sequence: \\nosuchcommand at position 5: a \+ \\nosuchcommand$/,
    /^alexplain: Slide 8: <tex>: the formula contains the HTML tag <b<>.*write \\lt or &lt; or put a space after it$/, /^alexplain: Slide 8: <tex> is empty$/, /^alexplain: Slide 8: unknown tag <b<>/];
  check('tex errors: each one is an engine warning with its slide, nothing else warns', want.every(re => warnings.filter(w => re.test(w)).length === 1) && warnings.length === want.length
    && !warnings.some(w => w.includes('\u0332')), '\n  ' + warnings.join('\n  '));
  await shot('tex-errors');
  // Typesetting again (the engine does it for copies of typeset elements) changes nothing and does not warn twice.
  const again = await js(`(async () => { const deck = document.querySelector('deck'), before = deck.innerHTML;
    const m = await import('${base}/engine/tex.js'); await m.setupTex(deck); return deck.innerHTML === before; })()`);
  check('tex: typesetting twice gives the same DOM and no second warning', again === true && warnings.length === want.length, String(warnings.length));
  warnings.length = 0;

  // ?print (export.py): ready means typeset, fonts in, labels placed.
  await openUrl(texUrl + '?print');
  const pr = await js(`(() => { const R = e => e.getBoundingClientRect(), d = document.querySelector('slide#places diagram'), lab = R(d.querySelector('arrow')), line = R(d.querySelector('.ax-arrow-line'));
    return { fonts: ${katexFonts}.every(s => s === 'loaded'), n: document.querySelectorAll('tex .katex').length, dx: (lab.left + lab.right) / 2 - (line.left + line.right) / 2, w: Math.round(lab.width),
      family: getComputedStyle(document.querySelector('#quad .katex')).fontFamily.split(',')[0] }; })()`);
  check('?print: formulas typeset with their fonts and labels placed when ready resolves', pr.fonts && pr.n >= 25 && Math.abs(pr.dx) < 12 && pr.w === places.labW && pr.family === 'KaTeX_Main', JSON.stringify([pr, places.labW]));
  const pdf = (await printPdf()).toString('latin1');
  const fontNames = [...new Set((pdf.match(/\/FontName\s*\/[A-Z]{6}\+KaTeX_[A-Za-z0-9-]+/g) || []).map(s => s.split('+')[1]))].sort();
  check('print: formulas are text in KaTeX fonts in the PDF', ['KaTeX_Main-Regular', 'KaTeX_Math-Italic', 'KaTeX_Size1-Regular'].every(f => fontNames.includes(f)), fontNames.join(', '));
  await js(`window.alexplain.printOnly(1)`); await sleep(100);
  await shot('tex-print-block');
  warnings.length = 0;

  // A deck without a formula fetches nothing of this.
  await openUrl(`${base}/tests/fixtures/svg-ids/index.html`);
  const none = await js(`[performance.getEntriesByType('resource').filter(r => /katex|\\/tex\\.js/.test(r.name)).length, document.querySelectorAll('link[href*=katex]').length,
    [...document.fonts].filter(f => /KaTeX/.test(f.family)).length].join()`);
  check('tex: a deck without <tex> loads neither tex.js nor KaTeX', none === '0,0,0', none);

  // The tour: formula slides in every theme, the label in the diagram.
  await openUrl(`${base}/examples/tour/index.html#formula`); await settle(); await sleep(200);
  await shot('tex-tour-formula');
  await goId('formula-places'); await settle(); await sleep(200);
  const tour = await js(`(() => { const R = e => e.getBoundingClientRect(), d = document.querySelector('slide#formula-places diagram'), lab = R(d.querySelector('arrow')), line = R(d.querySelector('.ax-arrow-line'));
    return [Math.abs((lab.left + lab.right) / 2 - (line.left + line.right) / 2) < 12, lab.bottom <= line.top + 1, document.querySelectorAll('slide#formula-places .katex .accent').length].join(); })()`);
  check('tour: formula as an arrow label, an accent inside a formula', tour === 'true,true,1', tour);
  await shot('tex-tour-places');
  await toggleTheme(); await sleep(200);
  await shot('tex-tour-places-light');
  await themeTo('dark'); await sleep(100);
  await goId('formula-sum'); await settle(); await sleep(150);
  await midway(() => key('ArrowRight'), Math.round((await deckSpeed()) * 0.5));
  const tourMid = await js(`[...document.querySelector('.ax-morph').children].filter(c => c.localName === 'tex').map(c => Number(c.style.opacity).toFixed(1)).sort().join()`);
  check('tour: formula morph pair, one glides, two crossfade', /^0\.[1-9],0\.[1-9],1\.0$/.test(tourMid), tourMid);
  await shot('tex-tour-morph-mid');
  await thaw();

  // ?edit under the deck's own serve.py, on a copy of the tour of its own: the
  // server hands out .mjs and .woff2 with types the browser accepts, the cells
  // show the formulas typeset, and what is written to index.html is the
  // author's <tex>source</tex>, never KaTeX's HTML.
  const ownDir = join(tmpdir(), 'alexplain-tex-' + process.pid);
  await copyTour(ownDir);
  const own = await serveCopy(ownDir);
  if (own.py) extraServers.push(own.py);
  if (!own.port) { console.log('skip tex in ?edit: python not found or the serve.py server did not start'); return; }
  const ownFile = () => readFile(join(ownDir, 'examples', 'tour', 'index.html'), 'utf8');
  const reloaded = async () => {
    await waitEdit('!window.__axMark'); await sleep(200);
  };
  const quad = '<tex block>x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}</tex>', line = '<tex>ax^2 + bx + c = 0</tex>';
  const typesetHtml = /katex|data-ax-tex|aria-label|role="math"/;
  await openUrl(`http://127.0.0.1:${own.port}/examples/tour/index.html?edit#formula`);
  await waitEdit(); await sleep(300);
  const types = await js(`Promise.all(['katex.mjs', 'katex.min.css', 'fonts/KaTeX_Main-Regular.woff2'].map(f =>
    fetch('/engine/vendor/katex/' + f).then(r => r.status + ' ' + (r.headers.get('content-type') || '').split(';')[0]))).then(a => a.join(' | '))`);
  check('serve.py: KaTeX module, stylesheet and fonts with types the browser accepts', types === '200 text/javascript | 200 text/css | 200 font/woff2', types);
  const fi = await idx('formula');
  await js(`window.alexplain.edit.select(${fi})`);
  const cellOf = i => js(`[...document.querySelectorAll('.ax-main > slide')[${i}].querySelectorAll('tex')].map(t => t.querySelectorAll('.katex').length + ':' + t.getAttribute('data-ax-tex')).join(' | ')`);
  const ed = { src: await js(`window.alexplain.edit.source(${fi})`), field: await js(`document.querySelector('.ax-edit-src').value`), cell: await cellOf(fi),
    fonts: await js(`${katexFonts}.every(s => s === 'loaded')`), writable: await js(`window.alexplain.edit.writable`) };
  check('?edit: the cell shows the formulas typeset', ed.cell === '1:ax^2 + bx + c = 0 | 1:x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' && ed.fonts && ed.writable, JSON.stringify(ed.cell));
  check('?edit: the source field holds the author\'s <tex> source', ed.src.includes(line) && ed.src.includes(quad) && ed.field.includes(line) && ed.field.includes(quad)
    && !typesetHtml.test(ed.src + ed.field), JSON.stringify(ed.field));
  // A source edit of a slide with a formula is saved and the page reloads (the engine typesets on load).
  const edited = ed.src.replace('ax^2 + bx + c = 0', 'ax^2 + bx = -c');
  await js('window.__axMark = 1');
  await js(`(window.alexplain.edit.setSource(${fi}, ${JSON.stringify(edited)}).then(() => window.alexplain.edit.save()), true)`);
  await reloaded();
  const f1 = await ownFile();
  check('?edit: an edited formula is written as source and typeset after the reload', f1.includes('<tex>ax^2 + bx = -c</tex>') && f1.includes(quad) && !f1.includes(line)
    && !typesetHtml.test(f1) && (await cellOf(fi)).startsWith('1:ax^2 + bx = -c | 1:x = '), await cellOf(fi));
  // Duplicate copies the block from the file, not from the page.
  await js(`window.alexplain.edit.select(${fi})`);
  await js('window.__axMark = 1');
  await js(`(window.alexplain.edit.duplicate(), true)`);
  await reloaded();
  const f2 = await ownFile();
  check('?edit: a duplicated formula slide is the source twice, both typeset', f2.split(quad).length === 3 && f2.split('<tex>ax^2 + bx = -c</tex>').length === 3 && !typesetHtml.test(f2)
    && (await js(`document.querySelectorAll('.ax-main > slide').length`)) === TOUR + 1 && (await cellOf(fi + 1)) === (await cellOf(fi)), await cellOf(fi + 1));
  await shot('tex-edit');
});

section('write', async () => {
  // [write]: text written by hand (engine/write.js, outlines from glyphs.py), on tests/fixtures/write.
  const url = `${base}/tests/fixtures/write/index.html`;
  await openUrl(url);
  const first = await js(`(() => { const all = [...document.querySelectorAll('[write]')];
    return { n: all.length, set: all.every(e => e.hasAttribute('data-ax-write') && e.querySelector(':scope > svg.ax-write')),
      visible: all.every(e => getComputedStyle(e).visibility === 'visible'),
      cuts: Object.fromEntries(all.filter(e => e.id).map(e => [e.id, e.getAttribute('data-ax-write')])),
      label: document.querySelector('#title').getAttribute('aria-label'), glyphs: document.querySelectorAll('#title svg > g').length }; })()`);
  check('write: every element set as outlines when the deck is ready', first.n === 20 && first.set && first.visible
    && first.label === '3Blue1Brown' && first.glyphs === 11, JSON.stringify(first));
  check('write: the cut follows font-weight and font-style (an inner <b> is dropped)', first.cuts.h1 === 'regular' && first.cuts.boldp === 'bold'
    && first.cuts.italic === 'italic' && first.cuts.bolditalic === 'bolditalic' && first.cuts.bold === 'regular', JSON.stringify(first.cuts));
  // The start slide writes itself at once (no change to wait for).
  const startAnims = await js(`document.getAnimations().length`);
  check('write: the first slide is written on load', startAnims > 11, String(startAnims));
  await js(`Promise.all(document.getAnimations().map(a => a.finished)).then(() => true)`);
  await shot('write-start');

  // Size, baseline, colour: the svg is as tall as the font's ascent plus descent (regular: 935 + 250 per 1000), its baseline on the line's.
  await goId('cuts'); await settle();
  await js(`Promise.all(document.getAnimations().map(a => a.finished)).then(() => true)`);
  const size = await js(`(() => { const p = document.querySelector('#regular'), s = p.querySelector('svg'), f = parseFloat(getComputedStyle(p).fontSize);
    const mark = document.createElement('span'); mark.style.cssText = 'display:inline-block;width:0;height:0'; p.append(mark);
    const base = mark.getBoundingClientRect().bottom; mark.remove();
    const r = s.getBoundingClientRect(), fill = getComputedStyle(s.querySelector('.ax-write-fill'));
    return { h: r.height / f, base: r.bottom - 0.25 * f - base, colour: (q => getComputedStyle(q.querySelector('.ax-write-fill')).fill === getComputedStyle(q).color && getComputedStyle(q).color !== getComputedStyle(p).color)(document.querySelector('#bolditalic')),
      opacity: fill.fillOpacity, stroke: getComputedStyle(s.querySelector('.ax-write-stroke')).strokeOpacity }; })()`);
  check('write: the outlines have the text size and sit on the baseline', Math.abs(size.h - 1.185) < 0.01 && Math.abs(size.base) < 1.5, JSON.stringify(size));
  check('write: written text takes the colour of .accent, at rest filled and without outline', size.colour && size.opacity === '1' && size.stroke === '0', JSON.stringify(size));
  // Kerning: "AV" sits closer than A plus V alone.
  const kern = await js(`(() => { const g = [...document.querySelectorAll('#regular svg > g')].map(e => e.transform.baseVal[0].matrix.e);
    return [g[0], g[1], g[2]]; })()`);
  check('write: pair kerning (A V A in "AVATAR")', kern[1] - kern[0] < 722 && kern[2] - kern[1] < 750, JSON.stringify(kern));
  await shot('write-cuts');

  // A step forward: nothing shows during the travel, the writing starts when the slide stands.
  await goId('start'); await settle();
  const speed = await deckSpeed();
  await key('ArrowRight');
  const early = await js(`(() => { const a = document.getAnimations(), fill = document.querySelector('#h1 .ax-write-fill');
    return { n: a.length, delay: Math.min(...a.map(x => x.effect.getTiming().delay)), fill: getComputedStyle(fill).fillOpacity }; })()`);
  check('write: on a step forward the text is blank until the slide stands', early.n > 0 && early.delay >= speed - 1 && early.fill === '0', JSON.stringify(early));
  await settle();
  // Midway through the heading (the clock of every animation at that time): the first glyphs filled, the middle ones outlined, the last ones blank.
  await js(`(() => { const all = document.getAnimations(), h1 = document.querySelector('#h1');
    const t = all.filter(a => h1.contains(a.effect.target)).map(a => a.effect.getTiming()), start = Math.min(...t.map(x => x.delay));
    const half = start + (Math.max(...t.map(x => x.delay + x.duration)) - start) / 2;
    for (const a of all) { a.pause(); a.currentTime = half; } return true; })()`);
  const mid = await js(`(() => { const g = [...document.querySelectorAll('#h1 svg > g')];
    const f = e => Number(getComputedStyle(e.querySelector('.ax-write-fill')).fillOpacity), s = e => Number(getComputedStyle(e.querySelector('.ax-write-stroke')).strokeOpacity);
    return { first: f(g[0]), lastFill: f(g.at(-1)), lastStroke: s(g.at(-1)), some: g.some(e => s(e) > 0.5 && f(e) < 0.5) }; })()`);
  check('write: midway the line is written from the left', mid.first > 0.9 && mid.lastFill === 0 && mid.some, JSON.stringify(mid));
  await shot('write-mid');
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);

  // A step back and a jump show the text written at once.
  await key('ArrowLeft'); await sleep(50);
  check('write: a step back shows the text written, no animation', (await js(`document.getAnimations().length`)) === 0);
  await settle();
  await goId('missing'); await sleep(50);
  check('write: a jump shows the text written, no animation', (await js(`document.getAnimations().length`)) === 0);
  await settle();
  // write="3000": the given duration.
  await goId('cuts'); await settle();
  await key('ArrowRight'); await sleep(50);
  const slow = await js(`(() => { const a = document.getAnimations(); return Math.max(...a.map(x => { const t = x.effect.getTiming(); return t.delay + t.duration; })) - Math.min(...a.map(x => x.effect.getTiming().delay)); })()`);
  check('write="3000": the line takes 3 s', Math.abs(slow - 3000) < 2, String(slow));
  await settle();
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);
  await shot('write-slow');

  // With and without write the same line lies on top of itself: same ink box, the same
  // pixels but for antialiasing (outline paths against hinted text), also with
  // letter-spacing (no ligatures then, as in the browser) and the bold cut.
  await goId('match'); await settle();
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);
  const inkOf = async (show, hide, box) => {
    await js(`(() => { document.querySelector('#${show}').style.visibility = ''; document.querySelector('#${hide}').style.visibility = 'hidden'; return true; })()`);
    await sleep(50);
    const r = await js(`(() => { const r = document.querySelector('#${box}').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); })()`);
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip: { x: r[0], y: r[1], width: r[2], height: r[3], scale: 1 } });
    const img = decodePNG(Buffer.from(data, 'base64'));
    const at = (x, y) => { const o = (y * img.w + x) * img.bpp; return img.px[o] + img.px[o + 1] + img.px[o + 2]; };
    const bg = at(0, 0);
    let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1, sum = 0;
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const d = Math.abs(at(x, y) - bg);
      if (d > 150) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sum += x * 1e-3 + y; }
    }
    return { box: [x0, y0, x1, y1], img, at };
  };
  for (const [w, p, label] of [['m-write', 'm-plain', 'bold, letter-spacing, 2.4em'], ['n-write', 'n-plain', 'regular, 1em']]) {
    const a = await inkOf(w, p, w), b = await inkOf(p, w, w);
    let diff = 0;
    for (let y = 0; y < a.img.h; y++) for (let x = 0; x < a.img.w; x++) diff += Math.abs(a.at(x, y) - b.at(x, y)) / 765;
    const mean = diff / (a.img.w * a.img.h);
    check(`write: the line lies on the same text without write (${label}): ink box within 1 px`, a.box.every((v, i) => Math.abs(v - b.box[i]) <= 1),
      JSON.stringify([a.box, b.box]));
    check(`write: ... and the same pixels but for antialiasing (${label})`, mean < 0.01, mean.toFixed(4));
    await js(`(() => { for (const id of ['${w}', '${p}']) document.querySelector('#' + id).style.visibility = ''; return true; })()`);
  }
  await shot('write-match');

  // The same in Inter (class="sans"): the line in its weight, blended between the instances
  // of glyphs.py, and italic as the browser's synthetic oblique.
  await goId('match-sans'); await settle();
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);
  const sansCuts = await js(`['s', 't', 'u', 'v'].map(k => document.querySelector('#' + k + '-write').getAttribute('data-ax-write')).join(' ')`);
  check('write class="sans": Inter in the weight and slant of the element', sansCuts === 'sans-600 sans-400 sans-300-oblique sans-800', sansCuts);
  for (const [w, p, label] of [['s-write', 's-plain', 'Inter 600, letter-spacing, 2.4em'], ['t-write', 't-plain', 'Inter 400, kerning'],
    ['u-write', 'u-plain', 'Inter 300, oblique'], ['v-write', 'v-plain', 'Inter 800, Latin-1']]) {
    const a = await inkOf(w, p, w), b = await inkOf(p, w, w);
    let diff = 0;
    for (let y = 0; y < a.img.h; y++) for (let x = 0; x < a.img.w; x++) diff += Math.abs(a.at(x, y) - b.at(x, y)) / 765;
    const mean = diff / (a.img.w * a.img.h);
    // 2 px: the line is as wide to the 1/64 px, but Inter's straight stems show the browser's
    // pixel snapping of the plain text more than Computer Modern does (seen on Windows).
    check(`write: the line lies on the same text without write (${label}): ink box within 2 px`, a.box.every((v, i) => Math.abs(v - b.box[i]) <= 2),
      JSON.stringify([a.box, b.box]));
    check(`write: ... and the same pixels but for antialiasing (${label})`, mean < 0.01, mean.toFixed(4));
    await js(`(() => { for (const id of ['${w}', '${p}']) document.querySelector('#' + id).style.visibility = ''; return true; })()`);
  }
  await shot('write-match-sans');

  // A written line stays: its morph partner with the same text on the next slide is not written again,
  // a new element there is; another text under the same name is written.
  await goId('keep-a'); await settle();
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);
  await key('ArrowRight'); await sleep(50);
  const kept = await js(`(() => { const a = document.getAnimations(), on = sel => a.filter(x => document.querySelector(sel).contains(x.effect.target)).length;
    return [on('slide#keep-b h2'), on('slide#keep-b p') > 0].join(); })()`);
  check('write + morph: the partner with the same text stands written, a new [write] beside it is written', kept === '0,true', kept);
  await settle();
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);
  await key('ArrowRight'); await sleep(50);
  const again = await js(`document.getAnimations().filter(x => document.querySelector('slide#keep-c h2').contains(x.effect.target)).length`);
  check('write + morph: a partner with another text is written', again > 0, String(again));
  await settle();

  // Shift+T: another skin may change cut and letter-spacing; the line is set again for it.
  const before = await js(`document.querySelector('#m-write svg').style.width`);
  await js(`document.querySelector('#m-write').style.letterSpacing = '0.1em'`);
  await js(`window.alexplain.setSkin('scholar-dark').then(() => true)`); await sleep(100);
  const after = await js(`[document.querySelector('#m-write svg').style.width, document.querySelectorAll('#m-write svg').length].join()`);
  check('write: a skin switch sets the line again in the letter-spacing (and cut) it has now', after !== before + ',1' && after.endsWith(',1'), before + ' -> ' + after);
  await js(`(document.querySelector('#m-write').style.letterSpacing = '-0.018em', window.alexplain.setSkin('slate').then(() => true))`); await sleep(100);

  // Warnings: markup inside, a character the font lacks.
  const want = [/^alexplain: Slide 2: write: only plain text is written/, /^alexplain: Slide 4: write: AX Modern Serif has no glyph for "🙂"/];
  check('write: warnings for markup and a missing glyph, nothing else warns', want.every(re => warnings.filter(w => re.test(w)).length === 1) && warnings.length === want.length,
    '\n  ' + warnings.join('\n  '));
  warnings.length = 0;

  // "Reduce motion": written at once.
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await goId('cuts'); await settle(); await key('ArrowRight'); await sleep(50);
  check('write: with "reduce motion" the text is written at once', (await js(`document.getAnimations().length`)) === 0);
  await cdp('Emulation.setEmulatedMedia', { features: [] });

  // ?print: everything written, nothing runs.
  await openUrl(url + '?print');
  const pr = await js(`[document.getAnimations().length, [...document.querySelectorAll('.ax-write-fill')].every(p => getComputedStyle(p).fillOpacity === '1')].join()`);
  check('?print: every [write] stands written', pr === '0,true', pr);
  await js(`window.alexplain.printOnly(4)`); await sleep(100);
  await shot('write-print-plain');
  warnings.length = 0;

  // A deck without [write] loads none of it.
  await openUrl(`${base}/tests/fixtures/svg-ids/index.html`);
  const none = await js(`performance.getEntriesByType('resource').filter(r => /write\\.js|glyphs\\.js/.test(r.name)).length`);
  check('write: a deck without [write] loads neither write.js nor glyphs', none === 0, String(none));
});

section('icons', async () => {
  // <icon> (engine/icon.js, set from icons.py) and <icon write> (engine/write.js), on tests/fixtures/icons.
  // Needs an installed icon set (engine/extras/icons.js, see "Extras" in REFERENCE.md); without: skipped.
  if (!EXTRAS.icons) { console.log('  icons: skipped, no icon set installed (engine/extras/icons.js)'); return; }
  const url = `${base}/tests/fixtures/icons/index.html`;
  await openUrl(url);
  const drawn = await js(`(() => { const all = [...document.querySelectorAll('icon')];
    return { n: all.length, drawn: all.filter(e => e.querySelector(':scope > svg.ax-icon')).length,
      missing: document.querySelectorAll('icon.ax-icon-missing').length,
      named: document.querySelector('[name="Level3Bad"]').getAttribute('data-ax-icon') }; })()`);
  check('icons: every icon with a known name drawn, the others marked', drawn.n === 21 && drawn.drawn === 19 && drawn.missing === 2 && drawn.named === 'level3-bad', JSON.stringify(drawn));
  const look = await js(`(() => { const box = e => e.getBoundingClientRect(), fs = e => parseFloat(getComputedStyle(e).fontSize);
    const p = document.querySelector('#probe'), big = document.querySelector('#big');
    const acc = document.querySelector('[name="transformer"].accent path'), two = document.querySelectorAll('[name="Level3Bad"] path');
    const bg = getComputedStyle(document.querySelector('slide#inline')).getPropertyValue('--ax-bg').trim();
    const probe = document.createElement('span'); probe.style.color = bg; document.body.append(probe); const bgRgb = getComputedStyle(probe).color; probe.remove();
    return { one: box(p).width / fs(p.parentElement), two: box(big).width / fs(big.parentElement),
      accent: getComputedStyle(acc).fill === getComputedStyle(document.querySelector('[name="transformer"].accent')).color,
      tones: [...two].map(x => x.getAttribute('class')).join(), bg: getComputedStyle(two[1]).fill === bgRgb }; })()`);
  check('icons: one em square, size="2" two', Math.abs(look.one - 1) < 0.01 && Math.abs(look.two - 2) < 0.01, JSON.stringify(look));
  check('icons: the line work in the text colour (.accent), a light field in the slide background', look.accent && look.tones === 'ax-icon-ink,ax-icon-bg' && look.bg, JSON.stringify(look));
  await shot('icons-inline');
  await goId('boxes'); await settle();
  const stack = await js(`(() => { const b = document.querySelector('box[name="a"]'), i = b.querySelector('icon').getBoundingClientRect();
    const r = document.createRange(); r.selectNodeContents(b); const t = [...r.getClientRects()].filter(x => x.top >= i.bottom - 1);
    return { below: t.length > 0, centred: Math.abs((i.left + i.right) / 2 - (b.getBoundingClientRect().left + b.getBoundingClientRect().right) / 2) < 2 }; })()`);
  check('icons: in a diagram box the icon stands above its label, centred', stack.below && stack.centred, JSON.stringify(stack));
  await shot('icons-boxes');

  // write: the contours are drawn one after another, each part fills when its last one is drawn.
  await goId('boxes'); await settle();
  await key('ArrowRight'); await settle();
  await js(`(() => { const all = document.getAnimations(), w = document.querySelector('#written');
    const t = all.filter(a => w.contains(a.effect.target)).map(a => a.effect.getTiming()), start = Math.min(...t.map(x => x.delay));
    const at = start + (Math.max(...t.map(x => x.delay + x.duration)) - start) * 0.4;
    for (const a of all) { a.pause(); a.currentTime = at; } return true; })()`);
  const mid = await js(`(() => { const w = document.querySelector('#written');
    const s = [...w.querySelectorAll('.ax-write-stroke')].map(p => Number(getComputedStyle(p).strokeOpacity));
    const f = [...w.querySelectorAll('svg > path:not(.ax-write-stroke)')].map(p => Number(getComputedStyle(p).fillOpacity));
    return { strokes: s.length, drawing: s.filter(v => v > 0.5).length, fills: f, set: w.getAttribute('data-ax-write') }; })()`);
  check('icons write: midway outlines are drawn and the icon is not yet filled', mid.set === 'icon' && mid.strokes > 3 && mid.drawing > 0 && mid.fills.some(v => v < 0.5), JSON.stringify(mid));
  await shot('icons-write-mid');
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);
  const end = await js(`(() => { const w = document.querySelector('#written');
    return [...w.querySelectorAll('.ax-write-stroke')].every(p => getComputedStyle(p).strokeOpacity === '0')
      && [...w.querySelectorAll('svg > path:not(.ax-write-stroke)')].every(p => getComputedStyle(p).fillOpacity === '1'); })()`);
  check('icons write: at the end filled, outlines gone', end);
  await key('ArrowRight'); await sleep(50);
  const kept = await js(`(() => { const a = document.getAnimations(), on = sel => a.filter(x => document.querySelector(sel).contains(x.effect.target)).length;
    return [on('slide#write-kept [name="transformer"]'), on('slide#write-kept [name="alert"]') > 0].join(); })()`);
  check('icons write + morph: the same icon under the same name stands drawn, a new one is written', kept === '0,true', kept);
  await settle();
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);

  // A written line of icons and text: one go, left to right.
  await goId('missing'); await settle();
  await key('ArrowRight'); await settle();
  const line = await js(`(() => { const a = document.querySelector('#line-a'), b = document.querySelector('#line-b');
    return { a: a.getAttribute('data-ax-write'), runs: a.querySelectorAll('.ax-write-run > svg.ax-write').length + b.querySelectorAll('.ax-write-run > svg.ax-write').length,
      icons: b.querySelectorAll('icon[data-ax-write="icon"]').length, label: a.getAttribute('aria-label'),
      fonts: [a, b].map(e => e.querySelector('.ax-write-run').getAttribute('data-ax-write')).join(' '),
      gap: b.querySelector('icon').getBoundingClientRect().left - b.querySelector('.ax-write-run').getBoundingClientRect().right }; })()`);
  check('icons write line: text runs and icons set, label without the icon, a space beside the icon', line.a === 'line' && line.runs === 3 && line.icons === 2
    && line.label === 'Alarm at the limit' && line.gap > 5, JSON.stringify(line));
  check('write follows the deck font: Inter in a sans deck, Computer Modern under .serif (on the line)', /^sans-\d+ regular$/.test(line.fonts), line.fonts);
  await js(`(() => { const all = document.getAnimations(), w = document.querySelector('#line-a');
    const t = all.filter(a => w.contains(a.effect.target)).map(a => a.effect.getTiming()), start = Math.min(...t.map(x => x.delay));
    const at = start + (Math.max(...t.map(x => x.delay + x.duration)) - start) * 0.35;
    for (const a of all) { a.pause(); a.currentTime = at; } return true; })()`);
  const order = await js(`(() => { const a = document.querySelector('#line-a');
    const icon = Math.max(...[...a.querySelectorAll('icon svg > path:not(.ax-write-stroke)')].map(p => Number(getComputedStyle(p).fillOpacity)));
    const last = [...a.querySelectorAll('.ax-write-fill')].at(-1);
    return { icon, last: Number(getComputedStyle(last).fillOpacity) }; })()`);
  check('icons write line: the icon comes first, the end of the text last', order.icon > 0 && order.last === 0, JSON.stringify(order));
  await shot('icons-write-line');
  await js(`(() => { for (const a of document.getAnimations()) a.finish(); return true; })()`);

  const want = [/^alexplain: Slide 6: <icon name="alret">: no such icon \(did you mean alert\?\)/, /^alexplain: Slide 6: <icon>: name="\.\.\." is missing/, /^alexplain: Slide 6: <icon size="big">: a number/];
  check('icons: warnings for a typo, no name and a bad size, nothing else warns', want.every(re => warnings.filter(w => re.test(w)).length === 1) && warnings.length === want.length,
    '\n  ' + warnings.join('\n  '));
  warnings.length = 0;

  await openUrl(url + '?print');
  const pr = await js(`[document.getAnimations().length, [...document.querySelectorAll('#written .ax-write-stroke')].every(p => getComputedStyle(p).strokeOpacity === '0')].join()`);
  check('?print: a written icon stands drawn', pr === '0,true', pr);
  warnings.length = 0;

  await openUrl(`${base}/tests/fixtures/svg-ids/index.html`);
  const none = await js(`performance.getEntriesByType('resource').filter(r => /icon\.js|icons\.js/.test(r.name)).length`);
  check('icons: a deck without <icon> loads neither icon.js nor the set', none === 0, String(none));
});

section('blocks', async () => {
  // <div class="definition|theorem|proof"> (alexplain.css, "Blocks"), on tests/fixtures/blocks.
  const url = `${base}/tests/fixtures/blocks/index.html`;
  const probeColor = `(v => { const d = document.createElement('i'); d.style.color = v; document.querySelector('slide').append(d); const c = getComputedStyle(d).color; d.remove(); return c; })`;
  await openUrl(url); await settle(); await sleep(150);
  const look = await js(`(() => { const R = e => e.getBoundingClientRect(), cs = e => getComputedStyle(e), col = ${probeColor};
    const def = document.querySelector('#def'), thm = document.querySelector('#thm'), prf = document.querySelector('#prf');
    const tb = thm.querySelector('b'), tp = thm.querySelector('p');
    return { title: Number(cs(tb).fontWeight) >= 600 && R(tb).bottom <= R(tp).top + 2 && cs(tb).fontStyle === 'normal',
      body: [cs(def.querySelector('p')).fontStyle, cs(tp).fontStyle, cs(prf.querySelector('p')).fontStyle].join(),
      proofTitle: cs(prf.querySelector('b')).fontStyle + ' ' + cs(prf.querySelector('b')).fontWeight,
      rules: [cs(def).borderLeftColor === col('var(--ax-muted)'), cs(thm).borderLeftColor === col('var(--ax-accent)'), cs(prf).borderLeftColor === 'rgba(0, 0, 0, 0)'].join(),
      width: [def, thm, prf].map(e => Math.round(R(e).width)).join(), left: [def, thm, prf].map(e => Math.round(R(e).left)).join(),
      align: cs(tp).textAlign }; })()`);
  check('blocks: the leading <b> is a bold title line above the body', look.title, JSON.stringify(look));
  check('blocks: definition and proof upright, the theorem body in italic, the proof title in italic', look.body === 'normal,italic,normal'
    && look.proofTitle === 'italic 400', JSON.stringify(look));
  check('blocks: rule in muted (definition), accent (theorem), none (proof)', look.rules === 'true,true,true', JSON.stringify(look));
  check('blocks: 1500 px wide, left-aligned, stacked blocks line up', look.width === '1500,1500,1500' && look.left === '210,210,210' && look.align === 'left', JSON.stringify(look));
  // The end mark: a filled box at the right end of the last line (pixel in the text colour).
  const markAt = async sel => {
    const m = await js(`(() => { const e = document.querySelector('${sel}'), r = e.getBoundingClientRect(), em = parseFloat(getComputedStyle(e).fontSize);
      const last = e.lastElementChild, lr = last.getBoundingClientRect(), pad = parseFloat(getComputedStyle(e).paddingBottom);
      const y = last.localName === 'p' ? lr.bottom - 1.25 * em + 0.7 * em : last.localName === 'ul' ? lr.bottom - 1.25 * em + 0.7 * em : r.bottom - pad - 1.25 * em + 0.7 * em;
      return { x: Math.round(r.right - 0.2 * em), y: Math.round(y), fg: getComputedStyle(e).color }; })()`);
    const px = await pixelAt(m.x, m.y), fg = m.fg.match(/\d+/g).map(Number);
    return { ok: px.every((v, i) => Math.abs(v - fg[i]) < 40), px, fg, at: [m.x, m.y] };
  };
  const m1 = await markAt('#prf');
  check('blocks: a proof ends with the end mark at the right of its last line', m1.ok, JSON.stringify(m1));
  const none = await js(`['#def', '#thm'].map(s => [...document.querySelectorAll(s + ', ' + s + ' *')].filter(e => getComputedStyle(e, '::after').content !== 'none').length).join()`);
  check('blocks: no end mark on definition and theorem', none === '0,0', none);
  await shot('blocks-three');
  await toggleTheme(); await sleep(100);
  const dark = await js(`(() => { const col = ${probeColor}; return getComputedStyle(document.querySelector('#thm')).borderLeftColor === col('var(--ax-accent)') && document.documentElement.dataset.axTheme === 'light'; })()`);
  check('blocks: a light skin recolours the rule', dark === true);
  await shot('blocks-three-dark');
  await themeTo('light');

  await goId('ends'); await settle(); await sleep(150);
  const ends = { list: await markAt('#end-list'), runin: await markAt('#end-runin') };
  const texEnd = await js(`(() => { const e = document.querySelector('#end-tex'), a = getComputedStyle(e, '::after');
    return [a.float, a.content, getComputedStyle(document.querySelector('#end-list > ul > li:last-child'), '::after').float,
      getComputedStyle(document.querySelector('#end-list > ul > li:first-child'), '::after').content].join(); })()`);
  check('blocks: the end mark after a list, after run-in text and after a display formula', ends.list.ok && ends.runin.ok && texEnd === 'right,"",right,none',
    JSON.stringify([ends, texEnd]));
  await shot('blocks-ends');

  await goId('split'); await settle(); await sleep(150);
  const split = await js(`(() => { const R = e => e.getBoundingClientRect(), a = R(document.querySelector('#lemma')), b = R(document.querySelector('#example'));
    return [Math.round(a.width) === Math.round(b.width), a.width > 700 && a.width < 900, a.right < b.left, getComputedStyle(document.querySelector('#lemma p')).fontStyle].join(); })()`);
  check('blocks: in layout="split" each fills its column; class="lemma theorem" looks like a theorem', split === 'true,true,true,italic', split);
  await goId('placed'); await settle(); await sleep(150);
  const placed = await js(`(() => { const r = document.querySelector('#placed-thm').getBoundingClientRect(), s = document.querySelector('slide#placed').getBoundingClientRect();
    return [r.left - s.left, r.top - s.top, r.width].map(Math.round).join(); })()`);
  check('blocks: at= places a block like any element', placed === '200,400,900', placed);
  await shot('blocks-placed');

  // Morph: the theorem stays (one stand-in that glides up, opaque), the proof fades in.
  await goId('stay-a'); await settle(); await sleep(150);
  const top0 = await js(`document.querySelector('#stay-thm-a').getBoundingClientRect().top`);
  await midway(() => key('ArrowRight'), Math.round((await deckSpeed()) * 0.5));
  const mid = await js(`(() => { const o = [...document.querySelector('.ax-morph').children].filter(c => c.classList.contains('theorem')), col = ${probeColor};
    const b = document.querySelector('slide#stay-b'), t1 = document.querySelector('#stay-thm-b').getBoundingClientRect().top;
    return { n: o.length, op: o.map(c => Number(c.style.opacity || 1)), top: o.length ? o[0].getBoundingClientRect().top : null, t1,
      italic: o.length ? getComputedStyle(o[0].querySelector('p')).fontStyle : '', rule: o.length ? getComputedStyle(o[0]).borderLeftColor === col('var(--ax-accent)') : false,
      proof: Number(getComputedStyle(b).opacity) }; })()`);
  check('blocks morph: the theorem is one opaque stand-in between its two places, rule and italic kept', mid.n === 1 && mid.op[0] === 1
    && mid.top < top0 - 10 && mid.top > mid.t1 + 10 && mid.italic === 'italic' && mid.rule, JSON.stringify([top0, mid]));
  check('blocks morph: the proof stays hidden at halfway', mid.proof === 0, JSON.stringify(mid));
  await shot('blocks-morph-mid');
  await js(`(__axStep(${Math.round((await deckSpeed()) / 3)}), ${frames2})`);
  const proofOpacity = await js("Number(getComputedStyle(document.querySelector('slide#stay-b')).opacity)");
  check('blocks morph: the proof fades in during the last third', Math.abs(proofOpacity - 0.5) < 0.05, proofOpacity);
  await thaw(); await sleep(100);
  check('blocks morph: cleaned up afterwards', (await js(clean)) === '0 0 0', await js(clean));

  // Print: every block on its page, the end mark kept.
  await openUrl(url + '?print');
  const pr = await js(`(() => { const s = [...document.querySelectorAll('slide')]; return [s.length, document.querySelectorAll('.theorem').length,
    getComputedStyle(document.querySelector('#prf p'), '::after').float, getComputedStyle(document.querySelector('#stay-thm-b p')).fontStyle].join(); })()`);
  check('?print: blocks on their pages, italic and end mark kept', pr === '6,5,right,italic', pr);
  await js(`window.alexplain.printOnly(0)`); await sleep(100);
  await shot('blocks-print');

  // ?edit (read-only on the test server): the cells show the blocks.
  const drop = (list, from, re) => { for (let i = list.length - 1; i >= from; i--) if (re.test(list[i])) list.splice(i, 1); };
  const editErrFrom = errors.length;
  await openUrl(url + '?edit');
  await waitEdit(); await sleep(200);
  drop(errors, editErrFrom, /_alexplain\/edit|status of 404/);
  const ed = await js(`(() => { const col = ${probeColor}, t = document.querySelector('.ax-main > slide #thm');
    return [!!t, getComputedStyle(t).borderLeftColor === col('var(--ax-accent)'), getComputedStyle(document.querySelector('.ax-main > slide #prf p'), '::after').float].join(); })()`);
  check('?edit: the cells show the blocks', ed === 'true,true,right', ed);
  await shot('blocks-edit');

  // The tour: definition and theorem, then the theorem stays while the proof appears.
  await openUrl(`${base}/examples/tour/index.html#blocks`); await settle(); await sleep(200);
  const tour = await js(`[...document.querySelectorAll('slide#blocks > div, slide#blocks-proof > div')].map(d => d.className + (d.getAttribute('morph') ? ':' + d.getAttribute('morph') : '')).join()`);
  check('tour: the block slides', tour === 'definition,theorem:theorem,theorem:theorem,proof', tour);
  await shot('blocks-tour');
  await midway(() => key('ArrowRight'), Math.round((await deckSpeed()) * 0.5));
  const tmid = await js(`[...document.querySelector('.ax-morph').children].map(c => c.localName + '.' + c.className + ' ' + Number(c.style.opacity || 1).toFixed(1)).join()`);
  check('tour: the theorem glides as one stand-in while the proof appears', tmid.split(',').filter(s => s.startsWith('div.theorem 1.0')).length === 1, tmid);
  await shot('blocks-tour-morph-mid');
  const clearPath = `['blocks', 'blocks-proof'].every(id => document.getElementById(id).style.opacity === '0')`;
  check('tour: definition and proof clear the moving theorem', await js(clearPath));
  await thaw();
  await midway(() => key('ArrowLeft'), Math.round((await deckSpeed()) * 0.5));
  check('tour: the theorem also has a clear path going back', await js(clearPath));
  await thaw();
});

section('overflow', async () => {
  // Text that does not fit, reported on paper (engine/warn.js checkLayout),
  // and layout="split" with a diagram, a picture and a <small> below both:
  // tests/fixtures/overflow.
  await openUrl(`${base}/tests/fixtures/overflow/index.html?print`);
  const want = [/^alexplain: Slide 2: <box> "Fermentation": the text does not fit and is cut off \(the (left|right) edge/,
    /^alexplain: Slide 2: <box shape="none"> "Dough": the text reaches past its box/,
    /^alexplain: Slide 4: text "This sentence .*runs out of its at= box \(the bottom edge/,
    /^alexplain: Slide 5: text "Source: .*runs into the footer/];
  check('overflow: a cut box, a label past its box, text out of its at box and into the footer, one warning each, nothing else', want.every(re => warnings.filter(w => re.test(w)).length === 1)
    && warnings.length === want.length, '\n  ' + warnings.join('\n  '));
  warnings.length = 0;
  const lay = await js(`(() => { const R = e => e.getBoundingClientRect(), s = document.querySelector('slide#split-mixed'), k = R(s).width / s.offsetWidth;
    const d = R(s.querySelector('diagram')), i = R(s.querySelector('img')), m = R(s.querySelector('small')), sr = R(s);
    return { cols: d.right <= i.left, below: m.top >= Math.max(d.bottom, i.bottom) - 1, centre: Math.round(((m.left + m.right) / 2 - sr.left) / k),
      label: getComputedStyle(document.querySelector('slide#label-fine box[shape="none"]')).overflow }; })()`);
  check('overflow: split with a diagram left, a picture right and a <small> below both, centred', lay.cols && lay.below && Math.abs(lay.centre - 960) < 4, JSON.stringify(lay));
  check('overflow: a frameless box does not clip its text', lay.label === 'visible', JSON.stringify(lay));
  for (const id of ['split-mixed', 'box-cut']) {
    await js(`document.querySelector('slide#${id}').scrollIntoView()`); await sleep(100);
    await shot('overflow-' + id);
  }
});

section('tables', async () => {
  await drawnTour();
  // Tables: rows from <data>, live filter, sorting, keys inside the filter field.
  const rows = sel => js(`document.querySelectorAll('${sel} tbody tr').length`);
  check('table: all rows', (await rows('slide#all')) === 300, String(await rows('slide#all')));
  check('table: every row carries data-key', await js(`[...document.querySelectorAll('slide#all tbody tr')].every(tr => tr.dataset.key) && new Set([...document.querySelectorAll('slide#all tbody tr')].map(tr => tr.dataset.key)).size === 300`));
  check('table: rows= limits', (await rows('slide#top')) === 10 && (await js(`document.querySelector('slide#top .ax-table-count').textContent`)) === '10 of 300');
  check('table: sorted descending, highlight', await js(`(() => { const v = [...document.querySelectorAll('slide#top tbody tr td:nth-child(3)')].map(td => parseFloat(td.textContent.replace(',', '.')));
    return v.every((x, i) => !i || x <= v[i - 1]) && document.querySelector('slide#top th.ax-sorted-desc') !== null; })()`));
  check('table: numbers right-aligned, also by hand', await js(`getComputedStyle(document.querySelector('slide#all td.ax-num')).textAlign === 'right' && document.querySelectorAll('slide#by-hand td.ax-num').length === 8`));
  check('table: where and initial filter', await js(`(() => { const t = [...document.querySelectorAll('slide#alps tbody tr')].map(r => r.textContent);
    return t.length > 0 && t.length <= 8 && t.every(x => x.includes('Summer')); })()`));

  await js(`window.alexplain.go(${await js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === 'all')`)})`); await settle();
  const all = await js('window.alexplain.index');
  const field = await js(`(() => { const r = document.querySelector('slide#all .ax-filter').getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; })()`);
  await click(field[0], field[1]); await sleep(100);
  check('filter: click gives focus', await js(`document.activeElement.classList.contains('ax-filter')`));
  for (const ch of 'Alps') await key(ch);
  await key('ArrowRight'); await sleep(200);
  const nAlps = await rows('slide#all');
  check('filter: typing filters, arrow does not page', nAlps > 0 && nAlps < 300 && (await js('window.alexplain.index')) === all, String(nAlps));
  await shot('tables-filter-text');
  await js(`(() => { const f = document.querySelector('slide#all .ax-filter'); f.value = ''; f.dispatchEvent(new Event('input')); })()`);
  for (const ch of 'distance in km > 25') await key(ch, ch === ' ' ? 'Space' : undefined);
  await sleep(100);
  check('filter: condition with column title', await js(`(() => { const v = [...document.querySelectorAll('slide#all tbody tr td:nth-child(4)')].map(td => parseFloat(td.textContent.replace(',', '.')));
    return v.length > 0 && v.length < 300 && v.every(x => x > 25); })()`), String(await rows('slide#all')));
  await shot('tables-filter-condition');
  await key('Escape'); await sleep(100);
  check('filter: Esc returns the keys, filter stays', !(await js(`document.activeElement.classList.contains('ax-filter')`)) && (await rows('slide#all')) < 300);
  await click(field[0], field[1]); await sleep(100);
  await key('PageDown'); await settle();
  check('filter: PgDn pages anyway', (await js('window.alexplain.index')) === all + 1 && !(await js(`document.activeElement.classList.contains('ax-filter')`)));
  await key('ArrowLeft'); await settle();
  const th = await js(`(() => { const r = document.querySelector('slide#all th[data-col=elevation_m]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const widthOf = sel => js(`document.querySelector('${sel} table').getBoundingClientRect().width`);
  const wBefore = await widthOf('slide#all');
  await click(th[0], th[1]); await sleep(100);
  check('table: sorting does not change the width', Math.abs((await widthOf('slide#all')) - wBefore) < 0.5, `${wBefore} ${await widthOf('slide#all')}`);
  check('table: click on column title sorts', await js(`(() => { const v = [...document.querySelectorAll('slide#all tbody tr td:nth-child(5)')].map(td => Number(td.textContent.replace(/\\D/g, '')));
    return v.length > 1 && v.every((x, i) => !i || x >= v[i - 1]) && !!document.querySelector('slide#all th.ax-sorted-asc'); })()`));
  // Top list: the rows shown change with the sort order, the width must not.
  const top = await js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === 'top')`);
  await js(`window.alexplain.go(${top})`); await settle();
  const wTop = await widthOf('slide#top');
  await js(`document.querySelector('slide#top th[data-col=region]').click()`); await sleep(100);
  check('table with rows=: sorting does not change the width', Math.abs((await widthOf('slide#top')) - wTop) < 0.5, `${wTop} ${await widthOf('slide#top')}`);
  await js(`window.alexplain.go(${all})`); await settle();
  await js(`(() => { const f = document.querySelector('slide#all .ax-filter'); f.value = ''; f.dispatchEvent(new Event('input')); document.querySelector('slide#all .ax-table-scroll').scrollTop = 237; })()`);
  await sleep(100);
  const stick = await js(`(() => { const s = document.querySelector('slide#all .ax-table-scroll').getBoundingClientRect(), h = document.querySelector('slide#all th').getBoundingClientRect(); return h.top - s.top; })()`);
  check('table: header sticks to the top of the scroll area', Math.abs(stick) < 0.5, String(stick));
  await shot('tables-scrolled');
  await toggleTheme(); await sleep(200);
  await shot('tables-light');
  await themeTo('dark'); await sleep(100);
});

section('bars', async () => {
  await drawnTour();
  // Bar charts and pies: drawn on every slide, the morph stand-in starts
  // exactly on the old chart, redraw on theme change.
  const chartsDrawn = await js(`[...document.querySelectorAll('bars, pie')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg rect, svg path').length].join(':')).filter(s => !/^[^:]+::[1-9]/.test(s)).join(' ')`);
  check('bars and pies: all drawn, no errors', chartsDrawn === '', chartsDrawn);
  await goId('unroll-ring'); await settle();
  for (const dir of ['next', 'prev']) {
    await midway(() => js(`alexplain.${dir}()`), Math.round((await deckSpeed()) * 0.5));
    check('ring and stacked bars crossfade ' + dir, await js(`!document.querySelector('.ax-chart-morph')
      && ['unroll-ring', 'unroll-bars'].every(id => document.getElementById(id).style.opacity === '0.5')`));
    await thaw();
  }
  for (const [from, to] of [['highlight', 'earlier'], ['stacked', 'stacked-sorted'], ['donut', 'turn'], ['turn', 'half-circle'],
    ['stand-up-pie', 'stand-up-bars'], ['sunburst', 'sunburst-food'], ['by-region', 'by-type']]) {
    await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === '${from}'))`); await settle(); await sleep(100);
    const still = await js(boxesOf(`slide#${from} svg.ax-chart`));
    // go() draws frame 0 of the stand-in synchronously.
    const start = await js(`(() => { window.alexplain.next(); return ${boxesOf('.ax-chart-morph')}; })()`);
    check(`bars/pie morph ${from} -> ${to}: stand-in congruent at t=0`, start === still, `\n  ${still}\n  ${start}`);
    await sleep(550);
    await shot(`bars-morph-${to}-mid`);
    await settle();
    check(`bars/pie morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('bars, pie')].every(e => e.style.visibility === '')`));
  }
  // Back from bars to the pie: the strip rolls up again.
  await goId('stand-up-bars'); await settle();
  check('bars -> pie: stand-in', await js(`(() => { window.alexplain.prev(); return document.querySelectorAll('.ax-chart-morph').length === 1; })()`));
  await sleep(550);
  await shot('bars-morph-stand-up-back-mid');
  await settle();
  // Scatter → pie: the points fly into their slices; at t = 0 the pie is still invisible.
  await goId('dots'); await settle(); await sleep(100);
  check('dots -> wedges: stand-in with canvas, pie invisible at t=0', await js(`(() => { window.alexplain.next();
    const m = document.querySelector('.ax-scatter-morph');
    return !!m && !!m.querySelector('canvas') && m.querySelector('svg.ax-chart').querySelectorAll('path').length === 0; })()`));
  await sleep(700);
  await shot('bars-morph-wedges-mid');
  await settle();
  check('dots -> wedges: cleaned up', await js(`document.querySelectorAll('.ax-scatter-morph').length === 0
    && [...document.querySelectorAll('scatter, pie')].every(e => e.style.visibility === '')`));
  const firstFill = () => js(`document.querySelector('slide#stacked svg.ax-chart rect').getAttribute('fill')`);
  await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === 'stacked'))`); await settle();
  const fillDark = await firstFill();
  const series = async () => rgbOf((await cssVar('--ax-series')).split(',')[0]);
  check('bars: first series in the first colour of --ax-series', fillDark === (await series()), `${fillDark} ${await series()}`);
  await toggleTheme(); await sleep(100);
  check('bars: colours follow the theme', (await firstFill()) !== fillDark && (await firstFill()) === (await series()), `${fillDark} -> ${await firstFill()} (${await series()})`);
  await shot('bars-stacked-light');
  await themeTo('dark');
  // Sunburst with zoom: a click zooms in place, the disc zooms out, the next
  // slide morphs from what is on screen, leaving the slide resets.
  await goId('sunburst'); await settle(); await sleep(100);
  const sunPaths = () => js(`document.querySelectorAll('slide#sunburst svg.ax-chart path').length`);
  const sunText = t => js(`(() => { const e = [...document.querySelectorAll('slide#sunburst svg.ax-chart text')].find(e => e.textContent === '${t}');
    if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const sunMiddle = () => js(`(() => { const r = document.querySelector('slide#sunburst pie').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const zoomSpeed = await js(`Number(document.querySelector('deck').getAttribute('speed') || 1200)`);
  const paths0 = await sunPaths();
  await click(...await sunText('Food')); await sleep(zoomSpeed / 2);
  await shot('bars-zoom-mid');
  await sleep(zoomSpeed / 2 + 150);
  await shot('bars-zoom-food');
  const food = await sunText('Food'), sunMid = await sunMiddle();
  check('sunburst click: zooms into Food, name in the centre', paths0 === 17 && (await sunPaths()) === 4 && !!food
    && Math.abs(food[0] - sunMid[0]) < 5, `${paths0} -> ${await sunPaths()} ${food} ${sunMid}`);
  await click(...sunMid); await sleep(zoomSpeed + 150);
  check('sunburst click on the centre: back', (await sunPaths()) === 17);
  await click(...await sunText('Groceries')); await sleep(zoomSpeed + 150);
  check('sunburst click on a leaf: zooms into the parent', (await sunPaths()) === 4 && !!(await sunText('Food')));
  await click(...await sunText('Groceries')); await sleep(zoomSpeed + 150);
  check('sunburst click on a leaf of the focus: nothing', (await sunPaths()) === 4);
  await goId('by-region'); await settle();
  await goId('sunburst'); await settle(); await sleep(100);
  check('sunburst: leaving the slide resets the zoom', (await sunPaths()) === 17);
  await click(...await sunText('Housing')); await sleep(zoomSpeed + 150);
  const zoomed = await js(boxesOf('slide#sunburst svg.ax-chart'));
  const zoomStart = await js(`(() => { window.alexplain.next(); return ${boxesOf('.ax-chart-morph')}; })()`);
  check('sunburst: morph to the next slide starts from the click zoom', zoomStart === zoomed, `\n  ${zoomed}\n  ${zoomStart}`);
  await settle(); await sleep(100);
  await js('window.alexplain.prev()'); await settle(); await sleep(100);
  check('sunburst: after paging back, the state from the HTML again', (await sunPaths()) === 17);

  // <pie pull="off">: the highlight is coloured only, so the paths together
  // still form a circle. Gauge: two segments, the value in accent; gauge ->
  // gauge morphs.
  const accentOf = id => js(`(() => { const p = document.createElement('span'); p.style.color = getComputedStyle(document.querySelector('slide#${id}')).getPropertyValue('--ax-accent');
    document.body.append(p); const c = getComputedStyle(p).color.replace(/\\s/g, ''); p.remove(); return c; })()`);
  const pieInfo = id => js(`(() => { const ps = [...document.querySelectorAll('slide#${id} svg.ax-chart path')].filter(e => e.getAttribute('opacity') !== '0');
    const rs = ps.map(e => e.getBoundingClientRect());
    const l = Math.min(...rs.map(r => r.left)), r = Math.max(...rs.map(r => r.right)), t = Math.min(...rs.map(r => r.top)), b = Math.max(...rs.map(r => r.bottom));
    return { n: ps.length, fills: ps.map(e => e.getAttribute('fill')), w: r - l, h: b - t }; })()`);
  await goId('pull-off'); await settle(); await sleep(100);
  const pulled = await pieInfo('pull-off'), acc = await accentOf('pull-off');
  check('pie pull="off": one accent segment, not moved out', pulled.n === 5 && pulled.fills.filter(f => f === acc).length === 1
    && Math.abs(pulled.w - pulled.h) < 2, JSON.stringify(pulled) + ' ' + acc);
  await shot('pie-pull-off');
  await goId('gauge-2024'); await settle(); await sleep(100);
  const gauge = await pieInfo('gauge-2024');
  check('pie gauge: two segments, the value in accent, the rest not', gauge.n === 2 && gauge.fills[0] === acc && gauge.fills[1] !== acc
    && Math.abs(gauge.w - 2 * gauge.h) < 4, JSON.stringify(gauge));
  check('pie gauge: name outside, value and max in the middle', await js(`(() => { const t = [...document.querySelectorAll('slide#gauge-2024 svg.ax-chart text')].map(e => e.textContent);
    return t.includes('North') && t.includes('58') && t.includes('of 100') && !t.some(s => s.includes('%')); })()`));
  await shot('pie-gauge');
  const gStill = await js(boxesOf('slide#gauge-2024 svg.ax-chart'));
  const gStart = await js(`(() => { window.alexplain.next(); return ${boxesOf('.ax-chart-morph')}; })()`);
  check('pie gauge -> gauge: stand-in congruent at t=0', gStart === gStill, `\n  ${gStill}\n  ${gStart}`);
  await sleep(550);
  await shot('pie-gauge-morph-mid');
  await settle();
  check('pie gauge -> gauge: cleaned up, value 72', await js(`document.querySelectorAll('.ax-chart-morph').length === 0
    && [...document.querySelectorAll('slide#gauge-2025 svg.ax-chart text')].some(e => e.textContent === '72')`));
});

section('join', async () => {
  await drawnTour();
  const zoomSpeed = await deckSpeed();
  // <join>: drawn on every step with one font size, the stand-in starts
  // exactly on the old step, takes longer than speed, plays backwards, keys in accent-2.
  const joins = await js(`[...document.querySelectorAll('join')].map(j => [j.closest('slide').id, j.dataset.axError || '',
    j.querySelectorAll('svg text').length, j.querySelector('svg text')?.getAttribute('font-size')].join(':')).join(' ')`);
  const joinSizes = new Set(joins.split(' ').map(s => s.split(':')[3]));
  check('join: every step drawn, one font size', joins.split(' ').length === 6 && joins.split(' ').every(s => { const [, err, n] = s.split(':'); return !err && n > 20; })
    && joinSizes.size === 1 && Number([...joinSizes][0]) >= 16, joins);
  const keyFill = await js(`(() => { const t = [...document.querySelectorAll('slide#join-long join svg text')].find(e => e.textContent === 'B1');
    const p = document.createElement('span'); p.style.color = getComputedStyle(document.querySelector('slide#join-long')).getPropertyValue('--ax-accent-2'); document.body.append(p);
    const c = getComputedStyle(p).color.replace(/\\s/g, ''); p.remove(); return t.getAttribute('fill') + ' ' + c; })()`);
  check('join: keys in --ax-accent-2', keyFill.split(' ')[0] === keyFill.split(' ')[1], keyFill);
  for (const [from, to, dir] of [['join-sources', 'join-long', 'next'], ['join-long', 'join-wide', 'next'], ['join-wide', 'join-long', 'prev']]) {
    await goId(from); await settle(); await sleep(100);
    const still = await js(textsOf(`slide#${from} join svg.ax-chart`));
    const start = await js(`(() => { window.alexplain.${dir}(); return ${textsOf('.ax-join-morph')}; })()`);
    check(`join morph ${from} -> ${to}: stand-in congruent at t=0`, start === still, `\n  ${still.slice(0, 300)}\n  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed * 1.5);
    await shot(`join-morph-${from}-${to}-mid`);
    check(`join morph ${from} -> ${to}: takes longer than speed`, await js('window.alexplain.moving && document.querySelectorAll(".ax-join-morph").length === 1'));
    for (let i = 0; i < 80 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`join morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-join-morph').length === 0
      && [...document.querySelectorAll('join')].every(e => e.style.visibility === '')`));
  }
  // Within one step (highlight=) the morph takes speed, as any other.
  await goId('join-wide'); await settle();
  await js('window.alexplain.next()'); await sleep(zoomSpeed + 250);
  const fillOf = id => js(`[...document.querySelectorAll('slide#${id} join svg text')].find(e => e.textContent === '3 Maple Lane').getAttribute('fill')`);
  check('join: highlight within the same step in speed', !(await js('window.alexplain.moving')) && (await fillOf('join-house')) !== (await fillOf('join-wide')));
  // <join left>: B7 (house H4 unknown) is dropped by the inner join, kept with
  // left (5 more texts: H4, B7, Zombie, Chocolate, 6), H4 in --ax-muted.
  const joinTexts = id => js(`[...document.querySelectorAll('slide#${id} join svg text')].map(e => e.textContent).join('|')`);
  const [innerT, leftT] = [(await joinTexts('join-long')).split('|'), (await joinTexts('join-left')).split('|')];
  check('join left: the row without a partner stays', !innerT.includes('B7') && leftT.includes('B7') && leftT.length - innerT.length === 5,
    `${innerT.length} ${leftT.length}`);
  const mutedFill = await js(`(() => { const t = [...document.querySelectorAll('slide#join-left join svg text')].find(e => e.textContent === 'H4');
    const p = document.createElement('span'); p.style.color = getComputedStyle(document.querySelector('slide#join-left')).getPropertyValue('--ax-muted'); document.body.append(p);
    const c = getComputedStyle(p).color.replace(/\\s/g, ''); p.remove(); return t.getAttribute('fill') + ' ' + c; })()`);
  check('join left: the unknown key in --ax-muted', mutedFill.split(' ')[0] === mutedFill.split(' ')[1], mutedFill);
  {
    const errFrom = errors.length;
    await goId('join-left'); await settle(); await sleep(100);
    await js('window.alexplain.next()'); await sleep(zoomSpeed * 1.5);
    await shot('join-morph-left-wide-mid');
    for (let i = 0; i < 80 && await js('window.alexplain.moving'); i++) await sleep(50);
    const wideT = (await joinTexts('join-left-wide')).split('|');
    check('join left: morph to wide settles, B7 keeps its row, no errors', errors.length === errFrom && wideT.includes('H4') && wideT.includes('Zombie')
      && await js(`document.querySelectorAll('.ax-join-morph').length === 0 && [...document.querySelectorAll('join')].every(e => e.style.visibility === '')`),
      errors.slice(errFrom).join(' ') + ' ' + wideT.length);
  }
});

section('matrix', async () => {
  await drawnTour();
  const zoomSpeed = await deckSpeed();
  // <matrix> and <sankey>: drawn, the stand-in starts exactly on the old
  // chart, matrix to sankey takes longer and plays backwards, colours follow the theme.
  const flows = await js(`[...document.querySelectorAll('matrix:not([cmap]), sankey')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path').length].join(':')).join(' ')`);
  check('matrix and sankey: all drawn, 16 cells or 14 bands (two zeros)', flows.split(' ').length === 5 && flows.split(' ').every(s => /^matrix[^:]*::16$|^sankey[^:]*::14$/.test(s)), flows);
  for (const [from, to, dir, long] of [['matrix', 'matrix-share', 'next', false], ['matrix-share', 'sankey', 'next', true],
    ['sankey', 'sankey-correct', 'next', false], ['sankey-correct', 'sankey-vampire', 'next', false], ['sankey', 'matrix-share', 'prev', true]]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(boxesOf(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.${dir}(); return ${boxesOf('.ax-flow-morph')} + ' | ' + ${textsOf('.ax-flow-morph')}; })()`);
    check(`matrix/sankey morph ${from} -> ${to}: stand-in congruent at t=0`, start === still, `\n  ${still.slice(0, 300)}\n  ${start.slice(0, 300)}`);
    await sleep(long ? zoomSpeed * 1.5 : zoomSpeed / 2);
    await shot(`flow-morph-${from}-${to}-mid`);
    if (long) check(`matrix/sankey morph ${from} -> ${to}: takes longer than speed`, await js('window.alexplain.moving && document.querySelectorAll(".ax-flow-morph").length === 1'));
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`matrix/sankey morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-flow-morph').length === 0
      && [...document.querySelectorAll('matrix, sankey')].every(e => e.style.visibility === '')`));
  }
  await goId('matrix'); await settle();
  const cellFill = () => js(`document.querySelector('slide#matrix svg.ax-chart path').getAttribute('fill')`);
  const cellDark = await cellFill();
  await shot('flow-matrix-dark');
  await themeTo('light'); await sleep(100);
  check('matrix: colormap follows the theme (the top of --ax-cmap in light)', (await cellFill()) !== cellDark && (await cellFill()) === (await cmapTopOf()),
    `${cellDark} -> ${await cellFill()} (${await cmapTopOf()})`);
  await goId('sankey-correct'); await settle();
  await shot('flow-sankey-correct-light');
  await themeTo('dark'); await sleep(100);

  // cmap= forms on <matrix>: own stops and a JSON file draw without warnings,
  // the largest cell takes the last stop; cmap="accent" ends in the theme's
  // accent and follows T.
  {
    const warnFrom = warnings.length;
    const fills = id => js(`[...document.querySelectorAll('slide#${id} svg.ax-chart path')].map(p => p.getAttribute('fill'))`);
    const accentNow = () => js(`(() => { const s = document.createElement('span');
      s.style.color = getComputedStyle(document.querySelector('slide#matrix-accent matrix')).getPropertyValue('--ax-accent');
      document.body.append(s); const c = getComputedStyle(s).color.match(/[\\d.]+/g).slice(0, 3).join(','); s.remove(); return 'rgb(' + c + ')'; })()`);
    for (const id of ['matrix-stops', 'matrix-file', 'matrix-accent']) { await goId(id); await settle(); await sleep(100); }
    const own = await fills('matrix-stops'), file = await fills('matrix-file');
    check('matrix cmap="#1a1a1a #d00000": 16 cells, largest in the last stop', own.length === 16 && own.includes('rgb(208,0,0)'), own.join(' '));
    check('matrix cmap="assets/cmap.json": 16 cells, largest in the last stop', file.length === 16 && file.includes('rgb(253,230,138)'), file.join(' '));
    await shot('flow-matrix-accent-dark');
    const acc1 = await accentNow(), cells1 = await fills('matrix-accent');
    check('matrix cmap="accent": largest cell in --ax-accent', cells1.includes(acc1), `${acc1} | ${cells1.join(' ')}`);
    await toggleTheme(); await sleep(100);
    const acc2 = await accentNow(), cells2 = await fills('matrix-accent');
    check('matrix cmap="accent": follows T', acc2 !== acc1 && cells2.includes(acc2) && !cells2.includes(acc1), `${acc1} -> ${acc2} | ${cells2.join(' ')}`);
    await shot('flow-matrix-accent-next-theme');
    const mine = warnings.slice(warnFrom).filter(w => /matrix|colormap/.test(w));
    check('matrix cmap forms: no warnings, no errors', !mine.length && await js(`[...document.querySelectorAll('matrix[cmap]')].every(m => !m.dataset.axError)`), mine.join('\n  '));
    await themeTo('dark'); await sleep(100);
  }
});

section('venn', async () => {
  await drawnTour();
  const zoomSpeed = await deckSpeed();
  // <venn> and <upset>: drawn (7 regions, 6 combinations), the stand-in
  // starts exactly on the old chart, venn to upset takes longer and plays
  // backwards, within one kind in speed.
  const setCharts = await js(`[...document.querySelectorAll('venn, upset')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.localName === 'venn' ? c.querySelectorAll('svg path').length : c.querySelectorAll('svg line').length].join(':')).join(' ')`);
  check('venn and upset: all drawn, 7 regions + 3 circles or lines of the dot matrix',
    setCharts.split(' ').length === 7 && setCharts.split(' ').every(s => /^venn[^:]*::10$|^upset[^:]*::[1-9]\d*$/.test(s)), setCharts);
  for (const [from, to, dir, long] of [['venn', 'upset', 'next', true], ['upset', 'upset-degree', 'next', false],
    ['upset-trick', 'upset-older', 'next', false], ['upset-older', 'venn-older', 'next', true], ['venn-older', 'venn-all', 'next', false],
    ['upset', 'venn', 'prev', true]]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(boxesOf(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.${dir}(); return ${boxesOf('.ax-flow-morph')} + ' | ' + ${textsOf('.ax-flow-morph')}; })()`);
    check(`venn/upset morph ${from} -> ${to}: stand-in congruent at t=0`, start === still, `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(long ? zoomSpeed * 1.5 : zoomSpeed / 2);
    await shot(`sets-morph-${from}-${to}-mid`);
    check(`venn/upset morph ${from} -> ${to}: ${long ? 'takes longer than speed' : 'in speed'}`,
      long ? await js('window.alexplain.moving && document.querySelectorAll(".ax-flow-morph").length === 1') : true);
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`venn/upset morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-flow-morph').length === 0
      && [...document.querySelectorAll('venn, upset')].every(e => e.style.visibility === '')`));
  }
  await goId('upset-trick'); await settle();
  const barFills = await js(`[...new Set([...document.querySelectorAll('slide#upset-trick upset svg rect')].map(r => r.getAttribute('fill')))].length`);
  check('upset: highlight colours bars and dots in several colours', barFills >= 4, String(barFills));
  await themeTo('light'); await sleep(100);
  await shot('sets-upset-trick-light');
  await goId('venn'); await settle();
  await shot('sets-venn-light');
  await themeTo('dark'); await sleep(100);
});

section('radar', async () => {
  await drawnTour();
  const zoomSpeed = await deckSpeed();
  // <radar> and <histogram>: drawn, the stand-in starts exactly on the old
  // chart, within the kind in speed.
  const rhCharts = await js(`[...document.querySelectorAll('radar, histogram')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path, svg rect').length].join(':')).join(' ')`);
  check('radar and histogram: all drawn', rhCharts.split(' ').length === 6 && rhCharts.split(' ').every(s => /^[^:]+::[1-9]\d*$/.test(s)), rhCharts);
  for (const [from, to] of [['radar', 'radar-2025'], ['radar-2025', 'radar-pumpkin'], ['histogram', 'histogram-older'], ['histogram-older', 'histogram-fine']]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.next(); return ${solid('.ax-chart-morph')} + ' | ' + ${textsOf('.ax-chart-morph')}; })()`);
    check(`radar/histogram morph ${from} -> ${to}: stand-in congruent at t=0`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed / 2);
    await shot(`rh-morph-${from}-${to}-mid`);
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`radar/histogram morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('radar, histogram')].every(e => e.style.visibility === '')`));
  }
  await themeTo('light'); await sleep(100);
  await goId('radar-pumpkin'); await settle();
  await shot('rh-radar-pumpkin-light');
  await goId('histogram-older'); await settle();
  await shot('rh-histogram-older-light');
  await themeTo('dark'); await sleep(100);
});

section('dendrogram', async () => {
  await drawnTour();
  const zoomSpeed = await deckSpeed();
  // <dendrogram>: the Newick text is gone from the DOM, the tree is drawn, a
  // cut colours clusters, the morph follows the leaves (also across orient).
  const dnCharts = await js(`[...document.querySelectorAll('dendrogram')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path').length, c.querySelectorAll('svg text').length, [...c.childNodes].some(n => n.nodeType === 3) ? 'T' : ''].join(':')).join(' ')`);
  check('dendrogram: all drawn, Newick text out of the DOM', dnCharts.split(' ').length === 3 && dnCharts.split(' ').every(s => /^[^:]+::(1[0-9]|[2-9][0-9]):(1[0-9]|[2-9][0-9]):$/.test(s)), dnCharts);
  const dnFills = await js(`[...new Set([...document.querySelectorAll('slide#dendrogram-cut dendrogram svg path')].map(p => p.getAttribute('stroke')))].length`);
  check('dendrogram: cut colours three clusters and the rest', dnFills === 4, String(dnFills));
  check('dendrogram: cut line dashed', await js(`document.querySelectorAll('slide#dendrogram-cut dendrogram svg line[stroke-dasharray]').length === 1
    && document.querySelectorAll('slide#dendrogram dendrogram svg line[stroke-dasharray]').length === 0`));
  const dnAccent = await js(`(() => { const s = document.querySelector('slide#dendrogram-horizontal'); const t = [...s.querySelectorAll('dendrogram svg text')].find(e => e.textContent === 'Lollipop');
    const p = document.createElement('span'); p.style.color = getComputedStyle(s).getPropertyValue('--ax-accent'); document.body.append(p);
    const c = getComputedStyle(p).color.replace(/\\s/g, ''); p.remove(); return [t.getAttribute('fill'), c, t.getBoundingClientRect().left > s.querySelector('dendrogram svg line').getBoundingClientRect().right].join(' '); })()`);
  check('dendrogram: highlight in --ax-accent, horizontal puts the names on the right', dnAccent.split(' ')[0] === dnAccent.split(' ')[1] && dnAccent.endsWith('true'), dnAccent);
  for (const [from, to] of [['dendrogram', 'dendrogram-cut'], ['dendrogram-cut', 'dendrogram-horizontal']]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.next(); return ${solid('.ax-chart-morph')} + ' | ' + ${textsOf('.ax-chart-morph')}; })()`);
    check(`dendrogram morph ${from} -> ${to}: stand-in congruent at t=0`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed / 2);
    await shot(`dn-morph-${from}-${to}-mid`);
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`dendrogram morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('dendrogram')].every(e => e.style.visibility === '')`));
  }
  await themeTo('light'); await sleep(100);
  await goId('dendrogram-cut'); await settle();
  await shot('dn-cut-light');
  await themeTo('dark'); await sleep(100);
});

section('lines', async () => {
  await drawnTour();
  const zoomSpeed = await deckSpeed();
  // <lines>: all drawn; reveal grows the curves when the slide comes up, not
  // after a morph; scatter points fall onto the curves (also onto a density);
  // two <lines> morph curve by curve.
  const lnCharts = await js(`[...document.querySelectorAll('lines')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path').length, c.querySelectorAll('svg text').length].join(':')).join(' ')`);
  check('lines: all drawn', lnCharts.split(' ').length === 9 && lnCharts.split(' ').every(s => /^[^:]+::[1-9]\d*:[1-9]\d*$/.test(s)), lnCharts);
  check('lines: bands nested, four areas under two curves', await js(`(() => { const ps = [...document.querySelectorAll('slide#bands lines svg path')];
    const fills = ps.filter(p => p.getAttribute('fill') !== 'none'), curves = ps.filter(p => p.getAttribute('fill') === 'none' && p.getBoundingClientRect().width > 200);
    return fills.length === 4 && curves.length === 2 && ps.indexOf(fills.at(-1)) < ps.indexOf(curves[0]); })()`));

  // Width of the widest curve over the length of the base line: 1 when fully drawn.
  const span = id => js(`(() => { const s = document.querySelector('slide#${id} lines svg');
    const w = Math.max(0, ...[...s.querySelectorAll('path[fill="none"]')].map(p => p.getBoundingClientRect().width));
    const base = [...s.querySelectorAll('line')].find(l => l.getAttribute('stroke-width') === '2').getBoundingClientRect().width;
    return Math.round(w / base * 100) / 100; })()`);
  await goId('mean'); await settle(); await sleep(100);
  await js('window.alexplain.next()');
  await sleep(zoomSpeed * 0.9);
  const grow = await span('bands');
  await shot('ln-reveal-mid');
  await js('window.alexplain.prev()'); await sleep(50);
  const left = await span('bands');
  await settle();
  await js('window.alexplain.next()');
  await sleep(zoomSpeed * 2.2);
  const grown = await span('bands');
  check('lines reveal: grow on arrival and are then complete', grow > 0.05 && grow < 0.9 && grown === 1, `${grow} -> ${grown}`);
  check('lines reveal: leaving mid-growth draws them complete', left === 1, String(left));
  await settle();
  for (const [from, to] of [['learning-curve', 'mean'], ['first-round', 'density']]) {
    await goId(from); await settle(); await sleep(100);
    check(`dots -> lines ${from} -> ${to}: stand-in with canvas, curves invisible at t=0`, await js(`(() => { window.alexplain.next();
      const m = document.querySelector('.ax-scatter-morph');
      return !!m && !!m.querySelector('canvas') && m.querySelector('svg.ax-chart').querySelectorAll('path, line, text').length === 0; })()`));
    await sleep(zoomSpeed * 0.6);
    await shot(`ln-fall-${to}-mid`);
    await sleep(zoomSpeed * 0.2);
    await shot(`ln-fall-${to}-late`);
    await settle(); await sleep(50);
    check(`dots -> lines ${from} -> ${to}: cleaned up, curves complete (no reveal after the morph)`, await js(`document.querySelectorAll('.ax-scatter-morph').length === 0
      && [...document.querySelectorAll('scatter, lines')].every(e => e.style.visibility === '')`) && (await span(to)) === 1, String(await span(to)));
  }
  for (const [from, to] of [['bands', 'bands-kit'], ['density', 'density-late']]) {
    await goId(from); await settle(); await sleep(zoomSpeed * 2.2);
    const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.next(); return ${solid('.ax-chart-morph')} + ' | ' + ${textsOf('.ax-chart-morph')}; })()`);
    check(`lines morph ${from} -> ${to}: stand-in congruent at t=0`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed / 2);
    await shot(`ln-morph-${to}-mid`);
    await settle(); await sleep(50);
    check(`lines morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('lines')].every(e => e.style.visibility === '')`));
  }
  await themeTo('light'); await sleep(100);
  await goId('bands-kit'); await settle();
  await shot('ln-bands-light');
  await themeTo('dark'); await sleep(100);
});

section('stack', async () => {
  await drawnTour();
  const zoomSpeed = await deckSpeed();
  // <lines stack>: five areas; percent with % labels; the stream without a y
  // axis but with a scale bar and names inside; the three morphs start on the
  // chart and settle.
  {
    const stackWarnFrom = warnings.length, stackErrFrom = errors.length;
    await goId('stack'); await settle(); await sleep(100);
    check('lines stack: five filled areas', await js(`[...document.querySelectorAll('slide#stack lines svg path')].filter(p => p.getAttribute('fill') !== 'none').length`) === 5);
    await shot('ln-stack');
    await goId('stack-percent'); await settle(); await sleep(100);
    const pct = await js(`[...document.querySelectorAll('slide#stack-percent lines svg text[text-anchor="end"]')].map(t => t.textContent).join('|')`);
    check('lines stack="percent": y labels end with %', pct.split('|').length === 5 && pct.split('|').every(t => t.endsWith('%')), pct);
    await shot('ln-stack-percent');
    await goId('stream'); await settle(); await sleep(100);
    const stream = await js(`(() => { const s = document.querySelector('slide#stream lines svg');
      const texts = [...s.querySelectorAll('text')];
      return [texts.filter(t => t.getAttribute('text-anchor') === 'end').length, texts.filter(t => /GWh$/.test(t.textContent) && t.getAttribute('transform')).length,
        texts.filter(t => ['Solar', 'Wind', 'Hydro', 'Biomass', 'Gas'].includes(t.textContent)).length,
        s.querySelectorAll('line').length].join(':'); })()`);
    const [yLabels, bar, names, lines] = stream.split(':').map(Number);
    check('lines stack="wiggle": no y axis, a scale bar, names inside', yLabels === 0 && bar === 1 && names >= 4 && lines === 3, stream);
    await shot('ln-stream');
    for (const [from, to] of [['sources', 'stack'], ['stack', 'stack-percent'], ['stack-percent', 'stream']]) {
      await goId(from); await settle(); await sleep(100);
      const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
      const start = await js(`(() => { window.alexplain.next(); return ${solid('.ax-chart-morph')} + ' | ' + ${textsOf('.ax-chart-morph')}; })()`);
      check(`lines stack morph ${from} -> ${to}: stand-in congruent at t=0`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
      await sleep(zoomSpeed / 2);
      await shot(`ln-stack-morph-${to}-mid`);
      await settle(); await sleep(50);
      check(`lines stack morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
        && [...document.querySelectorAll('lines')].every(e => e.style.visibility === '')`));
    }
    check('lines stack: no warnings, no console errors', errors.length === stackErrFrom && !warnings.slice(stackWarnFrom).some(w => /<lines>/.test(w)),
      [...errors.slice(stackErrFrom), ...warnings.slice(stackWarnFrom)].join(' / '));
  }
});

section('print', async () => {
  // Ctrl+P on the live deck: beforeprint lays out every slide, afterprint restores the talk.
  await openUrl(`${base}/examples/tour/index.html#color`);
  const pdf = (await printPdf()).toString('latin1');
  const pages = (pdf.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  const boxes = [...new Set(pdf.match(/\/MediaBox\s*\[[^\]]*\]/g))];
  check('print from the talk: one page per slide, 16:9', pages === (await js('window.alexplain.total')) && boxes.length === 1 && boxes[0].includes('1440 810'), `${pages} ${boxes}`);
  check('talk view again after printing', await js(`!document.documentElement.classList.contains('ax-print') && !document.querySelector('.ax-print-hud')
    && document.querySelectorAll('slide.ax-far').length > 0 && getComputedStyle(document.querySelector('slide#color scatter canvas')).display !== 'none'
    && document.querySelectorAll('slide#color scatter circle:not(.ax-scatter-ring)').length === 0`));
  // The paper checks below are about the default skin (slate: point shadows
  // in dark, relief pictures on textured pages); riso's paper follows them.
  await openUrl(`${base}/examples/tour/index.html?print&speed=100&skin=slate`);
  check('?print: ?speed is ignored', (await deckSpeed()) === 1200);
  check('?print: slides stacked, 1080 high each', await js(`[...document.querySelectorAll('slide')].every((s, i) => Math.abs(s.getBoundingClientRect().top - i * 1080) < 0.5)`));
  check('?print: shadow in theme dark, shadow="off" switches it off', await js(`document.querySelectorAll('slide#color scatter filter').length === 1
    && document.querySelectorAll('slide#distance scatter filter').length === 0`));
  check('?print: violins and cloud as SVG', await js(`document.querySelectorAll('slide#violins path.ax-scatter-violin').length === 1
    && document.querySelectorAll('slide#cloud-density image').length === 1 && document.querySelectorAll('slide#cloud-density path.ax-scatter-density').length === 1`));
  check('?print: points as SVG circles', await js(`document.querySelectorAll('slide#cloud-a scatter circle').length >= 5000
    && [...document.querySelectorAll('scatter canvas')].every(c => getComputedStyle(c).display === 'none')`));
  // Bare slides print without footer; the others count all slides.
  check('?print: footer per slide', await js(`[...document.querySelectorAll('.ax-print-hud .ax-footer')].map(f => f.lastElementChild.textContent).join()
    === [...document.querySelectorAll('slide')].map((s, i, all) => s.hasAttribute('bare') || s.hasAttribute('type') ? '' : (i + 1) + ' / ' + all.length).filter(Boolean).join()`),
    await js(`[...document.querySelectorAll('.ax-print-hud .ax-footer')].map(f => f.lastElementChild.textContent).join()`));
  check('?print: bars and pies on every page as SVG', await js(`[...document.querySelectorAll('bars, pie')].every(c => c.querySelectorAll('svg rect, svg path').length > 0)`));
  check('?print: matrix and sankey as SVG', await js(`[...document.querySelectorAll('matrix, sankey')].every(c => c.querySelectorAll('svg path').length >= 14 && c.querySelectorAll('svg text').length > 8)`));
  check('?print: venn and upset as SVG', await js(`[...document.querySelectorAll('venn, upset')].every(c => c.querySelectorAll('svg path, svg rect').length >= 10 && c.querySelectorAll('svg text').length >= 9)`));
  check('?print: radar and histogram as SVG', await js(`[...document.querySelectorAll('radar, histogram')].every(c => c.querySelectorAll('svg path, svg rect').length >= 5 && c.querySelectorAll('svg text').length >= 5)`));
  check('?print: lines as SVG, drawn complete', await js(`[...document.querySelectorAll('lines')].every(c => c.querySelectorAll('svg path').length >= 3 && c.querySelectorAll('svg text').length >= 8
    && (c.getAttribute('stack') === 'wiggle' || Math.max(...[...c.querySelectorAll('svg path[fill="none"]')].map(p => p.getBoundingClientRect().width)) > 0.95 * [...c.querySelectorAll('svg line')].find(l => l.getAttribute('stroke-width') === '2').getBoundingClientRect().width))`));
  check('?print: dendrogram as SVG', await js(`[...document.querySelectorAll('dendrogram')].every(c => c.querySelectorAll('svg path').length >= 10 && c.querySelectorAll('svg text').length >= 10)`));
  check('?print: every step of <join> as SVG text', await js(`[...document.querySelectorAll('join')].every(j => j.querySelectorAll('svg text').length > 20)`));
  await js(`window.alexplain.printOnly(${await idx('join-wide')})`); await sleep(100);
  await shot('print-charts-join-wide');
  await js(`window.alexplain.printOnly(${await idx('color')})`); await sleep(100);
  // The other slides stay rendered (their svg <defs> may be needed), invisible and out of flow.
  check('printOnly shows one slide, at the top', await js(`(() => { const shown = [...document.querySelectorAll('slide')].filter(s => getComputedStyle(s).opacity !== '0' && s.getBoundingClientRect().height > 0);
    return shown.length === 1 && shown[0].id === 'color' && Math.abs(shown[0].getBoundingClientRect().top) < 1; })()`));
  await shot('print-charts-color');
  await js(`window.alexplain.printOnly(${await idx('grouped')})`); await sleep(100);
  await shot('print-charts-grouped');
  await openUrl(`${base}/examples/halloween/index.html?print`);
  check('?print: bands in every slide', await js(`document.querySelectorAll('slide > .ax-print-back').length === document.querySelectorAll('slide').length`));
  await js(`window.alexplain.printOnly(${await idx('bands')})`); await sleep(100);
  await shot('print-night-bands');

  await openUrl(`${base}/examples/tour/index.html?print&skin=slate`);
  check('?print slate: pictures graded', await js(`[...document.querySelectorAll('slide img[grade]')].every(i => i.src.startsWith('blob:'))`));
  check('?print: glass without blur, tinted 30 % denser (slate 14 % -> 44 %)', await js(`(() => { const cs = getComputedStyle(document.querySelector('slide#glass .glass')); return cs.backdropFilter === 'none' && / 0\\.44\\)$/.test(cs.backgroundColor); })()`));
  check('?print: smoke and milk without blur', await js(`[...document.querySelectorAll('slide .smoke, slide .milk')].every(e => getComputedStyle(e).backdropFilter === 'none')`));
  const printTint = await js(`[getComputedStyle(document.querySelector('slide#smoke .smoke')).backgroundColor, getComputedStyle(document.querySelector('slide#milk .milk')).backgroundColor].join(' | ')`);
  check('?print: smoke and milk denser (60 % plus half of 70 %: 95 %)', /[ ,]0\.95\) \|.*[ ,]0\.95\)$/.test(printTint), printTint);
  // Texture slides get a printed texture, a picture texture keeps its <img>.
  const printed = () => js(`[...document.querySelectorAll('slide')].map(s => s.querySelector(':scope > .ax-print-texture') ? 1 : 0).join('')`);
  const textured = await js(`[...document.querySelectorAll('slide')].map(s => ['accent', 'neutral'].includes(s.dataset.axTexture) ? 1 : 0).join('')`);
  check('?print: texture only on the texture slides', (await printed()) === textured && textured.includes('1')
    && await js(`document.querySelector('.ax-print-texture').style.backgroundImage.startsWith('url("data:image/png')`), `${await printed()} ${textured}`);
  await js(`window.alexplain.printOnly(${await idx('chapter')})`); await sleep(100);
  await shot('print-tour-chapter-slate');
  // The tour in its own skin, riso (kind css): a CSS texture page on every
  // textured page instead of a relief picture, in the colour of its slide.
  await openUrl(`${base}/examples/tour/index.html?print&skin=riso-light`);
  const risoPrint = await js(`[...document.querySelectorAll('slide')].map(s => { const t = s.querySelector(':scope > .ax-print-texture');
    return !t ? 0 : t.classList.contains('ax-texture-css') && !t.style.backgroundImage && t.dataset.axTexture === s.dataset.axTexture ? 1 : 'x'; }).join('')`);
  check('?print, riso: a CSS texture page (kind css) on each textured slide, of its colour', (await js('window.alexplain.skin')) === 'riso-light' && risoPrint === textured, `${risoPrint} ${textured}`);
  await js(`window.alexplain.printOnly(${await idx('chapter')})`); await sleep(100);
  await shot('print-tour-chapter-light-riso');
  await openUrl(`${base}/examples/tour/index.html?print&skin=fjord`);
  check('?print dark, ?skin=fjord: pictures graded', await js(`[...document.querySelectorAll('slide img[grade]')].every(i => i.src.startsWith('blob:'))`));
  await js(`window.alexplain.printOnly(${await idx('comparison')})`); await sleep(100);
  await shot('print-tour-comparison-dark-fjord');

  // A demo-only slide on paper (tests/fixtures/skins/hooks.html): the print
  // scaffold adds children, the slide stays marked and keeps no padding; the
  // markers a skin uses there sit on the slide.
  await openUrl(`${base}/tests/fixtures/skins/hooks.html?print`);
  const demoPage = await js(`(() => { const s = document.querySelector('slide#demo'), cs = getComputedStyle(s);
    return { only: s.hasAttribute('data-ax-demo-only'), hud: !!s.querySelector(':scope > .ax-print-hud'), pad: cs.paddingTop + ' ' + cs.paddingLeft,
      others: [...document.querySelectorAll('slide[data-ax-demo-only]')].map(e => e.id).join() }; })()`);
  check('?print: a demo-only slide is marked (data-ax-demo-only) beside its print HUD and has no padding', demoPage.only && demoPage.hud
    && demoPage.pad === '0px 0px' && demoPage.others === 'demo', JSON.stringify(demoPage));
});

section('player', async () => {
  // <player> and sound-volume/sound-leave (tests/fixtures/player), real
  // playback: clicks and key presses count as the user's gesture.
  {
    await openUrl(`${base}/tests/fixtures/player/index.html`);
    const st = () => js('JSON.stringify(window.alexplain.sounds)').then(JSON.parse);
    const pl = i => st().then(s => s.filter(t => t.slide === i)[0]);
    const center = sel => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const until = async (fn, ms = 2500) => { for (let t = 0; t < ms && !(await fn()); t += 100) await sleep(100); return fn(); };
    check('player: built, time and volume', await until(() => js(`(() => { const p = document.querySelector('slide#duck player');
      return p.querySelector('.ax-player-label').textContent === 'Quieter on leaving' && p.querySelector('.ax-volume').value === '80'
        && p.querySelector('.ax-player-time').textContent === '0:00 / 0:20'; })()`)));
    await click(...await center('slide#duck .ax-play'));
    // audio.paused turns false at once on play(), the player's class follows
    // the 'play' event a task later: wait for both, then read the focus.
    const playing = `document.querySelector('slide#duck player').classList.contains('ax-playing')`;
    check('player: click plays, button without focus', await until(async () => !(await pl(0)).paused && await js(playing))
      && await js(`!document.activeElement.closest('player')`), JSON.stringify([await pl(0), await js(playing), await js('document.activeElement.tagName')]));
    check('player: volume="0.8"', (await pl(0)).volume === 0.8, JSON.stringify(await pl(0)));
    await shot('player-playing');
    await key('ArrowRight'); await settle();
    check('player: leave="duck" turns down', await until(async () => (await pl(0)).volume === 0.2) && !(await pl(0)).paused, JSON.stringify(await pl(0)));
    await key('ArrowLeft'); await settle();
    check('player: back on the slide loud again', await until(async () => (await pl(0)).volume === 0.8), JSON.stringify(await pl(0)));
    await click(...await center('slide#duck .ax-play'));
    check('player: second click pauses', await until(async () => (await pl(0)).paused));
    await key('ArrowRight'); await settle();
    await key('p');
    check('player: P plays the player of the slide', await until(async () => !(await pl(1)).paused), JSON.stringify(await pl(1)));
    await key('ArrowRight'); await settle();
    check('player: leave="stop" (default) fades out and stops', await until(async () => (await pl(1)).paused), JSON.stringify(await pl(1)));
    await key('p');
    await until(async () => !(await pl(2)).paused);
    await key('ArrowRight'); await settle();
    await sleep(1000);
    const keep = await pl(2), tone = await pl(3);
    check('player: leave="keep" keeps playing loud', !keep.paused && keep.volume === 0.6, JSON.stringify(keep));
    check('sound: sound-volume="50%"', !tone.paused && tone.volume === 0.5, JSON.stringify(tone));
    await key('m');
    check('M: all muted, mark in the HUD', (await st()).every(t => t.muted) && await js(`document.documentElement.classList.contains('ax-muted')
      && getComputedStyle(document.querySelector('.ax-stage > .ax-hud'), '::after').content !== 'none'`));
    await key('m');
    check('M: on again', (await st()).every(t => !t.muted));
    await key('ArrowRight'); await settle();
    check('sound: sound-leave="stop" stops', await until(async () => (await pl(3)).paused), JSON.stringify(await pl(3)));
    await key('Home'); await settle();
    // Slider and bar: set the volume, jump to the middle.
    await js(`(() => { const v = document.querySelector('slide#duck .ax-volume'); v.value = '30'; v.dispatchEvent(new Event('input')); v.dispatchEvent(new Event('change')); })()`);
    check('player: slider sets the volume, returns the keyboard', (await pl(0)).volume === 0.3 && await js(`document.activeElement === document.body`), JSON.stringify(await pl(0)));
    await click(...await center('slide#duck .ax-player-bar'));
    const t = await js(`document.querySelector('slide#duck audio').currentTime`);
    check('player: click on the bar jumps', Math.abs(t - 10) < 1, String(t));
    await shot('player-slider');
    await openUrl(`${base}/tests/fixtures/player/index.html?print`);
    check('player: invisible in print, no sound', await js(`getComputedStyle(document.querySelector('player')).visibility === 'hidden'`) && (await st()).length === 0);
  }
});

section('fx', async () => {
  // <deck fx>: effect modules and their hooks, with a test module
  // (tests/fixtures/fx/probe.js); <slide sound> with play() mocked.
  await mockPlay();
  const warnFrom = warnings.length, errFrom = errors.length;
  await openUrl(`${base}/tests/fixtures/fx/index.html`);
  const fx = () => js('JSON.stringify({ e: window.__fx.events, r: window.__fx.renders, p: window.__played || [] })').then(JSON.parse);
  check('fx: module loaded, setup(api) with version, waitFor holds ready', await js(`window.__fx.version === window.alexplain.version && window.__fx.waited`));
  check('fx: HUD element of the module', await js(`!!document.querySelector('.ax-stage > .ax-hud > .probe-hud')`));
  let f = await fx();
  check('fx: slide event at start', f.e.includes('slide 0 null 0 true a') && f.e.includes('theme dark'), JSON.stringify(f.e));
  const ownWarn = () => warnings.slice(warnFrom);
  check('fx: extendTags registers tags and attributes, values checked',
    !ownWarn().some(w => /unknown (tag <(spark|star)>|attribute wobble)/.test(w)) && ownWarn().some(w => w.includes('<spark tint="green">: allowed are red, blue')), ownWarn().join('\n  '));
  check('fx: unknown module warns', ownWarn().some(w => w.includes('unknown effects module nosuchmodule')), ownWarn().join('\n  '));
  check('sound: neighbour slide not preloaded yet', !ownWarn().some(w => w.includes('missing.mp3')));
  // api.key: x works and stands in the help, t (engine) and a second y are refused.
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: api.key fires, with slide index', f.e.includes('key x 0'), JSON.stringify(f.e.slice(-3)));
  check('fx: reserved and duplicate keys warn', ownWarn().some(w => w.includes('api.key("t")')) && ownWarn().some(w => w.includes('api.key("y")')) && !f.e.includes('key t'), ownWarn().join('\n  '));
  await key('y'); await sleep(50);
  f = await fx();
  check('fx: first binding of a key wins', f.e.includes('key y') && !f.e.includes('key y2'), JSON.stringify(f.e.slice(-3)));
  check('fx: key is listed in the help', await js(`[...document.querySelectorAll('.ax-help td')].some(td => td.textContent === 'X') && document.querySelector('.ax-help').textContent.includes('Probe key')`));
  await js('window.alexplain.next()');
  f = await fx();
  check('fx: registerMorph is asked before the built-in cases', f.r[0] === 0 && await js(`!!document.querySelector('.ax-morph .probe-morph')`), JSON.stringify(f.r));
  await settle(); await sleep(100);
  f = await fx();
  check('fx: morph runs to 1 and cleans up', f.r.at(-1) === 1 && await js(`!document.querySelector('.probe-morph')`), JSON.stringify(f.r.slice(-3)));
  check('sound: step forward plays', JSON.stringify(f.p) === '["tone.wav"]', JSON.stringify(f.p));
  check('fx: slide event with origin and step', f.e.at(-1) === 'slide 1 0 1 false b', JSON.stringify(f.e.at(-1)));
  for (let i = 0; i < 20 && !ownWarn().some(w => w.includes('missing.mp3')); i++) await sleep(100);
  check('sound: neighbour slide preloaded, missing file warns', ownWarn().some(w => /Slide 3: sound="missing\.mp3"/.test(w)), ownWarn().join('\n  '));
  await js('window.__fx.renders.length = 0; window.alexplain.next()');
  f = await fx();
  check('fx: other direction plays the morph backwards', f.r[0] === 1, JSON.stringify(f.r));
  await settle();
  await js('window.alexplain.prev()'); await settle();
  await js('window.alexplain.go(0)'); await settle();
  await js('window.alexplain.go(2)'); await settle();
  f = await fx();
  check('sound: backwards and jumps silent', JSON.stringify(f.p) === '["tone.wav","missing.mp3"]', JSON.stringify(f.p));
  // Module keys inside a demo: forwarded while the demo is idle, not with keys="demo".
  await js('window.alexplain.go(3)'); await settle();
  for (let i = 0; i < 30 && !(await js(`[...document.querySelectorAll('slide#d iframe')].every(f => f.contentDocument?.readyState === 'complete' && f.contentDocument.body?.textContent.includes('Demo'))`)); i++) await sleep(100);
  await js(`document.querySelectorAll('slide#d iframe')[0].focus()`); await sleep(50);
  check('fx: demo has the focus', (await js('document.activeElement.tagName')) === 'IFRAME');
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: key arrives from an idle demo', f.e.at(-1) === 'key x 3', JSON.stringify(f.e.slice(-2)));
  await js(`document.querySelectorAll('slide#d iframe')[1].focus()`); await sleep(50);
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: keys="demo" keeps the key', f.e.filter(e => e === 'key x 3').length === 1, JSON.stringify(f.e.slice(-2)));
  await key('Escape'); await sleep(50);
  await js('window.alexplain.go(2)'); await settle();
  await toggleTheme();
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }); await sleep(300);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }); await sleep(300);
  f = await fx();
  check('fx: theme and size event', f.e.includes('theme light') && f.e.includes('fit'), JSON.stringify(f.e.slice(-4)));
  await shot('fx-hud');
  const printWarnFrom = warnings.length;
  await openUrl(`${base}/tests/fixtures/fx/index.html?print`);
  f = await fx();
  for (let i = 0; i < 20 && !warnings.slice(printWarnFrom).some(w => w.includes('missing.mp3')); i++) await sleep(100);
  check('sound: missing file warns in the export too', warnings.slice(printWarnFrom).some(w => /Slide 3: sound="missing\.mp3"/.test(w)));
  check('fx: print event, node per page, no sound', f.e.includes('print true') && f.p.length === 0
    && await js(`[...document.querySelectorAll('slide')].every(s => s.querySelector(':scope > .probe-print'))`), JSON.stringify(f));
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: module keys silent in print', !f.e.some(e => e.startsWith('key x')), JSON.stringify(f.e.slice(-2)));
  // The warnings and 404s above are wanted.
  warnings.splice(warnFrom);
  for (let i = errors.length - 1; i >= errFrom; i--) if (/nosuchmodule|missing\.mp3|404/.test(errors[i])) errors.splice(i, 1);
});

section('halloween', async () => {
  await mockPlay();
  // <deck fx="halloween"> (examples/halloween): webs, ghost, corner webs, the
  // two morphs, the fly-by and print.
  {
    const warnFrom = warnings.length;
    await openUrl(`${base}/examples/halloween/index.html`);
    const hwSpeed = await js(`Number(document.querySelector('deck').getAttribute('speed') || 1200)`);
    const hidx = id => js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === '${id}')`);
    const hgo = async id => { await js(`window.alexplain.go(${await hidx(id)})`); await settle(); await sleep(100); };
    check('halloween: web with six spokes (from the radar) and spider on its thread',
      await js(`document.querySelectorAll('spiderweb svg line').length === 7 && document.querySelectorAll('spiderweb svg path').length > 10`),
      await js(`document.querySelectorAll('spiderweb svg line').length + ''`));
    check('halloween: two corner webs in the HUD (top right, bottom left), with spider', await js(`[...document.querySelectorAll('.ax-stage > .ax-hud > .axh-cobweb')].map(c => c.className).join() === 'axh-cobweb axh-tr,axh-cobweb axh-bl'
      && document.querySelectorAll('.axh-cobweb .axh-dangle-spider').length === 1`));
    check('halloween: colours from the theme variables', await js(`(() => { const s = document.querySelector('spiderweb svg line'), p = document.createElement('span');
      p.style.color = 'var(--ax-muted)'; document.querySelector('slide#web').append(p); const ok = getComputedStyle(s).stroke === getComputedStyle(p).color; p.remove(); return ok; })()`));
    check('halloween: graveyard with five tombstones, cross, inscriptions from the bars', await js(`(() => { const g = document.querySelector('slide#graveyard graveyard svg');
      const t = [...g.querySelectorAll('text')].map(e => e.textContent);
      return g.querySelectorAll('path.axh-f-stone').length === 6 && t.includes('Mold') && t.includes('† 14') && t.length === 10 && !!g.querySelector('.axh-s-grass')
        && g.querySelectorAll('path.axh-f-moon').length === 5 && getComputedStyle(g.querySelector('.axh-flier')).animationName === 'axh-fly'; })()`));
    check('halloween: dead tree with branches, names at the tips, bats, ground', await js(`(() => { const g = document.querySelector('slide#dead-tree deadtree svg');
      const t = [...g.querySelectorAll('text')].map(e => e.textContent);
      return g.querySelectorAll('path.axh-f-bark').length > 20 && t.length === 8 && t.includes('Vampire') && g.querySelectorAll('path.axh-f-bat').length >= 1
        && !!g.querySelector('path.axh-f-ground') && g.querySelector('text.axh-f-tag-hl')?.textContent === 'Vampire'; })()`));
    for (const [from, to, sel] of [['winner', 'web', 'radar'], ['pumpkin-bars', 'graveyard', 'bars'],
      ['monster-tree', 'dead-tree', 'dendrogram']]) {
      await hgo(from);
      const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
      const start = await js(`(() => { window.alexplain.next(); return ${solid('.axh-morph')} + ' | ' + ${textsOf('.axh-morph')}; })()`);
      check(`halloween: morph ${from} -> ${to}: stand-in congruent at t=0`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
      await sleep(hwSpeed * 1.4);
      await shot(`halloween-morph-${from}-${to}-mid`);
      check(`halloween: morph ${from} -> ${to}: takes longer than speed`, await js(`window.alexplain.moving && document.querySelectorAll('.axh-morph').length === 1`));
      for (let i = 0; i < 120 && await js('window.alexplain.moving'); i++) await sleep(50);
      check(`halloween: morph ${from} -> ${to}: cleaned up`, await js(`document.querySelectorAll('.axh-morph').length === 0
        && [...document.querySelectorAll('${sel}, spiderweb, graveyard, deadtree')].every(e => e.style.visibility === '')`));
      await shot(`halloween-${to}`);
    }
    await js('window.alexplain.prev()');
    check('halloween: morph backwards (tree -> dendrogram)', await js(`document.querySelectorAll('.axh-morph').length === 1`));
    for (let i = 0; i < 120 && await js('window.alexplain.moving'); i++) await sleep(50);
    // Fly-by: a step forward onto the marked slide, not a jump, not backwards.
    await hgo('web');
    await js('window.alexplain.next()'); await sleep(900);
    check('halloween: fly-by with two ghosts on the step forward', await js(`document.querySelectorAll('.ax-hud > .axh-flyby > svg').length === 2
      && [...document.querySelectorAll('.axh-flyby > svg')].some(s => Number(s.style.opacity) > 0.3)`));
    await shot('halloween-flyby');
    for (let i = 0; i < 80 && await js(`!!document.querySelector('.axh-flyby')`); i++) await sleep(50);
    check('halloween: fly-by gone after four seconds at most', await js(`!document.querySelector('.axh-flyby')`));
    await hgo('title'); await hgo('boo');
    check('halloween: jump to the slide without fly-by', await js(`!document.querySelector('.axh-flyby')`));
    await hgo('end'); await js('window.alexplain.prev()'); await sleep(200);
    check('halloween: backwards without fly-by', await js(`!document.querySelector('.axh-flyby')`));
    await settle();
    // <scatter alive>: only on the current slide; a twitch repaints the canvas.
    await hgo('cellar');
    check('scatter alive: on for the current slide', await js(`document.querySelector('slide#cellar scatter').dataset.axAlive === 'on'`));
    const png0 = await js(`document.querySelector('slide#cellar canvas').toDataURL()`);
    let moved = false;
    for (let i = 0; i < 30 && !moved; i++) { await sleep(150); moved = (await js(`document.querySelector('slide#cellar canvas').toDataURL()`)) !== png0; }
    check('scatter alive: a point twitches within a few seconds', moved);
    await hgo('end');
    check('scatter alive: off after leaving', await js(`!document.querySelector('slide#cellar scatter').dataset.axAlive`));
    // Secret keys: G sends ghosts, L flashes; both in the help. <slide lightning>, flicker.
    const flashOn = `(() => { const f = document.querySelector('.ax-stage > .ax-hud > .axh-flash'); return !!f && Number(getComputedStyle(f).opacity) > 0.05; })()`;
    const waitFlash = async () => { for (let i = 0; i < 20 && !(await js(flashOn)); i++) await sleep(15); return js(flashOn); };
    check('halloween: G and L are listed in the key help', await js(`(() => { const t = [...document.querySelectorAll('.ax-help tr')].map(r => r.textContent);
      return t.includes('GGhosts fly by') && t.includes('LLightning'); })()`));
    await key('g'); await sleep(600);
    check('halloween: key G, two ghosts fly by', await js(`document.querySelectorAll('.ax-hud > .axh-flyby > svg').length === 2`));
    await key('l');
    check('halloween: key L flashes', await waitFlash());
    check('halloween: lightning with visible bolt', await js(`(() => { const b = document.querySelector('.ax-hud > .axh-bolt');
      return !!b && b.querySelectorAll('path').length >= 2 && Number(b.style.opacity) > 0.5; })()`));
    await shot('halloween-lightning');
    for (let i = 0; i < 40 && await js(`!!document.querySelector('.axh-flash')`); i++) await sleep(50);
    check('halloween: lightning gone after two seconds at most', await js(`!document.querySelector('.axh-flash, .axh-bolt')`));
    for (let i = 0; i < 80 && await js(`!!document.querySelector('.axh-flyby')`); i++) await sleep(50);
    // The flash runs on performance.now(): read 30 ms into it at frozen time
    // (inside the first stroke, alpha 0.6 or more), not by polling the wall
    // clock, which under load can miss the whole flash.
    await hgo('boo'); await midway(() => js('window.alexplain.next()'), 30);
    check('halloween: <slide lightning> flashes on the step forward', await js(flashOn));
    check('halloween: flicker flickers', await js(`getComputedStyle(document.querySelector('slide#thunderstorm h2')).animationName === 'axh-flicker'`));
    await thaw(); await sleep(900);
    await hgo('title'); await hgo('thunderstorm');
    check('halloween: jump to the lightning slide without lightning', await js(`!document.querySelector('.axh-flash')`));
    // <datatable haunted>: the row keeps its glitch after sorting; flashlight follows the mouse.
    await hgo('guests');
    const haunt = `getComputedStyle(document.querySelector('slide#guests tr[data-key="Hugo"] > td')).animationName`;
    check('halloween: haunted row haunts', await js(haunt) === 'axh-haunt' && await js(`getComputedStyle(document.querySelector('slide#guests tr[data-key="Anna"] > td')).animationName`) === 'none');
    await js(`document.querySelector('slide#guests th').click()`); await sleep(100);
    check('halloween: haunted still there after re-sorting', await js(haunt) === 'axh-haunt' && await js(`document.querySelector('slide#guests tbody tr').dataset.key`) !== 'Ella');
    check('halloween: no flashlight on other slides', await js(`!document.querySelector('.axh-flashlight')`));
    await hgo('attic');
    const torch = `(() => { const t = document.querySelector('.ax-stage > .ax-hud > .axh-flashlight'); if (!t) return null; const c = getComputedStyle(t), l = t.querySelector('.axh-torch');
      return { x: t.dataset.axhX, r: l.style.getPropertyValue('--axh-r'), mask: getComputedStyle(l).backgroundImage.startsWith('radial-gradient'), z: c.zIndex }; })()`;
    let tl = await js(torch);
    check('halloween: flashlight with mask, radius from the attribute', tl?.mask && tl.r === '300px' && tl.z === '4', JSON.stringify(tl));
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 300 }); await sleep(300);
    tl = await js(torch);
    check('halloween: flashlight follows the mouse', Math.abs(parseFloat(tl.x) - (400 + await js(`parseFloat(getComputedStyle(document.querySelector('.ax-hud')).getPropertyValue('--ax-bleed-x')) || 0`))) < 2, JSON.stringify(tl));
    await shot('halloween-flashlight');
    await key('b'); await sleep(50);
    check('halloween: B lies above the flashlight', await js(`Number(getComputedStyle(document.querySelector('.ax-blank')).zIndex) > 4`));
    await key('b');
    // A single step fades the dark out with the slide change; back while fading keeps one box.
    const fade = `(() => { const b = [...document.querySelectorAll('.axh-flashlight')]; return { n: b.length, state: b[0]?.dataset.axhState, o: b[0] ? Number(getComputedStyle(b[0]).opacity) : null }; })()`;
    // The fade is a CSS transition with a timer behind it: read it in the
    // page, in the frame the box takes the state, with its opacity
    // transition held at the middle (then let go), so a late DevTools round
    // trip cannot land before it or after its end.
    const fadeMid = st => js(`new Promise(res => { const t0 = performance.now(); const f = () => {
      const b = [...document.querySelectorAll('.axh-flashlight')], box = b[0];
      const tr = box ? box.getAnimations().filter(a => a.transitionProperty === 'opacity') : [];
      if (box?.dataset.axhState === '${st}' && tr.length) {
        for (const a of tr) { a.pause(); a.currentTime = a.effect.getComputedTiming().endTime / 2; }
        const r = { n: b.length, state: box.dataset.axhState, o: Number(getComputedStyle(box).opacity) };
        for (const a of tr) a.play();
        res(r);
      } else if (performance.now() - t0 > 5000) res(${fade});
      else requestAnimationFrame(f); }; f(); })`);
    let fl = await (async () => { const r = fadeMid('out'); await js('window.alexplain.next()'); return r; })();
    check('halloween: flashlight fades out on the step away', fl.n === 1 && fl.state === 'out' && fl.o > 0.05 && fl.o < 0.95, JSON.stringify(fl));
    await js('window.alexplain.prev()'); await sleep(100);
    fl = await js(fade);
    check('halloween: back while fading keeps one flashlight', fl.n === 1 && fl.state !== 'out', JSON.stringify(fl));
    await settle(); await sleep(1300);
    fl = await js(fade);
    check('halloween: flashlight fully on again after fading in', fl.n === 1 && fl.state === 'on' && fl.o > 0.99, JSON.stringify(fl));
    await js('window.alexplain.next()'); await sleep(1400);
    check('halloween: flashlight gone after the fade', await js(`!document.querySelector('.axh-flashlight')`));
    fl = await (async () => { const r = fadeMid('in'); await js('window.alexplain.prev()'); return r; })();
    check('halloween: flashlight fades in on arrival', fl.n === 1 && fl.state === 'in' && fl.o > 0.05 && fl.o < 0.95, JSON.stringify(fl));
    await settle();
    await hgo('end');
    check('halloween: flashlight gone after leaving', await js(`!document.querySelector('.axh-flashlight')`));
    await themeTo('light'); await sleep(100);
    await hgo('web'); await shot('halloween-web-light');
    await hgo('graveyard'); await shot('halloween-graveyard-light');
    await hgo('dead-tree'); await shot('halloween-tree-light');
    await openUrl(`${base}/examples/halloween/index.html?print`);
    check('halloween ?print: corner webs on every page, still; web drawn, no fly-by',
      await js(`[...document.querySelectorAll('.ax-main > slide')].every(s => s.querySelectorAll(':scope > .axh-print-cobwebs > .axh-cobweb').length === 2)
        && getComputedStyle(document.querySelector('.axh-print-cobwebs svg')).animationName === 'none'
        && getComputedStyle(document.querySelector('.axh-flier')).animationName === 'none'
        && document.querySelectorAll('spiderweb svg line').length === 7 && !document.querySelector('.axh-flyby')`));
    await key('l'); await key('g'); await sleep(100);
    check('halloween ?print: keys silent, no lightning, flicker stands still', await js(`!document.querySelector('.axh-flash, .axh-flyby')
      && getComputedStyle(document.querySelector('slide#thunderstorm h2')).animationName === 'none'`));
    check('halloween ?print: graveyard drawn', await js(`document.querySelectorAll('slide#graveyard graveyard svg path.axh-f-stone').length === 6`));
    check('halloween ?print: dead tree drawn', await js(`document.querySelectorAll('slide#dead-tree deadtree svg path.axh-f-bark').length > 20`));
    check('halloween ?print: no haunting, no flashlight', await js(`!document.querySelector('.axh-flashlight')
      && getComputedStyle(document.querySelector('slide#guests tr[data-key="Hugo"] > td')).animationName === 'none'`));
    check('scatter alive: still in print', await js(`!document.querySelector('slide#cellar scatter').dataset.axAlive && document.querySelectorAll('slide#cellar svg circle').length >= 72`));
    await js(`window.alexplain.printOnly(${await hidx('web')})`); await sleep(100);
    await shot('print-halloween-web');
    check('halloween: no warnings', warnings.length === warnFrom, warnings.slice(warnFrom).join('\n  '));
    // Without fx="halloween" the tags are unknown and nothing is loaded.
    await openUrl(`${base}/tests/fixtures/fx-off/index.html`);
    const off = warnings.slice(warnFrom);
    check('without fx: halloween tags and attributes warn, module not loaded',
      ['unknown tag <spiderweb>', 'unknown tag <graveyard>', 'unknown attribute cobwebs', 'unknown attribute ghost'].every(w => off.some(o => o.includes(w)))
      && await js(`!performance.getEntriesByType('resource').some(r => r.name.includes('halloween')) && !document.querySelector('.axh-cobweb')`), off.join('\n  '));
    warnings.splice(warnFrom);
    // tests/fixtures/halloween: thunder with the flash, muted with M, ghost-key with a count.
    await openUrl(`${base}/tests/fixtures/halloween/index.html`);
    await js(`HTMLMediaElement.prototype.play = function () { (window.__thunder ||= []).push(this.src.split('/').pop() + (this.muted ? ' muted' : '')); return Promise.resolve(); }`);
    const thunder = () => js('JSON.stringify(window.__thunder || [])');
    await key('l'); await sleep(50);
    check('halloween: lightning with thunder', (await thunder()) === '["thunder.wav"]', await thunder());
    await key('m'); await sleep(900); await key('l'); await sleep(50);
    check('halloween: thunder muted after M', (await thunder()) === '["thunder.wav","thunder.wav muted"]', await thunder());
    await key('m');
    await key('g'); await sleep(600);
    check('halloween: ghost-key="g 3" sends three ghosts', await js(`document.querySelectorAll('.axh-flyby > svg').length === 3`));
    for (let i = 0; i < 80 && await js(`!!document.querySelector('.axh-flyby, .axh-flash')`); i++) await sleep(50);
    await js('window.alexplain.next()'); await sleep(200);
    check('halloween: <slide lightning ghost> flashes with thunder and sends a ghost', (await thunder()).endsWith(',"thunder.wav"]')
      && await js(`document.querySelectorAll('.axh-flyby > svg').length === 1`), await thunder());
    await settle();
    // Dead trees: hanging from a dendrogram on its side, and one without a partner.
    check('halloween: hanging tree without ground, two bats; tree without partner with six branches, no bats', await js(`(() => {
      const e = document.querySelector('slide#e deadtree svg'), f = document.querySelector('slide#f deadtree svg');
      return !e.querySelector('.axh-f-ground') && e.querySelectorAll('path.axh-f-bat').length === 2 && e.querySelectorAll('text').length === 5
        && f.querySelectorAll('path.axh-f-bark').length >= 1 + 10 + 5 && !f.querySelector('.axh-f-bat') && !f.querySelector('text'); })()`));
    await js(`window.alexplain.go(3)`); await settle(); await sleep(100);
    await js('window.alexplain.next()'); await sleep(200);
    check('halloween: morph horizontal dendrogram -> hanging tree', await js(`document.querySelectorAll('.axh-morph').length === 1`));
    await settle();
    await shot('halloween-tree-hanging');
    check('halloween: test deck without warnings', warnings.length === warnFrom, warnings.slice(warnFrom).join('\n  '));
  }
});

section('svg-ids', async () => {
  await mockPlay();
  // An inline <svg morph> on several slides repeats its <defs> ids
  // (tests/fixtures/svg-ids). url(#id) finds the first copy, so a copy drawn
  // on its own (printOnly, the morph stand-in) must not lose its gradient or clip path.
  {
    const svgUrl = `${base}/tests/fixtures/svg-ids/index.html`;
    const accentRgb = () => js(`(() => { const d = document.createElement('div'); d.style.color = 'var(--ax-accent)'; document.querySelector('deck').append(d);
      const c = getComputedStyle(d).color.match(/\\d+/g).slice(0, 3).join(); d.remove(); return c; })()`);
    const centre = async () => (await pixelAt(960, 540)).join();
    await openUrl(svgUrl + '?print');
    const acc = await accentRgb();
    for (const i of [0, 1, 4]) {
      await js(`window.alexplain.printOnly(${i})`); await sleep(150);
      const px = await centre();
      check(`svg ids: printOnly(${i}) draws the svg with gradient and clip path`, px === acc, `${px} vs accent ${acc}`);
    }
    await shot('svg-ids-print-5');
    await openUrl(svgUrl + '#five'); await settle(); await sleep(200);
    const far = await js(`document.querySelector('slide#one').classList.contains('ax-far')`);
    let px = await centre();
    check('svg ids: live on a slide far from the first copy', far && px === acc, `far=${far} ${px} vs ${acc}`);
    await js('window.alexplain.go(0)'); await settle(); await sleep(100);
    await js('window.alexplain.next()'); await sleep(Math.round(await js(`Number(document.querySelector('deck').getAttribute('speed') || 1200)`) / 2));
    px = await centre();
    check('svg ids: the morph stand-in keeps gradient and clip path', (await js('window.alexplain.moving')) && px === acc, `${px} vs ${acc}`);
    await shot('svg-ids-morph');
    await settle();
    check('svg ids: identical copies give no warning', !warnings.some(w => /svg-ids|id "grad"|id "clip"/.test(w)));

    // ?dev: number and id in the corner, also on a bare slide; not without the parameter.
    await openUrl(svgUrl + '?dev&skin=paper-light#three');
    const devText = await js(`document.querySelector('.ax-dev')?.textContent`);
    const devBox = await js(`(() => { const r = document.querySelector('.ax-dev').getBoundingClientRect(); return r.width > 0 && r.right > 1700 && r.bottom > 1000; })()`);
    check('?dev: number and id on a bare slide, bottom right', devText === '3 / 5  #three' && devBox
      && await js(`document.documentElement.dataset.axTheme === 'light'`), devText);
    await js('window.alexplain.next()'); await settle();
    check('?dev: follows the slide', (await js(`document.querySelector('.ax-dev').textContent`)) === '4 / 5  #four');
    await shot('dev');
    await openUrl(svgUrl + '#three');
    check('without ?dev no number', await js(`!document.querySelector('.ax-dev')`));
    await openUrl(svgUrl + '?dev&print');
    check('?dev: never in print', await js(`!document.querySelector('.ax-dev') || document.querySelector('.ax-dev').getBoundingClientRect().width === 0`));
  }
});

section('autostay', async () => {
  await mockPlay();
  // Automatic transition (tests/fixtures/autostay): a title pair alone travels,
  // with a further pair the camera stays.
  {
    await openUrl(`${base}/tests/fixtures/autostay/index.html#a`); await settle();
    const camera = () => js(`getComputedStyle(document.querySelector('.ax-main')).transform`);
    const step = async () => {
      const before = await camera();
      await js('window.alexplain.next()'); await sleep(150);
      const mid = await camera();
      await settle();
      const after = await camera();
      return mid !== before && mid !== after ? 'travel' : mid === after ? 'stay' : '?';
    };
    check('autostay: <h1 morph> alone travels (a -> b)', (await step()) === 'travel');
    check('autostay: <h1 morph> alone travels (b -> c)', (await step()) === 'travel');
    check('autostay: <h1 morph> plus another pair stays (c -> d)', (await step()) === 'stay');
  }
});

section('sans-src', async () => {
  await mockPlay();
  // <deck sans-src>: font files from the deck folder replace Inter.
  await openUrl(`${base}/tests/fixtures/sans-src/index.html`);
  const sansFaces = await js(`[...document.fonts].filter(f => f.family.replace(/["']/g, '') === 'AX Deck Sans').map(f => f.status + ' ' + f.weight).sort().join(', ')`);
  const sansFamily = await js(`getComputedStyle(document.querySelector('slide p')).fontFamily`);
  check('sans-src: font files loaded and ahead of Inter', sansFaces === 'loaded 400, loaded 700' && /^"?AX Deck Sans"?, "Not Installed", Inter/.test(sansFamily), `${sansFaces} | ${sansFamily}`);
  await shot('sans-src');
});

section('skins', async () => {
  // Skins (engine/core/skins.js, engine/skins/): slate (inline in
  // alexplain.css) and fjord in both themes, ?skin=, a deck's own skin by
  // path (tests/fixtures/skins), setSkin at run time, the Skin select of ?edit,
  // a file that does not load. Only slate and fjord, so the section does not
  // depend on the other shipped skins (the morph section runs one morph in
  // each of them).
  const tour = (q = '') => openUrl(`${base}/examples/tour/index.html${q}`);
  const linkInfo = () => js(`(() => { const l = document.querySelector('link[data-ax-skin]');
    return { n: document.querySelectorAll('link[data-ax-skin]').length, href: l?.getAttribute('href') || '',
      after: !!l && /(^|\\/)alexplain\\.css$/.test(l.previousElementSibling?.getAttribute('href') || '') }; })()`);
  const colours = async () => ({ accent: await rgbOf(await cssVar('--ax-accent')), bg: await rgbOf(await cssVar('--ax-bg')) });
  const drop = (list, from, re) => { for (let i = list.length - 1; i >= from; i--) if (re.test(list[i])) list.splice(i, 1); };

  // slate and fjord (dark only) and paper-light (one file, the light side):
  // in force, theme by the name, link placement, no errors, screenshots.
  const look = {};
  for (const [skin, theme] of [['slate', 'dark'], ['fjord', 'dark'], ['paper-light', 'light']]) {
    const errFrom = errors.length;
    await tour(`?skin=${skin}`);
    const li = await linkInfo();
    const st = { skin: await js('window.alexplain.skin'), theme: await js('window.alexplain.theme'), ...(await colours()) };
    look[`${skin} ${theme}`] = st;
    check(`skins ${skin} ${theme}: in force, ${skin === 'slate' ? 'no stylesheet of its own' : 'its <link> right after the one of alexplain.css'}`,
      st.skin === skin && st.theme === theme
      && (skin === 'slate' ? li.n === 0 : li.n === 1 && li.after && li.href.endsWith(`/engine/skins/${skin.replace(/-light$/, '')}.css`)),
      JSON.stringify([st, li]));
    for (const id of ['title', 'chapter', 'stacked', 'glass']) {
      await goId(id); await settle(); await sleep(id === 'stacked' ? 300 : 150);
      await shot(`skins-${skin}-${theme}-${id}`);
    }
    const tex = await js(`document.querySelector('slide#chapter').dataset.axTexture`);
    check(`skins ${skin}: <slide type="chapter"> takes the skin's --ax-texture-chapter`, tex === (await cssVar('--ax-texture-chapter')), tex);
    check(`skins ${skin} ${theme}: no console errors`, errors.length === errFrom, errors.slice(errFrom).join(' / '));
  }
  check('skins: --ax-accent differs between slate and fjord', look['slate dark'].accent !== look['fjord dark'].accent, JSON.stringify(look));

  // ?skin= takes shipped names only: a path is rejected with a warning, and
  // the deck's own skin stays (the tour's <deck skin="riso">).
  await tour('');
  const riso = { skin: await js('window.alexplain.skin'), accent: (await colours()).accent };
  let warnFrom = warnings.length;
  await tour('?skin=../x.css');
  const rejLink = await linkInfo();
  const rej = { skin: await js('window.alexplain.skin'), link: rejLink.n, href: rejLink.href, warn: warnings.slice(warnFrom).filter(w => w.includes('?skin=../x.css')),
    accent: (await colours()).accent };
  check('?skin=../x.css: a path from the address is rejected with a warning, the skin of the deck (riso) stays', riso.skin === 'riso-dark'
    && rej.skin === 'riso-dark' && rej.link === 1 && rej.href.endsWith('/engine/skins/riso.css') && rej.warn.length === 1
    && /unknown skin/.test(rej.warn[0]) && rej.accent === riso.accent && rej.accent !== look['slate dark'].accent, JSON.stringify([riso, rej]));
  drop(warnings, warnFrom, /\?skin=\.\.\/x\.css/);

  // A deck's own skin by path, partial: its accents, everything else from slate.
  await openUrl(`${base}/tests/fixtures/skins/index.html`);
  const own = { skin: await js('window.alexplain.skin'), link: await linkInfo(), ...(await colours()) };
  check('own skin by path: own/skin.css after alexplain.css, its accent in force, the background from slate', own.skin === 'own/skin.css' && own.link.n === 1
    && own.link.after && own.link.href.endsWith('/tests/fixtures/skins/own/skin.css') && own.accent === 'rgb(255,192,77)' && own.bg === look['slate dark'].bg,
    JSON.stringify(own));
  await goId('chart'); await settle(); await sleep(200);
  await shot('skins-own-dark-chart');
  await themeTo('light'); await sleep(200);
  const ownLight = await colours();
  check('own skin by path: own/skin-light.css is light and takes the light block (via @import of skin.css), the background from the light defaults of slate',
    ownLight.accent === 'rgb(138,90,0)' && ownLight.bg === 'rgb(255,255,255)' && (await js('window.alexplain.theme')) === 'light', JSON.stringify(ownLight));
  await shot('skins-own-light-chart');
  await openUrl(`${base}/tests/fixtures/skins/index.html?skin=fjord`);
  check('?skin=fjord overrides the deck\'s own skin', (await js('window.alexplain.skin')) === 'fjord' && (await colours()).accent === look['fjord dark'].accent
    && (await linkInfo()).href.endsWith('/engine/skins/fjord.css'));

  // setSkin at run time: swaps the sheet, charts and texture follow, an event
  // fires. Starts in slate (?skin=slate over the tour's riso), so setSkin('')
  // comes back to the look it started from.
  await tour('?skin=slate');
  await goId('stacked'); await settle(); await sleep(250);
  const fill = () => js(`document.querySelector('slide#stacked svg.ax-chart rect').getAttribute('fill')`);
  const series0 = async () => rgbOf((await cssVar('--ax-series')).split(',')[0]);
  const f0 = await fill();
  await js(`(() => { window.__axSkinEvents = []; document.addEventListener('alexplain:skin', e => window.__axSkinEvents.push(e.detail.skin)); return true; })()`);
  const name = await js(`window.alexplain.setSkin('fjord')`);
  await sleep(150);
  const rt = { name, skin: await js('window.alexplain.skin'), f0, f1: await fill(), s1: await series0(), ev: await js('window.__axSkinEvents'), link: await linkInfo(),
    tex: await js(`document.querySelector('slide#chapter').dataset.axTexture`), def: await cssVar('--ax-texture-chapter') };
  check('setSkin("fjord") at run time: resolves with the name, the sheet is in, the chart redrawn in the new --ax-series, alexplain:skin fired, the texture follows',
    rt.name === 'fjord' && rt.skin === 'fjord' && rt.f1 !== rt.f0 && rt.f1 === rt.s1 && rt.ev.join() === 'fjord' && rt.link.n === 1 && rt.link.after && rt.tex === rt.def,
    JSON.stringify(rt));
  await shot('skins-runtime-fjord');
  await js(`window.alexplain.setSkin('paper-light')`); await sleep(150);
  const rtLight = { f: await fill(), s: await series0(), tex: await js(`document.querySelector('slide#chapter').dataset.axTexture`), def: await cssVar('--ax-texture-chapter'),
    theme: await js('window.alexplain.theme + " " + document.documentElement.dataset.axTheme') };
  check('setSkin("paper-light"): the light block of paper, the theme light with it', rtLight.f === rtLight.s && rtLight.f !== rt.f1 && rtLight.tex === rtLight.def
    && rtLight.theme === 'light light', JSON.stringify(rtLight));
  const back = await js(`window.alexplain.setSkin('')`);
  await sleep(150);
  const rtBack = { back, link: (await linkInfo()).n, f: await fill(), ev: await js('window.__axSkinEvents') };
  check('setSkin("") back to slate: the link goes, the chart colour comes back', rtBack.back === 'slate' && rtBack.link === 0 && rtBack.f === f0
    && rtBack.ev.join() === 'fjord,paper-light,slate' && (await js('window.alexplain.theme')) === 'dark', JSON.stringify(rtBack));

  // A skin that changes only --ax-font: the bar names are laid out with the
  // new label widths (the layout cache knows the font), so the longest name
  // still starts a quarter of the text size from the chart's left edge.
  const nameLeft = () => js(`(() => { const svg = document.querySelector('slide#stacked svg.ax-chart');
    const fs = parseFloat(getComputedStyle(svg).fontSize);
    const xs = [...svg.querySelectorAll('text[text-anchor="end"]')].map(t => t.getBBox().x);
    return { left: Math.round(Math.min(...xs) * 10) / 10, want: Math.round(fs * 0.25 * 10) / 10, family: getComputedStyle(svg).fontFamily }; })()`);
  await js(`window.alexplain.setSkin('../../tests/fixtures/skins/own/mono.css')`); await sleep(200);
  const mono = await nameLeft();
  check('setSkin to a skin with another --ax-font: charts are laid out anew with its label widths', /Courier/.test(mono.family)
    && Math.abs(mono.left - mono.want) < 2, JSON.stringify(mono));

  // A skin with a drawing grid (--ax-snap: 24px): the axis lines and gridlines
  // of bars, the bars' long edges and the boxes of a diagram lie on its lines,
  // in the slide's coordinates; back to slate, nothing snaps.
  const onGrid = id => js(`(() => { const s = document.querySelector('slide#${id}'), sr = s.getBoundingClientRect(), k = sr.width / s.offsetWidth;
    const off = v => { const d = ((v % 24) + 24) % 24; return Math.min(d, 24 - d); };
    const bad = [], X = v => (v - sr.left) / k, Y = v => (v - sr.top) / k;
    for (const l of s.querySelectorAll('svg.ax-chart line')) { const r = l.getBoundingClientRect();
      if (r.width < 0.5 && off(X(r.left)) > 0.5) bad.push('x ' + X(r.left)); }
    for (const r of [...s.querySelectorAll('svg.ax-chart rect')].slice(0, 5).map(e => e.getBoundingClientRect())) {
      if (off(Y(r.top)) > 0.5 || off(Y(r.bottom)) > 0.5) bad.push('bar ' + Y(r.top) + '..' + Y(r.bottom)); }
    for (const r of [...s.querySelectorAll('diagram > box')].map(e => e.getBoundingClientRect())) {
      for (const v of [X(r.left), X(r.right), Y(r.top), Y(r.bottom)]) if (off(v) > 0.5) bad.push('box ' + v); }
    return bad; })()`);
  await js(`window.alexplain.setSkin('../../tests/fixtures/skins/own/grid.css')`); await sleep(200);
  const g1 = await onGrid('stacked');
  await goId('diagram'); await settle(); await sleep(200);
  const g2 = await onGrid('diagram');
  check('a skin with --ax-snap: axis lines, gridlines, bar edges and diagram boxes on its grid', g1.length === 0 && g2.length === 0, JSON.stringify([g1, g2]));
  await js(`window.alexplain.setSkin('')`); await sleep(200);
  const g3 = await onGrid('diagram');
  check('back to slate: the diagram does not snap any more', g3.length > 0, JSON.stringify(g3));
  await goId('stacked'); await settle();

  // A skin file that does not load: a warning, slate stays.
  warnFrom = warnings.length;
  const errFrom = errors.length;
  await openUrl(`${base}/tests/fixtures/skins/missing.html`);
  const miss = { skin: await js('window.alexplain.skin'), link: (await linkInfo()).n, accent: (await colours()).accent,
    warn: warnings.slice(warnFrom).filter(w => w.includes('own/missing.css')) };
  check('a skin file that does not load: a warning, slate stays', miss.skin === 'slate' && miss.link === 0 && miss.accent === look['slate dark'].accent
    && miss.warn.length === 1 && /cannot be loaded/.test(miss.warn[0]), JSON.stringify(miss));
  drop(warnings, warnFrom, /own\/missing\.css/);
  drop(errors, errFrom, /missing\.css|status of 404/);

  // A skin's own texture (--ax-texture-params, tests/fixtures/skins/texture.html,
  // whose deck sets cell 500): parameters under the deck's, a pattern per
  // theme, and a texture the skin draws with CSS (kind css): no canvas, the
  // .ax-texture-css windows with their ramp and parallax, text colours and
  // HUD as on a relief, on paper and in ?edit too.
  const scene = () => js(`import('/engine/texture.js').then(m => ({ kind: m.PARAMS.kind, cell: m.PARAMS.cell, angle: m.PARAMS.angle, warp: m.PARAMS.warp }))`);
  const canvasOn = () => js(`!!document.querySelector('.ax-texture.ax-on > canvas')`);
  await openUrl(`${base}/tests/fixtures/skins/texture.html`);
  const sc0 = await scene();
  await js(`window.alexplain.setSkin('own/params.css')`); await sleep(150);
  const sc1 = await scene();
  check('--ax-texture-params of a skin: its values over the defaults, the deck\'s cell over the skin\'s', sc0.cell === 500 && sc0.warp === 0.4 && sc0.angle === 1.25
    && sc1.kind === 'pleats' && sc1.cell === 500 && sc1.angle === 0 && sc1.warp === 0.9 && await canvasOn(), JSON.stringify([sc0, sc1]));
  await goId('one'); await settle(); await sleep(200);
  await shot('skins-texture-params');
  await js(`window.alexplain.setSkin('own/kind.css')`); await sleep(150);
  const scDark = await scene();
  await shot('skins-texture-kind-dark');
  await themeTo('light'); await sleep(200);
  const scLight = await scene();
  await shot('skins-texture-kind-light');
  check('--ax-texture-params per theme: rings in dark, dots in light, read anew on T, canvas on', scDark.kind === 'rings' && scLight.kind === 'dots'
    && scDark.cell === 500 && await canvasOn(), JSON.stringify([scDark, scLight]));
  await themeTo('dark'); await sleep(200);

  await js(`window.alexplain.setSkin('own/css.css')`); await sleep(150);
  await goId('one'); await settle(); await sleep(200);
  const cssState = () => js(`(() => { const w = [...document.querySelectorAll('.ax-texture-windows > .ax-texture-css')];
    const one = document.querySelector('slide#one');
    return { canvas: !!document.querySelector('.ax-texture.ax-on'), windows: w.map(e => e.dataset.axTexture).join(),
      ramp: w[0] ? getComputedStyle(w[0]).getPropertyValue('--ax-ramp-1').trim() : '', x: w[0]?.style.getPropertyValue('--ax-texture-x') || '',
      bg: w[0] ? getComputedStyle(w[0]).backgroundImage.slice(0, 25) : '', slide: one.dataset.axTexture, hud: document.querySelector('.ax-stage > .ax-hud').dataset.axTexture,
      muted: getComputedStyle(one).getPropertyValue('--ax-muted').trim(), rootMuted: getComputedStyle(document.documentElement).getPropertyValue('--ax-muted').trim(),
      covers: w[0] ? (() => { const r = w[0].getBoundingClientRect(), s = one.getBoundingClientRect(); return r.left <= s.left + 1 && r.right >= s.right - 1 && r.top <= s.top + 1 && r.bottom >= s.bottom - 1; })() : false }; })()`);
  const c1 = await cssState();
  check('kind css: no relief canvas, one .ax-texture-css per window (two accent slides one window), ramp and pattern from the skin',
    !c1.canvas && c1.windows === 'accent,neutral' && /^rgb/.test(c1.ramp) && c1.bg.startsWith('repeating-linear') && c1.covers, JSON.stringify(c1));
  check('kind css: data-ax-texture, text colours and HUD as on a relief', c1.slide === 'accent' && c1.hud === 'accent' && c1.muted !== c1.rootMuted, JSON.stringify(c1));
  const shotPx = async (x, y) => (await pixelAt(x, y)).join();
  const p1 = await shotPx(330, 300);
  await shot('skins-texture-css-one');
  await goId('two'); await sleep(400);
  const mid = await cssState();
  await settle(); await sleep(150);
  const c2 = await cssState();
  const p2 = await shotPx(330, 300);
  check('kind css: --ax-texture-x follows the parallax while paging (mid-ride and after), the pattern shows another spot',
    c1.x !== mid.x && mid.x !== c2.x && c2.x !== c1.x && p1 !== p2, JSON.stringify([c1.x, mid.x, c2.x, p1, p2]));
  await shot('skins-texture-css-two');
  const cssPrint = () => js(`[...document.querySelectorAll('slide')].map(s => { const t = s.querySelector(':scope > .ax-print-texture');
    return !t ? '-' : t.classList.contains('ax-texture-css') && t.dataset.axTexture && !t.style.backgroundImage && getComputedStyle(t).backgroundImage.startsWith('repeating') ? t.dataset.axTexture : '?'; }).join()`);
  // The skin set above is kept for a reload of texture.html; print starts from the deck's own.
  await js('(sessionStorage.clear(), true)');
  await openUrl(`${base}/tests/fixtures/skins/texture.html?print`);
  const pr0 = await js(`[...document.querySelectorAll('slide > .ax-print-texture')].map(t => t.style.backgroundImage.slice(0, 15)).join()`);
  await js(`window.alexplain.setSkin('own/css.css')`); await sleep(200);
  const pr1 = await cssPrint();
  await js(`window.alexplain.printOnly(${await idx('two')})`); await sleep(100);
  await shot('skins-texture-css-print');
  check('kind css on paper: the relief pictures give way to a CSS texture per page, after a skin switch too',
    pr0 === 'url("data:image,url("data:image,url("data:image' && pr1 === '-,accent,accent,neutral,-', `${pr0} / ${pr1}`);
  // Read-only ?edit on the plain test server: its probe for the write endpoint 404s.
  const editErrFrom = errors.length;
  await openUrl(`${base}/tests/fixtures/skins/texture.html?edit`);
  await waitEdit(); await sleep(200);
  drop(errors, editErrFrom, /_alexplain\/edit|status of 404/);
  await js(`window.alexplain.setSkin('own/css.css')`); await sleep(300);
  const ed = await cssPrint();
  check('kind css in ?edit: the cells show the CSS texture, no canvas', ed === '-,accent,accent,neutral,-' && !(await canvasOn()), ed);
  await shot('skins-texture-css-edit');
  await js(`window.alexplain.setSkin('')`); await sleep(300);
  const ed2 = await js(`[...document.querySelectorAll('slide > .ax-print-texture')].map(t => t.classList.contains('ax-texture-css') ? 'css' : t.style.backgroundImage.slice(0, 10)).join()`);
  check('?edit, back to slate: the cells get the relief pictures again', ed2 === 'url("data:,url("data:,url("data:', ed2);

  // Shift+T (tests/fixtures/skins/cycle.html, skins="slate fjord" with the
  // deck's own start skin own/skin.css): the cycle own/skin.css, slate, fjord,
  // with wrap; the theme stays, T (also with caps lock) only switches the
  // theme, the hook and the event fire, a reload keeps the skin.
  const keyT = async (k, modifiers) => {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: 'KeyT', windowsVirtualKeyCode: 84, text: k, modifiers });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: 'KeyT', windowsVirtualKeyCode: 84, modifiers });
  };
  const SHIFT = 8;
  const listen = () => js(`(() => { window.__axSkinEvents = []; document.addEventListener('alexplain:skin', e => window.__axSkinEvents.push(e.detail.skin)); return true; })()`);
  // Waits until n alexplain:skin events have arrived and the sweep is over.
  const events = async n => {
    for (let i = 0; i < 80 && (await js('window.__axSkinEvents.length')) < n; i++) await sleep(50);
    await settle();
    return js('window.__axSkinEvents');
  };
  const cyc = () => `${base}/tests/fixtures/skins/cycle.html`;
  await openUrl(cyc());
  await listen();
  const c0 = { skin: await js('window.alexplain.skin'), skins: await js('window.alexplain.skins'), theme: await js('window.alexplain.theme') };
  check('skins="slate fjord" with skin="own/skin.css": the cycle is own/skin.css, slate, fjord, it starts in own/skin.css',
    c0.skins.join() === 'own/skin.css,slate,fjord' && c0.skin === 'own/skin.css' && c0.theme === 'dark', JSON.stringify(c0));
  const seq = [];
  for (let n = 1; n <= 3; n++) {
    await keyT('T', SHIFT);
    await events(n);
    seq.push({ skin: await js('window.alexplain.skin'), theme: await js('window.alexplain.theme'), link: (await linkInfo()).n, accent: (await colours()).accent });
    if (n === 1) await shot('skins-shift-t-slate');
  }
  const ev = await js('window.__axSkinEvents'), hooks = await js('window.__skinHooks.filter(e => e.startsWith("skin"))');
  check('Shift+T three times: slate, fjord, then back to own/skin.css (wrap), the theme stays dark',
    seq.map(s => s.skin).join() === 'slate,fjord,own/skin.css' && seq.every(s => s.theme === 'dark')
    && seq[0].link === 0 && seq[1].link === 1 && seq[2].link === 1 && seq[0].accent === look['slate dark'].accent
    && seq[1].accent === look['fjord dark'].accent && seq[2].accent === own.accent, JSON.stringify(seq));
  check('Shift+T: alexplain:skin and the effect hook skin fire for each key switch',
    ev.join() === 'slate,fjord,own/skin.css' && hooks.join() === 'skin slate,skin fjord,skin own/skin.css', JSON.stringify([ev, hooks]));
  // T, and T with caps lock (key "T" without Shift): nothing (no theme switch).
  await keyT('t', 0); await sleep(50); await settle();
  const t1 = { skin: await js('window.alexplain.skin'), theme: await js('window.alexplain.theme') };
  await keyT('T', 0); await sleep(50); await settle();
  const t2 = { skin: await js('window.alexplain.skin'), theme: await js('window.alexplain.theme'), ev: (await js('window.__axSkinEvents')).length };
  check('T without Shift does nothing, caps lock T neither (Shift decides, not the case)', t1.skin === 'own/skin.css' && t1.theme === 'dark'
    && t2.skin === 'own/skin.css' && t2.theme === 'dark' && t2.ev === 3, JSON.stringify([t1, t2]));
  // Caps lock with Shift sends "t" with Shift: a skin switch.
  await keyT('t', SHIFT);
  await events(4);
  check('Shift with caps lock ("t" with Shift) switches the skin', (await js('window.alexplain.skin')) === 'slate' && (await js('window.alexplain.theme')) === 'dark');
  // A second Shift+T while a switch is still running is ignored.
  await Promise.all([keyT('T', SHIFT), keyT('T', SHIFT)]);
  const twice = await events(5);
  await sleep(300);
  check('two Shift+T at once: one switch (slate to fjord), the second press is ignored while the first runs',
    (await js('window.alexplain.skin')) === 'fjord' && (await js('window.__axSkinEvents.length')) === 5, JSON.stringify(twice));
  // A reload keeps the skin (sessionStorage), the theme as well.
  await openUrl(cyc());
  const re = { skin: await js('window.alexplain.skin'), link: await linkInfo(), accent: (await colours()).accent,
    stored: await js(`sessionStorage.getItem('alexplain-skin:' + location.pathname)`) };
  check('reload: the skin of Shift+T stays (stored with the deck\'s skin of the time)', re.skin === 'fjord' && re.link.n === 1
    && re.link.href.endsWith('/engine/skins/fjord.css') && re.accent === look['fjord dark'].accent && re.stored === '["own/skin.css","fjord"]', JSON.stringify(re));
  // ?skin= wins over the stored skin and is the place in the cycle.
  await openUrl(`${base}/tests/fixtures/skins/cycle.html?skin=slate`);
  await listen();
  const u0 = await js('window.alexplain.skin');
  await keyT('T', SHIFT);
  await events(1);
  check('?skin=slate over the stored fjord; Shift+T goes on from there to fjord', u0 === 'slate' && (await js('window.alexplain.skin')) === 'fjord', u0);
  // Shift+T stored fjord: the next load must start in the deck's own skin again.
  await js('(sessionStorage.clear(), true)');
  // Reduced motion: no view transition, the switch is immediate.
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await openUrl(cyc());
  await listen();
  await js(`(() => { window.__axVt = 0; const o = document.startViewTransition.bind(document); document.startViewTransition = f => { window.__axVt++; return o(f); }; return true; })()`);
  await keyT('T', SHIFT);
  await events(1);
  check('reduced motion: Shift+T switches without a view transition', (await js('window.alexplain.skin')) === 'slate' && (await js('window.__axVt')) === 0);
  await cdp('Emulation.setEmulatedMedia', { features: [] });
  await keyT('T', SHIFT);
  await events(2);
  check('without reduced motion: Shift+T sweeps (one view transition)', (await js('window.alexplain.skin')) === 'fjord' && (await js('window.__axVt')) === 1);
  // Forget the stored skins of this section: the tour below starts in its own skin (riso).
  await js('(sessionStorage.clear(), true)');
  // Without <deck skins> the cycle is every shipped skin in the order of SKINS.
  await tour('');
  const dflt = { skins: await js('window.alexplain.skins'), shipped: await js(`import('/engine/core/skins.js').then(m => m.SKINS)`) };
  check('no <deck skins>: the cycle is every shipped skin, slate first', dflt.skins.join() === dflt.shipped.join() && dflt.skins[0] === 'slate' && dflt.skins.length > 2,
    JSON.stringify(dflt));
  const start = await js('window.alexplain.skin'), next = dflt.shipped[(dflt.shipped.indexOf(start) + 1) % dflt.shipped.length];
  await listen();
  await keyT('T', SHIFT);
  await events(1);
  check('tour: starts in its own skin riso-dark, Shift+T goes on to the next shipped skin after it', start === 'riso-dark' && next !== 'riso-dark'
    && (await js('window.alexplain.skin')) === next, JSON.stringify([start, next]));
  await js(`window.alexplain.setSkin('')`);
  await js('(sessionStorage.clear(), true)');

  // CSS textures know their slides (tests/fixtures/skins/hooks.html, gap 40):
  // --ax-texture-period and --ax-texture-slide-x on each window, the left
  // edges of the slides of a run from them; window slide (own/window.css):
  // one element per slide, meeting mid-gap, the pattern continuous; paper and
  // ?edit pages get slide-x 0. A drawing grid rounds the slide spacing.
  await openUrl(`${base}/tests/fixtures/skins/hooks.html`);
  await goId('tex'); await settle(); await sleep(150);
  const texWins = () => js(`(() => { const k = document.querySelector('slide#tex').getBoundingClientRect().width / 1920;
    const slides = ['tex', 'tex2'].map(id => document.querySelector('slide#' + id).getBoundingClientRect());
    return [...document.querySelectorAll('.ax-texture-windows > .ax-texture-css')].map(w => { const r = w.getBoundingClientRect(), cs = getComputedStyle(w);
      const P = parseFloat(cs.getPropertyValue('--ax-texture-period')), sx = parseFloat(cs.getPropertyValue('--ax-texture-slide-x'));
      return { tex: w.dataset.axTexture, P, sx, x: parseFloat(w.style.getPropertyValue('--ax-texture-x')), x0: parseFloat(w.style.left),
        left: Math.round(r.left), right: Math.round(r.right), starts: [0, 1].map(n => Math.round(r.left + (sx + n * P) * k)), slides: slides.map(s => Math.round(s.left)),
        ramp: cs.getPropertyValue('--ax-ramp-1').trim() }; }); })()`);
  const run = await texWins();
  const slideRamp = await js(`getComputedStyle(document.querySelector('slide#tex')).getPropertyValue('--ax-ramp-1').trim()`);
  check('kind css, a window per run: --ax-texture-period (slide, gap 40) and --ax-texture-slide-x give the left edge of each slide of the run',
    run.length === 1 && run[0].P === 1960 && run[0].sx === 0 && run[0].starts.join() === run[0].slides.join() && run[0].ramp === slideRamp && /^rgb/.test(slideRamp),
    JSON.stringify(run));
  // The slide pitch on the stage, for the skin.
  check('--ax-slide-period on the stage: the slide pitch with the deck gap (1960px)', (await cssVar('--ax-slide-period', '.ax-stage')) === '1960px',
    await cssVar('--ax-slide-period', '.ax-stage'));
  // own/window.css does not name --ax-texture-x: the engine leaves it unset
  // (each write restyles a window). With a sheet that names it (a rule
  // added here), it is written, continuous across the windows of a run.
  await js(`window.alexplain.setSkin('own/window.css')`); await sleep(200);
  const bare = await texWins();
  check('window slide, no stylesheet names --ax-texture-x: the engine does not write it on the windows',
    bare.length === 2 && bare.every(w => w.x === null || Number.isNaN(w.x)), JSON.stringify(bare.map(w => w.x)));
  await js(`(document.head.insertAdjacentHTML('beforeend', '<style id="names-x">.ax-texture-css { --names-x: var(--ax-texture-x); }</style>'), true)`);
  await js(`window.alexplain.setSkin('own/hooks.css')`); await sleep(150);
  await js(`window.alexplain.setSkin('own/window.css')`); await sleep(200);
  const per = await texWins();
  // Written on the windows on screen: both, halfway to the next slide.
  await midway(() => goId('tex2'), (await deckSpeed()) / 2);
  const both = await texWins();
  await thaw();
  await goId('tex'); await settle(); await sleep(150);
  await js(`(document.getElementById('names-x').remove(), true)`);
  const disc = (await pixelAt(960, 180)).join(), discWant = await js(`getComputedStyle(document.querySelector('.ax-texture-css')).getPropertyValue('--ax-ramp-3').trim()`);
  check('window slide: one .ax-texture-css per slide of the run, meeting mid-gap, slide-x the half gap inside the run',
    per.length === 2 && per[0].sx === 0 && per[1].sx === 20 && per[0].right === per[1].left && per[0].starts[0] === per[0].slides[0] && per[1].starts[0] === per[1].slides[1]
    && per[0].P === 1960, JSON.stringify(per));
  check('window slide: --ax-texture-x continuous across the windows of the run (read halfway between the slides, both on screen)',
    both.length === 2 && both.every(w => Number.isFinite(w.x)) && Math.abs((both[0].x - both[1].x) - (both[1].x0 - both[0].x0)) < 0.02, JSON.stringify(both.map(w => [w.x, w.x0])));
  check('window slide: a pseudo-element sits on its slide (a disc at the top centre)', `rgb(${disc})` === (await rgbOf(discWant)), `${disc} ${discWant}`);
  await shot('skins-hooks-window-slide');
  await js(`window.alexplain.setSkin('own/grid.css')`); await sleep(200);
  const gridSp = await js(`(() => { const s = [...document.querySelectorAll('.ax-main > slide')]; return parseFloat(s[1].style.left) - parseFloat(s[0].style.left); })()`);
  check('--ax-snap: 24px with gap 40: the slide spacing 1968 (whole steps) instead of 1960', gridSp === 1968, String(gridSp));
  await js(`window.alexplain.setSkin('own/hooks.css')`); await sleep(200);
  await js('(sessionStorage.clear(), true)');
  const pageTex = () => js(`[...document.querySelectorAll('slide > .ax-print-texture.ax-texture-css')].map(t => { const cs = getComputedStyle(t);
    return cs.getPropertyValue('--ax-texture-slide-x').trim() + '/' + cs.getPropertyValue('--ax-texture-period').trim(); }).join()`);
  await openUrl(`${base}/tests/fixtures/skins/hooks.html?print`);
  const onPaper = await pageTex();
  check('kind css on paper: every page a window of its own, slide-x 0, the period as on screen', onPaper === '0px/1960px,0px/1960px', onPaper);
  check('--ax-slide-period on paper: the own length of the slide', (await cssVar('--ax-slide-period', '.ax-stage')) === '1920px', await cssVar('--ax-slide-period', '.ax-stage'));
  const hooksEditErr = errors.length;
  await openUrl(`${base}/tests/fixtures/skins/hooks.html?edit`);
  await waitEdit(); await sleep(200);
  drop(errors, hooksEditErr, /_alexplain\/edit|status of 404/);
  const inEdit = { tex: await pageTex(), demo: await js(`document.querySelector('slide#demo').hasAttribute('data-ax-demo-only')`) };
  check('kind css in ?edit cells: slide-x 0, the period; the demo-only slide marked', inEdit.tex === '0px/1960px,0px/1960px' && inEdit.demo, JSON.stringify(inEdit));

  // ?edit: the Skin select previews, Write to deck writes <deck skin> (live),
  // undo writes the old value back; slate removes the attribute. On a copy of
  // the fixture (the writable details in edit-writable).
  const ownDir = join(tmpdir(), 'alexplain-skins-' + process.pid);
  extraDirs.push(ownDir);
  await cp(join(REPO, 'tests', 'fixtures', 'skins'), join(ownDir, 'tests', 'fixtures', 'skins'), { recursive: true });
  await cp(join(REPO, 'engine'), join(ownDir, 'engine'), { recursive: true, filter: f => !f.includes('__pycache__') });
  const srv = await serveCopy(ownDir);
  if (srv.py) extraServers.push(srv.py);
  if (!srv.port) { console.log('skip skins in ?edit: python not found or the serve.py server did not start'); return; }
  await openUrl(`http://127.0.0.1:${srv.port}/tests/fixtures/skins/index.html?edit`);
  await waitEdit(); await sleep(200);
  const E = 'window.alexplain.edit';
  const idle = () => js(`${E}.idle.then(() => true)`);
  // The last match: the comment above the deck names <deck skin> too.
  const deckTag = async () => [...(await readFile(join(ownDir, 'tests', 'fixtures', 'skins', 'index.html'), 'utf8')).matchAll(/<deck\b[^>]*>/g)].at(-1)[0];
  const sel = () => js(`(() => { const f = document.querySelector('#ax-edit-f-skin');
    return { value: f.value, opts: [...f.options].map(o => o.value + '=' + o.textContent).join('|'), off: f.disabled }; })()`);
  // The select previews (wait for the skin in force), Write to deck writes (wait for the queue).
  const choose = pickSkin;
  const writeSkin = async () => { await js(`document.querySelector('#ax-edit-w-skin').click()`); await idle(); };
  const undoSkin = async v => { await js(`${E}.undo()`); await idle(); await waitFor(`window.alexplain.skin === ${JSON.stringify(v)} && document.querySelector('#ax-edit-f-skin').value === ${JSON.stringify(v)}`, `undo to ${v}`); };
  const state = async () => ({ tag: await deckTag(), skin: await js('window.alexplain.skin'), link: (await linkInfo()).n, sel: (await sel()).value, accent: (await colours()).accent,
    write: await js(`!document.querySelector('#ax-edit-w-skin').disabled`) });
  const s0 = await sel();
  check('?edit Skin select: the shipped skins, slate first, plus the deck\'s own path as an extra option, selected', s0.value === 'own/skin.css' && !s0.off
    && s0.opts.startsWith('slate=slate|') && s0.opts.includes('|fjord=fjord|') && s0.opts.includes('own/skin.css=own: own/skin.css'), JSON.stringify(s0));
  await choose('fjord');
  const w0 = await state();
  check('?edit Skin select: fjord is a preview only (applied live, the file keeps the path, Write to deck on)', /\sskin="own\/skin\.css"/.test(w0.tag)
    && w0.skin === 'fjord' && w0.link === 1 && w0.sel === 'fjord' && w0.write, JSON.stringify(w0));
  await writeSkin();
  const w1 = await state();
  check('?edit Write to deck: writes skin="fjord", the view stays fjord, the button goes off', /\sskin="fjord"/.test(w1.tag) && w1.skin === 'fjord' && w1.link === 1 && w1.sel === 'fjord'
    && !w1.write, JSON.stringify(w1));
  await js('window.scrollTo(0, 0)'); await sleep(100);
  await shot('skins-edit-fjord');
  await undoSkin('own/skin.css');
  const w2 = await state();
  check('?edit Write to deck: undo writes the path back and applies it', /\sskin="own\/skin\.css"/.test(w2.tag) && w2.skin === 'own/skin.css' && w2.link === 1
    && w2.sel === 'own/skin.css' && w2.accent === own.accent && !w2.write, JSON.stringify(w2));
  await choose('slate');
  await writeSkin();
  const w3 = await state();
  check('?edit Write to deck: slate removes the attribute, the link goes', !/\sskin=/.test(w3.tag) && w3.skin === 'slate' && w3.link === 0 && w3.sel === 'slate',
    JSON.stringify(w3));
  await undoSkin('own/skin.css');
  const w4 = await state();
  check('?edit Write to deck: undo brings the path back', /\sskin="own\/skin\.css"/.test(w4.tag) && w4.skin === 'own/skin.css' && w4.sel === 'own/skin.css', JSON.stringify(w4));
  // Shift+T in ?edit: previews the next skin (own/skin.css, then slate of the
  // default cycle), writes nothing; the select follows the view, T stays the theme.
  const th0 = await js('window.alexplain.theme');
  await keyT('T', SHIFT);
  await waitFor(`window.alexplain.skin === 'slate' && document.querySelector('#ax-edit-f-skin').value === 'slate'`, 'Shift+T to slate');
  const e1 = await state();
  check('?edit Shift+T: the next skin as a preview, the select shows it, the file unchanged, Write to deck on, the theme stays',
    e1.skin === 'slate' && e1.sel === 'slate' && e1.write && /\sskin="own\/skin\.css"/.test(e1.tag) && (await js('window.alexplain.theme')) === th0, JSON.stringify(e1));
  // A write after that wins, on a reload too.
  await choose('fjord');
  await writeSkin();
  await openUrl(`http://127.0.0.1:${srv.port}/tests/fixtures/skins/index.html?edit`);
  await waitEdit();
  const e2 = await state();
  check('?edit: after Shift+T, Write to deck wins, also after a reload', e2.skin === 'fjord' && e2.sel === 'fjord' && /\sskin="fjord"/.test(e2.tag) && !e2.write,
    JSON.stringify(e2));
  await openUrl(`http://127.0.0.1:${srv.port}/tests/fixtures/skins/index.html`);
  check('talk view after that: fjord from the file (the stored skin of before no longer counts)', (await js('window.alexplain.skin')) === 'fjord');
});

section('skin-textures', async () => {
  // Section textures of two shipped skins drawn in CSS (tour, chapter and
  // chapter-2: a run of two textured slides). glass: one window per run, the
  // streaks (::before) drift by a transform with --ax-texture-x, the sheets
  // (::after) stand still on a layer of their own, the title zone is free of
  // both. soft: one window per slide (window slide), its well and pillow
  // centred on the slide, the well 150 px inside the slide edge, the pillow
  // 400 px high and raised. deco: the sun disc on bare title slides only.
  // blueprint: the neutral sheet's mask (-webkit-mask next to mask with
  // var(), which Chrome leaves empty in cssText) gets --ax-texture-x.
  const hidePseudo = on => js(`(() => { let s = document.getElementById('ax-check-nopseudo');
    if (!s) { s = document.createElement('style'); s.id = 'ax-check-nopseudo'; document.head.append(s); }
    s.textContent = 'slide > :is(h1, h2, p) { color: transparent !important; }'
      + (${on} ? ' .ax-texture-css::before, .ax-texture-css::after { visibility: hidden !important; }' : '');
    return true; })()`);
  await openUrl(`${base}/examples/tour/index.html?skin=glass-dark`);
  await goId('chapter'); await settle(); await sleep(200);
  const g = await js(`(() => { const w = [...document.querySelectorAll('.ax-texture-windows > .ax-texture-css')];
    const c = document.getElementById('chapter').getBoundingClientRect(), mid = c.left + c.width / 2;
    const one = w.find(n => { const r = n.getBoundingClientRect(); return r.left <= mid && r.right >= mid; }) || w[0], cs = getComputedStyle(one), b = getComputedStyle(one, '::before'), a = getComputedStyle(one, '::after');
    const x = parseFloat(one.style.getPropertyValue('--ax-texture-x')), m = ((x % 2400) + 2400) % 2400 - 2400;
    return { n: w.length, bx: new DOMMatrix(b.transform).e, want: m, aT: a.transform, aWill: a.willChange, bWill: b.willChange,
      run: one.getBoundingClientRect().width > 3000 }; })()`);
  check('glass texture: one window for the run of two, the streaks moved by a transform with --ax-texture-x, the sheets still on a layer of their own',
    g.n >= 1 && g.run && Math.abs(g.bx - g.want) < 1 && g.aT === 'none' && g.aWill === 'transform' && g.bWill === 'transform', JSON.stringify(g));
  await hidePseudo(false); await sleep(100);
  const withP = [await pixelAt(120, 540), await pixelAt(1800, 560), await pixelAt(120, 230)];
  await hidePseudo(true); await sleep(100);
  const noP = [await pixelAt(120, 540), await pixelAt(1800, 560), await pixelAt(120, 230)];
  await hidePseudo(false);
  check('glass texture: the title zone shows the ground only, the band above it the sheets',
    withP[0].join() === noP[0].join() && withP[1].join() === noP[1].join() && withP[2].join() !== noP[2].join(), JSON.stringify([withP, noP]));
  await shot('skin-tex-glass-chapter');
  await openUrl(`${base}/examples/tour/index.html?skin=soft-dark`);
  await goId('chapter'); await settle(); await sleep(200);
  const s = await js(`(() => { const ids = ['chapter', 'chapter-2'], sl = ids.map(id => document.getElementById(id).getBoundingClientRect());
    const k = sl[0].width / 1920;
    const over = r => sl.map(q => r.left <= q.left + q.width / 2 && r.right >= q.left + q.width / 2).some(Boolean);
    const w = [...document.querySelectorAll('.ax-texture-windows > .ax-texture-css')].filter(n => over(n.getBoundingClientRect())).map(n => {
      const r = n.getBoundingClientRect(), out = {};
      for (const p of ['::before', '::after']) { const c = getComputedStyle(n, p); out[p] = [r.left + parseFloat(c.left) * k, parseFloat(c.width) * k, parseFloat(c.height) * k]; }
      return out; });
    return { n: w.length, mid: w.slice(0, 2).map((o, i) => Object.values(o).map(([l, wd]) => Math.round(l + wd / 2 - (sl[i].left + sl[i].width / 2)))),
      inset: Math.round((w[0]['::before'][0] - sl[0].left) / k), h: Math.round(w[0]['::after'][2] / k) }; })()`);
  check('soft texture: one window per textured slide, well and pillow centred on their slide, the well 150 px in from the slide edge, the pillow 400 px high',
    s.n >= 2 && s.mid.flat().every(v => Math.abs(v) <= 1) && s.inset === 150 && s.h === 400, JSON.stringify(s));
  await shot('skin-tex-soft-chapter');
  // soft: three levels across the middle of the slide (text hidden): the pillow's face, the
  // well beside it, the surface outside the well.
  await hidePseudo(false); await sleep(100);
  const at = await js(`(() => { const r = document.getElementById('chapter').getBoundingClientRect(); return [r.left, r.top, r.width / 1920]; })()`);
  const lv = [await pixelAt(at[0] + 320 * at[2], at[1] + 520 * at[2]), await pixelAt(at[0] + 195 * at[2], at[1] + 520 * at[2]), await pixelAt(at[0] + 100 * at[2], at[1] + 520 * at[2])];
  await js(`(document.getElementById('ax-check-nopseudo').remove(), true)`);
  check('soft texture: pillow, well and surface differ', new Set(lv.map(c => c.join())).size === 3, JSON.stringify(lv));
  // blueprint: the neutral sheet is drawn through its mask (the window has
  // --ax-texture-x); blueprint dark gives chapters the neutral ramp.
  await openUrl(`${base}/examples/tour/index.html?skin=blueprint-dark`);
  await goId('chapter'); await settle(); await sleep(200);
  // The neutral window on screen (others further on keep no origin until they come in).
  const bp = await js(`[...document.querySelectorAll('.ax-texture-windows > .ax-texture-css[data-ax-texture="neutral"]')]
    .map(n => ({ x: n.style.getPropertyValue('--ax-texture-x'), mask: getComputedStyle(n, '::before').maskImage.slice(0, 20) }))`);
  check('blueprint texture: the neutral sheet on screen has --ax-texture-x and its mask (a mask shorthand Chrome cannot write back counts as naming it)',
    bp.some(w => /px$/.test(w.x) && w.mask !== 'none'), JSON.stringify(bp));
  // deco: the sun disc only on bare title slides (::after with the --ax-deco-fan mask), none on a plain slide;
  // on paper it joins the frame's mask of that page.
  const disc = id => js(`(() => { const c = getComputedStyle(document.getElementById('${id}'), '::after');
    return c.content !== 'none' && /viewBox='0 0 260 80'/.test(c.maskImage || c.webkitMaskImage); })()`);
  await openUrl(`${base}/examples/tour/index.html?skin=deco-dark#title`); await settle(); await sleep(200);
  check('deco: the sun disc on the title slide (type="title"), not on a plain or a section slide',
    (await disc('title')) && !(await disc('texture')) && !(await disc('chapter')));
  await shot('skin-deco-title');
  await openUrl(`${base}/examples/tour/index.html?skin=deco-light&print`); await sleep(300);
  check('deco ?print: the title page has frame and disc in one mask, a plain page the frame only',
    (await disc('title')) && !(await disc('texture')) && (await js(`getComputedStyle(document.getElementById('texture'), '::after').content`)) !== 'none');
});

section('turn', async () => {
  // The skin's default transition and the mark of a slide change
  // (engine/core/turn.js, deck.js): tests/fixtures/skins/turn.html with
  // own/turn.css, cut by default in dark with a 50 ms wait and a 220 ms hold,
  // travel in light. A sampler in the page logs every frame for ms after
  // the action: [t, <html data-ax-turn>, marked slides id:phase:ms, root
  // --ax-turn-ms, --ax-turn-seed, camera x, moving]. ride: for a travel or
  // stay, whose mark ends with the camera (a tween on performance.now): the
  // clock is held (CLOCK) and moved on by exactly 16 ms per frame, so the
  // times are those of the ride, however late frames come under load (a
  // hitch near the end made a wall-clock ride look 150 ms long). Not for
  // cuts: their wait and hold are timers, which keep wall-clock time.
  const record = async (action, ms, ride = false) => {
    if (ride) await js(CLOCK);
    return js(`new Promise(done => {
    const ride = ${ride};
    if (ride) __axFreeze();
    const log = [], t0 = performance.now(), r = document.documentElement;
    const main = document.querySelector('.ax-main');
    const f = () => {
      log.push([Math.round(performance.now() - t0), r.dataset.axTurn || '',
        [...document.querySelectorAll('slide[data-ax-turn]')].map(s => s.id + ':' + s.dataset.axTurn + ':' + s.style.getPropertyValue('--ax-turn-ms')).join(' '),
        r.style.getPropertyValue('--ax-turn-ms'), r.style.getPropertyValue('--ax-turn-seed'),
        Math.round(new DOMMatrix(getComputedStyle(main).transform).e), window.alexplain.moving]);
      if (performance.now() - t0 < ${ms}) { if (ride) __axStep(16); requestAnimationFrame(f); } else { if (ride) __axThaw(); done(log); }
    };
    f();
    ${action};
    f();
  })`);
  };
  const marks = log => [...new Set(log.map(e => e[1] + ' | ' + e[2]).filter(s => s !== ' | '))];
  const lastMarked = log => Math.max(-1, ...log.filter(e => e[1] || e[2]).map(e => e[0]));
  const bare = () => js(`!document.documentElement.dataset.axTurn && !document.querySelector('slide[data-ax-turn]')
    && !document.documentElement.style.getPropertyValue('--ax-turn-ms') && ![...document.querySelectorAll('slide')].some(s => s.style.getPropertyValue('--ax-turn-ms'))`);
  const hooks = () => js('window.__skinHooks.filter(e => e.startsWith("slide")).slice(-1)[0] || ""');
  const fixture = (q = '', hash = '#one') => openUrl(`${base}/tests/fixtures/skins/turn.html${q}${hash}`);
  const step = async (to, ms = 600, ride = false) => { await sleep(400); return record(`window.alexplain.go(${await idx(to)})`, ms, ride); };

  await fixture();
  // A cut by default: first the old picture (out, 50 ms, the camera still on
  // it), then the new one (in, 220 ms), then nothing.
  const x0 = await tx('.ax-main');
  const c1 = await step('two');
  const m1 = marks(c1);
  const cutAt = c1.find(e => e[5] !== x0)?.[0] ?? -1;
  check('turn: the skin\'s --ax-transition: cut is the default (one -> two): out, then in, then no mark',
    m1.join(' / ') === 'cut forward | one:out:50ms / cut forward | two:in:220ms' && (await hooks()) === 'slide 1 cut', JSON.stringify([m1, await hooks()]));
  check('turn: the camera waits for --ax-turn-out (cuts at 40..120 ms, in one frame)', cutAt >= 40 && cutAt <= 120
    && c1.filter(e => e[5] !== x0 && e[5] !== c1.at(-1)[5]).length === 0, JSON.stringify(c1.map(e => [e[0], e[5]])));
  const rootMs = [...new Set(c1.filter(e => e[1]).map(e => e[3]))], seeds = [...new Set(c1.filter(e => e[1]).map(e => e[4]))];
  check('turn: <html> has --ax-turn-ms (wait + hold) and one --ax-turn-seed in 0..1 for the change', rootMs.join() === '270ms'
    && seeds.length === 1 && Number(seeds[0]) >= 0 && Number(seeds[0]) < 1, JSON.stringify([rootMs, seeds]));
  const end1 = lastMarked(c1);
  check('turn: the mark lasts wait + hold (about 270 ms) and moving says so', end1 >= 240 && end1 <= 380
    && c1.filter(e => e[0] > end1 + 20).every(e => !e[6]) && c1.filter(e => e[1]).every(e => e[6]) && await bare(), `ends ${end1}`);
  const ani = await js(`(() => { const a = document.querySelector('slide#two').getAnimations({ subtree: true }); return a.length; })()`);
  check('turn: the skin\'s keyframe animations are gone with the mark', ani === 0, String(ani));

  // The slide attribute wins over the skin; morph pairs stay; a title pair alone follows the skin.
  // Wall clock here: the fixture's 220 ms hold is a timer, the mark ends only
  // when it has run too (with the held clock frames may come faster than that).
  const c2 = await step('travel', 1700);
  check('turn: transition="travel" on the slide wins: the camera travels, marked "travel forward" for the whole ride',
    marks(c2)[0] === 'travel forward | two:out:1200ms travel:in:1200ms' && (await hooks()) === 'slide 2 travel'
    && new Set(c2.map(e => e[5])).size > 5 && Math.abs(lastMarked(c2) - 1200) < 150, JSON.stringify([marks(c2), lastMarked(c2)]));
  const c3 = await step('box-a');
  check('turn: back to the skin\'s default after it (travel -> box-a is a cut)', (await hooks()) === 'slide 3 cut' && marks(c3).length === 2, JSON.stringify(marks(c3)));
  const c4 = await step('box-b', 1700);
  check('turn: morph pairs stay, the skin\'s cut does not throw the morph away', (await hooks()) === 'slide 4 stay'
    && marks(c4)[0]?.startsWith('stay forward | ') && c4.some(e => e[6]), JSON.stringify(marks(c4)));
  check('turn: the morph cleaned up afterwards', (await js(clean)) === '0 0 0', await js(clean));
  await step('lone-a');
  await step('lone-b');
  check('turn: a lone title pair follows the skin (cut)', (await hooks()) === 'slide 6 cut');
  // Backwards.
  const c5 = await step('lone-a');
  check('turn: a step back is marked "cut back"', marks(c5)[0]?.startsWith('cut back | lone-b:out'), JSON.stringify(marks(c5)));

  // Jumps: hash and number + Enter. The old slide stays up during the wait
  // although the jump put it out of range (.ax-far).
  const c6 = await step('lone-a', 10);   // already there: nothing happens
  check('turn: go to the current slide marks nothing', marks(c6).length === 0);
  await sleep(400);
  const c7 = await record(`location.hash = '#one'`, 600);
  const farOut = await js(`document.querySelector('slide#lone-a').classList.contains('ax-far')`);
  check('turn: a jump by hash is marked "cut jump", out then in, and ends clean', marks(c7).join(' / ') === 'cut jump | lone-a:out:50ms / cut jump | one:in:220ms'
    && farOut && await bare(), JSON.stringify(marks(c7)));
  await sleep(400);
  await key('9');
  const c8 = await record(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))`, 600);
  check('turn: number + Enter (one -> 9) is a marked jump', marks(c8)[0]?.startsWith('cut jump | one:out') && (await js('window.alexplain.index')) === 8 && await bare(),
    JSON.stringify(marks(c8)));

  // Interrupted: a second change during the wait cuts the first at once and
  // has no wait of its own (and comes too soon to be marked: key repeat).
  await js(`window.alexplain.go(0)`); await settle(); await sleep(400);
  const c9 = await record(`window.alexplain.go(1); setTimeout(() => window.alexplain.go(0), 20)`, 600);
  check('turn: a change during the wait: the first cut is made at once, the second runs unmarked, nothing left behind',
    marks(c9).join(' / ') === 'cut forward | one:out:50ms' && (await js('window.alexplain.index')) === 0 && await bare()
    && c9.at(-1)[5] === -(await js(`parseFloat(document.querySelector('slide#one').style.left)`)), JSON.stringify([marks(c9), c9.at(-1)]));
  // Key repeat: eight arrows 30 ms apart; only the first change is marked
  // (MIN_GAP), the camera ends on the last slide, nothing left behind.
  await js(`window.alexplain.go(0)`); await settle(); await sleep(400);
  const c10 = await record(`(() => { let n = 0; const id = setInterval(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); if (++n === 8) clearInterval(id); }, 30); })()`, 900);
  const starts = c10.filter((e, k) => e[1] && (k === 0 || c10[k - 1][1] !== e[1] || c10[k - 1][4] !== e[4])).length;
  check('turn: key repeat (8 steps in 240 ms): at most one marked change, lands on slide 9, nothing left behind',
    starts <= 1 && (await js('window.alexplain.index')) === 8 && await bare(), JSON.stringify([starts, marks(c10)]));
  // A step after a pause is marked again.
  await sleep(400);
  const c11 = await record(`window.alexplain.prev()`, 600);
  check('turn: after a pause the next change is marked again', marks(c11).length === 2, JSON.stringify(marks(c11)));
  await shot('turn-dark-last');

  // Theme switch: light has no --ax-transition, so travel; no hold, so the
  // mark lasts exactly the ride. Read anew on T.
  await themeTo('light'); await sleep(300);
  await js(`window.alexplain.go(0)`); await settle();
  const c12 = await step('two', 1700, true);
  check('turn: after T the light block applies: travel, marked for the ride only', (await hooks()) === 'slide 1 travel'
    && marks(c12)[0] === 'travel forward | one:out:1200ms two:in:1200ms' && Math.abs(lastMarked(c12) - 1200) < 150 && await bare(),
    JSON.stringify([marks(c12), lastMarked(c12)]));
  await themeTo('dark'); await sleep(300);
  await js(`window.alexplain.go(0)`); await settle();
  await step('two');
  check('turn: and back to dark: cut again', (await hooks()) === 'slide 1 cut');

  // Reduced motion: never a mark, no wait, the cut is immediate.
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await fixture();
  const r1 = await step('two');
  const r2 = await step('travel', 1700);
  check('turn: reduced motion: no mark at all (cut and travel), the cut without wait', marks(r1).length === 0 && marks(r2).length === 0
    && r1[1]?.[5] !== r1[0][5] && !r1.some(e => e[0] > 30 && e[6]), JSON.stringify([marks(r1), r1.slice(0, 3)]));
  await cdp('Emulation.setEmulatedMedia', { features: [] });

  // Print and ?edit: never.
  await openUrl(`${base}/tests/fixtures/skins/turn.html?print`);
  const p1 = await record(`window.alexplain.go(1)`, 400);
  check('turn: ?print: no mark', marks(p1).length === 0 && await bare(), JSON.stringify(marks(p1)));
  const editErrFrom = errors.length;
  await openUrl(`${base}/tests/fixtures/skins/turn.html?edit`);
  await waitEdit(); await sleep(200);
  for (let i = errors.length - 1; i >= editErrFrom; i--) if (/_alexplain\/edit|status of 404/.test(errors[i])) errors.splice(i, 1);
  const e1 = await record(`window.alexplain.go(1)`, 400);
  check('turn: ?edit: no mark', marks(e1).length === 0 && await bare(), JSON.stringify(marks(e1)));

  // The tour without a skin: as before. Travel marked for exactly the ride
  // (moving ends with the camera), a jump is an unmarked cut, and the
  // engine's own CSS has no rule for the mark.
  await open('tour');
  await js(`window.alexplain.go(1)`); await settle(); await sleep(400);
  const t1 = await record(`window.alexplain.next()`, 1600, true);
  // The camera settles in the frame the mark goes: moving is not held up by it.
  const markEnd = t1.findIndex((e, k) => k > 1 && !e[1] && !e[2]), movEnd = t1.findIndex((e, k) => k > 1 && !e[6]);
  check('tour: a travel is marked for the ride only, the mark goes in the frame the camera settles (no extra time)',
    marks(t1)[0]?.startsWith('travel forward | ') && Math.abs(lastMarked(t1) - 1200) < 150 && movEnd > 0 && markEnd === movEnd,
    JSON.stringify([marks(t1), lastMarked(t1), markEnd, movEnd]));
  await sleep(400);
  const t2 = await record(`window.alexplain.go(20)`, 400);
  check('tour: a jump without the skin\'s hold is not marked, cut in the same frame', marks(t2).length === 0 && !t2.slice(2).some(e => e[6]),
    JSON.stringify(marks(t2)));
  const cssRule = await js(`fetch('/engine/alexplain.css').then(r => r.text()).then(t => /data-ax-turn|--ax-turn/.test(t.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '')))`);
  check('engine CSS has no rule for the mark (the default path looks as before)', !cssRule);
});

section('edit', async () => {
  await mockPlay();
  // ?edit, the slide overview (engine/edit.js) on the tour, served read-only
  // by the static server above (edit-writable: the same through template/serve.py).
  const editErrFrom = errors.length;
  const tourUrl = `${base}/examples/tour/index.html`;

  // Every frame of an ?edit page load is sampled: the stage must stay hidden
  // until grid and panel are there (no flash of the single slide view).
  const REC = `if (location.search.includes('edit')) {
    window.__axFrames = [];
    const tick = () => {
      const st = document.querySelector('.ax-stage');
      if (st) {
        const panel = document.querySelector('.ax-edit-panel');
        const shown = [...document.querySelectorAll('deck > *')].some(n => { const cs = getComputedStyle(n);
          return cs.visibility !== 'hidden' && cs.display !== 'none'; });
        window.__axFrames.push(!shown ? 'hidden' : document.documentElement.classList.contains('ax-print') && panel
          && getComputedStyle(panel).visibility !== 'hidden' ? 'grid' : 'single');
      }
      if (window.__axFrames.length < 900 && window.__axFrames.at(-1) !== 'grid') requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }`;
  const { identifier: recId } = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: REC });
  const frames = () => js(`(() => { const f = window.__axFrames || []; return { single: f.filter(x => x === 'single').length, n: f.length, last: f.at(-1) }; })()`);
  await cdp('Page.navigate', { url: tourUrl + '?edit#chapter' });
  for (let i = 0; i < 200; i++) { if (await js('!!window.alexplain').catch(() => false)) break; await sleep(10); }
  const early = await js(`(() => ({ loading: document.documentElement.classList.contains('ax-edit-loading'), edit: !!window.alexplain.edit,
    vis: [...document.querySelectorAll('deck > *')].every(n => getComputedStyle(n).visibility === 'hidden') ? 'hidden' : 'visible' }))()`);
  await shot('edit-loading');
  check('?edit: right after loading the stage is hidden until the grid is built', early.edit || (early.loading && early.vis === 'hidden'), JSON.stringify(early));
  const writable = await waitEdit();
  await sleep(300);
  const f0 = await frames();
  check('?edit: no frame shows the single slide view before the grid', f0.single === 0 && f0.last === 'grid', JSON.stringify(f0));
  check('?edit: selected slide from the hash is scrolled into view', await js(`(() => { const s = document.querySelector('slide.ax-edit-selected');
    const r = s?.getBoundingClientRect(); return s?.id === 'chapter' && r.top >= -1 && r.bottom <= innerHeight + 1; })()`),
    await js(`JSON.stringify([document.querySelector('slide.ax-edit-selected')?.id, document.querySelector('slide.ax-edit-selected')?.getBoundingClientRect(), scrollY, innerHeight])`));
  check('?edit: html.ax-edit set', await js(`document.documentElement.classList.contains('ax-edit')`));
  check('?edit: no corner menu in the overview', await js(`!document.querySelector('.ax-menu')`));
  const grid = await js(`(() => { const r = [...document.querySelectorAll('slide')].map(s => s.getBoundingClientRect());
    return { n: r.length, rows: new Set(r.map(b => Math.round(b.top))).size, ok: r.every(b => b.width > 0 && b.height > 0 && b.width < 1920) }; })()`);
  check(`?edit: ${TOUR} slides in a grid of cells`, grid.n === TOUR && grid.rows > 1 && grid.ok, JSON.stringify(grid));
  check('?edit: static server is read-only, panel says so', writable === false && await js('window.alexplain.edit.writable') === false
    && (await js(`document.querySelector('.ax-edit-panel').textContent`)).includes('Read-only'));
  const chains = await js('JSON.stringify(window.alexplain.edit.chains)');
  check('?edit: chains morph-a..morph-travel and triangle..line', chains.includes('{"from":13,"to":15}') && chains.includes('{"from":17,"to":23}'), chains);
  // Chains as brackets: one piece per row a chain runs through, under its
  // cells (between a cell and the badges of the next row), no coloured frame.
  const bracketCheck = `(() => { const E = window.alexplain.edit, cells = [...document.querySelectorAll('.ax-main > slide')];
    const rs = cells.map(s => s.getBoundingClientRect());
    let want = 0, bad = [];
    E.chains.forEach((ch, c) => {
      const tops = [...new Set(rs.slice(ch.from, ch.to + 1).map(r => Math.round(r.top)))];
      want += tops.length;
      const pieces = [...document.querySelectorAll('.ax-edit-bracket[data-ax-chain="' + c + '"]')].map(b => b.getBoundingClientRect());
      if (pieces.length !== tops.length) bad.push(c + ':count');
      pieces.forEach((b, k) => {
        const run = rs.slice(ch.from, ch.to + 1).filter(r => Math.round(r.top) === tops[k]);
        const left = Math.min(...run.map(r => r.left)), right = Math.max(...run.map(r => r.right)), bottom = Math.max(...run.map(r => r.bottom));
        if (Math.abs(b.left - left) > 1 || Math.abs(b.right - right) > 1 || b.top < bottom + 2 || b.bottom > bottom + 20) bad.push(c + ':' + k);
      });
    });
    const outline = getComputedStyle(cells[E.chains[0].from + 1]).outlineColor;
    const plain = getComputedStyle(cells.find((_, i) => !E.chains.some(c => c.from <= i && i <= c.to) && !cells[i].classList.contains('ax-edit-selected'))).outlineColor;
    return { want, have: document.querySelectorAll('.ax-edit-bracket').length, bad, sameOutline: outline === plain }; })()`;
  const br = await js(bracketCheck);
  check('?edit: every chain gets a bracket under its cells, one piece per row, no coloured frame', br.want > 0 && br.have === br.want
    && br.bad.length === 0 && br.sameOutline, JSON.stringify(br));
  await key('-'); await sleep(100);
  const br2 = await js(bracketCheck);
  await key('0'); await sleep(100);
  check('?edit: the brackets follow the zoom', br2.have === br2.want && br2.bad.length === 0, JSON.stringify(br2));
  // A title-only link onto a slide outside every chain (a chained slide shows its chain frame instead
  // of the mark, as half-circle -> row-nature, where row-nature starts the chain to row-culture).
  const titleLink = await js(`(() => { const E = window.alexplain.edit;
    return E.links.findIndex((l, i) => l.pairs > 0 && l.camera === 0 && !E.chains.some(c => c.from <= i + 1 && i + 1 <= c.to)); })()`);
  if (titleLink < 0) console.log('skip ?edit: title-only link mark (the tour has no title-only morph onto a slide outside a chain)');
  else check('?edit: title-only link gets the thin mark, no chain', await js(`(() => { const s = document.querySelectorAll('slide')[${titleLink + 1}];
    return !!s.querySelector('.ax-edit-link') && !s.classList.contains('ax-edit-chained'); })()`), `link ${titleLink}`);
  check('?edit: badge of slide 16 shows the transition', (await js(`document.querySelectorAll('slide')[15].querySelector('.ax-edit-badge').textContent`)).includes('travel'));
  const breaks = await js('window.alexplain.edit.plan({ from: 14, to: 14 }, 10).breaks.length');
  check('?edit: moving morph-b alone breaks 2 morphs', breaks === 2, `breaks=${breaks}`);
  await js('window.scrollTo(0, 0)'); await sleep(100);
  await shot('edit-overview');

  // The inspector panel, read-only: four sections, every control off, the
  // deck's values shown, a tooltip on hover, KEYS closed and remembered.
  const ro = await js(`(() => { const p = document.querySelector('.ax-edit-panel');
    const ctl = [...p.querySelectorAll('input:not([type=range]), button')];
    const src = p.querySelector('textarea.ax-edit-src');
    return { secs: [...p.querySelectorAll(':scope > details.ax-edit-sec')].map(d => d.dataset.axSec + (d.open ? '+' : '-')).join(),
      n: ctl.length, off: ctl.every(c => c.disabled), src: !!src && src.readOnly,
      state: p.querySelector('.ax-edit-state')?.textContent, kind: p.querySelector('.ax-edit-state')?.dataset.kind,
      width: Math.round(p.getBoundingClientRect().width),
      inputs: p.querySelectorAll('input[data-ax-theme]').length,
      skin: p.querySelector('#ax-edit-f-skin')?.value, skins: [...(p.querySelector('#ax-edit-f-skin')?.options || [])].map(o => o.value).join(' '),
      footer: p.querySelector('#ax-edit-f-footer').value, progress: p.querySelector('#ax-edit-f-progress').checked,
      slide: p.querySelector('details[data-ax-sec="slide"] > summary').textContent,
      handle: document.querySelectorAll('.ax-edit-handle').length }; })()`);
  check('?edit panel: deck, slide, source open, keys closed; 400 px wide', ro.secs === 'deck+,slide+,source+,keys-' && ro.width === 400, JSON.stringify(ro));
  check('?edit panel: read-only, every control disabled, the source read-only, the warn line', ro.n > 15 && ro.off && ro.src
    && ro.state === 'Read-only: editing needs serve.py' && ro.kind === 'warn', JSON.stringify(ro));
  check('?edit panel: deck values from the page (no theme checkboxes, skin riso-dark, footer, progress), slide header', ro.inputs === 0
    && ro.skin === 'riso-dark' && ro.skins.startsWith('slate aurora')
    && ro.footer === 'alexplain · Tour | {n} / {total}' && ro.progress && ro.slide.startsWith('Slide ') && ro.slide.includes('#chapter'), JSON.stringify(ro));
  // The Skin select is a preview, so it works read-only too; Write to deck
  // stays off. Inside the panel (not cut off), also 1000 px high.
  const skinRow = () => js(`(() => { const p = document.querySelector('.ax-edit-panel'), f = p.querySelector('#ax-edit-f-skin'),
    b = p.querySelector('#ax-edit-w-skin'), n = p.querySelector('.ax-edit-skin-file'), pr = p.getBoundingClientRect(), br = b.getBoundingClientRect();
    return { sel: f.value, selOff: f.disabled, btnOff: b.disabled, label: b.textContent, note: n.hidden ? null : n.textContent, skin: window.alexplain.skin,
      inside: br.left >= pr.left + 8 && br.right <= pr.left + p.clientWidth - 8 && br.width >= b.scrollWidth && br.height > 10,
      noWrap: br.height < 30 }; })()`);
  const rs0 = await skinRow();
  check('?edit read-only Skin row: the select on, showing riso; Write to deck off and inside the panel, no file note', rs0.sel === 'riso-dark' && !rs0.selOff
    && rs0.btnOff && rs0.label === 'Write to deck' && rs0.note === null && rs0.inside && rs0.noWrap, JSON.stringify(rs0));
  await pickSkin('brutal-dark');
  const view0 = await js('[innerWidth, innerHeight]');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1000, deviceScaleFactor: 1, mobile: false });
  await waitFor(`innerHeight === 1000`, 'the window at 1000 px');
  const rs1 = await skinRow();
  check('?edit read-only Skin select: brutal previewed, the file skin riso named, Write to deck still off (read-only), not cut off at 1920 x 1000',
    rs1.skin === 'brutal-dark' && rs1.sel === 'brutal-dark' && rs1.btnOff && rs1.note === 'In the file: riso-dark' && rs1.inside && rs1.noWrap, JSON.stringify(rs1));
  // Back to the window of before (clearing the override can leave another width).
  await cdp('Emulation.setDeviceMetricsOverride', { width: view0[0], height: view0[1], deviceScaleFactor: 1, mobile: false });
  await waitFor(`innerHeight === ${view0[1]} && innerWidth === ${view0[0]}`, 'the window of before');
  await pickSkin('riso-dark');
  check('?edit read-only Skin select: back to riso, the file note gone', await js(`document.querySelector('.ax-edit-skin-file').hidden`));
  const tipOf = `document.querySelector('details[data-ax-sec="deck"] .ax-edit-info')`;
  const tip0 = await js(`getComputedStyle(${tipOf}.querySelector('.ax-edit-info-box')).visibility`);
  const ib = await js(`(() => { const r = ${tipOf}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: ib[0], y: ib[1] });
  await sleep(100);
  const tip1 = await js(`(() => { const b = ${tipOf}.querySelector('.ax-edit-info-box'), r = b.getBoundingClientRect();
    return { vis: getComputedStyle(b).visibility, left: r.left, text: b.textContent }; })()`);
  await shot('edit-panel-tooltip');
  check('?edit panel: an info icon shows its tooltip on hover, inside the panel', tip0 === 'hidden' && tip1.vis === 'visible'
    && tip1.left >= 1920 - 400 && tip1.text.includes('Write to deck'), JSON.stringify([tip0, tip1]));
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
  const ks = await js(`(() => { const r = document.querySelector('details[data-ax-sec="keys"] > summary').getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`);
  await click(ks[0], ks[1]); await sleep(100);
  const k1 = await js(`({ open: document.querySelector('details[data-ax-sec="keys"]').open, stored: localStorage.getItem('alexplain.edit.sec.keys'),
    focus: document.activeElement === document.body })`);
  await cdp('Page.navigate', { url: tourUrl + '?edit#chapter' });
  await waitEdit(); await sleep(200);
  const k2 = await js(`document.querySelector('details[data-ax-sec="keys"]').open`);
  check('?edit panel: a click opens KEYS (no focus taken), the state survives a reload', k1.open && k1.stored === '1' && k1.focus && k2 === true, JSON.stringify([k1, k2]));
  await js(`window.alexplain.edit.section('keys', false)`);
  await js('window.scrollTo(0, 0)'); await sleep(100);

  // The template chooser, read-only: its chevron sits on New after and is off
  // like every control; Shift+N and the API do not open it, the panel says why.
  {
    const tro = await js(`(() => { const b = document.querySelector('.ax-edit-btn-more'), n = document.querySelector('[data-ax-action="new"]');
      return { b: !!b, off: b?.disabled, pair: b?.parentNode === n?.parentNode && b?.previousElementSibling === n,
        svg: b?.children.length === 1 && b.firstElementChild.localName === 'svg', title: b?.title,
        keys: document.querySelector('.ax-edit-keys').textContent.includes('new slide from a template'),
        api: window.alexplain.edit.templates.map(t => t.id).join() }; })()`);
    check('chooser read-only: the chevron (svg) next to New after, disabled; Shift+N in the key list; .templates lists eleven',
      tro.b && tro.off && tro.pair && tro.svg && tro.title.includes('Shift+N') && tro.keys
      && tro.api === 'text,list,statement,split,picture,panel,notes,section,quote,columns,demo', JSON.stringify(tro));
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'N', code: 'KeyN', windowsVirtualKeyCode: 78, modifiers: 8, text: type === 'keyDown' ? 'N' : undefined });
    await sleep(150);
    const tro2 = await js(`({ open: !document.querySelector('.ax-edit-tpls').hidden, tiles: document.querySelectorAll('.ax-edit-tpl').length,
      msg: document.querySelector('.ax-edit-msg').textContent, api: window.alexplain.edit.chooser(true), n: document.querySelectorAll('slide').length })`);
    check('chooser read-only: Shift+N and chooser(true) do not open it, the panel says read-only', !tro2.open && tro2.tiles === 0 && tro2.api === false
      && tro2.msg.includes('Read-only') && tro2.n === TOUR, JSON.stringify(tro2));
  }

  await js('window.__axMark = 1');
  await dragTo(await slideAt(1), await slideAt(4, 0.9));
  await sleep(500);
  const after = await js(`({ mark: window.__axMark, edit: location.search.includes('edit'),
    msg: document.querySelector('.ax-edit-msg').textContent, order: window.alexplain.edit.order.slice(0, 3).join() })`);
  check('?edit: drag on read-only does not reload, shows the hint', after.mark === 1 && after.edit && after.msg.includes('Read-only')
    && after.order === 'title,heading,no-heading', JSON.stringify(after));

  // Selection: a click selects (frame, hash), arrows, Home and End move it; nothing navigates.
  const sel = () => js(`(() => ({ i: [...document.querySelectorAll('slide')].findIndex(s => s.classList.contains('ax-edit-selected')),
    n: document.querySelectorAll('slide.ax-edit-selected').length, api: window.alexplain.edit.selected, hash: location.hash, mark: window.__axMark }))()`);
  const [sx, sy] = await slideAt(3);
  await click(sx, sy); await sleep(400);   // past the double click window
  const s1 = await sel();
  check('?edit: a click selects the slide (frame and hash), no navigation', s1.i === 3 && s1.n === 1 && s1.api === 3 && s1.hash === '#list' && s1.mark === 1, JSON.stringify(s1));
  await key('ArrowRight'); const s2 = await sel();
  await key('ArrowLeft'); await key('ArrowLeft'); const s3 = await sel();
  const cols = await js(`(() => { const r = [...document.querySelectorAll('slide')].map(s => s.getBoundingClientRect()); return r.filter(b => Math.abs(b.top - r[0].top) < 1).length; })()`);
  await key('ArrowDown'); const s4 = await sel();
  await key('ArrowUp'); const s5 = await sel();
  await key('End'); const s6 = await sel();
  const endVisible = await js(`(() => { const r = document.querySelectorAll('slide')[${TOUR - 1}].getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1; })()`);
  await key('Home'); const s7 = await sel();
  check('?edit: arrows move the selection (right, left, down and up one row), End and Home, hash follows',
    s2.i === 4 && s2.hash === '#image' && s3.i === 2 && s4.i === 2 + cols && s5.i === 2 && s6.i === TOUR - 1 && endVisible && s7.i === 0 && s7.hash === '#title' && s7.mark === 1,
    JSON.stringify({ cols, s: [s2, s3, s4, s5, s6, s7].map(x => x.i + x.hash), endVisible }));
  await js('window.scrollTo(0, 0)'); await sleep(100);

  const cell = () => js(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ax-edit-cell'))`);
  const c0 = await cell();
  await key('-'); await sleep(50);
  const c1 = await cell();
  check('?edit: - shrinks --ax-edit-cell', c1 < c0, `${c0} -> ${c1}`);
  // The zoom counts columns and the row fills the width: after '-' six
  // cells share the first row and the last one ends close to the panel.
  const fill = await js(`(() => { const cells = [...document.querySelectorAll('.ax-main > slide')].map(s => s.getBoundingClientRect());
    const row = cells.filter(r => Math.abs(r.top - cells[0].top) < 2);
    const panel = document.querySelector('.ax-edit-panel').getBoundingClientRect();
    return { n: row.length, slack: panel.left - row[row.length - 1].right }; })()`);
  check('?edit: after - the first row holds six cells that fill the width', fill.n === 6 && fill.slack >= 0 && fill.slack < 40, JSON.stringify(fill));
  await key('0');
  await key('Escape');
  await deckReady(`!location.search.includes('edit') && !window.__axMark`);
  check('?edit: Escape leaves the overview', await js(`!location.search.includes('edit') && !document.documentElement.classList.contains('ax-edit')`),
    await js('location.href'));

  // From the talk into the overview: the corner menu and the E key.
  await openUrl(tourUrl + '?dev#list');
  const corner = await js(`(() => { const c = document.querySelector('.ax-menu'); if (!c) return null;
    const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  check('corner: menu zone in the top left, about 64 px', corner && Math.abs(corner.x) < 2 && Math.abs(corner.y) < 2
    && Math.abs(corner.w - 64) < 3 && Math.abs(corner.h - 64) < 3, JSON.stringify(corner));
  const op = () => js(`getComputedStyle(document.querySelector('.ax-menu-panel')).opacity`);
  const op0 = await op();
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 20 });
  for (let t = 0; t < 2000 && (await op()) !== '1'; t += 50) await sleep(50);   // fades in after 0.4 s
  const op1 = await op();
  await shot('edit-corner');
  const entries = await js(`[...document.querySelectorAll('.ax-menu-item')].map(b => b.querySelector('kbd').textContent)`);
  check('corner: hovering opens the menu with the keys beside the entries', op0 === '0' && op1 === '1'
    && ['←', '→', 'E', 'F', 'B', 'D', 'S', 'C', 'Z', 'H'].every(k => entries.includes(k)), `${op0} -> ${op1} ${JSON.stringify(entries)}`);
  const entryAt = kbd => js(`(() => { const b = [...document.querySelectorAll('.ax-menu-item')].find(b => b.querySelector('kbd').textContent === ${JSON.stringify(kbd)});
    const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const blankAt = await entryAt('B');
  await click(blankAt.x, blankAt.y);
  check('corner: Blank screen from the menu blanks and shuts the menu', await js(`document.querySelector('.ax-blank').classList.contains('ax-on')
    && getComputedStyle(document.querySelector('.ax-menu-panel')).visibility === 'hidden'`));
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 20 });
  for (let t = 0; t < 2000 && (await op()) !== '1'; t += 50) await sleep(50);
  check('corner: the menu shows above the blank screen, Blank screen ticked', await js(`document.querySelector('.ax-menu-item.ax-on kbd')?.textContent === 'B'`));
  await click(blankAt.x, blankAt.y);
  check('corner: Blank screen again brings the slide back', await js(`!document.querySelector('.ax-blank').classList.contains('ax-on')`));
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
  await key('h');
  const closeAt = await js(`(() => { const r = document.querySelector('.ax-help-close').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; })()`);
  await shot('help-close');
  check('help: the X sits in its top right corner and closes it', closeAt.w > 10 && await js(`document.querySelector('.ax-help').classList.contains('ax-on')`),
    JSON.stringify(closeAt));
  await click(closeAt.x, closeAt.y);
  check('help: a click on the X closes the help', await js(`!document.querySelector('.ax-help').classList.contains('ax-on')`));
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 20 });
  for (let t = 0; t < 2000 && (await op()) !== '1'; t += 50) await sleep(50);
  const editAt = await entryAt('E');
  await click(editAt.x, editAt.y);
  await waitEdit();
  check('corner: Slide overview opens ?edit on the same slide, ?dev kept', await js(`location.search === '?dev&edit' && location.hash === '#list'
    && document.querySelector('slide.ax-edit-selected')?.id === 'list'`), await js('location.href'));
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500 });
  await key('Escape');
  await deckReady(`!location.search.includes('edit')`);
  check('?edit: Escape keeps ?dev as written', await js(`location.search === '?dev' && location.hash === '#list'`), await js('location.href'));
  await js('window.alexplain.go(7)'); await settle();
  const hash = await js('location.hash');
  await key('e');
  await waitEdit();
  check('E in the talk opens ?edit with the hash and ?dev kept', await js(`location.search === '?dev&edit' && location.hash === ${JSON.stringify(hash)}
    && document.querySelectorAll('slide')[7].classList.contains('ax-edit-selected')`), await js('location.href') + ' / ' + hash);

  // A skin switch in the overview from dark to light (slate to slate's light
  // defaults): textured slides get new print pictures. Those are the relief
  // pictures of the default skin; the tour's own skin, riso, draws its
  // texture in CSS (kind css, checked in section skins). T does nothing.
  await js(`window.alexplain.setSkin('slate')`); await sleep(300);
  const themeErrFrom = errors.length;
  const texOf = id => js(`document.querySelector('slide#${id} .ax-print-texture')?.style.backgroundImage || ''`);
  await key('t'); await sleep(200);
  const t0 = await js('document.documentElement.dataset.axTheme');
  const tex0 = await texOf('chapter'), t0Kind = await cssVar('--ax-texture-chapter');
  await themeTo('light'); await sleep(300);
  const t1 = await js('document.documentElement.dataset.axTheme');
  const tex1 = await texOf('chapter');
  await js(`document.querySelector('slide#chapter').scrollIntoView({ block: 'center' })`); await sleep(200);
  await shot('edit-theme');
  check('?edit: T does nothing, a light skin makes the theme light', t0 === 'dark' && t1 === 'light', `${t0} -> ${t1}`);
  const kind1 = await cssVar('--ax-texture-chapter');
  check('?edit: a skin switch repaints the texture copy of a chapter slide in the colour of the new skin', tex0 !== '' && tex1 !== '' && (kind1 === t0Kind || tex0 !== tex1)
    && await js(`document.querySelector('slide#chapter').dataset.axTexture`) === kind1
    && await js(`document.querySelectorAll('slide#chapter .ax-print-texture').length`) === 1,
    JSON.stringify([tex0.length, tex1.length, tex0.slice(-40), tex1.slice(-40), await js(`document.querySelector('slide#chapter').dataset.axTexture`)]));
  await themeTo('dark');
  check('?edit: skin switches without console errors', errors.slice(themeErrFrom).filter(e => !/_alexplain\/edit(\?\S*)?$/.test(e)).length === 0, errors.slice(themeErrFrom).join(' / '));
  await key('Escape');
  await deckReady(`!location.search.includes('edit')`);

  // Backup slides (tests/fixtures/backup): one, two, mid (hidden), three,
  // four, spare (hidden). The talk skips both, ?edit shows all six.
  {
    const bUrl = `${base}/tests/fixtures/backup/index.html`;
    await openUrl(bUrl + '#two');
    const talk = await js(`(() => ({ total: window.alexplain.total, main: [...document.querySelectorAll('.ax-main > slide')].map(s => s.id).join(),
      parked: [...document.querySelectorAll('deck > slide[hidden]')].map(s => s.id + ':' + getComputedStyle(s).display).join() }))()`);
    check('backup: the talk has 4 slides, the hidden ones stay in <deck>, not displayed', talk.total === 4
      && talk.main === 'one,two,three,four' && talk.parked === 'mid:none,spare:none', JSON.stringify(talk));
    await js('window.alexplain.next()'); await settle();
    check('backup: next from two goes to three (the hidden mid is skipped), footer counts live slides',
      await js(`document.querySelectorAll('.ax-main > slide')[window.alexplain.index].id === 'three' && location.hash === '#three'
        && document.querySelector('.ax-stage > .ax-hud .ax-footer').textContent.includes('3 / 4')`),
      await js(`location.hash + ' ' + document.querySelector('.ax-stage > .ax-hud .ax-footer')?.textContent`));
    await openUrl(bUrl + '?print');
    const pr = await js(`(() => ({ n: document.querySelectorAll('.ax-main > slide').length, huds: document.querySelectorAll('.ax-print-hud').length,
      shown: [...document.querySelectorAll('slide')].filter(s => getComputedStyle(s).display !== 'none').map(s => s.id).join() }))()`);
    check('backup: the print view renders the 4 live slides only', pr.n === 4 && pr.huds === 4 && pr.shown === 'one,two,three,four', JSON.stringify(pr));
    await cdp('Page.navigate', { url: bUrl + '?edit#three' });
    await waitEdit();
    await sleep(200);
    const ed = await js(`(() => { const E = window.alexplain.edit, rule = document.querySelector('.ax-main > .ax-edit-rule');
      const cells = [...document.querySelectorAll('.ax-main > slide')];
      return { n: cells.length, order: E.order.join(), hidden: E.hidden.join(), rule: E.rule,
        prev: rule?.previousElementSibling?.id, next: rule?.nextElementSibling?.id,
        ruleText: rule?.textContent, span: !!rule && rule.getBoundingClientRect().width > 3 * cells[0].getBoundingClientRect().width,
        badges: cells.map(s => s.querySelector('.ax-edit-badge').textContent.includes('backup') ? 'b' : '-').join(''),
        dim: cells.map(s => getComputedStyle(s).display !== 'none' && Number(getComputedStyle(s).opacity) < 1 ? 'd' : '-').join(''),
        selected: document.querySelector('slide.ax-edit-selected')?.id,
        counts: document.querySelector('.ax-edit-counts').textContent,
        keys: document.querySelector('.ax-edit-keys').textContent,
        chains: JSON.stringify(E.chains), links: JSON.stringify(E.links) }; })()`);
    check('backup ?edit: 6 cells in DOM order, the rule after four, spanning the grid', ed.n === 6 && ed.order === 'one,two,mid,three,four,spare'
      && ed.hidden === 'false,false,true,false,false,true' && ed.rule === 5 && ed.prev === 'four' && ed.next === 'spare'
      && ed.ruleText.includes('Backup') && ed.ruleText.includes('keep them out of the talk') && ed.span, JSON.stringify(ed));
    check('backup ?edit: hidden cells are shown dimmed with the backup badge', ed.badges === '--b--b' && ed.dim === '--d--d', JSON.stringify(ed));
    check('backup ?edit: the talk hash #three selects grid slide 4', ed.selected === 'three', ed.selected);
    check('backup ?edit: panel counts and key list', ed.counts === '4 slides, 2 backup, 1 chain' && ed.keys.includes('drop below = backup'), ed.counts);
    check('backup ?edit: chains do not cross hidden slides', ed.chains === '[{"from":0,"to":1}]'
      && JSON.parse(ed.links)[1].camera === 0 && JSON.parse(ed.links)[2].camera === 0, ed.links);
    const ops = await js(`JSON.stringify([
      window.alexplain.edit.opsFor({ from: 4, to: 4 }, 5, true),
      window.alexplain.edit.opsFor({ from: 3, to: 3 }, 6, true),
      window.alexplain.edit.opsFor({ from: 3, to: 3 }, 5, false),
      window.alexplain.edit.opsFor({ from: 5, to: 5 }, 0, false),
      window.alexplain.edit.opsFor({ from: 5, to: 5 }, 6, true)])`);
    check('backup ?edit: opsFor gives set-attr hidden only when a drop crosses the rule', ops === JSON.stringify([
      [{ op: 'set-attr', from: [4, 4], name: 'hidden', value: true }],
      [{ op: 'move', from: [3, 3], to: 6 }, { op: 'set-attr', from: [5, 5], name: 'hidden', value: true }],
      [{ op: 'move', from: [3, 3], to: 5 }],
      [{ op: 'move', from: [5, 5], to: 0 }, { op: 'set-attr', from: [0, 0], name: 'hidden', value: false }],
      []]), ops);
    await js('window.scrollTo(0, 0)'); await sleep(100);
    await shot('edit-backup');
    await js('window.__axMark = 1');
    const [mx, my] = await slideAt(2);
    await click(mx, my); await sleep(400);
    check('backup ?edit: a click on a backup slide selects it, the hash and the page stay', await js(`window.__axMark === 1 && location.search.includes('edit')
      && location.hash === '#three' && document.querySelector('slide.ax-edit-selected')?.id === 'mid'`), await js('location.href'));
    await dblclick(mx, my);
    await deckReady('!window.__axMark');
    await settle();
    const foot = `document.querySelector('.ax-stage > .ax-hud .ax-footer').textContent`;
    const g = await js(`(() => ({ search: location.search, hash: location.hash, total: window.alexplain.total,
      main: [...document.querySelectorAll('.ax-main > slide')].map(s => s.id).join(), at: document.querySelectorAll('.ax-main > slide')[window.alexplain.index].id,
      shown: getComputedStyle(document.querySelector('slide#mid')).display, foot: ${foot} }))()`);
    check('backup ?edit: a double click on a backup slide opens the talk on it as a guest (?backup=mid)', g.search === '?backup=mid' && g.hash === '#mid'
      && g.main === 'one,two,mid,three,four' && g.at === 'mid' && g.shown !== 'none' && g.foot.includes('2 / 4'), JSON.stringify(g));
    await js('window.alexplain.next()'); await settle();
    const g2 = await js(`location.hash + ' ' + ${foot}`);
    check('backup guest: next goes on to three, hash and footer count the talk', g2.startsWith('#three ') && g2.includes('3 / 4'), g2);
    await openUrl(bUrl + '?backup=6');
    const g3 = await js(`(() => ({ hash: location.hash, at: document.querySelectorAll('.ax-main > slide')[window.alexplain.index].id, foot: ${foot},
      main: [...document.querySelectorAll('.ax-main > slide')].map(s => s.id).join() }))()`);
    check('backup guest: ?backup=6 (file position) opens spare after four', g3.at === 'spare' && g3.hash === '#spare' && g3.main === 'one,two,three,four,spare'
      && g3.foot.includes('4 / 4'), JSON.stringify(g3));
    await key('Home'); await settle(); await key('End'); await settle();
    check('backup guest: End goes to the last live slide', await js(`document.querySelectorAll('.ax-main > slide')[window.alexplain.index].id === 'four'`));
    await key('e');
    await waitEdit(`location.search.includes('edit')`);
    check('backup guest: E opens the overview without ?backup', await js(`location.search === '?edit' && location.hash === '#four'`), await js('location.href'));
    await openUrl(bUrl + '?backup=three');
    check('backup guest: ?backup naming a live slide warns and opens the plain talk', await js(`window.alexplain.total === 4`)
      && warnings.some(w => w.includes('?backup=three')), JSON.stringify(warnings));
    for (let i = warnings.length - 1; i >= 0; i--) if (warnings[i].includes('?backup=three')) warnings.splice(i, 1);
    // A double click on a live slide opens it; Enter opens the selected slide.
    await cdp('Page.navigate', { url: bUrl + '?edit#one' });
    await waitEdit(); await sleep(200);
    await js('window.__axMark = 1');
    await dblclick(...await slideAt(4));
    await deckReady('!window.__axMark');
    check('backup ?edit: a double click on a slide opens the talk there', await js(`!location.search.includes('edit') && location.hash === '#four'`),
      await js('location.href'));
    await cdp('Page.navigate', { url: bUrl + '?edit#one' });
    await waitEdit(); await sleep(200);
    await js('window.__axMark = 1');
    await key('ArrowRight'); await key('ArrowRight'); await key('ArrowRight');
    await key('Enter');
    await deckReady('!window.__axMark');
    check('backup ?edit: Enter opens the selected slide (three, past the backup mid)', await js(`!location.search.includes('edit') && location.hash === '#three'`),
      await js('location.href'));
  }

  // The GET of the endpoint (with ?file=) 404s on the static server: wanted.
  for (let i = errors.length - 1; i >= editErrFrom; i--) if (/^Failed to load resource: .*404.* \S+\/_alexplain\/edit(\?\S*)?$/.test(errors[i])) errors.splice(i, 1);
  await cdp('Page.removeScriptToEvaluateOnNewDocument', { identifier: recId }).catch(() => {});
});

section('edit-writable', async () => {
  await mockPlay();
  // Writable: template/serve.py's Handler on the temp copy (writableServer).
  const { tmp, deckDir, port: pyPort } = await writableServer();
  if (!pyPort) { console.log('skip ?edit writable: python not found or the serve.py server did not start'); return; }
  const before = await readFile(join(deckDir, 'index.html'), 'utf8');
  await openUrl(`http://127.0.0.1:${pyPort}/examples/tour/index.html?edit`);
  check('?edit writable: serve.py answers, the overview is writable', (await waitEdit()) === true
    && await js(`document.documentElement.classList.contains('ax-edit-writable')`));
  await sleep(300);
  // The tour is CRLF in a Windows checkout: a textarea drops the \r, the field
  // must still count as clean (else every click saves and may reload).
  await js('window.alexplain.edit.select(1)');
  const fresh = await js(`(() => { const s = window.alexplain.edit.source(1);
    return { crlf: s.includes('\\r\\n'), unsaved: !document.querySelector('.ax-edit-unsaved').hidden }; })()`);
  check('?edit writable: a freshly selected slide is not unsaved (also with CRLF)', !fresh.unsaved, JSON.stringify(fresh));
  await js('window.alexplain.edit.select(0)');
  const handle = await js(`(() => { const E = window.alexplain.edit, c = E.chains.findIndex(c => c.from === 13);
    const h = document.querySelector('.ax-edit-handle[data-ax-chain="' + c + '"]');
    if (!h) return null; const r = h.getBoundingClientRect(), b = h.parentNode.getBoundingClientRect(),
      s = document.querySelectorAll('slide')[13].getBoundingClientRect();
    return { svg: h.children.length === 1 && h.firstElementChild.localName === 'svg', text: h.textContent, title: h.title,
      onBracket: h.parentNode.classList.contains('ax-edit-bracket'), first: h.parentNode === document.querySelector('.ax-edit-bracket[data-ax-chain="' + c + '"]'),
      cx: (r.left + r.right) / 2 - b.left, cy: (r.top + r.bottom) / 2 - (b.top + b.bottom) / 2, below: b.top - s.bottom }; })()`);
  check('?edit writable: the chain handle is the link icon (svg) on the left end of the chain\'s first bracket', handle && handle.svg && handle.text === ''
    && handle.onBracket && handle.first && Math.abs(handle.cx) <= 3 && Math.abs(handle.cy) <= 2 && handle.below > 0 && handle.below < 12
    && handle.title.includes('slides 14-16'), JSON.stringify(handle));
  // Drag morph-b toward the shapes chain and hold: the warning, then Escape cancels.
  await js(`document.querySelectorAll('slide')[14].scrollIntoView({ block: 'center' })`); await sleep(150);
  await dragTo(await slideAt(14), await slideAt(17), true);
  const warn = await js(`document.querySelector('.ax-edit-marker.ax-on .ax-edit-warn')?.textContent || ''`);
  check('?edit writable: dragging morph-b out warns about the morphs it breaks', warn.includes('breaks morph 14') && warn.includes('15 ↔ 16'), JSON.stringify(warn));
  await shot('edit-warning');
  await key('Escape'); await sleep(100);
  const [ex, ey] = await slideAt(17);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ex, y: ey, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(300);
  check('?edit writable: Escape during a drag cancels it, nothing saved', await js(`!document.querySelector('.ax-edit-marker.ax-on') && location.search.includes('edit')`)
    && (await readFile(join(deckDir, 'index.html'), 'utf8')) === before);
  await js('window.scrollTo(0, 0)'); await sleep(150);

  // A saved drop updates the page in place: no reload (the marker
  // survives), DOM, alexplain.edit and the file agree, the grid glides.
  const fileIds = t => [...t.matchAll(/<slide\b[^>]*?\bid="([^"]*)"/g)].map(m => m[1]).join();
  const domIds = () => js(`[...document.querySelectorAll('.ax-main > slide')].map(s => s.id).filter(Boolean).join()`);
  const waitOrder = async prev => {
    for (let i = 0; i < 100; i++) { if (await js(`window.alexplain.edit.order.join() !== ${JSON.stringify(prev)}`)) return true; await sleep(50); }
    return false;
  };
  // FLIP probe: when .ax-main changes, the rect of #heading right then
  // (its first animation frame), its class and how many elements glide.
  // Taken in the task of the move: the glide lasts 0.38 s, a poll after the
  // save can come too late for it.
  await js(`(() => { const s = document.querySelector('slide#heading'), r0 = s.getBoundingClientRect();
    window.__axProbe = { r0: [r0.left, r0.top] };
    new MutationObserver((_, o) => { o.disconnect(); const r = s.getBoundingClientRect();
      Object.assign(window.__axProbe, { r1: [r.left, r.top], cls: s.classList.contains('ax-edit-flip'), n: document.querySelectorAll('.ax-edit-flip').length }); })
      .observe(document.querySelector('.ax-main'), { childList: true }); })()`);
  await js('window.__axMark = 1');
  let prev = await js(`window.alexplain.edit.order.join()`);
  await dragTo(await slideAt(1), await slideAt(4, 0.9));
  const moved = await waitOrder(prev);
  await sleep(500);
  const clean = await js(`(() => ({ flip: document.querySelectorAll('.ax-edit-flip, .ax-edit-lifted').length,
    tf: [...document.querySelectorAll('.ax-main > *')].filter(e => e.style.transform || e.style.transition).length }))()`);
  const order = await js(`window.alexplain.edit.order.slice(0, 5).join()`);
  const text = await readFile(join(deckDir, 'index.html'), 'utf8');
  const live = await js(`(() => ({ mark: window.__axMark, edit: location.search.includes('edit'), msg: document.querySelector('.ax-edit-msg').textContent,
    order: window.alexplain.edit.order.filter(Boolean).join(),
    badges: [...document.querySelectorAll('.ax-main > slide')].map(s => s.querySelector(':scope > .ax-edit-badge > b')?.textContent).join(),
    footer: document.querySelector('slide#heading > .ax-print-hud .ax-footer')?.textContent,
    nBadges: document.querySelectorAll('.ax-edit-badge').length, sel: document.querySelector('slide.ax-edit-selected')?.id, hash: location.hash }))()`);
  check('?edit writable: drag slide 2 after slide 5 rewrites the file, no reload', moved && order === 'title,no-heading,list,image,heading'
    && text !== before && existsSync(join(deckDir, 'index.html.bak')) && live.mark === 1 && live.edit, JSON.stringify([order, live.mark]));
  check('?edit writable: after the move DOM order, alexplain.edit.order and the file agree', live.order === fileIds(text) && (await domIds()) === fileIds(text),
    JSON.stringify([live.order.slice(0, 60), fileIds(text).slice(0, 60)]));
  check('?edit writable: badges renumbered once (no leftovers), server message in the panel', live.nBadges === TOUR
    && live.badges === Array.from({ length: TOUR }, (_, i) => String(i + 1)).join() && live.msg !== '' && !/^Saving/.test(live.msg), JSON.stringify([live.nBadges, live.msg]));
  check('?edit writable: the print footer of the moved slide shows its new number', new RegExp(`5 / ${TOUR}`).test(live.footer || ''), JSON.stringify(live.footer));
  check('?edit writable: the selection stays on its slide, the hash follows', live.sel === 'title' && live.hash === '#title', JSON.stringify(live));
  const probe = await js('window.__axProbe');
  const near = !!probe?.r1 && Math.abs(probe.r1[0] - probe.r0[0]) < 3 && Math.abs(probe.r1[1] - probe.r0[1]) < 3;
  check('?edit writable: the moved slide starts its glide where it was (FLIP, zoom divided out)', near && probe.cls && probe.n >= 4,
    JSON.stringify(probe));
  check('?edit writable: after the glide no inline transform or flip class is left', clean.flip === 0 && clean.tf === 0, JSON.stringify(clean));
  await shot('edit-after-move');

  // Moving a whole chain by its handle: chains, classes, handles and counts rebuilt.
  const hd = await js(`(() => { const c = window.alexplain.edit.chains.findIndex(c => c.from === 13);
    const r = document.querySelector('.ax-edit-handle[data-ax-chain="' + c + '"]').getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const counts0 = await js(`document.querySelector('.ax-edit-counts').textContent`);
  prev = await js(`window.alexplain.edit.order.join()`);
  await dragTo(hd, await slideAt(0, 0.1));
  const chainMoved = await waitOrder(prev);
  await sleep(450);
  const ch = await js(`(() => { const E = window.alexplain.edit, cells = [...document.querySelectorAll('.ax-main > slide')];
    const inChain = i => E.chains.some(c => c.from <= i && i <= c.to);
    return { mark: window.__axMark, chains: JSON.stringify(E.chains), first: E.order.slice(0, 3).join(),
      classes: cells.every((s, i) => s.classList.contains('ax-edit-chained') === inChain(i)
        && s.classList.contains('ax-edit-chain-start') === E.chains.some(c => c.from === i)
        && s.classList.contains('ax-edit-chain-end') === E.chains.some(c => c.to === i)),
      handles: document.querySelectorAll('.ax-edit-handle').length,
      handleOn: [...document.querySelectorAll('.ax-edit-handle')].map(h => E.chains[h.dataset.axChain].from).join(),
      pos: cells[1].querySelector('.ax-edit-pos')?.textContent, counts: document.querySelector('.ax-edit-counts').textContent }; })()`);
  const text2 = await readFile(join(deckDir, 'index.html'), 'utf8');
  check('?edit writable: dragging the chain handle moves the chain live, decorations rebuilt', chainMoved && ch.mark === 1
    && ch.first === 'morph-a,morph-b,morph-travel' && ch.chains.includes('{"from":0,"to":2}') && ch.chains.includes('{"from":17,"to":23}')
    && ch.classes && ch.handles === JSON.parse(ch.chains).length && ch.handleOn.startsWith('0,') && ch.pos === 'chain 2/3'
    && ch.counts === counts0 && (await domIds()) === fileIds(text2), JSON.stringify(ch));
  await shot('edit-after-chain-move');

  // The inspector panel, writable: deck themes, slide attributes, source.
  {
    const E = 'window.alexplain.edit';
    const file = () => readFile(join(deckDir, 'index.html'), 'utf8');
    const deckOf = t => t.match(/<deck\b[^>]*>/)[0];
    const tagOf = (t, id) => (t.match(new RegExp(`<slide id="${id}"[^>]*>`)) || [''])[0];
    const idle = () => js(`${E}.idle.then(() => true)`);
    const ps = () => js(`(() => { const p = document.querySelector('.ax-edit-panel'), m = p.querySelector('.ax-edit-msg');
      return { checks: p.querySelectorAll('input[data-ax-theme]').length, theme: document.documentElement.dataset.axTheme,
        msg: m.textContent, kind: m.dataset.kind, mark: window.__axMark, off: [...p.querySelectorAll('input:not([type=range])')].some(c => c.disabled),
        state: p.querySelector('.ax-edit-state').hidden }; })()`);
    const p0 = await ps();
    check('panel writable: controls on, no read-only line, no theme checkboxes (the theme comes with the skin)', !p0.off && p0.state && p0.checks === 0, JSON.stringify(p0));

    // Transition on #list: stay is written and shown in the badge, auto removes it.
    const li = await idx('list');
    await js(`${E}.select(${li})`);
    const rev0 = await js(`${E}.rev`);
    const segBtn = (name, v) => js(`document.querySelector('.ax-edit-seg[data-ax-name="${name}"] > button[data-ax-value="${v}"]').click()`).then(idle);
    await segBtn('transition', 'stay');
    const tr1 = { tag: tagOf(await file(), 'list'), badge: await js(`document.querySelector('slide#list > .ax-edit-badge').textContent`),
      pressed: await js(`document.querySelector('.ax-edit-seg[data-ax-name="transition"] > [aria-pressed="true"]').dataset.axValue`), rev: await js(`${E}.rev`) };
    check('panel writable: transition stay on the selected slide is written, the badge shows it, rev changes', tr1.tag === '<slide id="list" transition="stay">'
      && tr1.badge.includes('stay') && tr1.pressed === 'stay' && tr1.rev !== rev0 && (await js('window.__axMark')) === 1, JSON.stringify(tr1));
    await segBtn('transition', 'auto');
    const tr2 = { tag: tagOf(await file(), 'list'), badge: await js(`document.querySelector('slide#list > .ax-edit-badge').textContent`) };
    check('panel writable: transition auto removes the attribute', tr2.tag === '<slide id="list">' && !tr2.badge.includes('stay'), JSON.stringify(tr2));

    // Id: rename (file, hash, badge), a duplicate is refused and the field restored.
    const setId = v => js(`(() => { const f = document.querySelector('#ax-edit-f-id'); f.focus(); f.value = ${JSON.stringify(v)}; f.blur(); })()`).then(idle);
    await setId('list-renamed');
    const id1 = { tag: tagOf(await file(), 'list-renamed'), hash: await js('location.hash'),
      badge: await js(`document.querySelectorAll('.ax-main > slide')[${li}].querySelector('.ax-edit-badge').textContent`),
      head: await js(`document.querySelector('details[data-ax-sec="slide"] > summary').textContent`), order: await js(`${E}.order[${li}]`) };
    check('panel writable: the Id field renames the slide (file, hash, badge, panel)', id1.tag === '<slide id="list-renamed">' && id1.hash === '#list-renamed'
      && id1.badge.includes('#list-renamed') && id1.head.includes('#list-renamed') && id1.order === 'list-renamed', JSON.stringify(id1));
    const before3 = await file();
    await setId('title');
    const id2 = { field: await js(`document.querySelector('#ax-edit-f-id').value`), ...(await ps()) };
    check('panel writable: a duplicate id is refused with the server message, the field shows the old id', id2.field === 'list-renamed'
      && id2.kind === 'error' && id2.msg.includes("already has the id 'title'") && (await file()) === before3, JSON.stringify(id2));
    // The refused POST is logged by the browser as a failed resource: wanted.
    for (let i = errors.length - 1; i >= 0; i--) if (/^Failed to load resource: .*400.* \S+\/_alexplain\/edit$/.test(errors[i])) errors.splice(i, 1);

    // Source: live preview of a plain slide, then Ctrl+S without a reload.
    const hi = await idx('heading');
    const srcH = await js(`${E}.source(${hi})`);
    const cellText = i => js(`document.querySelectorAll('.ax-main > slide')[${i}].querySelector('p')?.textContent`);
    await js(`${E}.setSource(${hi}, ${JSON.stringify(srcH.replace('Everything in one typeface and one size.', 'Edited in the panel.'))})`);
    // The field shows the block without the file's common indent, soft wrapped.
    const shown = await js(`(() => { const f = document.querySelector('.ax-edit-src'); return { v: f.value, wrap: f.getAttribute('wrap') }; })()`);
    check('panel writable: the source field drops the common indent and wraps softly',
      shown.v === srcH.replace('Everything in one typeface and one size.', 'Edited in the panel.').replace(/\r\n/g, '\n').replace(/\n  /g, '\n') && shown.wrap === 'soft', JSON.stringify(shown.v.slice(0, 80)));
    const pv = { cell: await cellText(hi), unsaved: await js(`!document.querySelector('.ax-edit-unsaved').hidden`), sel: await js(`${E}.selected`) };
    check('panel writable: a source edit of a plain slide previews in its cell, the file is unchanged', pv.cell === 'Edited in the panel.'
      && pv.unsaved && pv.sel === hi && !(await file()).includes('Edited in the panel.'), JSON.stringify(pv));
    const rev1 = await js(`${E}.rev`);
    const ok = await js(`${E}.save()`);
    const sv = { ok, cell: await cellText(hi), unsaved: await js(`!document.querySelector('.ax-edit-unsaved').hidden`), mark: await js('window.__axMark'),
      rev: await js(`${E}.rev`), src: await js(`${E}.source(${hi})`), badges: await js(`document.querySelectorAll('.ax-edit-badge').length`) };
    check('panel writable: save() writes the source, no reload, rev changes, the cell keeps the text', sv.ok && sv.mark === 1 && sv.rev !== rev1
      && sv.cell === 'Edited in the panel.' && !sv.unsaved && sv.src.includes('Edited in the panel.') && sv.badges === TOUR
      && (await file()).includes('<p>Edited in the panel.</p>'), JSON.stringify(sv));

    // A misspelt attribute: lint line; Ctrl+Z in the field reverts text and cell.
    const srcH2 = await js(`${E}.source(${hi})`);
    await js(`${E}.setSource(${hi}, ${JSON.stringify(srcH2.replace('<slide id="heading">', '<slide id="heading" layuot="split">').replace('Edited in the panel.', 'Typo test.'))})`);
    const ln = await js(`(() => { const l = document.querySelector('.ax-edit-lint'); return { shown: !l.hidden && getComputedStyle(l).display !== 'none', text: l.textContent }; })()`);
    check('panel writable: a misspelt attribute in the source shows a lint warning', ln.shown && ln.text.includes('unknown attribute layuot') && ln.text.includes('layout'), JSON.stringify(ln));
    await js('window.scrollTo(0, 0)');
    await themeTo('dark');
    await js(`document.querySelectorAll('.ax-main > slide')[${hi}].scrollIntoView({ block: 'center' })`); await sleep(150);
    await shot('edit-panel-source');
    await js(`document.querySelector('textarea.ax-edit-src').focus()`);
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    const rv = { field: await js(`document.querySelector('textarea.ax-edit-src').value === ${E}.source(${hi}).replace(/\\r\\n/g, '\\n').replace(/\\n  /g, '\\n')`), cell: await cellText(hi),
      lint: await js(`document.querySelector('.ax-edit-lint').hidden`), attr: await js(`document.querySelectorAll('.ax-main > slide')[${hi}].hasAttribute('layuot')`) };
    check('panel writable: Ctrl+Z in the dirty field reverts the text and the cell', rv.field && rv.cell === 'Edited in the panel.' && rv.lint && !rv.attr, JSON.stringify(rv));
    // Esc in the field leaves the field, not the overview.
    await key('Escape'); await sleep(100);
    check('panel writable: Esc in the source field blurs it, the overview stays', await js(`document.activeElement !== document.querySelector('textarea.ax-edit-src')
      && location.search.includes('edit') && window.__axMark === 1`));

    // Dirty field, then another slide is selected: saved first.
    await js(`${E}.setSource(${hi}, ${JSON.stringify(srcH2.replace('Edited in the panel.', 'Saved by switching.'))})`);
    const switched = await js(`${E}.select(${hi + 1})`);
    check('panel writable: selecting another slide with unsaved source saves it first', switched === true && (await js(`${E}.selected`)) === hi + 1
      && (await file()).includes('<p>Saved by switching.</p>') && (await js('window.__axMark')) === 1, String(switched));

    // Screenshots of the panel in dark and light.
    await js(`${E}.select(${li})`);
    await themeTo('dark');
    await js('window.scrollTo(0, 0)'); await sleep(150);
    await shot('edit-panel');
    await themeTo('light'); await sleep(150);
    await shot('edit-panel-light');
    await themeTo('dark');

    const ctrlZ = async () => {
      for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    };
    // Deck and slide attributes: footer, progress, speed, font and bare live;
    // texture reloads (scroll position and selection kept).
    const lived = async () => {
      await idle(); await sleep(450);
      return { mark: await js('window.__axMark'), sel: await js(`${E}.selected`) };
    };
    const reloaded = async () => {
      await waitEdit('!window.__axMark'); await sleep(200);
      const r = { mark: await js('window.__axMark'), sel: await js(`${E}.selected`) };
      await js('window.__axMark = 1');
      return r;
    };
    await js(`(() => { const f = document.querySelector('#ax-edit-f-footer'); f.focus(); f.value = 'Tour | {n}'; f.blur(); })()`);
    const fr = await lived();
    const ft = { ...fr, deck: deckOf(await file()), field: await js(`document.querySelector('#ax-edit-f-footer').value`),
      print: await js(`document.querySelectorAll('.ax-main > slide')[${li}].querySelector('.ax-print-hud .ax-footer')?.textContent`),
      huds: await js(`document.querySelectorAll('.ax-print-hud').length`) };
    check('panel writable: the footer is written and shown live (no reload), the selection stays', ft.mark === 1 && ft.sel === li
      && ft.deck.includes('footer="Tour | {n}"') && ft.field === 'Tour | {n}' && ft.print === `Tour${li + 1}` && ft.huds > 100, JSON.stringify(ft));
    const progs = () => js(`document.querySelectorAll('.ax-print-hud .ax-progress').length`);
    await js(`document.querySelector('#ax-edit-f-progress').click()`);
    const pg = { ...(await lived()), n: await progs(), deck: deckOf(await file()) };
    await js(`document.querySelector('#ax-edit-f-progress').click()`);
    const pg2 = { ...(await lived()), n: await progs(), deck: deckOf(await file()) };
    check('panel writable: progress off and on, live', pg.mark === 1 && pg.n === 0 && !/ progress/.test(pg.deck)
      && pg2.mark === 1 && pg2.n > 100 && / progress/.test(pg2.deck), JSON.stringify([pg, pg2]));
    await segBtn('font', 'Inter'); await lived();   // from Inter, whatever the deck starts with
    await segBtn('font', 'serif');
    const fo = { ...(await lived()), attr: await js(`document.querySelector('deck').getAttribute('font')`), deck: deckOf(await file()),
      fam: await js(`getComputedStyle(document.querySelectorAll('.ax-main > slide')[${li}].querySelector('h1')).fontFamily`) };
    await segBtn('font', 'Inter');
    const fo2 = { ...(await lived()), attr: await js(`document.querySelector('deck').getAttribute('font')`) };
    check('panel writable: font serif and back, live', fo.mark === 1 && fo.attr === 'serif' && fo.deck.includes('font="serif"')
      && /Serif|Latin Modern|Georgia/.test(fo.fam) && fo2.mark === 1 && fo2.attr === null, JSON.stringify([fo, fo2]));
    await js(`(() => { const f = document.querySelector('#ax-edit-f-speed'); f.focus(); f.value = '600'; f.blur(); })()`);
    const sp = { ...(await lived()), deck: deckOf(await file()) };
    await js(`(() => { const f = document.querySelector('#ax-edit-f-speed'); f.focus(); f.value = ''; f.blur(); })()`);
    const sp2 = { ...(await lived()), deck: deckOf(await file()) };
    check('panel writable: speed is written without a reload', sp.mark === 1 && sp.deck.includes('speed="600"') && sp2.mark === 1 && !sp2.deck.includes('speed='),
      JSON.stringify([sp, sp2]));
    const hudOf = () => js(`!!document.querySelectorAll('.ax-main > slide')[${li}].querySelector(':scope > .ax-print-hud')`);
    await js(`document.querySelector('#ax-edit-f-bare').click()`);
    const ba = { ...(await lived()), hud: await hudOf(), tag: tagOf(await file(), 'list-renamed') };
    await js(`document.querySelector('#ax-edit-f-bare').click()`);
    const ba2 = { ...(await lived()), hud: await hudOf(), tag: tagOf(await file(), 'list-renamed') };
    check('panel writable: bare on and off, live (print footer of the slide goes and comes back)', ba.mark === 1 && !ba.hud
      && ba.tag === '<slide id="list-renamed" bare>' && ba2.mark === 1 && ba2.hud && ba2.tag === '<slide id="list-renamed">', JSON.stringify([ba, ba2]));
    // Texture, live: the scene of the cell appears and goes (texture.js retexture).
    // The tour is in riso, which draws its texture in CSS (kind css): the cell
    // gets a CSS texture page of the new colour, no relief picture (the relief
    // pictures in the cells: section edit, in slate).
    const texOf = () => js(`(() => { const s = document.querySelectorAll('.ax-main > slide')[${li}], t = s.querySelector(':scope > .ax-print-texture');
      return { kind: s.dataset.axTexture || '', copy: s.querySelectorAll(':scope > .ax-print-texture').length,
        css: !!t?.classList.contains('ax-texture-css'), cssKind: t?.dataset.axTexture || '',
        bg: t?.style.backgroundImage.slice(0, 22) || '',
        pic: !!s.querySelector(':scope > img.ax-texture-picture') }; })()`);
    await segBtn('type', 'chapter');
    const tx = { ...(await lived()), ...(await texOf()), tag: tagOf(await file(), 'list-renamed'),
      pressed: await js(`document.querySelector('.ax-edit-seg[data-ax-name="type"] > [aria-pressed="true"]')?.dataset.axValue`),
      want: (await cssVar('--ax-texture-chapter')).trim() };
    check('panel writable: type chapter is written and shown live (riso: the CSS texture page of the chapter colour appears in the cell)', tx.mark === 1 && tx.sel === li
      && tx.tag === '<slide id="list-renamed" type="chapter">' && tx.pressed === 'chapter' && tx.kind === tx.want && tx.copy === 1
      && tx.css && tx.cssKind === tx.want && tx.bg === '', JSON.stringify(tx));
    await js('window.scrollTo(0, 0)'); await sleep(100);
    await js(`document.querySelectorAll('.ax-main > slide')[${li}].scrollIntoView({ block: 'center' })`); await sleep(100);
    await shot('edit-texture-live');
    await segBtn('type', 'none');
    const tx2 = { ...(await lived()), ...(await texOf()), tag: tagOf(await file(), 'list-renamed') };
    check('panel writable: type none removes the texture live', tx2.mark === 1 && tx2.kind === '' && tx2.copy === 0 && tx2.tag === '<slide id="list-renamed">', JSON.stringify(tx2));
    // A picture path, through the source field: live as well.
    const srcL = await js(`${E}.source(${li})`);
    await js(`${E}.setSource(${li}, ${JSON.stringify(srcL.replace('<slide id="list-renamed">', '<slide id="list-renamed" texture="assets/hills.svg">'))})`);
    await js(`${E}.save()`);
    const tx3 = { ...(await lived()), ...(await texOf()), tag: tagOf(await file(), 'list-renamed') };
    check('panel writable: a source save that only sets a texture picture is live (the picture appears)', tx3.mark === 1
      && tx3.pic && tx3.kind === 'picture' && tx3.tag === '<slide id="list-renamed" texture="assets/hills.svg">', JSON.stringify(tx3));
    await ctrlZ();
    const tx4 = { ...(await lived()), ...(await texOf()), tag: tagOf(await file(), 'list-renamed') };
    check('panel writable: Ctrl+Z takes the picture away again, live', tx4.mark === 1 && !tx4.pic && tx4.kind === '' && tx4.tag === '<slide id="list-renamed">',
      JSON.stringify(tx4));

    // A chart slide: no preview, the save reloads the page, the selection survives.
    const ci = await idx('colormap');
    const srcC = await js(`${E}.source(${ci})`);
    await js(`${E}.setSource(${ci}, ${JSON.stringify(srcC.replace('Colormap from the theme', 'Colormap, edited'))})`);
    const cv = { h1: await js(`document.querySelectorAll('.ax-main > slide')[${ci}].querySelector('h1').textContent`),
      hint: await js(`document.querySelector('.ax-edit-src-none').textContent`) };
    check('panel writable: a chart slide has no live preview, the hint says so', cv.h1 === 'Colormap from the theme' && cv.hint.includes('needs a reload'), JSON.stringify(cv));
    await js(`window.scrollBy(0, 37)`); await sleep(100);
    const y0 = await js('window.scrollY');
    await js(`(${E}.save(), true)`);
    await waitEdit('!window.__axMark'); await sleep(200);
    const rl = { mark: await js('window.__axMark'), sel: await js(`${E}.selected`), h1: await js(`document.querySelectorAll('.ax-main > slide')[${ci}].querySelector('h1').textContent`),
      field: await js(`document.querySelector('textarea.ax-edit-src').value.includes('Colormap, edited')`), y0, y: await js('window.scrollY'),
      hist: await js(`${E}.history`) };
    check('panel writable: saving a chart slide reloads the page, file and cell have the text, selection, scroll position and history survive',
      rl.mark === undefined && rl.sel === ci && rl.h1 === 'Colormap, edited' && rl.field && (await file()).includes('<h1>Colormap, edited</h1>')
      && rl.y0 > 0 && Math.abs(rl.y - rl.y0) <= 2 && rl.hist.undo >= 1, JSON.stringify(rl));
    await js('window.__axMark = 1');

    // --- Multi-selection, actions on the selection, undo and redo -------------
    const press = async (k, code, vk, modifiers = 0) => {
      await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, text: k.length === 1 && !(modifiers & 2) ? k : undefined });
      await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
    };
    const SHIFT = 8, CTRL = 2;
    const ctrlKey = (k, mods = 0) => press(k, 'Key' + k.toUpperCase(), k.toUpperCase().charCodeAt(0), CTRL | mods);
    const count = t => [...t.matchAll(/<slide\b/g)].length;
    const sel3 = () => js(`(() => { const E = window.alexplain.edit, cells = [...document.querySelectorAll('.ax-main > slide')];
      return { selection: E.selection.join(), focus: E.selected, sel: cells.map((s, i) => s.classList.contains('ax-edit-selected') ? i : -1).filter(i => i >= 0).join(),
        foc: cells.map((s, i) => s.classList.contains('ax-edit-focus') ? i : -1).filter(i => i >= 0).join(),
        head: document.querySelector('details[data-ax-sec="slide"] > summary').textContent, id: document.querySelector('#ax-edit-f-id'),
        idOff: document.querySelector('#ax-edit-f-id').disabled, src: document.querySelector('.ax-edit-src-none').textContent,
        srcHidden: document.querySelector('textarea.ax-edit-src').hidden }; })()`);
    await js('window.scrollTo(0, 0)'); await sleep(100);
    const s0 = await idx('illustration');
    const three = await js(`${E}.order.slice(${s0}, ${s0 + 3})`);
    await js(`${E}.select(${s0}, false)`);
    const [qx, qy] = await slideAt(s0 + 2);
    for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: qx, y: qy, button: 'left', clickCount: 1, modifiers: SHIFT });
    await sleep(100);
    const m1 = await sel3();
    check('multi: Shift+click selects a range (classes, focus, .selection, panel, no source field)', m1.selection === `${s0},${s0 + 2}`
      && m1.sel === [s0, s0 + 1, s0 + 2].join() && m1.foc === String(s0 + 2) && m1.head === `Slides ${s0 + 1}-${s0 + 3} (3 selected)`
      && m1.idOff && m1.srcHidden && m1.src === '3 slides selected, pick one to edit its source', JSON.stringify(m1));
    await press('ArrowRight', 'ArrowRight', 39, SHIFT);
    const m2 = await sel3();
    await press('ArrowLeft', 'ArrowLeft', 37, SHIFT);
    const m3 = await sel3();
    check('multi: Shift+arrows move the focus, the anchor stays', m2.selection === `${s0},${s0 + 3}` && m3.selection === `${s0},${s0 + 2}`, JSON.stringify([m2.selection, m3.selection]));
    await shot('edit-multi');
    await segBtn('transition', 'stay');
    const t3 = await file();
    check('multi: a segment writes one set-attr over the range (transition="stay" on all three)',
      three.every(id => tagOf(t3, id) === `<slide id="${id}" transition="stay">`), JSON.stringify(three.map(id => tagOf(t3, id))));
    await segBtn('transition', 'auto');
    // Dragging a slide of the selection moves the whole selection; the selection follows.
    const im = await idx('image');
    let prevO = await js(`${E}.order.join()`);
    await dragTo(await slideAt(s0 + 1), await slideAt(im, 0.1));
    await waitOrder(prevO); await sleep(450);
    const dm = { order: await js(`${E}.order.slice(${im}, ${im + 4}).join()`), selection: await js(`${E}.selection.join()`) };
    check('multi: dragging a selected slide moves the whole range, the selection follows', dm.order === [...three, 'image'].join()
      && dm.selection === `${im},${im + 2}` && (await domIds()) === fileIds(await file()), JSON.stringify(dm));
    // Del: the range to the backup; Ctrl+Z back (file identical), Ctrl+Y again, Ctrl+Z again.
    const beforeDel = await file();
    const h0 = await js(`${E}.history`);
    await press('Delete', 'Delete', 46); await idle(); await sleep(400);
    const bk = await file();
    check('Del: the selection goes to the backup (hidden in the file, after the rule)', three.every(id => tagOf(bk, id) === `<slide id="${id}" hidden>`)
      && (await js(`${E}.order.slice(${E}.rule, ${E}.rule + 3).join()`)) === three.join() && (await domIds()) === fileIds(bk), JSON.stringify(three.map(id => tagOf(bk, id))));
    await ctrlKey('z'); await idle(); await sleep(400);
    const un = { same: (await file()) === beforeDel, hist: await js(`${E}.history`), msg: await js(`document.querySelector('.ax-edit-msg').textContent`),
      mark: await js('window.__axMark'), order: (await domIds()) === fileIds(beforeDel) };
    check('Ctrl+Z: the backup move is undone, the file is as before, live', un.same && un.order && un.mark === 1 && un.msg.startsWith('Undone')
      && un.hist.redo === 1 && un.hist.undo === h0.undo, JSON.stringify(un));
    await js(`document.querySelectorAll('.ax-main > slide')[${im}].scrollIntoView({ block: 'center' })`); await sleep(150);
    await shot('edit-after-undo');
    await ctrlKey('y'); await idle(); await sleep(400);
    const re = await file();
    check('Ctrl+Y: redone, the slides are backup again', three.every(id => tagOf(re, id) === `<slide id="${id}" hidden>`) && (await js(`${E}.history`)).redo === 0,
      JSON.stringify(await js(`${E}.history`)));
    await ctrlKey('z'); await idle(); await sleep(400);
    check('Ctrl+Z after Ctrl+Y: as before again', (await file()) === beforeDel);

    // Shift+Del deletes, Ctrl+Z inserts it back with its id, Ctrl+Y deletes again: all live.
    const consistent = async () => {
      const t = await file();
      return (await domIds()) === fileIds(t) && (await js(`document.querySelectorAll('.ax-main > slide').length`)) === count(t)
        && (await js(`${E}.order.length`)) === count(t)
        && (await js(`(() => { const x = [...document.querySelectorAll('.ax-main > slide')].map(s => s.dataset.axIndex); return new Set(x).size === x.length; })()`))
        && (await js(`[...document.querySelectorAll('.ax-main > slide')].map(s => s.querySelector(':scope > .ax-edit-badge > b')?.textContent).join()`))
          === Array.from({ length: count(t) }, (_, i) => String(i + 1)).join();
    };
    const pi = await idx('placed');
    await js(`${E}.select(${pi})`);
    const beforeRm = await file();
    await press('Delete', 'Delete', 46, SHIFT);
    const r1 = await lived();
    const rm = await file();
    const rmS = { ...r1, gone: !rm.includes('id="placed"'), n: count(rm), was: count(beforeRm), hist: await js(`${E}.history`), slides: await js(`${E}.order.length`),
      ok: await consistent() };
    check('Shift+Del: the slide is deleted from the file and the page (live), the slide after it is selected',
      rmS.mark === 1 && rmS.gone && rmS.n === rmS.was - 1 && rmS.slides === TOUR - 1 && rmS.sel === pi && rmS.hist.undo >= 1 && rmS.ok, JSON.stringify(rmS));
    await ctrlKey('z');
    const r2 = { ...(await lived()), ok: await consistent(), hud: await js(`!!document.querySelector('slide#placed > .ax-print-hud')`) };
    check('Ctrl+Z after a delete: the slide is back with its id at its place (file as before), live, with its print footer',
      (await file()) === beforeRm && r2.mark === 1 && r2.sel === pi && r2.ok && r2.hud && (await js(`${E}.order[${pi}]`)) === 'placed', JSON.stringify(r2));
    await ctrlKey('y');
    await lived();
    check('Ctrl+Y: deleted again', !(await file()).includes('id="placed"') && (await js(`${E}.order.length`)) === TOUR - 1 && (await consistent()));
    await ctrlKey('z');
    await lived();

    // Ctrl+D duplicates without the id, N adds the template slide after the selection.
    const hd2 = await idx('heading');
    await js(`${E}.select(${hd2})`);
    const beforeDup = await file();
    await ctrlKey('d');
    const r3 = { ...(await lived()), ok: await consistent() };
    const dup = await file();
    const dupS = { ...r3, n: count(dup) - count(beforeDup), id: await js(`${E}.order[${hd2 + 1}]`),
      src: await js(`${E}.source(${hd2 + 1})`), orig: await js(`${E}.source(${hd2})`) };
    check('Ctrl+D: a copy without id right after the slide, selected, live', dupS.mark === 1 && dupS.ok && dupS.n === 1 && dupS.id === '' && dupS.sel === hd2 + 1
      && dupS.src === dupS.orig.replace(' id="heading"', '') && existsSync(join(deckDir, 'index.html.bak')), JSON.stringify(dupS));
    await press('n', 'KeyN', 78);
    const r4 = { ...(await lived()), ok: await consistent(), h1: await js(`document.querySelectorAll('.ax-main > slide')[${hd2 + 2}].querySelector('h1')?.textContent`) };
    const nw = { ...r4, src: await js(`${E}.source(${hd2 + 2})`), n: count(await file()) - count(dup) };
    check('N: the new slide template after the selection, selected, live', nw.mark === 1 && nw.ok && nw.h1 === 'Heading' && nw.n === 1 && nw.sel === hd2 + 2
      && /^<slide>\s*<h1>Heading<\/h1>\s*<p>One statement\.<\/p>\s*<\/slide>$/.test(nw.src), JSON.stringify(nw));

    // Copy and paste as text (copyText / pasteText, no system clipboard).
    await js(`${E}.select(${hd2})`); await js(`${E}.extend(${hd2 + 1})`);
    const ct = await js(`${E}.copyText()`);
    check('copyText: the sources of the selection with a blank line between', ct === (await js(`${E}.source(${hd2})`)) + '\n\n' + (await js(`${E}.source(${hd2 + 1})`)), JSON.stringify(ct.slice(0, 80)));
    const beforePaste = await file();
    const pasteRet = await js(`${E}.pasteText('hello, no slides here')`);
    const pm = await js(`document.querySelector('.ax-edit-msg').textContent`);
    check('paste of text without <slide> blocks says so and changes nothing', pasteRet.ok === false && pm.includes('no <slide> blocks') && (await file()) === beforePaste, pm);
    await js(`(${E}.pasteText(${JSON.stringify('<slide id="title"><h1>Pasted one</h1></slide>\n\n<!-- c -->\n<slide id="pasted-new"><h1>Pasted two</h1></slide>')}), true)`);
    const r5 = { ...(await lived()), ok: await consistent() };
    const pt = await file();
    check('pasteText: both blocks inserted after the selection (live), an existing id stripped, a new one kept, the pasted range selected',
      r5.mark === 1 && r5.ok && pt.includes('<slide><h1>Pasted one</h1></slide>') && pt.includes('<slide id="pasted-new"><h1>Pasted two</h1></slide>')
      && count(pt) === count(beforePaste) + 2 && (await js(`${E}.selection.join()`)) === `${hd2 + 2},${hd2 + 3}`
      && (await js(`${E}.order[${hd2 + 3}]`)) === 'pasted-new', JSON.stringify([r5, await js(`${E}.selection`)]));

    // --- Templates: the chooser (Shift+N, the chevron), inserting from it ------
    {
      const SHIFT_N = () => press('N', 'KeyN', 78, SHIFT);
      const tp = () => js(`(() => { const c = document.querySelector('.ax-edit-tpls'), tiles = [...c.querySelectorAll('.ax-edit-tpl')];
        const r = c.getBoundingClientRect(), b = document.querySelector('.ax-edit-btn-more').getBoundingClientRect();
        return { open: !c.hidden, n: tiles.length, ids: tiles.map(t => t.dataset.axTemplate).join(),
          labels: tiles.map(t => t.querySelector('.ax-edit-tpl-cap > span:last-child').textContent).join('|'),
          keys: tiles.map(t => t.querySelector('kbd').textContent).join(''),
          active: tiles.findIndex(t => t.classList.contains('ax-edit-tpl-active')),
          minis: tiles.filter(t => t.querySelector('.ax-edit-tpl-view > slide')).length,
          placed: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight
            && (r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom),
          expanded: document.querySelector('.ax-edit-btn-more').getAttribute('aria-expanded'),
          slides: document.querySelectorAll('slide').length - tiles.length, cells: document.querySelectorAll('.ax-main > slide').length }; })()`);
      const nSlides = () => js(`document.querySelectorAll('.ax-main > slide').length`);
      const ti = await idx('heading');
      await js(`${E}.select(${ti})`);
      await js(`document.querySelectorAll('.ax-main > slide')[${ti}].scrollIntoView({ block: 'center' })`); await sleep(100);
      const n0 = await nSlides(), labels = (await js(`${E}.templates`)).map(t => t.label).join('|');
      await SHIFT_N(); await sleep(150);
      const c1 = await tp();
      check('chooser: Shift+N opens it next to the panel button (in the window, not over the button): eleven tiles with a miniature and label each, numbers 1 to 0 on the first ten, the first active',
        c1.open && c1.n === 11 && c1.ids === 'text,list,statement,split,picture,panel,notes,section,quote,columns,demo' && c1.labels === labels
        && c1.keys === '1234567890' && c1.active === 0 && c1.minis === 11 && c1.placed && c1.expanded === 'true' && c1.cells === n0, JSON.stringify(c1));
      await sleep(250);   // the ambient glow of the picture miniature
      check('chooser: the picture miniature glows (ambient), the section miniature has its texture',
        await js(`(() => { const t = s => document.querySelector('.ax-edit-tpl[data-ax-template="' + s + '"] slide');
          return !!t('picture').querySelector(':scope > canvas.ax-ambient') && !!t('section').querySelector(':scope > .ax-print-texture')
            && t('section').dataset.axTexture === getComputedStyle(document.documentElement).getPropertyValue('--ax-texture-chapter').trim(); })()`));
      await shot('edit-chooser-dark');
      await press('ArrowRight', 'ArrowRight', 39); await press('ArrowDown', 'ArrowDown', 40);
      const c2 = await tp();
      await key('Escape'); await sleep(100);
      const c3 = { ...(await tp()), edit: await js(`location.search.includes('edit') && window.__axMark === 1`), sel: await js(`${E}.selected`) };
      check('chooser: arrows move the active tile (right one, down a row), Esc closes it and stays in the overview',
        c2.active === 3 && !c3.open && c3.n === 0 && c3.expanded === 'false' && c3.edit && c3.sel === ti && (await nSlides()) === n0, JSON.stringify([c2.active, c3]));
      for (const th of ['light']) {
        await themeTo(th);
        await SHIFT_N(); await sleep(400);
        await shot('edit-chooser-' + th);
        await key('Escape'); await sleep(100);
      }
      await themeTo('dark');
      // The chevron toggles it; a press outside or a new selection closes it.
      const more = await js(`(() => { const r = document.querySelector('.ax-edit-btn-more').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await click(...more); await sleep(150);
      const o1 = (await tp()).open;
      await click(...more); await sleep(150);
      const o2 = (await tp()).open;
      await click(...more); await sleep(150);
      await click(12, 12); await sleep(150);
      const o3 = (await tp()).open;
      await js(`${E}.chooser(true)`);
      await js(`${E}.select(${ti + 1})`);
      const o4 = (await tp()).open;
      await js(`${E}.select(${ti})`);
      check('chooser: the chevron opens and closes it, a press outside closes it, so does a new selection', o1 && !o2 && !o3 && !o4, JSON.stringify([o1, o2, o3, o4]));

      // Inserting: 4 (Text and picture) by key, live, after the selection, selected.
      const ins = async () => ({ ...(await lived()), ok: await consistent(), n: await nSlides() });
      const cellOf = i => `document.querySelectorAll('.ax-main > slide')[${i}]`;
      await SHIFT_N(); await sleep(100);
      await press('4', 'Digit4', 52);
      const a1 = { ...(await ins()), layout: await js(`${cellOf(ti + 1)}.getAttribute('layout')`),
        img: await js(`${cellOf(ti + 1)}.querySelector('img')?.getAttribute('src')`),
        drawn: await js(`(() => { const i = ${cellOf(ti + 1)}.querySelector('img'); return i.complete && i.naturalWidth > 0; })()`),
        src: await js(`${E}.source(${ti + 1})`), lint: await js(`(() => { const l = document.querySelector('.ax-edit-lint'); return l.hidden ? '' : l.textContent; })()`),
        open: (await tp()).open };
      check('chooser: 4 inserts "Text and picture" after the selection, live, selected; DOM, file, badges and indices agree',
        a1.mark === 1 && a1.ok && a1.n === n0 + 1 && a1.sel === ti + 1 && a1.layout === 'split' && !a1.open, JSON.stringify(a1));
      check('chooser: the placeholder resolves from the deck (../../engine/), the source is indented like the file, the lint line names the placeholder',
        a1.img === '../../engine/placeholder.svg' && a1.drawn && /^<slide layout="split">\r?\n    <h1>Heading<\/h1>\r?\n    <img src="\.\.\/\.\.\/engine\/placeholder\.svg" alt="">/.test(a1.src)
        && /\r?\n  <\/slide>$/.test(a1.src) && a1.lint.includes('placeholder picture'), JSON.stringify(a1));
      // A click on a tile: Picture with a panel.
      await click(...more); await sleep(150);
      await js(`document.querySelector('.ax-edit-tpl[data-ax-template="panel"]').scrollIntoView({ block: 'nearest' })`);
      const gl = await js(`(() => { const r = document.querySelector('.ax-edit-tpl[data-ax-template="panel"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      await click(...gl);
      const a2 = { ...(await ins()), layout: await js(`${cellOf(ti + 2)}.getAttribute('layout')`),
        panel: await js(`(() => { const g = ${cellOf(ti + 2)}.querySelector('.smoke'); return g ? g.style.left + ' ' + g.style.width : ''; })()`),
        hud: await js(`!!${cellOf(ti + 2)}.querySelector(':scope > .ax-print-hud')`) };
      check('chooser: a click on a tile inserts "Picture with a panel" live (full bleed, smoke placed by at, bare)', a2.mark === 1 && a2.ok && a2.n === n0 + 2
        && a2.sel === ti + 2 && a2.layout === 'full' && a2.panel === '160px ', JSON.stringify(a2));
      // The API: Picture, whose glow appears in the cell right away.
      await js(`${E}.newFrom('picture')`);
      const a3 = { ...(await ins()) };
      await sleep(300);
      const glow = () => js(`(() => { const g = ${cellOf(ti + 3)}.querySelector(':scope > canvas.ax-ambient'); return g ? g.width * g.height : 0; })()`);
      a3.glow = await glow();
      check('newFrom("picture"): inserted live after the selection, its picture glows in the cell (ambient)', a3.mark === 1 && a3.ok && a3.n === n0 + 3
        && a3.sel === ti + 3 && a3.glow > 0 && (await js(`${cellOf(ti + 3)}.querySelector('img').hasAttribute('ambient')`)), JSON.stringify(a3));
      await js(`${cellOf(ti + 1)}.scrollIntoView({ block: 'center' })`); await sleep(150);
      await shot('edit-template-inserted');
      await themeTo('light'); await sleep(300);
      await shot('edit-template-inserted-light');
      await themeTo('dark'); await sleep(150);
      // Undo and redo of an insert, live; the glow comes back with the slide.
      const withPic = await file();
      await ctrlKey('z');
      const u1 = { ...(await ins()), gone: !(await js(`${cellOf(ti + 3)}?.querySelector('img[ambient]') ? true : false`)) };
      const afterUndo = await file();
      await ctrlKey('y');
      const u2 = { ...(await ins()) };
      await sleep(300);
      u2.glow = await glow();
      check('chooser: Ctrl+Z takes the inserted slide out again and Ctrl+Y puts it back, both live; the glow comes back',
        u1.mark === 1 && u1.ok && u1.n === n0 + 2 && u1.gone && count(afterUndo) === count(withPic) - 1 && u2.mark === 1 && u2.ok
        && u2.n === n0 + 3 && u2.sel === ti + 3 && u2.glow > 0 && (await file()) === withPic, JSON.stringify([u1, u2]));
      // N still inserts the default (Text); a range gets the template after its end.
      await press('n', 'KeyN', 78);
      const a4 = { ...(await ins()), h1: await js(`${cellOf(ti + 4)}.querySelector('h1')?.textContent`), p: await js(`${cellOf(ti + 4)}.querySelector('p')?.textContent`) };
      check('N after the chooser: still the Text template, live', a4.mark === 1 && a4.ok && a4.sel === ti + 4 && a4.h1 === 'Heading' && a4.p === 'One statement.', JSON.stringify(a4));
      await js(`${E}.select(${ti + 1})`); await js(`${E}.extend(${ti + 2})`);
      await SHIFT_N(); await sleep(100);
      await press('8', 'Digit8', 56);
      const a5 = { ...(await ins()), tex: await js(`${cellOf(ti + 3)}.dataset.axTexture || ''`), h2: await js(`${cellOf(ti + 3)}.querySelector('h2')?.textContent`),
        copy: await js(`${cellOf(ti + 3)}.querySelectorAll(':scope > .ax-print-texture').length`), selection: await js(`${E}.selection.join()`) };
      check('chooser on a range: 8 inserts "Section" after the end of the range, live, with its texture', a5.mark === 1 && a5.ok
        && a5.selection === `${ti + 3},${ti + 3}` && a5.h2 === 'Chapter' && a5.tex !== '' && a5.copy === 1, JSON.stringify(a5));
      // The demo template sets up a <demo>: the page reloads, the selection survives,
      // the placeholders left in the deck are reported (wanted here).
      const warnFrom = warnings.length;
      await js(`(${E}.newFrom('demo'), true)`);
      const r6 = await reloaded();
      const a6 = { ...r6, ok: await consistent(), src: await js(`${cellOf(ti + 4)}.querySelector('demo')?.getAttribute('src')`), n: await nSlides() };
      const ph = warnings.slice(warnFrom).filter(w => w.includes('placeholder'));
      check('newFrom("demo"): reloads, the demo points at the engine placeholder, the new slide is selected', a6.mark === undefined && a6.ok
        && a6.sel === ti + 4 && a6.src === '../../engine/placeholder-demo.html' && a6.n === n0 + 6, JSON.stringify(a6));
      check('after the reload the deck warns about every placeholder left (pictures and the demo)', ph.length === 4
        && ph.filter(w => w.includes('placeholder picture')).length === 3 && ph.some(w => w.includes('placeholder demo')) && ph.every(w => /Slide \d+: /.test(w)),
        ph.join('\n  '));
      for (let i = warnings.length - 1; i >= warnFrom; i--) if (warnings[i].includes('placeholder')) warnings.splice(i, 1);
      // The demo placeholder itself, opened in the talk: there, themed, no 404.
      const demoUrl = `http://127.0.0.1:${pyPort}/engine/placeholder-demo.html`;
      check('the demo placeholder is served from the engine', (await fetch(demoUrl).then(r => r.status).catch(() => 0)) === 200);
    }

    // The file changes on disk behind the page's back: 409, the panel needs a reload.
    await writeFile(join(deckDir, 'index.html'), (await file()) + '\n<!-- edited elsewhere -->\n');
    const changed = await file();
    await segBtn('transition', 'cut');
    const st = await js(`(() => { const p = document.querySelector('.ax-edit-panel'), m = p.querySelector('.ax-edit-msg');
      return { kind: m.dataset.kind, msg: m.textContent, stale: document.documentElement.classList.contains('ax-edit-stale'),
        off: [...p.querySelectorAll('input:not([type=range]), .ax-edit-seg > button')].every(c => c.disabled),
        ro: p.querySelector('textarea.ax-edit-src').readOnly }; })()`);
    check('panel writable: a file changed on disk answers 409, the panel says reload and turns everything off', st.kind === 'error'
      && /reload/i.test(st.msg) && st.stale && st.off && st.ro && (await file()) === changed, JSON.stringify(st));
    for (let i = errors.length - 1; i >= 0; i--) if (/^Failed to load resource: .*409.* \S+\/_alexplain\/edit$/.test(errors[i])) errors.splice(i, 1);
  }

  // Backup slides, writable: three below the rule and back.
  const bFile = join(tmp, 'tests', 'fixtures', 'backup', 'index.html');
  await openUrl(`http://127.0.0.1:${pyPort}/tests/fixtures/backup/index.html?edit`);
  await waitEdit(); await sleep(300);
  await dragTo(await slideAt(3), await slideAt(5, 0.9), true);
  const note = await js(`(() => { const m = document.querySelector('.ax-edit-marker.ax-on');
    return m ? m.querySelector('.ax-edit-change').textContent + '|' + m.querySelector('.ax-edit-warn').textContent : null; })()`);
  check('backup ?edit writable: dragging past the rule shows "to backup"', note === 'to backup|', JSON.stringify(note));
  await shot('edit-backup-drag');
  const [rx, ry] = await slideAt(5, 0.9);
  await js('window.__axMark = 1');
  // The glide: slide#three gets .ax-edit-flip after the drop. Recorded by an
  // observer when it happens (the class lives FLIP_MS + 80 ms; a poll after
  // the save can come after it under load, as for the FLIP probe above).
  await js(`(() => { const s = document.querySelector('slide#three'); window.__axFlip = false;
    new MutationObserver((_, o) => { if (s.classList.contains('ax-edit-flip')) { window.__axFlip = true; o.disconnect(); } })
      .observe(s, { attributes: true, attributeFilter: ['class'] }); return true; })()`);
  prev = await js(`window.alexplain.edit.order.join()`);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rx, y: ry, button: 'left', buttons: 0, clickCount: 1 });
  await waitOrder(prev);
  const ruleFlip = await js('window.__axFlip');
  await sleep(450);
  const b1 = await js(`(() => { const E = window.alexplain.edit, rule = document.querySelector('.ax-edit-rule'), three = document.querySelector('slide#three');
    return { mark: window.__axMark, order: E.order.join(), hidden: E.hidden.join(), rule: E.rule, prev: rule.previousElementSibling.id,
      attr: three.hasAttribute('hidden'), dim: Number(getComputedStyle(three).opacity) < 1,
      badge: three.querySelector('.ax-edit-badge').textContent, counts: document.querySelector('.ax-edit-counts').textContent }; })()`);
  const t1 = await readFile(bFile, 'utf8');
  check('backup ?edit writable: three dropped below the rule gets hidden in the file and lands in the backup row, live',
    b1.mark === 1 && b1.order === 'one,two,mid,four,spare,three' && b1.hidden === 'false,false,true,false,true,true' && b1.rule === 4 && b1.prev === 'four'
    && b1.attr && b1.dim && b1.badge.includes('backup') && b1.counts === '3 slides, 3 backup, 1 chain' && /<slide id="three" hidden>/.test(t1)
    && (await domIds()) === fileIds(t1), JSON.stringify(b1));
  check('backup ?edit writable: the slide glides into the backup row', ruleFlip, String(ruleFlip));
  await shot('edit-backup-after');
  prev = await js(`window.alexplain.edit.order.join()`);
  await dragTo(await slideAt(5), await slideAt(0, 0.1));
  await waitOrder(prev); await sleep(450);
  const b2 = await js(`(() => { const E = window.alexplain.edit; return { mark: window.__axMark, order: E.order.join(), hidden: E.hidden.join(), rule: E.rule,
    badge: document.querySelector('slide#three .ax-edit-badge').textContent }; })()`);
  const t2 = await readFile(bFile, 'utf8');
  check('backup ?edit writable: dragged back above the rule, hidden is removed again, live',
    b2.mark === 1 && b2.order === 'three,one,two,mid,four,spare' && b2.hidden === 'false,false,false,true,false,true' && b2.rule === 5
    && !b2.badge.includes('backup') && /<slide id="three">/.test(t2) && (await domIds()) === fileIds(t2), JSON.stringify(b2));

  // An empty backup area: the same deck without hidden slides; a drop
  // anywhere below the rule appends to the backup (k = n).
  const eFile = join(tmp, 'tests', 'fixtures', 'backup', 'empty.html');
  await writeFile(eFile, (await readFile(join(REPO, 'tests', 'fixtures', 'backup', 'index.html'), 'utf8')).replace(/ hidden>/g, '>'));
  await openUrl(`http://127.0.0.1:${pyPort}/tests/fixtures/backup/empty.html?edit`);
  await waitEdit(); await sleep(300);
  const er = await js(`(() => { const r = document.querySelector('.ax-edit-rule').getBoundingClientRect();
    return { rule: window.alexplain.edit.rule, n: window.alexplain.edit.order.length, x: r.left + 200, y: r.bottom + 60, prev: document.querySelector('.ax-edit-rule').previousElementSibling.id }; })()`);
  await dragTo(await slideAt(1), [er.x, er.y], true);
  const eNote = await js(`(() => ({ change: document.querySelector('.ax-edit-marker.ax-on .ax-edit-change')?.textContent,
    ruleOn: document.querySelector('.ax-edit-rule').classList.contains('ax-on') }))()`);
  check('backup ?edit writable: empty backup area under the rule is a drop target ("to backup", rule lit)', er.rule === 6 && er.n === 6
    && er.prev === 'spare' && eNote.change === 'to backup' && eNote.ruleOn, JSON.stringify([er, eNote]));
  await shot('edit-backup-empty');
  prev = await js(`window.alexplain.edit.order.join()`);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: er.x, y: er.y, button: 'left', buttons: 0, clickCount: 1 });
  await waitOrder(prev); await sleep(450);
  const b3 = await js(`(() => { const E = window.alexplain.edit; return { order: E.order.join(), hidden: E.hidden.join(), rule: E.rule }; })()`);
  check('backup ?edit writable: the drop into the empty area appends the slide as backup',
    b3.order === 'one,mid,three,four,spare,two' && b3.hidden === 'false,false,false,false,false,true' && b3.rule === 5
    && /<slide id="two" hidden>/.test(await readFile(eFile, 'utf8')), JSON.stringify(b3));
  // Above the rule never gives a backup drop, even next to the rule's left end.
  await dragTo(await slideAt(0), [er.x, (await js(`document.querySelector('.ax-edit-rule').getBoundingClientRect().top`)) - 12], true);
  check('backup ?edit writable: just above the rule the drop stays in the talk', await js(`(() => {
    const m = document.querySelector('.ax-edit-marker.ax-on'); return !document.querySelector('.ax-edit-rule.ax-on')
      && (!m || m.querySelector('.ax-edit-change').textContent === ''); })()`));
  await key('Escape'); await sleep(100);
  await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: er.x, y: er.y, button: 'left', buttons: 0, clickCount: 1 });
  await sleep(200);

  // The Skin row, writable (a copy of the backup deck in riso with the cycle
  // riso, slate): the select previews and writes nothing, Write to deck is on
  // only while the view differs and writes skin and nothing else, a reload
  // keeps the preview (also one outside the cycle), the file's skin is named.
  const kFile = join(tmp, 'tests', 'fixtures', 'backup', 'skin.html');
  const kOrig = (await readFile(join(REPO, 'tests', 'fixtures', 'backup', 'index.html'), 'utf8'))
    .replace('<deck footer="{n} / {total}">', '<deck footer="{n} / {total}" skin="riso-dark" skins="riso-dark slate">');
  await writeFile(kFile, kOrig);
  const kUrl = q => `http://127.0.0.1:${pyPort}/tests/fixtures/backup/skin.html?edit${q}`;
  const kRow = () => js(`(() => { const f = document.querySelector('#ax-edit-f-skin'), b = document.querySelector('#ax-edit-w-skin'),
    n = document.querySelector('.ax-edit-skin-file');
    return { skin: window.alexplain.skin, sel: f.value, on: !b.disabled, note: n.hidden ? null : n.textContent,
      stored: sessionStorage.getItem('alexplain-skin:' + location.pathname) }; })()`);
  const kPick = pickSkin;
  const kWrite = async () => {
    const r = await js(`(() => { const b = document.querySelector('#ax-edit-w-skin'); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await click(r[0], r[1]);
    await js('window.alexplain.edit.idle.then(() => true)');
  };
  await openUrl(kUrl(''));
  await waitEdit();
  const k0 = await kRow();
  check('skin ?edit writable: file and view riso: the select on riso, Write to deck off, no file note', k0.skin === 'riso-dark' && k0.sel === 'riso-dark' && !k0.on && k0.note === null,
    JSON.stringify(k0));
  await kPick('brutal-dark');
  const k1 = { ...(await kRow()), file: await readFile(kFile, 'utf8') };
  check('skin ?edit writable: choosing brutal shows it and does not touch the file; Write to deck on, "In the file: riso"',
    k1.skin === 'brutal-dark' && k1.file === kOrig && k1.on && k1.note === 'In the file: riso-dark' && !existsSync(kFile + '.bak'), JSON.stringify({ ...k1, file: undefined }));
  await openUrl(kUrl(''));
  await waitEdit();
  const k2 = { ...(await kRow()), file: await readFile(kFile, 'utf8') };
  check('skin ?edit writable: a reload keeps the preview brutal (outside the cycle riso slate), still not written', k2.skin === 'brutal-dark' && k2.sel === 'brutal-dark'
    && k2.on && k2.note === 'In the file: riso-dark' && k2.stored === '["riso-dark","brutal-dark"]' && k2.file === kOrig, JSON.stringify({ ...k2, file: undefined }));
  await kPick('riso-dark');
  const k3 = { ...(await kRow()), file: await readFile(kFile, 'utf8') };
  check('skin ?edit writable: back to the file\'s riso with the select alone: Write to deck off, the note gone, nothing written', k3.skin === 'riso-dark'
    && !k3.on && k3.note === null && k3.file === kOrig, JSON.stringify({ ...k3, file: undefined }));
  await kPick('brutal-dark');
  await kWrite();
  const k4 = { ...(await kRow()), file: await readFile(kFile, 'utf8') };
  check('skin ?edit writable: Write to deck writes skin="brutal" and changes nothing else in the file', k4.file === kOrig.replace(' skin="riso-dark"', ' skin="brutal-dark"'),
    JSON.stringify(k4.file.split('\n').filter((l, i) => l !== kOrig.split('\n')[i])));
  check('skin ?edit writable: after the write file and view agree: Write to deck off, no note, the view stays brutal', k4.skin === 'brutal-dark' && k4.sel === 'brutal-dark'
    && !k4.on && k4.note === null, JSON.stringify({ ...k4, file: undefined }));
  await openUrl(kUrl(''));
  await waitEdit();
  const k5 = await kRow();
  check('skin ?edit writable: reload after the write: brutal from the file, Write to deck off', k5.skin === 'brutal-dark' && !k5.on && k5.note === null, JSON.stringify(k5));
  // Shift+T previews the next skin of the cycle (brutal, riso, slate): the same as the select.
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'T', code: 'KeyT', windowsVirtualKeyCode: 84, text: 'T', modifiers: 8 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'T', code: 'KeyT', windowsVirtualKeyCode: 84, modifiers: 8 });
  await waitFor(`window.alexplain.skin === 'riso-dark' && document.querySelector('#ax-edit-f-skin').value === 'riso-dark'`, 'Shift+T to riso');
  const k6 = { ...(await kRow()), file: await readFile(kFile, 'utf8') };
  check('skin ?edit writable: Shift+T previews riso, the select follows, Write to deck on, "In the file: brutal", nothing written', k6.on
    && k6.note === 'In the file: brutal-dark' && k6.file === kOrig.replace(' skin="riso-dark"', ' skin="brutal-dark"'), JSON.stringify({ ...k6, file: undefined }));
  // slate is written as no attribute; undo writes brutal back and shows it.
  await kPick('slate');
  await kWrite();
  const k7 = await readFile(kFile, 'utf8');
  check('skin ?edit writable: Write to deck with slate removes the attribute, nothing else', k7 === kOrig.replace(' skin="riso-dark"', ''), JSON.stringify(k7.slice(0, 600)));
  await js('window.alexplain.edit.undo()'); await js('window.alexplain.edit.idle.then(() => true)');
  await waitFor(`window.alexplain.skin === 'brutal-dark' && document.querySelector('#ax-edit-f-skin').value === 'brutal-dark'`, 'undo to brutal');
  const k8 = { ...(await kRow()), file: await readFile(kFile, 'utf8') };
  // Undo puts the attribute back at the end of the tag; apart from that the file is the original.
  const noSkin = t => t.replace(/ skin="[^"]*"/, '');
  check('skin ?edit writable: undo writes skin="brutal" back and shows it, Write to deck off', /<deck [^>]*\bskin="brutal-dark"/.test(k8.file)
    && noSkin(k8.file) === noSkin(kOrig) && k8.sel === 'brutal-dark' && !k8.on, JSON.stringify({ ...k8, file: k8.file.match(/<deck [^>]*>/)?.[0] }));
  // ?skin= in the address: the select shows it, the file's skin is named, Write to deck on.
  await openUrl(kUrl('&skin=fjord'));
  await waitEdit();
  const k9 = { ...(await kRow()), file: await readFile(kFile, 'utf8') };
  check('skin ?edit writable: ?skin=fjord: the select shows fjord, "In the file: brutal", Write to deck on, nothing written', k9.skin === 'fjord' && k9.sel === 'fjord'
    && k9.on && k9.note === 'In the file: brutal-dark' && k9.file === k8.file, JSON.stringify({ ...k9, file: undefined }));
});


section('flow', async () => {
  // The vertical flow (--ax-flow: column; deck.js, core/nav.js, texture.js) on
  // tests/fixtures/flow/ with the deck's own skins: skin/skin.css a column in
  // both modes (the progress bar as a scrollbar from --ax-progress), mode.css
  // a column in dark and the row in light, grid.css on a 24 px grid with grid
  // spacing, css.css a texture drawn in CSS.
  const fixture = (q = '', hash = '') => openUrl(`${base}/tests/fixtures/flow/index.html${q}${hash}`);
  const size = async (w, h) => { await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(300); await settle(); };
  const cam = () => js(`(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.ax-main')).transform); return [m.e, m.f]; })()`);
  const band = () => js(`(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.ax-layer:not(.ax-main)')).transform); return [m.e, m.f]; })()`);
  const lay = () => js(`[...document.querySelectorAll('.ax-main > slide')].map(s => s.style.left + ',' + s.style.top).join(' ')`);
  const column = step => Array.from({ length: 9 }, (_, i) => `0px,${i * step}px`).join(' ');
  const flowMark = () => js('document.documentElement.dataset.axFlow');
  const goTo = async id => { await goId(id); await settle(); };
  const same = (a, b) => a.every((v, k) => Math.abs(v - b[k]) <= 2);
  await fixture();
  const bg = (await rgbOf(await cssVar('--ax-bg'))).match(/\d+/g).map(Number);

  check('flow: the skin\'s --ax-flow: column marks <html data-ax-flow="column">', (await flowMark()) === 'column');
  check('flow: slides top to bottom, 1080 apart at 16:9', (await lay()) === column(1080), await lay());
  const period = () => cssVar('--ax-slide-period', '.ax-stage');
  check('flow: --ax-slide-period is the pitch along the column (1080px)', (await period()) === '1080px', await period());
  await goTo('two');
  check('flow: paging moves the camera down, not sideways', same(await cam(), [0, -1080]), JSON.stringify(await cam()));
  // Mid-travel: x stays 0, y between the two slides; the band stands still.
  const mid = await js(`new Promise(r => { window.alexplain.go(2); setTimeout(() => {
    const m = new DOMMatrix(getComputedStyle(document.querySelector('.ax-main')).transform);
    const b = new DOMMatrix(getComputedStyle(document.querySelector('.ax-layer:not(.ax-main)')).transform);
    r([m.e, m.f, b.e, b.f]); }, 450); })`);
  check('flow: mid-travel the camera is between the slides on y only, the band stands still', mid[0] === 0 && mid[1] < -1100 && mid[1] > -2140
    && mid[2] === 0 && mid[3] === 0, JSON.stringify(mid));
  await shot('flow-mid');
  await settle();
  check('flow: on the textured slide the HUD has its texture, the band still stands', (await js(`document.querySelector('.ax-stage > .ax-hud').dataset.axTexture`)) === 'accent'
    && same(await band(), [0, 0]), JSON.stringify(await band()));
  check('flow: --ax-progress on the HUD (slide 3 of 9: 0.25), the skin draws a scrollbar with it', (await cssVar('--ax-progress', '.ax-stage > .ax-hud')) === '0.25'
    && Math.abs((await js(`document.querySelector('.ax-progress > div').getBoundingClientRect().top`)) - 240) < 2,
    await js(`document.querySelector('.ax-progress > div').getBoundingClientRect().top`));
  const tex = await pixelAt(960, 20);
  check('flow: the relief covers the textured slide', tex.some((v, k) => Math.abs(v - bg[k]) > 8), JSON.stringify([tex, bg]));
  await shot('flow-dark-chapter');
  await goTo('placed');
  check('flow: the relief of the slide above does not reach the plain one', same(await pixelAt(960, 3), bg) && same(await pixelAt(960, 1076), bg),
    JSON.stringify([await pixelAt(960, 3), await pixelAt(960, 1076)]));
  check('flow: HUD back to plain', (await js(`document.querySelector('.ax-stage > .ax-hud').dataset.axTexture`)) === '');
  // A morph pair in a column: stays, cleans up.
  await goTo('morph-a');
  await goTo('morph-b');
  check('flow: a morph in a column ends on the slide, clean', same(await cam(), [0, -6 * 1080]) && (await js(clean)) === '0 0 0', JSON.stringify([await cam(), await js(clean)]));

  // 4:3: the strips above and below space the slides; nothing of a neighbour peeks in.
  await size(1440, 1080);
  check('flow: 4:3 lays out anew, slide height plus twice --ax-bleed-y apart', (await lay()) === column(1440)
    && same(await cam(), [0, -6 * 1440]), JSON.stringify([await lay(), await cam()]));
  check('flow: 4:3, --ax-slide-period follows the resize (1440px)', (await period()) === '1440px', await period());
  await goTo('placed');
  check('flow: 4:3, the neighbour\'s texture ends at the window edge', same(await pixelAt(720, 2), bg) && same(await pixelAt(720, 1077), bg),
    JSON.stringify([await pixelAt(720, 2), await pixelAt(720, 1077)]));
  await goTo('chapter-2');
  await shot('flow-dark-4x3-chapter-2');
  check('flow: 4:3, the run of texture fills the window', (await pixelAt(720, 2)).some((v, k) => Math.abs(v - bg[k]) > 8));
  // 21:9: no strips above and below, the band is tiled across the width.
  await size(2560, 1080);
  check('flow: 21:9 back to 1080 apart, the band covers the width', (await lay()) === column(1080)
    && await js(`(() => { const r = document.querySelector('backdrop').getBoundingClientRect(); return r.left <= 0 && r.right >= 2560; })()`), await lay());
  await size(1920, 1080);

  // Live switches, without a reload: a skin with the flow per mode, T.
  await goTo('chapter');
  await js(`window.alexplain.setSkin('skin/mode.css')`);
  check('flow: setSkin to a column skin keeps the column and the slide', (await flowMark()) === 'column' && (await js('window.alexplain.index')) === 2
    && same(await cam(), [0, -2160]));
  await themeTo('light'); await settle();
  const rowLay = await lay();
  check('flow: light of the same skin is a row: laid out anew, the camera on the same slide', (await flowMark()) === 'row'
    && rowLay === Array.from({ length: 9 }, (_, i) => `${i * 1920}px,0px`).join(' ') && same(await cam(), [-3840, 0]), JSON.stringify([rowLay, await cam()]));
  check('flow: T to a row, --ax-slide-period along x (1920px)', (await period()) === '1920px', await period());
  check('flow: in a row the band has its parallax again', Math.abs((await band())[0] - 0.15 * -3840) < 1, JSON.stringify(await band()));
  await shot('flow-light-row');
  await themeTo('dark'); await settle();
  check('flow: back to dark, a column again', (await flowMark()) === 'column' && (await lay()) === column(1080) && same(await cam(), [0, -2160]) && same(await band(), [0, 0]));

  // --ax-slide-spacing: grid rounds the spacing along y (1920 x 1100: 1100 free, 1104 on 24 px).
  await size(1920, 1100);
  check('flow: 1920 x 1100 without a grid, 1100 apart', (await lay()) === column(1100), await lay());
  await js(`window.alexplain.setSkin('skin/grid.css')`);
  check('flow: --ax-slide-spacing: grid rounds the vertical spacing up to whole steps (1104)', (await lay()) === column(1104), await lay());
  check('flow: setSkin to a grid skin, --ax-slide-period the rounded pitch (1104px)', (await period()) === '1104px', await period());
  await size(1920, 1080);

  // kind css: one window per run, along y, the pattern stuck to the slides.
  await js(`window.alexplain.setSkin('skin/css.css')`);
  await goTo('chapter');
  const win = () => js(`[...document.querySelectorAll('.ax-texture-windows > .ax-texture-css')].map(n => { const c = getComputedStyle(n);
    return [n.style.top, n.style.height, c.left, c.width, c.getPropertyValue('--ax-texture-y').trim(), c.getPropertyValue('--ax-texture-period').trim(),
      c.getPropertyValue('--ax-texture-slide-y').trim()].join(' '); })`);
  const w1 = await win();
  check('flow: kind css, a window per run along y (top, height inline; the pattern origin at world 0)',
    w1.join(' / ') === '2160px 2160px 0px 1920px -2160px 1080px 0px / 7560px 1080px 0px 1920px -7560px 1080px 0px', w1.join(' / '));
  await shot('flow-dark-css');
  await size(2560, 1080);
  const w2 = await win();
  check('flow: kind css at 21:9, the window spans the width with the bleed', w2[0] === '2160px 2160px -320px 2560px -2160px 1080px 0px', w2.join(' / '));
  await size(1920, 1080);

  // Hash: the start slide and the camera on it.
  await fixture('', '#placed');
  check('flow: a hash opens on its slide, the camera there', (await js('window.alexplain.index')) === 4 && same(await cam(), [0, -4320]));

  // On paper: stacked as always; the relief of the page, --ax-progress per page.
  await fixture('?print');
  check('flow: ?print stacks the pages as always', await js(`[...document.querySelectorAll('slide')].every((s, i) => Math.abs(s.getBoundingClientRect().top - i * 1080) < 0.5)`));
  check('flow: ?print, the textured page has its relief picture, each page HUD its --ax-progress', await js(`/^url/.test(document.querySelector('slide#chapter-2 > .ax-print-texture').style.backgroundImage)`)
    && (await cssVar('--ax-progress', 'slide#two > .ax-print-hud')) === '0.125');
  await js(`window.alexplain.setSkin('skin/css.css')`);
  check('flow: ?print with kind css, the page origin above the page (--ax-texture-y)', (await js(`document.querySelector('slide#chapter-2 > .ax-print-texture').style.getPropertyValue('--ax-texture-y')`)) === '-3240.00px');
  // ?edit opens as usual (read-only here: the probe for the write endpoint 404s).
  const editErrFrom = errors.length;
  await openUrl(`${base}/tests/fixtures/flow/index.html?edit`);
  await waitEdit(); await sleep(200);
  for (let i = errors.length - 1; i >= editErrFrom; i--) if (/_alexplain\/edit|status of 404/.test(errors[i])) errors.splice(i, 1);
  check('flow: ?edit shows every slide as a cell', (await js(`document.querySelectorAll('.ax-main > slide').length`)) === 9 && (await flowMark()) === 'column');

  // The shipped terminal skin in a column. A sampler logs every frame: [ms,
  // mark, translate of .ax-main and .ax-texture-windows, --ax-progress on the HUD].
  const turnLog = (action, ms) => js(`new Promise(done => {
    const log = [], t0 = performance.now(), r = document.documentElement, hud = document.querySelector('.ax-stage > .ax-hud');
    const f = () => {
      log.push([Math.round(performance.now() - t0), r.dataset.axTurn || '', getComputedStyle(document.querySelector('.ax-main')).translate,
        getComputedStyle(document.querySelector('.ax-texture-windows')).translate, getComputedStyle(hud).getPropertyValue('--ax-progress').trim()]);
      if (performance.now() - t0 < ${ms}) requestAnimationFrame(f); else done(log);
    };
    f(); ${action}; f();
  })`);
  const ty = v => (v === 'none' ? 0 : parseFloat(v.split(' ')[1] || '0'));
  await fixture('?skin=terminal-dark', '#one');
  check('flow: terminal lies in a column, cuts in dark', (await flowMark()) === 'column' && (await lay()) === column(1080)
    && (await cssVar('--ax-transition')).trim() === 'cut');
  await sleep(400);
  const s1 = await turnLog(`window.alexplain.go(1)`, 500);
  const ys = s1.filter(e => e[1]).map(e => ty(e[2]));
  const steps = [...new Set(ys)];
  check('flow: terminal dark, a step forward scrolls in steps of 1080 / 8 from below up to rest, windows along, no mark left',
    steps.length >= 4 && steps.every(v => Math.abs(v / 135 - Math.round(v / 135)) < 0.01 && v >= 0 && v < 1080)
    && ys.every((v, k) => k === 0 || v <= ys[k - 1]) && s1.filter(e => e[1]).every(e => e[2] === e[3]) && s1.at(-1)[1] === '' && s1.at(-1)[2] === 'none'
    && (await js(`document.querySelector('.ax-main').getAnimations().length`)) === 0, JSON.stringify(s1.map(e => [e[0], e[1], e[2]])));
  const ps = [...new Set(s1.filter(e => e[1]).map(e => e[4]))];
  check('flow: terminal dark, the scrollbar thumb steps with the scroll (--ax-progress in between)', ps.length >= 3 && Number(s1.at(-1)[4]) === 0.125, JSON.stringify(ps));
  await sleep(400);
  const s2 = await turnLog(`window.alexplain.go(0)`, 500);
  check('flow: terminal dark, a step back scrolls from above (negative offsets)', s2.filter(e => e[1]).some(e => ty(e[2]) < -100) && s2.at(-1)[2] === 'none',
    JSON.stringify(s2.map(e => [e[0], e[2]])));
  await sleep(400);
  const s3 = await turnLog(`location.hash = '#last'`, 400);
  check('flow: terminal dark, a jump is a plain cut (no scroll)', s3.every(e => e[2] === 'none') && (await js('window.alexplain.index')) === 8, JSON.stringify(s3.map(e => [e[1], e[2]])));
  // The tear on entering a section slide (dark only): a filter animation on
  // the stage, read with the CSS clock held (every animation of the document
  // paused in the same task as the change and set to fixed eighths of it, so
  // no wall clock and no end of the mark can come in between): per eighth
  // [filter is a tear, translate of .ax-main, the stage's animation names].
  const tearAt = to => js(`(() => {
    window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === '${to}'));
    const st = document.querySelector('.ax-stage'), main = document.querySelector('.ax-main');
    const anims = document.getAnimations(); anims.forEach(a => a.pause());
    const t0 = new Map(anims.map(a => [a, a.currentTime])), ms = parseFloat(document.documentElement.style.getPropertyValue('--ax-turn-ms')) || 0;
    const names = st.getAnimations().map(a => a.animationName).join();
    const out = [];
    for (let k = 0; k < 8; k++) {
      anims.forEach(a => { a.currentTime = t0.get(a) + k * ms / 8 + 1; });
      out.push([getComputedStyle(st).filter.startsWith('url('), getComputedStyle(main).translate]);
    }
    anims.forEach(a => a.play());
    return { names, out, mark: document.documentElement.dataset.axTurn || '' };
  })()`);
  const tears = r => r.out.map(e => (e[0] ? 'T' : '.')).join('');
  await js(`window.alexplain.go(1)`); await settle(); await sleep(400);
  const b1 = await tearAt('chapter');
  check('flow: terminal dark, entering a section slide tears the picture from the third eighth to the seventh, whole at the last step',
    b1.mark === 'cut forward' && b1.names === 'ax-terminal-tear' && tears(b1) === '..TTTTT.', JSON.stringify(b1));
  check('flow: terminal dark, the scroll still steps under the tear (1080 / 8 per eighth, from below)',
    b1.out.every((e, k) => Math.abs(ty(e[1]) - (k === 7 ? 0 : 1080 * (7 - k) / 8)) < 0.5), JSON.stringify(b1.out.map(e => e[1])));
  await settle(); await sleep(400);
  const b5 = await tearAt('chapter-2');
  check('flow: terminal dark, from one section slide to the next tears again', b5.mark === 'cut forward' && tears(b5) === '..TTTTT.', JSON.stringify(b5));
  await settle(); await sleep(400);
  const b2 = await tearAt('placed');
  check('flow: terminal dark, entering a plain slide does not tear', b2.mark === 'cut forward' && b2.names === '' && tears(b2) === '........', JSON.stringify(b2));
  await settle(); await sleep(400);
  const b3 = await tearAt('chapter-2');
  check('flow: terminal dark, a step back onto a section slide tears too', b3.mark === 'cut back' && tears(b3) === '..TTTTT.', JSON.stringify(b3));
  await settle(); await js(`location.hash = '#last'`); await settle();
  const tube = await js(`getComputedStyle(document.querySelector('.ax-stage'), '::before').backgroundImage.includes('radial-gradient')`);
  const bar = await js(`(() => { const r = document.querySelector('.ax-stage > .ax-hud .ax-progress > div').getBoundingClientRect(); return [Math.round(r.right), Math.round(r.bottom), Math.round(r.height)]; })()`);
  check('flow: terminal dark, the tube on the stage, the thumb at the right edge, at the bottom on the last slide', tube && bar.join() === '1920,1080,82', JSON.stringify(bar));
  await themeTo('light'); await settle();
  await js(`window.alexplain.go(0)`); await settle(); await sleep(400);
  const s4 = await turnLog(`window.alexplain.go(1)`, 300);
  check('flow: terminal light travels (paper pulled up), no stepped offset', (await flowMark()) === 'column' && s4.some(e => e[1] === 'travel forward') && s4.every(e => e[2] === 'none'),
    JSON.stringify([...new Set(s4.map(e => e[1]))]));
  await settle(); await sleep(400);
  const b4 = await tearAt('chapter');
  check('flow: terminal light, entering a section slide does not tear', b4.mark === 'travel forward' && b4.names === '' && tears(b4) === '........', JSON.stringify(b4));
  await settle();
  // 4:3: the sheet (1440) holds whole bars, holes and dashes, so they run on across sheets.
  await size(1440, 1080);
  const pitch = await js(`(() => { const c = getComputedStyle(document.querySelector('slide#two'), '::before'); return [c.backgroundSize, c.backgroundImage.match(/(\\d+(\\.\\d+)?)px\\)\\s*$/)?.[1]]; })()`);
  const hole = parseFloat(pitch[0].split(',')[0].split(' ')[1]);
  check('flow: terminal light 4:3, the hole pitch divides the sheet (1440 / 27)', Math.abs(hole - 1440 / 27) < 0.01, JSON.stringify(pitch));
  await size(1920, 1080);

  // A deck gap (gap.html, 40 px): terminal scrolls by the pitch (1120 / 8 per
  // step) and its sheets are as long as the pitch, so they meet mid-gap.
  await openUrl(`${base}/tests/fixtures/flow/gap.html?skin=terminal-dark#one`); await settle(); await sleep(400);
  check('flow, gap 40: --ax-slide-period 1120px, the slides 1120 apart', (await period()) === '1120px' && (await lay()) === column(1120), await lay());
  const g1 = await turnLog(`window.alexplain.go(1)`, 500);
  const gys = [...new Set(g1.filter(e => e[1]).map(e => ty(e[2])))];
  check('flow, gap 40: terminal dark scrolls in steps of 1120 / 8, from the full pitch below', gys.length >= 4
    && gys.every(v => Math.abs(v / 140 - Math.round(v / 140)) < 0.01 && v >= 0 && v < 1120) && Math.max(...gys) === 980 && g1.at(-1)[2] === 'none',
    JSON.stringify(gys));
  await themeTo('light'); await settle();
  const sheet = await js(`(() => { const c = getComputedStyle(document.querySelector('slide#two'), '::before'), t = getComputedStyle(document.querySelector('slide#chapter'), '::after');
    return [c.top, c.bottom, t.top, t.bottom].join(' '); })()`);
  check('flow, gap 40: terminal light sheets reach half the gap beyond the slide (plain and section)', sheet === '-20px -20px -20px -20px', sheet);
  await settle();
});


// --- run ---------------------------------------------------------------------
// The quick set (the default): navigation, the walk with ?speed, theme, morph,
// bands, hash, print, every fixture section and the overview. --full runs all.
const QUICK = new Set(['nav', 'walk', 'theme', 'morph', 'bands', 'hash', 'print', 'player', 'fx', 'svg-ids', 'autostay', 'sans-src', 'tex', 'write', 'icons', 'blocks', 'overflow', 'demo-import', 'skins', 'turn', 'flow', 'edit', 'edit-writable']);
// Sections run alone at the end, after the parallel ones (none so far).
const SERIAL = new Set([]);
// Rough seconds per section (one job): the queue starts with the long ones,
// so no long section is left over for the end.
const COST = { 'edit-writable': 78, walk: 35, halloween: 47, bars: 38, matrix: 29, join: 27, venn: 26, ambient: 26, lines: 25, scatter: 20, edit: 30, print: 21, tex: 33, shapes: 18, 'demo-import': 10, skins: 55, turn: 32, morph: 30, ink: 32 };

if (LIST) {
  console.log(SECTIONS.map(s => s.name + (QUICK.has(s.name) ? '   (quick)' : '')).join('\n'));
  for (const [g, list] of Object.entries(GROUPS)) console.log(`(group ${g} = ${list.join(',')})`);
  console.log('(quick) = in the default run; --full runs every section');
  process.exit(0);
}
let chosen = SECTIONS.filter(s => FULL || QUICK.has(s.name));
if (ONLY !== null) {
  const want = new Set(), unknown = [];
  for (const n of ONLY.split(',').map(s => s.trim()).filter(Boolean)) {
    if (GROUPS[n]) GROUPS[n].forEach(g => want.add(g));
    else if (SECTIONS.some(s => s.name === n)) want.add(n);
    else unknown.push(n);
  }
  if (unknown.length || !want.size) { console.log(`unknown section(s): ${unknown.join(', ') || '(none given)'}; see --list`); process.exit(2); }
  chosen = SECTIONS.filter(s => want.has(s.name));
}

// One section: a fresh browser context with one tab, attached as a flat
// session; domains and emulation set up; afterwards its own console-error
// and warning checks, then the context (and with it the tab) is disposed.
const times = new Map();
async function runSection(s) {
  const t0 = Date.now();
  const { browserContextId } = await cdp('Target.createBrowserContext', {}, null);
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId, newWindow: true }, null);
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true }, null);
  const c = { name: s.name, sessionId, errors: [], warnings: [], mockId: null };
  bySession.set(sessionId, c);
  await als.run(c, async () => {
    try {
      await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
      // Headless pages are not "focused"; without this :focus-within never matches.
      await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
      await s.run();
    } catch (e) {
      failed++;
      console.log(`FAIL [${s.name}] section aborted:`, e.message);
    }
    // On the FAIL line itself, so a filter on FAIL lines keeps them.
    check('no console errors', c.errors.length === 0, c.errors.join(' / '));
    check('no engine warnings', c.warnings.length === 0, [...new Set(c.warnings)].join(' / '));
  });
  bySession.delete(sessionId);
  await cdp('Target.disposeBrowserContext', { browserContextId }, null).catch(() => {});
  times.set(s.name, (Date.now() - t0) / 1000);
  console.log(`--- section ${s.name}: ${times.get(s.name).toFixed(1)} s`);
}

const runStart = Date.now();
try {
  await start();
  if (FULL && ONLY === null) await rm(SHOTS, { recursive: true, force: true });
  await mkdir(SHOTS, { recursive: true });
  const parallel = chosen.filter(s => !SERIAL.has(s.name)).sort((a, b) => (COST[b.name] || 5) - (COST[a.name] || 5));
  const queue = parallel.slice();
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
    while (queue.length) await runSection(queue.shift());
  }));
  for (const s of chosen.filter(s => SERIAL.has(s.name))) await runSection(s);
} catch (e) {
  failed++;
  console.log('FAIL aborted:', e.message);
} finally {
  ws?.close();
  browser?.kill();
  server?.close();
  writable?.py?.kill();
  for (const py of extraServers) py.kill();
  await sleep(300);
  if (profile) await rm(profile, { recursive: true, force: true }).catch(() => {});
  for (const dir of extraDirs) await rm(dir, { recursive: true, force: true }).catch(() => {});
}

const took = `${((Date.now() - runStart) / 1000).toFixed(1)} s`;
const sum = [...times.values()].reduce((a, b) => a + b, 0);
console.log(`\nsections (${FULL || ONLY !== null ? (ONLY !== null ? '--only' : '--full') : 'quick'}, --jobs ${JOBS}${SERIAL.size ? ', serial at the end: ' + [...SERIAL].join(', ') : ''}):`);
for (const s of chosen) if (times.has(s.name)) console.log(`  ${s.name.padEnd(14)} ${times.get(s.name).toFixed(1).padStart(6)} s`);
console.log(`  ${'sum'.padEnd(14)} ${sum.toFixed(1).padStart(6)} s, wall ${took}`);
console.log(failed ? `\n${failed} check(s) failed, ${passed} ok, ${took}` : `\nall ok (${passed} checks, ${took}), screenshots in ${SHOTS}`);
process.exit(failed ? 1 : 0);
