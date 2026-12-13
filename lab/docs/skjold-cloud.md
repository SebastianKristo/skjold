# Skjold Cloud

[← Til README](../README.md)

Skjoldlab og Skjold Kalender kan kobles til Skjold Cloud, på samme måte som Skjold Drive, Skjold Bilder og Skjold Glimt. Da vises
de som tjenester i Skjold Cloud, med adressene hjemme og ute. Koblingen er bare for administrator.

## Hva som kobles

| Tjeneste i Skjold Cloud | Type (`kind`) | Adressen som sendes |
|---|---|---|
| **Skjoldlab** | `skjold-lab` | Skjoldlab selv |
| **Skjold Kalender** | `skjold-kalender` | De samme adressene med `/kalender/` til slutt |

**Valg: én knapp kobler begge.** Kalender er på som standard og kan slås av med bryteren «Skjold Kalender som egen tjeneste».
Slås den av, fjernes Kalender fra Skjold Cloud. Slås den på igjen, kobles Kalender med koblingsnøkkelen hvis den finnes,
ellers med en egen kode. Grunnen er at Kalender og Skjoldlab er samme server, men brukes som to ting: Kalender har egen
nettside og egne apper, og bør ha sin egen flis.

Hver tjeneste får sin egen instans-id (lagret i databasen). Med samme id kjenner Skjold Cloud igjen serveren når den kobles på
nytt med nøkkel.

## Slik kobler eieren

Innstillinger → **Konto og sikkerhet** → **Skjold Cloud** (under Server-adressene).

**Med kode (anbefalt første gang):**
1. Trykk **Koble til**. Skjoldlab ber Skjold Cloud om én kode for begge tjenestene (`servers: [...]` i `pair/start`).
2. Skann QR-koden med telefonen, eller trykk **Åpne Skjold Cloud** og skriv inn koden. Logg inn med Skjold-kontoen.
3. `/koble` viser Skjoldlab og Skjold Kalender. **Koble til alle** godkjenner begge. Siden oppdaterer seg selv, og raden viser **Koblet**.

Mot en eldre Skjold Cloud, som ikke kjenner `servers`, svarer den uten lista. Da gjelder koden bare Skjoldlab, og Skjoldlab ber
om en egen kode for Kalender, som før (to koder å godkjenne).

Kodene varer i 10 minutter. En utløpt eller avvist kode gir knappen **Ny kode**.

**Med koblingsnøkkel (ett klikk for begge):**
1. Lag en nøkkel i Skjold Cloud under «Koble servere automatisk» (`skk_…`).
2. Trykk **Legg inn** ved **Koblingsnøkkel**, lim inn nøkkelen og trykk **Koble til**. Begge kobles med en gang, i ett kall
   (`pair/auto` med `servers`). En eldre Skjold Cloud kobler Skjoldlab først og Kalender i et eget kall.

Nøkkelen kan også settes som `SKJOLD_CLOUD_KEY` i `.env`. Da kobler serveren seg til selv ved oppstart (planleggeren prøver
igjen etter 30 s, 1 min, 2 min … høyst 30 min hvis Skjold Cloud ikke svarer). En nøkkel Skjold Cloud avviser (401), prøves ikke
igjen før den byttes.

**Koble fra:** **Koble fra Skjold Cloud** fjerner begge tjenestene i Skjold Cloud og glemmer koblingen her. Er `SKJOLD_CLOUD_KEY`
satt, brukes den ikke igjen før du bytter den eller legger inn en nøkkel i Innstillinger.

## Adressene

| Adresse | Hvor den kommer fra |
|---|---|
| Offentlig (`urls.remote`) | `PUBLIC_URL`, ellers standarddomenet (samme som appene bruker som ekstern adresse) |
| Lokal (`urls.local`) | `LOCAL_URL`, ellers LAN-adressen serveren finner selv. Aldri en Docker- eller loopback-adresse |
| Tailscale (`urls.local`) | `SKJOLD_TAILSCALE_URL`, ellers MagicDNS-navnet til denne maskinen fra tailscaled (LocalAPI), med porten fra den lokale adressen |

