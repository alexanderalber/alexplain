// The scene of the texture (engine/texture.js): which pattern the relief
// shows and its parameters, from three sources over the engine defaults:
//   - the skin, --ax-texture-params (a skin's own pattern),
//   - the deck, <deck texture-params> (the talk's explicit choice, wins),
//   - tuning at run time (tune.html), over both.
// Both texts are a comma-separated list of "name value" pairs, e.g.
// "kind rings, cell 160, fold 0.7": numbers, and for kind one of KINDS.
// No DOM access here; texture.js reads the variable and applies the result.

// The patterns. pleats is the default; css draws no relief at all, the skin
// paints .ax-texture-css itself (alexplain.css). More kinds come from the
// extras (engine/extras/textures/<name>.js, see "Extras" in REFERENCE.md):
// texture.js loads one when a scene names it and adds it with registerKind.
// The order is the shader's: the built-in kinds keep their index, an extra
// kind is appended.
export const KINDS = ['pleats', 'rings', 'rays', 'dots', 'contours', 'css'];
// Kinds shipped as modules in engine/textures/<name>.js, loaded when a scene
// names one (like those of the extras, which have no list: whatever name is
// not built in and not here is looked for in engine/extras/textures/). Must
// match the files there (the selftest checks).
export const SHIPPED_KINDS = ['aurora'];
// How many kinds the engine has itself (the extras follow in KINDS).
export const BUILTIN_KINDS = KINDS.length;
// How kind css cuts its .ax-texture-css elements on screen: one per run of
// neighbouring slides of one colour (run, the default) or one per slide.
export const WINDOWS = ['run', 'slide'];

// Engine defaults. The first block holds what every relief shares (grid,
// light, the moving edge); the second the parameters of single kinds. Each
// kind starts from its own values over these (KIND_SCENE). An extra kind may
// add parameters of its own (registerKind). All numbers are uniforms of the shader.
export const SCENE = {
  kind: 'pleats',     // the pattern, one of KINDS
  cell: 600,          // grid cell (slide px); pleat, ring or dot pitch; size of the hills of contours
  gridY: 250,         // y of one row line (slide px)
  angle: 0.45,        // turn of the grid (rad), 0 for rows along x
  parallax: 0.2,      // the relief moves this share of the camera travel
  tilt: 1.4,          // largest tilt of a surface normal (rad): how steep the relief is
  height: 60,         // height of what throws a shadow, dots for example (slide px), for the offset of the shadows
  shadow: 0.44,       // share of the brightness a shadow takes at most
  shadowW: 117,       // width of the soft shadow edge (slide px)
  amb: 0.1,           // brightness of a surface facing away from the light
  sharp: 2.6,         // exponent on the light, higher is more contrast
  exposure: 1,        // brightness scale before clipping
  gamma: 0.83,        // exponent on the brightness before the ramp
  az: 3.7,            // direction the light comes from (rad, y points down; 3.9 is top left)
  el: 0.37,           // height of the light (rad)
  pool: 350,          // radius of the soft pool of light (slide px), 0 for none
  bokeh: 0.05,        // brightness of the soft light spots, 0 for none
  bokehP: 0.35,       // share of the 420-px cells with a light spot
  bulge: 320,         // how far the edge bows out halfway through a travel (slide px), 0 for a straight edge
  edgeShadow: 0.35,   // darkness of the shadow beside the moving edge
  edgeW: 90,          // distance from the edge to the darkest point of that shadow (slide px)
  motion: 0,          // pace of the slow motion of the relief, 0 still (the default), 1 the pace each kind is made for
  sway: 0.3,          // with motion: how far the light swings to and fro (rad, one swing in 40 s at motion 1), 0 for a fixed light
  overlay: 0,         // 1: the skin's .ax-texture-css windows (kind css) are laid over the relief as well, transparent unless the skin paints them

  fold: 0.8,          // pleats, rings, rays: 0 a round wave, 1 two flat faces and a crisp crease; contours: 0 smooth hills, 1 crisp terraces
  vary: 0.3,          // random variation: depth per pleat, ring or ray; size of the dots; contours: 0 levels lighter with height, 1 at random
  warp: 0,            // pleats: how far they bend along their length (pleat widths)
  spread: 2400,       // rings, rays: distance between the centres (slide px); dots: size of the swell in dot size
  count: 24,          // rays: rays around a centre
  size: 0.32,         // dots: radius as a share of the pitch (up to 0.5)
  steps: 9,           // contours: terraces from the lowest to the highest ground
  window: 'run',      // css: one .ax-texture-css per run of slides (run) or per slide (slide), one of WINDOWS
};

