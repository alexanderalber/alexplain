// Textured background for themes that set --ax-texture, behind everything.
// Three kinds, chosen by <deck texture>:
//   - folds (default): a relief of bent panels, quarter discs and circles on
//     an orthogonal grid, with cast shadows. Drawn by WebGL every frame. The
//     relief shifts left with the camera as one rigid piece (parallax) and
//     otherwise stays put; only the light moves. It comes from a hash of the
//     grid cell, so the background goes on for any number of slides.
//   - texture="noise": 3D gradient noise in flat levels, also WebGL; it
//     shifts with the camera and moves slowly through its third dimension.
//   - texture="assets/x.jpg": a picture that drifts slowly (CSS).
//   texture="none" switches the texture off in every theme.
// Colours: from --ax-bg to --ax-texture. In a light theme (--ax-bg lighter
// than --ax-texture) the same scene is exposed brighter: lit surfaces go
// to --ax-bg, shade and shadows to --ax-texture. So light is not the negative
// of dark: shadows stay shadows.
// Without WebGL2 a still picture of the CPU noise (core/texture.js) with the
// CSS drift takes the place of both folds and noise.
import { noiseTexture, levelsBetween } from './core/texture.js';
import { parseColor } from './core/morph.js';

const RES = 0.5;                   // canvas pixels per screen pixel

// --- Folds ---------------------------------------------------------------
// A rigid relief on an orthogonal grid, only the light moves. Each row of
// the grid is cut into panels of one to four cells. A panel is a bent
// surface: a cylinder across x or y, or a cone around one of its corners
// (a fan of light). Some cells carry a quarter disc around one of their
// corners, and every few columns a large circle sits on a grid node, raised
// above the rest and split along its row line into two surfaces. The shape
// comes from a hash of the cell, so it goes on for any number of slides; it
// shifts left with the camera as one piece (parallax). What changes with
// time is the light: its direction turns and rises and falls slowly, so
// gradients, fans and shadows wander over a structure that stays put.
const CELL = 2*360;                // grid cell (slide px)
const GRID_Y = 250;              // y of one row line (slide px)
const PARALLAX = 0.2;            // share of the camera travel
const BREAK = 0.35;              // chance of a panel border between two cells (at most 4 cells anyway)
const CYL = 0.6;                 // share of the panels that are cylinders, the rest are cones
const TILT = 1.4;                // largest tilt of a surface normal (rad)
const QUARTER = 0.15;            // share of the cells with a quarter disc
const CIRCLE = 0.5;              // chance of a large circle per block of 5 columns
const RAISED = 0.3;              // share of the panels raised above their neighbours
const PANEL_H = 25;              // how far (slide px), for their shadows
const CIRCLE_H = 60;             // height of the circles above the panels (slide px), for the shadow
const SHADOW = 0.75;             // share of the brightness a shadow takes
const RIM = 0.35;                // thin highlight on arcs facing the light
const AMB = 0.0;                 // brightness of a surface facing away from the light
const SHARP = 2.0;               // exponent on the light, higher is more contrast
const TURN = 0.18;              // rad per second the light turns around
const EXPOSURE = 1.5;            // brightness scale before clipping
const LIGHT_R = 1100;            // radius of the soft pool of light (slide px)
const LIGHT_KEY = 3;             // exposure in light themes, see FOLDS

// --- Noise ---------------------------------------------------------------
const NOISE_PARALLAX = 0.08;     // noise moves this fraction of the camera travel
const Z_SPEED = 0.025;           // noise units per second through the third dimension
const FEATURE = 600;             // slide px per noise unit (size of the coarse blobs)
const SHARES = [0.45, 0.8];      // area below the two level boundaries

