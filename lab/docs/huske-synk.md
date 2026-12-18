# Huske og Skjold Kalender

Skjoldlab er felles lager for koblede påminnelser. Egen Huske-server er ikke nødvendig.
Mobilappen bruker Skjoldlabs eksisterende Huske-innlogging. Oppdater serveren før mobilene.
Eldre klienter kan fremdeles bruke de vanlige kalenderendepunktene.

## Kontrakt v1

- `GET /api/kalender/huske-sync` krever lesetilgang via den vanlige Kalender-mellomvaren.
- `POST /api/kalender/huske-sync` krever skrivetilgang og tar `{account, changes}`. Kontoen skal stemme med innlogget bruker. Kun mellomvaren avgjør hvem dataene tilhører.
- Begge returnerer `{version:1, complete:true, account, rows, rejected}` uten periodefilter. Manglende, ugyldige og ufullstendige svar er ikke bekreftelser.
- Hver rad har `{id, key, title, at, done, rev}`. Tid er UTC-millisekunder med minuttpresisjon. Serveren konverterer til norsk tid. ID er den ordinære lokale kalender-ID-en. Nøkkelen følger avtalen ved flytting.
- Hver endring har `{key, rev, remove, title, at, done}`. Ny oppgave får `hk-` og UUID, med tom revisjon (null). En sletting har `remove=true`. Høyst 100 endringer behandles i samme transaksjon. Ugyldig innhold gir 400. Avvikende revisjoner gir nøklene i `rejected` og lar gjeldende rad stå.
- Bare lokale, private enkeltavtaler med klokkeslett uten deltakere er med. Lagringen bruker `kal_local_events`, med ekstra felter `huskeKey` og `huskeDone`. Tidligere brukte opprettelsesnøkler i `kal_huske_seen` hindrer at et nytt forsøk gjenoppretter en slettet avtale.
- Appen sender ingen notater, lister eller mottakere. Avtaler med notat, sted eller kartpunkt er beskyttet mot sletting fra Huske. Eksisterende varighet og andre kalenderfelter bevares ved flytting. Se [mobilappen](../../huske/mobil/README.md) for konfliktregler og varsler.

## Kontroll

Kjør `node --test test/huske-sync.test.js` i lab med avhengighetene installert.
Kjør `npm test`, `node --test integration/kalender.mjs` og `npm run typecheck` i huske/mobil.
Bruk to testtelefoner på samme konto. Opprett fra begge sider, endre tid, marker ferdig og kontroller varsler.
Prøv sletting med og uten ekstra avtaledata, lengre frakobling, samtidig redigering, låst skjerm og kontobytte.
