// Selftests for the DOM-free engine parts. Run: node tests/_selftest.mjs
import assert from 'node:assert/strict';
import { clamp, parseHash, formatHash, fillTemplate, parseAt, layoutSlides, widenRange,
         parseParallax, parseLayer, tileSpan } from '../engine/core/nav.js';
import { Camera, animate, easeInOutCubic, easeOutCubic } from '../engine/core/tween.js';
import { transitionKind, matchPairs, parseColor, mixColor, lerpRect, progressAlong } from '../engine/core/morph.js';
import { COLORMAPS, colormap, sampleColormap, colormapFromHex } from '../engine/core/colormaps.js';
import { parseCSV, readNumber, tableFromCSV, tableFromJSON } from '../engine/core/data.js';
import { parseAxis, parseRange, parseList, parseWhere, matchWhere, linearTicks, logTicks, scaleValue,
         formatNumber, beeswarm, layoutScatter, resolveFills, blendScatter, axisMode } from '../engine/core/scatter.js';

let failed = 0;
function test(name, fn) {
  try { fn(); console.log('ok  ', name); }
  catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}

test('clamp', () => {
  assert.equal(clamp(-3, 10), 0);
  assert.equal(clamp(12, 10), 9);
  assert.equal(clamp(4, 10), 4);
});

test('parseHash: numbers are 1-based, ids work, garbage is null', () => {
  const ids = ['', 'ziel', ''];
  assert.equal(parseHash('#1', ids), 0);
  assert.equal(parseHash('#3', ids), 2);
  assert.equal(parseHash('#99', ids), 2);
  assert.equal(parseHash('#ziel', ids), 1);
  assert.equal(parseHash('#nope', ids), null);
  assert.equal(parseHash('', ids), null);
});

test('formatHash prefers the id', () => {
  const ids = ['', 'ziel'];
  assert.equal(formatHash(0, ids), '#1');
  assert.equal(formatHash(1, ids), '#ziel');
  assert.equal(parseHash(formatHash(1, ids), ids), 1);
});

test('fillTemplate', () => {
  assert.equal(fillTemplate('{n} / {total}', 3, 40), '3 / 40');
});

test('parseAt', () => {
  assert.deepEqual(parseAt('10 20 300 400'), { x: 10, y: 20, w: 300, h: 400 });
  assert.deepEqual(parseAt('10,20'), { x: 10, y: 20 });
  assert.equal(parseAt('10 20 30'), null);
  assert.equal(parseAt('a b'), null);
  assert.equal(parseAt(''), null);
});

test('layoutSlides puts slides in a row', () => {
  const p = layoutSlides(3, 100);
  assert.deepEqual(p.map(q => q.x), [0, 2020, 4040]);
  assert.ok(p.every(q => q.y === 0 && q.s === 1));
});

test('parseParallax and parseLayer', () => {
  assert.deepEqual(parseParallax(null), { bg: 0.15, fg: 1.3 });
  assert.deepEqual(parseParallax('0.2 2'), { bg: 0.2, fg: 2 });
  assert.deepEqual(parseParallax('2 0.5'), { bg: 0.15, fg: 1.3 }, 'swapped values fall back');
  const f = { bg: 0.2, fg: 2 };
  assert.equal(parseLayer('bg', f), 0.2);
  assert.equal(parseLayer('fg', f), 2);
  assert.equal(parseLayer('0.8', f), 0.8);
  assert.equal(parseLayer('', f), null);
  assert.equal(parseLayer('-1', f), null);
  assert.equal(parseLayer('mitte', f), null);
});

test('tileSpan covers every camera pose, aligned to 0', () => {
  const poses = layoutSlides(5);                 // camera x from 0 to 7680
  const f = 0.3, w = 1000, visibleW = 1920 + 2 * 200;
  const { left, count } = tileSpan(poses, f, w, visibleW);
  assert.ok(left % w === 0);
  assert.ok(left <= -200, 'reaches into the left bleed strip');
  assert.ok(left + count * w >= 7680 * f + 1920 + 200, 'reaches the right edge on the last slide');
  assert.ok(left + (count - 1) * w < 7680 * f + 1920 + 200, 'not one tile more than needed');
  assert.equal(tileSpan(poses, 1.6, 1920, 1920).left, 0);
});

