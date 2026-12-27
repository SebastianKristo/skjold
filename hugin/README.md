# Skjold Hugin

RSS-leser for kildene du velger selv. Her ligger Android-appen. Serveren og nettappen ligger i
`SebastianKristo/skjold-os` (`mobil-start/hugin`). iPhone og TestFlight håndteres for seg.

| | |
|---|---|
| Appnavn | Hugin |
| Pakke | `no.skjold.hugin` |
| Krever | Android 8.0 eller nyere, oppdatert Android System WebView |
| Bygges av | `.github/workflows/hugin-android.yml` |
| Hentes fra | Skjold Torget, eller utgivelsen `hugin-android-latest` |

Appen sendes ikke til Google Play. Feilsøkingsbygget `no.skjold.hugin.debug` skal aldri til Torget.

## Bruk

- **Egen server:** skriv domenet til Skjold OS, for eksempel `eksempel.no`, eller adressen til Hugin. Appen prøver domenet
  slik det er skrevet, så `sky.<domenet>`, og finner Hugin selv etter innloggingen. Alt går over HTTPS.
- **Innlogging:** appen viser en kode, åpner Skjold OS i nettleseren, og du skriver inn koden der. Passordet skrives aldri
  i appen. Tilgangen gjelder bare Hugin og varer i 90 dager etter siste gang du åpnet appen.
- **Uten server:** velg «Prøv uten server». Da ser du eksempelsaker og kan ordne kilder på enheten.
- **Lokal adresse:** Skjold OS hjemme har egen sertifikatutsteder. Last den ned fra `https://<adressen>/skjold-ca.crt`
  og legg den inn som CA-sertifikat under Sikkerhet i Android. Appen sier fra når den mangler.

## Personvern

- Appen har bare tillatelsen til å bruke nettet. Den har ingen reklame, sporing eller analyse.
- Kilder, mapper, bokmerker og lesestatus ligger på enheten, og på din egen Hugin-server når du er logget inn.
- Tilgangen til serveren ligger i en kapsel som nettsiden ikke kan lese. Den tas ikke med i sikkerhetskopier.
- Saker hentes av Hugin-serveren din. Lenker du åpner, går til nettleseren.
- «Logg ut» trekker tilgangen tilbake og fjerner sakene og kildene dine fra enheten.

## Endringslogg

### 1.0

- Første utgave i Skjold Torget: egen server med Skjold-innlogging, bruk uten server, telefon, nettbrett og foldbar.

## Bygge

```bash
cd hugin/android && ./gradlew :app:lintRelease :app:testReleaseUnitTest :app:assembleRelease
```

Siden i appen (`app/src/main/assets/Hugin.html`) lages fra nettappen. Rediger den ikke for hånd:

```bash
node hugin/android/lag-side.mjs /sti/til/skjold-os/mobil-start/hugin
```

`Kobling.java` har alle regler for adresser og svar og er dekket av enhetstester. `MainActivity.java` viser siden og holder
navigasjonen på serveren du valgte.

Arbeidsflyten prøver også appen i en Android-emulator med `test/enhet.mjs`: ren installasjon, oppdatering, feil adresse,
innlogging, RSS, låst navigasjon, tilbakeknapp og skjermstørrelser, mot etterlignede servere.

## Gå tilbake til en eldre utgave

Torget har tidligere bygg under **Bygghistorikk**. Android krever at appen avinstalleres før et eldre bygg legges inn.
Data på serveren blir liggende. Det du har lagt inn uten server, blir slettet.
