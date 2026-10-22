# alexplain: Referenz für das Schreiben von Vorträgen

Diese Datei ist die einzige Doku für Autoren, ob Mensch, Claude oder Copilot. Sie reist mit
jeder Engine-Kopie mit und beschreibt genau die Engine in `engine/VERSION`.
Was hier nicht steht, gibt es nicht. Erfinde keine Tags oder Attribute.

## Stil: das ist gewollt, nicht verhandelbar

- **Eine Aussage pro Folie.** Lieber drei Folien als eine volle. Viele Folien sind normal.
- **Kein Fließtext.** Höchstens ein Satz, oder eine kurze Liste mit bis zu drei Punkten.
- **Eine Schrift, eine Größe.** Keine eigenen `font-size`-Angaben an HTML-Text. Ausnahme:
  `<small>` für Quellenangaben. In Inline-SVG ist `font-size` dagegen nötig und erlaubt: Es
  zählt in viewBox-Einheiten und skaliert mit der Grafik. Faustregel: Folienschrift entspricht
  etwa 1/35 der viewBox-Höhe (bei `viewBox="0 0 1920 1080"` also `font-size="31"`).
- **So wenig Farbe wie möglich.** Farben nur über die Variablen unten, niemals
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
export.py      PDF und PPTX nach export/ (siehe Export)
```

Der Vortrag braucht einen lokalen Server (ES-Module, Demos). Doppelklick auf `index.html`
reicht nicht. Ein Reload (F5) zeigt immer den aktuellen Stand und bleibt auf derselben Folie
(die Adresse enthält `#nummer` oder `#id`). Der Server schickt dafür `Cache-Control: no-store`.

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

`<deck>`, `<slide>`, `<demo>`, `<backdrop>`, `<data>`, `<scatter>`, `<bars>`, `<pie>`, `<diagram>`,
`<box>`, `<arrow>`, `<datatable>` und `<player>` sind Tags von alexplain.
Sie brauchen immer ein schließendes Tag, auch `<demo ...></demo>`.

## `<deck>`: Attribute

| Attribut | Wirkung | Standard |
|---|---|---|
| `theme="grey"` | Start-Theme: `grey`, `dark` oder `light` | `grey` |
| `themes="grey light"` | Reihenfolge, durch die die Taste T schaltet | `grey light` |
| `font="serif"` | ganzer Vortrag in Computer Modern statt Inter | Inter |
| `sans="Name"` | eine auf dem Rechner installierte Schrift statt Inter; fehlt sie, gilt Inter | Inter |
| `sans-src="assets/fonts/x.woff2, …"` | Schriftdateien aus dem Vortragsordner statt Inter, ohne Installation (siehe Eigene Schrift) | keine |
| `footer="links \| rechts"` | Fußzeile; `\|` trennt linkes und rechtes Ende. `{n}` = Foliennummer, `{total}` = Anzahl | keine |
| `progress` | dünner Fortschrittsbalken am unteren Rand | aus |
| `speed="1200"` | Dauer des Folienwechsels in ms (Fahrt und Überblendung; der Morph zwischen zwei Stufen von `<join>`, zwischen `<matrix>` und `<sankey>`, zwischen `<venn>` und `<upset>` sowie die Halloween-Morphs dauert dreimal so lang) | 1200 |
| `gap="0"` | Abstand zwischen Folien auf der Fläche, in px | 0 |
| `parallax="0.15 1.3"` | Geschwindigkeit der Bänder `bg` und `fg` relativ zu den Folien (siehe Parallax) | `0.15 1.3` |
| `texture-params="cell 600, angle 0.45"` | eigene Szene der Textur für diesen Vortrag (siehe Textur) | keine |
| `fx="name"` | lädt ein Effekte-Modul aus `engine/fx/` (siehe Effekte-Module) | keins |
| `cobwebs` | nur mit `fx="halloween"`: Spinnennetze in den Bildschirmecken (siehe Effekte-Module) | keine |
| `ghost-key="g"`, `lightning-key="l"`, `lightning-sound="…"` | nur mit `fx="halloween"`: Geheimtasten für Gespenster und Blitz, Donner dazu (siehe Effekte-Module) | keine |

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
| `transition="stay"` | Übergang von der vorigen Folie zu dieser: `travel`, `stay` oder `cut` (siehe Übergänge) |
| `texture`, `texture="red"` | Zwischenfolie mit Textur: ohne Wert die Farbe des Themes, sonst `red`, `black` oder ein Bild wie `assets/grund.jpg` (siehe Textur) |
| `sound="assets/ton.mp3"` | spielt die Datei, wenn man mit einem Schritt vorwärts auf die Folie kommt (siehe Ton) |
| `sound-volume="0.5"` | Lautstärke dieses Tons, 0 bis 1 oder Prozent (siehe Ton) |
| `sound-leave="stop"` | was der Ton tut, wenn man die Folie verlässt: `keep`, `duck`, `stop` (siehe Ton) |
| `ghost="2"` | nur mit `fx="halloween"`: beim Ankommen fliegen Gespenster vorbei (siehe Effekte-Module) |
| `lightning` | nur mit `fx="halloween"`: beim Ankommen blitzt es (siehe Effekte-Module) |
| `flashlight`, `flashlight="320"` | nur mit `fx="halloween"`: Folie im Dunkeln, die Maus ist eine Taschenlampe (siehe Effekte-Module) |

**Standard-Layout:** Alle Kinder stehen zentriert untereinander (horizontal und vertikal).

**Titel:** Ein direktes Kind `<h1>` ist der Folientitel. Er steht immer an derselben Stelle
oben links, auf jeder Folie und in jedem Layout. Der restliche Inhalt wird im Raum darunter
zentriert. Für eine zentrierte Titelfolie `<h2>` benutzen, nicht `<h1>`.

**Bilder** (`<img>`, `<video>`, `<canvas>`, Inline-`<svg>`) schrumpfen automatisch, bis sie
passen, und behalten dabei ihr Seitenverhältnis. Ein Foto an die Farben des Themes angleichen:
`<img grade>`, siehe Farben und Themes.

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
Ausnahme: Für Kästen in einem `<diagram>` zählt `at` in Rasterfeldern, nicht in Pixeln
(siehe Diagramme).

## Glas: Text über Fotos

Die Klassen `glass` und `frost` machen aus einem beliebigen Element eine Glastafel über dem
Bild, gedacht für Text über Vollbildern. Das Bild dahinter wird unscharf und etwas farbiger.
Auf der Tafel liegen eine Tönung (oben links dichter, unten rechts durchsichtiger) mit feiner
Körnung, eine Lichtkante (oben hell, unten dunkler), ein weicher Schlagschatten und runde
Ecken. Zwei schlichtere Banner-Tafeln kommen dazu: `smoke` (dunkel) und `milk` (hell), ohne
Körnung und Lichtkante.

```html
<slide layout="full">
  <img src="assets/foto.jpg" alt="">
  <div class="glass" at="160 260 900 300">
    <p>Ein Satz über dem Foto</p>
  </div>
</slide>
```

| Klasse | Wirkung | Wann |
|---|---|---|
| `glass` | leicht: schwach unscharf, das Bild bleibt erkennbar; Farbe aus dem Theme | kurzer Text, das Bild soll mitspielen |
| `frost` | Mattglas: dichter getönt und deutlich unscharf; Farbe aus dem Theme | längerer Text oder unruhige Bilder, im Look des Vortrags |
| `smoke` | Rauchglas: dunkel getönt und durchsichtig, sehr stark unscharf, dünne helle Kante, kleine Ecken, kaum Schatten, keine Körnung; weiße Schrift | Banner-Titel über einem Foto, kräftig (`<b>`) gesetzt |
| `milk` | Milchglas: milchig weiß, das Foto scheint verschwommen durch, sehr unscharf, größere Ecken, weicher Schatten; dunkle Schrift | Textblock über einem Foto, auch mehrere Absätze; ein Akzent darauf trägt |

`smoke` und `milk` folgen **nicht** dem Theme, sie sehen in grey, light und dark gleich aus.
Über einem Foto soll das Foto die Farben bestimmen. `glass` und `frost` wechseln mit T.

- Auf `layout="full"` liegen alle anderen Kinder über dem Bild, mit `at` frei platziert oder
  ohne `at` in der Mitte. Ein `<h1>` bleibt der Titel oben links; `<h1><span class="glass">…</span></h1>`
  legt ihn auf Glas.
- Bei `glass` und `frost` kommen Tönung, Textfarben, Kante und Schatten aus dem Theme und
  wechseln mit T. Die Tönung ist so dicht, dass Text und auch `class="muted"` auf der Tafel
  über hellen und dunklen Bildstellen mindestens 4,5 : 1 Kontrast haben (gemessen an den
  Beispielfolien in allen drei Themes). Im Theme grey ist `glass` deshalb dunkler als der
  Folienhintergrund.
- `smoke` und `milk` sind bewusst durchsichtiger (Tönung 40 % schwarz und 65 % weiß). Lesbar
  bleiben sie trotzdem: Die starke Unschärfe nimmt dem Foto die Struktur, und die Schriftfarben
  sind klar (weiß auf `smoke`, fast schwarz auf `milk`). Die Deckung stellt man pro Tafel
  ein, ohne Farbwerte: `<div class="smoke" style="--ax-smoke: 30%">` (durchsichtiger) oder
  `<div class="milk" style="--ax-milk: 80%">` (dichter). Für alle Tafeln eines Vortrags dasselbe
  in einem `<style>` im `<head>` nach `alexplain.css`: `:root { --ax-smoke: 50%; }`. Ebenso
  `--ax-smoke-blur`/`--ax-milk-blur` (Unschärfe, Standard 40px und 36px).
- `class="accent"` auf `smoke` wird heller, auf `milk` dunkler als die Akzentfarbe des Themes,
  damit es lesbar bleibt. Für ein Akzent-Etikett auf `milk`:
  `<small style="background: var(--ax-milk-accent); color: var(--ax-milk-tint); border-radius: 1em; padding: 0.15em 0.7em">…</small>`.
- Glas morpht: Eine Tafel mit `morph` gleitet auf die nächste Folie, auch zwischen den vier
  Klassen (etwa `glass` zu `frost` oder `smoke` zu `milk`): Tönung, Unschärfe, Kante, Ecken und
  Schatten gehen fließend über, nur die Körnung springt in der Mitte.
- Im Export (PDF und PPTX) gibt es keine Unschärfe, dort ist die Tafel stattdessen dichter getönt
  (`smoke` 60 % plus die halbe Deckung, also 80 %, `milk` ebenso 92,5 %); Schatten, Verlauf, Körnung und Kante bleiben.

## Parallax: `<backdrop>`

Ein `<backdrop>` ist ein Band hinter oder vor dem ganzen Vortrag. Beim Blättern fährt es mit
eigener Geschwindigkeit mit: hinten langsamer, vorne schneller. Das ergibt den Tiefeneffekt.
Das Band steht direkt in `<deck>`, nicht in einer Folie. Sein Inhalt ist **eine Kachel**; die
Engine wiederholt sie über den ganzen Vortrag endlos.

```html
<deck>
  <backdrop layer="bg">
    <svg viewBox="0 0 1920 1080" fill="none" stroke="var(--ax-faint)" stroke-width="5">
      <path d="M0 830 C 480 730, 1440 930, 1920 830"/>
    </svg>
  </backdrop>
  <backdrop layer="fg">
    <svg viewBox="0 0 700 1080" fill="none" stroke="var(--ax-line)" stroke-width="8">
      <path d="M0 985 H700 M350 945 V1080"/>
    </svg>
  </backdrop>
  <slide> ... </slide>
</deck>
```

- `layer="bg"` liegt hinter den Folien (Faktor 0.15), `layer="fg"` davor (Faktor 1.3). Eine
  Zahl setzt den Faktor direkt: unter 1 dahinter, über 1 davor, je kleiner, desto weiter weg
  (`layer="0.02"` für einen Mond, der kaum wandert). Die Standardwerte für `bg` und `fg`
  ändert `<deck parallax="0.15 1.3">`.
- Die Kachel ist volle Folienhöhe (1080) und behält ihr Seitenverhältnis. Inline-SVG braucht
  dafür eine `viewBox`; `viewBox="0 0 B 1080"` ergibt eine Kachel der Breite B. Ein `<img>`
  geht auch, folgt dann aber nicht dem Theme.
- Das Band wird **nahtlos**, wenn Anfang und Ende der Kachel zusammenpassen: Linien enden
  rechts auf derselben Höhe, auf der sie links beginnen, Kurven zusätzlich mit derselben
  Steigung.
- Vordergrund-Bänder sparsam und nur am Rand (etwa unten), sonst verdecken sie den Inhalt.
- Wenn die Kamera bei `transition="stay"` stehen bleibt, gleiten die Bänder trotzdem zur
  nächsten Position, die Landschaft springt also nicht.
- Beispiel: `examples/landschaft/` im Framework-Repo.

## Übergänge und Morph