const f = x => x.toFixed(4);
const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FOLDS = `#version 300 es
precision highp float;
uniform vec2 uRes;     // canvas size in px
uniform float uUnit;   // slide px per canvas px
uniform float uCam;    // camera x (slide px)
uniform float uT;      // seconds
uniform float uKey;    // exposure: 0 dark scene, > 0 light scene
uniform vec3 uLo, uHi; // darkest and lightest colour
out vec4 o;
const float G = ${f(CELL)};
float h(vec2 c, float k) { return fract(sin(dot(vec3(c, k), vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// Is there a panel border between cells i and i + 1 of row j?
bool border(float i, float j) {
  return h(vec2(i, j), 1.0) < ${f(BREAK)} || mod(i + floor(4.0 * h(vec2(0.5, j), 2.0)), 4.0) > 2.5;
}
// Normal of a surface tilted by t (rad) toward dir.
vec3 tilt(vec2 dir, float t) { return vec3(dir * sin(t), cos(t)); }
// Tilts at both ends of a surface, of opposite sense, so that it runs from
// lit to dark for most directions of the light.
vec2 tilts(vec2 id, float k) {
  float s = h(id, k) < 0.5 ? -1.0 : 1.0;
  return s * ${f(TILT)} * vec2(0.3 + 0.7 * h(id, k + 1.0), -0.2 - 0.8 * h(id, k + 2.0));
}
// Surface around C, tilted radially: t.x at C, t.y from distance R on.
// Constant tilt is a cone (a fan of light), rising tilt a dome or bowl.
vec3 radial(vec2 p, vec2 C, float R, vec2 t) {
  vec2 d = p - C;
  float r = length(d);
  return tilt(d / max(r, 1e-3), mix(t.x, t.y, min(r / R, 1.0)));
}
float lit(vec3 n, vec3 L, float albedo) {
  return albedo * (${f(AMB)} + ${f(1 - AMB)} * pow(max(dot(n, L), 0.0), ${f(SHARP)}));
}
// Large circle of block b (5 columns): centre on a grid node, radius 1, 1.5
// or 2 cells; radius 0 for none.
vec3 circle(float b) {
  vec2 id = vec2(b, 0.5);
  if (h(id, 20.0) > ${f(CIRCLE)}) return vec3(0.0);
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
bool raised(vec2 id) { return h(id, 40.0) < ${f(RAISED)}; }
// Shadow of neighbour panel id across a side at distance d; facing: how
// much the side faces the light, w: shadow length for a full face.
float side(vec2 id, float d, float facing, float w) {
  return raised(id) && facing > 0.0 ? 1.0 - smoothstep(0.0, w * facing + 4.0, d) : 0.0;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 q = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uUnit;
  vec2 p = vec2(q.x + uCam * ${f(PARALLAX)}, q.y - ${f(GRID_Y)});
  float aa = uUnit;
  // The light: azimuth turns, elevation rises and falls (y points down).
  float az = 2.3 + uT * ${f(TURN)}, el = 0.5 + 0.18 * sin(uT * 0.011 + 0.7);
  vec3 L = vec3(vec2(cos(az), sin(az)) * cos(el), sin(el));
  vec2 toL = normalize(L.xy);

  // The panel around p: the run of cells between two borders in its row.
  vec2 c = floor(p / G);
  vec2 ab = run(c.x, c.y);
  float a = ab.x, b = ab.y;
  vec2 id = vec2(a, c.y), lo = id * G, hi = vec2(b + 1.0, c.y + 1.0) * G;
  vec2 t = tilts(id, 3.0);
  float kind = h(id, 6.0);
  vec3 n = kind < ${f(CYL / 2)} ? tilt(vec2(1.0, 0.0), mix(t.x, t.y, (p.x - lo.x) / (hi.x - lo.x)))
         : kind < ${f(CYL)} ? tilt(vec2(0.0, 1.0), mix(t.x, t.y, (p.y - lo.y) / G))
         : radial(p, mix(lo, hi, step(0.5, vec2(h(id, 7.0), h(id, 8.0)))), hi.x - lo.x, t);
  float v = lit(n, L, 0.6 + 0.4 * h(id, 9.0));

  // A quarter disc around a corner of the cell, radius one cell.
  if (h(c, 10.0) < ${f(QUARTER)}) {
    vec2 C = (c + step(0.5, vec2(h(c, 11.0), h(c, 12.0)))) * G, d = p - C;
    float r = length(d);
    v = mix(v, lit(radial(p, C, G, tilts(c, 13.0)), L, 0.6 + 0.4 * h(c, 16.0)), 1.0 - smoothstep(G - aa, G + aa, r));
    v += ${f(RIM)} * max(dot(d / max(r, 1.0), toL), 0.0) * exp(-abs(r - G) / (1.5 * aa));
  }

  // Raised neighbours throw a shadow on a panel that is not raised.
  if (!raised(id)) {
    float w = ${f(PANEL_H)} * cos(el) / sin(el), sh = 0.0;
    sh = max(sh, side(vec2(run(c.x, c.y - 1.0).x, c.y - 1.0), p.y - lo.y, -toL.y, w));
    sh = max(sh, side(vec2(run(c.x, c.y + 1.0).x, c.y + 1.0), hi.y - p.y, toL.y, w));
    sh = max(sh, side(vec2(run(a - 1.0, c.y).x, c.y), p.x - lo.x, -toL.x, w));
    sh = max(sh, side(vec2(b + 1.0, c.y), hi.x - p.x, toL.x, w));
    v *= 1.0 - ${f(SHADOW)} * sh;
  }

  // Large circles above everything, with a soft shadow along the light.
  float len = ${f(CIRCLE_H)} * cos(el) / sin(el), soft = 8.0 + 0.6 * len;
  float cb = floor(p.x / (5.0 * G));
  for (int k = -1; k <= 1; k++) {
    float bb = cb + float(k);
    vec3 C = circle(bb);
    if (C.z == 0.0) continue;
    vec2 d = p - C.xy;
    float r = length(d);
    v *= 1.0 - ${f(SHADOW)} * (1.0 - smoothstep(-soft, soft, length(d + toL * len) - C.z));
    // Split along the row line through the centre: two surfaces.
    vec2 half_ = vec2(bb, d.y < 0.0 ? 30.0 : 31.0);
    v = mix(v, lit(radial(p, C.xy, C.z, vec2(0.0, tilts(half_, 32.0).y)), L, 0.6 + 0.4 * h(half_, 35.0)),
            1.0 - smoothstep(C.z - aa, C.z + aa, r));
    v += ${f(RIM)} * max(dot(d / max(r, 1.0), toL), 0.0) * exp(-abs(r - C.z) / (1.5 * aa));
  }

  // A soft pool of light on the side the light comes from.
  vec2 lc = vec2(960.0, 540.0) + toL * 600.0 * cos(el);
  v *= 0.45 + 0.55 * exp(-dot(q - lc, q - lc) / ${f(LIGHT_R * LIGHT_R)});
  v = clamp(v * ${f(EXPOSURE)}, 0.0, 1.0);
  if (uKey > 0.0) v = (1.0 - exp(-uKey * v)) / (1.0 - exp(-uKey));
  // Dither by about one step of 8 bit, dark gradients band otherwise.
  vec3 col = mix(uLo, uHi, v) + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.yx + 7.1) - 1.0) / 255.0;
  o = vec4(col, 1.0);
}`;

