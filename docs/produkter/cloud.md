<p align="center"><img src="img/cloud.png" width="900" alt="Skjold Cloud"></p>

<p align="center">
<a href="#kom-i-gang">Kom i gang</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#for-tjenester">For tjenester</a> ·
<a href="#kjør-din-egen">Kjør din egen</a>
</p>

**Skjold Cloud** binder alt sammen. Du får én Skjold-konto, ett dashbord med alle tjenestene dine, og innlogging med
Skjold i Musikk, Media, Bilder og de andre. Dataene ligger fortsatt hjemme hos deg. Skjold Cloud holder bare styr på
kontoene, hjemmene og koblingene.

## Dette kan den

| | |
|---|---|
| **Dashbord** | Alle tjenestene som fliser med status: Skjold-enhetene, Musikk, Media, Bilder, Skriv, Notat, Skjold Backup og egne lenker |
| **Logg inn med Skjold** | OpenID Connect for alle tjenestene. Én konto, ett passord |
| **Koble med kode** | Start kobling i tjenesten, skriv koden på `/koble` eller skann QR-koden. Ferdig |
| **Fjerntilgang** | For administratorer: Cloudflare-tunnel og en egen adresse settes opp av seg selv. Ingen åpne porter |
| **Deling** | Inviter familien til et hjem eller en server. De får tilgang med sin egen Skjold-konto, med profilbilde |
| **Sikkerhet** | Totrinn med kodeapp, passkeys og sikkerhetsnøkler. Oversikt over økter og nylig aktivitet |
| **Skjold-enhetene** | Styr enhetene i hjemmet ditt utenfra, via relé |
| **Administrasjon (Valhalla)** | For dem som driver tjenesten: brukere, hjem, enheter, koblede tjenester med status og versjon, sikkerhet, hendelseslogg og vedlikehold. Roller: tjenesteeier, administrator og support (bare lese). Åpnes på `/admin` |

## Kom i gang

1. Gå til [hjem.skjold-lab.com](https://hjem.skjold-lab.com) og lag en konto.
2. Lag et **hjem**, og koble Skjold-enhetene fra appen (Innstillinger → Skjold-hjem).
3. Åpne **Cloud**, og legg til tjenestene: koble med kode, eller legg inn adressen selv.

## Koble alt automatisk

Du slipper å koble hver tjeneste for seg. Lag **én koblingsnøkkel**, så kobler Musikk, Media, Bilder, Skriv, Notat og
Stack seg til av seg selv når de starter, med «Logg inn med Skjold», flis i Cloud og egen Skjold-adresse.

1. Gå til [hjem.skjold-lab.com/cloud](https://hjem.skjold-lab.com/cloud) → **Koble servere automatisk** → **Lag nøkkel**,
   og kopier den (den vises bare én gang).
2. Legg den inn **ett sted per oppsett**:
   - **Unraid:** feltet **Skjold Cloud-nøkkel** i hver Skjold-container → **Apply**.
   - **Docker / Portainer:** `SKJOLD_CLOUD_KEY=skk_…` i `.env` for stackene → `docker compose up -d`.
   - **Proxmox:** menyen spør etter nøkkelen og legger den inn overalt.
3. Ferdig. Tjenestene dukker opp i Skjold Cloud i løpet av et minutt. Nøkkelen kan trekkes tilbake i samme kort.

## For tjenester

Alle Skjold-tjenestene kan bruke Skjold Cloud. Vil du koble til din egen tjeneste:

| | |
|---|---|
| **Innlogging** | OIDC med PKCE (S256). Discovery: `https://hjem.skjold-lab.com/.well-known/openid-configuration` |
| **Kobling** | Device-flyt som i RFC 8628: `POST /api/cloud/pair/start` → vis koden → spør `…/pair/poll` til den er godkjent |
| **Medlemmer** | `GET /api/cloud/servers/<id>/members` gir brukerne som har tilgang, med navn og bilde |

Detaljene står i [skjold/sky/README.md](../../skjold/sky/README.md) og [docs/SKJOLD_HJEM.md](../SKJOLD_HJEM.md).

## Kjør din egen

Skjold Cloud er en Cloudflare Worker med Durable Objects, og kjører på gratisplanen.

```bash
cd skjold/app && npm ci && npm run build
```

```bash
cd skjold/sky && npm ci && npx wrangler deploy
```

Sett domenet i [`wrangler.toml`](../../skjold/sky/wrangler.toml), og hemmelighetene med `npx wrangler secret put`.
Hvilke som trengs, står i [skjold/sky/README.md](../../skjold/sky/README.md). Tester: `cd skjold/sky && npm test`.

---

<p align="center"><sub>← <a href="stack.md">Skjold Stack</a> · <a href="README.md">Alle produktene</a> · <a href="backup.md">Backup</a> →</sub></p>