Zwischen zwei aufeinanderfolgenden Folien gibt es drei Übergänge. Das Attribut
`transition` steht auf der **späteren** Folie und gilt für beide Richtungen:

| Wert | Wirkung |
|---|---|
| `travel` | die Kamera fährt seitwärts zur nächsten Folie (Standard) |
| `stay` | die Kamera bleibt stehen, die Folien blenden an Ort und Stelle über |
| `cut` | harter Schnitt, keine Animation |

**Morph:** Elemente mit demselben `morph="name"` auf zwei aufeinanderfolgenden Folien gelten als
dasselbe Ding. Beim Wechsel gleitet das Element von der alten an die neue Stelle und ändert
dabei Größe, Farbe, Hintergrund, Rahmenfarbe und Deckkraft fließend. Alles andere blendet über.

```html
<slide>
  <h1 morph="titel">Messung</h1>
  <div morph="box" at="200 380 300 300" style="border: var(--ax-stroke) solid var(--ax-line)"></div>
</slide>
<slide>
  <h1 morph="titel">Messung</h1>
  <div morph="box" at="1120 260 560 560" style="background: var(--ax-accent)"></div>
</slide>
```

- Haben zwei Folien Morph-Paare, bleibt die Kamera standardmäßig stehen (`stay`), wie in
  PowerPoint. Mit `transition="travel"` auf der späteren Folie fährt sie und die Paare gleiten
  mit.
- Namen sind pro Folie eindeutig. Ein Name, den es nur auf einer der beiden Folien gibt, hat
  keine Wirkung.
- Morphbar ist jedes HTML-Element, jedes ganze `<svg>` und jede einzelne SVG-Form (siehe
  Pfad-Morph unten).
- Ist der Inhalt gleich (etwa derselbe Titel), bleibt er ruhig stehen oder gleitet. Ist er
  verschieden, blendet der alte Inhalt in den neuen über, während die Box gleitet.
- Sprünge über mehr als eine Folie sind immer harte Schnitte, auch mit Morph.
- Manche Morphs dauern länger als `speed` (`<join>` zwischen Stufen, `<matrix>` ↔ `<sankey>`, `<venn>` ↔ `<upset>`, `<radar>` → `<spiderweb>`, `<bars>` → `<graveyard>`, `<dendrogram>` → `<deadtree>`).
  Bei `stay` bleibt der Rest im gewohnten Tempo: Die Folien blenden in den ersten `speed` ms über,
  einfache Paare (etwa ein Titel mit neuem Text) ebenso. Nur die Grafik nimmt sich ihre Zeit. Bei
  `travel` fährt die Kamera so lange wie der längste Morph.

### Pfad-Morph: eine Form wird zur anderen

Steht `morph` auf einer **SVG-Form** statt auf dem ganzen `<svg>`, verwandelt sich die Form
selbst: Aus einem Dreieck wird ein Kreis, aus einem Stern ein Ring. Formen sind `<path>`,
`<circle>`, `<ellipse>`, `<rect>`, `<polygon>`, `<polyline>` und `<line>`, in beliebiger
Kombination.

```html
<slide>
  <svg at="660 240 600 600" viewBox="0 0 100 100">
    <polygon morph="form" points="50,10 93,85 7,85" style="fill: none; stroke: var(--ax-fg); stroke-width: 1.5"/>
  </svg>
</slide>
<slide>
  <svg at="660 240 600 600" viewBox="0 0 100 100">
    <circle morph="form" cx="50" cy="50" r="40" style="fill: var(--ax-accent)"/>
  </svg>
</slide>
```

- Die beiden Formen dürfen in verschiedenen `<svg>` mit verschiedener Größe, Stelle,
  `viewBox` und `transform` stehen; die Form wandert dann auch dorthin.
- Füllung, Linienfarbe, Linienstärke und Deckkraft gehen fließend über. `none` blendet ein
  oder aus; so wird aus einer Umrisslinie eine Fläche. Strichmuster (`stroke-dasharray`) gehen
  nur bei gleich vielen Werten fließend über, sonst springen sie zur Hälfte. Linienenden,
  Ecken und `fill-rule` springen ebenfalls zur Hälfte.
- Pfade mit mehreren Teilen (`M … Z M … Z`, etwa ein Ring mit Loch): Die Teile paaren sich
  in Reihenfolge. Fehlt einer Form ein Teil, wächst er aus einem Punkt oder schrumpft in
  einen.
- Offene Pfade (Linie, Welle) und geschlossene Formen lassen sich mischen.
- `morph` entweder auf das ganze `<svg>` oder auf Formen darin, nicht auf beides. Eine Form,
  deren Partner keine Form ist, morpht nicht; die Folien blenden dann nur über.
- Die Geometrie muss in den Attributen stehen (`d`, `r`, `points` …), nicht in CSS.
- Texte (`<text>`) und Gruppen (`<g>`) in einem SVG morphen nicht, auch mit `morph`; sie
  blenden mit der Folie über.
- Während des Übergangs liegt die Form über dem übrigen Folieninhalt.
- Beispiel: `examples/rundgang/` im Framework-Repo, Teil „Formen“.

## Streudiagramme: `<data>` und `<scatter>`

Daten werden einmal im Vortrag deklariert, direkt in `<deck>`. Jede Folie zeigt sie dann mit
eigenem Mapping. Zwei aufeinanderfolgende Diagramme mit demselben `morph` und denselben Daten
morphen **Punkt für Punkt**: Jeder Punkt gleitet an seine neue Stelle, Achsen und Ticks
gleiten mit.

```html
<deck>
  <data id="touren" src="assets/touren.csv" key="name"></data>

  <slide>
    <h1>Höhenmeter über Strecke</h1>
    <scatter morph="touren" data="touren" x="strecke" y="hoehenmeter log" y-label="Höhenmeter"></scatter>
  </slide>
  <slide>
    <h1>Nach Region</h1>
    <scatter morph="touren" data="touren" x="region" y="hoehenmeter log" color="dauer" y-label="Höhenmeter"></scatter>
  </slide>
</deck>
```

**`<data>`** (direkt in `<deck>`, nicht in einer Folie):

| Attribut | Wirkung |
|---|---|
| `id="touren"` | Name, auf den sich `<scatter data="…">`, `<bars>`, `<pie>` und `<datatable data="…">` beziehen |
| `src="assets/x.csv"` | CSV (Trenner `,` `;` oder Tab, erste Zeile = Spaltennamen) oder JSON (Liste von Objekten). Bei `;` gilt auch das Dezimalkomma (`1,5`). |
| `key="name"` | Spalte, die einen Punkt benennt: Über sie gilt ein Punkt auf zwei Folien als derselbe, sie steht oben im Tooltip, und `highlight`/`label` beziehen sich auf sie. Ohne `key` zählt die Zeilennummer. |

Kleine Datensätze können ohne `src` direkt als CSV im Tag stehen, eine Zeile pro Datensatz.
Eine Spalte gilt als Zahl, wenn jeder nicht leere Wert eine Zahl ist, sonst als Text.

**`<scatter>`**: füllt wie ein Bild den freien Platz der Folie (unter dem Titel, in einer
`split`-Spalte oder in einer `at`-Box).

| Attribut | Wirkung |
|---|---|
| `data="touren"` | welche Daten (Pflicht) |
| `x="strecke"`, `y="hoehenmeter"` | Spalten für die Achsen (Pflicht). Der Zusatz ` log` macht die Achse logarithmisch (`y="hoehenmeter log"`). Eine Textspalte ergibt eine **kategoriale Achse**: Die Punkte stehen dann als Schwarm (Beeswarm) nebeneinander, die Kategorien alphabetisch sortiert. |
| `color="dauer"` | Spalte für die Farbe. Bei Zahlen mit Farbskala daneben (` log` geht auch), bei Text mit Legende. Punkte ohne Wert sind blass. |
| `cmap="viridis"` | Colormap für `color`, siehe unten. Standard `viridis` |
| `size="strecke"` | Spalte für die Punktgröße (Fläche proportional zum Wert) |
| `r="8"` | Punktradius in Folienpixeln. Bei tausenden Punkten kleiner wählen (`r="4"`) |
| `x-label`, `y-label`, `color-label` | Achsentitel; Standard ist der Spaltenname, `x-label=""` blendet ihn aus |
| `x-range="0 100"`, `y-range`, `color-range` | feste Bereiche statt automatisch aus den Daten |
| `where="jahr < 2020; region = Alpen"` | nur Zeilen, für die alle Bedingungen gelten (`= != < <= > >=`, getrennt durch `;`) |
| `highlight="W039, W067"` | diese Punkte (Werte der `key`-Spalte) in der Akzentfarbe, obenauf |
| `label="W039, W067"` | diese Punkte fest beschriften |
| `shadow`, `shadow="off"` | weicher Schlagschatten unter den Punkten. Ohne Attribut entscheidet das Theme: an in grey (dort heben sich die Punkte damit besser ab), aus in dark und light. `shadow` erzwingt ihn, `shadow="off"` schaltet ihn ab. Farbe und Stärke aus `--ax-shadow`. Im Morph blendet er ein und aus |
| `mark="density"` | Dichte statt Punkten, siehe unten. Standard `points` |
| `bandwidth="0.5"` | nur bei `mark="density"`: Glättung als Faktor auf den automatischen Wert (kleiner = feiner). Standard `1` |
| `morph="touren"` | Morph mit dem Diagramm gleichen Namens auf der Nachbarfolie |

- **Tooltip:** Die Maus über einem Punkt zeigt seinen Namen und die Werte der
  dargestellten Spalten.
- **Morph:** Nur zwischen Diagrammen mit denselben `data`. Bleibt eine Achse dieselbe Zahlenspalte,
  gleiten ihre Ticks mit den Werten; wechselt die Spalte, blenden die Ticks über. Punkte, die
  durch `where` hinzukommen oder wegfallen, blenden ein oder aus. Die Farbskala hängt nicht
  vom Filter ab, ein Punkt behält also seine Farbe. Zu anderen Arten: Punkte fliegen in die
  Segmente einer `<pie>` (siehe Balken und Torten) und fallen auf die Kurven einer `<lines>`
  (siehe Kurven).
- Achsenbereiche richten sich nach den gezeigten Punkten. Soll die Achse beim Filtern
  stillstehen, `x-range`/`y-range` setzen.
- **Colormaps:** Ohne `cmap` gilt die Colormap des Themes (siehe Farben und Themes), sie
  wechselt mit T. Eingebaut, aus den Themefarben: `ax-red` (Rottöne, hell nach dunkel), `ax-teal`
  (Türkis). Aus matplotlib: `viridis`, `plasma`, `magma`, `bone`, `pink`, `winter`,
  `coolwarm`, `managua`, `berlin`, `YlGnBu`, `GnBu`, `BuPu`, `PuRd`, `PuBuGn`. Mit `_r`
  umgekehrt (`magma_r`). Eigene Colormaps: den JSON-Export des Colormap-Designers
  (alber.me/miscellaneous/tools/colormap-designer.html) nach `assets/` legen und
  `cmap="assets/meine.json"` schreiben.
- Datenfarben sind die einzige Ausnahme von „nur Variablen“. Mit `cmap=` bleibt die Colormap
  beim Theme-Wechsel gleich, ohne folgt sie dem Theme. Achsen, Beschriftung und Punkte ohne
  `color` folgen immer dem Theme.
- **Dichte (`mark="density"`):** Bei zwei Zahlenachsen eine Dichtewolke mit vier
  Höhenlinien, bei einer Textachse eine **Violine** pro Kategorie (das Gegenstück zum
  Beeswarm; alle Violinen im selben Maßstab, größere Gruppen sind breiter). Gezeichnet in der
  Vordergrundfarbe des Themes; `color`, `size` und `cmap` wirken hier nicht, es gibt keine
  Legende. Punkte aus `highlight` und `label` bleiben als Punkte sichtbar, nur sie haben einen
  Tooltip. Der Morph funktioniert wie bei Punkten: Die Dichte fließt mit, wenn Achsen wechseln
  (sie wird in jedem Bild aus den gleitenden Punkten neu berechnet). Zwischen `points` und
  `density` blenden Punkte und Dichte ineinander; ein Beeswarm zieht sich so in seine Violine
  zusammen.
- Bis etwa 10 000 Punkte pro Diagramm bleibt auch der Morph flüssig, auf einem kräftigen
  Rechner bis etwa 20 000.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Streudiagramme“.

## Balken und Torten: `<bars>` und `<pie>`

Beide lesen aus `<data>` (siehe oben). Die Daten sind **immer breit**: eine Zeile pro Balken
(bzw. pro Segment), eine Spalte pro Serie oder Stufe. Kein langes Format, kein Umformen.

