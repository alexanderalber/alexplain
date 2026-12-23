// <demo src="..." still="..."> : a live page embedded in a slide.
//
// Keyboard, for same-origin demos:
//   - Navigation keys (arrows, space, PageUp/PageDown) go to the demo only
//     while one of its controls has focus (button, slider, input, anything
//     focusable). Clicking on empty demo background leaves focus on the
//     demo's <body>, and then those keys navigate the deck again.
//   - keys="demo" hands every key to the demo while it has focus (for demos
//     that listen on the whole page, e.g. a canvas steered with arrows).
//   - PageUp/PageDown (what a clicker sends) always navigate the deck.
//   - Keys that effect modules add (api.key) work while the demo is idle.
//   - Escape always hands the keyboard back to the deck.
// Cross-origin demos cannot be listened to; there only "pointer leaves the
// demo" gives the keyboard back.

const loaded = new WeakSet();

export function setupDemos(slides, { onNav, onKey = () => false }) {
  const perSlide = slides.map(slide => [...slide.querySelectorAll('demo')]);
  // Last message of each type, replayed to a demo when it (re)loads, so a
  // demo that loads late still learns the current theme.
  const sticky = new Map();
  // Messages go only to the origin of the demo's src: a demo that navigated
  // elsewhere does not get them. Opaque origins (file:, data:) have no name to
  // address, so they get none, with one exception: a deck opened from file://
  // (the single file of engine/standalone.py, whose demos are srcdoc frames of
  // the deck's own origin) posts to a frame whose document it can read right
  // now. '*' is the only target there; it tells the frame nothing the deck
  // could not write into it directly, and the message holds the theme name,
  // colours and font faces. A frame it cannot read gets nothing, as before.
  const origins = new WeakMap();
  const readable = iframe => { try { return !!iframe.contentDocument; } catch { return false; } };
  const post = (iframe, message) => {
    const origin = origins.get(iframe);
    const target = location.protocol === 'file:' ? (readable(iframe) ? '*' : null)
      : origin && origin !== 'null' ? origin : null;
    if (target) iframe.contentWindow?.postMessage({ alexplain: true, ...message }, target);
  };
  // State belongs to a single frame, unlike the theme. Publish before
  // assigning src so local demos can paint their export frame synchronously.
  let current = -1, printing = false;
  function state() {
    perSlide.forEach((demos, i) => {
      for (const demo of demos) {
        const iframe = demo.querySelector('iframe');
        if (origins.get(iframe) !== location.origin) continue;
        const active = !printing && i === current;
        const prev = iframe.alexplainState;
        if (prev && prev.active === active && prev.printing === printing) continue;
        iframe.alexplainState = { alexplain: true, type: 'slide', active, printing };
        if (loaded.has(iframe)) post(iframe, iframe.alexplainState);
      }
    });
  }

  for (const demos of perSlide) {
    for (const demo of demos) {
      const iframe = document.createElement('iframe');
      let origin = null;
      try { origin = new URL(demo.getAttribute('src') || '', location.href).origin; } catch { /* invalid src: no messages */ }
      origins.set(iframe, origin);
      // Clipboard only for demos of the deck's own origin; fullscreen for all.
      iframe.setAttribute('allow', origin === location.origin ? 'fullscreen; clipboard-read; clipboard-write' : 'fullscreen');
      iframe.setAttribute('title', demo.getAttribute('title') || demo.getAttribute('src') || 'demo');
      demo.append(iframe);
      const still = demo.getAttribute('still');
      if (still) {
        const img = document.createElement('img');
        img.className = 'ax-still';
        img.src = still;
        img.alt = '';
        demo.append(img);
      }
      demo.addEventListener('mouseleave', () => releaseFocus());
      iframe.addEventListener('load', () => {
        hookKeys(iframe, onNav, onKey, demo.getAttribute('keys') === 'demo');
        for (const message of sticky.values()) post(iframe, message);
        if (iframe.alexplainState) post(iframe, iframe.alexplainState);
      });
    }
  }

  // Mark the demo that holds the keyboard. :focus-within does not see focus
  // inside an iframe, so this is done by hand when focus moves.
  const allDemos = perSlide.flat();
  const sync = () => setTimeout(() => {
    for (const demo of allDemos) demo.classList.toggle('ax-has-keys', document.activeElement === demo.querySelector('iframe'));
  }, 0);
  for (const ev of ['blur', 'focus', 'focusin', 'focusout']) window.addEventListener(ev, sync, true);

  const load = demo => {
    const iframe = demo.querySelector('iframe');
    if (loaded.has(iframe)) return;
    loaded.add(iframe);
    iframe.src = demo.getAttribute('src');
  };

  return {
    // Load demos on the current slide and its neighbours. Once loaded, a demo
    // stays loaded, so its state survives going back and forth.
    prepare(index) {
      current = index;
      state();
      for (let i = index - 1; i <= index + 1; i++) for (const demo of perSlide[i] || []) load(demo);
    },
    print(value) {
      printing = value;
      state();
    },
    // For export: load every demo that has no still image. Resolves once all
    // of them have loaded (or after `timeout` ms, a demo may never finish).
    loadAll(timeout = 10000) {
      printing = true;
      state();
      const waits = allDemos.filter(d => !d.hasAttribute('still')).map(demo => {
        const iframe = demo.querySelector('iframe');
        const done = loaded.has(iframe) && iframe.contentDocument?.readyState === 'complete';
        const p = done ? null : new Promise(r => iframe.addEventListener('load', r, { once: true }));
        load(demo);
        return p;
      });
      return Promise.race([Promise.all(waits), new Promise(r => setTimeout(r, timeout))]);
    },
    broadcast(message) {
      sticky.set(message.type, message);
      for (const demos of perSlide) for (const demo of demos) {
        const iframe = demo.querySelector('iframe');
        // Same-origin demos can read the last theme synchronously while their
        // <head> runs (engine/demo-theme.js does), before the message arrives.
        if (message.type === 'theme') iframe.alexplainTheme = { alexplain: true, ...message };
        post(iframe, message);
      }
    },
  };
}

