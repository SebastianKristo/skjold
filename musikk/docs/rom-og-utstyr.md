# Rom og utstyr i Skjold Musikk

Velg **Skjold** og trykk på enheten. Appen henter kilder og tilstand fra
enheten. Velg USB som lydkilde eller AUX hvis inngangen finnes.
USB-bryteren velger hvilken PC som bruker USB-utstyret. Det er et separat valg.
På S1 styrer høyttalerreléet høyttalerne uavhengig av resten av enheten.
Nattmodus følger oppsettet på enheten.

## Rom og soner

Velg **Sone** på rommet som skal styre musikken. Merk de andre rommene på
samme Lyrion-server og trykk **Spill sammen**. For å slå sammen to soner
velger du **Endre** på den første og merker alle rommene i den andre.
Appen viser hvilke rom som flyttes før du bekrefter. Velg **Endre** og
**Del opp sonen** for å spille i rommene hver for seg.

Øverst i sonevelgeren ser du hva som spiller i det første valgte rommet.
Du kan starte eller pause musikken der. **Velg alle rom** merker alle kjente
rom på samme server. Volum og avspilling endres med en gang, også om du
lukker menyen. Selve grupperingen skjer først når du trykker **Spill sammen**.

## Høyttalermeny

Trykk på romnavnet eller bildet for å åpne spilleren. På telefonen skjules
fanelinjen og minispilleren til du går tilbake. Forvalgene øverst endrer lyden
på aktiv inngang. Bla ned til **Equalizer** for å justere en annen inngang.
På enhetssiden endres volumet mens du drar. Når du slipper, sendes siste verdi.
På mobilen fjærer korte drag fra toppen tilbake. Dra litt lenger eller trykk
**Kilder og brytere** for å gå videre. Velg inngang og lydprofil i equalizeren.
Dra i et frekvensbånd eller bruk pluss og minus for å justere ett trinn.
Trykk på høyttalerikonet til venstre for volumlinjen for å dempe lyden eller slå den på igjen.
**Kilder og brytere** nederst i spilleren viser blant annet demping og enhetsadresse. Avspillingslinjen
vises når enheten oppgir varighet. Direktesendinger uten varighet har ingen spoling.

### Hvis Squeezebox mangler på et annet nett

På iPhone finner appen en frittstående Lyrion-server via Bonjour. Hvis du ser
radioen i Lyrion i Safari, men den mangler i Musikk, kopierer du nettadressen
fra Safari. Velg **Skjold → Andre høyttalere → Legg til lokal Lyrion-server**.
Lim inn adressen og trykk **Finn spillere**. Et vertsnavn uten port eller
protokoll bruker port 9000. En full nettadresse beholder nettleserens port.

Appen bruker adressen i romlisten og utgangsvelgeren til du velger **Fjern lokal
adresse** eller avslutter appen. Den endrer ingen serverinnstillinger hjemme.
Lyrion må være tilgjengelig lokalt uten innlogging. Kontroller at Musikk har
tilgang til lokalt nettverk. I en vanlig nettleser brukes bare serverens liste.

Under **Andre høyttalere** kan du filtrere på Lyrion eller UPnP / DLNA. Åpne
kortet for å se spilleren. Velg **Velg som utgang** for å flytte avspillingen.
Avspilling fra Musikk krever innlogging. Squeezebox Touch, Radio og Boom har
egne bilder når Lyrion oppgir modellen. Ukjent utstyr får et nøytralt bilde.

## Flere rom

Velg rom på Skjold-fanen og start en gruppe. Rommene må være på samme
Lyrion-server. Velg leder først. Sjekk volumet i hvert rom før avspilling.
Gruppering spiller samme innhold i flere rom.

Fest et rom med nålen på Skjold-fanen. Festene lagres på denne installasjonen.
Velg «Volum» i en gruppe for å justere ett rom eller alle med to trinn om gangen.
Spillerne håndhever egne volumgrenser. Gruppevolum krever at alle medlemmene
er kjente Skjold-enheter som er slått på og ikke dempet. Ved en delvis feil
kan noen rom allerede ha endret volum. Kontroller nivåene før du prøver igjen.

## Måling og testlyd

På iPhone og Android velger du **Skjold → enhet → Kilder og brytere →
Rom og høyttalere**. Sett musikken på pause og start med lavt volum.
Test venstre og høyre hver for seg eller lytt til rosa støy i stereo.

- **Rom** spiller en testlyd. Hold mobilen i ørehøyde og gjenta rundt
  sitteplassen. Se gjennom filtrene og velg **Lagre og bruk**. Du kan også
  importere en JSON-fil med 1–8 filtre, for eksempel `[{"f":80,"q":4,"g":-3}]`.
- **Lytteplass** måler nivå og forsinkelse per kanal. Lagre høyttaleroppsettet
  først. Godkjenning endrer også tilkoblede høyttalere i oppsettet.