```html
<data id="freizeit" key="thema">
thema,sehr wichtig,wichtig,weniger wichtig,unwichtig
Natur,46,35,14,5
Sport,21,34,29,16
</data>

<bars data="wege" label="weg" value="2025"></bars>                                  einfach
<bars data="freizeit" label="thema" stack="sehr wichtig, wichtig, weniger wichtig, unwichtig"></bars>  gestapelt
<bars data="rad" label="viertel" group="heute ziel" err="heute_lo heute_hi"></bars>  gruppiert
<pie data="wege" label="weg" value="2025" hole="0.6" center="{sum} Befragte"></pie>  Spalte über Zeilen
<pie data="freizeit" row="Natur" of="sehr wichtig, wichtig, weniger wichtig, unwichtig"></pie>  Zeile über Spalten
<pie data="budget" levels="bereich posten" value="betrag" focus="Essen"></pie>  Sunburst (Ebenen als Spalten)
```

Spaltenlisten (`stack`, `group`, `of`, `err`) dürfen Kommas haben, müssen aber nicht: Ohne
Kommas werden Wörter zum längsten passenden Spaltennamen zusammengesetzt, `stack="sehr wichtig
wichtig"` findet also die Spalte `sehr wichtig`. Mit Kommas ist es eindeutig.

**`<bars>`**: füllt wie ein Bild den freien Platz der Folie. Waagrechte Balken, Namen links.

| Attribut | Wirkung |
|---|---|
| `data="wege"` | welche Daten (Pflicht) |
| `label="weg"` | Spalte mit den Namen der Balken; über sie gilt ein Balken auf zwei Folien als derselbe. Ohne Angabe die `key`-Spalte der `<data>` |
| `value="anzahl"` | **einfache Balken**: eine Zahlenspalte |
| `stack="a b c"` | **gestapelt**: eine Spalte pro Segment, Zahlen in den Segmenten (zu schmale ohne Zahl), Legende oben |
| `group="heute ziel"` | **gruppiert**: Balken nebeneinander, die erste Serie gefüllt, weitere umrandet, Zahl am Balkenende |
| `sort="desc"` | Reihenfolge: `desc` (größter oben, Standard bei `value`), `asc`, `none` (wie in den Daten, Standard bei `stack` und `group`) oder ein Spaltenname, auch mit Richtung (`sort="sehr wichtig"`, `sort="anzahl asc"`). Nach Wert heißt: bei `stack` nach der Summe, bei `group` nach der ersten Serie. Eine Zahlenspalte ohne Richtung sortiert absteigend, eine Textspalte aufsteigend. |
| `highlight="Rad"` | diese Zeilen hervorheben (Namen, durch Komma getrennt): Name in Akzentfarbe und größer, der Rest grau. Bei `value` wird der Balken Akzent, bei `stack`/`group` behält er seine Farben. |
| `where="2020 > 0"` | nur Zeilen, für die alle Bedingungen gelten (wie bei `<scatter>`) |
| `values="off"` | Zahlen an den Balken ausblenden; `values="1"` zeigt eine Nachkommastelle. Standard: so viele Stellen, wie die Daten haben |
| `err="lo hi"` | Fehlerbalken: Spaltenpaar unten/oben. Bei `group` ein Paar pro Serie, durch Komma getrennt (`err="heute_lo heute_hi, ziel_lo ziel_hi"`). Nicht bei `stack`. |
| `range="0 100"` | fester Wertebereich statt automatisch (die Achse beginnt immer bei 0) |
| `value-label="Befragte"` | Titel der Werteachse (waagrecht unten, bei `orient="v"` links). Standard bei `value` der Spaltenname, sonst keiner; `value-label=""` blendet ihn aus. `x-label` ist der alte Name und geht weiterhin |
| `orient="v"` | senkrechte Balken, Namen darunter |
| `legend="off"` | Legende bei `stack`/`group` ausblenden |
| `morph="name"` | Morph mit dem Diagramm gleichen Namens auf der Nachbarfolie |

**`<pie>`**: Torte, Donut oder Halbkreis, Namen und Prozente außen.

| Attribut | Wirkung |
|---|---|
| `data`, `label`, `where`, `highlight`, `morph` | wie bei `<bars>` |
| `value="anteil"` | eine Zahlenspalte: ein Segment pro Zeile |
| (ohne `value`) | `label` allein zählt die Zeilen pro Kategorie (`<pie data="personen" label="verkehrsmittel">`) |
| `row="Natur" of="a b c"` | eine Zeile (Name aus der `label`- bzw. `key`-Spalte), ein Segment pro Spalte |
| `hole="0.6"` | Loch in der Mitte als Anteil des Radius: `0` Torte (Standard), `0.6` Donut. Beim Sunburst die Scheibe in der Mitte, Standard `0.3` |
| `center="{sum} Befragte"` | Text im Loch (ab etwa `hole="0.4"`); `{sum}` wird die Summe, groß, der Rest kleiner darunter. Beim Sunburst mit `focus` die Summe des Knotens unter seinem Namen |
| `start="-90" sweep="180"` | Anfangswinkel und Gesamtwinkel in Grad, 0 = 12 Uhr, im Uhrzeigersinn. `start="-90" sweep="180"` ist ein Halbkreis (Tacho) |
| `highlight="Rad"` | das Segment rückt heraus und wird Akzent, der Rest grau |
| `turn` | dreht das hervorgehobene Segment auf 12 Uhr |
| `labels="off"` | Namen und Prozente außen ausblenden (beim Sunburst: die Namen in den Ringen) |
| `levels="bereich posten"` | **Sunburst**: eine Spalte pro Ebene, von innen nach außen, eine Zeile pro Blatt. `value` summiert, ohne `value` zählen die Zeilen. Eine leere Zelle beendet den Pfad (das Blatt liegt dann weiter innen). `label`, `row`, `of` gelten hier nicht |
| `focus="Essen"` | nur mit `levels`: zoomt in diesen Knoten; er wird die Scheibe in der Mitte (Name und Summe), seine Teile füllen den Ring. Mehrdeutige Namen als Pfad: `focus="Essen / Supermarkt"` |
| `zoom` | nur mit `levels`: Zoomen per Mausklick während des Vortrags. Klick auf ein Segment mit Unterteilung zoomt hinein, auf ein Blatt weiter außen in dessen Elternknoten, auf die Scheibe in der Mitte eine Ebene heraus (braucht `hole` > 0). Der Zoom ist flüchtig: Beim Verlassen der Folie und im Druck gilt wieder `focus` aus dem HTML. Pfeiltasten und Clicker blättern wie immer |

- **Farben:** Serie bzw. Kategorie i bekommt Farbe i aus `--ax-series` (Akzent, dunklerer
  Akzent, dann Grautöne). Die Farbe hängt an der Spalte bzw. Kategorie, nicht an der Position.
  Ein Segment behält sie also beim Sortieren und Filtern. Mehr als 5 Serien sind erlaubt, geben
  aber eine Warnung: ab der sechsten wiederholen sich die Farben. Mehr als 6 Segmente in einer
  Torte: Warnung (dann lieber Balken).
- **Negative Werte** gehen bei `value` und `group`: der Balken wächst von 0 nach links (bzw.
  unten), die Zahl steht an seinem Ende, jenseits des Fehlerbalkens. Bei `stack` zählen nur
  Werte über 0.
- **Viele Balken:** passen die Namen nicht mehr nebeneinander (etwa 40 Jahre unter senkrechten
  Balken), steht nur jeder zweite, dritte usw. da; hervorgehobene immer.
- **Morph:** Zwei `<bars>` bzw. zwei `<pie>` mit demselben `morph` und denselben `data` morphen
  Balken für Balken bzw. Segment für Segment. Werte, Reihenfolge, Hervorhebung, Achse (die
  Ticks gleiten mit der Skala) und Filter gehen fließend über; Zahlen zählen mit. Neue Balken
  wachsen aus 0, wegfallende schrumpfen. Bei `<pie>` wachsen neue Kategorien aus Breite 0 an
  ihrer Stelle, dazu gleiten Loch, Drehung und Winkel (Torte → Donut → Halbkreis). Bei
  einfachen Balken paaren sich die Balken über die Zeile, `value="2020"` → `value="2025"` zeigt
  also die Veränderung.
- **Morph zwischen Arten** (gleiche `data`, gleicher `morph`, in beide Richtungen):
  - `<pie row="Natur" of="a b c">` ↔ `<bars label="thema" stack="a b c">`: der Ring rollt sich ab
    und wird die Zeile `Natur` der gestapelten Balken; die anderen Zeilen blenden am Ende ein.
  - `<pie label="weg" value="2025">` ↔ `<bars label="weg" value="2025">`: erst ein
    100-%-Streifen, dann stellen sich die Stücke nacheinander als Balken auf (mit `orient="v"`
    am schönsten).
  - `<scatter>` ↔ `<pie label="weg">` (ohne `value`, zählt Zeilen): jeder Punkt fliegt in sein
    Segment, dann füllt sich die Fläche. Geht nur mit Punkten, nicht mit `mark="density"`.
  - Sunburst ↔ Sunburst mit denselben `levels`: Zoom über `focus` als Folienfolge. Mit `zoom`
    zoomt ein Klick in der Folie selbst; der Morph zur Nachbarfolie startet dann vom gerade sichtbaren Zoom.
    Dieselben Spalten in anderer Reihenfolge (`levels="region typ"` → `levels="typ region"`,
    beide ohne `focus`): Umgruppieren, die Blätter wandern entlang des Rings.
- Sonst (einfach gegen gestapelt oder gruppiert, waagrecht gegen senkrecht, Torte gegen Sunburst)
  gibt es keinen Morph, die Folien blenden über.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Balken und Torten“.

## Kurven: `<lines>`

**`<lines>`** zeichnet Kurven über einer Zahlenachse: Lernkurven, Verläufe über die Zeit, auf
Wunsch mit **Bändern** (Konfidenz, Quantile) und als **Dichte** aus Rohwerten. Die Segmente
sind gerade, es wird nichts geglättet.

```html
<!-- lang: eine Zeile pro Messung, series= nennt die Spalte mit den Kurven -->
<data id="lernen" src="assets/lernen.csv"></data>
<!-- runde,methode,minuten,q05,q95,q25,q75 -->
<lines data="lernen" x="runde" y="minuten" series="methode" band="q05 q95, q25 q75" reveal></lines>

<!-- breit: jede Spalte in y= ist eine Kurve -->
<lines data="preise" x="monat" y="Hokkaido, Butternut" y-label="Euro pro kg"></lines>

<!-- Dichte: die Engine schätzt die Verteilung der Werte selbst -->
<lines data="lernen" density="minuten" series="methode" where="runde = 1" fill></lines>
```

| Attribut | Wirkung |
|---|---|
| `data="lernen"` | welche Daten (Pflicht) |
| `x="runde"` | Spalte für die waagrechte Achse, muss Zahlen enthalten (Pflicht, außer mit `density`) |
| `y="minuten"` | eine Spalte: die Werte (lang, mit `series`). Mehrere Spalten (`y="a, b"` oder Namen nacheinander): jede ist eine Kurve (breit) |
| `series="methode"` | nur mit einer Spalte in `y`: die Spalte, deren Werte die Kurven trennen. Ohne: eine Kurve |
| `band="q05 q95, q25 q75"` | Bänder als Spaltenpaare (unten oben), durch Komma getrennt. Lang: alle Paare gelten für jede Kurve und liegen ineinander, das breiteste außen und am hellsten. Breit: ein Paar pro Spalte in `y`, in derselben Reihenfolge |
| `density="minuten"` | statt `x` und `y`: Kerndichteschätzung (Gauß) der Werte dieser Spalte, eine Kurve pro Serie. Fläche unter jeder Kurve 1, y-Achse „Dichte“ ab 0 |
| `bandwidth="1.5"` | nur mit `density`: Faktor auf die Bandbreite (Standard 1 = Silverman-Faustregel). Größer: glatter |
| `fill` | Fläche zwischen Kurve und Nulllinie leicht gefüllt (vor allem für `density`) |
| `where="runde >= 8"` | nur passende Zeilen (wie bei `<scatter>`) |
| `highlight="Schnitzset"` | Kurven hervorheben (Akzentfarbe, dicker, obenauf), der Rest tritt grau zurück. Mehrere durch Komma |
| `range="0 100"` | Bereich der y-Achse; Werte darüber hinaus werden am Rand abgeschnitten. Standard: aus den Daten |
| `x-range="0 120"` | Bereich der x-Achse; Kurven enden am Rand. Standard: vom kleinsten bis zum größten x (bei `density` drei Bandbreiten mehr) |
| `x-label`, `y-label` | Achsentitel. Standard: die Spaltennamen (`y` nur bei einer Spalte), bei `density` „Dichte“; `""` für keinen |
| `legend="off"` | keine Legende. Ab zwei Kurven steht sie sonst über dem Plot |
| `reveal` | die Kurven wachsen beim Ankommen auf der Folie von links nach rechts (etwa 2 × `speed`). Nicht nach einem Morph, nicht im Druck |
| `morph="name"` | Morph mit dem `<lines>` oder `<scatter>` gleichen Namens auf der Nachbarfolie |