Planleggeren (`cloud.adresser`, hvert 2. minutt) sender et hjerteslag med `PUT /api/cloud/servers/<id>` for hver tjeneste: navn,
versjon, port, adressene, helse og (for Skjoldlab) oppdatering. Statussiden i Skjold Cloud ser da at serveren er nede når det har
gått over 10 minutter. **Send adressene nå** sender med en gang. Raden for hver tjeneste viser adressene og når de sist ble sendt.

Skjold Cloud får navn, versjon, port, adressene, diskplass og tiden for siste backup. Ingen data fra Skjoldlab.

## Statussiden, oppdateringer og varsler

Koden ligger i `server/cloud/drift.js`. Alt virker uten Skjold Cloud: er serveren ikke koblet, sendes ingenting.

- **Helse** (begge tjenestene): `helse.disk` er disken til data-mappen (`data`), og backupmappen (`backup`, `BACKUP_DIR`) når den
  ligger på en egen disk. `helse.backup_sist` er siste vellykkede backup (systembackupen eller restic), `null` når ingen er tatt.
- **Oppdatering** (bare Skjoldlab; Kalender er samme server): `siste_versjon` er den sjekken hver 6. time fant (ingen egne kall til
  GitHub). `kan_oppdatere` er sann når Skjold Oppdaterer svarer og «Krev passord for å oppdatere» er av. `kan_rulle_tilbake` og
  `forrige_versjon` når updateren har en tidligere versjon som databasen tåler uten å gjenopprette backup.
- **Oppdater og Rull tilbake** fra konto-appen kommer i svaret på hjerteslaget. Hver kommando-id lagres før noe startes, så den
  kjøres bare én gang, også etter en omstart. Skjoldlab melder `startet` og skriver den samme forespørselen til updateren som
  «Oppdater nå» og «Gå tilbake» i Innstillinger (bare id, hvem og når, aldri repo, branch, sha eller kommando). Serveren starter
  på nytt under jobben, så `ok` (med versjonen) eller `feil` meldes ved første hjerteslag etter at updateren er ferdig. «Rull
  tilbake» setter automatiske oppdateringer på pause i 7 dager, som i Innstillinger. Kan kommandoen ikke kjøres (ingen updater,
  passordkrav, lite plass, allerede nyeste versjon), meldes `feil` med grunnen.
- **Varsler** (`POST /api/cloud/servers/<id>/varsel`) til eieren:

| Hendelse | Nivå | Fra | Grense |
|---|---|---|---|
| En kalenderinvitasjon (eller endring, avlysning) kunne ikke sendes etter alle forsøkene | advarsel | Skjold Kalender | én i timen |
| Påminnelser (og Familieplanen) kunne ikke sendes på e-post | advarsel | Skjold Kalender | én i timen |
| En planlagt backup feilet (systembackupen eller restic; delvis = advarsel) | kritisk | Skjoldlab | én per 12. time |
| Disken er nesten full (90 %) eller snart full (95 %, eller full innen 3 dager) | advarsel/kritisk | Skjoldlab | én per 12. time per disk |
| AI-maskinen (Ollama) har ikke svart i to driftsrunder på rad (over 15 min), når en Ollama-adresse er satt | advarsel | Skjoldlab | én per 12. time |

Det som holdes tilbake av grensen, telles og nevnes i neste varsel. Høyst 20 varsler i timen til sammen (Skjold Cloud tar 30).
Lenken peker på siden i Skjoldlab (eller Kalender), på adressen som er meldt til Skjold Cloud. Varslene har aldri e-postadresser
eller hemmeligheter. Oppdatering ferdig eller feilet varsler Skjold Cloud selv.

## Det Skjoldlab ikke bruker

- **Utlogging fra Skjold Cloud** (`oidc`-feltene `backchannel_logout_uri`, `initiate_login_uri` …) sendes ikke. «Logg inn med
  Skjold» (under) lager en vanlig Skjoldlab-økt, som lever videre etter de vanlige reglene. Å logge ut av Skjold-kontoen logger
  ikke ut av Skjoldlab.
