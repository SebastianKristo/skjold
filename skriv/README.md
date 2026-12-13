# Skjold Skriv

*Del av Skjold Lab-familien. Het tidligere Kobling.*

LaTeX-editor for tekniske rapporter i elektrofag (ELI1300-malen): visuell blokkeditor med ekte PDF ved siden av, kretsskjema-editor som skriver CircuiTikZ, enhetsvelger for `\qty{}{}`, sanntidssamarbeid, kommentarer, versjonshistorikk, deling på e-post og en selvhostet server med Skjold-adresse via Skjold Cloud (eller DuckDNS), HTTPS og backup til SMB.

Designgrunnlaget ligger i `design_handoff_kobling/`. Fasiten er `prototype/Kobling App v2.dc.html` (design 1a), og der ligger også malen og deploy-filene.

## Skjold-profilen

- **Navn:** appen heter Skjold Skriv overalt der brukerne ser det: tittel, innlogging, e-post, PWA, desktop- og mobilappen og deploy-filene.
- **Logo:** app-ikonet er to ark, gull bak og indigo foran, med en stor hvit Σ, på en mørk flis (valgt 12.12.2026, samme flis-stil som Drive og Kontor). Tegningen ligger i `merke/logoer.mjs` (felles for Skjold Drive, Kontor, Skriv og Notat). Kildene ligger i `merke/` (`skjold-skriv-ikon.svg`, PNG i 96, 128, 512 og 1024 px, og `skjold-skriv-ikon-flat.svg` uten avrundede hjørner til iOS, Android og maskable, der systemet runder selv). Ikonet brukes i innloggingen og topplinjen (`SkrivIkon` i `apps/web/src/Brand.tsx`). Skjold-merket (fem stolper, den midterste i gull `#d9a441`) brukes fortsatt på «Logg inn med Skjold» og i e-postene, og ligger i `apps/web/public/skjold-merke.svg`. Ordmerket er «SKJOLD» (Sora 600, sperret) og «Skriv» (Sora 300, gull), se `skjold-skriv-logo.svg`. App-ikonene lages med `node tools/make-icons.mjs` (trenger Playwright med Chromium), og Tauri-ikonene etterpå med `tauri icon` (se toppen av skriptet).
- **Farger og fonter:** aksenten er Skjold-gull (`--acc` i `apps/web/src/theme.css`), og tekst på gull er `#0b0b0c`. Mørkt tema: bakgrunn `#0b0b0c`, kort `#141415`, linjer `#242426`, tekst `#f2f2ee`, dempet `#8b8b86`. Fontene er Sora og IBM Plex Mono, bundlet lokalt med `@fontsource`. Papiret og PDF-en er som før (STIX Two Text).
- **Uendret, så oppdateringer virker:** app-ID-ene (`no.kristo.kobling`, `app.kobling.mobile`), pakkenavnene (`@kobling/*`), databasen (`kobling.db`), miljøvariablene (`KOBLING_*`), Docker-imaget `ghcr.io/sebastiankristo/kobling-server`, container- og tjenestenavn, Proxmox-taggen `kobling`, `kobling-update`, stiene `/etc/kobling` og `/var/lib/kobling`, backupnavnene `kobling-*.tar.zst`, og nøklene i nettleserlagringen.

## Struktur

| Mappe | Innhold |
|---|---|
| `packages/core` | Ren logikk: LaTeX-generering (`docCode`, `preamble`), CircuiTikZ (`circLines`, `parseCircuit`, `autoLayout`), LaTeX→blokk (`parseBlock`, `parseInline`), nummerering, paginering, og dokumentmodellen i Yjs (`ydoc.js`). |
| `packages/ui` | Kretssymboler som SVG (`symEls`, `drawCircuit`). |
| `apps/web` | Klienten (React 18 + Vite). UI-et kjøres fra v2-prototypens mal (`src/template.html`) via `src/dc-runtime.tsx`, så utseende og tekster er de samme som i prototypen. Tema for lys og mørk modus ligger i `src/theme.css`. `src/server-mode.js` kobler appen til serveren, `src/ysocket.ts` er Yjs-tilkoblingen, `src/PdfView.tsx` viser PDF med pdf.js, og `src/Login.tsx` er innlogging og førstegangsoppsett. |
| `apps/server` | Node 22 + Fastify + SQLite (`node:sqlite`): kontoer, roller, invitasjoner, Yjs-synk, kompilering med `latexmk` og SyncTeX, SMTP, Skjold Cloud (kobling og tunnel), DuckDNS, Let's Encrypt og SMB-backup. |
| `apps/desktop` | Tauri 2-skall (macOS .dmg, Windows .msi, Linux .deb) rundt `apps/web`. |
| `apps/mobile` | Capacitor 8-skall (Android .apk, iOS .ipa) rundt `apps/web`, med kamera via `@capacitor/camera`. Mobil-layouten ligger i `apps/web/src/mobile/`. |
| `deploy/` | `generators.js` og ferdige filer for Proxmox, Unraid og Docker Compose, pluss Proxmox-helper-skriptet `proxmox/kobling.sh` (se «Installer på Proxmox VE» under). |

