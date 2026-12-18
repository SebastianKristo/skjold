# Huske Mobil i TestFlight

Arbeidsflyten Huske Mobil – TestFlight kjører på main ved endringer i mobilappen og kan startes manuelt på main.
Ingen tagg eller ordinær utgivelse. Den eksisterende Lab-appen beholder sin identitet.

1. Bruk felles GitHub Secrets for Apple på samme måte som Lab. Første kjøring registrerer om nødvendig no.kristo.skjold.huske.mobil og stopper dersom appen mangler.
2. Opprett i så fall iOS-appen Skjold Huske Mobil i App Store Connect med denne identifikatoren. Velg egen SKU.
3. Opprett en intern gruppe «Huske Mobil» med bare eieren. Eventuelt kan HUSKE_MOBIL_TESTGRUPPE angi en annen privat eiergruppe. Kontroller medlemskap før distribusjon.
4. Kjør arbeidsflyten på nytt. Hvis bare Apple-behandlingen eller gruppen gjenstår, kjør kun intern-jobben om igjen.

Bygget får tidspunkt som byggnummer og et ikon generert fra Huske-merket. Gruppen sjekkes etter opplasting.
Gruppetilhørighet for bygget bekrefter ikke at den enkelte testeren har mottatt eller godtatt invitasjonen.
Kjør npm test og node --test testflight/group.test.mjs i mobilmappen før endring. Den siste krever scripts/testflight/asc.mjs.
