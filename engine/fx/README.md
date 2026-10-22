# Effekte-Module (`engine/fx/`)

Für Leute, die ein Modul schreiben. Autoren von Vorträgen lesen `engine/REFERENCE.md`.

`<deck fx="name">` lädt beim Start `engine/fx/name.js` per `import()`, mehrere Namen durch
Leerzeichen getrennt. Ein Wert mit `/` oder auf `.js` ist ein Pfad relativ zu `index.html`
(ein Modul des Vortrags selbst; so prüft `tests/fixtures/fx/` die Erweiterungspunkte).
Ohne `fx` lädt die Engine nichts davon. Fehlt ein Modul oder hat es einen Fehler, gibt es eine
Warnung `alexplain:` und der Vortrag läuft ohne.

Ein Modul exportiert `setup(api)`. Es läuft einmal, nachdem die Folien in der Ebene liegen und
bevor die Engine die Tags prüft, Diagramme zeichnet und die erste Folie zeigt. Eigene CSS-Dateien
lädt das Modul selbst (`<link>` mit `new URL('./name.css', import.meta.url)`), jede Farbe als
`--ax-*`-Variable.

| `api.` | |
|---|---|
| `version` | Engine-Version |
| `deck`, `slides` | das `<deck>` und die Liste der `<slide>` |
| `hud` | die HUD-Ebene über allem (1920 × 1080, Randstreifen über `--ax-bleed-x/-y`); im Druck ausgeblendet |
| `overlay` | Ebene der Morph-Stellvertreter, in Weltkoordinaten |
| `index`, `theme`, `printing` | aktuelle Folie, aktuelles Theme, ob die Druckansicht aktiv ist |
| `on(name, fn)` | Ereignisse, siehe unten |
| `waitFor(promise)` | `alexplain.ready` (und damit `export.py`) wartet zusätzlich darauf; nur in `setup` aufrufen |
| `extendTags(tag, attrs, values)` | eigene Tags und Attribute für die Prüfung beim Start, siehe `core/check.js`: `extendTags('spiderweb', ['spokes'])`, `extendTags('slide', ['ghost'])`, `extendTags('x', ['mode'], { mode: ['a', 'b'] })` |
| `charts` | Promise, erfüllt, wenn alle Diagramme gezeichnet sind (für `waitFor`, wenn ein eigenes Tag ein Diagramm befragt) |
| `scatter(el)` | ein gezeichnetes `<scatter>`: `{ points, repaint(points) }` mit den Punkten des aktuellen Bilds (`{x, y, r, ...}` in Folienpixeln relativ zur Box) und einer Funktion, die das Diagramm mit anderen Punkten (oder ohne Argument: wieder normal) neu malt; `null`, solange es nicht gezeichnet ist oder im Druck |
| `chart(el)` | Layout eines gezeichneten Diagramms (`<radar>`, `<histogram>`, ...) mit aufgelösten Farben (`L.ink`), oder `null`; Aufbau siehe `engine/core/<art>.js`. Ausgangspunkt für einen Morph von einem Diagramm zu einem eigenen Tag |
| `colors(el)` | Theme-Farben als `[r, g, b]` dort, wo `el` sitzt (`fg`, `bg`, `muted`, `faint`, `line`, `accent`, `accent2`, `series`) |
| `markup(frame)` | SVG-Markup aus einem Frame von Zeichen-Primitiven (`rect`, `path`, `band`, `line`, `text`, siehe `engine/chart.js`), wie es die Diagramme zeichnen |
| `registerMorph(tagA, tagB, prepare)` | Morph zwischen zwei Tags, siehe `morph.js`; wird vor den eingebauten Fällen gefragt und gilt rückwärts mit |
| `warn(msg, node)` | Warnung mit Foliennummer |
| `key(taste, fn, hilfe)` | belegt eine Buchstaben- oder Satzzeichentaste: `fn({ index, slide })` läuft beim Druck der Taste, nie in der Druckansicht; `hilfe` steht in der H-Tastenhilfe. Tasten der Engine (`T F B . H ? P M`, Ziffern, Enter, Esc, Leer) und schon belegte Tasten lehnt sie mit Warnung ab (gibt `false`). Gilt auch in einer Demo, solange dort kein Bedienelement den Fokus hat und sie nicht `keys="demo"` hat |

Ereignisse für `api.on`:

| Name | Argument | wann |
|---|---|---|
| `slide` | `{ index, slide, from, step, jump }` | nach jedem Folienwechsel und einmal beim Start (`from` null, `step` 0). `step` 1 und `jump` false ist ein Einzelschritt vorwärts |
| `theme` | Name des Themes | beim Start und bei jedem Wechsel |
| `fit` | | nach jeder Größenänderung des Fensters |
| `print` | `{ printing: true, add(i, node) }` bzw. `{ printing: false }` | Druckansicht an (`add` hängt einen Knoten an Seite i, er wird danach wieder entfernt) bzw. aus |

`prepare(a, b, A, B, overlay)` für `registerMorph` bekommt die beiden Elemente, ihre Boxen in
Weltpixeln (`{x, y, w, h}`) und die Overlay-Ebene. Es gibt `{ render(e), restore() }` zurück
(e von 0 = a bis 1 = b; `restore` räumt die Stellvertreter weg und macht die Originale wieder
sichtbar) oder `null`, dann blenden die Folien nur über. Braucht der Morph mehr Zeit als `speed`, gibt
es zusätzlich `duration` in ms an; der Übergang dauert dann so lange (wie bei `<join>`).

Beispiel: `halloween.js` (mit der Geometrie in `spooky.js`, DOM-frei und von `tests/_selftest.mjs`
geprüft). Es zeichnet seine Tags in SVG mit Klassen statt Farben (Farben in `halloween.css` aus
`--ax-*`), damit ein Theme-Wechsel ohne Neuzeichnen geht, und seine Morphs in rgb aus denselben
Variablen, damit das letzte Bild des Morphs gleich dem Standbild ist.
