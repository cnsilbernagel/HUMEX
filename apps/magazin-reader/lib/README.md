# Lokale Bibliotheken

Lege hier die PDF.js- und StPageFlip-Dateien ab, bevor du die Anwendung verwendest:

| Dateiname            | Herunterladen von                                                             |
|----------------------|------------------------------------------------------------------------------|
| `pdf.min.js`         | https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js           |
| `pdf.worker.min.js`  | https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js    |
| `page-flip.browser.min.js` | https://unpkg.com/page-flip@2.0.7/dist/js/page-flip.browser.min.js    |

## Schnellanleitung

```bash
# Im Ordner apps/magazin-reader/lib/ ausführen:
curl -O https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
curl -O https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
curl -o page-flip.browser.min.js https://unpkg.com/page-flip@2.0.7/dist/js/page-flip.browser.min.js
```

Oder lade die Dateien manuell im Browser herunter und kopiere sie in diesen Ordner.

## Warum lokal?

Die TAURUS-Tisch-App soll auch ohne Internetverbindung funktionieren.
Daher werden die Bibliotheken lokal eingebunden statt über ein CDN geladen.
