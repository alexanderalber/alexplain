# alexplain: Referenz für das Schreiben von Vorträgen

Diese Datei ist die einzige Doku für Autoren, ob Mensch, Claude oder Copilot. Sie reist mit
jeder Engine-Kopie mit und beschreibt genau die Engine in `engine/VERSION`.
Was hier nicht steht, gibt es nicht. Erfinde keine Tags oder Attribute.

## Stil: das ist gewollt, nicht verhandelbar

- **Eine Aussage pro Folie.** Lieber drei Folien als eine volle. Viele Folien sind normal.
- **Kein Fließtext.** Höchstens ein Satz, oder eine kurze Liste mit bis zu drei Punkten.
- **Eine Schrift, eine Größe.** Keine eigenen `font-size`-Angaben. Ausnahme: `<small>` für
  Quellenangaben.
- **Weiß auf Grau, so wenig Farbe wie möglich.** Farben nur über die Variablen unten, niemals
  als Hex-Wert in der Folie. Die Akzentfarbe (`.accent`) sparsam einsetzen, höchstens für eine
  Sache pro Folie.
- **Überschriften sind optional.** Oft reicht ein Bild oder ein Diagramm allein.
- Eigene Illustrationen als **Inline-SVG** mit `stroke="var(--ax-line)"`, `fill="none"` bzw.
  `var(--ax-accent)`. Dann folgen sie dem Theme. Externe SVG-Dateien per `<img>` behalten
  ihre festen Farben: das ist richtig für Fotos und Grafiken, die sich nicht ändern sollen.

## Aufbau eines Vortragsordners

```
index.html     die Folien (das Einzige, was man normalerweise bearbeitet)
assets/        Bilder, Daten (CSV/JSON), SVG-Grafiken
demos/         Live-Demos als eigene HTML-Seiten
engine/        Kopie der Engine, nicht bearbeiten
serve.py       Server starten: python serve.py (öffnet den Browser)
```

Der Vortrag braucht einen lokalen Server (ES-Module, Demos). Doppelklick auf `index.html`
reicht nicht. Der Server schickt `Cache-Control: no-store`, ein Reload (F5) zeigt also immer
den aktuellen Stand und bleibt auf derselben Folie (die Adresse enthält `#nummer` oder `#id`).

## Grundgerüst

```html
<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <title>Titel</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="engine/alexplain.css">
  <script type="module" src="engine/alexplain.js"></script>
</head>
<body>
<deck>
  <slide> ... </slide>
  <slide> ... </slide>
</deck>
</body>
</html>
```

`<deck>`, `<slide>` und `<demo>` sind eigene Tags. Sie brauchen immer ein schließendes Tag,
auch `<demo ...></demo>`.

## `<deck>`: Attribute

| Attribut | Wirkung | Standard |
|---|---|---|
| `theme="grey"` | Start-Theme: `grey`, `dark` oder `light` | `grey` |
| `themes="grey light"` | Reihenfolge, durch die die Taste T schaltet | `grey light` |
| `font="serif"` | ganzer Vortrag in Computer Modern statt Inter | Inter |
| `footer="links \| rechts"` | Fußzeile; `\|` trennt linkes und rechtes Ende. `{n}` = Foliennummer, `{total}` = Anzahl | keine |
| `progress` | dünner Fortschrittsbalken am unteren Rand | aus |
| `speed="700"` | Dauer des Folienwechsels in ms | 700 |
| `gap="0"` | Abstand zwischen Folien auf der Fläche, in px | 0 |

## `<slide>`: Attribute und Layouts

Jede Folie ist 1920 × 1080 Pixel groß und wird auf den Bildschirm skaliert. Alle Maße in
Folien sind in diesen Pixeln gemeint. Ist der Bildschirm nicht 16:9 (Beamer mit 16:10,
Browserfenster mit Leisten), bleibt der Inhalt im 16:9-Bereich, die Ränder zeigen die
Hintergrundfarbe. Bilder mit `layout="full"` und der Fortschrittsbalken reichen bis an den
Bildschirmrand.

| Attribut | Wirkung |
|---|---|
| `id="intro"` | Name der Folie; erscheint in der Adresse (`#intro`), stabiler als Nummern |
| `bare` | Fußzeile und Fortschrittsbalken auf dieser Folie ausblenden (Titel- und Schlussfolie) |
| `layout="full"` | das erste `<img>`/`<video>` füllt die ganze Folie (Anschnitt); ein `<h1>` liegt darüber |
| `layout="split"` | zwei Spalten nebeneinander, je ein Kindelement; ein `<h1>` steht darüber |

**Standard-Layout:** Alle Kinder stehen zentriert untereinander (horizontal und vertikal).

**Titel:** Ein direktes Kind `<h1>` ist der Folientitel. Er steht immer an derselben Stelle
oben links, auf jeder Folie und in jedem Layout. Der restliche Inhalt wird im Raum darunter
zentriert. Für eine zentrierte Titelfolie `<h2>` benutzen, nicht `<h1>`.

**Bilder** (`<img>`, `<video>`, `<canvas>`, Inline-`<svg>`) schrumpfen automatisch, bis sie
passen, und behalten dabei ihr Seitenverhältnis.

## Freie Platzierung: `at`

Jedes Element in einer Folie kann mit `at="x y b h"` oder `at="x y"` absolut platziert werden,
in Folienpixeln, gemessen von oben links:

```html
<slide>
  <img src="assets/foto.jpg" at="120 200 800 600">
  <p at="1000 440 800 200" style="text-align:left">Ein Satz daneben.</p>
</slide>
```

Freie Platzierung mit normalem Fluss auf derselben Folie zu mischen geht, ist aber selten nötig.

## Text

- `<h1>` Titel, `<h2>`/`<h3>` zentrierte Überschriften ohne Titelposition, `<p>`, `<ul>`/`<ol>`.
- Alles in derselben Größe und Stärke, auch Überschriften sind nicht fett. Hervorhebung
  sparsam mit `<b>`. `<small>` oder `.small` für Quellen und Fußnoten.
- Klassen: `.muted` (gedämpft), `.accent` (Akzentfarbe), `.serif` (Computer Modern),
  `.sans` (Inter).
- Formeln: Computer Modern mit Unicode (`<i>x</i>² + α → ∞`), ohne TeX-Engine. Enthalten
  sind lateinische und griechische Buchstaben, Pfeile und mathematische Operatoren.

## Farben und Themes

Nur diese Variablen benutzen:

| Variable | Bedeutung |
|---|---|
| `var(--ax-bg)` | Hintergrund |
| `var(--ax-fg)` | Text |
| `var(--ax-muted)` | gedämpfter Text |
| `var(--ax-line)` | Linien, Umrisse |
| `var(--ax-faint)` | sehr zurückhaltende Linien, Hilfsraster |
| `var(--ax-accent)` | die eine Akzentfarbe |
| `var(--ax-stroke)` | Standard-Linienstärke (4px) |

Themes: `grey` (Hausstil, weiß auf Mittelgrau), `dark` (weiß auf fast Schwarz), `light`
(schwarz auf weiß). T schaltet während des Vortrags um.

## Live-Demos: `<demo>`

```html
<slide>
  <demo src="demos/simulation.html"></demo>
</slide>
```

- Die Demo ist eine eigene HTML-Seite und läuft als eingebettetes Fenster (iframe) in der Folie.
  Allein auf einer Folie füllt sie die ganze Folie, mit `<h1>` den Raum unter dem Titel, mit
  `at` eine feste Box.
- Geladen wird sie, sobald man die Nachbarfolie erreicht. Danach bleibt sie geladen und behält
  ihren Zustand beim Hin- und Herblättern.
- **Tastatur:** Pfeile und Leertaste gehören der Demo, solange dort ein Bedienelement (Knopf,
  Regler, Eingabefeld) den Fokus hat; ein Rahmen in der Akzentfarbe zeigt das an. Ein Klick
  auf leeren Demo-Hintergrund, **Esc** oder die Maus aus der Demo heraus geben sie dem Vortrag
  zurück. **Bild↑/Bild↓** (Presenter-Clicker) blättern immer.
  Demos, die Pfeiltasten auf der ganzen Seite auswerten (etwa ein Canvas-Spiel), bekommen
  `keys="demo"`: dann gehören ihnen alle Tasten, bis Esc oder Maus raus.
  Das alles gilt für Demos vom selben Server (same-origin). Demos von anderen Adressen kann die
  Engine nicht belauschen, dort hilft nur „Maus raus“.
- Demos außerhalb des Vortragsordners (etwa `../docs/simulation.html`): in `serve.py` `ROOT` auf
  den gemeinsamen Elternordner setzen, sonst sind sie nicht erreichbar.
- `still="assets/simulation.png"`: Standbild für den späteren PDF-Export (noch ohne Wirkung).
- **Theme an Demos:** Die Engine schickt jeder Demo per `postMessage`
  `{alexplain: true, type: 'theme', theme: 'grey'|'dark'|'light'}`, beim Laden und bei jedem
  Wechsel. Eine Demo kann darauf hören, muss aber nicht.

## Tasten beim Vortrag

| Taste | Wirkung |
|---|---|
| → ↓ Bild↓ Leertaste Enter | nächste Folie |
| ← ↑ Bild↑ Umschalt+Leertaste | vorige Folie |
| Pos1 / Ende | erste / letzte Folie |
| Zahl, dann Enter | zu dieser Folie springen |
| T | Theme wechseln |
| F | Vollbild an/aus (F11 geht auch) |
| B oder . | Bild aus (leere Fläche), nochmal: wieder an |
| H oder ? | Tastenhilfe |

F5 lädt die Seite im Vollbild **nicht** neu (Clicker senden F5 als „Start“), außerhalb des
Vollbilds wie gewohnt. Sprünge über mehr als eine Folie sind harte Schnitte, Einzelschritte
fahren über die Fläche. Der Mauszeiger verschwindet nach 2,5 s ohne Bewegung.

## Für Skripte und Demos: `window.alexplain`

`alexplain.index`, `.total`, `.theme`, `.go(i)`, `.next()`, `.prev()`, `.setTheme(name)`.
Bei jedem Folienwechsel feuert `document` das Ereignis `alexplain:slide` mit
`detail = {index, slide}`.

## Noch nicht vorhanden (nicht benutzen)

Morph zwischen Folien, Parallax-Ebenen, Scatterplots, Diagramme, Tabellen, PDF-/PPTX-Export.
Sie kommen in späteren Engine-Versionen und werden dann hier beschrieben.