- **Skjold-adressen (tunnel)** er valgfri. Den er av som standard, og slås på i Innstillinger → Skjold Cloud → **Skjold-adresse**
  eller med `SKJOLD_ADRESSE=1`. Da ber koblingen om `remote.enabled=true`, og tokenet hentes med `PUT /api/cloud/servers/<id>/remote`.
  Containeren kjører én cloudflared per tjeneste (`server/cloud/tunnel.js`). Tokenet lagres kryptert og sendes aldri til nettleseren.
  Tunneltrafikken har `CF-Connecting-IP`, så den regnes aldri som lokal: internett krever passord som før. Uten egen `PUBLIC_URL`
  meldes Skjold-adressen som den offentlige adressen. Er den av, sier Skjoldlab nei som før, og en tunnel Skjold Cloud likevel lager,
  slås av igjen. Se [Flytt til Unraid](flytt-til-unraid.md).
- **Medlemmer** fra Skjold Cloud synkes ikke. Brukerne lages fortsatt under Husstand.

## Kalender på eget vertsnavn (sti i tunneladressen)

En tunnel (Cloudflare Tunnel, også Skjold-adressen fra Skjold Cloud) sender et vertsnavn til en tjeneste, men kan ikke skrive
om stien. `kalender.<domene>` ville derfor landet på roten av Skjoldlab, ikke på `/kalender/`. Løsningen har to deler:

- **I Skjold Cloud:** Kalender oppgir stien sin ved kobling (`remote.path: "/kalender/"`). Får Kalender noen gang en
  Skjold-adresse, lager Skjold Cloud den med stien (`https://kalender-<navn>.<sone>/kalender/`), så flisen åpner riktig side.
  Tunnelen går fortsatt til roten av serveren.
- **I Skjoldlab:** vertsnavnene i `KALENDER_HOST` (kommaliste) sender `/` videre til `/kalender/`. Alle andre stier, også
  `/api/*` og `/login`, er som før, så Kalender virker på det vertsnavnet.

Hvorfor `Host` og ikke en egen header fra Skjold Cloud: ingress kan ikke legge til headere, og en header kan settes av alle som
når serveren direkte (hjemme eller på Tailscale). `Host` kan også settes av klienten, men den brukes bare til denne
omdirigeringen, til en side alle kan åpne. Innlogging, pålitelig enhet og tilgang avgjøres som før (se
[sikkerhet.md](sikkerhet.md)), aldri ut fra `Host`.

Skjoldlab bruker ikke Skjold-tunnelen i dag. Med en egen tunnel (f.eks. i Cloudflare Zero Trust) som peker
`kalender.eksempel.no` på Skjoldlab, settes `KALENDER_HOST=kalender.eksempel.no`.

## Skjold-kontoen per bruker

Hver bruker kan koble brukeren sin til Skjold-kontoen sin under Innstillinger → Konto og sikkerhet → **Skjold-konto**, som i Skjold
Drive og Skjold Bilder. Da vet Skjoldlab hvilken Skjold-konto (`sub`) brukeren har. Skjold Glimt bruker det til å kjenne igjen
brukeren ([glimt-tjeneste.md](glimt-tjeneste.md)).

**Valget: koblingen er bare identitet.** Selve koblingen gir aldri en økt. Den avgjør hvilken Skjold-konto som kan bruke
«Logg inn med Skjold» (under):

- Flyten starter bare fra en innlogget økt (passord og 2FA etter de vanlige reglene). Ikke med app-token, og ikke under «Logg inn som».
- Den er OIDC med kode, PKCE (S256) og klienthemmelighet. `state` er bundet til brukeren og økten, gjelder i 10 minutter og
  brukes én gang. Callback-en godtas bare i den samme økten.
- Callback-en lager aldri en økt og setter aldri pålitelig enhet. Uten økt gir den bare en feilside. Pålitelig enhet avgjøres
  fortsatt bare av IP fra tilkoblingen eller `CF-Connecting-IP`.
