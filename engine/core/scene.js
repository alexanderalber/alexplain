// <deck texture-params="...">: scene parameters of the texture for one deck,
// over the defaults in engine/texture.js. A comma-separated list of
// "name value" pairs, e.g. "quarter 0.15, circle 0.5". No DOM access here;
// texture.js applies the result.

export function parseSceneParams(text, known) {
  const params = {}, problems = [];
  for (const part of String(text ?? '').split(',')) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const [name, value] = words, x = Number(value);
    if (!(name in known)) problems.push(`texture-params: unbekannter Parameter "${name}", erlaubt sind ${Object.keys(known).join(', ')}`);
    else if (words.length !== 2 || value === '' || !Number.isFinite(x)) problems.push(`texture-params: "${part.trim()}" ist kein Paar aus Name und Zahl`);
    else params[name] = x;
  }
  return { params, problems };
}
