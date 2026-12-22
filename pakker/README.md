# Skjold Pakker

Mobilappen har en egen tilkobling til Skjold Lab. Bruk Node 22, npm ci og et nytt utviklingsbygg med npx expo run:ios eller npx expo run:android. Tidligere demobygg mangler de nye native modulene. Web er fortsatt en lokal forhåndsvisning.

Velg «Logg inn med Skjold», oppgi Lab sin HTTPS-adresse og fullfør innloggingen i systemnettleseren. Fra en eksisterende demo velger du «Koble til Skjold Lab» i profilen. Lab bruker Cloud og utsteder en egen Pakker-økt med maksimalt 30 dagers levetid. Appen lagrer den i SecureStore. Ved utlogging uten nett slettes den lokalt, men serverøkten kan leve frem til utløp. Demodata lastes aldri opp.

Appen henter dine aktive og arkiverte sendinger fra /api/pakker ved oppstart, når appen blir aktiv og hvert minutt i forgrunnen. Trekk ned for å lese fra Lab på nytt. Nye sendinger, arkivering og gjenoppretting skrives til Lab. Se [oppsett av e-post](../lab/docs/pakkepost.md).

## Dekning

- Posten, Bring, PostNord og AliExpress via Cainiao har eksisterende uoffisielle oppslag uten nøkkel. Tjenestene kan endre eller begrense svar. Automatisk henting er ikke garantert.
- Andre valg bruker e-posthendelser og lenker. Noen sider krever at du limer inn nummeret, oppgir postnummer eller logger inn. Noen valg åpner bare selskapets hjemmeside. Et transportørvalg betyr ikke nødvendigvis API-støtte.
- Nye pakker fra app eller Pakkepost bruker ikke 17TRACK, ParcelsApp eller betalte nøkler. Tidligere sendinger og andre kilder beholder sine valg. Ikke aktiver betalte nøkler hvis hele installasjonen skal være gratis.
- Simulerte reiser, bilder og varsler vises bare i demoen.

## Demo

Velg «Utforsk demoen» fra menyen.
1. Trykk på pluss, velg «Lag demonummer», skriv et navn og velg transportør. Velg hjemlevering eller henting i butikk og trykk «Spor pakke».
2. Bruk «Spill av» for å gå gjennom seks simulerte registreringer med 12 sekunders mellomrom i forgrunnen. «Neste steg» går straks videre. «Pause» stopper avspillingen. Det siste steget kan startes på nytt fra første registrering.
3. Trykk på en hendelse for å se registreringen på kartet. Rutene viser rekkefølgen mellom registreringer. Strekene er ikke GPS-spor.
4. Hjemlevering viser et eksempelbilde ved døren. Under Profil og E-postimport kan du simulere en ny e-post. Varsler viser også en egen simulering av låseskjermen.

Skjold-kontoen, deling med demobrukere, innboksen, sporingsdataene og låseskjermen er simulert. Appen leser ikke e-post og sender ikke pushvarsler. Lenker åpner transportørens eksterne sporingsside med nummeret. «Del via andre apper» åpner telefonens delingsark med navn, transportør, nummer, demostatus og eventuell sporingslenke. Bruk fiktive data til testing.

## Oppstart i Skjold-appene

SkjoldLaunch.tsx tar imot name, accent, dark, ready og Mark. Legg appen som barn av SkjoldLaunch én gang i roten. Mark tegnes i en sentrert ramme på 116 × 116 punkter og mottar time, dark, reduced og accent. time er en delt Reanimated-verdi i millisekunder. Lag egen bevegelse i hver apps Mark-komponent. Pakker bruker de tre originale banene fra assets/mark.json i ParcelLaunchMark.tsx.

Den felles tidslinjen bruker en klokke på UI-tråden. Logoen starter på 65 %, når 104,5 % etter 440 ms og lander på 100 % etter 710 ms. Teksten kommer inn fra 530 til 860 ms. Fra 1120 til 1350 ms toner skjermen ut mens logoen øker til 108 %. Hvis ready fortsatt er usann ved 1120 ms, venter tidslinjen der. Redusert bevegelse viser en statisk logo med avsluttende uttoning. Komponenten monteres én gang per kaldstart.

Konfigurer expo-splash-screen med hvit bakgrunn og #0C0C0E i mørk modus. Android bruker withBlankLaunch.cjs for å unngå dobbelt logo. iOS bruker den dynamiske fargen SplashScreenBackground i det medfølgende storyboardet. Behold denne koblingen ved regenerering av iOS-prosjektet. Kjør node launch-test.cjs for å teste oppstart i Chromium.