- Én Skjold-konto kan bare kobles til én Skjoldlab-bruker. `sub` sendes aldri til nettleseren.
- Tilbake-adressen er adressen brukeren har åpnet Skjoldlab på (offentlig, lokal eller Tailscale), og den må stå i listen som er
  registrert i Skjold Cloud. En falsk `Host` kan derfor ikke sende koden et annet sted.

**OIDC-klienten** lages av Skjold Cloud når Skjoldlab kobles og sender `redirect_uris` (`<adresse>/api/me/skjold-konto/callback`
og `<adresse>/api/auth/skjold/callback` for hver adresse). Listen sendes i hvert hjerteslag, så en server som allerede er koblet
får den nye tilbake-adressen innen et par minutter etter oppdateringen, uten ny kobling. Klient-id og klienthemmelighet lagres kryptert som `server_secret`, og sendes aldri ut. Var Skjoldlab koblet
før dette fantes, har den ingen klient: raden sier «Ikke klar», og admin kobler fra og til Skjold Cloud igjen.

| Metode | Sti | Hva |
|---|---|---|
| GET | `/api/me/skjold-konto` | `{klar, grunn?, koblet, konto:{email, name, kobletAt}}` |
| GET | `/api/me/skjold-konto/start` | 302 til Skjold Cloud |
| GET | `/api/me/skjold-konto/callback` | Tilbake fra Skjold Cloud, så til Konto og sikkerhet |
| DELETE | `/api/me/skjold-konto` | Glemmer koblingen |

Koden ligger i `server/cloud/konto.js`, testene i `test/skjold-konto.test.js`.

## «Logg inn med Skjold»

Skjold-kontoen kan brukes **i stedet for passordet** i Skjoldlab og Skjold Kalender, på web, iPhone, iPad, Mac og Android.
Tofaktor i Skjoldlab kreves fortsatt fra internett.

Reglene:

- Bare en Skjold-konto som er **koblet til en bruker** (Konto og sikkerhet → Skjold-konto, over) kommer inn. En ukjent konto
  får: «Denne Skjold-kontoen er ikke koblet til en bruker her. Logg inn med passord og koble den under Innstillinger.»
- **Fra internett** kreves alltid tofaktor i Skjoldlab (kode fra autentiseringsappen eller en gjenopprettingskode) etter
  Skjold-kontoen, før økten er gyldig. Har brukeren ikke tofaktor, avvises innloggingen fra internett med en forklaring
  (slå på tofaktor, eller logg inn hjemme). Godkjenning av ny enhet gjelder som for passord.
- **Hjemme** (10/8, 172.16/12, 192.168/16, lest fra tilkoblingen eller `CF-Connecting-IP`, aldri fra `X-Forwarded-For`):
  med pålitelig enhet for samme bruker (gyldig, ikke pauset enhetscookie) slipper brukeren tofaktor, som i dag. Uten pålitelig
  enhet kreves tofaktor når den er på.
- OIDC med kode, PKCE (S256), `state` og `nonce`. `state` brukes én gang, gjelder i 10 minutter og er bundet til nettleseren
  med en egen cookie. `id_token` sjekkes: signatur (ES256 mot Skjold Clouds JWKS), `iss`, `aud`, `exp` og `nonce`.
- Tilbake-adressen er adressen brukeren har åpnet Skjoldlab på, og den må stå i listen som er registrert i Skjold Cloud.
- Knappen vises bare når serveren er koblet med OIDC-klient: `skjoldInnlogging` i `GET /api/setup/status` (web) og
  `GET /api/discovery` (appene).

**Appene** åpner innloggingen i systemets nettleser (ASWebAuthenticationSession på iPhone og iPad, nettleseren på Mac, Custom
Tabs på Android), med samme retur som «Logg inn med Skjoldlab-appen»: PKCE fra appen, og en engangskode (60 s) til
`kalender://auth` (Kalender), `huske://auth` (Skjold Huske, `client=huske`) eller `homelab://skjold-login` (Skjoldlab-appen) som byttes mot et token med `POST /api/auth/token`.
Tofaktoren skrives i nettleservinduet. Nettleserøkten som lages underveis, slettes før koden sendes til appen.

