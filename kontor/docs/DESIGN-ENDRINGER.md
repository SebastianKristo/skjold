# Skjold Kontor 26. desember 2026

Arbeidet bygger på `364530b` fra `claude/skjold-office-mobilstart-verify-nno1j4`. Jeg sammenlignet Kontor med `main` på `c5f6bd4` før endringene. Appversjonen er fortsatt 0.1.7.

## Skriveflaten

- Utforming og Overgang i Presentasjon, Tabellutforming i Dokument og Presentasjon og Diagram har fått en enkel verktøylinje. Maler, farger, tabellstiler og overgangsvalg kan foldes ut under linjen. Motoren beholder galleriene og innstillingene. «Vis alle verktøyene» er fortsatt tilgjengelig.
- Mindre grupper i Sett inn lar vanlige valg bli stående når vinduet blir smalere. Menyer kan åpne oppover, og Escape flytter fokus tilbake til knappen. Skriftlisten unngår å vise nylig brukte skrifter to ganger.
- Formatpanelet har tydeligere seksjoner og tallfelt. En gullramme og et markert nummer viser det aktive lysbildet. Celleadresse og formel har ulike bakgrunner. Sora, IBM Plex Mono og Skjolds farger binder flatene sammen.
- I appene ligger Sett inn fast i presentasjonskapselen. Miniatyrer viser hele lysbildet. Arkfanene følger valgt tema, og formelfeltet viser når du skriver. Verktøy kan rulle eller brytes over flere rader for å gi plass til trykkflater på minst 44 punkt. Valgt skrift står først blant skriftprøvene.
- Nye strektegninger omfatter blant annet arkfaner, maler, temafarger, overgang, varighet og diagramakser. Ingen grafikk er hentet fra andre kontorprogrammer.

## Filer

Alle stier er relative til `mobil-start/kontor/`.

- `app/src/redigering/ArkPresentasjon.tsx`
- `app/src/redigering/Bunnkapsel.tsx`
- `app/src/redigering/FilArk.tsx`
- `app/src/redigering/Formatlinje.tsx`
- `app/src/redigering/Formellinje.tsx`
- `app/src/redigering/Innholdsfelt.tsx`
- `app/src/redigering/Lagring.tsx`
- `app/src/redigering/Lysbildestripe.tsx`
- `app/src/redigering/Meny.tsx`
- `app/src/redigering/Toppfelt.tsx`
- `app/src/redigering/arkdeler.tsx`
- `app/src/redigering/glass.tsx`
- `app/src/redigering/ikoner.tsx`
- `tema/ikoner.js`
- `tema/linje.js`
- `tema/skjold.css`
- `docs/DESIGN-ENDRINGER.md`

## Kontrakter

Ingen kontrakt er endret. Diagramlinjen bruker eksisterende knapper i motoren via deres stabile modellnavn. Hvis en knapp mangler, kan linjen vise motorens diagramverktøy. Ved motoroppgradering bør gruppenavnene og modellnavnene kontrolleres på nytt.

UNO-kommandoer, meldinger, klientidentifikasjon, app- og skrivebordsklasser, bro, innlogging, paring, Drive, WOPI, SDK, Skjold Cloud, Skjold-OS, motor, oppstart og sikkerhetsfilter er uendret.

## Kontroll

- `npm ci`, `npx tsc --noEmit` og `npx vitest run` besto. Alle 205 tester i 13 testfiler ble kjørt.
- `node --check` besto for `linje.js`, `branding.js` og `ikoner.js`. `git diff --check` besto.
- Kildekontroll av alle 39 forekomster av `Pressable` i redigeringsmappen viste at alle har `accessibilityLabel`.
- Expo eksporterte appkode og ressurser for både iOS og Android. Dette er en lokal pakking av JavaScript med Hermes.
- `docker build -t skjold-kontor:prove .` besto i en ren kopi av Kontor fra Git med vanlige leserettigheter. Første utsjekk ga bare eieren lesetilgang. Jeg ryddet også byggemellomlageret etter at et nytt forsøk gikk tomt for plass. De tre endrede temafilene i byggemappen er sammenlignet byte for byte med grenen.
- Jeg brukte Chromium på Linux, en lokal kopi av Drive med tomt lager og en testkonto. Jeg opprettet en fil i hvert format, redigerte med knapper, lagret, lukket og åpnet hver fil på nytt. Jeg kontrollerte også XML-innholdet i filene som Drive lagret.

| Fil | Kontroll |
| --- | --- |
| .docx | «Prøve» med fet skrift |
| .xlsx | Tallet 12345 i A1 med fet skrift |
| .pptx | Duplisering ga to lysbilder |

