# Familieplan og booking-lenker

[← Til README](../README.md)

To nye sider under **Kalender**: **Familieplan** (`#/kalender/familieplan`) og **Booking** (`#/kalender/booking`).
Begge bruker brukerne, familiene og fargene som finnes fra før, og sender e-post med samme utsending som
[kalenderinvitasjonene](skjold-cloud.md#kalenderinvitasjoner-på-e-post).

## Familieplan

Uka for husstanden på én side: middager, kjøring (henting og levering), aktiviteter og gjøremål.

- **Middag** kommer fra Matplan (`server/mat/plan.js`). Kokken vises med fargen sin.
- **Kjøring** er oppgavene «Hent» og «Lever» fra familiekalenderen. Ledige oppgaver står i kortet **Hvem tar det?**.
  Trykk **Jeg tar det**, eller **Gi fra meg** for å legge den tilbake.
- **Aktiviteter** er hendelsene i familiekalenderen for uka.
- **Gjøremål** med frist i uka, fra Gjøremål (`server/gjoremal/routes.js`). Ledige gjøremål kan tas på samme måte.
- **Faste aktiviteter** er maler, for eksempel «Tirsdag: Ola har fotball 17–18, noen må kjøre». Serveren lager
  hendelsene åtte uker frem. Endrer du malen, endres de kommende hendelsene. Sletter du den, forsvinner de kommende.
- **Varsler:** kvelden før (fra kl. 15) og/eller morgenen samme dag (til kl. 12). Push er på som standard, e-post må
  slås på. Varselet viser dagen din og oppgavene ingen har tatt. Jobben `familieplan.varsler` går hvert femte minutt.

Logikken ligger i `server/familie/familieplan-uke.js` (ren, testet) og `server/familie/familieplan.js` (API og jobb).
Web: `public/js/familieplan.js` og `public/css/pages/familieplan.css`.

### API (`/api/familieplan`, økt eller app-token)

| Metode | Sti | Hva |
|---|---|---|
| GET | `/uke?start=ÅÅÅÅ-MM-DD` | Uka (mandag–søndag) med dager, personer og ledige oppgaver |
| POST | `/ta` | `{ type: "kjoring" \| "gjoremal", id }` – ta en ledig oppgave |
| POST | `/gi-fra` | Samme kropp – legg oppgaven tilbake |
| GET, POST | `/maler` | Faste aktiviteter |
| PATCH, DELETE | `/maler/:id` | Endre eller slette en mal (gjelder kommende hendelser) |
| GET, PUT | `/varsler` | `{ kveld: "19:00" \| null, morgen: "07:00" \| null, push, epost }` |

## Booking-lenker

Eieren lager en bookingside og deler lenken. Gjestene ser bare **Ledig** og **Opptatt**, aldri hva som står i
kalenderen.

- **To typer:** **Tider** («Book en samtale»: varighet, ukedager, fra–til og buffer mellom avtaler) og **Dager**
  («Book hytta»: minst og høyst antall netter, **bare hele uker** med byttedag, for eksempel fredag–fredag, og
  buffer i dager).
- Felles regler: hvor tidlig (minst antall timer før) og hvor langt frem (dager).
- **Kalendere:** eieren velger hvilke kalendere som gjør tiden opptatt. Ventende og godkjente bookinger teller alltid.
- **Passord** er valgfritt. **Godkjenn selv** eller **Godkjenn automatisk**.
- Når eieren godkjenner, får gjesten en ekte kalenderinvitasjon på e-post (`server/kalender/utsending.js`).
  **Avslå** sender en kort beskjed, **Avlys** sender en avlysning. Godkjente bookinger vises i kalenderen
  som kilden «Bookinger».
- **Lenken** er `/book/<slug>.<signatur>`. Signaturen er HMAC over slug og versjon. **Ny lenke** gjør den gamle ugyldig.
- **Vern mot misbruk:** honningkrukke-felt, skjemaet må ha vært åpent i minst 3 sekunder (og høyst 2 timer, signert
  tidsstempel), høyst 5 forespørsler per IP per 10 minutter, 30 per side per time, 10 passordforsøk per 10 minutter
  og høyst 3 ventende forespørsler per e-post. Siden har streng CSP uten skript.

Logikken ligger i `server/kalender/booking-regler.js` (ren, testet) og `server/kalender/booking.js`.
Web: `public/js/kalender-booking.js` og `public/css/pages/kalender-booking.css`. Gjestesiden har `public/css/pages/booking.css`.

### API (`/api/kalender/booking`, økt eller app-token)

| Metode | Sti | Hva |
|---|---|---|
| GET, POST | `/sider` | Bookingsidene dine, lag en ny |
| PATCH, DELETE | `/sider/:id` | Endre, stenge (`aktiv: false`) eller slette |
| POST | `/sider/:id/ny-lenke` | Ny signert lenke |
| GET | `/sider/:id/ledighet` | Ledighet slik gjesten ser den |
| GET | `/foresporsler?status=venter` | Forespørslene |
| POST | `/foresporsler/:id/godkjenn`, `/avslaa`, `/avlys` | Avgjør en forespørsel |

Gjestesiden: `GET /book/:token`, `POST /book/:token/passord` og `POST /book/:token` (forespørsel). Ingen innlogging.

## Det som mangler

- Egne skjermer i Skjold Kalender for iPhone og Android. Appene viser godkjente bookinger og hendelsene fra
  faste aktiviteter i kalenderen, og Familieplan og Booking kan åpnes på web.
