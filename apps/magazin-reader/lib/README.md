# PDF.js – lokale Bibliothek

Lege hier die beiden PDF.js-Dateien ab, bevor du die Anwendung verwendest:

| Dateiname            | Herunterladen von                                                             |
|----------------------|------------------------------------------------------------------------------|
| `pdf.min.js`         | https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js           |
| `pdf.worker.min.js`  | https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js    |

## Schnellanleitung

```bash
# Im Ordner apps/magazin-reader/lib/ ausführen:
curl -O https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
curl -O https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
```

Oder lade die Dateien manuell im Browser herunter und kopiere sie in diesen Ordner.

## Warum lokal?

Die TAURUS-Tisch-App soll auch ohne Internetverbindung funktionieren.
Daher werden die Bibliotheken lokal eingebunden statt über ein CDN geladen.
