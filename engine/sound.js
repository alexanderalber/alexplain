// Sound on slides.
// <slide sound="assets/x.mp3">: a sound that plays when the talk arrives on
// the slide with a single step forward. Stepping back is silent (otherwise it
// would repeat on every look back), and so are jumps and print.
// <player src="assets/x.mp3">: a play/pause button with progress bar and
// volume slider; plays only when clicked (or with P).
// Both go on, go on quietly or fade out when the talk leaves their slide
// (leave= on <player>, sound-leave= on <slide>). M mutes everything.
// The files of the current slide and its neighbours are loaded ahead, like demos.
import { warn } from './warn.js';
import { leaveGain, parseVolume, formatTime, FADE } from './core/sound.js';

const problem = (what, src, node) => warn(`${what}="${src}": Datei lässt sich nicht laden (Pfad oder Format prüfen)`, node);

// One sound: its audio element, its slide and its volume. audio.volume is
// level (from volume= or the slider) times gain (1, or less while away).
class Track {
  constructor(audio, index, { level, leave }) {
    Object.assign(this, { audio, index, level, leave, gain: 1, fade: 0 });
    this.apply();
  }
  apply() { this.audio.volume = Math.min(1, Math.max(0, this.level * this.gain)); }
  setLevel(v) { this.level = v; this.apply(); }
  fadeTo(gain, done) {
    cancelAnimationFrame(this.fade);
    const from = this.gain, t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / FADE);
      this.gain = from + (gain - from) * k;
      this.apply();
      if (k < 1) this.fade = requestAnimationFrame(step);
      else { this.fade = 0; done?.(); }
    };
    this.fade = requestAnimationFrame(step);
  }
  play() {
    cancelAnimationFrame(this.fade);
    this.fade = 0;
    this.gain = 1;
    this.apply();
    // Browsers only play after the first key press or click on the page.
    this.audio.play()?.catch?.(() => {});
  }
  pause() { cancelAnimationFrame(this.fade); this.fade = 0; this.audio.pause(); }
}

// volume= (or sound-volume=) of a node, 1 without one.
function volumeOf(node, attr) {
  if (!node.hasAttribute(attr)) return 1;
  const v = parseVolume(node.getAttribute(attr));
  if (v === null) warn(`${attr}="${node.getAttribute(attr)}": erwartet eine Zahl von 0 bis 1 oder Prozent (0.5, 50%)`, node);
  return v ?? 1;
}

// print: ?print (export.py). Nothing plays there, but missing files are still
// reported, so the export lists them.
export function setupSounds(deck, slides, { print = false } = {}) {
  const players = [...deck.querySelectorAll('slide player')];
  if (print) {
    const head = (what, src, node) => fetch(src, { method: 'HEAD' }).then(r => { if (!r.ok) problem(what, src, node); }, () => problem(what, src, node));
    for (const slide of slides) if (slide.getAttribute('sound')) head('sound', slide.getAttribute('sound'), slide);
    for (const p of players) if (p.getAttribute('src')) head('src', p.getAttribute('src'), p);
    return { prepare() {}, arrive() {}, show() {}, stop() {}, toggleMute() {}, toggleHere() {}, state: () => [] };
  }
  const tracks = [];
  let muted = false;
  const add = (audio, index, opts) => {
    const t = new Track(audio, index, opts);
    audio.muted = muted;
    tracks.push(t);
    return t;
  };

  // <slide sound>: created when first needed.
  const own = new Map();   // slide -> Track
  const get = slide => {
    const src = slide?.getAttribute('sound');
    if (!src) return null;
    let t = own.get(slide);
    if (!t) {
      const a = new Audio();
      a.preload = 'auto';
      a.addEventListener('error', () => problem('sound', src, slide), { once: true });
      a.src = src;
      t = add(a, slides.indexOf(slide), { level: volumeOf(slide, 'sound-volume'), leave: slide.getAttribute('sound-leave') || 'keep' });
      own.set(slide, t);
    }
    return t;
  };

  const built = players.map(p => buildPlayer(p, add, () => toggleMute()));

  function toggleMute() {
    muted = !muted;
    for (const t of tracks) t.audio.muted = muted;
    document.documentElement.classList.toggle('ax-muted', muted);
  }

  return {
    // Load the sounds of slide i and its neighbours.
    prepare(i) {
      for (let k = i - 1; k <= i + 1; k++) get(slides[k]);
      for (const p of built) if (Math.abs(p.track.index - i) <= 1) p.load();
    },
    // Arrived on slide i coming from slide from.
    arrive(i, from) {
      if (from === null || i !== from + 1) return;
      const t = get(slides[i]);
      if (!t) return;
      t.audio.currentTime = 0;
      t.play();
    },
    // The talk stands on slide i: sounds of other slides follow their
    // leave=, sounds of this one come back to full volume.
    show(i) {
      for (const t of tracks) {
        if (t.audio.paused) continue;
        const g = leaveGain(t.leave, t.index === i);
        if (g === t.gain && !t.fade) continue;
        t.fadeTo(g, g === 0 ? () => t.audio.pause() : null);
      }
    },
    // Silence everything (print).
    stop() { for (const t of tracks) t.pause(); },
    // M: all sounds off and on again.
    toggleMute,
    // P: start or pause the first player on slide i.
    toggleHere(i) { built.find(p => p.track.index === i)?.toggle(); },
    // For tests: what is playing, how loud.
    state: () => tracks.map(t => ({ src: t.src ?? t.audio.getAttribute('src'), slide: t.index, paused: t.audio.paused,
      volume: Math.round(t.audio.volume * 1000) / 1000, muted: t.audio.muted })),
  };
}

