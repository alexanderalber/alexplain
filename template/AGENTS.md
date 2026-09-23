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

## Hausschrift

Bei einem neuen Vortrag vor den ersten Folien klären, ob eine Hausschrift gilt (etwa auf einem
Firmenrechner). Im Zweifel den Nutzer fragen. Wenn ja:

1. Schriftdateien auf dem Rechner suchen. Welche Datei zu welchem Schriftnamen gehört, steht
   in der Registry:
   ```powershell
   'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts', 'HKCU:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts' |
     ForEach-Object { (Get-ItemProperty $_ -ErrorAction SilentlyContinue).PSObject.Properties } |
     Where-Object Name -match '<Schriftname>' | Select-Object Name, Value
   ```
   Relative Dateinamen liegen in `C:\Windows\Fonts`, sonst steht der volle Pfad da (meist unter
   `%LOCALAPPDATA%\Microsoft\Windows\Fonts`). Findet sich nichts, den Nutzer nach den Dateien
   fragen. Schriften nie aus dem Internet laden.
2. Den normalen Schnitt (Regular) nach `assets/fonts/` kopieren, den fetten nur, wenn die
   Folien `<b>` benutzen. Dateinamen ohne Leerzeichen.
3. In `index.html` eintragen, Pfade relativ zu `index.html` (Dateinamen hier nur als Beispiel):
   ```html
   <deck sans-src="assets/fonts/Hausschrift-Regular.ttf, assets/fonts/Hausschrift-Bold.ttf bold">
   ```
4. `python export.py --pptx` laufen lassen: keine Warnung zu `sans-src`, und in
   `export/png/` ist die neue Schrift zu sehen (nicht Inter). Laufweiten weichen von Inter ab,
   volle Zeilen und Kästen prüfen.

Die Schriftdateien sind lizenzpflichtig: nie in ein öffentliches Repository. Ist der
Vortragsordner ein git-Repo, das nach außen geht, `assets/fonts/` in `.gitignore` eintragen.
Details: `engine/REFERENCE.md`, Abschnitt "Eigene Schrift".