## Bygg og utgivelser

Skjold Skriv bor i `skjold`-repoet (flyttet fra `latex-editor` 12.12.2026). Alt bygges av arbeidsflytene her:

| Hva | Arbeidsflyt | Hvor |
|---|---|---|
| Tester (core og server) og web-bygget | `sjekk.yml` (`skriv-app`, `skriv-latex` med ekte TeX Live) | hver push og PR |
| Docker-imaget | `docker.yml` | `ghcr.io/sebastiankristo/skjold/skriv:latest` (og det gamle navnet `ghcr.io/sebastiankristo/kobling-server`) |
| Android | `skriv-android.yml` | utgivelsen `skriv-android-latest` (`SkjoldSkriv.apk`) |
| iPhone og iPad | `skriv-testflight.yml` | TestFlight, bundle-ID `no.kristo.skjold.skriv` |
| Mac | `skriv-mac.yml` | utgivelsen `skriv-mac-latest` (`SkjoldSkriv.dmg`, universal, med Skjold-vinduet) |

TestFlight trenger appen i App Store Connect: lag en ny app (iOS) med navnet «Skjold Skriv» og bundle-ID-en
`no.kristo.skjold.skriv`. Arbeidsflyten registrerer bundle-ID-en hos Apple første gang, så den kan velges i listen.

## Kom i gang

```sh
pnpm install
pnpm dev:server     # server på http://localhost:8080 (sett KOBLING_DATA=./data)
pnpm dev            # klient på http://localhost:5173, snakker med serveren via proxy
pnpm test           # core + server
node tools/compile-examples.mjs   # alle eksempeldokumentene → latexmk (krever TeX Live)
SMB_USER=… SMB_PASS=… node tools/smb-backup-test.mjs   # backup og gjenoppretting mot en ekte SMB-share
```

Første gang serveren startes uten brukere viser klienten «Opprett administrator». Den første kontoen blir administrator. Uten server kjører klienten bare i demo-modus (`pnpm dev` uten server, eller `?demo=1`), slik prototypen gjorde.

## Hvordan det henger sammen

- **Dokumenter** er Yjs-dokumenter (ett per rapport). Blokker, metadata, kommentarer og historikk ligger i dokumentet. Samtidige endringer i ulike blokker flettes; i samme blokk vinner siste endring. Serveren lagrer tilstanden i SQLite og håndhever roller: lesere får ikke gjennom endringer, og kommentatorer kan bare endre kommentarer.
- **v2-funksjoner:**
  - Redigerbar kode med syntaksfarger, «Synkronisert»-status og feilstripe.
  - LaTeX-blokker med forhåndsvisning.
  - Feilsjekk mens du skriver (`lintTex`) og Logg-fanen med hurtigrettinger.
  - Bilder i fillisten.
  - Profilmeny og mørk modus («Som systemet» som standard).
  - Admin-bryter for versjonshistorikk.
- **Kompileringsloggen** samler feilsjekken i klienten og den ekte `latexmk`-loggen fra serveren (feil og advarsler med linjenummer og norsk forklaring). Feil fra feilsjekken stopper kompileringen, som i prototypen.
- **Versjonshistorikken** ligger i et eget Yjs-rom per dokument. Når admin slår av «Vis versjonshistorikk», nekter serveren vanlige brukere tilgang til rommet og kobler fra dem som er inne.
- **`multicols`** er en ramme: `\begin{multicols}{2}` og `\end{multicols}` blir egne små blokker («Start på to spalter»), og innholdet imellom kan redigeres visuelt. En blokk som ikke kan skrives tilbake uten tap (for eksempel en tabell med `[H]`, `\small` eller egne kolonner), beholdes som LaTeX-blokk.
- **LaTeX-koden kan redigeres direkte** i «Kode» og «Delt». Endringer leses tilbake til blokker, og egne `\usepackage`-linjer tas vare på. LaTeX som ikke passer en kjent blokktype (for eksempel `align` eller egne makroer), blir en «LaTeX»-blokk som skrives ut uendret. Innlimt LaTeX i den visuelle editoren blir også til blokker, og «{ } LaTeX» setter inn en tom LaTeX-blokk.
- **TikZ- og CircuiTikZ-figurer i forhåndsvisningen** (README i handoff, §9):
  - Ved hver kompilering trekker serveren ut hvert `tikzpicture`/`circuitikz`-miljø, inkludert `\resizebox`/`\scalebox` rundt, og kompilerer det for seg med `standalone` og samme preamble. `dvisvgm` gjør resultatet om til SVG.
  - Nøkkelen er SHA-256 av preamble + figurkode (`packages/core/src/figures.js`). Klienten regner ut den samme nøkkelen, og uendrede figurer kompileres aldri på nytt.
  - Bildene hentes fra `/api/docs/:id/fig/<hash>.svg`, med samme tilgang som dokumentet.
  - Mens kompileringen pågår, pulserer plassholderen. Feil i en figur vises i Logg-fanen med linjenummer i `main.tex`, og plassholderen blir rød.
