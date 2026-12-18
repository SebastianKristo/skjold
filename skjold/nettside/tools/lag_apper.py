#!/usr/bin/env python3
"""Lager sidene om all programvaren og appene fra Skjold Lab:

  /apper/              oversikten med alle produktene (logo, kort tekst, plattformer og «bygger på»)
  /apper/<id>/         én side per produkt, med skjermbilder, funksjoner, nedlasting og installasjon
  /last-ned/           alle de faste nedlastingene (Android, Apple, Mac, Windows, Linux og Docker)
  /installer/          installasjonen på serveren (Proxmox, Unraid og Docker)
  /maskinvare/         enhetene, kretskortet, kabinettene og radioen

og oppdaterer menyen og bunnteksten i alle de norske sidene (lenkene «Apper» og «Last ned»).

Kjør fra skjold/nettside: python3 tools/lag_apper.py

Hode, meny og bunn hentes fra programvare/index.html. Faktaene (plattformer, utgivelser og Docker-imagene) er hentet
fra README-ene, docs/produkter/*.md, docs/android.md og arbeidsflytene i .github/workflows/. Endrer du noe der, endre
det her også og kjør skriptet på nytt. Ikonene i assets/img/apper/ikon/ er de samme som i README-en
(docs/produkter/img/<id>-ikon.png, laget av docs/produkter/logo/lag-ikoner.mjs).
"""
import html
import utstilling
import form
import re
from pathlib import Path

ROT = Path(__file__).resolve().parent.parent
GH = "https://github.com/SebastianKristo/skjold"
REL = GH + "/releases"
DL = REL + "/download"
DOCS = GH + "/blob/main/"
PF = "https://github.com/SebastianKristo/pult-forsterker/releases"

PLATTFORM = {
    "iphone": "iPhone", "ipad": "iPad", "mac": "Mac", "windows": "Windows", "linux": "Linux",
    "android": "Android", "androidtv": "Android TV", "appletv": "Apple TV", "klokke": "Klokke", "web": "Web",
}
REKKEFOLGE = list(PLATTFORM)

