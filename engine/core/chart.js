// Shared parts of <bars> and <pie>, DOM-free: column lists, series colours
// from --ax-series, text contrast, numbers, and the arc geometry of the pie.
// Angles are in radians, 0 = 12 o'clock, growing clockwise.
import { DEFAULT_LOCALE } from './locale.js';
import { formatNumber } from './scatter.js';

export const TAU = Math.PI * 2;
export const clamp01 = x => Math.min(1, Math.max(0, x));

// "#6fe3d2, rgb(1, 2, 3), #629e98" -> ['#6fe3d2', 'rgb(1, 2, 3)', '#629e98']:
// commas inside parentheses do not split.
export function splitList(str) {
  const out = [];
  let depth = 0, cur = '';
  for (const ch of String(str || '')) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && !depth) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(s => s.trim()).filter(Boolean);
}

// Column names from an attribute. With commas, each part is one column.
// Without, words are joined greedily into the longest known column name, so
// stack="sehr wichtig mittel wenig" finds the column "sehr wichtig".
// Returns { cols, unknown } (unknown: the parts that name no column).
export function splitColumns(str, columns) {
  const s = String(str || '').trim();
  if (!s) return { cols: [], unknown: [] };
  const known = new Set(columns), cols = [], unknown = [];
  if (s.includes(',')) {
    for (const part of s.split(',').map(p => p.trim()).filter(Boolean)) (known.has(part) ? cols : unknown).push(part);
    return { cols, unknown };
  }
  const words = s.split(/\s+/);
  for (let i = 0; i < words.length;) {
    let hit = 0;
    for (let j = words.length; j > i; j--) if (known.has(words.slice(i, j).join(' '))) { hit = j; break; }
    if (hit) { cols.push(words.slice(i, hit).join(' ')); i = hit; }
    else { unknown.push(words[i]); i++; }
  }
  return { cols, unknown };
}

// err="lo hi" or "heute_lo heute_hi, ziel_lo ziel_hi": one pair of columns
// per series. Returns { pairs, problems }.
export function parseErr(str, columns) {
  const pairs = [], problems = [];
  for (const part of String(str || '').split(',').map(p => p.trim()).filter(Boolean)) {
    const { cols, unknown } = splitColumns(part, columns);
    if (unknown.length) problems.push(...unknown.map(u => `column "${u}" missing in the data`));
    else if (cols.length !== 2) problems.push(`err="${part}": zwei Spalten erwartet (unten oben)`);
    else pairs.push(cols);
  }
  return { pairs, problems };
}

// values="off" -> null, "1" -> 1 decimal, anything else -> 'auto'.
export function parseValues(str) {
  const s = String(str ?? '').trim().toLowerCase();
  if (s === 'off' || s === 'aus') return null;
  if (/^\d$/.test(s)) return Number(s);
  return 'auto';
}

// Series i gets colour i of the palette; beyond the palette it starts over.
export const seriesColor = (palette, i) => (palette.length ? palette[((i % palette.length) + palette.length) % palette.length] : [128, 128, 128]);

// WCAG relative luminance and contrast of [r, g, b] (0..255).
export function luminance([r, g, b]) {
  const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
// Text colour for a number on a coloured area: the lightest candidate that
// still has a contrast of 3.5 (light text on saturated red reads better than
// dark, although WCAG rates dark higher), else the one with most contrast.
export function textOn(behind, ...cands) {
  const light = [...cands].sort((a, b) => luminance(b) - luminance(a)).find(c => contrast(c, behind) >= 3.5);
  return light || cands.reduce((best, c) => (contrast(c, behind) > contrast(best, behind) ? c : best));
}

export const mixRgb = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const css = c => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

// Numbers on bars and pies: German format, fixed digits, grouping from 10 000.
export function formatValue(v, digits = 0, locale = DEFAULT_LOCALE) {
  return formatNumber(v, { step: 10 ** -digits, locale, grouping: Math.abs(v) >= 10000 });
}
export function formatPercent(frac, locale = DEFAULT_LOCALE) {
  return formatValue(Math.round(frac * 100), 0, locale) + ' %';
}

// "{sum} Befragte" with the total filled in.
export const fillCenter = (tpl, total, digits, locale) => String(tpl).replace(/\{sum\}/g, formatValue(total, digits, locale));

// --- Arcs -------------------------------------------------------------------

export const polar = (cx, cy, r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];

const q = v => Math.round(v * 100) / 100;
const P = (x, y) => `${q(x)},${q(y)}`;

// A ring sector from angle a0 to a1 between radii r0 and r1 as path data.
// r0 = 0 gives a pie slice, a full turn a disc or ring.
export function arcPath(cx, cy, r0, r1, a0, a1) {
  const da = a1 - a0;
  r0 = Math.max(0, r0);
  if (da < 1e-4 || r1 - r0 < 0.1) return '';
  if (da >= TAU - 1e-4) {
    const ring = (r, s) => {
      const [x1, y1] = polar(cx, cy, r, 0), [x2, y2] = polar(cx, cy, r, Math.PI);
      return `M${P(x1, y1)}A${q(r)},${q(r)} 0 1 ${s} ${P(x2, y2)}A${q(r)},${q(r)} 0 1 ${s} ${P(x1, y1)}Z`;
    };
    return ring(r1, 1) + (r0 > 0.1 ? ring(r0, 0) : '');
  }
  const L = da > Math.PI ? 1 : 0;
  const [x1, y1] = polar(cx, cy, r1, a0), [x2, y2] = polar(cx, cy, r1, a1);
  let d = `M${P(x1, y1)}A${q(r1)},${q(r1)} 0 ${L} 1 ${P(x2, y2)}`;
  if (r0 > 0.1) {
    const [x3, y3] = polar(cx, cy, r0, a1), [x4, y4] = polar(cx, cy, r0, a0);
    d += `L${P(x3, y3)}A${q(r0)},${q(r0)} 0 ${L} 0 ${P(x4, y4)}Z`;
  } else d += `L${P(cx, cy)}Z`;
  return d;
}

// Bounding box of a unit-radius sector from a0 over sweep, centre included.
export function sectorBounds(a0, sweep) {
  const xs = [0], ys = [0];
  const add = a => { const [x, y] = polar(0, 0, 1, a); xs.push(x); ys.push(y); };
  add(a0); add(a0 + sweep);
  for (let k = Math.ceil(a0 / (Math.PI / 2) - 1e-9); k * Math.PI / 2 <= a0 + sweep + 1e-9; k++) add(k * Math.PI / 2);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

// The angle equal to a (mod 2 pi) that lies closest to ref.
export function nearAngle(a, ref) {
  return a + Math.round((ref - a) / TAU) * TAU;
}
