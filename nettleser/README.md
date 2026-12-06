# Skjold Bifrost

En privat nettleser fra Skjold Lab. Bokmerker, åpne faner og historikk synkes mellom enhetene dine via Skjold Cloud,
kryptert fra ende til ende.

**Bygger på Firefox ESR fra Mozilla.** Skjold Bifrost er en ferdig Firefox ESR med Skjold-oppsett, Skjold-tema og en
Skjold-utvidelse lagt inn. Vi kompilerer ingenting. Skjold Bifrost er ikke laget eller støttet av Mozilla.
Firefox og Firefox-logoen er varemerker for Mozilla Foundation. Firefox er fri programvare under Mozilla Public License
2.0, og kildekoden finnes hos Mozilla.

## Hva som ligger her

| Mappe / fil | Hva |
|---|---|
| `firefox/distribution/policies.json` | Regler for Firefox (Enterprise Policies): ingen telemetri, ingen studier, ingen Pocket, ingen Firefox-konto, ingen automatisk oppdatering, DuckDuckGo, streng sporingsbeskyttelse, bare HTTPS, kryptert DNS (Quad9) |
| `firefox/defaults/pref/autoconfig.js` | Får Firefox til å lese `skjold.cfg` |
| `firefox/skjold.cfg` | Innstillingene (personvern, tilfeldig fingeravtrykk), laster Skjold-temaet og holder utvidelsen oppdatert |
| `firefox/oppdatering/` | `oppdater.sh` (Mac og Linux) og `oppdater.ps1` (Windows): pakker ut og bytter inn en ny versjon. Kjøres av `skjold.cfg` |
| `firefox/chrome/skjold.css` | Skjold-temaet for selve vinduet: faner, adressefelt, menyer og sidepanel |
| `utvidelse/` | Skjold-utvidelsen: startsiden, popupen og synken. `lib/kjerne.js` er den rene logikken (testet i `test/`) |
| `merke/` | Ikonet «Peiling» (kompasskive med navigasjonspil): `ikon.svg` med flis, `merke.svg` uten flis, PNG-er til Mac (1024, Apples rutenett), Linux (256) og mobil (`ikon-app-1024.png`) |
| `lag.sh` | Laster ned Firefox ESR og lager Skjold Bifrost for Linux, Mac og Windows |
| `docs/KONTRAKT.md` | Synk-kontrakten med Skjold Cloud. Alle utgavene følger den |
| `android/` | Android-appen Skjold Bifrost (Kotlin, Compose, GeckoView). Se [android/README.md](android/README.md) |


## Merket: Skjold Bifrost over alt

`lag.sh` kjører `firefox/merk.py`, som bytter merkevare-filene inne i Firefox (`omni.ja`): navnet i menyer, dialoger
og om-sider blir «Skjold Bifrost», og logoen og ikonene i `chrome://branding` blir Bifrost-merket fra
`merke/firefox/`. Selve Firefox-koden endres ikke. På Windows får `firefox.exe` også Bifrost-ikonet (rcedit).
Firefox-velkomsten og vilkårsdialogen er slått av, og temaet (`chrome/skjold.css`) gir også Firefox sine egne
sider (Innstillinger, Utvidelser, Oversikt, Passord, feilsider) Skjold-farger.

Profilmappen heter fortsatt «Skjold Nettleser», så profiler fra før navnebyttet følger med.

## Personvern

- **Ingen telemetri.** Telemetri, helserapporter, studier (Normandy/Shield), krasjrapporter og sponsede forslag er av.
- **Ingen sporere.** Streng sporingsbeskyttelse, også mot kryptoutvinning, fingeravtrykk og sporing i e-post.
  Informasjonskapsler fra tredjeparter deles opp per nettsted (Total Cookie Protection), og kjente sporere avvises.
  Sporingsparametre fjernes fra adresser, og Global Privacy Control sendes.
- **Tilfeldig fingeravtrykk.** Firefox sin beskyttelse mot fingeravtrykk (Fingerprinting Protection) er slått på for alle
  mål, med tilfeldig støy i blant annet canvas. Nøkkelen for støyen byttes **hver dag**, både i vanlige og private
  vinduer. Da ser du litt forskjellig ut fra dag til dag og fra nettsted til nettsted, og kan ikke følges over tid.
  Unntak, fordi de ødelegger mye uten å gi særlig vern: mørkt/lyst tema, tidssone, språk og spørsmålet om canvas-tilgang.
- **Bare HTTPS.** Nettsider uten kryptering må godkjennes først.
- **Kryptert DNS** via Quad9 (`https://dns.quad9.net/dns-query`). Kan endres i Innstillinger.
- **Ingen lekk av lokal IP** i WebRTC, ingen forhåndslasting av sider og DNS, og posisjon er blokkert til du sier ja.
- **Safe Browsing** bruker bare de lokale listene. Nedlastinger sendes ikke til Google for sjekk.
- **Ingenting slettes automatisk.** Da virker historikk og synk. Du kan slå på sletting ved avslutning i Innstillinger.

