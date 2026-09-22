// Selftests for the DOM-free engine parts. Run: node tests/_selftest.mjs
import assert from 'node:assert/strict';
import { clamp, parseHash, formatHash, fillTemplate, parseAt, layoutSlides, widenRange } from '../engine/core/nav.js';
import { Camera, easeInOutCubic, easeOutCubic } from '../engine/core/tween.js';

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

if (failed) { console.log(`\n${failed} Test(s) fehlgeschlagen`); process.exit(1); }
console.log('\nalle Tests ok');
