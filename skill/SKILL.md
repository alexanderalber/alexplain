---
name: alexplain
description: Vorträge und Folien mit alexplain bauen (HTML-Präsentationsframework, <deck>/<slide>/<demo>/<scatter>/<diagram>/<datatable>). Nutze diesen Skill, wenn in einem Ordner mit engine/alexplain.js oder engine/REFERENCE.md gearbeitet wird, wenn Folien, ein Vortrag, eine Präsentation oder eine Live-Demo in einer Präsentation gebaut oder geändert werden sollen, oder wenn ein neuer alexplain-Vortrag angelegt werden soll.
---

# alexplain-Vorträge bauen

1. **Vortragsordner finden:** der Ordner mit `index.html` und `engine/`. Gibt es noch keinen,
   einen mit `python <alexplain-repo>/new_deck.py <zielordner>` anlegen.
2. **`engine/REFERENCE.md` im Vortragsordner vollständig lesen**, bevor du Folien schreibst.
   Sie ist die einzige Doku, passt zur Engine-Version des Vortrags und legt Tags, Attribute
   und Stil fest. Nichts erfinden, was dort nicht steht.
3. Nur `index.html`, `assets/` und `demos/` bearbeiten. **`engine/` nie ändern**: Fehlt der
   Engine etwas, das dem Nutzer sagen (das gehört ins alexplain-Repo), statt es im Vortrag
   nachzubauen.
4. Prüfen: `python serve.py` im Vortragsordner startet Server und Browser. Folien, die du
   geändert hast, per Adresse `#nummer` oder `#id` direkt ansehen.
