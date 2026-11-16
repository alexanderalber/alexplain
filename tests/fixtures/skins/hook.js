// Test module for tests/fixtures/skins/cycle.html and turn.html: records the
// effect hooks skin, theme and slide (with the kind of change) in
// window.__skinHooks. Driven by tests/browser_check.mjs.
export function setup(api) {
  const log = window.__skinHooks = [];
  api.on('skin', s => log.push('skin ' + s));
  api.on('theme', t => log.push('theme ' + t));
  api.on('slide', d => log.push('slide ' + d.index + ' ' + d.kind));
}
