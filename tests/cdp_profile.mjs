// Chrome profiles of the test scripts (browser_check.mjs, readme_gifs.mjs):
// folders alexplain-cdp-* in the temp folder, one per run. The Python side
// (engine/export.py: new_profile, guard_profile, sweep_profiles) follows the
// same rules.
//
// guardProfile(profile): a watchdog, a small detached Node process connected
// to a pipe this one listens on. When this process ends in any way (a normal
// end, an exception, Ctrl+C, or a hard kill, in which no handler runs), the
// connection closes; the watchdog then ends every Chrome/Edge process started
// with this profile and deletes the folder. After a normal end the folder is
// already gone and it just exits. It is started through a go-between that exits at
// once, so it is no descendant of this process: `timeout` from Git Bash kills
// the whole tree of the process it ends (the browser too), and would take a
// direct child along before it could delete the folder.
//
// sweepProfiles(): at the start, removes leftovers of earlier runs: folders
// with exactly this prefix, untouched for more than a day, that no running
// browser process names on its command line. Returns their names ({ dry:
// true }: only lists them).
import { spawn, execFileSync } from 'node:child_process';
import { readdirSync, statSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import net from 'node:net';

export const PREFIX = 'alexplain-cdp-';
const DAY = 24 * 3600 * 1000;

// A fresh profile path: alexplain-cdp-<tag>-<pid> (tag may be empty).
export const profilePath = (tag = '') => join(tmpdir(), PREFIX + (tag ? tag + '-' : '') + process.pid);

// Command lines of the running browser processes (Chrome, Edge, Chromium).
function browserCommandLines() {
  try {
    if (process.platform === 'win32') {
      return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
        "Get-CimInstance Win32_Process -Filter \"name='chrome.exe' or name='msedge.exe'\" | ForEach-Object { $_.CommandLine }"],
      { encoding: 'utf8', windowsHide: true, timeout: 30000 }).split(/\r?\n/);
    }
    return execFileSync('ps', ['-eo', 'args'], { encoding: 'utf8', timeout: 30000 }).split('\n');
  } catch { return null; }   // unknown: treat every folder as in use
}

export function sweepProfiles({ dry = false } = {}) {
  const dir = tmpdir(), now = Date.now();
  let old;
  try {
    old = readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isDirectory() && e.name.startsWith(PREFIX))
      .filter(e => { try { return now - statSync(join(dir, e.name)).mtimeMs > DAY; } catch { return false; } });
  } catch { return []; }
  if (!old.length) return [];
  const lines = browserCommandLines();
  if (!lines) return [];
  const used = lines.join('\n').toLowerCase();
  const gone = [];
  for (const e of old) {
    // The whole name (alexplain-cdp-21 is not alexplain-cdp-2180); our names are letters, digits and dashes.
    if (!/^[\w-]+$/.test(e.name) || new RegExp(e.name.toLowerCase() + '(?![\\w-])').test(used)) continue;
    if (dry) { gone.push(e.name); continue; }
    try { rmSync(join(dir, e.name), { recursive: true, force: true }); gone.push(e.name); } catch {}
  }
  return gone;
}

// The watchdog, run as `node -e WATCHDOG <profile> <pipe>`: connects to the
// pipe this process listens on; when that connection closes (or cannot be
// made), this process is gone.
const WATCHDOG = String.raw`
const { existsSync, rmSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const net = require('node:net');
const [profile, pipe] = process.argv.slice(1);
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function cleanup() {
  if (!existsSync(profile)) process.exit(0);
  sleep(500);   // a normal end may still be deleting it
  if (!existsSync(profile)) process.exit(0);
  const name = profile.split(/[\\/]/).pop();
  try {
    if (process.platform === 'win32') {
      execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
        "Get-CimInstance Win32_Process -Filter \"name='chrome.exe' or name='msedge.exe'\" | Where-Object { $_.CommandLine -match '" + name + "(?![\\w-])' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"],
      { windowsHide: true, timeout: 30000, stdio: 'ignore' });
    } else {
      execFileSync('pkill', ['-KILL', '-f', 'user-data-dir=' + profile], { stdio: 'ignore' });
    }
  } catch {}
  for (let i = 0; i < 20 && existsSync(profile); i++) {
    try { rmSync(profile, { recursive: true, force: true }); } catch { sleep(500); }
  }
  process.exit(0);
}
let tries = 0;
(function connect() {
  let up = false;
  const s = net.connect(pipe, () => { up = true; });
  s.on('data', () => {});
  s.on('error', () => {});
  s.on('close', () => { if (!up && ++tries < 10) setTimeout(connect, 200); else cleanup(); });
})();
`;

// The go-between: starts the watchdog and exits at once.
const BETWEEN = `require('node:child_process').spawn(process.execPath, ['-e', ...process.argv.slice(1)],
  { detached: true, stdio: 'ignore', windowsHide: true }).unref();`;

export function guardProfile(profile) {
  const pipe = process.platform === 'win32' ? '\\\\.\\pipe\\alexplain-guard-' + process.pid + '-' + Date.now()
    : join(tmpdir(), `alexplain-guard-${process.pid}-${Date.now()}.sock`);
  // Neither the pipe nor its connection keeps this process alive.
  const server = net.createServer(sock => { sock.on('error', () => {}); sock.unref(); });
  server.on('error', () => {});
  server.listen(pipe, () => {
    spawn(process.execPath, ['-e', BETWEEN, WATCHDOG, profile, pipe], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  });
  server.unref();
  return server;
}
