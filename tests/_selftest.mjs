// Selftests for the DOM-free engine parts. Run: node tests/_selftest.mjs
import assert from 'node:assert/strict';
import { clamp, parseHash, formatHash, fillTemplate, parseAt, layoutSlides, widenRange,
         parseParallax, parseLayer, tileSpan } from '../engine/core/nav.js';
import { Camera, animate, easeInOutCubic, easeOutCubic } from '../engine/core/tween.js';
import { transitionKind, matchPairs, parseColor, mixColor, lerpRect, progressAlong } from '../engine/core/morph.js';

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

if (failed) { console.log(`\n${failed} Test(s) fehlgeschlagen`); process.exit(1); }
console.log('\nalle Tests ok');
