# Dieser Ordner ist ein alexplain-Vortrag

Folien stehen in `index.html`, Bilder und Daten in `assets/`, Live-Demos in `demos/`.
`engine/` ist eine Kopie des Frameworks: **nicht bearbeiten**, sie wird mit `update_deck.py`
aus dem alexplain-Repo ersetzt.

**Vor jeder Arbeit an den Folien `engine/REFERENCE.md` vollständig lesen.** Dort stehen alle
Tags und Attribute, der Stil und die Regeln. Sie gilt genau für die Engine-Version in
`engine/VERSION`.

Starten: `python serve.py` (nur Standardbibliothek), öffnet den Browser und läuft, bis man es
beendet.

Prüfen ohne Browser: `python export.py --pptx` meldet Fehler und Warnungen mit Foliennummer und
schreibt jede Folie als Bild nach `export/png/`. Geänderte Folien dort ansehen.
