# Huske 6 for mobil

Expo-app med dagsplan, mapper, lister, deloppgaver, vedlegg, kommentarer, vaner og lokale varsler.
Dette er appen som deles ut for Android (`no.kristo.skjold.huske.mobil`). iPhone har fått en egen app i SwiftUI
(`ny-oppgaveapp/`). iOS og web holdes likevel i gang i typesjekken og i nettutgaven, som brukes til prøver.

Bruk Node 22.24 eller nyere og npm. Kjør kommandoene i denne mappen.

```sh
npm ci
npm test
npm run typecheck
node --test integration/v6.mjs integration/huske.mjs   # mot den ekte serveren i minnet
npx expo export --platform web
npx expo prebuild -p android && (cd android && ./gradlew assembleRelease)
```

`withKrympregler.js` hindrer at R8 fjerner kode appen trenger. Kontroller alltid et releasebygg på en telefon.

## Slik er koden delt

| Fil | Hva |
|---|---|
| `modell.ts` | Datamodellen: mapper, lister, seksjoner, oppgaver, smartlister, kommentarer og vedlegg. Endring, angring og kø |
| `migrer.ts` | Flytter data fra eldre versjoner |
| `butikk.ts`, `lager.ts`, `filer.ts` | Lagring, ett lager per konto |
| `synk6.ts`, `runde.ts`, `useSynk.ts` | Synk etter `../docs/KONTRAKT6.md` |
| `huskeSync.ts`, `bro.ts` | Den gamle synken, for servere uten `/api/huske/v6` |
| `felles/tolk.js`, `hurtig.ts` | Teksttolkeren (kopi av `../felles/tolk.js`) og hurtigregistreringen |
| `sveip.ts`, `ui/Rad.tsx` | Sveip til sletting |
| `varselplan.ts`, `varsler.ts` | Lokale varsler |
| `glimt.ts`, `useGlimt.ts`, `ui/Glimt.tsx` | Glimt |
| `ui/` | Skjermene. `App.tsx` setter dem sammen |

## Lagring og overgang fra eldre versjoner

Data ligger i JSON-filer i appens dokumentmappe: `lager-gjest.json` uten konto, og én fil per konto. Forrige utgave av
hver fil beholdes. Den gamle `plan.json` flyttes over ved første start, og beholdes til det nye lageret er skrevet og lest
tilbake. Stopper flyttingen midt i, tas den opp igjen. Er en fil skadet, brukes forrige utgave. Finnes ikke den heller,
sier appen fra i stedet for å starte tomt.

Det finnes ingen eksempeloppgaver. Urørte eksempler fra eldre versjoner tas ikke med.

## Hurtigregistrering

Tolkeren finner dato, klokkeslett, gjentakelse, liste, mappe, etikett og prioritet i teksten. Treffene markeres. Et trykk på
en markering gjør den til vanlig tekst igjen. Valg gjort for hånd vinner over teksten. Er det flere datoer, spør appen.

## Sletting med sveip

Et kort sveip til en av sidene viser Slett. Går sveipet forbi 62 % av bredden, slettes oppgaven når fingeren slippes.
Angre vises i fem sekunder og gir tilbake alle felt, kommentarer og vedlegg. Loddrett rulling og avbrutte sveip sletter aldri.
TalkBack har Slett, Fullfør og Flere valg som handlinger på raden.

## Synk med Huske

Endringer lagres på telefonen først og ligger i en varig kø. De sendes etter lagring, ved åpning og i bakgrunnen når
systemet tillater det. Svarer serveren 401, 429 eller ikke i det hele tatt, blir køen liggende. Er samme felt endret to
steder, beholdes serverens verdi, og din verdi vises under Skjold-konto til du har valgt.
Slettede ting slettes på alle enheter. Angrer du etter at slettingen er sendt, hentes de tilbake.

Hver konto har sitt eget lager. Oppgaver laget uten konto blir liggende for seg selv, og appen spør før de tas med.
Ved utlogging skjules kontoens oppgaver. Endringer som ikke er sendt, sendes neste gang samme konto logger inn.

## Glimt

Glimt er tilgjengelig etter innlogging når serveren sier at det er på. Det er ingen egen adresse, kode eller modell.
Du ser hva som sendes før det sendes. Notater er av til du slår dem på. Bilder, vedlegg og lenker sendes aldri.
Hvert forslag godkjennes for seg, og alt fra ett svar kan angres samlet.

## Varsler

De neste 60 varslene planlegges på telefonen. Varsler som ikke er endret, blir stående. «1 dag før» går på samme klokkeslett
dagen før, også når klokken stilles. Varselet skjuler oppgaveteksten til du slår den på i Innstillinger.
Fullfør og Utsett åpner appen og gjør handlingen. Er oppgaven slettet, skjer ingenting. Telefonens strømsparing kan forsinke varsler.

## Logg inn med Skjold

Godkjenningen skjer i systemnettleseren. Appen ser aldri passordet. Kontoen ligger i SecureStore som før.

