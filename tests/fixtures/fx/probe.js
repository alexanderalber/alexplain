// Test module for the effect hooks of <deck fx>, driven by tests/browser_check.mjs.
// Not an effect: it records what the engine hands it in window.__fx.
export function setup(api) {
  const log = window.__fx = { events: [], renders: [], version: api.version, waited: false };
  api.extendTags('funke', ['farbe'], { farbe: ['rot', 'blau'] });
  api.extendTags('stern');
  api.extendTags('slide', ['wackel']);
  // Module keys: x is free, t belongs to the engine (warning), y twice (warning).
  api.key('x', d => log.events.push('key x ' + d.index), 'Probe-Taste');
  api.key('t', () => log.events.push('key t'), 'belegt');
  api.key('y', () => log.events.push('key y'), 'Probe');
  api.key('y', () => log.events.push('key y2'), 'doppelt');

  const badge = document.createElement('div');
  badge.className = 'probe-hud';
  badge.textContent = 'fx';
  Object.assign(badge.style, { position: 'absolute', right: '40px', top: '30px', color: 'var(--ax-accent)' });
  api.hud.append(badge);

  api.on('slide', d => log.events.push(`slide ${d.index} ${d.from} ${d.step} ${d.jump} ${d.slide.id}`));
  api.on('theme', t => log.events.push('theme ' + t));
  api.on('fit', () => log.events.push('fit'));
  api.on('print', p => {
    log.events.push('print ' + p.printing);
    if (!p.printing) return;
    api.slides.forEach((s, i) => {
      const n = document.createElement('div');
      n.className = 'probe-print';
      p.add(i, n);
    });
  });

  // funke -> stern: a plain box glides from one to the other. stern -> funke
  // (slides b to c) uses the same morph backwards.
  api.registerMorph('funke', 'stern', (a, b, A, B, overlay) => {
    const d = document.createElement('div');
    d.className = 'probe-morph';
    overlay.append(d);
    a.style.visibility = b.style.visibility = 'hidden';
    const mix = (u, v, e) => u + (v - u) * e;
    return {
      render(e) {
        log.renders.push(Math.round(e * 100) / 100);
        Object.assign(d.style, { position: 'absolute', background: 'var(--ax-accent-2)',
          left: mix(A.x, B.x, e) + 'px', top: mix(A.y, B.y, e) + 'px', width: mix(A.w, B.w, e) + 'px', height: mix(A.h, B.h, e) + 'px' });
      },
      restore() { d.remove(); a.style.visibility = b.style.visibility = ''; },
    };
  });

  api.waitFor(new Promise(r => setTimeout(() => { log.waited = true; r(); }, 50)));
}
