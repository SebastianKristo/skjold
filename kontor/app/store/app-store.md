# Skjold Kontor (samlet) – tekster til App Store

> Adressene i denne fila er eksempler (example.org). Sett inn de riktige adressene i App Store Connect før innsending.

> De tre appene Skjold Dokument, Regneark og Presentasjon har egne tekster (`dokument.md`, `regneark.md`,
> `presentasjon.md`). Denne trengs bare hvis den samlede Skjold Kontor skal i App Store.

Lim inn i App Store Connect → Skjold Kontor (bundle-ID `no.kristo.skjold.kontor`). Norsk (bokmål) er hovedspråk,
engelsk som ekstra språk (App Information → Localizable Information → legg til English).
Kategori: **Productivity** (primær), **Business** (sekundær). Samme tekster kan brukes i Google Play.

## Norsk (bokmål)

**Navn:** Skjold Kontor
**Undertittel (30):** Dokumenter på din egen server

**Reklametekst (170):**
Skriv dokumenter, regn i regneark og lag presentasjoner i din egen Skjold Drive. Åpne Word-, Excel- og PowerPoint-filer, skriv sammen og del – uten abonnement.

**Beskrivelse:**
Skjold Kontor er Dokument, Regneark og Presentasjon i Skjold Drive, på din egen server. Åpne filene du får tilsendt, lag nye fra en mal og skriv sammen med andre – på iPhone, iPad, Mac og i nettleseren.

DOKUMENT, REGNEARK OG PRESENTASJON
• Åpne og lagre .docx, .xlsx og .pptx, og OpenDocument (.odt, .ods, .odp), .doc, .xls, .ppt, .rtf og .csv.
• Lag nye fra maler: CV, søknadsbrev, notater, kalender, budsjett, timeliste og lysbilder.
• Stiler, tabeller, bilder, kommentarer og spor endringer. Formler, flere ark og diagrammer.

ÅPNE FRA ANDRE APPER
• Trykk «Åpne i Skjold Kontor» fra Filer, Mail og delingsarket.
• Filen legges i mappa «Skjold Kontor» i Drive (eller en mappe du velger) og åpnes med en gang.

SKRIV SAMMEN OG DEL
• Alle som har tilgang, kan skrive samtidig og ser hverandres pekere.
• Del med personer eller lenke: Kan se, Kan kommentere eller Kan redigere.
• Alt lagres av seg selv, og hver lagring blir en versjon du kan gå tilbake til.

DIN SERVER, DINE DOKUMENTER
• Dokumentene ligger i Skjold Drive på serveren din hjemme (f.eks. Unraid, Proxmox eller Docker), ikke hos oss.
• Ingen reklame, ingen sporing og ingen abonnement.
• Logg inn med Skjold-kontoen, og bruk den sikre Skjold-adressen når du er borte.

Redigeringen skjer i Skjold Kontor på serveren (bygger på Collabora Online og LibreOffice), så appen trenger nett.
Krever en server med Skjold Drive og Skjold Kontor. Slik setter du den opp: example.org/software

**Nøkkelord (100):**
dokument,regneark,presentasjon,docx,xlsx,pptx,word,kontor,selvhostet,server,drive,odt,libreoffice

**Støtte-URL:** https://example.org/stotte/
**Markedsførings-URL:** https://example.org/software/
**Personvern-URL:** https://example.org/personvern/#selvhostet

## English

**Name:** Skjold Kontor
**Subtitle (30):** Documents on your own server

**Promotional text (170):**
Write documents, work in spreadsheets and build presentations in your own Skjold Drive. Open Word, Excel and PowerPoint files, edit together and share – no subscription.

**Description:**
Skjold Kontor brings documents, spreadsheets and presentations to Skjold Drive, on your own server. Open the files people send you, start from a template and edit together with others – on iPhone, iPad, Mac and in the browser.

DOCUMENTS, SPREADSHEETS AND PRESENTATIONS
• Open and save .docx, .xlsx and .pptx, plus OpenDocument (.odt, .ods, .odp), .doc, .xls, .ppt, .rtf and .csv.
• Start from templates: CV, cover letter, notes, calendar, budget, timesheet and slides.
• Styles, tables, images, comments and track changes. Formulas, multiple sheets and charts.

OPEN FROM OTHER APPS
• Tap “Open in Skjold Kontor” from Files, Mail and the share sheet.
• The file is placed in the “Skjold Kontor” folder in Drive (or a folder you choose) and opens right away.

EDIT TOGETHER AND SHARE
• Everyone with access can edit at the same time and see each other’s cursors.
• Share with people or a link: can view, can comment or can edit.
• Everything saves automatically, and every save becomes a version you can go back to.

YOUR SERVER, YOUR DOCUMENTS
• Documents live in Skjold Drive on your server at home (e.g. Unraid, Proxmox or Docker), not with us.
• No ads, no tracking and no subscription.
• Sign in with your Skjold account, and use the secure Skjold address when you are away.

Editing happens in Skjold Kontor on your server (built on Collabora Online and LibreOffice), so the app needs a network connection.
Requires a server running Skjold Drive and Skjold Kontor. Set-up guide: example.org/en/self-hosted

**Keywords (100):**
documents,spreadsheet,presentation,docx,xlsx,pptx,word,office,self-hosted,server,drive,odt,libreoffice

**Support URL:** https://example.org/en/support/
**Marketing URL:** https://example.org/en/self-hosted/
**Privacy Policy URL:** https://example.org/en/privacy/#self-hosted

## App Privacy (spørsmålene i App Store Connect)

- «Do you or your third-party partners collect data from this app?» → **No, we do not collect data from this app.**
  Dokumentene og kontoinfoen går bare til brukerens egen server, som brukeren selv driver.

## App Review Information

- **Sign-in required:** Ja. Lag en demo-bruker i Skjold Drive (Administrasjon → Brukere → Ny bruker) med noen
  eksempeldokumenter, og oppgi Drive-adressen (f.eks. `https://drive.example.org`), brukernavn og passord.
  Skjold Kontor må være satt opp i den Drive-en (Administrasjon → Skjold Kontor).
- **Notes:** «Skjold Kontor is a client for a self-hosted document server (Skjold Drive with Skjold Kontor, built on
  Collabora Online). Enter the server address, sign in with the demo account, and open a document from Home. Editing
  happens on the user's own server in an in-app browser view. To test “Open in”, share a .docx from Files or Mail to
  Skjold Kontor.»
- **Export compliance:** `ITSAppUsesNonExemptEncryption` er `false` (bare HTTPS).
