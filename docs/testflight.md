# TestFlight: ekstern testing for Skjold-appene

Ekstern testing betyr at hvem som helst med lenken kan installere appen, uten å være med i Apple-teamet. Før det virker,
må Apple godkjenne første bygg i hver versjon (betagjennomgang, vanligvis under ett døgn). Alt det Apple trenger for
gjennomgangen, fyller arbeidsflyten **TestFlight ekstern** inn. Noe må likevel gjøres én gang for hånd.

## Appene i App Store Connect

| App i App Store Connect | Bundle-ID | Bygges av |
|---|---|---|
| Skjold Lab | `no.kristo.skjold` | `skjold/ios` (Xcode) |
| Skjold Drive | `no.kristo.skjold.drive` | `drive-app.yml` |
| Skjold Bilder | `no.kristo.skjold.bilder` | `bilder-app.yml` |
| Skjold Media (iOS + tvOS) | `no.kristo.skjold.media.app` | `media/apps/apple` (Xcode) |
| Skjold Media Mac | `no.kristo.skjold.media.mac` | `media/apps/apple` (Xcode) |
| SkjoldKlang (Skjold Musikk) | `no.kristo.skjoldklang` | `musikk/app` |
| Skjold Dokument / Regneark / Presentasjon | `no.kristo.skjold.dokument` / `.regneark` / `.presentasjon` | `kontor-app.yml` |

**Rydd opp:** Er det to «Skjold Media», så sjekk bundle-ID-en under App Information. Den som ikke er
`no.kristo.skjold.media.app`, kan fjernes (App Information → «Remove App», bare mulig før noe er sendt til gjennomgang).
**SkjoldHub** og **Skjold Kalender** er ikke i bruk i dette repoet. Fjern dem, eller la dem stå. Kalender har en melding
fra App Review som må leses før den kan brukes. Ikonet vises først når et bygg er lastet opp.

## Én gang for hver app (for hånd)

1. **App Information:** Category (f.eks. Productivity, Photo & Video, Entertainment, Music), Content Rights
   («Does not contain third-party content» der det stemmer), og **Privacy Policy URL** (`https://skjold-lab.com/personvern`).
2. **App Privacy:** fyll ut. Skjold-appene samler ikke inn data til Skjold Lab: velg «Data Not Collected»
   (alt ligger på brukerens egen server).
3. **Age Rating:** svar på spørsmålene (alt «None» gir 4+).

Kontor-appene må lages først: **Apps → + → New App**, plattform iOS, navn «Skjold Dokument» osv., bundle-ID fra tabellen.

## Demokontoen Apple logger inn med

Apple må kunne logge inn. Lag en egen Skjold-konto for gjennomgangen:

1. **Skjold-konto → Personer → Inviter person** med en egen e-post (f.eks. et alias). Hak av tjenestene som skal testes
   (Drive, Bilder, Media, Musikk, Kontor). Sett en lagringsgrense, f.eks. 5 GB.
2. Åpne invitasjonen, og lag **brukernavn og passord** på velkomstsiden. Ikke slå på totrinn for denne kontoen.
3. Legg inn litt eksempelinnhold (noen bilder, filer, en film), så Apple ser at appen virker.

## Secrets (GitHub → skjold → Settings → Secrets and variables → Actions)

| Secret | Hva |
|---|---|
| `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` | Finnes fra før (app-byggene) |
| `TESTFLIGHT_KONTAKT_FORNAVN`, `TESTFLIGHT_KONTAKT_ETTERNAVN` | Navnet Apple kan kontakte |
| `TESTFLIGHT_KONTAKT_TELEFON` | Med landskode, f.eks. `+47 …` |
| `TESTFLIGHT_KONTAKT_EPOST` | Får også tilbakemeldinger fra testerne |
| `TESTFLIGHT_DEMO_BRUKER`, `TESTFLIGHT_DEMO_PASSORD` | Demokontoen over |

## Kjør

**Actions → TestFlight ekstern → Run workflow.** Velg app (eller «alle»), skriv adressen Apple skal logge inn på
(f.eks. Drive-adressen), og eventuelt hva som er nytt. Arbeidsflyten:

- fyller ut **Test Information** (norsk og engelsk beskrivelse, e-post for tilbakemelding, personvern og nettside)
- fyller ut **Beta App Review Information** (kontakt, demokonto og merknad om at appen kobler til egen server)
- lager gruppen **Skjold-testere** med **offentlig lenke** (inntil 100 testere) og tilbakemelding på
- legger siste ferdige bygg i gruppen og sender det til betagjennomgang

Lenkene står i oppsummeringen av kjøringen, og i App Store Connect under TestFlight → Skjold-testere.
Kjør arbeidsflyten igjen etter nye bygg. Senere bygg i samme versjon slipper som regel å vente på Apple.

## Vanlige feil

- **«Missing Compliance»:** skal ikke skje. Alle appene har `ITSAppUsesNonExemptEncryption = false`.
- **Avvist fordi Apple ikke kom inn:** sjekk at demokontoen virker fra mobilnett (ikke bare hjemme), at adressen er
  `https`, og at tjenesten er delt med demokontoen.
- **«Ingen ferdig behandlede bygg»:** vent 10–30 minutter etter opplasting, og kjør igjen.
