// A small seeded random generator (mulberry32): the same seed gives the same
// sequence on every load, in print and in a morph. Used by the Halloween
// geometry (fx/spooky.js) and by <scatter alive>.
export function rng(seed = 1) {
  let a = (Math.floor(Number(seed) * 9973) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