- **Gjenoppretting** (Innstillinger › Backup til SMB):
  - Kilde: «Hent fra sharen» eller «Gjenopprett fra fil …». Filen kan være `.tar.zst` eller `.json`, og prototypens format virker også.
  - Velg «Slå sammen» eller «Erstatt alt», og hvilke dokumenter som skal tas med.
  - «Ta backup av nåværende tilstand først» lager `…_for-gjenoppretting.tar.zst`. Den lagres på sharen, eller i `$KOBLING_DATA/backups` uten SMB.
- **SMB-mappevelger:** «Koble til server» lister sharer med `smbclient -L`. Deretter blar man i mapper, kan lage nye med «Ny mappe» og velger «Bruk denne mappen». Feil som NT_STATUS_LOGON_FAILURE og manglende svar på port 445 vises på norsk.
- **Skjold Cloud (anbefalt for deling utenfor hjemmenettet)** (Innstillinger › Skjold Cloud):
  - «Koble til Skjold Cloud» gir en kode (`XXXX-XXXX`) og en QR-kode, som TV-innlogging. Godkjenn på `hjem.skjold-lab.com/koble`. Der kan du også slå på fjerntilgang og velge navn.
  - **Automatisk kobling, uten kode:** lag en koblingsnøkkel (`skk_…`) i Skjold Cloud og sett den som `SKJOLD_CLOUD_KEY`, eller lim den inn under «Automatisk kobling» i fanen. Miljøvariabelen går foran nøkkelen i fanen.
    - Ved oppstart, og når nøkkelen lagres i fanen, kaller serveren `POST /api/cloud/pair/auto` med nøkkelen, hvis Skriv ikke er koblet. Den sender `kind: skjold-skriv`, porten serveren lytter på (8080 i imaget), `upstream: 127.0.0.1` og en fast `instance_id` (32 tegn, laget én gang og lagret).
    - Svaret lagres som ved kodekobling. Tunnelen og delingslenkene virker likt, og fanen viser «Koblet automatisk».
    - Avviser Skjold Cloud nøkkelen (401), vises det i fanen og loggen, og serveren prøver ikke igjen før nøkkelen er byttet. Ved 429 og 5xx prøver den igjen etter 30 s, 1 min, 2 min … opptil 30 min.
    - Er Skriv allerede koblet, kobles det ikke på nytt. Etter «Koble fra» kobler Skriv seg til igjen ved neste oppstart så lenge nøkkelen er satt.
    - Nøkkelen lagres på serveren og sendes aldri tilbake til nettleseren. Fanen viser bare de fire siste tegnene.
  - Med fjerntilgang får serveren Skjold-adressen `https://skriv-<navn>.skjold-lab.com`. Trafikken går gjennom en Cloudflare-tunnel (`cloudflared`), så du trenger ikke åpne porter i ruteren eller sette opp HTTPS selv.
  - Serveren starter `cloudflared tunnel --no-autoupdate run` selv. Tokenet sendes i miljøvariabelen `TUNNEL_TOKEN`, ikke som argument. Stopper prosessen, startes den igjen med økende ventetid (1 s til 60 s).
  - `cloudflared` følger med i Docker-imaget. På andre installasjoner må den ligge i `PATH`, eller angis med `CLOUDFLARED_BIN`. Mangler den, logges det og Skriv kjører videre uten tunnel.
  - Fanen viser kontoen, Skjold-adressen og tunnelen, og har «Slå av/på fjerntilgang», bytte av navn og «Koble fra». Bare administratorer i Skjold Cloud kan slå på fjerntilgang.
  - `server_id`, `server_secret` og tunnel-tokenet lagres i innstillingene i SQLite. De sendes aldri til nettleseren og skrives ikke til loggen.
  - Admin-API: `GET /api/admin/cloud`, `POST`/`GET`/`DELETE /api/admin/cloud/pair`, `POST /api/admin/cloud/remote` (`{enabled, name}`), `POST`/`DELETE /api/admin/cloud/key` (`{key}`, gir 409 når `SKJOLD_CLOUD_KEY` er satt) og `DELETE /api/admin/cloud`.
- **Delingslenker og invitasjoner** bygges fra den første av disse som finnes:
  1. Skjold-adressen, når Skriv er koblet til Skjold Cloud og fjerntilgang er på.
  2. `KOBLING_PUBLIC_URL`.
  3. DuckDNS-adressen, når DuckDNS og «Bruk DuckDNS-adressen i delingslenker og invitasjoner» er på: `https://<navn>.duckdns.org`, eller `http://<navn>.duckdns.org:<port>` uten HTTPS.
  4. Adressen forespørselen kom til.
