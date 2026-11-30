# Skjold Post – e-post fra skjold-lab.com

Skjold Post sender e-post fra domenet `skjold-lab.com` gjennom Proton Mail (eget domene, SMTP-innsending med token).
Sendingen skjer i Skjold Cloud (pult-forsterker `skjold/sky`, `src/post.js`). Oppsett i Proton, DNS og hemmeligheter står i
`skjold/sky/README.md` under «Skjold Post».

## Hva den brukes til

- **Deling** med folk som ikke har Skjold-konto: «Du har fått tilgang til …» med lenke. Drive er først
  (`drive/server/src/epost.ts`, `POST /api/shares/email`, se `drive/docs/KONTRAKT.md`).
- **Kontoen:** «Ny innlogging på kontoen» når en ny nettleser eller telefon logger inn. Innloggingskoder sender Cloudflare
  Access selv, og Skjold-kontoen har ikke passord, så malene «Kode for innlogging», «Tilbakestill passord» og «Bekreft
  e-postadressen» er klare, men ikke i bruk.
- **Send e-post:** tjenesteeieren kan sende fra adressene på domenet på `hjem.skjold-lab.com/konto/?side=post`.

## Slik kobler en tjeneste seg på (spesifikasjon for Notat, Skriv og Bilder)

Gjør det som Drive. Tjenesten må være koblet til Skjold Cloud (har `server_id` og `server_secret`).

1. Ny rute `POST /api/…/share-email {objekt, email, role?, message?}` (navnet følger tjenestens API).
2. Er `email` en bruker på serveren: del med brukeren som vanlig, og bruk lenken til objektet i web-appen.
3. Ellers: lag en offentlig lenke for akkurat denne mottakeren (samme rettigheter, valgfritt passord og utløp).
   - **Notat:** lenke til siden eller databasen (les eller rediger).
   - **Skriv:** lenke til dokumentet (les eller kommenter), eventuelt PDF-en.
   - **Bilder:** delt album eller utvalg (Immich «shared link»).
4. Kall Skjold Cloud:
   `POST <cloud>/api/cloud/epost/del` med `Authorization: Basic base64(server_id:server_secret)` og
   `{"til", "fra_navn", "tittel", "lenke", "melding"?, "har_passord"?, "utloper"?}`.
   Lenken må starte med en adresse serveren har meldt inn (`urls.remote`, `urls.local` eller fjerntilgangen).
5. Svar til klienten: `{share, url, email: {sent} | {sent: false, reason}}`. Vis lenken når `sent` er `false`.
6. Passord sendes aldri på e-post.

Grenser i Skjold Cloud: 30 per server og 5 per mottaker per time. Mottakeren kan melde seg av (ett klikk).

## Innboksen

Proton slipper bare egne apper og Proton Mail Bridge til innboksen. Les og svar i Proton-appen. En egen innboks i Skjold
krever Proton Mail Bridge på en maskin som alltid står på (IMAP på `127.0.0.1:1143`), og kan komme senere.
