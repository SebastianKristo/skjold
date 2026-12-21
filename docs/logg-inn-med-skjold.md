# «Logg inn med Skjold»-knappen

Én knapp i alle Skjold-appene. Den viser **Skjold-kontomerket**, aldri logoen til tjenesten du står i.
På iOS og Android er gul knappbakgrunn forbeholdt «Logg inn med Skjold». Bruk hvit bakgrunn og mørk tekst på andre fylte hovedknapper i innloggingen, også ved kontosøknad og godkjenning. Tekstlenker kan være gylne.
Knappen betyr «bruk Skjold-kontoen din», og den skal se lik ut i Musikk, Drive, Media og resten.

## Merket

Det felles Skjold-merket: fem avrundede stolper som henger fra en felles topp og danner et skjold.
Stolpene er like brede (22,06), og høydene er 58,82 · 88,24 · 117,65 · 88,24 · 58,82 i en `viewBox` på 169,12 × 117,65.

| Fil (`docs/merke/skjold-konto/`) | Bruk |
|---|---|
| `skjold-konto-merke-mork.svg` + `.png`, `@2x`, `@3x` | På den gylne knappen: alle stolpene `#0B0B0C` |
| `skjold-konto-merke.svg` + `.png`, `@2x`, `@3x` | På mørk bakgrunn: stolpene `#F2F2EE`, den midterste gull `#F0C46A` |
| `skjold-konto-merke-flat.svg` | Én farge (`currentColor`), til menyer og maler |

PNG-ene er 16 pt høye (23 × 16, 46 × 32, 69 × 48). Lag dem på nytt med `node docs/merke/skjold-konto/lag.mjs`.

## Knappen

| | Mobil (iOS, Android, Expo) | Desktop og web |
|---|---|---|
| Høyde | 52 | 44 |
| Form | Kapsel (hjørneradius = høyden / 2) | Kapsel |
| Bredde | Full bredde i skjemaet | Full bredde i skjemaet |
| Merket | 16 høyt | 14 høyt |
| Luft mellom merket og teksten | 10 | 8 |
| Tekst | «Logg inn med Skjold», Sora SemiBold 16 | Sora SemiBold 15 |

Teksten og merket står samlet midt i knappen. Ingen pil, ingen annen ikon.

På web med berøringsskjerm (mobil i nettleseren, Capacitor) gjelder mobilmålene (`@media (pointer: coarse)`).

### Primær (standard)

Når Skjold er hovedvalget på skjermen.

- Bakgrunn: gradient fra `#F0C46A` (øverst til venstre) til `#D9A441` (nederst til høyre)
- Tekst og merket: `#0B0B0C`

### Sekundær

Når en annen knapp er hovedknappen (for eksempel «Logg inn» med passord over).

- Bakgrunn: `#0B0B0C`
- Kant: 1,5 i gull `#D9A441`
- Tekst `#F2F2EE`, merket lyst med gull midtstolpe

### Tilstander

| Tilstand | Slik ser den ut |
|---|---|
| Trykk | Krymper til 98 % og blir 10 % mørkere (primær) eller får 8 % gull over seg (sekundær) |
| Fokus (tastatur) | Gull ring `#F0C46A`, 2 tykk, 3 utenfor kanten |
| Deaktivert | 45 % synlighet, reagerer ikke |
| Laster | En spinner tar plassen til merket (samme farge som teksten), teksten står. Knappen er deaktivert og har `aria-busy` / `busy` |

### Skillet under

Står det et skjema under knappen, kommer skillet «eller med brukernavn og passord» (eller «eller med e-post og passord»):

- 16 luft over og under skillet. På web: står skillet i en beholder med `gap`, sett `--skjold-gap` til den, så trekkes den fra
- En tynn strek (1) på hver side av teksten, i kantfargen til appen
- Teksten i Sora SemiBold 12, dempet farge

## Komponentene

Samme navn og samme mål på hver plattform. Kopiene skal være like; endrer du én, endre alle.

| Plattform | Komponent | Fil |
|---|---|---|
| Expo (React Native og web) | `SkjoldLoginKnapp`, `SkjoldKontoMerke`, `SkjoldEller` | `src/components/SkjoldLoginKnapp.tsx` i `musikk/app`, `bilder/app`, `drive/app`, `kontor/app` (Bilder og Drive: også `RKnapp variant="skjold"` / `"skjold-sekundaer"`) |
| Web (CSS + SVG) | `.skjold-knapp`, `.skjold-knapp--sekundaer`, `.skjold-eller` | Se tabellen under |
| SwiftUI | `SkjoldLoginButton`, `SkjoldAccountMark` | `media/apps/apple/Shared/Screens/OnboardingComponents.swift` |
| Compose | `SkjoldLoginButton`, `SkjoldAccountMark` | `media/apps/android/app/src/main/java/no/skjold/app/screens/auth/SkjoldLoginButton.kt` |

Web-appene har CSS-en i sin egen stilfil, fordi de bygges hver for seg:

| App | Hvor |
|---|---|
| Skjold Drive (web) | `drive/web/src/components/SkjoldLoginKnapp.tsx`, stilen i `src/styles.css` |
| Skjold Media (web) | `media/web/src/components/SkjoldLoginButton.tsx`, stilen i `src/styles/onboarding.css` |
| Skjold Glimt | `skjoldKnapp()` i `glimt/public/app.js`, stilen i `app.css` |
| Skjold Backup | `backup/public/index.html` |
| Skjold Notat | `SkjoldButton` og `SkjoldEller` i `notat/src/Onboarding.jsx`, stilen i `onboarding.css` |
| Skjold Skriv (web, desktop, mobil) | `skriv/apps/web/src/SkjoldLoginKnapp.tsx`, stilen i `src/theme.css` |
| Skjold Drive og Skjold Kontor (desktop, Tauri) | `drive/desktop/src/main.ts` og `kontor/desktop/src/main.ts`, stilen i `stil.css` |

## Hvor knappen ikke brukes

- **Menyer** (som brukermenyen i Skjold Stack) har bare teksten, som de andre menyvalgene.
- **Skjold Cloud selv** (hjem.skjold-lab.com) er innloggingen. Den har ingen «Logg inn med Skjold»-knapp.
- **Skjoldlab-appen** (kalenderen i `lab/`) har «Logg inn med Skjoldlab-appen», som er en annen innlogging.
