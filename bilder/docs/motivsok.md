# Søk med navn, motiv og farge

[Google Photos](https://support.google.com/photos/answer/15235862?hl=en-001) kombinerer personer, steder og ting i søk. [Ask Photos](https://blog.google/products-and-platforms/products/photos/updates-ask-photos-search/) kombinerer klassisk søk med Gemini for mer sammensatte spørsmål. [Apple Bilder](https://support.apple.com/en-mide/guide/iphone/iphf7de217f0/ios) viser hvordan navn, handling og omgivelser kan inngå i samme beskrivelse. Dette beskriver funksjoner brukeren ser. Detaljene i rangeringen er ikke offentliggjort der.

[Immich](https://docs.immich.app/features/searching/) dokumenterer CLIP-søk og metadatafiltre. [Ansikter](https://docs.immich.app/features/facial-recognition/) grupperes separat med en variant av DBSCAN. Skjold bruker den eksisterende lokale bildeanalysen, med PostgreSQL og pgvector, og trenger ingen ekstern tjeneste for søket.

## Slik finner du bilder

- Gi personer navn i Bibliotek. «Sebastian foran et tre» avgrenser først til bilder med et kjent ansikt. Bildemodellen sammenligner «person foran et tre» med motivet. Flere med samme fornavn kan gi treff. Bruk hele navnet eller velg en person manuelt. Ved flere forskjellige navn kreves alle i bildet.
- «Sort bil» prioriterer biler der svart dominerer i den midtre delen av objektboksen. «Svart bil» fungerer også. Fargen anslås fra 256 punkter i forhåndsvisningen. Vinduer, skygge og lys kan påvirke resultatet.
- «Hund på stranda» bruker hele beskrivelsen og gir ekstra vekt til bilder med en oppdaget hund. Modellen kan ta feil om plassering, for eksempel foran eller bak.
- I Søk viser «Motiv og farge» kombinasjoner som går igjen på minst tre ulike bilder i biblioteket. Trykk for å søke videre. Det kan gi flere treff enn kategorien fordi også lignende bilder vises.

## Oppgradering og kontroll

Migrering 18 legger eldre bilder med registrerte objekter og forhåndsvisning i bakgrunnskøen med lav prioritet. Eksisterende ansikter og CLIP-vektorer beholdes. I denne jobben leses bare forhåndsvisningen. Nye bilder får fargen i objektjobben. Hvis ML er utilgjengelig, kan serveren fremdeles finne navn, tekst og indekserte fargepar.

Med standardmodellen XLM-Roberta-Base-ViT-B-32 ble åtte syntetiske illustrasjoner sammenlignet lokalt i Docker. Svart bil, hund på strand og person foran tre kom først ved hvert sitt søk. Likhetstallene for disse tre var henholdsvis 0,246, 0,249 og 0,239. Testen gjaldt bildelikhet, ikke ansiktsgjenkjenning eller presisjon på et privat bibliotek. Søkefilteret på 0,17 er et utgangspunkt for denne modellen. Ved modellbytte bør det testes på nytt og bildevektorene bygges om.

Kjør `npm test -- test/motivsok.test.ts test/faces-search.test.ts` i `bilder/server` for å kontrollere fargemåling, navnefiltre og rangering med kontrollerte modellresultater.
