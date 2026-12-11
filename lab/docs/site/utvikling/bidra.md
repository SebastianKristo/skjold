# Bidra

## Kjør lokalt

Du trenger Node 22 eller nyere. Med `MOCK_DATA=1` får alle integrasjonene eksempeldata, FinansHub får demo-økonomi, og alt virker uten nett.

```bash
git clone --filter=blob:none --sparse https://github.com/SebastianKristo/skjold.git
cd skjold && git sparse-checkout set lab && cd lab
npm install
cp .env.example .env
sed -i "s/^SESSION_SECRET=.*/SESSION_SECRET=$(openssl rand -hex 32)/; s/^COOKIE_SECURE=.*/COOKIE_SECURE=false/" .env
MOCK_DATA=1 npm run dev     # http://localhost:3000, starter på nytt ved endringer
```

```bash
npm test                    # node --test "test/**/*.test.js"
```

Mobilappene bygges med Android Studio og Xcode (XcodeGen). Se [apps/README.md](https://github.com/SebastianKristo/skjold/blob/main/lab/apps/README.md).

## Konvensjoner

- **Språk:** all tekst i grensesnittet er norsk bokmål.
- **Formater:** tall skrives `1 234,56`, minus `−` og dato `dd.mm.åååå`.
- **Beløp** lagres i øre (heltall) i FinansHub.
- **Hemmeligheter** forlater aldri serveren. Nye nøkler legges i `SCHEMA` (homelab) eller som `secret()` (FinansHub).
- **Integrasjoner:** en ny integrasjon skal ha en mock i `mock.js` og en forklaring i kortet når den ikke er satt opp.
- **Per bruker:** nye tabeller får `user_id`, og ruter filtrerer alltid på innlogget bruker.

## CI

| Workflow | Når | Hva |
|---|---|---|
| `lab-docker.yml` | Push til `main` | Bygger og publiserer `ghcr.io/sebastiankristo/skjold/lab` og `…/lab-oppdaterer` |
| `lab-android.yml` | Endringer i `lab/apps/android/` | JUnit-testene og signerte APK-er |
| `lab-testflight.yml` | Endringer i `lab/apps/ios/` | iPhone-, iPad- og Mac-appene til TestFlight |
| `lab-release.yml` | Tagg `lab-v*` | APK, IPA og DMG i en GitHub Release |
| `lab-docs.yml` | Endringer i `lab/docs/site/` eller `lab/mkdocs.yml` | Bygger og publiserer denne siden til GitHub Pages |
| `lab-logos.yml` · `lab-backgrounds.yml` | Månedlig eller manuelt | Henter logobiblioteket og bakgrunnsfotoene |

Arbeidsflytene ligger i `.github/workflows/` i skjold-repoet. Wikien (`docs/wiki/`) publiseres ikke automatisk fra skjold ennå.

## Dokumentasjonen

Det finnes to brukerrettede kopier, og begge bygges fra repoet:

| | Kilde | Publiseres til |
|---|---|---|
| **Denne siden** | `docs/site/` og `mkdocs.yml` | `https://sebastiankristo.github.io/skjold/lab/` |
| **GitHub-wikien** | `docs/wiki/` | `https://github.com/SebastianKristo/torskenes-verden/wiki` |

Endrer du en veiledning, oppdater begge. Teknisk referanse (alle miljøvariabler, API-listen) ligger i `docs/*.md`.

Slik ser du siden lokalt:

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install mkdocs-material==9.7.7
mkdocs serve                 # http://127.0.0.1:8000, laster på nytt ved endringer
mkdocs build --strict        # samme sjekk som i CI: døde lenker og ankre stopper bygget
```

!!! tip "Skjermbilder"

    Bildene i `docs/images/` er tatt med Playwright mot en server med `MOCK_DATA=1`, i 1440×900 for desktop og i iPhone-, Pixel- og Pixel Fold-størrelse for mobil, og lagret som WebP. Bildene denne siden bruker, ligger som kopier i `docs/site/assets/`.

## Rapporter en feil

Opprett en [issue](https://github.com/SebastianKristo/skjold/issues) med versjon, hva du gjorde, og utdrag fra `docker compose logs os`. Fjern nøkler og adresser først.
