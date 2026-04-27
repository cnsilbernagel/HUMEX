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
PDF.js wird **lokal** eingebunden – bitte zuerst die Anleitung unter
`apps/magazin-reader/lib/README.md` lesen und die beiden Dateien herunterladen.
