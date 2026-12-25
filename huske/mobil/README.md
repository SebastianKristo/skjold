# Huske for mobil

Selvstendig Expo-app med dagsplan, kalender, vaner, lister, søk og lokale engangsvarsler.
På iOS oppdaterer den eksisterende Huske. Oppgaver på Huske-serveren hentes ved innlogging.
Lab-widgetene følger ikke med. Android beholder sin egen app-ID.
Lokale påminnelser fungerer uten konto. Mobilappene har valgfri tilkobling til Skjold Kalender.

Bruk Node 22.24 eller nyere og npm. Kjør kommandoene i denne mappen.

```sh
npm ci
npm test
npm run typecheck
npx expo export --platform all
```

Bruk `npm run ios` med Xcode eller `npm run android` med Android SDK.
Med `npm run web` lagres oppgavene i nettleseren. Telefonvarsler krever mobilappen.
Eksemplene kan fjernes under Lister. De utløser ingen varsler.

## Før distribusjon

Prøv lagring, avvist varslingstillatelse, endring, fullføring, sletting og utsettelse på begge plattformer.
Test i bakgrunnen og etter omstart. Kontroller også skjermleser, stor skrift og tidsendringer.
Varslene skjuler oppgaveteksten. Appen planlegger de neste 60 varslene ved åpning og endringer.
Telefonens strømsparing kan forsinke levering. Datoer og tider følger lokal tid.
Lagringen er en lokal JSON-fil med forrige versjon i appens dokumentmappe.
## Synk med Huske

Etter innlogging hentes lister, delte oppgaver, fullførte og arkiverte oppgaver fra Huske.
Egne oppgaver og lister på telefonen følger med. Urørte eksempler og rene kalenderavtaler sendes ikke.
Bare private lister slås sammen etter navn. Ved uenighet om samme felt beholdes en merket kopi i Mine.
Telefonvarsler og vaner forblir på enheten. Oppgaver uten dato finnes i Lister og Søk.
Endringer forsøkes sendt ved lagring, ved åpning og hvert 30. sekund i forgrunnen når redigering er lukket.
Bakgrunnssynk avhenger av operativsystemet. Profilen viser status og lar deg starte synk manuelt.
Kjør node --test integration/huske.mjs for å teste to telefoner mot en lokal server med minnedatabase.

## Logg inn med Skjold

Ved første start og fra profilringen finner Skjold Cloud Huske-serveren med tjeneste=huske.
Appen sjekker /api/discovery før innlogging med PKCE og retur til huske://auth.
Finn eller bytt server tar en HTTPS-adresse. Profilen hentes fra /api/me.
Bruk et eget appbygg. Nettforhåndsvisning og Expo Go støtter ikke denne innloggingen.

### Oppstart, velkomst og innlogging

Skjermene følger Studio-originalene Oppstart.html, Velkomst.html og Innlogging.html, men er skrevet i React Native.
Oppstarten ligger i FamilyLaunch.tsx og LaunchMark.tsx: 1350 ms, 180 ms ved redusert bevegelse, også i nettforhåndsvisningen.
Velkomst og innlogging ligger i SkjoldInngang.tsx, med rene regler i inngang.ts (test/inngang.test.mjs).
Flaten brukes ved første start, fra profilringen, for Kalender og etter utlogging.
Godkjenningen skjer i systemnettleseren. Appen ser aldri passordet.
Under Finn eller bytt server kan appen kobles til Skjold OS med kode (Pair.ts).
Etter utlogging huskes navn og server i SecureStore (huske.sist), aldri tilgangen. Bruk en annen konto sletter det.
Oppstart, velkomst og innlogging følger systemets lyse eller mørke tema (userInterfaceStyle er automatic).
Resten av Huske finnes bare i mørk utgave, så App.tsx ber om mørkt utenom disse skjermene.
Sidene følger originalens steg: velg innlogging, logg inn, velg metode, server og gjenopptakelse.
Innlogging rett mot Huske-serveren og kobling via Skjold OS ligger bak «Finn eller bytt server» og «Bruk lokal server».
Utseendet følger designretning C: «Kveld» (mørkt) og «Dag» (lyst) i tema.ts. Appen følger systemets tema.
Hver påminnelse er et kort i listens farge.
Deloppgaver, gjentakelse og innstillingene (innstillinger.ts) lagres på enheten; Huske-serveren kjenner dem ikke ennå.
Langt trykk på et kort gir hurtigvalg, og fullførte påminnelser ligger foldet nederst på dagen.
Innloggingen følger Skjold-OS/Studio/INNLOGGING.md, kontraktversjon 0.4.
Skjold-domenet skrives én gang og lagres i lageret Skjold-appene deler (domene.ts, domeneLager.ts).
Adresseregler, port og Skjold-ruter står bare i innloggingPlassholder.ts, til servertråden er klar. Skjermen (SkjoldInngang.tsx) kaller bare
innloggingslaget (innlogging.ts og innloggingKontrakt.ts). Tekstene per feil står i innloggingTekster.ts.
Profilmerket (Profile.tsx, ring.ts) viser bildet fra Skjold Cloud. Skjold-ringen vises bare for en Skjold-økt.
FirstRun.tsx og StudioEntry.json lages av Skjold OS-generatoren og brukes ikke lenger av appen.