| Metode | Sti | Hva |
|---|---|---|
| GET | `/api/auth/skjold/start` | 302 til Skjold Cloud. Appene sender `client`, `redirect`, `state`, `cc`, `cc_method=S256` |
| GET | `/api/auth/skjold/callback` | Tilbake fra Skjold Cloud: økt, tofaktor (`/login?skjold=1`) eller feil |
| GET | `/api/auth/skjold/status` | For innloggingssiden: `{feil}` eller `{steg:'tofaktor', navn}` |
| GET | `/api/auth/skjold/app` | Etter tofaktor i nettleseren: engangskoden til appen |

Koden ligger i `server/auth/skjold-innlogging.js`, testene i `test/skjold-innlogging.test.js`. Revisjonsloggen viser
«Logg inn med Skjold» og «Logg inn med Skjold + kode».

### Google Kalender fra Skjold-kontoen

Brukeren kobler Google Kalender én gang til Skjold-kontoen (Skjold Cloud › Skjold-konto › Google Kalender). Er brukeren i
Skjoldlab koblet til Skjold-kontoen, viser Bursdager og Innstillinger → Kalendere **«Bruk Google Kalender fra Skjold-kontoen»**.
Knappen finnes også i Skjold Kalender (web: Kalendere-panelet; iPhone, Mac og Android: Google Kalender under Konto) og i
Skjoldlab-appene (Bursdager og Innstillinger → Kalendere). Klientene ser om den skal vises på `skjoldKonto` i `GET /api/birthdays`
og `GET /api/kalender/calendars/google` (`?kort=1` gir bare statusen, uten kall mot Google). Appene åpner samtykkesiden i nettleseren
som den vanlige Google-innloggingen; Skjoldlab-appene får svaret tilbake på `finanshub://bursdager`.

- Ett klikk: `POST /api/birthdays/google/skjold-konto {return}` ber Skjold Cloud om et tilgangstoken for brukerens `sub`
  (`POST <Cloud>/api/cloud/servers/<id>/google/konto-token`, med Skjoldlabs egen nøkkel). Har brukeren gitt Skjoldlab tilgang,
  er Google koblet med en gang (`{ok, …}`).
- Første gang svarer serveren `{consent: true, url}`. Nettleseren åpner samtykkesiden i Skjold Cloud, og kommer tilbake til
  `GET /api/birthdays/google/konto-callback?state=…&google_konto=ok|avvist`. `state` er bundet til brukeren (10 minutter, engangs),
  og tokenet hentes på nytt fra Skjold Cloud, aldri fra adressen.
- Skjoldlab lagrer verken token eller håndtak, bare at brukeren bruker koblingen på kontoen (`linkVia: 'skjold-konto'`). Denne måten
  foretrekkes; den forrige koblingen (håndtak eller egen klient) trekkes tilbake når brukeren bytter.
- «Logg ut» i Skjoldlab stopper bare bruken her. Koblingen på Skjold-kontoen og tilgangen styres i Skjold Cloud («Fjern tilgang»).
  Fjernes tilgangen der, eller trekkes den tilbake i Google, ber Skjoldlab brukeren koble til på nytt.
- **Av seg selv (5.10.1):** har brukeren koblet Skjold-kontoen og ikke Google på en annen måte, prøver Skjoldlab Skjold-kontoen
  automatisk (`googleKontoAuto` i `server/kalender/birthdays.js`): når Bursdager, Kalender eller Kalendere-statusen lastes, hvert
  15. minutt i planleggeren, og rett etter at Skjold-kontoen kobles. Skjold Cloud gir tilgang av seg selv når kontoen eier Skjoldlab
  eller har logget inn der med Skjold, så knappen og samtykkesiden trengs sjelden. Svarer Cloud nei, vises alt som før (knappen
  står der som reserve), uten feilmelding, og Cloud spørres tidligst igjen etter 10 minutter. «Logg ut» huskes (`kontoAv`), så
  Skjold-kontoen kobles ikke inn igjen av seg selv før brukeren trykker knappen.
