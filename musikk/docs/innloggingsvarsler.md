# Push for innlogging i Skjold Musikk

Skjold Cloud sender et synlig varsel til operativsystemet. Enheten får bare en tilfeldig forespørsels-ID. Ved trykk henter Musikk den aktuelle forespørselen på nytt gjennom Musikk-serveren over HTTPS. Brukeren må selv velge tall, godkjenne eller avvise. Oppdater serveren og åpne appen minst én gang med en Skjold-økt med samtykke til godkjenning. Tillat varsler i systeminnstillingene.

## iPhone og iPad

Aktiver Push Notifications for Apple-identifikatoren `no.kristo.skjold.musikk`. Bruk en APNs-nøkkel for produksjon som har tilgang til dette emnet. Lagre Worker-hemmeligheten `MUSIKK_APNS` som JSON med feltene `team_id`, `key_id` og `private_key` (hele PEM-teksten fra .p8). Bruk TestFlight eller et produksjonssignert bygg. Sandkassen er ikke koblet til denne avsenderen.

## Android

Registrer samme pakkenavn i Firebase, aktiver Cloud Messaging API og legg innholdet i klientfilen google-services.json i GitHub Actions-hemmeligheten `MUSIKK_GOOGLE_SERVICES_JSON` før APK-bygg. Lagre tjenestekontoens JSON med rett til å sende FCM-meldinger i Worker-hemmeligheten `MUSIKK_FCM`. Tjenestekontoen skal aldri inn i appen.

## Kontroll

Sett Worker-hemmeligheter med `npx wrangler secret put` i skjold/sky, via standard input. Unngå nøkkelmateriale i Git og logger. Uten oppsett brukes eksisterende varsling mens appen kjører.

1. Åpne Musikk og logg inn med Skjold. Lukk appen. Androids «Tving stopp» sperrer varsler til appen åpnes igjen.
2. Velg «Godkjenn fra en annen enhet» ved totrinnsbekreftelse i en annen nettleser.
3. Trykk på varselet. Kontroller at riktig forespørsel åpnes, at ingen innlogging godkjennes før et bevisst valg, og at avvisning stopper den.
4. Prøv igjen etter tre minutter. Et utløpt varsel skal aldri åpne en annen forespørsel.
