// Records the pictures of README.md from the tour (examples/tour, skin riso,
// dark): headless Chrome/Edge over the DevTools protocol (server and browser
// as in browser_check.mjs), ffmpeg for tiling, palettes and GIFs.
//
//   hero.png              #charts, #color, #stacked, #formula side by side, 1920 px wide
//   unroll-bars.png       #unroll-bars, the second slide of "A slide in source"
//   formulas.png          #formula-places
//   edit.png              the slide overview (?edit) on a temp copy of the tour,
//                         served by template/serve.py's Handler (writable, as in a talk)
//   skins.png             #diagram in every skin of engine/core/skins.js, 5 columns
//   skins/NAME.png        per skin file (the README's fold-outs): #title,
//                         #colors (a chapter) and #diagram side by side, one
//                         row per name of the file (NAME-dark, NAME-light)
//   morph.gif             #distance -> #color -> #region -> #violins: three
//                         steps forward, one screenshot per frame while the
//                         deck moves, a short hold on every slide, 960 px wide
//
// Run: node tests/readme_gifs.mjs                 all six into docs/readme/
//      node tests/readme_gifs.mjs hero skins      only these (names without extension)
//      node tests/readme_gifs.mjs skins --cols 3 --slide chain --out some/dir
//                                                 skins.png with 3 columns, of
//                                                 another slide, elsewhere
// No npm packages; ffmpeg and python in PATH (python only for edit.png).
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm, stat, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { SKINS, skinFile } from '../engine/core/skins.js';
import { profilePath, guardProfile, sweepProfiles } from './cdp_profile.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WORK = join(tmpdir(), 'alexplain-readme-' + process.pid);
const LOOK = 'skin=riso-dark';
const FPS = 12;            // frames per second in the GIF
const HOLD = 1.0;          // seconds on every slide of the GIF
const GIF_WIDTH = 960;     // 1920 x 1080 scaled by 0.5
const SLOW = 4;            // GIFs: the deck runs this many times slower while
                           // frames are taken (a screenshot of a grainy skin
                           // takes long), the clip is sped up again
const STILL_WIDTH = 1280;  // single slides and the overview

const argv = process.argv.slice(2);
const argOf = name => { const i = argv.indexOf(name); return i < 0 ? null : argv[i + 1]; };
const OUT = resolve(argOf('--out') || join(REPO, 'docs', 'readme'));
const COLS = Number(argOf('--cols')) || 5;
const SKIN_SLIDE = argOf('--slide') || 'diagram';
const named = argv.filter((a, i) => !a.startsWith('--') && !['--out', '--cols', '--slide'].includes(argv[i - 1]));

