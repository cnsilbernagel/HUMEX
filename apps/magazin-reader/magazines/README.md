# Magazin zur App hinzufügen

Kurzanleitung für die HUMEX Magazin-App.

## So geht's

1. PDF in diesen Ordner `magazines` kopieren.
2. `catalog.json` öffnen.
3. Neuen Eintrag einfügen.
4. Darauf achten, dass der Dateiname bei `file` exakt zur PDF-Datei passt.
5. Datei speichern und die App bzw. den Homescreen neu laden.

## Beispiel für `catalog.json`

```json
[
  {
    "year": 2026,
    "title": "Get it Magazin 2026",
    "file": "get-it-magazin-2026.pdf"
  }
]
```

## Wichtig

Wenn schon Einträge vorhanden sind, zwischen zwei JSON-Objekten ein Komma setzen.
Nach dem letzten Eintrag darf kein Komma stehen.

Beispiel mit mehreren Einträgen:

```json
[
  {
    "year": 2025,
    "title": "Get it Magazin 2025",
    "file": "get-it-magazin-2025.pdf"
  },
  {
    "year": 2026,
    "title": "Get it Magazin 2026",
    "file": "get-it-magazin-2026.pdf"
  }
]
```

## Hinweis zu PDF.js

Die Anwendung verwendet [PDF.js](https://mozilla.github.io/pdf.js/) zum Rendern der PDFs.
PDF.js wird lokal eingebunden. Falls die App die Magazine nicht anzeigen kann, zuerst die Anleitung unter `apps/magazin-reader/lib/README.md` prüfen.
