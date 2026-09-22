// Stand-in for a textured background picture: Perlin noise (fbm), quantised
// to a few flat levels between two colours. DOM-free, deterministic per seed.

// Classic 2D gradient noise, roughly in [-0.7, 0.7].
function perlin(seed) {
  const p = new Uint8Array(512);
  let a = seed >>> 0;
  const rnd = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
  const perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const grad = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y);
    x -= X; y -= Y;
    const xi = X & 255, yi = Y & 255, u = fade(x), v = fade(y);
    const aa = p[p[xi] + yi], ab = p[p[xi] + yi + 1], ba = p[p[xi + 1] + yi], bb = p[p[xi + 1] + yi + 1];
    const l1 = grad(aa, x, y) + u * (grad(ba, x - 1, y) - grad(aa, x, y));
    const l2 = grad(ab, x, y - 1) + u * (grad(bb, x - 1, y - 1) - grad(ab, x, y - 1));
    return l1 + v * (l2 - l1);
  };
}

// Level boundaries at these fractions of the area: the darkest level covers
// the first 45 %, and so on. Only the first levels.length - 1 are used.
const SHARES = [0.45, 0.8, 0.93];

// RGBA pixels (w x h) of the texture. levels: 2 to 4 [r, g, b], darkest
// first. scale: size of the coarsest features in pixels. Level edges are
// softened over about a pixel, so the picture can be scaled up smoothly.
export function noiseTexture(w, h, { levels, seed = 7, scale = Math.max(w, h) / 3, octaves = 4 } = {}) {
  const noise = perlin(seed);
  const v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, amp = 1, f = 1 / scale;
      for (let o = 0; o < octaves; o++, amp *= 0.5, f *= 2) sum += amp * noise(x * f + o * 17.3, y * f - o * 9.1);
      v[y * w + x] = sum;
    }
  }
  const sorted = v.filter((_, i) => i % 7 === 0).sort();
  const cuts = SHARES.slice(0, levels.length - 1).map(q => sorted[Math.min(sorted.length - 1, (q * sorted.length) | 0)]);
  // Softening: a fixed width in noise units, about one pixel at the typical slope.
  const eps = 1.2 / scale;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < v.length; i++) {
    let lv = 0;
    for (let k = 0; k < cuts.length; k++) {
      const t = (v[i] - cuts[k]) / eps + 0.5;
      lv += t <= 0 ? 0 : t >= 1 ? 1 : t;
    }
    const k0 = Math.min(levels.length - 2, lv | 0), f = lv - k0;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = levels[k0][c] + (levels[k0 + 1][c] - levels[k0][c]) * f;
    out[i * 4 + 3] = 255;
  }
  return out;
}

// n evenly spaced levels between two colours ([r, g, b]), both ends included.
export function levelsBetween(lo, hi, n = 3) {
  return Array.from({ length: n }, (_, k) => lo.map((c, j) => Math.round(c + (hi[j] - c) * k / (n - 1))));
}
