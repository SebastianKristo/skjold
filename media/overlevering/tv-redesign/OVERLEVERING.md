# Overlevering: TV-redesign, runde 2

Gren og siste commit: [chatgpt/media-tv-redesign](https://github.com/SebastianKristo/skjold/commits/chatgpt/media-tv-redesign), «Apple TV: Stabiliser fokus på Hjem og avbryt gamle menyvalg». Utgangspunkt `05ba2662af84`.
Dato: 26.12.2026

## Hva som er endret

Sebastian har prioritert Siri Remote på Apple TV før videre designarbeid. Silo Apple er studert som referanse for naturlig navigasjon mellom rader og skille mellom tittel og bilde. Koden er skrevet for Skjolds egne modeller og fokusområder. Ingen kildekode, grafikk eller avhengigheter er hentet inn fra Silo. Lisensen er uendret.

## Endrede filer

- `media/apps/apple/Shared/Screens/TVHome.swift` – Hjem og Anbefalt i Filmer og Serier. Omtalen ruller sammen med radene. Tidligere endret listen høyde med 470 punkt under et sveip. Lagre rad og kort med ID og posisjon. Vent 120 ms med bildebytte ved blaing og avbryt utdaterte oppgaver.
- `media/apps/apple/Shared/Screens/TVScreens.swift` – TVShelfRow kan foreslå kortet som sist hadde fokus. Andre rader beholder tidligere standardvalg.
- `media/apps/apple/Shared/Screens/TVNavigation.swift` – avbryt ventende fokusflytting i reservemenyen på tvOS 17 når brukeren går videre.
- `media/docs/showcase/skjold-apper.html` – modellen for Apple TV husker rad og tittel ved retur og utsetter bildebytte under raske sveip.
- `media/CHANGELOG.md` og denne overleveringen – oppdatert for runde 2.

Alle tre Swift-filene ligger under Shared, men er i sin helhet avgrenset med `#if os(tvOS)`. Ingen DELT endring for andre klienter.

## Endret oppførsel

tvOS velger fortsatt retning og neste kort. Ved oppdatering av radene foretrekkes samme tittel i samme rad. Hvis tittelen er borte, foreslås kortet på samme plass eller det siste i raden. Dette er et ønske til fokusmotoren, uten tvunget fokusflytting ved lasting. Når fokus går opp igjen til første rad, rulles omtalen frem. På tvOS 18 og nyere er systemets sidemeny uendret. Avspilling og Tilbake i spilleren er urørt.

## Hvordan det er prøvd

- Swift 6.1.2 på Linux. `swiftc -frontend -parse -target arm64-apple-tvos17.0 TVHome.swift TVScreens.swift TVNavigation.swift` godkjente syntaksen.
- `swiftc -module-cache-path /tmp/tv-cache /tmp/focus.swift -o /tmp/focus && /tmp/focus` besto 11 kontroller. Isolerte TVShelfPosition med nøkkelmetoden fra TVRowModel og en minimal ItemSummary. Prøvde omordning, samme tittel i flere rader, sletting, tom liste og ugyldige nøkler.
- `python /tmp/checkshow.py` prøvde modellen i Chromium med Playwright. Hjem → høyre → detalj → Hjem ga samme kort m2 på indeks 4. Testfilene ble laget midlertidig i arbeidsmiljøet.

## Ikke prøvd

Ingen lokal Xcode-bygging, typekontroll mot tvOS SDK, simulator, fysisk Apple TV eller Siri Remote. Repoets øvrige testsuiter er ikke kjørt lokalt. Modellen er oppdatert i grenen. Ingen publisering til Claude, fletting eller utrulling.

## Kjente feil og åpne spørsmål

Fokus på kort langt utenfor det synlige området må verifiseres med tvOS sin lazy-lasting. Hjem deler Anbefalt-visning med Filmer og Serier. Prøv alle tre. Skissene i FORSLAG.md beskriver fortsatt utforming til vurdering.

## Det Claude bør se særlig på

1. Sveip raskt fra rad én til tre og tilbake. Kontroller at hvert sveip gir én naturlig bevegelse og at omtalen kommer tilbake.
2. Åpne et kort langt ute i en rad. Gå tilbake. Gjenta med en episode som forsvinner fra Fortsett å se etter avspilling.
3. På tvOS 17, gå høyre fra menyen og umiddelbart tilbake til en annen menyrad. Vent ett sekund. Den gamle oppgaven skal ikke flytte fokus. Test også ved treg lasting.
4. Prøv venstre, høyre og Tilbake på tvOS 18 og 26, med og uten redusert bevegelse. Kontroller at avspilling og kontekstmeny fortsatt åpnes med vanlige fjernkontrollhandlinger.

---

# Overlevering: TV-redesign, runde 1

Gren og siste commit: `chatgpt/media-tv-redesign`, se [siste commit på grenen](https://github.com/SebastianKristo/skjold/commits/chatgpt/media-tv-redesign). Kartlagt fra `452b226129e6`.
Dato: 26.12.2026

## Hva som er endret

Bare forslag. Skjermkart og beskrivelser per skjerm står i FORSLAG.md. Stopp før bygging til Sebastian har godkjent.

## Endrede filer

Under `media/overlevering/tv-redesign/` ligger følgende filer.

- FORSLAG.md – skjermkart, fokus, bevegelse og to forslag til Media-panelet på nett.
- bilder/valg.svg – hjem, bibliotek, film og serie.
- bilder/finn.svg – søk, favoritter, For deg og person.
- bilder/tid.svg – kalender, direkte-TV, guide og opptak.
- bilder/visning.svg – spillere og Se sammen.
- bilder/konto.svg – tilkobling, innlogging, profil og innstillinger.
- bilder/varianter.svg – første konto, neste episode og nettpaneler.
- OVERLEVERING.md – kontrollgrunnlag for Claude.

I tillegg har `media/CHANGELOG.md` én linje etter regel 11 i `media/CLAUDE.md`. Ingen delt kode er endret.

## Endret oppførsel

Ingen. Ingen versjonsendring eller publisering. Modellen er uendret siden ingen klient er endret.

## Hvordan det er prøvd

- Lest kildekode via GitHub. Sammenholdt TvApp og TvMainScreen med TVNavigation og skjermene de åpner.
- Kjørt `inkscape FIL.svg -w 980 -o UT.png` for seks ark og kontrollert montasjen visuelt. Rettet klipping av plakatene. Inkscape brukte standardinnstillinger fordi profilmappen var skrivebeskyttet.
- Kontrollert SVG-struktur, interne referanser og bildelenker med Python og ElementTree. Seks ark med fire ruter hver.

## Ikke prøvd

Ingen bygg, emulator, fysisk TV eller fjernkontroll. Ingen skjermbilder. Repoets testmapper var ikke sjekket ut lokalt. Testene i rotreglene, serverens tester og nettbygget er ikke kjørt.

## Kjente feil og åpne spørsmål

Skriftmål og kontrast må prøves med Sora og reell bakgrunnskunst. Nettpanel A eller B avventer valg. Skissene viser et utsnitt av handlingene. Sjekk faktisk tilgang per rolle før bygging.

## Det Claude bør se særlig på

Kontroller retur etter at en episode forsvinner fra Fortsett å se, raske retningsbytter med treg bildelasting, lang norsk tekst, redusert bevegelse og trygg sone. Prøv tvOS 17 og nyere sidemenyer hver for seg. Android har navnerom no.skjold.tv og egen applikasjons-ID no.kristo.skjold.media.tv. Behold begge.