- **Mittelung:** Mehrere Zeilen mit demselben x in einer Kurve (mehrere Läufe, Folds,
  Personen) werden gemittelt, die Bandgrenzen ebenso. Das ist eine Darstellungsregel, keine
  Statistik: Wer Median oder Quantile über die Läufe will, rechnet sie vorher aus und gibt sie
  als Spalten mit (`y="median" band="q25 q75"`).
- **Farben:** Kurve i bekommt Farbe i aus `--ax-series`, in der Reihenfolge, in der die Serien
  zum ersten Mal in den Daten stehen; eine Kurve behält ihre Farbe also über `where` hinweg.
  Bänder in der Farbe ihrer Kurve, durchscheinend (außen 12 %, jedes innere 8 % mehr).
- **Dichte:** Bandbreite nach Silverman (0,9 · min(Standardabweichung, IQR / 1,34) · n^−1/5)
  pro Serie, 200 Stützstellen. Eine Serie mit weniger als zwei verschiedenen Werten bekommt ein
  Zwanzigstel der Wertespanne.
- **Morph** `<lines>` ↔ `<lines>`: Kurven paaren sich über ihren Namen und gleiten, Bänder
  ebenso; Kurven nur auf einer Seite blenden. Bei gleicher x-Spalte gleiten die Achsen mit der
  Skala (`where`, `range`, `highlight` gehen fließend über), sonst (etwa Kurve → Dichte) gleiten
  die Kurven von Plot zu Plot.
- **Morph** `<scatter>` ↔ `<lines>` (gleiche `data`, gleicher `morph`, in beide Richtungen):
  jeder Punkt fällt auf seine Kurve, an seinem x auf den Mittelwert; bei `density` an seinem
  Wert auf die Dichte. Dann wachsen die Kurven von links, die Bänder blenden ein und die Punkte
  gehen in den Kurven auf. Der Scatter braucht Punkte (nicht `mark="density"`); die Serie eines
  Punkts kommt aus `series`, bei breiten Daten aus der Spalte in `y` des Scatters.
- Im Druck und Export als Vektor, immer ganz gezeichnet.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Kurven“.

## Diagramme: `<diagram>`, `<box>`, `<arrow>`

Kästen stehen auf einem Raster, Pfeile verbinden sie. Die Lage bestimmst du, es gibt kein
Auto-Layout. Pfeile docken selbst an den Rand ihrer Kästen an.

```html
<slide>
  <h1>Vom Korn zum Brot</h1>
  <diagram grid="8 3">
    <box name="korn" at="0 1 2 1">Korn</box>
    <box name="mehl" at="3 1 2 1">Mehl</box>
    <box name="brot" at="6 1 2 1" class="accent">Brot</box>
    <arrow from="korn" to="mehl">mahlen</arrow>
    <arrow from="mehl" to="brot">backen</arrow>
  </diagram>
</slide>
```

**`<diagram>`**: füllt wie ein Bild den freien Platz der Folie (unter dem Titel, in einer
`split`-Spalte oder in einer `at`-Box). Das Raster wird gleichmäßig skaliert und mittig
gesetzt; die Felder bleiben quadratisch.

| Attribut | Wirkung |
|---|---|
| `grid="8 3"` | Raster: Spalten und Zeilen. Ohne Angabe gerade groß genug für alle Kästen. Das ganze Raster wird mittig gesetzt, nicht die Kästen: Leere Spalten rechts schieben das Diagramm also nach links. Bei einem Aufbau über mehrere Folien auf allen dasselbe `grid` setzen, sonst ändert sich der Maßstab. |
| `morph="name"` | Morph mit dem Diagramm gleichen Namens auf der Nachbarfolie, Kasten für Kasten (siehe unten) |
| `show-grid` | zeigt Rasterlinien mit Nummern, als Hilfe beim Platzieren. Vor dem Vortrag entfernen. |

**`<box>`**: ein Kasten, direktes Kind von `<diagram>`. Inhalt ist beliebiges HTML, meist ein
Wort. Der Text ist etwas kleiner als der Folientext und bricht im Kasten um.

| Attribut | Wirkung |
|---|---|
| `at="x y b h"` | Lage in **Rasterfeldern**: Spalte, Zeile, Breite, Höhe, von oben links ab 0. Brüche gehen (`at="3.5 1 2 1"`). `at="x y"` ist ein Feld groß. Pflicht. |
| `name="teig"` | Name, auf den sich Pfeile beziehen und über den der Kasten auf der Nachbarfolie wiedererkannt wird. Kein `id` verwenden. |
| `shape="round"` | Form: `rect` (Standard), `round` (abgerundet), `circle` (Ellipse im Kasten), `none` (nur Text) |
| `fill` | gefüllt statt Umriss |
| `class="accent"` / `class="muted"` | Akzentfarbe / zurückgenommen (blasser Rahmen und Text); `accent-2` für die zweite Akzentfarbe |

Kästen halten einen kleinen Abstand zu den Rasterlinien, zwei Kästen in benachbarten
Feldern berühren sich also nicht. Für einen Pfeil mit Beschriftung dazwischen ein freies
Feld lassen.

**`<arrow>`**: ein Pfeil, direktes Kind von `<diagram>`. Der Inhalt ist die Beschriftung
(leer lassen für keine). Sie steht über waagrechten und rechts von senkrechten Pfeilen.

| Attribut | Wirkung |
|---|---|
| `from="mehl" to="teig"` | Anfang und Ende: `name` eines Kastens oder ein Rasterpunkt `"x y"` (etwa `from="0 2.5"` für einen Pfeil, der von links hereinkommt). Pflicht. |
| `route="hv"` | Linienführung: `straight` (Standard), `hv` (erst waagrecht, dann senkrecht, ein Knick), `vh` (erst senkrecht, dann waagrecht) |
| `via="3.5 4.5; 3.5 0.5"` | Stützpunkte (Rasterpunkte, durch `;` getrennt), etwa für einen Rückpfeil um andere Kästen herum. Geht vor `route`. |
| `head="both"` | Spitzen: `end` (Standard), `both`, `none` (einfache Linie) |
| `dashed` | gestrichelt |
| `flip` | Beschriftung auf die andere Seite (unter bzw. links vom Pfeil) |
| `class="accent"` / `class="muted"` | Akzentfarbe / zurückgenommen; `accent-2` für die zweite Akzentfarbe |

- `straight` ist gerade: Liegen zwei Kästen nebeneinander (ihre Zeilen überlappen), läuft der
  Pfeil waagrecht, übereinander senkrecht, sonst schräg von Mitte zu Mitte. Für saubere
  rechte Winkel Kästen auf dieselbe Zeile oder Spalte setzen oder `hv`/`vh` nehmen.
- Linien laufen gerade durch; sie weichen anderen Kästen nicht aus. Wo das nötig ist, `via`.
- **Morph:** Zwei Diagramme mit demselben `morph` auf aufeinanderfolgenden Folien morphen
  Kasten für Kasten. Kästen mit gleichem `name` (ohne `name`: mit gleichem Text) gleiten an
  ihre neue Stelle und wechseln Farbe und Größe; neue Kästen blenden ein, wegfallende aus.
  Pfeile gelten als derselbe Pfeil, wenn `from` und `to` gleich sind, und bleiben
  unterwegs an ihren Kästen. So baut man ein Diagramm über mehrere Folien auf: jede Folie
  wiederholt das ganze Diagramm und ergänzt oder hebt etwas hervor.
- Für Formeln in Kästen gilt dasselbe wie im Text (`<i>x</i>²`, `.serif`).
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Kästen und Pfeile“.

## Tabellen: `<table>` und `<datatable>`

Kleine Tabellen schreibst du als normales HTML-`<table>` mit `<tr>`, `<th>`, `<td>`. Tabellen
sind die eine Stelle mit kleinerer Schrift, weil Zahlenreihen Platz brauchen. Spalten, die nur
Zahlen enthalten, stehen automatisch rechtsbündig. Keine Rahmen, Farben oder Breiten selbst
setzen.

Größere Tabellen kommen aus `<data>` (siehe Streudiagramme) als `<datatable>`:

```html
<datatable data="touren" filter sort="strecke_km desc" rows="12"
  columns="name = Tour, region = Region, strecke_km = Strecke in km"></datatable>
```

| Attribut | Wirkung |
|---|---|
| `data="touren"` | welche Daten (Pflicht) |
| `columns="name = Tour, strecke_km = Strecke in km"` | Spalten in dieser Reihenfolge, durch Komma getrennt; `= Titel` benennt die Spalte in der Kopfzeile um. Ohne Angabe alle Spalten. |
| `sort="strecke_km desc"` | Startsortierung, `asc` (Standard) oder `desc`. Ein Klick auf einen Spaltentitel sortiert während des Vortrags um, ein zweiter kehrt um. |
| `rows="12"` | höchstens so viele Zeilen zeigen. Ohne Angabe alle; passen sie nicht auf die Folie, lässt sich die Tabelle mit dem Mausrad scrollen. |
| `where="region = Alpen"` | nur Zeilen, für die alle Bedingungen gelten (wie bei `<scatter>`) |
| `highlight="W039, W067"` | diese Zeilen (Werte der `key`-Spalte) in der Akzentfarbe |
| `filter` | zeigt ein **Filterfeld** über der Tabelle. `filter="Sommer"` füllt es vor. |

- **Filterfeld:** Tippen filtert sofort. Mehrere Wörter müssen alle in den gezeigten Zellen
  vorkommen (Groß-/Kleinschreibung egal). Eine Bedingung wie `Strecke in km > 20` oder
  `strecke_km > 20` filtert nach Wert; Spaltenname oder Spaltentitel gehen beide, Dezimalkomma
  auch. Unter der Tabelle steht, wie viele Zeilen passen (`40 von 300`).
- Solange das Filterfeld den Fokus hat, gehören ihm die Tasten. **Esc** gibt sie dem Vortrag
  zurück (der Filter bleibt stehen). **Bild↑/Bild↓** (Clicker) blättern immer. Beim
  Folienwechsel verliert das Feld den Fokus.
- Sortieren und Filtern ändern die Breite der Tabelle nicht: Die Spaltenbreiten richten sich
  nach allen Zeilen, nicht nur nach den gezeigten.
- Zahlen erscheinen im deutschen Format, pro Spalte mit gleich vielen Nachkommastellen (höchstens drei).
- Jede Zeile trägt `data-key` mit dem Wert der `key`-Spalte (ohne `key`: die Zeilennummer), für
  eigenes CSS oder Effekte-Module.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Tabellen“.

## Tabellen verbinden: `<join>`

`<join>` zeigt, wie mehrere Tabellen zusammengefügt werden, in drei Stufen mit Morph dazwischen.
Die Tabellen hängen als Kette aneinander: zu einer Zeile der oberen gehören mehrere der unteren
(zu einem Haus mehrere Besuche, zu einem Besuch mehrere Zeilen Beute).

```html
<data id="haeuser" key="haus">…</data>
<data id="besuche" key="besuch">…</data>       Spalten: besuch, haus, kostuem
<data id="beute">…</data>                       Spalten: besuch, sorte, menge (lang)

<slide><join morph="j" step="sources" tables="haeuser = Häuser, besuche = Besuche, beute = Beute"
  on="haus, besuch" pivot="sorte menge"></join></slide>
<slide><join morph="j" step="joined" …dieselben Attribute…></join></slide>
<slide><join morph="j" step="wide" …dieselben Attribute…></join></slide>
```

| Stufe | Bild |
|---|---|
| `step="sources"` | die Tabellen nebeneinander, mit ihrem Namen darüber (Standard) |
| `step="joined"` | JOIN: eine Zeile pro Zeile der letzten Tabelle, die Spalten der oberen hineinkopiert |
| `step="wide"` | Pivot: eine Zeile pro Zeile der vorletzten Tabelle, eine Spalte pro Name aus der Namensspalte |

| Attribut | Wirkung |
|---|---|
| `tables="haeuser besuche beute"` | die `<data>` von oben nach unten (Pflicht, mindestens zwei). Mit Komma lassen sie sich für die Überschrift umbenennen: `tables="haeuser = Häuser, besuche"` |
| `on="haus, besuch"` | je Tabellenpaar die verbindende Spalte. Heißt sie unten anders: `on="haus = haus_id, besuch"`. Ohne Angabe die `key`-Spalte der oberen `<data>` |
| `pivot="sorte menge"` | Namensspalte und Wertspalte für `step="wide"`. Mehrere Werte für denselben Namen werden summiert (Text: mit Komma aneinander) |
| `columns="haus = Haus, sorte = Sorte"` | wie bei `<datatable>`: Auswahl, Reihenfolge, Titel. Gilt für die lange und die breite Tabelle; die Titel auch in den Quelltabellen. Neue Spalten aus dem Pivot stehen dort, wo die Namensspalte genannt ist (sonst am Ende), und lassen sich einzeln umbenennen (`Schoko = Schokolade`) |
| `where="sorte != Lolli"` | nur Zeilen der langen Tabelle, für die alle Bedingungen gelten (Spaltennamen der langen Tabelle) |
| `highlight="H1"` | Zeilen mit diesem Schlüssel in der Akzentfarbe, in allen Stufen (in den Quellen auch die Zeilen, aus denen sie stammen) |
| `duration="5000"` | Dauer des Morphs zwischen zwei Stufen in ms (auf einer der beiden Folien, der größere Wert gilt). Standard: dreimal `speed` des Decks |
| `morph="name"` | Morph mit dem `<join>` gleichen Namens auf der Nachbarfolie (gleiche `tables`) |

