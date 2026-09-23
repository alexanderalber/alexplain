// Selftests for the DOM-free engine parts. Run: node tests/_selftest.mjs
import assert from 'node:assert/strict';
import { clamp, parseHash, formatHash, fillTemplate, parseAt, layoutSlides, widenRange,
         parseParallax, parseLayer, tileSpan } from '../engine/core/nav.js';
import { Camera, animate, easeInOutCubic, easeOutCubic } from '../engine/core/tween.js';
import { transitionKind, matchPairs, parseColor, mixColor, mixPaint, lerpRect, progressAlong } from '../engine/core/morph.js';
import { parsePath, arcCurves, ellipseShape, rectShape, polyShape, transformShape, pathData, refine, alignShapes,
         makeShapeBlend, curveCount, curvesFor } from '../engine/core/path.js';
import { COLORMAPS, colormap, sampleColormap, colormapFromHex } from '../engine/core/colormaps.js';
import { parseCSV, readNumber, tableFromCSV, tableFromJSON } from '../engine/core/data.js';
import { parseAxis, parseRange, parseList, parseWhere, matchWhere, linearTicks, logTicks, scaleValue,
         formatNumber, beeswarm, layoutScatter, resolveFills, blendScatter, axisMode } from '../engine/core/scatter.js';
import { parseGrid, parseCells, parseEnd, parseVia, extent, layoutDiagram, route, exitDistance, arrowPaths, labelAt,
         makeDiagramBlend, boxKeys } from '../engine/core/diagram.js';
import { parseColumns, parseSort, decimals, formatCell, makeFilter, sortRows, buildTable } from '../engine/core/table.js';
import { rgbToLab, labToRgb, hexToRgb, parsePalette, parseGrade, sampleLab, makeGrade, buildLattice, applyLattice } from '../engine/core/grade.js';
import { checkAttrs, closest } from '../engine/core/check.js';
import { parseFontSources } from '../engine/core/font.js';
import { spread, bandwidth, boxesForGauss, densityGrid, densityLine, contourSegments } from '../engine/core/density.js';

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

