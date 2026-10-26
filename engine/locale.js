// The page's locale for numbers and sorting (<html lang>, English without one).
// The rule lives in core/locale.js.
import { pickLocale } from './core/locale.js';

export const pageLocale = () => pickLocale(document.documentElement.lang);
