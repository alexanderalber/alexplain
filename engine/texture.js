// Textured slides: <slide type="chapter"> (and title or quote, if the skin
// gives them one), or <slide texture="assets/x.jpg">. The texture is for a
// title or a break between sections, not a background for pictures or charts.
//   - accent, neutral: a relief drawn by WebGL (pleats unless the skin or
//     the deck picks another pattern, see below).
//     <deck texture-params="..."> sets the scene per deck (PARAMS below).
//     The relief is one piece for the whole deck; a textured slide is a
//     window onto it.
//     Neighbouring slides of the same colour form one window, so a run of
//     textured slides reads as one surface. The relief shifts with the
//     camera, slower than the slides (parallax). By default it is still and
//     not drawn again while the camera stands; with motion in the scene it
//     moves slowly (see "Motion" below).
//   - The skin picks the colour per slide type: --ax-texture-chapter,
//     --ax-texture-title, --ax-texture-quote, each accent, neutral or none.
//   - A picture sits edge to edge behind the slide, still, without parallax.
// Colours: the scene gives a brightness per pixel, which runs through a ramp
// of four colours (--ax-texture-accent, --ax-texture-neutral, set by the
// skin). The same scene in both colours.
// Transition: while the camera travels between a textured and a plain slide,
// the edge of the window bows out into a large arc with a soft shadow on the
// plain side, like a sheet of paper sliding over. When the camera stands the
// arc is flat and the edge lies exactly at the screen edge.
// In a column (the skin's --ax-flow, deck.js) the windows are runs along y,
// the relief sticks to the slides (no parallax) and the edge stays straight.
// Without WebGL2 a textured slide gets the second colour of its ramp, flat.
// Patterns: kind in the scene (engine/core/scene.js) picks what the relief
// shows: pleats (the default), rings, rays, dots or contours, or a kind of
// the extras (engine/extras/textures/, loaded when named; see fragment()),
// all lit the same way and coloured through the same ramp. kind css draws no
// relief: the skin paints .ax-texture-css elements itself, one per window on
// screen (in the world, moved with the camera; a run of slides, or one slide
// with window slide) and one per slide on paper, with the ramp as
// --ax-ramp-0..3, the parallax as --ax-texture-x/-y, the slide spacing as
// --ax-texture-period and the left edge of its first slide as
// --ax-texture-slide-x. Textured slides carry their ramp as well.
// Motion: motion > 0 in the scene lets the relief move slowly (each kind in
// its own way, see the shader; sway swings the light). Time runs, and the
// relief is drawn at most 30 times a second, only while a textured window is
// on screen, the tab is visible and nothing asks for stillness: print and
// export (paused), prefers-reduced-motion, ?still. The time is
// performance.now(), so a test that holds the clock holds the motion. At
// time 0 the picture is exactly the still one; paper always gets that.
// kind css: the skin animates its windows itself, with CSS animations under
// html[data-ax-texture-motion] (absent: still, the picture at time 0; "pause":
// held where it is, off screen or in a hidden tab; "run"), scaled by
// --ax-texture-motion (the pace, a number) on the root.
// The scene in force: the engine defaults, the skin's --ax-texture-params,
// <deck texture-params>, tuning (resolveScene in core/scene.js).
import { parseColor } from './core/morph.js';
import { colormapFromHex } from './core/colormaps.js';
import { SCENE, KINDS, BUILTIN_KINDS, SHIPPED_KINDS, parseSceneParams, resolveScene, textureWindows, sceneKinds, registerKind } from './core/scene.js';
import { warn } from './warn.js';
import { SLIDE_TYPES, slideType } from './core/slidetype.js';

const RES = 0.75;               // canvas pixels per screen pixel

// The parameters of the scene in force (core/scene.js has the defaults and
// their meaning). One object that update() and tune() change in place, so
// the tuning deck may hold on to it.
export const PARAMS = { ...SCENE };
// The numbers among them, each a uniform P_<name> of the shader (an extra
// kind may add some, so this is asked anew for each shader).
const numbers = () => Object.keys(SCENE).filter(k => typeof SCENE[k] === 'number');
// The kinds of the extras registered so far: { name, glsl }, in KINDS order.
const EXTRA = [];

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