- **DuckDNS (alternativ):** virker som før for dem som bruker det, men brukes bare i lenker når Skriv ikke er koblet til Skjold Cloud. DuckDNS krever portvideresending i ruteren.
- **Oppdatering av serveren** (Innstillinger › Oppdatering):
  - «Se etter oppdateringer» leser GitHub Releases. Stabil-kanalen bruker bare vanlige releaser, Beta tar også med forhåndsversjoner.
  - På Proxmox legger «Oppdater nå» en forespørsel i `$KOBLING_DATA/update/`. Systemd-enheten `kobling-update.path` kjører da `kobling-update` som root for taggen.
  - Stegene vises i appen: varsle brukere, backup, laste ned, bygge, starte og helsesjekk. «Gå tilbake til …» installerer forrige versjon igjen.
  - Automatisk oppdatering kjører kl. 02, 04 eller 06, og brukerne varsles 5 minutter før.
  - Etter en oppdatering laster åpne apper seg på nytt.
  - I Docker kan ikke containeren bytte sitt eget image. Der viser fanen `update.sh` for verten.
- **Skrivefunksjoner** (handoff §11):
  - Versjonsdiff med tilbakestilling, og svar på kommentarer.
  - Maler for nye dokumenter.
  - Kilder: DOI-oppslag mot Crossref og BibTeX-import (fra Zotero uten tap av felt), `\cite` med nummerering og litteraturliste.
  - Grafer fra CSV (linje og Bode, skrives som `pgfplots`), tabeller med 2–8 kolonner og innliming fra Excel.
  - SPICE-netlister blir kretsskjema.
  - Formler-fanen.
  - Søk og erstatt, også i alle prosjekter (kan angres i aktivt dokument).
  - Sjekk-fanen med Hunspell for bokmål og engelsk i en Web Worker. Serveren leverer ordbøkene på `/dict/`.
- **Uten nett:** hvert dokument lagres i IndexedDB (`y-indexeddb`), og en service worker holder appen tilgjengelig. Man kan skrive, lukke og åpne igjen uten nett. Ved tilkobling flettes endringene inn via Yjs. «Frakoblet modus» i profilmenyen kobler fra med vilje.
- **Mobil og nettbrett** (handoff §12): under 700 px bredde, og i mobilappen, tegnes layouten fra `Kobling Mobil App.dc.html`:
  - Prosjekter med søk og mapper.
  - Dokument med Skriv | Kode | PDF (knip for å zoome).
  - Bunnark for logg, kommentarer, deling, «Sett inn» og dokumentmeny (kilder, sjekk, versjoner, søk).
  - Verktøylinje over tastaturet.
  - Kretseditor med touch.
  - Kamera med beskjæring (i appen via `@capacitor/camera`, i nettleseren via `getUserMedia`). Bildet komprimeres til maks 1600 px.
  - Nettbrett (touch, opptil 1400 px) får sidepanel og editor/PDF 50/50.
  - Skriv-, kode- og PDF-flatene og dialogene er de samme delene som på desktop (`dc-part` i malen).
  - `?device=ios|android|tablet|desktop` overstyrer valget.
- **Ellers fra prototypen:**
  - Enter i et avsnitt gir linjeskift (`\\`).
  - Sidepanelet kan skjules med ⌘\.
  - Blokker kan dras fra ⋮⋮.
  - Angre og gjør om (⌘Z/⇧⌘Z) synkroniseres som vanlige endringer.
  - Prosjektkortene viser en miniside.
  - Filer kan få nytt navn, og `\includegraphics` oppdateres.
- **Live-markører** går via Yjs awareness: hvem som står i hvilken blokk.
- **PDF**: klienten sender generert LaTeX til `/api/compile`, og serveren kjører `latexmk` og svarer med PDF. Klikk i PDF-en slår opp linjen med SyncTeX og hopper til blokken. Aktiv blokk markeres i PDF-en.
- **Deling**: har e-postadressen en konto på serveren, får kontoen tilgang med en gang. Ellers blir det en
  gjesteinvitasjon (se «Deling med gjest» under). Gamle lenker `https://<server>/i/<kode>` virker til de utløper.
- **Admin** (`/api/admin/*`) gir 403 for vanlige brukere. Innstillinger for Skjold Cloud, DuckDNS, backup og SMTP lagres på serveren.
- **HTTPS**: med `TLS_LETSENCRYPT=true` hentes sertifikat fra Let's Encrypt via DNS-01, der TXT-posten settes med DuckDNS-API-et. Serveren fornyer når det er under 30 dager igjen.
  - HTTPS slås av og på straks innstillingen endres. Status og eventuelle feil vises i DuckDNS-loggen under Innstillinger.
  - Videresend TCP 443 i ruteren til serveren. Docker mapper 443 til 8443 i containeren, og Proxmox-installasjonen lytter direkte på 443.
  - Virker ikke adressen hjemmefra, prøv fra mobilnett. Mange rutere sender ikke trafikk til egen offentlig IP tilbake inn (NAT-loopback).