Knappen «Logg inn med Skjold» spør domenet om det er Skjold OS (`POST /api/pair-start`). Er det ikke det, eller svarer det ikke, prøves `sky.<domene>`, som kjennes igjen på `GET /api/trust`. Er det det, vises en kode som
godkjennes i Skjold, og adressen til Huske kommer i `addresses` fra `pair-claim`. Svarer domenet noe annet enn Skjold OS
(404, en nettside eller en omdirigering), brukes Skjold Cloud. Feil fra Skjold OS og manglende kontakt vises, og går aldri
videre til Skjold Cloud. Veien lagres sammen med innloggingen, så «Velkommen tilbake» og utlogging går samme vei.
Passnøkkel, QR-kode, passord, glemt passord og søknad vises når domenet er Skjold Cloud. I Skjold OS gjøres dette på
godkjenningssiden. Profilbildet godtas fra egen Huske-server og fra Skjold Cloud på domenet brukeren skrev.

Nettutgaven og Expo Go støtter ikke innloggingen.

Innloggingen følger Skjold-OS/Studio/INNLOGGING.md, kontraktversjon 0.4.
Skjold-domenet skrives én gang per enhet (domene.ts, domeneLager.ts). Det ligger i appen og i lageret Skjold-appene deler,
så feltet vises ikke når en annen Skjold-app alt kjenner domenet. Android bruker `lesDomene` og `lagreDomene` i
innloggingsmodulen, iPhone den delte nøkkelringen. Huske venter høyst 2 sekunder på det delte lageret. Et bytte i en annen
app gjelder fra neste innlogging og logger ingen ut. Bare domenet deles, og bare Skjold-domener: egen server med IP eller
port skrives under «Bruk egen server».
Adresseregler, port og Skjold-ruter står bare i innloggingPlassholder.ts, til servertråden er klar. Skjermen (SkjoldInngang.tsx) kaller bare
innloggingslaget (innlogging.ts og innloggingKontrakt.ts). Tekstene per feil står i innloggingTekster.ts.
Profilmerket (Profile.tsx, ring.ts) viser bildet fra Skjold Cloud. Skjold-ringen vises bare for en Skjold-økt.
Installasjon.tsx, FirstRun.tsx og StudioEntry.json lages av Skjold OS-generatoren. Appen viser dem ikke.

## Skjold Kalender

Etter innlogging finner appen Kalender gjennom /api/apps og starter Skjold-innlogging for Kalender automatisk. iOS kan be om bekreftelse. Manuelt frakoblet Kalender forblir frakoblet.
Huske og Kalender har hver sin økt i SecureStore. Automatisk tilkoblet Kalender kobles fra ved utlogging fra Huske.
Avtaler hentes etter tilkobling. Toveissynk krever eget samtykke.

### Automatisk toveissynk

Oppdater Skjoldlab først. Åpne Kalender → Skjold Kalender og slå på Automatisk toveissynk per konto på hver telefon.
Logg inn på nytt hvis appen mangler konto-ID. Nye oppgaver med dato og klokkeslett følger Kalender.
Eldre oppgaver kobles én og én fra menyen i detaljene. Det lager en ny avtale, også om du har laget en kopi før.
Andre oppgaver overføres aldri samlet.

Huske viser private, lokale enkeltavtaler med klokkeslett som oppgaver. Nye avtaler fra Huske varer i 30 minutter.
Tid, tittel og sletting går begge veier. Ferdigstatus følger med til andre Huske-enheter via Kalender.
Notater, lister, merking og telefonvarsler sendes ikke til Kalender. 
Heldagsavtaler, familie, gjentakelser, invitasjoner og eksterne kilder som Google vises separat via den vanlige kalenderoversikten.
Den manuelle kopieringen til Privat kan bruke Google når automatisk synk er slått av.

Endringer ligger i den lokale planen til serveren bekrefter dem. Appen prøver etter lagring, ved åpning, når den blir aktiv,
og hvert minutt i forgrunnen når appen er åpen. Bakgrunnsjobben ber om minst 15 minutter mellom forsøk.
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

## Utseende

Skjermene følger modellen for Huske 6: blå topp, hvite kort, gul hovedknapp og gule mapper. Fargene ligger i `tema.ts`,
ikonene i `ikoner.ts`. Skriften er Hanken Grotesk (SIL Open Font License, `assets/HankenGrotesk-Lisens.txt`).
Lyst og mørkt følger systemet eller valget i Innstillinger. Appen har sin egen navigasjon. Rutene i `app/` tar bare imot lenker.

Appikonet tegnes i `assets/ikon.svg`. `assets/adaptive.png` er motivet med marg til Androids masker, `mono.png` er ikonet med
én farge, og `varsel.png` vises i statuslinjen.

## Prøv på en telefon før utdeling

Oppgradering fra forrige versjon med egne data, varsel med appen lukket, Fullfør og Utsett fra varselet, omstart,
TalkBack, stor skrift, tastatur, sveip, vedlegg fra kamera og filer, innlogging og utlogging.