// The scene: a relief lit from one side, run through the ramp. The relief
// comes from hashes of a grid, so it goes on for any number of slides.
// A kind of the extras brings its GLSL as text (engine/extras/textures/
// <name>.js, default export { params, defaults, uses, glsl }): glsl defines
// float relief_<name>(vec2 p, vec3 L, vec2 toL, float aa, float cot), the
// brightness 0 to 1 at p (grid px, turned by angle), L the light turned with
// the grid, toL its direction in the plane, aa one canvas pixel in grid px,
// cot the cotangent of the light's height; and may use h(), tilt(), lit(),
// soft(), noise(), hills(), pleat(), the uniforms P_<parameter> and T(), the
// time of the motion in seconds (0 when still; it must look as before at 0). Names of
// its own helpers are best prefixed with the kind's name.
const ident = name => name.replace(/-/g, '_');
const fragment = () => `#version 300 es
precision highp float;
uniform vec2 uRes;      // canvas size in px
uniform float uUnit;    // world px per canvas px
uniform vec2 uOrigin;   // world position of the top left canvas corner
uniform float uShift;   // relief x = world x + uShift (parallax)
uniform vec4 uSpan[4];  // windows: x0, x1 (world px), ramp (0, 1)
uniform int uSpans;
uniform float uBulge;   // 0 to 1: how far the window edges bow out
uniform int uFlow;      // 0 row: the windows span x; 1 column: they span y
uniform float uCamY;    // world y of the top of the slide frame on screen (0 in a row)
uniform vec3 uRamp[8];  // two ramps of four colours
uniform float uTime;    // seconds the relief has been moving (0: the still picture)
// PARAMS as uniforms: tuning changes them without compiling the shader again.
uniform float ${numbers().map(k => 'P_' + k).join(', ')};
uniform int uKind;      // the pattern: 0 pleats, 1 rings, 2 rays, 3 dots, 4 contours, 5 css; the extras from 6 on (KINDS)
out vec4 o;
float h(vec2 c, float k) { return fract(sin(dot(vec3(c, k), vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// Normal of a surface tilted by t (rad) toward dir.
vec3 tilt(vec2 dir, float t) { return vec3(dir * sin(t), cos(t)); }
float lit(vec3 n, vec3 L, float albedo) { return albedo * (P_amb + (1.0 - P_amb) * pow(max(dot(n, L), 0.0), P_sharp)); }
// Soft shadow of a shape whose signed distance, seen from p along the
// light, is d: full inside, fading over the shadow width outside.
float soft(float d) { return exp(-max(d, 0.0) / P_shadowW); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Time of the motion, in seconds at the pace of motion 1; 0 is the still
// picture, so every term below that adds it changes nothing at 0.
float T() { return uTime * P_motion; }
// The light's direction, swung by sway once in 40 s.
float swayAz() { return P_az + P_sway * sin(6.2831853 * T() / 40.0); }

// --- The patterns ---------------------------------------------------------
// Slope (rad) across a pleat: u counts pleats, the crests and creases lie at
// the quarters; du is one canvas pixel in u, so a crisp crease has no stairs;
// t is the largest slope. fold 0 is a round wave, 1 two flat faces.
float pleat(float u, float du, float t) {
  float c = cos(6.2831853 * u);
  return t * mix(c, clamp(c / max(6.2831853 * du, 1e-4), -1.0, 1.0), P_fold);
}
// Smooth value noise, 0 to 1, and two octaves of it.
float noise(vec2 x) {
  vec2 i = floor(x), f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i, 60.0), h(i + vec2(1.0, 0.0), 60.0), f.x), mix(h(i + vec2(0.0, 1.0), 60.0), h(i + 1.0, 60.0), f.x), f.y);
}
float hills(vec2 x) { return 0.65 * noise(x) + 0.35 * noise(2.03 * x + 17.0); }
// Centre of rings and rays in block k (spread px), somewhere in its middle.
vec2 centre(vec2 k) { return (k + 0.2 + 0.6 * vec2(h(k, 70.0), h(k, 71.0))) * P_spread; }
// Brightness of the rays around a centre, d = p - centre, id its block.
float rays(vec2 d, vec2 id, vec3 L, float aa) {
  float r = max(length(d), 1e-3), sid = id.x + 7.0 * id.y, N = max(floor(P_count + 0.5), 2.0);
  float u = atan(d.y, d.x) * N / 6.2831853 + T() / 10.0, du = aa * N / (6.2831853 * r), k = mod(floor(u + 0.25), N);
  // Flat in the middle, where the rays get thinner than a few pixels.
  float s = pleat(u, du, P_tilt * (1.0 - P_vary * h(vec2(k, sid), 84.0))) * (1.0 - smoothstep(0.12, 0.45, du));
  return lit(tilt(vec2(-d.y, d.x) / r, s), L, 1.0 - 0.3 * P_vary * h(vec2(k, sid), 85.0));
}
// Brightness of the built-in patterns at p (grid coordinates, the light L
// turned with them).
float relief(vec2 p, vec3 L, vec2 toL, float aa, float cot) {
  if (uKind == 0) {
    // Pleats: parallel folds across x, bent along y by warp.
    float A = P_warp * P_cell, a = 3.0 * P_cell, b = 7.3 * P_cell;
    float x = p.x + A * (sin(p.y / a) + 0.5 * sin(p.y / b + 1.7)) - T() * P_cell / 10.0;   // drift: a pleat in 10 s
    vec2 dir = normalize(vec2(1.0, A * (cos(p.y / a) / a + 0.5 * cos(p.y / b + 1.7) / b)));
    float u = x / P_cell, k = floor(u + 0.25);
    float s = pleat(u, aa / P_cell, P_tilt * (1.0 - P_vary * h(vec2(k, 0.5), 80.0)));
    return lit(tilt(dir, s), L, 1.0 - 0.3 * P_vary * h(vec2(k, 0.5), 81.0));
  }
  if (uKind == 1) {
    // Rings: pleats along the distance to the centres nearby, joined by a
    // smooth minimum, so the rings of two centres flow into each other.
    vec2 b = floor(p / P_spread), g = vec2(0.0);
    float D = 4.0 * P_spread, sk = 0.4 * P_spread;   // D: farther than any centre here (1e20 breaks mix)
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 d = p - centre(b + vec2(float(i), float(j)));
      float r = max(length(d), 1e-3), m = clamp(0.5 + 0.5 * (D - r) / sk, 0.0, 1.0);
      g = mix(g, d / r, m);
      D = mix(D, r, m) - sk * m * (1.0 - m);
    }
    // Where the slopes of two centres cancel (a saddle), the relief goes flat.
    float u = (D - T() * P_cell / 8.0) / P_cell, k = floor(u + 0.25), gn = length(g);   // outward: a ring in 8 s
    float s = pleat(u, aa / P_cell, P_tilt * (1.0 - P_vary * h(vec2(k, 0.5), 82.0))) * smoothstep(0.0, 0.35, gn);
    return lit(tilt(g / max(gn, 1e-3), s), L, 1.0 - 0.3 * P_vary * h(vec2(k, 0.5), 83.0));
  }
  if (uKind == 2) {
    // Rays: pleats around the nearest centre; toward the next one its rays
    // fade into the neighbour's over a quarter of spread.
    vec2 b = floor(p / P_spread), k1 = b, k2 = b;
    float d1 = 1e20, d2 = 1e20;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 k = b + vec2(float(i), float(j));
      float d = length(p - centre(k));
      if (d < d1) { d2 = d1; k2 = k1; d1 = d; k1 = k; }
      else if (d < d2) { d2 = d; k2 = k; }
    }
    float w = smoothstep(0.0, 0.25 * P_spread, d2 - d1);
    float v1 = rays(p - centre(k1), k1, L, aa);
    return w > 0.999 ? v1 : mix(0.5 * (v1 + rays(p - centre(k2), k2, L, aa)), v1, w);
  }
  if (uKind == 3) {
    // Dots: domes on a square grid, their size swelling and shrinking over
    // spread px, each throwing a soft shadow away from the light.
    vec2 c = floor(p / P_cell), off = -toL * P_height * cot;
    float sh = 0.0, inside = 0.0;
    vec3 n = vec3(0.0, 0.0, 1.0);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 C = (c + vec2(float(i), float(j)) + 0.5) * P_cell;
      float R = P_size * P_cell * (1.0 - P_vary * hills(C / P_spread + T() * vec2(0.03, 0.01)));   // the swell drifts
      vec2 d = p - C;
      float r = length(d);
      // The shadow: the disc swept from the dot away from the light.
      float t = clamp(dot(d, off) / max(dot(off, off), 1e-3), 0.0, 1.0);
      sh = max(sh, soft(length(d - off * t) - R));
      float m = 1.0 - smoothstep(-aa, aa, r - R);
      if (m > inside) { inside = m; n = tilt(d / max(r, 1e-3), P_tilt * min(r / max(R, 1e-3), 1.0)); }
    }
    return mix(lit(vec3(0.0, 0.0, 1.0), L, 0.85) * (1.0 - P_shadow * sh), lit(n, L, 1.0), inside);
  }
  // Contours: hills cut into steps terraces, the steps lit like small cliffs,
  // higher terraces lighter (vary mixes in a random brightness per level).
  vec2 x = p / P_cell + T() * vec2(0.012, 0.005);   // the hills flow
  float e1 = 1.5 / P_cell, H = hills(x);
  vec2 g = vec2(hills(x + vec2(e1, 0.0)) - H, hills(x + vec2(0.0, e1)) - H) / (e1 * P_cell);   // per slide px
  float N = max(P_steps, 1.0), lv = (H - 0.15) / 0.7 * N, k = floor(lv), f = lv - k;
  float gl = length(g) / 0.7 * N;   // levels per slide px
  // The width of a step: fold 0 the whole terrace (soft waves), 1 a few px.
  float e = clamp(mix(1.0, 6.0 * gl, P_fold), 2.0 * gl * aa, 1.0);
  float t = clamp((f - 1.0 + e) / e, 0.0, 1.0), ds = 6.0 * t * (1.0 - t);   // the step's slope, 0 to 1.5
  vec3 n = tilt(-g / max(length(g), 1e-9), P_tilt * ds / 1.5);
  return lit(n, L, 0.62 + 0.38 * mix(clamp((k + 0.5) / N, 0.0, 1.0), h(vec2(k, 3.0), 90.0), P_vary));
}

// The kinds loaded by name (engine/textures/, engine/extras/textures/).
${EXTRA.map(k => k.glsl).join('\n')}
float extra(vec2 p, vec3 L, vec2 toL, float aa, float cot) {
${EXTRA.map((k, i) => (k.paint ? '' : `  if (uKind == ${BUILTIN_KINDS + i}) return relief_${ident(k.name)}(p, L, toL, aa, cot);`)).join('\n')}
  return 0.5;
}

float scene(vec2 w) {
  vec2 p = vec2(w.x + uShift, w.y - P_gridY);
  // The grid turned by angle: p in grid coordinates, the light turned with it.
  float ca = cos(P_angle), sa = sin(P_angle);
  p = vec2(ca * p.x + sa * p.y, -sa * p.x + ca * p.y);
  vec2 q = vec2(w.x - uOrigin.x, w.y - uCamY);   // slide px from the screen's left edge and the slide frame's top
  float el = P_el, az = swayAz() - P_angle;
  vec3 L = vec3(vec2(cos(az), sin(az)) * cos(el), sin(el));
  vec2 toL = normalize(L.xy);
  float aa = uUnit, cot = cos(el) / sin(el);
  float v = uKind >= ${BUILTIN_KINDS} ? extra(p, L, toL, aa, cot) : relief(p, L, toL, aa, cot);

  // Soft spots of light, part of the relief.
  vec2 bc = floor(p / 420.0);
  if (h(bc, 50.0) < P_bokehP) {
    float br = 60.0 + 140.0 * h(bc, 51.0);
    vec2 bp = bc * 420.0 + br + (420.0 - 2.0 * br) * vec2(h(bc, 52.0), h(bc, 53.0));
    v += P_bokeh * (1.0 - smoothstep(0.2 * br, br, length(p - bp)));
  }

  // A soft pool of light on the side the light comes from.
  if (P_pool > 0.0) {
    vec2 lc = vec2(960.0, 540.0) + vec2(cos(swayAz()), sin(swayAz())) * 600.0 * cos(el);
    v *= 0.45 + 0.55 * exp(-dot(q - lc, q - lc) / (P_pool * P_pool));
  }
  return pow(clamp(v * P_exposure, 0.0, 1.0), P_gamma);
}

vec3 ramp(int k, float v) {
  float x = v * 3.0;
  int i = int(min(x, 2.999));
  return mix(uRamp[k * 4 + i], uRamp[k * 4 + i + 1], x - float(i));
}

// How far the window edge bows out at height y: an arc of a large circle
// over the chord from y = -360 to 1240, sagitta b.
float bow(float y) {
  float b = uBulge * P_bulge;
  if (b < 0.5) return 0.0;
  const float c = 800.0, cy = 440.0;
  float R = (b * b + c * c) / (2.0 * b);
  return max(sqrt(max(R * R - (y - cy) * (y - cy), 0.0)) - (R - b), 0.0);
}

// The colour at world px w on a window of ramp k: the relief through the
// ramp, or a kind that paints its colour itself (paint in its module).
vec3 paint(vec2 w, int k) {
${EXTRA.map((k, i) => (k.paint ? `  if (uKind == ${BUILTIN_KINDS + i}) return paint_${ident(k.name)}(w, k);` : '')).join('\n')}
  return ramp(k, scene(w));
}

void main() {
  vec2 w = uOrigin + vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uUnit;
  float e = bow(w.y), sd = 1e9;
  int k = 0;
  for (int i = 0; i < 4; i++) {
    if (i >= uSpans) break;
    float a = uFlow == 1 ? w.y : w.x;
    float d = max(uSpan[i].x - e - a, a - uSpan[i].y - e);
    if (d < sd) { sd = d; k = int(uSpan[i].z); }
  }
  float cover = clamp(0.5 - sd / uUnit, 0.0, 1.0);
  // Shadow beside the edge: rises smoothly from the edge to its darkest at
  // one width, then fades out over three more, smooth on both sides.
  float shade = P_edgeShadow * uBulge * smoothstep(0.0, P_edgeW, sd) * (1.0 - smoothstep(P_edgeW, 4.0 * P_edgeW, sd));
  vec3 col = vec3(0.0);
  if (cover > 0.0) {
    // Dither by about one step of 8 bit, dark gradients band otherwise.
    col = paint(w, k) + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 7.1) - 1.0) / 255.0;
  }
  o = vec4(col * cover, cover + (1.0 - cover) * shade);
}`;