# ---------------------------------------------------------------------------------------------------------------
# Produktene. «bygger» står bare der CLAUDE.md og docs/produkter/README.md sier det. «ny» = merket NY i README-en.
# bilder: (fil uten endelse eller med .png, alt-tekst, bildetekst, type) der type er web, mobil eller banner.
# ---------------------------------------------------------------------------------------------------------------
P = [
dict(id="lyd", navn="Skjold Lyd", etikett="Lydsystemet", gruppe="hjem",
     kort="Forsterkere, spillere og høyttalere for alle rom, styrt fra Skjold-appen.",
     ingress="Forsterkere, spillere og høyttalere du bygger selv. De spiller sammen i alle rom, og du styrer alt fra én app.",
     om="Hver enhet er en Raspberry Pi eller en ESP32 med Skjold-programvaren. Enhetene er Lyrion-spillere, så alt som kan spille til Lyrion, kan spille til dem. Det finnes ingen ferdige enheter å kjøpe ennå. Tegningene, kretskortene og programvaren ligger åpent, så du kan bygge selv.",
     bygger="Lyrion holder spillerne i takt i alle rom.",
     plattformer="iphone ipad mac klokke android web",
     funksjoner=[("Kilder", "AirPlay 2, Spotify Connect, Blåtann, internettradio, AUX og USB-lyd fra PC."),
                 ("Bibliotek", "Skjold Musikk, Navidrome, Plex, YouTube Music og Lyrion."),
                 ("Flere rom", "Synkron avspilling og grupper, med volum per rom."),
                 ("Lyd", "Equalizer per kilde, loudness og romkorreksjon med mikrofonen i telefonen."),
                 ("Smarthus", "Home Assistant, Homey, Apple Hjem, Matter og MQTT."),
                 ("Styring", "Skjold-appen, nettleseren, knapper, fjernkontroll og API.")],
     bilder=[("/assets/img/familie-studio", "Skjold-enhetene på en skjenk", "Enhetene", "banner")],
     enheter=True,
     last=[("Skjold Flasher (Mac, Windows og Linux)", PF + "/latest", "Skriver SD-kortet til enheten"),
           ("Skjold-appen for Android og Wear OS", PF + "?q=app-v&expanded=true", "skjold-android-app-v….apk og skjold-wear-app-v….apk"),
           ("Skjold-appen for iPhone, iPad og Mac", "/last-ned/#apple", "TestFlight")],
     docs="docs/produkter/lyd.md"),
dict(id="musikk", navn="Skjold Musikk", etikett="Musikk og podkaster", gruppe="media",
     kort="Musikkbiblioteket, podkastene og lydbøkene dine, i rommene og på farten.",
     ingress="Musikkappen og -serveren din. Den samler Navidrome, Jellyfin og Plex i ett bibliotek, har podkaster og årsoppsummering, og spiller på telefonen, på PC-en eller i rommene.",
     om="Navidrome er bygget inn i Skjold Musikk-containeren, så du trenger bare én container. Med Skjold-enhetene spiller musikken i alle rom, i takt.",
     bygger="Navidrome. Navidrome leser musikkmappa og holder biblioteket. Skjold Musikk er appen og laget over.",
     plattformer="iphone ipad klokke android web",
     funksjoner=[("Ett bibliotek", "Navidrome, Jellyfin og Plex samlet. Søk, album, artister, spillelister og favoritter på tvers."),
                 ("Podkaster", "Apple Podcasts, NRK og Podme. Abonner, last ned og fortsett der du slapp."),
                 ("Lydbøker og e-bøker", "Kapitler, hastighet, sovetimer og EPUB-leser. Plassen følger deg mellom enhetene."),
                 ("Recap", "Hva du har hørt mest på, per måned og år."),
                 ("Spill i rommene", "Send musikken til Skjold-enhetene, Squeezebox og piCorePlayer, med grupper og synk."),
                 ("Reserveservere", "Har du flere servere, bytter appen selv når én er nede.")],
     bilder=[("/assets/img/apper/banner-musikk", "Illustrasjon av Skjold Musikk", "Illustrasjon", "banner")],
     last=[("Android", DL + "/musikk-android-latest/SkjoldMusikk.apk", "SkjoldMusikk.apk"),
           ("iPhone, iPad og Apple Watch", "/last-ned/#apple", "TestFlight")],
     server=("musikk", 4747, "Skjold-stacken, sammen med Lyrion"),
     docs="docs/produkter/musikk.md"),
dict(id="media", navn="Skjold Media", etikett="Filmer og serier", gruppe="media",
     kort="Filmer og serier på TV-en, telefonen og i nettleseren.",
     ingress="Din egen medieserver. Den finner filmene i mappene dine, henter plakater og beskrivelser på norsk, og spiller på TV-en, telefonen og i nettleseren, hjemme og borte.",
     om="Jellyfin er motoren under panseret: skanning, metadata, omslag og transkoding. Skjold eier appene, brukerne, innloggingen og designet.",
     bygger="Silo og Jellyfin. Funksjonene følger Jellyfin, og utseendet tar inspirasjon fra Silo.",
     plattformer="iphone ipad mac appletv android androidtv web",
     funksjoner=[("Bibliotek", "Skanner mappene og henter plakat, bakgrunn, skuespillere og trailer på norsk."),
                 ("Fiks treff", "Søk på tittel eller lim inn en lenke. Rediger metadata selv, så låses feltene."),
                 ("Avspilling", "Spiller direkte når enheten kan, ellers med søking hvor som helst. HDR til SDR og maskinvarekoding."),
                 ("Hopp over intro", "Introen og rulleteksten finnes av seg selv ved å sammenligne lyden mellom episodene."),
                 ("Undertekster", "Innebygde og eksterne, med nedlasting og egen editor for tid og tekst."),
                 ("Offline", "Last ned filmer og hele sesonger til mobil, nettbrett og Mac.")],
     bilder=[("/assets/img/apper/banner-media", "Illustrasjon av Skjold Media", "Illustrasjon", "banner")],
     last=[("Android (telefon og nettbrett)", DL + "/media-android-latest/SkjoldMedia.apk", "SkjoldMedia.apk"),
           ("Android TV", DL + "/media-android-latest/SkjoldMediaTV.apk", "SkjoldMediaTV.apk"),
           ("iPhone, iPad, Mac og Apple TV", "/last-ned/#apple", "TestFlight")],
     server=("media", 7979, "Skjold-stacken"),
     docs="docs/produkter/media.md"),
dict(id="bilder", navn="Skjold Bilder", etikett="Bilder og video", gruppe="media", ny=True,
     kort="Bilder og video med personer, steder, ting og kart.",
     ingress="Bildene og videoene dine, på din egen server. Sortert etter personer, steder og ting, med kart, smart søk og backup fra telefonen.",
     om="Har du Immich i dag, kan Skjold Bilder lese inn biblioteket med personene og albumene du allerede har sortert. All maskinlæring kjører på serveren din. Ingen bilder sendes ut.",
     bygger="Immich. Funksjonene, oppsettet og maskinlæringen følger Immich. Designet er vårt eget.",
     plattformer="iphone ipad android web",
     funksjoner=[("Tidslinje", "Alle bildene etter dato, med rask rulling og «For ett år siden»."),
                 ("Personer og ting", "Ansikts- og objektgjenkjenning, med norske navn."),
                 ("Steder og kart", "Kart over hvor bildene er tatt, og bilder samlet per by."),
                 ("Smart søk", "Søk med vanlige ord, også på norsk."),
                 ("Album og deling", "Felles album og delte lenker med passord og utløpsdato."),
                 ("Backup fra telefonen", "Velg album og last opp i bakgrunnen, bare på Wi-Fi.")],
     bilder=[("/assets/img/apper/bilder-mobil", "Skjold Bilder på mobil: tidslinjen", "Mobil", "mobil"),
             ("/assets/img/apper/bilder-tidslinje", "Skjold Bilder i nettleseren: tidslinjen med minner øverst", "Tidslinjen", "web"),
             ("/assets/img/apper/bilder-kart", "Kartet over hvor bildene er tatt", "Kart", "galleri"),
             ("/assets/img/apper/bilder-utforsk", "Utforsk: personer, steder og ting", "Utforsk", "galleri")],
     merk="Skjermbildene viser testdata med tegnede bilder.",
     last=[("Android", DL + "/bilder-android-latest/SkjoldBilder.apk", "SkjoldBilder.apk"),
           ("iPhone og iPad", "/last-ned/#apple", "TestFlight")],
     server=("bilder", 2283, "egen stack: én container med database og maskinlæring"),
     docs="docs/produkter/bilder.md"),
dict(id="drive", navn="Skjold Drive", etikett="Filer", gruppe="kontor", ny=True,
     kort="Filene dine med deling, versjoner, synk og Finder på Mac.",
     ingress="Filene dine, på din egen server. Mapper, deling med lenke og med familien, eldre versjoner, papirkurv og søk.",
     om="Filene lagres som vanlige filer i en mappe per bruker, så du kan åpne dem over SMB og ta backup av dem som en vanlig mappe. På Mac ligger Skjold Drive under Steder i Finder, som iCloud Drive: filene lastes ned når du åpner dem.",
     egen="Vår egen kode. Skjold Drive bygger ikke på et annet prosjekt.",
     plattformer="iphone ipad android mac windows web",
     funksjoner=[("Opplasting", "Dra filer og hele mapper inn. Store filer går i biter og fortsetter etter brudd."),
                 ("Deling", "Lenke med passord og utløpsdato, eller med andre brukere på serveren."),
                 ("Versjoner og papirkurv", "30 versjoner i 90 dager, og slettet ligger i 30 dager."),
                 ("Finder på Mac", "Skjold Drive under Steder i Finder. Lagre rett i Drive fra alle programmer."),
                 ("Synk og WebDAV", "Synkprogram for Mac og Windows, og WebDAV for Finder, Utforsker og Filer-appen."),
                 ("Import fra nettverksdeling", "Hent mapper fra en Windows-deling, Unraid, TrueNAS eller en NAS.")],
     bilder=[("/assets/img/apper/banner-drive", "Illustrasjon av Skjold Drive", "Illustrasjon", "banner")],
     last=[("Android", DL + "/drive-android-latest/SkjoldDrive.apk", "SkjoldDrive.apk"),
           ("iPhone og iPad", "/last-ned/#apple", "TestFlight"),
           ("Mac (Finder)", "/last-ned/#mac", "I testing, se Last ned")],
     server=("drive", 8484, "egen stack"),
     docs="docs/produkter/drive.md"),
dict(id="kontor", navn="Skjold Kontor", etikett="Dokument, Regneark og Presentasjon", gruppe="kontor", ny=True,
     kort="Dokument, Regneark og Presentasjon i Drive, med samredigering.",
     ingress="Dokument, Regneark og Presentasjon i Skjold Drive. Åpne Word-, Excel- og PowerPoint-filer i nettleseren, skriv sammen med andre, og del med en lenke.",
     om="Det er tre egne apper: Skjold Dokument, Skjold Regneark og Skjold Presentasjon, hver med sitt ikon, sine maler og sine filtyper. På Mac og Windows er det egne programmer med ett vindu per dokument og norske menyer.",
     bygger="Collabora Online og LibreOffice (MPL-2.0). Redigeringsmotoren er LibreOffice i nettleseren. Utseendet og koblingen til Drive er våre.",
     plattformer="iphone ipad android mac windows web",
     funksjoner=[("Dokument", "Stiler, tabeller, bilder, innholdsfortegnelse, kommentarer og spor endringer."),
                 ("Regneark", "Formler, flere ark, diagrammer, pivottabeller, filtre og betinget formatering."),
                 ("Presentasjon", "Lysbildeliste, oppsett, overganger, notater og fremvisning."),
                 ("Samredigering", "Alle med tilgang kan skrive samtidig og ser hverandres pekere."),
                 ("Deling", "Kan se, kan kommentere eller kan redigere. Gjester uten konto skriver inn et navn."),
                 ("Maler", "CV, søknadsbrev, notater, kalender, budsjett, timeliste og lysbilder.")],
     bilder=[],
     last=[("Skjold Dokument for Android", DL + "/kontor-dokument-android-latest/SkjoldDokument.apk", "SkjoldDokument.apk"),
           ("Skjold Regneark for Android", DL + "/kontor-regneark-android-latest/SkjoldRegneark.apk", "SkjoldRegneark.apk"),
           ("Skjold Presentasjon for Android", DL + "/kontor-presentasjon-android-latest/SkjoldPresentasjon.apk", "SkjoldPresentasjon.apk"),
           ("iPhone og iPad", "/last-ned/#apple", "TestFlight"),
           ("Mac og Windows", "/last-ned/#mac", "Testbygg, ingen fast utgivelse ennå")],
     server=("kontor", 9980, "én ekstra container ved siden av Skjold Drive"),
     docs="docs/produkter/skjold-kontor.md"),
dict(id="skriv", navn="Skjold Skriv", etikett="LaTeX uten LaTeX", gruppe="kontor",
     kort="LaTeX-rapporter uten å kunne LaTeX, med visuelle verktøy.",
     ingress="Skriv LaTeX-rapporter uten å kunne LaTeX. Du skriver i en visuell editor med ekte PDF ved siden av, og tegner kretsskjema som blir CircuiTikZ.",
     om="Skjold Skriv er laget for tekniske rapporter i elektrofag, men passer for alle som skriver LaTeX. Flere kan skrive i samme rapport samtidig, med kommentarer og versjonshistorikk. Skjold Skriv het tidligere Kobling.",
     plattformer="web mac windows linux android",
     funksjoner=[("Visuell editor og ekte PDF", "Skriv i blokker og se PDF-en fra latexmk ved siden av. Koden kan også redigeres direkte."),
                 ("Kretsskjema", "Tegn kretsen med komponentene, og få ferdig CircuiTikZ-kode."),
                 ("Enheter og feilsjekk", "Enhetsvelger, og feilsjekk mens du skriver, med forklaring på norsk."),
                 ("Sammen i sanntid", "Flere skriver samtidig, med kommentarer og versjonshistorikk."),
                 ("Del med Skjold-adressen", "Koble til Skjold Cloud, så får delingslenkene en egen adresse uten åpne porter.")],
     bilder=[("/assets/img/sw/skjold-skriv-mobil", "Skjold Skriv på mobil", "Mobil", "mobil"),
             ("/assets/img/sw/skjold-skriv-editor", "Skjold Skriv: visuell editor med disposisjon til venstre og ekte PDF til høyre", "Editoren", "web")],
     merk="Skjermbildene viser testdata.",
     last=[("Android", DL + "/skriv-android-latest/SkjoldSkriv.apk", "SkjoldSkriv.apk"),
           ("Mac og Windows", "https://github.com/SebastianKristo/latex-editor/releases/latest", "Eldre utgave under det gamle navnet Kobling")],
     server_image="ghcr.io/sebastiankristo/kobling-server:latest", server=("", 8080, "dokumentstacken, sammen med Skjold Notat"),
     docs="docs/produkter/skriv.md"),
dict(id="notat", navn="Skjold Notat", etikett="Notater", gruppe="kontor",
     kort="Notater, sider, databaser og kalender. KI som kan kjøre lokalt.",
     ingress="Notater, sider og databaser på din egen server. Med kalender, innboks, møtenotater og KI som kan kjøre lokalt, så notatene ikke forlater huset.",
     om="Skjold Notat har en blokkeditor der du skriver «/» for å velge blokk. Du deler sider med andre, publiserer dem på nett og importerer fra Notion og Obsidian. Skjold Notat het tidligere Marg.",
     plattformer="iphone ipad android mac web",
     funksjoner=[("Blokkeditor", "Overskrifter, gjøremål, tabeller, bilder, kode og mer."),
                 ("Databaser og kalender", "Tabeller med egne felt, kalender med ICS-abonnement og en innboks."),
                 ("KI på egen maskin", "Spør notatene dine med Ollama lokalt. Private sider holdes lokalt."),
                 ("Møtenotater", "Ta opp møtet, få det transkribert og et sammendrag."),
                 ("Del og publiser", "Del sider med andre, eller publiser dem på nett."),
                 ("Importer", "Fra Notion, Obsidian og Markdown.")],
     bilder=[("/assets/img/sw/skjold-notat-mobil", "Skjold Notat på mobil", "Mobil", "mobil"),
             ("/assets/img/sw/skjold-notat-side", "Skjold Notat: sidene til venstre og en side med gjøremål", "En side", "web")],
     merk="Skjermbildene viser testdata.",
     last=[("Mac (Apple Silicon og Intel)", DL + "/notat-mac-latest/SkjoldNotat.dmg", "SkjoldNotat.dmg, usignert: høyreklikk og Åpne første gang"),
           ("Android", DL + "/notat-android-latest/SkjoldNotat.apk", "SkjoldNotat.apk"),
           ("iPhone og iPad", "/last-ned/#apple", "TestFlight")],
     server=("notat", 8081, "dokumentstacken: én container med databasen inni"),
     docs="docs/produkter/notat.md"),
dict(id="glimt", navn="Skjold Glimt", etikett="KI-chat", gruppe="verktoy", ny=True,
     kort="KI-chat med dine egne modeller, på din egen Ollama.",
     ingress="KI-chat med dine egne modeller. Glimt kobler seg til Ollama hjemme hos deg, så samtalene, filene og modellene blir hos deg.",
     om="Ingen konto hos noen andre og ingen abonnement. Glimt har også et tjeneste-API, så Skjold Notat og de andre tjenestene kan bruke modellene dine. På telefonen legger du Glimt på hjemskjermen som app.",
     egen="Vår egen kode. Modellene kjøres av Ollama, som du installerer selv.",
     plattformer="web",
     funksjoner=[("Svar mens de skrives", "Stopp, lag på nytt, rediger og send på nytt."),
                 ("Pent svar", "Markdown med fargelagt kode, tabeller og matte."),
                 ("Modellvelger", "Alle modellene på Ollama, med størrelse og om de kan se bilder eller tenke."),
                 ("Vedlegg", "Bilder til modeller med syn, tekstfiler, kode og PDF."),
                 ("Flere brukere", "Hver bruker har sine egne samtaler."),
                 ("Tydelige feil", "Sier fra når Ollama ikke svarer, med «Prøv igjen».")],
     bilder=[("/assets/img/apper/glimt-mobil", "Skjold Glimt på mobil", "Mobil", "mobil"),
             ("/assets/img/apper/glimt-samtale", "Skjold Glimt med en samtale om Python-kode", "En samtale", "web"),
             ("/assets/img/apper/glimt-modeller", "Modellvelgeren i Skjold Glimt", "Modellvelgeren", "galleri")],
     merk="Skjermbildene viser testdata.",
     last=[("Mobil", "/apper/glimt/#installer", "Legg web-appen på hjemskjermen (PWA)")],
     server=("glimt", 8686, "egen stack. Ollama har du fra før"),
     docs="docs/produkter/glimt.md"),
dict(id="stack", navn="Skjold Stack", etikett="Dashbord", gruppe="verktoy",
     kort="Dashbordet for homelabben, redigert i nettleseren.",
     ingress="Dashbordet for homelabben. Alle tjenestene og serverne dine samlet på én side, med live status og widgets.",
     om="Du setter det opp i nettleseren i stedet for i konfigurasjonsfiler. Skjold Stack finner tjenestene selv i Proxmox, Unraid og Docker. Skjold Stack het tidligere Labdeck.",
     bygger="Glance. Utseendet og widgetene er hentet fra Glance og fellesskapet. Forskjellen er at Skjold Stack redigeres i nettleseren, uten YAML.",
     plattformer="web",
     funksjoner=[("Redigeres i nettleseren", "Dra og slipp, faner og temaer. Ingen YAML."),
                 ("Finner tjenestene selv", "Spør Proxmox, Unraid og Docker, og foreslår nye fliser."),
                 ("Live status", "Hver tjeneste pinges hvert minutt, med responstid."),
                 ("Widgets", "Serverstatistikk, DNS-blokkering, Cloudflare-tunneler, Immich, Skjold Backup, kalender og vær."),
                 ("Nøklene blir på serveren", "Nettleseren ser aldri API-nøklene."),
                 ("Søk", "Trykk S eller / for å søke i tjenestene.")],
     bilder=[("/assets/img/sw/skjold-stack-mobil", "Skjold Stack på mobil: tjenestene som fliser med status", "Mobil", "mobil"),
             ("/assets/img/sw/skjold-stack-hjem", "Skjold Stack på desktop: tjenester gruppert, med widgets for vær, serverstatistikk og DNS", "Dashbordet", "web")],
     merk="Skjermbildene viser testdata.",
     last=[("Mobil", "/apper/stack/#installer", "Legg siden på hjemskjermen (PWA)")],
     server=("stack", 7575, "Skjold-stacken, eller alene"),
     docs="docs/produkter/stack.md"),
dict(id="cloud", navn="Skjold Cloud", etikett="Konto og Administrasjon", gruppe="konto",
     kort="Én konto, ett dashbord og fjerntilgang for alle tjenestene.",
     ingress="Skjold Cloud binder alt sammen: én Skjold-konto, ett dashbord med alle tjenestene dine, og «Logg inn med Skjold» i Musikk, Media, Bilder og de andre.",
     om="Dataene ligger fortsatt hjemme hos deg. Skjold Cloud holder bare styr på kontoene, hjemmene og koblingene. Du finner den på hjem.skjold-lab.com.",
     egen="Vår egen kode. Kjører som en Cloudflare Worker.",
     plattformer="web",
     funksjoner=[("Dashbord", "Alle tjenestene og Skjold-enhetene som fliser med status."),
                 ("Logg inn med Skjold", "Én konto og ett passord for alle tjenestene."),
                 ("Koble med kode", "Start kobling i tjenesten, og skriv koden eller skann QR-koden."),
                 ("Fjerntilgang", "Tunnel og egen adresse settes opp av seg selv. Ingen åpne porter."),
                 ("Sikkerhet", "Totrinn, passkeys og sikkerhetsnøkler, med oversikt over økter."),
                 ("Administrasjon", "For dem som driver tjenesten: brukere, hjem, enheter, koblede tjenester og hendelseslogg.")],
     bilder=[("/assets/img/apper/banner-cloud", "Illustrasjon av Skjold Cloud", "Illustrasjon", "banner")],
     last=[("Åpne Skjold Cloud", "https://hjem.skjold-lab.com", "hjem.skjold-lab.com")],
     docs="docs/produkter/cloud.md"),
dict(id="backup", navn="Skjold Backup", etikett="Backup", gruppe="verktoy", ny=True,
     kort="Versjonerte backuper hjemme og på hytta, av seg selv.",
     ingress="Versjonerte backuper av mappene dine. Hjemme til en annen disk, og på hytta over Tailscale.",
     om="Filene deles i blokker, dedupliseres og komprimeres med zstd. Du kan bla i hver versjon og hente ut én fil eller en hel mappe i nettleseren, uten å pakke ut noe. Skjold Backup het tidligere Hytte Backup.",
     egen="Vår egen kode.",
     plattformer="web",
     funksjoner=[("Versjoner", "Ett snapshot per kjøring. Behold i 7, 30, 90 eller 365 dager."),
                 ("Dedup og zstd", "Blokker på 4 MiB, deduplisert på tvers av jobber."),
                 ("Filutforsker", "Bla i arkivet, forhåndsvis, last ned eller gjenopprett."),
                 ("Verifisering", "Sjekksummer på et utvalg filer etter hver kjøring."),
                 ("Tailnet", "Oversikt over nodene med ping og direkte eller via relay."),
                 ("Varsler", "Via Unraid, ntfy, webhook og Skjold Cloud.")],
     bilder=[("/assets/img/sw/hytte-mobil", "Skjold Backup på mobil", "Mobil", "mobil"),
             ("/assets/img/sw/hytte-oversikt", "Oversikten: tailnetet, overført data, plass spart og kjøringer", "Oversikten", "web"),
             ("/assets/img/sw/hytte-filer", "Filutforskeren i arkivet med forhåndsvisning og gjenoppretting", "Filutforskeren", "galleri"),
             ("/assets/img/sw/hytte-ny-jobb", "Ny backupjobb, der du velger mappe", "Ny jobb", "galleri")],
     merk="Skjermbildene viser testdata, fra da tjenesten het Hytte Backup.",
     last=[("Mobil", "/apper/backup/#installer", "Legg siden på hjemskjermen (PWA)")],
     server=("backup", 8090, "Docker hjemme, og en Debian-LXC på Proxmox på hytta"),
     docs="docs/produkter/skjold-backup.md"),
dict(id="bifrost", navn="Skjold Bifrost", etikett="Nettleser", gruppe="verktoy", ny=True,
     kort="Privat nettleser med kryptert synk via Skjold Cloud.",
     ingress="En privat nettleser fra Skjold Lab. Bokmerker, åpne faner og historikk synkes mellom enhetene dine via Skjold Cloud, kryptert fra ende til ende.",
     om="Skjold Bifrost er en ferdig Firefox ESR med Skjold-oppsett, Skjold-tema og en Skjold-utvidelse lagt inn. Vi kompilerer ingenting. Skjold Bifrost er ikke laget eller støttet av Mozilla. Firefox er et varemerke for Mozilla Foundation. Mac har også en Chromium-utgave med samme utvidelse. En app for iPhone og iPad er planlagt.",
     bygger="Firefox ESR fra Mozilla. Ikke laget eller støttet av Mozilla. Android-appen bruker GeckoView fra Mozilla.",
     plattformer="mac windows linux android",
     funksjoner=[("Ingen telemetri", "Ingen studier, streng sporingsbeskyttelse, bare HTTPS og kryptert DNS."),
                 ("Tilfeldig fingeravtrykk", "Byttes hver dag, så du ikke kan følges over tid."),
                 ("Synk med Skjold Cloud", "Bokmerker, faner og historikk, kryptert med en synkfrase bare du kjenner."),
                 ("Startside og popup", "I Skjold-stil, med snarveier til tjenestene dine."),
                 ("Oppdaterer seg selv", "Nye versjoner hentes fra GitHub.")],
     bilder=[],
     last=[("Mac", DL + "/nettleser-latest/skjold-nettleser-mac.dmg", "skjold-nettleser-mac.dmg"),
           ("Windows", DL + "/nettleser-latest/skjold-nettleser-windows-x64.zip", "skjold-nettleser-windows-x64.zip"),
           ("Linux", DL + "/nettleser-latest/skjold-nettleser-linux-x86_64.tar.gz", "skjold-nettleser-linux-x86_64.tar.gz"),
           ("Mac, Chromium-utgaven", DL + "/nettleser-chromium-latest/skjold-bifrost-chromium-mac.dmg", "skjold-bifrost-chromium-mac.dmg"),
           ("Android", DL + "/nettleser-android-latest/SkjoldBifrost.apk", "SkjoldBifrost.apk, eller fra Skjold Torget")],
     docs="docs/produkter/bifrost.md"),
dict(id="torget", navn="Skjold Torget", etikett="Appbutikk for Android", gruppe="konto", ny=True,
     kort="Appbutikken for Skjold-appene på Android.",
     ingress="Appbutikken for Skjold-appene på Android. Installer Torget én gang, så installerer og oppdaterer du alle de andre derfra.",
     om="Du trenger ingen Play-konto. Torget sjekker SHA-256 mot katalogen før den installerer, ser etter nye versjoner én gang i døgnet og oppdaterer også seg selv.",
     egen="Vår egen kode.",
     plattformer="android androidtv",
     funksjoner=[("Alle appene", "Delt i Nye versjoner, Installert, Hent flere og Kommer."),
                 ("Oppdater alle", "Tar alle nye versjoner, én om gangen."),
                 ("Trygg installasjon", "Sjekker SHA-256 mot katalogen før den installerer."),
                 ("Varsler", "Ser etter nye versjoner én gang i døgnet."),
                 ("Alle skjermer", "Telefon, nettbrett og sammenleggbare. TV-appene vises bare på Android TV.")],
     bilder=[],
     last=[("Android", DL + "/butikk-latest/SkjoldButikk.apk", "SkjoldButikk.apk")],
     docs="docs/produkter/torget.md"),
dict(id="lab", navn="Skjoldlab", etikett="Hjemmet og Skjold Kalender", gruppe="hjem", ny=True,
     kort="Oversikt, økonomi og Skjold Kalender for hjemmet, med klokkeapper.",
     ingress="Et selvhostet «operativsystem» for hjemmet: et dashbord for hverdagen, en økonomiapp, Skjold Kalender og apper for telefon og klokke.",
     om="Alt kjører på din egen server, og nøklene forlater den aldri. Skjold Kalender samler skoletimeplanen, bursdager og Google Kalender, med widgets, og finnes også som egen app.",
     egen="Vår egen kode.",
     plattformer="iphone mac android klokke web",
     funksjoner=[("Oversikt", "Avganger, vær, skoletimeplan, pakker, familie og gjøremål på én side."),
                 ("Økonomi", "Regnskap, budsjett, faste betalinger og kvitteringer som leses lokalt."),
                 ("Skjold Kalender", "Timeplan, bursdager og Google Kalender samlet, også for Mac."),
                 ("Glimt i søkefeltet", "Spør og legg inn ting med vanlig språk, på en lokal modell."),
                 ("Klokke", "Apple Watch og Wear OS.")],
     bilder=[],
     last=[("Skjoldlab for Android", DL + "/lab-android-latest/Skjoldlab.apk", "Skjoldlab.apk"),
           ("Skjold Kalender for Android", DL + "/lab-android-latest/SkjoldKalender.apk", "SkjoldKalender.apk"),
           ("Wear OS", DL + "/lab-android-latest/SkjoldlabWear.apk", "SkjoldlabWear.apk"),
           ("Kalender for Mac", REL + "?q=lab-v&expanded=true", "Kalender-….dmg i siste lab-v-utgivelse")],
     server_image="ghcr.io/sebastiankristo/skjold/lab:latest",
     docs="docs/produkter/lab.md", ekstra_docs=("Dokumentasjonen", "https://sebastiankristo.github.io/skjold/lab/")),
]
P.extend(utstilling.flere())
PID = {p["id"]: p for p in P}