- **Morph** (in beide Richtungen, auch über eine Stufe hinweg):
  - `sources` → `joined`: eine Welle pro Tabelle, die unterste zuerst. Die Zeilen der untersten
    Tabelle gleiten an ihren Platz. Dann kopiert jede Tabelle darüber ihre Zellen in alle Zeilen,
    zu denen sie gehören (eine Zelle fächert in mehrere Zeilen auf). Wo zwei Schlüssel zusammentreffen, leuchten sie
    kurz auf. Wartende Tabellen treten zurück, bis sie dran sind.
  - `joined` → `wide`: Zeile für Zeile der breiten Tabelle: die Werte fliegen in ihre Spalte, die
    Namen in die Kopfzeile, doppelte Kopfdaten laufen zusammen.
  - Rückwärts läuft dieselbe Bewegung rückwärts. Zwei Folien in derselben Stufe (etwa nur
    `highlight` anders) morphen in der normalen Zeit.
- **Schrift:** Alle Stufen haben dieselbe Schriftgröße: höchstens die der Tabellen (0,6 em), sonst
  so groß, dass die größte Stufe passt. Unter 16 px gibt es eine Warnung; dann `where`/`columns`
  kürzen. Grob passen 20 Zeilen und 8 bis 10 kurze Spalten auf eine Folie mit Überschrift.
- Alle Stufen stehen auf derselben Kopfzeile, die breite Tabelle sitzt also oben, wenn sie kürzer ist.
- Zeilen ohne Partner oben fallen weg (inner join). Schlüsselspalten in `--ax-accent-2`, Zahlen
  rechtsbündig im deutschen Format, Linien wie bei Tabellen. Im Druck jede Stufe als Vektor.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Tabellen verbinden“.

## Konfusionsmatrix und Sankey: `<matrix>` und `<sankey>`

Beide zeigen, wie gut etwas erkannt wird: tatsächliche Klassen gegen erkannte. Die Daten sind breit wie
bei `<bars>`: eine Zeile pro tatsächlicher Klasse, eine Spalte pro erkannter Klasse, in den Zellen
die Anzahl. Beide Tags lesen dieselben Daten und morphen ineinander: jede Zelle der Matrix wird
ihr Band im Sankey.

```html
<data id="kostueme" key="ist">
ist,Hexe,Vampir,Gespenst,Kürbis
Hexe,52,9,3,1
Vampir,11,34,4,1
Gespenst,2,6,27,0
Kürbis,1,0,2,17
</data>

<matrix morph="k" data="kostueme" label="ist" x-label="erkannt als" y-label="tatsächlich"></matrix>
<matrix morph="k" data="kostueme" label="ist" norm="row" x-label="erkannt als" y-label="tatsächlich"></matrix>
<sankey morph="k" data="kostueme" label="ist" x-label="erkannt als" y-label="tatsächlich"></sankey>
<sankey morph="k" data="kostueme" label="ist" color="correct" x-label="erkannt als" y-label="tatsächlich"></sankey>
```

**`<matrix>`**: quadratische Zellen, Zeilennamen links, Spaltennamen oben (zu lange drehen sich
um 45°), die Zahl in jeder Zelle. Füllt wie ein Bild den freien Platz.

**`<sankey>`**: links die tatsächlichen Klassen, rechts die erkannten, je ein Balken (Knoten) mit
Name und Summe; ein Band pro Zelle, so breit wie die Anzahl. Leere Zellen haben kein Band.

| Attribut | Wirkung |
|---|---|
| `data="kostueme"` | welche Daten (Pflicht) |
| `label="ist"` | Spalte mit den Namen der tatsächlichen Klassen. Ohne Angabe die `key`-Spalte der `<data>` |
| `of="Hexe Vampir Gespenst"` | die Spalten der erkannten Klassen, in dieser Reihenfolge (wie `stack` bei `<bars>`, Kommas erlaubt). Ohne Angabe alle Zahlenspalten |
| `x-label="erkannt als"` | Titel der erkannten Klassen: über den Spalten der Matrix, über den rechten Knoten im Sankey. Standard: keiner |
| `y-label="tatsächlich"` | Titel der tatsächlichen Klassen: links an der Matrix (gedreht), über den linken Knoten im Sankey. Standard: der Name der `label`-Spalte; `y-label=""` blendet ihn aus |
| `highlight="Vampir"` | diese Zeilen hervorheben (Namen, durch Komma getrennt). Matrix: die anderen Zeilen treten zurück. Sankey: ihre Bänder und ihr Knoten in Akzentfarbe, der Rest grau |
| `values="off"` | keine Zahlen (Matrix: in den Zellen, Sankey: an den Knoten); `values="1"` zeigt eine Nachkommastelle |
| `duration="5000"` | Dauer des Morphs zwischen Matrix und Sankey in ms (auf einer der beiden Folien, der größere Wert gilt). Standard: dreimal `speed` des Decks |
| `morph="name"` | Morph mit dem `<matrix>` oder `<sankey>` gleichen Namens auf der Nachbarfolie (gleiche `data`) |

Nur `<matrix>`:

| Attribut | Wirkung |
|---|---|
| `norm="row"` | Anteile statt Anzahlen, in Prozent: `row` pro Zeile (wie viel einer Klasse wohin geht), `col` pro Spalte (woraus eine Erkennung besteht), `all` an allem. Standard `none` (Anzahlen) |
| `cmap="viridis"` | Colormap der Zellen (eingebaute Namen wie bei `<scatter>`, keine JSON-Datei). Standard: die des Themes |

Nur `<sankey>`:

| Attribut | Wirkung |
|---|---|
| `color="class"` | Farbe pro tatsächlicher Klasse aus `--ax-series` (Standard). Ein rechter Knoten bekommt die Farbe der Zeile gleichen Namens |
| `color="correct"` | richtig Erkanntes (Zeile und Spalte heißen gleich; heißt keine gleich, die Diagonale, aber nur bei gleich vielen Zeilen wie Spalten) in Akzentfarbe, Fehler grau. Ohne gleiche Namen und nicht quadratisch (etwa 3 Häuser × 6 Sorten) gibt es kein „richtig“: alles grau und eine Warnung, dann `color="class"` nehmen |

- **Farben:** Matrix-Zellen nach der Colormap des Themes (`ax-teal`, `ax-red`, `plasma`): bei
  Anzahlen und `norm="all"` gegen die größte Zelle, bei `row`/`col` gegen 100 %. Eine Zeile mit
  60 % sieht also nicht perfekt aus. Zahlen hell oder dunkel, je nachdem, was mehr Kontrast gibt.
- **Morph** (in beide Richtungen):
  - `<matrix>` → `<sankey>`: Zuerst gleiten die Spaltennamen nach rechts zu ihren Knoten (die
    leer bereitstehen). Dann Zeile für Zeile: Jede Zelle wird schmal wie ihr Band (eine Null
    verschwindet dabei). Ihre Enden laufen zu den Knoten, und die Zelle biegt sich zum Band. Der
    Zeilenname gleitet mit zum linken Knoten. Die Zahlen in den Zellen blenden aus, die rechten
    Knoten füllen sich und zählen mit. Rückwärts dieselbe Bewegung rückwärts.
  - `<matrix>` ↔ `<matrix>`: Werte und Farben gleiten, `norm` wechselt die Zahlen per Überblendung,
    gleiche Art von Zahlen zählt mit.
  - `<sankey>` ↔ `<sankey>`: `color`, `highlight` und Werte gleiten.
  - Zellen oder Klassen nur auf einer Seite (anderes `of`) blenden aus bzw. ein.
- Mehr als 5 Klassen bei `color="class"`: Warnung, die Farben wiederholen sich. Grob passen 8 bis
  10 Klassen auf eine Folie.
- Im Druck und Export als Vektor.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Konfusionsmatrix und Sankey“.

## Mengen: `<venn>` und `<upset>`

Wer gehört zu welchen Mengen, und wie viele zu welcher Kombination? Die Daten haben **eine Zeile
pro Element** und eine Spalte pro Menge mit 0 oder 1 (auch `ja`/`x`/`true`; leer zählt als 0).
Beide Tags lesen dieselben Daten und morphen ineinander: jede Region des Venn-Diagramms wird ihr
Balken im UpSet-Plot.

```html
<data id="kinder" src="assets/kinder.csv" key="kind"></data>
<!-- kind,alter,Süßes,Saures,Kostüm
     K001,5,1,0,1 ... -->

<venn morph="m" data="kinder" sets="Süßes Saures Kostüm"></venn>
<upset morph="m" data="kinder" sets="Süßes Saures Kostüm"></upset>
<upset morph="m" data="kinder" sets="Süßes Saures Kostüm" sort="degree" highlight="Saures"></upset>
```

Gezählt wird **exklusiv**: ein Kind mit Süßem und Kostüm zählt nur in der Region „Süßes und Kostüm,
nicht Saures“. Die Zahlen aller Regionen ergeben zusammen die Elemente, die in mindestens einer
Menge sind. Zeilen ohne jede Menge erscheinen nicht.

**`<venn>`**: schematisch, nicht flächentreu (die Zahlen tragen die Größe): zwei Kreise
nebeneinander oder drei im Dreieck, die Zahl in jeder Region, die Mengennamen außen. Jede Menge
färbt ihren Kreis leicht mit ihrer Farbe aus `--ax-series`, Überschneidungen werden kräftiger.
Höchstens 3 Mengen; bei mehr meldet `<venn>` einen Fehler, dafür gibt es `<upset>`.

**`<upset>`**: oben ein Balken pro Kombination (nur Kombinationen mit mindestens einem Element),
die Zahl darüber. Darunter die Punktmatrix: eine Zeile pro Menge; volle Punkte zeigen, welche
Mengen der Balken meint. Links die Größe jeder Menge als Balken in ihrer Farbe. Geht auch mit mehr
als drei Mengen (bis 10; bei mehr als etwa 20 Kombinationen wird es eng).

| Attribut | Wirkung |
|---|---|
| `data="kinder"` | welche Daten (Pflicht) |
| `sets="Süßes Saures Kostüm"` | die Spalten der Mengen, in dieser Reihenfolge (Pflicht; Kommas erlaubt, wie `stack` bei `<bars>`) |
| `value="anzahl"` | Daten schon gezählt: eine Zeile pro Kombination, die Spalte nennt die Anzahl |
| `where="alter >= 10"` | nur passende Zeilen (wie bei `<scatter>`) |
| `highlight="Saures"` | Regionen bzw. Balken hervorheben, die in dieser Menge liegen; `Süßes & Kostüm` heißt: in beiden (auch zusätzlich in weiteren). Mehrere durch Komma. Der Rest tritt zurück |
| `values="off"` | keine Zahlen; `values="1"` zeigt eine Nachkommastelle |
| `duration="5000"` | Dauer des Morphs zwischen `<venn>` und `<upset>` in ms (auf einer der beiden Folien, der größere Wert gilt). Standard: dreimal `speed` des Decks |
| `morph="name"` | Morph mit dem `<venn>` oder `<upset>` gleichen Namens auf der Nachbarfolie (gleiche `data`, gleiche `sets`) |

Nur `<upset>`:

| Attribut | Wirkung |
|---|---|
| `sort="desc"` | Balken nach Größe, der größte links (Standard) |
| `sort="degree"` | erst nach Zahl der Mengen (einzelne Mengen links), dann nach Größe |

- **Morph** (in beide Richtungen):
  - `<venn>` → `<upset>`: Das Diagramm rückt in die freie Ecke links oben und wird kleiner. Dann
    fliegt Region für Region (in der Reihenfolge der Balken) zu ihrem Balken und wird zu ihm; die
    Zahl reitet mit an die Balkenspitze. Leere Regionen blenden aus. Dann fällt jeder Kreis in den
    Balken seiner Menge darunter, der Name gleitet mit, und die Punktzeile dieser Menge blendet ein.
    Rückwärts dieselbe Bewegung rückwärts.
  - `<venn>` ↔ `<venn>`: Farben gleiten (`highlight`), Zahlen zählen (`where`).
  - `<upset>` ↔ `<upset>`: Balken gleiten an ihren neuen Platz (`sort`), wachsen oder schrumpfen
    (`where`), Kombinationen nur auf einer Seite blenden aus bzw. ein.
- Im Druck und Export als Vektor.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Mengen: Venn und UpSet“.

## Radar und Histogramm: `<radar>` und `<histogram>`

**`<radar>`** (Spinnendiagramm) vergleicht wenige Dinge über mehrere Merkmale. Die Daten sind
breit wie bei `<bars>`: **eine Zeile pro Polygon, eine Spalte pro Achse**.

