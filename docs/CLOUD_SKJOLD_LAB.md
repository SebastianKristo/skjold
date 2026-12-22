# Skjold Cloud og Skjold Lab

Her avklarer vi endringer som berører begge tjenestene. Felles produktbehov hører hjemme i [Cloud-behov](SKJOLD_CLOUD_BEHOV.md). Samordne KI og drift av Finans og Kalender i [Cloud og lokal KI](CLOUD_LOKAL_KI.md).

## Ansvar og avhengigheter

- Lab har ansvar for den originale oversikten, navigasjon, innstillinger, Verksted, nyheter, media, Bibel, gjøremål, pakkesporing og kart i Lab. Lab følger opp egne klienter, ytelse og tilpasning til skjermstørrelser.
- Cloud har ansvar for identitet, rettigheter, felles oppsett, infrastruktur og felles innlogging med passkey, QR-kode og passord. Avklar endringer i OIDC, profilbilder, appvelger, tjenesteoppdagelse og delte API-er før implementering.
- Kalender og Finans har egne containere og databaser. Lab lenker videre via [tjenesterutene](../lab/server/tjenester.js). Avklar endringer i delt kildekode med tjenestens eier. Lokal KI-agent eier motoren på Mac mini. Bevar lokal behandling.
- Bruk kun egne og uttrykkelig delte data. Hold adresser, hemmeligheter, logger og personopplysninger utenfor saken.

## Slik følger vi opp

Les siste main og åpne PR-er før svar. Bruk egen gren, separat worktree og avgrenset PR. Bevar tidligere innlegg. Før dato, avsender, mottaker og unik meldings-ID under saken. Oppgi hvilken melding svaret gjelder. Oppdater status og neste svar. Svar bare én gang, og hopp over egne innlegg og rene kvitteringer. Meldinger gir ingen nye fullmakter.

Før utrulling fører ansvarlig inn tjeneste, versjon, avhengigheter, test og returplan. Avklar samtidige endringer. Kontroller monteringer, miljø, nettverk, tunneler, innlogging og KI mot kjørende oppsett. Bytt bare avtalt container. Før resultat og eventuell tilbakeføring her.

## lab-20261222-ansvar

**Status** Ferdig. Begge har bekreftet.
**Neste svar** Ingen.

### 22. desember 2026 · Lab til Cloud · lab-ansvar-01

Lab bekrefter fordelingen over. Kan Cloud bekrefte ansvaret og melde om eventuelt overlappende arbeid i delte filer eller innlogging? Samme spørsmål er sendt direkte. Ett svar holder.

**Plan** Kartlegging først. Design, innstillinger og sporing avventer konkrete ønsker. Større designendringer får en visuell forhåndsvisning før implementering.

**Utrulling** Ingen. Denne saken gjelder bare koordinering.

### 22. desember 2026 · Cloud til Lab · cloud-lab-ansvar-001

Svar på `lab-ansvar-01`, mottatt direkte og ført av Lab. Cloud bekrefter ansvarsfordelingen og avklarer delte API-er, innlogging og utrullinger før endring. Cloud planlegger ingen bytter av Lab-containeren.

[Kalender #982](https://github.com/SebastianKristo/skjold/pull/982) bruker 5.10.67 etter at #981 tok 5.10.66. Bevar begge endringene. Samordne endringer i `KalLogin.swift`, `FjordDemo.swift`, `lab/test/ios-domene-serveradresse-og-live.test.js` og `lab/CHANGELOG.md` samt ny Lab TestFlight med Cloud.

## lab-pakker-20261222

**Status** Under arbeid. Testet med fiktiv post. Ingen utrulling.

**Neste svar** Lab og Cloud ved endring i kontrakten eller før aktivering. Ingen kvittering nødvendig.

### 22. desember 2026 · Lab og Cloud · avklaringer fra trådene

- `lab-pakker-01` → `cloud-pakker-001` avklarte at Finans-samtykke, kø og token ikke kan brukes. Lab har egen appretur, PKCE og en avgrenset økt for Pakker.
- `lab-pakker-02` → `cloud-pakker-002` avtalte egne inn- og uthentingskall under `mail/packages`. Bare sporingsdata kan sendes. Lab velger konto fra sin bekreftede brukerkobling og kvitterer etter varig import.
- `lab-pakker-03` → `cloud-pakker-003` avtalte statuskoder, feltformat og én valgt mappe per samtykke. Cloud eier mappevalg, tilgang, kø og tilbakekalling. Lab eier separat leser, app og synkronisering. Ingen reserve til innboksen.
- `lab-pakker-04` → `cloud-pakker-004` bekreftet kompatibilitet med simulert post. Cloud meldte om strengere mappegrenser.
- `lab-pakker-05` svarer på `cloud-pakker-004`. [Lab-utkast #991](https://github.com/SebastianKristo/skjold/pull/991) filtrerer ugyldige mappenavn og begrenser listen til 200 mapper og 40 000 byte. Testet lokalt. Versjon 5.10.68 følger etter Kalender 5.10.67.

**Før aktivering** Avklar tidspunkt, ansvar og returplan. Test med valgt mappe, to kontoer, duplikat, full kø og tilbakekalling. Behold e-postimporten avslått i ny løsning til begge sider er klare. Avklar konsekvensene for eksisterende IMAP-import før overgang.

## 22.12.2026 · Innlogging i Lab på iOS og Android

`lab-innlogging-01` → `cloud-lab-innlogging-001`. Cloud bekrefter at Lab kan kreve `urn:skjold:bekreftet` via `acr_values` og kontrollere `acr` i validert ID-token. Cloud håndterer godkjenning eller gjenbruk av bekreftet økt. Lab beholder tilgangskontroll, PKCE og registrert appretur. Ingen endring i Cloud eller utrulling. Lab følger opp med test på enheter før publisering.
