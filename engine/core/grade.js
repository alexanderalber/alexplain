// Colour grading of pictures toward the palette of the theme. DOM-free.
//
// Ported from the palette transfer of color-grading.html on alber.me (same
// author): OKLab (Ottosson 2020), three modes, and every mode is a pure
// colour-to-colour function, so it is baked once into a 33^3 lattice and the
// picture only goes through a trilinear lookup.
//   cluster    soft pull toward the nearest palette colours; colours far from
//              all of them barely move, lightness only at quarter weight.
//   global     Reinhard in OKLab: mean and spread of the picture move to those
//              of the palette. Smooth, changes the overall mood.
//   transport  sliced optimal transport: the colour distribution of the
//              picture moves onto the palette (by share). The strongest.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = v => clamp(v, 0, 1);
const toLinear = u => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const toGamma = u => (u <= 0.0031308 ? 12.92 * u : 1.055 * Math.max(u, 0) ** (1 / 2.4) - 0.055);

// sRGB in [0, 1] -> OKLab. The matrices are exact, do not retype them.
export function rgbToLab(r, g, b, out = [0, 0, 0]) {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  out[0] = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  out[1] = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  return out;
}

// OKLab -> sRGB in [0, 1]. Clamping is required: the sRGB gamut is not
// convex in OKLab, a colour pulled around there can land just outside.
export function labToRgb(L, a, b, out = [0, 0, 0]) {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  out[0] = clamp01(toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s));
  out[1] = clamp01(toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s));
  out[2] = clamp01(toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s));
  return out;
}

export function hexToRgb(hex) {
  let m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) {
    const s = /^#?([0-9a-f]{3})$/i.exec(String(hex).trim());
    if (!s) return null;
    m = [0, s[1].replace(/./g, c => c + c)];
  }
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// "#ffffff 3, #22262b 2, #0f8f80" -> [{hex, share, lab}], shares normalised,
// a missing share counts 1. Null if nothing usable is in it.
export function parsePalette(text) {
  const out = [];
  for (const part of String(text || '').split(',')) {
    const [hex, share] = part.trim().split(/\s+/);
    const rgb = hex && hexToRgb(hex);
    if (!rgb) continue;
    const w = share === undefined ? 1 : Number(share);
    if (!(w > 0)) continue;
    out.push({ hex, share: w, lab: rgbToLab(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255) });
  }
  if (!out.length) return null;
  const sum = out.reduce((s, e) => s + e.share, 0);
  for (const e of out) e.share /= sum;
  return out;
}

export const GRADE_MODES = ['cluster', 'global', 'transport'];

// The grade attribute: "" (defaults), "0.6", "transport", "transport 0.6".
// Null when the attribute says nothing sensible.
export function parseGrade(text, defaults = { mode: 'cluster', strength: 1 }) {
  const spec = { ...defaults };
  for (const w of String(text ?? '').trim().split(/\s+/).filter(Boolean)) {
    if (GRADE_MODES.includes(w)) spec.mode = w;
    else if (/^\d*\.?\d+$/.test(w)) spec.strength = clamp(Number(w), 0, 1);
    else return null;
  }
  return spec;
}

// Every stride-th opaque pixel of an RGBA buffer as OKLab triples.
export function sampleLab(rgba, maxN = 20000) {
  const px = rgba.length / 4;
  const stride = Math.max(1, Math.ceil(px / maxN));
  const out = new Float64Array(Math.ceil(px / stride) * 3);
  const lab = [0, 0, 0];
  let n = 0;
  for (let p = 0; p < px; p += stride) {
    const i = p * 4;
    if (rgba[i + 3] < 128) continue;
    rgbToLab(rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255, lab);
    out.set(lab, n * 3);
    n++;
  }
  return out.subarray(0, n * 3);
}

function stats(sample) {
  const n = Math.max(1, sample.length / 3);
  const mean = [0, 0, 0], sq = [0, 0, 0];
  for (let i = 0; i < sample.length; i += 3) for (let k = 0; k < 3; k++) mean[k] += sample[i + k] / n;
  for (let i = 0; i < sample.length; i += 3) for (let k = 0; k < 3; k++) sq[k] += (sample[i + k] - mean[k]) ** 2 / n;
  return { mean, std: sq.map(Math.sqrt) };
}

// Share-weighted, with a floor so a two-colour palette has some spread.
function paletteStats(palette) {
  const mean = [0, 0, 0], sq = [0, 0, 0];
  for (const e of palette) for (let k = 0; k < 3; k++) mean[k] += e.share * e.lab[k];
  for (const e of palette) for (let k = 0; k < 3; k++) sq[k] += e.share * (e.lab[k] - mean[k]) ** 2;
  return { mean, std: sq.map(v => Math.max(0.02, Math.sqrt(v))) };
}

// Seeded PRNG, so a picture grades the same on every load.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = rnd => Math.sqrt(-2 * Math.log(Math.max(rnd(), 1e-12))) * Math.cos(2 * Math.PI * rnd());

