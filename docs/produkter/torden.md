<p align="center">
<img src="../../torden/merke/skjold-torden-ikon.svg" width="96" alt="Skjold Torden-ikonet"><br>
<sub><code>NY</code></sub>
</p>

<h1 align="center">Skjold Torden</h1>

<p align="center"><img src="img/torden.png" width="900" alt="Skjold Torden med været nå i Oslo"></p>

**Skjold Torden** er været for stedene dine, på din egen server. Den viser været nå, nedbøren de neste 90 minuttene,
varselet time for time og 21 dager fram. Og den viser hvor enige værmodellene er.

> **Data fra MET Norway (CC BY 4.0).** Torden henter varselet fra api.met.no, de samme dataene som Yr bruker, og
> ikke ved å hente sider fra yr.no. Designet og symbolene er våre egne. Vår egen kode (MIT).

<p align="center"><img src="img/torden-telefon.png" width="300" alt="Skjold Torden på telefonen"></p>

## Dette kan den

| | |
|---|---|
| **Nå** | Værsiden: stor temperatur over egen tegnet himmel, «Forhold» (temperatur, nedbør og vind time for time og dag for dag), «MET mot ECMWF», vind med kompass, månefase, sol, UV, føles som, mot i går, nedbør, sikt, luftfuktighet, lufttrykk og «Glimt · ukas vær». Nedbør de neste 90 minuttene som søyler |
| **Farevarsler** | Gule, oransje og røde farevarsler fra MET øverst |
| **Mine steder** | Stjerne, egen rekkefølge, søk i Kartverkets stedsnavn (og i hele verden når du ber om det) og nylige steder |
| **Varsel** | Tabell eller graf. Periodene 00–06, 06–12, 12–18 og 18–00 med symbol, temperatur, nedbør som intervall og vind med kast og pil. «Time for time» under hver dag |
| **10 og 21 dager** | Laveste og høyeste temperatur som stolpe, og sannsynlighet for nedbør. Dag 11–21 er tydelig merket som mer usikker |
| **Andre forhold** | Observasjoner fra nærmeste målestasjon (med en gratis Frost-nøkkel), UV, nordlys, luftkvalitet og sola |
| **Kart** | OpenStreetMap med lag for nedbør, temperatur, vind og skyer (modelldata fra Open-Meteo) |
| **Stedsark** | Stedsnavn, høyde over havet og koordinater |
| **Sammenligning** | MET mot ECMWF, DWD ICON og NOAA GFS side om side, med avvik og hvor enige de er (0–100) |
| **Flere brukere** | Hver bruker har sine egne steder. «Logg inn med Skjold» og appvelgeren øverst til høyre |
| **App på telefonen** | Legg den til på hjemskjermen (PWA). Lyst og mørkt tema, fanelinje på telefon og sidepanel på PC |
| **App for iPhone, iPad og Mac** | Egen app (SwiftUI, Liquid Glass) via TestFlight: himmel som følger været, Nå, 10 og 21 dager, dagsforløp, detaljer, forhold, kart, sammenligning og Mine steder |

## Hva med Storm?

StormGeo har ikke noe åpent API, og Torden henter ikke sider fra storm.no. Sammenligningen er laget slik at kildene kan
byttes ut. Storm står der, men er av, med teksten «Krever avtale med StormGeo». Med en avtale settes `STORMGEO_URL` og
`STORMGEO_NOKKEL`. Til da er kilde nummer to Open-Meteo, som gir ECMWF, ICON og GFS uten nøkkel.

## Kildene

| Kilde | Til |
|---|---|
| [MET Norway](https://api.met.no/) (CC BY 4.0) | Varselet (Locationforecast), nedbør nå (Nowcast), sola, farevarsler og luftkvalitet. Observasjoner fra Frost |
| [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) | Modellene i sammenligningen, dag 11–21 og temperaturlaget på kartet |
| [Kartverket](https://www.kartverket.no/) (CC BY 4.0) | Stedsnavn og høyde over havet |
| [NOAA SWPC](https://www.swpc.noaa.gov/) | Kp-varselet til nordlys |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL) | Kartet og søk i utlandet (Nominatim) |

Torden følger reglene til MET: en User-Agent med lenke til repoet, cache etter `Expires` og `If-Modified-Since`, og høyst
fire desimaler i koordinatene. Krediteringen står synlig i appen.

## Installer

Egen stack: [`docker-compose.torden.yml`](../../install/compose/docker-compose.torden.yml) med serveren (port 8282) og
backup. Ingen nøkler trengs, heller ikke for Skjold Cloud. Unraid: [`skjold-torden.xml`](../../install/unraid/skjold-torden.xml). Imaget er
`ghcr.io/sebastiankristo/skjold/torden`.

**Den enkle veien:** åpne Torden i nettleseren (`http://192.168.1.20:8282`) og trykk **Sett opp med Skjold**. Godkjenn
koden på hjem.skjold-lab.com/koble, og du er administrator med «Logg inn med Skjold», appvelgeren og Skjold-adressen.
Det virker også fra appen. Skjold Cloud-nøkkelen (`SKJOLD_CLOUD_KEY`) er valgfri: med den kobler Torden seg til av seg
selv. Uten Skjold: **Lag konto med passord**, og koble til senere under Innstillinger → Skjold Cloud.

```bash
docker compose -f docker-compose.torden.yml up -d      # http://<server>:8282, f.eks. https://torden.eksempel.no
```

Første konto blir administrator. Mer om API-et og kildene i [`torden/docs/KONTRAKT.md`](../../torden/docs/KONTRAKT.md).