## Deling med gjest (uten konto)

Samme opplegg som i Drive, Kontor og Bilder (`docs/epost.md` i skjold-repoet).

1. Eieren trykker «Del», skriver en e-postadresse og velger **Kan lese**, **Kan kommentere** eller **Kan redigere**.
2. Mottakeren får en e-post fra Skjold med knappen «Åpne». Lenken er `https://<offentlig adresse>/g/<nøkkel>`.
3. Gjesten skriver bare navnet sitt. Ingen konto lages. Gjesten kommer bare til det ene dokumentet, og navnet vises
   for de andre i sanntidssamarbeidet.
4. Under «Delt med» ser eieren gjesten med navn og status («Invitert», «Åpnet · sist sett …», «Utløpt»).
   «Fjern» trekker tilgangen tilbake med en gang.

Sikkerhet:

- Nøkkelen i lenken er signert (HMAC-SHA256) og bundet til e-posten, dokumentet og utløpet. Standard er 30 dager
  (1–365 med `dager`). Hemmeligheten lages første gang og ligger i databasen.
- Gjesteøkten ligger i informasjonskapselen `skjold_gjest` (`HttpOnly`, `SameSite=Strict`). Bare sha256 av den lagres.
  Gjester får 403 på alt utenfor dokumentet (nye dokumenter, invitasjoner, profil og admin).
- Grenser: 10 åpninger per invitasjon og 20 per IP i timen, 20 feil nøkler per IP i timen, 30 e-poster per bruker og
  5 per mottaker i timen, og «Send på nytt» 5 ganger i døgnet.
- Loggen (`invitasjon_logg`) har `sendt`, `apnet`, `glemt` og `fjernet`, med IP-en maskert (`192.168.1.x`).

### E-post

Skriv bruker det felles e-postoppsettet i Skjold:

| Variabel | Hva | Eksempel |
|---|---|---|
| `SKJOLD_EPOST_SMTP_URL` | SMTP-serveren. `smtps://` er TLS fra start (465), `smtp://` krever STARTTLS (587). | `smtps://ikke-svar%40eksempel.no:passord@smtp.eksempel.no:465` |
| `SKJOLD_EPOST_FRA` | Avsenderen, med navn. | `Skjold <ikke-svar@eksempel.no>` |
| `SKJOLD_EPOST_SVAR_TIL` | Valgfri svar-adresse. | `post@eksempel.no` |

- Tegn som `@` og `:` i brukernavn og passord skrives med prosent-koding (`@` = `%40`). Passordet er en hemmelighet:
  legg det i `.env`, aldri i git.
- `SKJOLD_EPOST_SMTP_URL` vinner over de gamle `SMTP_*`-variablene og SMTP-feltene i Innstillinger.
- Uten oppsett sendes ingen e-post. Invitasjonen lages likevel, og appen kopierer lenken, så eieren kan sende den selv.
  `GET /api/epost` sier om e-post er satt opp.
- E-posten er norsk, i Skjold-design (mørk, gull knapp, merket i HTML), og har alltid en ren tekst-utgave.

API: `POST /api/docs/:id/invites {email, role, message?, dager?, sendMail?}` → `{url, invitasjon, email: {sent, via | reason}}`,
`GET /api/docs/:id/invitasjoner`, `POST /api/invitasjoner/:id/send {message?}`, `DELETE /api/invitasjoner/:id`.
Gjesten: `POST /api/gjest/info {nokkel}`, `POST /api/gjest/apne {nokkel, navn}` → `{til}`, `POST /api/gjest/glem`.

## Installer på Proxmox VE (helper-skript)

Helper-skriptet lager en Debian 13-LXC på Proxmox VE 8 eller 9 og installerer Skjold Skriv rett i den, uten Docker. Det tar med TeX Live, Node.js 22 og en systemd-tjeneste.

### Installere

1. Åpne **Shell** på Proxmox-noden (Datacenter › node › Shell) og kjør:

   ```sh
   bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/latex-editor/main/deploy/proxmox/kobling.sh)"
   ```

2. Velg en av to:
   - **Ny container, standardinnstillinger:** neste ledige CT-ID, 2 kjerner, 2048 MB RAM, 12 GB disk og DHCP på `vmbr0`.
   - **Ny container, velg selv:** du velger CT-ID, vertsnavn, CPU, RAM, disk, lagring, bro/VLAN, statisk IP, port og administrator.
