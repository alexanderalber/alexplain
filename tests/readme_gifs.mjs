// Records the morphs shown in README.md as animated GIFs: headless Chrome/Edge
// over the DevTools protocol (server and browser as in browser_check.mjs),
// one screenshot per frame while the deck steps forward, ffmpeg with a
// two-pass palette. Output: docs/readme/*.gif, 960 px wide.
//
// Run: node tests/readme_gifs.mjs          (no npm packages; ffmpeg in PATH)
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(REPO, 'docs', 'readme');
const WORK = join(tmpdir(), 'alexplain-gifs-' + process.pid);
const FPS = 12;            // frames per second in the GIF
const HOLD_START = 0.5;    // seconds on the first picture
const HOLD_END = 1.0;      // seconds on the last picture
const WIDTH = 960;         // 1920 x 1080 scaled by 0.5

// deck, slide before the morph, file name. Theme: the example's own.
const CLIPS = [
  { deck: 'halloween', from: 'kuerbis-balken', name: 'bars-to-graveyard' },
  { deck: 'halloween', from: 'monster-baum', name: 'dendrogram-to-deadtree' },
  { deck: 'grafiken', from: 'abwickeln-ring', name: 'pie-to-bars' },
];

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.csv': 'text/csv' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// --- static server ---------------------------------------------------------
const server = createServer(async (req, res) => {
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
const profile = join(tmpdir(), 'alexplain-cdp-gif-' + process.pid);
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
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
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
async function settle() {
  for (let i = 0; i < 120; i++) { if (!(await js('window.alexplain.moving'))) return; await sleep(50); }
}
async function open(deck, hash = '') {
  await cdp('Page.navigate', { url: `${base}/examples/${deck}/index.html${hash}` });
  for (let i = 0; i < 50; i++) { if (await js('document.readyState === "complete" && !!window.alexplain').catch(() => false)) break; await sleep(100); }
  await js('window.alexplain.ready');
  await js('document.fonts.ready.then(() => true)');
}
// One frame, 1920 x 1080 scaled to WIDTH, as PNG buffer.
async function frame() {
  const { data } = await cdp('Page.captureScreenshot', { format: 'png',
    clip: { x: 0, y: 0, width: 1920, height: 1080, scale: WIDTH / 1920 } });
  return Buffer.from(data, 'base64');
}

// Captures the step forward from slide `from`: frames with time stamps while
// the deck is moving, then resampled to FPS so the GIF runs in real time.
async function record({ deck, from, name }) {
  await open(deck);
  await js(`window.alexplain.go([...document.querySelectorAll('slide')].findIndex(s => s.id === '${from}'))`);
  await settle(); await sleep(400);
  const first = await frame();
  const t0 = performance.now();
  await js('window.alexplain.next()');
  const shots = [];
  let moving = true;
  while (moving || performance.now() - t0 < 600) {
    const t = (performance.now() - t0) / 1000;
    shots.push({ t, png: await frame() });
    moving = await js('window.alexplain.moving');
  }
  await sleep(150);
  const last = await frame();
  const end = shots[shots.length - 1].t;
  console.log(`${name}: ${shots.length} Bilder in ${end.toFixed(2)} s (${(shots.length / end).toFixed(1)} fps aufgenommen)`);

  // Resample: for every GIF frame the latest shot at or before its time.
  const dir = join(WORK, name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const frames = [];
  for (let i = 0; i < Math.round(HOLD_START * FPS); i++) frames.push(first);
  let k = 0;
  for (let t = 0; t < end; t += 1 / FPS) {
    while (k + 1 < shots.length && shots[k + 1].t <= t) k++;
    frames.push(shots[k].png);
  }
  for (let i = 0; i < Math.round(HOLD_END * FPS); i++) frames.push(last);
  await Promise.all(frames.map((png, i) => writeFile(join(dir, String(i).padStart(4, '0') + '.png'), png)));

  // ffmpeg, two passes in one filter graph: palette from the whole clip, then
  // ordered dithering (small files, no crawling noise on flat colours).
  const gif = join(OUT, name + '.gif');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, '%04d.png'),
    '-vf', 'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop', '0', gif], { stdio: 'inherit' });
  const size = (await stat(gif)).size;
  console.log(`  -> docs/readme/${name}.gif, ${frames.length} Bilder, ${(size / 1024).toFixed(0)} kB`);
  return size;
}

try {
  await mkdir(OUT, { recursive: true });
  await cdp('Runtime.enable'); await cdp('Page.enable');
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  for (const clip of CLIPS) await record(clip);
} finally {
  ws.close();
  browser.kill();
  server.close();
  await rm(WORK, { recursive: true, force: true });
  await sleep(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
