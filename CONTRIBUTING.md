# Bidra til Skjold

Takk for at du vil hjelpe! Skjold er et hobby- og byggeprosjekt fra Skjold Lab. Alt er åpent: programvaren (MIT),
og maskinvaren og designet (CC BY-NC-SA 4.0).

## Kom i gang

```bash
git clone https://github.com/SebastianKristo/skjold.git && cd skjold
```

| Vil du jobbe med … | Gjør dette |
|---|---|
| Programmet på enhetene (`pi/`) | `cd pi && python3 -m pytest -q tests`. Testene trenger ingen maskinvare (se hvordan de setter `KI_AMP_*`-variablene øverst i hver test) |
| Web-appen (`skjold/app/`) | `npm ci && npm run dev`. Mot en falsk enhet: `python3 skjold/ios/ci/mock_skjold.py 8765` og åpne `http://localhost:5173/?host=http://127.0.0.1:8765` |
| Skjold-appen for iPhone (`skjold/ios/`) | Mac med Xcode. `sh skjold/ios/lag_xcodeproj.sh <TEAM-ID>`. Les `skjold/ios/CLAUDE.md` |
| Skjold-appen for Android (`skjold/android/`) | Android Studio, åpne mappa |
| Skjold Musikk-serveren (`musikk/server/`) | `npm ci && npm test`. Alt lokalt med testdata: `npx tsx test/dev-harness.ts ../app/dist` (passord `klang`) |
| Skjold Musikk-appen (`musikk/app/`) | `npm ci && npm run web` (eller `ios`/`android`) |
| Installasjonen (`install/`) | `shellcheck install/*.sh` og `docker compose -f install/compose/docker-compose.yml config` |

## Slik sender du inn en endring

1. Lag en gren fra `main`.
2. Hold endringen liten og avgrenset: én ting per pull request.
3. Kjør testene for delen du har endret (tabellen over). `Sjekk`-arbeidsflyten kjører dem også.
4. Skriv commit-meldingen på norsk: hva og hvorfor, ikke bare hva.
5. Åpne en pull request mot `main` og beskriv hvordan du testet.

## Stil

- **Norsk** i alt brukerne ser, i kommentarer og i dokumentasjon. Korte setninger, ingen fagprat der det ikke trengs.
- Følg stilen i fila du endrer. Ikke formater om kode du ikke ellers rører.
- Ingen hemmeligheter, passord, tokens eller private adresser i koden. Bruk eksempler som `192.168.1.20`.
- Nye innstillinger skal ha en standardverdi som virker uten oppsett.
- Brukergrensesnitt: fontene Sora og IBM Plex Mono, fargene og komponentene som allerede finnes.

## Feil og ønsker

Meld feil under [Issues](https://github.com/SebastianKristo/skjold/issues). Ta med hvilken enhet og versjon
(Innstillinger → System), hva du gjorde og hva som skjedde. Logg fra enheten: `journalctl -u ki-amp -n 200`.

## Sikkerhet

Har du funnet et sikkerhetshull? Ikke legg det i en offentlig issue. Send det til jemtlands@proton.me.