3. Installasjonen tar 5–10 minutter. Til slutt skriver skriptet adressen, for eksempel `http://192.168.1.50:8080`.
4. Åpne adressen og opprett administratoren, hvis du ikke fylte den inn i skriptet.

Uten spørsmål: `KOBLING_DEFAULTS=1 CTID=130 RAM=4096 bash -c "$(curl -fsSL …/kobling.sh)"`. Du kan også sette `CT_HOSTNAME`, `CORES`, `DISK`, `STORAGE`, `BRIDGE`, `IP`, `GATEWAY`, `VLAN`, `KOBLING_PORT`, `KOBLING_ADMIN_EMAIL` og `KOBLING_ADMIN_PASSWORD`.

Containeren får taggen `kobling`. Slik finner skriptet den igjen når du skal oppdatere.

### Oppdatere

Innstillinger, brukere og dokumenter beholdes ved oppdatering. Den nye versjonen bygges ved siden av den gamle, og byttes inn først når bygget er ferdig. Feiler bygget, kjører den gamle versjonen videre.

- **Med helper-skriptet (fra Proxmox):**
  1. Kjør den samme kommandoen som ved installasjon.
  2. Velg **Oppdater Skjold Skriv i CT …**.
  3. Velg container hvis du har flere.
  4. Skriv `main` for siste versjon, eller en tagg som `v0.3.0`.
- **Med helper-skriptet, uten spørsmål:**

  ```sh
  KOBLING_UPDATE=130 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/latex-editor/main/deploy/proxmox/kobling.sh)"
  KOBLING_UPDATE=130 KOBLING_BRANCH=v0.3.0 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/latex-editor/main/deploy/proxmox/kobling.sh)"
  ```

  `KOBLING_UPDATE=1` velger containeren automatisk når det bare finnes én med taggen `kobling`. En stoppet container startes først.
- **Direkte i containeren:** `pct exec <CTID> -- kobling-update`, eventuelt med versjon: `pct exec <CTID> -- env KOBLING_BRANCH=v0.3.0 kobling-update`. Er Skjold Skriv installert før 27. oktober 2026, kjør `pct exec <CTID> -- /usr/local/sbin/kobling-update` den første gangen.
- **Fra appen:** Innstillinger › Oppdatering › «Se etter oppdateringer» › «Oppdater nå» (bare administrator). Appen bestiller oppdateringen, og systemd kjører `kobling-update` for den valgte releasen.

### Drift

- **Innstillinger:** `/etc/kobling/kobling.env` i containeren, for eksempel med `pct exec <CTID> -- nano /etc/kobling/kobling.env`. Start deretter tjenesten på nytt med `pct exec <CTID> -- systemctl restart kobling`.
- **Data:** `/var/lib/kobling`.
- **Logg:** `pct exec <CTID> -- journalctl -u kobling -f`. Loggen fra oppdateringer bestilt fra appen ligger i `/var/lib/kobling/update/log.txt`.

Andre måter å installere på (Docker i LXC, Unraid, Docker Compose) står i `deploy/README.md`.

## Server og image

Konfigureres med miljøvariablene i `deploy/.env.example`. I tillegg finnes disse:

- `KOBLING_ADMIN_EMAIL` / `KOBLING_ADMIN_PASSWORD` (valgfritt) – oppretter administratoren ved start. Ellers opprettes administratoren i nettleseren første gang.
- `KOBLING_DATA` (standard `/data`) og `KOBLING_WEB_DIR` (bygget klient).
- `KOBLING_LISTEN_PORT` – porten serveren lytter på. I imaget er den 8080, mens `KOBLING_PORT` fra `.env` er vertsporten som compose mapper til 8080.
- `KOBLING_INSTALL` – `proxmox` (settes av installasjonen) eller `docker` (satt i imaget). Den avgjør hvordan «Oppdater nå» virker.
- `KOBLING_UPDATE_REPO` (standard `SebastianKristo/latex-editor`) – repoet nye versjoner hentes fra.
- `SKJOLD_CLOUD_URL` (standard `https://hjem.skjold-lab.com`) – Skjold Cloud. Overstyres bare for testing.
- `SKJOLD_CLOUD_KEY` (valgfritt) – koblingsnøkkelen (`skk_…`) fra Skjold Cloud. Da kobler Skriv seg til av seg selv ved oppstart. Går foran nøkkelen som er lagret i fanen «Skjold Cloud».
- `KOBLING_LOCAL_URL` (valgfritt) – adressen i hjemmenettet som Skjold Cloud viser, f.eks. `http://192.168.1.20:8080`. Ellers brukes adressen du åpnet administrasjonen på og maskinens IP-adresse.
- `CLOUDFLARED_BIN` (valgfritt) – stien til `cloudflared` når den ikke ligger i `PATH`.