GRUPPER = [
    ("hjem", "Lyd og hjemmet", "Lydsystemet i alle rom, og oversikten over hverdagen."),
    ("media", "Musikk, film og bilder", "Biblioteket ditt, på alle skjermer."),
    ("kontor", "Filer, dokumenter og notater", "Det du lager og lagrer, på din egen server."),
    ("verktoy", "KI, dashbord, backup og nettleser", "Verktøyene rundt hjemmeserveren."),
    ("konto", "Konto og apper", "Én innlogging for alt, og én butikk for Android-appene."),
]


def e(s):
    return html.escape(s, quote=True)


def plattformer(p, kort=False):
    ps = sorted(p["plattformer"].split(), key=REKKEFOLGE.index)
    return '<ul class="ap-plattformer" aria-label="Plattformer">' + "".join(f"<li>{PLATTFORM[x]}</li>" for x in ps) + "</ul>"


def merke(p):
    return ' <span class="ap-merke">Ny</span>' if p.get("ny") else ""


def bygger(p, kort=False):
    if p.get("bygger"):
        t = p["bygger"].split(". ")[0].rstrip(".") if kort else p["bygger"]
        return f'<p class="ap-bygger"><b>Bygger på</b>{e(t)}</p>'
    if p.get("egen") and not kort:
        return f'<p class="ap-bygger"><b>Kode</b>{e(p["egen"])}</p>'
    return ""