test('custom colormaps: stops, _r, sampling between stops', () => {
  const r = colormap('ax-red');
  assert.equal(r.length, 6);
  assert.deepEqual(r[0], [255, 203, 206]);
  assert.deepEqual(colormap('ax-red_r')[0], [125, 0, 8]);
  assert.deepEqual(sampleColormap(r, 0.6), [250, 0, 15]);
  assert.ok(colormap('ax-teal'));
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

test('density: spread, bandwidth, box widths', () => {
  assert.equal(spread([1]), 0);
  assert.ok(Math.abs(spread([1, 2, 3, 4, 5]) - 2 / 1.34) < 1e-9, 'IQR wins when smaller');
  const h = bandwidth([{ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 200, y: 20 }], { bandY: 50 });
  assert.equal(h.y, 6, 'across a band: 12 % of it');
  assert.ok(h.x > h.y);
  for (const sigma of [1, 3, 10]) {
    const b = boxesForGauss(sigma);
    assert.ok(b.every(w => w % 2 === 1));
    const variance = b.reduce((s, w) => s + (w * w - 1) / 12, 0);
    assert.ok(Math.abs(Math.sqrt(variance) - sigma) < 0.6, `sigma ${sigma}: ${Math.sqrt(variance)}`);
  }
});

test('densityGrid: mass kept, peak at the points, weight counts', () => {
  const rect = { x: 0, y: 0, w: 400, h: 400 };
  const g = densityGrid([{ x: 200, y: 200 }], rect, 4, { x: 20, y: 20 });
  const sum = g.data.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-3, `mass ${sum}`);
  const peak = g.data.indexOf(g.max);
  assert.ok(Math.abs((peak % g.cols + 0.5) * 4 - 200) <= 4 && Math.abs((Math.floor(peak / g.cols) + 0.5) * 4 - 200) <= 4);
  const half = densityGrid([{ x: 200, y: 200, alpha: 0.5 }], rect, 4, { x: 20, y: 20 });
  assert.ok(Math.abs(half.max - g.max / 2) < 1e-6);
  const two = densityGrid([{ x: 100, y: 200 }, { x: 300, y: 200 }], rect, 4, { x: 10, y: 10 });
  const mid = two.data[Math.floor(200 / 4) * two.cols + Math.floor(200 / 4)];
  assert.ok(mid < two.max * 0.01, 'two bumps, empty between');
});

test('contourSegments: a ring around a single bump', () => {
  const g = densityGrid([{ x: 200, y: 200 }], { x: 0, y: 0, w: 400, h: 400 }, 4, { x: 30, y: 30 });
  const segs = contourSegments(g, g.max / 2);
  assert.ok(segs.length > 20);
  // Gaussian: half height at sigma * sqrt(2 ln 2) from the centre.
  const r = 30 * Math.sqrt(2 * Math.log(2));
  for (const [x0, y0] of segs) assert.ok(Math.abs(Math.hypot(x0 - 200, y0 - 200) - r) < 6, `${x0} ${y0}`);
  assert.deepEqual(contourSegments(g, g.max * 2), []);
});

test('densityLine: mass and peak', () => {
  const d = densityLine([30, 30, 90], [1, 1, 0], 0, 40, 3, 6);
  assert.ok(Math.abs(d.reduce((a, b) => a + b, 0) - 2) < 1e-3, 'zero weight counts nothing');
  assert.equal(d.indexOf(Math.max(...d)), 10);
});

test('layoutScatter mark=density: cloud, violins, dots only for highlights', () => {
  const cols = { fg: [255, 255, 255], accent: [0, 200, 180] };
  const P = resolveFills(layoutScatter(T, spec({ x: parseAxis('typ'), y: parseAxis('jahr') }), box), cols);
  const V = resolveFills(layoutScatter(T, spec({ x: parseAxis('typ'), y: parseAxis('jahr'), mark: 'density', highlight: ['B'],
    color: parseAxis('hoehe'), stops: colormap('viridis') }), box), cols);
  assert.equal(V.violin.axis, 'x');
  assert.equal(V.legend, null, 'no legend for a density');
  const band = V.axes.x.ticks.find(t => t.label === 'x').pos;
  assert.ok(V.points.filter(p => p.row.typ === 'x').every(p => p.x === band), 'no swarm under violins');
  const o = { x: 0, y: 0 };
  const f = blendScatter(V, V, o, o, 1);
  assert.equal(f.cloud.alpha, 0);
  assert.equal(f.violins.length, 1);
  assert.deepEqual(f.violins[0].shapes.map(s => Math.round(s.centre)), V.axes.x.ticks.map(t => Math.round(t.pos)));
  const widest = Math.max(...f.violins[0].shapes.flatMap(s => [...s.half]));
  assert.ok(Math.abs(widest - V.axes.x.band * 0.45) < 1e-3);
  assert.deepEqual(f.points.map(p => [p.key, p.dot]), [['A', 0], ['C', 0], ['D', 0], ['B', 1]]);
  // Beeswarm to violins: the violins fade in, the dots fade out.
  const m = blendScatter(P, V, o, o, 0.5);
  assert.equal(m.violins[0].alpha, 0.5);
  assert.equal(m.points.find(p => p.key === 'A').dot, 0.5);
  // Two numeric axes: a cloud.
  const C = resolveFills(layoutScatter(T, spec({ mark: 'density' }), box), cols);
  assert.equal(C.violin, null);
  assert.equal(blendScatter(C, C, o, o, 1).cloud.alpha, 1);
  assert.equal(blendScatter(P, C, o, o, 0.25).cloud.alpha, 0.25);
});

test('shadow: theme default, attribute wins, fades in the morph', () => {
  const cols = { fg: [255, 255, 255], accent: [0, 200, 180], shadow: [0, 0, 0, 0.3] };
  const plain = { fg: [255, 255, 255], accent: [0, 200, 180], shadow: null };
  assert.equal(resolveFills(layoutScatter(T, spec(), box), cols).shadowOn, 1, 'theme with a shadow');
  assert.equal(resolveFills(layoutScatter(T, spec(), box), plain).shadowOn, 0, 'theme without');
  assert.equal(resolveFills(layoutScatter(T, spec({ shadow: false }), box), cols).shadowOn, 0);
  const forced = resolveFills(layoutScatter(T, spec({ shadow: true }), box), plain);
  assert.equal(forced.shadowOn, 1);
  assert.deepEqual(forced.shade, [0, 0, 0, 0.45], 'default colour when the theme has none');
  const A = resolveFills(layoutScatter(T, spec({ shadow: false }), box), cols);
  const B = resolveFills(layoutScatter(T, spec(), box), cols);
  const o = { x: 0, y: 0 };
  assert.equal(blendScatter(A, A, o, o, 1).shadow.alpha, 0);
  const m = blendScatter(A, B, o, o, 0.5).shadow;
  assert.equal(m.alpha, 0.5);
  assert.deepEqual(m.rgba, [0, 0, 0, 0.3]);
  assert.ok(m.dy > 0 && m.blur > 0);
});

// --- Diagrams ---------------------------------------------------------------

test('diagram attributes', () => {
  assert.deepEqual(parseGrid('8 4'), { cols: 8, rows: 4 });
  assert.equal(parseGrid('8'), null);
  assert.equal(parseGrid('0 4'), null);
  assert.deepEqual(parseCells('1 2 3 1'), { x: 1, y: 2, w: 3, h: 1 });
  assert.deepEqual(parseCells('1.5 2'), { x: 1.5, y: 2, w: 1, h: 1 });
  assert.equal(parseCells('1 2 3'), null);
  assert.equal(parseCells('1 2 0 1'), null);
  assert.deepEqual(parseEnd('teig'), { name: 'teig' });
  assert.deepEqual(parseEnd('3 4.5'), { point: { x: 3, y: 4.5 } });
  assert.equal(parseEnd(''), null);
  assert.deepEqual(parseVia('3.5 4.5; 3.5 0.5'), [{ x: 3.5, y: 4.5 }, { x: 3.5, y: 0.5 }]);
  assert.deepEqual(parseVia('1 2, x'), [{ x: 1, y: 2 }]);
  assert.deepEqual(boxKeys([{ name: 'a' }, { text: 'Brot' }, { text: 'Brot' }]), ['n:a', 't:Brot', 't:Brot#1']);
});

const dspec = (arrows = [], boxes = null) => ({
  grid: null,
  boxes: boxes || [{ name: 'a', cells: { x: 0, y: 0, w: 2, h: 1 } }, { name: 'b', cells: { x: 4, y: 0, w: 2, h: 1 } },
    { name: 'c', cells: { x: 4, y: 3, w: 2, h: 1 } }],
  arrows,
});

test('layoutDiagram: grid from content, uniform scale, centred, gutter', () => {
  assert.deepEqual(extent(dspec()), { cols: 6, rows: 4 });
  const L = layoutDiagram(dspec(), { w: 1200, h: 1000 });
  assert.equal(L.unit, 200);
  assert.equal(L.origin.x, 0);
  assert.equal(L.origin.y, 100);
  const a = L.boxes.get('n:a');
  assert.deepEqual([a.x, a.y, a.w, a.h], [20, 120, 360, 160]);
});

test('route: level line between neighbours, plumb line between stacked boxes', () => {
  const L = layoutDiagram(dspec([{ from: { name: 'a' }, to: { name: 'b' } }, { from: { name: 'b' }, to: { name: 'c' } }]), { w: 1200, h: 800 });
  const [ab, bc] = L.arrows;
  const a = L.boxes.get('n:a'), b = L.boxes.get('n:b'), c = L.boxes.get('n:c');
  assert.equal(ab.points.length, 2);
  assert.equal(ab.points[0].y, a.y + a.h / 2);
  assert.equal(ab.points[0].y, ab.points[1].y);
  assert.equal(ab.points[0].x, a.x + a.w + 10, 'starts one gap right of a');
  assert.equal(ab.points[1].x, b.x - 10, 'ends one gap left of b');
  assert.equal(bc.points[0].x, bc.points[1].x);
  assert.equal(bc.points[1].y, c.y - 10);
});

test('route: one bend (hv, vh), via points, fallback when aligned', () => {
  const a = { x: 0, y: 0, w: 100, h: 50 }, b = { x: 300, y: 200, w: 100, h: 50 };
  assert.deepEqual(route(a, b, 'hv', 0), [{ x: 100, y: 25 }, { x: 350, y: 25 }, { x: 350, y: 200 }]);
  assert.deepEqual(route(a, b, 'vh', 0), [{ x: 50, y: 50 }, { x: 50, y: 225 }, { x: 300, y: 225 }]);
  assert.equal(route(a, { x: 300, y: 0, w: 100, h: 50 }, 'hv', 0).length, 2, 'no bend possible: straight');
  const via = route(a, b, 'straight', 0, [{ x: 500, y: 25 }, { x: 500, y: 225 }]);
  assert.deepEqual(via, [{ x: 100, y: 25 }, { x: 500, y: 25 }, { x: 500, y: 225 }, { x: 400, y: 225 }]);
});

test('exitDistance: rectangle and ellipse', () => {
  const r = { x: 0, y: 0, w: 200, h: 100 };
  assert.equal(exitDistance(r, { x: 100, y: 50 }, { x: 1, y: 0 }), 100);
  assert.equal(exitDistance({ ...r, shape: 'circle' }, { x: 100, y: 50 }, { x: 0, y: 1 }), 50);
  const d = Math.SQRT1_2, t = exitDistance({ ...r, shape: 'circle' }, { x: 100, y: 50 }, { x: d, y: d });
  const px = t * d / 100, py = t * d / 50;
  assert.ok(Math.abs(px * px + py * py - 1) < 1e-9, 'lands on the ellipse');
  assert.equal(exitDistance({ x: 5, y: 5, w: 0, h: 0 }, { x: 5, y: 5 }, { x: 1, y: 0 }), 0);
});

test('arrowPaths and labelAt', () => {
  const { line, heads } = arrowPaths([{ x: 0, y: 0 }, { x: 100, y: 0 }], 'end', 20);
  assert.equal(heads.length, 1);
  assert.ok(heads[0].startsWith('M100 0'), 'tip at the end point');
  assert.equal(line, 'M0 0L86 0', 'line stops inside the head');
  assert.equal(arrowPaths([{ x: 0, y: 0 }, { x: 100, y: 0 }], 'both').heads.length, 2);
  assert.equal(arrowPaths([{ x: 0, y: 0 }, { x: 100, y: 0 }], 'none').heads.length, 0);
  const size = { w: 80, h: 30 };
  assert.deepEqual(labelAt([{ x: 0, y: 100 }, { x: 200, y: 100 }], size), { x: 100, y: 100 - 12 - 15 });
  assert.deepEqual(labelAt([{ x: 0, y: 100 }, { x: 200, y: 100 }], size, { flip: true }), { x: 100, y: 100 + 12 + 15 });
  assert.deepEqual(labelAt([{ x: 50, y: 200 }, { x: 50, y: 0 }], size), { x: 50 + 12 + 40, y: 100 });
  assert.equal(labelAt([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 50 }], size).x, 150, 'longest segment');
});