Det meste er standardverdier. Du kan endre dem i Innstillinger eller `about:config`, og endringen blir stående.
Det som er viktigst for personvernet (telemetri, studier, fingeravtrykk, WebRTC), settes på nytt ved hver oppstart.

## Synk med Skjold Cloud

1. Trykk Skjold-knappen i verktøylinjen og **Koble til Skjold Cloud**.
2. En fane åpner seg. Logg inn på Skjold og trykk **Koble til**. Nettleseren får sitt eget token. Ingen passord lagres.
3. Første enhet: **Velg synkfrase**. Andre enheter: **Skriv synkfrasen**.

Synkfrasen blir til en nøkkel på enheten (PBKDF2-SHA256, 310 000 runder, AES-GCM 256). Alt krypteres før det sendes.
Skjold Cloud lagrer bare krypterte blokker og kan ikke lese dem. Selve synkfrasen lagres aldri, bare nøkkelen.
Glemmer du synkfrasen, kan ingen hente dataene tilbake. Da kobler du fra og velger en ny.

Synken går ved oppstart, hvert 5. minutt og litt etter at du endrer bokmerker eller faner:

- **Bokmerker** flettes med tre veier (her, Cloud og forrige synk). Lagt til ett sted blir lagt til overalt. Slettet ett
  sted blir slettet overalt. Rotmappene heter det samme på alle enheter: Verktøylinje, Meny og Andre.
- **Historikk:** de siste 3000 sidene, slått sammen.
- **Faner:** de åpne fanene på hver enhet vises under «Faner på andre enheter» på startsiden og i popupen.

Private vinduer synkes aldri. Detaljene står i [docs/KONTRAKT.md](docs/KONTRAKT.md).

For testing kan Cloud-adressen overstyres: sett `skyBase` i utvidelsens `storage.local`
(for eksempel `http://localhost:8787`). Utvidelsen har bare tilgang til `hjem.skjold-lab.com` og `localhost`.

## Endre utseendet

- **Vinduet** (faner, adressefelt, menyer): `firefox/chrome/skjold.css`. Øverst står **design-tokens**: farger,
  avrunding, fanehøyde og skrift. Endre dem, og alt annet følger etter. `--skjold-radius-fane: 999px` gir kapsler,
  `8px` gir firkantede faner. I en installert nettleser ligger filen i `chrome/` ved siden av programmet
  (på Mac: `Skjold Bifrost.app/Contents/Resources/chrome/`). Start nettleseren på nytt etter en endring.
  Finn navn på elementer med Nettleserverktøy (Ctrl+Alt+Shift+I, krever `devtools.chrome.enabled`).
- **Startsiden og popupen:** `utvidelse/felles/skjold.css` (farger og skrift), `utvidelse/start/` og `utvidelse/popup/`.
- **Ikonet:** `merke/ikon.svg` og PNG-ene ved siden av.

Skriftene er Sora og IBM Plex Mono (SIL Open Font License), lagt ved som `.woff2`.

## Bygge

```bash
cd nettleser/utvidelse && npm test        # testene (Node 22, ingen avhengigheter)
cd nettleser && ./lag.sh linux            # ut/skjold-nettleser-linux-x86_64.tar.gz
./lag.sh mac                              # ut/skjold-nettleser-mac.dmg (bare på macOS)
./lag.sh windows                          # ut/skjold-nettleser-windows-x64.zip (trenger 7z)
./lag.sh linux --firefox firefox-140.5.0esr.tar.xz   # med en Firefox du har lastet ned selv
```

`lag.sh` laster ned siste Firefox ESR på norsk fra `download.mozilla.org`, pakker utvidelsen som
`distribution/extensions/nettleser@skjold-lab.com.xpi` og legger filene der Firefox leter:
rotmappen på Linux og Windows, `Contents/Resources/` på Mac.

- **Linux:** mappen `skjold-nettleser/` med `skjold-nettleser` (start), `installer.sh` (legger den i programmenyen)
  og en `.desktop`-fil.
- **Mac:** appen får navnet «Skjold Bifrost» og Skjold-ikonet, og signeres på nytt lokalt (ad hoc). Den er ikke
  notarisert: første gang må du høyreklikke og velge **Åpne**.
- **Windows:** en bærbar mappe med «Skjold Bifrost.cmd». Ingen installasjon.

Firefox gir hver installasjonsmappe sin egen profil. Skjold Bifrost blandes derfor ikke med en vanlig Firefox.

