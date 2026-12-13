# «Hva er nytt» i Skjold Torget

Et ark som forteller om nyheter én gang etter en oppdatering. Samme oppførsel og utseende som i Skjold Notat og de
andre Skjold-appene.

- Lista: `android/app/src/main/java/no/kristo/skjold/butikk/nyheter/HvaErNytt.kt` (øverst står hvordan du legger til en nyhet).
- Arket: `ui/HvaErNyttArk.kt`. Det vises fra `MainActivity`.
- Vises én gang etter en oppdatering. Ny installasjon (`firstInstallTime` = `lastUpdateTime`): alt regnes som sett.
- «Sett» lagres per id i `SharedPreferences` (`hva_er_nytt` → `sett`).
- Hele lista: «Hva er nytt» nederst på hovedskjermen, under versjonen.

| Verdi | Token | Brukes til |
|---|---|---|
| Mørk flate | `Farge.Bakgrunn`, `Farge.Flate`, `Farge.Tekst` | Bakgrunnen og arket |
| Gull | `Farge.GullLys`, `Farge.Gull` | Bildet øverst og knappen |
| Skrift | Sora | Alt |
| Inn | `Bevegelse.LANG` med `Bevegelse.Inn` | Arket glir opp (telefon) eller vokser fra `Bevegelse.SKALA_INN` (nettbrett) |
| Ut | `Bevegelse.MIDDELS` med `Bevegelse.Ut` | Arket lukkes |
| Bla | `Bevegelse.MIDDELS` | Neste og forrige side |
| Slipp | `Bevegelse.fjaer()` | Tilbake på plass etter dra |
| Trykk | `Bevegelse.TRYKK` | Knappen, med et lite rykk |

Bla sideveis med fingeren (motstand i endene) eller «Neste». Dra ned for å lukke på telefon. Tilbake lukker arket.
Med «Fjern animasjoner» blir det bare korte toninger.