def ikon(p, cls="", w=56):
    return f'<img{cls} src="/assets/img/apper/ikon/{p["id"]}.png" alt="" width="{w}" height="{w}" loading="lazy">'


def kort(p, href=None):
    href = href or f'/apper/{p["id"]}/'
    return (f'<li data-reveal="0"><a class="ap-kort" href="{href}">{ikon(p)}<h3>{e(p["navn"])}{merke(p)}</h3>'
            f'<p>{e(p["kort"])}</p>{bygger(p, True)}{plattformer(p)}</a></li>')


def bilde(src, alt, w, h, cls=""):
    if src.endswith(".png"):
        return f'<img src="{src}" alt="{e(alt)}" width="{w}" height="{h}" loading="lazy"{cls}>'
    return (f'<picture><source srcset="{src}.webp" type="image/webp"><img src="{src}.jpg" alt="{e(alt)}" '
            f'width="{w}" height="{h}" loading="lazy"{cls}></picture>')


def storrelse(src):
    from PIL import Image  # bare for å skrive riktig width/height
    f = ROT / (src.lstrip("/") + ("" if src.endswith(".png") else ".jpg"))
    return Image.open(f).size


def galleri(p):
    b = p.get("bilder") or []
    if not b:
        return ""
    ut = []
    mob = [x for x in b if x[3] == "mobil"]
    web = [x for x in b if x[3] == "web"]
    if mob or web:
        ut.append('<div class="skjermbilder">')
        for x in mob + web:
            w, h = storrelse(x[0])
            ut.append(f'<figure class="sb-{"mobil" if x[3] == "mobil" else "web"}" data-reveal="0">{bilde(x[0], x[1], w, h)}<figcaption>{e(x[2])}</figcaption></figure>')
        ut.append("</div>")
    for x in b:
        if x[3] == "banner":
            w, h = storrelse(x[0])
            ut.append(f'<figure class="ap-bilde" data-reveal="0">{bilde(x[0], x[1], w, h)}<figcaption>{e(x[2])}</figcaption></figure>')
    gal = [x for x in b if x[3] == "galleri"]
    if gal:
        ut.append('<div class="sw-galleri">')
        for x in gal:
            w, h = storrelse(x[0])
            ut.append(f'<figure data-reveal="0">{bilde(x[0], x[1], w, h)}<figcaption>{e(x[2])}</figcaption></figure>')
        ut.append("</div>")
    if p.get("merk"):
        ut.append(f'<p class="ap-merk">{e(p["merk"])}</p>')
    return "".join(ut)


