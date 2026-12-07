// Ink during the talk: D draws on the current slide, S shows (ink that fades
// after the pen is lifted), C clears the slide's ink, Z takes back its last
// stroke, Esc ends drawing. The look is the skin's: --ax-ink (colour, unset:
// the slide's --ax-accent), --ax-ink-style (pen, marker, glow, chalk,
// pencil) and --ax-ink-width (slide px), read on the slide, so a textured
// slide may have ink of its own colour.
//
// Each slide that gets ink has a canvas of its own (canvas.ax-ink, a child of
// the slide, in slide pixels), so the ink travels with its slide and is back
// when the talk returns to it. The ink of D is kept for this tab when the
// page goes (a reload, the overview ?edit and back), per slide id or text. Finished strokes
// of D are baked into a second canvas; only the stroke being drawn and the
// fading ink of S are drawn anew each frame. No ink on slides with a <demo>,
// none on paper (alexplain.css hides the canvases), none in ?edit. A morph
// takes the ink of its slides along only as far as the slide's opacity.
// The maths lives in core/ink.js.

import { SLIDE_W, SLIDE_H } from './core/nav.js';
import { rng } from './core/random.js';
import { parseInkStyle, parseInkWidth, nextMode, pressureWidth, addPoint, inkPieces, fadeAlpha, towardWhite, parseRgb,
         slideKeys, packInk, unpackInk } from './core/ink.js';

