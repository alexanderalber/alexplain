# CLAUDE.md: alexplain (Framework-Repo)

Präsentationsframework im Browser. Dieses Repo ist das **Framework**; Vorträge liegen woanders
und bekommen per `new_deck.py` eine Kopie von `engine/`. Wer an einem Vortrag arbeitet, ist
im falschen Repo und sollte `engine/REFERENCE.md` im Vortragsordner lesen.

Öffentliches Repo (github.com/alexanderalber/alexplain). Keine Vortragsinhalte,
keine privaten Daten, keine Fotos Dritter hier einchecken.

## Stand und Plan

Aktueller Stand, offene Punkte und nächste Schritte: **`HANDOFF.md`** (gilt vor diesem Abschnitt;
liegt nur lokal, ist per `.gitignore` bewusst nicht im Repo).

- M1 (Kern) fertig: Fläche und Kamera, Navigation, Themes, Skalierung, `<demo>` mit
  Fokus-Regeln, Footer/Fortschritt, `at`-Platzierung, zwei Schriften.
- M2 fertig: Parallax-Bänder (`<backdrop>`, endlos gekachelt), Übergänge `travel`/`stay`/`cut`, Morph per `morph="name"`.
- M3 fertig: Streudiagramme (`<data>`, `<scatter>`), Morph Punkt für Punkt, Beeswarm, Colormaps.
- M4 fertig: Diagramme (`<diagram>`, `<box>`, `<arrow>` auf Raster, Morph Kasten für Kasten)
  und Tabellen (`<table>`-Stil, `<datatable>` mit Sortierung und Live-Filter).
- M5 Export fertig: Druckansicht (`?print`, Strg+P), `engine/export.py` für PDF und Bild-PPTX.
- M5 Farbschemata fertig: Themes grey/light/dark mit zweitem Akzent, Colormap pro Theme,
  Textur nur auf Zwischenfolien (`<slide texture>`, rot oder schwarz, statische Falten mit Parallax; alternativ Bild), `<img grade>` gleicht
  Fotos an die Theme-Palette an (portiert aus `alexanderalber.github.io/miscellaneous/tools/color-grading.html`).
- M6 fertig: Pfad-Morph (`morph` auf SVG-Formen, manim-Ansatz), `engine/core/path.js` und `engine/shape.js`.
- M7 Session 1 fertig (0.12.0): `<bars>` (einfach, gestapelt, gruppiert, Fehlerbalken) und `<pie>`
  (Torte, Donut, Halbkreis), Morph innerhalb der Art, Farben aus `--ax-series`.
- M7 Session 2 fertig (0.13.0): Morph zwischen Arten (Abwickeln `<pie>`↔`<bars>` in
  `core/unroll.js`, Punkte → Keile `<scatter>`↔`<pie>` in `core/dots.js`), Sunburst
  (`<pie levels>`, Zoom per `focus`, Umgruppieren) in `core/sunburst.js`.
- Klick-Zoom im Sunburst fertig (0.14.0): `<pie levels zoom>`, Treffer in `core/sunburst.js`, flüchtig.
  Freie 2D-Anordnung und 3D-Maus nur bei Bedarf.
- 0.15.0 fertig: Glas (`.glass`/`.frost`, Theme-Variablen `--ax-glass`/`--ax-frost`/`--ax-glass-blur`,
  im Druck dichter getönt statt unscharf), `<slide sound>` (`engine/sound.js`) und Erweiterungspunkte
  für Effekte-Module: `<deck fx="name">` lädt `engine/fx/name.js` und ruft `setup(api)`,
  `registerMorph` in `engine/morph.js`, `extendTags` in `core/check.js`. Doku für Modul-Autoren:
  `engine/fx/README.md`; Testmodul `tests/fixtures/fx/`.
- 0.16.0 fertig: `<join>` (Tabellen verbinden in drei Stufen `sources`/`joined`/`wide`, Morph mit Fan-out
  und Fan-in, Schlüssel in `--ax-accent-2`) in `core/join.js`; Morph-Stellvertreter dürfen eine
  eigene Dauer verlangen (`duration`, `startTransition`).
- Halloween-Modul, Schritt 1 bis 3: Glas und Ton (0.15.0), `<join>` (0.16.0), `<matrix>` und `<sankey>`
  mit Morph Zelle → Band (0.17.0, `core/matrix.js`, `core/sankey.js`).
- Halloween-Modul, Schritt 4: Korrekturen Hash-Sprung und Titel bei langen Morphs (0.17.1), `<venn>` und
  `<upset>` mit Morph Region → Balken (0.18.0, `core/venn.js`, `core/upset.js`).