test('makeDiagramBlend: glide, fade, interpolated points', () => {
  const grid = { cols: 6, rows: 4 };
  const A = layoutDiagram({ grid, arrows: [{ from: { name: 'a' }, to: { name: 'b' } }],
    boxes: [{ name: 'a', cells: { x: 0, y: 0, w: 2, h: 1 } }, { name: 'b', cells: { x: 4, y: 0, w: 2, h: 1 } }] }, { w: 1200, h: 800 });
  const B = layoutDiagram({ grid, arrows: [{ from: { name: 'a' }, to: { name: 'b' } }, { from: { name: 'b' }, to: { name: 'c' } }],
    boxes: [{ name: 'a', cells: { x: 0, y: 2, w: 2, h: 1 } }, { name: 'b', cells: { x: 4, y: 0, w: 2, h: 1 } },
      { name: 'c', cells: { x: 4, y: 3, w: 2, h: 1 } }] }, { w: 1200, h: 800 });
  const o = { x: 0, y: 0 }, blend = makeDiagramBlend(A, B, o, o);
  const f0 = blend(0), f1 = blend(1), fm = blend(0.5);
  const box = (f, k) => f.boxes.find(b => b.key === k);
  assert.equal(box(f0, 'n:a').rect.y, A.boxes.get('n:a').y);
  assert.equal(box(f1, 'n:a').rect.y, B.boxes.get('n:a').y);
  assert.equal(box(fm, 'n:c').alpha, 0.5, 'new box fades in');
  assert.equal(box(f0, 'n:c').alpha, 0);
  const bc = fm.arrows.find(x => x.key === 'b>c');
  assert.ok(bc && bc.alpha === 0.5, 'new arrow fades in');
  assert.equal(bc.points[0].x, bc.points[1].x, 'and is routed between the boxes of this frame');
  const ab0 = f0.arrows.find(x => x.key === 'a>b'), ab1 = f1.arrows.find(x => x.key === 'a>b');
  assert.deepEqual(ab0.points, A.arrows[0].points);
  assert.deepEqual(ab1.points, B.arrows[0].points);
});