const NOISE = `#version 300 es
precision highp float;
uniform vec2 uRes;     // canvas size in px
uniform float uUnit;   // slide px per canvas px
uniform vec3 uOff;     // x offset (slide px), unused, z (noise units)
uniform vec3 uLo, uHi; // darkest and lightest level
uniform vec2 uCut;     // level boundaries in noise values
uniform int uRaw;      // 1: write the raw value (calibration)
out vec4 o;
vec3 hash(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float g(vec3 i, vec3 f, vec3 d) { return dot(hash(i + d), f - d); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(g(i, f, vec3(0, 0, 0)), g(i, f, vec3(1, 0, 0)), u.x),
                 mix(g(i, f, vec3(0, 1, 0)), g(i, f, vec3(1, 1, 0)), u.x), u.y),
             mix(mix(g(i, f, vec3(0, 0, 1)), g(i, f, vec3(1, 0, 1)), u.x),
                 mix(g(i, f, vec3(0, 1, 1)), g(i, f, vec3(1, 1, 1)), u.x), u.y), u.z);
}
float fbm(vec3 p) {
  float s = 0.0, a = 1.0;
  for (int k = 0; k < 4; k++) { s += a * noise(p + float(k) * vec3(17.3, -9.1, 5.7)); p *= 2.0; a *= 0.5; }
  return s;
}
void main() {
  vec2 q = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uUnit + vec2(uOff.x, 0.0);
  float v = fbm(vec3(q / ${FEATURE.toFixed(1)}, uOff.z));
  if (uRaw == 1) { o = vec4(vec3(clamp(v * 0.5 + 0.5, 0.0, 1.0)), 1.0); return; }
  float w = fwidth(v) * 0.75;
  float lv = smoothstep(uCut.x - w, uCut.x + w, v) + smoothstep(uCut.y - w, uCut.y + w, v);
  o = vec4(mix(uLo, uHi, lv * 0.5), 1.0);
}`;