const ICON_PLAY = 'M8 5.5v13l11-6.5z';
const ICON_PAUSE = 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z';
const ICON_SPEAKER = 'M4 9h4l5-4v14l-5-4H4z';
const svg = (cls, inner) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;

// <player src volume leave>Label</player> becomes button, label, time,
// progress bar and volume slider. The audio element lives inside it.
function buildPlayer(el, add, toggleMute) {
  const src = el.getAttribute('src') || '';
  if (!src) warn('<player>: src fehlt', el);
  const audio = document.createElement('audio');
  audio.preload = 'auto';
  const track = add(audio, Number(el.closest('slide')?.dataset.axIndex ?? -1),
    { level: volumeOf(el, 'volume'), leave: el.getAttribute('leave') || 'stop' });

  const label = document.createElement('span');
  label.className = 'ax-player-label';
  label.append(...el.childNodes);
  el.innerHTML = `<button type="button" class="ax-play" tabindex="-1" aria-label="Abspielen">`
    + svg('', `<path class="ax-icon-play" d="${ICON_PLAY}"/><path class="ax-icon-pause" d="${ICON_PAUSE}"/>`) + `</button>`
    + `<div class="ax-player-main"><div class="ax-player-top"><span class="ax-player-time"></span></div>`
    + `<div class="ax-player-bottom"><div class="ax-player-bar"><div></div></div>`
    + `<button type="button" class="ax-speaker" tabindex="-1" aria-label="Alle Töne stumm (M)">`
    + svg('', `<path d="${ICON_SPEAKER}"/><path class="ax-icon-waves" d="M16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10"/>`
      + `<path class="ax-icon-cross" d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>`) + `</button>`
    + `<input type="range" class="ax-volume" min="0" max="100" step="1" aria-label="Lautstärke"></div></div>`;
  el.querySelector('.ax-player-top').prepend(label);
  el.append(audio);
  const [play, speaker] = el.querySelectorAll('button');
  const time = el.querySelector('.ax-player-time');
  const bar = el.querySelector('.ax-player-bar');
  const fill = bar.firstChild;
  const volume = el.querySelector('.ax-volume');

  // The whole file is fetched and played from memory: only so the bar can
  // jump around with any server (serve.py knows no range requests, and
  // without them Chrome cannot seek).
  let loading = null;
  track.src = src;
  const load = () => loading ||= !src ? Promise.resolve() : fetch(src)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })
    .then(b => { audio.src = URL.createObjectURL(b); }, () => problem('src', src, el));
  const toggle = () => (audio.paused ? load().then(() => audio.src && track.play()) : track.pause());
  // The buttons never take the focus, so Space and arrows keep turning pages.
  for (const b of [play, speaker]) b.addEventListener('mousedown', e => e.preventDefault());
  play.addEventListener('click', toggle);
  speaker.addEventListener('click', toggleMute);

  const showTime = () => {
    const d = audio.duration, c = audio.currentTime;
    time.textContent = `${formatTime(c)} / ${formatTime(d)}`;
    fill.style.width = (d > 0 ? Math.min(1, c / d) * 100 : 0) + '%';
  };
  const showState = () => {
    el.classList.toggle('ax-playing', !audio.paused);
    play.setAttribute('aria-label', audio.paused ? 'Abspielen' : 'Anhalten');
  };
  for (const ev of ['timeupdate', 'loadedmetadata', 'durationchange', 'seeked']) audio.addEventListener(ev, showTime);
  for (const ev of ['play', 'pause', 'ended']) audio.addEventListener(ev, showState);
  showTime();

  // Click or drag on the bar to jump.
  const seek = e => {
    const r = bar.getBoundingClientRect();
    if (r.width > 0 && audio.duration > 0) audio.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * audio.duration;
  };
  bar.addEventListener('pointerdown', e => { e.preventDefault(); bar.setPointerCapture(e.pointerId); seek(e); });
  bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) seek(e); });

  // The slider shows the volume set for this player (not a fade).
  const showVolume = () => volume.style.setProperty('--ax-v', volume.value + '%');
  volume.value = String(Math.round(track.level * 100));
  showVolume();
  volume.addEventListener('input', () => { track.setLevel(volume.value / 100); showVolume(); });
  // Once set, the keyboard goes back to the talk.
  volume.addEventListener('change', () => volume.blur());

  return { track, toggle, load };
}
