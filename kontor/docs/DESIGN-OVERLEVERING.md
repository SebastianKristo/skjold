# Skriveflaten i Skjold Kontor: slik er den bygd, og hva som ikke må endres

For den som arbeider videre med designet (menneske eller KI). Gjelder Dokument, Regneark og Presentasjon, på nett, i
programmene for Mac og Windows og i appene. Skrevet 26. desember 2026.

## Lagene

| Lag | Filer | Merk |
|---|---|---|
| Motoren | `collabora/code:26.04.6.2.1` i `Dockerfile` | Skal ikke byttes, bygges om eller få sikkerhetsfilteret (seccomp) slått av |
| Verktøylinja på nett | `tema/linje.js` | Én linje per fane: `hjem()`, `settInn()` og `FLERE`. Menyene bygges av `liste`, `fargeknapp`, `skriftmeny` og `stilmeny` |
| Ikoner på nett | `tema/ikoner.js`, `EGNE` i `tema/linje.js` | Nett: Fluent UI System Icons (MIT, lisensen står i filen) for nettutgaven, egne strektegninger i Mac- og Windows-programmene |
| Toppfelt, statuslinje og broen til appen | `tema/branding.js` | Se kontraktene under |
| Farger og mål på nett | `tema/skjold.css` | Fargene ligger som `--sl-*`, lys og mørk hver for seg |
| Arkene i appen | `app/src/redigering/` | `Ark.tsx`, `arkdeler.tsx`, `ArkRegneark.tsx`, `ArkPresentasjon.tsx`, `Formatlinje.tsx`, `Bunnkapsel.tsx` |
| Hva knappene gjør i appen | `app/src/logikk/redigering.ts` | Ren TypeScript, dekket av `app/tests/redigering.test.ts` |

`Dockerfile` setter sammen `ikoner.js`, `linje.js` og `branding.js`, i den rekkefølgen. Faner uten egen linje
(Utforming og Overgang i Presentasjon, tabell- og diagramutforming) viser motorens eget bånd, og «Vis alle verktøyene»
viser det overalt.

## Designregler

- Skriftene i appene og på Mac og Windows er Sora og IBM Plex Mono, med Skjold-gull som aksent. Nettutgaven bruker programfargene (blå, grønn, oransje) og systemskrift, slik Sebastian bestilte 26. desember 2026. iPhone bruker blå, grønn og gull. Alt må virke i lyst og mørkt tema.
- Vi tar med oppsett og brukervennlighet fra andre kontorprogrammer, ikke logoer, navn, ikoner, farger eller grafikk
  (se `VALG.md`).
- All tekst brukeren ser, er på bokmål. Knapper med bare ikon har `aria-label` eller `accessibilityLabel`.
- Trykkflater i appen er minst 44 punkt høye.

## Feller

- Motoren tillater ikke `<style>` eller `style="…"` lagt til fra skript. Skriv stiler i `skjold.css`, eller sett
  `el.style.x` direkte.
- Motorens knappestiler er svært spesifikke. Reglene for linja starter derfor med `html:is(:root, #sl)`.
- Motoren leser temafilene ved oppstart. Start containeren på nytt etter en endring.
- WOFF2-filer under cirka 8 kB mister siste byte når motoren sender dem. Bruk TTF for små skriftfiler.
- `skriftprover/` i appen og `tema/fonter/visning/` er bare utdrag til menyene, ikke skriftene i dokumentet.

## Kontrakter som ikke må endres

Disse holder Kontor koblet til Skjold OS, Drive og Skjold Cloud:

1. **Drive (WOPI):** `../drive/server/src/kontor/`, rammen `kontor-ramme`, og `DRIVE_INTERN`, `DRIVE_ADRESSE` og
   `KONTOR_ADRESSE` i `docker-compose.yml` og `start.sh`.
2. **Skjold Cloud:** `SKJOLD_CLOUD_KEY`, `SKJOLD_CLOUD_URL` og `sky.sh`.
3. **Skjold OS (innlogging og paring):** `app/src/skjoldLogin.ts`, `app/src/skjoldApper.ts`, `app/src/api.ts`,
   `app/src/logikk/innlogging.ts`, `app/src/logikk/tillit.ts`, `app/src/innlogging/` og `../sdk/`.
4. **Appen og motoren:** `app/src/logikk/bro.ts`, nettleser-id-en `SkjoldKontorApp/<app>`, klassen `skjold-app`, og
   meldingene `Skjold_App`, `Skjold_App_Klar`, `Skjold_Status`, `Skjold_Zoom`, `Skjold_Deler`, `Skjold_Miniatyr` og
   `Skjold_Celle`.
5. **Programmene for Mac og Windows:** `window.__skjoldSkrivebord` og klassen `skjold-skrivebord`.
6. **UNO-kommandoene** (`.uno:…`) knappene sender. Knapper kan flyttes og tegnes på nytt, men kommandoen følger med.

## Kontroll før noe leveres

```sh
cd mobil-start/kontor/app && npm ci && npx tsc --noEmit && npx vitest run
node --check ../tema/linje.js && node --check ../tema/branding.js && node --check ../tema/ikoner.js
cd .. && docker build -t skjold-kontor:prove .
```

Åpne så en .docx, .xlsx og .pptx gjennom Drive, endre noe med knappene, lagre og åpne på nytt.

## Endringslogg

Før endringene inn i `docs/DESIGN-ENDRINGER.md`: dato, hva som er endret og hvorfor, filene, hva som er testet, hva som
ikke er testet, og om noe i «Kontrakter» er berørt.