def nedlast_tabell(rader, med_ikon=None):
    ut = ['<table class="ap-tabell"><thead><tr><th>Hva</th><th>Fil eller sted</th><th><span class="sr">Lenke</span></th></tr></thead><tbody>']
    for navn, url, fil, *rest in rader:
        ik = ""
        if rest and rest[0] in PID:
            ik = ikon(PID[rest[0]], w=32)
        ekstern = url.startswith("http")
        rel = ' rel="noopener"' if ekstern else ""
        tekst = "Last ned" if re.search(r"\.(apk|dmg|zip|gz)$", url) else ("Åpne" if ekstern else "Se mer")
        ut.append(f'<tr><td>{ik}{e(navn)}</td><td><span>{e(fil)}</span></td><td><a class="knapp knapp-o" href="{e(url)}"'
                  f'{rel}>{tekst}<span class="sr"> {e(navn)}</span></a></td></tr>')
    ut.append("</tbody></table>")
    return "".join(ut)


def produkt_side(p, i):
    forrige, neste = P[i - 1], P[(i + 1) % len(P)]
    knapper = []
    if p.get("server") or p.get("server_image"):
        knapper.append('<a class="knapp knapp-o" href="#installer">Installer på serveren</a>')
    knapper.append(f'<a class="knapp knapp-o" href="{DOCS}{p["docs"]}" rel="noopener">Dokumentasjon på GitHub</a>')
    enheter = ""
    if p.get("enheter"):
        enheter = ('<section class="ap-seksjon" aria-labelledby="enheter-h"><div class="innhold"><h2 id="enheter-h">Enhetene</h2>'
                   '<p>Hver enhet har sin egen side, med bilder og spesifikasjoner. Hvordan de bygges, står på <a href="/maskinvare/">Maskinvare</a>.</p>'
                   + ENHETER_LISTE + "</div></section>")
    inst = ""
    if p.get("server") or p.get("server_image"):
        navn, port, hvor = p.get("server") or ("", None, "")
        img = p.get("server_image") or f"ghcr.io/sebastiankristo/skjold/{navn}:latest"
        port_t = f" Porten er <code>{port}</code>." if port else ""
        hvor_t = f" Den ligger i {e(hvor)}." if hvor else ""
        inst = (f'<section class="ap-seksjon" id="installer" aria-labelledby="inst-h"><div class="innhold"><h2 id="inst-h">Installer på serveren</h2>'
                f'<p>{e(p["navn"])} kjører som Docker-container på din egen server: Proxmox, Unraid, TrueNAS, Portainer eller vanlig Docker.{hvor_t}{port_t}</p>'
                f'<pre class="ap-kode"><code>{e(img)}</code></pre>'
                f'<p class="ap-tekst">Steg for steg på <a href="/installer/">Installer</a>, og alle detaljene i <a href="{DOCS}{p["docs"]}" rel="noopener">dokumentasjonen</a>.</p>'
                "</div></section>")
    elif p["id"] in ("glimt", "stack", "backup"):
        pass
    pwa = ""
    if p["id"] in ("glimt", "stack", "backup"):
        pwa = ('<p class="ap-tekst">På telefonen legger du siden på hjemskjermen som app (PWA): åpne den i nettleseren med https, og velg '
               '«Legg til på startskjermen». Se <a href="' + DOCS + 'docs/android.md#skjold-stack-og-skjold-backup-som-app" rel="noopener">veiledningen</a>.</p>')
    ekstra = ""
    if p.get("ekstra_docs"):
        ekstra = f' · <a href="{p["ekstra_docs"][1]}" rel="noopener">{e(p["ekstra_docs"][0])}</a>'
    om_status = ""
    if "iphone" in p["plattformer"] and p["id"] not in utstilling.APP_STORE:
        om_status = '<p class="ap-merk">Spør om betatilgang før du installerer TestFlight. Tilgjengelighet varierer mellom appene.</p>'
    return f"""<main id="hoved">
{utstilling.topp(p)}{(chr(10) + utstilling.film()) if p["id"] == "lyd" else ""}
<section class="ap-seksjon" aria-labelledby="om-h"><div class="innhold">
  <h2 id="om-h">{e(p["navn"])}</h2>
  <p>{e(p["om"])}</p>
  {plattformer(p)}
  {bygger(p)}
  <div class="knapper">{"".join(knapper)}</div>
  {galleri(p)}
</div></section>
{form.funksjoner(p)}
{enheter}
<section class="ap-seksjon" id="last-ned" aria-labelledby="last-h"><div class="innhold">
  <h2 id="last-h">Last ned</h2>
  {nedlast_tabell(p["last"])}
  {pwa}
  {om_status}
  <p class="ap-tekst">Alle nedlastingene samlet: <a href="/last-ned/">Last ned</a>. Kildekoden: <a href="{GH}" rel="noopener">github.com/SebastianKristo/skjold</a>{ekstra}.</p>
</div></section>
{inst}
{form.hjelp(p, plattformer(p))}
<section class="ap-seksjon" aria-label="Flere produkter"><div class="innhold"><nav class="ap-blad" aria-label="Forrige og neste produkt">
  <a href="/apper/{forrige['id']}/">← Forrige<b>{e(forrige['navn'])}</b></a>
  <a href="/apper/{neste['id']}/">Neste →<b>{e(neste['navn'])}</b></a>
</nav></div></section>
</main>"""


def oversikt():
    deler = []
    for g, tittel, tekst in GRUPPER:
        ps = [p for p in P if p["gruppe"] == g]
        deler.append(f'<div class="ap-gruppe"><h2>{e(tittel)}</h2><p>{e(tekst)}</p><ul class="ap-rutenett">{"".join(kort(p) for p in ps)}</ul></div>')
    bygg = ('<div class="ap-gruppe"><h2>Bygg og installer</h2><p>Maskinvaren du bygger selv, og installasjonen på serveren.</p><ul class="ap-trinn">'
            '<li data-reveal="0"><h3>Maskinvare</h3><p>Enhetene, kretskortet, kabinettene og radioen. Tegningene ligger åpent (CC BY-NC-SA 4.0).</p><a class="knapp knapp-o" href="/maskinvare/">Se maskinvaren</a></li>'
            '<li data-reveal="0"><h3>Installasjon</h3><p>Proxmox med én kommando, Unraid med ferdige maler, eller Docker og Portainer.</p><a class="knapp knapp-o" href="/installer/">Slik installerer du</a></li>'
            '<li data-reveal="0"><h3>Last ned</h3><p>Appene for Android, iPhone, iPad, Mac, Windows og Linux, og Docker-imagene.</p><a class="knapp knapp-o" href="/last-ned/">Til nedlastingene</a></li>'
            "</ul></div>")
    return f"""<main id="hoved">
<section class="side-topp"><div class="etikett" data-reveal="0">Programvare fra Skjold Lab</div><h1 data-reveal="80">Alle appene.</h1>
<p class="sw-intro" data-reveal="140">Velg en app for å prøve den, se hvilke enheter den støtter og finne riktig nedlasting.</p>
<div class="knapper" data-reveal="200"><a class="knapp knapp-g" href="/last-ned/">Last ned</a><a class="knapp knapp-o" href="/installer/">Installer på serveren</a></div></section>
<section class="seksjon" style="padding-top:20px" aria-label="Alle produktene"><div class="innhold">
{"".join(deler)}
{bygg}
<p class="ap-merk" style="margin-top:48px">«Ny» betyr at tjenesten kom i november eller desember 2026. Appene for iPhone, iPad, Mac og Apple TV er i betatesting i TestFlight. Android-appene ligger som APK-filer på GitHub og i Skjold Torget.</p>
</div></section>
</main>"""


ENHETER = [("/s1/", "S1", "Forsterker med skjerm og USB-bryter"), ("/node/", "Node", "Strømmer til eget anlegg"),
           ("/touch/", "Touch", "7″ berøringsskjerm"), ("/rost/", "Røst", "Liten aktiv høyttaler"),
           ("/stav/", "Stav", "Fjernkontroll med skjerm"), ("/hjul/", "Hjul", "Fjernkontroll med dreieknapp"),
           ("/spole/", "Spole", "Kassettspiller uten bånd"), ("/brage/", "Brage", "Smartenheter uten sky"),
           ("/sensor/", "Sensor", "Romsensor"), ("/bryter/", "Bryter", "Brytere under pulten"),
           ("/core/", "Core", "Bare programvaren, på en Pi eller serveren")]
ENHETER_LISTE = ('<ul class="ap-trinn">' + "".join(
    f'<li><h3>{e(n)}</h3><p>{e(t)}</p><a class="knapp knapp-o" href="{h}">Se {e(n)}<span class="sr"> Skjold {e(n)}</span></a></li>' for h, n, t in ENHETER) + "</ul>")


