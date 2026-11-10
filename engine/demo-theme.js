// Theme bridge for imported demos (engine/demo_import.py puts it into the
// copied page, after engine/core/demotheme.js and the configuration
// <script type="application/json" id="alexplain-demo-theme">).
//
// Classic script, runs synchronously in the page's <head>. Opened on its own
// the page keeps its own look: nothing happens unless it sits in a deck.
// In a deck it takes the deck's theme
//   - at once from frameElement.alexplainTheme (the last theme message, set
//     by the engine on the iframe; same-origin only), so the first paint is
//     already in the deck's colours and an app that reads its palette at
//     start reads the deck's;
//   - from every theme message after that ({alexplain: true, type: 'theme',
//     theme, colors, font, fonts}), then fires the configured event (for
//     canvas pages that re-read their palette on it).
// What it sets (attributes, CSS variables, hidden selectors, font) is the
// configuration, see engine/core/demotheme.js.
(function () {
  var core = window.alexplainDemoTheme;
  var el = document.getElementById('alexplain-demo-theme');
  var inFrame = false;
  try { inFrame = window.parent !== window; } catch (e) { inFrame = true; }
  if (!core || !el || !inFrame) return;
  var parsed = core.parseConfig(el.textContent);
  parsed.problems.forEach(function (p) { console.warn('alexplain demo theme: ' + p); });
  var config = parsed.config;
  if (!config) return;

  var root = document.documentElement;
  var last = null;            // JSON of the last applied result
  var setVars = {};           // variables set by the bridge, to unset dropped ones
  var faces = {};             // font faces added, by key
  var chromeDone = false;

  function chrome() {
    if (chromeDone) return;
    chromeDone = true;
    root.setAttribute('data-alexplain-demo', '');
    if (config.hide.length) {
      var style = document.createElement('style');
      style.id = 'alexplain-demo-hide';
      style.textContent = config.hide.join(',\n') + ' { display: none !important; }';
      (document.head || root).appendChild(style);
    }
    if (config.zoom !== 1) root.style.zoom = String(config.zoom);
  }

  function addFonts(list, family) {
    if (!Array.isArray(list) || !document.fonts || typeof FontFace === 'undefined') return;
    var wanted = core.fontFamilies(family);
    list.forEach(function (f) {
      if (!f || wanted.indexOf(f.family) < 0 || !f.src) return;
      var key = [f.family, f.src, f.weight, f.style, f.unicodeRange].join('|');
      if (faces[key]) return;
      try {
        var d = { display: 'block' };
        if (f.weight) d.weight = f.weight;
        if (f.style) d.style = f.style;
        if (f.unicodeRange) d.unicodeRange = f.unicodeRange;
        var face = new FontFace(f.family, f.src, d);
        document.fonts.add(face);
        face.load().catch(function () {});
        faces[key] = face;
      } catch (e) { /* a face the browser refuses: the fallback font stays */ }
    });
  }

  function apply(msg, quiet) {
    if (!msg || msg.type !== 'theme') return;
    chrome();
    addFonts(msg.fonts, msg.font);
    var r = core.resolve(config, msg);
    r.problems.forEach(function (p) { console.warn('alexplain demo theme: ' + p); });
    var key = JSON.stringify([r.attrs, r.scheme, r.vars]);
    if (key === last) return;
    last = key;
    Object.keys(r.attrs).forEach(function (name) { root.setAttribute(name, r.attrs[name]); });
    if (r.scheme) root.style.colorScheme = r.scheme;
    Object.keys(setVars).forEach(function (name) { if (!(name in r.vars)) root.style.removeProperty(name); });
    setVars = {};
    Object.keys(r.vars).forEach(function (name) {
      if (r.vars[name] === null) root.style.removeProperty(name);
      else { root.style.setProperty(name, r.vars[name]); setVars[name] = true; }
    });
    if (!quiet && config.event) {
      window.dispatchEvent(new CustomEvent(config.event, { detail: { theme: r.theme, polarity: r.polarity, alexplain: true } }));
    }
  }

  var first = null;
  try { first = window.frameElement && window.frameElement.alexplainTheme; } catch (e) { first = null; }
  if (first) apply(first, true);

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (e.source !== window.parent || !d || d.alexplain !== true || d.type !== 'theme') return;
    apply(d, false);
  });
})();
