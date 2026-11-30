# Skjold Media på Android TV / Google TV – uten Play-butikken

Skjold Media for TV (`no.kristo.skjold.media.tv`) installeres direkte på TV-en («sideloading») over ADB. Du trenger ingen
utviklerkonto hos Google og ingen Play-butikk. Gjelder Chromecast med Google TV, andre Google TV-enheter og de fleste
Android TV-er.

Du trenger en Mac, Linux- eller Windows-maskin på samme nettverk som TV-en, med **adb**:

* Mac: `brew install android-platform-tools`
* Linux: `sudo apt install adb`
* Windows: «SDK Platform-Tools» fra Google, pakk ut og bruk `adb.exe`

Skriptet `media/apps/android/tools/tv.sh` gjør resten (Mac og Linux; på Windows kan du kjøre kommandoene i
skriptet for hånd).

## 1. Slå på utviklermodus på TV-en

1. **Innstillinger → System → Om → Android TV OS-versjon** (på eldre: «Build»): trykk på den **7 ganger** til det
   står «Du er nå utvikler».
2. **Innstillinger → System → Utvikleralternativer**: slå på **USB-feilsøking**.
   * Chromecast med Google TV og de fleste Google TV-er tar da imot ADB over nettverket på port 5555.
   * Nyere enheter (Android 11+) kan i stedet ha **Trådløs feilsøking** med en paringskode – se trinn 2b.
3. Finn TV-ens IP-adresse: **Innstillinger → Nettverk og Internett → (nettverket ditt)**.

## 2. Koble til

```bash
media/apps/android/tools/tv.sh koble 192.168.1.40
```

Første gang spør TV-en «Tillat USB-feilsøking?» – huk av **Tillat alltid fra denne datamaskinen** og trykk OK. Sa
kommandoen «unauthorized», kjør den én gang til.

**2b. Trådløs feilsøking med kode** (hvis TV-en har det i stedet): Utvikleralternativer → Trådløs feilsøking →
Par enhet med kode. Så:

```bash
media/apps/android/tools/tv.sh par 192.168.1.40:37123 123456   # paringsport og kode fra TV-skjermen
media/apps/android/tools/tv.sh koble 192.168.1.40:41234         # IP og port øverst under «Trådløs feilsøking»
```

## 3. Installer Skjold Media

APK-en bygges av GitHub Actions («Media – Android», `.github/workflows/media-android.yml`) og ligger på utgivelsen
**media-android-latest** under Releases (`SkjoldMediaTV.apk` for TV, `SkjoldMedia.apk` for telefon og nettbrett).

```bash
media/apps/android/tools/tv.sh installer                     # henter siste bygg (krever GitHub CLI: gh)
media/apps/android/tools/tv.sh installer ~/Nedlastinger/SkjoldMediaTV.apk
```

Appen ligger etterpå under **Apper** på TV-en (flytt den gjerne til favorittraden). Oppdatering = samme kommando igjen.

> Alle Skjold-appene for Android signeres med samme nøkkel (se [docs/android.md](../../docs/android.md)). Byttes nøkkelen,
> avvises en oppdatering med `INSTALL_FAILED_UPDATE_INCOMPATIBLE`. Da må appen avinstalleres én gang
> (`adb uninstall no.kristo.skjold.media.tv` – det sletter bare innloggingen på TV-en). Den gamle utgaven (`no.skjold.tv`)
> fjerner `tools/tv.sh installer` selv.

**Uten datamaskin:** installer «Downloader» fra Play-butikken på TV-en, slå på «Installer ukjente apper» for den, og
skriv inn lenken til `SkjoldMediaTV.apk` fra utgivelsen.

## 4. Rydd bort reklame, anbefalinger og sporing (valgfritt)

```bash
media/apps/android/tools/tv.sh rydd                   # anbefalinger/reklame, Ambient-skjermsparer, tilbakemeldinger, reklame-ID
media/apps/android/tools/tv.sh rydd --assistent       # + Google Assistent og stemmesøk
media/apps/android/tools/tv.sh rydd --startskjerm     # + Google TV-startskjermen (bare hvis en annen startskjerm er installert)
media/apps/android/tools/tv.sh omstart
media/apps/android/tools/tv.sh angre                  # slår alt på igjen
```

* Alt gjøres med `pm disable-user` for brukeren – ingenting slettes, og `angre` eller en fabrikktilbakestilling setter
  alt tilbake. System- og Play-tjenester (som appene trenger) røres ikke.
* Google TV-startskjermen viser reklame og forslag. Vil du bli kvitt den helt, installer først en annen startskjerm
  (for eksempel en enkel, reklamefri launcher fra Play-butikken), og kjør så `rydd --startskjerm`. Uten en annen
  startskjerm hopper skriptet over dette, ellers ville TV-en stått uten hjemskjerm.
* **I innstillingene på TV-en** (uten ADB): *Innstillinger → Konto og pålogging → kontoen din → **Kun apper-modus***
  fjerner forslag og anbefalinger fra startskjermen. *Innstillinger → Personvern → Annonser*: slå av
  annonsetilpasning og nullstill annonse-ID. *Personvern → Bruk og diagnostikk*: av.
* Pakkenavnene gjelder Chromecast med Google TV; andre merker kan ha andre. `tools/tv.sh status` viser hva som er
  slått av, og `adb shell pm list packages` viser alt som er installert.

### Vil du gå lenger: egen startskjerm og lister for andre TV-er

[tv-vibehack](https://github.com/nguyenduchoai/tv-vibehack) (en fork av CleanYourTV, MIT) gjør det samme som
`rydd` med ferdige pakkelister for rundt 220 TV-modeller, tar vare på tilstanden og kan gjenopprette den, og har en egen
reklamefri startskjerm (du bygger APK-en selv). Bruk den ved siden av Skjold om du vil bytte startskjerm – les
skriptene før du kjører dem, og la oppsettet (`setupwraith`) være i fred: å slå det av kan slette det lagrede Wi-Fi-
nettverket. Etter en systemoppdatering kan Google slå pakker på igjen; kjør `rydd` på nytt.

## Feilsøking

| Problem | Løsning |
|---|---|
| `adb connect` henger / «failed to connect» | Samme nettverk? USB-feilsøking på? Prøv å slå den av og på igjen, eller bruk Trådløs feilsøking (2b). |
| «unauthorized» | Godkjenn på TV-skjermen og kjør `koble` igjen. |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Annen signeringsnøkkel – `adb uninstall no.kristo.skjold.media.tv` og installer på nytt (se merknaden over). |
| Appen finnes ikke under Apper | Den har en TV-banner og ligger under «Apper»; noen startskjermer viser bare favoritter – legg den til der. |
