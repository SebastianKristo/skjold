# Herding i Cloudflare

Alt i Skjold som er på internett, går gjennom Cloudflare (tunnelene til `*.skjold-lab.com`). Der kan vi stoppe det
meste av støyen før den når serveren: skannere som leter etter WordPress og `.env`-filer, kjente angrepsverktøy og
gjetting av passord. [`herd.sh`](herd.sh) legger inn alt med én kommando, og kan kjøres på nytt så ofte du vil.

Hele bildet (tunneler, Docker, Tailscale, backup) står i [docs/SIKKERHET.md](../../docs/SIKKERHET.md).

## Hva skriptet gjør

| # | Hva | Hvor i Cloudflare | Standard |
|---|---|---|---|
| 1 | **Skannerstier** blokkeres: `/wp-login.php`, `/wp-admin`, `/xmlrpc.php`, `/.env`, `/.git`, `/phpmyadmin`, `/cgi-bin`, `/vendor/phpunit`, `*.php`, `*.asp(x)`, `*.jsp` … (ikke under `/dav/`) | Security → WAF → Custom rules | på |
| 2 | **Kjente skanneverktøy** blokkeres på user-agent: masscan, zgrab, nikto, sqlmap, nmap, nuclei, wpscan, gobuster, ffuf … (aldri verifiserte roboter som Googlebot) | Custom rules | på |
| 3 | **Land og nettverk**: «managed challenge» for land (`--land CN,RU`) og/eller AS-numre (`--asn 4134`) | Custom rules | **av** |
| 4 | **Grense på innlogging**: for mange forsøk fra samme IP blir blokkert en stund (se under) | Security → WAF → Rate limiting rules | på |
| 5 | **Bot Fight Mode** | Security → Bots | på (`--uten-botkamp` slår av) |
| 6 | **Security Level** `medium` | Security → Settings | `--sikkerhetsniva high` for strengere |
| 7 | **Always Use HTTPS**, **minste TLS 1.2**, **TLS 1.3** | SSL/TLS → Edge Certificates | på |
| 8 | **HSTS** i 180 dager, med underdomener, uten preload, og `nosniff` | SSL/TLS → Edge Certificates | på |

Alle reglene får beskrivelsen `skjold-herding: …`. Neste kjøring bytter ut bare disse. Regler du har laget selv,
blir stående (de legges etter våre).

### Grensen på innlogging og planen din

Stiene som telles: `/api/auth/login`, `/api/login`, `/login`, `/inn`, `/oauth/token`, passkey-innloggingen
(`/api/auth/public/passkey/login`, `/api/auth/passkey/login/verify`), kodebytte (`/api/auth/exchange`,
`/api/auth/public/skjold/exchange`, `/api/auth/skjold/token-exchange`) og Jellyfin-innloggingen
(`/Users/AuthenticateByName`). På Pro og over også `/api/inn/*` og passordet på delte lenker i Drive
(`/api/public/<lenke>/access`), og da bare `POST`.

Hele `/api/auth/*` telles **ikke**: appene spør `/api/auth/device/poll` og QR-statusen hvert 2. sekund mens du logger
inn, og ville blitt stengt ute.

| Plan | Regler | Det skriptet legger inn |
|---|---|---|
| **Free** | 1 regel, bare stien i uttrykket, periode og blokkering 10 s | 5 forsøk per 10 s per IP → blokkert i 10 s |
| **Pro** | 2 regler, metode og funksjoner tillatt, lengre perioder | 10 forsøk per minutt per IP → blokkert i 10 min (eller 1 min hvis planen ikke tillater 10) |
| **Business/Enterprise** | flere | som Pro |

Skriptet leser planen og prøver det beste først, og går ned til det planen tillater. På Free er grensen svak (10 s),
men den stopper raske verktøy som prøver hundrevis av passord i sekundet. Tjenestene har i tillegg sine egne
grenser og utestenging (se docs/SIKKERHET.md).

Free har plass til **én** grense. Har du en egen fra før, feiler steg 4: slett den gamle under Rate limiting rules,
eller la være å kjøre steg 4 (det står bare en advarsel, resten blir lagt inn).

## Lag API-nøkkelen (én gang)