- De andre måtene (egen Google-klient, demodata og «Koble til Google Kalender» via Skjold Cloud per server) virker som før.

Testene ligger i `test/google-skjold-konto.test.js`.

## Kalenderinvitasjoner på e-post

Skjoldlab og Skjold Kalender sender ekte kalenderinvitasjoner (iCalendar, RFC 5545/5546) til gjestene. Gjesten får en e-post
med tekst, HTML og `text/calendar`, og `invite.ics` som vedlegg. Mail, Outlook og Google Kalender viser den som en invitasjon.

- **Hvordan e-posten sendes:** brukerens egen SMTP hvis den er satt opp (Innstillinger → Konto). Ellers Skjold Post via
  Skjold Cloud (`POST /api/cloud/epost/kalender`, Basic `server_id:server_secret`). Skjold Kalender brukes når den er koblet,
  ellers Skjoldlab. Uten noen av dem står det «Koble til Skjold Cloud for å sende invitasjoner.», og ingenting krasjer.
- **Endringer:** samme `UID` hele tiden. `SEQUENCE` øker bare når innholdet endres (tittel, tid, sted, gjentakelse). Da
  sendes en ny `REQUEST`. Avlyses hendelsen, eller fjernes en gjest, sendes `CANCEL`.
- **Svar:** hver gjest får en signert lenke (`/kalender/svar/<token>`) med **Ja**, **Kanskje** og **Nei**. Siden trenger
  ikke innlogging, endrer ingenting ved visning, og svarer 404 for ugyldige lenker. Svaret vises i Kalender som
  **Venter**, **Ja**, **Kanskje** eller **Nei**. Svar på e-post (iTIP `REPLY`) leses ikke.
- **Påminnelser på e-post:** valgfritt per hendelse (10 min, 1 time eller 1 dag før). De går til eieren og til gjestene som
  har svart ja, fra bakgrunnsjobben `kalender-paminnelser`.
- **Utboksen:** alt går gjennom samme utboks. Midlertidige feil prøves igjen etter 1, 5, 15 og 60 minutter (høyst 5 forsøk).
- **Svarlenkene** må nås utenfra. Med Skjold Post brukes Ute-adressen Skjold Cloud kjenner, ellers `PUBLIC_URL`.
- **Avsender:** e-posten kommer fra Skjold Post, med brukerens adresse som svar-til og `ORGANIZER`. Har brukeren ingen
  e-post lagret, brukes `ikke-svar@skjold-lab.com`.
- **Grenser i Skjold Cloud:** høyst 10 mottakere per e-post, 60 per time og 300 per døgn per server, og 10 per time til
  samme mottaker. Bare Skjoldlab og Skjold Kalender kan bruke endepunktet. Skjold Cloud lager HTML-en selv fra sin mal;
  serveren sender bare felt, `ics` og lenker til egne adresser.

Koden ligger i `server/kalender/` (`ics.js`, `utsending.js`, `svar.js`, `paminnelser.js`), testene i
`test/kalender-invitasjoner-epost.test.js`.

## Sikkerhet

- Bare administrator med økt (ikke app-token, og ikke under «Logg inn som») kan endre koblingen. Appene kan lese statusen og
  sende adressene med app-token (`/api/admin/cloud/status`, bare admin, aldri under «Logg inn som»).
- `server_secret` og koblingsnøkkelen lagres kryptert (AES-256-GCM, `enc1:`, samme nøkkel som integrasjonsinnstillingene) og
  følger med når `npm run rekey-secrets` krypterer på nytt. De sendes aldri til nettleseren, står aldri i feilmeldinger og logges
  aldri. `device_code` blir på serveren; nettleseren får bare koden som skal vises.
