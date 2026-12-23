// Selftests for the DOM-free engine parts. Run: node tests/_selftest.mjs
import assert from 'node:assert/strict';
import { clamp, parseHash, formatHash, fillTemplate, parseAt, layoutSlides, widenRange,
         parseParallax, parseLayer, tileSpan, demoOnly, parseFlow, flowAxis, nearestSlide } from '../engine/core/nav.js';
import { Camera, animate, easeInOutCubic, easeOutCubic } from '../engine/core/tween.js';
import { transitionKind, cameraPairs, matchPairs, parseColor, mixColor, mixNumbers, mixLayers, mixPaint, lerpRect, progressAlong, standInSides, proofOpacities } from '../engine/core/morph.js';
import { parsePath, arcCurves, ellipseShape, rectShape, polyShape, transformShape, pathData, refine, alignShapes,
         makeShapeBlend, curveCount, curvesFor } from '../engine/core/path.js';
import { COLORMAPS, colormap, sampleColormap, colormapFromHex } from '../engine/core/colormaps.js';
import { parseCmap, accentStops, cmapStops, CUSTOM } from '../engine/core/colormaps.js';
import { parseCSV, readNumber, tableFromCSV, tableFromJSON } from '../engine/core/data.js';
import { parseAxis, parseRange, parseList, parseWhere, matchWhere, linearTicks, logTicks, scaleValue,
         formatNumber, beeswarm, layoutScatter, resolveFills, blendScatter, axisMode } from '../engine/core/scatter.js';
import { parseGrid, parseCells, parseEnd, parseVia, parseBend, extent, layoutDiagram, route, bendRoute, loopRoute, exitDistance,
         arrowPaths, labelAt, makeDiagramBlend, boxKeys, padPoints, spreadPoints, CURVE_POINTS,
         parseDots, pathDots, diagramWalk, walkMove } from '../engine/core/diagram.js';
import { parseColumns, parseSort, decimals, formatCell, makeFilter, sortRows, buildTable } from '../engine/core/table.js';
import { DEFAULT_LOCALE, pickLocale } from '../engine/core/locale.js';
import { rgbToLab, labToRgb, hexToRgb, parsePalette, parseGrade, sampleLab, makeGrade, buildLattice, applyLattice } from '../engine/core/grade.js';
import { checkAttrs, checkBlock, checkPanel, closest, extendTags, TAGS, duplicateIds, placeholderKind } from '../engine/core/check.js';
import { TEMPLATES, templateById, withEngine, indentSource, slideIndent } from '../engine/core/templates.js';
import { existsSync, readdirSync as readDir, readFileSync as readFile0 } from 'node:fs';
import { spill, overlaps, union, sides, quote, overflowMessage, checkText } from '../engine/core/overflow.js';
import { parseAmbient, pictureRect, blurPlanes, ambientField } from '../engine/core/ambient.js';
import { parseFontSources } from '../engine/core/font.js';
import { slideType, isBare } from '../engine/core/slidetype.js';
import { parseSceneParams, resolveScene, SCENE, KINDS, KIND_SCENE, KIND_USES, WINDOWS, textureWindows, sceneKinds, registerKind, BUILTIN_KINDS } from '../engine/core/scene.js';
import { LEAVE, DUCK, leaveGain, parseVolume, formatTime } from '../engine/core/sound.js';
import { spread, bandwidth, boxesForGauss, densityGrid, densityLine, contourSegments } from '../engine/core/density.js';
import { splitList, splitColumns, parseErr, parseValues, textOn, contrast, arcPath, sectorBounds, nearAngle, formatPercent,
         fillCenter, polar, TAU } from '../engine/core/chart.js';
import { layoutBars, resolveBars, makeBarsBlend, barsMorphable, barRects } from '../engine/core/bars.js';
import { BARS } from '../engine/bars.js';
import { layoutPie, resolvePie, makePieBlend, unionKeys, fitPie } from '../engine/core/pie.js';
import { GAUGE, REST } from '../engine/core/pie.js';
import { stripPoint, stripPath, rectPath, unrollPairs, makeUnrollBlend } from '../engine/core/unroll.js';
import { pieSpots, makeDotsBlend } from '../engine/core/dots.js';
import { layoutSunburst, resolveSunburst, makeSunburstBlend, sunMorphable, ringAt, hitSunburst, zoomTarget } from '../engine/core/sunburst.js';
import { readFlows, diagonal, layoutMatrix, resolveMatrix, formatFlow } from '../engine/core/matrix.js';
import { layoutSankey, resolveSankey, makeFlowBlend, bandPath } from '../engine/core/sankey.js';
import { readSets, member, parseHighlight, vennRegions, layoutVenn, resolveVenn, degree } from '../engine/core/venn.js';
import { combos, layoutUpset, resolveUpset, makeSetBlend } from '../engine/core/upset.js';
import { parseTables, parseOn, buildModel, layoutJoin, resolveJoin, makeJoinBlend, pairCells, unease, joinMorphable, MIN_FS } from '../engine/core/join.js';
import { layoutRadar, resolveRadar, makeRadarBlend } from '../engine/core/radar.js';
import { binEdges, binCounts, layoutHistogram, resolveHistogram, makeHistogramBlend, histogramRects } from '../engine/core/histogram.js';
import { parseNewick, layoutDendrogram, resolveDendrogram, makeDendrogramBlend, dendrogramPoints } from '../engine/core/dendrogram.js';
import { kdeBandwidth, kde, valueAt, clipX, readLines, layoutLines, resolveLines, makeLinesBlend, makeFallBlend, fallTargets,
         bandAlpha, DENSITY_STEPS, monotone, insideOut, wiggleBaseline } from '../engine/core/lines.js';
import { webState, radarState, blendWeb, ringPath, ghostShape, ghostPoints, ghostPrims, makeWebBlend, spiderRest,
         spiderwebPrims, flyby, makeTwitch, lightningPattern, flashAlpha, graveState, gravePrims, makeGraveBlend, tombstonePoints, posed,
         treeFromPoints, boltLines, boltAlpha, randomTree, samplePolyline, branchPolygon, treeState, treePrims, makeTreeBlend } from '../engine/fx/spooky.js';
import { parseTransition, parseMs, readTurnLook, turnDirection, turnPlan, MAX_OUT, MAX_HOLD, MIN_GAP } from '../engine/core/turn.js';
import { parseSnap, gridFloor, gridCeil, gridRound, snapRect, snapScale, snapBands, shrinkPlot, snapAt, slideSpace, parseSlideSpacing } from '../engine/core/snap.js';
import { chains, unitAt, applyMove, planMove, ruleGap, isBackupDrop, rangeAfterMove, planDrop } from '../engine/core/outline.js';
import { inverse as editInverse, applyOps, parseTag, stripId, selectionRange, extendSelection, isPlain, splitBlocks,
         pushEntry, undoEntry, redoEntry, pruneHistory } from '../engine/core/editops.js';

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

test('layoutSlides in column flow: top to bottom, slide height plus the gap apart', () => {
  const p = layoutSlides(3, 100, 'column');
  assert.deepEqual(p.map(q => q.y), [0, 1180, 2360]);
  assert.ok(p.every(q => q.x === 0 && q.s === 1));
  assert.deepEqual(layoutSlides(3, 100, 'row'), layoutSlides(3, 100), 'row is the default');
  assert.deepEqual(layoutSlides(2, 0, 'nonsense'), layoutSlides(2, 0), 'anything else counts as row');
});

test('parseFlow: --ax-flow row (unset) or column; anything else warns and counts as row', () => {
  for (const v of ['', undefined, null, 'row', ' row ', '"row"']) assert.deepEqual(parseFlow(v), { flow: 'row', problem: null }, String(v));
  for (const v of ['column', ' column', "'column'"]) assert.deepEqual(parseFlow(v), { flow: 'column', problem: null }, v);
  const bad = parseFlow('vertical');
  assert.equal(bad.flow, 'row');
  assert.match(bad.problem, /--ax-flow: "vertical" is not row or column/);
});

test('flowAxis: the axis the slides line up on, its slide length and the bleed that spaces them', () => {
  assert.deepEqual(flowAxis('row', 320, 0), { axis: 'x', length: 1920, bleed: 320 });
  assert.deepEqual(flowAxis('column', 320, 60), { axis: 'y', length: 1080, bleed: 60 });
});

test('nearestSlide: the slide nearest to the camera along the flow, clamped', () => {
  const row = layoutSlides(4, 80), col = layoutSlides(4, 80, 'column');
  assert.equal(nearestSlide({ x: 0, y: 0 }, row), 0);
  assert.equal(nearestSlide({ x: 999, y: 0 }, row), 0, 'just under halfway');
  assert.equal(nearestSlide({ x: 1000, y: 0 }, row), 1, 'halfway rounds up, as Math.round');
  assert.equal(nearestSlide({ x: 99999, y: 0 }, row), 3);
  assert.equal(nearestSlide({ x: -500, y: 0 }, row), 0);
  assert.equal(nearestSlide({ x: 0, y: 580 }, col, 'column'), 1, 'halfway rounds up, as Math.round');
  assert.equal(nearestSlide({ x: 0, y: 579 }, col, 'column'), 0);
  assert.equal(nearestSlide({ x: 5000, y: 2320 }, col, 'column'), 2, 'x does not count in a column');
  assert.equal(nearestSlide({ x: 0, y: 0 }, [{ x: 0, y: 0, s: 1 }]), 0, 'one slide');
  assert.equal(nearestSlide({ x: 0, y: 0 }, []), 0, 'no poses');
});

test('slideSpace: gap plus both bleeds; with a drawing grid the slide spacing rounded up to whole steps', () => {
  assert.equal(slideSpace(0, 0), 0);
  assert.equal(slideSpace(40, 320), 680);
  assert.equal(slideSpace(40, 320, 0), 680, 'no grid: unchanged');
  // 24 px grid: 1920 is 80 steps, so the space is rounded up to whole steps
  assert.equal(slideSpace(0, 0, 24), 0);
  assert.equal(slideSpace(0, 320, 24), 648, '21:9: 2560 is no multiple of 24, 2568 is');
  assert.equal(slideSpace(40, 0, 24), 48);
  assert.equal(slideSpace(8, 20, 24), 48);
  assert.equal(slideSpace(0, 12, 24), 24, 'already whole steps: unchanged');
  // a step that does not divide the slide width: the whole spacing is rounded
  assert.equal((1920 + slideSpace(0, 0, 25)) % 25, 0);
  assert.equal(slideSpace(0, 0, 25), 5);
  assert.equal((1920 + slideSpace(10, 33.5, 7.5)) % 7.5, 0);  // the skin asks for it: --ax-slide-spacing: grid
  assert.equal(parseSlideSpacing('grid'), 'grid');
  assert.equal(parseSlideSpacing(' "grid" '), 'grid');
  for (const v of ['', undefined, 'free', 'snap', '24px']) assert.equal(parseSlideSpacing(v), 'free', String(v));
  // column flow: the slide height counts (1080 is 45 steps of 24)
  assert.equal(slideSpace(0, 180, 24, 1080), 360, '4:3: 1440 is 60 steps');
  assert.equal(slideSpace(0, 100, 24, 1080), 216, '1280 is no multiple of 24, 1296 is');
  assert.equal((1080 + slideSpace(0, 37, 25, 1080)) % 25, 0);
});

test('demoOnly: a slide whose only content is one <demo>; the engine\'s own children (class ax-*) do not count', () => {
  const D = { tag: 'demo', cls: '' };
  assert.equal(demoOnly([D]), true);
  assert.equal(demoOnly([{ tag: 'img', cls: 'ax-texture-picture' }, D, { tag: 'div', cls: 'ax-hud ax-print-hud' }, { tag: 'div', cls: 'ax-print-texture ax-texture-css' }]), true);
  assert.equal(demoOnly([{ tag: 'h1', cls: '' }, D]), false);
  assert.equal(demoOnly([D, D]), false);
  assert.equal(demoOnly([{ tag: 'p', cls: 'muted' }]), false);
  assert.equal(demoOnly([]), false);
  assert.equal(demoOnly([{ tag: 'demo', cls: 'wide' }]), true, 'an author class on the demo is fine');
  assert.equal(demoOnly([D, { tag: 'p', cls: 'axe-like' }]), false, 'only the ax- prefix marks the engine');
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

test('proof: the theorem moves through a clear middle third', () => {
  assert.deepEqual(proofOpacities(0), [1, 0]);
  assert.deepEqual(proofOpacities(1 / 6), [0.5, 0]);
  for (const t of [1 / 3, 0.5, 2 / 3]) assert.deepEqual(proofOpacities(t), [0, 0]);
  assert.deepEqual(proofOpacities(5 / 6), [0, 0.5]);
  assert.deepEqual(proofOpacities(1), [0, 1]);
});

test('transitionKind: attribute wins, morph pairs default to stay', () => {
  assert.equal(transitionKind(null, false), 'travel');
  assert.equal(transitionKind(null, true), 'stay');
  assert.equal(transitionKind('travel', true), 'travel');
  assert.equal(transitionKind('stay', false), 'stay');
  assert.equal(transitionKind('cut', true), 'cut');
  assert.equal(transitionKind('quatsch', true), 'stay');
});

test('transitionKind: the default of the skin comes after the attribute and the morph pairs', () => {
  assert.equal(transitionKind(null, false, 'cut'), 'cut');
  assert.equal(transitionKind(null, false, 'stay'), 'stay');
  assert.equal(transitionKind(null, true, 'cut'), 'stay', 'morph pairs still stay');
  assert.equal(transitionKind('travel', false, 'cut'), 'travel', 'the slide attribute wins');
  assert.equal(transitionKind('quatsch', false, 'cut'), 'cut');
  assert.equal(transitionKind(null, false, 'bogus'), 'travel');
  assert.equal(transitionKind(null, false, ''), 'travel');
});

test('turn: --ax-transition, --ax-turn-out and --ax-turn-hold', () => {
  assert.equal(parseTransition(''), '');
  assert.equal(parseTransition('  cut '), 'cut');
  assert.equal(parseTransition('"stay"'), 'stay');
  assert.equal(parseTransition('Travel'), 'travel');
  assert.equal(parseTransition('slide'), null);
  assert.equal(parseMs(''), 0);
  assert.equal(parseMs(' 180ms'), 180);
  assert.equal(parseMs('0.2s'), 200);
  assert.equal(parseMs('.25s'), 250);
  assert.equal(parseMs('90'), 90);
  assert.equal(parseMs('"120ms"'), 120);
  assert.equal(parseMs('-5ms'), null);
  assert.equal(parseMs('fast'), null);
  assert.equal(parseMs('5s', MAX_HOLD), MAX_HOLD);
  const vars = o => n => o[n] ?? '';
  assert.deepEqual(readTurnLook(vars({})), { kind: 'travel', out: 0, hold: 0, problems: [] });
  assert.deepEqual(readTurnLook(vars({ '--ax-transition': ' cut', '--ax-turn-out': '60ms', '--ax-turn-hold': '0.2s' })),
    { kind: 'cut', out: 60, hold: 200, problems: [] });
  const bad = readTurnLook(vars({ '--ax-transition': 'wipe', '--ax-turn-out': '2s', '--ax-turn-hold': 'long' }));
  assert.equal(bad.kind, 'travel');
  assert.equal(bad.out, MAX_OUT, 'clamped');
  assert.equal(bad.hold, 0);
  assert.equal(bad.problems.length, 2);
  assert.ok(/--ax-transition: "wipe"/.test(bad.problems[0]) && /--ax-turn-hold: "long"/.test(bad.problems[1]));
  assert.ok(MIN_GAP >= 1000 / 3, 'at most three marked changes per second');
});

test('turn: direction and plan of the mark', () => {
  assert.equal(turnDirection(3, 4, false), 'forward');
  assert.equal(turnDirection(4, 3, false), 'back');
  assert.equal(turnDirection(3, 4, true), 'jump');
  assert.equal(turnDirection(1, 9, false), 'jump');
  // Without the skin's values: a cut is not marked (exactly as before), a travel for its time.
  assert.equal(turnPlan({ kind: 'cut' }), null);
  assert.deepEqual(turnPlan({ kind: 'travel', time: 1200 }), { wait: 0, outMs: 1200, inMs: 1200, total: 1200 });
  assert.deepEqual(turnPlan({ kind: 'stay', time: 3600, hold: 200 }), { wait: 0, outMs: 3600, inMs: 3600, total: 3600 });
  assert.deepEqual(turnPlan({ kind: 'stay', time: 100, hold: 200 }), { wait: 0, outMs: 100, inMs: 200, total: 200 });
  // A cut with a hold: the incoming slide is marked for the hold; with a wait the old picture first.
  assert.deepEqual(turnPlan({ kind: 'cut', hold: 220 }), { wait: 0, outMs: 0, inMs: 220, total: 220 });
  assert.deepEqual(turnPlan({ kind: 'cut', out: 60, hold: 220 }), { wait: 60, outMs: 60, inMs: 220, total: 280 });
  assert.deepEqual(turnPlan({ kind: 'cut', out: 60 }), { wait: 60, outMs: 60, inMs: 0, total: 60 });
  // Interrupting a running mark: no wait.
  assert.deepEqual(turnPlan({ kind: 'cut', out: 60, hold: 220, rushed: true }), { wait: 0, outMs: 0, inMs: 220, total: 220 });
  assert.equal(turnPlan({ kind: 'cut', out: 60, rushed: true }), null);
  // Reduced motion, print, ?edit, key repeat: never.
  for (const kind of ['travel', 'stay', 'cut']) assert.equal(turnPlan({ kind, time: 1200, out: 60, hold: 220, quiet: true }), null);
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
  // color-mix(in srgb, ...) comes back as color(srgb ...), channels 0..1.
  assert.deepEqual(parseColor('color(srgb 0.2 0.4 1 / 0.3)'), [51, 102, 255, 0.3]);
  assert.deepEqual(parseColor('color(srgb 0 0 0)'), [0, 0, 0, 1]);
  assert.equal(parseColor('color(display-p3 1 0 0)'), null);
  assert.equal(mixColor('color(srgb 0 0 0 / 0.2)', 'rgba(200, 100, 50, 0.6)', 0.5), 'rgba(100, 50, 25, 0.4)');
});

test('mixNumbers: filters with the same shape blend, others switch halfway', () => {
  assert.equal(mixNumbers('blur(12px) saturate(1.4)', 'blur(30px) saturate(1.2)', 0.5), 'blur(21px) saturate(1.3)');
  assert.equal(mixNumbers('blur(12px) saturate(1.4)', 'blur(30px) saturate(1.2)', 0), 'blur(12px) saturate(1.4)');
  assert.equal(mixNumbers('blur(12px) saturate(1.4)', 'blur(30px) saturate(1.2)', 1), 'blur(30px) saturate(1.2)');
  assert.equal(mixNumbers('none', 'blur(30px)', 0.4), 'none');
  assert.equal(mixNumbers('none', 'blur(30px)', 0.6), 'blur(30px)');
  assert.equal(mixNumbers('none', 'none', 0.5), 'none');
});

test('mixLayers: shadows, gradients, radius blend layer by layer', () => {
  const a = 'rgba(255, 255, 255, 0.4) 0px 1px 0px 0px inset, rgba(0, 0, 0, 0.4) 0px 30px 70px -20px';
  const b = 'rgba(0, 0, 0, 0) 0px 1px 0px 0px inset, rgb(0, 0, 0) 0px 10px 30px -10px';
  assert.equal(mixLayers(a, b, 0.5), 'rgba(255, 255, 255, 0.2) 0px 1px 0px 0px inset, rgba(0, 0, 0, 0.7) 0px 20px 50px -15px');
  assert.equal(mixLayers('24px', '12px', 0.25), '21px');
  assert.equal(mixLayers('blur(12px) saturate(1.8)', 'blur(28px) saturate(1.2)', 0.5), 'blur(20px) saturate(1.5)');
  // url layers that differ switch halfway, the gradient next to them still blends
  const g1 = 'url("data:a"), linear-gradient(135deg, rgba(0, 0, 0, 0.2), rgba(0, 0, 0, 0) 65%)';
  const g2 = 'linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0)), linear-gradient(95deg, rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0) 65%)';
  assert.equal(mixLayers(g1, g2, 0.25), 'url("data:a"), linear-gradient(125deg, rgba(0, 0, 0, 0.25), rgba(0, 0, 0, 0) 65%)');
  assert.ok(mixLayers(g1, g2, 0.75).startsWith('linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0)), linear-gradient(105deg'));
  // the same url stays as it is (its digits are not touched)
  assert.equal(mixLayers('url("a%3C.85"), linear-gradient(0deg, red, blue)', 'url("a%3C.85"), linear-gradient(0deg, red, blue)', 0.5), 'url("a%3C.85"), linear-gradient(0deg, red, blue)');
  // different number of layers or shapes switch halfway
  assert.equal(mixLayers('none', a, 0.4), 'none');
  assert.equal(mixLayers('none', a, 0.6), a);
  assert.equal(mixLayers('0px 1px 2px red', '0px 1px 2px 3px red', 0.4), '0px 1px 2px red');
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
  const t = colormap('ax-teal');
  assert.equal(t.length, 5);
  assert.deepEqual(t[0], [31, 63, 59]);
  assert.deepEqual(colormap('ax-teal_r')[0], [200, 245, 238]);
  assert.deepEqual(sampleColormap(t, 0.75), [111, 227, 210], 'a stop exactly');
  assert.deepEqual(sampleColormap(t, 0.125), [33, 91, 83], 'half way between the first two stops');
  assert.deepEqual(Object.keys(CUSTOM), ['ax-teal'], 'skins bring their own maps as hex stops');
});

test('--ax-cmap as a list of hex stops: resolved like cmap=, low to high', () => {
  // slate light: six stops from pale to deep teal.
  const css = '#c4efe8, #7fd3c6, #2fae9d, #0f8f80, #0b5f56, #123c37';
  const r = cmapStops('', { cmap: css });
  assert.equal(r.problem, null);
  assert.equal(r.stops.length, 6);
  assert.deepEqual(r.stops[0], [196, 239, 232]);
  assert.deepEqual(r.stops[5], [18, 60, 55]);
  assert.deepEqual(sampleColormap(r.stops, 1), [18, 60, 55]);
  assert.deepEqual(sampleColormap(r.stops, 0.6), [15, 143, 128], 'stop 3 of 0..5');
  assert.deepEqual(cmapStops('', { cmap: '#000000 #ffffff' }).stops, [[0, 0, 0], [255, 255, 255]], 'blanks as separators');
  assert.deepEqual(cmapStops('viridis', { cmap: css }).stops, colormap('viridis'), 'cmap= wins over the theme');
  assert.deepEqual(cmapStops('', { cmap: 'ax-teal' }).stops, colormap('ax-teal'), 'a name still works');
  const bad = cmapStops('', { cmap: '#c4efe8' });
  assert.match(bad.problem, /unknown colormap/, 'one colour is no map');
  assert.deepEqual(bad.stops, colormap('viridis'));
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
  assert.equal(formatNumber(0.5, { step: 0.1 }), '0.5');
  assert.equal(formatNumber(0.5, { step: 0.1, locale: 'de' }), '0,5');
  assert.equal(formatNumber(1998, { step: 1 }), '1998');
  assert.equal(formatNumber(1996), '1996');
  assert.equal(formatNumber(64.8), '64.8');
  assert.equal(formatNumber(64.8, { locale: 'de' }), '64,8');
  assert.equal(formatNumber(20000, { step: 5000, grouping: true }), '20,000');
  assert.equal(formatNumber(20000, { step: 5000, grouping: true, locale: 'de' }), '20.000');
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

test('path dots: distance along unequal segments, duplicate points, ends and malformed positions', () => {
  const p = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 9 }];
  assert.deepEqual(pathDots(p, parseDots('0 .25, .5 1')), [p[0], p[1], { x: 3, y: 3 }, p[3]]);
  assert.deepEqual(pathDots([p[0], p[0]], [0.7]), [p[0]]);
  assert.deepEqual(parseDots(null), []);
  for (const bad of ['', '-.01', '1.1', '0 x', 'Infinity']) assert.equal(parseDots(bad), null);
});

test('walk: rewind uses the same edge, including a loop, and invalid traces are reported', () => {
  const edges = ['ab', 'ba', 'aa'].map(([from, to]) => ({ from: { name: from }, to: { name: to } }));
  const walk = (step, names = 'a a b', list = edges) => diagramWalk(names, 'x y', step, dspec().boxes, list);
  const a = walk(null), b = walk('1'), c = walk('2');
  assert.equal(a.here, 'n:a');
  assert.equal(c.here, 'n:b');
  assert.deepEqual(walkMove(a, b), { index: 2, reverse: false });
  assert.deepEqual(walkMove(c, b), { index: 0, reverse: true });
  assert.equal(walkMove(a, c), null);
  assert.equal(walkMove(a, walk('1', 'a b a')), null);
  for (const bad of ['-1', '3', '1.5', '', 'x']) assert.ok(walk(bad).error);
  for (const bad of ['a a', 'a a z', 'a b c']) assert.ok(walk('0', bad).error);
  assert.ok(walk('0', 'a a b', [...edges, edges[0]]).error);
  assert.deepEqual(checkAttrs('diagram', [['walk', 'a a'], ['tape', 'x'], ['step', '1']]), []);
  assert.deepEqual(checkAttrs('arrow', [['dots', '.4']]), []);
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

// Curved arrows: bends and loops are polylines of CURVE_POINTS points on a circular arc.
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const near1 = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

test('parseBend: a number, clamped; 0 without a value, null for anything else', () => {
  assert.equal(parseBend('0.25'), 0.25);
  assert.equal(parseBend(' -0.4 '), -0.4);
  assert.equal(parseBend(null), 0);
  assert.equal(parseBend(''), 0);
  assert.equal(parseBend('3'), 1);
  assert.equal(parseBend('-7'), -1);
  assert.equal(parseBend('left'), null);
  assert.equal(parseBend('0,3'), null);
});

test('bendRoute: arc over the chord, apex on the left of the direction, ends clear of the outlines', () => {
  const a = { x: 0, y: 100, w: 200, h: 200, shape: 'circle' }, b = { x: 600, y: 100, w: 200, h: 200, shape: 'circle' };
  const up = bendRoute(a, b, 0.25, 10), down = bendRoute(b, a, 0.25, 10), neg = bendRoute(a, b, -0.25, 10);
  assert.equal(up.points.length, CURVE_POINTS);
  // Chord from centre to centre: 600 long, level at y = 200. Apex 0.25 * 600 above it.
  assert.ok(near1(up.apex.x, 400) && near1(up.apex.y, 200 - 150), JSON.stringify(up.apex));
  assert.ok(near1(up.out.x, 0) && near1(up.out.y, -1), 'outer side is above');
  assert.ok(near1(down.apex.y, 200 + 150) && near1(down.out.y, 1), 'the opposite arrow with the same bend bulges below: a lens');
  assert.ok(near1(neg.apex.y, 200 + 150), 'a negative bend goes to the other side');
  // Symmetric, and every point on one circle (radius from chord 600 and height 150: 375).
  const R = (600 * 600 / 4 + 150 * 150) / 300, O = { x: 400, y: 50 + R };
  for (const p of up.points) assert.ok(near1(dist(p, O), R, 1e-6));
  assert.ok(near1(up.points[0].x + up.points.at(-1).x, 800) && near1(up.points[0].y, up.points.at(-1).y));
  // The ends stand off the circles by the gap (measured along the arc, so a little less straight out).
  const off = dist(up.points[0], { x: 100, y: 200 }) - 100;
  assert.ok(off > 8 && off <= 10.01, String(off));
  assert.ok(near1(dist(up.points.at(-1), { x: 700, y: 200 }) - 100, off, 1e-6));
  // The arc leaves along its own tangent, not towards the other centre: the first point is above the chord.
  assert.ok(up.points[0].y < 200 - 40, String(up.points[0].y));
  // Even steps along the arc.
  const steps = up.points.slice(1).map((p, i) => dist(p, up.points[i]));
  assert.ok(Math.max(...steps) - Math.min(...steps) < 1e-6);
  assert.equal(bendRoute(a, b, 0, 10), null);
  assert.equal(bendRoute(a, a, 0.3, 10), null, 'the ends coincide');
});

test('bendRoute: rectangles and points', () => {
  const a = { x: 0, y: 0, w: 200, h: 100 }, b = { x: 500, y: 0, w: 200, h: 100 };
  const c = bendRoute(a, b, 0.3, 10);
  const first = c.points[0], last = c.points.at(-1);
  // Leaves through the top edge of a (the arc rises steeply), a gap above it.
  assert.ok(first.y < 0 && first.y > -10.01 && first.x > 100 && first.x < 200, JSON.stringify(first));
  assert.ok(last.y < 0 && last.y > -10.01 && last.x > 500 && last.x < 600, JSON.stringify(last));
  // An end at a grid point: no gap, the arc starts on the point itself.
  const p = bendRoute({ x: 50, y: 300, w: 0, h: 0, shape: 'none' }, b, -0.2, 10);
  assert.ok(near1(p.points[0].x, 50) && near1(p.points[0].y, 300), JSON.stringify(p.points[0]));
});

test('loopRoute: a circle outside the box, clockwise, label side and minimum size', () => {
  const r = { x: 100, y: 200, w: 200, h: 200, shape: 'circle' };
  const L = loopRoute(r, 'above', 10);
  assert.equal(L.points.length, CURVE_POINTS);
  // Radius 0.3 of the shorter side, centre 0.55 radii above the top of the box.
  assert.ok(near1(L.center.x, 200) && near1(L.center.y, 200 - 0.55 * 60), JSON.stringify(L.center));
  assert.ok(near1(L.apex.x, 200) && near1(L.apex.y, 200 - 1.55 * 60) && near1(L.out.y, -1), JSON.stringify(L.apex));
  for (const p of L.points) assert.ok(dist(p, { x: 200, y: 300 }) > 100 + 5, 'outside the state, clear of the outline');
  assert.ok(L.points[0].x < 200 && L.points.at(-1).x > 200, 'out on the left, back in on the right');
  assert.ok(near1(L.points[0].x + L.points.at(-1).x, 400) && near1(L.points[0].y, L.points.at(-1).y), 'symmetric');
  assert.ok(L.points[8].y < L.points[0].y, 'rises first');
  const sides = { below: [200, 400 + 93], left: [100 - 93, 300], right: [300 + 93, 300] };
  for (const [side, [x, y]] of Object.entries(sides)) {
    const s = loopRoute(r, side, 10);
    assert.ok(near1(s.apex.x, x) && near1(s.apex.y, y), side + ' ' + JSON.stringify(s.apex));
  }
  // A flat rectangle: the loop keeps the minimum radius and still starts and ends outside.
  const flat = { x: 0, y: 0, w: 300, h: 60 };
  const F = loopRoute(flat, 'above', 10, 50);
  assert.ok(near1(F.apex.y, -1.55 * 50));
  for (const p of F.points) assert.ok(p.y < 0);
  assert.ok(near1(loopRoute(flat, 'above', 10).apex.y, -1.55 * 18), 'without a minimum the radius follows the box');
});

test('layoutDiagram: bend, loop, what wins, label places', () => {
  const boxes = [{ name: 'a', cells: { x: 0, y: 1, w: 2, h: 2 }, shape: 'circle' }, { name: 'b', cells: { x: 4, y: 1, w: 2, h: 2 }, shape: 'circle' }];
  const label = { w: 80, h: 30 }, ab = { from: { name: 'a' }, to: { name: 'b' } }, aa = { from: { name: 'a' }, to: { name: 'a' } };
  const L = layoutDiagram({ grid: { cols: 6, rows: 4 }, boxes, arrows: [
    { ...ab, bend: 0.25, label }, { ...ab, bend: 0.25, label, flip: true }, { ...ab, bend: 0.25, via: [{ x: 3, y: 0 }] }, { ...ab },
    { ...aa, label }, { ...aa, loop: 'below', label, flip: true }, { ...aa, loop: 'sideways', bend: 0.4, route: 'hv' },
    { from: { name: 'a' }, to: { name: 'b' }, loop: 'above' },
  ] }, { w: 1200, h: 800 });
  const [bent, flipped, via, straight, loop, below, odd, notSelf] = L.arrows;
  assert.deepEqual([bent, flipped, via, straight, loop, below, odd, notSelf].map(x => x.curved), [true, true, false, false, true, true, true, false]);
  assert.deepEqual([bent, via, straight, loop].map(x => x.points.length), [CURVE_POINTS, 3, 2, CURVE_POINTS]);
  // The chord is 800 long at y = 400; apex 200 above. The label sits beyond it, flip on the inner side.
  assert.ok(near1(bent.at.x, 600) && near1(bent.at.y, 200 - 12 - 15), JSON.stringify(bent.at));
  assert.ok(near1(flipped.at.x, 600) && near1(flipped.at.y, 200 + 12 + 15), JSON.stringify(flipped.at));
  // from = to: a loop above by default; an unknown side counts as above too; bend and route do not matter.
  assert.deepEqual([loop.loop, below.loop, odd.loop, notSelf.loop], ['above', 'below', 'above', null]);
  const a = L.boxes.get('n:a'), R = Math.max(0.3 * a.w, 0.36 * L.unit), top = a.y - 1.55 * R;
  assert.ok(near1(loop.at.x, a.x + a.w / 2) && near1(loop.at.y, top - 12 - 15), JSON.stringify(loop.at));
  assert.ok(near1(below.at.x, a.x + a.w / 2) && near1(below.at.y, a.y + a.h + 0.55 * R), 'flip: in the middle of the loop');
  assert.deepEqual(odd.points, layoutDiagram({ grid: { cols: 6, rows: 4 }, boxes, arrows: [aa] }, { w: 1200, h: 800 }).arrows[0].points);
});

test('arrowPaths on a curve: a full head along the chord, the line stops inside it', () => {
  const a = { x: 0, y: 100, w: 200, h: 200, shape: 'circle' }, b = { x: 600, y: 100, w: 200, h: 200, shape: 'circle' };
  const pts = bendRoute(a, b, 0.25, 10).points;
  const nums = d => d.match(/-?[\d.]+/g).map(Number);
  const { line, heads } = arrowPaths(pts, 'both', 24);
  assert.equal(heads.length, 2);
  const [tx, ty, x1, y1, x2, y2] = nums(heads[0]);
  const tip = pts.at(-1), base = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
  assert.ok(near1(tx, tip.x, 0.06) && near1(ty, tip.y, 0.06), 'tip at the end of the arc');
  assert.ok(near1(dist(base, tip), 24, 0.1), 'as long as on a straight arrow, although the last step of the polyline is short: ' + dist(base, tip));
  // The middle of the base lies on the arc (within a fraction of the stroke), so the head does not look kinked.
  const R = 375, O = { x: 400, y: 425 };
  assert.ok(Math.abs(dist(base, O) - R) < 0.5, String(dist(base, O) - R));
  const l = nums(line), end = { x: l.at(-2), y: l.at(-1) }, start = { x: l[0], y: l[1] };
  assert.ok(near1(dist(end, tip), 24 * 0.7, 0.2) && near1(dist(start, pts[0]), 24 * 0.7, 0.2), 'the line ends inside both heads');
  assert.ok(l.length / 2 < CURVE_POINTS, 'points under the heads are dropped');
  // Polylines keep their rule: the head follows the last segment and shrinks with it.
  const elbow = arrowPaths([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 20 }], 'end', 24);
  assert.equal(elbow.line, 'M0 0L100 0L100 11.6');
  assert.ok(elbow.heads[0].startsWith('M100 20L') && elbow.heads[0].includes(' 8L'), elbow.heads[0]);
  // A loop: the head sits at the end, on the right for a loop above.
  const loop = loopRoute({ x: 100, y: 200, w: 200, h: 200, shape: 'circle' }, 'above', 10);
  const lh = arrowPaths(loop.points, 'end', 24);
  assert.equal(lh.heads.length, 1);
  assert.ok(nums(lh.heads[0])[0] > 200);
});

// Several arrows on one side of a box (spreadArrows): the seven cases of the
// fan-out study, which cross twice each (case 3: no crossing) under the rule of 0.49.0.
const spreadCases = (() => {
  const B = (name, x, y, w, h, shape) => ({ name, text: name, cells: { x, y, w, h }, shape });
  const fan = (src, ts, extra = {}, out = true) => ts.map(t => ({ from: { name: out ? src : t }, to: { name: out ? t : src }, ...extra }));
  const report = [B('src', 0, 1.5, 3, 2), B('t0', 6, 0, 5, 1), B('t1', 6, 1.3, 5, 1), B('t2', 6, 2.6, 5, 1), B('t3', 6, 3.9, 5, 1)];
  const T = ['t0', 't1', 't2', 't3'];
  return [
    ['report', { cols: 12, rows: 5 }, report, fan('src', T)],
    ['fan-in', { cols: 12, rows: 5 }, [B('s0', 0, 0, 4, 1), B('s1', 0, 1.3, 4, 1), B('s2', 0, 2.6, 4, 1), B('s3', 0, 3.9, 4, 1), B('dst', 8, 1.5, 4, 2)],
      fan('dst', ['s0', 's1', 's2', 's3'], {}, false)],
    ['left and right', { cols: 14, rows: 5 }, [B('src', 5, 1.5, 4, 2), B('l0', 0, 0.3, 3, 1), B('l1', 0, 2.6, 3, 1), B('r0', 11, 1.2, 3, 1), B('r1', 11, 3.8, 3, 1)],
      fan('src', ['l0', 'l1', 'r0', 'r1'])],
    ['below', { cols: 12, rows: 6 }, [B('src', 4, 0, 4, 1.5), B('t0', 0, 4, 2.5, 1), B('t1', 3, 4, 2.5, 1), B('t2', 6.5, 4, 2.5, 1), B('t3', 9.5, 4, 2.5, 1)], fan('src', T)],
    ['level and offset', { cols: 12, rows: 6 }, [B('src', 0, 2, 3, 2), B('t0', 7, 0, 4, 1), B('t1', 7, 2, 4, 0.9), B('t2', 7, 3.1, 4, 0.9), B('t3', 7, 5, 4, 1)], fan('src', T)],
    ['bend', { cols: 12, rows: 5 }, report, fan('src', T, { bend: 0.15 })],
    ['labels', { cols: 12, rows: 5 }, report, fan('src', T, { label: { w: 120, h: 40 } })],
  ].map(([name, grid, boxes, arrows]) => ({ name, spec: { grid, boxes, arrows } }));
})();
function crossingPairs(L) {
  const o = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const x = (p, q, r, s) => o(p, q, r) * o(p, q, s) < 0 && o(r, s, p) * o(r, s, q) < 0;
  let n = 0;
  for (let i = 0; i < L.arrows.length; i++) for (let j = i + 1; j < L.arrows.length; j++) {
    const A = L.arrows[i].points, B = L.arrows[j].points;
    if (A.some((p, k) => k && B.some((q, m) => m && x(A[k - 1], p, B[m - 1], q)))) n++;
  }
  return n;
}
const boxOf = (L, name) => L.boxes.get('n:' + name);
// Where the first segment of a straight arrow, extended back, meets the level x (the slot).
const slotY = (a, x) => { const [p, q] = a.points; return p.y + (x - p.x) * (q.y - p.y) / (q.x - p.x); };

test('spreadArrows: the seven fan-out cases do not cross, ends spread over the edge in order', () => {
  for (const { name, spec } of spreadCases) {
    const L = layoutDiagram(spec, { w: 1680, h: 800 });
    assert.equal(crossingPairs(L), 0, name);
    assert.equal(L.arrows.length, 4, name);
    // Every arrow has its own point on the shared box.
    const shared = L.arrows.map(a => (name === 'fan-in' ? a.points.at(-1) : a.points[0]));
    assert.equal(new Set(shared.map(p => `${Math.round(p.x)},${Math.round(p.y)}`)).size, 4, name + ': four docking points');
  }
  // The report: slots at 1/5 .. 4/5 of the right edge, the top target on top.
  const L = layoutDiagram(spreadCases[0].spec, { w: 1680, h: 800 }), src = boxOf(L, 'src');
  L.arrows.forEach((a, i) => {
    assert.ok(near1(slotY(a, src.x + src.w), src.y + src.h * (i + 1) / 5, 1e-6), `slot ${i}`);
    assert.ok(near1(dist(a.points[0], { x: src.x + src.w, y: slotY(a, src.x + src.w) }), 10, 1e-6), 'one gap off the edge');
  });
  // bend keeps its arc, between the slots; labels move with their arrows.
  const bent = layoutDiagram(spreadCases[5].spec, { w: 1680, h: 800 });
  assert.ok(bent.arrows.every(a => a.curved && a.points.length === CURVE_POINTS));
  const lab = layoutDiagram(spreadCases[6].spec, { w: 1680, h: 800 });
  assert.ok(lab.arrows.every((a, i) => a.at && (!i || a.at.y > lab.arrows[i - 1].at.y)), 'labels in the order of the arrows');
});

test('spreadArrows: a side with arrows in both directions and a single arrow stay as before', () => {
  // The tour's #cycle: every box has one arrow out and one in.
  const C = (name, x, y) => ({ name, cells: { x, y, w: 3, h: 2 }, shape: 'circle' });
  const boxes = [C('sea', 0, 2), C('cloud', 4.5, 0), C('rain', 9, 2), C('river', 4.5, 4)];
  const label = { w: 120, h: 40 }, arrow = (f, t, flip = false) => ({ from: { name: f }, to: { name: t }, label, flip });
  const L = layoutDiagram({ grid: { cols: 12, rows: 6 }, boxes,
    arrows: [arrow('sea', 'cloud'), arrow('cloud', 'rain'), arrow('rain', 'river', true), arrow('river', 'sea', true)] }, { w: 1680, h: 800 });
  const pair = [['sea', 'cloud'], ['cloud', 'rain'], ['rain', 'river'], ['river', 'sea']];
  L.arrows.forEach((a, i) => {
    assert.deepEqual(a.points, route(boxOf(L, pair[i][0]), boxOf(L, pair[i][1]), 'straight', 10), 'cycle ' + i);
    assert.deepEqual(a.at, labelAt(a.points, label, { flip: i >= 2 }));
  });
  // One arrow on a side: a level one stays level, next to another single one on the same box.
  const one = layoutDiagram({ grid: { cols: 12, rows: 5 }, boxes: spreadCases[0].spec.boxes,
    arrows: [{ from: { name: 'src' }, to: { name: 't1' } }, { from: { name: 't3' }, to: { name: 't2' } }] }, { w: 1680, h: 800 });
  assert.deepEqual(one.arrows[0].points, route(boxOf(one, 'src'), boxOf(one, 't1'), 'straight', 10));
  assert.equal(one.arrows[0].points[0].y, one.arrows[0].points[1].y, 'level');
  // Two arrows to the same counterpart (a pair of bends) are not a group either.
  const two = layoutDiagram({ grid: { cols: 12, rows: 5 }, boxes: spreadCases[0].spec.boxes,
    arrows: [{ from: { name: 'src' }, to: { name: 't1' }, bend: 0.2 }, { from: { name: 'src' }, to: { name: 't1' }, bend: -0.2 }] }, { w: 1680, h: 800 });
  assert.deepEqual(two.arrows[0].points, bendRoute(boxOf(two, 'src'), boxOf(two, 't1'), 0.2, 10).points);
});

test('spreadArrows: via, route, grid points and loops are explicit, left alone and not counted', () => {
  const { boxes } = spreadCases[0].spec, size = { w: 1680, h: 800 }, grid = { cols: 12, rows: 5 };
  const to = (t, x = {}) => ({ from: { name: 'src' }, to: { name: t }, ...x });
  const L = layoutDiagram({ grid, boxes, arrows: [to('t0', { via: [{ x: 4.5, y: 0.5 }] }), to('t1', { route: 'hv' }),
    { from: { point: { x: 3, y: 2.5 } }, to: { name: 't2' } }, to('t3'), { from: { name: 'src' }, to: { name: 'src' }, loop: 'right' }] }, size);
  const r = n => boxOf(L, n), gp = (x, y) => ({ x: L.origin.x + x * L.unit, y: L.origin.y + y * L.unit });
  assert.deepEqual(L.arrows[0].points, route(r('src'), r('t0'), 'straight', 10, [gp(4.5, 0.5)]));
  assert.deepEqual(L.arrows[1].points, route(r('src'), r('t1'), 'hv', 10));
  assert.deepEqual(L.arrows[2].points[0], gp(3, 2.5), 'a grid point end stays where it is');
  // The only straight arrow left on that side has no group: as before.
  assert.deepEqual(L.arrows[3].points, route(r('src'), r('t3'), 'straight', 10));
  // Two straight ones next to an explicit one: only the two are spread, over the whole edge.
  const M = layoutDiagram({ grid, boxes, arrows: [to('t0', { via: [{ x: 4.5, y: 0.5 }] }), to('t2'), to('t3')] }, size), src = boxOf(M, 'src');
  assert.deepEqual(M.arrows[0].points, L.arrows[0].points);
  const edge = src.x + src.w;
  assert.ok(near1(slotY(M.arrows[1], edge), src.y + src.h / 3, 1e-6) && near1(slotY(M.arrows[2], edge), src.y + src.h * 2 / 3, 1e-6));
});

test('spreadArrows in the morph: arrows on one side only are spread with their side', () => {
  const { boxes } = spreadCases[0].spec, size = { w: 1680, h: 800 }, grid = { cols: 12, rows: 5 }, o = { x: 0, y: 0 };
  const to = t => ({ from: { name: 'src' }, to: { name: t } });
  const A = layoutDiagram({ grid, boxes: boxes.slice(0, 3), arrows: [to('t0'), to('t1')] }, size);
  const B = layoutDiagram({ grid, boxes, arrows: [to('t0'), to('t1'), to('t2'), to('t3')] }, size);
  for (const [X, Y, e] of [[A, B, 1], [B, A, 0]]) {
    const blend = makeDiagramBlend(X, Y, o, o);
    const at = (f, k) => f.arrows.find(x => x.key === k).points;
    for (const k of ['src>t2', 'src>t3']) assert.deepEqual(at(blend(e), k), B.arrows.find(x => x.key === k).points, `${k} at ${e} as on its slide`);
    assert.equal(crossingPairs(blend(0.5)), 0, 'no crossings on the way');
  }
  // A diagram that moves: the arrows on one side follow the offset of their side.
  const shifted = makeDiagramBlend(A, B, o, { x: 40, y: 0 })(1).arrows.find(x => x.key === 'src>t3').points;
  shifted.forEach((p, i) => assert.ok(near1(p.x, B.arrows[3].points[i].x + 40) && near1(p.y, B.arrows[3].points[i].y)));
});

test('spreadPoints: corners stay, extra points at even steps by length', () => {
  const s = spreadPoints([{ x: 0, y: 0 }, { x: 320, y: 0 }], 33);
  assert.equal(s.length, 33);
  assert.deepEqual(s.map(p => p.x), Array.from({ length: 33 }, (_, i) => i * 10));
  const e = spreadPoints([{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 100 }], 33);
  assert.equal(e.length, 33);
  assert.deepEqual([e[0], e.at(-1)], [{ x: 0, y: 0 }, { x: 300, y: 100 }]);
  assert.ok(e.some(p => p.x === 300 && p.y === 0), 'the corner is still a point');
  assert.equal(e.filter(p => p.y === 0).length, 25, 'three quarters of the length, three quarters of the points');
  assert.deepEqual(spreadPoints([{ x: 1, y: 2 }], 5), [{ x: 1, y: 2 }]);
  assert.equal(padPoints([{ x: 0, y: 0 }, { x: 8, y: 0 }], 4).length, 4, 'padPoints still serves polylines');
});

test('makeDiagramBlend: a straight arrow bends into an arc, loops stay attached', () => {
  const grid = { cols: 8, rows: 4 }, size = { w: 1600, h: 800 }, o = { x: 0, y: 0 };
  const boxes = y => [{ name: 'a', cells: { x: 0, y, w: 2, h: 2 }, shape: 'circle' }, { name: 'b', cells: { x: 6, y: 1, w: 2, h: 2 }, shape: 'circle' }];
  const ab = { from: { name: 'a' }, to: { name: 'b' } }, aa = { from: { name: 'a' }, to: { name: 'a' } }, bb = { from: { name: 'b' }, to: { name: 'b' } };
  const A = layoutDiagram({ grid, boxes: boxes(1), arrows: [ab, aa] }, size);
  const B = layoutDiagram({ grid, boxes: boxes(1), arrows: [{ ...ab, bend: 0.25 }, aa, bb] }, size);
  const blend = makeDiagramBlend(A, B, o, o), arrow = (f, k) => f.arrows.find(x => x.key === k);
  const p0 = arrow(blend(0), 'a>b').points, p1 = arrow(blend(1), 'a>b').points, pm = arrow(blend(0.5), 'a>b').points;
  assert.equal(p0.length, CURVE_POINTS);
  assert.ok(p0.every(p => p.y === 400), 'starts as the straight line');
  const step = p0.slice(1).map((p, i) => p.x - p0[i].x);
  assert.ok(Math.max(...step) - Math.min(...step) < 1e-9, 'with evenly spread points');
  assert.deepEqual(p1, B.arrows[0].points);
  const mid = pm[16], full = p1[16];
  assert.ok(near1(mid.y, (400 + full.y) / 2) && mid.y < 400 - 50, 'half bent in the middle of the morph');
  // Monotone and smooth on the way: no point overtakes its neighbour.
  assert.ok(pm.every((p, i) => !i || p.x > pm[i - 1].x));
  // A loop on one side only is routed afresh in every frame and fades in.
  const fresh = arrow(blend(0.5), 'b>b');
  assert.equal(fresh.alpha, 0.5);
  assert.deepEqual(fresh.points, B.arrows[2].points);
  // A diagram that only moves: the loop glides with its box.
  const C = layoutDiagram({ grid, boxes: boxes(2), arrows: [ab, aa] }, size);
  const move = makeDiagramBlend(A, C, o, { x: 40, y: 0 })(0.5);
  const box = move.boxes.find(x => x.key === 'n:a').rect, loop = arrow(move, 'a>a').points;
  const here = loopRoute(box, 'above', 10, 0.36 * A.unit).points;
  loop.forEach((p, i) => assert.ok(near1(p.x, here[i].x, 1e-6) && near1(p.y, here[i].y, 1e-6), 'the loop sits on the gliding box'));
});

test('checkAttrs: bend, loop, double', () => {
  assert.deepEqual(checkAttrs('box', [['name', 'q'], ['shape', 'circle'], ['double', '']]), []);
  assert.deepEqual(checkAttrs('arrow', [['from', 'a'], ['to', 'b'], ['bend', '0.25']]), []);
  assert.deepEqual(checkAttrs('arrow', [['from', 'a'], ['to', 'b'], ['bend', '-.3'], ['flip', '']]), []);
  assert.deepEqual(checkAttrs('arrow', [['from', 'q'], ['to', 'q']]), []);
  assert.deepEqual(checkAttrs('arrow', [['from', 'q'], ['to', 'q'], ['loop', 'left']]), []);
  assert.deepEqual(checkAttrs('arrow', [['from', 'q'], ['to', 'q'], ['loop', 'top']]), ['<arrow loop="top">: allowed are above, below, left, right']);
  assert.deepEqual(checkAttrs('arrow', [['from', 'a'], ['to', 'b'], ['bend', 'left']]), ['<arrow bend="left">: a number, say 0.25 (negative: to the other side)']);
  assert.deepEqual(checkAttrs('arrow', [['from', 'a'], ['to', 'b'], ['bend', '']]), ['<arrow bend="">: a number, say 0.25 (negative: to the other side)']);
  assert.deepEqual(checkAttrs('arrow', [['from', 'a'], ['to', 'b'], ['loop', 'above']]), ['<arrow loop>: a loop needs the same box in from and to']);
  assert.deepEqual(checkAttrs('arrow', [['from', '0 1'], ['to', '0 1'], ['loop', 'above']]), ['<arrow loop>: a loop needs the same box in from and to']);
  assert.deepEqual(checkAttrs('arrow', [['from', 'a'], ['to', 'b'], ['bend', '0.2'], ['via', '1 2']]), ['<arrow>: bend has no effect together with via']);
  assert.deepEqual(checkAttrs('arrow', [['from', 'q'], ['to', 'q'], ['bend', '0.2']]), ['<arrow>: bend has no effect on a loop (from and to are the same box)']);
  assert.deepEqual(checkAttrs('arrow', [['from', 'q'], ['to', 'q'], ['via', '1 2'], ['route', 'hv']]), ['<arrow>: via, route have no effect on a loop (from and to are the same box)']);
  assert.deepEqual(checkAttrs('arrow', [['from', 'a'], ['to', 'b'], ['bent', '0.2']]), ['<arrow>: unknown attribute bent (did you mean bend?)']);
  assert.deepEqual(checkAttrs('box', [['doubel', '']]), ['<box>: unknown attribute doubel (did you mean double?)']);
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

test('pickLocale: page lang, English without one or with an invalid one', () => {
  assert.equal(DEFAULT_LOCALE, 'en');
  for (const v of [undefined, null, '', '  ']) assert.equal(pickLocale(v), 'en');
  assert.equal(pickLocale('not a tag!'), 'en');
  assert.equal(pickLocale('de'), 'de');
  assert.equal(pickLocale(' de-at '), 'de-AT');
  assert.equal(formatNumber(1234.5, { step: 0.1, grouping: true, locale: pickLocale('') }), '1,234.5');
  assert.equal(formatNumber(1234.5, { step: 0.1, grouping: true, locale: pickLocale('de') }), '1.234,5');
});

test('decimals and formatCell', () => {
  assert.equal(decimals([1, 2.5, 3.25]), 2);
  assert.equal(decimals([1, 2, null]), 0);
  assert.equal(decimals([0.1 + 0.2]), 1);
  assert.equal(decimals([Math.PI]), 3);
  assert.equal(formatCell(2.5, { numeric: true, digits: 2 }), '2.50');
  assert.equal(formatCell(2.5, { numeric: true, digits: 2, locale: 'de' }), '2,50');
  assert.equal(formatCell(12345, { numeric: true, digits: 0 }), '12,345');
  assert.equal(formatCell(12345, { numeric: true, digits: 0, locale: 'de' }), '12.345');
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
  assert.deepEqual(T.rows.map(r => r.cells), [['C', '20.25'], ['A', '12.50']]);
  assert.deepEqual(buildTable(TT, { ...spec, locale: 'de' }).rows.map(r => r.cells), [['C', '20,25'], ['A', '12,50']], 'lang="de"');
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
  assert.deepEqual(hexToRgb('#0f8f80'), [15, 143, 128]);
  assert.deepEqual(hexToRgb('fff'), [255, 255, 255]);
  const p = parsePalette(' #ffffff 3, #22262b, nonsense, #0f8f80 0 ');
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
  const grey = parsePalette('#ffffff, #808080, #22262b');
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
  const pal = parsePalette('#ffffff 3, #737373 2, #111111 2, #e0321a 1');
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
  assert.deepEqual(checkAttrs('slide', [['layuot', 'split']]), ['<slide>: unknown attribute layuot (did you mean layout?)']);
  assert.deepEqual(checkAttrs('slide', [['layout', 'splt']]), ['<slide layout="splt">: allowed are full, split']);
  assert.deepEqual(checkAttrs('arrow', [['colour', 'x']]), ['<arrow>: unknown attribute colour']);
  assert.deepEqual(checkAttrs('scatter', [['x-lable', 'a']]), ['<scatter>: unknown attribute x-lable (did you mean x-label?)']);
  assert.deepEqual(checkAttrs('p', [['whatever', '1']]), [], 'plain HTML is not checked');
  assert.deepEqual(checkAttrs('slide', [['type', 'chapter']]), []);
  assert.deepEqual(checkAttrs('deck', [['texture', 'folds']]), ['<deck>: texture no longer exists, the texture is now set per slide: <slide texture>']);
  assert.equal(closest('slied', ['slide', 'deck']), 'slide');
  assert.equal(closest('banana', ['slide', 'deck']), null);
});

// Blocks: each case was seen wrong in the browser (slate, dark): the
// statement upright, the end mark before the last words, the title bold or
// italic where it should not be, the block split by the parser, no block look.
const bT = s => ({ text: s }), bE = (tag, extra = {}) => ({ tag, ...extra });
const block = (kind, kids, tag = 'div') => checkBlock({ tag, classes: kind.split(' '), kids });
test('checkBlock: the correct forms stay quiet (title, note, body; run-in proof; list; display formula; lemma theorem)', () => {
  assert.deepEqual(block('theorem', [bT('\n  '), bE('b'), bT(' (Emptiness)\n  '), bE('p'), bT('\n')]), []);
  assert.deepEqual(block('proof', [bE('b'), bT(' By induction on '), bE('tex'), bT('.')]), []);
  assert.deepEqual(block('proof', [bE('b'), bE('ul')]), []);
  assert.deepEqual(block('proof', [bE('b'), bE('tex', { block: true })]), []);
  assert.deepEqual(block('lemma theorem', [bE('b'), bE('p')]), []);
  assert.deepEqual(block('definition', [bE('b'), bT(' Example: a word.')]), []);
  assert.deepEqual(checkBlock({ tag: 'p', classes: ['muted'], kids: [bT('x')] }), []);
});
test('checkBlock: a theorem whose statement is bare text (not set in italic)', () => {
  assert.match(block('theorem', [bE('b'), bT(' (Name) Every automaton has a minimal one.')]).join(), /bare text, so it is not set in italic/);
  assert.match(block('theorem', [bT('Every automaton has a minimal one.')]).join(), /bare text/);
  assert.deepEqual(block('definition', [bE('b'), bT(' A word.')]), [], 'a definition is upright anyway');
});
test('checkBlock: text after the last <p> of a proof lands after the end mark; in a theorem it is upright', () => {
  assert.match(block('proof', [bE('b'), bE('p'), bT(' Done.')]).join(), /after the end mark/);
  assert.match(block('theorem', [bE('b'), bE('p'), bT(' And more.')]).join(), /not set in italic/);
});
test('checkBlock: a proof title in <strong> stays bold and upright', () => {
  assert.match(block('proof', [bE('strong'), bE('p')]).join(), /<strong>; only a leading <b>/);
  assert.deepEqual(block('theorem', [bE('strong'), bE('p')]), [], 'bold either way in a theorem');
});
test('checkBlock: a title <b> inside a <p> (proof: bold, theorem: italic)', () => {
  assert.match(block('proof', [bE('p', { lead: 'b' })]).join(), /stays bold and upright/);
  assert.match(block('theorem', [bE('p', { lead: 'b' }), bE('p')]).join(), /inside a <p>, so it turns italic/);
  assert.deepEqual(block('proof', [bE('p', { lead: 'i' })]), []);
});
test('checkBlock: a heading as the title loses the title look', () => {
  assert.match(block('theorem', [bE('h3'), bE('p')]).join(), /the title is an <h3>/);
});
test('checkBlock: <p class="theorem"> is split by the parser', () => {
  assert.match(block('theorem', [bE('b')], 'p').join(), /a block must be a <div>/);
});
test('checkBlock: look-alike classes and typos are no block', () => {
  assert.match(block('lemma', [bE('b'), bE('p')]).join(), /class="lemma">: no such block.*use class="theorem"/);
  assert.match(block('remark', [bE('b'), bE('p')]).join(), /use class="definition"/);
  assert.match(block('theorm', [bE('b'), bE('p')]).join(), /use class="theorem"/);
  assert.deepEqual(block('muted', [bT('x')]), []);
  assert.deepEqual(block('glass', [bE('p')]), []);
});

// Panels over pictures (0.49.0): frost is gone, the old variables are not
// read, glass is an effect over a picture.
const panel = (o) => checkPanel({ tag: 'div', ...o });
test('checkPanel: class="frost" points to smoke, milk and glass', () => {
  assert.match(panel({ classes: ['frost'], full: true }).join(), /frost is gone \(0\.49\.0\).*class="smoke".*class="milk".*class="glass" is the clear effect/);
  for (const c of ['smoke', 'milk', 'glass']) assert.deepEqual(panel({ classes: [c], full: true }), [], c);
});
test('checkPanel: the old inline variables are no longer read', () => {
  const w = panel({ classes: ['smoke'], full: true,
    style: '--ax-smoke: 30%; --ax-milk-blur: 3px; --ax-frost: 1%; --ax-glass: 5%; color: var(--ax-milk-accent); background: var(--ax-glass-grain), var(--ax-glass-clear)' });
  assert.equal(w.length, 7, w.join('\n'));
  assert.match(w[0], /<div style>: --ax-smoke is no longer read/);
  assert.ok(w.some(m => /--ax-milk-accent is gone .*use --ax-panel-accent/.test(m)));
  assert.ok(w.some(m => /--ax-glass-grain is gone .*use --ax-grain/.test(m)) && w.some(m => /--ax-glass-clear .*use --ax-clear/.test(m)));
  // The skin glass owns --ax-glass-* now; its names, and reading the new ones, are fine.
  assert.deepEqual(panel({ style: 'background: var(--ax-glass-card); color: var(--ax-panel-milk-tint); border-color: var(--ax-accent)', full: true }), []);
  assert.match(panel({ style: '--ax-panel-smoke-density: 40%', full: true }).join(), /--ax-panel-smoke-density belongs to the skin, not to one panel/);
});
test('checkPanel: glass on a slide without a picture is flagged, over a picture it is not', () => {
  assert.deepEqual(panel({ classes: ['glass'] }), [`<div class="glass">: glass is an effect over a picture; without one it takes the slide's text colours and no halo; text belongs on smoke or milk`]);
  assert.deepEqual(panel({ classes: ['glass'], full: true }), [], 'layout="full": the picture is the slide');
  assert.deepEqual(panel({ classes: ['glass'], picture: true }), [], 'an <img>, <video>, <demo> or texture on the slide');
  assert.deepEqual(panel({ classes: ['smoke'] }), [], 'smoke and milk may stand anywhere');
});

test('checkAttrs: <slide type> takes title, chapter, quote; <slide texture> a picture path', () => {
  for (const t of ['title', 'chapter', 'quote']) assert.deepEqual(checkAttrs('slide', [['type', t]]), [], `type="${t}"`);
  assert.deepEqual(checkAttrs('slide', [['type', 'section']]), ['<slide type="section">: allowed are title, chapter, quote']);
  assert.deepEqual(checkAttrs('slide', [['texture', 'red']]),
    ['<slide texture="red">: give the path of a picture, such as assets/ground.jpg']);
  for (const v of ['accent', 'neutral', '']) {
    assert.match(checkAttrs('slide', [['texture', v]])[0], /is now <slide type="chapter">/, `texture="${v}"`);
  }
  for (const v of ['none', 'assets/x.jpg']) assert.deepEqual(checkAttrs('slide', [['texture', v]]), [], `texture="${v}"`);
});

test('slide types: slideType, isBare', () => {
  const el = attrs => ({ getAttribute: n => (n in attrs ? attrs[n] : null), hasAttribute: n => n in attrs });
  assert.equal(slideType(el({ type: 'quote' })), 'quote');
  assert.equal(slideType(el({ type: 'other' })), null);
  assert.equal(isBare(el({ type: 'chapter' })), true);
  assert.equal(isBare(el({ bare: '' })), true);
  assert.equal(isBare(el({})), false);
  assert.equal(isBare(null), false);
});

test('extendTags: effect modules add tags, attributes and value lists', () => {
  assert.deepEqual(checkAttrs('slide', [['sound', 'assets/a.mp3']]), []);
  assert.deepEqual(checkAttrs('deck', [['fx', 'halloween']]), []);
  assert.equal(TAGS.probetag, undefined);
  extendTags('probetag', ['spokes'], { mode: ['a', 'b'] });
  assert.deepEqual(checkAttrs('probetag', [['spokes', '8'], ['mode', 'a']]), []);
  assert.deepEqual(checkAttrs('probetag', [['mode', 'c']]), ['<probetag mode="c">: allowed are a, b']);
  assert.deepEqual(checkAttrs('probetag', [['spoke', '8']]), ['<probetag>: unknown attribute spoke (did you mean spokes?)']);
  extendTags('slide', ['probeattr']);
  extendTags('slide', ['probeattr']);
  assert.equal(TAGS.slide.filter(a => a === 'probeattr').length, 1, 'no duplicates');
  assert.deepEqual(checkAttrs('slide', [['probeattr', '2'], ['layout', 'full']]), []);
  delete TAGS.probetag;
  TAGS.slide.splice(TAGS.slide.indexOf('probeattr'), 1);
});

test('parseFontSources: paths with bold, italic or a weight; typos are reported', () => {
  assert.deepEqual(parseFontSources('assets/fonts/a.woff2, assets/fonts/b.woff2 bold,  c.otf bold italic , d.ttf 300'), { faces: [
    { src: 'assets/fonts/a.woff2', weight: '400', style: 'normal' },
    { src: 'assets/fonts/b.woff2', weight: '700', style: 'normal' },
    { src: 'c.otf', weight: '700', style: 'italic' },
    { src: 'd.ttf', weight: '300', style: 'normal' },
  ], problems: [] });
  assert.deepEqual(parseFontSources(null), { faces: [], problems: [] });
  assert.deepEqual(parseFontSources('a.woff2 fett').problems, ['sans-src: unknown term "fett" at a.woff2, allowed are bold, italic or 100 to 900']);
  assert.deepEqual(checkAttrs('deck', [['sans-src', 'a.woff2']]), []);
});

test('parseSceneParams: name and number pairs over the known parameters; typos are reported', () => {
  const known = { cell: 600, angle: 0.45, quarter: 0 };
  assert.deepEqual(parseSceneParams(' cell 400,angle -0.3 ,, quarter .15', known), { params: { cell: 400, angle: -0.3, quarter: 0.15 }, problems: [] });
  assert.deepEqual(parseSceneParams(null, known), { params: {}, problems: [] });
  assert.deepEqual(parseSceneParams('zelle 5, cell, angle x, quarter 1 2', known).problems, [
    'texture-params: unknown parameter "zelle", allowed are cell, angle, quarter',
    'texture-params: "cell" is not a pair of name and number',
    'texture-params: "angle x" is not a pair of name and number',
    'texture-params: "quarter 1 2" is not a pair of name and number',
  ]);
  assert.deepEqual(checkAttrs('deck', [['texture-params', 'cell 400']]), []);
});

test('parseSceneParams: kind takes a pattern name, a CSS string is unquoted, the source names the origin', () => {
  assert.deepEqual(parseSceneParams('"kind rings, cell 120"', SCENE, { source: '--ax-texture-params' }), { params: { kind: 'rings', cell: 120 }, problems: [] });
  assert.deepEqual(parseSceneParams("'kind css'", SCENE).params, { kind: 'css' });
  assert.deepEqual(parseSceneParams('kind 3, kind waves', SCENE, { source: '--ax-texture-params' }).problems, [
    '--ax-texture-params: "kind 3": kind is one of ' + KINDS.join(', ') + ', or a kind installed in engine/extras/textures/',
    '--ax-texture-params: "kind waves": kind is one of ' + KINDS.join(', ') + ', or a kind installed in engine/extras/textures/',
  ]);
  assert.match(parseSceneParams('cel 5', SCENE, { source: '--ax-texture-params' }).problems[0], /^--ax-texture-params: unknown parameter "cel"/);
  // window: run (default) or slide, the windows of kind css
  assert.deepEqual(parseSceneParams('"kind css, window slide"', SCENE).params, { kind: 'css', window: 'slide' });
  assert.equal(SCENE.window, 'run');
  assert.deepEqual(parseSceneParams('window 2, window page', SCENE, { source: '--ax-texture-params' }).problems, [
    '--ax-texture-params: "window 2": window is one of ' + WINDOWS.join(', '),
    '--ax-texture-params: "window page": window is one of ' + WINDOWS.join(', '),
  ]);
});

test('textureWindows: runs of one colour, or one window per slide that meets its neighbours mid-gap', () => {
  // slides 1920 wide, 40 px gap, 100 px bleed: spacing 2160
  const xs = [0, 2160, 4320, 6480, 8640];
  const W = (ramps, o) => textureWindows(ramps, xs, { bleed: 100, ...o }).map(w => [w.x0, w.x1, w.ramp, w.first, w.last]);
  // a run of two accent slides, a neutral one, a plain slide, an accent one
  assert.deepEqual(W([0, 0, 1, -1, 0]), [[-100, 4180, 0, 0, 1], [4220, 6340, 1, 2, 2], [8540, 10660, 0, 4, 4]]);
  // per slide: half the space between slides inside a run, the bleed at its ends
  assert.deepEqual(W([0, 0, 0, -1, 0], { perSlide: true }), [[-100, 2040, 0, 0, 0], [2040, 4200, 0, 1, 1], [4200, 6340, 0, 2, 2], [8540, 10660, 0, 4, 4]]);
  // a slide without a pose (added in ?edit) ends a run and gets no window
  assert.deepEqual(textureWindows([0, 0, 0], [0, null, 4320], { bleed: 0 }).map(w => [w.x0, w.x1, w.first]), [[0, 1920, 0], [4320, 6240, 2]]);
  assert.deepEqual(textureWindows([], [], {}), []);
  // column flow: the same along y, slides 1080 high (gap 0, 4:3 bleed 180: spacing 1440)
  const ys = [0, 1440, 2880];
  assert.deepEqual(textureWindows([0, 0, -1], ys, { bleed: 180, width: 1080 }).map(w => [w.x0, w.x1, w.first, w.last]), [[-180, 2700, 0, 1]]);
  assert.deepEqual(textureWindows([0, 0, -1], ys, { bleed: 180, width: 1080, perSlide: true }).map(w => [w.x0, w.x1]), [[-180, 1260], [1260, 2700]]);
});

test("resolveScene: engine, kind defaults, skin, deck; a deck with another kind drops the skin's values", () => {
  assert.deepEqual(resolveScene(), { ...SCENE, ...KIND_SCENE.pleats });
  assert.equal(resolveScene().kind, 'pleats');
  // skin values over the defaults, the deck's over the skin's
  const r = resolveScene({ cell: 300, warp: 0.4 }, { cell: 500 });
  assert.equal(r.cell, 500); assert.equal(r.warp, 0.4); assert.equal(r.kind, 'pleats');
  // a kind starts from its own defaults; the skin's values on top
  const k = resolveScene({ kind: 'rings', fold: 0.2 });
  assert.equal(k.kind, 'rings'); assert.equal(k.cell, KIND_SCENE.rings.cell); assert.equal(k.fold, 0.2);
  // the deck keeps the skin's pattern and tunes it ...
  assert.equal(resolveScene({ kind: 'rings', fold: 0.2 }, { cell: 90 }).fold, 0.2);
  assert.equal(resolveScene({ kind: 'rings', fold: 0.2 }, { kind: 'rings' }).fold, 0.2);
  // ... or names another and starts clean
  const d = resolveScene({ kind: 'rings', fold: 0.2, cell: 99 }, { kind: 'dots' });
  assert.equal(d.kind, 'dots'); assert.equal(d.cell, KIND_SCENE.dots.cell); assert.equal(d.fold, SCENE.fold);
  assert.equal(resolveScene({ cell: 99 }, { kind: 'pleats' }).cell, 99, "pleats is the skin's kind when it names none");
});

test('scene tables: every kind has defaults and uses, all of known parameters', () => {
  assert.deepEqual(Object.keys(KIND_SCENE), KINDS);
  assert.deepEqual(Object.keys(KIND_USES), KINDS);
  for (const k of KINDS) {
    for (const n of [...Object.keys(KIND_SCENE[k]), ...KIND_USES[k]]) assert.ok(n in SCENE && n !== 'kind', `${k}: ${n}`);
    for (const [n, v] of Object.entries(KIND_SCENE[k])) assert.equal(typeof v, 'number', `${k}: ${n}`);
  }
  for (const [n, v] of Object.entries(SCENE)) assert.ok(n === 'kind' ? v === 'pleats' : n === 'window' ? WINDOWS.includes(v) : Number.isFinite(v), n);
});

test('scene: kinds of the extras (sceneKinds names them, registerKind adds them)', () => {
  assert.deepEqual(sceneKinds('"kind waves, cell 3, crest 0.5"'), ['waves']);
  assert.deepEqual(sceneKinds('kind rings, cell 3'), [], 'built in');
  assert.deepEqual(sceneKinds('kind Waves'), [], 'not a name');
  assert.deepEqual(sceneKinds(''), []);
  // Before: the parameter of the extra kind is unknown.
  assert.match(parseSceneParams('kind waves, crest 0.5', SCENE).problems.join(), /unknown parameter "crest"/);
  const n = KINDS.length;
  assert.equal(registerKind('waves', { params: { crest: 0.5, kind: 3 }, defaults: { cell: 80 }, uses: ['cell', 'crest'] }), n);
  assert.equal(KINDS[n], 'waves');
  assert.equal(n, BUILTIN_KINDS, 'extras come after the built-in kinds');
  assert.equal(SCENE.crest, 0.5);
  assert.equal(SCENE.kind, 'pleats', 'a parameter may not replace kind');
  assert.equal(registerKind('waves', {}), n, 'twice: left alone');
  assert.deepEqual(parseSceneParams('kind waves, crest 0.7', SCENE), { params: { kind: 'waves', crest: 0.7 }, problems: [] });
  assert.equal(resolveScene({ kind: 'waves' }).cell, 80);
  assert.deepEqual(sceneKinds('kind waves'), []);
  // Leave the tables as they were for the other tests.
  KINDS.pop(); delete KIND_SCENE.waves; delete KIND_USES.waves; delete SCENE.crest;
});

const { SHIPPED_KINDS } = await import('../engine/core/scene.js');
const SHIPPED_MODS = Object.fromEntries(await Promise.all(SHIPPED_KINDS.map(async n => [n, (await import(`../engine/textures/${n}.js`)).default])));
test('scene: motion, sway and overlay; the shipped kinds (engine/textures/) match their list and parse', () => {
  assert.equal(SCENE.motion, 0, 'still by default');
  assert.equal(SCENE.overlay, 0);
  assert.ok(SCENE.sway > 0);
  assert.deepEqual(parseSceneParams('motion 1, sway 0, overlay 1', SCENE), { params: { motion: 1, sway: 0, overlay: 1 }, problems: [] });
  const files = readDir(new URL('../engine/textures/', import.meta.url)).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).sort();
  assert.deepEqual([...SHIPPED_KINDS].sort(), files, 'SHIPPED_KINDS in core/scene.js lists engine/textures/*.js');
  for (const name of SHIPPED_KINDS) {
    assert.ok(!KINDS.slice(0, BUILTIN_KINDS).includes(name), `${name}: not a built-in name`);
    assert.deepEqual(sceneKinds(`kind ${name}`), [name], `${name}: loaded by name`);
    const mod = SHIPPED_MODS[name];
    assert.equal(typeof mod.glsl, 'string', `${name}: glsl`);
    if (mod.paint) assert.match(mod.glsl, new RegExp(`vec3 paint_${name.replace(/-/g, '_')}\\(vec2 w, int k\\)`), `${name}: paint_ function`);
    else assert.match(mod.glsl, new RegExp(`float relief_${name.replace(/-/g, '_')}\\(`), `${name}: relief_ function`);
    for (const [k, v] of Object.entries(mod.params || {})) assert.ok(Number.isFinite(v) && !(k in SCENE), `${name}: own parameter ${k}`);
    for (const k of Object.keys(mod.defaults || {})) assert.ok(k in SCENE, `${name}: default ${k} is an engine parameter`);
  }
  // The aurora skin's scene parses once its kind is in.
  const n = KINDS.length, before = { ...SCENE };
  registerKind('aurora', SHIPPED_MODS.aurora);
  const css = readFile0(new URL('../engine/skins/aurora.css', import.meta.url), 'utf8');
  const text = css.match(/--ax-texture-params:\s*("[^"]*")/)[1];
  const got = parseSceneParams(text, SCENE);
  assert.deepEqual(got.problems, []);
  assert.equal(got.params.kind, 'aurora');
  assert.equal(resolveScene(got.params).bulge, 0, 'aurora: a straight edge');
  KINDS.length = n; delete KIND_SCENE.aurora; delete KIND_USES.aurora;
  for (const k of Object.keys(SCENE)) if (!(k in before)) delete SCENE[k];
});

// --- <bars> and <pie> ------------------------------------------------------

test('chart attributes: lists, greedy column names, err pairs, values', () => {
  assert.deepEqual(splitList('#6fe3d2, rgb(1, 2, 3) ,#629e98'), ['#6fe3d2', 'rgb(1, 2, 3)', '#629e98']);
  const cols = ['thema', 'sehr wichtig', 'wichtig', 'weniger wichtig', 'unwichtig'];
  assert.deepEqual(splitColumns('sehr wichtig wichtig weniger wichtig unwichtig', cols).cols, ['sehr wichtig', 'wichtig', 'weniger wichtig', 'unwichtig']);
  assert.deepEqual(splitColumns('wichtig, unwichtig', cols), { cols: ['wichtig', 'unwichtig'], unknown: [] });
  assert.deepEqual(splitColumns('wichtig egal', cols), { cols: ['wichtig'], unknown: ['egal'] });
  assert.deepEqual(parseErr('a_lo a_hi, b_lo b_hi', ['a_lo', 'a_hi', 'b_lo', 'b_hi']).pairs, [['a_lo', 'a_hi'], ['b_lo', 'b_hi']]);
  assert.equal(parseErr('a_lo', ['a_lo']).problems.length, 1);
  assert.equal(parseValues('off'), null);
  assert.equal(parseValues('1'), 1);
  assert.equal(parseValues(''), 'auto');
  assert.equal(formatPercent(0.214), '21 %');
  assert.equal(fillCenter('{sum} Befragte', 1284, 0, 'de'), '1284 Befragte');
});

test('textOn: light text where it reads, else the stronger one', () => {
  const white = [255, 255, 255], ink = [34, 38, 43];
  assert.deepEqual(textOn([10, 107, 96], white, ink), white, 'white on the dark teal accent');
  assert.deepEqual(textOn([111, 227, 210], white, [85, 89, 95]), [85, 89, 95], 'dark on light teal');
  assert.ok(contrast(white, ink) > 14);
});

test('arcs: slice, ring, bounds, nearest angle', () => {
  assert.equal(arcPath(0, 0, 0, 100, 0, Math.PI / 2), 'M0,-100A100,100 0 0 1 100,0L0,0Z');
  assert.equal((arcPath(0, 0, 50, 100, 0, TAU).match(/M/g) || []).length, 2, 'a full ring has two circles');
  assert.equal(arcPath(0, 0, 0, 100, 1, 1), '');
  const full = sectorBounds(0, TAU);
  assert.deepEqual([full.x0, full.x1, full.y0, full.y1].map(v => Math.round(v * 1e9) / 1e9), [-1, 1, -1, 1]);
  const half = sectorBounds(-Math.PI / 2, Math.PI);
  assert.ok(Math.abs(half.y0 + 1) < 1e-9 && Math.abs(half.y1) < 1e-9 && Math.abs(half.x0 + 1) < 1e-9);
  assert.ok(Math.abs(nearAngle(3 * Math.PI / 2, 0) + Math.PI / 2) < 1e-9);
});

const W = tableFromCSV(['weg,2020,2025', 'Auto,448,385', 'Bahn,366,372', 'Rad,165,270', 'Fuß,201,116', 'Homeoffice,0,141'].join('\n'));
const L5 = tableFromCSV(['thema,sehr,mittel,wenig,lo,hi', 'Natur,46,35,19,40,50', 'Ruhe,38,37,25,30,44', 'Sport,21,34,45,15,25'].join('\n'));
const THEME = { fg: [255, 255, 255], bg: [85, 89, 95], muted: [201, 207, 210], faint: [123, 129, 135], line: [255, 255, 255],
  accent: [111, 227, 210], series: [[111, 227, 210], [98, 158, 152], [201, 207, 210], [154, 161, 166], [123, 128, 134]] };
const bspec = (o = {}) => ({ label: 'weg', mode: 'value', series: ['2025'], sort: null, where: [], highlight: [], values: 'auto',
  err: [], range: null, xLabel: null, orient: 'h', legend: true, ...o });
const BOX = { w: 1600, h: 800 };
const O = { x: 0, y: 0 };
const still = L => makeBarsBlend(L, L, O, O)(1);
const visible = f => f.prims.filter(p => p.alpha > 0.002 && p.t === 'rect').map(p => [p.x, p.y, p.w, p.h].map(v => Math.round(v * 10) / 10).join(',')).sort();

test('layoutBars: sorted descending, bars from 0 inside the plot, numbers and title', () => {
  const L = resolveBars(layoutBars(W, bspec(), BOX), THEME);
  assert.deepEqual(L.bars.map(b => b.row), ['Auto', 'Bahn', 'Rad', 'Homeoffice', 'Fuß']);
  assert.equal(L.axis.domain[0], 0);
  assert.ok(L.axis.domain[1] >= 385);
  assert.equal(L.axis.title, '2025');
  assert.equal(L.digits, 0);
  const f = still(L);
  for (const p of f.prims.filter(p => p.t === 'rect')) {
    assert.ok(p.x >= L.plot.x - 0.01 && p.x + p.w <= L.plot.x + L.plot.w + 0.01 && p.y >= L.plot.y && p.y + p.h <= L.plot.y + L.plot.h);
  }
  assert.ok(f.prims.some(p => p.t === 'text' && p.text === '385'));
  assert.deepEqual(L.bars[0].rgb, THEME.series[0]);
});

test('axis colour: --ax-axis for the baseline of bars, --ax-line without it', () => {
  const lines = theme => still(resolveBars(layoutBars(W, bspec(), BOX), theme)).prims.filter(p => p.t === 'line' && p.w === 2);
  assert.ok(lines(THEME).length && lines(THEME).every(p => p.rgb === THEME.line), 'unset: the line colour');
  const axis = [75, 75, 75];
  assert.ok(lines({ ...THEME, axis }).every(p => p.rgb === axis), 'set by the skin: the axis colour');
  assert.ok(lines({ ...THEME, axis }).length, 'the baseline is there');
});

test('layoutBars: where, sort by column, highlight colours, values off, vertical', () => {
  const L = resolveBars(layoutBars(W, bspec({ where: parseWhere('2020 > 0'), sort: 'weg', highlight: ['Rad'], values: null }), BOX), THEME);
  assert.deepEqual(L.bars.map(b => b.row), ['Auto', 'Bahn', 'Fuß', 'Rad'], 'text column sorts ascending, Homeoffice filtered');
  assert.deepEqual(L.bars.find(b => b.row === 'Rad').rgb, THEME.accent);
  assert.deepEqual(L.bars.find(b => b.row === 'Auto').rgb, THEME.faint);
  assert.ok(L.names.find(n => n.key === 'Rad').size > 1);
  assert.ok(!still(L).prims.some(p => p.t === 'text' && p.text === '270'), 'values off');
  const V = resolveBars(layoutBars(W, bspec({ orient: 'v' }), BOX), THEME);
  const r = still(V).prims.filter(p => p.t === 'rect');
  assert.ok(r[0].h > r[1].h && r[0].x < r[1].x, 'tallest bar left');
  assert.ok(Math.abs(r[0].y + r[0].h - (V.plot.y + V.plot.h)) < 0.01, 'bars stand on the base');
  assert.throws(() => layoutBars(W, bspec({ sort: 'nix' }), BOX), /nix/);
  assert.throws(() => layoutBars(W, bspec({ series: ['2030'] }), BOX), /2030/);
});

test('layoutBars: stacked segments sum up, grouped bars outline the second series, error bars', () => {
  const S = resolveBars(layoutBars(L5, bspec({ label: 'thema', mode: 'stack', series: ['sehr', 'mittel', 'wenig'] }), BOX), THEME);
  assert.deepEqual(S.bars.filter(b => b.row === 'Ruhe').map(b => [b.v0, b.v1]), [[0, 38], [38, 75], [75, 100]]);
  assert.equal(S.axis.domain[1], 100);
  assert.deepEqual(S.legend.map(l => l.col), ['sehr', 'mittel', 'wenig']);
  assert.deepEqual(S.bars[1].rgb, THEME.series[1], 'colour by column');
  const G = resolveBars(layoutBars(L5, bspec({ label: 'thema', mode: 'group', series: ['sehr', 'mittel'], err: [['lo', 'hi']] }), BOX), THEME);
  assert.deepEqual(G.bars.map(b => b.outline), [false, true, false, true, false, true]);
  assert.equal(G.errs.length, 3);
  assert.equal(G.errs[0].lo, 40);
  const f = still(G);
  assert.ok(f.prims.some(p => p.t === 'rect' && p.fill === 0), 'an outlined bar');
  assert.equal(f.prims.filter(p => p.t === 'line' && p.w === 2.5).length, 9, 'three error bars with two caps each');
});

test('layoutBars: range= keeps 0 in the domain, bars stay inside the plot; spec warns', () => {
  for (const [range, domain] of [[[50, 100], [0, 100]], [[-100, -50], [-100, 0]], [[0, 500], [0, 500]], [[500, 0], [0, 500]]]) {
    const L = resolveBars(layoutBars(W, bspec({ range }), BOX), THEME);
    assert.deepEqual(L.axis.domain, domain, String(range));
    for (const p of still(L).prims.filter(p => p.t === 'rect')) {
      assert.ok(p.x >= L.plot.x - 0.01, 'bar starts inside the plot: ' + range);
    }
  }
  const el = attrs => ({ getAttribute: n => attrs[n] ?? null, hasAttribute: n => n in attrs });
  const warned = r => BARS.spec(el({ value: '2025', range: r }), W).problems.some(p => /leaves out 0/.test(p));
  assert.ok(warned('50 100') && warned('-100 -50'));
  assert.ok(!warned('0 100') && !warned('-10 10'));
});

test('layoutBars: negative values grow from 0, crowded names are thinned, highlighted ones stay', () => {
  const N = tableFromCSV(['k,v', 'a,3', 'b,-2'].join('\n'));
  const L = layoutBars(N, bspec({ label: 'k', series: ['v'] }), BOX);
  assert.deepEqual(L.axis.domain, [-2, 3]);
  assert.deepEqual(L.bars.map(b => [b.v0, b.v1]), [[0, 3], [0, -2]]);
  const years = tableFromCSV(['k,v', ...Array.from({ length: 40 }, (_, i) => `${1980 + i},${i}`)].join('\n'));
  const V = layoutBars(years, bspec({ label: 'k', series: ['v'], orient: 'v', sort: 'none', highlight: ['1981'] }), BOX);
  assert.ok(V.names.length < 40 && V.names.length > 5, 'thinned: ' + V.names.length);
  assert.ok(V.names.some(n => n.text === '1981'), 'highlighted name kept');
  assert.equal(V.names[0].text, '1980');
  const few = layoutBars(W, bspec({ orient: 'v' }), BOX);
  assert.equal(few.names.length, 5, 'nothing thinned with five bars');
  // The number of a negative bar sits beyond its error bar, not on it, and
  // the plot leaves room for it on the left.
  const E = tableFromCSV(['k,v,lo,hi', 'a,0.3,0.2,0.4', 'b,-0.1,-0.2,-0.05'].join('\n'));
  const LE = resolveBars(layoutBars(E, bspec({ label: 'k', series: ['v'], err: [['lo', 'hi']] }), BOX), THEME);
  const f = still(LE), pos = v => LE.axis.p0 + (v - LE.axis.domain[0]) / (LE.axis.domain[1] - LE.axis.domain[0]) * (LE.axis.p1 - LE.axis.p0);
  const neg = f.prims.find(p => p.t === 'text' && p.anchor === 'end' && p.text.startsWith('-0'));
  assert.ok(neg && neg.x < pos(-0.2), 'number left of the error bar end');
  const nameB = f.prims.find(p => p.t === 'text' && p.text === 'b');
  assert.ok(nameB.x < neg.x - LE.fs, 'name left of the number');
  const fromZero = layoutBars(E, bspec({ label: 'k', series: ['v'], range: [0, 0.4] }), BOX);
  assert.ok(LE.plot.x > fromZero.plot.x + LE.fs, 'left margin grows with values below 0');
});

test('makeBarsBlend: ends match the still charts, values count, the scale moves', () => {
  const A = resolveBars(layoutBars(W, bspec(), BOX), THEME);
  const B = resolveBars(layoutBars(W, bspec({ series: ['2020'], where: parseWhere('2020 > 0'), highlight: ['Rad'] }), BOX), THEME);
  assert.ok(barsMorphable(A, B));
  assert.ok(!barsMorphable(A, resolveBars(layoutBars(W, bspec({ orient: 'v' }), BOX), THEME)));
  const blend = makeBarsBlend(A, B, O, O);
  assert.deepEqual(visible(blend(0)), visible(still(A)));
  assert.deepEqual(visible(blend(1)), visible(still(B)));
  const mid = blend(0.5).prims.filter(p => p.t === 'text').map(p => p.text);
  assert.ok(mid.includes('417'), 'Auto counts from 385 to 448');
  assert.ok(blend(0.5).prims.some(p => p.t === 'rect' && p.alpha > 0 && p.alpha < 1), 'Homeoffice fades out');
});

const pspec = (o = {}) => ({ label: 'weg', value: '2025', where: [], highlight: [], labels: true, center: null, ...o });

test('layoutPie: shares, colour by category, count mode, row and of', () => {
  const P = resolvePie(layoutPie(W, pspec(), BOX), THEME);
  assert.ok(Math.abs(P.items.reduce((s, it) => s + it.frac, 0) - 1) < 1e-9);
  assert.equal(P.total, 1284);
  assert.deepEqual(P.items.find(it => it.key === 'Homeoffice').rgb, THEME.series[4]);
  const P20 = layoutPie(W, pspec({ value: '2020' }), BOX);
  assert.equal(P20.items.find(it => it.key === 'Homeoffice').frac, 0);
  assert.ok(P.cx - P.R > 0 && P.cx + P.R < BOX.w && P.cy - P.R > 0 && P.cy + P.R < BOX.h, 'inside the box');
  const C = layoutPie(tableFromCSV('modus\nRad\nAuto\nRad\nRad'), { label: 'modus', value: null, where: [] }, BOX);
  assert.deepEqual(C.items.map(it => [it.key, it.value]), [['Rad', 3], ['Auto', 1]]);
  const R = layoutPie(L5, { label: 'thema', row: 'Ruhe', of: ['sehr', 'mittel', 'wenig'], where: [] }, BOX);
  assert.deepEqual(R.items.map(it => it.value), [38, 37, 25]);
  assert.throws(() => layoutPie(L5, { label: 'thema', row: 'Oper', of: ['sehr'], where: [] }, BOX), /Oper/);
});

test('layoutPie: turn brings the highlight to 12 o\'clock, a half circle fits', () => {
  const P = resolvePie(layoutPie(W, pspec({ highlight: ['Rad'], turn: true }), BOX), THEME);
  const rad = P.items.find(it => it.key === 'Rad');
  const top = (P.start + P.rot + (rad.f0 + rad.frac / 2) * P.sweep) / TAU;
  assert.ok(Math.abs(top - Math.round(top)) < 1e-9);
  assert.deepEqual(rad.rgb, THEME.accent);
  assert.deepEqual(P.items.find(it => it.key === 'Auto').rgb, THEME.faint);
  const H = layoutPie(W, pspec({ start: -90, sweep: 180 }), BOX);
  assert.ok(H.R > layoutPie(W, pspec(), BOX).R, 'a half circle can be larger');
  assert.ok(H.cy <= BOX.h && H.cx - H.R >= 0);
});

test('makePieBlend: ends match, new slices grow from nothing, every frame fits', () => {
  assert.deepEqual(unionKeys([{ key: 'a' }, { key: 'b' }], [{ key: 'a' }, { key: 'x' }, { key: 'b' }]), ['a', 'x', 'b']);
  const A = resolvePie(layoutPie(W, pspec({ value: '2020' }), BOX), THEME);
  const B = resolvePie(layoutPie(W, pspec({ hole: 0.6, start: -90, sweep: 180, center: '{sum} Befragte' }), BOX), THEME);
  const blend = makePieBlend(A, B, O, O);
  const paths = f => f.prims.filter(p => p.t === 'path').map(p => p.d);
  assert.deepEqual(paths(blend(0)), paths(makePieBlend(A, A, O, O)(1)));
  assert.deepEqual(paths(blend(1)), paths(makePieBlend(B, B, O, O)(1)));
  assert.equal(paths(blend(0)).length, 4, 'Homeoffice has no slice in 2020');
  assert.equal(paths(blend(0.3)).length, 5);
  for (const e of [0.25, 0.5, 0.75]) {
    const a = -Math.PI / 2 * e, sweep = TAU + (Math.PI - TAU) * e;
    const { R, cx, cy } = fitPie({ x: 0, y: 0, ...BOX }, A.mx, A.my, a, sweep);
    const b = sectorBounds(a, sweep);
    assert.ok(cy + b.y1 * R <= BOX.h + 1e-6 && cy + b.y0 * R >= -1e-6 && cx + b.x0 * R >= -1e-6, 'frame ' + e);
  }
  assert.ok(blend(1).prims.some(p => p.t === 'text' && p.text === '1284'));
});

test('layoutPie: pull="off" colours the highlight without moving it', () => {
  const on = resolvePie(layoutPie(W, pspec({ highlight: ['Rad'] }), BOX), THEME);
  const off = resolvePie(layoutPie(W, pspec({ highlight: ['Rad'], pull: false }), BOX), THEME);
  const plain = resolvePie(layoutPie(W, pspec({ pull: false }), BOX), THEME);
  assert.deepEqual(off.items.find(it => it.key === 'Rad').rgb, THEME.accent);
  assert.deepEqual(off.items.find(it => it.key === 'Auto').rgb, THEME.faint);
  assert.equal(off.items.find(it => it.key === 'Rad').pull, 0);
  assert.equal(on.items.find(it => it.key === 'Rad').pull, 1);
  assert.ok(off.R > on.R, 'no room kept for a slice moving out');
  assert.equal(off.R, plain.R, 'same radius as without highlight');
  // Every slice of the frame starts at the centre (no offset): paths of off
  // and plain are the same, only colours differ.
  const paths = L => makePieBlend(L, L, O, O)(1).prims.filter(p => p.t === 'path').map(p => p.d);
  assert.deepEqual(paths(off), paths(plain));
  // The morph on -> off moves the slice back in smoothly.
  const radOf = f => f.prims.find(p => p.t === 'path' && p.key === 'Rad').d;
  const m = makePieBlend(on, off, O, O);
  assert.notEqual(radOf(m(0.5)), radOf(m(0)));
  assert.notEqual(radOf(m(0.5)), radOf(m(1)));
});

test('layoutPie: gauge, value against max, half donut by default', () => {
  const G = resolvePie(layoutPie(W, pspec({ value: '2025', row: 'Rad', max: 500, highlight: ['Auto'] }), BOX), THEME);
  assert.equal(G.mode, 'gauge');
  assert.deepEqual(G.items.map(it => it.key), [GAUGE, REST]);
  assert.deepEqual(G.items.map(it => it.value), [270, 230]);
  assert.ok(Math.abs(G.items[0].frac * G.sweep - 270 / 500 * Math.PI) < 1e-9, 'slice angle = value / max * sweep');
  assert.ok(Math.abs(G.start + Math.PI / 2) < 1e-9 && Math.abs(G.sweep - Math.PI) < 1e-9 && G.hole === 0.6, 'defaults -90, 180, 0.6');
  assert.deepEqual(G.items[0].rgb, THEME.accent);
  assert.deepEqual(G.items[1].rgb, THEME.faint);
  assert.ok(G.items.every(it => it.pull === 0), 'a gauge does not pull by default');
  assert.equal(G.total, 270);
  assert.deepEqual(G.problems, []);
  const f = makePieBlend(G, G, O, O)(1);
  const texts = f.prims.filter(p => p.t === 'text').map(p => p.text);
  assert.ok(texts.includes('Rad') && texts.includes('270'), 'name outside, value in the middle');
  assert.ok(!texts.some(t => t.includes('%')), 'no percentage');
  assert.equal(f.prims.filter(p => p.t === 'text' && p.key === REST).length, 0, 'the rest has no label');
  // Given attributes win; {max}; where= picks the row.
  const H = layoutPie(W, pspec({ value: '2025', where: parseWhere('weg = Bahn'), max: 400, start: 0, sweep: 360, hole: 0.5, center: '{sum} of {max}' }), BOX);
  assert.ok(H.start === 0 && Math.abs(H.sweep - TAU) < 1e-9 && H.hole === 0.5);
  assert.equal(H.items[0].name, 'Bahn');
  const ht = makePieBlend(resolvePie(H, THEME), resolvePie(H, THEME), O, O)(1).prims.filter(p => p.t === 'text').map(p => p.text);
  assert.ok(ht.includes('372') && ht.includes('of 400'), ht.join('|'));
  // Several rows: the first, with a warning; above max: clamped, warning.
  const M = layoutPie(W, pspec({ value: '2020', max: 300 }), BOX);
  assert.equal(M.items[0].name, 'Auto');
  assert.equal(M.items[0].value, 300);
  assert.equal(M.items[1].value, 0);
  assert.equal(M.problems.length, 2);
  assert.match(M.problems[0], /one row, 5 rows/);
  assert.match(M.problems[1], /above max/);
  assert.throws(() => layoutPie(W, pspec({ value: null, max: 10 }), BOX), /needs value/);
  // Gauge -> gauge: the value counts, the slice grows, keys stay.
  const A = resolvePie(layoutPie(W, pspec({ value: '2020', row: 'Rad', max: 500 }), BOX), THEME);
  const blend = makePieBlend(A, G, O, O);
  const mid = blend(0.5).prims;
  assert.equal(mid.filter(p => p.t === 'path').length, 2);
  assert.ok(mid.some(p => p.t === 'text' && p.text === String(Math.round((165 + 270) / 2))), 'value counts');
  assert.deepEqual(blend(1).prims.filter(p => p.t === 'path').map(p => p.d), f.prims.filter(p => p.t === 'path').map(p => p.d));
});

test('checkAttrs: bars and pie', () => {
  assert.deepEqual(checkAttrs('pie', [['pull', 'off'], ['max', '100']]), []);
  assert.deepEqual(checkAttrs('pie', [['pull', 'no']]), ['<pie pull="no">: allowed are , on, off']);
  assert.deepEqual(checkAttrs('bars', [['data', 'd'], ['stack', 'a b'], ['orient', 'v'], ['x-label', '']]), []);
  assert.deepEqual(checkAttrs('bars', [['orient', 'x']]), ['<bars orient="x">: allowed are h, v']);
  assert.deepEqual(checkAttrs('pie', [['hole', '0.6'], ['turn', ''], ['center', '{sum}']]), []);
  assert.deepEqual(checkAttrs('pie', [['hloe', '0.6']]), ['<pie>: unknown attribute hloe (did you mean hole?)']);
  assert.deepEqual(checkAttrs('pie', [['levels', 'a b'], ['focus', 'x']]), []);
});

// --- Between kinds: unroll, dots, sunburst -----------------------------------

const shown = f => f.prims.filter(p => p.alpha > 0.002);
const shapesOf = f => shown(f).filter(p => p.t === 'path').map(p => p.d).sort();

test('stripPoint: curvature 1/R runs along the ring, 0 along a line', () => {
  const R = 100, [x, y, t] = stripPoint(0, R, Math.PI, 1 / R, Math.PI * R / 2);
  assert.ok(Math.abs(x + R) < 1e-9 && Math.abs(y) < 1e-9 && Math.abs(t - 1.5 * Math.PI) < 1e-12, 'a quarter turn from 6 to 9 o\'clock');
  assert.deepEqual(stripPoint(10, 20, 0, 0, 5), [15, 20, 0]);
  assert.equal(stripPath({ mx: 0, my: 0, th: 0, k: 0, len: 10, w: 4 }, 0, 10), 'M-5,-2L5,-2L5,2L-5,2Z');
  assert.equal(rectPath(0, 0, 10, 4, 0), 'M-5,-2L5,-2L5,2L-5,2Z');
});

test('unroll: only a pie over rows and simple bars', () => {
  const P = resolvePie(layoutPie(L5, { label: 'thema', row: 'Natur', of: ['sehr', 'mittel', 'wenig'], where: [], highlight: [], labels: true, hole: 0.5 }, BOX), THEME);
  const B = resolveBars(layoutBars(L5, bspec({ label: 'thema', mode: 'stack', series: ['sehr', 'mittel', 'wenig'] }), BOX), THEME);
  assert.equal(unrollPairs(P, B), null);
  assert.equal(makeUnrollBlend(P, B, O, O), null);

  const T = resolvePie(layoutPie(W, pspec(), BOX), THEME), V = resolveBars(layoutBars(W, bspec({ orient: 'v' }), BOX), THEME);
  assert.equal(unrollPairs(T, V).length, 5);
  const w = makeUnrollBlend(T, V, O, O);
  assert.deepEqual(w(0), makePieBlend(T, T, O, O)(1));
  assert.deepEqual(w(1), still(V));
  for (const e of [0.2, 0.5, 0.7, 0.95]) assert.equal(w(e).prims.filter(p => p.t === 'path' && !p.key).length, 5, 'frame ' + e);
  assert.equal(unrollPairs(T, B), null, 'pie over rows and stacked bars do not fit');
});

test('pieSpots: n places, sorted by angle, inside the ring', () => {
  const s = pieSpots(200, 0.5);
  assert.equal(s.length, 200);
  assert.ok(s.every((p, i) => !i || p.a >= s[i - 1].a));
  assert.ok(s.every(p => p.r >= 0.5 && p.r <= 1));
});

test('makeDotsBlend: every point ends up in its slice', () => {
  const D = tableFromCSV(['name,alter,modus', ...Array.from({ length: 40 }, (_, i) => `P${i},${20 + i},${['Rad', 'Auto', 'Bahn'][i % 3]}`)].join('\n'));
  const S = resolveFills(layoutScatter(D, { x: parseAxis('alter'), y: parseAxis('modus'), key: 'name', r: 8 }, BOX), { fg: [255, 255, 255], accent: [1, 2, 3] });
  const P = resolvePie(layoutPie(D, { label: 'modus', value: null, where: [], highlight: [], labels: true }, BOX), THEME);
  const f = makeDotsBlend(S, P, O, O);
  assert.ok(f(0).pie.prims.every(p => p.alpha === 0));
  assert.ok(f(1).scatter.points.every(p => p.alpha < 1e-9));
  for (const p of f(0.8).scatter.points) {
    const it = P.items.find(i => i.key === p.row.modus);
    const a = ((Math.atan2(p.x - P.cx, P.cy - p.y) - P.start - P.rot) % TAU + TAU) % TAU;
    assert.ok(Math.hypot(p.x - P.cx, p.y - P.cy) < P.R, 'inside the pie');
    assert.ok(a >= it.f0 * P.sweep - 0.15 && a <= (it.f0 + it.frac) * P.sweep + 0.15, `${p.key} in ${it.key}`);
  }
});

const BUD = tableFromCSV(['bereich,posten,betrag', 'Wohnen,Miete,900', 'Wohnen,Strom,60', 'Essen,Markt,340', 'Essen,Kantine,90',
  'Freizeit,Urlaub,150', 'Freizeit,,40'].join('\n'));
const sspec = (o = {}) => ({ levels: ['bereich', 'posten'], value: 'betrag', where: [], focus: null, labels: true, center: null, ...o });

test('layoutSunburst: tree, shares, focus, errors', () => {
  const S = resolveSunburst(layoutSunburst(BUD, sspec(), BOX), THEME);
  const by = k => S.nodes.find(n => n.key === k);
  assert.equal(S.nodes[0].value, 1580);
  assert.equal(by('Essen').value, 430);
  assert.ok(Math.abs(by('Essen\u0001Markt').x0 - by('Essen').x0) < 1e-12);
  const fz = by('Freizeit');
  assert.ok(Math.abs(fz.x1 - 1) < 1e-12 && fz.own === 40, 'a row without posten stays on the inner ring');
  assert.deepEqual(by('Wohnen').rgb, THEME.series[0]);
  assert.equal(S.maxDepth, 2);
  assert.equal(layoutSunburst(BUD, sspec({ focus: 'Essen' }), BOX).focus.key, 'Essen');
  assert.equal(layoutSunburst(BUD, sspec({ levels: ['bereich', 'posten', 'betrag'], focus: 'Essen / Markt' }), BOX).focus.key, 'Essen\u0001Markt');
  assert.throws(() => layoutSunburst(BUD, sspec({ focus: 'Nichts' }), BOX), /missing/);
  assert.throws(() => layoutSunburst(BUD, sspec({ focus: 'Miete' }), BOX), /no subdivision/);
  assert.equal(layoutSunburst(BUD, sspec({ value: null }), BOX).nodes[0].value, 6, 'without value= rows count');
  assert.deepEqual(ringAt(-1, 2, 30, 100), [0, 0]);
  assert.deepEqual(ringAt(0, 2, 30, 100), [0, 30]);
  assert.deepEqual(ringAt(2, 2, 30, 100), [65, 100]);
});

test('makeSunburstBlend: zoom ends match, the focus becomes the disc', () => {
  const A = resolveSunburst(layoutSunburst(BUD, sspec(), BOX), THEME);
  const B = resolveSunburst(layoutSunburst(BUD, sspec({ focus: 'Essen' }), BOX), THEME);
  assert.ok(sunMorphable(A, B));
  const z = makeSunburstBlend(A, B, O, O);
  assert.deepEqual(shapesOf(z(0)), shapesOf(makeSunburstBlend(A, A, O, O)(1)));
  assert.deepEqual(shapesOf(z(1)), shapesOf(makeSunburstBlend(B, B, O, O)(1)));
  assert.equal(shapesOf(z(1)).length, 3, 'Essen as the disc, Markt and Kantine around it');
  assert.ok(z(1).prims.some(p => p.t === 'text' && p.text === 'Essen'));
});

test('makeSunburstBlend: regroup pairs the leaves by their cells', () => {
  const G = tableFromCSV(['region,typ,mw', 'Nord,Wind,42', 'Nord,Solar,12', 'Süd,Wind,6', 'Süd,Solar,30'].join('\n'));
  const lay = o => resolveSunburst(layoutSunburst(G, sspec({ value: 'mw', ...o }), BOX), THEME);
  const A = lay({ levels: ['region', 'typ'] }), B = lay({ levels: ['typ', 'region'] });
  assert.ok(sunMorphable(A, B));
  assert.ok(!sunMorphable(A, lay({ levels: ['typ', 'region'], focus: 'Wind' })));
  const r = makeSunburstBlend(A, B, O, O);
  assert.deepEqual(shapesOf(r(0)), shapesOf(makeSunburstBlend(A, A, O, O)(1)));
  assert.deepEqual(shapesOf(r(1)), shapesOf(makeSunburstBlend(B, B, O, O)(1)));
  assert.ok(shapesOf(r(0.5)).length >= 4);
});

test('hitSunburst and zoomTarget: what a click hits and where it zooms', () => {
  const L = layoutSunburst(BUD, sspec(), BOX);
  const by = k => L.nodes.find(n => n.key === k);
  // The middle of a node's sector at the current focus.
  const at = (L, n) => {
    const f = L.focus, D = L.maxDepth - f.depth, c = L.R * L.hole;
    const [ri, ro] = ringAt(n.depth - f.depth, D, c, L.R);
    const a = L.start + ((n.x0 + n.x1) / 2 - f.x0) / (f.x1 - f.x0) * L.sweep;
    return polar(L.cx, L.cy, (ri + ro) / 2, a);
  };
  for (const k of ['Wohnen', 'Essen', 'Freizeit', 'WohnenMiete', 'EssenKantine', 'FreizeitUrlaub']) {
    assert.equal(hitSunburst(L, ...at(L, by(k)))?.key, k, k);
  }
  assert.equal(hitSunburst(L, L.cx, L.cy), L.focus, 'the disc is the focus');
  assert.equal(hitSunburst(L, L.cx + L.R + 5, L.cy), null, 'beside the chart');
  const fz = by('Freizeit'), [, ro] = ringAt(2, 2, L.R * L.hole, L.R);
  assert.equal(hitSunburst(L, ...polar(L.cx, L.cy, ro - 5, L.start + (fz.x0 + 0.005) * L.sweep)), null, 'the gap of Freizeit on the outer ring');
  assert.equal(zoomTarget(L, by('Essen'))?.key, 'Essen', 'parts: zoom in');
  assert.equal(zoomTarget(L, by('EssenMarkt'))?.key, 'Essen', 'a leaf further out: its parent');
  assert.equal(zoomTarget(L, L.focus), null, 'the root cannot zoom out');
  assert.equal(zoomTarget(L, null), null);
  const Z = { ...L, focus: by('Essen') };
  assert.equal(hitSunburst(Z, Z.cx, Z.cy)?.key, 'Essen');
  assert.equal(zoomTarget(Z, Z.focus)?.key, '', 'the disc: one level out');
  assert.equal(hitSunburst(Z, ...at(Z, by('EssenKantine')))?.key, 'EssenKantine');
  assert.equal(zoomTarget(Z, by('EssenKantine')), null, 'a leaf of the focus: nothing');
  const H = layoutSunburst(BUD, sspec({ sweep: 180, start: -90 }), BOX);
  assert.equal(hitSunburst(H, H.cx, H.cy + H.R * 0.8), null, 'outside a half circle');
  assert.equal(hitSunburst(H, ...at(H, by('Essen')))?.key, 'Essen');
});


// --- <join> -------------------------------------------------------------------

const JT = (csv, key = null) => ({ ...tableFromCSV(csv), key });
const JOIN_SRC = () => [
  { id: 'haeuser', title: 'Häuser', table: JT('haus,strasse\nH1,Ahornweg 3\nH2,Birkenweg 8\nH3,Eichenplatz 1\nH4,Leer 9', 'haus') },
  { id: 'besuche', title: 'Besuche', table: JT('besuch,haus,kostuem\nB1,H1,Hexe\nB2,H1,Vampir\nB3,H2,Gespenst\nB4,H9,Niemand', 'besuch') },
  { id: 'beute', title: 'Beute', table: JT('besuch,sorte,menge\nB1,Schoko,3\nB1,Gummi,2\nB2,Schoko,2\nB3,Lolli,1\nB3,Schoko,4\nB3,Schoko,1\nB4,Gummi,9') },
];
const jspec = (step, more = {}) => ({ tables: [], step, on: [null, null], pivot: 'sorte menge', columns: null, where: [], highlight: [], ...more });
const JTHEME = { fg: [255, 255, 255], muted: [200, 200, 200], faint: [90, 90, 90], line: [250, 250, 250], accent: [0, 255, 0], accent2: [0, 0, 255] };
const jlayout = (step, more, box = { w: 1600, h: 800 }) => resolveJoin(layoutJoin(JOIN_SRC(), jspec(step, more), box, { fs: 33.6 }), JTHEME);

test('join attributes: tables with titles, on with defaults', () => {
  assert.deepEqual(parseTables('a b c'), [{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }, { id: 'c', title: 'c' }]);
  assert.deepEqual(parseTables('haeuser = Häuser, beute'), [{ id: 'haeuser', title: 'Häuser' }, { id: 'beute', title: 'beute' }]);
  assert.deepEqual(parseOn('haus = haus_id, besuch', 2), [['haus', 'haus_id'], ['besuch', 'besuch']]);
  assert.deepEqual(parseOn('', 2), [null, null]);
});

test('buildModel: inner join, columns, keys from <data key>, pivot groups', () => {
  const M = buildModel(JOIN_SRC(), jspec('joined'));
  assert.deepEqual(M.cols.map(c => c.name), ['haus', 'strasse', 'besuch', 'kostuem', 'sorte', 'menge']);
  assert.equal(M.rows.length, 6, 'B4 has no house H9: dropped');
  assert.deepEqual(M.rows[3].idx, [1, 2, 3]);
  assert.equal(M.rows[3].values.strasse, 'Birkenweg 8');
  assert.deepEqual(M.pivot.names, ['Schoko', 'Gummi', 'Lolli']);
  assert.deepEqual(M.pivot.groups.map(g => g.rows.length), [2, 1, 3]);
  assert.throws(() => buildModel(JOIN_SRC(), jspec('joined', { on: [['haus', 'gibtsnicht'], null] })), /gibtsnicht/);
  assert.throws(() => buildModel(JOIN_SRC(), jspec('wide', { pivot: 'sorte' })), /two columns/);
  const W = buildModel(JOIN_SRC(), jspec('joined', { where: [{ col: 'sorte', op: '=', value: 'Schoko' }], highlight: ['H2'] }));
  assert.equal(W.rows.length, 4);
  assert.deepEqual(W.rows.map(r => r.hl), [false, false, true, true]);
  assert.ok(W.hlSource.has('0\u00011') && W.hlSource.has('2\u00014') && !W.hlSource.has('2\u00013'), 'sources of highlighted long rows');
});

test('layoutJoin: one font size for every step, header line shared, numbers right, wide sums', () => {
  const S = jlayout('sources'), J = jlayout('joined'), W = jlayout('wide');
  assert.ok(S.fs === J.fs && J.fs === W.fs && S.fs <= 33.6, `${S.fs} ${J.fs} ${W.fs}`);
  const head = L => L.lines.filter(l => l.color === 'line').map(l => l.y);
  assert.ok([...head(S), ...head(J), ...head(W)].every(y => Math.abs(y - head(J)[0]) < 1e-6), 'header lines level');
  assert.deepEqual(S.cells.filter(c => c.ri === -2).map(c => c.text), ['Häuser', 'Besuche', 'Beute']);
  const cell = (L, text) => L.cells.find(c => c.text === text);
  assert.equal(cell(J, 'Birkenweg 8').anchor, 'start');
  assert.equal(J.cells.find(c => c.text === '4' && !c.head).anchor, 'end');
  // B3: Schoko 4 + 1 = 5, Lolli 1; columns in order of appearance.
  const b3 = W.cells.filter(c => c.row === 'W\u00012' && !c.head).map(c => c.text);
  assert.deepEqual(b3, ['H2', 'Birkenweg 8', 'B3', 'Gespenst', '5', '1']);
  assert.deepEqual(W.cells.filter(c => c.ri === -1).map(c => c.text), ['haus', 'strasse', 'besuch', 'kostuem', 'Schoko', 'Gummi', 'Lolli']);
  assert.deepEqual(cell(J, 'H1').rgb, JTHEME.accent2, 'keys in accent-2');
  const tiny = layoutJoin(JOIN_SRC(), jspec('joined'), { w: 300, h: 200 }, { fs: 33.6 });
  assert.ok(tiny.fs < MIN_FS && tiny.problems.some(p => p.includes('font only')), String(tiny.fs));
  assert.throws(() => layoutJoin(JOIN_SRC(), jspec('wide', { pivot: null }), { w: 900, h: 600 }), /pivot/);
});

test('layoutJoin: columns= picks, renames, places the pivot names', () => {
  const columns = [{ col: 'besuch', title: 'Besuch' }, { col: 'sorte', title: 'Sorte' }, { col: 'Lolli', title: 'Lutscher' }, { col: 'menge', title: 'Menge' }];
  const heads = L => L.cells.filter(c => c.ri === -1).map(c => c.text);
  assert.deepEqual(heads(jlayout('joined', { columns })), ['Besuch', 'Sorte', 'Menge']);
  assert.deepEqual(heads(jlayout('wide', { columns })), ['Besuch', 'Schoko', 'Gummi', 'Lutscher']);
  assert.ok(heads(jlayout('sources', { columns })).includes('Besuch'), 'titles also in the sources');
});

test('pairCells: fan-out from the sources, fan-in to the wide table, headers by name', () => {
  const S = jlayout('sources'), J = jlayout('joined'), W = jlayout('wide');
  const sj = pairCells(S.cells, J.cells), jw = pairCells(J.cells, W.cells);
  const h1 = S.cells.find(c => c.text === 'H1' && c.tab === 0);
  assert.equal(sj.filter(([a]) => a === h1).length, 3, 'H1 feeds the 3 long rows of its visits');
  const keyB1 = J.cells.find(c => c.row === 'J\u00010' && c.text === 'B1');
  assert.deepEqual(sj.filter(([, b]) => b === keyB1).map(([a]) => a.tab).sort(), [1, 2], 'the key comes from both tables');
  assert.ok(J.cells.every(b => sj.some(([, x]) => x === b)), 'every long cell has a source');
  const wb3 = W.cells.find(c => c.text === 'Gespenst');
  assert.equal(jw.filter(([, b]) => b === wb3).length, 3, 'duplicates run together');
  const schoko = W.cells.find(c => c.head && c.text === 'Schoko');
  assert.equal(jw.filter(([, b]) => b === schoko).length, 4, 'every Schoko flies into its header');
  const five = W.cells.find(c => c.text === '5');
  assert.deepEqual(jw.filter(([, b]) => b === five).map(([a]) => a.text).sort(), ['1', '4']);
  assert.equal(jw.filter(([a]) => a.text === 'Ahornweg 3').length, 3, 'one target per long row: the rows agree');
  // The same step twice: one to one.
  const W2 = jlayout('wide', { highlight: ['B1'] });
  assert.equal(pairCells(W.cells, W2.cells).length, W.cells.length);
});

test('makeJoinBlend: ends are the still frames, backwards plays forwards reversed', () => {
  const S = jlayout('sources'), J = jlayout('joined'), W = jlayout('wide'), o = { x: 0, y: 0 };
  const still = L => JSON.stringify(makeJoinBlend(L, L, o, o)(1));
  for (const [A, B] of [[S, J], [J, W], [S, W], [W, J], [J, S]]) {
    const f = makeJoinBlend(A, B, o, o);
    assert.equal(JSON.stringify(f(0)), still(A));
    assert.equal(JSON.stringify(f(1)), still(B));
    const mid = f(0.5).prims;
    assert.ok(mid.length > 0 && mid.every(p => Number.isFinite(p.x ?? p.x1)), 'finite middle frame');
  }
  const fw = makeJoinBlend(J, W, o, o), bw = makeJoinBlend(W, J, o, o);
  const r6 = fr => JSON.stringify(fr, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
  assert.equal(r6(fw(0.3)), r6(bw(0.7)));
  const f = makeJoinBlend(S, J, o, o);
  assert.ok([...Array(50)].some((_, i) => f(i / 50).prims.some(p => p.t === 'rect' && p.r > 0)), 'keys light up');
  assert.ok(Math.abs(unease(easeInOutCubic(0.3)) - 0.3) < 1e-9 && Math.abs(unease(easeInOutCubic(0.8)) - 0.8) < 1e-9);
  assert.ok(joinMorphable(S, W));
});

// LEFT JOIN: B4 visits the unknown house H9; with one more loot row for the unknown visit B7.
const JOIN_LEFT = () => {
  const s = JOIN_SRC();
  s[2] = { ...s[2], table: JT('besuch,sorte,menge\nB1,Schoko,3\nB1,Gummi,2\nB2,Schoko,2\nB3,Lolli,1\nB3,Schoko,4\nB3,Schoko,1\nB4,Gummi,9\nB7,Schoko,5\nB7,Lolli,2\nB8,Gummi,1') };
  return s;
};
const jleft = (step, more) => resolveJoin(layoutJoin(JOIN_LEFT(), jspec(step, { left: true, ...more }), { w: 1600, h: 800 }, { fs: 33.6 }), JTHEME);

test('join left: rows without a partner stay, copies empty, the failed key muted', () => {
  assert.equal(buildModel(JOIN_LEFT(), jspec('joined')).rows.length, 6, 'without left: inner join');
  const M = buildModel(JOIN_LEFT(), jspec('joined', { left: true }));
  assert.equal(M.rows.length, 10);
  const b4 = M.rows[6];
  assert.deepEqual([b4.idx, b4.miss], [[null, 3, 6], 0]);
  assert.deepEqual(b4.values, { haus: 'H9', strasse: null, besuch: 'B4', kostuem: 'Niemand', sorte: 'Gummi', menge: 9 });
  assert.deepEqual([M.rows[7].idx, M.rows[7].miss, M.rows[7].values.besuch, M.rows[7].values.haus], [[null, null, 7], 1, 'B7', null]);
  // Wide: B4 groups under its visit as usual, B7 and B8 each in a row of their own at the end.
  assert.deepEqual(M.pivot.groups.map(g => [g.g, g.rows.length]), [[0, 2], [1, 1], [2, 3], [3, 1], ['x\u0001B7', 2], ['x\u0001B8', 1]]);
  assert.equal(buildModel(JOIN_LEFT(), jspec('wide')).pivot.groups.length, 3);

  const S = jleft('sources'), J = jleft('joined'), W = jleft('wide');
  const rowsIn = L => new Set(L.cells.filter(c => !c.head).map(c => c.row)).size;
  assert.equal(rowsIn(J), 10);
  assert.equal(rowsIn(jlayout('joined')), 6);
  assert.equal(rowsIn(W), 6);
  assert.equal(rowsIn(jlayout('wide')), 3);
  const miss = L => L.cells.filter(c => c.miss).map(c => c.text);
  assert.deepEqual(miss(S), ['H9', 'B7', 'B7', 'B8']);
  assert.deepEqual(miss(J), ['H9', 'B7', 'B7', 'B8']);
  assert.deepEqual(miss(W), ['H9', 'B7', 'B8']);
  assert.ok(J.cells.filter(c => c.miss).every(c => c.color === 'muted' && c.rgb === JTHEME.muted));
  assert.deepEqual(miss(jlayout('sources')), [], 'without left nothing is muted');
  // Empty copies are no cells: the B7 row shows its key and its loot only.
  assert.deepEqual(J.cells.filter(c => c.row === 'J\u00017').map(c => c.text), ['B7', 'Schoko', '5']);
  assert.deepEqual(J.cells.filter(c => c.row === 'J\u00016').map(c => c.text), ['H9', 'B4', 'Niemand', 'Gummi', '9']);
  assert.deepEqual(W.cells.filter(c => c.row === 'W\u0001x\u0001B7').map(c => c.text), ['B7', '5', '2']);
  // Highlight on the unknown key.
  const H = jleft('joined', { highlight: ['H9'] });
  assert.deepEqual(H.cells.filter(c => c.color === 'accent').map(c => c.text), ['H9', 'B4', 'Niemand', 'Gummi', '9']);
  assert.ok(jleft('sources', { highlight: ['H9'] }).cells.some(c => c.text === 'Niemand' && c.color === 'accent'));
  assert.ok(jleft('wide', { highlight: ['B7'] }).cells.filter(c => c.color === 'accent').map(c => c.text).includes('B7'));
});

test('join left: morph pairs the unmatched rows and never throws', () => {
  const S = jleft('sources'), J = jleft('joined'), W = jleft('wide'), o = { x: 0, y: 0 };
  const sj = pairCells(S.cells, J.cells);
  const b7 = J.cells.find(c => c.row === 'J\u00017' && c.text === 'B7');
  assert.deepEqual(sj.filter(([, b]) => b === b7).map(([a]) => a.tab), [2], 'B7 glides from the loot');
  const h9 = J.cells.find(c => c.text === 'H9');
  assert.deepEqual(sj.filter(([, b]) => b === h9).map(([a]) => a.tab), [1], 'H9 comes from the visits only');
  assert.ok(J.cells.every(b => sj.some(([, x]) => x === b)), 'every long cell has a source');
  for (const [A, B] of [[S, J], [J, W], [S, W], [W, J], [J, S]]) {
    const f = makeJoinBlend(A, B, o, o);
    for (const e of [0, 0.25, 0.5, 0.75, 1]) {
      const prims = f(e).prims;
      assert.ok(prims.length > 0 && prims.every(p => Number.isFinite(p.x ?? p.x1)), `${A.step} -> ${B.step} at ${e}`);
    }
    assert.equal(JSON.stringify(f(1)), JSON.stringify(makeJoinBlend(B, B, o, o)(1)));
  }
  assert.deepEqual(checkAttrs('join', [['left', ''], ['step', 'wide']]), []);
  assert.equal(checkAttrs('join', [['left', 'yes']]).length, 1);
});

// --- <matrix> and <sankey> ------------------------------------------------------

const KOST = () => tableFromCSV(['ist,Hexe,Vampir,Gespenst,Kürbis', 'Hexe,52,9,3,1', 'Vampir,11,34,4,1', 'Gespenst,2,6,27,0', 'Kürbis,1,0,2,17'].join('\n'), 'ist');
const FLOW_THEME = { fg: [255, 255, 255], bg: [90, 95, 100], muted: [200, 200, 200], faint: [120, 125, 130], line: [255, 255, 255],
  accent: [111, 227, 210], accent2: [180, 242, 233], series: [[111, 227, 210], [98, 158, 152], [201, 207, 210], [154, 161, 166]], cmap: 'ax-teal' };
const mxspec = (o = {}) => ({ label: 'ist', of: null, norm: 'none', xLabel: 'erkannt', yLabel: null, highlight: [], values: 'auto', cmap: null, ...o });
const skspec = (o = {}) => ({ label: 'ist', of: null, color: 'class', xLabel: 'erkannt', yLabel: null, highlight: [], values: 'auto', ...o });
const FBOX = { w: 1600, h: 800 };
const mlay = o => resolveMatrix(layoutMatrix(KOST(), mxspec(o), FBOX, { fs: 31 }), FLOW_THEME);
const slay = o => resolveSankey(layoutSankey(KOST(), skspec(o), FBOX, { fs: 31 }), FLOW_THEME);

test('readFlows: wide table, number columns by default, sums, diagonal by name', () => {
  const F = readFlows(KOST(), { label: 'ist', of: null });
  assert.deepEqual(F.cols, ['Hexe', 'Vampir', 'Gespenst', 'Kürbis']);
  assert.deepEqual(F.rowSum, [65, 50, 35, 20]);
  assert.deepEqual(F.colSum, [66, 49, 36, 19]);
  assert.equal(F.total, 170);
  assert.ok(diagonal(F)(1, 1) && !diagonal(F)(1, 0));
  assert.deepEqual(readFlows(KOST(), { label: 'ist', of: ['Vampir', 'Hexe'] }).v[0], [9, 52]);
  assert.throws(() => readFlows(KOST(), { label: 'ist', of: ['Zombie'] }), /Zombie/);
  assert.equal(formatFlow(0.765, { pct: true, digits: 1 }), '76.5 %');
});

test('layoutMatrix: square cells, numbers or shares, colormap and contrast', () => {
  const M = mlay();
  assert.equal(M.links.length, 16);
  const c = M.links[0];
  assert.ok(Math.abs((c.x1 - c.x0) - (c.a1 - c.a0)) < 1e-9 && c.a0 === c.b0 && c.a1 === c.b1 && c.c === 0, 'a cell is a flat band');
  assert.equal(c.text, '52');
  assert.equal(M.links.find(l => l.key.endsWith('Kürbis') && l.ri === 0).color.t, 1 / 52);
  const R = mlay({ norm: 'row' });
  assert.equal(R.links[0].text, '80 %');
  assert.equal(R.links[0].color.t, 52 / 65, 'shares of a row against 1');
  assert.deepEqual(M.links[0].rgb, [200, 245, 238], 'largest cell takes the top of the colormap');
  assert.ok(contrast(M.links[0].trgb, M.links[0].rgb) >= 3.5 && contrast(M.links[15].trgb, M.links[15].rgb) >= 3.5);
  assert.ok(['r\u0001Hexe', 'c\u0001Kürbis', 'xt', 'yt'].every(k => M.labels.some(t => t.key === k)));
  assert.equal(M.labels.find(t => t.key === 'yt').text, 'ist', 'y-label defaults to the label column');
  const H = mlay({ highlight: ['Vampir'] });
  assert.ok(H.links[0].dim && !H.links[4].dim);
  assert.equal(mlay({ values: null }).links[0].text, null);
  const bad = resolveMatrix(layoutMatrix(KOST(), mxspec({ cmap: 'gibtsnicht' }), FBOX, { fs: 31 }), FLOW_THEME);
  assert.match(bad.problems[0], /gibtsnicht/);
});

test('layoutSankey: nodes by sums, bands stack on both sides, colours by mode', () => {
  const S = slay();
  const L = S.nodes.filter(n => n.side === 'L'), R = S.nodes.filter(n => n.side === 'R');
  assert.ok(Math.abs(L[0].h / L[3].h - 65 / 20) < 1e-9 && Math.abs(R[0].h / R[3].h - 66 / 19) < 1e-9);
  for (const n of L) {
    const own = S.links.filter(l => l.ri === n.i);
    assert.ok(Math.abs(own[0].a0 - n.y) < 1e-9 && Math.abs(own.at(-1).a1 - (n.y + n.h)) < 1e-9);
  }
  for (const n of R) {
    const own = S.links.filter(l => l.ci === n.j);
    assert.ok(Math.abs(own[0].b0 - n.y) < 1e-9 && Math.abs(own.at(-1).b1 - (n.y + n.h)) < 1e-9);
  }
  assert.ok(S.links.every(l => l.c === 1 && Math.abs((l.a1 - l.a0) - (l.b1 - l.b0)) < 1e-9));
  assert.equal(S.links[5].color, 1);
  const C = slay({ color: 'correct' });
  assert.deepEqual(C.links.filter(l => l.color === 'accent').map(l => l.ri), [0, 1, 2, 3]);
  assert.ok(C.links.filter(l => l.color === 'accent').every(l => l.z === 1));
  const V = slay({ highlight: ['Vampir'] });
  assert.ok(V.links.filter(l => l.color === 'accent').every(l => l.ri === 1));
  assert.equal(S.labels.find(t => t.key === 'nR\u0001Hexe').text, '66');
  assert.ok(S.links.every(l => l.x0 >= 0 && l.x1 <= FBOX.w));
});

test('diagonal: by name, by position only when square, else none and a warning', () => {
  const T = (rows) => tableFromCSV(rows.join('\n'), 'haus');
  const rect = T(['haus,Riegel,Gummi,Lolli,Keks,Chips,Apfel', 'H1,3,1,0,2,1,0', 'H2,0,4,1,0,2,1', 'H3,1,0,3,1,0,2']);
  const Fr = readFlows(rect, { label: 'haus', of: null });
  const dr = diagonal(Fr);
  assert.ok(dr.none);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) assert.equal(dr(i, j), false);
  const sq = T(['haus,A,B,C', 'X,1,2,3', 'Y,4,5,6', 'Z,7,8,9']);
  const ds = diagonal(readFlows(sq, { label: 'haus', of: null }));
  assert.ok(!ds.none && ds(1, 1) && !ds(1, 2));
  const S = layoutSankey(rect, skspec({ label: 'haus', color: 'correct' }), FBOX, { fs: 31 });
  assert.ok(S.links.every(l => l.color === 'faint'));
  assert.match(S.problems[0], /same names/);
  assert.deepEqual(layoutSankey(rect, skspec({ label: 'haus', color: 'class' }), FBOX, { fs: 31 }).problems, []);
  assert.deepEqual(layoutSankey(KOST(), skspec({ color: 'correct' }), FBOX, { fs: 31 }).problems, []);
});

test('bandPath: curvature 0 is the cell, 1 the S of a sankey', () => {
  assert.equal(bandPath({ x0: 0, x1: 10, a0: 0, a1: 5, b0: 0, b1: 5, c: 0 }), 'M0,0C0,0 10,0 10,0L10,5C10,5 0,5 0,5Z');
  assert.equal(bandPath({ x0: 0, x1: 10, a0: 0, a1: 5, b0: 20, b1: 25, c: 1 }), 'M0,0C5,0 5,20 10,20L10,25C5,25 5,5 0,5Z');
});

test('makeFlowBlend: ends are the still frames for every pair, backwards is forwards reversed', () => {
  const o = { x: 0, y: 0 }, M = mlay(), R = mlay({ norm: 'row' }), S = slay(), C = slay({ color: 'correct' });
  const still = L => JSON.stringify(makeFlowBlend(L, L, o, o)(1));
  for (const [A, B] of [[M, R], [S, C], [M, S], [S, M], [R, C]]) {
    const f = makeFlowBlend(A, B, o, o);
    assert.equal(JSON.stringify(f(0)), still(A));
    assert.equal(JSON.stringify(f(1)), still(B));
    for (const e of [0.2, 0.5, 0.8]) assert.ok(f(e).prims.every(p => Number.isFinite(p.x ?? p.x0)), 'finite frame');
  }
  const r6 = fr => JSON.stringify(fr, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
  assert.equal(r6(makeFlowBlend(M, S, o, o)(0.3)), r6(makeFlowBlend(S, M, o, o)(0.7)));
  // Row by row: in the middle the first row has become bands, the last is still cells.
  const mid = makeFlowBlend(M, S, o, o)(easeInOutCubic(0.45)).prims.filter(p => p.t === 'band');
  assert.ok(mid.some(p => p.c > 0.99) && mid.some(p => p.c === 0 && p.a1 - p.a0 > 100));
  // Counts in the right nodes count up as the bands arrive.
  const counts = makeFlowBlend(M, S, o, o)(easeInOutCubic(0.5)).prims.filter(p => p.t === 'text' && /^\d+$/.test(p.text) && p.anchor === 'start');
  assert.ok(counts.length && counts.some(p => Number(p.text) < 66 && Number(p.text) > 0));
  // A count becomes a share by fading, numbers of one kind count along.
  const fade = makeFlowBlend(M, R, o, o)(0.25).prims.filter(p => p.t === 'text' && p.text === '52');
  assert.ok(fade.length === 1 && fade[0].alpha > 0 && fade[0].alpha < 1);
  const M2 = resolveMatrix(layoutMatrix(tableFromCSV(['ist,Hexe,Vampir,Gespenst,Kürbis', 'Hexe,40,9,3,1', 'Vampir,11,34,4,1', 'Gespenst,2,6,27,0', 'Kürbis,1,0,2,17'].join('\n'), 'ist'), mxspec(), FBOX, { fs: 31 }), FLOW_THEME);
  assert.ok(makeFlowBlend(M, M2, o, o)(0.5).prims.some(p => p.t === 'text' && p.text === '46'));
  const S2 = resolveSankey(layoutSankey(tableFromCSV(['ist,Hexe,Vampir', 'Hexe,10,0', 'Vampir,0,30'].join('\n'), 'ist'), skspec(), FBOX, { fs: 31 }), FLOW_THEME);
  assert.ok(makeFlowBlend(S, S2, o, o)(0.5).prims.length > 0, 'other classes fade');
});

test('checkAttrs: matrix and sankey', () => {
  assert.deepEqual(checkAttrs('matrix', [['data', 'k'], ['norm', 'row'], ['x-label', 'a'], ['cmap', 'viridis']]), []);
  assert.match(checkAttrs('matrix', [['norm', 'zeile']])[0], /allowed are none, row, col, all/);
  assert.match(checkAttrs('sankey', [['colour', 'class']])[0], /did you mean color/);
  assert.match(checkAttrs('sankey', [['color', 'rot']])[0], /class, correct/);
});

// --- <venn> and <upset> ---------------------------------------------------------

const SET_THEME = { fg: [255, 255, 255], bg: [85, 89, 95], muted: [201, 207, 210], faint: [123, 129, 135], line: [255, 255, 255],
  accent: [111, 227, 210], accent2: [180, 242, 233], series: [[111, 227, 210], [98, 158, 152], [201, 207, 210]] };
const KIDS = tableFromCSV(['kind,alter,Süßes,Saures,Kostüm',
  'K1,5,1,0,1', 'K2,9,1,1,1', 'K3,6,1,0,0', 'K4,11,0,1,1', 'K5,7,1,0,1', 'K6,12,1,1,0', 'K7,8,0,0,1', 'K8,10,0,1,1', 'K9,4,0,0,0'].join('\n'), 'kind');
const SETS3 = ['Süßes', 'Saures', 'Kostüm'];
const vspec = (x = {}) => ({ sets: SETS3, value: null, where: [], highlight: [], values: 'auto', ...x });
const SBOX = { w: 1600, h: 760 };

test('readSets: exclusive regions, set sizes, value= and where=', () => {
  const D = readSets(KIDS, vspec());
  // masks: 1 Süßes, 2 Saures, 4 Kostüm
  assert.deepEqual(D.counts, [1, 1, 0, 1, 1, 2, 2, 1]);
  assert.deepEqual(D.size, [5, 4, 6]);
  assert.equal(D.total, 8);
  assert.equal(readSets(KIDS, vspec({ where: parseWhere('alter >= 10') })).total, 3);
  const pre = tableFromCSV(['Süßes,Saures,anzahl', '1,0,12', '1,1,3.5', 'ja,,2'].join('\n'));
  const P = readSets(pre, { sets: ['Süßes', 'Saures'], value: 'anzahl' });
  assert.deepEqual(P.counts, [0, 14, 0, 3.5]);
  assert.equal(P.digits, 1);
  assert.ok(member(1) && member('x') && member('Ja') && !member(0) && !member('') && !member(null));
  assert.throws(() => readSets(KIDS, vspec({ sets: ['Süßes'] })), /fewer than two/);
  assert.throws(() => readSets(KIDS, vspec({ sets: ['Süßes', 'Gruselig'] })), /Gruselig/);
  assert.deepEqual(parseHighlight(['Saures', 'Süßes & Kostüm', 'Zombie'], SETS3), { masks: [2, 5], unknown: ['Zombie'] });
  assert.equal(degree(7), 3);
});

test('vennRegions: three circles give seven closed regions drawn from exact arcs', () => {
  const r = 100, k = Math.sqrt(3) / 2;
  const circles = [{ cx: 0, cy: 0, r }, { cx: r, cy: 0, r }, { cx: r / 2, cy: r * k, r }];
  const regions = vennRegions(circles);
  assert.deepEqual([...regions.keys()].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7]);
  for (const [m, shape] of regions) {
    assert.equal(shape.length, 1, 'one subpath for mask ' + m);
    const p = shape[0].pts;
    assert.ok(Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) < 1e-6, 'closed');
    for (let i = 0; i < p.length; i += 6) assert.ok(circles.some(c => Math.abs(Math.hypot(p[i] - c.cx, p[i + 1] - c.cy) - c.r) < 1e-6), 'anchor on a circle');
  }
  // The middle of three circles is bounded by three arcs, one curve each.
  assert.equal(regions.get(7)[0].pts.length, 2 + 6 * 3);
});

test('layoutVenn: numbers in their regions, names outside, at most three sets', () => {
  const V = resolveVenn(layoutVenn(KIDS, vspec(), SBOX, { fs: 31 }), SET_THEME);
  assert.equal(V.regions.length, 7);
  for (const g of V.regions) {
    const inside = V.circles.reduce((m, c) => m | (Math.hypot(g.x - c.cx, g.y - c.cy) < c.r ? 1 << c.i : 0), 0);
    assert.equal(inside, g.mask, 'number of region ' + g.mask + ' lies in it');
  }
  assert.equal(V.regions.find(g => g.mask === 2).text, '0');
  for (const t of V.labels) {
    const c = V.circles.find(c => c.name === t.text);
    assert.ok(Math.hypot(t.x - c.cx, t.y - c.cy) > c.r, 'name outside its circle');
  }
  assert.ok(V.circles.every(c => c.cx - c.r >= 0 && c.cx + c.r <= SBOX.w && c.cy - c.r >= 0 && c.cy + c.r <= SBOX.h));
  // Colours: overlaps are tinted by every set, a highlight takes the accent.
  const dist = g => Math.hypot(...g.rgb.map((v, i) => v - SET_THEME.bg[i]));
  assert.ok(dist(V.regions.find(g => g.mask === 7)) > dist(V.regions.find(g => g.mask === 1)));
  const H = resolveVenn(layoutVenn(KIDS, vspec({ highlight: ['Saures'] }), SBOX, { fs: 31 }), SET_THEME);
  assert.equal(H.regions.filter(g => g.marked).map(g => g.mask).sort().join(), '2,3,6,7');
  assert.equal(layoutVenn(KIDS, vspec({ sets: ['Süßes', 'Kostüm'] }), SBOX, { fs: 31 }).regions.length, 3);
  const four = tableFromCSV(['a,b,c,d', '1,0,1,1'].join('\n'));
  assert.throws(() => layoutVenn(four, vspec({ sets: ['a', 'b', 'c', 'd'] }), SBOX, { fs: 31 }), /<upset>/);
  assert.match(layoutVenn(KIDS, vspec({ highlight: ['Zombie'] }), SBOX, { fs: 31 }).problems[0], /Zombie/);
});

test('layoutUpset: bars by sort, dot matrix, set sizes', () => {
  const U = resolveUpset(layoutUpset(KIDS, { ...vspec(), sort: 'desc' }, SBOX, { fs: 31 }), SET_THEME);
  const D = readSets(KIDS, vspec());
  assert.deepEqual(U.combos, combos(D, 'desc'));
  assert.equal(U.combos.length, 6, 'empty combination left out');
  const bars = U.items.filter(it => it.role === 'bar');
  for (let k = 1; k < bars.length; k++) {
    assert.ok(bars[k].x > bars[k - 1].x);
    assert.ok(D.counts[bars[k].mask] <= D.counts[bars[k - 1].mask]);
    assert.ok(Math.abs(bars[k].y + bars[k].h - (bars[0].y + bars[0].h)) < 1e-9, 'one base line');
  }
  assert.deepEqual(combos(D, 'degree').map(degree), [1, 1, 2, 2, 2, 3]);
  // Full dots exactly for the sets of the column, a line joins them.
  for (const b of bars) {
    const full = U.items.filter(it => it.role === 'dot' && it.mask === b.mask && it.color !== 'faint').map(it => it.i).sort();
    assert.deepEqual(full, [0, 1, 2].filter(i => b.mask & (1 << i)));
    assert.equal(U.items.some(it => it.role === 'line' && it.mask === b.mask), degree(b.mask) > 1);
  }
  const sb = U.items.filter(it => it.role === 'setBar');
  assert.ok(sb[2].w > sb[1].w && sb[2].rgb === SET_THEME.series[2]);
  assert.ok(U.items.every(it => (it.x ?? it.x1) >= 0 && (it.x ?? it.x1) <= SBOX.w && (it.y ?? it.y1) >= 0 && (it.y ?? it.y1) <= SBOX.h));
  const H = resolveUpset(layoutUpset(KIDS, { ...vspec({ highlight: ['Süßes & Kostüm'] }), sort: 'desc' }, SBOX, { fs: 31 }), SET_THEME);
  assert.deepEqual(H.items.filter(it => it.role === 'bar' && it.color === 'accent').map(it => it.mask).sort(), [5, 7]);
});

test('makeSetBlend: ends are the still frames for every pair, upset to venn is venn to upset reversed', () => {
  const o = { x: 0, y: 0 }, ob = { x: 40, y: -10 };
  const V = resolveVenn(layoutVenn(KIDS, vspec(), SBOX, { fs: 31 }), SET_THEME);
  const VH = resolveVenn(layoutVenn(KIDS, vspec({ highlight: ['Saures'], where: parseWhere('alter > 5') }), SBOX, { fs: 31 }), SET_THEME);
  const U = resolveUpset(layoutUpset(KIDS, { ...vspec(), sort: 'desc' }, SBOX, { fs: 31 }), SET_THEME);
  const UD = resolveUpset(layoutUpset(KIDS, { ...vspec({ where: parseWhere('alter >= 8') }), sort: 'degree' }, SBOX, { fs: 31 }), SET_THEME);
  const still = (L, at) => JSON.stringify(makeSetBlend(L, L, at, at)(1));
  for (const [A, B] of [[V, VH], [V, U], [U, V], [U, UD], [VH, UD]]) {
    const f = makeSetBlend(A, B, o, ob);
    assert.equal(JSON.stringify(f(0)), still(A, o));
    assert.equal(JSON.stringify(f(1)), still(B, ob));
    for (const e of [0.2, 0.5, 0.8]) assert.ok(f(e).prims.every(p => Number.isFinite(p.x ?? p.x1 ?? 0) && (p.t !== 'path' || !/NaN/.test(p.d))), 'finite frame');
  }
  const r6 = fr => JSON.stringify(fr, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
  assert.equal(r6(makeSetBlend(V, U, o, o)(0.3)), r6(makeSetBlend(U, V, o, o)(0.7)));
  // Mid-way some regions have become bars and others still wait in the diagram.
  assert.ok(makeSetBlend(V, U, o, o)(easeInOutCubic(0.45)).prims.filter(p => p.t === 'path').length >= 4);
  // Other sets do not morph.
  const V2 = resolveVenn(layoutVenn(KIDS, vspec({ sets: ['Süßes', 'Kostüm'] }), SBOX, { fs: 31 }), SET_THEME);
  assert.equal(makeSetBlend(V, V2, o, o), null);
  // Within upset, numbers count along: 6 of desc and the new degree layout.
  assert.ok(makeSetBlend(U, UD, o, o)(0.5).prims.filter(p => p.t === 'text').length > 6);
});

test('checkAttrs: venn and upset', () => {
  assert.deepEqual(checkAttrs('venn', [['data', 'k'], ['sets', 'a b'], ['highlight', 'a'], ['where', 'x > 1']]), []);
  assert.deepEqual(checkAttrs('upset', [['sort', 'degree'], ['value', 'n']]), []);
  assert.match(checkAttrs('upset', [['sort', 'groesse']])[0], /desc, degree/);
  assert.match(checkAttrs('venn', [['set', 'a b']])[0], /did you mean sets/);
});

// --- Radar, histogram (0.19.0) and the Halloween geometry (engine/fx/spooky.js) ---

const R_THEME = { fg: [255, 255, 255], bg: [85, 89, 95], muted: [201, 207, 210], faint: [123, 129, 135], line: [255, 255, 255],
  accent: [111, 227, 210], accent2: [180, 242, 233], series: [[111, 227, 210], [98, 158, 152], [201, 207, 210], [154, 161, 166]] };
const PETS = () => ({ ...tableFromCSV(['tier,jahr,Grusel,Beine,Netz,Nacht,Leise', 'Katze,1,4,4,0,8,8', 'Spinne,1,9,10,10,7,10',
  'Katze,2,5,4,0,9,8', 'Spinne,2,8,10,9,7,10', 'Eule,2,6,2,0,10,9'].join('\n')), key: 'tier' });
const rspec = (o = {}) => ({ label: null, of: null, range: null, where: [], highlight: [], ...o });
const RBOX = { w: 1600, h: 800 };
const rlay = o => resolveRadar(layoutRadar(PETS(), rspec(o), RBOX, { fs: 31 }), R_THEME);
const rr6 = fr => JSON.stringify(fr, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
// Visible primitives of a frame, in any order (ticks on one side only are drawn after the others).
const rvis = fr => fr.prims.filter(p => p.alpha > 0.002).map(p => rr6(p)).sort();

test('layoutRadar: axes without where columns, round domain, colours by first appearance, highlight', () => {
  const L = rlay({ where: parseWhere('jahr = 1') });
  assert.deepEqual(L.axes, ['Grusel', 'Beine', 'Netz', 'Nacht', 'Leise']);
  assert.deepEqual(L.domain, [0, 10]);
  assert.deepEqual(L.rings.map(r => r.label), ['2', '4', '6', '8', '10']);
  assert.equal(L.polys.length, 2);
  assert.ok(Math.abs(L.angles[1] - Math.PI * 2 / 5) < 1e-9);
  // Eule appears only in year 2, but keeps its colour index 2 (first appearance over all rows).
  const L2 = rlay({ where: parseWhere('jahr = 2') });
  assert.deepEqual(L2.polys.map(p => p.color), [0, 1, 2]);
  const H = rlay({ where: parseWhere('jahr = 2'), highlight: ['Spinne'] });
  assert.deepEqual(H.polys.map(p => p.color), ['faint', 'accent', 'faint']);
  assert.deepEqual(rlay({ where: parseWhere('jahr = 2'), range: [0, 20] }).domain, [0, 20]);
  assert.throws(() => layoutRadar(PETS(), rspec({ of: ['Grusel', 'Beine'] }), RBOX), /at least three axes/);
  assert.throws(() => layoutRadar(PETS(), rspec({ where: parseWhere('jahr = 9') }), RBOX), /leaves no row/);
});

test('makeRadarBlend: e = 0 and 1 are the still charts, rows come and go, other axes do not morph', () => {
  const A = rlay({ where: parseWhere('jahr = 1') }), B = rlay({ where: parseWhere('jahr = 2'), highlight: ['Eule'] });
  const o = { x: 0, y: 0 };
  const f = makeRadarBlend(A, B, o, o);
  assert.deepEqual(rvis(f(0)), (rvis(makeRadarBlend(A, A, o, o)(1))));
  assert.deepEqual(rvis(f(1)), (rvis(makeRadarBlend(B, B, o, o)(1))));
  const C = resolveRadar(layoutRadar(PETS(), rspec({ of: ['Grusel', 'Beine', 'Netz'] }), RBOX, { fs: 31 }), R_THEME);
  assert.equal(makeRadarBlend(A, C, o, o), null);
});

const TUET = () => tableFromCSV(['kind,g,alter', ...Array.from({ length: 60 }, (_, i) => `K${i},${100 + ((i * 37) % 61) * 5},${5 + (i % 10)}`)].join('\n'), 'kind');
const hspec = (o = {}) => ({ x: 'g', bins: null, range: null, where: [], values: null, xLabel: null, yLabel: null, ...o });
const hlay = o => resolveHistogram(layoutHistogram(TUET(), hspec(o), RBOX, { fs: 31 }), R_THEME);

test('binEdges and binCounts: round edges, exact split with range and bins, last class closed', () => {
  assert.deepEqual(binEdges([3, 47, 12], { bins: 5 }).edges, [0, 10, 20, 30, 40, 50]);
  assert.deepEqual(binEdges([1, 2], { bins: 4, range: [0, 10] }).edges, [0, 2.5, 5, 7.5, 10]);
  assert.deepEqual(binCounts([0, 9.99, 10, 50, 51, -1], [0, 10, 20, 30, 40, 50]), [2, 1, 0, 0, 1]);
});

test('layoutHistogram: where keeps the classes, counts sum up, morph exact at 0 and 1', () => {
  const A = hlay(), B = hlay({ where: parseWhere('alter >= 10'), values: 'auto' });
  assert.deepEqual(A.edges, B.edges);
  assert.equal(A.bins.reduce((s, b) => s + b.n, 0), 60);
  assert.equal(B.bins.reduce((s, b) => s + b.n, 0), 30);
  assert.equal(A.xTitle, 'g');
  const o = { x: 0, y: 0 }, f = makeHistogramBlend(A, B, o, o);
  assert.deepEqual(rvis(f(0)), (rvis(makeHistogramBlend(A, A, o, o)(1))));
  assert.deepEqual(rvis(f(1)), (rvis(makeHistogramBlend(B, B, o, o)(1))));
  const rects = histogramRects(A);
  assert.equal(rects.length, A.bins.length);
  assert.ok(rects.every(r => r.y1 >= r.y0 && r.x1 > r.x0));
  assert.ok(hlay({ range: [200, 300] }).outside > 0);
  assert.throws(() => layoutHistogram(TUET(), hspec({ x: 'gewicht' }), RBOX), /gewicht/);
});

// --- Dendrogram (0.26.0) ---

const leafNames = t => (t.children.length ? t.children.flatMap(leafNames) : [t.name]);
test('parseNewick: order, lengths, missing length is 1, quoting, umlauts, errors with position', () => {
  const t = parseNewick('((A:0.2,B:0.2):0.5,C:0.7);');
  assert.deepEqual(leafNames(t), ['A', 'B', 'C']);
  assert.equal(t.children[0].length, 0.5);
  assert.equal(t.children[0].children[1].length, 0.2);
  assert.equal(t.length, 1);
  assert.deepEqual(leafNames(parseNewick("(('Süß, sauer':1,Saure Gurke:1)innen:2,'it''s':3)")), ['Süß, sauer', 'Saure Gurke', "it's"]);
  assert.equal(parseNewick('(A,B)').children[0].length, 1);
  assert.deepEqual(leafNames(parseNewick(' \n ((A:1,\n B:1):1, C:2); \n')), ['A', 'B', 'C']);
  assert.throws(() => parseNewick('((A:1,B:1:2,C:3);'), /character 10/);
  assert.throws(() => parseNewick('(A:1,B:1'), /"\)" missing/);
  assert.throws(() => parseNewick('(A:x,B:1)'), /character 4.*number/);
  assert.throws(() => parseNewick('(A:1,B:1);C'), /trailing text after the tree/);
  assert.throws(() => parseNewick('(A:-1,B:1)'), /negative/);
  assert.throws(() => parseNewick(''), /no tree/);
  assert.throws(() => parseNewick('A:1;'), /two leaves/);
  assert.throws(() => parseNewick('(A:1,:1)'), /leaf name missing/);
});

const TBOX = { w: 1600, h: 800 };
const trSpec = (o = {}) => ({ orient: 'v', cut: null, highlight: [], yLabel: null, ...o });
const trLay = (text, o) => resolveDendrogram(layoutDendrogram(text, trSpec(o), TBOX, { fs: 31 }), R_THEME);
const TREE = '(((Gummibär:0.1,Lakritz:0.1):0.4,Lolli:0.5):0.3,(Schokolade:0.2,Karamell:0.2):0.6);';

test('layoutDendrogram: leaves on the baseline, heights from the longest way, keys per leaf set, duplicates, uneven warning', () => {
  const L = trLay(TREE);
  assert.equal(L.H, 0.8);
  const leaves = L.nodes.filter(n => n.leaf);
  assert.deepEqual(leaves.map(n => n.name), ['Gummibär', 'Lakritz', 'Lolli', 'Schokolade', 'Karamell']);
  assert.ok(leaves.every(n => Math.abs(n.y - (L.plot.y + L.plot.h)) < 1e-9));
  assert.ok(leaves.every((n, i) => i === 0 || n.x > leaves[i - 1].x));
  const root = L.nodes[0];
  assert.ok(Math.abs(root.y - L.plot.y) < 1e-9 && root.parent === null);
  assert.equal(L.edges.length, L.nodes.length - 1);
  assert.ok(L.edges.some(e => e.key === ['Gummibär', 'Lakritz'].join('\u0001')));
  // The elbow runs from the parent along its height to the child's position, then down.
  const e = L.edges.find(e => e.key === 'Lolli');
  assert.equal(e.pts[1][0], e.pts[2][0]); assert.equal(e.pts[1][1], e.pts[0][1]);
  assert.deepEqual(L.ticks.map(t => t.label), ['0.0', '0.2', '0.4', '0.6', '0.8']);
  assert.deepEqual(L.problems, []);
  assert.ok(L.edges.every(x => x.color === 'line'));
  const D = trLay('((A:1,A:1):1,B:2);');
  assert.deepEqual(D.labels.map(l => [l.key, l.text]), [['A', 'A'], ['A#2', 'A'], ['B', 'B']]);
  const U = trLay('((A:1,B:2):1,C:2);');
  assert.equal(U.H, 3);
  assert.match(U.problems[0], /differ in length/);
  // Rounded lengths (a tenth of a percent off) are still "equal".
  assert.deepEqual(trLay('((A:0.333,B:0.333):0.667,C:1.0);').problems, []);
  assert.deepEqual(trLay('((A:0.333,B:0.334):0.667,C:1.001);').problems, []);
  assert.throws(() => layoutDendrogram('(A:0,B:0);', trSpec(), TBOX), /branch lengths are 0/);
});

test('layoutDendrogram: cut colours the clusters in leaf order, highlight marks the way to the root, orient h and label turning', () => {
  const C = trLay(TREE, { cut: 0.45 });
  const cl = k => C.nodes.find(n => n.key === k).cluster;
  assert.equal(C.clusters, 3);
  assert.equal(cl('Gummibär'), 0); assert.equal(cl('Lakritz'), 0); assert.equal(cl('Lolli'), 1);
  assert.equal(cl('Schokolade'), 2); assert.equal(cl('Karamell'), 2);
  assert.equal(C.nodes[0].cluster, null);
  assert.deepEqual(C.edges.find(e => e.key === 'Lolli').rgb, R_THEME.series[1]);
  assert.ok(C.cutLine && Math.abs(C.cutLine.y1 - (C.plot.y + C.plot.h - C.plot.h * 0.45 / 0.8)) < 1e-9);
  assert.match(trLay(TREE, { cut: 2 }).problems[0], /cut="2"/);
  const Hl = trLay(TREE, { highlight: ['Lolli'] });
  assert.deepEqual(Hl.edges.filter(e => e.color === 'accent').map(e => e.key).sort(),
    ['Lolli', ['Gummibär', 'Lakritz', 'Lolli'].sort().join('\u0001')].sort());
  assert.deepEqual(Hl.labels.map(l => l.color), ['muted', 'muted', 'accent', 'muted', 'muted']);
  const Hz = trLay(TREE, { orient: 'h', yLabel: 'Abstand' });
  const lv = Hz.nodes.filter(n => n.leaf);
  assert.ok(lv.every(n => Math.abs(n.x - (Hz.plot.x + Hz.plot.w)) < 1e-9));
  assert.ok(Math.abs(Hz.nodes[0].x - Hz.plot.x) < 1e-9);
  assert.ok(Hz.labels.every(l => l.anchor === 'start' && l.rot === 0 && l.x > Hz.plot.x + Hz.plot.w));
  assert.equal(Hz.title.text, 'Abstand');
  // Many long names: the labels turn by 90 degrees and the plot keeps room for them.
  const many = '(' + Array.from({ length: 24 }, (_, i) => `Langer Name Nummer ${i + 1}:1`).join(',') + ');';
  const M = trLay(many);
  assert.ok(M.rotated && M.labels.every(l => l.rot === -90 && l.anchor === 'end'));
  assert.ok(M.plot.y + M.plot.h < TBOX.h - 31 * 5);
  assert.ok(!trLay('(A:1,B:1);').rotated);
});

test('makeDendrogramBlend: e = 0 and 1 are the still charts, edges follow their leaves, lost edges pull into the parent', () => {
  const A = trLay(TREE), B = trLay('(((Gummibär:0.1,Lakritz:0.1):0.4,Karamell:0.5):0.3,(Schokolade:0.2,Lolli:0.2):0.6);', { cut: 0.45 });
  const o = { x: 0, y: 0 }, f = makeDendrogramBlend(A, B, o, o);
  assert.deepEqual(rvis(f(0)), rvis(makeDendrogramBlend(A, A, o, o)(1)));
  assert.deepEqual(rvis(f(1)), rvis(makeDendrogramBlend(B, B, o, o)(1)));
  const mid = f(0.5);
  const lolli = mid.prims.find(p => p.t === 'path' && p.id === 'Lolli');
  const la = A.edges.find(e => e.key === 'Lolli'), lb = B.edges.find(e => e.key === 'Lolli');
  const q = v => Math.round(v * 100) / 100;
  assert.equal(lolli.d, 'M' + la.pts.map((p, i) => `${q((p[0] + lb.pts[i][0]) / 2)},${q((p[1] + lb.pts[i][1]) / 2)}`).join('L'));
  // The pair (Gummibär, Lakritz, Lolli) exists only in A: at e = 0.5 it is half transparent and halfway into its parent.
  const gone = mid.prims.find(p => p.t === 'path' && p.id === ['Gummibär', 'Lakritz', 'Lolli'].sort().join('\u0001'));
  assert.ok(gone && Math.abs(gone.alpha - 0.5) < 1e-9);
  assert.ok(mid.prims.some(p => p.t === 'line' && p.dash && Math.abs(p.alpha - 0.5) < 1e-9));
  const still = makeDendrogramBlend(B, B, o, o)(1);
  assert.equal(still.prims.filter(p => p.t === 'line' && p.dash).length, 1);
  assert.equal(still.prims.filter(p => p.t === 'text').length, 5 + B.ticks.length);
  const P = dendrogramPoints(A, { x: 10, y: 20 });
  assert.equal(P.nodes.length, A.nodes.length);
  assert.equal(P.edges[0].pts[0][0], A.edges[0].pts[0][0] + 10);
  assert.equal(P.nodes[0].y, A.nodes[0].y + 20);
});

test('spooky: webs are reproducible, a radar state blends exactly, rings sag inwards', () => {
  const W = webState({ cx: 500, cy: 400, R: 300, spokes: 6, rings: 5, seed: 3 });
  assert.equal(rr6(W), rr6(webState({ cx: 500, cy: 400, R: 300, spokes: 6, rings: 5, seed: 3 })));
  assert.notEqual(rr6(W), rr6(webState({ cx: 500, cy: 400, R: 300, spokes: 6, rings: 5, seed: 4 })));
  const angles = Array.from({ length: 6 }, (_, i) => i * Math.PI * 2 / 6);
  const Rd = radarState({ cx: 100, cy: 100, R: 80 }, angles, [16, 32, 48, 64, 80]);
  const b0 = blendWeb(Rd, W, 0, 0), b1 = blendWeb(Rd, W, 1, 1);
  assert.equal(rr6(b0.rings), rr6(Rd.rings));
  assert.equal(b0.sag, 0);
  assert.equal(rr6(b1.rings), rr6(W.rings));
  // Without sag a ring is straight: the control point is the midpoint.
  assert.ok(ringPath(Rd, 4).startsWith('M100,20Q134.64,40 '));
  const open = webState({ cx: 0, cy: 0, R: 200, spokes: 5, rings: 4, seed: 1, a0: Math.PI / 2, a1: Math.PI });
  assert.ok(open.open && Math.abs(open.angles[0] - Math.PI / 2) < 1e-9 && Math.abs(open.angles[4] - Math.PI) < 1e-9);
  assert.equal((ringPath(open, 0).match(/Q/g) || []).length, 4);
});

test('spooky: the ghost outline (fly-by) is one closed line from the top round the hem', () => {
  const G = ghostShape({ x: 100, y: 50, w: 300, h: 400 });
  // Neighbouring parts of a ghost outline share their edge points.
  const a = ghostPoints(G, 0, 0.5, 20, 6), b = ghostPoints(G, 0.5, 1, 20, 6);
  assert.deepEqual(a[10], b[0]);
  const top = Math.min(...ghostPoints(G).map(p => p[1]));
  assert.ok(Math.abs(top - 50) < 0.5, String(top));
  const colors = { body: [255, 255, 255], line: [40, 40, 40], face: [85, 89, 95] };
  assert.equal(ghostPrims(G, colors).length, 4);
});

test('spooky: radar to web starts on the radar polygons and ends on the still web with its spider', () => {
  const angles = Array.from({ length: 5 }, (_, i) => i * Math.PI * 2 / 5);
  const A = radarState({ cx: 300, cy: 300, R: 200 }, angles, [40, 80, 120, 160, 200]);
  const W = webState({ cx: 900, cy: 400, R: 250, spokes: 5, rings: 6, seed: 1 });
  const pts = angles.map(a => [300 + 100 * Math.sin(a), 300 - 100 * Math.cos(a)]);
  const colors = { web: [201, 207, 210], body: [255, 255, 255], eye: [85, 89, 95] };
  const f = makeWebBlend({ state: A, polys: [{ pts, rgb: [111, 227, 210], fill: 0.3, w: 4, chosen: true }], other: [], ink: { faint: [123, 129, 135] } },
    { state: W, spider: spiderRest(W) }, colors, 31);
  const start = f(0).prims.filter(p => p.t === 'path' && p.fill === 0.3);
  assert.equal(start.length, 1);
  assert.ok(start[0].d.startsWith('M300,200L'));
  assert.equal(rr6(f(1).prims), rr6(spiderwebPrims(W, colors)));
  // Mid-way there is no spider yet, at 0.6 it has legs.
  assert.ok(!f(0.3).prims.some(p => p.line?.cap));
  assert.ok(f(0.6).prims.some(p => p.line?.cap));
});

test('spooky: the fly-by crosses the screen and is over', () => {
  const list = flyby(3, 1920, 1080, 7);
  assert.equal(list.length, 3);
  for (const g of list) {
    assert.equal(g.at(g.t0 - 1), null);
    assert.equal(g.at(g.t0 + g.dur + 1), null);
    const a = g.at(g.t0 + 1), b = g.at(g.t0 + g.dur - 1);
    assert.ok(Math.abs(b.x - a.x) > 1920);
    assert.ok(g.at(g.t0 + g.dur / 2).alpha > 0.5);
  }
  assert.equal(rr6(flyby(3, 1920, 1080, 7).map(g => g.at(900))), rr6(list.map(g => g.at(900))));
});

test('checkAttrs: radar and histogram; halloween attributes only after extendTags', () => {
  assert.deepEqual(checkAttrs('radar', [['data', 'd'], ['of', 'a b c'], ['range', '0 10'], ['highlight', 'x'], ['where', 'j = 1']]), []);
  assert.deepEqual(checkAttrs('histogram', [['data', 'd'], ['x', 'g'], ['bins', '12'], ['where', 'a > 1'], ['values', ''], ['x-label', 'G']]), []);
  assert.match(checkAttrs('histogram', [['bin', '12']])[0], /did you mean bins/);
  assert.deepEqual(checkAttrs('dendrogram', [['orient', 'h'], ['cut', '0.5'], ['highlight', 'A, B'], ['y-label', 'Abstand'], ['morph', 'x']]), []);
  assert.match(checkAttrs('dendrogram', [['orient', 'x']])[0], /allowed are v, up, h/);
  assert.match(checkAttrs('dendrogram', [['data', 'd']])[0], /unknown attribute data/);
  assert.match(checkAttrs('deck', [['cobwebs', '']])[0], /unknown attribute cobwebs/);
});

test('sound: leave gain, volume, time', () => {
  assert.deepEqual(LEAVE.map(l => leaveGain(l, false)), [1, DUCK, 0]);
  assert.deepEqual(LEAVE.map(l => leaveGain(l, true)), [1, 1, 1]);
  assert.equal(parseVolume('0.8'), 0.8);
  assert.equal(parseVolume('80%'), 0.8);
  assert.equal(parseVolume(' .5 '), 0.5);
  assert.equal(parseVolume('150%'), 1);
  assert.equal(parseVolume('laut'), null);
  assert.equal(parseVolume(''), null);
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(83.9), '1:23');
  assert.equal(formatTime(3723), '1:02:03');
  assert.equal(formatTime(NaN), '–:––');
  assert.deepEqual(checkAttrs('player', [['src', 'a.mp3'], ['volume', '0.5'], ['leave', 'duck']]), []);
  assert.match(checkAttrs('player', [['leave', 'fade']])[0], /allowed are keep, duck, stop/);
  assert.match(checkAttrs('player', [['volum', '1']])[0], /did you mean volume/);
  assert.deepEqual(checkAttrs('slide', [['sound', 'a.mp3'], ['sound-volume', '50%'], ['sound-leave', 'stop']]), []);
});

// --- <scatter alive> ----------------------------------------------------------

test('scatter alive: twitch schedule', () => {
  const tw = makeTwitch(10, { seed: 3 });
  assert.deepEqual(tw.at(0), []);
  const t0 = tw.nextAt(0);
  assert.ok(t0 >= 1000 && t0 <= 3000, String(t0));
  const mid = tw.at(t0 + 40);
  assert.equal(mid.length, 1);
  assert.ok(mid[0].i >= 0 && mid[0].i < 10);
  assert.ok(Math.hypot(mid[0].dx, mid[0].dy) <= 2.5 * 1.3 * 1.4);
  assert.deepEqual(tw.at(t0 + 500), []);   // over after at most 390 ms
  assert.ok(tw.nextAt(t0 + 500) > t0 + 500);
  // Same seed, same schedule; more intensity, sooner.
  assert.equal(makeTwitch(10, { seed: 3 }).nextAt(0), t0);
  assert.ok(makeTwitch(10, { seed: 3, intensity: 2 }).nextAt(0) <= 1500);
  assert.equal(makeTwitch(0).nextAt(0), Infinity);
  assert.deepEqual(makeTwitch(0).at(5000), []);
});

// --- Lightning (0.28.0) -----------------------------------------------------------

test('lightning: two or three strokes, the first the brightest, dark again within 800 ms', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const P = lightningPattern(seed);
    assert.ok(P.strokes.length >= 2 && P.strokes.length <= 3, String(P.strokes.length));
    assert.ok(P.end > 400 && P.end <= 800, String(P.end));
    assert.equal(flashAlpha(P, 0), 0);
    assert.equal(flashAlpha(P, P.end), 0);
    assert.equal(flashAlpha(P, -5), 0);
    const s0 = P.strokes[0];
    assert.ok(Math.abs(flashAlpha(P, s0.rise) - 1) < 1e-9);
    // Every later stroke lights up again after the first has faded a bit.
    for (const s of P.strokes.slice(1)) {
      assert.ok(s.peak < 1);
      assert.ok(flashAlpha(P, s.t0 + s.rise) > flashAlpha(P, s.t0) + 0.2, `seed ${seed}`);
    }
    let max = 0;
    for (let ms = 0; ms < P.end; ms += 5) max = Math.max(max, flashAlpha(P, ms));
    assert.ok(max <= 1 + 1e-9);
  }
  assert.deepEqual(lightningPattern(4), lightningPattern(4));
  assert.notDeepEqual(lightningPattern(4), lightningPattern(5));
});

// --- Graveyard (0.30.0) ------------------------------------------------------------

test('graveyard: bars become stones; t=0 lies on the bars, t=1 is the still graveyard', () => {
  const rows = [['Schimmel', 14], ['Frost', 9], ['Kerze', 3]];
  const table = { columns: ['ursache', 'n'], types: { ursache: 'text', n: 'number' }, key: 'ursache', rows: rows.map(([u, n]) => ({ ursache: u, n })) };
  const L = layoutBars(table, { label: 'ursache', mode: 'value', series: ['n'], orient: 'h', values: 'auto' }, { w: 1200, h: 600 });
  for (const b of L.bars) b.rgb = [200, 50, 50];
  assert.equal(barRects({ ...L, orient: 'v' }), null);
  const o = { x: 10, y: 20 };
  const R = barRects(L, o);
  assert.equal(R.length, 3);
  assert.ok(R.every(r => r.end > r.foot && Math.abs(r.foot - (L.axis.p0 + o.x)) < 1e-9));
  const colors = { stone: [90, 90, 90], line: [150, 150, 150], ground: [30, 30, 30], grass: [100, 100, 100], ink: [255, 255, 255] };
  const S = graveState({ x: 1300, y: 0, w: 1200, h: 600 }, R.map(r => ({ key: r.key, name: r.key, value: r.value, label: String(r.value) })), { seed: 2 });
  // Taller value, taller stone; the cross on the tallest; stones stand on the ground line.
  assert.ok(S.stones[0].H > S.stones[1].H && S.stones[1].H > S.stones[2].H);
  assert.ok(S.stones[2].H >= S.stones[0].H * 0.34 - 1e-9);
  assert.equal(S.chosen, 0);
  assert.ok(S.stones.every(st => st.fy > S.gy && Math.abs(st.phi) < 0.07));
  const blend = makeGraveBlend(R, [], [], S, colors, 17);
  const start = blend(0).prims.filter(p => p.t === 'path');
  R.forEach((r, i) => {
    const xs = [...start[i].d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
    const near = (a, b) => Math.abs(a - b) < 0.02;
    assert.ok(near(Math.min(...xs.map(p => p[0])), r.foot) && near(Math.max(...xs.map(p => p[0])), r.end), `bar ${i} x`);
    assert.ok(near(Math.min(...xs.map(p => p[1])), r.c0) && near(Math.max(...xs.map(p => p[1])), r.c1), `bar ${i} y`);
  });
  const strip = f => JSON.stringify(f.prims.map(p => ({ ...p, rgb: p.rgb && p.rgb.map(Math.round) })));
  assert.equal(strip(blend(1)), strip({ prims: gravePrims(S, colors) }));
  // Rectangle and tombstone share their points; a stone keeps its foot.
  assert.equal(tombstonePoints(40, 100, 0).length, tombstonePoints(40, 100, 1).length);
  assert.deepEqual(posed([[0, 0]], { fx: 5, fy: 7, phi: 1 }), [[5, 7]]);
  assert.deepEqual(graveState({ x: 0, y: 0, w: 600, h: 300 }, R.map(r => ({ key: r.key, name: r.key, value: r.value })), { seed: 2 }).stones.map(st => st.key),
    ['Schimmel', 'Frost', 'Kerze']);
});

// --- Dead tree (0.31.0) -----------------------------------------------------------

test('deadtree: the turn, sampled elbows, nameless trees', () => {
  const el = samplePolyline([[0, 0], [30, 0], [30, 100]], 13);
  assert.equal(el.length, 13);
  assert.ok(el.some(p => p[0] === 30 && p[1] === 0), 'corner kept');
  assert.deepEqual(el.at(-1), [30, 100]);
  // Width 0: the outline runs along the line and back.
  const poly = branchPolygon(el, 0, 0);
  assert.equal(poly.length, 26);
  assert.deepEqual(poly.slice(13).reverse().map(p => p.map(v => Math.round(v * 1e6) / 1e6)), el.map(p => p.map(v => Math.round(v * 1e6) / 1e6)));
  const T = randomTree(6, 3);
  assert.equal(T.nodes.filter(n => n.leaf).length, 6);
  assert.equal(T.nodes.filter(n => !n.parent).length, 1);
  assert.deepEqual(randomTree(6, 3), T);
});

test('deadtree: a dendrogram turns into the tree; t=0 lies on its edges, t=1 is the still tree', () => {
  const text = '(((A:0.2,B:0.2):0.35,C:0.55):0.35,((D:0.15,E:0.15):0.25,F:0.4):0.5);';
  const L = resolveDendrogram(layoutDendrogram(text, trSpec({ orient: 'up', highlight: ['A'] }), TBOX, { fs: 31 }), R_THEME);
  // orient="up": root at the bottom, names above the plot.
  assert.ok(L.nodes.find(n => !n.parent).y > Math.max(...L.nodes.filter(n => n.leaf).map(n => n.y)));
  assert.ok(L.labels.every(l => l.y < L.plot.y));
  const o = { x: 10, y: 20 };
  const D = dendrogramPoints(L, o);
  const T = treeFromPoints(D);
  // The order across stays: A (left in the dendrogram) on the left.
  const sOf = k => T.nodes.find(n => n.key === k).s;
  assert.ok(Math.abs(sOf('A') + 1) < 1e-9 && Math.abs(sOf('F') - 1) < 1e-9);
  const colors = { bark: [120, 120, 120], ground: [40, 40, 40], bat: [160, 160, 160], eye: [255, 0, 0], tag: [255, 255, 255], tagHl: [0, 255, 200] };
  const S = treeState({ x: 1700, y: 0, w: 1600, h: 800 }, T, { seed: 2, fs: 31 });
  assert.equal(S.branches.length, D.edges.length);
  assert.equal(S.tags.length, 6);
  assert.ok(S.tags.find(g => g.text === 'A').hl);
  assert.ok(S.bats.some(b => b.key === 'A'), 'a bat on the highlighted leaf');
  assert.ok(S.branches.every(b => b.pts.every(p => p[1] < S.gy)), 'the crown above the ground');
  const edges = L.edges.map(e => ({ key: e.key, pts: e.pts.map(([x, y]) => [x + o.x, y + o.y]), rgb: e.rgb, w: e.w }));
  const labels = L.labels.map(l => ({ t: 'text', key: l.key, x: l.x + o.x, y: l.y + o.y, text: l.text, anchor: l.anchor, rot: l.rot, size: 1, rgb: l.rgb, alpha: 1 }));
  const blend = makeTreeBlend(edges, labels, [], S, colors, 31);
  assert.ok(S.twigs.length > 0, 'twigs');
  const f0 = blend(0);
  const paths = f0.prims.filter(p => p.t === 'path');
  assert.equal(paths.length, edges.length);
  const box = d => { const xs = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
    return [Math.min(...xs.map(p => p[0])), Math.min(...xs.map(p => p[1])), Math.max(...xs.map(p => p[0])), Math.max(...xs.map(p => p[1]))]; };
  edges.forEach((e, i) => {
    const want = [Math.min(...e.pts.map(p => p[0])), Math.min(...e.pts.map(p => p[1])), Math.max(...e.pts.map(p => p[0])), Math.max(...e.pts.map(p => p[1]))];
    assert.ok(box(paths[i].d).every((v, j) => Math.abs(v - want[j]) < 0.02), `edge ${i}`);
    assert.equal(paths[i].line.w, e.w);
  });
  const r3 = v => Math.round(v * 1000) / 1000;
  assert.deepEqual(f0.prims.filter(p => p.t === 'text').map(p => [p.text, r3(p.x), r3(p.y)]), labels.map(l => [l.text, r3(l.x), r3(l.y)]));
  const strip = f => JSON.stringify(f.prims.map(p => ({ ...p, rgb: p.rgb && p.rgb.map(Math.round), line: p.line && { ...p.line, rgb: p.line.rgb.map(Math.round) } })));
  assert.equal(strip(blend(1)), strip({ prims: treePrims(S, colors) }));
  // Hanging: no ground, the crown below the fork; bats="0" none, labels off no names.
  const H = treeState({ x: 0, y: 0, w: 1600, h: 800 }, treeFromPoints(D), { flip: false, bats: 0, labels: false });
  assert.ok(H.branches.every(b => b.pts.at(-1)[1] > H.fork[1]) && !H.bats.length && !H.tags.length);
  assert.ok(!treePrims(H, colors).some(p => p.rgb === colors.ground));
});

test('lightning bolt and moon: jagged lines from the top, on during the first 150 ms; the moon rises in the morph', () => {
  const L = boltLines(1920, 1080, 4);
  assert.ok(L.length >= 2 && L.length <= 3);
  assert.ok(L[0][0][1] < 0 && L[0].at(-1)[1] > 1080 * 0.5 && L[0].at(-1)[1] < 1080 * 0.9);
  assert.deepEqual(boltLines(1920, 1080, 4), L);
  const P = lightningPattern(3);
  assert.equal(boltAlpha(P, 100), 1);
  assert.equal(boltAlpha(P, P.end + 1), 0);
  const colors = { stone: [90, 90, 90], line: [150, 150, 150], ground: [30, 30, 30], grass: [100, 100, 100], ink: [255, 255, 255], moon: [240, 240, 220], moonLine: [240, 240, 220] };
  const items = [{ key: 'a', name: 'a', value: 2 }, { key: 'b', name: 'b', value: 1 }];
  const S = graveState({ x: 0, y: 0, w: 1200, h: 600 }, items, { moon: true });
  assert.ok(S.moon && S.moon.cx > 900 && S.moon.cy < 200);
  assert.equal(gravePrims(S, colors)[4].rgb, colors.moon);
  const R = items.map((it, i) => ({ key: it.key, value: it.value, foot: 100, end: 100 + it.value * 200, c0: 100 + i * 80, c1: 160 + i * 80, rgb: [200, 50, 50] }));
  const blend = makeGraveBlend(R, [], [], S, colors, 17);
  assert.ok(!blend(0).prims.some(p => p.rgb === colors.moon));
  const strip = f => JSON.stringify(f.prims.map(p => ({ ...p, rgb: p.rgb && p.rgb.map(Math.round) })));
  assert.equal(strip(blend(1)), strip({ prims: gravePrims(S, colors) }));
});

// --- <lines> (0.27.0) -------------------------------------------------------------

const LBOX = { w: 1600, h: 800 }, LO = { x: 0, y: 0 };
const lspec = (o = {}) => ({ x: null, y: [], series: null, density: null, band: [], bandwidth: null, fill: false, where: [], highlight: [],
  legend: true, xLabel: null, yLabel: null, range: null, xRange: null, ...o });
const lLay = (t, o) => resolveLines(layoutLines(t, lspec(o), LBOX, { fs: 31 }), R_THEME);
// Two methods, two runs each per round (rows out of order), with bands.
const RUNS = tableFromCSV(['runde,methode,lauf,minuten,q05,q95,q25,q75',
  '2,Messer,1,30,20,44,26,34', '1,Messer,1,40,30,52,36,44', '1,Messer,2,44,30,52,36,44', '2,Messer,2,34,20,44,26,34', '3,Messer,1,24,16,36,21,28',
  '1,Säge,1,50,38,64,45,55', '2,Säge,1,30,22,40,27,33', '3,Säge,1,-6,-12,0,-8,-4'].join('\n'));
const WIDE = tableFromCSV(['monat,Hokkaido,Butternut', '1,3,5', '2,4,', '3,6,7', '4,5,8'].join('\n'));
{
  const series = { x: 'monat', y: ['Hokkaido'] };
  assert.match(lLay(WIDE, { ...series, range: [0, 5] }).problems.join(), /clips the plot/);
  assert.match(lLay(WIDE, { ...series, xRange: [2, 4] }).problems.join(), /excludes data/);
  assert.doesNotMatch(lLay(WIDE, { ...series, range: [3, 6] }).problems.join(), /clips/);
}

test('lines: kde has area 1, peaks at the mode, Silverman bandwidth, factor scales', () => {
  const vals = [1, 2, 2.5, 3, 3, 3.2, 3.5, 4, 5, 9];
  const h = kdeBandwidth(vals);
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / 9);
  assert.ok(h > 0 && h <= 0.9 * sd * Math.pow(10, -0.2) + 1e-9, String(h));
  assert.ok(Math.abs(kdeBandwidth(vals, 2) - 2 * h) < 1e-12);
  assert.equal(kdeBandwidth([4], 1, 0.7), 0.7);
  assert.equal(kdeBandwidth([4, 4, 4], 2, 0.7), 1.4);
  const xs = Array.from({ length: 2001 }, (_, i) => -5 + i * 0.01);
  const d = kde(vals, h, xs);
  const area = d.reduce((s, v) => s + v * 0.01, 0);
  assert.ok(Math.abs(area - 1) < 0.01, String(area));
  const peak = xs[d.indexOf(Math.max(...d))];
  assert.ok(peak > 2.5 && peak < 3.6, String(peak));
});

test('lines: valueAt and clipX interpolate, flat beyond the ends', () => {
  const pts = [{ x: 0, y: 0 }, { x: 2, y: 4 }, { x: 4, y: 0 }];
  assert.equal(valueAt(pts, 1), 2);
  assert.equal(valueAt(pts, -3), 0);
  assert.equal(valueAt(pts, 9), 0);
  assert.equal(valueAt([], 1), null);
  assert.deepEqual(clipX(pts, 1, 3).map(p => [p.x, p.y]), [[1, 2], [2, 4], [3, 2]]);
});

test('lines: long data, rows per x averaged and sorted, series in data order, bands outside in', () => {
  const M = readLines(RUNS, lspec({ x: 'runde', y: ['minuten'], series: 'methode', band: [['q25', 'q75'], ['q05', 'q95']] }));
  assert.deepEqual(M.series.map(s => s.key), ['Messer', 'Säge']);
  assert.deepEqual(M.series[0].pts, [{ x: 1, y: 42 }, { x: 2, y: 32 }, { x: 3, y: 24 }]);
  const L = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', band: [['q25', 'q75'], ['q05', 'q95']] });
  const m = L.series[0];
  assert.deepEqual(m.bands.map(b => b.id), ['q05\u0001q95', 'q25\u0001q75'], 'widest first');
  assert.deepEqual(m.bands.map(b => b.alpha), [bandAlpha(0), bandAlpha(1)]);
  assert.ok(Math.abs(bandAlpha(1) - 0.2) < 1e-12);
  // y domain reaches below 0 for the negative value and its band.
  assert.ok(L.y.domain[0] <= -12 && L.y.domain[1] >= 64, String(L.y.domain));
  assert.deepEqual(L.x.domain, [1, 3]);
  assert.equal(L.y.title, 'minuten');
  assert.equal(L.x.title, 'runde');
  assert.deepEqual(L.legend.map(it => it.key), ['Messer', 'Säge']);
  // where= drops Säge, Messer keeps its colour; one series, no legend.
  const W1 = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', where: [{ col: 'methode', op: '=', value: 'Messer' }] });
  assert.equal(W1.series.length, 1);
  assert.equal(W1.legend.length, 0);
  const W2 = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', where: [{ col: 'methode', op: '=', value: 'Säge' }] });
  assert.equal(W2.series[0].color, 1);
  assert.deepEqual(W2.series[0].rgb, R_THEME.series[1]);
});

test('lines: wide data, one series per column, gaps skipped, band pair per series, errors', () => {
  const L = lLay(WIDE, { x: 'monat', y: ['Hokkaido', 'Butternut'] });
  assert.deepEqual(L.series.map(s => s.key), ['Hokkaido', 'Butternut']);
  assert.deepEqual(L.series[1].pts.map(p => p.x), [1, 3, 4]);
  assert.equal(L.y.title, null);
  assert.match(readLines(WIDE, lspec({ x: 'monat', y: ['Hokkaido', 'Butternut'], band: [['Hokkaido', 'Butternut']] })).problems[0], /one pair per column expected/);
  assert.throws(() => layoutLines(WIDE, lspec({ x: 'monat', y: ['Kürbis'] }), LBOX), /column "Kürbis" missing/);
  assert.throws(() => layoutLines(WIDE, lspec({ y: ['Hokkaido'] }), LBOX), /x= missing/);
  assert.throws(() => layoutLines(WIDE, lspec({ x: 'monat' }), LBOX), /y= or density= missing/);
  assert.throws(() => layoutLines(RUNS, lspec({ x: 'methode', y: ['minuten'] }), LBOX), /must contain numbers/);
  assert.throws(() => layoutLines(tableFromCSV('t,a,b\n1,1,\n2,2,'), lspec({ x: 't', y: ['a', 'b'] }), LBOX), /no numbers in column "b"/);
});

test('lines: highlight, x-range clips with interpolated ends, range fixes y', () => {
  const L = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', highlight: ['Säge'] });
  assert.deepEqual(L.series.map(s => [s.paint, s.w]), [['faint', 3], ['accent', 5]]);
  const C = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', xRange: [1.5, 2.5] });
  assert.deepEqual(C.series[0].pts.map(p => [p.x, p.y]), [[1.5, 37], [2, 32], [2.5, 28]]);
  assert.deepEqual(C.x.domain, [1.5, 2.5]);
  const R = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', range: [0, 100] });
  assert.deepEqual(R.y.domain, [0, 100]);
});

test('lines: density per series, area 1 on the grid, y from 0, fill from the baseline', () => {
  const L = lLay(RUNS, { density: 'minuten', series: 'methode', fill: true });
  assert.equal(L.series.length, 2);
  assert.equal(L.series[0].pts.length, DENSITY_STEPS + 1);
  assert.equal(L.y.domain[0], 0);
  assert.equal(L.y.title, 'Density');
  assert.equal(L.x.title, 'minuten');
  for (const s of L.series) {
    const step = s.pts[1].x - s.pts[0].x;
    const area = s.pts.reduce((sum, p) => sum + p.y * step, 0);
    assert.ok(Math.abs(area - 1) < 0.01, `${s.key}: ${area}`);
  }
  const h1 = L.series[0].h, B2 = lLay(RUNS, { density: 'minuten', series: 'methode', bandwidth: 2 });
  assert.ok(Math.abs(B2.series[0].h - 2 * h1) < 1e-9);
  // One value: the bandwidth falls back to a twentieth of the value span.
  const one = lLay(tableFromCSV('g,v\na,1\nb,5\nb,9'), { density: 'v', series: 'g' });
  assert.ok(Math.abs(one.series[0].h - 8 / 20) < 1e-9, String(one.series[0].h));
  const f = makeLinesBlend(L, L, LO, LO)(1);
  const fills = f.prims.filter(p => p.role === 'fill');
  assert.equal(fills.length, 2);
  const base = Math.round((L.plot.y + L.plot.h) * 10) / 10;
  assert.ok(fills.every(p => p.d.endsWith('Z') && p.d.includes(',' + base)), 'closed down to y = 0');
  assert.ok(fills.every(p => Math.abs(p.fill - 0.2) < 1e-12));
});

const pathPts = d => d.replace(/Z$/, '').split(/[ML]/).filter(Boolean).map(p => p.split(',').map(Number));

test('lines: frame order, band path closed with 2n points, curve with round caps, reveal cuts at half', () => {
  const L = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', band: [['q05', 'q95'], ['q25', 'q75']] });
  const f = makeLinesBlend(L, L, LO, LO)(1);
  const roles = f.prims.map(p => p.role);
  assert.ok(roles.lastIndexOf('band') < roles.indexOf('curve'), 'bands under the curves');
  const bands = f.prims.filter(p => p.role === 'band');
  assert.equal(bands.length, 4);
  assert.ok(bands.every(p => p.d.endsWith('Z')));
  assert.equal(pathPts(bands[0].d).length, 2 * 3);
  const curves = f.prims.filter(p => p.role === 'curve');
  assert.deepEqual(curves.map(p => p.key), ['Messer', 'Säge']);
  assert.ok(curves.every(p => p.fill === 0 && p.line.cap && p.line.w === 4));
  assert.equal(pathPts(curves[0].d).length, 3);
  const H = { ...L, reveal: 0.5 };
  const half = makeLinesBlend(H, H, LO, LO)(1);
  const mid = L.plot.x + L.plot.w / 2;
  for (const p of half.prims.filter(p => p.role === 'curve' || p.role === 'band')) {
    const xs = pathPts(p.d).map(q => q[0]);
    assert.ok(Math.max(...xs) <= mid + 0.1, `${p.role} ends at ${Math.max(...xs)} > ${mid}`);
  }
  const c0 = pathPts(half.prims.find(p => p.role === 'curve').d);
  assert.deepEqual(c0.map(q => q[0]), [L.plot.x, mid].map(v => Math.round(v * 10) / 10));
  // Messer at x = 2 is 32: the end point lies on the line from 42 to 32.
  const Y = v => L.plot.y + L.plot.h - (v - L.y.domain[0]) / (L.y.domain[1] - L.y.domain[0]) * L.plot.h;
  assert.ok(Math.abs(c0[1][1] - Y(32)) < 0.1);
  const Z = { ...L, reveal: 0 };
  assert.equal(makeLinesBlend(Z, Z, LO, LO)(1).prims.filter(p => p.role === 'curve').length, 0);
});

test('lines: blend between two, ends exact, series pair by name, resampled on the union of x', () => {
  const A = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode' });
  const B = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', where: [{ col: 'runde', op: '<=', value: 2 }], highlight: ['Messer'] });
  const OB = { x: 0, y: 40 };
  const blend = makeLinesBlend(A, B, LO, OB);
  const curve = (f, k) => pathPts(f.prims.find(p => p.role === 'curve' && p.key === k).d);
  const stillA = makeLinesBlend(A, A, LO, LO)(1), stillB = makeLinesBlend(B, B, OB, OB)(1);
  // Union of x: A has 1, 2, 3; B (round <= 2) has 1, 2; so 3 points each.
  assert.equal(curve(blend(0.5), 'Messer').length, 3);
  const same = (p, q) => { const a = new Set(p.map(v => v.join())), b = new Set(q.map(v => v.join())); return [...a].every(v => b.has(v)) && [...b].every(v => a.has(v)); };
  assert.ok(same(curve(blend(0), 'Messer'), curve(stillA, 'Messer')));
  assert.ok(same(curve(blend(1), 'Messer'), curve(stillB, 'Messer')), 'at e=1 the extra sample sits on the end point');
  assert.deepEqual(blend(1).prims.find(p => p.key === 'Messer').rgb, R_THEME.accent);
  // Lines on another x column (a density) still morph, by fractions of each plot.
  const D = lLay(RUNS, { density: 'minuten', series: 'methode' });
  const g = makeLinesBlend(A, D, LO, LO);
  assert.ok(same(curve(g(1), 'Säge'), curve(makeLinesBlend(D, D, LO, LO)(1), 'Säge')));
  // At e = 0 the samples of the density lie on the straight segments of A.
  const g0 = curve(g(0), 'Säge'), a0 = curve(stillA, 'Säge');
  assert.ok(a0.every(p => g0.some(q => q.join() === p.join())));
  assert.ok(g0.every(([x, y]) => { const i = a0.findIndex(p => p[0] >= x - 0.1); const p = a0[Math.max(0, i - 1)], q = a0[Math.max(0, i)];
    return Math.abs(q[0] === p[0] ? y - p[1] : p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]) - y) < 0.2; }));
  // A series on one side only fades.
  const W1 = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', where: [{ col: 'methode', op: '=', value: 'Messer' }] });
  assert.equal(makeLinesBlend(A, W1, LO, LO)(0.25).prims.find(p => p.key === 'Säge').alpha, 0.75);
});

test('lines: scatter points fall onto the curves', () => {
  const S = resolveFills(layoutScatter(RUNS, { x: parseAxis('runde'), y: parseAxis('minuten'), r: 8 }, LBOX), { fg: [255, 255, 255], accent: [1, 2, 3] });
  const L = lLay(RUNS, { x: 'runde', y: ['minuten'], series: 'methode', band: [['q05', 'q95']] });
  const f = makeFallBlend(S, L, LO, LO);
  const still = blendScatter(S, S, LO, LO, 1);
  const f0 = f(0);
  assert.deepEqual(f0.scatter.points.map(p => [p.x, p.y]), still.points.map(p => [p.x, p.y]));
  assert.ok(f0.lines.prims.every(p => p.alpha === 0), 'lines invisible at t=0');
  const T = fallTargets(L, LO);
  assert.equal(T.size, RUNS.rows.length);
  for (const p of f(0.79).scatter.points) {
    const t = T.get(p.row);
    assert.ok(Math.abs(p.x - t.x) < 1e-6 && Math.abs(p.y - t.y) < 1e-6, `${p.key} on its curve`);
  }
  // Both Messer runs of round 1 land on their mean.
  const r1 = RUNS.rows.filter(r => r.methode === 'Messer' && r.runde === 1).map(r => T.get(r).y);
  assert.equal(r1[0], r1[1]);
  assert.ok(f(1).scatter.points.every(p => p.alpha < 1e-9));
  const end = f(1).lines.prims.filter(p => p.alpha > 0.002).map(p => p.role).sort().join();
  const full = makeLinesBlend(L, L, LO, LO)(1).prims.map(p => p.role).sort().join();
  assert.equal(end, full);
  // Density: the points land on the density curve at their value.
  const D = lLay(RUNS, { density: 'minuten', series: 'methode' });
  const TD = fallTargets(D, LO);
  const row = RUNS.rows[0], s = D.series.find(x => x.key === row.methode);
  const Y = v => D.plot.y + D.plot.h - (v - D.y.domain[0]) / (D.y.domain[1] - D.y.domain[0]) * D.plot.h;
  assert.ok(Math.abs(TD.get(row).y - Y(valueAt(s.pts, row.minuten))) < 1e-9);
});

test('checkAttrs: lines', () => {
  assert.deepEqual(checkAttrs('lines', [['data', 'd'], ['x', 'runde'], ['y', 'minuten'], ['series', 'm'], ['band', 'a b'], ['fill', ''],
    ['reveal', ''], ['legend', 'off'], ['x-range', '0 1'], ['bandwidth', '2'], ['density', 'v'], ['morph', 'k']]), []);
  assert.match(checkAttrs('lines', [['reveal', 'slow']])[0], /allowed are , on, off/);
  assert.match(checkAttrs('lines', [['bands', 'a b']])[0], /did you mean band/);
});

// --- <lines stack> -----------------------------------------------------------------

// Three sources over four months, long; Wind misses month 3 (interpolated)
// and Gas only starts in month 2 (0 before).
const GEN = tableFromCSV(['m,src,v', '1,Solar,1', '1,Wind,4', '2,Solar,3', '2,Wind,2', '2,Gas,2', '3,Solar,5', '3,Gas,1', '4,Solar,2', '4,Wind,6', '4,Gas,2'].join('\n'));
const gspec = o => ({ x: 'm', y: ['v'], series: 'src', ...o });
// Visible primitives of two frames match within tol px, independent of order.
const frameKey = p => [p.role, p.t, p.key ?? p.text ?? '', p.divider ? 'd' : '', Math.round(p.y1 ?? p.y ?? 0)].join('|');
// Path points without repeats and without points in the middle of a straight
// piece (a curve sampled at x values it does not have gets those).
function dPts(d) {
  if (!d) return [];
  const ps = pathPts(d).filter((q, i, all) => !i || q.join() !== all[i - 1].join());
  const mid = (a, q, b) => Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) < 0.15
    && q[0] >= Math.min(a[0], b[0]) && q[0] <= Math.max(a[0], b[0]);
  return ps.filter((q, i) => i === 0 || i === ps.length - 1 || !mid(ps[i - 1], q, ps[i + 1])).flat();
}
const nums = p => [p.x, p.y, p.x1, p.y1, p.x2, p.y2, p.alpha, p.fill, p.line?.w, ...(p.rgb || []), ...dPts(p.d)].filter(v => v !== undefined);
function framesNear(f, g, tol = 0.25) {
  const vis = fr => fr.prims.filter(p => p.alpha > 0.002 && !(p.t === 'path' && (p.fill ?? 1) <= 0.002 && !p.line)).sort((p, q) => frameKey(p) < frameKey(q) ? -1 : frameKey(p) > frameKey(q) ? 1 : 0);
  const a = vis(f), b = vis(g);
  if (a.length !== b.length) return `${a.length} vs ${b.length} primitives: ${a.map(frameKey).join(' ; ')} /// ${b.map(frameKey).join(' ; ')}`;
  for (let i = 0; i < a.length; i++) {
    const ka = frameKey(a[i]), kb = frameKey(b[i]), na = nums(a[i]), nb = nums(b[i]);
    if (ka !== kb || na.length !== nb.length || na.some((v, j) => Math.abs(v - nb[j]) > tol)) return `${ka}: ${na.join()} vs ${kb}: ${nb.join()}`;
  }
  return '';
}

test('lines stack: union of x, interpolated inside, 0 outside, running totals per x', () => {
  const L = lLay(GEN, gspec({ stack: 'zero' }));
  assert.deepEqual(L.series.map(s => [s.key, s.level]), [['Solar', 0], ['Wind', 1], ['Gas', 2]]);
  const at = (k, x) => L.series.find(s => s.key === k).pts.find(p => p.x === x);
  assert.deepEqual(L.series[0].pts.map(p => p.x), [1, 2, 3, 4]);
  assert.equal(at('Solar', 1).lo, 0);
  assert.equal(at('Wind', 3).hi - at('Wind', 3).lo, 4, 'Wind at 3 between 2 and 6');
  assert.equal(at('Gas', 1).hi - at('Gas', 1).lo, 0, 'Gas before its first month');
  for (const [x, sum] of [[1, 5], [2, 7], [3, 10], [4, 10]]) {
    assert.equal(at('Gas', x).hi, sum, `top at ${x}`);
    assert.equal(at('Wind', x).lo, at('Solar', x).hi);
    assert.equal(at('Gas', x).y, at('Gas', x).hi);
  }
  assert.equal(L.y.domain[0], 0);
  assert.ok(L.y.domain[1] >= 10);
  assert.equal(L.fill, false);
  assert.equal(L.base, true);
  assert.deepEqual(L.legend.map(it => it.key), ['Solar', 'Wind', 'Gas']);
});

test('lines stack="percent": shares sum to 1 per x, ticks 0 to 100 %', () => {
  const L = lLay(GEN, gspec({ stack: 'percent' }));
  for (const p of L.series.find(s => s.key === 'Gas').pts) assert.ok(near(p.hi, 1), String(p.hi));
  assert.ok(near(L.series[0].pts[0].hi, 0.2));
  assert.deepEqual(L.y.domain, [0, 1]);
  assert.deepEqual(L.y.ticks.map(k => k.label.replace(/\s/g, ' ')), ['0 %', '25 %', '50 %', '75 %', '100 %']);
  assert.equal(L.y.title, 'Share');
});

test('lines stack: wiggle baseline (Byron/Wattenberg), inside-out order by peak', () => {
  // By hand: f0 = 1 -> 3, f1 = 2 -> 2. g'(1) = -((2/2) * 3 + (2 + 0/2) * 2) / (3 + 2) = -7/5.
  const g = wiggleBaseline([[1, 3], [2, 2]]);
  assert.equal(g[0], 0);
  assert.ok(near(g[1], -1.4), String(g[1]));
  // Uneven steps do not matter: the differences cancel the step width.
  assert.deepEqual(wiggleBaseline([[2, 2, 2]]), [0, 0, 0]);
  // Peaks at 0, 1, 2, 3; sums 6, 7, 7, 6: alternately below and above, the earliest innermost.
  assert.deepEqual(insideOut([[5, 1, 0, 0], [1, 5, 1, 0], [0, 1, 5, 1], [0, 0, 1, 5]]), [2, 0, 1, 3]);
  const L = lLay(GEN, gspec({ stack: 'wiggle' }));
  assert.equal(L.base, false);
  assert.deepEqual(L.y.ticks, []);
  assert.equal(L.y.title, null);
  // Centred: the river reaches as far above 0 as below.
  const top = Math.max(...L.series.flatMap(s => s.pts.map(p => p.hi))), bot = Math.min(...L.series.flatMap(s => s.pts.map(p => p.lo)));
  assert.ok(near(top, -bot, 1e-6), `${bot} .. ${top}`);
  // Smoothed: more samples than months, and still no negative thickness.
  assert.ok(L.series[0].pts.length > 4);
  assert.ok(L.series.every(s => s.pts.every(p => p.hi - p.lo >= -1e-9)));
  // Scale bar: a multiple of the tick step, with the unit from y.
  assert.ok(L.scaleBar && L.scaleBar.v > 0 && L.scaleBar.label.endsWith(' v'), JSON.stringify(L.scaleBar));
  const f = makeLinesBlend(L, L, LO, LO)(1);
  assert.ok(f.prims.some(p => p.t === 'text' && p.rot === -90 && p.text === L.scaleBar.label));
  assert.ok(!f.prims.some(p => p.t === 'line' && p.w === 2 && p.y1 === p.y2 && p.x2 - p.x1 > 100), 'no base line');
});

test('lines stack: monotone cubic through the points, never overshooting', () => {
  const xs = [0, 1, 2, 3, 4, 6], ys = [0, 0, 10, 0, 1, 1];
  const m = monotone(xs, ys, 16);
  assert.equal(m.xs.length, (xs.length - 1) * 16 + 1);
  for (let i = 0; i < xs.length; i++) assert.ok(near(m.ys[i * 16], ys[i]) && near(m.xs[i * 16], xs[i]));
  for (let i = 0; i < m.xs.length; i++) {
    const k = Math.min(xs.length - 2, Math.floor(i / 16));
    const lo = Math.min(ys[k], ys[k + 1]), hi = Math.max(ys[k], ys[k + 1]);
    assert.ok(m.ys[i] >= lo - 1e-9 && m.ys[i] <= hi + 1e-9, `${m.xs[i]}: ${m.ys[i]}`);
  }
});

test('lines stack: names inside the bands at the widest place, the ones without room left out', () => {
  const rows = ['x,s,v'];
  for (let x = 0; x <= 10; x++) rows.push(`${x},Base,1`, `${x},Peak,${10 - 2 * Math.abs(x - 5)}`, `${x},Thin,0.01`);
  const T = tableFromCSV(rows.join('\n'));
  const L = lLay(T, { x: 'x', y: ['v'], series: 's', stack: 'zero', labels: 'inside' });
  assert.deepEqual(L.legend, [], 'no legend with inside labels');
  const peak = L.labels.find(l => l.key === 'Peak');
  assert.ok(Math.abs(peak.x - 5) < 0.3, String(peak.x));
  const p = L.series.find(s => s.key === 'Peak');
  assert.ok(peak.y > valueAt(p.pts, peak.x, 'lo') && peak.y < valueAt(p.pts, peak.x, 'hi'));
  assert.ok(!L.labels.some(l => l.key === 'Thin'));
  assert.match(L.problems.join(), /no room in the band for "Thin"/);
  // The text colour has contrast to its band.
  assert.ok(L.labels.every(l => Array.isArray(l.rgb)));
  const f = makeLinesBlend(L, L, LO, LO)(1);
  assert.deepEqual(f.prims.filter(q => q.role === 'label').map(q => q.text).sort(), L.labels.map(l => l.text).sort());
  // Without stack: ignored, with a warning.
  assert.match(lLay(T, { x: 'x', y: ['v'], series: 's', labels: 'inside' }).problems.join(), /only applies together with stack/);
});

test('lines stack: negative values count 0 with a warning, band= ignored with a warning, highlight', () => {
  const T = tableFromCSV('m,a,b\n1,2,-3\n2,2,1');
  const L = lLay(T, { x: 'm', y: ['a', 'b'], stack: 'zero', band: [['a', 'b'], ['a', 'b']] });
  assert.equal(L.series[1].pts[0].hi, L.series[1].pts[0].lo);
  assert.match(L.problems.join(), /negative values count as 0/);
  assert.match(L.problems.join(), /band= does not apply together with stack=/);
  assert.ok(L.series.every(s => !s.bands.length));
  const H = lLay(GEN, gspec({ stack: 'zero', highlight: ['Wind'] }));
  const f = makeLinesBlend(H, H, LO, LO)(1);
  const fills = f.prims.filter(p => p.role === 'fill');
  assert.deepEqual(fills.map(p => p.rgb), [R_THEME.faint, R_THEME.accent, R_THEME.faint]);
  assert.ok(fills.every(p => p.fill === 1));
  const div = f.prims.filter(p => p.divider);
  assert.equal(div.length, 3);
  assert.ok(div.every(p => p.line.rgb === R_THEME.bg && p.fill === 0));
  // Stacked densities: the series add up on the shared grid.
  const D = lLay(RUNS, { density: 'minuten', series: 'methode', stack: 'zero' });
  assert.equal(D.series[1].pts.length, DENSITY_STEPS + 1);
  assert.ok(D.series[1].pts.every((p, i) => near(p.lo, D.series[0].pts[i].hi)));
});

test('lines stack: blend endpoints equal the static charts (curves, stack, percent, wiggle)', () => {
  const still = L => makeLinesBlend(L, L, LO, LO)(1);
  const C = lLay(GEN, gspec({})), S = lLay(GEN, gspec({ stack: 'zero' }));
  const P = lLay(GEN, gspec({ stack: 'percent' })), Wg = lLay(GEN, gspec({ stack: 'wiggle', labels: 'inside' }));
  for (const [A, B, name] of [[C, S, 'lines -> stack'], [S, C, 'stack -> lines'], [S, P, 'stack -> percent'], [P, S, 'percent -> stack'], [S, Wg, 'stack -> wiggle'], [Wg, P, 'wiggle -> percent']]) {
    const b = makeLinesBlend(A, B, LO, LO);
    assert.equal(framesNear(b(0), still(A)), '', `${name} at 0`);
    assert.equal(framesNear(b(1), still(B)), '', `${name} at 1`);
  }
  // lines -> stack: curves rise first (at 0.3 no area yet), areas come in after.
  const m = makeLinesBlend(C, S, LO, LO);
  assert.ok(!m(0.3).prims.some(p => p.role === 'fill'));
  const mid = m(0.65);
  assert.ok(mid.prims.some(p => p.role === 'fill' && p.fill > 0.3 && p.fill < 0.7));
  assert.ok(mid.prims.some(p => p.role === 'curve' && !p.divider && p.alpha > 0.3));
  // At 0.6 the curves lie on the running totals of the stack.
  const top = f => pathPts(f.prims.find(p => p.role === 'curve' && !p.divider && p.key === 'Gas').d);
  const div = pathPts(still(S).prims.find(p => p.divider && p.key === 'Gas').d);
  assert.ok(top(m(0.6)).every((q, i) => Math.abs(q[1] - div[i][1]) < 0.2));
});

test('lines stack: reveal cuts the areas, dividers and names', () => {
  const L = lLay(GEN, gspec({ stack: 'wiggle', labels: 'inside' }));
  const H = { ...L, reveal: 0.5 };
  const f = makeLinesBlend(H, H, LO, LO)(1);
  const mid = L.plot.x + L.plot.w / 2;
  const parts = f.prims.filter(p => p.role === 'fill' || p.role === 'curve');
  assert.equal(parts.length, 2 * L.series.length);
  for (const p of parts) assert.ok(Math.max(...pathPts(p.d).map(q => q[0])) <= mid + 0.1);
  assert.ok(f.prims.filter(p => p.role === 'label').every(p => p.x <= mid));
  const Z = { ...L, reveal: 0 };
  assert.equal(makeLinesBlend(Z, Z, LO, LO)(1).prims.filter(p => p.role === 'fill').length, 0);
});

test('checkAttrs: lines stack and labels', () => {
  assert.deepEqual(checkAttrs('lines', [['stack', ''], ['labels', 'inside']]), []);
  for (const v of ['zero', 'percent', 'wiggle', 'off']) assert.deepEqual(checkAttrs('lines', [['stack', v]]), []);
  assert.match(checkAttrs('lines', [['stack', 'silhouette']])[0], /allowed are/);
  assert.match(checkAttrs('lines', [['labels', 'off']])[0], /allowed are inside, legend/);
});

// --- cmap= forms: JSON file, hex list, accent ---------------------------------

test('parseCmap: file, hex list, accent, name, empty', () => {
  assert.deepEqual(parseCmap('assets/cmap.json'), { kind: 'file', url: 'assets/cmap.json' });
  assert.equal(parseCmap('x.JSON?v=2').kind, 'file');
  assert.deepEqual(parseCmap('#000 #d00000'), { kind: 'hex', stops: [[0, 0, 0], [208, 0, 0]] });
  assert.deepEqual(parseCmap('#fff,#000, #f00').stops, [[255, 255, 255], [0, 0, 0], [255, 0, 0]]);
  assert.deepEqual(parseCmap('accent'), { kind: 'accent', rev: false });
  assert.deepEqual(parseCmap('accent_r'), { kind: 'accent', rev: true });
  assert.deepEqual(parseCmap('viridis_r'), { kind: 'name', name: 'viridis_r' });
  assert.equal(parseCmap('#000').kind, 'name', 'one colour is no map');
  assert.equal(parseCmap('#000 nope').kind, 'name');
  assert.equal(parseCmap(''), null);
  assert.equal(parseCmap(null), null);
});

test('colormapFromHex: short form; accentStops; cmapStops', () => {
  assert.deepEqual(colormapFromHex(['#f80', 'abc']), [[255, 136, 0], [170, 187, 204]]);
  assert.equal(colormapFromHex(['#ff80']), null);
  const th = { bg: [10, 20, 30], accent: [200, 0, 15] };
  assert.deepEqual(accentStops(th), [[10, 20, 30], [200, 0, 15]]);
  assert.deepEqual(accentStops(th, true), [[200, 0, 15], [10, 20, 30]]);
  assert.deepEqual(cmapStops('accent', th).stops, [[10, 20, 30], [200, 0, 15]]);
  assert.deepEqual(cmapStops(null, { ...th, cmap: 'viridis' }).stops[0], [68, 1, 84], 'empty: the theme default');
  assert.deepEqual(cmapStops('a.json', th, [[1, 2, 3], [4, 5, 6]]), { stops: [[1, 2, 3], [4, 5, 6]], problem: null });
  assert.match(cmapStops('a.json', th, null).problem, /colormap file a\.json could not be loaded/);
  const u = cmapStops('jet', th);
  assert.match(u.problem, /unknown colormap jet/);
  assert.deepEqual(u.stops, colormap('viridis'));
});

test('resolveMatrix: hex stops, loaded file, accent from the theme, unknown name', () => {
  const big = M => M.links[0].rgb;   // Hexe/Hexe, the largest cell
  assert.deepEqual(big(mlay({ cmap: '#000 #d00000' })), [208, 0, 0]);
  assert.deepEqual(big(mlay({ cmap: { src: 'x.json', loaded: [[0, 0, 0], [0, 0, 255]] } })), [0, 0, 255]);
  const A = mlay({ cmap: 'accent' });
  assert.deepEqual(big(A), FLOW_THEME.accent);
  assert.deepEqual(A.problems, []);
  assert.deepEqual(big(mlay({ cmap: 'accent_r' })), FLOW_THEME.bg);
  const other = resolveMatrix(layoutMatrix(KOST(), mxspec({ cmap: 'accent' }), FBOX, { fs: 31 }), { ...FLOW_THEME, accent: [250, 0, 0] });
  assert.deepEqual(big(other), [250, 0, 0], 'follows the theme at resolve time');
  const bad = mlay({ cmap: { src: 'gone.json', loaded: null } });
  assert.match(bad.problems[0], /colormap file gone\.json could not be loaded/);
  assert.deepEqual(big(bad), colormap('viridis').at(-1));
  assert.doesNotMatch(mlay({ cmap: 'nope' }).problems[0], /only built-in/);
});

test('layoutScatter: hex stops give a gradient legend', () => {
  const stops = parseCmap('#000 #d00000').stops;
  const L = layoutScatter(T, spec({ color: parseAxis('hoehe'), stops }), box);
  assert.equal(L.legend.kind, 'bar');
  assert.deepEqual(L.legend.stops, stops);
  assert.deepEqual(L.points.find(p => p.key === 'C').rgb, [208, 0, 0]);
});

test('layoutMatrix: the turned y-title keeps clear of the widest row name', () => {
  const fs = 31, gap = fs * 0.5, measure = t => String(t).length * fs * 0.56;
  const long = tableFromCSV(['ist,a,b', 'Ein sehr langer Klassenname,5,1', 'kurz,2,7'].join('\n'), 'ist');
  for (const w of [1600, 700]) {
    const M = layoutMatrix(long, mxspec({ of: ['a', 'b'] }), { w, h: 600 }, { fs, measure });
    const yt = M.labels.find(t => t.key === 'yt');
    const rows = M.labels.filter(t => t.key.startsWith('r\u0001'));
    const rowLeft = Math.min(...rows.map(t => t.x - t.w));
    assert.equal(yt.rot, -90);
    assert.ok(yt.x + fs / 2 + gap * 0.99 <= rowLeft, `title right edge ${yt.x + fs / 2} vs rows from ${rowLeft}`);
    assert.ok(yt.x - fs / 2 >= -1e-9, 'title inside the box');
    const xt = M.labels.find(t => t.key === 'xt'), cols = M.labels.filter(t => t.key.startsWith('c\u0001'));
    assert.ok(xt.y + fs / 2 <= Math.min(...cols.map(t => t.y)) - fs / 2, 'x-title above the column names');
    assert.ok(xt.y - fs / 2 >= -1e-9);
  }
});

test('cameraPairs: a title pair alone does not force stay', () => {
  const slide = { localName: 'slide' }, div = { localName: 'div' };
  const h1 = { localName: 'h1', parentElement: slide }, h1b = { localName: 'h1', parentElement: slide };
  const nested = { localName: 'h1', parentElement: div }, p = { localName: 'p', parentElement: slide };
  assert.deepEqual(cameraPairs([[h1, h1b]]), []);
  assert.equal(transitionKind(null, cameraPairs([[h1, h1b]]).length > 0), 'travel');
  assert.deepEqual(cameraPairs([[h1, h1b], [p, p]]), [[p, p]]);
  assert.equal(transitionKind(null, cameraPairs([[h1, h1b], [p, p]]).length > 0), 'stay');
  assert.equal(cameraPairs([[nested, h1]]).length, 1, 'an <h1> inside a box is no title');
  assert.equal(cameraPairs([[h1, p]]).length, 1, 'a title into body text counts');
});

test('standInSides: data-ax-side of the stand-ins, in the order the engine makes them', () => {
  // Different content: the incoming stand-in first (under), the outgoing one above it.
  assert.deepEqual(standInSides(false), ['in', 'out']);
  // Same content: one stand-in that is both.
  assert.deepEqual(standInSides(true), ['both']);
});

test('duplicateIds: identical copies pass, different elements are reported', () => {
  const g = '<linearGradient id="g"></linearGradient>';
  assert.deepEqual(duplicateIds([{ id: 'g', html: g, slide: 0 }, { id: 'g', html: g, slide: 1 }]), []);
  assert.deepEqual(duplicateIds([{ id: 'g', html: g, slide: 0 }, { id: 'x', html: '<b id="x"></b>', slide: 1 },
    { id: 'g', html: '<clipPath id="g"></clipPath>', slide: 4 }, { id: 'g', html: g, slide: 2 }]), [{ id: 'g', slides: [0, 2, 4] }]);
  assert.deepEqual(duplicateIds([{ id: '', html: 'a', slide: 0 }, { id: '', html: 'b', slide: 1 }]), []);
});

// --- outline (?edit) --------------------------------------------------------

const lk = cams => cams.map(c => ({ pairs: c || 1, camera: c }));

test('outline chains: runs joined by camera pairs', () => {
  assert.deepEqual(chains([]), []);
  assert.deepEqual(chains(lk([0, 0, 0, 0])), [], 'title pairs only: no chain');
  assert.deepEqual(chains(lk([1, 2, 0, 0])), [{ from: 0, to: 2 }]);
  assert.deepEqual(chains(lk([1, 0, 0, 3, 1])), [{ from: 0, to: 1 }, { from: 3, to: 5 }]);
  assert.deepEqual(chains(lk([0, 0, 1])), [{ from: 2, to: 3 }], 'chain reaching the last slide');
  assert.deepEqual(chains([{ pairs: 0, camera: 0 }, { pairs: 0, camera: 0 }]), []);
});

test('outline unitAt: chain or single slide', () => {
  const C = [{ from: 1, to: 3 }, { from: 5, to: 6 }];
  assert.deepEqual(unitAt(0, C), { from: 0, to: 0 });
  assert.deepEqual(unitAt(1, C), { from: 1, to: 3 });
  assert.deepEqual(unitAt(3, C), { from: 1, to: 3 });
  assert.deepEqual(unitAt(4, C), { from: 4, to: 4 });
  assert.deepEqual(unitAt(6, C), { from: 5, to: 6 });
});

test('outline applyMove: gaps counted in the original order', () => {
  const L = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(applyMove(L, 1, 2, 4), ['a', 'd', 'b', 'c', 'e']);
  assert.deepEqual(applyMove(L, 3, 3, 1), ['a', 'd', 'b', 'c', 'e']);
  assert.deepEqual(applyMove(L, 0, 0, 3), ['b', 'c', 'a', 'd', 'e'], 'forward');
  assert.deepEqual(applyMove(L, 4, 4, 2), ['a', 'b', 'e', 'c', 'd'], 'backward');
  assert.deepEqual(applyMove(L, 2, 4, 0), ['c', 'd', 'e', 'a', 'b'], 'range to k=0');
  assert.deepEqual(applyMove(L, 0, 1, 5), ['c', 'd', 'e', 'a', 'b'], 'range to k=n');
  for (const k of [1, 2, 3, 4]) assert.deepEqual(applyMove(L, 1, 3, k), L, `noop k=${k}`);
  const copy = applyMove(L, 2, 2, 2);
  assert.deepEqual(copy, L);
  assert.notEqual(copy, L, 'noop returns a copy');
  assert.deepEqual(L, ['a', 'b', 'c', 'd', 'e'], 'input untouched');
});

test('outline planMove: breaks of chained links', () => {
  const C = [{ from: 1, to: 3 }, { from: 5, to: 7 }], n = 9;
  const br = (unit, k) => planMove(n, C, unit, k).breaks;
  assert.deepEqual(planMove(n, C, { from: 2, to: 2 }, 0),
    { from: [2, 2], to: 0, noop: false, breaks: [{ a: 1, b: 2 }, { a: 2, b: 3 }] }, 'out of the middle');
  assert.deepEqual(br({ from: 3, to: 3 }, 9), [{ a: 2, b: 3 }], 'off the chain end');
  assert.deepEqual(br({ from: 1, to: 1 }, 0), [{ a: 1, b: 2 }], 'off the chain start');
  assert.deepEqual(br({ from: 2, to: 2 }, 4), [{ a: 1, b: 2 }, { a: 2, b: 3 }],
    'out of the middle to the right of the chain');
  assert.deepEqual(br({ from: 1, to: 3 }, 9), [], 'whole chain');
  assert.deepEqual(br({ from: 1, to: 3 }, 0), []);
  assert.deepEqual(br({ from: 0, to: 0 }, 5), [], 'between two chains is no break');
  assert.deepEqual(br({ from: 0, to: 0 }, 6), [{ a: 5, b: 6 }], 'drop inside a foreign chain');
  assert.deepEqual(br({ from: 1, to: 3 }, 7), [{ a: 6, b: 7 }], 'chain dropped inside another chain');
  const nop = planMove(n, C, { from: 2, to: 2 }, 3);
  assert.equal(nop.noop, true);
  assert.deepEqual(nop.breaks, [], 'noop breaks nothing');
  assert.equal(planMove(n, C, { from: 1, to: 3 }, 2).noop, true, 'drop inside itself');
  assert.deepEqual(planMove(n, [], { from: 4, to: 4 }, 0), { from: [4, 4], to: 0, noop: false, breaks: [] });
});

test('outline ruleGap and isBackupDrop: the rule after the last live slide', () => {
  assert.equal(ruleGap([]), 0);
  assert.equal(ruleGap([false, false, false]), 3, 'no backup: after the last slide');
  assert.equal(ruleGap([false, false, true, true]), 2);
  assert.equal(ruleGap([false, true, false, true]), 3, 'a hidden slide in the middle stays left of the rule');
  assert.equal(ruleGap([true, true]), 0, 'all hidden');
  assert.equal(isBackupDrop(1, 2, true), false, 'above the rule');
  assert.equal(isBackupDrop(3, 2, false), true, 'past the rule');
  assert.equal(isBackupDrop(2, 2, false), false, 'at the rule, pointer above it');
  assert.equal(isBackupDrop(2, 2, true), true, 'at the rule, pointer below it');
});

test('outline rangeAfterMove: new position of the moved range', () => {
  const L = ['a', 'b', 'c', 'd', 'e', 'f'];
  for (const [i, j, k] of [[1, 2, 5], [3, 4, 0], [0, 0, 6], [2, 3, 1], [1, 3, 2], [4, 5, 6]]) {
    const [a, b] = rangeAfterMove(i, j, k);
    assert.deepEqual(applyMove(L, i, j, k).slice(a, b + 1), L.slice(i, j + 1), `${i}-${j} to ${k}`);
  }
  assert.deepEqual(rangeAfterMove(1, 2, 5), [3, 4]);
  assert.deepEqual(rangeAfterMove(3, 4, 0), [0, 1]);
  assert.deepEqual(rangeAfterMove(1, 3, 2), [1, 3], 'noop');
});

test('outline planDrop: move plus set-attr hidden when the state changes', () => {
  // 0..3 live (chain 2-3), 4..5 hidden; the rule is at gap 4.
  const H = [false, false, false, false, true, true], C = [{ from: 2, to: 3 }], n = 6;
  const d = (u, k, b) => planDrop(n, C, H, u, k, b);
  assert.deepEqual(d({ from: 0, to: 0 }, 2, false).ops, [{ op: 'move', from: [0, 0], to: 2 }], 'inside the talk: move only');
  assert.deepEqual(d({ from: 4, to: 4 }, 6, true).ops, [{ op: 'move', from: [4, 4], to: 6 }], 'inside the backup: move only');
  assert.deepEqual(d({ from: 1, to: 1 }, 5, true).ops,
    [{ op: 'move', from: [1, 1], to: 5 }, { op: 'set-attr', from: [4, 4], name: 'hidden', value: true }], 'into the backup');
  assert.deepEqual(d({ from: 5, to: 5 }, 0, false).ops,
    [{ op: 'move', from: [5, 5], to: 0 }, { op: 'set-attr', from: [0, 0], name: 'hidden', value: false }], 'back into the talk');
  const whole = d({ from: 2, to: 3 }, 6, true);
  assert.deepEqual(whole.ops, [{ op: 'move', from: [2, 3], to: 6 }, { op: 'set-attr', from: [4, 5], name: 'hidden', value: true }], 'whole chain');
  assert.deepEqual(whole.breaks, []);
  const inPlace = d({ from: 3, to: 3 }, 4, true);
  assert.equal(inPlace.noop, false);
  assert.equal(inPlace.move, false);
  assert.deepEqual(inPlace.ops, [{ op: 'set-attr', from: [3, 3], name: 'hidden', value: true }], 'last live slide just below the rule');
  assert.deepEqual(inPlace.breaks, [{ a: 2, b: 3 }], 'hiding a chain end breaks it');
  assert.deepEqual(d({ from: 4, to: 4 }, 4, false).ops, [{ op: 'set-attr', from: [4, 4], name: 'hidden', value: false }], 'first backup just above the rule');
  assert.equal(d({ from: 4, to: 4 }, 4, true).noop, true, 'first backup at its place');
  assert.equal(d({ from: 1, to: 1 }, 1, false).noop, true);
  assert.equal(d({ from: 1, to: 1 }, 5, true).hide, true);
  assert.equal(d({ from: 0, to: 0 }, 2, false).hide, null);
});

// --- editops (?edit editor panel) --------------------------------------------

const S = (id, extra = '', body = '') => `<slide id="${id}"${extra}>${body}</slide>`;
// Original state and ctx for the inverse tests: attrs come from the sources.
function edState(sources, deck = new Map()) {
  return { sources, attrs: sources.map(s => parseTag(s).attrs), deck };
}
function edCtx(st) {
  const v = x => (x === undefined ? null : x);
  return { sources: st.sources, attr: (i, n) => v(st.attrs[i].get(n)), deckAttr: n => v(st.deck.get(n)) };
}
function roundTrip(st, ops) {
  const inv = editInverse(ops, edCtx(st));
  assert.deepEqual(applyOps([...ops, ...inv], st), applyOps([], st), JSON.stringify(ops));
  return inv;
}
const ED = edState(['a', 'b', 'c', 'd', 'e'].map(x => S(x)));

test('editops inverse: move forward, backward, noop', () => {
  assert.deepEqual(roundTrip(ED, [{ op: 'move', from: [1, 2], to: 4 }]), [{ op: 'move', from: [2, 3], to: 1 }]);
  assert.deepEqual(roundTrip(ED, [{ op: 'move', from: [3, 3], to: 1 }]), [{ op: 'move', from: [1, 1], to: 4 }]);
  assert.deepEqual(roundTrip(ED, [{ op: 'move', from: [3, 4], to: 0 }]), [{ op: 'move', from: [0, 1], to: 5 }]);
  assert.deepEqual(roundTrip(ED, [{ op: 'move', from: [1, 2], to: 3 }]), [], 'noop');
  assert.deepEqual(applyOps([{ op: 'move', from: [1, 2], to: 4 }], ED).sources, [S('a'), S('d'), S('b'), S('c'), S('e')]);
});

test('editops inverse: set-attr, replace, insert, delete', () => {
  assert.deepEqual(roundTrip(ED, [{ op: 'set-attr', from: [1, 2], name: 'hidden', value: true }]),
    [{ op: 'set-attr', from: [1, 2], name: 'hidden', value: false }]);
  assert.deepEqual(roundTrip(ED, [{ op: 'replace', from: [2, 2], source: S('x', ' bare') }]),
    [{ op: 'replace', from: [2, 2], source: S('c') }]);
  assert.deepEqual(roundTrip(ED, [{ op: 'insert', to: 5, source: S('x') }]), [{ op: 'delete', from: [5, 5] }]);
  assert.deepEqual(roundTrip(ED, [{ op: 'delete', from: [1, 3] }]),
    [{ op: 'insert', to: 1, source: S('b') }, { op: 'insert', to: 2, source: S('c') }, { op: 'insert', to: 3, source: S('d') }]);
  const after = applyOps([{ op: 'replace', from: [2, 2], source: S('x', ' bare') }], ED);
  assert.equal(after.attrs[2].get('bare'), true, 'replace reads the attrs of the new source');
});

test('editops inverse: set-attr on a range with mixed old values', () => {
  const st = edState([S('a', ' layout="split"'), S('b', ' layout="split"'), S('c'), S('d', ' layout="full"'), S('e')]);
  const inv = roundTrip(st, [{ op: 'set-attr', from: [0, 4], name: 'layout', value: 'full' }]);
  assert.deepEqual(inv, [
    { op: 'set-attr', from: [0, 1], name: 'layout', value: 'split' },
    { op: 'set-attr', from: [2, 2], name: 'layout', value: false },
    { op: 'set-attr', from: [3, 3], name: 'layout', value: 'full' },
    { op: 'set-attr', from: [4, 4], name: 'layout', value: false }]);
  roundTrip(st, [{ op: 'set-attr', from: [0, 2], name: 'layout', value: null }]);
});

test('editops inverse: deck attributes', () => {
  const st = edState(ED.sources, new Map([['theme', 'dark']]));
  assert.deepEqual(roundTrip(st, [{ op: 'set-attr', target: 'deck', name: 'theme', value: 'light' }]),
    [{ op: 'set-attr', target: 'deck', name: 'theme', value: 'dark' }]);
  assert.deepEqual(roundTrip(st, [{ op: 'set-attr', target: 'deck', name: 'progress', value: true },
                                  { op: 'set-attr', target: 'deck', name: 'progress', value: 'x' }]),
    [{ op: 'set-attr', target: 'deck', name: 'progress', value: true },
     { op: 'set-attr', target: 'deck', name: 'progress', value: false }], 'second op sees the first');
});

test('editops inverse: a chain of insert, move, set-attr, replace, delete round-trips', () => {
  const st = edState([S('a'), S('b', ' hidden'), S('c'), S('d'), S('e', ' layout="split"')]);
  const ops = [
    { op: 'insert', to: 2, source: S('n', ' hidden') },           // a b n c d e
    { op: 'move', from: [1, 2], to: 6 },                          // a c d e b n
    { op: 'set-attr', from: [4, 5], name: 'hidden', value: false },
    { op: 'set-attr', from: [3, 4], name: 'layout', value: 'full' },
    { op: 'replace', from: [0, 0], source: S('A', ' bare') },
    { op: 'delete', from: [3, 4] },                               // A c d n
  ];
  const inv = roundTrip(st, ops);
  assert.equal(inv[0].op, 'insert');
  assert.equal(inv[inv.length - 1].op, 'delete', 'the insert is undone last');
  // Lazy ctx: attributes are read on the slide's original index, after the move.
  const reads = [];
  editInverse(ops, { sources: st.sources, deckAttr: () => null,
    attr: (i, n) => { reads.push(`${i}.${n}`); return st.attrs[i].get(n) ?? null; } });
  assert.deepEqual(reads, ['1.hidden', '4.layout', '1.layout'], 'b and e via ctx on their old index, n from its source');
  // Several ops on one slide in the same batch.
  roundTrip(st, [{ op: 'set-attr', from: [2, 2], name: 'hidden', value: true },
                 { op: 'set-attr', from: [2, 2], name: 'hidden', value: false },
                 { op: 'move', from: [2, 2], to: 0 }, { op: 'delete', from: [0, 0] }]);
});

test('editops parseTag', () => {
  const t = parseTag(`<!-- <x> --><SLIDE ID='t' Bare layout=split title="a > b" data-x = "1">body</SLIDE>`);
  assert.equal(t.name, 'slide');
  assert.deepEqual([...t.attrs], [['id', 't'], ['bare', true], ['layout', 'split'], ['title', 'a > b'], ['data-x', '1']]);
  assert.deepEqual([...parseTag('<slide>').attrs], []);
  assert.deepEqual([...parseTag('<slide hidden/>').attrs], [['hidden', true]]);
  assert.equal(parseTag('just text'), null);
  assert.equal(parseTag('<slide id="x'), null, 'unclosed');
});

test('editops stripId', () => {
  assert.equal(stripId('<slide id="a" bare>x</slide>'), '<slide bare>x</slide>', 'first');
  assert.equal(stripId('<slide bare id="a">x</slide>'), '<slide bare>x</slide>', 'last');
  assert.equal(stripId('<slide id="a">x</slide>'), '<slide>x</slide>', 'only');
  assert.equal(stripId("<SLIDE layout=split ID='a' bare>"), '<SLIDE layout=split bare>', 'uppercase, single quotes');
  assert.equal(stripId('<slide id=a>'), '<slide>', 'unquoted');
  assert.equal(stripId('<slide bare><p id="p">x</p></slide>'), '<slide bare><p id="p">x</p></slide>', 'no id, inner ids stay');
  assert.equal(stripId('<slide title="id=x">'), '<slide title="id=x">', 'id in a value');
});

test('editops selectionRange / extendSelection', () => {
  assert.deepEqual(selectionRange(3, 1), [1, 3]);
  assert.deepEqual(selectionRange(2, 2), [2, 2]);
  assert.equal(extendSelection(2, 2, 1, 5), 3);
  assert.equal(extendSelection(2, 4, 1, 5), 4, 'clamped at the end');
  assert.equal(extendSelection(2, 0, -1, 5), 0, 'clamped at the start');
  assert.deepEqual(selectionRange(2, extendSelection(2, 2, -1, 5)), [1, 2]);
});

test('editops isPlain', () => {
  assert.equal(isPlain('<slide id="a"><h1>Hi</h1><p>text</p><img src="x.png"></slide>'), true);
  assert.equal(isPlain('<slide><scatter data="d" x="a" y="b"></scatter></slide>'), false);
  assert.equal(isPlain('<slide><demo src="d.html"></demo></slide>'), false);
  assert.equal(isPlain('<slide><BARS data="d"></BARS></slide>'), false, 'case');
  assert.equal(isPlain('<slide texture><h1>S</h1></slide>'), false);
  assert.equal(isPlain('<slide sound="x.mp3"><h1>S</h1></slide>'), false);
  assert.equal(isPlain('<slide ghost></slide>'), false);
  assert.equal(isPlain('<slide><script>1</script></slide>'), false);
  assert.equal(isPlain('<slide><p>a scatter plot, &lt;bars&gt;</p></slide>'), true, 'words in text');
  assert.equal(isPlain('<slide><!-- <bars data="d"></bars> --><p>x</p></slide>'), true, 'comment');
  assert.equal(isPlain('<slide title="texture"><p>x</p></slide>'), true, 'attribute value');
});

test('editops splitBlocks', () => {
  const a = '<slide id="a"><h1>A</h1></slide>';
  assert.deepEqual(splitBlocks(a), [a]);
  assert.deepEqual(splitBlocks(`  <!-- 1 -->\n${a}\n<!-- 2 -->\n${a}\n\n${a} <!-- end -->\n`), [a, a, a]);
  assert.deepEqual(splitBlocks('hello world'), []);
  assert.deepEqual(splitBlocks(''), []);
  assert.deepEqual(splitBlocks(`text ${a}`), [], 'text before');
  assert.deepEqual(splitBlocks(`${a} text`), [], 'text after');
  assert.deepEqual(splitBlocks('<slide><h1>x</h1>'), [], 'unclosed');
  assert.deepEqual(splitBlocks('<slides></slides>'), [], 'other tag');
  const inner = '<slide><slider value="3"></slider><p>x</p><!-- </slide> --><b>y</b></slide>';
  assert.deepEqual(splitBlocks(inner), [inner], 'inner tags and comments');
  assert.deepEqual(splitBlocks('<slide><p title="</slide>">x</p></slide>'), [], 'like deckedit.py, </slide> in a value closes');
  const mixed = '<SLIDE Bare><h1>M</h1></Slide>';
  assert.deepEqual(splitBlocks(`${mixed}\n<!--x-->${a}`), [mixed, a], 'mixed case');
  assert.deepEqual(splitBlocks(`${a}<!-- open`), [], 'unclosed comment');
});

test('editops history: push, undo, redo, prune, cap', () => {
  const E = (b, a) => ({ beforeRev: b, afterRev: a, ops: [], inverse: [] });
  let h = { undo: [], redo: [] };
  h = pushEntry(h, E('r0', 'r1'));
  h = pushEntry(h, E('r1', 'r2'));
  assert.equal(undoEntry(h, 'r1'), null, 'wrong revision');
  const u = undoEntry(h, 'r2');
  assert.equal(u.entry.afterRev, 'r2');
  assert.equal(h.undo.length, 2, 'no mutation');
  h = u.h;
  assert.deepEqual([h.undo.length, h.redo.length], [1, 1]);
  assert.equal(redoEntry(h, 'r2'), null);
  const r = redoEntry(h, 'r1');
  assert.equal(r.entry.beforeRev, 'r1');
  assert.deepEqual([r.h.undo.length, r.h.redo.length], [2, 0]);
  assert.equal(pushEntry(h, E('r1', 'r3')).redo.length, 0, 'push clears redo');
  assert.equal(pruneHistory(h, 'r1'), h, 'fits');
  assert.deepEqual(pruneHistory(h, 'rX'), { undo: [], redo: [] }, 'changed by other means');
  const onlyRedo = undoEntry(h, 'r1').h;
  assert.deepEqual([onlyRedo.undo.length, onlyRedo.redo.length], [0, 2]);
  assert.equal(pruneHistory(onlyRedo, 'r0'), onlyRedo, 'empty undo: top redo beforeRev');
  assert.deepEqual(pruneHistory(onlyRedo, 'r1'), { undo: [], redo: [] });
  const empty = { undo: [], redo: [] };
  assert.equal(pruneHistory(empty, 'r9'), empty);
  let big = { undo: [], redo: [] };
  for (let i = 0; i < 105; i++) big = pushEntry(big, E(`r${i}`, `r${i + 1}`));
  assert.equal(big.undo.length, 100);
  assert.equal(big.undo[0].beforeRev, 'r5', 'the oldest go');
  assert.deepEqual(JSON.parse(JSON.stringify(big)), big, 'plain JSON');
});

// --- Slide templates of ?edit (core/templates.js) ----------------------------------

// Warnings for a template source as the deck would give them: every opening tag
// through checkAttrs (attributes from parseTag at the tag), unknown tags.
const TPL_HTML = new Set(['slide', 'h1', 'h2', 'h3', 'p', 'ul', 'ol', 'li', 'img', 'div', 'span', 'b', 'i', 'small', 'br', 'blockquote', 'cite']);
function lintTemplate(source) {
  const out = [];
  for (const m of source.matchAll(/<([a-zA-Z][\w-]*)/g)) {
    const tag = m[1].toLowerCase();
    if (!TPL_HTML.has(tag) && !TAGS[tag]) { out.push(`unknown tag <${tag}>`); continue; }
    const attrs = [...parseTag(source.slice(m.index)).attrs].map(([k, v]) => [k, v === true ? '' : v]);
    out.push(...checkAttrs(tag, attrs));
  }
  return out;
}

test('templates: eleven different ones, each one <slide> block, no id, no linter warning, no hex colour', () => {
  assert.equal(TEMPLATES.length, 11);
  assert.equal(TEMPLATES[0].id, 'text', 'the first is what New after (N) inserts');
  assert.equal(new Set(TEMPLATES.map(t => t.id)).size, TEMPLATES.length, 'ids unique');
  assert.equal(new Set(TEMPLATES.map(t => t.source)).size, TEMPLATES.length, 'sources differ');
  for (const t of TEMPLATES) {
    assert.ok(/^[a-z]+$/.test(t.id) && t.label && t.hint, t.id);
    assert.deepEqual(splitBlocks(t.source), [t.source], `${t.id}: exactly one slide block`);
    assert.equal(parseTag(t.source).name, 'slide', t.id);
    assert.ok(!/\sid=/.test(t.source), `${t.id}: no id`);
    assert.deepEqual(lintTemplate(t.source), [], t.id);
    assert.ok(!/#[0-9a-f]{3,6}\b|rgb\(/i.test(t.source), `${t.id}: colours only through variables`);
    assert.equal(templateById(t.id), t);
  }
  assert.equal(templateById('nope'), undefined);
  // The default is what N inserted before the chooser existed.
  assert.equal(TEMPLATES[0].source, '<slide>\n  <h1>Heading</h1>\n  <p>One statement.</p>\n</slide>');
});

test('templates: live insert or reload (isPlain, texture allowed as in edit.js)', () => {
  const live = { text: true, list: true, statement: true, split: true, picture: true, panel: true, notes: true,
    section: false, quote: false, columns: true, demo: false };
  for (const t of TEMPLATES) assert.equal(isPlain(t.source), live[t.id], t.id);
  // Section and quote are plain apart from their type, which ?edit redoes live.
  for (const id of ['section', 'quote']) assert.ok(isPlain(templateById(id).source.replace(/ type="\w+"/, '')), id);
});

test('templates: placeholders point into the engine, withEngine follows the deck', () => {
  const pics = TEMPLATES.filter(t => t.source.includes('placeholder.svg')).map(t => t.id);
  assert.deepEqual(pics, ['split', 'picture', 'panel', 'notes']);
  assert.ok(templateById('picture').source.includes(' ambient'), 'the picture template glows');
  for (const t of TEMPLATES) {
    for (const m of t.source.matchAll(/\bsrc="([^"]*)"/g)) assert.ok(placeholderKind(m[1]), `${t.id}: ${m[1]} is a placeholder`);
  }
  const g = templateById('panel').source;
  assert.equal(withEngine(g), g);
  assert.equal(withEngine(g, 'engine/'), g);
  assert.ok(withEngine(g, '../../engine/').includes('src="../../engine/placeholder.svg"'));
  assert.ok(withEngine(g, '../../engine').includes('src="../../engine/placeholder.svg"'), 'a missing slash is added');
  assert.ok(withEngine('<slide><img src="assets/engine/x.png"></slide>', 'e/').includes('assets/engine/x.png'), 'only paths that start with engine/');
  assert.ok(withEngine(templateById('demo').source, '/x/').includes('src="/x/placeholder-demo.html"'));
});

test('templates: placeholderKind, the files exist', () => {
  assert.equal(placeholderKind('engine/placeholder.svg'), 'picture');
  assert.equal(placeholderKind('../../engine/placeholder.svg'), 'picture');
  assert.equal(placeholderKind('engine/placeholder.svg?v=2'), 'picture');
  assert.equal(placeholderKind('engine/placeholder-demo.html'), 'demo');
  assert.equal(placeholderKind('assets/placeholder.svg'), null);
  assert.equal(placeholderKind('myengine/placeholder.svg'), null);
  assert.equal(placeholderKind('engine/placeholder.png'), null);
  assert.equal(placeholderKind(null), null);
  assert.ok(existsSync(new URL('../engine/placeholder.svg', import.meta.url)));
  assert.ok(existsSync(new URL('../engine/placeholder-demo.html', import.meta.url)));
});

test('templates: indentSource and slideIndent', () => {
  const src = TEMPLATES[1].source;
  assert.equal(indentSource(src, ''), src);
  const ind = indentSource(src, '  ');
  assert.ok(ind.startsWith('<slide>\n    <h1>Heading</h1>\n    <ul>\n      <li>'));
  assert.ok(ind.endsWith('\n  </slide>'));
  assert.equal(indentSource('<slide>\n\n  <p>x</p>\n</slide>', '\t'), '<slide>\n\n\t  <p>x</p>\n\t</slide>', 'blank lines stay empty');
  assert.equal(slideIndent(['<slide><h1>x</h1></slide>', '<slide>\r\n    <p>y</p>\r\n  </slide>']), '  ');
  assert.equal(slideIndent(['<slide>\n<p>y</p>\n</slide>']), '');
  assert.equal(slideIndent(['<slide><h1>x</h1></slide>']), null);
  assert.equal(slideIndent([]), null);
});

// --- <img ambient> -------------------------------------------------------------

test('ambient: attribute value, picture rectangle under object-fit', () => {
  assert.equal(parseAmbient(''), 1);
  assert.equal(parseAmbient(' 0.4 '), 0.4);
  assert.equal(parseAmbient('.5'), 0.5);
  assert.equal(parseAmbient('0'), 0);
  for (const bad of ['1.5', '2', '-0.1', 'strong', '50%', null]) assert.equal(parseAmbient(bad), null, String(bad));
  const box = { x: 100, y: 100, w: 800, h: 400 };
  assert.deepEqual(pictureRect(box, 400, 400, 'contain'), { x: 300, y: 100, w: 400, h: 400 });
  assert.deepEqual(pictureRect(box, 400, 400, 'fill'), box);
  assert.deepEqual(pictureRect(box, 400, 400, 'cover'), box);
  assert.deepEqual(pictureRect(box, 100, 100, 'scale-down'), { x: 450, y: 250, w: 100, h: 100 });
  assert.deepEqual(pictureRect(box, 0, 0, 'contain'), box);
});

test('ambient: blur keeps the mean and smooths', () => {
  const w = 20, h = 20, p = new Float32Array(w * h);
  p[10 * w + 10] = 100;
  blurPlanes([p], w, h, 2);
  const sum = p.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 100) < 1e-3, String(sum));
  assert.ok(p[10 * w + 10] < 20 && p[10 * w + 10] > p[10 * w + 13] && p[10 * w + 13] > 0);
});

// A picture with a red left half and a blue right half, opaque.
function halves(pw = 16, ph = 8) {
  const px = new Uint8ClampedArray(pw * ph * 4);
  for (let i = 0; i < pw * ph; i++) px.set((i % pw) < pw / 2 ? [220, 20, 20, 255] : [20, 20, 220, 255], 4 * i);
  return { pixels: px, pw, ph };
}

test('ambient: each side takes the colour of its nearest edge, falls off, stops before the slide edge', () => {
  const rect = { x: 560, y: 340, w: 800, h: 400 };
  const f = ambientField({ ...halves(), rect, spread: 300, blur: 60, cell: 10, strength: 0.6, bg: [85, 89, 95] });
  assert.deepEqual(f.box, { x: 260, y: 40, w: 1400, h: 1000 });
  assert.equal(f.width, 140); assert.equal(f.height, 100);
  const at = (x, y) => { const i = Math.floor((y - f.box.y) / 10) * f.width + Math.floor((x - f.box.x) / 10); return [...f.data.slice(4 * i, 4 * i + 4)]; };
  const left = at(540, 540), right = at(1380, 540);
  assert.ok(left[0] > 150 && left[2] < 80, `left side red: ${left}`);
  assert.ok(right[2] > 150 && right[0] < 80, `right side blue: ${right}`);
  assert.ok(left[3] > 0.45 * 255 && left[3] <= 0.6 * 255 + 1, `strong at the edge: ${left[3]}`);
  const mid = at(410, 540), far = at(265, 540);
  assert.ok(mid[3] < left[3] && mid[3] > 0, `falls off: ${mid[3]}`);
  assert.equal(far[3], 0, 'gone after spread');
  // Close to the slide edge the glow fades to nothing, whatever the spread.
  const g = ambientField({ ...halves(), rect: { x: 40, y: 340, w: 800, h: 400 }, spread: 300, blur: 60, cell: 4, strength: 1 });
  const edge = (x, y) => { const i = Math.floor((y - g.box.y) / 4) * g.width + Math.floor((x - g.box.x) / 4); return g.data[4 * i + 3]; };
  assert.ok(edge(1, 540) <= 1, `at the slide edge: ${edge(1, 540)}`);
  assert.ok(edge(-100, 540) === 0, 'beyond the slide edge');
  assert.ok(edge(38, 540) > edge(10, 540), 'grows away from the slide edge');
});

test('ambient: lift moves colours toward the background lightness, saturate spreads them', () => {
  const rect = { x: 560, y: 340, w: 800, h: 400 };
  const px = new Uint8ClampedArray(16 * 8 * 4);
  for (let i = 0; i < 128; i++) px.set([30, 90, 30, 255], 4 * i);
  const base = { pixels: px, pw: 16, ph: 8, rect, spread: 300, blur: 60, cell: 10, strength: 0.5 };
  const pick = f => { const i = 50 * f.width + 25; return [...f.data.slice(4 * i, 4 * i + 3)]; };
  const plain = pick(ambientField({ ...base, bg: [255, 255, 255] }));
  const lifted = pick(ambientField({ ...base, bg: [255, 255, 255], lift: 0.8 }));
  assert.ok(lifted.every((v, k) => v > plain[k] + 60), `${plain} -> ${lifted}`);
  assert.ok(lifted[1] - lifted[0] >= plain[1] - plain[0] - 3, 'hue kept');
  const sat = pick(ambientField({ ...base, saturate: 1.5 }));
  assert.ok(sat[1] - sat[0] > plain[1] - plain[0], `${plain} -> ${sat}`);
});

test('ambient: lint of <img ambient> and <video ambient>', () => {
  assert.deepEqual(checkAttrs('img', [['src', 'a.jpg'], ['ambient', ''], ['grade', ''], ['at', '1 2 3 4'], ['alt', '']]), []);
  assert.deepEqual(checkAttrs('img', [['ambient', '0.5']]), []);
  assert.deepEqual(checkAttrs('img', [['ambient', '2']]), ['<img ambient="2">: a number from 0 to 1, or no value']);
  assert.deepEqual(checkAttrs('img', [['ambient', 'soft']]), ['<img ambient="soft">: a number from 0 to 1, or no value']);
  assert.deepEqual(checkAttrs('img', [['ambiant', '']]), ['<img>: unknown attribute ambiant (did you mean ambient?)']);
  assert.deepEqual(checkAttrs('img', [['grde', '']]), ['<img>: unknown attribute grde (did you mean grade?)']);
  assert.deepEqual(checkAttrs('img', [['loading', 'lazy'], ['foo', '1']]), []);
  assert.deepEqual(checkAttrs('video', [['ambient', ''], ['muted', ''], ['autoplay', '']]), ['<video>: ambient has no effect here, only on <img>']);
});

// --- Theme bridge of imported demos (core/demotheme.js, a classic script) ------
await import('../engine/core/demotheme.js');
const DT = globalThis.alexplainDemoTheme;
const { readFileSync } = await import('node:fs');

test('demo theme: colours parse, format and mix', () => {
  assert.deepEqual(DT.parseColor('#abc'), [170, 187, 204, 1]);
  assert.deepEqual(DT.parseColor('#11223380'), [17, 34, 51, 0.502]);
  assert.deepEqual(DT.parseColor('rgb(1, 2, 3)'), [1, 2, 3, 1]);
  assert.deepEqual(DT.parseColor('rgba(1 2 3 / 50%)'), [1, 2, 3, 0.5]);
  assert.deepEqual(DT.parseColor('transparent'), [0, 0, 0, 0]);
  assert.equal(DT.parseColor('red'), null);
  assert.equal(DT.parseColor('#12'), null);
  assert.equal(DT.formatColor([255, 0, 15.4, 1]), '#ff000f');
  assert.equal(DT.formatColor([1, 2, 3, 0.25]), 'rgba(1, 2, 3, 0.25)');
  assert.equal(DT.formatColor(DT.mix([255, 255, 255, 1], [0, 0, 0, 1], 0.5)), '#808080');
  assert.equal(DT.formatColor(DT.mix([15, 143, 128, 1], [0, 0, 0, 0], 0.5)), 'rgba(15, 143, 128, 0.5)', 'mix with transparent keeps the colour');
  assert.equal(DT.polarity('#55595f'), 'dark');
  assert.equal(DT.polarity('#ffffff'), 'light');
  assert.equal(DT.polarity('#22262b'), 'dark');
});

test('demo theme: palettes match alexplain.css', () => {
  const css = readFileSync(new URL('../engine/alexplain.css', import.meta.url), 'utf8');
  // The default skin, slate: dark is also the plain :root block.
  assert.deepEqual(Object.keys(DT.PALETTES).sort(), ['dark', 'light']);
  for (const [theme, sel] of [['dark', ':root, :root[data-ax-theme="dark"]'], ['light', ':root[data-ax-theme="light"]']]) {
    const block = css.slice(css.indexOf(sel + ' {'));
    const body = block.slice(0, block.indexOf('}'));
    for (const [k, v] of [['bg', 'bg'], ['fg', 'fg'], ['muted', 'muted'], ['line', 'line'], ['faint', 'faint'], ['accent', 'accent'], ['accent2', 'accent-2']]) {
      const m = new RegExp(`--ax-${v}:\\s*([^;]+);`).exec(body);
      assert.ok(m, `${theme} --ax-${v}`);
      assert.equal(DT.PALETTES[theme][k], m[1].trim().toLowerCase(), `${theme} ${k}`);
    }
  }
});

test('demo theme: colour expressions', () => {
  const c = DT.themeColors({ theme: 'dark' });
  assert.equal(DT.evalColor('bg', c), '#55595f');
  assert.equal(DT.evalColor('accent2', c), '#b4f2e9');
  assert.equal(DT.evalColor('#123456', c), '#123456');
  assert.equal(DT.evalColor('fg 50% black', c), '#808080');
  assert.equal(DT.evalColor('accent 50% transparent', c), 'rgba(111, 227, 210, 0.5)');
  assert.equal(DT.evalColor('on accent', c), '#55595f', 'slate grey text on the pale teal accent');
  assert.equal(DT.evalColor('on accent', DT.themeColors({ theme: 'light' })), '#ffffff', 'white reads better on the dark teal (WCAG)');
  assert.equal(DT.evalColor('on bg', DT.themeColors({ theme: 'light' })), '#22262b');
  assert.equal(DT.evalColor('bg', DT.themeColors({ theme: 'grey' })), '#55595f', 'an unknown theme name takes dark');
  assert.equal(DT.evalColor('fg 120% bg', c), null);
  assert.equal(DT.evalColor('purple', c), null);
  assert.equal(DT.evalColor('var(--x)', c), null);
  // Colours of the message win over the palette of its theme name, invalid ones fall back.
  const own = DT.themeColors({ theme: 'light', colors: { bg: '#fffbe0', accent: 'nonsense' } });
  assert.equal(DT.formatColor(own.bg), '#fffbe0');
  assert.equal(DT.formatColor(own.accent), '#0f8f80');
});

test('demo theme: configuration and resolve', () => {
  const { config, problems } = DT.parseConfig(JSON.stringify({
    attrs: { 'data-skin': 'theme', 'data-theme': 'polarity', 'data-x': { dark: 'g', light: 'l' } },
    scheme: true,
    vars: { '--page': 'bg', '--panel': 'fg 10% bg', '--shadow': { css: 'none' }, '--bad': 'purple' },
    themes: { light: { vars: { '--panel': 'bg' } }, dark: { vars: { '--gone': null } } },
    font: ['--font'], hide: ['header'], event: 'themechange', _note: 'ignored', zoom: 1.5, typo: 1,
  }));
  assert.deepEqual(problems, ['unknown key typo']);
  const dark = DT.resolve(config, { theme: 'dark', font: "'Inter', sans-serif" });
  assert.deepEqual(dark.attrs, { 'data-skin': 'dark', 'data-theme': 'dark', 'data-x': 'g' });
  assert.equal(dark.scheme, 'dark');
  assert.deepEqual(dark.vars, { '--page': '#55595f', '--panel': '#666a6f', '--shadow': 'none', '--gone': null, '--font': "'Inter', sans-serif" });
  assert.deepEqual(dark.problems, ['--bad: colour expression not understood: "purple"']);
  const light = DT.resolve(config, { theme: 'light', colors: { bg: '#ffffff', fg: '#000000' } });
  assert.deepEqual(light.attrs, { 'data-skin': 'light', 'data-theme': 'light', 'data-x': 'l' });
  assert.equal(light.vars['--panel'], '#ffffff', 'polarity override');
  assert.ok(!('--font' in light.vars), 'no font in the message, no font variable');
  const lightOnly = DT.parseConfig({ attrs: { 'data-x': { light: 'l' } } }).config;
  assert.deepEqual(DT.resolve(lightOnly, { theme: 'dark' }).attrs, {}, 'no mapping for dark: attribute left alone');
  // only: a dark-only page keeps the dark polarity in a light deck.
  const only = DT.resolve({ ...config, only: 'dark' }, { theme: 'light' });
  assert.equal(only.theme, 'dark');
  assert.equal(only.vars['--page'], '#55595f', 'slate dark');
  assert.equal(DT.resolve({ ...config, only: 'dark' }, { theme: 'dark' }).vars['--page'], '#55595f', 'dark is dark already');
  assert.equal(DT.resolve({ ...config, only: 'light' }, { theme: 'dark' }).vars['--page'], '#ffffff', 'a light-only page in a dark deck');
  assert.deepEqual(DT.parseConfig('{nope').problems.length, 1);
  assert.equal(DT.parseConfig('[]').config, null);
  assert.deepEqual(DT.parseConfig({ hide: 'header', zoom: 9, only: 'grey' }).problems,
    ['hide must be a list of strings', 'zoom must be a number from 0 to 4', 'only must be "dark" or "light"']);
  assert.deepEqual(DT.fontFamilies("'AX Deck Sans', \"Inter\", system-ui"), ['AX Deck Sans', 'Inter', 'system-ui']);
});

test('demo theme: the alber.me profile resolves without problems in every theme', () => {
  const profiles = JSON.parse(readFileSync(new URL('../engine/demo_profiles.json', import.meta.url), 'utf8')).profiles;
  for (const p of profiles) {
    const { config, problems } = DT.parseConfig(p.config);
    assert.deepEqual(problems, [], p.name);
    for (const theme of ['dark', 'light']) assert.deepEqual(DT.resolve(config, { theme }).problems, [], `${p.name} ${theme}`);
  }
});

// --- Formulas: <tex> and the vendored KaTeX ------------------------------------

const TEX = await import('../engine/core/tex.js');
const katex = (await import('../engine/vendor/katex/katex.mjs')).default;
const { readdirSync } = await import('node:fs');
const { createHash } = await import('node:crypto');

test('tex: the source does not depend on indentation and line breaks', () => {
  const { texSource } = TEX;
  assert.equal(texSource('\\frac{a}{b}'), '\\frac{a}{b}');
  assert.equal(texSource('\n      \\frac{a}{b}\n    '), '\\frac{a}{b}');
  assert.equal(texSource('  a\r\n   + b  \n\n  = c\n'), 'a + b = c');
  assert.equal(texSource('a   +   b'), 'a   +   b', 'spaces inside a line stay, TeX ignores them anyway');
  assert.equal(texSource('a % a comment\n  + b'), 'a % a comment\n+ b', 'a comment ends at the line break, so that one stays');
  assert.equal(texSource('50\\% of\n  x'), '50\\% of x', 'an escaped percent sign is no comment');
  assert.equal(texSource('   \n  '), '');
  assert.equal(texSource(null), '');
});

test('tex: options, error text, tag hint', () => {
  const { texOptions, texProblem, texTagProblem } = TEX;
  assert.deepEqual(texOptions(false), { displayMode: false, throwOnError: true, output: 'html', strict: 'ignore', trust: true });
  assert.equal(texOptions(true).displayMode, true);
  assert.equal(texProblem('KaTeX parse error: Undefined control sequence: \\foo at position 5: a + \\\u0332f\u0332o\u0332o\u0332'),
    'Undefined control sequence: \\foo at position 5: a + \\foo');
  assert.equal(texProblem('something else'), 'something else');
  assert.match(texTagProblem('b'), /HTML tag <b>.*\\lt or &lt; or put a space/);
});

test('tex: lint knows the tag, a slide with a formula is set up on load', () => {
  assert.deepEqual(checkAttrs('tex', [['block', ''], ['class', 'accent'], ['morph', 'f'], ['at', '1 2']]), []);
  assert.deepEqual(checkAttrs('tex', [['blok', '']]), ['<tex>: unknown attribute blok (did you mean block?)']);
  assert.deepEqual(checkAttrs('tex', [['display', '']]), ['<tex>: unknown attribute display']);
  assert.ok(Object.keys(TAGS).includes('tex'));
  assert.equal(isPlain('<slide><p>Solve <tex>x^2 = 2</tex></p></slide>'), false, 'the overview reloads instead of showing the bare source');
});

test('tex: the vendored KaTeX typesets with the engine options, the same source gives the same HTML', () => {
  const { texOptions, texSource, texProblem } = TEX;
  const a = katex.renderToString(texSource('\n   \\frac{a}{b}\n'), texOptions(false));
  const b = katex.renderToString(texSource('\\frac{a}{b}'), texOptions(false));
  assert.equal(a, b, 'a morph compares the typeset HTML: equal for equal formulas');
  assert.ok(a.startsWith('<span class="katex"><span class="katex-html" aria-hidden="true">'), a.slice(0, 80));
  assert.ok(!a.includes('<math'), 'no MathML copy');
  assert.ok(!/#[0-9a-f]{3,6}|rgb\(/i.test(a), 'no colour of its own');
  assert.notEqual(katex.renderToString('\\frac{a}{c}', texOptions(false)), a);
  const block = katex.renderToString('\\sum_{k=1}^{n} k', texOptions(true));
  assert.ok(block.startsWith('<span class="katex-display">'));
  // A matrix with & (the HTML parser hands a lone & on unchanged) and theme classes through \htmlClass.
  assert.ok(katex.renderToString('\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', texOptions(true)).includes('mtable'));
  assert.ok(katex.renderToString('a + \\htmlClass{accent}{b}', texOptions(false)).includes('class="enclosing accent"'));
  // Errors throw, so engine/tex.js can report them and show the source.
  for (const bad of ['\\frac{a}{b', 'a + \\nosuchcommand', '\\begin{pmatrix} a']) {
    let msg = null;
    try { katex.renderToString(bad, texOptions(false)); } catch (e) { msg = texProblem(e.message); }
    assert.ok(msg && !msg.startsWith('KaTeX') && !msg.includes('\u0332'), bad + ' -> ' + msg);
  }
});

test('vendored KaTeX: the folder is what SOURCE.txt says, byte for byte', () => {
  const dir = new URL('../engine/vendor/katex/', import.meta.url);
  const source = readFileSync(new URL('SOURCE.txt', dir), 'utf8');
  const version = /^Version:\s+(\S+)/m.exec(source)[1];
  assert.equal(katex.version, version);
  assert.match(source, new RegExp(`registry\\.npmjs\\.org/katex/-/katex-${version.replace(/\./g, '\\.')}\\.tgz`));
  assert.match(source, /SHA-256 of katex-[\d.]+\.tgz:\s+[0-9a-f]{64}\b/);
  const listed = new Map([...source.matchAll(/^([0-9a-f]{64})  (\S+)$/gm)].map(m => [m[2], m[1]]));
  const files = ['katex.mjs', 'katex.min.css', 'LICENSE', ...readdirSync(new URL('fonts/', dir)).map(f => 'fonts/' + f)];
  assert.deepEqual([...listed.keys()].sort(), [...files].sort(), 'every file listed, nothing else in the folder');
  assert.deepEqual(readdirSync(dir).sort(), ['LICENSE', 'SOURCE.txt', 'fonts', 'katex.min.css', 'katex.mjs']);
  for (const [name, hash] of listed) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(name, dir))).digest('hex'), hash, name + ' differs from SOURCE.txt');
  }
  assert.equal(files.filter(f => f.startsWith('fonts/')).length, 20);
  assert.ok(files.every(f => !f.startsWith('fonts/') || f.endsWith('.woff2')), 'woff2 only');
});

test('vendored KaTeX: the stylesheet finds its fonts with woff2 alone and brings no colour', () => {
  const dir = new URL('../engine/vendor/katex/', import.meta.url);
  const css = readFileSync(new URL('katex.min.css', dir), 'utf8');
  assert.ok(css.includes(`.katex-version:after{content:"${katex.version}"}`), 'stylesheet and module are the same release');
  const faces = css.match(/@font-face\{[^}]*\}/g);
  assert.equal(faces.length, 20);
  for (const f of faces) {
    const first = /src:url\(([^)]+)\) format\("([^"]+)"\)/.exec(f);
    assert.ok(first && first[2] === 'woff2', 'woff2 comes first, so the browser never asks for woff or ttf: ' + f.slice(0, 80));
    assert.ok(existsSync(new URL(first[1], dir)), first[1]);
    assert.ok(f.includes('font-display:block'));
  }
  // Every colour is a CSS variable (CLAUDE.md); KaTeX only ever uses currentColor.
  const rest = css.replace(/@font-face\{[^}]*\}/g, '');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(rest), 'no colour values');
  const paints = [...new Set(rest.match(/(?:color|fill|stroke|background(?:-color)?):[^;}]+/g))].sort();
  assert.deepEqual(paints, ['color:currentColor', 'fill:currentColor', 'stroke:currentColor', 'stroke:none']);
  // The engine's own rules for <tex> exist and scale the formula.
  const own = readFileSync(new URL('../engine/alexplain.css', import.meta.url), 'utf8');
  assert.match(own, /tex \.katex \{ font-size: calc\(var\(--ax-tex-scale, 1\.15\) \* 1em\); \}/);
  assert.match(own, /tex:not\(\[data-ax-tex\]\) \{ visibility: hidden; \}/);
});

// --- Skins: core/skins.js, engine/skins/*.css, contrast ------------------------

const SK = await import('../engine/core/skins.js');

test('skins: parseSkin, isSkinPath', () => {
  assert.equal(SK.DEFAULT_SKIN, 'slate');
  assert.equal(SK.SKINS[0], 'slate', 'the default first');
  assert.deepEqual(SK.parseSkin(''), { kind: 'default' });
  assert.deepEqual(SK.parseSkin(null), { kind: 'default' });
  assert.deepEqual(SK.parseSkin('  slate '), { kind: 'default' });
  assert.deepEqual(SK.parseSkin('fjord'), { kind: 'builtin', name: 'fjord' });
  assert.deepEqual(SK.parseSkin(' fjord '), { kind: 'builtin', name: 'fjord' });
  assert.deepEqual(SK.parseSkin('skin/own.css'), { kind: 'path', path: 'skin/own.css' });
  assert.deepEqual(SK.parseSkin('own.CSS'), { kind: 'path', path: 'own.CSS' }, '.css alone makes a path');
  assert.deepEqual(SK.parseSkin('../x'), { kind: 'path', path: '../x' }, 'a slash alone makes a path');
  assert.deepEqual(SK.parseSkin('Signl'), { kind: 'unknown', name: 'Signl' });
  assert.deepEqual(SK.parseSkin('Red'), { kind: 'unknown', name: 'Red' }, 'names are case sensitive');
  assert.deepEqual(SK.parseSkin('house'), { kind: 'extra', name: 'house' }, 'another name: engine/extras/skins/');
  assert.deepEqual(SK.parseSkin('my-skin2'), { kind: 'extra', name: 'my-skin2' });
  // A skin that comes dark and light: two names, one file; the bare file name is its dark side.
  assert.deepEqual(SK.parseSkin('paper-light'), { kind: 'builtin', name: 'paper-light' });
  assert.deepEqual(SK.parseSkin('paper'), { kind: 'builtin', name: 'paper-dark', bare: true });
  assert.deepEqual(SK.parseSkin('fjord-light'), { kind: 'extra', name: 'fjord-light' }, 'fjord has no light side');
  assert.equal(SK.skinFile('paper-light'), 'paper');
  assert.equal(SK.skinFile('fjord'), 'fjord');
  assert.equal(SK.skinTheme('paper-light'), 'light');
  assert.equal(SK.skinTheme('paper-dark'), 'dark');
  assert.equal(SK.skinTheme('slate'), 'dark');
  assert.equal(SK.skinTheme(''), 'dark');
  assert.equal(SK.skinTheme('skin/own-light.css'), 'light');
  assert.equal(SK.skinTheme('skin/own.css'), 'dark');
  assert.equal(SK.skinKey('paper'), 'paper-dark');
  assert.equal(SK.skinKey(''), 'slate');
  assert.deepEqual(SK.parseSkin('2skin'), { kind: 'unknown', name: '2skin' });
  assert.equal(SK.isSkinName('house'), true);
  assert.equal(SK.isSkinName('Ho use'), false);
  assert.equal(SK.isSkinPath('a/b'), true);
  assert.equal(SK.isSkinPath('b.css'), true);
  assert.equal(SK.isSkinPath('fjord'), false);
  assert.equal(SK.isSkinPath(undefined), false);
});

test('skins: skinUrl, ?skin= takes names only, no paths', () => {
  const engine = 'http://h/talk/engine/', page = 'http://h/talk/index.html';
  assert.equal(SK.skinUrl('fjord', engine, page), 'http://h/talk/engine/skins/fjord.css');
  assert.equal(SK.skinUrl('paper-light', engine, page), 'http://h/talk/engine/skins/paper.css', 'both sides in one file');
  assert.equal(SK.skinUrl('house-light', engine, page), 'http://h/talk/engine/extras/skins/house.css');
  assert.equal(SK.skinUrl('skin/own.css', engine, page), 'http://h/talk/skin/own.css', 'relative to the page');
  assert.equal(SK.skinUrl('../shared/x.css', engine, page), 'http://h/shared/x.css');
  assert.equal(SK.skinUrl('', engine, page), null, 'slate needs no file');
  assert.equal(SK.skinUrl('slate', engine, page), null);
  assert.equal(SK.skinUrl('No pe', engine, page), null, 'unknown: nothing to load');
  assert.equal(SK.skinUrl('house', engine, page), 'http://h/talk/engine/extras/skins/house.css', 'another name: a skin of the extras');
  assert.equal(SK.skinUrl('house', engine, page, { fromUrl: true }), 'http://h/talk/engine/extras/skins/house.css', 'names from the address bar too');
  assert.equal(SK.skinUrl('fjord', engine, page, { fromUrl: true }), 'http://h/talk/engine/skins/fjord.css');
  assert.equal(SK.skinUrl('skin/own.css', engine, page, { fromUrl: true }), null, 'no paths from the address bar');
  assert.equal(SK.skinUrl('../x.css', engine, page, { fromUrl: true }), null);
  assert.equal(SK.skinUrl('https://evil.example/x.css', engine, page, { fromUrl: true }), null);
});

test('skins: parseSlideClip (--ax-slide-clip: slide or window)', () => {
  assert.deepEqual(SK.parseSlideClip(''), { clip: 'slide', problem: null });
  assert.deepEqual(SK.parseSlideClip(undefined), { clip: 'slide', problem: null });
  assert.deepEqual(SK.parseSlideClip(' window '), { clip: 'window', problem: null });
  assert.deepEqual(SK.parseSlideClip('"window"'), { clip: 'window', problem: null });
  assert.deepEqual(SK.parseSlideClip('slide'), { clip: 'slide', problem: null });
  const bad = SK.parseSlideClip('screen');
  assert.equal(bad.clip, 'slide');
  assert.equal(bad.problem, '--ax-slide-clip: "screen" is not slide or window; using slide');
});

test('skins: skinProblem and the <deck> checks (skin, skins; theme and themes are gone)', () => {
  assert.equal(SK.skinProblem('fjord'), null);
  assert.equal(SK.skinProblem(''), null);
  assert.equal(SK.skinProblem('slate'), null);
  assert.equal(SK.skinProblem('skin/own.css'), null);
  assert.match(SK.skinProblem('Signl'), /^<deck skin="Signl">: unknown skin; shipped are slate, /);
  assert.deepEqual(checkAttrs('deck', [['skin', 'fjord']]), []);
  assert.deepEqual(checkAttrs('deck', [['skin', 'paper-light']]), []);
  assert.deepEqual(checkAttrs('deck', [['skin', 'paper']]), ['<deck skin="paper">: the skin comes dark and light, name one: paper-dark or paper-light (using paper-dark)']);
  assert.deepEqual(checkAttrs('deck', [['skin', 'skin/own.css']]), []);
  assert.equal(checkAttrs('deck', [['skin', 'Signl']]).length, 1);
  assert.match(checkAttrs('deck', [['theme', 'light']])[0], /^<deck>: theme no longer exists: a skin is dark or light/);
  assert.match(checkAttrs('deck', [['themes', 'dark light']])[0], /^<deck>: themes no longer exists/);
  // skins: the Shift+T cycle, each entry checked as skin is.
  assert.deepEqual(checkAttrs('deck', [['skins', 'slate fjord own/x.css']]), []);
  const bad = checkAttrs('deck', [['skins', 'fjord Signl Comc']]);
  assert.equal(bad.length, 2);
  assert.match(bad[0], /^<deck skins="fjord Signl Comc">: unknown skin Signl; shipped are slate, /);
  assert.match(bad[1], /unknown skin Comc;/);
});

test('skins: skinCycle, nextSkin (the Shift+T cycle)', () => {
  // Without the attribute (or nothing usable in it): every shipped skin.
  assert.deepEqual(SK.skinCycle(null, null), SK.SKINS);
  assert.deepEqual(SK.skinCycle('', ''), SK.SKINS);
  assert.deepEqual(SK.skinCycle('  Signl ', null), SK.SKINS, 'only unknown names: the default cycle');
  assert.notEqual(SK.skinCycle(null, null), SK.SKINS, 'a copy, not the shared list');
  assert.deepEqual(SK.skinCycle(null, 'comic-light'), SK.SKINS, 'a shipped start skin is in the default cycle already');
  assert.deepEqual(SK.skinCycle(null, 'comic'), SK.SKINS, 'the bare name stands for comic-dark');
  assert.deepEqual(SK.skinCycle(null, 'own/x.css'), ['own/x.css', ...SK.SKINS], 'a path of the deck\'s own goes first');
  // The list as written, unknown names and repeats out, '' and slate the same.
  assert.deepEqual(SK.skinCycle('slate comic-dark deco-light', null), ['slate', 'comic-dark', 'deco-light']);
  assert.deepEqual(SK.skinCycle(' deco-light  comic-dark deco-light Signl ', 'deco-light'), ['deco-light', 'comic-dark']);
  assert.deepEqual(SK.skinCycle('comic deco-dark', null), ['slate', 'comic-dark', 'deco-dark'], 'bare names as their dark side, repeats out');
  assert.deepEqual(SK.skinCycle('fjord own/x.css', 'own/x.css'), ['fjord', 'own/x.css'], 'a listed start skin keeps its place');
  // The start skin (<deck skin>, slate without) is always in the cycle.
  assert.deepEqual(SK.skinCycle('comic-dark deco-dark', null), ['slate', 'comic-dark', 'deco-dark']);
  assert.deepEqual(SK.skinCycle('comic-dark deco-dark', 'fjord'), ['fjord', 'comic-dark', 'deco-dark']);
  assert.deepEqual(SK.skinCycle('comic-dark deco-dark', 'own/x.css'), ['own/x.css', 'comic-dark', 'deco-dark']);
  assert.deepEqual(SK.skinCycle('comic-dark deco-dark', 'Signl'), ['slate', 'comic-dark', 'deco-dark'], 'an unknown start skin is slate');
  // next: wraps; slate and '' are the same; a skin outside the cycle goes to the first.
  const c = ['slate', 'fjord', 'own/x.css'];
  assert.equal(SK.nextSkin(c, 'slate'), 'fjord');
  assert.equal(SK.nextSkin(c, ''), 'fjord');
  assert.equal(SK.nextSkin(c, 'fjord'), 'own/x.css');
  assert.equal(SK.nextSkin(c, 'own/x.css'), 'slate');
  assert.equal(SK.nextSkin(c, 'comic-dark'), 'slate');
  assert.equal(SK.nextSkin(['fjord'], 'fjord'), 'fjord');
  let s = 'slate';
  const seen = [];
  for (let i = 0; i < SK.SKINS.length; i++) seen.push(s = SK.nextSkin(SK.SKINS, s));
  assert.deepEqual(seen, [...SK.SKINS.slice(1), 'slate'], 'the default cycle goes through every shipped skin once');
});

test('skins: startSkinOf, storeSkin, storedSkin (the skin of a reload)', () => {
  const cycle = SK.skinCycle('slate fjord comic-dark', 'fjord');
  // ?skin= over the stored skin over <deck skin>.
  assert.equal(SK.startSkinOf({ param: 'deco-dark', stored: ['fjord', 'comic-dark'], attr: 'fjord', cycle }), 'deco-dark');
  assert.equal(SK.startSkinOf({ stored: ['fjord', 'comic-dark'], attr: 'fjord', cycle }), 'comic-dark');
  assert.equal(SK.startSkinOf({ stored: null, attr: 'fjord', cycle }), 'fjord');
  assert.equal(SK.startSkinOf({ attr: '', cycle: SK.SKINS }), '');
  // The stored skin counts only while <deck skin> is what it was then (Write
  // to deck in ?edit or an edit of the file wins) and it is in the cycle or
  // shipped (a shipped skin outside the cycle: a preview of the ?edit Skin
  // select); a path outside the cycle does not count.
  assert.equal(SK.startSkinOf({ stored: ['', 'comic-dark'], attr: 'fjord', cycle }), 'fjord');
  assert.equal(SK.startSkinOf({ stored: ['fjord', 'deco-light'], attr: 'fjord', cycle }), 'deco-light');
  assert.equal(SK.startSkinOf({ stored: ['fjord', 'own/x.css'], attr: 'fjord', cycle: ['fjord', 'own/x.css'] }), 'own/x.css');
  assert.equal(SK.startSkinOf({ stored: ['fjord', 'own/y.css'], attr: 'fjord', cycle }), 'fjord');
  assert.equal(SK.startSkinOf({ stored: ['fjord', 'Signl'], attr: 'fjord', cycle }), 'fjord', 'an unknown stored name does not count');
  assert.equal(SK.startSkinOf({ stored: [' fjord ', 'comic-dark'], attr: 'fjord', cycle }), 'fjord', 'storeSkin trims, the stored attr is compared as written');
  assert.equal(SK.startSkinOf({ stored: ['fjord', 'slate'], attr: ' fjord ', cycle }), 'slate');
  // Round trip; anything else reads back as null.
  assert.equal(SK.storeSkin(' own/x.css ', ''), '["own/x.css","slate"]');
  assert.deepEqual(SK.storedSkin(SK.storeSkin(null, 'fjord')), ['', 'fjord']);
  for (const t of [null, '', 'fjord', '{}', '["fjord"]', '[1,2]', '["a","b","c"]', '[']) assert.equal(SK.storedSkin(t), null, String(t));
});

test('skins: skinChoice (the Skin row of ?edit: preview select, Write to deck)', () => {
  const vals = c => c.options.map(o => o.value);
  // File and view agree: nothing to write.
  const same = SK.skinChoice({ file: 'riso-dark', view: 'riso-dark', cycle: SK.SKINS });
  assert.equal(same.value, 'riso-dark');
  assert.equal(same.differs, false);
  assert.deepEqual(vals(same), SK.SKINS, 'the shipped skins, slate first');
  assert.deepEqual(same.options[0], { value: 'slate', label: 'slate' });
  // No attribute is slate; a view of slate against it is no difference.
  assert.equal(SK.skinChoice({ file: '', view: 'slate' }).differs, false);
  assert.equal(SK.skinChoice({ file: ' slate ', view: '' }).differs, false);
  // A preview: the select shows the view, the file is named, write is the view.
  const prev = SK.skinChoice({ file: 'riso-dark', view: 'brutal-light' });
  assert.deepEqual([prev.value, prev.differs, prev.file, prev.fileLabel, prev.write], ['brutal-light', true, 'riso-dark', 'riso-dark', 'brutal-light']);
  assert.equal(SK.skinChoice({ file: 'riso', view: 'riso-dark' }).differs, false, 'the bare name is its dark side');
  const toSlate = SK.skinChoice({ file: 'riso-dark', view: 'slate' });
  assert.deepEqual([toSlate.differs, toSlate.write], [true, false], 'slate is written as no attribute');
  assert.deepEqual([SK.skinChoice({ file: '', view: 'fjord' }).file, SK.skinChoice({ file: '', view: 'fjord' }).write], ['slate', 'fjord']);
  // Paths of the file, the cycle and the view become "own:" options, once each.
  const own = SK.skinChoice({ file: 'skin/a.css', view: 'skin/b.css', cycle: ['skin/a.css', 'slate', 'skin/c.css'] });
  assert.deepEqual(vals(own).slice(SK.SKINS.length), ['skin/a.css', 'skin/c.css', 'skin/b.css']);
  assert.equal(own.options.at(-1).label, 'own: skin/b.css');
  assert.deepEqual([own.value, own.differs, own.write], ['skin/b.css', true, 'skin/b.css']);
  const ownSame = SK.skinChoice({ file: 'skin/a.css', view: 'skin/a.css', cycle: ['skin/a.css'] });
  assert.deepEqual([ownSame.differs, vals(ownSame).length], [false, SK.SKINS.length + 1]);
  // An unknown name in the file: no option (the engine shows slate), named as unknown, writing slate fixes it.
  const typo = SK.skinChoice({ file: 'Signl', view: 'slate' });
  assert.deepEqual(vals(typo), SK.SKINS);
  assert.deepEqual([typo.value, typo.differs, typo.fileLabel, typo.write], ['slate', true, 'Signl (unknown)', false]);
});

// The skin files and slate, read from the CSS. Comments out, then every
// top-level rule "selector { body }" (no nesting in a skin).
const ENGINE = new URL('../engine/', import.meta.url);
const SKIN_FILES = readdirSync(new URL('skins/', ENGINE)).filter(f => f.endsWith('.css')).map(f => f.slice(0, -4)).sort();
// The skins of the extras (engine/extras/skins/, git-ignored): checked like the shipped ones when installed.
const EXTRAS_SKINS = new URL('extras/skins/', ENGINE);
const EXTRA_SKIN_FILES = existsSync(EXTRAS_SKINS) ? readdirSync(EXTRAS_SKINS).filter(f => f.endsWith('.css')).map(f => f.slice(0, -4)).sort() : [];
const ALL_SKIN_FILES = [...SKIN_FILES, ...EXTRA_SKIN_FILES];
const skinPath = name => (SKIN_FILES.includes(name) ? `skins/${name}` : `extras/skins/${name}`);
function cssRules(css) {
  const out = [];
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const vars = {};
    for (const d of m[2].matchAll(/(--ax-[\w-]+)\s*:\s*([^;]+?)\s*(;|$)/g)) vars[d[1]] = d[2].trim();
    out.push({ sel: m[1].trim().replace(/\s+/g, ' '), vars });
  }
  return out;
}
const SEL = { dark: ':root[data-ax-theme="dark"]', light: ':root[data-ax-theme="light"]' };
const selectors = sel => sel.split(',').map(s => s.trim());
// Variables in force at <html> in a theme: plain :root rules first (lower
// specificity), then the theme's own block, each in file order.
function themeVars(rules, theme) {
  const out = {};
  for (const r of rules) if (selectors(r.sel).includes(':root')) Object.assign(out, r.vars);
  for (const r of rules) if (selectors(r.sel).includes(SEL[theme])) Object.assign(out, r.vars);
  return out;
}
const SLATE_RULES = cssRules(readFileSync(new URL('alexplain.css', ENGINE), 'utf8'));
const skinText = name => readFileSync(new URL(`${skinPath(name)}.css`, ENGINE), 'utf8');
const skinRules = name => (name === 'slate' ? [] : cssRules(skinText(name)));

test('skins: terminal lies in a column, cuts in dark and travels in light', () => {
  assert.equal(themeVars(skinRules('terminal'), 'dark')['--ax-flow'], 'column');
  assert.equal(themeVars(skinRules('terminal'), 'dark')['--ax-transition'], 'cut');
  assert.equal(themeVars(skinRules('terminal'), 'light')['--ax-transition'], undefined, 'terminal light travels');
});

// "#abc", "#aabbcc", "#aabbccdd", rgb()/rgba() in both syntaxes, hsl(), white,
// black, var(--ax-x): [r, g, b, a] (0..255, a 0..1), or null.
function cssColor(value, vars, depth = 0) {
  const v = String(value).trim().toLowerCase();
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(v);
  if (ref) return depth > 8 ? null : cssColor(vars[ref[1]] ?? ref[2] ?? '', vars, depth + 1);
  if (v === 'white') return [255, 255, 255, 1];
  if (v === 'black') return [0, 0, 0, 1];
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = [0, 2, 4, 6].map(i => parseInt(h.slice(i, i + 2) || 'ff', 16));
    return [n[0], n[1], n[2], n[3] / 255];
  }
  m = /^(rgba?|hsla?)\((.*)\)$/.exec(v);
  if (!m) return null;
  const parts = m[2].split(/[\s,/]+/).filter(Boolean);
  const num = (s, scale) => (s.endsWith('%') ? parseFloat(s) / 100 * scale : parseFloat(s));
  const a = parts[3] === undefined ? 1 : num(parts[3], 1);
  if (m[1].startsWith('rgb')) return [num(parts[0], 255), num(parts[1], 255), num(parts[2], 255), a];
  const hue = parseFloat(parts[0]), s = parseFloat(parts[1]) / 100, l = parseFloat(parts[2]) / 100;
  const k = n => (n + hue / 30) % 12, c = s * Math.min(l, 1 - l);
  const f = n => (l - c * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))) * 255;
  return [f(0), f(8), f(4), a];
}
const luminance = ([r, g, b]) => {
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// A colour with alpha seen over the background.
const over = (c, bg) => [0, 1, 2].map(i => c[i] * c[3] + bg[i] * (1 - c[3]));

test('skins: the helpers of the contrast check (WCAG values, colour forms, cascade)', () => {
  assert.equal(ratio([255, 255, 255], [0, 0, 0]).toFixed(1), '21.0');
  assert.equal(ratio([118, 118, 118], [255, 255, 255]).toFixed(2), '4.54');
  assert.deepEqual(cssColor('#0f8f80', {}), [15, 143, 128, 1]);
  assert.deepEqual(cssColor('rgb(15 143 128 / 50%)', {}), [15, 143, 128, 0.5]);
  assert.deepEqual(cssColor('hsl(0, 100%, 50%)', {}).map(Math.round), [255, 0, 0, 1]);
  assert.deepEqual(cssColor('var(--ax-x)', { '--ax-x': '#fff' }), [255, 255, 255, 1]);
  assert.equal(cssColor('linear-gradient(#fff, #000)', {}), null);
  const rules = cssRules(`:root, ${SEL.dark} { --ax-bg: #111111; } ${SEL.light} { --ax-bg: #ffffff; }
    /* a skin: */ :root { --ax-bg: #222222; } ${SEL.light} { --ax-fg: #000000; }`);
  assert.equal(themeVars(rules, 'dark')['--ax-bg'], '#111111', 'a plain :root of the skin does not beat a theme block');
  assert.equal(themeVars(rules, 'light')['--ax-bg'], '#ffffff');
  assert.equal(themeVars(rules, 'light')['--ax-fg'], '#000000');
});

test('skins: SKINS in core/skins.js are slate plus the files in engine/skins/, each dark or both', () => {
  assert.deepEqual([...new Set(SK.SKINS.map(SK.skinFile))].sort(), ['slate', ...SKIN_FILES].sort());
  assert.ok(!SKIN_FILES.includes('slate'), 'slate lives in alexplain.css, not in a file');
  for (const f of SKIN_FILES) {
    const names = SK.SKINS.filter(n => SK.skinFile(n) === f);
    assert.ok(names.join() === f || names.join() === `${f}-dark,${f}-light`, `${f}: ${names.join(', ')}`);
  }
});

// Minimum contrast (WCAG ratio) against --ax-bg. slate dark's muted is 4.48 by
// design, hence 4 rather than the 4.5 of the comment in alexplain.css.
const CONTRAST = [['--ax-fg', 7], ['--ax-muted', 4], ['--ax-accent', 3]];
// The themes a skin file has: dark only for slate and the shipped skins
// listed without -dark/-light, both for the others and for every skin of
// the extras. (slate's light block in alexplain.css stays: the defaults a
// light skin builds on, checked through the light skins.)
const themesOf = name => (SK.SKINS.includes(name) ? ['dark'] : ['dark', 'light']);
for (const name of ['slate', ...ALL_SKIN_FILES]) {
  if (name !== 'slate') test(`skin ${name}: sets its themes (${themesOf(name).join(', ')}) and both texture ramps`, () => {
    const rules = skinRules(name);
    for (const t of themesOf(name)) {
      const block = rules.filter(r => selectors(r.sel).includes(SEL[t]));
      assert.ok(block.length, `no ${SEL[t]} block`);
      assert.ok(block.some(r => r.vars['--ax-bg']), `${t}: no --ax-bg`);
    }
    if (themesOf(name).length === 1) assert.ok(!rules.some(r => r.sel.includes('data-ax-theme="light"')), 'a dark-only skin has no light rules');
    const vars = Object.assign({}, ...rules.map(r => r.vars));
    for (const ramp of ['--ax-texture-accent', '--ax-texture-neutral']) {
      assert.ok(vars[ramp], `no ${ramp}`);
      const stops = vars[ramp].split(/,(?![^(]*\))/).map(s => s.trim());
      assert.equal(stops.length, 4, `${ramp}: four colours`);
      stops.forEach(s => assert.ok(cssColor(s, vars), `${ramp}: ${s} is no colour`));
    }
  });
  test(`skin ${name}: contrast in ${themesOf(name).join(' and ')} (fg 7, muted 4, accent 3 on --ax-bg)`, () => {
    const low = [];
    for (const t of themesOf(name)) {
      // The skin's rules after slate's: by specificity every plain :root of
      // both comes first, then every theme block of both.
      const vars = themeVars([...SLATE_RULES, ...skinRules(name)], t);
      const bg = cssColor(vars['--ax-bg'], vars);
      assert.ok(bg, `${t}: --ax-bg ${vars['--ax-bg']} is no solid colour`);
      for (const [v, min] of CONTRAST) {
        const c = cssColor(vars[v], vars);
        assert.ok(c, `${t}: ${v} ${vars[v]} is no colour`);
        const r = ratio(over(c, bg), bg);
        if (r < min) low.push(`${t} ${v} ${vars[v]} on ${vars['--ax-bg']}: ${r.toFixed(2)} < ${min}`);
      }
    }
    assert.deepEqual(low, []);
  });
  // The default colormap encodes a value by lightness: its stops must run
  // one way in luminance, and the end next to the background must still stand
  // off it (a pale first stop vanishes on white). Named maps are skipped
  // unless they are alexplain's own.
  test(`skin ${name}: default colormap is monotone in lightness and visible on --ax-bg`, () => {
    const bad = [];
    for (const t of themesOf(name)) {
      const vars = themeVars([...SLATE_RULES, ...skinRules(name)], t);
      const bg = cssColor(vars['--ax-bg'], vars);
      const value = vars['--ax-cmap'];
      const base = value.replace(/_r$/, '');
      const hex = value.startsWith('#') ? value.split(',').map(s => s.trim()) : CUSTOM[base];
      if (!hex) continue;
      const stops = hex.map(s => cssColor(s, vars));
      assert.ok(stops.every(Boolean), `${t}: --ax-cmap ${value} has a stop that is no colour`);
      const lum = stops.map(luminance);
      const steps = lum.slice(1).map((l, i) => l - lum[i]);
      if (!(steps.every(d => d > 0) || steps.every(d => d < 0))) bad.push(`${t}: ${value} does not run one way in luminance`);
      const weakest = Math.min(...stops.map(s => ratio(s, bg)));
      if (weakest < 1.3) bad.push(`${t}: a stop of ${value} is ${weakest.toFixed(2)}:1 on ${vars['--ax-bg']}, below 1.3`);
    }
    assert.deepEqual(bad, []);
  });
}

// --- Panels over pictures (alexplain.css, "Panels over pictures") -------------
// The roles look the same in both themes, so a skin sets their variables in a
// plain :root block and nowhere else; the old names are gone.
const PANEL_VAR = /^--ax-panel-(smoke|milk|glass)-/;
test('panels: --ax-panel-<role>-* only in a plain :root block, in alexplain.css and every skin', () => {
  const bad = [];
  for (const name of ['slate', ...ALL_SKIN_FILES]) {
    for (const r of name === 'slate' ? SLATE_RULES : skinRules(name)) {
      const set = Object.keys(r.vars).filter(v => PANEL_VAR.test(v));
      if (set.length && r.sel !== ':root') bad.push(`${name}: ${r.sel} sets ${set.join(', ')}`);
    }
  }
  assert.deepEqual(bad, []);
});
test('panels: no .frost and no old panel variable left in the engine CSS', () => {
  const OLD = /\.frost\b|--ax-(?:frost|smoke|milk)\b|--ax-glass(?:-(?:blur|tint|fg|muted|sheen|edge|hi|lo|shadow|grain|clear))?(?![\w-])/;
  for (const name of ['alexplain', ...ALL_SKIN_FILES.map(skinPath)]) {
    const css = readFileSync(new URL(`${name}.css`, ENGINE), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!OLD.test(css), `${name}: ${(OLD.exec(css) || [])[0]}`);
  }
  // --ax-glass-* belongs to the skin glass: the engine's own CSS uses none.
  assert.ok(!/--ax-glass-/.test(readFileSync(new URL('alexplain.css', ENGINE), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')), 'alexplain.css uses no --ax-glass-*');
});
// The promise of .smoke and .milk, checked without the filter (the worst
// case): the tint at its density over pure white and over pure black, the
// text 7:1 and .muted 4.5:1 on both. A skin may raise the engine's density,
// never lower it. .glass is an effect: its values are only shown.
const panelVars = name => {
  const out = {};
  for (const r of [...SLATE_RULES, ...skinRules(name)]) if (r.sel === ':root') Object.assign(out, r.vars);
  return out;
};
const ENGINE_DENSITY = (() => { const v = panelVars('slate'); return { smoke: parseFloat(v['--ax-panel-smoke-density']), milk: parseFloat(v['--ax-panel-milk-density']) }; })();
function panelContrast(name, role) {
  const v = panelVars(name);
  const d = parseFloat(v[`--ax-panel-${role}-density`]) / 100, tint = cssColor(v[`--ax-panel-${role}-tint`], v);
  const fg = cssColor(v[`--ax-panel-${role}-fg`], v), muted = cssColor(v[`--ax-panel-${role}-muted`], v);
  if (!(d >= 0) || !tint || !fg || !muted) return null;
  const on = bg => over([...tint.slice(0, 3), d * tint[3]], bg);
  const grounds = [on([255, 255, 255]), on([0, 0, 0])];
  return { density: d * 100, fg: Math.min(...grounds.map(g => ratio(fg, g))), muted: Math.min(...grounds.map(g => ratio(muted, g))) };
}
for (const name of ['slate', ...ALL_SKIN_FILES]) {
  const g = panelContrast(name, 'glass');
  test(`skin ${name}: smoke and milk hold 7:1 and 4.5:1 over white and black (glass, shown only: text ${g ? g.fg.toFixed(1) : '?'}, muted ${g ? g.muted.toFixed(1) : '?'})`, () => {
    const low = [];
    for (const role of ['smoke', 'milk']) {
      const c = panelContrast(name, role);
      assert.ok(c, `${role}: density, tint, fg or muted is no value`);
      if (c.density < ENGINE_DENSITY[role]) low.push(`${role}: density ${c.density} % below the engine's ${ENGINE_DENSITY[role]} %`);
      if (c.fg < 7) low.push(`${role}: text ${c.fg.toFixed(2)} < 7`);
      if (c.muted < 4.5) low.push(`${role}: muted ${c.muted.toFixed(2)} < 4.5`);
    }
    assert.ok(g, 'glass: density, tint, fg or muted is no value');
    assert.deepEqual(low, []);
  });
}
test('panels: the analytic check catches a thin coloured smoke', () => {
  const v = panelVars('slate');
  const tint = cssColor('#0e3560', v), fg = cssColor(v['--ax-panel-smoke-fg'], v);
  assert.ok(ratio(fg, over([...tint.slice(0, 3), 0.7], [255, 255, 255])) < 7, 'blueprint blue at 70 % over white fails, hence its 90 %');
});

// --- Snapping to a skin's grid (--ax-snap): core/snap.js ---------------------

test('snap: parseSnap, grid lines with an offset', () => {
  assert.equal(parseSnap('24px'), 24);
  assert.equal(parseSnap(' 24 '), 24);
  for (const v of ['', '0', '0px', '-3px', 'none', undefined, null]) assert.equal(parseSnap(v), 0, String(v));
  // box at stage x 130: the grid lines at stage 144 and 120 are box 14 and -10
  assert.equal(gridCeil(5, 24, 130), 14);
  assert.equal(gridFloor(5, 24, 130), -10);
  assert.equal(gridRound(5, 24, 130), 14);
  assert.equal(gridCeil(14, 24, 130), 14, 'on a line stays');
  assert.equal(gridFloor(14.0000001, 24, 130), 14, 'float noise does not skip a line');
});

test('snap: snapRect shrinks inward onto the grid, in stage coordinates', () => {
  const snap = { step: 24, x: 130, y: 7 };
  const r = snapRect({ x: 50, y: 20, w: 400, h: 300 }, snap);
  for (const [v, o] of [[r.x, 130], [r.x + r.w, 130], [r.y, 7], [r.y + r.h, 7]]) assert.equal(((v + o) % 24 + 24) % 24, 0);
  assert.ok(r.x >= 50 && r.y >= 20 && r.x + r.w <= 450 && r.y + r.h <= 320, 'inside the old one');
  assert.ok(r.w > 400 - 48 && r.h > 300 - 48);
  assert.deepEqual(snapRect({ x: 1, y: 2, w: 3, h: 4 }, null), { x: 1, y: 2, w: 3, h: 4 }, 'off: unchanged');
  assert.deepEqual(snapRect({ x: 1, y: 0, w: 10, h: 100 }, { step: 24, x: 0, y: 0 }).w, 10, 'less than a cell: that side unchanged');
});

test('snap: snapScale puts ticks and the far end on the grid', () => {
  const S = 24;
  const onGrid = v => Math.abs(v / S - Math.round(v / S)) < 1e-6;
  // 0..400 in steps of 100 over 1390 px: 4 ticks spaced 14 cells, length 1344
  const a = snapScale(1390, [0, 400], 100, S);
  assert.deepEqual(a, { len: 1344, domain: [0, 400] });
  // a domain with air at both ends: it grows a little, ticks land on lines
  const b = snapScale(700, [-3, 103], 20, S);
  assert.ok(b && b.len <= 700 && onGrid(b.len));
  assert.ok(b.domain[0] <= -3 && b.domain[1] >= 103);
  const pos = v => (v - b.domain[0]) / (b.domain[1] - b.domain[0]) * b.len;
  for (const t of [0, 20, 40, 60, 80, 100]) assert.ok(onGrid(pos(t)), `tick ${t} at ${pos(t)}`);
  // fixed: the domain stays, so its ends must be ticks
  assert.equal(snapScale(700, [-3, 103], 20, S, { fixed: true }), null);
  assert.deepEqual(snapScale(700, [1, 10], 1, S, { fixed: true }).domain, [1, 10]);
  // 1..10 with ticks at 2, 4, ...: half a tick to the first one, so an even number of cells per tick
  const c = snapScale(1500, [1, 10], 2, S, { fixed: true });
  assert.deepEqual(c, { len: 1296, domain: [1, 10] });
  for (const t of [2, 4, 6, 8, 10]) assert.ok(onGrid((t - 1) / 9 * c.len), `tick ${t}`);
  // ticks closer than a cell, or too much length lost: null
  assert.equal(snapScale(100, [0, 10], 1, S), null);
  assert.equal(snapScale(70, [0, 2], 1, S), null, '48 of 70 px is below the minimum share');
  assert.equal(snapScale(500, [0, 1], 0, S), null);
});

test('snap: snapBands, shrinkPlot, snapAt', () => {
  assert.deepEqual(snapBands(650, 5, 24), { len: 600, band: 120 });
  assert.equal(snapBands(100, 5, 24), null);
  const p = { x: 24, y: 48, w: 480, h: 240 };
  assert.deepEqual(shrinkPlot(p, 'x', { len: 432 }), { x: 24, y: 48, w: 432, h: 240 });
  assert.deepEqual(shrinkPlot(p, 'y', { len: 192 }), { x: 24, y: 96, w: 480, h: 192 }, 'y keeps the bottom');
  assert.equal(shrinkPlot(p, 'y', null), p);
  assert.deepEqual(snapAt({ x: 160, y: 260, w: 900, h: 300 }, 24), { x: 168, y: 264, w: 888, h: 288 });
  assert.deepEqual(snapAt({ x: 5, y: 13 }, 24), { x: 0, y: 24 });
  assert.deepEqual(snapAt({ x: 160, y: 260, w: 900, h: 300 }, 0), { x: 160, y: 260, w: 900, h: 300 });
});

test('snap: bars, lines, histogram, scatter and diagram layouts on a grid', () => {
  const S = 24, snap = { step: S, x: 120, y: 216 };
  const on = (v, o) => Math.abs((v + o) / S - Math.round((v + o) / S)) < 1e-6;
  const edgesOn = p => on(p.x, snap.x) && on(p.x + p.w, snap.x) && on(p.y, snap.y) && on(p.y + p.h, snap.y);
  const table = tableFromCSV('mode,v\nCar,385\nTrain,372\nBike,270\nWalk,116\n');
  const box = { w: 1680, h: 700 };
  for (const orient of ['h', 'v']) {
    const spec = { label: 'mode', mode: 'value', series: ['v'], values: 'auto', orient };
    const L = layoutBars(table, spec, box, { snap });
    assert.ok(edgesOn(L.plot), `bars ${orient}: plot ${JSON.stringify(L.plot)}`);
    const { domain: [d0, d1], p0, p1 } = L.axis;
    for (const t of L.axis.ticks) assert.ok(on(p0 + (t.v - d0) / (d1 - d0) * (p1 - p0), orient === 'h' ? snap.x : snap.y), `tick ${t.v}`);
    for (const b of L.bars) assert.ok(on(b.c0, orient === 'h' ? snap.y : snap.x) && on(b.c1, orient === 'h' ? snap.y : snap.x), 'bar edges');
    // without snap: as before
    assert.deepEqual(layoutBars(table, spec, box, {}).plot, layoutBars(table, spec, box, { snap: null }).plot);
  }
  const lt = tableFromCSV('round,minutes\n1,30\n2,26\n3,22\n4,21\n5,19\n6,18\n7,16\n8,15\n9,15\n10,14\n');
  const LL = layoutLines(lt, { x: 'round', y: ['minutes'] }, box, { snap });
  assert.ok(edgesOn(LL.plot), 'lines plot');
  const X = v => LL.plot.x + (v - LL.x.domain[0]) / (LL.x.domain[1] - LL.x.domain[0]) * LL.plot.w;
  const Y = v => LL.plot.y + LL.plot.h - (v - LL.y.domain[0]) / (LL.y.domain[1] - LL.y.domain[0]) * LL.plot.h;
  for (const t of LL.x.ticks) assert.ok(on(X(t.v), snap.x), `lines x tick ${t.v}`);
  for (const t of LL.y.ticks) assert.ok(on(Y(t.v), snap.y), `lines y tick ${t.v}`);
  assert.deepEqual(LL.x.domain, [1, 10], 'x keeps its domain');
  const ht = tableFromCSV('g\n' + Array.from({ length: 60 }, (_, i) => 200 + (i * 37) % 400).join('\n') + '\n');
  const H = layoutHistogram(ht, { x: 'g' }, box, { snap });
  assert.ok(edgesOn(H.plot), 'histogram plot');
  for (const b of H.bins) assert.ok(on(b.x0, snap.x) && on(b.x1, snap.x), 'bin edges');
  const st = tableFromCSV('a,b\n1,10\n2,30\n3,20\n7,50\n');
  const P = layoutScatter(st, { x: parseAxis('a'), y: parseAxis('b') }, box, { snap });
  assert.ok(edgesOn(P.plot), 'scatter plot');
  for (const k of ['x', 'y']) for (const t of P.axes[k].ticks) assert.ok(on(t.pos, snap[k]), `scatter ${k} tick ${t.v}`);
  const D = layoutDiagram({ grid: { cols: 11, rows: 3 }, boxes: [{ name: 'a', cells: { x: 0, y: 1, w: 2, h: 1 } }, { name: 'b', cells: { x: 3.5, y: 1, w: 2, h: 1 } }], arrows: [] },
    { w: 1680, h: 768 }, { snap });
  assert.equal(D.unit % S, 0);
  for (const r of D.boxes.values()) assert.ok(edgesOn(r), 'diagram box ' + JSON.stringify(r));
  // matrix: cell pitch whole steps, the gaps between cells centred on lines
  const M = layoutMatrix(KOST(), mxspec(), FBOX, { fs: 31, snap });
  assert.ok(M.links.length > 0);
  for (const l of M.links) {
    const pitch = S * Math.round((l.x1 - l.x0) / S), gap = pitch - (l.x1 - l.x0);   // a cell is its pitch minus the gap
    assert.ok(on(l.x0 - gap / 2, snap.x) && on(l.a0 - gap / 2, snap.y), `matrix cell at ${l.x0}, ${l.a0}`);
  }
});

// --- Blocks (alexplain.css, "Blocks"): definition, theorem, proof ------------------
test('blocks: every --ax-block variable in alexplain.css is documented there and in REFERENCE', () => {
  const css = readFileSync(new URL('alexplain.css', ENGINE), 'utf8'), ref = readFileSync(new URL('REFERENCE.md', ENGINE), 'utf8');
  const head = css.slice(0, css.indexOf('/* slate, dark'));
  const used = [...new Set([...css.matchAll(/var\((--ax-(?:block|definition|theorem|proof|qed)[\w-]*)/g)].map(m => m[1]))].sort();
  assert.deepEqual(used, ['--ax-block-bg', '--ax-block-rule', '--ax-definition-rule', '--ax-proof-rule', '--ax-qed', '--ax-theorem-rule', '--ax-theorem-style']);
  for (const v of used) {
    assert.ok(head.includes(v), `${v} in the comment at the top of alexplain.css`);
    assert.ok(ref.includes('`' + v + '`'), `${v} in REFERENCE`);
  }
  assert.ok(ref.includes('## Blocks: definition, theorem, proof') && ref.includes('(#blocks-definition-theorem-proof)'));
});

test('blocks: the tour has a theorem that stays (morph) while the proof appears', () => {
  const tour = readFileSync(new URL('../examples/tour/index.html', import.meta.url), 'utf8');
  const slide = id => (new RegExp(`<slide id="${id}">([\\s\\S]*?)</slide>`).exec(tour) || [])[1] || '';
  const a = slide('blocks'), b = slide('blocks-proof');
  const thm = s => (/<div class="theorem" morph="theorem">[\s\S]*?<\/div>/.exec(s) || [''])[0];
  assert.ok(a.includes('class="definition"') && thm(a) && thm(a) === thm(b) && b.includes('class="proof"'));
});

test("skins: scholar sets its text in one family, the deck's sans (no serif, no font file)", () => {
  const css = readFileSync(new URL('skins/scholar.css', ENGINE), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/@font-face|url\(|--ax-serif|font-family|--ax-tex-scale/.test(css), 'scholar leaves type to the deck');
});

// --- Written text: [write] (core/write.js, glyph modules of glyphs.py) ---------------

const WRITE = await import('../engine/core/write.js');
const GLYPHS = Object.fromEntries(await Promise.all(WRITE.CUTS.map(async c =>
  [c, (await import(`../engine/fonts/modern-serif-${c}.glyphs.js`)).default])));

test('write: cut from font-weight and font-style', () => {
  const { cutOf } = WRITE;
  assert.equal(cutOf('400', 'normal'), 'regular');
  assert.equal(cutOf('700', 'normal'), 'bold');
  assert.equal(cutOf('600', 'normal'), 'bold');
  assert.equal(cutOf('500', 'italic'), 'italic');
  assert.equal(cutOf('900', 'oblique 10deg'), 'bolditalic');
});

test('write: the glyph modules have every cut, the basic Latin set and its widths', () => {
  for (const c of WRITE.CUTS) {
    const f = GLYPHS[c];
    assert.equal(f.em, 1000, c);
    assert.ok(f.ascent > 700 && f.descent > 150, c);
    for (let cp = 0x21; cp <= 0x7e; cp++) {
      const g = f.glyphs[String.fromCharCode(cp)];
      assert.ok(g && g[0] > 0 && /^M/.test(g[1]), `${c}: ${String.fromCharCode(cp)}`);
    }
    for (const ch of 'äöüÄÖÜßéαβπ→ﬁﬀ') assert.ok(f.glyphs[ch]?.[1], `${c}: ${ch}`);
    assert.ok(f.glyphs[' '][0] > 300 && f.glyphs[' '][1] === '', c);
  }
  // CMU Serif (cmr10 metrics): a digit is half an em, "AV" kerns by -0.111 em.
  assert.equal(GLYPHS.regular.glyphs['0'][0], 500);
  assert.equal(GLYPHS.regular.kern.AV, -111);
  assert.ok(GLYPHS.bold.glyphs.A[0] > GLYPHS.regular.glyphs.A[0], 'bold is wider');
});

test('write: a path of a glyph module parses into closed contours', () => {
  const d = GLYPHS.regular.glyphs.B[1];
  const parts = WRITE.contours(d);
  assert.equal(parts.length, 3, 'B: outline and two counters');
  assert.ok(parts.every(p => p.startsWith('M') && p.endsWith('z')));
  assert.equal(parts.join(''), d);
  assert.equal(WRITE.contours(GLYPHS.regular.glyphs.o[1]).length, 2);
  assert.deepEqual(WRITE.contours(''), []);
  // The outline stays within the em box: ascent above, descent below the baseline.
  const f = GLYPHS.regular;
  for (const ch of 'AgjQ([') {
    const ys = [];
    let x = 0, y = 0;
    for (const m of f.glyphs[ch][1].matchAll(/([Mlcz])([^Mlcz]*)/g)) {
      const n = m[2].match(/-?[\d.]+/g)?.map(Number) || [];
      if (m[1] === 'M') { [x, y] = n; ys.push(y); }
      for (let k = 0; m[1] !== 'M' && k < n.length; k += 2) ys.push(y + n[k + 1]);
      if (m[1] !== 'M' && n.length) { x += n.at(-2); y += n.at(-1); }
    }
    assert.ok(Math.min(...ys) >= -f.ascent && Math.max(...ys) <= f.descent, ch);
  }
});

test('write: layout of a line: advances, pair kerning, ligatures, missing glyphs', () => {
  const f = GLYPHS.regular, { layoutLine } = WRITE;
  const av = layoutLine(f, 'AV');
  assert.deepEqual(av.glyphs.map(g => [g.ch, g.x]), [['A', 0], ['V', f.glyphs.A[0] - 111]]);
  assert.equal(av.width, f.glyphs.A[0] - 111 + f.glyphs.V[0]);
  const sp = layoutLine(f, 'a b');
  assert.deepEqual(sp.glyphs.map(g => g.ch), ['a', 'b'], 'a space has no ink');
  assert.equal(sp.glyphs[1].x, f.glyphs.a[0] + 333 + (f.kern[' b'] || 0) + (f.kern['a '] || 0));
  assert.deepEqual(layoutLine(f, 'office fly').glyphs.map(g => g.ch).join(''), 'oﬃce ﬂy'.replace(' ', ''));
  const miss = layoutLine(f, 'a🙂b🙂');
  assert.deepEqual(miss.missing, ['🙂']);
  assert.equal(miss.glyphs[1].x, f.glyphs.a[0] + 333);
  assert.deepEqual(layoutLine(f, ''), { glyphs: [], width: 0, missing: [] });
});

const INTER = (await import('../engine/fonts/inter.glyphs.js')).default;

test('write class="sans": family, weight and slant from the computed style', () => {
  const { familyOf, sansLook } = WRITE;
  assert.equal(familyOf('Inter, sans-serif'), 'sans');
  assert.equal(familyOf('"Inter", sans-serif'), 'sans');
  assert.equal(familyOf('"AX Modern Serif", "Latin Modern Roman", Georgia, serif'), 'serif');
  assert.equal(familyOf('"AX House Sans", Arial'), 'serif', 'only Inter has outlines besides the serif');
  assert.deepEqual(sansLook('600', 'normal'), { weight: 600, oblique: false });
  assert.deepEqual(sansLook('bold', 'italic'), { weight: 700, oblique: true });
  assert.deepEqual(sansLook('950', 'oblique 10deg'), { weight: 900, oblique: true });
  assert.deepEqual(sansLook('50', 'normal'), { weight: 100, oblique: false });
});

test('write: Inter module: three instances, blend position through the axis map', () => {
  const { blendOf } = WRITE;
  assert.equal(INTER.em, 2048);
  assert.deepEqual(INTER.weights, [100, 400, 900]);
  assert.equal(blendOf(INTER, 400), 0);
  assert.equal(blendOf(INTER, 100), -1);
  assert.equal(blendOf(INTER, 900), 1);
  assert.equal(blendOf(INTER, 50), -1, 'clamped');
  // 600 is 0.4 of the way up before the map, 0.36 after it (Inter's avar).
  assert.ok(Math.abs(blendOf(INTER, 600) - 0.36) < 1e-4);
  assert.ok(Math.abs(blendOf(INTER, 250) + 0.5) < 1e-9, 'below the default the map is straight');
  for (let cp = 0x21; cp <= 0x7e; cp++) {
    const g = INTER.glyphs[String.fromCharCode(cp)];
    assert.ok(g && g[0].length === 3 && g.slice(1).every(d => /^M/.test(d)), String.fromCharCode(cp));
  }
  for (const ch of 'äöüÄÖÜßéŁő') assert.ok(INTER.glyphs[ch]?.[2], ch);
  assert.ok(!INTER.glyphs['ﬁ'], 'no ligatures: Inter has no liga, the browser sets f and i');
});

test('write: an Inter instance blends advances, paths and kerning number for number', () => {
  const { instanceAt, layoutLine } = WRITE;
  const at400 = instanceAt(INTER, 400), at900 = instanceAt(INTER, 900), at650 = instanceAt(INTER, 650);
  assert.equal(at400.glyphs.A[0], INTER.glyphs.A[0][1]);
  assert.equal(at400.glyphs.A[1], INTER.glyphs.A[2]);
  assert.equal(at900.glyphs.A[0], INTER.glyphs.A[0][2]);
  const nums = d => d.match(/-?(?:\d+\.?\d*|\.\d+)/g).map(Number);
  const f = WRITE.blendOf(INTER, 650);
  const [a, b, c] = [INTER.glyphs.R[2], INTER.glyphs.R[3], at650.glyphs.R[1]].map(nums);
  assert.equal(c.length, a.length);
  c.forEach((v, k) => assert.ok(Math.abs(v - (a[k] + f * (b[k] - a[k]))) < 0.006, `R: number ${k}`));
  assert.deepEqual(at650.glyphs.R[1].replace(/[^A-Za-z]/g, ''), INTER.glyphs.R[2].replace(/[^A-Za-z]/g, ''), 'same commands');
  assert.equal(at400.kern.AV, INTER.kern.AV[1]);
  // As HarfBuzz sets it at the default weight: 20960 units.
  assert.equal(layoutLine(at400, 'AVATAR To Wa, office').width, 20960);
  // A minus between two numbers turns into a space where the blend changes the sign.
  const fake = { weights: [100, 400, 900], avar: [[-1, -1], [0, 0], [1, 1]],
    glyphs: { x: [[1, 1, 1], 'M0 0l5-3z', 'M0 0l5-3z', 'M0 0l5 3z'] }, kern: {} };
  assert.equal(instanceAt(fake, 900).glyphs.x[1], 'M0 0l5 3z');
  assert.equal(instanceAt(fake, 650).glyphs.x[1], 'M0 0l5 0z');
});

test('write: letter-spacing, as the browser sets it', () => {
  const f = GLYPHS.regular, { layoutLine, unitsOf } = WRITE;
  assert.equal(unitsOf('normal', 96, 1000), 0);
  assert.ok(Math.abs(unitsOf('-1.728px', 96, 1000) + 18) < 1e-9, '-0.018em');
  assert.equal(unitsOf('2px', 0, 1000), 0);
  const plain = layoutLine(f, 'office'), spaced = layoutLine(f, 'office', -18);
  assert.equal(plain.glyphs.length, 4, 'o ffi c e');
  assert.equal(spaced.glyphs.length, 6, 'with letter-spacing no ligatures (Chrome sets none either)');
  const sum = [...'office'].reduce((w, ch, i, a) => w + f.glyphs[ch][0] + (f.kern[ch + (a[i + 1] ?? '')] || 0), 0);
  assert.equal(spaced.width, sum - 6 * 18, 'after every character, the last one too');
  assert.equal(spaced.glyphs[1].x, f.glyphs.o[0] + (f.kern.of || 0) - 18);
});

test('write: a morph partner with the same text is carried over, not written again', () => {
  const { carriedOver } = WRITE, kept = [{ morph: 'line', text: 'Written by hand' }];
  assert.equal(carriedOver('line', 'Written by hand', kept), true);
  assert.equal(carriedOver('line', 'Written again', kept), false);
  assert.equal(carriedOver('other', 'Written by hand', kept), false);
  assert.equal(carriedOver(null, 'Written by hand', kept), false);
  assert.equal(carriedOver('line', 'Written by hand', []), false);
});

test('write: text, attribute and timing', () => {
  const { writeText, parseWrite, defaultMs, schedule } = WRITE;
  assert.equal(writeText('\n   3Blue1Brown \n  is   here '), '3Blue1Brown is here');
  assert.deepEqual(parseWrite(null), { ms: null });
  assert.deepEqual(parseWrite(''), { ms: null });
  assert.deepEqual(parseWrite('2500'), { ms: 2500 });
  assert.deepEqual(parseWrite('800ms'), { ms: 800 });
  assert.deepEqual(parseWrite('5'), { ms: 100 }, 'at least 100 ms');
  assert.ok(parseWrite('slow').problem && parseWrite('-1').problem && parseWrite('0').problem);
  assert.equal(defaultMs(5), 1700);
  assert.equal(defaultMs(15), 3400);
  assert.equal(defaultMs(5, 600), 850, 'follows the deck speed');
  // manim: lag 0.2 of a glyph's duration up to 20 glyphs, 4 / n beyond; the last ends at total.
  for (const n of [1, 3, 11, 20, 40]) {
    const s = schedule(n, 1000), last = s.at(-1);
    assert.ok(Math.abs(last.start + last.ms - 1000) < 1e-9, `n=${n}`);
    assert.equal(s[0].start, 0);
    if (n > 1) assert.ok(Math.abs((s[1].start - s[0].start) / s[0].ms - Math.min(4 / n, 0.2)) < 1e-12, `n=${n}`);
  }
  assert.deepEqual(schedule(0, 1000), []);
});

test('overflow: spill, footer, the innermost frame wins', () => {
  const R = (l, t, r, b) => ({ l, t, r, b });
  assert.equal(spill(R(10, 10, 50, 50), R(0, 0, 100, 100)), null);
  assert.equal(spill(R(-1, 0, 101, 100), R(0, 0, 100, 100)), null, 'within 2 px is fine');
  assert.deepEqual(spill(R(0, 0, 120, 100), R(0, 0, 100, 100)), { l: 0, t: 0, r: 20, b: 0 });
  assert.equal(sides({ l: 0, t: 0, r: 20.4, b: 6 }), 'the right edge by 20 px, the bottom edge by 6 px');
  assert.ok(overlaps(R(0, 0, 10, 10), R(5, 5, 20, 20)));
  assert.ok(!overlaps(R(0, 0, 10, 10), R(9, 0, 20, 10)), 'a 1 px touch is not an overlap');
  assert.deepEqual(union([R(0, 0, 0, 0), R(5, 5, 10, 10), R(0, 8, 6, 20)]), R(0, 5, 10, 20));
  assert.equal(union([]), null);
  assert.equal(quote('  a\n b  '), '"a b"');
  assert.equal(quote('x'.repeat(50)).length, 42);
  const slide = R(0, 0, 1920, 1080), footer = R(120, 1030, 1800, 1052);
  assert.equal(checkText(R(200, 200, 400, 250), { slide, footer }), null);
  assert.equal(checkText(R(200, 1000, 400, 1040), { slide, footer }).kind, 'footer');
  assert.equal(checkText(R(1900, 200, 1950, 250), { slide, footer }).kind, 'slide');
  assert.equal(checkText(R(100, 100, 260, 150), { box: R(100, 100, 200, 160), at: R(0, 0, 300, 300), slide }).kind, 'box');
  assert.equal(checkText(R(100, 100, 400, 150), { at: R(0, 0, 300, 300), slide }).kind, 'at');
  assert.equal(checkText(R(100, 100, 208, 150), { label: R(100, 100, 200, 160), slide }), null, 'a label may reach a little past its box');
  assert.equal(checkText(R(100, 100, 260, 150), { label: R(100, 100, 200, 160), slide }).kind, 'label');
  assert.equal(checkText(null, { slide }), null);
  assert.match(overflowMessage('box', 'Gärung', { l: 0, t: 0, r: 12, b: 0 }), /^<box> "Gärung": .*right edge by 12 px/);
});

// --- Icons: core/icon.js; the installed set engine/extras/icons.js (icons.py) ---
// The repository ships no icon set (see "Extras" in REFERENCE.md). The logic
// is checked on a small set made up here; an installed set is checked too.
const ICON = await import('../engine/core/icon.js');
const ICONSET = {
  'add-alt': [0, 0, 32, 32, [['ink', 'M4 4L28 4L28 28Z', '']]],
  alert: [0, 0, 32, 32, [['ink', 'M16 2L30 28L2 28Z', ''], ['bg', 'M15 10L17 10L17 20L15 20Z', '']]],
  settings: [8, 8, 16, 16, [['ink', 'M8 8L24 8L24 24L8 24ZM12 12L20 12L20 20L12 20Z', 'evenodd'], ['faint', 'M14 14L18 14L18 18Z', '']]],
};
const EXTRA_ICONS = new URL('../engine/extras/icons.js', import.meta.url);
const INSTALLED = existsSync(EXTRA_ICONS) ? (await import(EXTRA_ICONS.href)).default : null;

if (INSTALLED) test('icons: the installed set from icons.py, absolute paths, known tones', () => {
  const names = Object.keys(INSTALLED);
  assert.ok(names.length > 0);
  assert.ok(names.every(n => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(n)), 'kebab-case names');
  for (const [name, [x, y, w, h, parts]] of Object.entries(INSTALLED)) {
    assert.ok([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0, name);
    assert.ok(parts.length > 0, name);
    for (const [tone, d, rule] of parts) {
      assert.ok(['ink', 'bg', 'faint'].includes(tone), `${name}: tone ${tone}`);
      assert.ok(['', 'evenodd'].includes(rule), `${name}: rule ${rule}`);
      assert.match(d, /^M/, name);
      assert.ok(!/[a-y]/.test(d), `${name}: relative commands left`);   // z is never written, Z is
    }
  }
});

test('icons: findIcon (spellings, a typo, nothing), parseIconSize', () => {
  for (const n of ['add-alt', 'AddAlt', 'addalt', 'add_alt', 'Add Alt']) assert.equal(ICON.findIcon(ICONSET, n).name, 'add-alt', n);
  assert.match(ICON.findIcon(ICONSET, 'alret').problem, /no such icon \(did you mean alert\?\)/);
  assert.match(ICON.findIcon(ICONSET, 'qqqqqqqq').problem, /no such icon; the names/);
  assert.match(ICON.findIcon(ICONSET, '').problem, /name="\.\.\." is missing/);
  assert.deepEqual(ICON.parseIconSize(null), { em: 1 });
  assert.deepEqual(ICON.parseIconSize('2'), { em: 2 });
  assert.deepEqual(ICON.parseIconSize('1.5em'), { em: 1.5 });
  assert.match(ICON.parseIconSize('big').problem, /a number/);
  assert.equal(ICON.parseIconSize('0').em, 1);
});

test('icons: iconShape splits parts into contours, iconPlan times them', () => {
  const s = ICON.iconShape(ICONSET.settings);
  assert.equal(s.viewBox, '8 8 16 16');
  assert.equal(s.size, 16);
  assert.ok(s.parts.every(p => p.contours.length >= 1 && p.contours.every(c => c.startsWith('M'))));
  // Two parts of 2 and 1 contours in three slots of 100 ms, 20 ms apart.
  const plan = ICON.iconPlan([2, 1], [{ start: 0, ms: 100 }, { start: 20, ms: 100 }, { start: 40, ms: 100 }]);
  assert.deepEqual(plan[0], { start: 0, end: 120, fillFrom: 70, strokes: [{ start: 0, drawn: 50 }, { start: 20, drawn: 70 }] });
  assert.deepEqual(plan[1], { start: 40, end: 140, fillFrom: 90, strokes: [{ start: 40, drawn: 90 }] });
  assert.deepEqual(ICON.iconPlan([0], []), [{ start: 0, end: 0, fillFrom: 0, strokes: [] }]);
});

test('checkAttrs: icon', () => {
  assert.deepEqual(checkAttrs('icon', [['name', 'alert'], ['size', '2'], ['write', ''], ['label', 'Alarm'], ['class', 'accent']]), []);
  assert.match(checkAttrs('icon', [['nmae', 'alert']])[0], /did you mean name/);
});

// --- Ink of D and S (core/ink.js) ---------------------------------------------
const INK = await import('../engine/core/ink.js');

test('ink: style and width of the skin', () => {
  assert.deepEqual(INK.parseInkStyle(''), { style: 'pen' });
  assert.deepEqual(INK.parseInkStyle(' Glow '), { style: 'glow' });
  assert.deepEqual(INK.parseInkStyle('"chalk"'), { style: 'chalk' });
  const bad = INK.parseInkStyle('crayon');
  assert.equal(bad.style, 'pen');
  assert.match(bad.problem, /crayon is unknown \(pen, marker, glow, chalk, pencil\)/);
  assert.deepEqual(INK.parseInkWidth('', 'marker'), { width: INK.INK_WIDTH.marker });
  assert.deepEqual(INK.parseInkWidth(' 8px'), { width: 8 });
  assert.deepEqual(INK.parseInkWidth('4.5', 'pencil'), { width: 4.5 });
  for (const v of ['0', '81', 'wide', '3em']) assert.match(INK.parseInkWidth(v, 'pen').problem, /from 1 to 80; using 6/, v);
  for (const s of INK.INK_STYLES) assert.ok(INK.INK_WIDTH[s] > 0, s);
});

test('ink: modes, pressure, points', () => {
  assert.equal(INK.nextMode(null, 'draw'), 'draw');
  assert.equal(INK.nextMode('draw', 'draw'), null);
  assert.equal(INK.nextMode('draw', 'show'), 'show');
  assert.equal(INK.pressureWidth(false, 0.5), 1);
  assert.equal(INK.pressureWidth(true, 0), 0.35);
  assert.ok(Math.abs(INK.pressureWidth(true, 1) - 1.65) < 1e-9);
  assert.equal(INK.pressureWidth(true, 7), INK.pressureWidth(true, 1));
  const pts = [];
  assert.ok(INK.addPoint(pts, { x: 0, y: 0, w: 1 }));
  assert.ok(!INK.addPoint(pts, { x: 1, y: 0, w: 1 }));
  assert.ok(INK.addPoint(pts, { x: 2, y: 0, w: 1 }));
  assert.equal(pts.length, 2);
});

test('ink: the smoothed stroke runs through first and last point', () => {
  assert.deepEqual(INK.inkPieces([]), []);
  assert.deepEqual(INK.inkPieces([{ x: 5, y: 6 }]), [{ x0: 5, y0: 6, cx: 5, cy: 6, x1: 5, y1: 6, w: 1 }]);
  assert.deepEqual(INK.inkPieces([{ x: 0, y: 0, w: 1 }, { x: 10, y: 0, w: 2 }]), [{ x0: 0, y0: 0, cx: 5, cy: 0, x1: 10, y1: 0, w: 1.5 }]);
  const p = INK.inkPieces([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 10 }, { x: 30, y: 10 }]);
  assert.equal(p.length, 2);
  assert.deepEqual([p[0].x0, p[0].y0, p[0].cx, p[0].cy, p[0].x1, p[0].y1], [0, 0, 10, 0, 15, 5]);
  assert.deepEqual([p[1].x0, p[1].y0, p[1].cx, p[1].cy, p[1].x1, p[1].y1], [15, 5, 20, 10, 30, 10]);
});

test('ink: fading, colours', () => {
  assert.equal(INK.fadeAlpha(0), 1);
  assert.equal(INK.fadeAlpha(INK.FADE_HOLD), 1);
  const mid = INK.fadeAlpha(INK.FADE_HOLD + INK.FADE_MS / 2);
  assert.ok(Math.abs(mid - 0.5) < 1e-9, String(mid));
  assert.equal(INK.fadeAlpha(INK.FADE_HOLD + INK.FADE_MS), null);
  assert.deepEqual(INK.towardWhite([0, 100, 255], 0.5), [128, 178, 255]);
  assert.deepEqual(INK.parseRgb('rgb(1, 2, 3)'), [1, 2, 3, 1]);
  assert.deepEqual(INK.parseRgb('rgba(1, 2, 3, 0.5)'), [1, 2, 3, 0.5]);
  assert.deepEqual(INK.parseRgb('rgb(1 2 3 / 50%)'), [1, 2, 3, 0.5]);
  assert.equal(INK.parseRgb('color(srgb 1 0 0)'), null);
});

test('ink: kept across a page load: keys by id or text, packed strokes', () => {
  assert.deepEqual(INK.slideKeys([{ id: 'a', text: 'x' }, { id: '', text: ' Hello  world ' }, { id: '', text: 'Hello world' }, { id: 'a', text: '' }]),
    ['#a', 't' + INK.textHash('Hello world'), 't' + INK.textHash('Hello world') + '~1', '#a~1']);
  assert.equal(INK.textHash(''), '811c9dc5');
  assert.notEqual(INK.textHash('ab'), INK.textHash('ba'));
  const text = INK.packInk({ '#a': [{ pen: true, pts: [{ x: 1.234, y: 2, w: 0.5 }, { x: 3, y: 4.06, w: 1 }] }], '#b': [] });
  assert.deepEqual(JSON.parse(text), { '#a': [{ pen: true, p: [1.2, 2, 0.5, 3, 4.1, 1] }] });
  assert.deepEqual(INK.unpackInk(text), { '#a': [{ pen: true, fade: false, pts: [{ x: 1.2, y: 2, w: 0.5 }, { x: 3, y: 4.1, w: 1 }] }] });
  for (const bad of ['', 'nonsense', '[1]', 'null', '{"#a": 5}', '{"#a": [{"p": [1, 2]}]}', '{"#a": [{"p": ["x", 1, 1]}]}']) assert.deepEqual(INK.unpackInk(bad), {}, bad);
});

test('ink: the shipped skins pick known looks', () => {
  for (const f of readDir(new URL('../engine/skins/', import.meta.url)).filter(f => f.endsWith('.css'))) {
    const css = readFile0(new URL('../engine/skins/' + f, import.meta.url), 'utf8');
    for (const [, v] of css.matchAll(/--ax-ink-style:\s*([^;]+);/g)) assert.equal(INK.parseInkStyle(v).problem, undefined, `${f}: ${v}`);
    for (const [, v] of css.matchAll(/--ax-ink-width:\s*([^;]+);/g)) assert.equal(INK.parseInkWidth(v).problem, undefined, `${f}: ${v}`);
  }
});

if (failed) { console.log(`\n${failed} test(s) failed`); process.exit(1); }
console.log('\nall tests ok');
