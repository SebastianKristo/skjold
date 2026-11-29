# Merknader – Skjold Bilder-appen

Skjold Bilder bygger på ideene og oppsettet i **Immich** (github.com/immich-app/immich, AGPL-3.0):
fanene (tidslinje, utforsk, kart, album, bibliotek), tidslinjen delt i måneder («buckets») som lastes når de
kommer til syne, det raske rullefeltet med år og måneder, backup-flyten der sjekksummene sendes til serveren før
opplasting, og kartklyngene. Hele `bilder/` er lisensiert under AGPL-3.0 (se `bilder/LICENSE`).

## Kode hentet fra Immich

Ingen. Immichs mobilapp er skrevet i Flutter (Dart) og web-appen i Svelte, så appen her er skrevet fra bunnen av
i React Native (Expo). Filer som senere tar med kode fra Immich, skal få denne kommentaren øverst og stå i listen under:

> Basert på Immich (AGPL-3.0), github.com/immich-app/immich, `<fil>` @ `<commit>`

| Fil i appen | Fra Immich | Commit |
|---|---|---|
| – | – | – |

## Annen tredjepartskode og -data

- **Kartdata:** © OpenStreetMap-bidragsytere (ODbL). Fliser fra tile.openstreetmap.org på web; Apple Maps og Google Maps
  i appene (react-native-maps).
- **Leaflet** (BSD-2-Clause), **qrcode** (MIT), **thumbhash** (MIT), Expo og React Native (MIT).
- **Fonter:** Sora og IBM Plex Mono (SIL Open Font License), via `@expo-google-fonts`.
- **Merket** («vifta») er Skjold Bilders eget, laget av `bilder/merke/lag-merke.mjs`. Ingen grafikk eller logo fra Immich.
