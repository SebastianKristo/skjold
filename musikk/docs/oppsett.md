# Oppsett med ett skript

`deploy/skjold-oppsett.sh` setter opp Skjold Musikk og Hytte på en Proxmox-vert. Det spør om det som trengs,
sjekker svarene (lengde, dobbelt innlimte nøkler, at passord virker) og husker dem i `/root/.skjold-oppsett`
(bare lesbar for root). Skriptet kan kjøres på nytt så mange ganger du vil.

## Starte skriptet

Skjold Musikk ligger i repoet [skjold](https://github.com/SebastianKristo/skjold), i mappa `musikk/`. Repoet er
offentlig, så skriptet og koden hentes uten GitHub-token. Kjør i **Shell på Proxmox-verten**:

```bash
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/musikk/deploy/skjold-oppsett.sh -o /root/skjold-oppsett.sh
chmod +x /root/skjold-oppsett.sh && /root/skjold-oppsett.sh
```

Koden legges i `/opt/skjold/musikk` i containeren (bare mappa `musikk/` hentes). Har et sted en eldre installasjon i
`/opt/skjold-klang` (fra repoet `skjold-klang`), bruker skriptet den, men den får ikke flere oppdateringer. Se
[proxmox.md](proxmox.md#flytte-en-eldre-installasjon).

Senere holder det med `/root/skjold-oppsett.sh`.

## Menyen

| Valg | Hva det gjør |
|---|---|
| **1 Hovedserver (hjem)** | Tailscale i Skjold-containeren, klyngenøkkel, steder og tunnel-token i `.env`, bygger og starter, venter til den er leder |
| **2 Reserveserver (hytte)** | Lager en ny Docker-container, kobler til musikkmappa, Tailscale, henter koden, skriver `.env`, starter Skjold + Navidrome + tunnel, lager Navidrome-brukeren og sjekker innloggingen, kobler Hytte til |
| **3 Hytte** | Finner Hytte du har (eller lager en ny), oppdaterer den, setter opp speiling av musikken og viser kommandoen som gir Hytte tilgang til musikken hjemme |
| **4 Oppdater alt** | `git pull` og ny bygging for alle Skjold-containere, og oppdatering av Hytte, på denne verten |
| **5 Status** | Hvem leder, om tunnelen er koblet til, og hvordan speilingen går |

## Ny hytte, fra start

1. **Cloudflare (én gang for alle stedene):** Tunnels → `skjold-musikk` finnes allerede. Tokenet finner du der
   (Overview → «Add a replica» viser det). Ruten `musikk.skjold-lab.com → http://klang:4747` er satt opp.
2. **På hytta:** kjør skriptet og velg **3** (Hytte og speiling). Kjør kommandoen det viser på Proxmox hjemme.
3. Kjør skriptet igjen og velg **2** (reserveserver). Svar med navnet på stedet (f.eks. `toten`), og la «Steder»
   inneholde alle: `hjem=100.64.0.10,stromstad=100.64.0.20,toten=<ny IP>`.
4. **Hjemme:** kjør skriptet og velg **1**, med den samme lista over steder. Gjør det samme på de andre hyttene
   (valg 2), så alle kjenner alle.

## Det du trenger for hånden

- Klyngenøkkelen (64 tegn – skriptet kan lage en ny første gang)
- Tunnel-tokenet for `skjold-musikk`
- Navidrome-brukernavn og -passord (samme som hjemme)
- Tailscale-innlogging (skriptet viser en lenke; eller sett `TS_AUTHKEY=tskey-…` foran kommandoen)

## Oppdateringer

Skriptet slår på automatisk oppdatering på hvert sted: de følger GitHub og er like innen 5 minutter etter
at du har pushet eller oppdatert ett av dem. Se [reserve-servere.md](reserve-servere.md#oppdatering-alle-stedene-følger-github).

## Hvis noe går galt

- Alt skriptet gjør, står med ✓ eller ! underveis. En ! forteller hva som er galt og hva du gjør.
- Valg **5 Status** viser hvem som leder, tunnelen og speilingen.
- Detaljer om hvordan reserve-serverne virker: [reserve-servere.md](reserve-servere.md).
