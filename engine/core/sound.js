// Sound: <slide sound> and <player>. What happens to a sound when the talk
// leaves its slide, volume values, the time display. DOM-free.

// leave="keep|duck|stop": go on, go on quietly, fade out and pause.
export const LEAVE = ['keep', 'duck', 'stop'];
// Share of its volume a ducked sound keeps.
export const DUCK = 0.25;
// Fades on leaving and coming back, in ms.
export const FADE = 800;

// Gain of a playing sound: 1 on its own slide, else by leave=.
export function leaveGain(leave, here) {
  if (here) return 1;
  return leave === 'duck' ? DUCK : leave === 'stop' ? 0 : 1;
}

// volume="0.8" or "80%" -> 0.8, clamped to 0..1. null for anything else.
export function parseVolume(text) {
  const m = /^\s*(\d*\.?\d+)\s*(%?)\s*$/.exec(String(text ?? ''));
  if (!m) return null;
  const v = Number(m[1]) / (m[2] ? 100 : 1);
  return Math.min(1, Math.max(0, v));
}

// 83.4 -> "1:23"; an hour and more -> "1:02:03". Unknown -> "–:––".
export function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '–:––';
  const s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
