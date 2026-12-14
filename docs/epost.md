# E-post i Skjold og deling med gjester

Dette er det felles oppsettet for e-post i alle Skjold-tjenestene, og regelen for å dele med en e-postadresse.
Drive (med Kontor) og Bilder er først. Skriv, Notat, Media og Musikk gjør det likt.

Kort sagt:

- Du deler med en e-postadresse og velger rettighet.
- Mottakeren får en invitasjon fra Skjold-e-posten.
- Mottakeren trenger ingen konto. Hen skriver inn navnet sitt og får tilgang til akkurat det som er delt.

## 1. Oppsettet (miljøvariabler)

| Variabel | Hva | Eksempel |
|---|---|---|
| `SKJOLD_EPOST_SMTP_URL` | SMTP-serveren. `smtps://` er TLS fra start (port 465). `smtp://` bruker STARTTLS (port 587). | `smtps://ikke-svar%40eksempel.no:passord@smtp.eksempel.no:465` |
| `SKJOLD_EPOST_FRA` | Avsenderen. Navn og adresse. | `Skjold <ikke-svar@eksempel.no>` |
| `SKJOLD_EPOST_SVAR_TIL` | Valgfri. Svar-adresse (`Reply-To`). | `post@eksempel.no` |

- Brukernavn og passord står i adressen. Tegn som `@`, `:` og `/` i dem skrives med prosent-koding (`@` = `%40`).
- `smtp://` krever STARTTLS. Svarer serveren uten STARTTLS, sendes ingenting. Unntaket er en lokal videresender på
  `127.0.0.1`, `::1` eller `localhost`.
- Standardport er 465 for `smtps://` og 587 for `smtp://`.
- Mangler `SKJOLD_EPOST_FRA`, brukes `Skjold <brukernavnet>` når brukernavnet er en e-postadresse. Ellers sendes ingenting.
- Variablene står i compose-filene, Unraid-malene og `.env`-eksemplene i `install/`. De er tomme som standard.
- Passordet er en hemmelighet. Det skal aldri i koden eller i git. Legg det i `.env` eller i Unraid-malen.

### Rekkefølgen

1. **`SKJOLD_EPOST_SMTP_URL` er satt:** tjenesten sender selv, med malen under.
2. **Ellers, og tjenesten er koblet til Skjold Cloud:** Skjold Post sender (`POST <cloud>/api/cloud/epost/del`, se
   `docs/SKJOLD_POST.md`). Skyen bruker sin egen mal.
3. **Ellers:** ingen e-post. Delingen lages likevel. Eieren får lenken med «Kopier lenken» og kan sende den selv.

Svaret til klienten sier alltid hva som skjedde:
`email: {sent: true, via: "smtp" | "skjold-post"}` eller `email: {sent: false, reason}`.

| `reason` | Betyr |
|---|---|
| `ikke_satt_opp` | Verken SMTP eller Skjold Cloud. Vis «Kopier lenken». |
| `smtp_feil` | SMTP-serveren svarte med feil, eller svarte ikke. Detaljene står i loggen, ikke i svaret. |
| `rate_limited` | For mange e-poster. Prøv igjen senere. |
| `not_paired`, `avmeldt`, `link_not_allowed`, `unreachable` | Fra Skjold Post (se `docs/SKJOLD_POST.md`). |

`GET /api/epost` (innlogget) → `{oppsett: "smtp" | "skjold-post" | null, fra?}`. Klientene bruker den til å si på
forhånd om invitasjonen blir sendt, eller om eieren må kopiere lenken.

### Koden

- Node-tjenestene (Drive, Bilder) har en liten SMTP-klient uten avhengigheter: `src/epost/smtp.ts` (TLS, STARTTLS,
  `AUTH PLAIN`/`LOGIN`, `multipart/alternative` med UTF-8) og malen i `src/epost/mal.ts`. Filene er like i
  `drive/server` og `bilder/server`. Endrer du den ene, endre den andre.
- Skriv bruker `nodemailer`, som den har fra før. Den leser de samme variablene, og bruker samme mal og tekst.
- Grenser i tjenesten: høyst 30 e-poster per bruker og 5 per mottaker i timen. Over det: `reason: "rate_limited"`.

## 2. Malen

Én mal for alle invitasjoner. Teksten er norsk, med korte setninger.

- **Emne:** `<Avsender> har delt «<tittel>» med deg`
- **Overskrift:** `«<tittel>»`
- **Tekst:** `<Avsender> har delt <en fil | en mappe | et dokument | et album> med deg i Skjold <Tjeneste>.`
  Så rettigheten: «Du kan se og laste ned.», «Du kan se og kommentere.», «Du kan se og redigere.» eller
  «Du kan se og legge til bilder.»
