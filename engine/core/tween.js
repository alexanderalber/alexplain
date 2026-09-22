// Easing and the camera animator. DOM-free: clock and frame scheduler are
// injected, so the selftests can drive it with a fake clock.

export const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
export const lerp = (a, b, t) => a + (b - a) * t;

export function lerpPose(a, b, t) {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t) };
}

// A plain eased 0..1 animation. onFrame(e) gets the eased value; cancel()
// stops it without calling onDone.
export function animate({ duration, onFrame, onDone = () => {}, ease = easeInOutCubic,
                          now = () => performance.now(), raf = cb => requestAnimationFrame(cb) }) {
  const start = now();
  let live = true;
  const step = () => {
    if (!live) return;
    const t = duration > 0 ? Math.min(1, (now() - start) / duration) : 1;
    onFrame(ease(t));
    if (t < 1) raf(step);
    else { live = false; onDone(); }
  };
  raf(step);
  return { cancel() { live = false; }, get running() { return live; } };
}

// apply(pose, progress) is called on every frame. A new target while moving
// starts from the current pose with ease-out, so holding the arrow key or
// clicking fast does not stutter through repeated slow starts.
export class Camera {
  constructor({ apply, onSettle = () => {}, now = () => performance.now(),
                raf = cb => requestAnimationFrame(cb) }) {
    this.apply = apply;
    this.onSettle = onSettle;
    this.now = now;
    this.raf = raf;
    this.pose = { x: 0, y: 0, s: 1 };
    this.anim = null;
  }

  get moving() { return this.anim !== null; }

  moveTo(target, { duration = 700, instant = false } = {}) {
    if (instant || duration <= 0) {
      this.anim = null;
      this.pose = { ...target };
      this.apply(this.pose, 1);
      this.onSettle(this.pose);
      return;
    }
    const retarget = this.anim !== null;
    const anim = {
      from: { ...this.pose }, to: { ...target }, start: this.now(), duration,
      ease: retarget ? easeOutCubic : easeInOutCubic,
    };
    this.anim = anim;
    const step = () => {
      if (this.anim !== anim) return;
      const t = Math.min(1, (this.now() - anim.start) / anim.duration);
      this.pose = lerpPose(anim.from, anim.to, anim.ease(t));
      this.apply(this.pose, t);
      if (t < 1) this.raf(step);
      else { this.anim = null; this.onSettle(this.pose); }
    };
    this.raf(step);
  }
}
