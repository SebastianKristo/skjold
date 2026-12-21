# Skjold Finans på web

Dette er en testgren for den nye oversikten og søket. Bruk en testinstallasjon med vanlig Skjold-innlogging. Åpne `/finans/?finans=ny` eller velg «Prøv Skjold Finans» fra den klassiske sidemenyen. Velg «Klassisk visning» nederst eller fjern `finans=ny` fra adressen for å gå tilbake. Den vanlige adressen beholder dagens visning. Ingen datamigrering er nødvendig.

Bruk samme vert som Lab. Ingen nye domener, informasjonskapsler, DNS-poster, TLS- eller OIDC-endringer inngår. Tjenestearbeideren er fortsatt begrenset til `/finans/`. Referansens Expo-bygg, bilder av eksempelkunden og demodata følger ikke med produksjonsklienten.

## Hva som er endret

- `public/finans/index.html`, `js/main.js` og `js/desktop.js` kobler på visningsvalget, toppfeltet og de eksisterende sidene. Alle de gamle hash-lenkene beholdes.
- `public/finans/js/arbeidsflate.js` og `public/finans/css/arbeidsflate.css` gir lys og mørk oversikt med horisontal meny, forbruk over 7, 14 eller 30 dager, bilagskø, månedssum, siste transaksjoner, lokal Glimt, kategorier og abonnementer. Velg en søyle for å se beløpet for dagen. Tema og bolig lagres i nettleseren med bruker-ID. Konto er et midlertidig valg.
- `server/finans/overview.js`, `glimt-routes.js` og `arbeidsflate.js` utvider lesekallene. I `server/finans/index.js` kommer oversikten først, så planlegging, kategoriflytting, bilagsflytting, faste betalinger, Glimt, transaksjonsredigering og til slutt de eldre rutene. Hurtigsøk går videre til den gamle ruten uten nytt visningsvalg eller avgrensning.
- `server/finans/routes.js` tilbyr en forhåndsvisning av reglene. Brukeren ser antall berørte transaksjoner før bekreftelse. Endret antall krever ny bekreftelse.
- `test/finans-arbeidsflate.test.js` dekker beløp, treff, rettigheter og virtuelle abonnementstrekk med en midlertidig database.

## Avgrensning

Bruk `view=finans` på GET `/finans/api/overview` og GET `/finans/api/search`. Valgfri `account` eller `home` er en numerisk ID. POST `/finans/api/search/ask` tar `{"view":"finans","q":"Når kjøpte jeg sist skruer på Biltema?","scope":null}`. Avgrens med `{"account_id":7}` eller `{"module":"boliger","home_id":42}`. ID-ene er eksempler. Kombinasjonen av én konto og én bolig avvises. Søket bruker vanlig HTTP og maksimalt 300 tegn. Det sender ingen tekst eller bilag til en språkmodell eller søkemotor.

Uten avgrensning følger månedstallene den personlige hovedboken. Søket inkluderer også synlige boligbilag. Med valgt bolig brukes boligens egne utgifter. Bilagskø og abonnementer som gjelder alle kontoer er merket. Selvstendige undersider, inkludert transaksjonsfiltrene og eksport, bruker sine eksisterende valg. Den nye visningen endrer ingen regler automatisk.

## Kontroll før eventuell produksjonssetting

1. Kjør `npm ci` og `npm test` i Lab med Node 22. Test hurtigsøk og «Spør Glimt» mot samme konto og bolig. Fjern medlemskapet i testdatabasen og kontroller at neste oppslag avvises.
2. Sammenlign månedsbeløpet i `/summary` med `monthOre` i den nye oversikten og sammenlign bilagskøene. Sjekk at en varelinje og hele kvitteringen vises separat.
3. Prøv `#tx`, `#kv`, `#ai`, `#finn` og `#inn`. Kontroller tilbakeknappen, tastatur, zoom, tema, frakobling, ny innlasting og utlogging.
4. Kontroller kalenderen etter redigering, pause og sletting. Trekkene kommer fra den virtuelle kalenderen. Ingen ekstra hendelser opprettes.

## Gjenstående forskjeller

Dette er første trinn i porteringen. Undersidene gjenbruker dagens komponenter og kan avvike fra referansen, særlig brede tabeller på mobil. Den nye oversikten bruker en kompakt, rullbar meny på mobil. Den klassiske mobilappen kan fortsatt åpnes på den vanlige adressen. Den lokale tolkningen støtter vanlige søkeord, periode, butikk og varelinjer, med særskilt støtte for skruer og bolter. Fritekstsøk har begrenset ordforråd. De 50 nyeste treffene vises. Den gamle Glimt-visningen er tilgjengelig for øvrige spørsmål. Frie intervaller, automatisk avtaleoppretting fra fritekst og ny offentlig vert er ikke aktivert. Referansens øvrige skjermbilder og alle skriveoperasjoner må kvalitetssikres før eventuell utrulling.