- **Melding** fra avsenderen (valgfri, høyst 500 tegn) i en egen boks, i anførselstegn, med navnet under.
- **Knapp:** «Åpne» (gull, mørk tekst). Lenken står også som ren tekst under knappen.
- **Fot:** «Du trenger ingen konto. Skriv inn navnet ditt når du åpner lenken.» og «Lenken virker til <dato>.»
  Så: «Fikk du denne ved en feil? Da kan du se bort fra den.»

Design (samme farger i Skjold Post, `skjold/sky/src/post.js`):

- **Lys som standard, mørk i mørk modus.** Outlook (iOS, Android, outlook.com) og Gmail-appene snur fargene selv i
  mørk modus. En mørk e-post ble da grå med grå tekst, en brun knapp og et merke som nesten forsvant. En lys e-post
  tåler det. Lys: bakgrunn `#F4F3EF`, kort `#FFFFFF`, tekst `#161617`, gull tekst `#7A5A12`.
- **Mørk modus** med Skjold-fargene: bakgrunn `#0B0B0C`, kort `#151517`, tekst `#F2F2F0`, lys gull `#F0C46A`.
  `<meta name="color-scheme" content="light dark">`, `supported-color-schemes` og `@media (prefers-color-scheme: dark)`
  (Apple Mail, iOS Mail, Outlook for Mac). For Outlook: regler med `[data-ogsc]` (tekst) og `[data-ogsb]` (bakgrunn),
  som Outlook setter på det den farger om. De står i en egen `<style>`-blokk, for Gmail kaster en hel blokk den ikke forstår.
- Klassene `sk-bg`, `sk-kort`, `sk-tekst`, `sk-dempet`, `sk-gull`, `sk-stolpe`, `sk-knapp` og `sk-knapptekst` bytter farge.
- **Knappen** er lik i begge moduser: gull `#D9A441` med tekst `#0B0B0C` (kontrast over 8:1), med `bgcolor` på cellen.
- Testene sjekker meta-taggene, reglene og at kontrasten holder WCAG AA i begge utgaver.
- Skrift: `Sora, 'Segoe UI', Helvetica, Arial, sans-serif`. Lenken i `'IBM Plex Mono', Menlo, Consolas, monospace`.
  E-postprogrammene laster ikke alltid skriften, så reserven må se bra ut.
- Skjold-merket er fem stolper i HTML (ikke SVG og ikke bilde): mørke på lys bakgrunn, lyse i mørk modus, den midterste gull.
- Tabeller med `bgcolor` og innebygd stil (`style=""`), bredde høyst 560 px. Ingen skript, ingen skjemaer, ingen eksterne bilder.
- Alltid en ren tekst-utgave med det samme innholdet (`multipart/alternative`).
- Alt som kommer fra brukere (navn, tittel, melding) escapes i HTML. Linjeskift i emnet fjernes.

## 3. Deling med e-post (gjesteinvitasjon)

### Flyten

1. Eieren åpner «Del», skriver en e-postadresse, velger rettighet og eventuelt en melding og en utløpstid.
2. Har adressen en konto på serveren, deles det med kontoen som før. Ellers lages en **invitasjon**.
3. Invitasjonen sendes på e-post (se rekkefølgen over). Svaret har alltid `url`, så eieren kan kopiere lenken.
4. Gjesten åpner lenken: `<offentlig adresse>/g/<nøkkel>`. Siden viser hvem som delte, hva som er delt og et felt
   for navnet.
5. Gjesten skriver navnet sitt (1–60 tegn) og trykker «Åpne». Serveren lager en gjesteøkt og sender gjesten videre til
   det delte. Ingen konto lages.
6. Navnet følger gjesten: i Kontor (navnet i samarbeidet), i kommentarer og likerklikk i Bilder, og i «Delt med» hos eieren.

### Nøkkelen i lenken

`base64url(JSON).base64url(HMAC-SHA256)`. JSON-en er `{v: 1, s: "<tjeneste>", i: "<invitasjon-id>", r: "<ressurs-id>",
e: "<sha256(e-post) de første 16 tegnene>", x: <utløp i sekunder>}`. Nøkkelen til HMAC er avledet fra serverens hemmelighet
(`HMAC(hemmelighet, "skjold-invitasjon")`).

Serveren godtar nøkkelen bare når alt dette stemmer:

- signaturen (sjekket i konstant tid),
- utløpet (`x`) er ikke passert,
- invitasjonen finnes, er ikke trukket tilbake, og har samme ressurs og samme e-post,
- ressursen finnes fortsatt (ikke slettet eller i papirkurven).

Nøkkelen sendes til API-et i JSON-kroppen (`{nokkel}`), aldri i adressen til et API-kall: den er for lang for en rute, og
skal ikke havne i loggene.

