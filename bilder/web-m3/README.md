# Skjold Bilder – lokal webdemo

Start fra denne mappen med `python3 -m http.server 8241 --bind 127.0.0.1`.
Åpne [Bilder](http://127.0.0.1:8241/) eller [Drive-eksempelet](http://127.0.0.1:8241/drive.html).
Begge bruker bildeviseren og redigeringsverktøyene i `shared/`.

Prøv `#meny`, `#minne`, `#sok`, `#bil`, `#valg`, `#editor` og `#eksport` i adressen.
Søket bruker eksempeldata. Bilbildet er KI-generert. Bildekrediteringer ligger i `assets/credits.json`.

Dette er en frittstående designprototype. Innlasting av filer, deling, låsing og sletting
simuleres lokalt. Filene sendes ikke til serveren, og endringer forsvinner ved ny
innlasting. Nedlastede kopier beholdes på enheten. Den ordinære webappen ligger i
`bilder/app` og bruker serverens API.