- Er serverhemmeligheten byttet (backup fra en annen server), kan koblingen ikke leses. Siden sier det, og eieren kobler fra
  og til på nytt.
- **Oppdater fra Skjold Cloud** krever at eieren eller en administrator av serveren trykker i Skjold Cloud. Skjoldlab skriver bare
  den vanlige forespørselen til updateren, og aldri når «Krev passord for å oppdatere» er på. Det er ingen ny vei inn: kommandoen
  hentes av Skjoldlab selv i svaret på hjerteslaget, med serverens egen nøkkel.

## App-lenker (universal links og App Links)

QR-koden (`/l/<kode>`) og invitasjoner (`/join/<kode>`) på Skjold Cloud-adressene (`*.skjold-lab.com`) åpner Skjoldlab-appen
direkte når appene kan verifisere domenet. Verdiene settes ett sted, i Skjold Cloud: **Valhalla › Tjenesten › App-lenker**
(Apple Team ID og SHA-256 for Android-signeringen; bundle-ID-ene og pakkene har standardverdier). Bare tjenesteeieren kan endre dem.

- **Rotdomenet:** appene bruker jokertegn (`applinks:*.skjold-lab.com`, Android-filter for `*.skjold-lab.com`). Da henter iOS og
  Android `apple-app-site-association` og `assetlinks.json` fra `skjold-lab.com`, ikke fra hver undervert. Skjold Cloud svarer
  på akkurat de to stiene der (egne Worker-ruter foran nettsiden), med bare `/l/*` og `/join/*`.
- **Tunnelvertene** (f.eks. `lab-hjemme.skjold-lab.com`) går rett til Skjoldlab, som svarer selv på `/.well-known/`. Når
  Skjoldlab er koblet, henter den verdiene med `GET /api/cloud/servers/<id>/app-lenker` (Basic, høyst én gang i timen, i
  planleggerjobben) og bruker dem når `APPLE_TEAM_ID` og `ANDROID_CERT_SHA256` ikke står i env. Env vinner alltid. Feiler
  hentingen, brukes de forrige verdiene. Kobles Skjoldlab fra, glemmes de.