// What each kind starts from, over SCENE: a pattern named alone looks right.
// A skin or a deck sets single values over these. Each kind moves in its own
// way with motion (texture.js): pleats drift sideways, rings run outward,
// rays turn, dots swell and shrink in waves, contours flow; the extras decide.
export const KIND_SCENE = {
  pleats: { cell: 150, angle: 0.62, tilt: 0.45, fold: 0.7, vary: 0.35, warp: 0.6, sharp: 1.5, amb: 0.18, exposure: 1.05, pool: 1100, bokeh: 0, shadowW: 40 },
  rings: { cell: 120, angle: 0, tilt: 0.42, fold: 0.5, vary: 0.25, spread: 2600, sharp: 1.5, amb: 0.2, exposure: 1.05, pool: 1100, bokeh: 0 },
  rays: { cell: 400, angle: 0, tilt: 0.5, fold: 1, vary: 0.4, spread: 4200, count: 28, sharp: 1.6, amb: 0.18, exposure: 1.05, pool: 1100, bokeh: 0 },
  dots: { cell: 84, angle: 0.785, tilt: 0.8, size: 0.28, vary: 0.9, spread: 1300, height: 9, shadow: 0.5, shadowW: 10, sharp: 1.4, amb: 0.2, exposure: 1, pool: 1100, bokeh: 0 },
  contours: { cell: 800, angle: 0, tilt: 1.0, fold: 0.9, vary: 0.15, steps: 14, sharp: 1.5, amb: 0.22, exposure: 1.05, pool: 1100, bokeh: 0 },
  css: {},
};

// The parameters a kind uses besides the light (amb, sharp, exposure, gamma,
// az, el, pool, bokeh, bokehP), parallax and the moving edge (bulge,
// edgeShadow, edgeW), which every relief has. For tune.html and the reference.
export const KIND_USES = {
  pleats: ['cell', 'angle', 'tilt', 'fold', 'vary', 'warp'],
  rings: ['cell', 'angle', 'tilt', 'fold', 'vary', 'spread'],
  rays: ['angle', 'tilt', 'fold', 'vary', 'spread', 'count'],
  dots: ['cell', 'angle', 'tilt', 'size', 'vary', 'spread', 'height', 'shadow', 'shadowW'],
  contours: ['cell', 'angle', 'tilt', 'fold', 'vary', 'steps'],
  css: ['parallax', 'window', 'motion'],
};