// Font faces the deck adds by script (<deck sans-src>), for themeMessage.
export const deckFonts = [];

// The theme message for demos: theme name, the resolved deck colours, the
// deck's font-family and the font faces of the families named in it (so a
// demo can load the same font).
export function themeMessage(theme) {
  const css = getComputedStyle(document.documentElement);
  const v = name => css.getPropertyValue(name).trim();
  const colors = { bg: v('--ax-bg'), fg: v('--ax-fg'), muted: v('--ax-muted'), line: v('--ax-line'),
    faint: v('--ax-faint'), accent: v('--ax-accent'), accent2: v('--ax-accent-2') };
  const deck = document.querySelector('deck');
  const font = (deck ? getComputedStyle(deck) : css).getPropertyValue('--ax-font').trim();
  const families = font.split(',').map(f => f.trim().replace(/^(['"])(.*)\1$/, '$2'));
  const fonts = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }   // a foreign stylesheet
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const family = r.style.getPropertyValue('font-family').trim().replace(/^(['"])(.*)\1$/, '$2');
      if (!families.includes(family)) continue;
      const base = sheet.href || document.baseURI;
      const src = r.style.getPropertyValue('src').replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_, q, u) => `url("${new URL(u, base).href}")`);
      fonts.push({ family, src, weight: r.style.getPropertyValue('font-weight').trim(),
        style: r.style.getPropertyValue('font-style').trim(), unicodeRange: r.style.getPropertyValue('unicode-range').trim() });
    }
  }
  for (const f of deckFonts) if (families.includes(f.family)) fonts.push({ ...f });
  return { type: 'theme', theme, colors, font, fonts };
}

export function releaseFocus() {
  const a = document.activeElement;
  if (a && a.tagName === 'IFRAME') {
    a.blur();
    window.focus();
  }
}

const NAV = { ArrowRight: 'next', ArrowDown: 'next', ' ': 'next', ArrowLeft: 'prev', ArrowUp: 'prev' };

function hookKeys(iframe, onNav, onKey, demoOwnsKeys) {
  let win, doc;
  try { win = iframe.contentWindow; doc = iframe.contentDocument; } catch { return; }
  if (!win || !doc) return;
  const go = (e, action) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    releaseFocus();
    onNav(action);
  };
  // Capture on the demo's window runs before the demo's own key handlers
  // (unless the demo registered window capture listeners itself).
  win.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'PageDown') return go(e, 'next');
    if (e.key === 'PageUp') return go(e, 'prev');
    if (e.key === 'Escape') { releaseFocus(); return; }
    if (demoOwnsKeys) return;
    const a = doc.activeElement;
    const idle = !a || a === doc.body || a === doc.documentElement;
    if (!idle) return;
    const action = NAV[e.key];
    if (action) return go(e, e.key === ' ' && e.shiftKey ? 'prev' : action);
    // Keys of effect modules (api.key) work in an idle demo too.
    if (e.key.length === 1 && onKey(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // A click that leaves no control focused hands the keyboard straight back,
  // so the accent frame never claims keys the demo does not get. Mouse
  // interaction inside the demo is unaffected.
  if (!demoOwnsKeys) {
    win.addEventListener('pointerup', () => setTimeout(() => {
      const a = doc.activeElement;
      if (!a || a === doc.body || a === doc.documentElement) releaseFocus();
    }, 0), true);
  }
}