I nettleseren prøvde jeg blant annet maler, temafarger, overgangsvalg, tabellstiler, diagramtype, skriftsøk, Escape, «Mer» og byttet mellom enkel linje og alle verktøy. Jeg undersøkte lyst tema og satte mørkt tema på dokumentelementet for å kontrollere stilene. Jeg prøvde også en vindusbredde på 740 piksler.

## Avvik og avgrensninger

Den innebygde helsesjekken med BusyBox fikk HTTP 403 i skymiljøet med mellomtjener. Samme lokale oppslag direkte fra containeren med `wget -Y off` lyktes, og vertsmaskinen fikk HTTP 200. Motoren brukte sin egen reserve for filkopiering da montering ikke var tilgjengelig. Ingen oppstartsvalg eller sikkerhetsinnstillinger ble endret i prosjektet.

Jeg har ikke prøvd appene på telefon, nettbrett eller simulator, målt trykkflatene på enhet eller brukt VoiceOver og TalkBack. De egne Mac- og Windows-programmene, andre nettlesere, systemstyrt temabytte og samredigering er ikke testet. Jeg har ikke prøvd alle overganger, diagramtyper, skrifter eller kombinasjoner av valg. Motoren leverer fortsatt egne forhåndsvisninger og temanavn i galleriene.

## 26. desember 2026 – klassisk bånd og mobilverktøy

