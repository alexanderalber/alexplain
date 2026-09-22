// Textured background for themes that set --ax-texture (dark), behind
// everything. Two kinds:
//   - generated noise (default): 3D gradient noise in flat levels from --ax-bg
//     up to --ax-texture, drawn by WebGL every frame. It shifts left with the
//     camera (parallax, TEXTURE_PARALLAX) and moves slowly through its third
//     dimension, so the pattern changes without visibly sliding.
//     Without WebGL2 a still picture of the CPU noise (core/texture.js) with
//     the CSS drift takes its place.
//   - <deck texture="assets/x.jpg">: a picture that drifts slowly (CSS).
import { noiseTexture, levelsBetween } from './core/texture.js';
import { parseColor } from './core/morph.js';

const TEXTURE_PARALLAX = 0.08;   // noise moves this fraction of the camera travel
const Z_SPEED = 0.025;           // noise units per second through the third dimension
const FEATURE = 600;             // slide px per noise unit (size of the coarse blobs)
const RES = 0.5;                 // canvas pixels per screen pixel; the edges are soft anyway
const SHARES = [0.45, 0.8];      // area below the two level boundaries

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `#version 300 es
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

function noiseGL(canvas) {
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
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = n => gl.getUniformLocation(prog, n);
  const U = { res: u('uRes'), unit: u('uUnit'), off: u('uOff'), lo: u('uLo'), hi: u('uHi'), cut: u('uCut'), raw: u('uRaw') };

  function draw({ unit, x, z, lo, hi, cut, raw = false }) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(U.res, canvas.width, canvas.height);
    gl.uniform1f(U.unit, unit);
    gl.uniform3f(U.off, x, 0, z);
    gl.uniform3f(U.lo, ...lo.map(c => c / 255));
    gl.uniform3f(U.hi, ...hi.map(c => c / 255));
    gl.uniform2f(U.cut, ...cut);
    gl.uniform1i(U.raw, raw ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // The level boundaries as quantiles of the noise values, measured once on
  // the GPU so the shader is the only copy of the noise.
  function calibrate(unit, z) {
    draw({ unit, x: 0, z, lo: [0, 0, 0], hi: [0, 0, 0], cut: [0, 0], raw: true });
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const v = [];
    for (let i = 0; i < px.length; i += 4 * 7) v.push(px[i] / 255 * 2 - 1);
    v.sort((a, b) => a - b);
    return SHARES.map(q => v[Math.min(v.length - 1, (q * v.length) | 0)]);
  }
  return { draw, calibrate };
}

export function setupTexture(deck) {
  const src = deck.getAttribute('texture');
  const box = document.createElement('div');
  box.className = 'ax-texture';
  box.innerHTML = '<div><div></div></div>';
  deck.prepend(box);
  const holder = box.firstChild.firstChild;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = null;              // key of what is in the holder
  let printUrl = () => null;     // picture for print, per camera x
  let gl = null, canvas = null, colors = null, cut = null;
  let camX = 0, raf = 0;
  const t0 = performance.now();
  const z = () => (reduced ? 0 : (performance.now() - t0) / 1000 * Z_SPEED);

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
  function frame() {
    raf = requestAnimationFrame(frame);
    gl.draw({ unit: unit(), x: camX * TEXTURE_PARALLAX, z: z(), lo: colors[0], hi: colors[1], cut });
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  // Call after every theme switch.
  function update() {
    const cs = getComputedStyle(document.documentElement);
    const top = cs.getPropertyValue('--ax-texture').trim();
    const on = top !== '' && top !== 'none';
    box.classList.toggle('ax-on', on);
    if (!on) { stop(); return; }
    if (src) {
      if (shown !== src) {
        const img = document.createElement('img');
        img.src = src;
        img.alt = '';
        holder.replaceChildren(img);
        shown = src;
        printUrl = () => src;
      }
      return;
    }
    const lo = rgb(cs.getPropertyValue('--ax-bg')), hi = rgb(top);
    if (!lo || !hi) return;
    colors = [lo, hi];
    if (shown === null) {
      canvas = document.createElement('canvas');
      try { gl = noiseGL(canvas); } catch (err) { console.warn('alexplain: Textur ohne WebGL:', err.message); gl = null; canvas = document.createElement('canvas'); }
      if (gl) {
        box.classList.add('ax-live');
        holder.replaceChildren(canvas);
        cut = gl.calibrate(unit(), 0);
        printUrl = x => {
          stop();
          const [w, h] = [canvas.width, canvas.height];
          canvas.width = 960; canvas.height = 540;
          gl.draw({ unit: 2, x: x * TEXTURE_PARALLAX, z: z(), lo: colors[0], hi: colors[1], cut });
          const url = canvas.toDataURL('image/png');
          canvas.width = w; canvas.height = h;
          return url;
        };
      }
      shown = 'noise';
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
    // The camera pose, for the parallax of the noise.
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
