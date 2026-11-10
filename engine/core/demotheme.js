// Theme bridge for imported demos, DOM-free part: colours, colour
// expressions and the bridge configuration (see engine/demo-theme.js and
// engine/demo_import.py).
//
// Unlike the other files in core/ this is a classic script, not an ES module:
// demo_import.py injects it into foreign pages with a plain <script src>, and
// it has to run synchronously in their <head> (before the page paints and
// before its app reads its palette). So it exports nothing and puts its API
// on globalThis.alexplainDemoTheme; tests load it with a side-effect import.
//
// Configuration (JSON, written by demo_import.py from a profile in
// engine/demo_profiles.json):
//   attrs   {"data-skin": "theme", "data-theme": "polarity", "data-x": {"grey": "a", "light": "b"}}
//           attributes set on <html>: "theme" is the deck's theme name, "polarity"
//           "light" or "dark" (from the background), an object maps theme name
//           first, then polarity, to a value (no match: attribute left alone)
//   scheme  true: style.colorScheme = polarity
//   vars    {"--page-bg": "bg", "--panel": "fg 8% bg", "--on": "on accent", "--x": {"css": "none"}}
//           CSS variables set inline on <html>; see evalColor for the colour
//           expressions, {"css": "..."} is a literal value
//   themes  {"light": {"vars": {...}}, "grey": {"vars": {...}}}  overrides per
//           polarity, then per theme name (null as a value unsets a variable)
//   font    ["--font-var", ...]  variables that get the deck's font-family
//   hide    ["body > header", ...]  selectors hidden while in a deck
//   event   "themechange"  fired on window after every later change
//   only    "dark"  the page exists in this polarity only: in a deck theme of
//           the other polarity it gets the deck's dark (or light) palette
//   zoom    1.25  CSS zoom of the page while in a deck (1: none)
(function () {
  'use strict';

  // The palettes of engine/alexplain.css, for theme messages without colours
  // (engines before 0.44.0). tests/_selftest.mjs compares them with the CSS.
  var PALETTES = {
    grey: { bg: '#55595f', fg: '#ffffff', muted: '#c9cfd2', line: '#ffffff', faint: '#7b8187', accent: '#6fe3d2', accent2: '#b4f2e9' },
    dark: { bg: '#0c0c0c', fg: '#ffffff', muted: '#b3b3b3', line: '#ffffff', faint: '#4d4d4d', accent: '#fa000f', accent2: '#cc0000' },
    light: { bg: '#ffffff', fg: '#0c0c0c', muted: '#737373', line: '#0c0c0c', faint: '#d9d9d9', accent: '#fa000f', accent2: '#cc0000' },
  };
  var NAMES = ['bg', 'fg', 'muted', 'line', 'faint', 'accent', 'accent2'];
  var KEYWORDS = { transparent: [0, 0, 0, 0], black: [0, 0, 0, 1], white: [255, 255, 255, 1] };

  // '#rgb', '#rgba', '#rrggbb', '#rrggbbaa', 'rgb(1, 2, 3)', 'rgba(1 2 3 / 0.5)',
  // 'transparent', 'black', 'white' -> [r, g, b, a] (0..255, alpha 0..1), else null.
  function parseColor(s) {
    s = String(s == null ? '' : s).trim().toLowerCase();
    if (KEYWORDS[s]) return KEYWORDS[s].slice();
    var m = /^#([0-9a-f]{3,8})$/.exec(s);
    if (m) {
      var h = m[1];
      if (h.length === 3 || h.length === 4) h = h.split('').map(function (c) { return c + c; }).join('');
      if (h.length !== 6 && h.length !== 8) return null;
      var n = [0, 2, 4, 6].map(function (i) { return parseInt(h.slice(i, i + 2), 16); });
      return [n[0], n[1], n[2], h.length === 8 ? Math.round(n[3] / 255 * 1000) / 1000 : 1];
    }
    m = /^rgba?\(([^)]*)\)$/.exec(s);
    if (!m) return null;
    var p = m[1].split(/[\s,/]+/).filter(Boolean);
    if (p.length < 3 || p.length > 4) return null;
    var v = p.map(function (x, i) {
      var pct = /%$/.test(x), num = parseFloat(x);
      if (!/^-?[\d.]+%?$/.test(x) || !isFinite(num)) return NaN;
      return i < 3 ? (pct ? num * 2.55 : num) : (pct ? num / 100 : num);
    });
    if (v.some(function (x) { return isNaN(x); })) return null;
    return [clamp(v[0], 255), clamp(v[1], 255), clamp(v[2], 255), p.length === 4 ? clamp(v[3], 1) : 1];
  }

  function clamp(x, hi) { return Math.min(hi, Math.max(0, x)); }

  // [r, g, b, a] -> '#rrggbb' when opaque (many pages parse their palette
  // as six-digit hex), else 'rgba(r, g, b, a)'.
  function formatColor(c) {
    var rgb = c.slice(0, 3).map(function (x) { return Math.round(clamp(x, 255)); });
    if (c[3] >= 1) return '#' + rgb.map(function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
    return 'rgba(' + rgb.join(', ') + ', ' + Math.round(clamp(c[3], 1) * 1000) / 1000 + ')';
  }

  // t of a, the rest b, like color-mix(in srgb, a t, b) (premultiplied, so a
  // mix with transparent keeps the colour and only lowers alpha).
  function mix(a, b, t) {
    var al = a[3] * t + b[3] * (1 - t);
    if (al <= 0) return [0, 0, 0, 0];
    var out = [0, 1, 2].map(function (i) { return (a[i] * a[3] * t + b[i] * b[3] * (1 - t)) / al; });
    out.push(al);
    return out;
  }

  // Relative luminance (WCAG) and contrast ratio, alpha ignored.
  function luminance(c) {
    var l = c.slice(0, 3).map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  }
  function contrast(a, b) {
    var x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  // 'light' or 'dark', from a background colour.
  function polarity(bg) {
    var c = typeof bg === 'string' ? parseColor(bg) : bg;
    return c && luminance(c) > 0.18 ? 'light' : 'dark';
  }

  // The seven deck colours of a theme message: its colours where valid, the
  // rest from the palette of its theme (grey if unknown). Values are [r,g,b,a].
  function themeColors(msg) {
    var base = PALETTES[msg && msg.theme] || PALETTES.grey;
    var given = (msg && msg.colors) || {};
    var out = {};
    NAMES.forEach(function (k) { out[k] = parseColor(given[k]) || parseColor(base[k]); });
    return out;
  }

  // A colour expression against the deck colours ([r,g,b,a] each):
  //   bg | fg | muted | line | faint | accent | accent2   a deck colour
  //   #hex | transparent | black | white                    a fixed colour
  //   on X          bg or fg, whichever contrasts more with X (text on X)
  //   A N% B        N percent of A, the rest B (A and B: any of the above)
  // Returns the CSS value, or null if the expression is not understood.
  function evalColor(expr, colors) {
    var s = String(expr == null ? '' : expr).trim();
    var m = /^(.+?)\s+(\d+(?:\.\d+)?)%\s+(.+)$/.exec(s);
    if (m) {
      var a = term(m[1], colors), b = term(m[3], colors), t = Number(m[2]) / 100;
      return a && b && t <= 1 ? formatColor(mix(a, b, t)) : null;
    }
    var c = term(s, colors);
    return c ? formatColor(c) : null;
  }
  function term(s, colors) {
    s = s.trim();
    var on = /^on\s+(.+)$/.exec(s);
    if (on) {
      var x = term(on[1], colors);
      if (!x) return null;
      return contrast(colors.fg, x) >= contrast(colors.bg, x) ? colors.fg.slice() : colors.bg.slice();
    }
    if (NAMES.indexOf(s) >= 0) return colors[s].slice();
    return /^(#|transparent$|black$|white$)/.test(s) ? parseColor(s) : null;
  }

  // Configuration text (JSON) -> { config, problems }. Unknown keys and wrong
  // types are reported and dropped, so a broken profile degrades, not throws.
  function parseConfig(text) {
    var problems = [], raw;
    try { raw = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return { config: null, problems: ['config is not JSON: ' + e.message] }; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { config: null, problems: ['config is not an object'] };
    var config = { attrs: {}, scheme: false, vars: {}, themes: {}, font: [], hide: [], event: '', zoom: 1, only: '' };
    Object.keys(raw).forEach(function (k) {
      var v = raw[k];
      if (k === 'attrs' || k === 'vars' || k === 'themes') {
        if (v && typeof v === 'object' && !Array.isArray(v)) config[k] = v; else problems.push(k + ' must be an object');
      } else if (k === 'scheme') config.scheme = !!v;
      else if (k === 'font' || k === 'hide') {
        if (Array.isArray(v) && v.every(function (x) { return typeof x === 'string'; })) config[k] = v; else problems.push(k + ' must be a list of strings');
      } else if (k === 'event') {
        if (typeof v === 'string') config.event = v; else problems.push('event must be a string');
      } else if (k === 'only') {
        if (v === 'dark' || v === 'light') config.only = v; else problems.push('only must be "dark" or "light"');
      } else if (k === 'zoom') {
        if (typeof v === 'number' && v > 0 && v <= 4) config.zoom = v; else problems.push('zoom must be a number from 0 to 4');
      } else if (k.charAt(0) !== '_') problems.push('unknown key ' + k);
    });
    return { config: config, problems: problems };
  }

  // What to apply for a theme message: { theme, polarity, attrs: {name: value},
  // scheme: 'light'|'dark'|null, vars: {name: value or null}, problems }.
  function resolve(config, msg) {
    var colors = themeColors(msg);
    var theme = (msg && msg.theme) || 'grey';
    var pol = polarity(colors.bg);
    // A page that exists in one polarity only keeps it: in a deck theme of the
    // other polarity it takes the deck's palette of its own (dark or light).
    if ((config.only === 'dark' || config.only === 'light') && pol !== config.only) {
      theme = config.only;
      colors = themeColors({ theme: theme });
      pol = config.only;
    }
    var problems = [];
    var attrs = {};
    Object.keys(config.attrs || {}).forEach(function (name) {
      var how = config.attrs[name], v;
      if (how === 'theme') v = theme;
      else if (how === 'polarity') v = pol;
      else if (how && typeof how === 'object') v = has(how, theme) ? how[theme] : has(how, pol) ? how[pol] : undefined;
      else problems.push('attrs.' + name + ': "theme", "polarity" or an object');
      if (typeof v === 'string') attrs[name] = v;
    });
    var merged = {};
    var add = function (vars) { Object.keys(vars || {}).forEach(function (k) { merged[k] = vars[k]; }); };
    add(config.vars);
    var th = config.themes || {};
    if (th[pol]) add(th[pol].vars);
    if (theme !== pol && th[theme]) add(th[theme].vars);
    var vars = {};
    Object.keys(merged).forEach(function (name) {
      var v = merged[name];
      if (v === null) { vars[name] = null; return; }
      if (v && typeof v === 'object' && typeof v.css === 'string') { vars[name] = v.css; return; }
      var c = evalColor(v, colors);
      if (c === null) problems.push(name + ': colour expression not understood: ' + JSON.stringify(v));
      else vars[name] = c;
    });
    if (msg && typeof msg.font === 'string' && msg.font.trim()) {
      (config.font || []).forEach(function (name) { vars[name] = msg.font.trim(); });
    }
    return { theme: theme, polarity: pol, attrs: attrs, scheme: config.scheme ? pol : null, vars: vars, problems: problems };
  }

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // Font families named in a CSS font-family list, unquoted: "'Inter', system-ui" -> ['Inter', 'system-ui'].
  function fontFamilies(list) {
    return String(list || '').split(',').map(function (f) { return f.trim().replace(/^(['"])(.*)\1$/, '$2'); }).filter(Boolean);
  }

  globalThis.alexplainDemoTheme = {
    PALETTES: PALETTES, NAMES: NAMES, parseColor: parseColor, formatColor: formatColor, mix: mix, luminance: luminance,
    contrast: contrast, polarity: polarity, themeColors: themeColors, evalColor: evalColor, parseConfig: parseConfig,
    resolve: resolve, fontFamilies: fontFamilies,
  };
})();