// --- Tables -----------------------------------------------------------------

const TT = tableFromCSV('name,region,km,hm\nA,Alpen,12.5,800\nB,Flachland,3,20\nC,Alpen,20.25,1500\nD,Voralpen,,300\n');
TT.key = 'name';

test('table attributes', () => {
  assert.deepEqual(parseColumns('', ['a', 'b']), [{ col: 'a', title: 'a' }, { col: 'b', title: 'b' }]);
  assert.deepEqual(parseColumns('km = Strecke in km, hm', []), [{ col: 'km', title: 'Strecke in km' }, { col: 'hm', title: 'hm' }]);
  assert.deepEqual(parseSort('km desc'), { col: 'km', desc: true });
  assert.deepEqual(parseSort('km'), { col: 'km', desc: false });
  assert.deepEqual(parseSort('dauer h asc'), { col: 'dauer h', desc: false });
  assert.equal(parseSort(''), null);
});

test('decimals and formatCell', () => {
  assert.equal(decimals([1, 2.5, 3.25]), 2);
  assert.equal(decimals([1, 2, null]), 0);
  assert.equal(decimals([0.1 + 0.2]), 1);
  assert.equal(decimals([Math.PI]), 3);
  assert.equal(formatCell(2.5, { numeric: true, digits: 2 }), '2,50');
  assert.equal(formatCell(12345, { numeric: true, digits: 0 }), '12.345');
  assert.equal(formatCell(null, { numeric: true }), '');
  assert.equal(formatCell('Alpen', { numeric: false }), 'Alpen');
});

test('sortRows: numbers, text, empty cells last', () => {
  assert.deepEqual(sortRows(TT.rows, { col: 'km', desc: false }).map(r => r.name), ['B', 'A', 'C', 'D']);
  assert.deepEqual(sortRows(TT.rows, { col: 'km', desc: true }).map(r => r.name), ['C', 'A', 'B', 'D']);
  assert.deepEqual(sortRows(TT.rows, { col: 'region', desc: false }).map(r => r.name), ['A', 'C', 'B', 'D']);
  assert.deepEqual(sortRows(TT.rows, null).map(r => r.name), ['A', 'B', 'C', 'D']);
});