```html
<data id="noten" key="kostuem">
kostuem,jahr,Grusel,Bequem,Billig,Basteln,Erkennbar
Hexe,2024,6,7,6,5,9
Vampir,2024,8,4,5,3,8
Hexe,2025,7,6,5,6,9
</data>

<radar morph="r" data="noten" where="jahr = 2024" range="0 10"></radar>
<radar morph="r" data="noten" where="jahr = 2025" range="0 10" highlight="Hexe"></radar>
```

| Attribut | Wirkung |
|---|---|
| `data="noten"` | welche Daten (Pflicht) |
| `label="kostuem"` | Spalte mit dem Namen jedes Polygons. Standard: `key` der Daten |
| `of="Grusel Bequem Billig"` | die Achsen, in dieser Reihenfolge im Uhrzeigersinn ab 12 Uhr (Kommas erlaubt). Standard: alle Zahlenspalten außer denen, die `where` nennt. Mindestens 3 |
| `range="0 10"` | Wertebereich vom Mittelpunkt bis zum äußeren Ring. Standard: 0 bis zur nächsten runden Zahl |
| `where="jahr = 2025"` | nur passende Zeilen (wie bei `<scatter>`) |
| `highlight="Hexe"` | Polygon hervorheben (Akzentfarbe, kräftiger gefüllt, obenauf), der Rest tritt zurück. Mehrere durch Komma |
| `morph="name"` | Morph mit dem `<radar>` gleichen Namens auf der Nachbarfolie |

- Ringe und Speichen in `--ax-faint`, Werte der Ringe an der oberen Speiche. Polygone nach
  `--ax-series` (eine Zeile behält ihre Farbe über `where` hinweg), leicht gefüllt. Ab zwei
  Polygonen steht rechts eine Legende. Mehr als 5 Polygone: Warnung.
- **Morph** `<radar>` ↔ `<radar>` bei gleichen Achsen: Werte gleiten, Ringe wandern mit dem
  Wertebereich, Zeilen nur auf einer Seite schrumpfen in die Mitte bzw. wachsen heraus, Farben
  gleiten (`highlight`). Andere Achsen: kein Morph (Überblendung).

**`<histogram>`** zeigt, wie sich Rohdaten verteilen: die Engine bildet die Klassen selbst. Die
Daten haben **eine Zeile pro Wert**.

```html
<data id="tueten" src="assets/tueten.csv" key="kind"></data>
<!-- kind,gramm,alter
     K001,190,5 ... -->

<histogram morph="h" data="tueten" x="gramm" x-label="Gramm pro Tüte" y-label="Kinder"></histogram>
<histogram morph="h" data="tueten" x="gramm" where="alter >= 10" values></histogram>
```

| Attribut | Wirkung |
|---|---|
| `data="tueten"` | welche Daten (Pflicht) |
| `x="gramm"` | die Spalte mit den Werten (Pflicht) |
| `bins="12"` | Zahl der Klassen. Standard: nach der Zahl der Werte (5 bis 30). Ohne `range` beginnen und enden die Klassen auf runden Zahlen, die Zahl ist dann ungefähr |
| `range="100 700"` | Bereich der Klassen; mit `bins` genau so viele gleich breite Klassen. Werte außerhalb fehlen (Warnung) |
| `where="alter >= 10"` | nur passende Zeilen zählen. Die Klassen kommen aus **allen** Zeilen, damit sie beim Filtern gleich bleiben |
| `values` | Anzahl über jeder Säule (`values="off"` oder weglassen: keine) |
| `x-label="Gramm"`, `y-label="Kinder"` | Achsentitel. Standard: x der Spaltenname, y keiner |
| `morph="name"` | Morph mit dem `<histogram>` gleichen Namens auf der Nachbarfolie |

- Senkrechte Säulen ohne Lücke (2 px Fuge) in der ersten Farbe aus `--ax-series`, Achsen wie bei
  `<bars orient="v">`, die Klassengrenzen unten beschriftet (bei engen Klassen jede zweite usw.).
- **Morph** `<histogram>` ↔ `<histogram>`: Säulen wachsen und schrumpfen an ihrem Platz (`where`),
  die Zählachse gleitet mit. Bei anderen Klassen (`bins`, `range`) gleiten die Säulen der Reihe
  nach in ihre neue Breite; das sieht ordentlich aus, sagt aber weniger.
- Im Druck und Export als Vektor.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Radar und Histogramm“.

## Dendrogramm: `<dendrogram>`

Ein **Dendrogramm** zeigt das Ergebnis einer hierarchischen Clusterung: welche Dinge zuerst
zusammenfinden und auf welcher Höhe (Abstand). Die Daten stehen nicht in `<data>`, sondern als
**Newick-Text im Tag**: Klammern für die Gruppen, `Name:Länge` für jeden Ast, Semikolon am Ende.

```html
<dendrogram morph="sorten" y-label="Abstand" cut="0.6">
  (((Gummibär:0.12,Weingummi:0.12):0.23,Lakritz:0.35):0.3,
   (Schokolade:0.15,Karamell:0.15):0.3);
</dendrogram>
```

| Attribut | Wirkung |
|---|---|
| `orient="v"` | `v`: Wurzel oben, Blätter unten mit den Namen darunter (Standard). `up`: Wurzel unten, Blätter oben mit den Namen darüber (wächst wie ein Baum). `h`: Wurzel links, Blätter rechts mit den Namen daneben |
| `cut="0.6"` | gestrichelte Schnittlinie auf dieser Höhe; die Teilbäume darunter sind die Cluster und bekommen je eine Farbe aus `--ax-series` (von links nach rechts). Ohne `cut` ist der ganze Baum in `--ax-line` |
| `highlight="Lolli, Brause"` | Blätter hervorheben: Name und der Weg bis zur Wurzel in der Akzentfarbe, die übrigen Namen gedämpft |
| `y-label="Abstand"` | Titel der Höhenachse (bei `orient="h"` liegt sie unten). Standard: keiner |
| `morph="name"` | Morph mit dem `<dendrogram>` gleichen Namens auf der Nachbarfolie |

- **Newick:** `(A:0.2,B:0.2):0.5` ist ein Knoten mit den Kindern A und B (Astlängen 0,2) und
  einem eigenen Ast der Länge 0,5 nach oben. Fehlt eine Länge, gilt 1. Die Blätter stehen in der
  Reihenfolge des Textes. Namen dürfen Leerzeichen und Umlaute enthalten; mit Komma, Klammer
  oder Doppelpunkt im Namen in einfache Anführungszeichen setzen (`'Süß, sauer'`). Namen innerer
  Knoten (`(A,B)innen:1`) sind erlaubt, werden aber nicht gezeichnet. Ein Fehler im Text wird
  mit der Zeichenposition gemeldet.
- **Höhen:** alle Blätter stehen auf der Grundlinie (Höhe 0); ein Knoten sitzt auf der Höhe
  seines längsten Wegs nach unten. Bei einem Baum aus einer Clusterung sind alle Wege gleich
  lang; sind sie es nicht (mehr als ein Promille der Knotenhöhe, Rundung auf zwei oder drei
  Stellen stört also nicht), gibt es eine Warnung, gezeichnet wird trotzdem.
- Aus `scipy` kommt der Text so: `to_tree(linkage)` rekursiv ausgeben, für jeden Knoten
  `(kind1,kind2):länge` mit `länge = dist(eltern) - dist(knoten)`, Blätter als `name:dist(eltern)`.
- Namen unter den Blättern stehen aufrecht, solange sie zwischen die Blätter passen, sonst um
  90° gedreht. Die Höhenachse in `--ax-faint` mit Werten in `--ax-muted`.
- **Morph** `<dendrogram>` ↔ `<dendrogram>`: die Kanten gleiten mit ihren Blättern (eine Kante
  gehört zu der Menge der Blätter unter ihr). Kanten, die es nur auf einer Seite gibt, ziehen sich
  in ihren Elternknoten zurück und blenden aus. Namen, Schnittlinie und Achse gleiten mit; auch
  zwischen `orient="v"`, `up` und `h`.
- Im Druck und Export als Vektor.
- Beispiel: `examples/grafiken/` im Framework-Repo, Teil „Dendrogramm“.

## Text

- `<h1>` Titel, `<h2>`/`<h3>` zentrierte Überschriften ohne Titelposition, `<p>`, `<ul>`/`<ol>`.
- Alles in derselben Größe und Stärke, auch Überschriften sind nicht fett. Hervorhebung
  sparsam mit `<b>`. `<small>` oder `.small` für Quellen und Fußnoten.
- Klassen: `.muted` (gedämpft), `.accent` (Akzentfarbe), `.accent-2` (zweite Akzentfarbe),
  `.serif` (Computer Modern), `.sans` (Inter bzw. die Schrift aus `<deck sans>`/`<deck sans-src>`).
- Formeln: Computer Modern mit Unicode (`<i>x</i>² + α → ∞`), ohne TeX-Engine. Enthalten
  sind lateinische und griechische Buchstaben, Pfeile und mathematische Operatoren.

### Eigene Schrift (z. B. eine Hausschrift)

Die Engine bringt nur Inter und Computer Modern mit. Eine andere Schrift, etwa die Hausschrift
eines Unternehmens, kommt auf einem von zwei Wegen in den Vortrag:

- **`<deck sans-src>`, empfohlen:** Die Schriftdateien liegen im Vortragsordner, der Vortrag
  sieht auf jedem Rechner gleich aus, auch im Export.
- **`<deck sans="Name">`:** Die Schrift ist auf dem Rechner installiert. Auf einem Rechner ohne
  sie läuft der Vortrag still in Inter. Nur für schnelle Versuche.

```html
<deck sans-src="assets/fonts/Hausschrift-Regular.woff2, assets/fonts/Hausschrift-Bold.woff2 bold">
```

- Eine Liste mit Kommas, je Eintrag ein Pfad relativ zu `index.html`, dahinter optional
  `bold`, `italic` oder ein Gewicht `100` bis `900`. Ohne Angabe gilt normal, Gewicht 400.
- Formate: `woff2`, `woff`, `ttf`, `otf`. Keine Leerzeichen in Dateinamen.
- Nötig ist nur der normale Schnitt, denn alles steht in derselben Stärke. Den fetten Schnitt
  nur dazunehmen, wenn die Folien `<b>` benutzen; ohne ihn rechnet der Browser Fett aus dem
  normalen Schnitt aus. Kursiv nur für `<i>`/`<em>`.
- Beide Attribute zusammen gehen: `sans-src` hat Vorrang, dann die installierte Schrift aus
  `sans`, dann Inter.
- Fehlt eine Datei oder ist sie kaputt, meldet `export.py` eine Warnung, und der Text fällt
  auf die nächste Schrift der Kette zurück.
- Eine andere Schrift hat andere Laufweiten: knapp gesetzte Zeilen, Kästen und Tabellen danach
  in `export/png/` ansehen.
- **Lizenz:** Firmenschriften sind meist nicht frei weitergebbar. Die Dateien bleiben im
  Vortragsordner und gehören nie in ein öffentliches Repository oder ins alexplain-Repo;
  liegt der Vortrag in git, `assets/fonts/` in `.gitignore` eintragen, wenn das Repo nach
  außen geht. Der Export enthält die Schrift als eingebettete Teilmenge (PDF) bzw. nur als
  Bild (PPTX); ob das weitergegeben werden darf, regelt die Lizenz der Schrift.

## Farben und Themes

Nur diese Variablen benutzen:

| Variable | Bedeutung |
|---|---|
| `var(--ax-bg)` | Hintergrund |
| `var(--ax-fg)` | Text |
| `var(--ax-muted)` | gedämpfter Text |
| `var(--ax-line)` | Linien, Umrisse |
| `var(--ax-faint)` | sehr zurückhaltende Linien, Hilfsraster |
| `var(--ax-accent)` | die Akzentfarbe |
| `var(--ax-accent-2)` | die zweite Akzentfarbe, noch sparsamer (Schlüssel in `<join>`) |
| `var(--ax-stroke)` | Standard-Linienstärke (4px) |
| `--ax-glass`, `--ax-frost`, `--ax-glass-blur` | Tönung (Anteil von `--ax-glass-tint`) und Unschärfe von `.glass` und `.frost`, vom Theme gesetzt. Nicht selbst benutzen, die Klassen nehmen |
| `--ax-glass-tint`, `--ax-glass-fg`, `--ax-glass-muted`, `--ax-glass-sheen`, `--ax-glass-edge`, `--ax-glass-hi`, `--ax-glass-lo`, `--ax-glass-shadow` | übriges Aussehen der Glastafeln (Tönungsfarbe, Text und gedämpfter Text auf Glas, Verlauf oben links, Rand, Lichtkante oben und unten, Schlagschatten), vom Theme gesetzt |
| `--ax-smoke…`, `--ax-milk…` (`--ax-smoke`, `-tint`, `-blur`, `-fg`, `-muted`, `-sheen`, `-edge`, `-shadow`, `-accent`, ebenso für `milk`) | Aussehen von `.smoke` und `.milk`, in allen Themes gleich. `var(--ax-milk-accent)` und `var(--ax-milk-tint)` dürfen Folien auf einer `milk`-Tafel benutzen (Etikett), sonst die Klassen nehmen |
| `--ax-series` | Farben der Serien in `<bars>`, der Segmente in `<pie>` und der Klassen in `<sankey>`, vom Theme gesetzt (Akzent, dunklerer Akzent, dann Grautöne). Liest die Engine, nicht selbst in Folien benutzen |

