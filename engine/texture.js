// Textured interlude slides: <slide texture>, <slide texture="red|black">,
// or <slide texture="assets/x.jpg">. The texture is for a title or a break
// between sections, not a background for pictures or charts.
//   - red, black: folds, a relief of bent panels on a turned grid, with cast
//     shadows, drawn by WebGL; quarter discs and large circles on request.
//     <deck texture-params="..."> sets the scene per deck (PARAMS below).
//     The relief is one piece for the whole deck; a textured slide is a
//     window onto it.
//     Neighbouring slides of the same colour form one window, so a run of
//     textured slides reads as one surface. The relief is still: it only
//     shifts with the camera, slower than the slides (parallax), and is not
//     drawn again while the camera stands.
//   - Without a value the theme picks the colour (--ax-texture: red or black).
//   - A picture sits edge to edge behind the slide, still, without parallax.
// Colours: the scene gives a brightness per pixel, which runs through a ramp
// of four colours (--ax-texture-red, --ax-texture-black). The same scene in
// both colours, the same in every theme.
// Transition: while the camera travels between a textured and a plain slide,
// the edge of the window bows out into a large arc with a soft shadow on the
// plain side, like a sheet of paper sliding over. When the camera stands the
// arc is flat and the edge lies exactly at the screen edge.
// Without WebGL2 a textured slide gets the second colour of its ramp, flat.
import { parseColor } from './core/morph.js';
import { parseSceneParams } from './core/scene.js';
import { warn } from './warn.js';

const RES = 0.75;               // canvas pixels per screen pixel

// The parameters of the scene. tune() changes them at run time (tuning deck).
export const PARAMS = {
  cell: 600,          // grid cell (slide px)
  gridY: 250,         // y of one row line (slide px)
  angle: 0.45,        // turn of the grid (rad), 0 for rows along x
  parallax: 0.2,      // the relief moves this share of the camera travel
  breaks: 0.5,        // chance of a panel border between two cells (at most 4 cells anyway)
  cyl: 1,             // share of the panels that are cylinders, the rest are cones
  tilt: 1.4,          // largest tilt of a surface normal (rad)
  quarter: 0,         // share of the cells with a quarter disc
  circle: 0,          // chance of a large circle per block of 5 columns
  raised: 0.3,        // share of the panels raised above their neighbours
  height: 60,         // height of raised panels and quarter discs (slide px), for the offset of their shadows
  circleH: 120,       // height of the circles above the panels (slide px)
  shadow: 0.44,       // share of the brightness a shadow takes at most
  shadowW: 117,       // width of the soft shadow edge (slide px)
  rim: 0.19,          // thin highlight on arcs facing the light
  amb: 0.1,           // brightness of a surface facing away from the light
  sharp: 2.6,         // exponent on the light, higher is more contrast
  exposure: 1,        // brightness scale before clipping
  gamma: 0.83,        // exponent on the brightness before the ramp
  az: 3.7,            // direction the light comes from (rad, y points down; 3.9 is top left)
  el: 0.37,           // height of the light (rad)
  pool: 350,          // radius of the soft pool of light (slide px), 0 for none
  bokeh: 0.05,        // brightness of the soft light spots, 0 for none
  bokehP: 0.35,       // share of the 420-px cells with a light spot
  bulge: 320,         // how far the edge bows out halfway through a travel (slide px), 0 for a straight edge
  edgeShadow: 0.35,   // darkness of the shadow beside the moving edge
  edgeW: 90,          // distance from the edge to the darkest point of that shadow (slide px)
};

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