test('makeFilter: words, conditions by column or title, unfinished conditions', () => {
  const heads = [{ col: 'name', title: 'Tour' }, { col: 'km', title: 'Strecke in km' }];
  assert.equal(makeFilter('', heads)({}, ''), true);
  assert.equal(makeFilter('alp', heads)({}, 'a\u0001alpen'), true);
  assert.equal(makeFilter('alp flach', heads)({}, 'a\u0001alpen'), false);
  assert.equal(makeFilter('km > 10', heads)(TT.rows[0]), true);
  assert.equal(makeFilter('Strecke in km > 10', heads)(TT.rows[1]), false);
  assert.equal(makeFilter('strecke in km >= 12,5', heads)(TT.rows[0]), true, 'decimal comma');
  assert.equal(makeFilter('km >', heads)(TT.rows[1]), true, 'unfinished: no filter yet');
});

test('buildTable: where, query, sort, limit, highlight, counts', () => {
  const spec = { columns: parseColumns('name = Tour, km = Strecke', TT.columns), where: parseWhere('region != Flachland'),
    highlight: ['C'], key: 'name', sort: { col: 'km', desc: true }, limit: 2, query: '' };
  const T = buildTable(TT, spec);
  assert.deepEqual(T.heads.map(h => [h.title, h.numeric, h.digits, h.sort]), [['Tour', false, 0, null], ['Strecke', true, 2, 'desc']]);
  assert.deepEqual(T.rows.map(r => r.cells), [['C', '20,25'], ['A', '12,50']]);
  assert.equal(T.rows[0].accent, true);
  assert.deepEqual([T.shown, T.matched, T.total], [2, 3, 3]);
  const Q = buildTable(TT, { ...spec, query: 'alpen', limit: 0 });
  assert.deepEqual([Q.shown, Q.matched, Q.total], [0, 0, 3], 'region is not a shown column');
  const R = buildTable(TT, { ...spec, query: '12', limit: 0 });
  assert.deepEqual(R.rows.map(r => r.key), ['A']);
  const N = buildTable({ ...TT, key: null }, { ...spec, key: null, sort: null, limit: 0 });
  assert.deepEqual(N.rows.map(r => r.key), ['1', '3', '4'], 'row numbers of the data');
  assert.throws(() => buildTable(TT, { ...spec, columns: [{ col: 'nope', title: 'x' }] }), /nope/);
});

test('OKLab: round trip, white and black', () => {
  for (const c of [[0, 0, 0], [1, 1, 1], [0.98, 0, 0.06], [0.2, 0.5, 0.8]]) {
    const back = labToRgb(...rgbToLab(...c));
    c.forEach((v, k) => assert.ok(Math.abs(back[k] - v) < 1e-6, `${c} -> ${back}`));
  }
  const w = rgbToLab(1, 1, 1);
  assert.ok(Math.abs(w[0] - 1) < 1e-6 && Math.abs(w[1]) < 1e-6 && Math.abs(w[2]) < 1e-6);
});

test('parsePalette and parseGrade', () => {
  assert.deepEqual(hexToRgb('#fa000f'), [250, 0, 15]);
  assert.deepEqual(hexToRgb('fff'), [255, 255, 255]);
  const p = parsePalette(' #ffffff 3, #0c0c0c, nonsense, #fa000f 0 ');
  assert.equal(p.length, 2);
  assert.equal(p[0].share, 0.75);
  assert.equal(parsePalette('none'), null);
  assert.deepEqual(parseGrade(''), { mode: 'cluster', strength: 1 });
  assert.deepEqual(parseGrade('transport 0.6'), { mode: 'transport', strength: 0.6 });
  assert.deepEqual(parseGrade('2'), { mode: 'cluster', strength: 1 });
  assert.equal(parseGrade('sepia'), null);
});

// A small picture: sky blue, grass green, one red patch, grey.
function picture() {
  const px = new Uint8ClampedArray(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) {
    const y = i >> 6, c = y < 24 ? [70, 120, 200] : y < 48 ? [60, 140, 60] : y < 56 ? [220, 30, 40] : [128, 128, 128];
    px.set([...c, 255], i * 4);
  }
  return px;
}
const chroma = (r, g, b) => Math.hypot(...rgbToLab(r / 255, g / 255, b / 255).slice(1));

test('grade: strength 0 is identity, every mode pulls toward a grey palette', () => {
  const px = picture(), sample = sampleLab(px);
  const grey = parsePalette('#ffffff, #808080, #0c0c0c');
  const id = makeGrade(sample, grey, { mode: 'cluster', strength: 0 });
  assert.deepEqual(id(0.2, 0.4, 0.6), [0.2, 0.4, 0.6]);
  for (const mode of ['cluster', 'global', 'transport']) {
    const g = makeGrade(sample, grey, { mode, strength: 1 });
    const out = g(60 / 255, 140 / 255, 60 / 255).map(v => v * 255);
    assert.ok(chroma(...out) < chroma(60, 140, 60) * 0.8, `${mode}: ${out}`);
    out.forEach(v => assert.ok(v >= 0 && v <= 255));
  }
});