test('widenRange keeps the path visible, a jump resets it', () => {
  assert.deepEqual(widenRange(null, 0, 10, false), [0, 1]);
  assert.deepEqual(widenRange([0, 1], 1, 10, false), [0, 2]);
  assert.deepEqual(widenRange([0, 2], 2, 10, false), [0, 3]);
  assert.deepEqual(widenRange([0, 3], 7, 10, true), [6, 8]);
  assert.deepEqual(widenRange(null, 9, 10, false), [8, 9]);
});

test('easing endpoints', () => {
  for (const f of [easeInOutCubic, easeOutCubic]) {
    assert.equal(f(0), 0);
    assert.equal(f(1), 1);
  }
  assert.ok(Math.abs(easeInOutCubic(0.5) - 0.5) < 1e-12);
});

// Fake clock: raf queues callbacks, tick() advances time and runs them.
function fakeCamera() {
  let t = 0, queue = [];
  const frames = [], settles = [];
  const cam = new Camera({
    apply: (pose, p) => frames.push({ ...pose, p }),
    onSettle: pose => settles.push({ ...pose }),
    now: () => t,
    raf: cb => queue.push(cb),
  });
  const tick = dt => { t += dt; const q = queue; queue = []; q.forEach(cb => cb()); };
  return { cam, tick, frames, settles };
}

test('camera: instant move applies once and settles', () => {
  const { cam, frames, settles } = fakeCamera();
  cam.moveTo({ x: 1920, y: 0, s: 1 }, { instant: true });
  assert.equal(frames.length, 1);
  assert.equal(settles.length, 1);
  assert.equal(cam.pose.x, 1920);
  assert.equal(cam.moving, false);
});

test('camera: animated move reaches target and settles once', () => {
  const { cam, tick, settles } = fakeCamera();
  cam.moveTo({ x: 1000, y: 0, s: 1 }, { duration: 100 });
  assert.equal(cam.moving, true);
  tick(50);
  assert.ok(cam.pose.x > 0 && cam.pose.x < 1000);
  tick(60);
  assert.equal(cam.pose.x, 1000);
  assert.equal(cam.moving, false);
  assert.equal(settles.length, 1);
});

test('camera: retarget mid-flight continues from the current pose', () => {
  const { cam, tick, settles } = fakeCamera();
  cam.moveTo({ x: 1000, y: 0, s: 1 }, { duration: 100 });
  tick(50);
  const mid = cam.pose.x;
  cam.moveTo({ x: 2000, y: 0, s: 1 }, { duration: 100 });
  tick(10);
  assert.ok(cam.pose.x >= mid, 'must not jump back');
  tick(200);
  assert.equal(cam.pose.x, 2000);
  assert.equal(settles.length, 1, 'the abandoned move must not settle');
});

test('transitionKind: attribute wins, morph pairs default to stay', () => {
  assert.equal(transitionKind(null, false), 'travel');
  assert.equal(transitionKind(null, true), 'stay');
  assert.equal(transitionKind('travel', true), 'travel');
  assert.equal(transitionKind('stay', false), 'stay');
  assert.equal(transitionKind('cut', true), 'cut');
  assert.equal(transitionKind('quatsch', true), 'stay');
});

test('matchPairs: by name, first wins, unmatched ignored', () => {
  const pairs = matchPairs(
    [{ name: 'a', item: 1 }, { name: 'b', item: 2 }, { name: 'a', item: 3 }, { name: '', item: 4 }],
    [{ name: 'a', item: 10 }, { name: 'c', item: 11 }, { name: 'a', item: 12 }]);
  assert.deepEqual(pairs, [[1, 10]]);
});