export function setupInk({ slides, warn }) {
  let mode = null;          // 'draw' (D), 'show' (S) or null
  let current = 0;
  let scale = 1;            // the stage's scale (screen px per slide px)
  let k = 1;                // canvas px per slide px
  const pads = new Map();   // slide -> pad
  const warned = new Set();
  let probe = null;
  // Keys of the slides as they are now, before anything renders into them.
  const keys = slideKeys(slides.map(s => ({ id: s.id, text: s.textContent })));
  const storeKey = 'alexplain-ink:' + location.pathname;

  // A CSS colour as [r, g, b, a], resolved by the browser (hex, names,
  // color-mix and the rest).
  function resolveColor(value) {
    if (!probe) { probe = document.createElement('span'); probe.style.display = 'none'; document.body.append(probe); }
    probe.style.color = '';
    probe.style.color = value;
    return parseRgb(getComputedStyle(probe).color);
  }
  function lookOf(slide) {
    const cs = getComputedStyle(slide);
    const st = parseInkStyle(cs.getPropertyValue('--ax-ink-style'));
    const wd = parseInkWidth(cs.getPropertyValue('--ax-ink-width'), st.style);
    for (const p of [st.problem, wd.problem]) if (p && !warned.has(p)) { warned.add(p); warn(p); }
    const raw = cs.getPropertyValue('--ax-ink').trim() || cs.getPropertyValue('--ax-accent').trim();
    const rgb = (raw && resolveColor(raw)) || parseRgb(cs.color) || [255, 255, 255, 1];
    const bg = resolveColor(cs.getPropertyValue('--ax-bg').trim() || 'transparent') || [0, 0, 0, 1];
    return { style: st.style, width: wd.width, rgb, bg, light: document.documentElement.dataset.axTheme === 'light' };
  }

  // --- Pads: the ink of one slide ---------------------------------------------
  function padOf(slide) {
    let pad = pads.get(slide);
    if (pad) return pad;
    const canvas = document.createElement('canvas');
    canvas.className = 'ax-ink';
    canvas.setAttribute('aria-hidden', 'true');
    slide.append(canvas);
    pad = { slide, canvas, ctx: canvas.getContext('2d'), k: 0, look: null, strokes: [], fading: [], lift: 0,
      active: null, pointer: null, cache: null, cacheOk: false, grain: null };
    pads.set(slide, pad);
    listen(pad);
    return pad;
  }
  const empty = pad => !pad.strokes.length && !pad.fading.length && !pad.active;
  // An empty pad that is not on the current slide goes, with its canvases.
  function drop(pad) {
    if (!empty(pad) || pad.slide === slides[current]) return;
    pad.canvas.remove();
    pads.delete(pad.slide);
  }
  function size(pad) {
    if (pad.k === k) return;
    pad.k = k;
    pad.canvas.width = Math.round(SLIDE_W * k);
    pad.canvas.height = Math.round(SLIDE_H * k);
    pad.cache = null;
    pad.cacheOk = false;
    pad.grain = null;
  }
  function look(pad) {
    if (!pad.look) {
      pad.look = lookOf(pad.slide);
      pad.grain = null;
      // A marker overprints: darker on a light skin, lighter on a dark one.
      pad.canvas.style.mixBlendMode = pad.look.style === 'marker' ? (pad.look.light ? 'multiply' : 'screen') : '';
    }
    return pad.look;
  }

  // --- Drawing ------------------------------------------------------------------
  // The grain of chalk and pencil: the ink colour with a noisy opacity, as a
  // pattern in slide pixels (the same on every load).
  function grainOf(pad, ctx) {
    const L = look(pad);
    pad.grain ??= new Map();
    if (pad.grain.has(ctx)) return pad.grain.get(ctx);
    const n = 96, c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d'), img = g.createImageData(n, n), rand = rng(7);
    const chalk = L.style === 'chalk';
    for (let i = 0; i < n * n; i++) {
      const r = rand(), s = rand();
      img.data[i * 4] = L.rgb[0]; img.data[i * 4 + 1] = L.rgb[1]; img.data[i * 4 + 2] = L.rgb[2];
      img.data[i * 4 + 3] = Math.round(255 * (chalk ? (r < 0.2 ? 0 : 0.5 + 0.5 * s) : (r < 0.25 ? 0.35 : 0.65 + 0.35 * s)));
    }
    g.putImageData(img, 0, 0);
    const p = ctx.createPattern(c, 'repeat');
    pad.grain.set(ctx, p);
    return p;
  }
  function trace(ctx, pieces) {
    ctx.beginPath();
    ctx.moveTo(pieces[0].x0, pieces[0].y0);
    for (const p of pieces) ctx.quadraticCurveTo(p.cx, p.cy, p.x1, p.y1);
  }
  // One stroke into ctx (transform: slide px), at opacity alpha.
  function drawStroke(ctx, pad, stroke, alpha) {
    const L = look(pad), w = L.width;
    const pieces = inkPieces(stroke.pts);
    if (!pieces.length) return;
    const rgb = `rgb(${L.rgb[0]}, ${L.rgb[1]}, ${L.rgb[2]})`;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // A tap is a dot (a path of length 0 is not stroked).
    if (stroke.pts.length === 1) {
      const p = stroke.pts[0];
      ctx.fillStyle = L.style === 'chalk' || L.style === 'pencil' ? grainOf(pad, ctx) : rgb;
      if (L.style === 'marker') ctx.globalAlpha = alpha * 0.6;
      if (L.style === 'glow') { ctx.shadowColor = rgb; ctx.shadowBlur = w * 2.5 * pad.k; }
      ctx.beginPath();
      ctx.arc(p.x, p.y, (w * (stroke.pen ? p.w : 1)) / 2, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();
      return;
    }
    switch (L.style) {
      case 'marker':
        ctx.globalAlpha = alpha * 0.6;
        ctx.strokeStyle = rgb;
        ctx.lineWidth = w;
        trace(ctx, pieces);
        ctx.stroke();
        break;
      case 'glow': {
        // A halo in the ink colour (shadowBlur counts in canvas px), a light core.
        ctx.strokeStyle = rgb;
        ctx.lineWidth = w;
        ctx.shadowColor = rgb;
        ctx.shadowBlur = w * 2.5 * pad.k;
        trace(ctx, pieces);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = `rgb(${towardWhite(L.rgb, 0.7).join(', ')})`;
        ctx.lineWidth = Math.max(1, w * 0.4);
        ctx.stroke();
        break;
      }
      case 'chalk':
        // Grainy, with a second thinner pass a little off: a broken edge.
        ctx.strokeStyle = grainOf(pad, ctx);
        ctx.lineWidth = w;
        trace(ctx, pieces);
        ctx.stroke();
        ctx.translate(0.9, -0.7);   // moves the path traced from now on
        ctx.lineWidth = w * 0.55;
        trace(ctx, pieces);
        ctx.stroke();
        break;
      case 'pencil':
        ctx.strokeStyle = grainOf(pad, ctx);
        ctx.lineWidth = w;
        trace(ctx, pieces);
        ctx.stroke();
        break;
      default:
        ctx.strokeStyle = rgb;
        if (!stroke.pen) {
          ctx.lineWidth = w;
          trace(ctx, pieces);
          ctx.stroke();
          break;
        }
        // A pen with pressure: piece by piece, each as wide as it was pressed.
        for (const p of pieces) {
          ctx.lineWidth = w * p.w;
          ctx.beginPath();
          ctx.moveTo(p.x0, p.y0);
          ctx.quadraticCurveTo(p.cx, p.cy, p.x1, p.y1);
          ctx.stroke();
        }
    }
    ctx.restore();
  }
  // The finished strokes of D into the cache (all anew, or one more).
  function bake(pad, stroke = null) {
    const { canvas } = pad;
    if (!pad.cache) { pad.cache = document.createElement('canvas'); pad.cacheOk = false; }
    const c = pad.cache, ctx = c.getContext('2d');
    if (!pad.cacheOk || !stroke) {
      c.width = canvas.width;
      c.height = canvas.height;
      ctx.setTransform(pad.k, 0, 0, pad.k, 0, 0);
      for (const s of pad.strokes) drawStroke(ctx, pad, s, 1);
      pad.cacheOk = true;
      return;
    }
    ctx.setTransform(pad.k, 0, 0, pad.k, 0, 0);
    drawStroke(ctx, pad, stroke, 1);
  }
  // The pad's picture now; true while ink of S is still fading.
  function render(pad, now) {
    size(pad);
    const { ctx, canvas } = pad;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (pad.strokes.length) {
      if (!pad.cacheOk) bake(pad);
      ctx.drawImage(pad.cache, 0, 0);
    } else pad.cache = null;
    ctx.setTransform(pad.k, 0, 0, pad.k, 0, 0);
    // The ink of S fades as one: from the last lift on this slide, so the
    // strokes of one gesture (an arrow, a circle and a line) go together.
    if (pad.fading.length) {
      const a = pad.active ? 1 : fadeAlpha(now - pad.lift);
      if (a === null) pad.fading = [];
      else for (const s of pad.fading) drawStroke(ctx, pad, s, a);
    }
    if (pad.active) drawStroke(ctx, pad, pad.active, 1);
    if (empty(pad)) { drop(pad); return false; }
    return pad.fading.length > 0 && !pad.active;
  }
  const dirty = new Set();
  let raf = 0;
  function schedule(pad) {
    dirty.add(pad);
    raf ||= requestAnimationFrame(frame);
  }
  function frame() {
    raf = 0;
    const now = performance.now(), again = [];
    for (const pad of dirty) if (pads.get(pad.slide) === pad && render(pad, now)) again.push(pad);
    dirty.clear();
    again.forEach(schedule);
  }

  // --- Pointer --------------------------------------------------------------------
  function listen(pad) {
    const { canvas } = pad;
    const at = (e, pen) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * SLIDE_W, y: (e.clientY - r.top) / r.height * SLIDE_H, w: pressureWidth(pen, e.pressure) };
    };
    canvas.addEventListener('pointerdown', e => {
      if (!mode || pad.active || (e.pointerType === 'mouse' && e.button !== 0) || e.button === 5) return;
      e.preventDefault();
      e.stopPropagation();
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      const pen = e.pointerType === 'pen';
      pad.active = { pts: [at(e, pen)], pen, fade: mode === 'show' };
      pad.pointer = e.pointerId;
      schedule(pad);
    });
    canvas.addEventListener('pointermove', e => {
      if (!pad.active || e.pointerId !== pad.pointer) return;
      let moved = false;
      for (const c of e.getCoalescedEvents?.() ?? [e]) moved = addPoint(pad.active.pts, at(c, pad.active.pen)) || moved;
      if (moved) schedule(pad);
    });
    const up = e => { if (pad.active && e.pointerId === pad.pointer) finish(pad); };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('lostpointercapture', up);
  }
  function finish(pad) {
    const s = pad.active;
    if (!s) return;
    pad.active = null;
    pad.pointer = null;
    if (s.fade) { pad.fading.push(s); pad.lift = performance.now(); } else {
      pad.strokes.push(s);
      if (pad.cache && pad.cacheOk) { size(pad); if (pad.cacheOk) bake(pad, s); }
    }
    schedule(pad);
  }

  // --- Mode and cursor ---------------------------------------------------------
  // The cursor while drawing: a dot of the ink's size and colour (D), a ring
  // around a small dot (S); outlined in the background colour.
  function cursorOf(pad) {
    const L = look(pad);
    const d = Math.max(4, Math.min(48, L.width * scale)), s = Math.ceil(d + 6), c = s / 2;
    const rgb = `rgb(${L.rgb.slice(0, 3).join(',')})`, bg = `rgb(${L.bg.slice(0, 3).join(',')})`;
    const shape = mode === 'show'
      ? `<circle cx='${c}' cy='${c}' r='${d / 2 + 1}' fill='none' stroke='${bg}' stroke-width='3.5'/><circle cx='${c}' cy='${c}' r='${d / 2 + 1}' fill='none' stroke='${rgb}' stroke-width='1.5'/><circle cx='${c}' cy='${c}' r='1.5' fill='${rgb}'/>`
      : `<circle cx='${c}' cy='${c}' r='${d / 2}' fill='${rgb}' stroke='${bg}' stroke-width='1.5'/>`;
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${s}' height='${s}'>${shape}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(c)} ${Math.round(c)}, crosshair`;
  }
  const drawable = slide => !!slide && !slide.querySelector('demo');
  // Only the current slide's canvas takes the pointer, and only while drawing.
  function arm() {
    const slide = slides[current];
    for (const pad of pads.values()) if (pad.slide !== slide) { pad.canvas.classList.remove('ax-ink-on'); pad.canvas.style.cursor = ''; }
    if (!mode || !drawable(slide)) {
      const pad = pads.get(slide);
      if (pad) { pad.canvas.classList.remove('ax-ink-on'); pad.canvas.style.cursor = ''; }
      return;
    }
    const pad = padOf(slide);
    size(pad);
    pad.canvas.classList.add('ax-ink-on');
    pad.canvas.style.cursor = cursorOf(pad);
  }
  function endStrokes() { for (const pad of pads.values()) finish(pad); }

  // --- Kept across a page load ---------------------------------------------------
  function save() {
    endStrokes();
    const byKey = {};
    slides.forEach((s, i) => { const pad = pads.get(s); if (pad?.strokes.length) byKey[keys[i]] = pad.strokes; });
    try {
      if (Object.keys(byKey).length) sessionStorage.setItem(storeKey, packInk(byKey));
      else sessionStorage.removeItem(storeKey);
    } catch {}
  }
  let kept = {};
  try { kept = unpackInk(sessionStorage.getItem(storeKey) ?? ''); } catch {}
  slides.forEach((s, i) => {
    if (!kept[keys[i]] || !drawable(s)) return;
    const pad = padOf(s);
    pad.strokes = kept[keys[i]];
    schedule(pad);
  });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });

  return {
    get mode() { return mode; },
    // D or S: on, off again, or over to the other kind.
    press(kind) {
      endStrokes();
      mode = nextMode(mode, kind);
      document.documentElement.dataset.axInk = mode ?? '';
      if (!mode) delete document.documentElement.dataset.axInk;
      arm();
    },
    off() { if (mode) this.press(mode); },
    // C: the ink of this slide goes, both kinds.
    clear() {
      const pad = pads.get(slides[current]);
      if (!pad) return;
      pad.active = null;
      pad.strokes = [];
      pad.fading = [];
      pad.cacheOk = false;
      schedule(pad);
    },
    // Z: the last stroke of D on this slide goes.
    undo() {
      const pad = pads.get(slides[current]);
      if (!pad?.strokes.length) return;
      pad.strokes.pop();
      pad.cacheOk = false;
      schedule(pad);
    },
    // The talk is on slide i now.
    show(i) {
      endStrokes();
      current = i;
      for (const pad of [...pads.values()]) drop(pad);
      arm();
    },
    // The stage's scale changed: canvases follow the screen's resolution.
    fit(s) {
      scale = s;
      const want = Math.max(0.5, Math.min(2, Math.round(s * (window.devicePixelRatio || 1) * 4) / 4));
      if (want !== k) { k = want; for (const pad of pads.values()) schedule(pad); }
      arm();
    },
    // A skin switch: every look and picture anew.
    relook() {
      for (const pad of pads.values()) { pad.look = null; pad.grain = null; pad.cacheOk = false; schedule(pad); }
      arm();
    },
    // Printing: drawing ends (the canvases are hidden on paper).
    stop() { endStrokes(); this.off(); },
    // For tests: the strokes per slide index, [kept, fading].
    state() { return slides.map(s => { const p = pads.get(s); return p ? [p.strokes.length, p.fading.length] : [0, 0]; }); },
  };
}