**Ny versjon:** bump `version` i `apps/server/package.json` (og desktop- og mobilappen), merge til `main`, og push taggen `vX.Y.Z`. Taggen lager en GitHub Release med desktop- og mobilappene, og serverne ser den under «Se etter oppdateringer».

**Mobilappen:** `.github/workflows/mobile.yml` bygger APK og IPA, ved push som artefakter og ved release inn i releasen.
- *Android:* for en fast signeringsnøkkel, legg inn hemmelighetene `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` og `ANDROID_KEY_PASSWORD`. Uten dem signeres APK-en med en debug-nøkkel, og da må appen avinstalleres før en ny versjon installeres.
- *iOS:* IPA-en er usignert og må signeres med egen Apple-ID (AltStore eller Sideloadly).
- *Lokalt:* `pnpm --filter @kobling/web build`, deretter `cd apps/mobile && npx cap sync`. Åpne så `android/` i Android Studio eller `ios/App/App.xcodeproj` i Xcode.

```sh
docker build -t ghcr.io/sebastiankristo/kobling-server .
```

Imaget bygger på Debian 13 (trixie, TeX Live 2024) og har med `cloudflared` (låst versjon, `CLOUDFLARED_VERSION`, sjekket mot SHA-256) for amd64 og arm64. Grunnimaget kan overstyres med `--build-arg RUNTIME=ubuntu:24.04`. Bak en proxy som inspiserer TLS kan rot-sertifikatet gis med `--secret id=ca,src=<ca.pem>`. CI bygger og publiserer imaget fra `main`. Desktop-appene bygges av `.github/workflows/desktop.yml` på macOS og Windows og legges i en GitHub Release når en `v*`-tagg pushes.

## Verifisert

- **v2 i nettleseren mot ekte server:**
  - Feil i koden stopper kompileringen, og hurtigrettingen «Legg til }» kompilerer på nytt.
  - `latexmk`-feil («Undefined control sequence») vises med norsk forklaring.
  - Et bilde lastet opp i fillisten kan brukes med `\includegraphics{bilder/…}` og kompilerer.
  - Mørk modus beholder hvite PDF-sider.
  - Vanlige brukere mister Historikk når admin slår den av, både i appen og i API-et.
- **Handoff §9 og §10 i nettleseren mot ekte server, `latexmk`, `dvisvgm` og Samba:**
  - En CircuiTikZ-figur i `\resizebox` vises som SVG i editoren og i forhåndsvisningen etter kompilering.
  - En figur med feil blir rød, og feilen står i Logg-fanen med riktig linje.
  - Mørk modus inverterer figuren i editoren, men ikke på papiret.
  - SMB-mappevelgeren: feil passord gir NT_STATUS_LOGON_FAILURE. Den lagrede mappen åpnes, og man kan bla, lage mappe og velge den.
  - Backup fungerer, «Hent fra sharen» finner den, og ett slettet dokument gjenopprettes med sikkerhetskopi først.
  - Gjenoppretting fra en `.json`-fil i prototypens format virker.
  - Delingslenken bruker DuckDNS-adressen.
  - Oppdateringsfanen sjekker ekte GitHub Releases og viser `update.sh`.
  - Enter gir `\\`, angre og gjør om synkroniseres, nytt filnavn oppdaterer `\includegraphics`, og et skjult sidepanel huskes.
- **Handoff §11 i nettleseren mot ekte server:**
  - Stavekontroll retter «ogsa → også» og «tilatt → tillatt» via Hunspell i workeren.
  - DOI-oppslag lagres i dokumentets kilder; Crossref er mocket, fordi den ikke nås herfra.
  - «Erstatt alle» i to dokumenter lagres på serveren.
  - Akseptanse 15: appen åpnes uten nett, endringer overlever lukking og synkes ved tilkobling.
  - Et dokument med linje- og Bode-graf, `\cite`, 8-kolonners tabell og tre SPICE-kretser kompilerer med `latexmk`.
- **Mobil (handoff §12), Playwright med iPhone 15, Pixel 7 og iPad (1180 × 820, touch) mot ekte server:**
  - Prosjekter, Skriv, verktøylinjen over tastaturet, Kode og PDF.
  - Arkene Logg, Kommentarer, Deling, Sett inn og dokumentmeny.
  - Enhetsvelgeren og Kilder.
  - Kretseditoren: velg, endre verdi, alle komponenter.
  - Kameraet med simulert kamera: skann, beskjær, figurtekst og 50 % bredde gir et bilde i dokumentet, lagret på serveren.
  - Nettbrett med sidepanel og PDF.
  - Trykkflatene i mobilmalen er 36–50 px høye i verktøylinjer, som handoffen sier, og ellers minst 44 px.