test('parseColor / mixColor', () => {
  assert.deepEqual(parseColor('rgb(1, 2, 3)'), [1, 2, 3, 1]);
  assert.deepEqual(parseColor('rgba(1, 2, 3, 0.5)'), [1, 2, 3, 0.5]);
  assert.deepEqual(parseColor('rgb(1 2 3 / 0.25)'), [1, 2, 3, 0.25]);
  assert.equal(parseColor('none'), null);
  assert.equal(mixColor('rgb(0, 0, 0)', 'rgb(200, 100, 50)', 0.5), 'rgba(100, 50, 25, 1)');
  // From transparent: the colour is the target colour right away, only alpha grows.
  assert.equal(mixColor('rgba(0, 0, 0, 0)', 'rgb(200, 100, 50)', 0.5), 'rgba(200, 100, 50, 0.5)');
  assert.equal(mixColor('none', 'rgb(1, 2, 3)', 0.4), 'none');
  assert.equal(mixColor('none', 'rgb(1, 2, 3)', 0.6), 'rgb(1, 2, 3)');
});

test('lerpRect and progressAlong', () => {
  assert.deepEqual(lerpRect({ x: 0, y: 0, w: 10, h: 10 }, { x: 100, y: 50, w: 30, h: 10 }, 0.5), { x: 50, y: 25, w: 20, h: 10 });
  const a = { x: 0, y: 0 }, b = { x: 1920, y: 0 };
  assert.equal(progressAlong({ x: 960, y: 0 }, a, b), 0.5);
  assert.equal(progressAlong({ x: -50, y: 0 }, a, b), 0);
  assert.equal(progressAlong({ x: 5000, y: 0 }, a, b), 1);
  assert.ok(Math.abs(progressAlong({ x: 1000, y: 0 }, b, a) - 920 / 1920) < 1e-12, 'backwards works too');
  assert.equal(progressAlong(a, a, a), 1);
});

test('animate: eased frames, onDone once, cancel stops', () => {
  let t = 0, queue = [];
  const raf = cb => queue.push(cb), now = () => t;
  const tick = dt => { t += dt; const q = queue; queue = []; q.forEach(cb => cb()); };
  const frames = []; let done = 0;
  const a = animate({ duration: 100, onFrame: e => frames.push(e), onDone: () => done++, now, raf });
  tick(0); tick(50); tick(60); tick(10);
  assert.equal(frames[0], 0);
  assert.equal(frames.at(-1), 1);
  assert.equal(done, 1);
  assert.equal(a.running, false);
  const b = animate({ duration: 100, onFrame: () => {}, onDone: () => done++, now, raf });
  b.cancel(); tick(200);
  assert.equal(done, 1);
});

test('colormaps: 14 maps, 256 entries each, _r reverses', () => {
  assert.equal(Object.keys(COLORMAPS).length, 14);
  for (const [name, hex] of Object.entries(COLORMAPS)) {
    assert.match(hex, /^[0-9a-f]{1536}$/, name);
  }
  const v = colormap('viridis');
  assert.deepEqual(v[0], [68, 1, 84]);
  assert.deepEqual(v[255], [253, 231, 37]);
  assert.deepEqual(colormap('viridis_r')[0], [253, 231, 37]);
  assert.equal(colormap('jet'), null);
});

test('sampleColormap clamps and interpolates', () => {
  const s = [[0, 0, 0], [100, 200, 50]];
  assert.deepEqual(sampleColormap(s, -1), [0, 0, 0]);
  assert.deepEqual(sampleColormap(s, 2), [100, 200, 50]);
  assert.deepEqual(sampleColormap(s, 0.5), [50, 100, 25]);
  assert.deepEqual(sampleColormap([[1, 2, 3]], 0.7), [1, 2, 3]);
});

test('colormapFromHex reads the designer export', () => {
  assert.deepEqual(colormapFromHex(['#000000', '#ff8001']), [[0, 0, 0], [255, 128, 1]]);
  assert.equal(colormapFromHex(['#12']), null);
  assert.equal(colormapFromHex('x'), null);
});

test('parseCSV: delimiter, quotes, CRLF, blank lines', () => {
  const { records, delim } = parseCSV('﻿a;b\r\n"x;1";"he said ""hi"""\r\n\r\n2;3\r\n');
  assert.equal(delim, ';');
  assert.deepEqual(records, [['a', 'b'], ['x;1', 'he said "hi"'], ['2', '3']]);
  assert.deepEqual(parseCSV('a,b\n1,2').records, [['a', 'b'], ['1', '2']]);
  assert.equal(parseCSV('a\tb\n1\t2').delim, '\t');
});

