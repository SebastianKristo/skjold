# Skjold Pakker på nett

Kjør `npm ci` og `npm run build:desktop` fra parcel. Bygget i `dist/pakker/` består av statiske filer med relative adresser. Server mappen med for eksempel `python3 -m http.server 48627 --bind 127.0.0.1 -d dist/pakker`. Test med `node desktop/test.cjs` etter at Playwright Chromium er installert. Testen bruker en egen nettleserkontekst.

Bruk en egen URL som /pakker/ ved senere montering i Docker. Kjør dette bygget etter eventuell Expo-eksport som overskriver dist. Mobilappen har fortsatt sitt eget forhåndsvisningsoppsett.

Profilmenyen kan skjule eller vise demodata. Kart, hendelser, leveringsbilder og varsler er eksempler. Egne sporingsnumre lagres i localStorage på gjeldende domene. Lenker til transportør eller 17TRACK åpnes først ved klikk. Innlogging, synkronisering og automatiske oppslag er ikke koblet til nettversjonen.

## Designvelger

Bruk lagknappen øverst eller åpne ?design=atlas, ?design=studio, ?design=pulse eller ?design=original. Visningene deler pakkedata, favoritter og notater i samme nettleser på samme domene. I de nye oversiktene kan du bruke venstre og høyre piltast mens siden har fokus og Enter for detaljer. CSV inneholder sporingsnummer og notater for det filtrerte utvalget. Strekkoden i Studio er dekorativ. Atlas spiller av illustrerte hendelser, uten GPS-data. Puls viser timefordeling for demoer.

Kjør node desktop/versions-test.cjs mot port 48627 for å kontrollere de tre variantene.
