// The locale for numbers and sorting: the page's lang attribute, English
// without one. DOM-free; engine/locale.js reads the attribute.
export const DEFAULT_LOCALE = 'en';

// lang: the raw attribute value (may be empty or missing). An invalid tag
// falls back too, instead of making Intl throw later.
export function pickLocale(lang) {
  const s = String(lang ?? '').trim();
  if (!s) return DEFAULT_LOCALE;
  try { return Intl.getCanonicalLocales(s)[0]; } catch { return DEFAULT_LOCALE; }
}