test('readNumber: dot always, decimal comma only with ; files', () => {
  assert.equal(readNumber('1.5'), 1.5);
  assert.equal(readNumber('-3e2'), -300);
  assert.ok(Number.isNaN(readNumber('1,5')));
  assert.equal(readNumber('1,5', true), 1.5);
  assert.ok(Number.isNaN(readNumber('T4')));
});

test('tableFromCSV / tableFromJSON: types and nulls', () => {
  const t = tableFromCSV('name,kw,typ\nA,1.5,x\nB,,y\nC,3,');
  assert.deepEqual(t.columns, ['name', 'kw', 'typ']);
  assert.deepEqual(t.types, { name: 'text', kw: 'number', typ: 'text' });
  assert.equal(t.rows[1].kw, null);
  assert.equal(t.rows[2].typ, null);
  const j = tableFromJSON([{ a: 1, b: 'x' }, { a: '2', c: true }]);
  assert.deepEqual(j.columns, ['a', 'b', 'c']);
  assert.equal(j.types.a, 'number');
  assert.equal(j.rows[1].a, 2);
});

test('scatter attributes', () => {
  assert.deepEqual(parseAxis('hoehe log'), { col: 'hoehe', log: true });
  assert.deepEqual(parseAxis(' jahr '), { col: 'jahr', log: false });
  assert.equal(parseAxis(''), null);
  assert.deepEqual(parseRange('0 100'), [0, 100]);
  assert.equal(parseRange('5'), null);
  assert.deepEqual(parseList(' T4, T7 ,'), ['T4', 'T7']);
  const w = parseWhere('kw > 2; typ = x; name != "A"');
  assert.deepEqual(w.map(c => c.op), ['>', '=', '!=']);
  assert.ok(matchWhere({ kw: 3, typ: 'x', name: 'B' }, w));
  assert.ok(!matchWhere({ kw: 1, typ: 'x', name: 'B' }, w));
  assert.ok(!matchWhere({ kw: null, typ: 'x', name: 'B' }, w));
});

test('ticks: linear widened to nice steps, log decades', () => {
  const l = linearTicks(3, 97);
  assert.deepEqual(l.domain, [0, 100]);
  assert.deepEqual(l.ticks, [0, 20, 40, 60, 80, 100]);
  const y = linearTicks(1962, 2022);
  assert.equal(y.domain[0], 1960);
  assert.ok(y.domain[1] > 2022 && y.domain[1] < 2025, String(y.domain));
  assert.equal(y.ticks.at(-1), 2020);
  assert.deepEqual(linearTicks(0.13, 0.52, { fixed: true }).ticks, [0.2, 0.3, 0.4, 0.5]);
  const g = logTicks(2, 3000);
  assert.deepEqual(g.ticks, [10, 100, 1000]);
  assert.ok(g.domain[0] < 2 && g.domain[1] > 3000);
  assert.deepEqual(logTicks(2, 30, { fixed: true }).ticks, [2, 5, 10, 20]);
  assert.ok(linearTicks(5, 5).ticks.length > 1);
});

test('scaleValue and formatNumber', () => {
  const lin = { kind: 'linear', domain: [0, 10], range: [100, 200] };
  assert.equal(scaleValue(lin, 5), 150);
  assert.equal(scaleValue(lin, null), null);
  const log = { kind: 'log', domain: [1, 100], range: [0, 200] };
  assert.equal(scaleValue(log, 10), 100);
  assert.equal(scaleValue(log, 0), null);
  assert.equal(formatNumber(0.5, { step: 0.1 }), '0,5');
  assert.equal(formatNumber(1998, { step: 1 }), '1998');
  assert.equal(formatNumber(1996), '1996');
  assert.equal(formatNumber(64.8), '64,8');
  assert.equal(formatNumber(20000, { step: 5000, grouping: true }), '20.000');
});

test('beeswarm: no overlaps, deterministic, centred', () => {
  const vals = [5, 5, 5, 5, 6, 30, 5.5, 4.9];
  const d = 10, off = beeswarm(vals, d);
  for (let i = 0; i < vals.length; i++) for (let j = i + 1; j < vals.length; j++) {
    const dx = off[i] - off[j], dy = vals[i] - vals[j];
    assert.ok(dx * dx + dy * dy >= d * d - 1e-3, `${i} ${j}`);
  }
  assert.deepEqual(beeswarm(vals, d), off);
  assert.equal(off[5], 0);
});

