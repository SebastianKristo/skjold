# Widgets

Skjold Musikk har to widgets:

- **Spilles nå** – omslag, tittel og artist. Hjem-skjerm (liten og medium), låseskjerm og Mac.
  Android/Samsung: med pause/spill-knapp.
- **Hør på nytt** – albumene du har hørt på sist. Trykk åpner albumet i appen.

Appen oppdaterer widgetene selv når sangen eller pausen endrer seg.

## iPhone, iPad og Mac

Widget-målet `SkjoldWidget` ligger ferdig i Xcode-prosjektet (`app/ios/SkjoldWidget`). Én gang i Xcode:

1. Velg målet **SkjoldWidget** → **Signing & Capabilities** → velg samme **Team** som for SkjoldKlang.
2. Under **App Groups** (på både SkjoldKlang og SkjoldWidget): huk av `group.no.kristo.skjold.musikk` (før 30.11.2026: `group.no.kristo.skjoldklang`)
   (trykk ↻ hvis den ikke finnes ennå, så lager Xcode den hos Apple).
3. Bygg og kjør appen som vanlig.
4. Commit og push `musikk/app/ios` i skjold-repoet etterpå, så Team-valget blir med:
   `cd ~/Developer/skjold && git add musikk/app/ios && git commit -m "Signering for widget" && git push`

Legg til widgeten: hold inne på Hjem-skjermen → Rediger → Legg til widget → Skjold Musikk.
Låseskjermen: hold inne på låseskjermen → Tilpass → Låseskjerm → widgetfeltet.
Mac (iPad-appen på Apple Silicon): Varslingssenteret → Rediger widgets.
Widgetene fylles når du har spilt noe i appen etter oppdateringen.

## Android og Samsung

Widgetene er med i Android-appen automatisk (react-native-android-widget, satt opp i `app.config.ts`).
Når Android-appen bygges, ligger de under «Widgets» → Skjold Musikk.
