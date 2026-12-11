# Skjold – arbeidsregler

Prosjektet: selvhostet medieserver (`server/`), webklient (`web/`), Apple-app (`apps/apple/`),
Android-app (`apps/android/`). API-kontrakt i `docs/API.md`, designspråk i `docs/DESIGN.md`.
Brukeren skriver norsk – svar og UI-tekster på norsk (bokmål).

## Faste regler (bestemt av eieren)

1. **Interaktiv modell skal alltid oppdateres.** Når UI eller funksjoner i en klient endres, oppdater
   `docs/showcase/skjold-apper.html` tilsvarende og publiser den på nytt til samme artifact:
   <https://claude.ai/artifact/Rib9q7aii4MFF32amtfp4i> (publiser med `url` fra en ny samtale).
2. **iPhone, iPad og Apple TV bruker alltid Liquid Glass** (iOS/iPadOS/tvOS 26, bygget med Xcode 26):
   bruk hjelperne i `apps/apple/Shared/Design/Theme.swift` (`skjoldGlass`, `GlassGroup`,
   `skjoldGlassID`, `skjoldBackgroundExtension`, `skjoldSoftScrollEdge`, `GlassIconButton`) for alle nye
   kontroller, med materialer som reserve på eldre OS. Modellen viser disse enhetene med Liquid Glass.
   **Unntak: Mac-appen har ikke Liquid Glass** (eierens beslutning 9.12.2026). Den følger webklienten (`web/`):
   samme design, samme menyer, samme oppsett og webdialogene, med webens flater (fyll + 1 px kant). Hjelperne over
   gir webflaten på macOS. Se «Mac-appen» i `docs/DESIGN.md`; modellen viser Mac uten glass.
3. **Oppsett/innlogging følger samme mal på alle klienter:** svart bakgrunn med pustende glød øverst
   (indigo venstre, Skjold-gul høyre; varmere på innlogging), Skjold-logo øverst til venstre, stor tung
   tittel og skjema nederst, felt med ikon foran, rød ramme + rød feillinje med ⓘ-ikon, «Avanserte valg»
   (protokoll Auto/HTTPS/HTTP + port, Auto = HTTPS → HTTP → port 7979), hvit kapselknapp, rund
   tilbakeknapp og serverbrikke på innlogging, «Glemt passordet? Spør administratoren av serveren.»
   Komponentene ligger i `apps/apple/Shared/Screens/OnboardingComponents.swift`.
   **Unntak: Android (telefon og nettbrett) følger den felles radar-stilen for Skjold-appene på Android** (eierens
   beslutning 09.12.2026, samme stil som Skjold Musikk og Skjold Drive): Skjold-merket i pulserende sirkler øverst, stor
   tittel («Finn serveren din» / «Logg inn»), synlig adressefelt med «Avanserte valg» (protokoll og port), serverbrikke med
   adresse og «Bytt», «Logg inn med Skjold» først og så brukernavn og passord, Skjold-gull som aksent. Komponentene ligger i
   `apps/android/app/src/main/java/no/skjold/app/screens/auth/Radar.kt`. Apple-klientene og Android TV følger malen over.
4. Ta inspirasjon fra Plex, Jellyfin og Silo, men aldri kopier logoer, navn eller grafikk.
5. **Felles Skjold-merkevare** (bestemt 29.11.2026): bruk merket, fargene og skriftene i `brand/` (Sora + IBM Plex Mono,
   Skjold-gull `#D9A441`/`#F0C46A`, bakgrunn `#0B0B0C`). Produktnavn «Skjold Media» (ordmerke SKJOLD i Sora SemiBold).
6. **Web = Plex-oppsett med Silo-stil:** struktur og oppsett som Plex Web (toppfelt med meny, logo, tilbake, bred søkekapsel
   og ikoner til høyre; enkelt sidepanel Hjem/Filmer/Serier/Nedlastinger/Mer; biblioteksider med «Anbefalt / Bibliotek /
   Kategorier»; plakatrader med piler), men visuell stil fra Silo (mørkere flater, avrundede kort, kvalitetsmerker som piller,
   myk typografi) i Skjold-merkevaren.
7. **Jellyfin er motoren** (bestemt 29.11.2026): bruk Jellyfin under panseret for skanning, metadata, omslag, matching,
   transkoding, trickplay og plugins. Skjold eier API-et, brukere, innlogging, design og ekstrafunksjoner.
8. **Innlogging:** passord, passkey, kode/QR («Koble til en enhet») og «Logg inn med Skjold» (OIDC mot Skjold-hjem,
   https://hjem.skjold-lab.com – bestilt hos Skjold-app-økten i pult-forsterker; knappen er skjult til OIDC finnes).
9. **Felles repo:** medieserveren ligger i `skjold`-repoet som `media/` (flyttet 30.11.2026). Følg også `CLAUDE.md` på toppnivå.
   Apple: team `23A28PYU2U`, bundle-ID-er `no.kristo.skjold.media.*` (no.kristo.skjold er Skjold-appen).
10. **Android (telefon og nettbrett) er lik iOS-appen** (eierens beslutning 11.12.2026): skjermene, spilleren, oppsettet
   (layout) og designet skal være nøyaktig som på iPhone (telefon) og iPad (nettbrett), men navigasjonslinjen, menyene,
   arkene, dialogene og knappene bruker **Material 3 Expressive** (`MaterialExpressiveTheme` i `ui/theme/Theme.kt`,
   `ShortNavigationBar`/`WideNavigationRail`, ekspressive menyer og former) i Skjold-fargene i stedet for Liquid Glass.
   Når iOS-appen endres, skal Android følge etter. Innloggingen følger fortsatt radar-stilen (regel 3). Android TV er uendret.

## Kommandoer
- Server: `cd server && npm test` og `npm run typecheck`
- Web: `cd web && npm run build`
- Docker-image bygges av `.github/workflows/docker.yml` i skjold-repoet → `ghcr.io/sebastiankristo/skjold/media`