const T = tableFromCSV(['name,jahr,hoehe,typ', 'A,1990,10,x', 'B,2000,100,y', 'C,2010,1000,x', 'D,2020,,y'].join('\n'));
const box = { w: 1600, h: 800 };
const spec = (o = {}) => ({ x: parseAxis('jahr'), y: parseAxis('hoehe log'), color: null, size: null, key: 'name', r: 8, where: [], ...o });

test('layoutScatter: axes, points inside the plot, nulls dropped', () => {
  const L = layoutScatter(T, spec(), box);
  assert.equal(L.axes.x.kind, 'linear');
  assert.equal(L.axes.y.kind, 'log');
  assert.deepEqual(L.points.map(p => p.key), ['A', 'B', 'C']);
  for (const p of L.points) {
    assert.ok(p.x > L.plot.x && p.x < L.plot.x + L.plot.w && p.y > L.plot.y && p.y < L.plot.y + L.plot.h);
  }
  assert.ok(L.points[0].y > L.points[2].y, 'y grows upwards');
  assert.throws(() => layoutScatter(T, spec({ x: parseAxis('nope') }), box), /nope/);
});

test('layoutScatter: categorical axis, colour, highlight, where', () => {
  const L = layoutScatter(T, spec({ x: parseAxis('typ'), y: parseAxis('jahr'), color: parseAxis('hoehe'), stops: colormap('viridis'),
    highlight: ['B'], where: parseWhere('jahr < 2015') }), box);
  assert.equal(L.axes.x.kind, 'band');
  assert.deepEqual(L.axes.x.ticks.map(t => t.label), ['x', 'y']);
  assert.equal(L.points.length, 3);
  assert.equal(L.points.at(-1).key, 'B', 'highlight on top');
  assert.ok(L.points.at(-1).accent);
  assert.equal(L.legend.kind, 'bar');
  const a = L.points.find(p => p.key === 'A'), c = L.points.find(p => p.key === 'C');
  assert.deepEqual(a.rgb, [68, 1, 84]);
  assert.deepEqual(c.rgb, [253, 231, 37]);
  const S = layoutScatter(T, spec({ color: parseAxis('typ'), stops: colormap('viridis') }), box);
  assert.equal(S.legend.kind, 'swatch');
  assert.deepEqual(S.legend.items.map(i => i.label), ['x', 'y']);
});

test('blendScatter: ends match the layouts, shared scale slides ticks', () => {
  const cols = { fg: [255, 255, 255], accent: [0, 200, 180] };
  const A = resolveFills(layoutScatter(T, spec(), box), cols);
  const B = resolveFills(layoutScatter(T, spec({ where: parseWhere('jahr > 1995') }), box), cols);
  const o = { x: 0, y: 0 };
  assert.equal(axisMode(A.axes.x, B.axes.x), 'scale');
  const f0 = blendScatter(A, B, o, o, 0), f1 = blendScatter(A, B, o, o, 1);
  const at = (f, k) => f.points.find(p => p.key === k);
  assert.ok(Math.abs(at(f0, 'B').x - A.points[1].x) < 1e-6);
  assert.ok(Math.abs(at(f1, 'B').x - B.points[0].x) < 1e-6);
  assert.equal(at(f0, 'A').alpha, 1);
  assert.equal(at(f1, 'A').alpha, 0);
  const S = blendScatter(A, A, o, o, 1);
  assert.equal(S.points.length, 3);
  assert.ok(S.ticks.every(t => t.alpha === 1));
  const C = resolveFills(layoutScatter(T, spec({ x: parseAxis('typ') }), box), cols);
  assert.equal(axisMode(A.axes.x, C.axes.x), 'lerp');
  const m = blendScatter(A, C, o, { x: 100, y: 0 }, 1);
  assert.ok(Math.abs(at(m, 'C').x - (C.points.find(p => p.key === 'C').x + 100)) < 1e-6);
});

if (failed) { console.log(`\n${failed} Test(s) fehlgeschlagen`); process.exit(1); }
console.log('\nalle Tests ok');