// The scene. The relief comes from a hash of the grid cell, so it goes on for
// any number of slides. Each row of the grid is cut into panels of one to
// four cells; a panel is a bent surface (a cylinder across x or y, or a cone
// around one of its corners, a fan of light). Some panels are raised and
// throw shadows on their neighbours, some cells carry a quarter disc above
// the panel, and every few columns a large circle sits on a grid node above
// everything, split along its row line into two surfaces.
const FOLDS = `#version 300 es
precision highp float;
uniform vec2 uRes;      // canvas size in px
uniform float uUnit;    // world px per canvas px
uniform vec2 uOrigin;   // world position of the top left canvas corner
uniform float uShift;   // relief x = world x + uShift (parallax)
uniform vec4 uSpan[4];  // windows: x0, x1 (world px), ramp (0, 1)
uniform int uSpans;
uniform float uBulge;   // 0 to 1: how far the window edges bow out
uniform vec3 uRamp[8];  // two ramps of four colours
// PARAMS as uniforms: tuning changes them without compiling the shader again.
uniform float ${Object.keys(PARAMS).map(k => 'P_' + k).join(', ')};
out vec4 o;
#define G P_cell
float h(vec2 c, float k) { return fract(sin(dot(vec3(c, k), vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// Is there a panel border between cells i and i + 1 of row j?
bool border(float i, float j) {
  return h(vec2(i, j), 1.0) < P_breaks || mod(i + floor(4.0 * h(vec2(0.5, j), 2.0)), 4.0) > 2.5;
}
// Normal of a surface tilted by t (rad) toward dir.
vec3 tilt(vec2 dir, float t) { return vec3(dir * sin(t), cos(t)); }
// Tilts at both ends of a surface, of opposite sense, so that it runs from
// lit to dark for most directions of the light.
vec2 tilts(vec2 id, float k) {
  float s = h(id, k) < 0.5 ? -1.0 : 1.0;
  return s * P_tilt * vec2(0.3 + 0.7 * h(id, k + 1.0), -0.2 - 0.8 * h(id, k + 2.0));
}
// Surface around C, tilted radially: t.x at C, t.y from distance R on.
vec3 radial(vec2 p, vec2 C, float R, vec2 t) {
  vec2 d = p - C;
  float r = length(d);
  return tilt(d / max(r, 1e-3), mix(t.x, t.y, min(r / R, 1.0)));
}
float lit(vec3 n, vec3 L, float albedo) { return albedo * (P_amb + (1.0 - P_amb) * pow(max(dot(n, L), 0.0), P_sharp)); }
// Large circle of block b (5 columns): centre on a grid node, radius 1, 1.5
// or 2 cells; radius 0 for none.
vec3 circle(float b) {
  vec2 id = vec2(b, 0.5);
  if (h(id, 20.0) > P_circle) return vec3(0.0);
  return vec3(vec2(b * 5.0 + 1.0 + floor(4.0 * h(id, 21.0)), floor(3.0 * h(id, 22.0))) * G,
              G * (1.0 + 0.5 * floor(3.0 * h(id, 23.0))));
}
// First and last cell of the panel that holds cell i of row j.
vec2 run(float i, float j) {
  float a = i, b = i;
  for (int k = 0; k < 3; k++) { if (border(a - 1.0, j)) break; a -= 1.0; }
  for (int k = 0; k < 3; k++) { if (border(b, j)) break; b += 1.0; }
  return vec2(a, b);
}
bool raised(vec2 id) { return h(id, 40.0) < P_raised; }
// Soft shadow of a shape whose signed distance, seen from p along the
// light, is d: full inside, fading over the shadow width outside.
float soft(float d) { return exp(-max(d, 0.0) / P_shadowW); }
float box(vec2 p, vec2 lo, vec2 hi) { vec2 q = max(lo - p, p - hi); return max(q.x, q.y); }
// Quarter disc of cell c: centre on one of its corners, radius one cell,
// clipped to the cell. x, y: centre, z: 1 if there is one.
vec3 quarter(vec2 c) {
  return vec3((c + step(0.5, vec2(h(c, 11.0), h(c, 12.0)))) * G, h(c, 10.0) < P_quarter ? 1.0 : 0.0);
}
float quarterSd(vec2 p, vec2 c, vec2 C) { return max(length(p - C) - G, box(p, c * G, c * G + G)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float scene(vec2 w) {
  vec2 p = vec2(w.x + uShift, w.y - P_gridY);
  // The grid turned by angle: p in grid coordinates, the light turned with it.
  float ca = cos(P_angle), sa = sin(P_angle);
  p = vec2(ca * p.x + sa * p.y, -sa * p.x + ca * p.y);
  vec2 q = vec2(w.x - uOrigin.x, w.y);   // slide px from the screen's left edge
  float el = P_el, az = P_az - P_angle;
  vec3 L = vec3(vec2(cos(az), sin(az)) * cos(el), sin(el));
  vec2 toL = normalize(L.xy);
  float aa = uUnit, cot = cos(el) / sin(el);

  // The panel around p: the run of cells between two borders in its row.
  vec2 c = floor(p / G);
  vec2 ab = run(c.x, c.y);
  float a = ab.x, b = ab.y;
  vec2 id = vec2(a, c.y), lo = id * G, hi = vec2(b + 1.0, c.y + 1.0) * G;
  vec2 t = tilts(id, 3.0);
  float kind = h(id, 6.0);
  vec3 n = kind < 0.5 * P_cyl ? tilt(vec2(1.0, 0.0), mix(t.x, t.y, (p.x - lo.x) / (hi.x - lo.x)))
         : kind < P_cyl ? tilt(vec2(0.0, 1.0), mix(t.x, t.y, (p.y - lo.y) / G))
         : radial(p, mix(lo, hi, step(0.5, vec2(h(id, 7.0), h(id, 8.0)))), hi.x - lo.x, t);
  float v = lit(n, L, 0.6 + 0.4 * h(id, 9.0));

  // Raised neighbours throw a shadow on a panel that is not raised: the
  // shadow of the neighbour's box, moved away from the light.
  vec2 sp = p + toL * P_height * cot;
  float sh = 0.0;
  if (!raised(id)) {
    for (int k = -1; k <= 1; k += 2) {
      float j = c.y + float(k);
      vec2 r = run(c.x, j);
      if (raised(vec2(r.x, j))) sh = max(sh, soft(box(sp, vec2(r.x, j) * G, vec2(r.y + 1.0, j + 1.0) * G)));
    }
    vec2 l = vec2(run(a - 1.0, c.y).x, c.y);
    if (raised(l)) sh = max(sh, soft(box(sp, l * G, vec2(a, c.y + 1.0) * G)));
    vec2 rr = vec2(b + 1.0, c.y);
    if (raised(rr)) sh = max(sh, soft(box(sp, rr * G, vec2(run(b + 1.0, c.y).y + 1.0, c.y + 1.0) * G)));
  }

  // Quarter discs lie on the panels: inside one, its own surface; around
  // them, their shadow.
  vec3 Q = quarter(c);
  if (Q.z > 0.0 && quarterSd(p, c, Q.xy) < aa) {
    float r = length(p - Q.xy);
    float inside = 1.0 - smoothstep(-aa, aa, quarterSd(p, c, Q.xy));
    v = mix(v * (1.0 - P_shadow * sh), lit(radial(p, Q.xy, G, tilts(c, 13.0)), L, 0.6 + 0.4 * h(c, 16.0)), inside);
    v += P_rim * max(dot((p - Q.xy) / max(r, 1.0), toL), 0.0) * exp(-abs(r - G) / (1.5 * aa)) * inside;
  } else {
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 cc = c + vec2(float(i), float(j));
      vec3 N = quarter(cc);
      if (N.z > 0.0) sh = max(sh, soft(quarterSd(sp, cc, N.xy)));
    }
    v *= 1.0 - P_shadow * sh;
  }

  // Large circles above everything, with a soft shadow along the light.
  vec2 cp = p + toL * P_circleH * cot;
  float cb = floor(p.x / (5.0 * G));
  for (int k = -1; k <= 1; k++) {
    float bb = cb + float(k);
    vec3 C = circle(bb);
    if (C.z == 0.0) continue;
    vec2 d = p - C.xy;
    float r = length(d);
    v *= 1.0 - P_shadow * soft(length(cp - C.xy) - C.z);
    // Split along the row line through the centre: two surfaces.
    vec2 half_ = vec2(bb, d.y < 0.0 ? 30.0 : 31.0);
    v = mix(v, lit(radial(p, C.xy, C.z, vec2(0.0, tilts(half_, 32.0).y)), L, 0.6 + 0.4 * h(half_, 35.0)),
            1.0 - smoothstep(C.z - aa, C.z + aa, r));
    v += P_rim * max(dot(d / max(r, 1.0), toL), 0.0) * exp(-abs(r - C.z) / (1.5 * aa));
  }

  // Soft spots of light, part of the relief.
  vec2 bc = floor(p / 420.0);
  if (h(bc, 50.0) < P_bokehP) {
    float br = 60.0 + 140.0 * h(bc, 51.0);
    vec2 bp = bc * 420.0 + br + (420.0 - 2.0 * br) * vec2(h(bc, 52.0), h(bc, 53.0));
    v += P_bokeh * (1.0 - smoothstep(0.2 * br, br, length(p - bp)));
  }

  // A soft pool of light on the side the light comes from.
  if (P_pool > 0.0) {
    vec2 lc = vec2(960.0, 540.0) + vec2(cos(P_az), sin(P_az)) * 600.0 * cos(el);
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

void main() {
  vec2 w = uOrigin + vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uUnit;
  float e = bow(w.y), sd = 1e9;
  int k = 0;
  for (int i = 0; i < 4; i++) {
    if (i >= uSpans) break;
    float d = max(uSpan[i].x - e - w.x, w.x - uSpan[i].y - e);
    if (d < sd) { sd = d; k = int(uSpan[i].z); }
  }
  float cover = clamp(0.5 - sd / uUnit, 0.0, 1.0);
  // Shadow beside the edge: rises smoothly from the edge to its darkest at
  // one width, then fades out over three more, smooth on both sides.
  float shade = P_edgeShadow * uBulge * smoothstep(0.0, P_edgeW, sd) * (1.0 - smoothstep(P_edgeW, 4.0 * P_edgeW, sd));
  vec3 col = vec3(0.0);
  if (cover > 0.0) {
    // Dither by about one step of 8 bit, dark gradients band otherwise.
    col = ramp(k, scene(w)) + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 7.1) - 1.0) / 255.0;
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
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FOLDS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(['uRes', 'uUnit', 'uOrigin', 'uShift', 'uSpan', 'uSpans', 'uBulge', 'uRamp']
    .map(n => [n, gl.getUniformLocation(prog, n)]));
  const P = Object.keys(PARAMS).map(k => [k, gl.getUniformLocation(prog, 'P_' + k)]);
  // spans: [[x0, x1, ramp], ...] at most 4; ramps: 8 colours [r, g, b] 0..255.
  function draw({ unit, origin, shift, spans, bulge, ramps }) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!spans.length) return;
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uUnit, unit);
    gl.uniform2f(U.uOrigin, ...origin);
    gl.uniform1f(U.uShift, shift);
    const s = new Float32Array(16);
    spans.forEach((sp, i) => s.set([sp[0], sp[1], sp[2], 0], i * 4));
    gl.uniform4fv(U.uSpan, s);
    gl.uniform1i(U.uSpans, spans.length);
    gl.uniform1f(U.uBulge, bulge);
    gl.uniform3fv(U.uRamp, new Float32Array(ramps.flat().map(x => x / 255)));
    for (const [k, u] of P) gl.uniform1f(u, PARAMS[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { draw };
}

const COLOURS = ['red', 'black'];

export function setupTexture(deck, slides) {
  // <deck texture-params="...">: this deck's own scene.
  const own = parseSceneParams(deck.getAttribute('texture-params'), PARAMS);
  for (const msg of own.problems) warn(msg);
  Object.assign(PARAMS, own.params);
  const attrs = slides.map(s => s.getAttribute('texture'));
  const box = document.createElement('div');
  box.className = 'ax-texture';
  deck.prepend(box);
  // Pictures: an <img> behind the slide content, edge to edge.
  const isPicture = a => !(a === null || a === undefined || a === '' || a === 'none' || COLOURS.includes(a));
  function picture(slide, a) {
    const img = document.createElement('img');
    img.className = 'ax-texture-picture';
    img.src = a;
    img.alt = '';
    slide.prepend(img);
  }
  attrs.forEach((a, i) => { if (isPicture(a)) picture(slides[i], a); });
  // attrs, kinds and poses count by the index a slide had at the start
  // (data-ax-index); ?edit reorders slides in place and adds new ones.
  const indexOf = (s, i) => (s.dataset.axIndex !== undefined ? Number(s.dataset.axIndex) : i);

  let kinds = attrs.map(() => null);   // per slide: 'red', 'black', 'picture' or null
  let ramps = null;                     // 8 colours: red ramp, black ramp
  let poses = [], bleed = 0;
  let cam = { x: 0, y: 0, s: 1 }, par = cam;
  let canvas = null, gl = null, paused = false, queued = false;

  function rgb(value) {
    const probe = document.createElement('span');
    probe.style.color = value;
    document.body.append(probe);
    const c = parseColor(getComputedStyle(probe).color);
    probe.remove();
    return c ? c.slice(0, 3) : null;
  }
  function readRamp(name) {
    const list = getComputedStyle(document.documentElement).getPropertyValue(name).split(',').map(s => rgb(s.trim()));
    return list.length === 4 && list.every(Boolean) ? list : null;
  }

  // Windows in world px: runs of neighbouring slides of the same colour.
  function spans() {
    const out = [];
    kinds.forEach((k, i) => {
      const r = COLOURS.indexOf(k);
      if (r < 0 || !poses[i]) return;
      const x0 = poses[i].x - bleed, x1 = poses[i].x + 1920 + bleed, last = out[out.length - 1];
      if (last && last.i === i - 1 && last[2] === r) { last[1] = x1; last.i = i; }
      else out.push(Object.assign([x0, x1, r], { i }));
    });
    return out;
  }
  let allSpans = [];

  // How far the camera is between two neighbouring slides, as sin(pi f):
  // 0 when it stands on a slide, 1 halfway.
  function travel(x) {
    for (let i = 0; i + 1 < poses.length; i++) {
      const a = poses[i].x, b = poses[i + 1].x;
      if (x > a && x < b) return Math.sin(Math.PI * (x - a) / (b - a));
    }
    return 0;
  }

  function drawScreen() {
    queued = false;
    if (!gl || paused) return;
    const W = deck.clientWidth || 1920, H = deck.clientHeight || 1080;
    const w = Math.max(1, Math.round(W * RES)), h = Math.max(1, Math.round(H * RES));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const s = Math.min(W / 1920, H / 1080) * cam.s;
    const ox = (W - 1920 * Math.min(W / 1920, H / 1080)) / 2, oy = (H - 1080 * Math.min(W / 1920, H / 1080)) / 2;
    const origin = [cam.x - ox / s, cam.y - oy / s];
    const margin = PARAMS.bulge + PARAMS.edgeW * 4;
    const left = origin[0] - margin, right = origin[0] + W / s + margin;
    gl.draw({
      unit: 1 / (s * RES), origin, shift: par.x * PARAMS.parallax - cam.x,
      spans: allSpans.filter(sp => sp[1] > left && sp[0] < right).slice(0, 4),
      bulge: travel(cam.x), ramps,
    });
  }
  // Camera and parallax both report every frame; draw once, before the paint.
  function request() {
    if (queued) return;
    queued = true;
    queueMicrotask(drawScreen);
  }

  function useFlat() {
    slides.forEach((s, i) => {
      const r = COLOURS.indexOf(kinds[indexOf(s, i)]);
      s.style.background = r < 0 || !ramps ? '' : `rgb(${ramps[r * 4 + 1].join(' ')})`;
    });
  }

  // Call after every theme switch: the default colour and the ramps may change.
  function update() {
    const cs = getComputedStyle(document.documentElement);
    const def = cs.getPropertyValue('--ax-texture').trim();
    kinds = attrs.map(a => (a === null || a === 'none' ? null : a === '' ? (COLOURS.includes(def) ? def : 'red')
      : COLOURS.includes(a) ? a : 'picture'));
    slides.forEach((s, i) => { const k = kinds[indexOf(s, i)]; if (k) s.dataset.axTexture = k; else delete s.dataset.axTexture; });
    const red = readRamp('--ax-texture-red'), black = readRamp('--ax-texture-black');
    ramps = red && black ? [...red, ...black] : null;
    const any = ramps && kinds.some(k => COLOURS.includes(k));
    box.classList.toggle('ax-on', !!any);
    if (!any) { useFlat(); return; }
    if (!canvas) {
      canvas = document.createElement('canvas');
      try { gl = program(canvas); } catch (err) { console.warn('alexplain: texture without WebGL:', err.message); gl = null; }
      if (gl) box.append(canvas);
    }
    if (!gl) { useFlat(); return; }
    allSpans = spans();
    request();
  }

  new ResizeObserver(request).observe(deck);

  return {
    update,
    // Slide positions and the bleed beside them, after every layout.
    layout(p, b) { poses = p; bleed = b; allSpans = spans(); request(); },
    // The camera pose: where the windows are on screen.
    setCamera(pose) { cam = pose; request(); },
    // The pose the relief follows (parallax); differs from the camera during
    // a stay transition, where the slides cut and the relief glides.
    setPose(pose) { par = pose; request(); },
    // For print: slide i as a picture URL, null for slides without folds.
    // A slide without a pose (added in ?edit) gets a window of its own.
    printUrl(i) {
      if (!gl || !COLOURS.includes(kinds[i])) return null;
      const [w, h] = [canvas.width, canvas.height];
      canvas.width = 1920; canvas.height = 1080;
      const x = poses[i] ? poses[i].x : 0;
      const spans = poses[i] ? allSpans.filter(sp => sp[0] <= x && sp[1] >= x + 1920) : [[x - bleed, x + 1920 + bleed, COLOURS.indexOf(kinds[i])]];
      gl.draw({ unit: 1, origin: [x, 0], shift: x * PARAMS.parallax - x, spans, bulge: 0, ramps });
      const url = canvas.toDataURL('image/png');
      canvas.width = w; canvas.height = h;
      return url;
    },
    // ?edit: <slide texture> of slide (its data-ax-index i) changed to value
    // (null absent, '' bare, a colour or a picture path): the picture is
    // swapped, kinds and the screen windows are derived anew. Print pages
    // follow with printTextures() in deck.js.
    retexture(i, value, slide) {
      attrs[i] = value === undefined ? null : value;
      slide.querySelector(':scope > img.ax-texture-picture')?.remove();
      if (isPicture(attrs[i])) picture(slide, attrs[i]);
      update();
    },
    pause() { paused = true; },
    resume() { paused = false; request(); },
    // Change scene parameters and redraw (tuning deck), e.g. tune({ cell: 540 }).
    tune(p) { Object.assign(PARAMS, p); request(); },
    // Pictures have to be loaded before export.
    ready: () => Promise.all([...deck.querySelectorAll('img.ax-texture-picture')].map(img => img.decode().catch(() => {}))),
  };
}
