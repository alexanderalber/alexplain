// Drives the example decks in headless Chrome/Edge over the DevTools protocol
// and checks navigation, theme, demo focus handling, charts and console errors.
// Screenshots of every slide land in tests/_shots/.
//
// Run: node tests/browser_check.mjs          (no npm packages needed)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(REPO, 'tests', '_shots');
const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.csv': 'text/csv' };

const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
function check(name, ok, extra = '') {
  console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : extra);
  if (!ok) failed++;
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

// --- static server ---------------------------------------------------------
const server = createServer(async (req, res) => {
  if (req.url.split('?')[0] === '/tests/fixtures/fx/ton.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(tinyWav()); return; }
  if (req.url.split('?')[0] === '/tests/fixtures/halloween/donner.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(tinyWav()); return; }
  if (req.url.split('?')[0] === '/tests/fixtures/player/lang.wav') { res.writeHead(200, { 'content-type': 'audio/wav' }); res.end(tinyWav(8000 * 20)); return; }
  const path = join(REPO, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// --- browser ----------------------------------------------------------------
const exe = BROWSERS.find(p => existsSync(p));
if (!exe) { console.log('Kein Chrome/Edge gefunden.'); process.exit(2); }
const profile = join(tmpdir(), 'alexplain-cdp-' + process.pid);
const port = 9300 + (process.pid % 500);
const browser = spawn(exe, [`--headless=new`, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1920,1080', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', 'about:blank'],
  { stdio: 'ignore' });

let targets;
for (let i = 0; i < 50 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch { await sleep(200); }
}
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));

let seq = 0;
const pending = new Map();
const errors = [];
const warnings = [];
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'warning' && String(msg.params.args[0]?.value).startsWith('alexplain:')) warnings.push(msg.params.args[0].value);
  if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') errors.push(msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
});
function cdp(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => pending.set(id, m => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result))));
}
async function js(expr) {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function key(k, code = k) {
  const vk = { ArrowRight: 39, ArrowLeft: 37, PageDown: 34, PageUp: 33, Escape: 27, Enter: 13, t: 84, End: 35, Home: 36 }[k] || k.charCodeAt(0);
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
// T, then wait until the theme sweep (view transition) has finished.
async function toggleTheme() { await key('t'); await sleep(50); await settle(); }
async function themeTo(name) {
  for (let i = 0; i < 4 && (await js('document.documentElement.dataset.axTheme')) !== name; i++) await toggleTheme();
}
async function open(path, hash = '') {
  await cdp('Page.navigate', { url: `${base}/examples/${path}/index.html${hash}` });
  for (let i = 0; i < 50; i++) { if (await js('!!window.alexplain').catch(() => false)) break; await sleep(100); }
  await js('document.fonts.ready.then(() => true)');
}
async function click(x, y) {
  for (const type of ['mousePressed', 'mouseReleased'])
    await cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}

try {
  await rm(SHOTS, { recursive: true, force: true });
  await mkdir(SHOTS, { recursive: true });
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
  // Headless pages are not "focused"; without this :focus-within never matches.
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  // Tour (examples/rundgang): basics, demos, morph, path morph, themes, texture.
  await open('rundgang');

  const total = await js('window.alexplain.total');
  check('Deck geladen', total > 5, `total=${total}`);
  check('Theme grey als Start', (await js('document.documentElement.dataset.axTheme')) === 'grey');

  // Every slide, screenshot.
  for (let i = 0; i < total; i++) {
    await js(`window.alexplain.go(${i})`); await settle(); await sleep(150);
    const id = await js(`document.querySelectorAll('slide')[${i}].id || ''`);
    await shot('rundgang-' + String(i + 1).padStart(2, '0') + (id ? '-' + id : ''));
  }

  await key('Home'); await settle();
  check('Pos1 -> erste Folie', (await js('window.alexplain.index')) === 0);
  await key('ArrowRight'); await settle();
  check('Pfeil rechts -> Folie 2', (await js('window.alexplain.index')) === 1);
  check('Hash folgt', (await js('location.hash')) === '#ueberschrift');
  await key('ArrowLeft'); await settle();
  check('Pfeil links -> Folie 1', (await js('window.alexplain.index')) === 0);
  await key('1'); await key('0'); await key('Enter'); await settle();
  check('10 + Enter -> Folie 10', (await js('window.alexplain.index')) === 9);

  // Rapid presses: retargeting must end exactly on the last target.
  await key('Home'); await settle();
  for (let i = 0; i < 4; i++) await key('ArrowRight');
  await settle();
  const pose = await js(`getComputedStyle(document.querySelector('.ax-main')).transform`);
  check('schnelles Blättern landet auf Folie 5', (await js('window.alexplain.index')) === 4 && pose.includes('-7680'), pose);

  // Theme toggle.
  await toggleTheme();
  check('T -> light', (await js('document.documentElement.dataset.axTheme')) === 'light');
  await shot('theme-light');
  await toggleTheme();
  check('T -> dark', (await js('document.documentElement.dataset.axTheme')) === 'dark');
  await toggleTheme();
  check('T -> zurück zu grey', (await js('document.documentElement.dataset.axTheme')) === 'grey');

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
  check('Klick in Demo gibt ihr den Fokus', (await js(`document.activeElement.tagName`)) === 'IFRAME');
  const frame = await js(`[document.querySelector('slide#demo demo').classList.contains('ax-has-keys'), getComputedStyle(document.querySelector('slide#demo demo'), '::after').borderTopColor, document.hasFocus()].join(' ')`);
  check('Akzentrahmen sichtbar', frame.startsWith('true') && !frame.includes('rgba(0, 0, 0, 0)'), frame);
  await key('ArrowRight'); await sleep(100);
  check('Pfeil in Demo blättert nicht', (await js('window.alexplain.index')) === demoIdx);
  check('Pfeil in Demo zählt', (await js(counter)) === String(before + 1));
  await key('Escape'); await sleep(100);
  check('Esc holt Fokus zurück', (await js(`document.activeElement.tagName`)) !== 'IFRAME');
  check('Akzentrahmen wieder weg', !(await js(`document.querySelector('slide#demo demo').classList.contains('ax-has-keys')`)));
  await key('ArrowRight'); await settle();
  check('danach blättert Pfeil wieder', (await js('window.alexplain.index')) === demoIdx + 1);
  await key('ArrowLeft'); await settle(); await sleep(100);
  await click(btn[0], btn[1]); await sleep(100);
  await key('PageDown'); await settle();
  check('Bild↓ in Demo blättert trotzdem', (await js('window.alexplain.index')) === demoIdx + 1);
  await key('ArrowLeft'); await settle(); await sleep(100);
  await click(btn[0], btn[1]); await sleep(100);
  await click(300, 900); await sleep(100);   // empty demo background
  check('Klick auf Demo-Hintergrund: Rahmen weg', !(await js(`document.querySelector('slide#demo demo').classList.contains('ax-has-keys')`)));
  await key('ArrowRight'); await settle();
  check('Klick neben Bedienelemente: Pfeil blättert wieder', (await js('window.alexplain.index')) === demoIdx + 1);

  // Demo learned the theme.
  await toggleTheme(); await sleep(200);
  check('Demo bekommt Theme per postMessage', (await js(`document.querySelector('slide#demo iframe').contentDocument.documentElement.dataset.theme`)) === 'light');
  await themeTo('grey');

  // Ultra-wide window: the full-bleed picture fills the strips, the
  // neighbours stay out of sight.
  await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === 'bild'))`); await settle(); await sleep(200);
  const wide = await js(`(() => {
    const img = document.querySelector('slide#bild img').getBoundingClientRect();
    const next = document.querySelector('slide#bild-mit-titel').getBoundingClientRect();
    const prev = document.querySelector('slide#liste').getBoundingClientRect();
    return { l: img.left, r: img.right, t: img.top, b: img.bottom, next: next.left, prev: prev.right };
  })()`);
  check('Ultrabreit: Bild füllt Streifen', wide.l <= 0 && wide.r >= 2560 && wide.t <= 0 && wide.b >= 1080, JSON.stringify(wide));
  check('Ultrabreit: Nachbarn unsichtbar', wide.next >= 2560 && wide.prev <= 0, JSON.stringify(wide));
  await shot('ultrabreit-vollbild');
  await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === 'ueberschrift'))`); await settle(); await sleep(200);
  await shot('ultrabreit-text');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300);

  const idx = id => js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === '${id}')`);
  const tx = sel => js(`new DOMMatrix(getComputedStyle(document.querySelector('${sel}')).transform).e`);

  // Morph, stay (default): camera cuts, stand-ins glide, originals hidden.
  const clean = `[document.querySelector('.ax-morph').children.length,
    [...document.querySelectorAll('slide')].filter(s => s.style.opacity !== '').length,
    [...document.querySelectorAll('[morph]')].filter(e => e.style.visibility !== '').length].join(' ')`;
  const boxLeft = `document.querySelector('.ax-morph div') ? document.querySelector('.ax-morph div').getBoundingClientRect().left : null`;
  await js(`window.alexplain.go(${await idx('morph-a')})`); await settle(); await sleep(100);
  const mainA = await tx('.ax-main');
  await key('ArrowRight'); await sleep(300);
  const midStay = { cam: await tx('.ax-main'), box: await js(boxLeft), n: await js(`document.querySelector('.ax-morph').children.length`), moving: await js('window.alexplain.moving') };
  check('Morph stay: Kamera schneidet sofort', midStay.cam !== mainA && midStay.moving, JSON.stringify(midStay));
  check('Morph stay: Box gleitet', midStay.box > 210 && midStay.box < 1110 && midStay.n >= 3, JSON.stringify(midStay));
  await shot('morph-stay-mitte');
  await settle();
  check('Morph stay: danach aufgeräumt', (await js(clean)) === '0 0 0', await js(clean));
  const endBox = await js(`document.querySelector('slide#morph-b [morph=box]').getBoundingClientRect().left`);
  check('Morph stay: Box am Ziel', Math.abs(endBox - 1120) < 1, String(endBox));

  // Morph, travel: camera moves, the stand-in rides along.
  await key('ArrowRight'); await sleep(300);
  const midTravel = { moving: await js('window.alexplain.moving'), n: await js(`document.querySelector('.ax-morph').children.length`), box: await js(boxLeft) };
  check('Morph travel: Fahrt mit Stellvertreter', midTravel.moving && midTravel.n === 1 && midTravel.box > 170 && midTravel.box < 1110, JSON.stringify(midTravel));
  await shot('morph-travel-mitte');
  await settle();
  check('Morph travel: danach aufgeräumt', (await js(clean)) === '0 0 0', await js(clean));

  // Hammering the keys through morphs must leave nothing behind.
  await js(`window.alexplain.go(${await idx('morph-a')})`); await settle();
  await key('ArrowRight'); await sleep(60); await key('ArrowRight'); await sleep(60); await key('ArrowLeft'); await sleep(60); await key('ArrowLeft');
  await settle(); await sleep(100);
  check('Morph: schnelles Blättern hinterlässt nichts', (await js(clean)) === '0 0 0' && (await js('window.alexplain.index')) === await idx('morph-a'), await js(clean));
  const placed = await js(`[...document.querySelectorAll('slide')].every((s, i, all) => i === 0 || parseFloat(s.style.left) > parseFloat(all[i - 1].style.left))`);
  check('Morph: alle Folien wieder an ihrem Platz', placed);

  // Glass: panels over a full picture blur what lies behind them, lie above
  // the picture, and the morph from .glass to .frost blends the blur.
  await js(`window.alexplain.go(${await idx('glas')})`); await settle(); await sleep(150);
  const glass = await js(`(() => {
    const g = document.querySelector('slide#glas .glass'), r = g.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + 20, r.top + 20);
    const cs = getComputedStyle(g);
    return [cs.backdropFilter, g.contains(hit), cs.backgroundColor].join(' | ');
  })()`);
  check('Glas: Unschärfe, liegt über dem Vollbild', /^blur\(12px\) saturate\(1\.8\) brightness\(1\) \| true \|/.test(glass), glass);
  // Glass 2: grain and sheen as background images, light edge and drop shadow in one box-shadow,
  // all on the element itself (a morph clone copies them).
  const look = await js(`(() => { const cs = getComputedStyle(document.querySelector('slide#glas .glass'));
    return [cs.backgroundImage.startsWith('url("data:image/svg+xml') && cs.backgroundImage.includes('linear-gradient'),
      (cs.boxShadow.match(/inset/g) || []).length === 2 && cs.boxShadow.split('px').length > 10].join(' '); })()`);
  check('Glas: Körnung, Verlauf, Lichtkante und Schatten', look === 'true true', look);
  await key('ArrowRight'); await sleep(500);
  const glassMid = await js(`(() => {
    const c = document.querySelector('.ax-morph > div');
    return c ? [c.style.backdropFilter, c.style.boxShadow.includes('inset'), document.querySelector('slide#glas').style.opacity !== ''].join(' | ') : 'kein Klon';
  })()`);
  const blur = Number((/blur\(([\d.]+)px\)/.exec(glassMid) || [])[1]);
  check('Glas-Morph: Klon mischt die Unschärfe, Folien blenden über', blur > 12 && blur < 30 && glassMid.endsWith('true | true'), glassMid);
  await shot('glas-morph-mitte');
  await settle(); await sleep(100);
  await shot('glas-milchglas');
  await key('ArrowRight'); await settle(); await sleep(150);
  const titleGlass = await js(`(() => {
    const p = document.querySelector('slide#glas-titel p.frost'), r = p.getBoundingClientRect();
    return p.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  })()`);
  check('Glas: Kind ohne at liegt über dem Vollbild', titleGlass);

  // Glass 3: .smoke and .milk do not follow the theme, and morph into each
  // other with blur, corners and shadow gliding.
  await js(`window.alexplain.go(${await idx('rauchglas')})`); await settle(); await sleep(150);
  const banner = () => js(`(() => { const s = getComputedStyle(document.querySelector('slide#rauchglas .smoke')), m = getComputedStyle(document.querySelector('slide#milchtafel .milk'));
    return [s.backdropFilter, s.borderRadius, s.backgroundColor, s.color, m.backdropFilter, m.borderRadius, m.backgroundColor, m.color].join(' | '); })()`);
  const bannerGrey = await banner();
  const theme0 = await js('document.documentElement.dataset.axTheme || ""');
  await js(`document.documentElement.dataset.axTheme = 'light'`);
  const bannerLight = await banner();
  await js(`document.documentElement.dataset.axTheme = ${JSON.stringify(theme0)}`);
  check('Glas 3: smoke und milk, unabhängig vom Theme', bannerGrey === bannerLight && /^blur\(40px\) saturate\(1\.2\) brightness\(0\.85\) \| 12px \| color\(srgb 0 0 0 \/ 0\.4\) \|.*\| blur\(36px\) saturate\(1\.4\) brightness\(1\.1\) \| 20px \| color\(srgb 1 1 1 \/ 0\.65\) \|/.test(bannerGrey), bannerGrey + ' / ' + bannerLight);
  const accents = await js(`(() => { const a = document.querySelectorAll('slide#glas-formen .accent'); return [...a].map(e => getComputedStyle(e).color).join(' | '); })()`);
  const ownTint = await js(`(() => { const e = document.querySelector('slide#rauchglas .smoke'); e.style.setProperty('--ax-smoke', '25%');
    const c = getComputedStyle(e).backgroundColor; e.style.removeProperty('--ax-smoke'); return c; })()`);
  check('Glas 3: Deckung pro Tafel per --ax-smoke', ownTint === 'color(srgb 0 0 0 / 0.25)', ownTint);
  check('Glas 3: Akzent auf smoke heller, auf milk dunkler', (([a, b]) => a && b && a !== b)(accents.split(' | ')), accents);
  await key('ArrowRight'); await sleep(450);
  const bannerMid = await js(`(() => { const c = document.querySelector('.ax-morph > div');
    return c ? [c.style.backdropFilter, c.style.borderRadius, c.style.boxShadow].join(' | ') : 'kein Klon'; })()`);
  const bBlur = Number((/blur\(([\d.]+)px\)/.exec(bannerMid) || [])[1]), bRad = Number((/\| ([\d.]+)px \|/.exec(bannerMid) || [])[1]);
  check('Glas-3-Morph: Unschärfe und Ecken gleiten', bBlur > 36 && bBlur < 40 && bRad > 12 && bRad < 20 && bannerMid.includes('inset'), bannerMid);
  await shot('glas-banner-morph-mitte');
  await settle(); await sleep(100);
  await shot('glas-milchtafel');

  // Deep link.
  await open('rundgang', '#serif');
  check('Deep-Link #serif', (await js('document.querySelectorAll("slide")[window.alexplain.index].id')) === 'serif');

  // Path morph (rundgang, Formen): SVG shapes turn into each other, curve by curve.
  const formIdx = idx;
  const formClean = `[document.querySelectorAll('.ax-shape-morph').length, document.querySelector('.ax-morph').children.length,
    [...document.querySelectorAll('[morph]')].filter(e => e.style.visibility !== '').length].join(' ')`;
  // The stand-in starts exactly on the shape it leaves: checks the mapping
  // from user units (viewBox, transform) to world pixels, in both directions.
  const startsOn = step => js(`(() => {
    const own = document.querySelectorAll('slide')[window.alexplain.index].querySelector('[morph=form]').getBoundingClientRect();
    window.alexplain.${step}();
    const p = document.querySelector('.ax-shape-morph path');
    if (!p) return 'kein Stellvertreter';
    const r = p.getBoundingClientRect();
    const mid = Math.max(Math.abs(r.left + r.width / 2 - own.left - own.width / 2), Math.abs(r.top + r.height / 2 - own.top - own.height / 2));
    return (mid > 0.5 ? 999 : Math.max(own.width - r.width, own.height - r.height)).toFixed(2);
  })()`);
  // The browser's box of the turned square is that of the square without its
  // round corners, wider by 2 * rx * (sqrt 2 - 1), rx = 6 units of 4.8 px.
  const loose = 2 * 6 * 4.8 * (Math.SQRT2 - 1);
  for (const [id, step, extra] of [['dreieck', 'next', 0], ['kreis', 'next', 0], ['quadrat', 'prev', loose], ['ring', 'prev', 0]]) {
    await js(`window.alexplain.go(${await formIdx(id)})`); await settle(); await sleep(100);
    const off = await startsOn(step);
    check(`Pfad-Morph: Start genau auf der Form (${id}, ${step})`, Math.abs(Number(off) - extra) < 0.6, off);
    await settle();
  }
  await js(`window.alexplain.go(${await formIdx('dreieck')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  const formMid = await js(`[document.querySelectorAll('.ax-shape-morph').length,
    [...document.querySelectorAll('[morph=form], [morph=punkt]')].filter(e => e.style.visibility === 'hidden').length,
    (document.querySelector('.ax-shape-morph path').getAttribute('d').match(/C/g) || []).length,
    window.alexplain.moving].join(' ')`);
  check('Pfad-Morph: zwei Stellvertreter, Originale verborgen, zwölf Kurven', formMid === '2 4 12 true', formMid);
  await shot('formen-morph-dreieck-kreis');
  await settle();
  check('Pfad-Morph: danach aufgeräumt', (await js(formClean)) === '0 0 0', await js(formClean));
  await js(`window.alexplain.go(${await formIdx('stern')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  const ringMid = await js(`document.querySelector('.ax-shape-morph path').getAttribute('d').split('M').length - 1`);
  check('Pfad-Morph: Ring hat mitten im Morph zwei Teilpfade', ringMid === 2, String(ringMid));
  await shot('formen-morph-stern-ring');
  await settle();
  await key('ArrowRight'); await sleep(500);
  await shot('formen-morph-ring-welle');
  await settle();
  await key('ArrowRight'); await sleep(400);
  const lineMid = await js(`[window.alexplain.moving, document.querySelectorAll('.ax-shape-morph').length, document.querySelector('.ax-shape-morph path').style.strokeDasharray].join(' ')`);
  check('Pfad-Morph travel: Fahrt mit Stellvertreter', /^true 1 /.test(lineMid), lineMid);
  await shot('formen-morph-welle-linie');
  await settle();
  await js(`window.alexplain.go(${await formIdx('dreieck')})`); await settle();
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowRight']) { await key(k); await sleep(70); }
  await settle(); await sleep(100);
  check('Pfad-Morph: schnelles Blättern hinterlässt nichts', (await js(formClean)) === '0 0 0', await js(formClean));
  await themeTo('light'); await sleep(200);
  await js(`window.alexplain.go(${await formIdx('dreieck')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  await shot('formen-morph-light');
  await settle();
  await themeTo('grey'); await sleep(100);

  // Themes (rundgang, Farben): graded pictures and colormap follow T.
  await js('window.alexplain.ready');
  const gradedSrcs = () => js(`[...document.querySelectorAll('slide img[grade]')].map(i => i.hasAttribute('data-ax-graded') && i.src.startsWith('blob:') ? i.src : 'x').join(' ')`);
  const cmapTop = () => js(`(document.querySelector('slide#colormap scatter stop')?.getAttribute('stop-color') || '').replace(/\s/g, '')`);
  await js(`window.alexplain.go(${await idx('colormap')})`); await settle(); await sleep(200);
  const grey = await gradedSrcs(), cmGrey = await cmapTop();
  check('Theme grey: Bilder angeglichen, Colormap ax-teal', !grey.includes('x') && cmGrey === 'rgb(200,245,238)', `${grey} ${cmGrey}`);
  await toggleTheme(); await js('window.alexplain.ready'); await sleep(300);
  const light = await gradedSrcs(), cmLight = await cmapTop();
  check('T auf light: neu angeglichen, Colormap ax-red', !light.includes('x') && light !== grey && cmLight === 'rgb(125,0,8)', `${light} ${cmLight}`);
  await toggleTheme(); await sleep(300);
  for (let i = 0; i < 100 && (await gradedSrcs()) === light; i++) await sleep(50);
  check('T auf dark: Bilder neu', (await js('document.documentElement.dataset.axTheme')) === 'dark' && !(await gradedSrcs()).includes('x'));
  for (let i = await idx('farben'), last = await idx('diagramm'); i <= last; i++) {
    await js(`window.alexplain.go(${i})`); await settle(); await sleep(200);
    await shot('farben-dark-' + String(i + 1).padStart(2, '0') + '-' + (await js(`document.querySelectorAll('slide')[${i}].id`)));
  }
  await toggleTheme(); await sleep(300);
  check('T zurück auf grey: Angleichung aus dem Cache', (await gradedSrcs()) === grey);

  // Texture (rundgang, Textur): only on textured slides, red or black, still, parallax.
  await themeTo('light');
  const texIdx = idx;
  // Pixel (x, y) of the screen, from a screenshot, as [r, g, b].
  const pixel = async (x, y) => {
    const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip: { x, y, width: 1, height: 1, scale: 1 } });
    return js(`new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 1;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0); r([...g.getImageData(0, 0, 1, 1).data].slice(0, 3)); }; i.src = 'data:image/png;base64,${data}'; })`);
  };
  const goSettle = async i => { await js(`window.alexplain.go(${i})`); await settle(); await sleep(150); };
  const isRed = p => p[0] > 60 && p[0] > 2 * p[1] + 20 && p[0] > 2 * p[2] + 20;
  const isGrey = p => Math.max(...p) - Math.min(...p) < 8;
  let px;
  await goSettle(0);
  px = await pixel(300, 300);
  check('Textur: normale Folie weiß in light', String(px) === '255,255,255', String(px));
  await goSettle(await texIdx('kapitel'));
  const red1 = await pixel(300, 300);
  check('Textur: <slide texture> in light rot, Canvas hinter der Bühne', isRed(red1) && await js(`(() => { const t = document.querySelector('.ax-texture.ax-on'); return !!t && t.parentElement.tagName === 'DECK'
    && !!(t.compareDocumentPosition(document.querySelector('.ax-stage')) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), String(red1));
  check('Textur: Schrift und Fußzeile hell', await js(`getComputedStyle(document.querySelector('slide#kapitel h2')).color === 'rgb(255, 255, 255)'
    && document.querySelector('.ax-hud').dataset.axTexture === 'red'`));
  const texShot = `document.querySelector('.ax-texture canvas').toDataURL()`;
  const still1 = await js(texShot); await sleep(1000);
  check('Textur: steht still', still1 === (await js(texShot)));
  await shot('textur-light-02');
  await goSettle(await texIdx('kapitel-2'));
  const red2 = await pixel(300, 300);
  check('Textur: Parallax, zwei rote Folien zeigen verschiedene Stellen', isRed(red2) && String(red1) !== String(red2), `${red1} ${red2}`);
  await js(`window.alexplain.go(${await texIdx('kapitel')})`); await sleep(500);
  px = await pixel(960, 540);
  check('Textur: zwischen zwei roten Folien auch mitten in der Fahrt rot', isRed(px), String(px));
  await settle();
  await js(`window.alexplain.go(${await texIdx('textur')})`); await sleep(550);
  await shot('textur-light-fahrt');
  await settle();
  await goSettle(await texIdx('schwarz'));
  px = await pixel(300, 300);
  check('Textur: texture="black" grau in light', isGrey(px) && px[0] < 160, String(px));
  await goSettle(await texIdx('textur-bild'));
  check('Textur: Bild hinter der Folie', await js(`!!document.querySelector('slide#textur-bild > img.ax-texture-picture') && document.querySelector('slide#textur-bild').dataset.axTexture === 'picture'`));
  await themeTo('dark'); await sleep(200);
  await goSettle(await texIdx('kapitel'));
  px = await pixel(300, 300);
  check('Textur: <slide texture> in dark schwarz', isGrey(px), String(px));
  await goSettle(await texIdx('rot'));
  px = await pixel(300, 300);
  check('Textur: texture="red" auch in dark rot', isRed(px), String(px));
  await goSettle(0);
  px = await pixel(300, 300);
  check('Textur: normale Folie in dark #0c0c0c', String(px) === '12,12,12', String(px));
  await themeTo('grey');

  // Parallax bands (examples/landschaft): one layer per factor, sorted by
  // depth, each shifted by factor * camera; the bands cover the screen on
  // the first and the last slide, also on an ultra-wide screen; during a
  // stay morph the camera cuts but the bands glide.
  await cdp('Page.navigate', { url: `${base}/examples/landschaft/index.html` });
  for (let i = 0; i < 50; i++) { if (await js('!!window.alexplain').catch(() => false)) break; await sleep(100); }
  await js('document.fonts.ready.then(() => true)');
  const factors = await js(`[...document.querySelector('.ax-world').children].map(l => l.classList.contains('ax-main') ? 1 : Number(l.querySelector('backdrop').getAttribute('layer').replace('bg', 0.15).replace('fg', 1.3))).join(' ')`);
  check('Bänder: Ebenen nach Tiefe sortiert', factors === '0.02 0.06 0.15 1 1.3', factors);
  const layerTx = () => js(`[...document.querySelectorAll('.ax-layer:not(.ax-main)')].map(l => new DOMMatrix(getComputedStyle(l).transform).e)`);
  await js('window.alexplain.go(2)'); await settle();
  const mainX = await tx('.ax-main'), lx = await layerTx();
  check('Bänder: Verschiebung = Faktor × Kamera', [0.02, 0.06, 0.15, 1.3].every((ff, n) => Math.abs(lx[n] - ff * mainX) < 1), `${mainX} ${lx}`);
  const covered = w => js(`[...document.querySelectorAll('backdrop')].every(b => { const r = b.getBoundingClientRect(); return r.left <= 0 && r.right >= ${w}; })`);
  await js('window.alexplain.go(0)'); await settle();
  check('Bänder: decken erste Folie', await covered(1920));
  await js('window.alexplain.go(window.alexplain.total - 1)'); await settle();
  check('Bänder: decken letzte Folie', await covered(1920));
  await cdp('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300); await settle();
  check('Bänder: decken letzte Folie ultrabreit', await covered(2560));
  await js('window.alexplain.go(0)'); await settle();
  check('Bänder: decken erste Folie ultrabreit', await covered(2560));
  await shot('landschaft-ultrabreit');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await sleep(300); await settle();
  await js('window.alexplain.go(1)'); await settle();
  await key('ArrowRight'); await sleep(350);
  await shot('landschaft-unterwegs');
  await settle();
  await js(`window.alexplain.go(${await idx('punkt-klein')})`); await settle();
  const bandBefore = (await layerTx())[2];
  await key('ArrowRight'); await sleep(350);
  const mid = (await layerTx())[2], camMid = await tx('.ax-main');
  await shot('landschaft-morph-mitte');
  await settle();
  const after = (await layerTx())[2], camEnd = await tx('.ax-main');
  check('Bänder: bei stay schneidet die Kamera, das Band gleitet', camMid === camEnd && mid < bandBefore && mid > after && Math.abs(after - 0.15 * camEnd) < 1, `${bandBefore} ${mid} ${after} ${camMid} ${camEnd}`);
  for (let i = 0; i < 8; i++) { await js('window.alexplain.go(0)'); await js('window.alexplain.go(1)'); }
  await key('End'); await settle();
  const slideShots = await js('window.alexplain.total');
  for (let i = 0; i < slideShots; i++) {
    await js(`window.alexplain.go(${i})`); await settle(); await sleep(100);
    await shot('landschaft-' + String(i + 1).padStart(2, '0'));
  }

  // Editing only the hash of an open deck (#3 -> #join-quellen) is a fragment
  // navigation: the browser scrolls <deck> to the element with that id and
  // the picture went blank. The deck must hold its frame at scroll 0.
  await open('grafiken', '#3');
  await js('window.alexplain.ready');
  await cdp('Page.navigate', { url: `${base}/examples/grafiken/index.html#join-quellen` });
  await sleep(400); await settle(); await sleep(100);
  const hashJump = await js(`JSON.stringify({ i: window.alexplain.index, want: [...document.querySelectorAll('slide')].findIndex(s => s.id === 'join-quellen'),
    scroll: [document.scrollingElement, ...document.querySelectorAll('deck, .ax-stage, .ax-world, .ax-layer, slide')].reduce((m, n) => m + Math.abs(n.scrollLeft) + Math.abs(n.scrollTop), 0),
    seen: (() => { const r = document.querySelector('slide#join-quellen').getBoundingClientRect(); return Math.round(r.left) + ',' + Math.round(r.top); })() })`);
  const hj = JSON.parse(hashJump);
  check('Adresse auf #id geändert: richtige Folie, kein Scroll-Versatz', hj.i === hj.want && hj.scroll === 0 && hj.seen === '0,0', hashJump);
  await shot('hash-sprung');

  // Charts (examples/grafiken): scatter plots, bars and pies, diagrams, tables.
  await open('grafiken');
  await js('window.alexplain.ready');
  const nGraphics = await js('window.alexplain.total');
  for (let i = 0; i < nGraphics; i++) {
    await js(`window.alexplain.go(${i})`); await settle(); await sleep(250);
    await shot('grafiken-' + String(i + 1).padStart(2, '0') + '-' + (await js(`document.querySelectorAll('slide')[${i}].id`)));
  }

  // Scatter plots: drawn on every slide, morph point by point, tooltip on
  // hover, redraw on theme change.
  const drawn = await js(`[...document.querySelectorAll('scatter')].map(s => [s.closest('slide').id, s.dataset.axError || '',
    s.querySelector('canvas').width, s.querySelectorAll('svg text').length].join(':')).join(' ')`);
  check('Scatter: alle gezeichnet, ohne Fehler', drawn.split(' ').every(d => { const [, err, w, n] = d.split(':'); return !err && w > 0 && n > 0; }), drawn);
  const swarm = await js(`(() => { const s = document.querySelector('slide#region scatter'); return s.querySelectorAll('svg text').length; })()`);
  check('Scatter: kategoriale Achse beschriftet', swarm >= 5, String(swarm));

  const scIdx = idx;
  const morphClean = `[document.querySelectorAll('.ax-scatter-morph').length, [...document.querySelectorAll('scatter')].filter(e => e.style.visibility !== '').length].join(' ')`;
  await js(`window.alexplain.go(${await scIdx('farbe')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  const scMid = await js(`[document.querySelectorAll('.ax-scatter-morph').length, document.querySelector('slide#region scatter').style.visibility, window.alexplain.moving].join(' ')`);
  check('Scatter-Morph: Stellvertreter läuft', scMid === '1 hidden true', scMid);
  await shot('scatter-morph-beeswarm-mitte');
  await settle();
  check('Scatter-Morph: danach aufgeräumt', (await js(morphClean)) === '0 0', await js(morphClean));
  await js(`window.alexplain.go(${await scIdx('wolke-a')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(450);
  await shot('scatter-morph-wolke-mitte');
  await settle();
  check('Scatter-Morph 5000 Punkte: aufgeräumt', (await js(morphClean)) === '0 0', await js(morphClean));

  // Density: beeswarm to violins, points to cloud, cloud to cloud with other
  // axes. The density is recomputed in every frame of the morph.
  const densityParts = id => js(`(() => { const s = document.querySelector('slide#${id} scatter');
    return [s.dataset.axError || '', s.querySelector('canvas').width > 0, s.querySelectorAll('svg text.ax-scatter-label').length].join(':'); })()`);
  check('Dichte: Violinen gezeichnet, Beschriftung der Hervorhebungen', (await densityParts('violine')) === ':true:2', await densityParts('violine'));
  check('Dichte: Wolke gezeichnet', (await densityParts('wolke-dichte')) === ':true:0', await densityParts('wolke-dichte'));
  for (const [from, name] of [['region', 'violinen'], ['wolke-b', 'wolke-punkte-dichte'], ['wolke-dichte', 'wolke-dichte-achsen']]) {
    await js(`window.alexplain.go(${await scIdx(from)})`); await settle(); await sleep(100);
    await key('ArrowRight'); await sleep(450);
    await shot('scatter-morph-' + name + '-mitte');
    await settle();
    check(`Dichte-Morph ${name}: aufgeräumt`, (await js(morphClean)) === '0 0', await js(morphClean));
  }

  // Hover: sweep the mouse across the plot until the tooltip shows.
  await js(`window.alexplain.go(${await scIdx('strecke')})`); await settle(); await sleep(100);
  let tip = '';
  for (let y = 300; y < 900 && !tip; y += 23) {
    for (let x = 300; x < 1800 && !tip; x += 9) {
      await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      if (x % 90 === 30) tip = await js(`(() => { const t = document.querySelector('slide#strecke .ax-scatter-tip'); return t.classList.contains('ax-on') ? t.textContent : ''; })()`);
    }
  }
  check('Scatter: Tooltip beim Überfahren', /^W\d{3}Strecke in km: [\d,]+Höhenmeter: \d+$/.test(tip), tip);
  await shot('scatter-tooltip');
  await key('ArrowRight'); await settle();
  check('Scatter: Tooltip weg nach Folienwechsel', !(await js(`document.querySelector('slide#strecke .ax-scatter-tip').classList.contains('ax-on')`)));
  await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });

  await toggleTheme(); await sleep(200);
  await shot('scatter-light');
  await toggleTheme(); await sleep(100);

  // Diagrams: boxes on the grid, arrows attached to them, morph box by box.
  const dia = await js(`[...document.querySelectorAll('diagram')].map(d => [d.closest('slide').id,
    [...d.querySelectorAll(':scope > box')].every(b => b.style.display === 'none' || parseFloat(b.style.width) > 0),
    d.querySelectorAll('.ax-arrow').length, d.querySelectorAll(':scope > arrow').length].join(':')).join(' ')`);
  check('Diagramm: Kästen platziert, jeder Pfeil gezeichnet', dia.split(' ').every(x => { const [, ok, n, m] = x.split(':'); return ok === 'true' && n === m; }), dia);
  // The arrow korn -> mehl runs level between the two boxes and stops short of them.
  const gapKette = await js(`(() => { const d = document.querySelector('slide#kette diagram');
    const k = d.querySelector('[name=korn]').getBoundingClientRect(), m = d.querySelector('[name=mehl]').getBoundingClientRect();
    const p = d.querySelector('.ax-arrow-line').getBoundingClientRect();
    return [p.left - k.right, m.left - p.right, Math.abs((p.top + p.bottom) / 2 - (k.top + k.bottom) / 2)].map(v => Math.round(v)).join(' '); })()`);
  const [g1, g2, dy] = gapKette.split(' ').map(Number);
  check('Diagramm: Pfeil dockt waagrecht an beide Kästen an', g1 >= 0 && g1 < 30 && g2 >= 0 && g2 < 40 && dy <= 2, gapKette);
  const label = await js(`(() => { const d = document.querySelector('slide#kette diagram');
    const a = d.querySelector('arrow').getBoundingClientRect(), p = d.querySelector('.ax-arrow-line').getBoundingClientRect();
    return a.bottom <= p.top && a.left > d.querySelector('[name=korn]').getBoundingClientRect().right - 40; })()`);
  check('Diagramm: Beschriftung über dem Pfeil', label);

  const diaClean = `[document.querySelectorAll('.ax-diagram-morph').length, [...document.querySelectorAll('diagram')].filter(e => e.style.visibility !== '').length].join(' ')`;
  const diaIdx = idx;
  await js(`window.alexplain.go(${await diaIdx('aufbau-1')})`); await settle(); await sleep(100);
  await key('ArrowRight'); await sleep(500);
  const diaMid = await js(`(() => { const m = document.querySelector('.ax-diagram-morph');
    if (!m) return 'kein Stellvertreter';
    const hefe = [...m.children].find(c => c.textContent === 'Hefe');
    return [m.querySelectorAll('.ax-arrow').length, hefe ? Number(hefe.style.opacity).toFixed(1) : '-', window.alexplain.moving].join(' '); })()`);
  check('Diagramm-Morph: Stellvertreter, neuer Kasten blendet ein', /^[34] 0\.[1-9] true$/.test(diaMid), diaMid);
  await shot('diagramm-morph-mitte');
  await settle();
  check('Diagramm-Morph: danach aufgeräumt', (await js(diaClean)) === '0 0', await js(diaClean));
  await key('ArrowRight'); await sleep(500);
  await shot('diagramm-morph-mitte-2');
  await settle();
  await key('ArrowLeft'); await sleep(80); await key('ArrowLeft'); await sleep(80); await key('ArrowRight');
  await settle(); await sleep(100);
  check('Diagramm-Morph: schnelles Blättern hinterlässt nichts', (await js(diaClean)) === '0 0' && (await js(clean)) === '0 0 0', (await js(diaClean)) + ' / ' + (await js(clean)));
  await toggleTheme(); await sleep(200);
  await js(`window.alexplain.go(${await diaIdx('linien')})`); await settle(); await sleep(100);
  await shot('diagramm-light');
  await toggleTheme(); await sleep(100);

  // Tables: rows from <data>, live filter, sorting, keys inside the filter field.
  const rows = sel => js(`document.querySelectorAll('${sel} tbody tr').length`);
  check('Tabelle: alle Zeilen', (await rows('slide#alle')) === 300, String(await rows('slide#alle')));
  check('Tabelle: jede Zeile trägt data-key', await js(`[...document.querySelectorAll('slide#alle tbody tr')].every(tr => tr.dataset.key) && new Set([...document.querySelectorAll('slide#alle tbody tr')].map(tr => tr.dataset.key)).size === 300`));
  check('Tabelle: rows= begrenzt', (await rows('slide#top')) === 10 && (await js(`document.querySelector('slide#top .ax-table-count').textContent`)) === '10 von 300');
  check('Tabelle: absteigend sortiert, Hervorhebung', await js(`(() => { const v = [...document.querySelectorAll('slide#top tbody tr td:nth-child(3)')].map(td => parseFloat(td.textContent.replace(',', '.')));
    return v.every((x, i) => !i || x <= v[i - 1]) && document.querySelector('slide#top th.ax-sorted-desc') !== null; })()`));
  check('Tabelle: Zahlen rechtsbündig, auch von Hand', await js(`getComputedStyle(document.querySelector('slide#alle td.ax-num')).textAlign === 'right' && document.querySelectorAll('slide#hand td.ax-num').length === 8`));
  check('Tabelle: where und Start-Filter', await js(`(() => { const t = [...document.querySelectorAll('slide#alpen tbody tr')].map(r => r.textContent);
    return t.length > 0 && t.length <= 8 && t.every(x => x.includes('Sommer')); })()`));

  await js(`window.alexplain.go(${await js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === 'alle')`)})`); await settle();
  const alle = await js('window.alexplain.index');
  const field = await js(`(() => { const r = document.querySelector('slide#alle .ax-filter').getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; })()`);
  await click(field[0], field[1]); await sleep(100);
  check('Filter: Klick gibt Fokus', await js(`document.activeElement.classList.contains('ax-filter')`));
  for (const ch of 'Alpen') await key(ch);
  await key('ArrowRight'); await sleep(200);
  const nAlpen = await rows('slide#alle');
  check('Filter: Tippen filtert, Pfeil blättert nicht', nAlpen > 0 && nAlpen < 300 && (await js('window.alexplain.index')) === alle, String(nAlpen));
  await shot('tabellen-filter-text');
  await js(`(() => { const f = document.querySelector('slide#alle .ax-filter'); f.value = ''; f.dispatchEvent(new Event('input')); })()`);
  for (const ch of 'strecke in km > 25') await key(ch, ch === ' ' ? 'Space' : undefined);
  await sleep(100);
  check('Filter: Bedingung mit Spaltentitel', await js(`(() => { const v = [...document.querySelectorAll('slide#alle tbody tr td:nth-child(4)')].map(td => parseFloat(td.textContent.replace(',', '.')));
    return v.length > 0 && v.length < 300 && v.every(x => x > 25); })()`), String(await rows('slide#alle')));
  await shot('tabellen-filter-bedingung');
  await key('Escape'); await sleep(100);
  check('Filter: Esc gibt Tasten zurück, Filter bleibt', !(await js(`document.activeElement.classList.contains('ax-filter')`)) && (await rows('slide#alle')) < 300);
  await click(field[0], field[1]); await sleep(100);
  await key('PageDown'); await settle();
  check('Filter: Bild↓ blättert trotzdem', (await js('window.alexplain.index')) === alle + 1 && !(await js(`document.activeElement.classList.contains('ax-filter')`)));
  await key('ArrowLeft'); await settle();
  const th = await js(`(() => { const r = document.querySelector('slide#alle th[data-col=hoehenmeter]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const widthOf = sel => js(`document.querySelector('${sel} table').getBoundingClientRect().width`);
  const wBefore = await widthOf('slide#alle');
  await click(th[0], th[1]); await sleep(100);
  check('Tabelle: Sortieren ändert die Breite nicht', Math.abs((await widthOf('slide#alle')) - wBefore) < 0.5, `${wBefore} ${await widthOf('slide#alle')}`);
  check('Tabelle: Klick auf Spaltentitel sortiert', await js(`(() => { const v = [...document.querySelectorAll('slide#alle tbody tr td:nth-child(5)')].map(td => Number(td.textContent.replace(/\\D/g, '')));
    return v.length > 1 && v.every((x, i) => !i || x >= v[i - 1]) && !!document.querySelector('slide#alle th.ax-sorted-asc'); })()`));
  // Top list: the rows shown change with the sort order, the width must not.
  const top = await js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === 'top')`);
  await js(`window.alexplain.go(${top})`); await settle();
  const wTop = await widthOf('slide#top');
  await js(`document.querySelector('slide#top th[data-col=region]').click()`); await sleep(100);
  check('Tabelle mit rows=: Sortieren ändert die Breite nicht', Math.abs((await widthOf('slide#top')) - wTop) < 0.5, `${wTop} ${await widthOf('slide#top')}`);
  await js(`window.alexplain.go(${alle})`); await settle();
  await js(`(() => { const f = document.querySelector('slide#alle .ax-filter'); f.value = ''; f.dispatchEvent(new Event('input')); document.querySelector('slide#alle .ax-table-scroll').scrollTop = 237; })()`);
  await sleep(100);
  const stick = await js(`(() => { const s = document.querySelector('slide#alle .ax-table-scroll').getBoundingClientRect(), h = document.querySelector('slide#alle th').getBoundingClientRect(); return h.top - s.top; })()`);
  check('Tabelle: Kopfzeile klebt oben am Scrollbereich', Math.abs(stick) < 0.5, String(stick));
  await shot('tabellen-gescrollt');
  await toggleTheme(); await sleep(200);
  await shot('tabellen-light');
  await toggleTheme(); await sleep(100);

  // Bar charts and pies: drawn on every slide, the morph stand-in starts
  // exactly on the old chart, redraw on theme change.
  const chartsDrawn = await js(`[...document.querySelectorAll('bars, pie')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg rect, svg path').length].join(':')).filter(s => !/^[^:]+::[1-9]/.test(s)).join(' ')`);
  check('Balken und Torten: alle gezeichnet, keine Fehler', chartsDrawn === '', chartsDrawn);
  // Boxes of the visible rects and paths of an SVG, in page pixels, sorted.
  const boxesOf = sel => `[...document.querySelector('${sel}').querySelectorAll('rect, path')].filter(e => e.getAttribute('opacity') !== '0')
    .map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(v => Math.round(v)).join(','); }).sort().join(' ')`;
  for (const [from, to] of [['hervorheben', 'frueher'], ['gestapelt', 'gestapelt-sortiert'], ['donut', 'drehen'], ['drehen', 'halbkreis'],
    ['abwickeln-ring', 'abwickeln-balken'], ['aufstellen-torte', 'aufstellen-balken'], ['sunburst', 'sunburst-essen'], ['nach-region', 'nach-typ']]) {
    await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === '${from}'))`); await settle(); await sleep(100);
    const still = await js(boxesOf(`slide#${from} svg.ax-chart`));
    // go() draws frame 0 of the stand-in synchronously.
    const start = await js(`(() => { window.alexplain.next(); return ${boxesOf('.ax-chart-morph')}; })()`);
    check(`Balken/Torten-Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, start === still, `\n  ${still}\n  ${start}`);
    await sleep(550);
    await shot(`balken-morph-${to}-mitte`);
    await settle();
    check(`Balken/Torten-Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('bars, pie')].every(e => e.style.visibility === '')`));
  }
  // Back from bars to the pie: the strip rolls up again.
  const goId = id => js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === '${id}'))`);
  await goId('aufstellen-balken'); await settle();
  check('Balken → Torte: Stellvertreter', await js(`(() => { window.alexplain.prev(); return document.querySelectorAll('.ax-chart-morph').length === 1; })()`));
  await sleep(550);
  await shot('balken-morph-aufstellen-zurueck-mitte');
  await settle();
  // Scatter → pie: the points fly into their slices; at t = 0 the pie is still invisible.
  await goId('punkte'); await settle(); await sleep(100);
  check('Punkte → Keile: Stellvertreter mit Canvas, Torte bei t=0 unsichtbar', await js(`(() => { window.alexplain.next();
    const m = document.querySelector('.ax-scatter-morph');
    return !!m && !!m.querySelector('canvas') && m.querySelector('svg.ax-chart').querySelectorAll('path').length === 0; })()`));
  await sleep(700);
  await shot('balken-morph-keile-mitte');
  await settle();
  check('Punkte → Keile: aufgeräumt', await js(`document.querySelectorAll('.ax-scatter-morph').length === 0
    && [...document.querySelectorAll('scatter, pie')].every(e => e.style.visibility === '')`));
  const firstFill = () => js(`document.querySelector('slide#gestapelt svg.ax-chart rect').getAttribute('fill')`);
  await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === 'gestapelt'))`); await settle();
  const fillGrey = await firstFill();
  await toggleTheme(); await sleep(100);
  check('Balken: Farben folgen dem Theme', (await firstFill()) !== fillGrey && (await firstFill()) === 'rgb(250,0,15)', `${fillGrey} -> ${await firstFill()}`);
  await shot('balken-gestapelt-light');
  await toggleTheme();
  // Sunburst with zoom: a click zooms in place, the disc zooms out, the next
  // slide morphs from what is on screen, leaving the slide resets.
  await goId('sunburst'); await settle(); await sleep(100);
  const sunPaths = () => js(`document.querySelectorAll('slide#sunburst svg.ax-chart path').length`);
  const sunText = t => js(`(() => { const e = [...document.querySelectorAll('slide#sunburst svg.ax-chart text')].find(e => e.textContent === '${t}');
    if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const sunMiddle = () => js(`(() => { const r = document.querySelector('slide#sunburst pie').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const zoomSpeed = await js(`Number(document.querySelector('deck').getAttribute('speed') || 1200)`);
  const paths0 = await sunPaths();
  await click(...await sunText('Essen')); await sleep(zoomSpeed / 2);
  await shot('balken-zoom-mitte');
  await sleep(zoomSpeed / 2 + 150);
  await shot('balken-zoom-essen');
  const essen = await sunText('Essen'), sunMid = await sunMiddle();
  check('Sunburst-Klick: zoomt in Essen, Name in der Mitte', paths0 === 17 && (await sunPaths()) === 4 && !!essen
    && Math.abs(essen[0] - sunMid[0]) < 5, `${paths0} -> ${await sunPaths()} ${essen} ${sunMid}`);
  await click(...sunMid); await sleep(zoomSpeed + 150);
  check('Sunburst-Klick auf die Mitte: zurück', (await sunPaths()) === 17);
  await click(...await sunText('Supermarkt')); await sleep(zoomSpeed + 150);
  check('Sunburst-Klick auf ein Blatt: zoomt in den Elternknoten', (await sunPaths()) === 4 && !!(await sunText('Essen')));
  await click(...await sunText('Supermarkt')); await sleep(zoomSpeed + 150);
  check('Sunburst-Klick auf ein Blatt des Fokus: nichts', (await sunPaths()) === 4);
  await goId('nach-region'); await settle();
  await goId('sunburst'); await settle(); await sleep(100);
  check('Sunburst: Folie verlassen setzt den Zoom zurück', (await sunPaths()) === 17);
  await click(...await sunText('Wohnen')); await sleep(zoomSpeed + 150);
  const zoomed = await js(boxesOf('slide#sunburst svg.ax-chart'));
  const zoomStart = await js(`(() => { window.alexplain.next(); return ${boxesOf('.ax-chart-morph')}; })()`);
  check('Sunburst: Morph zur nächsten Folie startet vom Klick-Zoom', zoomStart === zoomed, `\n  ${zoomed}\n  ${zoomStart}`);
  await settle(); await sleep(100);
  await js('window.alexplain.prev()'); await settle(); await sleep(100);
  check('Sunburst: nach dem Zurückblättern wieder der Stand aus dem HTML', (await sunPaths()) === 17);

  // <join>: drawn on every step with one font size, the stand-in starts
  // exactly on the old step, takes longer than speed, plays backwards, keys in accent-2.
  const joins = await js(`[...document.querySelectorAll('join')].map(j => [j.closest('slide').id, j.dataset.axError || '',
    j.querySelectorAll('svg text').length, j.querySelector('svg text')?.getAttribute('font-size')].join(':')).join(' ')`);
  const joinSizes = new Set(joins.split(' ').map(s => s.split(':')[3]));
  check('Join: alle Stufen gezeichnet, eine Schriftgröße', joins.split(' ').length === 4 && joins.split(' ').every(s => { const [, err, n] = s.split(':'); return !err && n > 20; })
    && joinSizes.size === 1 && Number([...joinSizes][0]) >= 16, joins);
  const textsOf = sel => `[...document.querySelector('${sel}').querySelectorAll('text')].filter(e => e.getAttribute('opacity') !== '0')
    .map(e => { const r = e.getBoundingClientRect(); return e.textContent + '@' + [r.left, r.top].map(v => Math.round(v)).join(','); }).sort().join(' ')`;
  const keyFill = await js(`(() => { const t = [...document.querySelectorAll('slide#join-lang join svg text')].find(e => e.textContent === 'B1');
    const p = document.createElement('span'); p.style.color = getComputedStyle(document.querySelector('slide#join-lang')).getPropertyValue('--ax-accent-2'); document.body.append(p);
    const c = getComputedStyle(p).color.replace(/\\s/g, ''); p.remove(); return t.getAttribute('fill') + ' ' + c; })()`);
  check('Join: Schlüssel in --ax-accent-2', keyFill.split(' ')[0] === keyFill.split(' ')[1], keyFill);
  for (const [from, to, dir] of [['join-quellen', 'join-lang', 'next'], ['join-lang', 'join-breit', 'next'], ['join-breit', 'join-lang', 'prev']]) {
    await goId(from); await settle(); await sleep(100);
    const still = await js(textsOf(`slide#${from} join svg.ax-chart`));
    const start = await js(`(() => { window.alexplain.${dir}(); return ${textsOf('.ax-join-morph')}; })()`);
    check(`Join-Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, start === still, `\n  ${still.slice(0, 300)}\n  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed * 1.5);
    await shot(`join-morph-${from}-${to}-mitte`);
    check(`Join-Morph ${from} → ${to}: dauert länger als speed`, await js('window.alexplain.moving && document.querySelectorAll(".ax-join-morph").length === 1'));
    for (let i = 0; i < 80 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`Join-Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.ax-join-morph').length === 0
      && [...document.querySelectorAll('join')].every(e => e.style.visibility === '')`));
  }
  // Within one step (highlight=) the morph takes speed, as any other.
  await goId('join-breit'); await settle();
  await js('window.alexplain.next()'); await sleep(zoomSpeed + 250);
  const fillOf = id => js(`[...document.querySelectorAll('slide#${id} join svg text')].find(e => e.textContent === 'Ahornweg 3').getAttribute('fill')`);
  check('Join: Hervorheben in derselben Stufe in speed', !(await js('window.alexplain.moving')) && (await fillOf('join-haus')) !== (await fillOf('join-breit')));

  // <matrix> and <sankey>: drawn, the stand-in starts exactly on the old
  // chart, matrix to sankey takes longer and plays backwards, colours follow the theme.
  const flows = await js(`[...document.querySelectorAll('matrix, sankey')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path').length].join(':')).join(' ')`);
  check('Matrix und Sankey: alle gezeichnet, 16 Zellen bzw. 14 Bänder (zwei Nullen)', flows.split(' ').length === 5 && flows.split(' ').every(s => /^matrix[^:]*::16$|^sankey[^:]*::14$/.test(s)), flows);
  for (const [from, to, dir, long] of [['matrix', 'matrix-anteil', 'next', false], ['matrix-anteil', 'sankey', 'next', true],
    ['sankey', 'sankey-richtig', 'next', false], ['sankey-richtig', 'sankey-vampir', 'next', false], ['sankey', 'matrix-anteil', 'prev', true]]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(boxesOf(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.${dir}(); return ${boxesOf('.ax-flow-morph')} + ' | ' + ${textsOf('.ax-flow-morph')}; })()`);
    check(`Matrix/Sankey-Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, start === still, `\n  ${still.slice(0, 300)}\n  ${start.slice(0, 300)}`);
    await sleep(long ? zoomSpeed * 1.5 : zoomSpeed / 2);
    await shot(`flow-morph-${from}-${to}-mitte`);
    if (long) check(`Matrix/Sankey-Morph ${from} → ${to}: dauert länger als speed`, await js('window.alexplain.moving && document.querySelectorAll(".ax-flow-morph").length === 1'));
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`Matrix/Sankey-Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.ax-flow-morph').length === 0
      && [...document.querySelectorAll('matrix, sankey')].every(e => e.style.visibility === '')`));
  }
  await goId('matrix'); await settle();
  const cellFill = () => js(`document.querySelector('slide#matrix svg.ax-chart path').getAttribute('fill')`);
  const cellGrey = await cellFill();
  await shot('flow-matrix-grey');
  await themeTo('light'); await sleep(100);
  check('Matrix: Colormap folgt dem Theme (ax-red in light)', (await cellFill()) !== cellGrey && (await cellFill()) === 'rgb(125,0,8)', `${cellGrey} -> ${await cellFill()}`);
  await goId('sankey-richtig'); await settle();
  await shot('flow-sankey-richtig-light');
  await themeTo('grey'); await sleep(100);

  // <venn> and <upset>: drawn (7 regions, 6 combinations), the stand-in
  // starts exactly on the old chart, venn to upset takes longer and plays
  // backwards, within one kind in speed.
  const setCharts = await js(`[...document.querySelectorAll('venn, upset')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.localName === 'venn' ? c.querySelectorAll('svg path').length : c.querySelectorAll('svg line').length].join(':')).join(' ')`);
  check('Venn und UpSet: alle gezeichnet, 7 Regionen + 3 Kreise bzw. Linien der Punktmatrix',
    setCharts.split(' ').length === 7 && setCharts.split(' ').every(s => /^venn[^:]*::10$|^upset[^:]*::[1-9]\d*$/.test(s)), setCharts);
  for (const [from, to, dir, long] of [['venn', 'upset', 'next', true], ['upset', 'upset-grad', 'next', false],
    ['upset-saures', 'upset-gross', 'next', false], ['upset-gross', 'venn-gross', 'next', true], ['venn-gross', 'venn-alle', 'next', false],
    ['upset', 'venn', 'prev', true]]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(boxesOf(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.${dir}(); return ${boxesOf('.ax-flow-morph')} + ' | ' + ${textsOf('.ax-flow-morph')}; })()`);
    check(`Venn/UpSet-Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, start === still, `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(long ? zoomSpeed * 1.5 : zoomSpeed / 2);
    await shot(`sets-morph-${from}-${to}-mitte`);
    check(`Venn/UpSet-Morph ${from} → ${to}: ${long ? 'dauert länger als speed' : 'in speed'}`,
      long ? await js('window.alexplain.moving && document.querySelectorAll(".ax-flow-morph").length === 1') : true);
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`Venn/UpSet-Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.ax-flow-morph').length === 0
      && [...document.querySelectorAll('venn, upset')].every(e => e.style.visibility === '')`));
  }
  await goId('upset-saures'); await settle();
  const barFills = await js(`[...new Set([...document.querySelectorAll('slide#upset-saures upset svg rect')].map(r => r.getAttribute('fill')))].length`);
  check('UpSet: Hervorheben färbt Balken und Punkte in mehreren Farben', barFills >= 4, String(barFills));
  await themeTo('light'); await sleep(100);
  await shot('sets-upset-saures-light');
  await goId('venn'); await settle();
  await shot('sets-venn-light');
  await themeTo('grey'); await sleep(100);

  // <radar> and <histogram>: drawn, the stand-in starts exactly on the old
  // chart, within the kind in speed.
  const rhCharts = await js(`[...document.querySelectorAll('radar, histogram')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path, svg rect').length].join(':')).join(' ')`);
  check('Radar und Histogramm: alle gezeichnet', rhCharts.split(' ').length === 6 && rhCharts.split(' ').every(s => /^[^:]+::[1-9]\d*$/.test(s)), rhCharts);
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
  // Like near, but a box of a may also be the union of several boxes of b
  // (columns drawn as one path); every box of b is used once.
  const nearMerged = (a, b) => {
    const [ba, ta] = a.split(' | '), [bb, tb] = b.split(' | ');
    const boxes = s => s.split(' ').filter(Boolean).map(x => x.split(',').map(Number));
    const A = boxes(ba), B = boxes(bb), used = new Set();
    const close = (p, q) => p.every((v, i) => Math.abs(v - q[i]) <= 1);
    for (const r of A) {
      const same = B.findIndex((q, i) => !used.has(i) && close(r, q));
      if (same >= 0) { used.add(same); continue; }
      const inside = B.map((q, i) => i).filter(i => !used.has(i) && B[i][0] >= r[0] - 1 && B[i][1] >= r[1] - 1
        && B[i][0] + B[i][2] <= r[0] + r[2] + 1 && B[i][1] + B[i][3] <= r[1] + r[3] + 1);
      if (inside.length < 2) return false;
      const x0 = Math.min(...inside.map(i => B[i][0])), y0 = Math.min(...inside.map(i => B[i][1]));
      const u = [x0, y0, Math.max(...inside.map(i => B[i][0] + B[i][2])) - x0, Math.max(...inside.map(i => B[i][1] + B[i][3])) - y0];
      if (!close(r, u)) return false;
      inside.forEach(i => used.add(i));
    }
    return ta === tb && used.size === B.length;
  };
  for (const [from, to] of [['radar', 'radar-2025'], ['radar-2025', 'radar-kuerbis'], ['histogramm', 'histogramm-gross'], ['histogramm-gross', 'histogramm-fein']]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.next(); return ${solid('.ax-chart-morph')} + ' | ' + ${textsOf('.ax-chart-morph')}; })()`);
    check(`Radar/Histogramm-Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed / 2);
    await shot(`rh-morph-${from}-${to}-mitte`);
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`Radar/Histogramm-Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('radar, histogram')].every(e => e.style.visibility === '')`));
  }
  await themeTo('light'); await sleep(100);
  await goId('radar-kuerbis'); await settle();
  await shot('rh-radar-kuerbis-light');
  await goId('histogramm-gross'); await settle();
  await shot('rh-histogramm-gross-light');
  await themeTo('grey'); await sleep(100);

  // <dendrogram>: the Newick text is gone from the DOM, the tree is drawn, a
  // cut colours clusters, the morph follows the leaves (also across orient).
  const dnCharts = await js(`[...document.querySelectorAll('dendrogram')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path').length, c.querySelectorAll('svg text').length, [...c.childNodes].some(n => n.nodeType === 3) ? 'T' : ''].join(':')).join(' ')`);
  check('Dendrogramm: alle gezeichnet, Newick-Text aus dem DOM', dnCharts.split(' ').length === 3 && dnCharts.split(' ').every(s => /^[^:]+::(1[0-9]|[2-9][0-9]):(1[0-9]|[2-9][0-9]):$/.test(s)), dnCharts);
  const dnFills = await js(`[...new Set([...document.querySelectorAll('slide#dendrogramm-schnitt dendrogram svg path')].map(p => p.getAttribute('stroke')))].length`);
  check('Dendrogramm: cut färbt drei Cluster und den Rest', dnFills === 4, String(dnFills));
  check('Dendrogramm: Schnittlinie gestrichelt', await js(`document.querySelectorAll('slide#dendrogramm-schnitt dendrogram svg line[stroke-dasharray]').length === 1
    && document.querySelectorAll('slide#dendrogramm dendrogram svg line[stroke-dasharray]').length === 0`));
  const dnAccent = await js(`(() => { const s = document.querySelector('slide#dendrogramm-quer'); const t = [...s.querySelectorAll('dendrogram svg text')].find(e => e.textContent === 'Lolli');
    const p = document.createElement('span'); p.style.color = getComputedStyle(s).getPropertyValue('--ax-accent'); document.body.append(p);
    const c = getComputedStyle(p).color.replace(/\\s/g, ''); p.remove(); return [t.getAttribute('fill'), c, t.getBoundingClientRect().left > s.querySelector('dendrogram svg line').getBoundingClientRect().right].join(' '); })()`);
  check('Dendrogramm: highlight in --ax-accent, quer stehen die Namen rechts', dnAccent.split(' ')[0] === dnAccent.split(' ')[1] && dnAccent.endsWith('true'), dnAccent);
  for (const [from, to] of [['dendrogramm', 'dendrogramm-schnitt'], ['dendrogramm-schnitt', 'dendrogramm-quer']]) {
    await goId(from); await settle(); await sleep(100);
    const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.next(); return ${solid('.ax-chart-morph')} + ' | ' + ${textsOf('.ax-chart-morph')}; })()`);
    check(`Dendrogramm-Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed / 2);
    await shot(`dn-morph-${from}-${to}-mitte`);
    for (let i = 0; i < 100 && await js('window.alexplain.moving'); i++) await sleep(50);
    check(`Dendrogramm-Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('dendrogram')].every(e => e.style.visibility === '')`));
  }
  await themeTo('light'); await sleep(100);
  await goId('dendrogramm-schnitt'); await settle();
  await shot('dn-schnitt-light');
  await themeTo('grey'); await sleep(100);

  // <lines>: all drawn; reveal grows the curves when the slide comes up, not
  // after a morph; scatter points fall onto the curves (also onto a density);
  // two <lines> morph curve by curve.
  const lnCharts = await js(`[...document.querySelectorAll('lines')].map(c => [c.closest('slide').id, c.dataset.axError || '',
    c.querySelectorAll('svg path').length, c.querySelectorAll('svg text').length].join(':')).join(' ')`);
  check('Kurven: alle gezeichnet', lnCharts.split(' ').length === 5 && lnCharts.split(' ').every(s => /^[^:]+::[1-9]\d*:[1-9]\d*$/.test(s)), lnCharts);
  check('Kurven: Bänder geschachtelt, vier Flächen unter zwei Kurven', await js(`(() => { const ps = [...document.querySelectorAll('slide#baender lines svg path')];
    const fills = ps.filter(p => p.getAttribute('fill') !== 'none'), curves = ps.filter(p => p.getAttribute('fill') === 'none' && p.getBoundingClientRect().width > 200);
    return fills.length === 4 && curves.length === 2 && ps.indexOf(fills.at(-1)) < ps.indexOf(curves[0]); })()`));
  // Width of the widest curve over the length of the base line: 1 when fully drawn.
  const span = id => js(`(() => { const s = document.querySelector('slide#${id} lines svg');
    const w = Math.max(0, ...[...s.querySelectorAll('path[fill="none"]')].map(p => p.getBoundingClientRect().width));
    const base = [...s.querySelectorAll('line')].find(l => l.getAttribute('stroke-width') === '2').getBoundingClientRect().width;
    return Math.round(w / base * 100) / 100; })()`);
  await goId('mittel'); await settle(); await sleep(100);
  await js('window.alexplain.next()');
  await sleep(zoomSpeed * 0.9);
  const grow = await span('baender');
  await shot('ln-reveal-mitte');
  await js('window.alexplain.prev()'); await sleep(50);
  const left = await span('baender');
  await settle();
  await js('window.alexplain.next()');
  await sleep(zoomSpeed * 2.2);
  const grown = await span('baender');
  check('Kurven reveal: wachsen beim Ankommen und sind dann ganz', grow > 0.05 && grow < 0.9 && grown === 1, `${grow} -> ${grown}`);
  check('Kurven reveal: Verlassen mitten im Wachsen zeichnet ganz', left === 1, String(left));
  await settle();
  for (const [from, to] of [['lernkurve', 'mittel'], ['erste-runde', 'dichte']]) {
    await goId(from); await settle(); await sleep(100);
    check(`Punkte → Kurven ${from} → ${to}: Stellvertreter mit Canvas, Kurven bei t=0 unsichtbar`, await js(`(() => { window.alexplain.next();
      const m = document.querySelector('.ax-scatter-morph');
      return !!m && !!m.querySelector('canvas') && m.querySelector('svg.ax-chart').querySelectorAll('path, line, text').length === 0; })()`));
    await sleep(zoomSpeed * 0.6);
    await shot(`ln-fall-${to}-mitte`);
    await sleep(zoomSpeed * 0.2);
    await shot(`ln-fall-${to}-spaet`);
    await settle(); await sleep(50);
    check(`Punkte → Kurven ${from} → ${to}: aufgeräumt, Kurven ganz (kein reveal nach dem Morph)`, await js(`document.querySelectorAll('.ax-scatter-morph').length === 0
      && [...document.querySelectorAll('scatter, lines')].every(e => e.style.visibility === '')`) && (await span(to)) === 1, String(await span(to)));
  }
  for (const [from, to] of [['baender', 'baender-set'], ['dichte', 'dichte-spaet']]) {
    await goId(from); await settle(); await sleep(zoomSpeed * 2.2);
    const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
    const start = await js(`(() => { window.alexplain.next(); return ${solid('.ax-chart-morph')} + ' | ' + ${textsOf('.ax-chart-morph')}; })()`);
    check(`Kurven-Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
    await sleep(zoomSpeed / 2);
    await shot(`ln-morph-${to}-mitte`);
    await settle(); await sleep(50);
    check(`Kurven-Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.ax-chart-morph').length === 0
      && [...document.querySelectorAll('lines')].every(e => e.style.visibility === '')`));
  }
  await themeTo('light'); await sleep(100);
  await goId('baender-set'); await settle();
  await shot('ln-baender-light');
  await themeTo('grey'); await sleep(100);


  // --- Print and export -------------------------------------------------------
  const openUrl = async url => {
    await cdp('Page.navigate', { url });
    for (let i = 0; i < 50; i++) { if (await js('document.readyState === "complete" && !!window.alexplain').catch(() => false)) break; await sleep(100); }
    await js('window.alexplain.ready');
  };
  // Ctrl+P on the live deck: beforeprint lays out every slide, afterprint restores the talk.
  await openUrl(`${base}/examples/grafiken/index.html#farbe`);
  const pdf = Buffer.from((await cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })).data, 'base64').toString('latin1');
  const pages = (pdf.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  const boxes = [...new Set(pdf.match(/\/MediaBox\s*\[[^\]]*\]/g))];
  check('Druck aus dem Vortrag: eine Seite pro Folie, 16:9', pages === (await js('window.alexplain.total')) && boxes.length === 1 && boxes[0].includes('1440 810'), `${pages} ${boxes}`);
  check('nach dem Druck wieder Vortragsansicht', await js(`!document.documentElement.classList.contains('ax-print') && !document.querySelector('.ax-print-hud')
    && document.querySelectorAll('slide.ax-far').length > 0 && getComputedStyle(document.querySelector('slide#farbe scatter canvas')).display !== 'none'
    && document.querySelectorAll('slide#farbe scatter circle:not(.ax-scatter-ring)').length === 0`));
  await openUrl(`${base}/examples/grafiken/index.html?print`);
  check('?print: Folien untereinander, je 1080 hoch', await js(`[...document.querySelectorAll('slide')].every((s, i) => Math.abs(s.getBoundingClientRect().top - i * 1080) < 0.5)`));
  check('?print: Schatten im Theme grey, shadow="off" schaltet ab', await js(`document.querySelectorAll('slide#farbe scatter filter').length === 1
    && document.querySelectorAll('slide#strecke scatter filter').length === 0`));
  check('?print: Violinen und Wolke als SVG', await js(`document.querySelectorAll('slide#violine path.ax-scatter-violin').length === 1
    && document.querySelectorAll('slide#wolke-dichte image').length === 1 && document.querySelectorAll('slide#wolke-dichte path.ax-scatter-density').length === 1`));
  check('?print: Punkte als SVG-Kreise', await js(`document.querySelectorAll('slide#wolke-a scatter circle').length >= 5000
    && [...document.querySelectorAll('scatter canvas')].every(c => getComputedStyle(c).display === 'none')`));
  // Bare slides print without footer; the others count all slides.
  check('?print: Fußzeile pro Folie', await js(`[...document.querySelectorAll('.ax-print-hud .ax-footer')].map(f => f.lastElementChild.textContent).join()
    === [...document.querySelectorAll('slide')].map((s, i, all) => s.hasAttribute('bare') ? '' : (i + 1) + ' / ' + all.length).filter(Boolean).join()`),
    await js(`[...document.querySelectorAll('.ax-print-hud .ax-footer')].map(f => f.lastElementChild.textContent).join()`));
  check('?print: Balken und Torten auf jeder Seite als SVG', await js(`[...document.querySelectorAll('bars, pie')].every(c => c.querySelectorAll('svg rect, svg path').length > 0)`));
  check('?print: Matrix und Sankey als SVG', await js(`[...document.querySelectorAll('matrix, sankey')].every(c => c.querySelectorAll('svg path').length >= 14 && c.querySelectorAll('svg text').length > 8)`));
  check('?print: Venn und UpSet als SVG', await js(`[...document.querySelectorAll('venn, upset')].every(c => c.querySelectorAll('svg path, svg rect').length >= 10 && c.querySelectorAll('svg text').length >= 9)`));
  check('?print: Radar und Histogramm als SVG', await js(`[...document.querySelectorAll('radar, histogram')].every(c => c.querySelectorAll('svg path, svg rect').length >= 5 && c.querySelectorAll('svg text').length >= 5)`));
  check('?print: Kurven als SVG, ganz gezeichnet', await js(`[...document.querySelectorAll('lines')].every(c => c.querySelectorAll('svg path').length >= 3 && c.querySelectorAll('svg text').length >= 8
    && Math.max(...[...c.querySelectorAll('svg path[fill="none"]')].map(p => p.getBoundingClientRect().width)) > 0.95 * [...c.querySelectorAll('svg line')].find(l => l.getAttribute('stroke-width') === '2').getBoundingClientRect().width)`));
  check('?print: Dendrogramm als SVG', await js(`[...document.querySelectorAll('dendrogram')].every(c => c.querySelectorAll('svg path').length >= 10 && c.querySelectorAll('svg text').length >= 10)`));
  check('?print: jede Stufe von <join> als SVG-Text', await js(`[...document.querySelectorAll('join')].every(j => j.querySelectorAll('svg text').length > 20)`));
  await js(`window.alexplain.printOnly(${await idx('join-breit')})`); await sleep(100);
  await shot('print-grafiken-join-breit');
  await js(`window.alexplain.printOnly(${await idx('farbe')})`); await sleep(100);
  check('printOnly zeigt eine Folie', await js(`[...document.querySelectorAll('slide')].filter(s => s.getBoundingClientRect().height > 0).length === 1`));
  await shot('print-grafiken-farbe');
  await js(`window.alexplain.printOnly(${await idx('gruppiert')})`); await sleep(100);
  await shot('print-grafiken-gruppiert');
  await openUrl(`${base}/examples/landschaft/index.html?print&theme=light`);
  check('?print: Bänder in jeder Folie, ?theme=light', await js(`document.querySelectorAll('slide > .ax-print-back').length === document.querySelectorAll('slide').length
    && document.documentElement.dataset.axTheme === 'light'`));
  await js('window.alexplain.printOnly(2)'); await sleep(100);
  await shot('print-landschaft-03-light');

  await openUrl(`${base}/examples/rundgang/index.html?print&theme=light`);
  check('?print light: Bilder angeglichen', await js(`[...document.querySelectorAll('slide img[grade]')].every(i => i.src.startsWith('blob:'))`));
  check('?print: Glas ohne Unschärfe, dichter getönt', await js(`(() => { const cs = getComputedStyle(document.querySelector('slide#glas .glass')); return cs.backdropFilter === 'none' && cs.backgroundColor.includes('srgb'); })()`));
  check('?print: smoke und milk ohne Unschärfe', await js(`[...document.querySelectorAll('slide .smoke, slide .milk')].every(e => getComputedStyle(e).backdropFilter === 'none')`));
  const printTint = await js(`[getComputedStyle(document.querySelector('slide#rauchglas .smoke')).backgroundColor, getComputedStyle(document.querySelector('slide#milchtafel .milk')).backgroundColor].join(' | ')`);
  check('?print: smoke und milk dichter (80 % und 92,5 %)', /[ ,]0\.8\) \|.*[ ,]0\.925\)$/.test(printTint), printTint);
  // Texture slides get a printed texture, a picture texture keeps its <img>.
  const printed = () => js(`[...document.querySelectorAll('slide')].map(s => s.querySelector(':scope > .ax-print-texture') ? 1 : 0).join('')`);
  const textured = await js(`[...document.querySelectorAll('slide')].map(s => ['', 'red', 'black'].includes(s.getAttribute('texture')) ? 1 : 0).join('')`);
  check('?print: Textur nur auf den Texturfolien', (await printed()) === textured && textured.includes('1')
    && await js(`document.querySelector('.ax-print-texture').style.backgroundImage.startsWith('url("data:image/png')`), `${await printed()} ${textured}`);
  await js(`window.alexplain.printOnly(${await idx('kapitel')})`); await sleep(100);
  await shot('print-rundgang-kapitel-light');
  await openUrl(`${base}/examples/rundgang/index.html?print&theme=dark`);
  check('?print dark: Bilder angeglichen', await js(`[...document.querySelectorAll('slide img[grade]')].every(i => i.src.startsWith('blob:'))`));
  await js(`window.alexplain.printOnly(${await idx('vergleich')})`); await sleep(100);
  await shot('print-rundgang-vergleich-dark');

  // <player> and sound-volume/sound-leave (tests/fixtures/player), real
  // playback: clicks and key presses count as the user's gesture.
  {
    await openUrl(`${base}/tests/fixtures/player/index.html`);
    const st = () => js('JSON.stringify(window.alexplain.sounds)').then(JSON.parse);
    const pl = i => st().then(s => s.filter(t => t.slide === i)[0]);
    const center = sel => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const until = async (fn, ms = 2500) => { for (let t = 0; t < ms && !(await fn()); t += 100) await sleep(100); return fn(); };
    check('player: aufgebaut, Zeit und Lautstärke', await until(() => js(`(() => { const p = document.querySelector('slide#duck player');
      return p.querySelector('.ax-player-label').textContent === 'Leiser weiter' && p.querySelector('.ax-volume').value === '80'
        && p.querySelector('.ax-player-time').textContent === '0:00 / 0:20'; })()`)));
    await click(...await center('slide#duck .ax-play'));
    check('player: Klick spielt, Knopf ohne Fokus', await until(async () => !(await pl(0)).paused)
      && await js(`document.querySelector('slide#duck player').classList.contains('ax-playing') && !document.activeElement.closest('player')`), JSON.stringify(await pl(0)));
    check('player: volume="0.8"', (await pl(0)).volume === 0.8, JSON.stringify(await pl(0)));
    await shot('player-spielt');
    await key('ArrowRight'); await settle();
    check('player: leave="duck" wird leiser', await until(async () => (await pl(0)).volume === 0.2) && !(await pl(0)).paused, JSON.stringify(await pl(0)));
    await key('ArrowLeft'); await settle();
    check('player: zurück auf der Folie wieder laut', await until(async () => (await pl(0)).volume === 0.8), JSON.stringify(await pl(0)));
    await click(...await center('slide#duck .ax-play'));
    check('player: zweiter Klick hält an', await until(async () => (await pl(0)).paused));
    await key('ArrowRight'); await settle();
    await key('p');
    check('player: P spielt den Player der Folie', await until(async () => !(await pl(1)).paused), JSON.stringify(await pl(1)));
    await key('ArrowRight'); await settle();
    check('player: leave="stop" (Standard) blendet aus und hält an', await until(async () => (await pl(1)).paused), JSON.stringify(await pl(1)));
    await key('p');
    await until(async () => !(await pl(2)).paused);
    await key('ArrowRight'); await settle();
    await sleep(1000);
    const keep = await pl(2), ton = await pl(3);
    check('player: leave="keep" läuft laut weiter', !keep.paused && keep.volume === 0.6, JSON.stringify(keep));
    check('sound: sound-volume="50%"', !ton.paused && ton.volume === 0.5, JSON.stringify(ton));
    await key('m');
    check('M: alles stumm, Zeichen im HUD', (await st()).every(t => t.muted) && await js(`document.documentElement.classList.contains('ax-muted')
      && getComputedStyle(document.querySelector('.ax-stage > .ax-hud'), '::after').content !== 'none'`));
    await key('m');
    check('M: wieder an', (await st()).every(t => !t.muted));
    await key('ArrowRight'); await settle();
    check('sound: sound-leave="stop" hält an', await until(async () => (await pl(3)).paused), JSON.stringify(await pl(3)));
    await key('Home'); await settle();
    // Slider and bar: set the volume, jump to the middle.
    await js(`(() => { const v = document.querySelector('slide#duck .ax-volume'); v.value = '30'; v.dispatchEvent(new Event('input')); v.dispatchEvent(new Event('change')); })()`);
    check('player: Regler setzt Lautstärke, gibt Tastatur zurück', (await pl(0)).volume === 0.3 && await js(`document.activeElement === document.body`), JSON.stringify(await pl(0)));
    await click(...await center('slide#duck .ax-player-bar'));
    const t = await js(`document.querySelector('slide#duck audio').currentTime`);
    check('player: Klick auf den Balken springt', Math.abs(t - 10) < 1, String(t));
    await shot('player-regler');
    await openUrl(`${base}/tests/fixtures/player/index.html?print`);
    check('player: im Druck unsichtbar, kein Ton', await js(`getComputedStyle(document.querySelector('player')).visibility === 'hidden'`) && (await st()).length === 0);
  }

  // <deck fx>: effect modules and their hooks, with a test module
  // (tests/fixtures/fx/probe.js); <slide sound> with play() mocked.
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `HTMLMediaElement.prototype.play = function () {
    (window.__played ||= []).push(this.src.split('/').pop()); return Promise.resolve(); };` });
  const warnFrom = warnings.length, errFrom = errors.length;
  await openUrl(`${base}/tests/fixtures/fx/index.html`);
  const fx = () => js('JSON.stringify({ e: window.__fx.events, r: window.__fx.renders, p: window.__played || [] })').then(JSON.parse);
  check('fx: Modul geladen, setup(api) mit Version, waitFor hält ready auf', await js(`window.__fx.version === window.alexplain.version && window.__fx.waited`));
  check('fx: HUD-Element des Moduls', await js(`!!document.querySelector('.ax-stage > .ax-hud > .probe-hud')`));
  let f = await fx();
  check('fx: Folienereignis beim Start', f.e.includes('slide 0 null 0 true a') && f.e.includes('theme grey'), JSON.stringify(f.e));
  const ownWarn = () => warnings.slice(warnFrom);
  check('fx: extendTags macht Tags und Attribute bekannt, Werte geprüft',
    !ownWarn().some(w => /unbekannt(es Tag <(funke|stern)>|es Attribut wackel)/.test(w)) && ownWarn().some(w => w.includes('<funke farbe="gruen">: erlaubt sind rot, blau')), ownWarn().join('\n  '));
  check('fx: unbekanntes Modul warnt', ownWarn().some(w => w.includes('unbekanntes Effekte-Modul gibtsnicht')), ownWarn().join('\n  '));
  check('sound: Nachbarfolie noch nicht vorgeladen', !ownWarn().some(w => w.includes('fehlt.mp3')));
  // api.key: x works and stands in the help, t (engine) and a second y are refused.
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: api.key löst aus, mit Folienindex', f.e.includes('key x 0'), JSON.stringify(f.e.slice(-3)));
  check('fx: belegte und doppelte Tasten warnen', ownWarn().some(w => w.includes('api.key("t")')) && ownWarn().some(w => w.includes('api.key("y")')) && !f.e.includes('key t'), ownWarn().join('\n  '));
  await key('y'); await sleep(50);
  f = await fx();
  check('fx: erste Belegung einer Taste gewinnt', f.e.includes('key y') && !f.e.includes('key y2'), JSON.stringify(f.e.slice(-3)));
  check('fx: Taste steht in der Hilfe', await js(`[...document.querySelectorAll('.ax-help td')].some(td => td.textContent === 'X') && document.querySelector('.ax-help').textContent.includes('Probe-Taste')`));
  await js('window.alexplain.next()');
  f = await fx();
  check('fx: registerMorph wird vor den eingebauten Fällen gefragt', f.r[0] === 0 && await js(`!!document.querySelector('.ax-morph .probe-morph')`), JSON.stringify(f.r));
  await settle(); await sleep(100);
  f = await fx();
  check('fx: Morph läuft bis 1 und räumt auf', f.r.at(-1) === 1 && await js(`!document.querySelector('.probe-morph')`), JSON.stringify(f.r.slice(-3)));
  check('sound: Schritt vorwärts spielt', JSON.stringify(f.p) === '["ton.wav"]', JSON.stringify(f.p));
  check('fx: Folienereignis mit Herkunft und Schritt', f.e.at(-1) === 'slide 1 0 1 false b', JSON.stringify(f.e.at(-1)));
  for (let i = 0; i < 20 && !ownWarn().some(w => w.includes('fehlt.mp3')); i++) await sleep(100);
  check('sound: Nachbarfolie vorgeladen, fehlende Datei warnt', ownWarn().some(w => /Folie 3: sound="fehlt\.mp3"/.test(w)), ownWarn().join('\n  '));
  await js('window.__fx.renders.length = 0; window.alexplain.next()');
  f = await fx();
  check('fx: andere Richtung spielt den Morph rückwärts', f.r[0] === 1, JSON.stringify(f.r));
  await settle();
  await js('window.alexplain.prev()'); await settle();
  await js('window.alexplain.go(0)'); await settle();
  await js('window.alexplain.go(2)'); await settle();
  f = await fx();
  check('sound: rückwärts und Sprünge still', JSON.stringify(f.p) === '["ton.wav","fehlt.mp3"]', JSON.stringify(f.p));
  // Module keys inside a demo: forwarded while the demo is idle, not with keys="demo".
  await js('window.alexplain.go(3)'); await settle();
  for (let i = 0; i < 30 && !(await js(`[...document.querySelectorAll('slide#d iframe')].every(f => f.contentDocument?.readyState === 'complete' && f.contentDocument.body?.textContent.includes('Demo'))`)); i++) await sleep(100);
  await js(`document.querySelectorAll('slide#d iframe')[0].focus()`); await sleep(50);
  check('fx: Demo hat den Fokus', (await js('document.activeElement.tagName')) === 'IFRAME');
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: Taste kommt aus einer ruhenden Demo an', f.e.at(-1) === 'key x 3', JSON.stringify(f.e.slice(-2)));
  await js(`document.querySelectorAll('slide#d iframe')[1].focus()`); await sleep(50);
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: keys="demo" behält die Taste', f.e.filter(e => e === 'key x 3').length === 1, JSON.stringify(f.e.slice(-2)));
  await key('Escape'); await sleep(50);
  await js('window.alexplain.go(2)'); await settle();
  await toggleTheme();
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }); await sleep(300);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false }); await sleep(300);
  f = await fx();
  check('fx: Theme- und Größenereignis', f.e.includes('theme light') && f.e.includes('fit'), JSON.stringify(f.e.slice(-4)));
  await shot('fx-hud');
  const printWarnFrom = warnings.length;
  await openUrl(`${base}/tests/fixtures/fx/index.html?print`);
  f = await fx();
  for (let i = 0; i < 20 && !warnings.slice(printWarnFrom).some(w => w.includes('fehlt.mp3')); i++) await sleep(100);
  check('sound: fehlende Datei warnt auch im Export', warnings.slice(printWarnFrom).some(w => /Folie 3: sound="fehlt\.mp3"/.test(w)));
  check('fx: Druckereignis, Knoten pro Seite, kein Ton', f.e.includes('print true') && f.p.length === 0
    && await js(`[...document.querySelectorAll('slide')].every(s => s.querySelector(':scope > .probe-print'))`), JSON.stringify(f));
  await key('x'); await sleep(50);
  f = await fx();
  check('fx: Modultasten im Druck still', !f.e.some(e => e.startsWith('key x')), JSON.stringify(f.e.slice(-2)));
  // The warnings and 404s above are wanted.
  warnings.splice(warnFrom);
  for (let i = errors.length - 1; i >= errFrom; i--) if (/gibtsnicht|fehlt\.mp3|404/.test(errors[i])) errors.splice(i, 1);

  // <deck fx="halloween"> (examples/halloween): webs, ghost, corner webs, the
  // two morphs, the fly-by and print.
  {
    const warnFrom = warnings.length;
    await openUrl(`${base}/examples/halloween/index.html`);
    const hwSpeed = await js(`Number(document.querySelector('deck').getAttribute('speed') || 1200)`);
    const hidx = id => js(`[...document.querySelectorAll('slide')].findIndex(s => s.id === '${id}')`);
    const hgo = async id => { await js(`window.alexplain.go(${await hidx(id)})`); await settle(); await sleep(100); };
    check('halloween: Netz mit sechs Speichen (aus dem Radar) und Spinne am Faden, Gespenst gezeichnet',
      await js(`document.querySelectorAll('spiderweb svg line').length === 7 && document.querySelectorAll('spiderweb svg path').length > 10
        && document.querySelectorAll('ghost svg path').length === 4`), await js(`document.querySelectorAll('spiderweb svg line').length + ' ' + document.querySelectorAll('ghost svg path').length`));
    check('halloween: zwei Ecknetze im HUD (rechts oben, links unten), mit Spinne', await js(`[...document.querySelectorAll('.ax-stage > .ax-hud > .axh-cobweb')].map(c => c.className).join() === 'axh-cobweb axh-tr,axh-cobweb axh-bl'
      && document.querySelectorAll('.axh-cobweb .axh-dangle-spider').length === 1`));
    check('halloween: Farben aus den Theme-Variablen', await js(`(() => { const s = document.querySelector('spiderweb svg line'), p = document.createElement('span');
      p.style.color = 'var(--ax-muted)'; document.querySelector('slide#netz').append(p); const ok = getComputedStyle(s).stroke === getComputedStyle(p).color; p.remove(); return ok; })()`));
    check('halloween: Friedhof mit fünf Grabsteinen, Kreuz, Inschriften aus den Balken', await js(`(() => { const g = document.querySelector('slide#friedhof graveyard svg');
      const t = [...g.querySelectorAll('text')].map(e => e.textContent);
      return g.querySelectorAll('path.axh-f-stone').length === 6 && t.includes('Schimmel') && t.includes('† 14') && t.length === 10 && !!g.querySelector('.axh-s-grass')
        && g.querySelectorAll('path.axh-f-moon').length === 5 && getComputedStyle(g.querySelector('.axh-flier')).animationName === 'axh-fly'; })()`));
    check('halloween: toter Baum mit Ästen, Namen an den Spitzen, Fledermäusen, Boden', await js(`(() => { const g = document.querySelector('slide#toter-baum deadtree svg');
      const t = [...g.querySelectorAll('text')].map(e => e.textContent);
      return g.querySelectorAll('path.axh-f-bark').length > 20 && t.length === 8 && t.includes('Vampir') && g.querySelectorAll('path.axh-f-bat').length >= 1
        && !!g.querySelector('path.axh-f-ground') && g.querySelector('text.axh-f-tag-hl')?.textContent === 'Vampir'; })()`));
    for (const [from, to, sel] of [['sieger', 'netz', 'radar'], ['lautstaerke', 'gespenst', 'histogram'], ['kuerbis-balken', 'friedhof', 'bars'],
      ['monster-baum', 'toter-baum', 'dendrogram']]) {
      await hgo(from);
      const still = (await js(solid(`slide#${from} svg.ax-chart`))) + ' | ' + (await js(textsOf(`slide#${from} svg.ax-chart`)));
      const start = await js(`(() => { window.alexplain.next(); return ${solid('.axh-morph')} + ' | ' + ${textsOf('.axh-morph')}; })()`);
      // The histogram's middle columns start as one path: its box is the union of theirs.
      check(`halloween: Morph ${from} → ${to}: Stellvertreter bei t=0 deckungsgleich`, sel === 'histogram' ? nearMerged(start, still) : near(start, still), `
  ${still.slice(0, 300)}
  ${start.slice(0, 300)}`);
      await sleep(hwSpeed * 1.4);
      await shot(`halloween-morph-${from}-${to}-mitte`);
      check(`halloween: Morph ${from} → ${to}: dauert länger als speed`, await js(`window.alexplain.moving && document.querySelectorAll('.axh-morph').length === 1`));
      for (let i = 0; i < 120 && await js('window.alexplain.moving'); i++) await sleep(50);
      check(`halloween: Morph ${from} → ${to}: aufgeräumt`, await js(`document.querySelectorAll('.axh-morph').length === 0
        && [...document.querySelectorAll('${sel}, spiderweb, ghost, graveyard, deadtree')].every(e => e.style.visibility === '')`));
      await shot(`halloween-${to}`);
    }
    check('halloween: Gespenst schwebt im Stand', await js(`getComputedStyle(document.querySelector('ghost > svg')).animationName === 'axh-hover'`));
    await js('window.alexplain.prev()');
    check('halloween: Morph rückwärts (Gespenst → Histogramm)', await js(`document.querySelectorAll('.axh-morph').length === 1`));
    for (let i = 0; i < 120 && await js('window.alexplain.moving'); i++) await sleep(50);
    // Fly-by: a step forward onto the marked slide, not a jump, not backwards.
    await hgo('gespenst');
    await js('window.alexplain.next()'); await sleep(900);
    check('halloween: Vorbeiflug mit zwei Gespenstern beim Schritt vorwärts', await js(`document.querySelectorAll('.ax-hud > .axh-flyby > svg').length === 2
      && [...document.querySelectorAll('.axh-flyby > svg')].some(s => Number(s.style.opacity) > 0.3)`));
    await shot('halloween-vorbeiflug');
    for (let i = 0; i < 80 && await js(`!!document.querySelector('.axh-flyby')`); i++) await sleep(50);
    check('halloween: Vorbeiflug nach höchstens vier Sekunden weg', await js(`!document.querySelector('.axh-flyby')`));
    await hgo('titel'); await hgo('buh');
    check('halloween: Sprung auf die Folie ohne Vorbeiflug', await js(`!document.querySelector('.axh-flyby')`));
    await hgo('ende'); await js('window.alexplain.prev()'); await sleep(200);
    check('halloween: rückwärts ohne Vorbeiflug', await js(`!document.querySelector('.axh-flyby')`));
    await settle();
    // <scatter alive>: only on the current slide; a twitch repaints the canvas.
    await hgo('keller');
    check('scatter alive: an auf der aktuellen Folie', await js(`document.querySelector('slide#keller scatter').dataset.axAlive === 'on'`));
    const png0 = await js(`document.querySelector('slide#keller canvas').toDataURL()`);
    let moved = false;
    for (let i = 0; i < 30 && !moved; i++) { await sleep(150); moved = (await js(`document.querySelector('slide#keller canvas').toDataURL()`)) !== png0; }
    check('scatter alive: ein Punkt zuckt innerhalb weniger Sekunden', moved);
    await hgo('ende');
    check('scatter alive: aus nach dem Verlassen', await js(`!document.querySelector('slide#keller scatter').dataset.axAlive`));
    // Secret keys: G sends ghosts, L flashes; both in the help. <slide lightning>, flicker.
    const flashOn = `(() => { const f = document.querySelector('.ax-stage > .ax-hud > .axh-flash'); return !!f && Number(getComputedStyle(f).opacity) > 0.05; })()`;
    const waitFlash = async () => { for (let i = 0; i < 20 && !(await js(flashOn)); i++) await sleep(15); return js(flashOn); };
    check('halloween: G und L stehen in der Tastenhilfe', await js(`(() => { const t = [...document.querySelectorAll('.ax-help tr')].map(r => r.textContent);
      return t.includes('GGespenster fliegen vorbei') && t.includes('LBlitz'); })()`));
    await key('g'); await sleep(600);
    check('halloween: Taste G, zwei Gespenster fliegen vorbei', await js(`document.querySelectorAll('.ax-hud > .axh-flyby > svg').length === 2`));
    await key('l');
    check('halloween: Taste L blitzt', await waitFlash());
    check('halloween: Blitz mit sichtbarem Strahl', await js(`(() => { const b = document.querySelector('.ax-hud > .axh-bolt');
      return !!b && b.querySelectorAll('path').length >= 2 && Number(b.style.opacity) > 0.5; })()`));
    await shot('halloween-blitz');
    for (let i = 0; i < 40 && await js(`!!document.querySelector('.axh-flash')`); i++) await sleep(50);
    check('halloween: Blitz nach höchstens zwei Sekunden weg', await js(`!document.querySelector('.axh-flash, .axh-bolt')`));
    for (let i = 0; i < 80 && await js(`!!document.querySelector('.axh-flyby')`); i++) await sleep(50);
    await hgo('buh'); await js('window.alexplain.next()');
    check('halloween: <slide lightning> blitzt beim Schritt vorwärts', await waitFlash());
    check('halloween: flicker flackert', await js(`getComputedStyle(document.querySelector('slide#gewitter h2')).animationName === 'axh-flicker'`));
    await settle(); await sleep(900);
    await hgo('titel'); await hgo('gewitter');
    check('halloween: Sprung auf die Blitzfolie ohne Blitz', await js(`!document.querySelector('.axh-flash')`));
    // <datatable haunted>: the row keeps its glitch after sorting; flashlight follows the mouse.
    await hgo('gaeste');
    const haunt = `getComputedStyle(document.querySelector('slide#gaeste tr[data-key="Hugo"] > td')).animationName`;
    check('halloween: haunted-Zeile spukt', await js(haunt) === 'axh-haunt' && await js(`getComputedStyle(document.querySelector('slide#gaeste tr[data-key="Anna"] > td')).animationName`) === 'none');
    await js(`document.querySelector('slide#gaeste th').click()`); await sleep(100);
    check('halloween: haunted nach dem Umsortieren noch da', await js(haunt) === 'axh-haunt' && await js(`document.querySelector('slide#gaeste tbody tr').dataset.key`) !== 'Ella');
    check('halloween: keine Taschenlampe auf anderen Folien', await js(`!document.querySelector('.axh-flashlight')`));
    await hgo('dachboden');
    const torch = `(() => { const t = document.querySelector('.ax-stage > .ax-hud > .axh-flashlight'); if (!t) return null; const c = getComputedStyle(t), l = t.querySelector('.axh-torch');
      return { x: t.dataset.axhX, r: l.style.getPropertyValue('--axh-r'), mask: getComputedStyle(l).backgroundImage.startsWith('radial-gradient'), z: c.zIndex }; })()`;
    let tl = await js(torch);
    check('halloween: Taschenlampe mit Maske, Radius aus dem Attribut', tl?.mask && tl.r === '300px' && tl.z === '4', JSON.stringify(tl));
    await cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 400, y: 300 }); await sleep(300);
    tl = await js(torch);
    check('halloween: Taschenlampe folgt der Maus', Math.abs(parseFloat(tl.x) - (400 + await js(`parseFloat(getComputedStyle(document.querySelector('.ax-hud')).getPropertyValue('--ax-bleed-x')) || 0`))) < 2, JSON.stringify(tl));
    await shot('halloween-taschenlampe');
    await key('b'); await sleep(50);
    check('halloween: B liegt über der Taschenlampe', await js(`Number(getComputedStyle(document.querySelector('.ax-blank')).zIndex) > 4`));
    await key('b');
    await hgo('ende');
    check('halloween: Taschenlampe weg nach dem Verlassen', await js(`!document.querySelector('.axh-flashlight')`));
    await themeTo('light'); await sleep(100);
    await hgo('netz'); await shot('halloween-netz-light');
    await hgo('gespenst'); await shot('halloween-gespenst-light');
    await openUrl(`${base}/examples/halloween/index.html?print`);
    check('halloween ?print: Ecknetze auf jeder Seite, still; Netz und Gespenst gezeichnet, kein Vorbeiflug',
      await js(`[...document.querySelectorAll('slide')].every(s => s.querySelectorAll(':scope > .axh-print-cobwebs > .axh-cobweb').length === 2)
        && getComputedStyle(document.querySelector('.axh-print-cobwebs svg')).animationName === 'none'
        && getComputedStyle(document.querySelector('ghost > svg')).animationName === 'none'
        && document.querySelectorAll('spiderweb svg line').length === 7 && !document.querySelector('.axh-flyby')`));
    await key('l'); await key('g'); await sleep(100);
    check('halloween ?print: Tasten still, kein Blitz, flicker steht', await js(`!document.querySelector('.axh-flash, .axh-flyby')
      && getComputedStyle(document.querySelector('slide#gewitter h2')).animationName === 'none'`));
    check('halloween ?print: Friedhof gezeichnet', await js(`document.querySelectorAll('slide#friedhof graveyard svg path.axh-f-stone').length === 6`));
    check('halloween ?print: toter Baum gezeichnet', await js(`document.querySelectorAll('slide#toter-baum deadtree svg path.axh-f-bark').length > 20`));
    check('halloween ?print: kein Spuk, keine Taschenlampe', await js(`!document.querySelector('.axh-flashlight')
      && getComputedStyle(document.querySelector('slide#gaeste tr[data-key="Hugo"] > td')).animationName === 'none'`));
    check('scatter alive: im Druck still', await js(`!document.querySelector('slide#keller scatter').dataset.axAlive && document.querySelectorAll('slide#keller svg circle').length >= 72`));
    await js(`window.alexplain.printOnly(${await hidx('netz')})`); await sleep(100);
    await shot('print-halloween-netz');
    check('halloween: keine Warnungen', warnings.length === warnFrom, warnings.slice(warnFrom).join('\n  '));
    // Without fx="halloween" the tags are unknown and nothing is loaded.
    await openUrl(`${base}/tests/fixtures/fx-off/index.html`);
    const off = warnings.slice(warnFrom);
    check('ohne fx: Halloween-Tags und -Attribute warnen, Modul nicht geladen',
      ['unbekanntes Tag <spiderweb>', 'unbekanntes Tag <ghost>', 'unbekanntes Attribut cobwebs', 'unbekanntes Attribut ghost'].every(w => off.some(o => o.includes(w)))
      && await js(`!performance.getEntriesByType('resource').some(r => r.name.includes('halloween')) && !document.querySelector('.axh-cobweb')`), off.join('\n  '));
    warnings.splice(warnFrom);
    // tests/fixtures/halloween: thunder with the flash, muted with M, ghost-key with a count.
    await openUrl(`${base}/tests/fixtures/halloween/index.html`);
    await js(`HTMLMediaElement.prototype.play = function () { (window.__thunder ||= []).push(this.src.split('/').pop() + (this.muted ? ' stumm' : '')); return Promise.resolve(); }`);
    const thunder = () => js('JSON.stringify(window.__thunder || [])');
    await key('l'); await sleep(50);
    check('halloween: Blitz mit Donner', (await thunder()) === '["donner.wav"]', await thunder());
    await key('m'); await sleep(900); await key('l'); await sleep(50);
    check('halloween: Donner stumm nach M', (await thunder()) === '["donner.wav","donner.wav stumm"]', await thunder());
    await key('m');
    await key('g'); await sleep(600);
    check('halloween: ghost-key="g 3" schickt drei Gespenster', await js(`document.querySelectorAll('.axh-flyby > svg').length === 3`));
    for (let i = 0; i < 80 && await js(`!!document.querySelector('.axh-flyby, .axh-flash')`); i++) await sleep(50);
    await js('window.alexplain.next()'); await sleep(200);
    check('halloween: <slide lightning ghost> blitzt mit Donner und schickt ein Gespenst', (await thunder()).endsWith(',"donner.wav"]')
      && await js(`document.querySelectorAll('.axh-flyby > svg').length === 1`), await thunder());
    await settle();
    // Dead trees: hanging from a dendrogram on its side, and one without a partner.
    check('halloween: hängender Baum ohne Boden, zwei Fledermäuse; Baum ohne Partner mit sechs Zweigen, ohne Fledermäuse', await js(`(() => {
      const e = document.querySelector('slide#e deadtree svg'), f = document.querySelector('slide#f deadtree svg');
      return !e.querySelector('.axh-f-ground') && e.querySelectorAll('path.axh-f-bat').length === 2 && e.querySelectorAll('text').length === 5
        && f.querySelectorAll('path.axh-f-bark').length >= 1 + 10 + 5 && !f.querySelector('.axh-f-bat') && !f.querySelector('text'); })()`));
    await js(`window.alexplain.go(3)`); await settle(); await sleep(100);
    await js('window.alexplain.next()'); await sleep(200);
    check('halloween: Morph liegendes Dendrogramm → hängender Baum', await js(`document.querySelectorAll('.axh-morph').length === 1`));
    await settle();
    await shot('halloween-baum-haengend');
    check('halloween: Prüfdeck ohne Warnungen', warnings.length === warnFrom, warnings.slice(warnFrom).join('\n  '));
  }

  // <deck sans-src>: font files from the deck folder replace Inter.
  await openUrl(`${base}/tests/fixtures/sans-src/index.html`);
  const sansFaces = await js(`[...document.fonts].filter(f => f.family.replace(/["']/g, '') === 'AX Deck Sans').map(f => f.status + ' ' + f.weight).sort().join(', ')`);
  const sansFamily = await js(`getComputedStyle(document.querySelector('slide p')).fontFamily`);
  check('sans-src: Schriftdateien geladen und vor Inter', sansFaces === 'loaded 400, loaded 700' && /^"?AX Deck Sans"?, "Nicht Installiert", Inter/.test(sansFamily), `${sansFaces} | ${sansFamily}`);
  await shot('sans-src');

  check('keine Konsolenfehler', errors.length === 0, '\n  ' + errors.join('\n  '));
  check('keine Warnungen der Engine', warnings.length === 0, '\n  ' + [...new Set(warnings)].join('\n  '));
} catch (e) {
  failed++;
  console.log('FAIL Abbruch:', e.message);
} finally {
  ws.close();
  browser.kill();
  server.close();
  await sleep(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : `\nalles ok, Screenshots in ${SHOTS}`);
process.exit(failed ? 1 : 0);