- **Kjernen:** 138 tester (blant annet at klient og server får samme figurnøkkel). Rundtur visuell → LaTeX → visuell for alle blokker i eksemplene. Diodekretsen fra `main.tex` importeres og eksporteres uten tap. Yjs-modellen fletter samtidige endringer.
- **Serveren:** 42 tester, blant annet Skjold Cloud mot en falsk Skjold Cloud (automatisk kobling med nøkkel ved oppstart og fra fanen, lagring og fast `instance_id`, 401 uten nye forsøk, nye forsøk ved 429 og 5xx, ingen ny kobling når den er koblet, kode, venting, lagring, lenkerekkefølge, fjerntilgang av/på, frakobling, tunnel med falsk spawn), figurer med ekte `latex` + `dvisvgm` (mellomlager, tilgang, linjenummer ved feil), lenker via DuckDNS, og oppdatering (kanaler, bestilling til `kobling-update`, status etter omstart, Docker). Ikke-admin får 403 på alle admin-API-er. Invitasjoner og roller fungerer. Lesere og kommentatorer begrenses i Yjs. Varsel om nye kommentarer går på e-post. Utlogging, HTTPS-servering og DuckDNS-TXT er dekket.
- **LaTeX:** alle 5 eksempeldokumentene kompilerer med `latexmk` uten feil, med én og med to spalter (lokalt med TeX Live 2023, og i Docker-imaget).
- **I nettleseren (Playwright mot ekte server):**
  - Førstegangsoppsett og innlogging.
  - Ekte PDF som oppdateres ved endringer.
  - SMTP-test og invitasjon på e-post med fungerende lenke, sendt med STARTTLS og innlogging til en lokal SMTP-server.
  - Lenken åpner dokumentet uten konto.
  - En endring hos den ene vises hos den andre etter om lag 115 ms, inkludert skriving.
  - Live-markør, kommentar med e-postvarsel, og PDF-klikk som hopper til riktig blokk og markerer den.
- **Backup:** backup gjennom UI-et til en ekte Samba-share, endring av dokumentet og «Gjenopprett» gir tilbake det gamle innholdet. `tools/smb-backup-test.mjs` (kjøres også i CI) dekker backup, lesing fra sharen, sikkerhetskopi, «Slå sammen» og «Erstatt alt».
- **Docker:** imaget bygger og starter, kompilerer alle eksemplene og tar backup til SMB fra containeren.
  - Compose-filen fra `generators.js` virker med egen port (9090).
  - Oppsettet i Unraid-malen (bridge, portmapping, appdata, variabler) starter containeren.
- **Desktop:** Tauri-appen bygger på Linux (.deb). I et ekte vindu er det testet å koble til serveren, logge inn og redigere med PDF og sanntid.

## Ikke verifisert

- **Skjold Cloud:** ikke testet mot den ekte `hjem.skjold-lab.com` og ikke med en ekte tunnel. Det gjelder også automatisk kobling (`/api/cloud/pair/auto`). Testene bruker en falsk Skjold Cloud og en falsk `cloudflared`. At den ekte `cloudflared` leser `TUNNEL_TOKEN` og startes på nytt med økende ventetid, er sjekket for hånd med et ugyldig token. Docker-imaget med `cloudflared` er ikke bygget her.
- **Proton Mail:** ikke testet mot ekte Proton SMTP, fordi det krever konto og token. Samme kode er testet mot en lokal SMTP-server med STARTTLS og innlogging.
- **Let's Encrypt:** utvekslingen er ikke kjørt mot Let's Encrypt, fordi det krever et ekte DuckDNS-domene. Servering med sertifikat og fornyelseslogikken er testet.
- **Mobilappen på ekte enheter:** APK og IPA bygges bare i CI. Dokumentskanner med perspektivkorrigering er ikke med; «Skann dokument» gir gråtone med høy kontrast og beskjæring med fire håndtak.
- **Desktop-installere:** macOS (.dmg) og Windows (.msi) bygges bare i CI på egne runnere og er ikke kjørt her. Appene er ikke signert.
- **Proxmox:** ikke kjørt på en ekte Proxmox-node. Helper-skriptet `kobling.sh` er testet med simulerte Proxmox-kommandoer (også oppdatering: valg av container og versjon, start av en stoppet container og feil for ukjent CT-ID), og installasjonsdelen (`kobling-install.sh`, inkludert `kobling-update`) er kjørt i en ren Ubuntu 24.04-container. «Oppdater nå» er kjørt uten systemd. Brukeren `kobling` la forespørselen, og `kobling-update --request` hentet taggen fra et git-repo, bygde og skrev versjonen og `status.json`. En tagg som ikke finnes ga `ok:false` uten å røre installasjonen. At `kobling-update.path` faktisk starter jobben, er ikke testet, fordi systemd ikke kjører her. Det Docker-baserte `install.sh` er bare syntakssjekket.
- **Debian trixie-imaget:** Docker-imaget er testet med Ubuntu 24.04 som grunnimage, fordi Debian-speilene ikke var tilgjengelige her. Standardimaget (Debian trixie) bygges i CI.