## Skjold Kalender

Etter innlogging finner appen Kalender gjennom /api/apps og starter Skjold-innlogging for Kalender automatisk. iOS kan be om bekreftelse. Manuelt frakoblet Kalender forblir frakoblet.
Huske og Kalender har hver sin økt i SecureStore. Automatisk tilkoblet Kalender kobles fra ved utlogging fra Huske.
Avtaler hentes etter tilkobling. Toveissynk krever eget samtykke.

### Automatisk toveissynk

Oppdater Skjoldlab først. Åpne Kalender → Skjold Kalender og slå på Automatisk toveissynk per konto på hver telefon.
Logg inn på nytt hvis appen mangler konto-ID. Nye oppgaver er forhåndsvalgt for synk, med en bryter for å holde dem lokale.
Eksisterende lokale påminnelser kan kobles enkeltvis. Dette oppretter en ny avtale, også om du tidligere har laget en manuell kopi.
Eksempler og andre lokale oppgaver overføres aldri samlet.

Huske viser private, lokale enkeltavtaler med klokkeslett som oppgaver. Nye avtaler fra Huske varer i 30 minutter.
Tid, tittel og sletting går begge veier. Ferdigstatus følger med til andre Huske-enheter via Kalender.
Notater, lister, merking og telefonvarsler sendes ikke til Kalender. Slå på varsler for importerte avtaler ved behov.
Heldagsavtaler, familie, gjentakelser, invitasjoner og eksterne kilder som Google vises separat via den vanlige kalenderoversikten.
Den manuelle kopieringen til Privat kan bruke Google når automatisk synk er slått av.

Endringer ligger i den lokale planen til serveren bekrefter dem. Appen prøver etter lagring, ved åpning, når den blir aktiv,
og hvert minutt i forgrunnen når redigering er lukket. Bakgrunnsjobben ber om minst 15 minutter mellom forsøk.
Systemet bestemmer om og når den får kjøre. Låst telefon kan hindre tilgang til nøkkelringen.
Når synk er pauset, venter også slettinger til den slås på igjen. Ved utlogging skjules kontotilknyttede oppgaver.
De er fortsatt lagret på enheten. Uten Skjoldlab fungerer de lokale funksjonene som før.

Ved konflikt beholder Kalender sin versjon. Avvikende lokale endringer eller gjenværende notater ved sletting
bevares i en merket kopi uten varsling. Avtaler med notat, sted eller kartpunkt må slettes i Kalender.
Bruk Oppdater for å prøve igjen. Se [API og testoppsett](../../lab/docs/huske-synk.md).

## Vaner

Lag en daglig vane og trykk på en dato for å registrere eller angre. Du kan rette tidligere uker
tilbake til startdatoen. En åpen dag i dag bryter ikke rekken fra i går. Trykk på navnet for å endre
eller slette vanen. Sletting fjerner også historikken etter bekreftelse.
Vaner er lokale på enheten, også etter utlogging. De sendes ikke til Kalender og har ikke egne varsler.

## Navigasjon

Appen følger designretning C, med blå farger som appikonet. Fanene er I dag, Lister, Planlagt og Søk.
På iPhone og iPad tegner systemet fanelinjen (Expo Router NativeTabs, Liquid Glass på iOS 26), og Søk er
systemets søkefane. På Android og nett ligger en egen fanelinje nederst, med en rund knapp for ny påminnelse. Innstillinger åpnes fra knappen øverst til høyre på I dag og er en egen side.
Påminnelser, ny liste og Vaner åpnes som hele sider. Vaner ligger under Lister, i gruppen Mer.
Test fanebytte, tilbakeknapp, innlogging og redusert bevegelse på begge plattformer.
Appikonet tegnes i `assets/ikon.svg`. Lag nye PNG-filer derfra når ikonet endres.

## Appikon og haptikk

På iOS er assets/icon.png standardikonet, mens assets/icon-dark.png brukes ved mørke appikoner. Android bruker også assets/adaptive.png på varm, lys bakgrunn med ekstra marg til ikonmasken.
Test at det nye ikonet vises etter en oppgradering. Kontroller fanevalg, datovalg, knapper og avkrysning
på fysiske telefoner med og uten systemhaptikk. Nettversjonen bruker ikke vibrasjon.
