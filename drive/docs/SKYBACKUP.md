# Ekstra skybackup for Skjold Drive

Drive-serveren kan lagre krypterte, versjonerte kopier av valgte filer i ett eksternt arkiv. Telefonen kan være av. Funksjonen er av som standard. Den erstatter ikke en full sikkerhetskopi av Drive-databasen og filsystemet.

| Tjeneste | Navn i rclone | Type i rclone | Passordfil for Restic |
|---|---|---|---|
| [Proton Drive](https://rclone.org/protondrive/) | `proton` | `protondrive` | `proton.pass` |
| [Google Drive](https://rclone.org/drive/) | `google` | `drive` | `google.pass` |
| [OneDrive](https://rclone.org/onedrive/) | `onedrive` | `onedrive` | `onedrive.pass` |

**Proton Drive er i beta i rclone.** Logg først inn i Proton Drive i nettleseren. Kontroller at kontoen fungerer med rclone og prøv en gjenoppretting før du stoler på kopien. Behold andre sikkerhetskopier. Skjold ber aldri om Proton-passord i appen.

## Første oppsett med Proton Drive

1. Bruk den oppdaterte Drive-serveren og appen. Docker-imaget inkluderer Restic og rclone. For en installasjon uten Docker må begge være på serverens PATH.
2. Lag en privat mappe utenfor både brukerfilene og webroten, for eksempel `/srv/skjold-skybackup`. Gi brukeren som kjører Drive lese- og skrivetilgang. I Docker er dette PUID og PGID, normalt 1000 og 1000. Begrens mappen til denne brukeren med modus 700.
3. Legg dette til under den eksisterende Drive-tjenesten i Compose. Behold øvrige variabler og volumer.

```yaml
environment:
  SKYBACKUP_DIR: /skybackup
  SKYBACKUP_MAAL: proton
volumes:
  - /srv/skjold-skybackup:/skybackup
```

4. Opprett containeren på nytt med konfigurasjonen. Åpne et skall som Drive-brukeren. Bytt ut tjenestenavnet og UID/GID ved behov.

```sh
docker compose exec --user 1000:1000 drive sh
```

5. Kjør følgende inne i containeren. For en server uten Docker bruker du den faktiske private mappen. Velg ny tilkobling i rclone, kall den `proton` og velg typen `protondrive`. Følg den interaktive innloggingen inkludert eventuell tofaktorkode. Beskytt konfigurasjonen som et passord. rclone må kunne oppdatere økten i filen.

```sh
umask 077
export HOME="$SKYBACKUP_DIR"
export RCLONE_CONFIG="$HOME/rclone.conf"
export RESTIC_PASSWORD_FILE="$HOME/proton.pass"
export RESTIC_REPOSITORY="rclone:proton:SkjoldDrive"
rclone config
rclone lsd proton:
```

6. **Bare ved et nytt arkiv** lager du et eget sterkt arkivpassord. Oppbevar en separat kopi i passordbehandleren. Serveren trenger passordfilen for automatiske jobber. Hvis både filen og reservekopien går tapt, kan arkivet ikke gjenopprettes. Kommandoen under oppretter filen uten å overskrive en eksisterende fil eller vise passordet i terminalen.

```sh
node -e 'require("node:fs").writeFileSync(process.env.RESTIC_PASSWORD_FILE, require("node:crypto").randomBytes(48).toString("base64"), {flag:"wx", mode:0o600})'
restic init
restic snapshots
```

Hvis arkivet allerede finnes, bruk den opprinnelige passordfilen og kjør bare `restic snapshots`. Ikke initialiser en ny kopi ved en innloggingsfeil. [Restic med rclone](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)

For andre tjenester følger du samme fremgangsmåte med navnet i tabellen i stedet for `proton`. Bruk et eget arkivpassord per mål. Flere klargjorte mål kan tilbys i appen med `SKYBACKUP_MAAL=proton,google,onedrive`. Denne listen er administratorens tillatelse til å sende filer til akkurat disse tilkoblingene. Et navn på listen betyr ikke at innloggingen er verifisert.

## Velg innhold i Drive-appen

Åpne profilbildet → Skybackup eller Innstillinger → Sikkerhetskopiering → Skybackup som administrator. Aktivering på serveren gir Drive-administratorer innsyn i mappenavnene til aktive brukere og adgang til å sikkerhetskopiere deres filer. Avklar dette med brukerne på forhånd.

- Velg ett lagringssted. For hver bruker må du velge minst én mappe eller «Hele Min Drive». Underliggende filer følger med. «Kun bilder» er på som utgangspunkt og bruker Drives filendelser for bilder, inkludert HEIC. Videoer er utelatt i denne modusen.
- Start med en liten testmappe. La automatikk være av, lagre planen og trykk «Kopier nå». Sjekk status og prøv gjenoppretting.
- Velg hver time, hver 6. eller 12. time, daglig eller ukentlig. Slå på automatisk backup og lagre. Første kjøring starter normalt innen ett minutt. Intervallene regnes fra siste fullførte forsøk. Etter en feil prøver serveren igjen etter én time. En pause hindrer nye automatiske jobber. En pågående jobb fullføres.
- Ett aktivt mål om gangen. Et målbytte flytter eller sletter ikke gamle arkiver. Det kjøres ingen automatisk sletting eller opprydding i skyen. Følg med på ledig plass.
- En valgt mappe identifiseres med ID. En slettet eller utilgjengelig valgt mappe stopper jobben. Fjern den fra planen og velg på nytt. En tom mappe gir ingen filer. Hvis hele utvalget er tomt, opprettes ikke et nytt øyeblikksbilde.
- Kun aktive brukeres registrerte, egne Drive-filer omfattes. Ikke papirkurv, låste mapper, eksterne disker, andres delinger, tomme mapper, Skjold Bilder-biblioteket, filhistorikken fra før første jobb eller metadata som delingsrettigheter. Behold ordinær serverbackup.
- Serveren lager midlertidige harde lenker under `.skjold/tmp`. Dette krever samme filsystem og støtte for harde lenker. Hvis en fil endres direkte på disk mens jobben kjører, er dette ikke et atomisk øyeblikksbilde. La Drive skanne eksterne endringer først. Reservestedet og servere med BACKGROUND=false kjører ingen automatiske jobber.

## Hent tilbake en fil

Gå inn som samme serverbruker og sett miljøvariablene fra steg 5 på nytt. Velg et øyeblikksbilde fra før slettingen. Hent til en ny, tom mappe med nok plass. Bruk en separat montert gjenopprettingsmappe for store filer i Docker.

```sh
restic snapshots
restic check
restic ls SNAPSHOT_ID
ut="$(mktemp -d)"
restic restore SNAPSHOT_ID --include '/brukernavn/Familie' --target "$ut" --verify
echo "$ut"
```

Erstatt SNAPSHOT_ID og stien med verdier fra arkivet. Kontroller innholdet før du laster ønskede filer tilbake gjennom Drive. Kopier filene ut av containeren før den fjernes. [Gjenoppretting med Restic](https://restic.readthedocs.io/en/stable/050_restore.html)
