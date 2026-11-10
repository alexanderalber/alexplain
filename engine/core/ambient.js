// <img ambient>: the picture's colours spill softly into the slide background
// around it, each side in the colours of the nearest picture edge, strongest
// at the edge and gone after `spread` slide pixels. DOM-free; engine/ambient.js
// measures the picture, samples a small copy of it and paints the result.
//
// The glow is a small bitmap (one pixel per `cell` slide pixels) that covers
// the picture plus `spread` on every side; CSS stretches it. Every glow pixel
// takes the colour of the nearest point of the picture rectangle, read from a
// blurred thumbnail, so the sides carry the colours along their edge and the
// corners those of the corner. That colour field is blurred once more (no
// kinks at the corners), then lightened toward the background where the theme
// asks for it (--ax-ambient-lift: on white a dark glow would read as dirt) and
// given an alpha that falls off with the distance from the picture and fades
// to zero at the slide edge, so no neighbouring slide and no bleed strip ever
// shows a cut-off glow.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ambient="" -> 1, ambient="0.4" -> 0.4, anything else (out of 0..1, text) -> null.
export function parseAmbient(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (s === '') return 1;
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const v = Number(s);
  return v >= 0 && v <= 1 ? v : null;
}

// The rectangle the picture is drawn into inside its element box, for
// object-fit contain (and scale-down, none treated as contain), centred as
// with the default object-position. fill and cover paint the whole box.
export function pictureRect(box, naturalW, naturalH, fit = 'fill') {
  if (!(naturalW > 0 && naturalH > 0) || !/^(contain|scale-down|none)$/.test(fit)) return { ...box };
  let k = Math.min(box.w / naturalW, box.h / naturalH);
  if (fit !== 'contain') k = Math.min(k, 1);
  const w = naturalW * k, h = naturalH * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

// Separable box blur, three passes (close to a Gaussian), edges clamped.
// planes: Float32Arrays of w*h, blurred in place. r: radius in pixels.
export function blurPlanes(planes, w, h, r) {
  r = Math.round(r);
  if (r < 1) return planes;
  const n = Math.max(w, h), tmp = new Float32Array(n), win = 2 * r + 1;
  const pass = (p, len, count, stride, step) => {
    for (let c = 0; c < count; c++) {
      const base = c * stride;
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += p[base + clamp(k, 0, len - 1) * step];
      for (let i = 0; i < len; i++) {
        tmp[i] = acc / win;
        acc += p[base + Math.min(i + r + 1, len - 1) * step] - p[base + Math.max(i - r, 0) * step];
      }
      for (let i = 0; i < len; i++) p[base + i * step] = tmp[i];
    }
  };
  for (const p of planes) {
    for (let k = 0; k < 3; k++) {
      pass(p, w, h, w, 1);   // rows
      pass(p, h, w, 1, w);   // columns
    }
  }
  return planes;
}

// The glow bitmap.
//   pixels, pw, ph   thumbnail of the picture (RGBA, 0..255), any small size
//   rect             the picture in slide pixels {x, y, w, h}
//   slide            slide size {w, h} (1920 x 1080)
//   spread, blur     slide pixels: reach of the glow, smoothing of its colours
//   cell             slide pixels per glow pixel
//   strength         alpha right at the picture edge (theme value times the attribute)
//   saturate         1 = as in the picture
//   lift             0..1: colours moved toward the lightness of bg
//   bg               [r, g, b] 0..255, the slide background
// Returns { data (RGBA, not premultiplied), width, height, box } where box is
// the area the bitmap covers in slide pixels (rect grown by spread).
export function ambientField({ pixels, pw, ph, rect, slide = { w: 1920, h: 1080 }, spread = 320, blur = 120,
  cell = 8, strength = 0.5, saturate = 1, lift = 0, bg = [0, 0, 0], fade = 0.45 }) {
  const S = Math.max(0, spread);
  const box = { x: rect.x - S, y: rect.y - S, w: rect.w + 2 * S, h: rect.h + 2 * S };
  const width = Math.max(2, Math.ceil(box.w / cell)), height = Math.max(2, Math.ceil(box.h / cell));
  const cx = box.w / width, cy = box.h / height;

  // Thumbnail as premultiplied planes, blurred along the edges.
  const n = pw * ph;
  const tr = new Float32Array(n), tg = new Float32Array(n), tb = new Float32Array(n), ta = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = pixels[4 * i + 3] / 255;
    tr[i] = pixels[4 * i] / 255 * a; tg[i] = pixels[4 * i + 1] / 255 * a; tb[i] = pixels[4 * i + 2] / 255 * a; ta[i] = a;
  }
  blurPlanes([tr, tg, tb, ta], pw, ph, Math.max(1, (blur / 2) * pw / Math.max(1, rect.w)));
  const sample = (plane, u, v) => {   // bilinear, u, v in thumbnail pixels
    const x = clamp(u - 0.5, 0, pw - 1), y = clamp(v - 0.5, 0, ph - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, pw - 1), y1 = Math.min(y0 + 1, ph - 1);
    const fx = x - x0, fy = y - y0;
    const top = plane[y0 * pw + x0] * (1 - fx) + plane[y0 * pw + x1] * fx;
    const bot = plane[y1 * pw + x0] * (1 - fx) + plane[y1 * pw + x1] * fx;
    return top * (1 - fy) + bot * fy;
  };

  // Colour field: each glow pixel reads the nearest point of the picture.
  const m = width * height;
  const fr = new Float32Array(m), fg = new Float32Array(m), fb = new Float32Array(m), fa = new Float32Array(m);
  const dist = new Float32Array(m), edge = new Float32Array(m);
  for (let j = 0; j < height; j++) {
    const y = box.y + (j + 0.5) * cy;
    for (let i = 0; i < width; i++) {
      const x = box.x + (i + 0.5) * cx, k = j * width + i;
      const qx = clamp(x, rect.x, rect.x + rect.w), qy = clamp(y, rect.y, rect.y + rect.h);
      const u = (qx - rect.x) / Math.max(1e-6, rect.w) * pw, v = (qy - rect.y) / Math.max(1e-6, rect.h) * ph;
      fr[k] = sample(tr, u, v); fg[k] = sample(tg, u, v); fb[k] = sample(tb, u, v); fa[k] = sample(ta, u, v);
      dist[k] = Math.hypot(x - qx, y - qy);
      edge[k] = Math.min(x, y, slide.w - x, slide.h - y);
    }
  }
  blurPlanes([fr, fg, fb, fa], width, height, blur / 2 / Math.max(cx, cy));

  const L = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const bgL = L(bg[0] / 255, bg[1] / 255, bg[2] / 255);
  const band = Math.max(1, fade * S);
  const data = new Uint8ClampedArray(4 * m);
  for (let k = 0; k < m; k++) {
    const a = fa[k];
    let r = 0, g = 0, b = 0;
    if (a > 1e-4) { r = fr[k] / a; g = fg[k] / a; b = fb[k] / a; }
    const l = L(r, g, b);
    r = l + (r - l) * saturate; g = l + (g - l) * saturate; b = l + (b - l) * saturate;
    const shift = lift * (bgL - l);
    r += shift; g += shift; b += shift;
    const t = S > 0 ? dist[k] / S : 1;
    const fall = t >= 1 ? 0 : (1 - t) * (1 - t);
    const alpha = strength * a * fall * smoothstep(0, band, edge[k]);
    // A tiny ordered dither against banding of the long, faint ramps.
    const d = (((k * 7919) % 16) / 16 - 0.5);
    data[4 * k] = clamp(r, 0, 1) * 255 + d;
    data[4 * k + 1] = clamp(g, 0, 1) * 255 + d;
    data[4 * k + 2] = clamp(b, 0, 1) * 255 + d;
    data[4 * k + 3] = alpha > 0 ? alpha * 255 + d : 0;
  }
  return { data, width, height, box };
}