- Halloween-Modul, Schritt 5: `color="correct"` nur mit Diagonale (0.18.1); `<radar>` und `<histogram>`
  im Kern (0.19.0, `core/radar.js`, `core/histogram.js`, DOM in `engine/radar.js`); Modul `engine/fx/halloween.js`
  (+ `.css`, Geometrie DOM-frei in `engine/fx/spooky.js`): `<spiderweb>`, `<ghost>`, `<deck cobwebs>`,
  `<slide ghost>`, Morphs Radar → Netz und Histogramm → Gespenst. Beispiel `examples/halloween/`.
- Halloween-Modul, Schritt 6: Histogramm → Gespenst neu (0.19.1, Mitte wird glatt, dann Gespenst, `ghostCore` in
  `engine/fx/spooky.js`); Glas 2 (0.20.0): dichtere Tönung mit eigener Tönungs- und Textfarbe, Verlauf,
  Körnung (feTurbulence als data-URL), Lichtkante und Schlagschatten, alles auf dem Element selbst
  (Variablen `--ax-glass-*` in allen drei Themes), Beispielfolie `#glas-formen` im Rundgang.
- 0.21.0 fertig: Szene der Textur pro Vortrag per `<deck texture-params>` (`core/scene.js`), Raster
  drehbar (`angle`); Standard jetzt schräge gewölbte Felder ohne Kreise. Eigene Szenen und Farbrampen
  gehören in den Vortrag, nicht als Standard oder Beispiel ins Repo.
- 0.22.0 fertig: Glas 3, zwei Banner-Tafeln neben `.glass`/`.frost`: `.smoke` (dunkel, fast klar, starker
  Weichzeichner, dünne helle Kante) und `.milk` (fast weiß), themenunabhängig (Variablen `--ax-smoke-*`/`--ax-milk-*`
  in `:root`), `.accent` darauf per relativer Farbe aufgehellt bzw. abgedunkelt. Morph zwischen allen vier
  Klassen fließend (`mixLayers` in `core/morph.js` für Schatten, Verlauf, Filter, Radius). Rundgang: `#rauchglas`,
  `#milchtafel`, `#glas-vier`, `#glas-formen` mit vier Tafeln.
- 0.22.1 fertig: `.smoke`/`.milk` deutlich durchsichtiger (40 %/65 % Tönung), dafür stärkerer Weichzeichner
  und `brightness()` im `backdrop-filter`; Deckung pro Tafel per `style="--ax-smoke: 30%"`.
- 0.23.0 fertig: `<player>` (Start/Pause, Zeit, Balken zum Springen, Lautstärkeregler; Datei als Blob geladen,
  damit Springen auch ohne Range-Requests geht), `leave="keep|duck|stop"` (Player-Standard `stop`) und
  `<slide sound-volume sound-leave>` (Standard `keep`), Tasten P (Player der Folie) und M (alles stumm).
  Logik in `core/sound.js`, Prüfdeck `tests/fixtures/player/`.
- 0.24.0 fertig: `api.key(taste, fn, hilfe)` für Effekte-Module (steht in der H-Hilfe, gilt auch in ruhenden
  Demos), `<datatable>`-Zeilen tragen `data-key`.
- 0.25.0 fertig: `<scatter alive>` im Halloween-Modul (zuckende Punkte), Engine-Zugriff `api.scatter(el)`,
  `rng` in `core/random.js`.
- 0.26.0 fertig: `<dendrogram>` (Newick-Text im Tag, `orient`, `cut` mit Clusterfarben, `highlight`, Morph Kante für
  Kante nach Blattmengen) in `core/dendrogram.js`, Spec `engine/dendrogram.js`; Diagrammarten können ihre Daten
  aus dem Tag lesen (`kind.inline`); `line`-Primitive mit `dash`.
- 0.27.0 fertig: `<lines>` (Kurven lang oder breit, mehrere x pro Serie gemittelt, verschachtelte Bänder aus
  Spaltenpaaren, Kerndichte per `density=` mit `fill`, `reveal` wächst beim Ankommen) in `core/lines.js`, Spec
  `engine/lines.js`; Morph `<lines>` ↔ `<lines>` nach Serien, `<scatter>` → `<lines>`: Punkte fallen auf die Kurven
  (`makeFallBlend`, `prepareFallMorph` in `chart.js`).
- 0.28.0 fertig: Halloween-Geheimtasten `<deck ghost-key lightning-key lightning-sound>`, `<slide lightning>` (Blitz
  über allem, `lightningPattern` in `fx/spooky.js`), `flicker` an jedem Textelement; Prüfdeck `tests/fixtures/halloween/`.
- 0.29.0 fertig: `<datatable haunted>` (spukende Zeilen über `data-key`), `<slide flashlight>` (Taschenlampe an der Maus);
  `.ax-blank`/`.ax-help` liegen jetzt über den HUD-Effekten (z-index 8).