Themes: T schaltet während des Vortrags um, die Reihenfolge setzt `<deck themes="…">`. Das neue
Theme wischt weich von oben rechts herein; angeglichene Bilder sind dann schon fertig.

| Theme | Aussehen | Colormap |
|---|---|---|
| `grey` | weiß auf Mittelgrau, Akzent Türkis | `ax-teal` |
| `light` | schwarz auf weiß, Akzente Rot, dazu neutrale Grautöne | `ax-red` |
| `dark` | weiß auf fast Schwarz, Akzent Rot | `plasma` |

**Textur: nur für Zwischenfolien.** Kapiteltitel, Pausen, Übergänge; nie zusammen mit Bildern,
Diagrammen oder viel Text. Alle anderen Folien bleiben einfarbig (light weiß, dark schwarz).

```html
<slide texture><h2>Kapitel 2</h2></slide>          Farbe aus dem Theme: light und grey rot, dark schwarz
<slide texture="red">…</slide>                      rot in jedem Theme
<slide texture="black">…</slide>                    schwarz in jedem Theme
<slide texture="assets/grund.jpg">…</slide>         eigenes Bild, randlos, steht still
```

- Die Textur ist ein Relief aus gewölbten Feldern auf einem schräg gestellten Raster, mit
  Schlagschatten. Sie steht still; beim Blättern läuft sie langsamer mit als die Folien
  (Parallax). Mehrere Texturfolien gleicher Farbe hintereinander zeigen eine durchgehende
  Fläche, die beim Blättern weiterwandert.
- Zwischen einer Folie mit und einer ohne Textur schiebt sich die Textur mit gewölbter Kante
  und weichem Schatten über die Folie (nur bei `travel`, bei `stay` und `cut` gibt es keine Fahrt).
- Auf roten und schwarzen Texturfolien ist die Schrift hell, auch in light, ebenso Fußzeile und
  Fortschrittsbalken. Auf Rot wird `.accent` weiß, auf Schwarz bleibt er rot.
- Im Export liegt die Textur auf den Texturfolien, still.
- Eigene Szene pro Vortrag: `<deck texture-params="…">`, eine Liste aus Name und Zahl, z. B.
  `texture-params="angle -0.3, cell 800, raised 0.5"`. Die wichtigsten Namen:
  `cell` (Rastergröße in px), `angle` (Drehung des Rasters im Bogenmaß, 0 = waagerecht),
  `breaks` (Anteil der Feldgrenzen), `cyl` (Anteil gewölbter Felder, der Rest sind Fächer),
  `quarter` (Anteil der Felder mit Viertelkreis), `circle` (große Kreise), `raised` (erhöhte
  Felder), `az`/`el` (Richtung und Höhe des Lichts). Alle Namen mit Standardwerten stehen in
  `PARAMS` in `engine/texture.js`; unbekannte Namen warnen. Werte zum Ausprobieren:
  `examples/rundgang/tune.html` im Framework-Repo, das Feld „Werte kopieren“ liefert die
  fertige Zeile. Die Farben kommen aus `--ax-texture-red` und `--ax-texture-black` (je vier
  Farben von Schatten bis Glanzlicht), im eigenen CSS des Vortrags überschreibbar.

**Fotos an das Theme angleichen: `<img grade>`.** Pro Bild entscheiden: Ohne `grade` bleibt
ein Bild wie geliefert. Mit `grade` wird es an die Farben des Themes angeglichen (Grautöne plus
Akzent), beim Theme-Wechsel neu. Die Datei bleibt unverändert; die Angleichung passiert beim
Laden im Browser.

```html
<img src="assets/foto.jpg" grade>              angeglichen, Standard (cluster, volle Stärke)
<img src="assets/foto.jpg" grade="0.5">        halb so stark
<img src="assets/foto.jpg" grade="transport">  andere Art
```

| Art | Wirkung |
|---|---|
| `cluster` | Standard. Farben nahe an einer Theme-Farbe rücken zu ihr, ferne bleiben fast, wie sie sind. Helligkeit bleibt weitgehend. |
| `global` | Mittelwert und Streuung der Farben rücken zu denen des Themes. Ändert die Stimmung des ganzen Bildes. |
| `transport` | Die ganze Farbverteilung wird auf die Theme-Farben umgelegt. Am stärksten, kann Farben erfinden. |

- Stärke als Zahl von 0 bis 1, kombinierbar: `grade="global 0.7"`.
- Gilt auch für Bilder in `<backdrop>` und `layout="full"`. Nur für Fotos und Pixelbilder
  sinnvoll, nicht für SVG.
- Große Fotos kosten beim Laden und beim Theme-Wechsel einen Moment (Bilder über 3840 px
  werden dafür verkleinert).
- Beispiel: `examples/rundgang/` im Framework-Repo, Teile „Farben und Themes“ und „Textur“.

## Ton: `<slide sound>` und `<player>`

```html
<slide sound="assets/knarzen.mp3"> ... </slide>
```

- Der Ton spielt, wenn man mit einem Schritt **vorwärts** auf die Folie kommt. Rückwärts
  bleibt es still (sonst käme er bei jedem Zurückblättern wieder), ebenso bei Sprüngen
  (Zahl + Enter, Pos1/Ende) und im Export.
- Formate: was der Browser abspielt, also `mp3`, `ogg`, `wav`. Pfad relativ zu `index.html`.
- Der Ton kommt ohne Verzögerung: Die Datei wird schon auf der Nachbarfolie geladen. Fehlt die
  Datei, warnen Browser-Konsole und `export.py`.
- Ein Ton auf der allerersten Folie spielt nicht von selbst: Browser spielen Töne erst, nachdem
  auf der Seite einmal eine Taste gedrückt oder geklickt wurde. Ab der zweiten Folie ist das im
  Vortrag immer der Fall; nach einem Neuladen (F5) einmal blättern. Für die erste Folie eine
  leere Folie davor setzen oder einen `<player>` nehmen.
- `sound-volume="0.5"` (oder `"50%"`): leiser abspielen. `sound-leave`: siehe unten,
  Standard ist hier `keep` (kurze Geräusche laufen einfach aus).

**Player:** ein Knopf zum Abspielen, für Musik, die man selbst startet.

```html
<slide id="intro" bare>
  <h2>Something's Brewing</h2>
  <player src="assets/lied.mp3" volume="0.8" leave="duck">The Oil Remembers</player>
</slide>
```

- Runder Knopf Start/Pause in der Akzentfarbe, daneben der Text aus dem Tag (darf fehlen),
  Zeit, Fortschrittsbalken (Klick oder Ziehen springt) und Lautstärkeregler. Ein Klick auf
  den Lautsprecher schaltet wie **M** alle Töne stumm.
- **P** startet oder hält den ersten Player der aktuellen Folie an, ohne Maus.
- Knöpfe nehmen keinen Fokus: Nach dem Klick blättern Leertaste und Pfeile weiter wie immer.
  Der Regler gibt die Tastatur zurück, sobald er losgelassen wird.
- `volume="0.8"` (oder `"80%"`): Startwert des Reglers, Standard 1.
- `leave`: was beim Verlassen der Folie passiert, während die Musik läuft:

| Wert | Wirkung |
|---|---|
| `stop` | blendet in 0,8 s aus und hält an (Standard beim Player) |
| `duck` | läuft auf einem Viertel der Lautstärke weiter, zurück auf der Folie wieder laut |
| `keep` | läuft unverändert weiter (Standard bei `<slide sound>`) |

- Breite 18em bei Schriftgröße 0.6em; mit `at` frei platzieren, mit `style="width: …"` breiter
  oder schmaler. Farben aus dem Theme (`--ax-accent`, `--ax-fg`, `--ax-faint`, `--ax-muted`).
- Die Datei wird beim Erreichen der Nachbarfolie ganz geladen; das Springen im Balken klappt
  deshalb mit jedem Server. Fehlt die Datei, warnen Konsole und `export.py`.
- Im Druck und Export bleibt der Platz des Players leer.
- **M** schaltet alle Töne stumm und wieder an; solange stumm, steht oben rechts ein
  durchgestrichener Lautsprecher.

## Effekte-Module: `<deck fx>`

`<deck fx="name">` lädt beim Start das Modul `engine/fx/name.js`. Ein Modul bringt eigene Tags
und Attribute mit; was es gibt, steht in diesem Abschnitt. Ohne `fx` lädt die Engine
nichts davon, und die Tags des Moduls gelten als unbekannt (Warnung). Mehrere Module durch
Leerzeichen trennen. Ein unbekannter Name gibt eine Warnung.

### `fx="halloween"`: Spinnen und Gespenster

```html
<deck fx="halloween" cobwebs ghost-key="g" lightning-key="l" lightning-sound="assets/donner.mp3">
  <slide><radar morph="tier" data="haustiere" range="0 10" highlight="Spinne"></radar></slide>
  <slide><spiderweb morph="tier"></spiderweb></slide>

  <slide ghost="2" sound="assets/buh.mp3"><h2>Buh!</h2></slide>
  <slide lightning><h2 flicker>Gewitter</h2></slide>

  <slide><bars morph="rip" data="kuerbisse" label="ursache" value="anzahl" orient="h" values></bars></slide>
  <slide><graveyard morph="rip"></graveyard></slide>

  <slide><dendrogram morph="sippe" orient="up">((Vampir:0.2,Fledermaus:0.2):0.5,Werwolf:0.7);</dendrogram></slide>
  <slide><deadtree morph="sippe"></deadtree></slide>
</deck>
```

