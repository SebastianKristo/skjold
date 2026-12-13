# E-post fra Skjold Kalender

Invitasjoner, endringer, avlysninger og påminnelser på e-post sendes av `server/kalender/utsending.js`. Invitasjonen
lages alltid, også når e-posten ikke kan sendes. Da får eieren lenken og .ics-fila til hver gjest for å dele selv.

## Veien e-posten går

Den første som er satt opp, brukes:

| Vei | Hvordan | Avsender |
|---|---|---|
| Egen SMTP | Innstillinger → Tilkoblinger → E-post (per bruker): server, port, brukernavn, app-passord og avsender | Brukerens egen adresse |
| SMTP på serveren | `SKJOLD_EPOST_SMTP_URL`, `SKJOLD_EPOST_FRA` og `SKJOLD_EPOST_SVAR_TIL` (som Skjold Bilder og Drive) | «Kari via Skjold <serverens adresse>», svar går til arrangøren |
| Skjold Post | Skjoldlab eller Skjold Kalender koblet til Skjold Cloud, og Skjold Post satt opp i Skjold Cloud | Skjold Post |

`GET /api/kalender/invitasjon-status` → `{klar, via, melding}` sier hvilken vei som brukes, eller hva som mangler.

## Oppsett på serveren

| Variabel | Hva | Eksempel |
|---|---|---|
| `SKJOLD_EPOST_SMTP_URL` | `smtps://` er TLS fra start (port 465). `smtp://` krever STARTTLS (port 587). `@` i brukernavnet skrives `%40` | `smtps://ikke-svar%40eksempel.no:app-passord@smtp.eksempel.no:465` |
| `SKJOLD_EPOST_FRA` | Avsenderen. Tom: brukernavnet, når det er en e-postadresse | `Skjold <ikke-svar@eksempel.no>` |
| `SKJOLD_EPOST_SVAR_TIL` | Valgfri. Reply-To når arrangøren ikke har en kjent adresse | `post@eksempel.no` |

- Unraid: feltene «E-post: …» under «Show more settings» i malen `deploy/unraid/homelab-os.xml`. Docker compose: i `.env`
  (se `.env.example`). Start containeren på nytt etterpå.
- Gmail, iCloud og Outlook krever et app-passord.
- Uten STARTTLS på `smtp://` sendes ingenting, med unntak av en lokal videresender (`127.0.0.1`, `::1`, `localhost`).

## Når det feiler

`POST /api/kalender/events/:id/invite` svarer `{ok, sent, failed:[{to, error, lenke, ics}], manuell:[{to, lenke, ics}], error, text}`.
`error` sier hva som er galt og hva eieren kan gjøre, for eksempel:

- «E-post er ikke satt opp på serveren: …» (ingen vei, eller ugyldig `SKJOLD_EPOST_SMTP_URL`/`SKJOLD_EPOST_FRA`).
- «SMTP-serveren … godtok ikke brukernavnet eller passordet (SMTP 535). Gmail, iCloud og Outlook krever et app-passord.»
- «Fikk ikke kontakt med SMTP-serveren … (ECONNREFUSED). Sjekk vertsnavn og port.»
- «Skjold Post er ikke satt opp i Skjold Cloud, …» og «Skjold Cloud kjente ikke igjen serveren. Koble … fra og til igjen.»

Nettfeil, tidsavbrudd, 429 og 5xx fra Skjold Cloud prøves igjen i bakgrunnen (utboksen, 1, 5, 15 og 60 minutter).
Feil passord, avvist avsender eller mottaker og manglende oppsett prøves ikke igjen.

`manuell` har svarsiden (`/kalender/svar/<token>`, Ja / Kanskje / Nei uten innlogging) og `.../invite.ics`. Web viser dem
under «Del invitasjonen selv» med «Kopier lenken», «Del …» og «.ics». Uten `PUBLIC_URL` er lenken relativ, og web
gjør den hel med adressen den selv bruker.

Svarlenkene i e-post fra Skjold Post må peke på en adresse Skjold Cloud kjenner for koblingen som sender. Serveren bruker
derfor adressen til den samme koblingen (Skjold Kalender eller Skjoldlab).
