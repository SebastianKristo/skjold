# Felles innlogging i Skjold Cloud

Skjold Cloud viser innlogging og passordbytte i `skjold/sky/src/fjord.js`. Serveren i `skjold/sky/src/index.js` håndterer økter, QR-godkjenning, passord og WebAuthn. Bildet og Sora-filene ligger i `skjold/app/public/fjord`. Klientene som distribueres separat har lokale kopier av bildet.

## Slik går brukeren tilbake til appen

- Apper med kjent server bruker tjenestens eksisterende OIDC-start. Apper uten serveradresse kan starte gjennom `/finn-tjeneste`.
- `login_hint` kan åpne passkey, qr, passord, reset eller meny. Vanlig SSO fortsetter direkte når økten allerede er gyldig. Et eksplisitt passordbytte åpnes også med aktiv økt. Stille OIDC-forespørsler viser aldri en skjerm.
- QR-koden åpner en godkjenningsside på telefonen. Brukeren må være innlogget, skrive de seks sifrene fra den andre skjermen og godkjenne innen to minutter. Brukeren bekrefter så på den første enheten.
- Glemt passord gjelder kontoer som allerede har Skjold-passord. E-postkoden gjelder i ti minutter og tåler fem forsøk. Etter godkjent kode har brukeren fem minutter på å lagre det nye passordet. Gamle Cloud-økter trekkes tilbake. Brukeren logger inn igjen.
- Egne serverkontoer beholder sin lokale innlogging og gjenoppretting. Skjold-valgene forutsetter at tjenesten har aktivert Skjold Cloud.

## Utrulling

1. Bygg `skjold/app` med `npm run build` før Cloud publiseres. Workerens ASSETS-binding bruker `skjold/app/dist`. Bekreft eksisterende Skjold Post-oppsett med `SMTP_BRUKER` og `SMTP_TOKEN` eller `SMTP_TOKENS`. Bruk en testkonto til å sjekke levering.
2. Oppdater tjenesteserverne før klientene. Kontroller registrerte returadresser, riktig tjenestenavn og at hver app kommer tilbake til samme tjeneste etter innlogging.
3. For passkey i Skjold-appen på Android må Valhalla ha pakken `no.kristo.skjold.app` og riktig SHA-256-fingeravtrykk for signeringen. Kontroller publisert `/.well-known/assetlinks.json`. Kontroller også Apple-domener og appkoblinger for signerte Apple-apper.
4. Prøv lagret passkey på fysiske enheter, godkjenning fra en annen telefon, avvist QR, utløpt kode og nytt passord via ordinær e-post. Test med tastaturet åpent og i delt visning på iPad. Sjekk at en konto med totrinnsbekreftelse fortsatt krever den.

## Lokale tester

Kjør `node --test --test-concurrency=4 test/*.test.mjs` i `skjold/sky`. Testene bruker Miniflare og en lokal testpostkasse. Se særlig `fjord.test.mjs`, `post-sky.test.mjs` og `finn-tjeneste.test.mjs`.
