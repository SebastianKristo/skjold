# Huske i TestFlight

Huske – TestFlight bygger fra main ved endringer i mobilappen og kan startes manuelt på main.
Jobben slår opp eksisterende no.kristo.skjold.huske i App Store Connect og kontrollerer arkivet før opplasting.
Den bruker felles Apple-tilgang og bekrefter bygget i den interne gruppen «Kaniner».
Ved forsinket behandling kan intern-jobben kjøres på nytt uten ny opplasting.

Versjonen settes i config.cjs for iOS. Byggnummeret er tidspunktet i sekunder.
Lab bygger fortsatt Huske for Mac. Den eldre iOS-appen kan bare lastes opp manuelt med valget huske i Lab.
Kjør npm test og node --test testflight/group.test.mjs i mobilmappen før endring.
