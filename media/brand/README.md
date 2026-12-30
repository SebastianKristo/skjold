# Skjold-merkevaren (felles for alle Skjold-produkter)

Kopiert fra `skjold/design/merke/` i Skjold-appens repo (pult-forsterker). Kilden er der – oppdater herfra ved endringer.

* **Merket:** fem stolper som henger fra en felles topp og danner et skjold; den midterste er alltid gull. Ikke strekk, roter,
  legg skygge på eller bytt farge på deler av merket. Luft rundt: minst to stolpebredder. Minste høyde 16 px.
* **Ordmerke:** SKJOLD i Sora SemiBold (+ produktnavn i Sora Light, f.eks. «SKJOLD MEDIA»).
* **Farger:** gull `#D9A441` / lys gull `#F0C46A`, lys `#F2F2EE`, khaki `#D8CFB4`, mørk `#151516`, bakgrunn `#0B0B0C`,
  kort `#141415`, dempet `#8B8B86`, grønn `#6FCF7F`, rød `#E8564A`.
* **Skrift:** Sora (300/400/600) til tekst og titler, IBM Plex Mono (400/500) til små etiketter og tall. SIL Open Font License.

`fonts/ttf` brukes i Apple- og Android-appene, `fonts/woff2` på web.
© Sebastian Kristo Jemtland. Skjold og Skjold Lab-logoen er beskyttet.

## Skjold Media-ikonet

Skjold Media har eget appikon ved siden av Skjold-merket (merket brukes fortsatt øverst til venstre på oppsett og innlogging).
Alle filene ligger i `appikon/` (SVG + 1024-PNG, `-full` = kvadratisk uten gjennomsiktighet, `-avrundet` = avrundede hjørner,
`-merke` = bare merket uten bakgrunn).

| Nr. | Navn | Hva |
|---|---|---|
| 1 | **Vifte** (standard) | Fem blanke play-trekanter i vifte (gul → oransje → rosa → lilla → hvit) på dyp lilla `#3a0ca3` → `#240572` |
| 5 | Stor og liten | Oransje play foran en mindre blå play, på marineblå `#14213d` |
| 6 | Skjermstabel | Tre stablede skjermer (mørk blå, rosa, gul) med play på den fremste, på petrol `#118ab2` |

Brukeren velger ikon i Innstillinger → Appikon på iPhone, iPad, Mac og Android. Apple TV, Android TV og web bruker alltid «Vifte».

Alle ikonene (web, Apple, Android, Unraid og produktsidene) lages fra samme kilde:

    node media/brand/lag-ikoner.mjs

Skriptet trenger Playwright med Chromium. Endre tegningen i skriptet, ikke PNG-ene.

Etter felles generering av hvite ikoner kjøres `node media/brand/lag-ikoner.mjs --apple-standard` for å gjenopprette lilla Vifte på iPhone, iPad og Mac. Dette berører ingen av de to alternative ikonene eller den monokrome varianten for fargetoning.
