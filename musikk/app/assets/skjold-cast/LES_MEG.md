# Skjold Cast-ikonet

Knappen som lar brukeren spille musikken på en Skjold-enhet, på samme sted som Chromecast- og AirPlay-knappen i en musikkapp (verktøylinjen i spilleren, ved siden av de andre knappene).

![Oversikt](oversikt.png)

## Tilstandene

| Tilstand | Når | Fil |
|---|---|---|
| **Av** | Ingen Skjold valgt. Omriss i samme farge som de andre knappene | `skjold-cast` |
| **Kobler til** | Mens appen kobler til enheten. Buene blinker etter tur | `svg/skjold-cast-kobler.svg` (eller animer selv, se under) |
| **Koblet** | Musikken spilles på en Skjold. Gullfylt skjold | `skjold-cast-koblet` |

Vis knappen bare når appen har funnet minst én Skjold på nettet (Bonjour/mDNS: `_skjold._tcp`), slik Chromecast-knappen bare vises når det finnes en Chromecast.

## Slik virker knappen

1. Brukeren trykker på knappen (tilstand **av**).
2. Vis en liste over Skjold-enhetene på nettet, med navn (f.eks. «Stue + Kjøkken») og et merke foran den som spiller nå.
3. Brukeren velger en enhet → vis **kobler til** til enheten svarer.
4. Når den svarer → vis **koblet**. Trykk på knappen igjen for å velge en annen enhet eller «Denne telefonen» (koble fra).

## Størrelse

Tegnet på et 24 × 24-rutenett med 1,7 strek. Bruk det i 24 pt/dp/px (samme som de andre ikonene i verktøylinjen). Det leses godt ned til 16. Trykkflaten bør være minst 44 × 44 pt (iOS) / 48 × 48 dp (Android).

## iOS (SwiftUI / UIKit)

Dra `ios/SkjoldCast.xcassets` inn i Xcode-prosjektet (eller dra de to `.imageset`-mappene inn i ditt eget `Assets.xcassets`). Bildene er vektor (SVG) og skaleres skarpt.

- `skjold-cast` er en **mal**: den får fargen du gir den.
- `skjold-cast-koblet` beholder gullfargen.

```swift
Button { visEnhetsliste = true } label: {
    Image(koblet ? "skjold-cast-koblet" : "skjold-cast")
        .renderingMode(koblet ? .original : .template)
        .resizable().frame(width: 24, height: 24)
        .foregroundStyle(.primary)
        .opacity(kobler ? 0.5 : 1)          // enkel «kobler til»
        .animation(.easeInOut(duration: 0.7).repeatForever(), value: kobler)
}
.accessibilityLabel("Spill på Skjold")
```

## Android

Kopier filene i `android/drawable/` til `res/drawable/` i appen.

- `ic_skjold_cast` følger temaets ikonfarge (`?attr/colorControlNormal`).
- `ic_skjold_cast_koblet` beholder gullfargen.

```kotlin
Icon(
    painter = painterResource(if (koblet) R.drawable.ic_skjold_cast_koblet else R.drawable.ic_skjold_cast),
    contentDescription = "Spill på Skjold",
    tint = if (koblet) Color.Unspecified else LocalContentColor.current,
    modifier = Modifier.size(24.dp)
)
```

## Nett

Se `web/eksempel.html`. SVG-en limes rett inn i HTML-en, så den arver tekstfargen (`color`). `svg/skjold-cast-kobler.svg` har animasjonen innebygd.

## PNG

Ferdige bilder i `png/` hvis plattformen ikke tar vektor:

| Fil | Bruk |
|---|---|
| `skjold-cast-hvit*.png` | Av, på mørk bakgrunn |
| `skjold-cast-svart*.png` | Av, på lys bakgrunn |
| `skjold-cast-koblet*.png` | Koblet (begge temaer) |

`.png` = 24 px, `@2x` = 48 px, `@3x` = 72 px, `-96`/`-192` til større visning. Gjennomsiktig bakgrunn.

## Farger

| | |
|---|---|
| Gull (koblet) | `#D9A441` |
| Signal i koblet ikon | `#151516` |
| Av | Samme farge som de andre ikonene i verktøylinjen |

Ikonet er laget for apper som spiller på Skjold-enheter. Skjold-navnet og merket er beskyttet (se skjold-lab.com).