// The kinds a scene text names that may come from the extras: names that
// are not (yet) in KINDS. texture.js loads engine/extras/textures/<name>.js
// for each before it parses the text, so its parameters count as known.
export function sceneKinds(text) {
  let s = String(text ?? '').trim();
  if (/^(["']).*\1$/s.test(s)) s = s.slice(1, -1);
  const out = [];
  for (const part of s.split(',')) {
    const words = part.trim().split(/\s+/);
    if (words.length === 2 && words[0] === 'kind' && /^[a-z][a-z0-9-]*$/.test(words[1]) && !KINDS.includes(words[1])) out.push(words[1]);
  }
  return out;
}

// Adds a kind of the extras. mod: the default export of its module,
// { params, defaults, uses, glsl } (see engine/texture.js for glsl):
// params its own parameters with their defaults (numbers; they join SCENE
// and become uniforms), defaults its values over SCENE (as KIND_SCENE),
// uses the parameters it reads besides the light. A name that is there
// already is left alone. Returns the kind's index in KINDS.
export function registerKind(name, mod = {}) {
  if (KINDS.includes(name)) return KINDS.indexOf(name);
  for (const [k, v] of Object.entries(mod.params || {})) {
    if (!(k in SCENE) && Number.isFinite(v)) SCENE[k] = v;
  }
  KIND_SCENE[name] = { ...(mod.defaults || {}) };
  KIND_USES[name] = [...(mod.uses || [])];
  KINDS.push(name);
  return KINDS.length - 1;
}

// text: the list; known: the parameters with their defaults (names allowed);
// source: how the problems name the origin. kind takes a name of KINDS (an
// extra kind once it is registered: texture.js loads it first, see sceneKinds), window
// one of WINDOWS, every other parameter a number. A CSS string ("...") is unquoted first.
export function parseSceneParams(text, known, { source = 'texture-params' } = {}) {
  const params = {}, problems = [];
  let s = String(text ?? '').trim();
  if (/^(["']).*\1$/s.test(s)) s = s.slice(1, -1);
  for (const part of s.split(',')) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const [name, value] = words, x = Number(value);
    if (!(name in known)) problems.push(`${source}: unknown parameter "${name}", allowed are ${Object.keys(known).join(', ')}`);
    else if (name === 'kind') {
      if (words.length === 2 && KINDS.includes(value)) params.kind = value;
      else problems.push(`${source}: "${part.trim()}": kind is one of ${KINDS.join(', ')}, or a kind installed in engine/extras/textures/`);
    }
    else if (name === 'window') {
      if (words.length === 2 && WINDOWS.includes(value)) params.window = value;
      else problems.push(`${source}: "${part.trim()}": window is one of ${WINDOWS.join(', ')}`);
    }
    else if (words.length !== 2 || value === '' || !Number.isFinite(x)) problems.push(`${source}: "${part.trim()}" is not a pair of name and number`);
    else params[name] = x;
  }
  return { params, problems };
}

// The scene in force: SCENE, then the defaults of the kind, the skin's
// values, the deck's. A deck that names a kind other than the skin's leaves
// the skin's values out: they were made for the skin's pattern.
export function resolveScene(skin = {}, deck = {}) {
  const kind = deck.kind ?? skin.kind ?? SCENE.kind;
  const own = deck.kind !== undefined && deck.kind !== (skin.kind ?? SCENE.kind) ? {} : skin;
  return { ...SCENE, ...KIND_SCENE[kind], ...own, ...deck, kind };
}

// The windows of the texture in world px: runs of neighbouring slides of one
// colour, or (perSlide) one per slide of such a run, meeting its neighbours
// in the middle of the space between them. ramps[i]: the ramp of slide i (0
// accent, 1 neutral, -1 none); xs[i]: its left edge, null without a pose (a
// slide added in ?edit, which ends a run). The ends of a run reach bleed
// beyond its outer slides. Each window: { x0, x1, ramp, first, last } (first
// and last: indices of its slides).
export function textureWindows(ramps, xs, { bleed = 0, perSlide = false, width = 1920 } = {}) {
  const runs = [];
  ramps.forEach((r, i) => {
    if (r < 0 || xs[i] === null || xs[i] === undefined) return;
    const last = runs[runs.length - 1];
    if (last && last.last === i - 1 && last.ramp === r) { last.x1 = xs[i] + width + bleed; last.last = i; }
    else runs.push({ x0: xs[i] - bleed, x1: xs[i] + width + bleed, ramp: r, first: i, last: i });
  });
  if (!perSlide) return runs;
  const out = [];
  for (const run of runs) {
    for (let i = run.first; i <= run.last; i++) {
      const x0 = i === run.first ? run.x0 : (xs[i - 1] + width + xs[i]) / 2;
      const x1 = i === run.last ? run.x1 : (xs[i] + width + xs[i + 1]) / 2;
      out.push({ x0, x1, ramp: run.ramp, first: i, last: i });
    }
  }
  return out;
}