Feil nøkkel, utløpt eller tilbaketrukket gir samme melding: «Lenken virker ikke lenger. Be avsenderen om en ny.»

- **Utløp:** eieren velger 1–365 dager. Standard er **30 dager**. Utløpet gjelder også gjesteøkten.
- **Trekk tilbake:** «Fjern tilgang» sletter delingen og gjesteøktene med en gang. Lenken slutter å virke.

### Gjesteøkten

- En tilfeldig nøkkel (32 byte) i informasjonskapselen `skjold_gjest` (`HttpOnly`, `SameSite=Strict`, `Secure` over
  HTTPS, `Path=/`). Bare sha256 av nøkkelen lagres. En nettleser kan ha flere invitasjoner i samme økt.
- Gjesten kommer bare til den ene ressursen (og det som ligger i den, når det er en mappe eller et album). Alle de
  offentlige rutene for delingen krever økten. Uten økt: `401 {needs_guest: true}`.
- «Glem meg på denne enheten» (`POST <…>/gjest/glem`) sletter økten og informasjonskapselen.
- Slutter å virke når invitasjonen trekkes tilbake eller utløper.

### Grenser og logg

- Åpne (skrive inn navnet): høyst 10 per invitasjon og 20 per IP i timen. Feil nøkler: 20 per IP i timen. Over det: `429`.
- Sende på nytt: høyst 5 per invitasjon i døgnet.
- Loggen (`invitasjon_logg`): når, hva (`sendt`, `apnet`, `lastet_ned`, `lastet_opp`, `kontor`, `glemt`, `fjernet`), og
  IP-en maskert (`192.168.1.x`). Eieren ser den samlet som status og «sist sett».

### Det eieren ser: «Delt med»

Hver invitasjon har `{id, email, navn, rolle, status, sendt_at, apnet_at, sist_sett, utloper, melding}`.

| `status` | Vises som |
|---|---|
| `invitert` | «Invitert» (ikke åpnet ennå) |
| `apnet` | «Åpnet» og «sist sett <tid>» |
| `utlopt` | «Utløpt» |

Knapper: «Send på nytt» (med ny melding om ønsket) og «Fjern tilgang».

### Rettigheter

| Rettighet | Drive | Kontor | Bilder |
|---|---|---|---|
| Se (`viewer`) | Se og laste ned | Lese | Se album, visning og nedlasting (når eieren tillater det) |
| Kommentere (`commenter`) | Som «se» | Lese og kommentere | Se, kommentere og like |
| Redigere (`editor`) | Laste opp i delt mappe | Redigere | Se og legge til bilder |

### Sikkerhet

- Ingen kontoer for gjester. Gjesten får ingen tilgang utenfor den delte ressursen.
- Lenken bruker bare serverens offentlige adresse (`PUBLIC_URL` eller Skjold-adressen). Ikke `Host` fra forespørselen
  når den offentlige adressen er kjent. Lenker i e-post skal være HTTPS (ikke for `localhost` under utvikling).
- Ingen åpen omdirigering: hvor gjesten sendes etter navnet, regnes ut på serveren fra invitasjonen. Aldri fra en
  parameter i adressen.
- CSRF: gjesteøkten er `SameSite=Strict`, og alle endringer er `POST` med JSON.
- Passord sendes aldri på e-post.

### API-et i tjenestene

Navnene følger hver tjeneste, men formen er lik.

**Drive** (`drive/docs/KONTRAKT.md`):

- `POST /api/shares/email {path|id, email, role, message?, dager?}` → `{share, invitasjon?, url, email}`
- `GET /api/invitasjoner?path=|id=` → `{invitasjoner}`; `POST /api/invitasjoner/:id/send {message?}`;
  `DELETE /api/invitasjoner/:id`
- Gjest: `POST /api/gjest/info {nokkel}` → `{tjeneste, tittel, type, eier, rolle, utloper, navn?}`;
  `POST /api/gjest/apne {nokkel, navn}` → `{til}`; `POST /api/gjest/glem`

**Bilder** (`bilder/docs/KONTRAKT.md`):

- `POST /api/albums/:id/invitasjoner {email, role, message?, dager?, allow_download?}` → `{invitasjon, url, email}`
- `GET /api/albums/:id/invitasjoner`; `POST /api/invitasjoner/:id/send {message?}`; `DELETE /api/invitasjoner/:id`
- Gjest: `POST /api/gjest/info {nokkel}`; `POST /api/gjest/apne {nokkel, navn}`; `POST /api/gjest/glem`; albumet under
  `/api/gjest/album/...`

**Skriv, Notat, Media, Musikk:** samme form. Bruk de samme variablene, den samme malen og de samme reglene.
