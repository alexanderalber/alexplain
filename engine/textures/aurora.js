// Texture kind aurora for alexplain (engine/texture.js loads it when a skin
// or a deck names "kind aurora"; the aurora skin does): a lake at night, the
// polar light low over a far shore and reflected in the water. The kind
// paints the colour itself (paint), not a relief through the ramp: sky and
// water from the ramp (shadow, base, mid), the light in fixed colours by
// height (oxygen green low, violet higher, a faint red at the top), at full
// strength on accent and 60 % on neutral. Hills, shore, stars and the ground
// fog are the skin's, drawn in CSS over it (overlay 1).
// The light is the curtain the aurora skin drew as an SVG mask (feTurbulence)
// until 0.62.0, ported: three layers (fine rays, broad rays, the reflection
// in the water), each fractal noise stretched upward, cut by a height
// envelope and bent along a hem fold (the arrays below, taken from that
// mask; a tile of 2600 px). The noise is 3D here: with motion the rays and
// lit patches build up and fade (evolve), the whole drifts to the right
// (drift, slide px a second) and the folds slowly change shape (reshape).
// At time 0 it is the still picture, the folds exactly as before.
// Generated from the old mask by a script outside the repository; edit the
// GLSL by hand, the arrays only by regenerating.
export default {
  // Parameters of its own (they join the engine's SCENE), at motion 1.
  params: {
    drift: 9,           // how fast the light drifts to the right (slide px a second)
    evolve: 0.06,       // how fast rays and lit patches change (noise cells a second)
    reshape: 1,         // how far the hem folds change shape over time, 0 for fixed folds
  },
  // Its values of the engine's parameters: a straight edge (the hills and the
  // shore in CSS over it have one).
  defaults: { angle: 0, gridY: 0, bulge: 0, edgeShadow: 0 },
  uses: ['drift', 'evolve', 'reshape'],
  // glsl defines vec3 paint_aurora(vec2 w, int k): the colour at world px w
  // on a window of ramp k (0 accent, 1 neutral).
  paint: true,
  glsl: `
const float aurora_G0[261] = float[261](163.0, 160.0, 158.0, 157.0, 155.0, 155.0, 154.0, 154.0, 155.0, 156.0, 158.0, 159.0, 162.0, 164.0, 166.0, 169.0, 172.0, 175.0, 177.0, 180.0, 183.0, 186.0, 188.0, 191.0, 194.0, 196.0, 199.0, 202.0, 204.0, 207.0, 210.0, 213.0, 216.0, 219.0, 222.0, 226.0, 229.0, 232.0, 235.0, 238.0, 241.0, 244.0, 246.0, 248.0, 249.0, 250.0, 250.0, 250.0, 249.0, 247.0, 245.0, 242.0, 238.0, 234.0, 229.0, 224.0, 218.0, 212.0, 206.0, 200.0, 194.0, 187.0, 181.0, 175.0, 169.0, 164.0, 159.0, 154.0, 150.0, 146.0, 142.0, 139.0, 136.0, 134.0, 131.0, 129.0, 127.0, 125.0, 123.0, 120.0, 118.0, 115.0, 111.0, 108.0, 104.0, 99.0, 95.0, 90.0, 84.0, 79.0, 73.0, 67.0, 61.0, 55.0, 49.0, 43.0, 37.0, 32.0, 27.0, 22.0, 18.0, 14.0, 11.0, 8.0, 6.0, 4.0, 2.0, 1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 2.0, 3.0, 4.0, 5.0, 7.0, 8.0, 10.0, 12.0, 14.0, 16.0, 19.0, 21.0, 24.0, 28.0, 32.0, 36.0, 40.0, 45.0, 51.0, 56.0, 62.0, 68.0, 74.0, 80.0, 87.0, 93.0, 99.0, 105.0, 110.0, 115.0, 119.0, 123.0, 126.0, 129.0, 130.0, 131.0, 132.0, 131.0, 130.0, 129.0, 126.0, 124.0, 121.0, 117.0, 114.0, 110.0, 106.0, 103.0, 99.0, 96.0, 93.0, 90.0, 88.0, 87.0, 86.0, 85.0, 85.0, 85.0, 85.0, 86.0, 88.0, 89.0, 91.0, 92.0, 94.0, 95.0, 97.0, 98.0, 100.0, 101.0, 102.0, 103.0, 103.0, 103.0, 104.0, 104.0, 104.0, 104.0, 104.0, 104.0, 104.0, 104.0, 105.0, 106.0, 106.0, 107.0, 108.0, 110.0, 111.0, 113.0, 115.0, 116.0, 118.0, 120.0, 121.0, 123.0, 124.0, 125.0, 126.0, 127.0, 128.0, 128.0, 128.0, 128.0, 128.0, 128.0, 128.0, 128.0, 128.0, 129.0, 129.0, 130.0, 131.0, 133.0, 135.0, 137.0, 140.0, 143.0, 147.0, 150.0, 155.0, 159.0, 163.0, 168.0, 172.0, 177.0, 181.0, 185.0, 188.0, 191.0, 193.0, 195.0, 197.0, 197.0, 197.0, 197.0, 195.0, 194.0, 191.0, 189.0, 186.0, 183.0, 179.0, 176.0, 172.0, 169.0, 166.0, 163.0);
const float aurora_VY0[34] = float[34](0.0, 668.0, 677.9, 687.5, 696.8, 706.0, 714.7, 723.4, 731.6, 739.6, 747.3, 754.7, 761.7, 768.5, 774.9, 781.1, 786.8, 792.2, 797.1, 801.7, 805.8, 809.5, 812.6, 815.2, 817.0, 818.0, 822.0, 828.0, 836.0, 836.0, 858.0, 888.0, 918.0, 958.0);
const float aurora_VV0[34] = float[34](0.0, 0.0, 1.0, 3.0, 5.0, 8.0, 10.0, 13.0, 17.0, 20.0, 24.0, 28.0, 32.0, 36.0, 41.0, 47.0, 52.0, 59.0, 66.0, 74.0, 82.0, 90.0, 98.0, 106.0, 112.0, 115.0, 49.0, 13.0, 2.0, 6.0, 0.0, 0.0, 0.0, 0.0);
const float aurora_G1[261] = float[261](246.0, 247.0, 248.0, 249.0, 250.0, 251.0, 251.0, 252.0, 252.0, 253.0, 253.0, 253.0, 253.0, 254.0, 254.0, 254.0, 254.0, 254.0, 254.0, 254.0, 254.0, 254.0, 253.0, 252.0, 251.0, 249.0, 248.0, 245.0, 243.0, 240.0, 236.0, 232.0, 228.0, 223.0, 218.0, 213.0, 208.0, 202.0, 196.0, 190.0, 184.0, 178.0, 172.0, 166.0, 160.0, 154.0, 148.0, 143.0, 137.0, 132.0, 127.0, 122.0, 117.0, 112.0, 108.0, 103.0, 98.0, 94.0, 89.0, 84.0, 80.0, 75.0, 70.0, 65.0, 60.0, 55.0, 51.0, 46.0, 41.0, 37.0, 32.0, 28.0, 24.0, 20.0, 17.0, 14.0, 12.0, 9.0, 7.0, 6.0, 5.0, 4.0, 4.0, 4.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 11.0, 12.0, 13.0, 14.0, 16.0, 17.0, 18.0, 19.0, 20.0, 20.0, 21.0, 22.0, 23.0, 23.0, 24.0, 25.0, 26.0, 27.0, 28.0, 30.0, 31.0, 33.0, 35.0, 37.0, 39.0, 42.0, 44.0, 46.0, 49.0, 51.0, 54.0, 56.0, 58.0, 60.0, 62.0, 63.0, 64.0, 66.0, 66.0, 67.0, 67.0, 68.0, 68.0, 68.0, 67.0, 67.0, 67.0, 67.0, 67.0, 67.0, 67.0, 67.0, 67.0, 68.0, 69.0, 70.0, 71.0, 73.0, 74.0, 76.0, 78.0, 80.0, 82.0, 84.0, 86.0, 88.0, 90.0, 91.0, 93.0, 95.0, 96.0, 97.0, 98.0, 99.0, 100.0, 101.0, 102.0, 103.0, 104.0, 104.0, 105.0, 107.0, 108.0, 109.0, 111.0, 112.0, 114.0, 117.0, 119.0, 121.0, 124.0, 127.0, 129.0, 132.0, 135.0, 138.0, 140.0, 143.0, 145.0, 148.0, 150.0, 151.0, 153.0, 154.0, 155.0, 156.0, 157.0, 157.0, 157.0, 157.0, 157.0, 157.0, 157.0, 157.0, 157.0, 158.0, 158.0, 158.0, 159.0, 160.0, 160.0, 161.0, 163.0, 164.0, 165.0, 167.0, 168.0, 170.0, 171.0, 173.0, 174.0, 175.0, 176.0, 178.0, 178.0, 179.0, 180.0, 180.0, 181.0, 181.0, 182.0, 182.0, 182.0, 183.0, 183.0, 184.0, 185.0, 186.0, 187.0, 189.0, 190.0, 192.0, 195.0, 197.0, 200.0, 203.0, 206.0, 209.0, 212.0, 216.0, 219.0, 222.0, 226.0, 229.0, 232.0, 235.0, 237.0, 240.0, 242.0, 244.0, 246.0);
const float aurora_VY1[34] = float[34](0.0, 360.0, 386.3, 412.0, 437.0, 461.2, 484.7, 507.6, 529.6, 550.9, 571.4, 591.2, 610.0, 628.0, 645.2, 661.4, 676.7, 691.0, 704.3, 716.5, 727.5, 737.2, 745.6, 752.5, 757.5, 760.0, 764.0, 770.0, 778.0, 778.0, 800.0, 830.0, 860.0, 860.0);
const float aurora_VV1[34] = float[34](0.0, 0.0, 0.0, 1.0, 2.0, 3.0, 4.0, 6.0, 8.0, 10.0, 12.0, 14.0, 16.0, 18.0, 20.0, 22.0, 25.0, 29.0, 34.0, 43.0, 58.0, 82.0, 118.0, 164.0, 212.0, 242.0, 103.0, 28.0, 19.0, 20.0, 12.0, 3.0, 0.0, 0.0);
const float aurora_G2[261] = float[261](63.0, 62.0, 61.0, 61.0, 60.0, 60.0, 59.0, 59.0, 59.0, 59.0, 59.0, 58.0, 58.0, 58.0, 58.0, 58.0, 58.0, 58.0, 58.0, 58.0, 58.0, 58.0, 58.0, 59.0, 60.0, 60.0, 61.0, 63.0, 64.0, 66.0, 68.0, 70.0, 72.0, 75.0, 77.0, 80.0, 83.0, 86.0, 90.0, 93.0, 96.0, 100.0, 103.0, 106.0, 110.0, 113.0, 116.0, 119.0, 122.0, 125.0, 128.0, 131.0, 133.0, 136.0, 138.0, 141.0, 144.0, 146.0, 149.0, 151.0, 154.0, 157.0, 159.0, 162.0, 164.0, 167.0, 170.0, 172.0, 175.0, 178.0, 180.0, 182.0, 184.0, 186.0, 188.0, 190.0, 191.0, 193.0, 194.0, 194.0, 195.0, 195.0, 195.0, 195.0, 195.0, 195.0, 194.0, 194.0, 193.0, 193.0, 192.0, 191.0, 190.0, 190.0, 189.0, 188.0, 188.0, 187.0, 187.0, 186.0, 186.0, 186.0, 185.0, 185.0, 184.0, 184.0, 183.0, 183.0, 182.0, 181.0, 180.0, 179.0, 178.0, 177.0, 176.0, 175.0, 173.0, 172.0, 171.0, 169.0, 168.0, 167.0, 166.0, 165.0, 164.0, 163.0, 162.0, 162.0, 161.0, 161.0, 161.0, 160.0, 160.0, 160.0, 161.0, 161.0, 161.0, 161.0, 161.0, 161.0, 161.0, 161.0, 161.0, 160.0, 160.0, 159.0, 158.0, 158.0, 157.0, 156.0, 155.0, 154.0, 153.0, 152.0, 150.0, 149.0, 148.0, 147.0, 146.0, 146.0, 145.0, 144.0, 144.0, 143.0, 142.0, 142.0, 142.0, 141.0, 141.0, 140.0, 140.0, 139.0, 138.0, 138.0, 137.0, 136.0, 135.0, 134.0, 132.0, 131.0, 129.0, 128.0, 126.0, 125.0, 123.0, 122.0, 120.0, 119.0, 118.0, 116.0, 115.0, 114.0, 114.0, 113.0, 112.0, 112.0, 111.0, 111.0, 111.0, 111.0, 111.0, 111.0, 111.0, 111.0, 111.0, 111.0, 111.0, 111.0, 110.0, 110.0, 109.0, 109.0, 108.0, 108.0, 107.0, 106.0, 105.0, 104.0, 103.0, 103.0, 102.0, 101.0, 101.0, 100.0, 99.0, 99.0, 99.0, 98.0, 98.0, 98.0, 98.0, 98.0, 97.0, 97.0, 97.0, 96.0, 96.0, 95.0, 95.0, 94.0, 93.0, 92.0, 91.0, 89.0, 88.0, 86.0, 84.0, 83.0, 81.0, 79.0, 77.0, 75.0, 73.0, 72.0, 70.0, 68.0, 67.0, 66.0, 65.0, 63.0, 63.0);
const float aurora_VY2[34] = float[34](0.0, 853.0, 858.6, 864.1, 880.6, 894.9, 894.9, 897.0, 900.4, 902.6, 904.0, 906.8, 910.5, 915.1, 920.5, 926.5, 933.2, 940.6, 948.3, 956.8, 965.7, 975.1, 985.1, 995.4, 1006.3, 1017.6, 1029.3, 1041.4, 1054.0, 1066.9, 1080.3, 1094.0, 1108.1, 1122.6);
const float aurora_VV2[34] = float[34](0.0, 0.0, 0.0, 0.0, 0.0, 6.0, 3.0, 15.0, 54.0, 128.0, 112.0, 86.0, 62.0, 43.0, 31.0, 23.0, 18.0, 15.0, 13.0, 12.0, 10.0, 9.0, 8.0, 7.0, 6.0, 5.0, 4.0, 3.0, 2.0, 2.0, 1.0, 0.0, 0.0, 0.0);
vec3 aurora_g3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
// 3D gradient noise, about -1 to 1.
float aurora_gn(vec3 p) {
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(dot(aurora_g3(i), f), dot(aurora_g3(i + vec3(1, 0, 0)), f - vec3(1, 0, 0)), u.x),
                 mix(dot(aurora_g3(i + vec3(0, 1, 0)), f - vec3(0, 1, 0)), dot(aurora_g3(i + vec3(1, 1, 0)), f - vec3(1, 1, 0)), u.x), u.y),
             mix(mix(dot(aurora_g3(i + vec3(0, 0, 1)), f - vec3(0, 0, 1)), dot(aurora_g3(i + vec3(1, 0, 1)), f - vec3(1, 0, 1)), u.x),
                 mix(dot(aurora_g3(i + vec3(0, 1, 1)), f - vec3(0, 1, 1)), dot(aurora_g3(i + 1.0), f - 1.0), u.x), u.y), u.z);
}
// Fractal noise as feTurbulence gives it (0 to 1, around 0.5) at p (px),
// base frequency bf, made 3D by z.
float aurora_turb(vec2 p, vec2 bf, int oct, float z, float seed) {
  float s = 0.0, a = 1.0;
  vec3 c = vec3(p * bf, z) + seed;
  for (int i = 0; i < 4; i++) {
    if (i >= oct) break;
    s += a * aurora_gn(c);
    c = c * vec3(2.0, 2.0, 1.7) + 19.1;
    a *= 0.5;
  }
  return clamp((s + 1.0) * 0.5, 0.0, 1.0);
}
// The hem fold of layer k at x (px in the tile), 0 to 1.
float aurora_g(int k, int i) { return k == 0 ? aurora_G0[i] : k == 1 ? aurora_G1[i] : aurora_G2[i]; }
float aurora_fold(int k, float x) {
  float f = clamp(x / 10.0, 0.0, 259.999);
  int i = int(f);
  return mix(aurora_g(k, i), aurora_g(k, i + 1), f - float(i)) / 255.0;
}
// The height envelope of layer k at y (slide px), 0 to 1.
float aurora_vy(int k, int i) { return k == 0 ? aurora_VY0[i] : k == 1 ? aurora_VY1[i] : aurora_VY2[i]; }
float aurora_vv(int k, int i) { return k == 0 ? aurora_VV0[i] : k == 1 ? aurora_VV1[i] : aurora_VV2[i]; }
float aurora_env(int k, float y) {
  if (y <= aurora_vy(k, 0)) return aurora_vv(k, 0) / 255.0;
  for (int i = 1; i < 34; i++) {
    float y1 = aurora_vy(k, i);
    if (y <= y1) {
      float y0 = aurora_vy(k, i - 1);
      return mix(aurora_vv(k, i - 1), aurora_vv(k, i), y1 > y0 ? (y - y0) / (y1 - y0) : 1.0) / 255.0;
    }
  }
  return aurora_vv(k, 33) / 255.0;
}
// One layer of the light: its strength at X (px, unwrapped), y, noise time Z;
// the fold bent by wx (px) and lifted by wy.
float aurora_layer(int k, float X, float y, float Z, float wx, float wy) {
  float sc = k == 0 ? 50.0 : 110.0;
  float yd = y + sc * (aurora_fold(k, mod(X + wx, 2600.0)) + wy - 0.5);   // displaced along y by the fold
  vec2 p = vec2(X, yd);
  float r = k == 0 ? clamp(2.6 * aurora_turb(p, vec2(0.03, 0.003), 4, Z, 37.0) - 0.62, 0.0, 1.0)
                   : clamp(3.0 * aurora_turb(p, vec2(0.017, 0.0014), 4, Z, 31.0) - 0.82, 0.0, 1.0);
  float l = clamp(3.333 * aurora_turb(p, vec2(0.0019, 0.0009), 2, Z * 0.6, k == 0 ? 87.0 : 81.0) - (k == 0 ? 1.2 : 1.0), 0.0, 1.0);
  float a = aurora_env(k, yd) * r * l;
  if (k == 2) a *= clamp(3.0 * aurora_turb(p, vec2(0.0015, 0.045), 3, Z * 1.5, 61.0) - 1.0, 0.0, 1.0);
  return clamp(a, 0.0, 1.0);
}
// The colour of the light by height.
vec3 aurora_light(float y) {
  vec3 top = vec3(1.0, 0.310, 0.478), high = vec3(0.541, 0.361, 1.0), green = vec3(0.282, 0.969, 0.627);
  vec3 hg = mix(high, green, 0.65), lg = mix(high, green, 0.6);
  if (y < 260.0) return top;
  if (y < 400.0) return mix(top, high, (y - 260.0) / 140.0);
  if (y < 520.0) return mix(high, hg, (y - 400.0) / 120.0);
  if (y < 640.0) return mix(hg, green, (y - 520.0) / 120.0);
  if (y < 960.0) return green;
  if (y < 1030.0) return mix(green, lg, (y - 960.0) / 70.0);
  return mix(lg, high, clamp((y - 1030.0) / 50.0, 0.0, 1.0));
}
vec3 paint_aurora(vec2 w, int k) {
  float y = w.y, X = w.x + uShift - P_drift * T(), Z = P_evolve * T();
  vec3 r0 = uRamp[k * 4], r1 = uRamp[k * 4 + 1], r2 = uRamp[k * 4 + 2];
  // Sky, and the water below the shore line (862 px); beyond the slide the base colour.
  vec3 c = r1;
  if (y >= 0.0 && y < 1080.0) {
    if (y < 216.0) c = r0;
    else if (y < 669.6) c = mix(r0, r1, (y - 216.0) / 453.6);
    else if (y < 852.0) c = mix(r1, mix(r1, r2, 0.55), (y - 669.6) / 182.4);
    else c = mix(mix(r1, r2, 0.55), r1, (y - 852.0) / 228.0);
    if (y >= 862.0) c = mix(mix(r0, r1, 0.6), r0, (y - 862.0) / 218.0);
  }
  // The folds, reshaped by noise that is 0 at time 0; the same for all layers.
  float Zf = Z * 0.35;
  float wx = 260.0 * P_reshape * (aurora_gn(vec3(X * 0.0009, 3.1, Zf)) - aurora_gn(vec3(X * 0.0009, 3.1, 0.0)));
  float wy = 0.35 * P_reshape * (aurora_gn(vec3(X * 0.0013, 8.7, Zf)) - aurora_gn(vec3(X * 0.0013, 8.7, 0.0)));
  float A = 1.0;
  for (int i = 0; i < 3; i++) A *= 1.0 - aurora_layer(i, X, y, Z, wx, wy);
  A = (1.0 - A) * (k == 0 ? 1.0 : 0.6);
  return mix(c, aurora_light(y), A);
}
`,
};
