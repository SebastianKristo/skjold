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
