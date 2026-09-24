# alexplain

Ein kleines, bewusst eigenwilliges Präsentationsframework für den Browser: Folien als HTML,
eine Schrift, eine Größe, weiß auf Grau, Live-Demos direkt in der Folie. Kein Build-Schritt,
keine Abhängigkeiten, kein Internet nötig.

Entstanden, weil PowerPoint beim Start einer Präsentation die Bildschirmausgabe eigenmächtig
von „Duplizieren“ auf „Erweitern“ umstellt und Live-Demos nur per Alt-Tab erreichbar sind.
Ein Browser im Vollbild tut weder das eine noch braucht er das andere.

## Neuer Vortrag

```
python new_deck.py C:\pfad\zum\vortrag
```

Ohne Argument (Run-Button im Editor) fragt ein Dialog nach dem Ordner. Angelegt wird:

```
vortrag/
  index.html     die Folien
  assets/        Bilder, Daten
  demos/         Live-Demos
  engine/        Kopie der Engine aus diesem Repo (samt REFERENCE.md)
  serve.py       startet Server und Browser
  export.py      PDF und PPTX (ein Bild pro Folie) nach export/
  AGENTS.md, CLAUDE.md   Hinweise für KI-Assistenten
```

Der Vortrag ist danach vollständig unabhängig von diesem Repo. Er kann in einem eigenen oder
einem beliebigen anderen Repo liegen und läuft auch in Jahren noch mit genau der Engine, mit
der er gebaut wurde. Eine neuere Engine holt man bewusst mit `python update_deck.py <ordner>`.

## Vortragen

`python serve.py` im Vortragsordner, dann F für Vollbild. H zeigt alle Tasten.

## Export

`python export.py` im Vortragsordner schreibt `export/<name>.pdf` (Vektoren, Text durchsuchbar)
und `export/<name>.pptx` (ein Bild pro Folie, für Rechner mit nur PowerPoint). Braucht Chrome
oder Edge. Im Framework-Repo exportiert `python engine/export.py examples/grafiken` ein Beispiel.

## Doku

- [engine/REFERENCE.md](engine/REFERENCE.md): alle Tags, Attribute, Tasten und Stilregeln.
- [examples/rundgang/](examples/rundgang/): eine Folie pro Grundfunktion (Layouts, Schriften,
  Demos, Morph), dazu Pfad-Morph, Farben und Themes, Texturfolien. Starten mit
  `python examples/rundgang/serve.py`. Daneben `tune.html` mit Reglern für die Textur.
- [examples/grafiken/](examples/grafiken/): Streudiagramme, Balken und Torten, Kästen und
  Pfeile, Tabellen mit Live-Filter. Starten mit `python examples/grafiken/serve.py`.
- [examples/landschaft/](examples/landschaft/): Parallax-Bänder und Morph in einem kleinen
  Vortrag, starten mit `python examples/landschaft/serve.py`. Eigenständig, weil die Bänder
  hinter jeder Folie des Vortrags liegen.
- [examples/pptx/](examples/pptx/): eine übernommene PowerPoint-Datei, erzeugt von
  `tests/pptx_selftest.py`.
- [skill/SKILL.md](skill/SKILL.md): Skill für Claude Code (nach `~/.claude/skills/alexplain/`
  kopieren). Copilot und andere lesen die `AGENTS.md` im Vortragsordner.

## Tests

```
node tests/_selftest.mjs       reine Logik
node tests/browser_check.mjs   Beispiele in Headless-Chrome/Edge, Screenshots in tests/_shots/
```

## Lizenzen

Der Code steht unter der MIT-Lizenz, siehe [LICENSE](LICENSE). Eine Kopie liegt in
`engine/LICENSE` und reist so mit jedem Vortrag mit.

Die mitgelieferten Schriften (Inter, Computer Modern Unicode) stehen unter der SIL Open Font
License, siehe [engine/fonts/FONTS.txt](engine/fonts/FONTS.txt).