// A full-screen triangle with the given fragment shader; returns the context,
// the uniform locations and draw().
function program(canvas, frag, names) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = Object.fromEntries(names.map(n => [n, gl.getUniformLocation(prog, n)]));
  const draw = unit => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uUnit, unit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  return { gl, U, draw };
}

const rgb01 = c => c.map(x => x / 255);
const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// Both kinds share one interface: draw({ unit, x: camera x, t: seconds, bg, top })
// with the colours of --ax-bg and --ax-texture, and the width of the picture for print.
function foldsGL(canvas) {
  const p = program(canvas, FOLDS, ['uRes', 'uUnit', 'uCam', 'uT', 'uKey', 'uLo', 'uHi']);
  if (!p) return null;
  const { gl, U } = p;
  return {
    printWidth: 1920,
    draw({ unit, x, t, bg, top }) {
      const light = luma(bg) > luma(top);
      gl.uniform1f(U.uCam, x);
      gl.uniform1f(U.uT, t);
      gl.uniform1f(U.uKey, light ? LIGHT_KEY : 0);
      gl.uniform3f(U.uLo, ...rgb01(light ? top : bg));
      gl.uniform3f(U.uHi, ...rgb01(light ? bg : top));
      p.draw(unit);
    },
  };
}

function noiseGL(canvas) {
  const p = program(canvas, NOISE, ['uRes', 'uUnit', 'uOff', 'uLo', 'uHi', 'uCut', 'uRaw']);
  if (!p) return null;
  const { gl, U } = p;
  let cut = null;
  function raw(unit, x, z, lo, hi, c, isRaw) {
    gl.uniform3f(U.uOff, x, 0, z);
    gl.uniform3f(U.uLo, ...rgb01(lo));
    gl.uniform3f(U.uHi, ...rgb01(hi));
    gl.uniform2f(U.uCut, ...c);
    gl.uniform1i(U.uRaw, isRaw ? 1 : 0);
    p.draw(unit);
  }
  // The level boundaries as quantiles of the noise values, measured once on
  // the GPU so the shader is the only copy of the noise.
  function calibrate(unit) {
    raw(unit, 0, 0, [0, 0, 0], [0, 0, 0], [0, 0], true);
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const v = [];
    for (let i = 0; i < px.length; i += 4 * 7) v.push(px[i] / 255 * 2 - 1);
    v.sort((a, b) => a - b);
    return SHARES.map(q => v[Math.min(v.length - 1, (q * v.length) | 0)]);
  }
  return {
    printWidth: 960,
    draw({ unit, x, t, bg, top }) {
      cut ??= calibrate(unit);
      raw(unit, x * NOISE_PARALLAX, t * Z_SPEED, bg, top, cut, false);
    },
  };
}