1. Logg inn på [dash.cloudflare.com](https://dash.cloudflare.com) → profilbildet øverst til høyre → **My Profile** →
   **API Tokens** → **Create Token** → **Create Custom Token** → **Get started**.
2. **Token name:** `skjold-herding`.
3. **Permissions** (dette er alt den trenger):

   | | | |
   |---|---|---|
   | Zone | **Zone** | Read |
   | Zone | **Zone WAF** | Edit |
   | Zone | **Zone Settings** | Edit |
   | Zone | **Bot Management** | Edit |

   *Zone WAF* dekker både egne regler og grensene (rate limiting). *Bot Management* trengs bare for Bot Fight Mode;
   uten den legges alt annet inn, og skriptet sier fra.
4. **Zone Resources:** Include → Specific zone → `skjold-lab.com`. (Ikke «All zones».)
5. **Client IP Address Filtering** (valgfritt, anbefalt): bare IP-adressen hjemme.
6. **TTL:** sett en sluttdato, f.eks. om en uke. Du trenger nøkkelen bare når du kjører skriptet.
7. **Continue to summary** → **Create Token** → kopier nøkkelen. Den vises bare én gang. Ikke lagre den i repoet
   eller i en fil på serveren.

## Kjør skriptet

Hvor som helst med `bash`, `curl` og `jq` (Mac, Linux, Unraid-terminalen):

```bash
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/cloudflare/herd.sh

bash herd.sh --dry-run      # 1. se hva som vil skje. Uten nøkkel: bare reglene. Med nøkkel: også hva som finnes
bash herd.sh                # 2. legg det inn. Skriptet spør etter nøkkelen (vises ikke)
```

Nøkkelen kan også komme fra miljøet: `CF_API_TOKEN=… bash herd.sh` (husk at den da havner i shell-historikken;
skriv heller `read -rs CF_API_TOKEN && export CF_API_TOKEN` først).

Valg:

```bash
bash herd.sh --land CN,RU,KP            # managed challenge for disse landene
bash herd.sh --asn 4134,4837            # … eller disse nettverkene
bash herd.sh --sikkerhetsniva high      # strengere Security Level
bash herd.sh --uten-botkamp             # ikke Bot Fight Mode
bash herd.sh --sone eksempel.no         # en annen sone
```

Kjør det på nytt når skriptet blir oppdatert, eller når du vil endre land. Det er trygt å kjøre flere ganger.

## Sjekk at det virker

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://musikk.skjold-lab.com/wp-login.php   # 403
curl -s -o /dev/null -w '%{http_code}\n' https://musikk.skjold-lab.com/.env           # 403
curl -s -o /dev/null -w '%{http_code}\n' -A 'sqlmap/1.7' https://musikk.skjold-lab.com/  # 403
curl -sI https://musikk.skjold-lab.com/ | grep -i strict-transport                      # HSTS-headeren
```

I Cloudflare: **Security → Events** viser alt som stoppes, med regelnavnet.

## Hvis noe slutter å virke

| Symptom | Trolig årsak | Løsning |
|---|---|---|
| En app, Skjold-enheten, Home Assistant eller et skript får 403 eller en «Just a moment»-side | **Bot Fight Mode**. Den kan ikke gjøres unntak for på Free | `bash herd.sh --uten-botkamp` |
| Appene får «challenge» på reise | Landregelen | Kjør uten `--land`/`--asn` (da fjernes den) |
| Innlogging gir 429 eller 403 etter noen forsøk | Grensen på innlogging | Vent 10 s (Free) eller 10 min (Pro). Gjelder bare samme IP |
| En fil under `/.git` eller `*.php` i Drive kan ikke åpnes i nettleseren | Skannerregelen | Bruk WebDAV (`/dav/` er unntatt), eller slå av regelen i Custom rules |
| Noe på et underdomene virker bare på `http://` | HSTS med underdomener | Gi det HTTPS. HSTS huskes av nettleseren i 180 dager, så å slå det av hjelper ikke med en gang |

**Rull tilbake alt:**

```bash
bash herd.sh --angre
```

Det fjerner alle reglene merket `skjold-herding`, og setter Security Level, HTTPS, TLS, HSTS og Bot Fight Mode
tilbake slik de var før første kjøring (lagret i `~/.skjold-herding/<sone>-forrige.json` på maskinen du kjørte fra).
Kjørte du fra en annen maskin, endre innstillingene for hånd. En enkelt regel kan også slås av med bryteren i
Custom rules.

## Uten skriptet (for hånd)

Alt kan legges inn i dashbordet. Kjør `bash herd.sh --dry-run` og kopier uttrykkene (`expression`) inn under
**Security → WAF → Custom rules → Create rule → Edit expression**, med handlingen som står (`block` eller
`managed_challenge`).

## Det Cloudflare ikke kan stoppe

- **Lyrion, SMB og Unraid** er ikke på internett, og skal ikke være det. Cloudflare beskytter bare det som går gjennom
  tunnelene.
- **Tailscale** går utenom Cloudflare. Det sikres med ACL-er: [`../tailscale/acl.hujson`](../tailscale/acl.hujson).
- **Lekket passord eller nøkkel**: grensen bremser gjetting, ikke et passord som er riktig. Bruk passkey eller
  «Logg inn med Skjold», og Cloudflare Access foran det som bare du bruker (som `hjem.`, `stack.` og `backup.`).