Arbeidsflyten `.github/workflows/nettleser.yml` kjører testene og lager alle tre. Bygg fra `main` havner i
`nettleser-latest` (se «Oppdatering inne i appen»). En tagg `nettleser-v*` lager i tillegg en egen utgivelse med filene.
Firefox oppdaterer seg ikke selv (vi sender ut nye versjoner), så kjør arbeidsflyten når Mozilla sender ut en ny ESR.

Utvidelsen er usignert. Det går fordi ESR tillater `xpinstall.signatures.required = false`. `skjold.cfg` installerer en
nyere versjon av utvidelsen fra `distribution/extensions/` ved oppstart.

## Oppdatering inne i appen

Firefox sin egen oppdatering er slått av. Skjold Bifrost oppdaterer seg selv fra utgivelsen
[`nettleser-latest`](https://github.com/SebastianKristo/skjold/releases/tag/nettleser-latest).

- **Utgivelsen.** Hvert vellykket bygg fra `main` legger de tre filene i `nettleser-latest` og bytter ut de gamle.
  Ved siden av ligger `versjon.json`:
  `{versjon, bygget, firefox, commit, filer: {mac, windows, linux}, sha256: {mac, windows, linux}}`.
  Versjonen er `1.<bygg>` (run_number i arbeidsflyten) og øker for hvert bygg. Filnavnene er faste.
- **Versjonen i pakken.** `lag.sh` leser `SKJOLD_VERSJON` og bygger den inn i `skjold.cfg` (pref `skjold.versjon`) og
  i versjonen til utvidelsen. Uten `SKJOLD_VERSJON` er det et lokalt bygg (versjon 0), som ikke ser etter
  oppdateringer av seg selv.
- **Varselet.** Ved oppstart og én gang i døgnet henter både `skjold.cfg` og utvidelsen `versjon.json`. Er det en
  nyere versjon, viser vinduet en linje øverst («Ny versjon x av Skjold Bifrost er klar») med **Oppdater nå**, og
  popupen viser «Ny versjon x er klar» med samme knapp. Sjekken i vinduet kan slås av med
  `skjold.oppdatering.sjekk = false` i `about:config`.
- **Selve oppdateringen** gjøres av `skjold.cfg`, som har full tilgang. Utvidelsen kan ikke bytte ut appen. Knappen i
  popupen åpner `oppdater/oppdater.html` i utvidelsen, og `skjold.cfg` starter da oppdateringen. Nettsider kan ikke
  åpne den siden.
  1. Laster ned filen for plattformen og sjekker SHA-256 mot `versjon.json`. Stemmer den ikke, stopper alt.
  2. Pakker ut den nye versjonen ved siden av den gamle (`oppdater.sh forbered-mac|forbered-linux`,
     `oppdater.ps1 -Steg Forbered`). Mac: monterer DMG-en med `hdiutil`, kopierer appen med `ditto`, avmonterer,
     fjerner quarantine-flagget og sjekker signaturen. Linux: `tar`. Windows: `Expand-Archive`.
  3. Starter `bytt` løsrevet og avslutter nettleseren. `bytt` venter til nettleseren er lukket, flytter den gamle
     til side, flytter den nye inn (`mv`), sletter den gamle og starter den nye. Fanene kommer tilbake.
- **Feil** vises i linjen øverst med **Prøv igjen** og **Last ned selv**. Feiler noe før byttet, står den gamle
  versjonen urørt. Feiler selve byttet, legges den gamle tilbake.
- **Skrivetilgang.** Ligger appen der du ikke kan skrive (for eksempel i Programmer uten administratorrettigheter,
  eller rett fra DMG-en), sier linjen fra og tilbyr **Last ned selv** i stedet.
- **Profilen** ligger utenfor appen, i sin egen profilmappe (`Profile=` i `application.ini`). Den røres ikke. Den nye
  versjonen har allerede `Profile=` satt av bygget. Skriptet sjekker at den er lik den gamle, ellers ville nettleseren
  startet med en tom profil. Er den ulik, avbrytes oppdateringen.

Testene (`npm test` i `utvidelse/`) dekker versjonssammenligning, `versjon.json`, valg av fil per plattform, feil
SHA-256, manglende skrivetilgang og `oppdater.sh` på Linux med falske pakker. Mac- og Windows-veien må prøves på
en ekte maskin.

## Veien videre

- **iPhone og iPad:** egen app på **WebKit**. Apple krever at alle nettlesere på iOS og iPadOS bruker WebKit.
  Samme synk-kontrakt, så bokmerker, faner og historikk følger med.
- **Android:** ferdig som **Skjold Bifrost** i [`android/`](android/README.md), på **GeckoView** (Firefox-motoren fra
  Mozilla). Samme synk-kontrakt og samme vern mot fingeravtrykk. Oppdaterer seg selv fra utgivelsen
  `nettleser-android-latest`.
- Skjold-navn også inne i programmet (Om-vinduet, vindustittelen). I dag står det fortsatt «Firefox» der.