def maskinvare():
    return f"""<main id="hoved">
<section class="side-topp"><div class="etikett" data-reveal="0">Bygg selv</div><h1 data-reveal="80">Maskinvare</h1>
<p class="sw-intro" data-reveal="140">Skjold-enhetene er byggeprosjekter. Kasser, kretskort og tegninger ligger åpent, og programvaren er den samme på alle. Det finnes ingen ferdige enheter å kjøpe ennå.</p>
<div class="knapper" data-reveal="200"><a class="knapp knapp-g" href="/3d/">3D-filene</a><a class="knapp knapp-o" href="/bruksanvisning/">Byggeanvisningen</a></div></section>
<section class="ap-seksjon" aria-labelledby="enh-h"><div class="innhold"><h2 id="enh-h">Enhetene</h2>
<p>Raspberry Pi-enhetene (S1, Node og Touch) og ESP32-enhetene (Røst, Stav, Hjul, Spole, Brage, Sensor og Bryter). Noen er bygget og i bruk, andre er tegnet, men ikke bygget eller testet ennå. Hver side sier hvor langt den har kommet.</p>
{ENHETER_LISTE}</div></section>
<section class="ap-seksjon" aria-labelledby="del-h"><div class="innhold"><h2 id="del-h">Kretskort, kabinett og radio</h2>
<ul class="ap-trinn">
<li><h3>Kretskortet</h3><p>Hovedkortet til forsterkeren (rev B): ett kort med USB-bryter, to AUX-innganger, smart relé og plass til skjerm. Tegnet i KiCad, men ikke prøvd i praksis ennå.</p><a class="knapp knapp-o" href="{GH}/tree/main/pcb" rel="noopener">pcb/ på GitHub</a></li>
<li><h3>Kabinettene</h3><p>3D-printbare kasser til alle enhetene, laget i OpenSCAD, med byggeveiledning per enhet.</p><a class="knapp knapp-o" href="{GH}/tree/main/kabinett" rel="noopener">kabinett/ på GitHub</a></li>
<li><h3>Radio Retro</h3><p>Nettradio i et retro-skall: Raspberry Pi 4, én høyttaler og samme programvare som forsterkeren. Med printbare deler og en interaktiv modell.</p><a class="knapp knapp-o" href="{GH}/tree/main/radio" rel="noopener">radio/ på GitHub</a></li>
</ul>
<p class="ap-tekst">Maskinvaren og designet er lisensiert under CC BY-NC-SA 4.0: bygg selv, men ikke for salg. Programvaren til enhetene ligger under <a href="/apper/lyd/">Skjold Lyd</a>, og SD-kortet skrives med <a href="/flasher/">Skjold Flasher</a>.</p>
</div></section>
</main>"""


INSTALLER_KODE = 'bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"'
DOCKER_KODE = """mkdir skjold && cd skjold
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.example -o .env
nano .env        # KLANG_PASSWORD og MUSIC_DIR
docker compose up -d"""
STACKER = [("Skjold", "Skjold Musikk (med Navidrome), Skjold Media, Skjold Stack og Lyrion", "install/compose/docker-compose.yml"),
           ("Dokumenter", "Skjold Skriv og Skjold Notat", "install/compose/docker-compose.dokumenter.yml"),
           ("Bilder", "Skjold Bilder med maskinlæring", "install/compose/docker-compose.bilder.yml"),
           ("Drive", "Skjold Drive (Skjold Kontor er én ekstra container ved siden av)", "install/compose/docker-compose.drive.yml"),
           ("Glimt", "Skjold Glimt (Ollama har du fra før)", "install/compose/docker-compose.glimt.yml")]


def installer():
    st = "".join(f'<tr><td>{e(n)}</td><td><span>{e(t)}</span></td><td><a class="knapp knapp-o" href="{DOCS}{f}" rel="noopener">Se fila<span class="sr"> for {e(n)}</span></a></td></tr>' for n, t, f in STACKER)
    return f"""<main id="hoved">
<section class="side-topp"><div class="etikett" data-reveal="0">Hjemmeserveren</div><h1 data-reveal="80">Installer</h1>
<p class="sw-intro" data-reveal="140">Alle Skjold-tjenestene kjører på din egen maskin. Velg Proxmox, Unraid eller Docker. Du tar bare med det du trenger, og delene virker hver for seg.</p>
<div class="knapper" data-reveal="200"><a class="knapp knapp-g" href="#proxmox">Proxmox</a><a class="knapp knapp-o" href="#unraid">Unraid</a><a class="knapp knapp-o" href="#docker">Docker og Portainer</a></div></section>
<section class="ap-seksjon" id="proxmox" aria-labelledby="px-h"><div class="innhold"><h2 id="px-h">Proxmox (anbefalt)</h2>
<p>Kjør én kommando i Shell på Proxmox-verten. En meny spør hva du vil ha: Skjold Core, Skjold Musikk, Navidrome, Lyrion, Skjold Media, Skjold Stack, Skjold Bilder, Skjold Drive, Skjold Glimt, Skjold Skriv og Skjold Notat. Passordet skrives ut til slutt.</p>
<pre class="ap-kode"><code>{e(INSTALLER_KODE)}</code></pre>
<p class="ap-tekst">Les alltid et skript før du kjører det. Alle valgene står i <a href="{DOCS}install/README.md#proxmox-anbefalt" rel="noopener">install/README.md</a>.</p>
</div></section>
<section class="ap-seksjon" id="unraid" aria-labelledby="ur-h"><div class="innhold"><h2 id="ur-h">Unraid</h2>
<p>Hver tjeneste er en container i Docker-fanen, med ferdige maler: <code>skjold-musikk</code>, <code>skjold-media</code>, <code>skjold-bilder</code>, <code>skjold-drive</code>, <code>skjold-kontor</code>, <code>skjold-skriv</code>, <code>skjold-notat</code>, <code>skjold-glimt</code>, <code>skjold-stack</code>, <code>skjold-backup</code> og <code>lyrion</code>.</p>
<p class="ap-tekst">Steg for steg i <a href="{DOCS}install/unraid/README.md" rel="noopener">install/unraid/README.md</a>.</p>
</div></section>
<section class="ap-seksjon" id="docker" aria-labelledby="dk-h"><div class="innhold"><h2 id="dk-h">Docker, Portainer og TrueNAS</h2>
<p>Tjenestene er delt i flere stacker, så du kan ta dem hver for seg. I Portainer: Stacks, Add stack, og lim inn fila. I TrueNAS SCALE: Install via YAML.</p>
<table class="ap-tabell"><thead><tr><th>Stack</th><th>Inneholder</th><th><span class="sr">Lenke</span></th></tr></thead><tbody>{st}</tbody></table>
<pre class="ap-kode"><code>{e(DOCKER_KODE)}</code></pre>
<p class="ap-tekst">Alle Docker-imagene står på <a href="/last-ned/#server">Last ned</a>. Detaljene står i <a href="{DOCS}install/README.md" rel="noopener">install/README.md</a>.</p>
</div></section>
<section class="ap-seksjon" aria-labelledby="bk-h"><div class="innhold"><h2 id="bk-h">Backup og Skjold Cloud</h2>
<ul class="ap-trinn">
<li><h3>Backup av seg selv</h3><p>Alt unntatt filmene og seriene tas backup av hver natt: lokalt til en annen disk, og til hytta med Skjold Backup over Tailscale.</p><a class="knapp knapp-o" href="{DOCS}docs/produkter/backup.md" rel="noopener">Om backupen</a></li>
<li><h3>Koble alt til Skjold Cloud</h3><p>Lag én koblingsnøkkel på hjem.skjold-lab.com og legg den inn i stackene. Da kobler tjenestene seg til av seg selv, med «Logg inn med Skjold».</p><a class="knapp knapp-o" href="/apper/cloud/">Om Skjold Cloud</a></li>
<li><h3>Skjold-enhetene</h3><p>Enhetene får programvaren med Skjold Flasher, eller med ett skript på Raspberry Pi OS. Skjold Core kan også kjøre på Proxmox.</p><a class="knapp knapp-o" href="/apper/lyd/">Om Skjold Lyd</a></li>
</ul></div></section>
</main>"""


ANDROID = [("Skjold Torden", DL + "/torden-android-latest/SkjoldTorden.apk", "SkjoldTorden.apk", "torden"),
           ("Skjold Ikoner", DL + "/ikoner-android-latest/SkjoldIkoner.apk", "SkjoldIkoner.apk", "ikoner"),
           ("Skjold Huske", DL + "/lab-android-latest/SkjoldHuske.apk", "SkjoldHuske.apk", "huske"),
           ("Skjold Musikk", DL + "/musikk-android-latest/SkjoldMusikk.apk", "SkjoldMusikk.apk", "musikk"),
           ("Skjold Media", DL + "/media-android-latest/SkjoldMedia.apk", "SkjoldMedia.apk (telefon og nettbrett)", "media"),
           ("Skjold Media for Android TV", DL + "/media-android-latest/SkjoldMediaTV.apk", "SkjoldMediaTV.apk", "media"),
           ("Skjold Bilder", DL + "/bilder-android-latest/SkjoldBilder.apk", "SkjoldBilder.apk", "bilder"),
           ("Skjold Drive", DL + "/drive-android-latest/SkjoldDrive.apk", "SkjoldDrive.apk", "drive"),
           ("Skjold Dokument", DL + "/kontor-dokument-android-latest/SkjoldDokument.apk", "SkjoldDokument.apk", "kontor"),
           ("Skjold Regneark", DL + "/kontor-regneark-android-latest/SkjoldRegneark.apk", "SkjoldRegneark.apk", "kontor"),
           ("Skjold Presentasjon", DL + "/kontor-presentasjon-android-latest/SkjoldPresentasjon.apk", "SkjoldPresentasjon.apk", "kontor"),
           ("Skjold Skriv", DL + "/skriv-android-latest/SkjoldSkriv.apk", "SkjoldSkriv.apk", "skriv"),
           ("Skjold Notat", DL + "/notat-android-latest/SkjoldNotat.apk", "SkjoldNotat.apk", "notat"),
           ("Skjoldlab", DL + "/lab-android-latest/Skjoldlab.apk", "Skjoldlab.apk (og SkjoldlabWear.apk for klokka)", "lab"),
           ("Skjold Kalender", DL + "/lab-android-latest/SkjoldKalender.apk", "SkjoldKalender.apk", "lab"),
           ("Skjold Bifrost", DL + "/nettleser-android-latest/SkjoldBifrost.apk", "SkjoldBifrost.apk", "bifrost"),
           ("Skjold-appen (enhetene)", PF + "?q=app-v&expanded=true", "skjold-android-app-v….apk og skjold-wear-app-v….apk", "lyd")]