- **Høyttaler** måler én høyttaler om gangen fra omtrent en meter, med
  valgfri nærfeltmåling av bassen. Velg mikrofonprofil først. Opplasting av
  en kalibreringsfil (.txt, .cal eller .frd med frekvens og dB) erstatter
  kalibreringen på enheten straks. Filter- og kalibreringsfiler kan være opptil 256 kB.

Mobilen trenger mikrofontilgang og sender opptaket over lokalnettet til
enheten for analyse. Du kan avbryte opptaket. Testlyden kan spille ferdig.
Måleresultatene brukes først ved lagring. Egen profil deles ikke med Cloud.
Bytter du måletype, forkastes det usendte filterforslaget i appen.

## Surround og programtillegg

- Velg romlig lyd for å bruke stereo eller virtuell surround på to høyttalere.
  Juster styrke, avstand, lytteplass og bredde foran ved surround.
- Under **Installerte tillegg** kan du redigere vanlige felt eller hente en
  JSON-fil som `{"id":"mitt-tillegg","settings":{"nivaa":2}}`. Kontroller
  feltene merket «Endret» før du lagrer. Passord og aktivering importeres ikke.
  Du kan også hente bare romfiltrene fra en Skjold-sikkerhetskopi under **Rom**.
- Under høyttalerplassering velger du 2.0, 3.0 eller 5.1. Velg enhet og
  fysisk utgang for hver plass. Samme utgang kan ikke stå på to plasser.
  Lagre oppsettet før måling. Subwoofer konfigureres separat i webappen.
- Minst tre forskjellige enheter med mikrofon kan måle hverandre. Målingen
  spiller hørbare testtoner og bruker enhetenes mikrofoner. Se gjennom
  resultatet i appen før du tar innstillingene i bruk.
- Plassering beskriver hvor høyttalerne står. En synkronisert stereogruppe
  blir ikke en dekoder for separate 5.1-kanaler ved å velge 5.1 her.
- Skjold-tillegg kan slås av og på der enheten støtter det. Noen krever
  egne innstillinger eller PIN. Bruk «Åpne enhetens webapp» på samme nett.
  Lyrion-tillegg håndteres i Lyrion.

Test på S1 og Touch med både ny og eldre fastvare. Kontroller at bryterne
følger fysiske endringer, at gruppevalg overlever ny tilkobling, og at en
avbrutt måling ikke tas i bruk. Test også uten mikrofon eller USB-bryter.

## Kilder og tale

Åpne **Vis valg** under **Kilder og tale** på enheten. Velg automatisk
kildebytte, miks eller juster nivået for hver inngang uten å endre hovedvolumet.
Slå på talemeldinger for å velge blant stemmene enheten tilbyr. På S1 kan
du velge automatisk demping og styre hodetelefonutgangen hvis den har bryter.

Slå på Bluetooth-paring for å gjøre spilleren synlig for nye lydkilder i
en kort periode. Resttiden kommer fra spilleren. Avbryt med samme bryter. Førstegangsoppsett
av Wi-Fi er et eget steg. Valgene avhenger av modell og fastvare.

På iPhone sveiper du fra venstre skjermkant for å gå tilbake fra høyttaleren.
Dra i volumlinjen eller i tidslinjen for en spillbar Lyrion- eller Plex-låt.
Volumet endres mens du drar. Spoling skjer når du slipper. AirPlay og direktesendt radio kan ikke
spoles fra enhetssiden.

### Skjold-konto under førstegangsoppsett

Hvis du har gitt Musikk tilgang til enhetsoppsett ved Skjold-innlogging, kobler veiviseren en ny enhet til hjemmet ditt. Har du flere hjem, velger du ett. Enheter som er satt opp eller tilkoblet fra før, beholder oppsettet sitt.

Uten tilgang kan du hente en kode under **Koble enhet** på kontosiden eller velge **Fortsett lokalt**. Dette gjelder også eldre servere og innlogginger uten samtykke. Ved innlogging kan du velge **Bare logg inn** for å bruke Musikk uten å gi tilgang til oppsett.

### Squeezebox

Under **Andre høyttalere → Lyrion** kan du pause, spille og dra i volumlinjen på kortet. Trykk på romnavnet eller bildet for å åpne spilleren. Der kan du dempe lyden, bytte spor og spole i spor med kjent varighet. **Velg som utgang** flytter Musikk-køen til spilleren. Å åpne siden endrer ikke køen. Dette gjelder også spillere funnet med en lokal Lyrion-adresse.

### Justere equalizeren

Dra på et bånd for å justere nivået. Siden står stille under draget. Slipp for å lagre, eller dra mellom båndene for å rulle videre. Pluss og minus justerer ett dB om gangen.
