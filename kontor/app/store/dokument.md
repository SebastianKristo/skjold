# Skjold Dokument – tekster til App Store

> Adressene i denne fila er eksempler (example.org). Sett inn de riktige adressene i App Store Connect før innsending.

Lim inn i App Store Connect → Skjold Dokument (bundle-ID `no.kristo.skjold.dokument`). Norsk (bokmål) er hovedspråk, engelsk som
ekstra språk (App Information → Localizable Information → legg til English).
Kategori: **Productivity** (primær), **Business** (sekundær). Samme tekster kan brukes i Google Play.
Ikonet lages fra `kontor/merke/skjold-dokument-ikon.svg` (`npm run icons`).

## Norsk (bokmål)

**Navn:** Skjold Dokument
**Undertittel (30):** Skriv på din egen server

**Reklametekst (170):**
Skriv brev, CV, rapporter og notater i din egen Skjold Drive. Åpne .docx-filer, skriv sammen og del – uten abonnement.

**Beskrivelse:**
Skjold Dokument er tekstbehandleren i Skjold Drive, på din egen server. Åpne dokumentene du får tilsendt, start fra en mal og skriv sammen med andre – på iPhone, iPad, Mac og i nettleseren.

DOKUMENTER
• Åpne og lagre .docx, og .odt, .doc, .rtf og .txt.
• Lag nye fra maler: CV, søknadsbrev, notater og kalender.
• Stiler, tabeller, bilder, kommentarer og spor endringer.

ÅPNE FRA ANDRE APPER
• Trykk «Åpne i Skjold Dokument» fra Filer, Mail og delingsarket.
• Filen legges i mappa «Skjold Kontor» i Drive (eller en mappe du velger) og åpnes med en gang.

SKRIV SAMMEN OG DEL
• Alle som har tilgang, kan redigere samtidig og ser hverandres pekere.
• Del med personer eller lenke: Kan se, Kan kommentere eller Kan redigere.
• Alt lagres av seg selv, og hver lagring blir en versjon du kan gå tilbake til.

DIN SERVER, DINE FILER
• Filene ligger i Skjold Drive på serveren din hjemme (f.eks. Unraid, Proxmox eller Docker), ikke hos oss.
• Ingen reklame, ingen sporing og ingen abonnement.
• Logg inn med Skjold-kontoen, og bruk den sikre Skjold-adressen når du er borte.

Redigeringen skjer i Skjold Kontor på serveren (bygger på Collabora Online og LibreOffice), så appen trenger nett.
Krever en server med Skjold Drive og Skjold Kontor. Slik setter du den opp: example.org/software
Skjold Dokument, Skjold Regneark og Skjold Presentasjon er egne apper som deler samme konto og samme Drive.

**Nøkkelord (100):**
dokument,tekst,docx,brev,cv,notater,selvhostet,server,drive,odt,rtf,libreoffice,skriv

**Støtte-URL:** https://example.org/stotte/
**Markedsførings-URL:** https://example.org/software/
**Personvern-URL:** https://example.org/personvern/#selvhostet

## English

**Name:** Skjold Dokument
**Subtitle (30):** Write on your own server

**Promotional text (170):**
Write letters, CVs, reports and notes in your own Skjold Drive. Open .docx files, write together and share – no subscription.

**Description:**
Skjold Dokument is the word processor for Skjold Drive, on your own server. Open the documents people send you, start from a template and write together with others – on iPhone, iPad, Mac and in the browser.

DOCUMENTS
• Open and save .docx, plus .odt, .doc, .rtf and .txt.
• Start from templates: CV, cover letter, notes and calendar.
• Styles, tables, images, comments and track changes.

OPEN FROM OTHER APPS
• Tap “Open in Skjold Dokument” from Files, Mail and the share sheet.
• The file is placed in the “Skjold Kontor” folder in Drive (or a folder you choose) and opens right away.

EDIT TOGETHER AND SHARE
• Everyone with access can edit at the same time and see each other’s cursors.
• Share with people or a link: can view, can comment or can edit.
• Everything saves automatically, and every save becomes a version you can go back to.

YOUR SERVER, YOUR FILES
• Files live in Skjold Drive on your server at home (e.g. Unraid, Proxmox or Docker), not with us.
• No ads, no tracking and no subscription.
• Sign in with your Skjold account, and use the secure Skjold address when you are away.

Editing happens in Skjold Kontor on your server (built on Collabora Online and LibreOffice), so the app needs a network connection.
Requires a server running Skjold Drive and Skjold Kontor. Set-up guide: example.org/en/self-hosted
Skjold Dokument, Skjold Regneark and Skjold Presentasjon are separate apps that share one account and one Drive.

**Keywords (100):**
document,text,docx,writer,letter,cv,notes,self-hosted,server,drive,odt,rtf,libreoffice

**Support URL:** https://example.org/en/support/
**Marketing URL:** https://example.org/en/self-hosted/
**Privacy Policy URL:** https://example.org/en/privacy/#self-hosted

## App Privacy (spørsmålene i App Store Connect)

- «Do you or your third-party partners collect data from this app?» → **No, we do not collect data from this app.**
  Filene og kontoinfoen går bare til brukerens egen server, som brukeren selv driver.

## App Review Information

- **Sign-in required:** Ja. Lag en demo-bruker i Skjold Drive (Administrasjon → Brukere → Ny bruker) med noen
  eksempelfiler (.docx), og oppgi Drive-adressen (f.eks. `https://drive.example.org`), brukernavn og passord.
  Skjold Kontor må være satt opp i den Drive-en (Administrasjon → Skjold Kontor).
- **Notes:** «Skjold Dokument is a client for a self-hosted document server (Skjold Drive with Skjold Kontor, built on
  Collabora Online). Enter the server address, sign in with the demo account, and open a file from Home. Editing
  happens on the user's own server in an in-app browser view. To test “Open in”, share a .docx file from Files or Mail
  to Skjold Dokument.»
- **Export compliance:** `ITSAppUsesNonExemptEncryption` er `false` (bare HTTPS).