- 0.30.0 fertig: `<graveyard>` im Halloween-Modul, Morph waagrechter `<bars>` → Grabsteine; Engine liefert `barRects` (`core/bars.js`).
- 0.31.0 fertig: `<deadtree>` im Halloween-Modul (toter Baum mit Fledermäusen, `flip="off"` hängend), Morph `<dendrogram>` →
  Baum: dreht sich, Kanten werden Äste; Geometrie in `fx/spooky.js` aus `dendrogramPoints`.
- 0.32.0 fertig: `<dendrogram orient="up">` (Wurzel unten); toter Baum ohne Drehung (wächst in Richtung des Dendrogramms),
  Zweige, schlankere Fledermäuse; `<graveyard>` mit Mond und vorbeifliegender Fledermaus (`moon`, `bat`); Blitz mit
  sichtbarem Strahl (`boltLines`); Taschenlampe per `transform` statt Maske (ruckelte).
- 0.33.0 fertig: `<ghost>` und der Morph `<histogram>` → Gespenst entfernt (Nutzer: Konzept überzeugt nicht). Der
  Gespenster-Vorbeiflug (`<slide ghost>`, `ghost-key`) bleibt.
- 0.34.0 fertig: Dendrogramm-Warnung toleranter (ein Promille), `<bars value-label>`
  (Alias zu `x-label`), Namen bei vielen Balken ausgedünnt, `export.py --log`/`--json` und immer UTF-8, Doku zu
  negativen Balken, Serien-Warnung und `font-size` in SVG. 0.34.1: Zahl eines negativen Balkens
  jenseits des Fehlerbalkens, Namen rücken dafür nach außen.
- Nicht-Ziele: editierbarer PPTX-Export, Referentenansicht, Fließtext-Layouts, Web-Fonts/CDNs,
  Auto-Layout für Graphen.

## Regeln

- Kein Build-Schritt, kein Bundler, keine npm-Abhängigkeiten. Vanilla-JS als ES-Module.
- **Jede Farbe ist eine CSS-Variable** (`--ax-*`). Nichts, was Farbe hat, darf daran vorbei.
  Einzige Ausnahme: Datenfarben aus Colormaps (`engine/core/colormaps.js`).
  Die Theme-Blöcke in `alexplain.css` setzen auch `--ax-cmap`, `--ax-series` (Serienfarben für
  `<bars>`/`<pie>`), `--ax-grade` (Palette für
  `<img grade>`), `--ax-texture` (Standardfarbe von `<slide texture>`: `red`/`black`) und `--ax-shadow`
  (Schatten unter Scatter-Punkten oder `none`). Die Farbrampen der Textur stehen themenunabhängig
  in `--ax-texture-red`/`--ax-texture-black`.
- Gestaltungsregel Textur: nur Zwischenfolien, nie hinter Bildern oder komplexem Inhalt, statisch
  (keine Animation außer der Parallax beim Blättern), nur rot und schwarz.
- DOM-freie Logik gehört nach `engine/core/`, damit `tests/_selftest.mjs` sie prüfen kann.
- **`engine/REFERENCE.md` ist die einzige Autoren-Doku** (für Menschen, Claude, Copilot).
  Jede sichtbare Änderung an Tags, Attributen oder Tasten dort nachziehen, im selben Commit.
  `skill/SKILL.md` und `template/AGENTS.md` verweisen nur darauf und bleiben dünn.
- Bei Änderungen an der Engine `engine/VERSION` und `VERSION` in `engine/deck.js` gemeinsam hochzählen.
- Export: `python engine/export.py examples/grafiken` (braucht Chrome/Edge).
- Python-Skripte nur Standardbibliothek (kein venv nötig), ohne Argumente lauffähig.

## Tests

- `node tests/_selftest.mjs`: reine Logik.
- `python tests/pptx_selftest.py`: PowerPoint-Import (`engine/pptx_import.py`). Baut
  `examples/pptx/quelle.pptx` von Hand und übernimmt sie nach `examples/pptx/pptx-quelle.html`;
  beides danach mit committen. Bilder zum Ansehen: `python engine/export.py examples/pptx --pptx --page pptx-quelle.html`.
- `node tests/browser_check.mjs`: startet eigenen Static-Server und Headless-Chrome/Edge per
  DevTools-Protokoll, prüft Navigation, Theme, Demo-Fokus, Parallax, Morph, Pfad-Morph, Streudiagramme, Balken und Torten, Diagramme, Tabellen, Matrix und Sankey, Venn und UpSet, Player und Ton, Druckansicht, Konsolenfehler; Screenshots nach
  `tests/_shots/` (gitignored). Screenshots nach Layout-Änderungen ansehen.