// --- transport: a displacement field over OKLab ----------------------------
// L in [0, 1], a/b in [-R, R], N^3 cells, read back trilinearly.
const N = 17, R = 0.32;
const OT_MAX = 6000, OT_ITER = 64, OT_STEP = 0.35, OT_SIGMA = 0.04;

function fieldAt(F, L, a, b, out) {
  const n1 = N - 1;
  const x = clamp01(L) * n1, y = clamp((a + R) / (2 * R), 0, 1) * n1, z = clamp((b + R) / (2 * R), 0, 1) * n1;
  const x0 = Math.min(x | 0, n1 - 1), y0 = Math.min(y | 0, n1 - 1), z0 = Math.min(z | 0, n1 - 1);
  const fx = x - x0, fy = y - y0, fz = z - z0;
  const i = ((z0 * N + y0) * N + x0) * 3, ix = 3, iy = N * 3, iz = N * N * 3;
  for (let c = 0; c < 3; c++) {
    const c00 = F[i + c] + (F[i + ix + c] - F[i + c]) * fx;
    const c10 = F[i + iy + c] + (F[i + iy + ix + c] - F[i + iy + c]) * fx;
    const c01 = F[i + iz + c] + (F[i + iz + ix + c] - F[i + iz + c]) * fx;
    const c11 = F[i + iz + iy + c] + (F[i + iz + iy + ix + c] - F[i + iz + iy + c]) * fx;
    const c0 = c00 + (c10 - c00) * fy, c1 = c01 + (c11 - c01) * fy;
    out[c] = c0 + (c1 - c0) * fz;
  }
  return out;
}

// Sliced optimal transport against a Gaussian cloud per palette colour
// (mass = share; bare points would quantise hard), then the displacements
// are splatted onto the grid, faded to zero where the picture has no
// colours, and smoothed once per axis against grain.
function transportField(sample, palette, rnd) {
  const total = sample.length / 3 | 0;
  const stride = Math.max(1, Math.ceil(total / OT_MAX));
  const n = Math.ceil(total / stride);
  const src = new Float64Array(n * 3);
  for (let p = 0, i = 0; p < total; p += stride, i++) src.set(sample.subarray(p * 3, p * 3 + 3), i * 3);
  const pts = src.slice(), tgt = new Float64Array(n * 3);
  let t = 0;
  palette.forEach((e, j) => {
    const cnt = j === palette.length - 1 ? n - t : Math.round(e.share * n);
    for (let q = 0; q < cnt && t < n; q++, t++) for (let k = 0; k < 3; k++) tgt[t * 3 + k] = e.lab[k] + gauss(rnd) * OT_SIGMA;
  });
  const pS = new Float64Array(n), pT = new Float64Array(n);
  const oS = new Uint32Array(n), oT = new Uint32Array(n);
  for (let it = 0; it < OT_ITER; it++) {
    let dx = gauss(rnd), dy = gauss(rnd), dz = gauss(rnd);
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    for (let i = 0; i < n; i++) {
      pS[i] = pts[i * 3] * dx + pts[i * 3 + 1] * dy + pts[i * 3 + 2] * dz;
      pT[i] = tgt[i * 3] * dx + tgt[i * 3 + 1] * dy + tgt[i * 3 + 2] * dz;
      oS[i] = i; oT[i] = i;
    }
    oS.sort((a, b) => pS[a] - pS[b]); oT.sort((a, b) => pT[a] - pT[b]);
    for (let i = 0; i < n; i++) {
      const s = oS[i], d = (pT[oT[i]] - pS[s]) * OT_STEP;
      pts[s * 3] += d * dx; pts[s * 3 + 1] += d * dy; pts[s * 3 + 2] += d * dz;
    }
  }

  const n1 = N - 1;
  const F = new Float32Array(N * N * N * 3), W = new Float32Array(N * N * N);
  for (let i = 0; i < n; i++) {
    const gx = clamp01(src[i * 3]) * n1;
    const gy = clamp((src[i * 3 + 1] + R) / (2 * R), 0, 1) * n1;
    const gz = clamp((src[i * 3 + 2] + R) / (2 * R), 0, 1) * n1;
    const d = [0, 1, 2].map(k => pts[i * 3 + k] - src[i * 3 + k]);
    for (let z = Math.max(0, Math.ceil(gz - 2)); z <= Math.min(n1, Math.floor(gz + 2)); z++)
      for (let y = Math.max(0, Math.ceil(gy - 2)); y <= Math.min(n1, Math.floor(gy + 2)); y++)
        for (let x = Math.max(0, Math.ceil(gx - 2)); x <= Math.min(n1, Math.floor(gx + 2)); x++) {
          const r2 = (x - gx) ** 2 + (y - gy) ** 2 + (z - gz) ** 2;
          if (r2 > 4) continue;
          const w = Math.exp(-r2 / 2), m = (z * N + y) * N + x;
          W[m] += w;
          for (let k = 0; k < 3; k++) F[m * 3 + k] += w * d[k];
        }
  }
  // Mean displacement, faded out below about three samples' worth of weight.
  for (let m = 0; m < W.length; m++) for (let k = 0; k < 3; k++) F[m * 3 + k] /= W[m] + 3;
  for (const stride of [1, N, N * N]) smooth(F, stride);
  return F;
}

