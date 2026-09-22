// alexplain entry point. Every deck loads this file as an ES module:
//   <script type="module" src="engine/alexplain.js"></script>
// Module scripts run after parsing, so the <deck> is already in the DOM.
import { boot } from './deck.js';

boot();