MAC = [("Skjold Notat", DL + "/notat-mac-latest/SkjoldNotat.dmg", "SkjoldNotat.dmg (Apple Silicon og Intel, usignert)", "notat"),
       ("Skjold Bifrost", DL + "/nettleser-latest/skjold-nettleser-mac.dmg", "skjold-nettleser-mac.dmg", "bifrost"),
       ("Skjold Bifrost, Chromium-utgaven", DL + "/nettleser-chromium-latest/skjold-bifrost-chromium-mac.dmg", "skjold-bifrost-chromium-mac.dmg", "bifrost"),
       ("Skjold Kalender", REL + "?q=lab-v&expanded=true", "Kalender-….dmg i siste lab-v-utgivelse", "lab"),
       ("Skjold Skriv", "https://github.com/SebastianKristo/latex-editor/releases/latest", "Kobling_…_universal.dmg (eldre utgave, gammelt navn)", "skriv"),
       ("Skjold-appen (enhetene)", PF + "?q=app-v&expanded=true", "skjold-mac-app-v….zip", "lyd")]
WIN = [("Skjold Bifrost for Windows", DL + "/nettleser-latest/skjold-nettleser-windows-x64.zip", "skjold-nettleser-windows-x64.zip", "bifrost"),
       ("Skjold Bifrost for Linux", DL + "/nettleser-latest/skjold-nettleser-linux-x86_64.tar.gz", "skjold-nettleser-linux-x86_64.tar.gz", "bifrost"),
       ("Skjold Skriv for Windows", "https://github.com/SebastianKristo/latex-editor/releases/latest", "Kobling_…_x64_en-US.msi (eldre utgave, gammelt navn)", "skriv"),
       ("Skjold Flasher", PF + "/latest", "Mac, Windows og Linux: skriver SD-kortet til enhetene", "lyd")]
SERVER = [("musikk", "Skjold Musikk (med Navidrome inni)"), ("media", "Skjold Media (med Jellyfin-motoren)"),
          ("bilder", "Skjold Bilder (database og maskinlæring inni)"), ("drive", "Skjold Drive"),
          ("drive-lager", "Skjold Drive Lager (en disk på en annen maskin i Drive)"), ("kontor", "Skjold Kontor"),
          ("notat", "Skjold Notat"), ("glimt", "Skjold Glimt"), ("stack", "Skjold Stack"), ("backup", "Skjold Backup"),
          ("lab", "Skjoldlab"), ("oppdaterer", "Skjold Oppdaterer («Oppdater nå» i appene)")]
TESTFLIGHT = ["Skjold Torden og Skjold Huske (spør om tilgjengelige testplasser)", "Skjold-appen for enhetene (iPhone, iPad, Mac og Apple Watch)", "Skjold Musikk (iPhone, iPad og Apple Watch)",
              "Skjold Media (iPhone, iPad, Apple TV og Mac)", "Skjold Bilder (iPhone og iPad)", "Skjold Drive (iPhone og iPad, og Mac med Finder)",
              "Skjold Dokument, Regneark og Presentasjon (iPhone og iPad)", "Skjold Notat (iPhone og iPad)",
              "Skjoldlab og Skjold Kalender (iPhone, Mac og Apple Watch)"]


def last_ned():
    torget = PID["torget"]
    srv = "".join(f'<tr><td>{e(t)}</td><td><code>ghcr.io/sebastiankristo/skjold/{n}:latest</code></td><td></td></tr>' for n, t in SERVER)
    srv += '<tr><td>Skjold Skriv</td><td><code>ghcr.io/sebastiankristo/kobling-server:latest</code></td><td></td></tr>'
    tf = "".join(f"<li>{e(x)}</li>" for x in TESTFLIGHT)
    return f"""<main id="hoved">
<section class="side-topp"><div class="etikett" data-reveal="0">Alle plattformer</div><h1 data-reveal="80">Last ned</h1>
<p class="sw-intro" data-reveal="140">Lenkene peker alltid på siste bygg fra <code>main</code>. Appene trenger en Skjold-server hjemme, unntatt Skjold Bifrost og Skjold Torget.</p>
<div class="knapper" data-reveal="200"><a class="knapp knapp-g" href="#android">Android</a><a class="knapp knapp-o" href="#apple">iPhone og iPad</a><a class="knapp knapp-o" href="#mac">Mac</a><a class="knapp knapp-o" href="#windows">Windows og Linux</a><a class="knapp knapp-o" href="#server">Server</a></div></section>
<section class="ap-seksjon" id="android" aria-labelledby="and-h"><div class="innhold"><h2 id="and-h">Android</h2>
<p>Installer Skjold Torget først. Derfra installerer og oppdaterer du alle de andre appene, og Torget oppdaterer seg selv. Du trenger ingen Play-konto.</p>
<div class="ap-fremhev">{ikon(torget, w=72)}<div><h3>Skjold Torget</h3><p>Appbutikken for Skjold-appene. Åpne lenken på telefonen, last ned og trykk Installer. Første gang ber Android deg tillate apper fra denne kilden.</p></div><a class="knapp knapp-g" href="{DL}/butikk-latest/SkjoldButikk.apk">Last ned SkjoldButikk.apk</a></div>
<p class="ap-tekst" style="margin-top:36px">Vil du heller hente en app for hånd:</p>
{nedlast_tabell(ANDROID)}
<p class="ap-merk">Play Protect kan si at appen er ukjent, fordi appene ikke er i Play-butikken. Velg «Installer likevel». Hjelp: <a href="{DOCS}docs/android.md" rel="noopener">docs/android.md</a>.</p>
</div></section>
<section class="ap-seksjon" id="apple" aria-labelledby="ios-h"><div class="innhold"><h2 id="ios-h">iPhone, iPad, Apple TV og Apple Watch</h2>
<p>Appene for Apple er i betatesting i TestFlight og er ikke i App Store ennå. <a href="{utstilling.TESTFLIGHT}">Installer TestFlight fra App Store</a>, og send en e-post til <a href="mailto:jemtlands@proton.me">jemtlands@proton.me</a> for å bli med som tester.</p>
<ul class="ap-tekst" style="padding-left:20px">{tf}</ul>
</div></section>
<section class="ap-seksjon" id="mac" aria-labelledby="mac-h"><div class="innhold"><h2 id="mac-h">Mac</h2>
<p>Programmene er ikke signert ennå. Første gang åpner du dem med høyreklikk og Åpne.</p>
{nedlast_tabell(MAC)}
<p class="ap-merk">Skjold Dokument, Regneark og Presentasjon for Mac og Windows, og synkprogrammet til Skjold Drive, har ingen fast utgivelse ennå. Testbyggene ligger i GitHub Actions (arbeidsflyten «Kontor – Mac og Windows»). Skjold Drive med Finder er i testing i TestFlight.</p>
</div></section>
<section class="ap-seksjon" id="windows" aria-labelledby="win-h"><div class="innhold"><h2 id="win-h">Windows og Linux</h2>
<p>Windows kan advare om at programmet er ukjent (SmartScreen). Velg Mer info og Kjør likevel.</p>
{nedlast_tabell(WIN)}
</div></section>
<section class="ap-seksjon" id="server" aria-labelledby="srv-h"><div class="innhold"><h2 id="srv-h">Server (Docker)</h2>
<p>Docker-imagene er offentlige og kan hentes uten innlogging, på Proxmox, Unraid, TrueNAS, Portainer og vanlig Docker. Slik setter du dem opp: <a href="/installer/">Installer</a>.</p>
<table class="ap-tabell"><thead><tr><th>Tjeneste</th><th>Image</th><th><span class="sr">Tom</span></th></tr></thead><tbody>{srv}</tbody></table>
<p class="ap-merk">Skjold Cloud kjører på hjem.skjold-lab.com og trenger ingen installasjon. Kildekoden til alt: <a href="{GH}" rel="noopener">github.com/SebastianKristo/skjold</a>.</p>
</div></section>
</main>"""


FORSIDE_IDS = list(PID)


