# Skjold Hugin

RSS-leser for kildene du velger selv. Her ligger omtalen, bildene og utgivelsen av Android-appen. Kildekoden ligger ikke i
dette repoet.

| | |
|---|---|
| Appnavn | Hugin |
| Pakke | `no.skjold.hugin` |
| Krever | Android 9 (API 28) eller nyere |
| Publiseres av | `.github/workflows/hugin-android.yml` |
| Hentes fra | Skjold Torget, eller utgivelsen `hugin-android-latest` |

Appen sendes ikke til Google Play. Test- og feilsøkingsbygg skal aldri til Torget.

## Bruk

- **Kilder:** velg fra emnene, skriv inn en RSS-adresse, eller importer en OPML-fil med mapper.
- **Lesing:** saker og fulltekst hentes fra utgiveren og kan leses uten nett etterpå. Lagre saker i egne samlinger.
- **Skjerm:** tilpasser seg telefon, nettbrett og foldbar. Startskjermen kan ha en widget med siste nytt.
- **Logg inn med Skjold (valgfritt):** skriv domenet ditt. Appen viser en kode som du godkjenner i Skjold OS i
  nettleseren. Passordet skrives aldri i appen. Du kan også fortsette uten konto.
- **Lokal adresse:** Skjold OS hjemme har egen sertifikatutsteder. Last den ned fra `https://<adressen>/skjold-ca.crt`
  og legg den inn som CA-sertifikat under Sikkerhet i Android.
- **Sammendrag:** lages på telefonen med Gemini Nano når telefonen støtter det. Ellers vises et merket tekstutdrag.

## Personvern

- Uten konto ligger kilder, saker, bokmerker og samlinger bare på enheten.
- Når du er logget inn, følger kilder, mapper, lagrede saker, samlinger, skjulte saker og leste saker kontoen på din egen
  Skjold OS.
- Tilgangen til Skjold ligger kryptert på enheten og tas ikke med i sikkerhetskopier. Den sendes aldri til kildene.
- «Logg ut» trekker tilgangen tilbake. Kildene dine blir liggende på enheten.
- Appen har ingen reklame. Sammendrag bruker Googles ML Kit på telefonen.

## Endringslogg

### 1.3

- Kilder, mapper, lagrede saker, samlinger og leste saker følger Skjold-kontoen mellom telefonen og PC-en. Krever Hugin på
  Skjold OS.
- «Logg inn med Skjold» spør alltid om domenet.

### 1.2

- Første utgave i Skjold Torget.

## Gå tilbake til en eldre utgave

Torget har tidligere bygg under **Bygghistorikk**. Android krever at appen avinstalleres før et eldre bygg legges inn, og
da slettes kildene og bokmerkene på enheten.