// GIFs: first slide, number of steps forward, file name.
const CLIPS = [
  { from: 'distance', steps: 3, name: 'morph' },
];
const JOBS = {
  hero: () => hero(),
  'unroll-bars': () => single('unroll-bars', 'unroll-bars'),
  formulas: () => single('formula-places', 'formulas'),
  edit: () => editShot(),
  skins: () => skins(),
  cards: () => cards(),
  ...Object.fromEntries(CLIPS.map(c => [c.name, () => record(c)])),
};
const unknown = named.filter(n => !JOBS[n]);
if (unknown.length) { console.log(`Unknown: ${unknown.join(', ')}. Known: ${Object.keys(JOBS).join(', ')}`); process.exit(2); }
const todo = named.length ? named : Object.keys(JOBS);

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.csv': 'text/csv' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// --- static server ---------------------------------------------------------
const server = createServer(async (req, res) => {
  const path = join(REPO, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream', 'content-length': body.length });
    res.end(body);
  } catch { res.writeHead(404, { 'content-length': 0 }); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// --- browser ----------------------------------------------------------------
const exe = BROWSERS.find(p => existsSync(p));
if (!exe) { console.log('No Chrome/Edge found.'); process.exit(2); }
sweepProfiles();
const profile = profilePath('gif');
const port = 9300 + (process.pid % 500);
const browser = spawn(exe, [`--headless=new`, `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--window-size=1920,1080', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--mute-audio',
  // As in browser_check.mjs: a hovering fine pointer, so the overview looks as on a desktop.
  '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
  'about:blank'], { stdio: 'ignore' });
guardProfile(profile);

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
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map(a => a.value ?? a.description).join(' '));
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
async function waitFor(expr, what, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await js(`!!(${expr})`).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`timed out after ${ms / 1000} s waiting for ${what}`);
}
const awaitPage = (expr, ms = 30000) => js(`Promise.race([${expr}, new Promise((_, no) => setTimeout(() => no(new Error('${expr} not settled after ${ms / 1000} s')), ${ms}))])`);
async function settle() {
  for (let i = 0; i < 120; i++) { if (!(await js('window.alexplain.moving'))) return; await sleep(50); }
}
// The tour (or url) in riso dark, at slide id, settled; a blank page in
// between so the hash jump is a fresh load and not a travel.
async function open(id = '', { url = `${base}/examples/tour/index.html?${LOOK}`, edit = false } = {}) {
  await cdp('Page.navigate', { url: 'about:blank' });
  // ?still: a skin whose texture moves (motion) is shot as its still picture.
  await cdp('Page.navigate', { url: url + (url.includes('?') ? '&' : '?') + 'still' + (id ? '#' + id : '') });
  await waitFor(edit ? 'window.alexplain && window.alexplain.edit' : 'window.alexplain', 'the deck');
  await awaitPage(edit ? 'window.alexplain.edit.ready' : 'window.alexplain.ready');
  await js('document.fonts.ready.then(() => true)');
  await settle();
  await sleep(800);   // charts grow in, graded pictures appear
}
// The viewport, 1920 x 1080, scaled to width, as PNG buffer.
async function frame(width = 1920) {
  const { data } = await cdp('Page.captureScreenshot', { format: 'png',
    clip: { x: 0, y: 0, width: 1920, height: 1080, scale: width / 1920 } });
  return Buffer.from(data, 'base64');
}
async function savePng(name, png) {
  const dir = join(WORK, 'stills');
  await mkdir(dir, { recursive: true });
  const path = join(dir, name + '.png');
  await writeFile(path, png);
  return path;
}

// ffmpeg: inputs through a filter graph that ends in [v], then a palette of
// at most `colors` (the grain of riso makes true-colour PNGs large), no
// dithering (the grain is noise enough), one PNG.
function ffmpegPng(inputs, graph, out, colors = 256) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs.flatMap(i => ['-i', i]),
    '-filter_complex', `${graph};[v]split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=full[p];[b][p]paletteuse=dither=none[o]`,
    '-map', '[o]', '-frames:v', '1', out], { stdio: 'inherit' });
}
async function report(file) {
  const size = (await stat(file)).size;
  console.log(`  -> ${file}, ${(size / 1024).toFixed(0)} kB`);
}
const scaled = (i, w, h) => `[${i}:v]scale=${w}:${h}:flags=lanczos[s${i}]`;

// --- stills -------------------------------------------------------------------
async function single(id, name) {
  await open(id);
  const src = await savePng(name, await frame());
  const out = join(OUT, name + '.png');
  ffmpegPng([src], `${scaled(0, STILL_WIDTH, STILL_WIDTH * 9 / 16)};[s0]null[v]`, out);
  await report(out);
}

async function hero() {
  const ids = ['charts', 'color', 'stacked', 'formula'];
  const srcs = [];
  for (const id of ids) { await open(id); srcs.push(await savePng('hero-' + id, await frame())); }
  const w = 1920 / ids.length, h = w * 9 / 16;
  const out = join(OUT, 'hero.png');
  ffmpegPng(srcs, ids.map((_, i) => scaled(i, w, h)).join(';') + ';' + ids.map((_, i) => `[s${i}]`).join('') + `hstack=inputs=${ids.length}`
    // a thin dark line between the slides, which share one background colour
    + ids.slice(1).map((_, i) => `,drawbox=x=${(i + 1) * w - 1}:y=0:w=3:h=${h}:color=black@0.7:t=fill`).join('') + '[v]', out);
  await report(out);
}

async function skins() {
  const srcs = [];
  for (const skin of SKINS) {
    await open(SKIN_SLIDE, { url: `${base}/examples/tour/index.html?skin=${skin}` });
    // The name, small in the top right corner of the tile (the footer is at the bottom).
    await js(`(() => { const d = document.createElement('div'); d.textContent = ${JSON.stringify(skin)};
      Object.assign(d.style, { position: 'fixed', right: '0', top: '0', zIndex: 99999, padding: '10px 26px 12px',
        font: '500 40px/1 Inter, sans-serif', color: 'rgba(255,255,255,.92)', background: 'rgba(0,0,0,.55)',
        borderBottomLeftRadius: '14px', letterSpacing: '.02em' });
      document.body.appendChild(d); return true; })()`);
    await sleep(100);
    srcs.push(await savePng('skin-' + skin, await frame()));
  }
  const w = 1920 / COLS, h = w * 9 / 16, rows = Math.ceil(SKINS.length / COLS);
  const layout = SKINS.map((_, i) => `${(i % COLS) * w}_${Math.floor(i / COLS) * h}`).join('|');
  // xstack leaves the empty cells of a short last row black; fill them with
  // the background colour of slate dark instead (the first tile's corner).
  const out = join(OUT, 'skins.png');
  ffmpegPng(srcs, SKINS.map((_, i) => scaled(i, w, h)).join(';') + ';' + SKINS.map((_, i) => `[s${i}]`).join('')
    + `xstack=inputs=${SKINS.length}:layout=${layout}:fill=0x16181d[v]`, out);
  console.log(`skins: ${SKINS.length} tiles, ${COLS} columns, ${rows} rows`);
  await report(out);
}

// One picture per skin file for the README's fold-outs: title, chapter and
// a content slide in a row, a row per name (dark, light).
const CARD_SLIDES = ['title', 'colors', 'diagram'];
async function cards() {
  const dir = join(OUT, 'skins');
  await mkdir(dir, { recursive: true });
  for (const file of [...new Set(SKINS.map(skinFile))]) {
    const names = SKINS.filter(n => skinFile(n) === file);
    const srcs = [];
    for (const name of names) for (const id of CARD_SLIDES) {
      await open(id, { url: `${base}/examples/tour/index.html?skin=${name}` });
      srcs.push(await savePng(`card-${name}-${id}`, await frame()));
    }
    const cols = CARD_SLIDES.length, w = 1920 / cols, h = w * 9 / 16;
    const layout = srcs.map((_, i) => `${(i % cols) * w}_${Math.floor(i / cols) * h}`).join('|');
    const out = join(dir, file + '.png');
    ffmpegPng(srcs, srcs.map((_, i) => scaled(i, w, h)).join(';') + ';' + srcs.map((_, i) => `[s${i}]`).join('')
      + `xstack=inputs=${srcs.length}:layout=${layout}[v]`, out);
    await report(out);
  }
}

// The overview on a temp copy of the tour, served by template/serve.py's
// Handler: writable as in a talk (a read-only server would show a notice in
// the panel), and the repo's index.html is never touched.
async function editShot() {
  const tmp = join(WORK, 'edit');
  const deckDir = join(tmp, 'examples', 'tour');
  await mkdir(deckDir, { recursive: true });
  for (const name of ['index.html', 'assets', 'demos']) await cp(join(REPO, 'examples', 'tour', name), join(deckDir, name), { recursive: true });
  await cp(join(REPO, 'engine'), join(tmp, 'engine'), { recursive: true, filter: s => !s.includes('__pycache__') });
  const serverPy = [
    'import functools, importlib.util, pathlib, sys',
    'spec = importlib.util.spec_from_file_location("serve", sys.argv[1])',
    'mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)',
    'root = pathlib.Path(sys.argv[2]); mod.HERE = root; mod.ROOT = root',
    'srv = mod.Server(("127.0.0.1", 0), functools.partial(mod.Handler, directory=str(root)))',
    'print(srv.server_address[1], flush=True)',
    'srv.serve_forever()',
  ].join('\n');
  const py = spawn('python', ['-c', serverPy, join(REPO, 'template', 'serve.py'), tmp], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const pyPort = await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('serve.py did not start')), 10000);
      py.on('error', e => { clearTimeout(t); rej(e); });
      py.stdout.once('data', d => { clearTimeout(t); res(Number(String(d).trim())); });
    });
    await open('', { url: `http://127.0.0.1:${pyPort}/examples/tour/index.html?edit&${LOOK}`, edit: true });
    if (!(await js('window.alexplain.edit.ready'))) throw new Error('the overview is read-only');
    await sleep(700);
    const src = await savePng('edit', await frame());
    const out = join(OUT, 'edit.png');
    ffmpegPng([src], `${scaled(0, STILL_WIDTH, STILL_WIDTH * 9 / 16)};[s0]null[v]`, out);
    await report(out);
  } finally { py.kill(); }
}

// --- GIFs ---------------------------------------------------------------------
// Captures `steps` steps forward from slide `from`: per step frames with time
// stamps while the deck is moving (at SLOW times its speed), resampled to FPS
// so the GIF runs at the deck's own speed, and HOLD seconds on every slide.
// The loop jumps from the last slide back to the first without a morph.
async function record({ from, steps, name }) {
  const deck = (await readFile(join(REPO, 'examples', 'tour', 'index.html'), 'utf8')).match(/<deck\b[^>]*>/)[0];
  const speed = Number(deck.match(/\bspeed="(\d+)"/)?.[1] || 1200);
  await open(from, { url: `${base}/examples/tour/index.html?${LOOK}&speed=${speed * SLOW}` });
  const frames = [];
  const hold = png => { for (let i = 0; i < Math.round(HOLD * FPS); i++) frames.push(png); };
  hold(await frame(GIF_WIDTH));
  for (let step = 1; step <= steps; step++) {
    const t0 = performance.now();
    await js('window.alexplain.next()');
    const shots = [];
    let moving = true;
    while (moving || performance.now() - t0 < 600 * SLOW) {
      const t = (performance.now() - t0) / 1000 / SLOW;
      shots.push({ t, png: await frame(GIF_WIDTH) });
      moving = await js('window.alexplain.moving');
    }
    await sleep(150 * SLOW);
    const end = shots[shots.length - 1].t;
    console.log(`${name}, step ${step}: ${shots.length} frames in ${end.toFixed(2)} s (${(shots.length / end).toFixed(1)} fps captured at ${SLOW} x slower)`);
    // Resample: for every GIF frame the latest shot at or before its time.
    let k = 0;
    for (let t = 0; t < end; t += 1 / FPS) {
      while (k + 1 < shots.length && shots[k + 1].t <= t) k++;
      frames.push(shots[k].png);
    }
    hold(await frame(GIF_WIDTH));
  }

  const dir = join(WORK, name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await Promise.all(frames.map((png, i) => writeFile(join(dir, String(i).padStart(4, '0') + '.png'), png)));

  // ffmpeg, two passes in one filter graph: palette from the whole clip, then
  // ordered dithering (small files, no crawling noise on flat colours).
  const gif = join(OUT, name + '.gif');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.png'),
    '-vf', 'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop', '0', gif], { stdio: 'inherit' });
  console.log(`  ${frames.length} frames`);
  await report(gif);
}

let failed = false;
try {
  await mkdir(OUT, { recursive: true });
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Log.enable');
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  for (const name of todo) {
    errors.length = 0;
    await JOBS[name]();
    if (errors.length) { failed = true; console.log(`  console errors in ${name}:\n    ${errors.join('\n    ')}`); }
  }
} catch (e) {
  failed = true;
  console.log(e.stack || e.message);
} finally {
  ws.close();
  browser.kill();
  server.close();
  await rm(WORK, { recursive: true, force: true }).catch(() => {});
  await sleep(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
process.exit(failed ? 1 : 0);