Denne runden bygger videre på `2666a4a`. Målet var å gjøre vanlige handlinger lettere å finne for dem som kjenner Word, Excel og PowerPoint. Mobbin ga ingen direkte treff på de tre redigeringsflatene. Microsofts veiledninger om [Word](https://support.microsoft.com/en-us/word/using-the-simplified-ribbon-in-word-for-the-web), [Excel](https://support.microsoft.com/en-us/excel/show-the-ribbon) og [PowerPoint](https://support.microsoft.com/en-us/powerpoint/use-the-simplified-ribbon-in-powerpoint-for-the-web) var grunnlaget for valget mellom to båndvisninger. Farger, strekikoner og skrifter er Skjolds egne designvalg.

### Alle endrede filer i denne runden

- `tema/linje.js` gir Hjem og Sett inn et klassisk bånd fra 960 piksler. Brukeren kan velge én rad og beholde valget lokalt. Smalere vinduer bruker én rad automatisk. Dokument viser tre avsnittsstiler, Regneark skiller mellom tall, celler og redigering, og Presentasjon samler lysbilder og tegning. De nye knappene for båndvalg har egne ikoner og tilgjengelige navn.
- `tema/skjold.css` gir gruppene navn under verktøyene og skiller store handlinger fra tettere rader. Hele grupper flyttes til Mer ved behov. De øvrige fanene beholder den kompakte utformingen.
- `app/src/redigering/Toppfelt.tsx` viser filnavnet over verktøyene på smale skjermer i Dokument og Presentasjon. Regneark beholder Fil på navnet. Det felles toppfeltet er økt fra 60 til 74 punkter.
- `app/src/redigering/Bunnkapsel.tsx` gir arkfanene og verktøyene en flatere bakgrunn og tydeligere avgrensning. Sett inn står fast mens de andre verktøyene ruller i Presentasjon.
- `docs/DESIGN-ENDRINGER.md` beskriver arbeidet og kontrollene.

Ingen av kontraktene i overleveringen er endret. Nye snarveier bruker eksisterende kommandoer. Ingen endringer i motor, meldinger, integrasjoner eller versjoner.

### Kontroll av denne runden

- `npm ci`, `npx tsc --noEmit` og `npx vitest run` bestod etter retting av en syntaksfeil i toppfeltet. 205 av 205 tester i 13 filer bestod. Ingen tester ble fjernet eller hoppet over.
- `node --check` bestod for linje.js, branding.js og ikoner.js. `docker build -t skjold-kontor:prove .` bestod i en ren kopi av Kontor med de oppdaterte temafilene.
- Chromium med lokal Drive og utviklingsfilene viste begge båndvalg i alle tre programmer. Ved 740, 960 og 1440 piksler fikk Hjem plass uten vannrett klipping. Valg av Overskrift 1 oppdaterte aktiv stil.
- React Native Web viste først 42 × 42 for Tilbake i Regneark. Etter retting hadde alle synlige knapper i hovedvisningene navn og minst 44 × 44 ved bredder på 320 og 412 i lyst tema. Målingen omfattet ikke alle undermenyer.
- I det nye Docker-bygget åpnet, endret, lagret og gjenåpnet jeg tre filer gjennom lokal Drive. Jeg sjekket også filinnholdet direkte. Dokumentet inneholdt «Prøve» i fet skrift, regnearket hadde 12345 i fet skrift i A1, og presentasjonen hadde to lysbilder etter duplisering.
- Jeg kontrollerte skjermbilder av alle tre programmer i begge temaer i Chromium og i mobilforhåndsvisningen. Appkomponentene ble vist med en nettleserramme og eksempeldata. Ingen testing på fysisk enhet, i simulator, med skjermleser eller i Mac- og Windows-appene. Andre nettlesere og alle kombinasjoner av verktøy er ikke kontrollert.
- Den innebygde helsesjekken fikk fortsatt HTTP 403 via mellomtjeneren. Direkte oppslag i containeren lyktes, og vertsmaskinen fikk HTTP 200.

## 26. desember 2026 – nettversjonen av Dokument, Regneark og Presentasjon

I denne runden etter `4f9fcc4` ba brukeren om å gå nærmere Microsofts nettversjoner, også i farger, ikoner og skrift. Disse designvalgene gjelder nettleseren med verktøybånd. Appene beholder sitt eget uttrykk. Dokumentinnholdet får ingen nye standardstiler.

### Endrede filer og begrunnelse

- `tema/branding.js` viser programnavnet ved siden av programikonet og setter programtypen for nettstilen. Søke- og kommentarknappene har tekst på brede skjermer. Søk åpner fortsatt dokumentets søk. Bryteren for automatisk lagring har et navn også når teksten skjules.
- `tema/ikoner.js` inneholder 158 ikoner fra Microsoft Fluent UI System Icons, pakken `@fluentui/svg-icons` versjon 1.1.348, varianten 20 Regular. MIT-lisensen og opphavsrettsmerknaden ligger i filen. Ikonene følger grensesnittets farger og krever ingen nettverkskall. Der ikonene ikke dekker en handling, beholdes eksisterende ikoner.
- `tema/linje.js` utvider klassisk og forenklet bånd til resten av fanene som har en egen Skjold-linje. Gruppene har synlige navn og navn for skjermleser. Fil beholder motorens knapper for å unngå å endre lagring og eksport.
- `tema/skjold.css` gir Dokument blått, Regneark grønt og Presentasjon oransjerødt som programfarge. Menyer, faner, Fil, dialoger, status, lysbildeliste, formellinje og sidepaneler deler flater og typografi. Grensesnittet foretrekker Segoe UI Variable Text og Segoe UI lokalt. Der de mangler, bruker det Helvetica Neue, Arial eller systemets sans-serif. Vanlige etiketter bruker vekt 400 og markerte faner 600. Toppfeltet holder navn og status på én rad og skjuler vanlig lagringsstatus på enkelte bredder.
- `docs/DESIGN-ENDRINGER.md` dokumenterer endringene, avgrensningene og kontrollene.

Ingen endringer i kontraktene. Ingen av de endrede kodelinjene berører meldingsnavn, appidentifikatoren, de to reserverte klassene eller UNO-kommandoer. Verken versjoner, motor, Drive eller appkode er endret.

### Avgrensning

Utformingen er en tilpasning av Skjolds eksisterende verktøy. Det er ikke implementert full funksjons- eller pikselparitet med Microsoft 365. Egne produktnavn står igjen. Skriftene følger det som er installert på maskinen. Microsofts proprietære skrifter og logoer er ikke pakket inn. Menyer som vises utenfor redigeringsrammen, blant annet deling i Drive, må eventuelt endres i Drive. Manglende funksjoner og egne dialoger som motoren tegner utenfor temaets rekkevidde, krever separat arbeid i motoren. Ingen av disse endringene er gjort.

### Kontroll

- `npm ci`, `npx tsc --noEmit` og `npx vitest run` bestod. Alle 205 tester i 13 filer ble kjørt. Ingen tester ble fjernet eller hoppet over.
- `node --check` bestod for linje.js, branding.js og ikoner.js. `git diff --check` bestod.
- Jeg prøvde toppfeltet i Chromium ved 740, 960, 1150, 1260 og 1440 piksler. Etter retting av linjebryting i Regneark kontrollerte jeg lagringsstatusen på nytt ved disse breddene.
- Første runde fant to feil. Mørkt Regneark avviste en beregnet farge i tegneflaten. Oppsett i Presentasjon leverte et rutenett direkte og kunne etterlate en meny som ikke lot seg lukke. Jeg erstattet beregnede farger med faste verdier, leste begge variantene av oppsettlisten og kontrollerte at opprydding bare kaller funksjoner. Jeg kjørte bygget og kontrollene på nytt.
- `docker build -t skjold-kontor:prove .` bestod fra en kopi av den versjonerte Kontor-mappen. Den innebygde helsesjekken fikk HTTP 403 via mellomtjeneren. Direkte oppslag inne i containeren lyktes, og vertsmaskinen fikk HTTP 200.
- I det siste bygget åpnet, endret, lagret og gjenåpnet jeg .docx, .xlsx og .pptx gjennom lokal Drive. Innholdskontroll av filene bekreftet fet «Prøve», fet 12345 i A1 og to lysbilder etter duplisering.
- I Chromium ved 1440 × 900 kontrollerte jeg de synlige standardfanene, inkludert Fil, i begge temaer. Automatisert åpning og lukking med Escape av synlige, aktive menyknapper i Skjold-båndet bestod i 74 tilfeller per tema. De 102 skjermbildene i galleriet ble lest inn og forstørrelsesvisningen ble kontrollert.
- Jeg har ikke verifisert alle underkommandoer, kontekstfaner, språkvarianter fra motoren eller dialoger, eller sammenlignet piksel for piksel med innloggede Microsoft 365-kontoer. Andre nettlesere, installert Segoe UI på Windows, skjermlesere, telefon, nettbrett, Mac- og Windows-appene og samredigering er ikke testet i denne runden.

## 2026-12-26 – Redigering på iOS

Jeg brukte Pages, Numbers og Keynote som referanse for grupperte knapper og paneler nederst, og Word, Excel og PowerPoint for rask tilgang til vanlige handlinger. Filnavnet har egen rad for å gi knappene nok plass. Dokument, Regneark og Presentasjon bruker henholdsvis blått, grønt og gull i lyst og mørkt tema. Skjolds ikoner, Sora og IBM Plex Mono er beholdt.

### Filer

Alle kodefilene ligger i `mobil-start/kontor/app/src/redigering/`.

- `ios.ts` velger programfarge etter tema og gir panelene tilgang til dokumenttypen.
- `Toppfelt.tsx` grupperer Ferdig eller Tilbake, redigeringsverktøy og deling på smale iOS-skjermer. Regneark får Angre, Format og Sett inn øverst. Søk ligger fortsatt nederst. Den delte topphøyden er 98 punkter på iOS, også i bred visning.
- `Ark.tsx` gir Dokument egne faner for Tekst og Avsnitt. Tilbake og Lukk har større ramme for å gi minst 44 punkter innenfor kanten.
- `arkdeler.tsx` legger til lokalt skriftsøk med nulltreff og tømming, og bruker programfargen i Sett inn og aktive faner.
- `Bunnkapsel.tsx` bruker den eksisterende glasskomponenten med ugjennomsiktig reserve og markerer valgt ark og Sett inn.
- `Formellinje.tsx` viser celleadressen også før skriving når motoren har sendt den.
- `Lysbildestripe.tsx` fremhever nummer og ramme på valgt lysbilde i telefonvisningen.
- `mobil-start/kontor/docs/DESIGN-ENDRINGER.md` dokumenterer denne runden.

Ingen kontrakter er endret. Handlinger og kommandoer er gjenbrukt. Nett, motor, oppsett, innlogging, Hjem og versjoner er urørt.

### Kontroller og begrensninger

- `npm ci`, `npx tsc --noEmit`, `npx vitest run` og `node --check` for linje.js, branding.js og ikoner.js besto. Alle 205 tester i 13 filer ble kjørt.
- Docker-bygget besto fra en lokal kopi av Kontor. Den kjørende containeren brukte samme bilde. Helsekontrollen fikk HTTP 403 via mellomtjeneren. Direkte forespørsel ga HTTP 200, og kontrollen innenfra uten mellomtjener lyktes. Ingen driftsfiler er endret.
- Jeg åpnet, redigerte med knapper, lagret og åpnet DOCX, XLSX og PPTX på nytt via lokal Drive på nett. Filkontroll bekreftet fet «Prøve», fet 12345 i A1 og to lysbilder etter duplisering.
- I en separat React Native Web-kopi med iOS-utforming aktivert prøvde jeg skriftsøk med treff, null treff og tømming ved 320 og 412 punkter. Ved 320 punkter målte jeg knapper og faner på skriveflatene og i Format, Sett inn og Skrift. Lukk og Tilbake målte først 42 punkter. Etter retting hadde de målte kontrollene navn og minst 44 × 44 punkter.
- Forhåndsvisningene i begge temaer bruker testdata og enkelte direkteåpnede menyer. Jeg har ikke testet på fysisk iPhone, iPad eller iOS-simulator, med VoiceOver, systemtastatur, innebygd glass, samredigering eller alle menyvalg. Native lagring og Android er ikke prøvd i denne runden.
- Alle 190 bilder i det lokale galleriet ble lest inn. Forstørrelse, navigasjon ved 380 pikslers bredde og ZIP-arkivet ble kontrollert.

## 26. desember 2026 – ferdigstilling, versjon 0.1.8

Grenen `chatgpt/kontor-design` (`32b604e`) er slått sammen med `main` (`7002511`) uten konflikter. Hele endringen er gjennomgått. Meldinger, bro, WOPI, innlogging, paring og sikkerhetsfilter er uendret. Rettingene under kom etter gjennomgangen.

### Rettet og lagt til

- `Dockerfile`: helsekontrollen spør motoren direkte (`wget -Y off`). Før gikk oppslaget via mellomtjeneren når `http_proxy` var satt, og det ga 403 eller 405. Kontrollen er ikke svekket.
- CSV og TXT på nett: lasteskjermen skjulte spørsmålet om tekstimport, og filen åpnet uten tittellinje og bånd. Nå vises spørsmålet med en gang, og du velger om du vil fortsette i samme format eller lagre som ODF.
- Presentasjon på nett: Overgang har fått knappen Animasjoner.
- Regneark på nett: cellemarkøren er grønn. Motoren leste gullfargen før programmet var kjent.
- «Lagret»-hintet på nett står ved lagreknappen. Før dekket det navnet på programmet. Knappenavn i båndet står på én linje, så pilen under ikke dekker teksten.
- Tittelraden på nett: navnet står på linje med knappene, og kuttes ikke mens filen lagres.
- `Toppfelt.tsx`: på iPad, brede vinduer og iPhone på tvers står navnet og verktøyene på én rad på 60 punkter. iOS-høyden på 98 ga tom plass der.
- «Meg» har fått lukkeknapp, grupperte rader og riktig enhetsnavn. Rader som krever server, skjules i demoen.

### Kontroll

- Typekontroll og 205 av 205 tester besto. `node --check`, `git diff --check` og bygging av Docker-bildet besto.
- Mot ekte motor i Chromium på Linux ble docx, xlsx, pptx, odt, ods, odp, rtf, doc, xls, ppt og csv redigert, lagret og åpnet på nytt. PDF-eksport ble kontrollert for alle unntatt ods og csv. Samredigering med to brukere, smalt vindu og oppsettet til Mac-programmet (i nettleser) er også prøvd.
- Alle faner i de tre programmene er åpnet. Lyst og mørkt tema er sett på bilder.
- Appskjermene er sett i en forhåndsvisning i nettleser med demodata. Det er ikke en test på iPhone, iPad eller Android.

## 2026-12-26 – Kontrast over tastaturet og doble verktøylinjer i TestFlight

- I `app/src/redigering/Formatlinje.tsx` bruker formatlinjen på iOS en dekkende kapsel. Med gjennomsiktig glass ble de lyse knappene nesten usynlige på hvitt papir i mørkt tema. `app/src/redigering/glass.tsx` lar den enkelte flaten velge eksisterende ugjennomsiktig reserve. Andre glassflater beholder standardvalget.
- I lokal Chromium med mobilvisning av samme dokument målte jeg motorens verktøylinje til 38 piksler og redigeringsknappen til 56 piksler uten appidentifikator. Med eksisterende appidentifikator målte begge 0 og motoren gikk i redigering. Dette gjenskaper symptomet. Det bekrefter ikke hva iPhone faktisk sender eller hvilken temaversjon serveren leverer.
- Etter godkjenning endret jeg også `app/app/rediger.tsx`. På iOS viser appen en kompakt rad med retur, filnavn og filvalg til motoren bekrefter appmodus. I mellomtiden beholder motoren redigeringen og appen holder tilbake sine egne redigeringsknapper, formatlinje, lysbildestripe og bunnlinje. Motorens meny og blyant kan fremdeles vises i reservevisningen. Ingen kontrakter er endret. Kontroller appidentifikator og temaversjon på den aktuelle iPhonen ved fortsatt reservevisning.
- Jeg kontrollerte synlighetsvilkår i 24 kombinasjoner av filtype, appmodus, tastatur og telefonoppsett. Docker gikk først tom for diskplass. Etter rydding av mellomlag fra dette forsøket besto bygget fra en lokal kopi av samme Kontor-kilde.
- `npm ci`, TypeScript, alle 205 Vitest-tester, syntakskontroll av linje.js, branding.js og ikoner.js og `git diff --check` besto. Lokal Drive på nett åpnet, redigerte, lagret og åpnet DOCX, XLSX og PPTX på nytt. Filkontroll bekreftet fet tekst, fet tallcelle og duplisert lysbilde.
- Formatlinjen ble vist med dekkende reserve på hvitt underlag ved 402 punkter i React Native Web i begge temaer. Ingen fysisk iPhone, iOS-simulator, native tastatur, VoiceOver eller ny TestFlight-versjon ble testet.

## 2026-12-26 – Mobilmenyen fra TestFlight-bildet

- `mobil-start/kontor/tema/skjold.css` gir motorens mobilmeny og undermenyer avrundede flater, Sora, tydeligere skillelinjer og piler. Ni egne ikoner erstatter bildene i hovedmenyen. Andre valg beholder sine ikoner. Endringen gjelder også vanlig mobilnettleser når den viser denne menyen.
- Innholdet kan rulles innenfor skjermen med plass til både menyoverskriften og Regnearks ekstra rad. Motoren bestemmer fortsatt hvilke handlinger som er tilgjengelige. Ingen kontrakter, kommandoer, appversjoner eller meldinger er endret. Denne oppføringen i `mobil-start/kontor/docs/DESIGN-ENDRINGER.md` er den eneste øvrige filendringen.
- Under utviklingen prøvde jeg menyen med lokal Drive og motoren i Chromium med mobilvisning. Ved 320 × 460 piksler nådde jeg siste valg i alle tre programmer, målte minst 52 piksler høye menyrader og åpnet Fil og gikk tilbake. Ved 402 × 720 prøvde jeg Dokument i begge temaer.
- `npm ci`, TypeScript, alle 205 tester i 13 filer, syntakskontroll av linje.js, branding.js og ikoner.js og `git diff --check` besto.
- Jeg har ikke prøvd alle underkommandoene, fysisk iPhone, TestFlight, VoiceOver eller Android. Endringen ligger i serverens tema. Den løser ikke årsaken til at en bestemt iPhone havner i reservevisning.
- Docker-bygget besto. Med det ferdige bildet kontrollerte jeg menyen og navigasjon inn og ut av Fil i begge temaer. Jeg redigerte, lagret og åpnet DOCX, XLSX og PPTX på nytt via lokal Drive. Filinnholdet bekreftet fet tekst, fet tallcelle og duplisert lysbilde.

## 2026-12-26 – Skjolds verktøy over dokumentmotoren på mobil

- `app/app/rediger.tsx` og nye `app/src/redigering/dokumentramme.ts` setter et ekstra visningssignal i iOS. Kun hovedvinduet kjører Drive-broen. Den direkte dokumentrammen som heter kontor-ramme får en boolsk markør. Andre rammer får ingen av delene.
- `tema/branding.js` gjenkjenner den godkjente markøren i tillegg til eksisterende nettleser-ID. Dermed kan Skjold vise egne verktøy selv om iOS utelater ID-en. Markøren gir ingen tilgang og endrer ingen rettigheter. Meldinger, identifikator, klassenavn, kommandoer og bro.ts er uendret. Den nye visningsavtalen trenger oppdatert server og app.
- `tema/skjold.css` skjuler motorens ekstra menyknapp i appmodus og gir avanserte paneler, faner og dialoger Skjold-farger. Motoren tegner fortsatt dokumentinnhold, markører og enkelte kontrollfelt. Avanserte valg, kommentarer, bildeinnsetting og enkelte filspørsmål kan fortsatt åpne motorens egne dialoger. Vanlig mobilnett og reservevisning beholder nødvendige motorverktøy.
- `app/src/redigering/Toppfelt.tsx` samler filhandlinger ved filnavnet og gir redigeringsverktøyene en egen rad med synlige navn. Word og Pages var referanser. `app/src/redigering/Ark.tsx` og `app/src/redigering/Meny.tsx` gir iOS-panelene dekkende bakgrunn, programfargede menyikoner og plass til zoomvalget.
- Denne oppføringen i `docs/DESIGN-ENDRINGER.md` dokumenterer endringene. Alle stier er relative til mobil-start/kontor.
- npm ci, TypeScript, samtlige 205 Vitest-tester, node --check for de tre temaskriptene, git diff --check og Docker-bygg besto. Via lokal Drive ble DOCX, XLSX og PPTX endret, lagret og åpnet på nytt. Jeg bekreftet fet tekst, fet tallcelle og duplisert lysbilde i filene.
- Forhåndsvisning i React Native Web med iOS-utforming, testfiler og simulerte panelvalg. Ved bredde 320 hadde de målte knappene navn og minst 44 × 44 i alle tre redigeringsvisninger. Ikke testet i WKWebView på fysisk iOS, TestFlight, Android eller VoiceOver. Ingen utgivelse.
- Den første mobiltesten av Presentasjon stoppet i gjentatt beregning av et tomt lysbildeoppsett. Etter godkjenning endret jeg også tidspunktet for automatisk redigering i `tema/branding.js`. Presentasjon på mobil får en tegning før byttet. Ventende overgang avbrytes ved lukking, og samme tilgangssjekk kjøres ved selve byttet. Ingen motorfiler er endret.
- Åtte separate kontroller i Node avgrenset signalet til riktig ramme, holdt broen i hovedvinduet og kontrollerte doble lastehendelser, skriveadgang og avbrudd. Mobil Chromium med appens oppstartsskript og simulert mottaker bekreftet appmodus uten app-ID i Dokument og Regneark. Uten appskript og app-ID beholdt vanlig mobilnett verktøylinjen og redigeringsknappen.
- Etter ny bygging åpnet Presentasjon i mobil redigering i begge temaer med signalet uten app-ID. Motorens topp- og bunnlinjer og redigeringsknapp målte null i høyde i alle tre programmer. Ny lagringskontroll via Drive besto for alle tre filtyper.

## 26. desember 2026 – ferdigstilling, versjon 0.1.9

Grenen `chatgpt/kontor-design` (`85b9e4c`) er slått sammen med `main` (`9452b8a`). To filer hadde konflikt.

- `Toppfelt.tsx`: den nye topplinjen er beholdt. Raden med verktøy står fortsatt ved navnet på iPad, i brede vinduer og på iPhone på tvers, så dokumentet får høyden (fra 0.1.8).
- `DESIGN-ENDRINGER.md`: begge beskrivelsene er beholdt.

### Rettet

- `Dockerfile`: motoren lar nettleseren beholde temafilene i 128 dager, og adressen fulgte bare motorens versjon. En telefon kunne derfor vise det gamle temaet lenge etter en oppdatering. `cool.html` henter nå `branding.css` og `branding.js` med et avtrykk av innholdet i adressen (`?v=…`).
- Ny test for markøren: hovedvinduet får bare broen, dokumentrammen bare markøren, og andre rammer ingen av delene.

### Kontroll

- Typekontroll og 208 av 208 tester besto. `node --check`, `git diff --check` og bygging av Docker-bildet besto. Helsekontrollen i containeren er «healthy».
- WKWebView i iPhone-simulator (iOS 27.3), med en liten prøveapp og ikke Kontor-appen: markøren settes før siden kjører, og bare i riktig ramme. Nettleser-ID-en følger også med i rammen på denne versjonen. Manglende ID er derfor trolig ikke forklaringen på feilen i TestFlight. Et gammelt tema på serveren eller i telefonens mellomlager gir de samme symptomene.
- Ekte motor i Chromium med iPhone-mål: uten ID og markør vises motorens linjer, meny og blyant. Med bare markøren er de borte, og filen går i redigering. docx, xlsx og pptx ble endret, lagret og åpnet på nytt. En presentasjon med 80 lysbilder åpnet uten å stoppe. Med lesetilgang ble presentasjonen stående i lesemodus.
- Topplinjen og formatlinjen er sett på bilder i fire bredder og begge temaer i en forhåndsvisning i nettleser. Alle knappene hadde navn og var minst 44 × 44.
- `expo-doctor`: 18 av 20 kontroller besto. De to andre trenger Expos nettsted, som ikke er tilgjengelig herfra.
- Appene er ikke prøvd på iPhone eller iPad.

### Utgivelse

- Flettet i utgivelsesrepoet som `77b43bf` (SebastianKristo/skjold, PR 1075).
- Serverbilde: `ghcr.io/sebastiankristo/skjold/kontor:sha-77b43bf`, avtrykk `sha256:6a95d20c10f23172d6563004aab2730aa9d5b925adc3d51666f0596a6de0844d`. Det publiserte bildet er hentet og startet: «healthy», temaet er likt kilden, og mobilvisningen er uten motorens linjer.
- TestFlight, ferdig behandlet hos Apple: Dokument 2612262236, Regneark 2612262244 og Presentasjon 2612262243.
- Android, Mac og Windows er ikke gitt ut i denne versjonen.

## 27. desember 2026 – Én verktøylinje på iOS

På TestFlight-bildet vises både Skjolds tittelfelt og motorens navigasjon
med gul blyant. Dette lot seg gjenskape uten appgjenkjenning. Den konkrete
årsaken på telefonen er ikke bekreftet.

- `app/src/redigering/dokumentramme.ts` gir dokumentrammen et eget stilark
  som skjuler motorens navigasjon og verktøylinjer. Ved manuell overgang
  til redigering vises «Rediger» på den eksisterende knappen. Motoren
  kontrollerer fortsatt skrivetilgangen.
- `app/app/rediger.tsx` prøver også å sette stilen etter lasting og viser
  grunnverktøy når dokumentet er lastet, selv uten bekreftet appmodus.
  Utvidede ark- og lysbildeverktøy krever fortsatt broen.
- `docs/DESIGN-ENDRINGER.md` dokumenterer rettelsen.

TypeScript og alle 205 Vitest-tester bestod. Med rettelsen i en separat
kopi av 12bb228d bestod TypeScript og alle 208 tester. Syntakskontroll
av linje.js, branding.js og ikoner.js samt Docker-bygg bestod. Lokal
redigering, lagring og gjenåpning ble kontrollert for DOCX, XLSX og PPTX.
I Chromium med mobilvisning og mørkt tema ble dokumentrammen prøvd for
alle tre med og uten appgjenkjenning. Ekstralinjene og blyantikonet
forsvant, og «Rediger» virket ved manuell åpning.

Ikke prøvd i ekte WKWebView, på fysisk iPhone eller i ny TestFlight-byggversjon.
Lyst tema og eldre WebKit uten konstruerte stilark ble ikke prøvd i denne
runden. Sistnevnte bruker servertemaet. Ingen kontrakter, versjonsnumre
eller serverfiler er endret. Rettelsen må distribueres i appen.

## 27. desember 2026 – ferdigstilling, versjon 0.1.10

`chatgpt/kontor-design` på 64f6c6f2 er slått sammen med main (eb41599d, 13f32435 og 64f6c6f2). iPad-tilpasningene fra main er beholdt.

### Årsaken til de doble verktøylinjene

Motorens linjer ble bare skjult av serverens tema, og bare når temaet kjente igjen appen. Med et eldre serverbilde (`kontor:sha-069d63c`) uten appgjenkjenning kom de fram igjen: topplinjen, hamburgeren, bunnlinjen og blyanten. Dette er gjenskapt mot ekte motor. Hvilket bilde den aktuelle serveren kjører, er ikke kontrollert.

### Rettet i tillegg til endringene fra ChatGPT

- Stilmalen spør dokumentet, ikke vinduet, om den alt er satt. WebKit kan bruke samme vindu når rammen går fra den tomme siden til motoren.
- Den runde plussknappen i Presentasjon, motorens bånd og Skjolds nettlinje på iPad skjules også. Nytt lysbilde finnes i Sett inn.
- «Rediger» har appens egen farge.
- Presentasjon låste seg på «Åpner dokumentet» på iPad, og på iPhone med eldre serverbilde. Motorens oppsettkø fylte seg selv i det uendelige når redigeringen startet før lysbildene var målt. Appen setter nå en grense, uavhengig av serveren.
- Tastaturet kan lukkes i Presentasjon på iPad. Motoren tok før fokus tilbake med én gang.
- Motorens tomme navigeringspanel vises ikke lenger ved siden av Skjolds lysbildeliste på iPad.
- Skjermen blinker ikke svart før motoren tegner i lyst utseende.
- Delearket, andre ark og innholdsfeltet i Regneark er lesbare over lyse filer i mørkt utseende.
- Fanene på Hjem på iPad vises ikke lenger to ganger mens en fil åpnes eller et ark ligger over.
- Skriftnavnet på formatlinjen er rettet.

### Kontroll

- TypeScript og alle 218 tester besto.
- iPhone 17 Pro og iPad Pro 11 (M5) i simulator, iOS 27.3, ekte WKWebView, mot serverbildet fra 0.1.9, 27. desember 2026: innlogging, åpning, skriving, lukking av tastaturet, ny skriving, lagring og gjenåpning besto i alle tre appene i mørkt utseende. Søk (Dokument og Regneark), deling, Ny, bytte mellom appene og lyst utseende besto også.
- Server borte i 20 sekunder mens man skrev i Dokument på iPad: all tekst var med etterpå.
- iPhone-simulator mot det eldre serverbildet `sha-069d63c`: alle tre åpnet uten motorens linjer, og Presentasjon ble redigert, lagret og gjenåpnet.
- Motorens linjer ble i Chromium sett etter hvert 60. millisekund fra start, også med forsinket server og uten appgjenkjenning. Ingen kom fram.
- På en gammel server er formellinjen og arkfanene i Regneark, og lysbildelista i Presentasjon, fortsatt motorens. Appens egne krever broen i nyere serverbilder.
- Motorens hurtigmeny ved langt trykk er beholdt, fordi Lim inn ligger der.
- Ikke prøvd på fysisk enhet. Android er ikke med i denne runden, og nettbrett med Android kan ha samme låsing i Presentasjon.