| Tag / Attribut | Wirkung |
|---|---|
| `<spiderweb>` | ein Spinnennetz mit einer Spinne am Faden, so groß wie der Platz, den es bekommt (wie ein Diagramm). Speichen, nach innen durchhängende Ringfäden, leicht unregelmäßig |
| `spokes="8"`, `rings="6"` | Zahl der Speichen und Ringe. Standard: die des `<radar>` mit gleichem `morph`-Namen, sonst 8 und 6 |
| `seed="2"` | anderes Zufallsmuster (Standard 1; gleich bleibt gleich, auch im Druck) |
| `spider="off"` | ohne Spinne |
| `<graveyard>` | ein Friedhof: Grabsteine auf einem Erdstreifen mit Grasbüscheln, leicht schief, auf dem höchsten (oder dem hervorgehobenen) ein Kreuz. Mit einem `<bars>` gleichen `morph`-Namens: ein Stein pro Balken in dessen Reihenfolge von links nach rechts, so hoch wie der Wert (der kleinste mindestens ein Drittel des höchsten), der Name als Inschrift, mit `values` am Balken darunter „† Wert“. Die Schrift wird kleiner, wenn der Name nicht passt |
| `stones="5"` | ohne passendes `<bars>`: so viele namenlose Steine (Standard 5) |
| `cross="off"`, `grass="off"` | ohne Kreuz, ohne Gras |
| `moon="off"` | ohne Mond. Sonst steht rechts oben hinter den Steinen ein Vollmond mit schwachem Hof |
| `bat="off"` | ohne Fledermaus. Sonst fliegt alle 12 Sekunden eine Fledermaus als Silhouette vor dem Mond vorbei (die erste kurz nach dem Ankommen); im Druck hängt sie still vor dem Mond |
| `seed="2"` (an `<graveyard>`) | andere Schräglagen und Grasbüschel |
| `<deadtree>` | ein toter Baum: krummer Stamm auf einem Erdstreifen, kahle Äste mit kleinen Zweigen, an einigen hängen Fledermäuse. Mit einem `<dendrogram>` gleichen `morph`-Namens: ein Ast pro Kante, gleiche Verzweigung und Reihenfolge, die Wurzel ist die Gabel über dem Stamm, die Blattnamen stehen an den Spitzen (hervorgehobene in Akzentfarbe, dort hängt auch zuerst eine Fledermaus). Der Baum wächst in die Richtung des Dendrogramms: aus `orient="up"` (und `h`) steht er, aus `orient="v"` hängt er von der Decke. Für einen stehenden Baum also das Dendrogramm mit `orient="up"` zeichnen |
| `leaves="7"` | ohne passendes `<dendrogram>`: so viele namenlose Zweige (Standard 7) |
| `bats="2"`, `bats="off"` | Zahl der Fledermäuse. Standard: ein Drittel der Blätter, 1 bis 4; sie hängen lieber an flachen Zweigen |
| `labels="off"` | ohne Blattnamen |
| `flip="off"`, `flip="on"` | der Baum hängt von der Decke (Stamm von oben, Krone nach unten, kein Boden) bzw. steht, egal wie das Dendrogramm liegt. Gegen dessen Richtung klappt der Morph die Äste um |
| `seed="2"` (an `<deadtree>`) | andere Krümmungen, Spitzen, Fledermausplätze |
| `duration="5000"` | (an `<spiderweb>`/`<graveyard>`/`<deadtree>` oder dem Diagramm davor) Dauer des Morphs in ms. Standard: dreimal `speed` |
| `<deck cobwebs>` | Spinnennetze fest in den Bildschirmecken, über allem, schwingen leicht; in einem hängt eine kleine Spinne. Ohne Wert rechts oben und links unten, sonst die Ecken nennen: `cobwebs="tl tr"` (`tl tr bl br`) |
| `<slide ghost="2">` | kommt man mit einem Schritt vorwärts auf die Folie, fliegen so viele halbtransparente Gespenster in Wellenbahnen quer über den Bildschirm (etwa 2 bis 3 s, vor allem anderen). Rückwärts, bei Sprüngen und im Druck nicht. Nur auf Folien, die es haben, nie zufällig. Ton dazu mit `sound` (eigene Datei) |
| `<slide lightning>` | kommt man mit einem Schritt vorwärts auf die Folie, blitzt es: ein gezackter Blitzstrahl mit Verästelungen fährt von oben ins Bild, dazu zwei bis drei Lichtstöße in etwa 0,75 s über dem ganzen Bildschirm, hell auf `dark`/`grey`, dunkel und schwächer auf `light`. Wie `ghost` nicht rückwärts, nicht bei Sprüngen, nie im Druck; mit `ghost` kombinierbar. Mit `lightning-sound` donnert es dazu |
| `<deck ghost-key="g">`, `ghost-key="g 3"` | **Geheimtaste:** die Taste schickt jederzeit Gespenster vorbei (ohne Zahl zwei), wie `<slide ghost>` |
| `<deck lightning-key="l">` | **Geheimtaste:** die Taste lässt es jederzeit blitzen, wie `<slide lightning>` |
| `<deck lightning-sound="assets/donner.mp3">` | Ton zu jedem Blitz (Taste und `<slide lightning>`), von Anfang an; M schaltet ihn mit stumm. Fehlt die Datei, gibt es eine Warnung, der Blitz kommt trotzdem |
| `flicker` | an jedem Textelement (`<h1 flicker>`, `<p flicker>`, `<box flicker>`): der Text flackert wie eine kaputte Lampe, unregelmäßige kurze Einbrüche mit leichtem Schein. Mehrere Elemente flackern nicht im Gleichtakt. Nie im Druck, nicht bei „Bewegung reduzieren“ im System |
| `<datatable haunted="Hugo, Greta">` | **spukende Zeilen:** die Zeilen mit diesen Werten der `key`-Spalte zucken alle 7 bis 11 Sekunden kurz (Versatz, Schräglage, Akzentfarbe, gesperrte Buchstaben, kurz fast weg). Bleibt beim Sortieren und Filtern an der Zeile. Ein Schlüssel, den es nicht gibt, tut nichts (ohne Warnung) |
| `<slide flashlight>`, `flashlight="320"` | **Taschenlampe:** die Folie liegt im Dunkeln, ein runder Lichtkegel folgt der Maus (Start: Mitte). Der Wert ist der Radius in Pixeln (80 bis 900, Standard 260). Ecknetze und Gespenster bleiben darüber sichtbar, B und H decken alles ab. Nie im Druck |
| `<scatter alive>`, `alive="0.5"` | **lebende Punkte:** alle ein bis drei Sekunden zuckt ein zufälliger Punkt des Streudiagramms kurz, wie ein Insekt. Der Wert ist die Häufigkeit (`2` = doppelt so oft, 0.1 bis 3). Nur auf der aktuellen Folie, nie im Druck, nicht bei `mark="density"` |

- **`<radar>` → `<spiderweb>`** (gleicher `morph`-Name): Namen, Ringwerte, Legende und die übrigen
  Polygone blenden aus; das hervorgehobene Polygon (ohne `highlight` das erste) zieht sich in der
  Mitte zu einem Klumpen zusammen. Die Speichen schwenken in ihre Netzlage und werden Fäden. Die
  Ringe wandern auf ihre Fäden und hängen dann zwischen den Speichen durch. Dem Klumpen wachsen
  Beine und Kopf; die Spinne lässt sich an ihrem Faden herab und federt nach. Rückwärts genauso
  rückwärts.
- **`<bars>` → `<graveyard>`** (gleicher `morph`-Name; nur waagrechte Balken mit `value=`, also
  `orient="h"` ohne `stack`/`group`, sonst Warnung): Achsen, Gitter und Zahlen blenden aus. Jeder
  Balken richtet sich um sein Fußende auf und gleitet an seinen Platz, einer nach dem anderen,
  und wird zum Grabstein (oben rund, in Steinfarbe). Der Boden wächst von der Mitte, die Namen
  wandern auf die Steine und neigen sich mit, Gras wächst, die Werte erscheinen als „† Wert“,
  zuletzt steigt das Kreuz auf; dahinter geht der Mond auf. Rückwärts genauso rückwärts.
- **`<dendrogram>` → `<deadtree>`** (gleicher `morph`-Name): Achse, Werte, Schnittlinie und
  Titel blenden aus. Das Dendrogramm streckt sich auf die Größe der Krone (ohne Drehung). Dann
  krümmt sich jede Kante zu ihrem Ast und wird dicker, von der Wurzel nach außen; die Farben
  werden zu Rinde, der Boden und der Stamm wachsen, die Namen wandern an die Spitzen, kleine
  Zweige sprießen, zuletzt erscheinen die Fledermäuse.
  Rückwärts genauso rückwärts.
- Farben aus dem Theme: Fäden `--ax-muted`, Spinne `--ax-fg`, vorbeifliegende Gespenster `--ax-fg` mit
  Augen in `--ax-bg` (im Theme light hell mit schwarzem Umriss und schwarzen Augen). Auf Texturfolien
  gelten deren Farben.
- Die Geheimtasten stehen in der H-Tastenhilfe (wer sie verstecken will, drückt H nicht vor
  Publikum). Sie wirken auch in einer ruhenden Demo, siehe Tasten beim Vortrag.
- **Druck und Export:** alles still. `<spiderweb>`, `<graveyard>` und `<deadtree>` stehen an ihrem Platz, kein
  Vorbeiflug, kein Blitz, kein Flackern, kein Spuk, keine Taschenlampe. Die Ecknetze stehen still auf jeder Seite, weil sie zum Aussehen gehören.
- Beispiel: `examples/halloween/` im Framework-Repo.

## Live-Demos: `<demo>`

```html
<slide>
  <demo src="demos/simulation.html"></demo>
</slide>
```

- Die Demo ist eine eigene HTML-Seite und läuft als eingebettetes Fenster (iframe) in der Folie.
  Allein auf einer Folie füllt sie die ganze Folie, mit `<h1>` den Raum unter dem Titel, mit
  `at` eine feste Box.
- Die Demo lädt, sobald man die Nachbarfolie erreicht. Danach bleibt sie geladen und behält
  ihren Zustand beim Hin- und Herblättern.
- **Tastatur:** Pfeile und Leertaste gehören der Demo, solange dort ein Bedienelement (Knopf,
  Regler, Eingabefeld) den Fokus hat; ein Rahmen in der Akzentfarbe zeigt das an. Ein Klick
  auf leeren Demo-Hintergrund, **Esc** oder die Maus aus der Demo heraus geben sie dem Vortrag
  zurück. **Bild↑/Bild↓** (Presenter-Clicker) blättern immer.
  Demos, die Pfeiltasten auf der ganzen Seite auswerten (etwa ein Canvas-Spiel), bekommen
  `keys="demo"`: dann gehören ihnen alle Tasten, bis Esc oder Maus raus. Tasten von
  Effekte-Modulen (siehe „Tasten beim Vortrag“) gelten in der Demo nach derselben Regel.
  Das alles gilt für Demos vom selben Server (same-origin). Demos von anderen Adressen kann die
  Engine nicht belauschen, dort hilft nur „Maus raus“.
- Demos außerhalb des Vortragsordners (etwa `../docs/simulation.html`): in `serve.py` `ROOT` auf
  den gemeinsamen Elternordner setzen, sonst sind sie nicht erreichbar.
- `still="assets/simulation.png"`: Standbild für Druck und Export; es ersetzt dort die Demo.
  Ohne `still` zeigt der Export die Demo so, wie sie direkt nach dem Laden aussieht.
- **Theme an Demos:** Die Engine schickt jeder Demo per `postMessage`
  `{alexplain: true, type: 'theme', theme: 'grey'|'dark'|'light'}`, beim Laden und bei jedem
  Wechsel. Eine Demo kann darauf hören, muss aber nicht.

## Export: PDF und PPTX

```
python export.py                 PDF und PPTX nach export/ (Run-Button geht auch)
python export.py --pdf           nur PDF
python export.py --theme light   in einem anderen Theme, etwa hell zum Ausdrucken
python export.py --scale 2       PPTX-Bilder in 3840 × 2160 statt 1920 × 1080
python export.py --log --json    Meldungen zusätzlich nach export/<vortrag>.log und .json
```

- Braucht Chrome oder Edge (läuft unsichtbar im Hintergrund), sonst nichts.
- Jede Folie wird eine Seite, so wie sie aussieht, wenn man auf ihr steht: mit Parallax-Bändern
  an ihrer Stelle, Fußzeile und Fortschrittsbalken. Übergänge und Morph gibt es auf Papier nicht.
- **PDF:** Text, SVG, Diagramme und Streudiagramme bleiben Vektoren (scharf, Text durchsuchbar).
- **PPTX:** jede Folie ein Bild, nicht editierbar. Gedacht für fremde Rechner, auf denen nur
  PowerPoint läuft. Die Bilder liegen zusätzlich als PNG in `export/png/`.
- Demos: `still` setzen, wenn der Zustand direkt nach dem Laden nichts zeigt.
- Tabellen mit Scrollbalken erscheinen so, wie sie auf der Folie stehen: nur der sichtbare Teil.
  Für den Export lieber `rows` setzen.
- **Meldungen:** Am Ende nennt `export.py` Fehler und Warnungen aus dem Vortrag, mit
  Foliennummer: unbekannte Tags, unbekannte oder falsch geschriebene Attribute an den
  alexplain-Tags, ungültige Werte (`layout="splt"`), Pfeile zu Kästen, die es nicht gibt,
  fehlende Datenspalten. Dieselben Meldungen stehen in der Browser-Konsole. `--log` schreibt sie
  eine pro Zeile in eine Datei (ohne Umbrüche des Terminals), `--json` dazu Titel, Folienzahl
  und Ausgabepfade als JSON; beides wahlweise mit eigenem Dateinamen (`--log meldungen.txt`).
  Die Ausgabe ist immer UTF-8, auch in PowerShell.
- **Folien ansehen ohne Browser** (etwa als KI-Assistent): `python export.py --pptx` schreibt
  jede Folie als `export/png/001.png` usw. und dauert nur Sekunden. Übergänge und Morph zeigt
  das nicht, nur den Zustand jeder Folie.
- Strg+P im Browser druckt dieselbe Ansicht. Dort fehlen aber Demos, die noch nie geladen
  wurden; `export.py` wartet auf alles.
- `export/` gehört nicht ins Repo des Vortrags (die Vorlage bringt eine `.gitignore` mit).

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
| P | Player auf dieser Folie: Start/Pause |
| M | alle Töne stumm, nochmal: wieder an |
| Esc | Tastatur aus einer Demo oder einem Filterfeld zurückholen |
| H oder ? | Tastenhilfe |

Effekte-Module (`<deck fx>`) können weitere Buchstabentasten belegen; sie stehen dann mit in der
Tastenhilfe. Solche Tasten wirken auch in einer Demo, solange dort kein Bedienelement den Fokus
hat (nicht bei `keys="demo"`).

Im Vollbild lädt F5 die Seite **nicht** neu, weil Clicker F5 als „Start“ senden; außerhalb des
Vollbilds wie gewohnt. Sprünge über mehr als eine Folie sind harte Schnitte, Einzelschritte
fahren über die Fläche.

## Für Skripte und Demos: `window.alexplain`

`alexplain.index`, `.total`, `.theme`, `.go(i)`, `.next()`, `.prev()`, `.setTheme(name)`,
`.sounds` (Liste `{src, slide, paused, volume, muted}` aller Töne und Player).
Bei jedem Folienwechsel feuert `document` das Ereignis `alexplain:slide` mit
`detail = {index, slide}`. `alexplain.ready` ist ein Promise, das erfüllt ist, wenn Schriften,
Daten und Bilder geladen sind.

Adresszusätze: `?theme=light` startet in diesem Theme, `?print` zeigt die Druckansicht (alle
Folien untereinander, wie im Export), `?print=5` nur Folie 5.

## Noch nicht vorhanden (nicht benutzen)

Gebogene Pfeile, editierbarer PPTX-Export.
Sie kommen in späteren Engine-Versionen und werden dann hier beschrieben.