function smooth(F, stride) {
  const out = new Float32Array(F.length);
  for (let m = 0; m < N * N * N; m++) {
    const pos = ((m / stride) | 0) % N;
    const mm = pos > 0 ? m - stride : m, mp = pos < N - 1 ? m + stride : m;
    for (let c = 0; c < 3; c++) out[m * 3 + c] = 0.25 * F[mm * 3 + c] + 0.5 * F[m * 3 + c] + 0.25 * F[mp * 3 + c];
  }
  F.set(out);
}

// --- the grade ---------------------------------------------------------------
const TAU = 0.12, RHO = 0.25;

// A pure function (r, g, b in [0, 1], out) -> out for one picture, one
// palette and one spec. sample: sampleLab() of the picture (global and
// transport need it, cluster does not).
export function makeGrade(sample, palette, spec) {
  const s = spec.strength;
  const lab = [0, 0, 0], d = [0, 0, 0];
  let pull;
  if (!palette?.length || !(s > 0)) return (r, g, b, out = [0, 0, 0]) => { out[0] = r; out[1] = g; out[2] = b; return out; };
  if (spec.mode === 'global') {
    const im = stats(sample), pm = paletteStats(palette);
    const sc = [0, 1, 2].map(k => clamp(pm.std[k] / Math.max(im.std[k], 1e-4), 0.5, 2));
    pull = () => { for (let k = 0; k < 3; k++) lab[k] += s * (pm.mean[k] + sc[k] * (lab[k] - im.mean[k]) - lab[k]); };
  } else if (spec.mode === 'transport') {
    const F = transportField(sample, palette, mulberry32(0xC0FFEE));
    pull = () => { fieldAt(F, lab[0], lab[1], lab[2], d); for (let k = 0; k < 3; k++) lab[k] += s * d[k]; };
  } else {
    const inv = 1 / (2 * TAU * TAU), invR = 1 / (2 * RHO * RHO);
    pull = () => {
      let best = Infinity, sw = 0, ml = 0, ma = 0, mb = 0;
      for (const e of palette) {
        const d2 = (lab[0] - e.lab[0]) ** 2 + (lab[1] - e.lab[1]) ** 2 + (lab[2] - e.lab[2]) ** 2;
        if (d2 < best) best = d2;
        const w = e.share * Math.exp(-d2 * inv);
        sw += w; ml += w * e.lab[0]; ma += w * e.lab[1]; mb += w * e.lab[2];
      }
      if (sw < 1e-12) return;
      const f = Math.exp(-best * invR) * s;
      lab[0] += f * 0.25 * (ml / sw - lab[0]);
      lab[1] += f * (ma / sw - lab[1]);
      lab[2] += f * (mb / sw - lab[2]);
    };
  }
  return (r, g, b, out = [0, 0, 0]) => {
    rgbToLab(r, g, b, lab);
    pull();
    return labToRgb(lab[0], lab[1], lab[2], out);
  };
}

// The grade baked into size^3 RGB entries, red fastest.
export function buildLattice(grade, size = 33) {
  const n1 = size - 1, lat = new Float32Array(size ** 3 * 3), out = [0, 0, 0];
  let i = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        grade(r / n1, g / n1, b / n1, out);
        lat[i++] = out[0]; lat[i++] = out[1]; lat[i++] = out[2];
      }
  return lat;
}

// Trilinear lookup over RGBA buffers (Uint8ClampedArray, dst may be src);
// alpha passes through.
export function applyLattice(lat, size, src, dst = src) {
  const n1 = size - 1, s2 = size * size;
  for (let i = 0; i < src.length; i += 4) {
    const r = src[i] / 255 * n1, g = src[i + 1] / 255 * n1, b = src[i + 2] / 255 * n1;
    const r0 = Math.min(r | 0, n1 - 1), g0 = Math.min(g | 0, n1 - 1), b0 = Math.min(b | 0, n1 - 1);
    const fr = r - r0, fg = g - g0, fb = b - b0;
    const i000 = (r0 + size * (g0 + size * b0)) * 3, i010 = i000 + size * 3, i001 = i000 + s2 * 3, i011 = i001 + size * 3;
    const a = src[i + 3];
    for (let c = 0; c < 3; c++) {
      const c00 = lat[i000 + c] + (lat[i000 + 3 + c] - lat[i000 + c]) * fr;
      const c10 = lat[i010 + c] + (lat[i010 + 3 + c] - lat[i010 + c]) * fr;
      const c01 = lat[i001 + c] + (lat[i001 + 3 + c] - lat[i001 + c]) * fr;
      const c11 = lat[i011 + c] + (lat[i011 + 3 + c] - lat[i011 + c]) * fr;
      const c0 = c00 + (c10 - c00) * fg, c1 = c01 + (c11 - c01) * fg;
      dst[i + c] = (c0 + (c1 - c0) * fb) * 255;   // a clamped array rounds itself
    }
    dst[i + 3] = a;
  }
  return dst;
}