export function setupTexture(deck) {
  const attr = deck.getAttribute('texture');
  const kind = !attr || attr === 'folds' ? 'folds' : attr === 'noise' || attr === 'none' ? attr : 'picture';
  const box = document.createElement('div');
  box.className = 'ax-texture';
  box.dataset.kind = kind;
  box.innerHTML = '<div><div></div></div>';
  deck.prepend(box);
  const holder = box.firstChild.firstChild;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = null;              // key of what is in the holder
  let printUrl = () => null;     // picture for print, per camera x
  let gl = null, canvas = null, colors = null;
  let camX = 0, raf = 0;
  const t0 = performance.now();
  const t = () => (reduced ? 0 : (performance.now() - t0) / 1000);

  function rgb(value) {
    const probe = document.createElement('span');
    probe.style.color = value;
    document.body.append(probe);
    const c = parseColor(getComputedStyle(probe).color);
    probe.remove();
    return c ? c.slice(0, 3) : null;
  }

  // Canvas size follows the screen; one slide px is s screen px, as in fit().
  function unit() {
    const W = deck.clientWidth || 1920, H = deck.clientHeight || 1080;
    const w = Math.max(1, Math.round(W * RES)), h = Math.max(1, Math.round(H * RES));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return 1 / (Math.min(W / 1920, H / 1080) * RES);
  }
  const drawAt = (u, x) => gl.draw({ unit: u, x, t: t(), bg: colors[0], top: colors[1] });
  function frame() {
    raf = requestAnimationFrame(frame);
    drawAt(unit(), camX);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  // Call after every theme switch.
  function update() {
    const cs = getComputedStyle(document.documentElement);
    const top = cs.getPropertyValue('--ax-texture').trim();
    const on = kind !== 'none' && top !== '' && top !== 'none';
    box.classList.toggle('ax-on', on);
    if (!on) { stop(); return; }
    if (kind === 'picture') {
      if (shown !== attr) {
        const img = document.createElement('img');
        img.src = attr;
        img.alt = '';
        holder.replaceChildren(img);
        shown = attr;
        printUrl = () => attr;
      }
      return;
    }
    const lo = rgb(cs.getPropertyValue('--ax-bg')), hi = rgb(top);
    if (!lo || !hi) return;
    colors = [lo, hi];
    if (shown === null) {
      canvas = document.createElement('canvas');
      try { gl = (kind === 'folds' ? foldsGL : noiseGL)(canvas); } catch (err) { console.warn('alexplain: Textur ohne WebGL:', err.message); gl = null; canvas = document.createElement('canvas'); }
      if (gl) {
        box.classList.add('ax-live');
        holder.replaceChildren(canvas);
        printUrl = x => {
          stop();
          const [w, h] = [canvas.width, canvas.height];
          canvas.width = gl.printWidth; canvas.height = gl.printWidth * 9 / 16;
          drawAt(1920 / gl.printWidth, x);
          const url = canvas.toDataURL('image/png');
          canvas.width = w; canvas.height = h;
          return url;
        };
      }
      shown = 'gl';
    }
    if (gl) { if (!raf) frame(); return; }
    // Fallback: a still picture of the noise, drifting by CSS.
    const key = lo + '/' + hi;
    if (shown === key) return;
    const W = 1152, H = 648;
    canvas.width = W; canvas.height = H;
    canvas.getContext('2d').putImageData(new ImageData(noiseTexture(W, H, { levels: levelsBetween(lo, hi, 3) }), W, H), 0, 0);
    holder.replaceChildren(canvas);
    shown = key;
    let data = null;
    printUrl = () => (data ??= canvas.toDataURL('image/png'));
  }

  return {
    update,
    // The camera pose, for the parallax.
    setPose(pose) { camX = pose.x; },
    // For print: the picture at camera x as a URL, null when the theme has none.
    printUrl: x => (box.classList.contains('ax-on') ? printUrl(x) : null),
    // Print shows still pictures, no need to keep drawing.
    pause: stop,
    resume() { if (gl && box.classList.contains('ax-on') && !raf) frame(); },
    // A picture has to be loaded before export.
    ready: () => holder.querySelector('img')?.decode().catch(() => {}),
  };
}
