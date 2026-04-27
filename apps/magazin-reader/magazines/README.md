# Magazine-Verzeichnis

Lege hier deine PDF-Dateien ab und trage sie in `catalog.json` ein.

## Schritte zum Hinzufügen eines Magazins

1. **PDF kopieren** – Dateiname mit Jahreszahl, z. B. `get-it-magazin-2025.pdf`
2. **catalog.json bearbeiten** – Neuen Eintrag hinzufügen:

```json
{
  "year": 2025,
  "title": "Get it Magazin 2025",
  "file": "get-it-magazin-2025.pdf"
}
```

3. Speichern – die App liest beim Start automatisch alle Einträge ein und sortiert sie nach Jahreszahl (neueste zuerst).

## Hinweis zu PDF.js

Die Anwendung verwendet [PDF.js](https://mozilla.github.io/pdf.js/) zum Rendern der PDFs.
PDF.js wird über ein CDN geladen (`cdnjs.cloudflare.com`).
Stelle sicher, dass der TAURUS-Tisch Internetzugang hat,
**oder** lade die Bibliothek lokal herunter:

```
apps/magazin-reader/lib/pdf.min.js
apps/magazin-reader/lib/pdf.worker.min.js
```

Passe dann in `index.html` den `<script>`-Tag und in `script.js` die
`workerSrc`-Zeile entsprechend an.
