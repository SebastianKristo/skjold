# Én installasjon, én selvstendig sky

## Hovedregel

Alle skal kunne installere Skjold på egen PC eller server. Hver installasjon har egne brukere, administratorer, data, domenenavn, nøkler og leverandørkontoer. En offentlig klient skal aldri velge utviklerens installasjon automatisk. Mangler oppsettet, skal appen spørre om domene eller la brukeren velge en lokal server eller demo.

Dette er en regel for nye endringer. Eldre bygg, installasjonsskript og servere kan fortsatt ha forhåndsvalgte adresser. Kontroller innstillingene før du starter tjenestene. Bruk egne konfigurasjonsfiler og aldri en kopi av en annens produksjonsmiljø.

## Egen installasjon

1. Kjør `node skjold/sky/egen-installasjon.mjs eksempel.no eier@example.org` med ditt eget hoveddomene og din egen e-postadresse. Kommandoen skriver tre lokale filer i `skjold/sky`, uten å publisere noe. Eksisterende filer overskrives ikke.
2. Bruk `wrangler.egen.toml` med `--config` i din egen Cloudflare-konto for Skjold Cloud. Standardfilen tilhører prosjektets eksisterende installasjon. Denne Cloud-utgaven krever fortsatt Workers og Durable Objects. Sett opp egen DNS, Access for eierens første innlogging, og dine egne hemmeligheter etter [Cloud-veiledningen](../skjold/sky/README.md). Begrens Access til godkjente identiteter. Sett opp egen e-post og egne pushnøkler hvis disse funksjonene skal brukes. Ikke gi andre din private signeringsnøkkel.
3. Les inn `tjenester.egen.env` i hver tjeneste som støtter variablene. Kontroller at både Cloud-adresse og OIDC-utsteder viser til din egen sky. Koble til dine egne servere fra Cloud. Bruk i tillegg `lab.egen.env` bare i Skjoldlab. Tilpass `PUBLIC_URL` hvis den ligger på en annen adresse. Hver tjeneste trenger også sin vanlige lokale konfigurasjon.
4. Skriv hoveddomenet i en støttet app. Den kontakter `https://hjem.eksempel.no/finn-tjeneste`. Cloud finner tjenesten kontoen har tilgang til. Bare domenet deles mellom støttede apper med samme signering på enheten. Nettlesere har egne lagre per nettsted. Ved bytte av installasjon må gamle kontoer logges ut separat. Bytte av domene tilbakekaller ingen økter.
5. Kontroller med en ren installasjon at innlogging, passordreset, e-post, varsler og filsynk går til egne endepunkter. Test også at en konto fra en annen installasjon avvises. Bruk aldri et skjult domenenavn som tilgangskontroll.

## Søknader og roller

For nye installasjoner setter generatoren `KONTOSOKNADER=1`. Sett alltid en eier i `OWNER_EMAILS` før utrulling. Nye søkere må godkjennes av en administrator. Bare eier kan gi administratorrollen.

Ved overgang fra en eksisterende sky med åpen innlogging kan du i tillegg sette `BEVAR_TIDLIGERE_KONTOER=1`. Registeret lagrer overgangstidspunktet én gang. Ved første oppslag videreføres eksisterende roller og tjenestevalg for usperrede kontoer med tidligere økt, registrert innloggingsmetode eller tildelt administrator- eller supportrolle. En invitasjon, en profil eller en forespørsel om passord er ikke nok. La innstillingen stå til også sjeldne brukere har logget inn. Nye installasjoner skal ikke ha dette flagget. Skyer uten `KONTOSOKNADER` beholder gjeldende innloggingsregler.

- Velg **Meny → Be om konto** på Cloud-innloggingen. E-postadressen er selvoppgitt. Søknaden gir ingen tilgang. Den utløper etter sju dager.
- Eieren kan få et varsel i Musikk når push er konfigurert. Åpne **Administrasjon → Brukere og kontoer**. Eiere og godkjente administratorer kan behandle søknader. Support har ingen tilgang til køen.
- Kontroller søkerens identitet. Velg kun serverne personen skal bruke. Standardrollen er vanlig bruker. Medlemskap kan gi tilgang til felles innhold, for eksempel et musikkbibliotek. Det oppretter ingen ny server. Hver tjeneste må håndheve at private data tilhører riktig konto. Hjem og enheter deles separat.
- Bare eieren kan velge administrator for hele Cloud. Det gir vid tilgang til driften og andre kontoer. Administrasjon av en enkelt tjeneste gjøres separat.
- Ved godkjenning sendes en engangslenke med e-post. Uten e-postlevering vises den til administratoren. Del den bare med den verifiserte mottakeren. Avvisning gir ingen tilgang.

Demo skal bruke fiktivt innhold i vanlige skjermer, isolert fra personlige data og synkronisering. Nye integrasjoner må testes med to forskjellige installasjoner og to vanlige kontoer før publisering.

## Dekning i dette utkastet

- Drive, Bilder, Huske, Musikk og Kontor (Dokument, Regneark og Presentasjon) bruker felles domeneoppsett i mobilprosjektene. Kalender og Skjoldlab bruker tjenesten på `os.` under hoveddomenet. Notes og Skriv bruker Android-integrasjonen og en iOS-modul som legges inn i TestFlight-byggene. Torden har egne integrasjoner. Media støtter Android og foreslår `media.` foran domenet på iPhone og iPad. Apple-bygg må ha samme nøkkelringgruppe i signeringen. Android-bygg må dele signatur. Bygg på nytt etter endringer i rettighetene.
- Nettlesere, andre enheter og apper uten delingsstøtte må konfigureres separat. Kontroller passkeys, QR-lenker og retur til riktig app på hvert domene. For Musikk må QR-verten for verifiserte applenker velges ved bygging med `SKJOLD_QR_HOST`.
- Prøv demo fra innloggingen. Test at ingen private data er synlige, gjør en endring, avslutt demo og åpne den igjen. Test også at ekte data er uendret. Kontor bruker lokal eksempelredigering fordi Collabora krever server. Kalender og Skjoldlab har fortsatt egne demovisninger.
- Ved oppgradering må driftsansvarlig sette `SKJOLD_CLOUD_URL` og ved behov `OIDC_ISSUER` på tjenestene før omstart. Kontroller at lagrede koblinger tilhører samme sky. Ikke flytt serverhemmeligheter eller eksisterende koblinger mellom installasjoner.

## Oppgradering av Media

Media på Android og Apple skiller nye nedlastinger og usendt avspillingshistorikk etter server og bruker. Gammelt innhold uten sikker eier beholdes på enheten, men vises ikke og synkroniseres ikke automatisk. Det kan fortsatt ta opp lagringsplass. Etter oppgradering bør brukeren åpne appen med nettforbindelse før neste reise og laste ned ønsket innhold på nytt. Ved bytte av serveradresse kan det også bli nødvendig å laste ned på nytt.

Ved kontotest bruker du to vanlige kontoer uten deling. Last ned en tittel med konto A og spill av uten nett. Bytt til konto B og kontroller at nedlastingen ikke vises og at fremdriften ikke sendes til B når nettverket kommer tilbake. Gjenta mot en annen installasjon med samme lokale bruker-ID. Kontroller også at en bevisst delt fil fremdeles virker, og at tilbaketrukket deling mister tilgang.
