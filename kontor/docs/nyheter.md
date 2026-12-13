# «Hva er nytt» i Skjold Kontor

Et ark som forteller om nyheter etter en oppdatering, i Kontor-appen og i Kontor (Dokument, Regneark, Presentasjon)
for Mac og Windows. Oppførsel, utseende og verdier er de samme som i Skjold Drive: se `drive/docs/nyheter.md`.

| Klient | Lista | Arket | «Hva er nytt» | Lagret i |
|---|---|---|---|---|
| App (`kontor/app`) | `src/nyheter.ts` | `src/components/NyheterArk.tsx` (samme fil som i Drive-appen) | Meg › Om | JSON-fila `nyheter-sett` |
| Mac og Windows (`kontor/desktop`) | `src/nyheter.ts` (`desktop`) | `drive/web/src/nyheter/ark.ts` | «Nytt» nederst i startvinduet | localStorage `skjold-kontor:nyheter-sett` |

- Vises én gang etter en oppdatering, aldri på en ny installasjon eller under innlogging (var du logget inn da appen
  startet, er det en oppdatering).
- I appen vises arket bare på fanene, ikke i et dokument. På Mac og Windows vises det over startvinduet.
- Logikken og tegningene i appen deles med Drive-appen (`drive/app/src/core/nyheter.ts`, `nyhetstegninger.ts`).
  Programmet for Mac og Windows bruker arket, logikken og tegningene i `drive/web/src/nyheter/`.
- Samme id i begge listene når en nyhet gjelder begge.