- Verdiene er ikke hemmelige: filene er offentlige.
- Det Skjold Cloud ikke kan gjøre: **Associated Domains** må slås på for app-ID-ene i Apple Developer, og iOS-appen må bygges
  med `applinks:*.skjold-lab.com` (`IOS_ASSOCIATED_DOMAINS` i TestFlight, se [testflight.md](testflight.md#associated-domains-valgfritt)).

## Innstillinger

| Variabel | Standard | Hva |
|---|---|---|
| `SKJOLD_CLOUD_URL` | `https://hjem.skjold-lab.com` | Adressen til Skjold Cloud (som i Skjold Drive). Kan også settes med API-et når ingenting er koblet |
| `SKJOLD_CLOUD_KEY` | – | Koblingsnøkkel (`skk_…`). Kobler begge ved oppstart |
| `SKJOLD_TAILSCALE_URL` | – | Tailscale-adressen, hvis den ikke skal hentes fra tailscaled |
| `KALENDER_HOST` | – | Vertsnavn for Skjold Kalender (kommaliste). `/` sender videre til `/kalender/` på disse |
| `APPLE_TEAM_ID`, `ANDROID_CERT_SHA256` | fra Skjold Cloud | Valgfrie. Overstyrer app-lenkene fra Skjold Cloud (se [App-lenker](#app-lenker-universal-links-og-app-links)) |

## API

Stiene følger Skjold Drive. Ingen svar inneholder hemmeligheter. Alt under `/api/admin/cloud` krever admin med økt, unntatt
`/status`, som også godtar app-token.

| Metode | Sti | Hva |
|---|---|---|
| GET | `/api/admin/cloud` | Status: `koblet`, `kalender`, `cloudUrl`, `servere[]` (type, koblet, `serverId`, konto, adressene, sist sendt), `koder[]` (kode, lenke, tilstand), `nokkel` (lagret, fra miljøet, tilstand), `melding` |
| POST | `/api/admin/cloud/pair` | Start kobling med kode (én kode for tjenestene som mangler; `koder[].tjenester` sier hvilke) |
| POST | `/api/admin/cloud/pair/poll` | Spør Skjold Cloud om kodene nå |
| DELETE | `/api/admin/cloud/pair` | Avbryt kodene |
| PUT | `/api/admin/cloud/key` | `{key}`: lagre koblingsnøkkelen og koble begge |
| POST | `/api/admin/cloud/report` | Send adressene nå → `{resultat, status}` |
| PUT | `/api/admin/cloud/settings` | `{kalender?: bool, cloudUrl?: string}` |
| DELETE | `/api/admin/cloud` | Koble fra begge |

**For appene (økt eller app-token, bare admin):**

| Metode | Sti | Hva |
|---|---|---|
| GET | `/api/admin/cloud/status` | Sammendraget appene viser: `label` og `ikon` samlet, `kontoTekst`, `sistSendtTekst`, `tjenester[]` (navn, `tilstand`, `label`, `ikon`, `kobletTekst`, `adresser[]` med type Ute/Hjemme/Tailscale, `sistSendtTekst`, `feil`), `kanSende` og `webSti`. Skjema: `shared/schemas/api/skjold-cloud-status.schema.json` |
| POST | `/api/admin/cloud/status/report` | Send adressene nå → samme svar. Høyst én gang i minuttet, ellers 429 `RATE_LIMITED` |

Mot Skjold Cloud brukes `POST /api/cloud/pair/start`, `POST /api/cloud/pair/poll`, `POST /api/cloud/pair/auto` (Bearer
`skk_…`) og `PUT`/`DELETE /api/cloud/servers/<id>` (Basic `server_id:server_secret`). Start og auto sender `servers: [...]`
med begge tjenestene, og feltene til Skjoldlab øverst i tillegg (det er det en eldre Skjold Cloud leser). Svaret har `servers`
når lista ble forstått; poll gir da id og hemmelighet per server. Koden ligger i `server/cloud/`, testene i
`test/skjold-cloud.test.js` (falsk Skjold Cloud).

## Appene

iOS og Android viser Skjold Cloud under Innstillinger → **Konto og sikkerhet** (bare for admin): status per tjeneste med ikon,
adressene som sendes, «Sist sendt» og siste feil, fra `GET /api/admin/cloud/status`. Under står **Send adressene nå** og
**Åpne i nettleseren**, som åpner siden på web (`webSti`). Koden ligger i `apps/ios/FinansHub/Sources/SkjoldCloudStatus.swift` og
`apps/android/app/src/main/java/no/kristo/finanshub/ui/SkjoldCloudStatus.kt` (modellen i `:felles`, `kontrakt/SkjoldCloud.kt`).

**Hvorfor et eget endepunkt, og ikke app-token på `GET /api/admin/cloud`:** den fulle statusen spør Skjold Cloud om kodene som
venter, og sender koder, lenker og nøkkeltilstand som appene ikke trenger. `/status` leser bare det som er lagret, sender aldri
noe til Skjold Cloud og har ingen `serverId`, koder eller nøkkel. Tekstene lages på serveren i Oslo-tid, så appene er tynne.
Koble til, koble fra, nøkkelen, Kalender av/på og Cloud-adressen krever fortsatt økt på web: et app-token på avveie skal ikke
kunne koble serveren til en annen Skjold Cloud-konto eller fra. **Send adressene nå** er trygg med token fordi den bare sender
hjerteslaget Skjold Cloud allerede får hvert 2. minutt, til den Skjold Cloud serveren er koblet til, og grensen på ett minutt hindrer
at den brukes til å hamre på Skjold Cloud. Se også [sikkerhet.md](sikkerhet.md).

## Åpne spørsmål

- **Passkey som andre faktor** etter «Logg inn med Skjold»: i dag godtas bare kode fra autentiseringsappen eller
  gjenopprettingskode. Passkey kan fortsatt brukes som egen innlogging.