def forside_seksjon():
    lis = "".join(f'<li><a href="/apper/{i}/">{ikon(PID[i], w=64)}<span>{e(PID[i]["navn"])}</span></a></li>' for i in FORSIDE_IDS)
    return (f'<section class="seksjon" id="apper" aria-labelledby="apper-h"><div class="innhold">\n'
            f'  <h2 class="h2" id="apper-h" data-reveal="60">Finn din neste app.</h2>\n'
            f'  <p class="sw-om" data-reveal="90">Musikk, film, bilder, filer, dokumenter, notater og KI. Med apper for iPhone, iPad, Mac, Android, Android TV, Apple TV, Windows og nettleseren.</p>\n'
            f'  <ul class="ap-ikonrad" data-reveal="120">{lis}</ul>\n'
            f'  <div class="knapper" style="margin-top:34px" data-reveal="0"><a class="knapp knapp-g" href="/apper/">Se alle</a><a class="knapp knapp-o" href="#familien">Se enhetene</a><a class="knapp knapp-o" href="/last-ned/">Last ned</a><a class="knapp knapp-o" href="/installer/">Installer</a></div>\n'
            f'</div></section>\n')


# ---------------------------------------------------------------------------------------------------------------
# Meny og bunntekst i alle de norske sidene
# ---------------------------------------------------------------------------------------------------------------
NY_MENY = '<a href="/apper/">Apper</a><a href="/last-ned/">Last ned</a>'
# Bruksanvisning og 3D-filer samles under Maskinvare, så menyen får plass på én linje.
NY_MASKIN = '<a href="/maskinvare/">Maskinvare</a>'
BUNN_LENKER = ('<nav class="bunn-lenker" aria-label="Snarveier"><a href="/apper/">Apper og tjenester</a><a href="/last-ned/">Last ned</a>'
               '<a href="/installer/">Installer</a><a href="/maskinvare/">Maskinvare</a><a href="/personvern/">Personvern</a>'
               '<a href="https://github.com/SebastianKristo/skjold" rel="noopener">GitHub</a></nav>')


def norske_sider():
    for f in sorted(ROT.rglob("*.html")):
        r = f.relative_to(ROT).as_posix()
        if r.startswith(("en/", "admin/", "assets/")) or "<html lang=\"nb\"" not in f.read_text(encoding="utf-8")[:200]:
            continue
        yield f


def oppdater_meny_og_bunn():
    for f in norske_sider():
        h = f.read_text(encoding="utf-8")
        g = h
        h = re.sub(r'<a href="/software/"( aria-current="page")?>Software</a>', NY_MENY, h)
        h = re.sub(r'<a href="/bruksanvisning/"( aria-current="page")?>Bruksanvisning</a><a href="/3d/"( aria-current="page")?>3D-filer</a>', NY_MASKIN, h)
        if 'class="bunn-lenker"' not in h:
            h = h.replace('<footer class="bunn"><div class="innhold">', '<footer class="bunn"><div class="innhold">' + BUNN_LENKER, 1)
        if h != g:
            f.write_text(h, encoding="utf-8")
            print("meny/bunn:", f.relative_to(ROT))


MAL = "programvare/index.html"


def skriv_side(sti, tittel, besk, main, her=None, css_klasse=""):
    h = (ROT / MAL).read_text(encoding="utf-8")
    url = "https://skjold-lab.com" + sti
    h = re.sub(r"<title>[^<]*</title>", f"<title>{e(tittel)}</title>", h)
    for prop in ('name="description"', 'property="og:description"'):
        h = re.sub(r'(<meta ' + prop + r' content=")[^"]*', lambda m: m.group(1) + e(besk), h)
    h = re.sub(r'(<meta property="og:title" content=")[^"]*', lambda m: m.group(1) + e(tittel), h)
    h = re.sub(r'(<meta property="og:url" content=")[^"]*', lambda m: m.group(1) + url, h)
    h = re.sub(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url}">', h)
    h = re.sub(r'<link rel="alternate" hreflang="(nb|x-default)" href="[^"]*">', lambda m: f'<link rel="alternate" hreflang="{m.group(1)}" href="{url}">', h)
    h = re.sub(r'<link rel="alternate" hreflang="en" href="[^"]*">\n', "", h)
    h = re.sub(r'<meta property="og:locale:alternate" content="[^"]*">\n', "", h)
    h = re.sub(r'<script type="application/ld\+json">.*?</script>\n?', "", h, flags=re.S)
    # Språkvalget: sidene finnes bare på norsk, så EN går til den engelske forsiden.
    h = re.sub(r'<div class="spraak".*?</div>', f'<div class="spraak" role="group" aria-label="Språk"><a href="{sti}" lang="nb" hreflang="nb" aria-current="true">NO</a><span aria-hidden="true">|</span><a href="/en/" lang="en" hreflang="en">EN</a></div>', h, count=1, flags=re.S)
    h = h.replace(' aria-current="page"', "")
    if her:
        h = h.replace(f'<a href="{her}">', f'<a href="{her}" aria-current="page">', 1)
    h = re.sub(r'<main id="hoved">.*?</main>', lambda _: main, h, flags=re.S)
    if sti.startswith(("/apper/", "/last-ned/")):
        h = med_studio(h)
    ut = ROT / sti.strip("/") / "index.html"
    ut.parent.mkdir(parents=True, exist_ok=True)
    ut.write_text(h, encoding="utf-8")
    print("skrev", ut.relative_to(ROT))


def med_studio(h):
    h = re.sub(r'^<(link|script) [^>]+/assets/studio[.].*?\n', '', h, flags=re.M)
    h = utstilling.navigasjon(h)
    h = re.sub(r'(<meta name="theme-color" content=")[^"]+', r'\g<1>#f3efff', h)
    return h.replace('</head>' , '<link rel="stylesheet" href="/assets/studio.css?v=9fac5a2a">\n<script defer src="/assets/studio.js?v=dc573cbc"></script>\n</head>')


def oppdater_forside():
    for en in (True, False):
        f = ROT / ("en/index.html" if en else "index.html")
        h = med_studio(f.read_text(encoding="utf-8"))
        h = re.sub(r'<section class="(?:f-hero|studio start)".*?</section>', lambda _: utstilling.forside(en), h, count=1, flags=re.S)
        h = re.sub(r'<section class="lydfilm".*?</section>\n', "", h, flags=re.S)
        scene = '<figure class="f-scene" data-scene>'
        h = h.replace(scene, utstilling.film(en) + "\n" + scene, 1)
        h = re.sub(r'<section class="sporsmal".*?</section>\n', "", h, flags=re.S)
        h = h.replace('<section id="interesse"', form.forsidehjelp(en) + "\n<section id=\"interesse\"", 1)
        if en:
            f.write_text(h, encoding="utf-8")
            continue
        h = re.sub(r'<section class="seksjon" id="apper".*?</section>\n', "", h, flags=re.S)
        mark = '<section class="lydfilm" aria-labelledby="lydtittel">'
        if mark in h:
            h = h.replace(mark, forside_seksjon() + mark, 1)
        f.write_text(h, encoding="utf-8")
    print("forsiden: seksjonen Apper og tjenester")


SITEMAP_STIER = ["/apper/"] + [f"/apper/{p['id']}/" for p in P] + ["/last-ned/", "/installer/", "/maskinvare/"]


def oppdater_sitemap(dato="2026-12-18"):
    f = ROT / "sitemap.xml"
    s = f.read_text(encoding="utf-8")
    s = re.sub(r'  <url><loc>https://skjold-lab.com/software/</loc>.*?</url>\n', "", s, flags=re.S)
    for sti in SITEMAP_STIER:
        if f"<loc>https://skjold-lab.com{sti}</loc>" in s:
            continue
        s = s.replace("</urlset>", f"  <url><loc>https://skjold-lab.com{sti}</loc><lastmod>{dato}</lastmod></url>\n</urlset>")
    f.write_text(s, encoding="utf-8")


if __name__ == "__main__":
    oppdater_meny_og_bunn()
    skriv_side("/apper/", "Apper og tjenester – Skjold Lab",
               "Prøv Skjold-appene og finn nedlastinger for telefon, nettbrett og datamaskin.",
               oversikt(), her="/apper/")
    for i, p in enumerate(P):
        skriv_side(f"/apper/{p['id']}/", f"{p['navn']} – Skjold Lab", f"{p['navn']}: {p['kort']}", produkt_side(p, i), her="/apper/")
    skriv_side("/last-ned/", "Last ned – Skjold Lab",
               "Last ned Skjold-appene for Android (Skjold Torget), iPhone og iPad (TestFlight), Mac, Windows og Linux, og Docker-imagene til serveren.",
               last_ned(), her="/last-ned/")
    skriv_side("/installer/", "Installer – Skjold Lab",
               "Installer Skjold-tjenestene på din egen server: Proxmox med én kommando, Unraid med ferdige maler, eller Docker og Portainer.",
               installer())
    skriv_side("/maskinvare/", "Maskinvare – Skjold Lab",
               "Skjold-enhetene, kretskortet, kabinettene og Radio Retro. Byggeprosjekter med åpne tegninger (CC BY-NC-SA 4.0).",
               maskinvare(), her="/maskinvare/")
    oppdater_forside()
    oppdater_sitemap()

    import verksted
    verksted.bygg()