test('grade: deterministic, lattice matches the function', () => {
  const px = picture(), sample = sampleLab(px);
  const pal = parsePalette('#ffffff 3, #737373 2, #0c0c0c 2, #fa000f 1');
  const a = makeGrade(sample, pal, { mode: 'transport', strength: 1 })(0.3, 0.5, 0.2);
  const b = makeGrade(sample, pal, { mode: 'transport', strength: 1 })(0.3, 0.5, 0.2);
  assert.deepEqual(a, b);
  const g = makeGrade(sample, pal, { mode: 'cluster', strength: 1 });
  const lat = buildLattice(g, 33);
  const out = applyLattice(lat, 33, px, new Uint8ClampedArray(px.length));
  const direct = g(220 / 255, 30 / 255, 40 / 255).map(v => v * 255);
  const i = 50 * 64 * 4;
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(out[i + k] - direct[k]) < 3, `${out[i + k]} vs ${direct[k]}`);
  assert.equal(out[i + 3], 255);
  // The red patch stays red: it is next to the accent.
  assert.ok(out[i] > 150 && out[i] - out[i + 1] > 100, `${out.slice(i, i + 3)}`);
});

// --- path morph ------------------------------------------------------------

// Point on cubic curve k of a subpath at parameter t.
function onCurve(pts, k, t) {
  const p = pts.slice(6 * k, 6 * k + 8), u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [0, 1].map(o => w.reduce((s, wi, i) => s + wi * p[2 * i + o], 0));
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const anchors = sub => sub.pts.filter((_, k) => k % 6 < 2);
const r3 = list => list.map(v => Math.round(v * 1000) / 1000);

test('parsePath: absolute, relative, H/V, implicit lines, Z', () => {
  const s = parsePath('M10 10 h 20 v20 H10 z m5 5 l1 0 1 1');
  assert.equal(s.length, 2);
  assert.equal(s[0].closed, true);
  assert.equal(curveCount(s[0]), 4);
  assert.deepEqual(anchors(s[0]), [10, 10, 30, 10, 30, 30, 10, 30, 10, 10]);
  assert.equal(s[1].closed, false);
  assert.deepEqual(anchors(s[1]), [15, 15, 16, 15, 17, 16]);
  // Lines are cubics with handles at thirds.
  assert.deepEqual(r3(s[0].pts.slice(0, 8)), [10, 10, 16.667, 10, 23.333, 10, 30, 10]);
});

test('parsePath: compact numbers, S/T reflection, Q elevated, stops at an error', () => {
  const s = parsePath('M0,0L1.5.5-1-1');
  assert.deepEqual(anchors(s[0]), [0, 0, 1.5, 0.5, -1, -1]);
  const c = parsePath('M0 0 C0 10 10 10 10 0 S20 -10 20 0');
  assert.deepEqual(c[0].pts.slice(8, 10), [10, -10]);   // reflected handle
  const q = parsePath('M0 0 Q5 10 10 0 T20 0');
  assert.deepEqual(r3(q[0].pts.slice(2, 4)), [3.333, 6.667]);
  assert.deepEqual(r3(q[0].pts.slice(8, 10)), [13.333, -6.667]);
  assert.equal(curveCount(parsePath('M0 0 L10 0 L10 x 20 20')[0]), 1);
  assert.deepEqual(parsePath(''), []);
  assert.deepEqual(parsePath('M5 5'), []);
});

test('parsePath: arcs, also with flags written together', () => {
  const [a] = parsePath('M0 0 A10 10 0 0 1 20 0');
  assert.equal(curveCount(a), 2);   // a half turn in two quarters
  for (let k = 0; k < 2; k++) for (const t of [0, 0.3, 0.5, 1]) {
    const [x, y] = onCurve(a.pts, k, t);
    assert.ok(near(Math.hypot(x - 10, y), 10, 0.01), 'on the circle');
  }
  assert.ok(onCurve(a.pts, 0, 1)[1] < -9.99, 'sweep 1 goes up (negative y) from left to right');
  const [b] = parsePath('M0 0a10 10 0 1020 0');
  assert.ok(onCurve(b.pts, 0, 1)[1] > 9.99, 'large 1, sweep 0: below');
  assert.equal(arcCurves(0, 0, 0, 5, 0, false, true, 10, 0), null);
  // A radius too small is scaled up until the arc reaches.
  const [c] = parsePath('M0 0 A1 1 0 0 1 20 0');
  assert.ok(near(onCurve(c.pts, 0, 1)[0], 10, 0.01));
});

test('ellipseShape / rectShape / polyShape', () => {
  const [c] = ellipseShape(50, 50, 40, 40);
  assert.equal(curveCount(c), 4);
  assert.equal(c.closed, true);
  let worst = 0;
  for (let k = 0; k < 4; k++) for (let t = 0; t <= 1; t += 0.05) {
    const [x, y] = onCurve(c.pts, k, t);
    worst = Math.max(worst, Math.abs(Math.hypot(x - 50, y - 50) - 40));
  }
  assert.ok(worst < 0.02, 'cubic circle is within 0.05 % of the radius, ' + worst);
  assert.ok(onCurve(c.pts, 0, 1)[1] > 89, 'clockwise on screen: first quarter goes down');
  const [r] = rectShape(0, 0, 100, 50, 10);
  assert.equal(curveCount(r), 8);
  assert.deepEqual(r.pts.slice(0, 2), [10, 0]);
  assert.deepEqual(r.pts.slice(-2), [10, 0]);
  assert.equal(curveCount(rectShape(0, 0, 100, 50)[0]), 4);
  assert.deepEqual(rectShape(0, 0, 0, 50), []);
  assert.equal(curveCount(rectShape(0, 0, 10, 10, 99, 99)[0]), 8, 'radius clamped, still a closed round shape');
  assert.equal(polyShape([0, 0, 10, 0, 0, 10], true)[0].closed, true);
  assert.equal(curveCount(polyShape([0, 0, 10, 0, 0, 10], true)[0]), 3);
  assert.equal(curveCount(polyShape([0, 0, 10, 0, 0, 10], false)[0]), 2);
});

test('transformShape and pathData', () => {
  const s = transformShape(polyShape([0, 0, 10, 0], false), [2, 0, 0, 3, 5, 7]);
  assert.deepEqual(anchors(s[0]), [5, 7, 25, 7]);
  assert.equal(pathData(polyShape([0, 0, 3, 0, 0, 3], true)), 'M0 0C1 0 2 0 3 0C2 1 1 2 0 3C0 2 0 1 0 0Z');
});

test('refine: splits the longest curves, keeps the geometry', () => {
  const [s] = polyShape([0, 0, 90, 0, 90, 10], false);   // sides 90 and 10
  const r = refine(s, 5);
  assert.equal(curveCount(r), 5);
  assert.deepEqual(r3(anchors(r)), [0, 0, 22.5, 0, 45, 0, 67.5, 0, 90, 0, 90, 10]);
  const [c] = ellipseShape(0, 0, 10, 10);
  const rc = refine(c, 7);
  for (let k = 0; k < 7; k++) assert.ok(near(Math.hypot(...onCurve(rc.pts, k, 0.5)), 10, 0.01));
  assert.equal(refine(c, 2), c);
});

test('curvesFor: common multiple, at least 12, capped', () => {
  assert.equal(curvesFor(3, 4), 12);
  assert.equal(curvesFor(4, 8), 16);
  assert.equal(curvesFor(10, 4), 20);
  assert.equal(curvesFor(1, 0), 12);
  assert.equal(curvesFor(7, 11), 11 * 2);   // 77 is too many
  assert.equal(curvesFor(70, 3), 70);
});

// Signed area of the anchor polygon: the sign is the running direction.
const area = pts => { let s = 0; for (let k = 0; k + 6 < pts.length; k += 6) s += pts[k] * pts[k + 7] - pts[k + 6] * pts[k + 1]; return s / 2; };

test('alignShapes: same counts, start and direction matched', () => {
  const tri = polyShape([50, 0, 100, 90, 0, 90], true);
  const circ = ellipseShape(50, 55, 45, 45);
  const [a, b] = alignShapes(tri, circ);
  assert.equal(a.length, 1);
  assert.equal(curveCount(a[0]), 12);
  assert.equal(curveCount(b[0]), 12);
  // The circle is turned so that it starts at the top, at the apex, and
  // every triangle corner meets a circle anchor 120 degrees further.
  assert.ok(Math.hypot(b[0].pts[0] - 50, b[0].pts[1] - 10) < 0.01, JSON.stringify(b[0].pts.slice(0, 2)));
  assert.deepEqual(r3(anchors(a[0]).slice(8, 10)), [100, 90]);
  assert.ok(Math.abs(Math.atan2(b[0].pts[25] - 55, b[0].pts[24] - 50) * 180 / Math.PI - 30) < 1);   // cubic arcs are not split evenly by angle
  // A square started elsewhere and run backwards lines up with itself.
  const sq = polyShape([0, 0, 10, 0, 10, 10, 0, 10], true);
  const other = polyShape([10, 10, 10, 0, 0, 0, 0, 10], true);
  const [s, o] = alignShapes(sq, other);
  assert.deepEqual(r3(o[0].pts), r3(s[0].pts));
  // Open paths only get turned around.
  const [, l] = alignShapes(polyShape([0, 0, 10, 0], false), polyShape([10, 5, 0, 5], false));
  assert.deepEqual(r3([...l[0].pts.slice(0, 2), ...l[0].pts.slice(-2)]), [0, 5, 10, 5]);
});

test('alignShapes: B turns around as a whole, holes stay holes', () => {
  // A ring for the nonzero rule: outer clockwise, inner counter-clockwise.
  const outer = ellipseShape(50, 50, 40, 40)[0];
  const inner = { closed: true, pts: [] };
  for (let k = outer.pts.length - 2; k >= 0; k -= 2) inner.pts.push(50 + (outer.pts[k] - 50) / 2, 50 + (outer.pts[k + 1] - 50) / 2);
  const ringB = [outer, inner];
  // A has its outline running the other way: B is reversed, both subpaths.
  const [, b] = alignShapes(polyShape([10, 10, 10, 90, 90, 90, 90, 10], true), ringB);
  assert.ok(area(b[0].pts) * area(b[1].pts) < 0, 'outer and inner still run opposite ways');
  assert.ok(area(b[0].pts) > 0 === area(polyShape([10, 10, 10, 90, 90, 90, 90, 10], true)[0].pts) > 0);
});

test('alignShapes: a subpath without partner grows from a point', () => {
  const ring = [...ellipseShape(50, 50, 40, 40), ...ellipseShape(50, 50, 20, 20)];
  const disc = ellipseShape(250, 50, 40, 40);
  const [a, b] = alignShapes(disc, ring);
  assert.equal(a.length, 2);
  assert.ok(a[1].pts.every((v, k) => near(v, k % 2 ? 50 : 250)), 'inner circle starts as the disc centre');
  assert.equal(curveCount(a[1]), curveCount(b[1]));
  const [e, f] = alignShapes([], disc);
  assert.equal(e.length, 1);
  assert.equal(f.length, 1);
  assert.deepEqual(alignShapes([], []), [[], []]);
});

test('makeShapeBlend: ends match the shapes, middle lies between', () => {
  const sq = rectShape(0, 0, 100, 100);
  const circ = ellipseShape(250, 50, 50, 50);
  const blend = makeShapeBlend(sq, circ);
  const [a, b] = alignShapes(sq, circ);
  assert.deepEqual(blend(0)[0].pts, a[0].pts);
  assert.deepEqual(r3(blend(1)[0].pts), r3(b[0].pts));
  assert.equal(blend(0.5)[0].closed, true);
  const xs = blend(0.5)[0].pts.filter((_, k) => k % 2 === 0);
  assert.ok(Math.min(...xs) > 90 && Math.max(...xs) < 210, 'halfway between the two');
  assert.equal(makeShapeBlend(sq, polyShape([0, 0, 1, 1], false))(0.5)[0].closed, false);
});

test('mixPaint: none fades, colours blend', () => {
  assert.equal(mixPaint('none', 'none', 0.5), 'none');
  assert.equal(mixPaint('none', 'rgb(200, 100, 0)', 0.5), 'rgba(200, 100, 0, 0.5)');
  assert.equal(mixPaint('rgb(0, 0, 0)', 'rgb(200, 100, 0)', 0.5), 'rgba(100, 50, 0, 1)');
});

test('checkAttrs: typos and bad values warn, known and global attributes do not', () => {
  assert.deepEqual(checkAttrs('slide', [['id', 'a'], ['bare', ''], ['layout', 'split'], ['class', 'x'], ['data-x', '1']]), []);
  assert.deepEqual(checkAttrs('slide', [['layuot', 'split']]), ['<slide>: unbekanntes Attribut layuot (gemeint: layout?)']);
  assert.deepEqual(checkAttrs('slide', [['layout', 'splt']]), ['<slide layout="splt">: erlaubt sind full, split']);
  assert.deepEqual(checkAttrs('arrow', [['colour', 'x']]), ['<arrow>: unbekanntes Attribut colour']);
  assert.deepEqual(checkAttrs('scatter', [['x-lable', 'a']]), ['<scatter>: unbekanntes Attribut x-lable (gemeint: x-label?)']);
  assert.deepEqual(checkAttrs('p', [['whatever', '1']]), [], 'plain HTML is not checked');
  assert.deepEqual(checkAttrs('slide', [['texture', 'red']]), []);
  assert.deepEqual(checkAttrs('deck', [['texture', 'folds']]), ['<deck>: texture gibt es nicht mehr, die Textur steht jetzt pro Folie: <slide texture>']);
  assert.equal(closest('slied', ['slide', 'deck']), 'slide');
  assert.equal(closest('banana', ['slide', 'deck']), null);
});

test('parseFontSources: paths with bold, italic or a weight; typos are reported', () => {
  assert.deepEqual(parseFontSources('assets/fonts/a.woff2, assets/fonts/b.woff2 bold,  c.otf bold italic , d.ttf 300'), { faces: [
    { src: 'assets/fonts/a.woff2', weight: '400', style: 'normal' },
    { src: 'assets/fonts/b.woff2', weight: '700', style: 'normal' },
    { src: 'c.otf', weight: '700', style: 'italic' },
    { src: 'd.ttf', weight: '300', style: 'normal' },
  ], problems: [] });
  assert.deepEqual(parseFontSources(null), { faces: [], problems: [] });
  assert.deepEqual(parseFontSources('a.woff2 fett').problems, ['sans-src: unbekannte Angabe "fett" bei a.woff2, erlaubt sind bold, italic oder 100 bis 900']);
  assert.deepEqual(checkAttrs('deck', [['sans-src', 'a.woff2']]), []);
});

if (failed) { console.log(`\n${failed} Test(s) fehlgeschlagen`); process.exit(1); }
console.log('\nalle Tests ok');
