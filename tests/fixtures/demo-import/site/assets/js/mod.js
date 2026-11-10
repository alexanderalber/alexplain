// ES module of the demo-import fixture: a relative and a root-absolute import,
// and an asset next to the module.
import { one } from './helper.js';
import { two } from '/assets/js/two.js';
export const moduleValue = one + two;
export const shapeUrl = new URL('../files/shape.json', import.meta.url).href;