// A full-screen triangle with the scene shader; null without WebGL2.
function program(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fragment()));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['uTime', 'uRes', 'uUnit', 'uOrigin', 'uShift', 'uSpan', 'uSpans', 'uBulge', 'uRamp', 'uKind', 'uFlow', 'uCamY']
    .map(n => [n, gl.getUniformLocation(prog, n)]));
  const P = numbers().map(k => [k, gl.getUniformLocation(prog, 'P_' + k)]);
  // spans: [[x0, x1, ramp], ...] at most 4 (y0, y1 in a column); ramps: 8
  // colours [r, g, b] 0..255; column: the windows span y; camY: see uCamY;
  // time: seconds of motion (uTime), 0 for the still picture.
  function draw({ unit, origin, shift, spans, bulge, ramps, column = false, camY = 0, time = 0 }) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!spans.length) return;
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uUnit, unit);
    gl.uniform2f(U.uOrigin, ...origin);
    gl.uniform1f(U.uShift, shift);
    const s = new Float32Array(16);
    spans.forEach((sp, i) => s.set([sp[0], sp[1], sp[2], 0], i * 4));
    gl.uniform4fv(U.uSpan, s);
    gl.uniform1i(U.uSpans, spans.length);
    gl.uniform1f(U.uBulge, bulge);
    gl.uniform1i(U.uFlow, column ? 1 : 0);
    gl.uniform1f(U.uCamY, camY);
    gl.uniform3fv(U.uRamp, new Float32Array(ramps.flat().map(x => x / 255)));
    for (const [k, u] of P) gl.uniform1f(u, PARAMS[k]);
    gl.uniform1i(U.uKind, Math.max(0, KINDS.indexOf(PARAMS.kind)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { draw };
}

const COLOURS = ['accent', 'neutral'];

// world: the element the camera moves (.ax-world); the CSS windows go first
// into it, behind every layer.
export function setupTexture(deck, slides, { world = null } = {}) {
  // <deck texture-params="...">: this deck's own scene; the skin's
  // (--ax-texture-params). Both are read in update(), after the kinds of
  // the extras they name are in (SCENE then knows their parameters).
  const ownText = deck.getAttribute('texture-params');
  let own = null, skinText = null, skinParams = {}, tuned = {};
  // Per slide (by data-ax-index): its picture (<slide texture>) and its type.
  const attrs = slides.map(s => s.getAttribute('texture'));
  const types = slides.map(slideType);
  const box = document.createElement('div');
  box.className = 'ax-texture';
  deck.prepend(box);
  // kind css: one .ax-texture-css per window, in world px, moved with the camera.
  const cssBox = document.createElement('div');
  cssBox.className = 'ax-texture-windows';
  (world || deck).prepend(cssBox);
  // Pictures: an <img> behind the slide content, edge to edge.
  const isPicture = a => !(a === null || a === undefined || a.trim() === '' || a === 'none' || COLOURS.includes(a));
  function picture(slide, a) {
    const img = document.createElement('img');
    img.className = 'ax-texture-picture';
    img.src = a;
    img.alt = '';
    slide.prepend(img);
  }
  attrs.forEach((a, i) => { if (isPicture(a)) picture(slides[i], a); });
  // attrs, looks and poses count by the index a slide had at the start
  // (data-ax-index); ?edit reorders slides in place and adds new ones.
  const indexOf = (s, i) => (s.dataset.axIndex !== undefined ? Number(s.dataset.axIndex) : i);

  let looks = attrs.map(() => null);   // per slide: 'accent', 'neutral', 'picture' or null
  let ramps = null;                     // 8 colours: accent ramp, neutral ramp
  let poses = [], bleed = 0, period = 1920;   // period: slide spacing in world px
  let column = false;                   // the slides in a column (--ax-flow), see layout()
  // A slide's place along the flow; the slide's length on it.
  const along = p => (column ? p.y : p.x);
  const LENGTH = () => (column ? 1080 : 1920);
  let cam = { x: 0, y: 0, s: 1 }, par = cam;
  let canvas = null, gl = null, paused = false, queued = false;
  let css = false;                      // kind css: the skin draws, no relief
  let overlay = false;                  // overlay: a relief and the skin's CSS windows over it
  let followX = true;                   // a stylesheet reads --ax-texture-x (usesVar)
  let windows = [];                     // kind css: [element, x0, x1, last --ax-texture-x written] per window
  const kindLoads = new Map();          // kinds of the extras: name -> the promise of their module
  const failedKinds = new Set();        // kinds named but not installed (warned once)
  // Motion: seconds the relief has moved, the performance.now() of the last
  // step (null while it stands), a frame asked for, the relief on screen.
  let clock = 0, lastTick = null, ticking = false, inView = false;
  const stillParam = new URLSearchParams(location.search).has('still');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => stillParam || reduced.matches;
  const moves = () => PARAMS.motion > 0 && !!gl && !css && !paused && inView && !still() && !document.hidden;
  // kind css: the state of the skin's animations on the root (see "Motion").
  function markMotion() {
    const root = document.documentElement;
    const state = !css || !(PARAMS.motion > 0) || paused || still() ? null : inView && !document.hidden ? 'run' : 'pause';
    if (state === null) { delete root.dataset.axTextureMotion; root.style.removeProperty('--ax-texture-motion'); return; }
    if (root.dataset.axTextureMotion !== state) root.dataset.axTextureMotion = state;
    root.style.setProperty('--ax-texture-motion', String(PARAMS.motion));
  }
  const FRAME = 1000 / 30;

  function rgb(value) {
    const probe = document.createElement('span');
    probe.style.color = value;
    document.body.append(probe);
    const c = parseColor(getComputedStyle(probe).color);
    probe.remove();
    return c ? c.slice(0, 3) : null;
  }
  function readRamp(name) {
    // Theme extensions can repaint a temporary text probe. Decode literal
    // stops directly so the shader and the fallback use the skin's colours.
    const stops = getComputedStyle(document.documentElement).getPropertyValue(name).split(',').map(s => s.trim());
    const list = colormapFromHex(stops) || stops.map(rgb);
    return list.length === 4 && list.every(Boolean) ? list : null;
  }

  // Windows in world px (core/scene.js): runs of neighbouring slides of the
  // same colour, or one per slide of such a run (perSlide).
  const windowsOf = perSlide => textureWindows(looks.map(k => COLOURS.indexOf(k)),
    looks.map((_, i) => (poses[i] ? along(poses[i]) : null)), { bleed, perSlide, width: LENGTH() });
  // The runs as the shader takes them: [x0, x1, ramp].
  const spans = () => windowsOf(false).map(w => [w.x0, w.x1, w.ramp]);
  let allSpans = [];

  // How far the camera is between two neighbouring slides, as sin(pi f):
  // 0 when it stands on a slide, 1 halfway. Always 0 in a column: the edge
  // does not bow there.
  function travel(x) {
    if (column) return 0;
    for (let i = 0; i + 1 < poses.length; i++) {
      const a = poses[i].x, b = poses[i + 1].x;
      if (x > a && x < b) return Math.sin(Math.PI * (x - a) / (b - a));
    }
    return 0;
  }

  function drawScreen() {
    queued = false;
    if (paused) { markMotion(); return; }
    if (css) { moveWindows(); markMotion(); return; }
    if (overlay) moveWindows();
    if (!gl) return;
    const W = deck.clientWidth || 1920, H = deck.clientHeight || 1080;
    const w = Math.max(1, Math.round(W * RES)), h = Math.max(1, Math.round(H * RES));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const s = Math.min(W / 1920, H / 1080) * cam.s;
    const ox = (W - 1920 * Math.min(W / 1920, H / 1080)) / 2, oy = (H - 1080 * Math.min(W / 1920, H / 1080)) / 2;
    const origin = [cam.x - ox / s, cam.y - oy / s];
    const margin = PARAMS.bulge + PARAMS.edgeW * 4;
    const k = column ? 1 : 0, left = origin[k] - margin, right = origin[k] + (column ? H : W) / s + margin;
    const onScreen = allSpans.filter(sp => sp[1] > left && sp[0] < right).slice(0, 4);
    inView = onScreen.length > 0;
    // No textured slide in reach: no GL call and the layer hidden, else the
    // compositor blends a full-screen clear canvas every frame of a ride
    // (doubles the frame time on weak GPUs). Coming back, it is drawn before
    // it is shown again, in the same task, so no stale picture flashes.
    box.classList.toggle('ax-idle', !inView);
    if (!inView) return;
    gl.draw({
      unit: 1 / (s * RES), origin, shift: column ? 0 : par.x * PARAMS.parallax - cam.x,
      spans: onScreen, bulge: travel(cam.x), ramps, column, camY: column ? cam.y : 0,
      time: still() ? 0 : clock,
    });
    if (moves() && !ticking) { ticking = true; requestAnimationFrame(tick); }
  }
  // One frame of motion: time moves on by the time since the last step (at
  // most 0.1 s, so a hidden tab or a slide away does not jump), then the
  // relief is drawn, which asks for the next frame while it still moves.
  function tick() {
    ticking = false;
    if (!moves()) { lastTick = null; return; }
    const now = performance.now();
    if (lastTick !== null && now - lastTick < FRAME - 2) { ticking = true; requestAnimationFrame(tick); return; }
    if (lastTick !== null) clock += Math.min(now - lastTick, 100) / 1000;
    lastTick = now;
    drawScreen();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) request(); });
  reduced.addEventListener?.('change', request);
  // Camera and parallax both report every frame; draw once, before the paint.
  function request() {
    if (queued) return;
    queued = true;
    queueMicrotask(drawScreen);
  }

  // --- kind css -----------------------------------------------------------
  // Whether a rule of the page's stylesheets names the variable (comments do
  // not count). A sheet that cannot be read (file://) counts as yes, and so
  // does a rule for the windows (its selector names .ax-texture-css or
  // .ax-texture-windows) with a declaration its cssText leaves empty
  // (`mask-image: ;`): Chrome cannot write back the longhands of two
  // shorthands holding var() with different layers (-webkit-mask next to
  // mask), so the name may be in there unseen; left unwritten, such a mask
  // would be invalid (blueprint's hatching was).
  function usesVar(name) {
    const lost = r => r.selectorText && /\.ax-texture-(css|windows)\b/.test(r.selectorText) && /:\s*;/.test(r.cssText);
    const has = rules => {
      for (const r of rules) {
        if (r.styleSheet) { if (sheetHas(r.styleSheet)) return true; continue; }
        if (r.cssText.includes(name) || lost(r) || (r.cssRules && has(r.cssRules))) return true;
      }
      return false;
    };
    const sheetHas = sheet => {
      let rules;
      try { rules = sheet.cssRules; } catch { return true; }
      return has(rules);
    };
    return [...document.styleSheets, ...(document.adoptedStyleSheets || [])].some(sh => !sh.disabled && sheetHas(sh));
  }
  // The ramp of colour r as CSS colours, shadow to highlight (--ax-ramp-0..3).
  const rampOf = r => (ramps ? [0, 1, 2, 3].map(k => `rgb(${ramps[r * 4 + k].join(' ')})`) : null);
  // One .ax-texture-css per window (a run, or a slide with window slide), in
  // world px; rebuilt when the windows or the colours change. Each knows the
  // slide spacing and where its first slide starts in it, so a skin can
  // compose its pattern per slide. In a column a window spans y (top and
  // height inline, left and width from the bleed), and the
  // pattern origin sticks to the slides: world 0, 0, set once here.
  function buildWindows() {
    const want = css || overlay ? windowsOf(PARAMS.window === 'slide') : [];
    windows = want.map(({ x0, x1, ramp: r, first }, k) => {
      const node = windows[k]?.[0] || document.createElement('div');
      node.className = overlay ? 'ax-texture-css ax-overlay' : 'ax-texture-css';
      node.dataset.axTexture = COLOURS[r];
      // Across the flow the window covers the slide and the bleed (in a row
      // alexplain.css does it).
      const [pos, size] = column ? ['top', 'height'] : ['left', 'width'];
      node.style[pos] = x0 + 'px';
      node.style[size] = (x1 - x0) + 'px';
      node.style[column ? 'left' : 'top'] = column ? 'calc(-1 * var(--ax-bleed-x))' : '';
      node.style[column ? 'width' : 'height'] = column ? 'calc(1920px + 2 * var(--ax-bleed-x))' : '';
      node.style.setProperty('--ax-texture-period', period + 'px');
      if (column) {
        node.style.setProperty('--ax-texture-slide-x', 'var(--ax-bleed-x)');
        node.style.setProperty('--ax-texture-slide-y', (poses[first].y - x0) + 'px');
        node.style.setProperty('--ax-texture-x', 'var(--ax-bleed-x)');
        node.style.setProperty('--ax-texture-y', -x0 + 'px');
      } else {
        node.style.setProperty('--ax-texture-slide-x', (poses[first].x - x0) + 'px');
        for (const n of ['--ax-texture-slide-y', '--ax-texture-y']) node.style.removeProperty(n);
      }
      setRamp(node, rampOf(r));
      return [node, x0, x1, null];
    });
    cssBox.replaceChildren(...windows.map(w => w[0]));
    cssBox.classList.toggle('ax-on', windows.length > 0);
    moveWindows();
  }
  // Every frame of a move: the box follows the camera like the slides, the
  // pattern origin follows the parallax. The relief at world x shows its
  // point x + parallax * (pose followed) - camera x, so in a window starting
  // at world x0 the pattern's origin lies at camera x - parallax * pose x - x0.
  // One transform and one variable per window, no layout. In a column the
  // pattern does not move on its window (buildWindows set the origin).
  // The variable is written only on windows that reach into the screen
  // (the slide and the bleed beside it) and only when it changed:
  // each write restyles the window, a millisecond a frame with a few of
  // them. A window off screen keeps a stale origin until it comes in; with
  // no stylesheet that reads the variable (soft) it is not written at all.
  function moveWindows() {
    inView = false;
    if (!windows.length) return;
    cssBox.style.transform = `scale(${cam.s}) translate(${-cam.x}px, ${-cam.y}px)`;
    const k = cam.s || 1, a = column ? cam.y : cam.x, L = column ? 1080 : 1920;
    const left = a - (bleed + 2) / k, right = a + (L + bleed + 2) / k;
    inView = windows.some(w => w[2] >= left && w[1] <= right);
    if (column || !followX) return;
    for (const w of windows) {
      if (w[2] < left || w[1] > right) continue;
      const v = (cam.x - par.x * PARAMS.parallax - w[1]).toFixed(2) + 'px';
      if (v !== w[3]) { w[0].style.setProperty('--ax-texture-x', v); w[3] = v; }
    }
  }

  // Without WebGL (or ramps) a textured slide gets the second colour of its
  // ramp as background; on: false takes that off again.
  function flat(on) {
    slides.forEach((s, i) => {
      const r = COLOURS.indexOf(looks[indexOf(s, i)]);
      s.style.background = !on || r < 0 || !ramps ? '' : `rgb(${ramps[r * 4 + 1].join(' ')})`;
    });
  }

  // The scene in force: the skin's --ax-texture-params (warned about once
  // per text), the deck's, tuning (which counts like the deck, a kind of its own included).
  function rescene(cs) {
    if (!own) {
      own = parseSceneParams(ownText, SCENE);
      for (const msg of own.problems) warn(msg);
    }
    const text = cs.getPropertyValue('--ax-texture-params').trim();
    if (text !== skinText) {
      skinText = text;
      const got = parseSceneParams(text, SCENE, { source: '--ax-texture-params' });
      for (const msg of got.problems) warn(msg);
      skinParams = got.params;
    }
    Object.assign(PARAMS, resolveScene(skinParams, { ...own.params, ...tuned }));
    css = PARAMS.kind === 'css';
    overlay = !css && PARAMS.overlay > 0;
    followX = (css || overlay) && usesVar('--ax-texture-x');
  }

  // Kinds loaded by name that the skin, the deck or tuning name and that are
  // not in yet: true while one is loading. A kind shipped with the engine
  // (engine/textures/<name>.js) goes before one of the extras
  // (engine/extras/textures/<name>.js). When it is in (or failed: a warning), the texts are read again
  // and the shader is built anew.
  function needKinds(cs) {
    const names = [cs.getPropertyValue('--ax-texture-params'), ownText, tuned.kind ? `kind ${tuned.kind}` : '']
      .flatMap(sceneKinds).filter(k => !failedKinds.has(k));
    for (const name of names) {
      if (kindLoads.has(name)) continue;
      kindLoads.set(name, (SHIPPED_KINDS.includes(name) ? import(`./textures/${name}.js`) : import(`./extras/textures/${name}.js`)).then(m => {
        const mod = m.default || {};
        if (typeof mod.glsl !== 'string') throw new Error('no glsl in its default export');
        registerKind(name, mod);
        EXTRA.push({ name, glsl: mod.glsl, paint: !!mod.paint });
      }).catch(e => {
        failedKinds.add(name);
        warn(`texture kind ${name}: not built in (${KINDS.join(', ')}), not in engine/textures/ and not installed as engine/extras/textures/${name}.js (${e.message})`);
      }).then(() => {
        // Read the texts again (their parameters may be known now), build the shader anew.
        own = null; skinText = null;
        if (gl) { canvas.remove(); canvas = null; gl = null; }
        update();
      }));
    }
    return names.length > 0;
  }

  // Call after every theme or skin switch: the default colour, the ramps and
  // the scene may change.
  function update() {
    const cs = getComputedStyle(document.documentElement);
    if (needKinds(cs)) { box.classList.remove('ax-on'); return; }
    rescene(cs);
    const byType = {};
    for (const t of SLIDE_TYPES) { const v = cs.getPropertyValue('--ax-texture-' + t).trim(); byType[t] = COLOURS.includes(v) ? v : null; }
    looks = attrs.map((a, i) => (isPicture(a) ? 'picture' : types[i] ? byType[types[i]] : null));
    slides.forEach((s, i) => { const k = looks[indexOf(s, i)]; if (k) s.dataset.axTexture = k; else delete s.dataset.axTexture; });
    const accent = readRamp('--ax-texture-accent'), neutral = readRamp('--ax-texture-neutral');
    ramps = accent && neutral ? [...accent, ...neutral] : null;
    // The ramp on the textured slides themselves (any kind), for decoration
    // bound to the slide; deck.js copies it to the HUD.
    slides.forEach((s, i) => { const r = COLOURS.indexOf(looks[indexOf(s, i)]); setRamp(s, r < 0 ? null : rampOf(r)); });
    allSpans = spans();
    buildWindows();
    markMotion();
    const any = ramps && !css && looks.some(k => COLOURS.includes(k));
    box.classList.toggle('ax-on', !!any);
    if (css) { flat(false); return; }
    if (!any) { flat(true); return; }
    if (!canvas) {
      canvas = document.createElement('canvas');
      try { gl = program(canvas); } catch (err) { console.warn('alexplain: texture without WebGL:', err.message); gl = null; }
      if (gl) box.append(canvas);
    }
    if (!gl) { flat(true); return; }
    request();
  }

  new ResizeObserver(request).observe(deck);

  return {
    update,
    // Slide positions, the bleed beside them and the slide spacing (world
    // px, gap and bleed included), after every layout; flow: row or column
    // (then bleed and spacing are along y).
    layout(p, b, per = p.length > 1 ? p[1].x - p[0].x : 1920 + 2 * b, flow = 'row') {
      poses = p; bleed = b; period = per; column = flow === 'column'; allSpans = spans(); buildWindows(); request();
    },
    // The camera pose: where the windows are on screen.
    setCamera(pose) { cam = pose; request(); },
    // The pose the relief follows (parallax); differs from the camera during
    // a stay transition, where the slides cut and the relief glides.
    setPose(pose) { par = pose; request(); },
    // For print: how slide i (its data-ax-index) shows its texture on paper,
    // as seen with the camera standing on it. null without one (plain, a
    // picture, no WebGL); { url } for the relief as a picture (with overlay
    // also the keys of kind css, the picture under the skin's CSS); for kind css
    // { css: colour, x: --ax-texture-x on the page, ramp: --ax-ramp-0..3,
    // period: --ax-texture-period } (the page is a window of its own, its
    // --ax-texture-slide-x 0); in a column also y: --ax-texture-y, the
    // pattern sticking to the slides.
    // A slide without a pose (added in ?edit) gets a window of its own.
    printLook(i) {
      const r = COLOURS.indexOf(looks[i]);
      if (r < 0) return null;
      const x = poses[i] ? along(poses[i]) : 0, L = LENGTH();
      const cssLook = column ? { css: COLOURS[r], x: 0, y: -x, ramp: rampOf(r), period } : { css: COLOURS[r], x: -x * PARAMS.parallax, ramp: rampOf(r), period };
      if (css) return cssLook;
      if (!gl) return overlay ? cssLook : null;
      const [w, h] = [canvas.width, canvas.height];
      canvas.width = 1920; canvas.height = 1080;
      const spans = poses[i] ? allSpans.filter(sp => sp[0] <= x && sp[1] >= x + L) : [[x - bleed, x + L + bleed, r]];
      if (column) gl.draw({ unit: 1, origin: [0, x], shift: 0, spans, bulge: 0, ramps, column, camY: x });
      else gl.draw({ unit: 1, origin: [x, 0], shift: x * PARAMS.parallax - x, spans, bulge: 0, ramps });
      const url = canvas.toDataURL('image/png');
      canvas.width = w; canvas.height = h;
      // overlay: the picture under the skin's CSS of the page.
      return overlay ? { url, ...cssLook } : { url };
    },
    // kind css is in force: the skin draws the textured slides itself.
    get cssDrawn() { return css; },
    // ?edit: <slide texture> or <slide type> of slide (its data-ax-index i)
    // changed: the picture is swapped, looks and the screen windows are
    // derived anew. Print pages follow with printTextures() in deck.js.
    retexture(i, slide) {
      attrs[i] = slide.getAttribute('texture');
      types[i] = slideType(slide);
      slide.querySelector(':scope > img.ax-texture-picture')?.remove();
      if (isPicture(attrs[i])) picture(slide, attrs[i]);
      update();
    },
    pause() { paused = true; markMotion(); },
    resume() { paused = false; request(); },
    // Change scene parameters and redraw (tuning deck), e.g. tune({ cell: 540 })
    // or tune({ kind: 'rings' }). They stay over skin and deck (also across
    // theme and skin switches) until tune(null) drops them all.
    tune(p) {
      if (p === null) tuned = {};
      else Object.assign(tuned, p);
      update();
    },
    // Pictures and the kinds of the extras have to be in before export.
    ready: () => Promise.all([...deck.querySelectorAll('img.ax-texture-picture')].map(img => img.decode().catch(() => {})).concat([...kindLoads.values()])),
  };
}

// Sets --ax-ramp-0..3 on node, or takes them off (ramp null).
export function setRamp(node, ramp) {
  for (let k = 0; k < 4; k++) {
    if (ramp) node.style.setProperty('--ax-ramp-' + k, ramp[k]);
    else node.style.removeProperty('--ax-ramp-' + k);
  }
}
