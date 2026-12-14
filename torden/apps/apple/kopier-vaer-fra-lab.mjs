#!/usr/bin/env node
// Skjold Torden · kopierer værsiden fra Skjoldlab-appen (lab/apps/ios) inn i Torden-appen (Torden/Sources/Vaer/Lab).
//
// Værsiden i Torden er den samme koden som i Skjoldlab. Filene kopieres som de er, med disse endringene:
// - Navn og logoer fra andre værtjenester er byttet ut: kildene heter «MET Norway» og «ECMWF», og sammenligningen heter
//   «MET mot ECMWF». Ingen lenker til andre værtjenesters nettsider.
// - Værkartet (en innebygd nettside i Skjoldlab) er byttet med Apple Kart og Tordens egne værlag (TordenVaerkart).
// - Hjelperne værsiden trenger fra resten av Skjoldlab-appen tas med som utdrag (bare de delene som trengs).
// Det Skjoldlab-appen har og Torden ikke har (Store, API, tema …), ligger i Vaer/Tilpasning, skrevet for Torden.
//
// Bruk (fra rota i repoet):  node torden/apps/apple/kopier-vaer-fra-lab.mjs
// Hver erstatning må treffe minst én gang, ellers stopper skriptet (da har lab-koden endret seg, og lista må ses over).
// Til slutt sjekkes det at ingen av de forbudte navnene står igjen. Se torden/docs/vaer-fra-lab.md.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const LAB = path.join(ROT, 'lab/apps/ios');
const UT = path.join(ROT, 'torden/apps/apple/Torden/Sources/Vaer/Lab');
let commit = 'ukjent';
try { commit = execSync('git log -1 --format=%h -- lab/apps/ios', { cwd: ROT }).toString().trim() } catch { /* uten git */ }

// Gjelder alle værfilene. Trenger ikke treffe.
const FELLES = [
  ['Yr mot Storm', 'MET mot ECMWF'], ['Yr mot Pent', 'MET mot ECMWF'], ['Yr og Storm', 'MET og ECMWF'], ['Yr og Pent', 'MET og ECMWF'],
  ['yr-storm', 'met-ecmwf'], ['"YrLogo"', '"MetMerke"'], ['"StormLogo"', '"EcmwfMerke"'], ['YrLogo', 'MetMerke'], ['StormLogo', 'EcmwfMerke'],
  ['yrUrl', 'kildeUrl'], ['"https://www.yr.no/"', '"https://api.met.no/"'],
];
// Etter de spesielle: det som står igjen av navnene (tekst og kommentarer).
const ETTER = [
  [/"YR"/g, '"MET"'], [/"STORM"/g, '"ECMWF"'], [/\bYR\b/g, 'MET'], [/\bSTORM\b/g, 'ECMWF'], [/Storm \(StormGeo\)/g, 'ECMWF'], [/StormGeo\/ECMWF/g, 'ECMWF'], [/StormGeo/g, 'ECMWF'],
  [/\bStorm\b/g, 'ECMWF'], [/\bPent\b/g, 'ECMWF'], [/«ECMWF» heter ECMWF i alt som vises/g, 'ECMWF heter ECMWF'], [/\bYr\b/g, 'MET'],
  [/MET\/yr\.no/g, 'MET Norway'], [/yr\.no/g, 'api.met.no'], [/Windy-innbygging/g, 'Apple Kart med Tordens værlag'], [/\(Windy\)/g, '(Apple Kart)'], [/\bWindy\b/g, 'Apple Kart'],
];
const FORBUDT = [/yr\.no/i, /storm\.no/i, /windy/i, /\bYr\b/, /\bStorm\b/, /StormGeo/, /\bYR\b/, /\bSTORM\b/, /\bNRK\b/, /YrLogo|StormLogo/, /WKWebView|import WebKit/, /Google/];

// Værkartet: Apple Kart i stedet for den innebygde nettsiden.
const KART_FULL = [
  ['import WebKit\n', ''],
  ['WxWebView22(url: url).ignoresSafeArea()', 'TordenVaerkart(lat: lat, lon: lon, lag: layer).ignoresSafeArea()'],
  [/\n    private var url: URL\? \{[\s\S]*?\n    \}\n/, '\n'],
  [/\/\/\/ WKWebView i SwiftUI[\s\S]*?\n\}\n/, ''],
];

const VAER = [
  { fil: 'FinansHub/Sources/PaperWeather.swift', bytt: [
    ['"Værappen finnes ikke på serveren ennå. Oppdater Skjoldlab."', '"Værappen finnes ikke på serveren ennå. Oppdater Torden-serveren."'],
    ['Text("Data: MET Norge · Se også yr.no ↗")', 'Text("Data: MET Norway (CC BY 4.0) · ECMWF via Open-Meteo ↗")'],
  ] },
  { fil: 'FinansHub/Sources/WeatherStore.swift' },
  { fil: 'FinansHub/Sources/WeatherButtons.swift' },
  { fil: 'FinansHub/Sources/WeatherCards.swift', bytt: [
    ['"MET Norway · yr.no · "', '"MET Norway · "'],
    // Værsiden er hele appen i Torden: ingen ✕ som lukker den. Plassen står, så topplinja er lik.
    ['VaerCloseButton { store.weatherOpen = false }', 'Color.clear.frame(width: 42, height: 42)'],
    ['Text("Henter Storm …")', 'Text("Henter ECMWF …")'],
  ] },
  { fil: 'FinansHub/Sources/WeatherChart.swift' },
  { fil: 'FinansHub/Sources/WeatherCompare.swift', bytt: [
    ['Text("Yr: MET Norway. Storm: ECMWF via Open-Meteo (Storm har ikke åpent API).")', 'Text("MET: MET Norway (api.met.no). ECMWF: ECMWF IFS 0,25° via Open-Meteo.")'],
  ] },
  { fil: 'FinansHub/Sources/WeatherEffects.swift' },
  { fil: 'FinansHub/Sources/WeatherFormat.swift', bytt: [['if c <= 57 { return "Yr" }', 'if c <= 57 { return "Duskregn" }']] },
  { fil: 'FinansHub/Sources/WeatherGlassBar.swift' },
  { fil: 'FinansHub/Sources/WeatherLocation.swift' },
  { fil: 'FinansHub/Sources/WeatherPlaces.swift', bytt: [
    ...KART_FULL,
    ['Text("Værdata fra Meteorologisk institutt (yr.no, api.met.no). Stedssøk via Open-Meteo og OpenStreetMap.")',
      'Text("Værdata fra MET Norway (api.met.no, CC BY 4.0) og Open-Meteo (CC BY 4.0). Stedssøk via Kartverket og Open-Meteo. Kart: Apple.")'],
    // Tordens egne valg (profil, tjenestene, server, 21 dager, Forhold …) står i ☰ over hjelpeteksten.
    ['            Section {\n                Text("Hold inne for å flytte', '            TordenMenySeksjon()\n            Section {\n                Text("Hold inne for å flytte'],
  ] },
  { fil: 'FinansHub/Sources/WeatherRainWind.swift' },
  { fil: 'FinansHub/Sources/WeatherSegments.swift' },
  { fil: 'FinansHub/Sources/WeatherSheets.swift', bytt: [
    ['link("Åpne yr.no ↗", w.kildeUrl)', 'link("Åpne api.met.no ↗", w.kildeUrl)'],
    ['link("Åpne storm.no ↗", "https://www.storm.no/")', 'link("Om ECMWF ↗", "https://www.ecmwf.int/")'],
    ['Text("Yr er MET Norway (api.met.no). Storm (StormGeo) har ikke et åpent API, så Storm-kolonnen viser ECMWF-modellen fra Open-Meteo, som er nærmeste åpne kilde. Avvik er forskjellen i makstemperatur.")',
      'Text("MET er MET Norway (api.met.no). ECMWF er den europeiske modellen ECMWF IFS (0,25°) fra Open-Meteo. Avvik er forskjellen i makstemperatur.")'],
    ['Text("Søyler viser nedbør per time. Yr til venstre, Storm til høyre.")', 'Text("Søyler viser nedbør per time. MET til venstre, ECMWF til høyre.")'],
  ] },
  { fil: 'FinansHub/Sources/WeatherSimulation.swift' },
  { fil: 'FinansHub/Sources/WeatherSki.swift' },
  { fil: 'FinansHub/Sources/WeatherTiles.swift' },
  { fil: 'FinansHub/Sources/WeatherVideo.swift' },
  { fil: 'FinansHub/Sources/WeatherWeek.swift' },
  { fil: 'FinansHub/Sources/WeatherWide.swift', bytt: [
    ['Text("Data: MET Norge · Se også yr.no ↗")', 'Text("Data: MET Norway (CC BY 4.0) · ECMWF via Open-Meteo ↗")'],
    ['WxWebView22(url: WxInlineMap25.url(lat: lat, lon: lon, layer: layer))', 'TordenVaerkart(lat: lat, lon: lon, lag: layer, liten: true)'],
    [/\n    static func url\(lat: Double, lon: Double, layer: String\) -> URL\? \{[\s\S]*?\n    \}\n/, '\n'],
  ] },
];

// Hjelperne fra resten av Skjoldlab-appen: hele filer eller utdrag [fra linje, til linje] (begge med).
const HJELPERE = [
  { fil: 'Shared/GlimtFigures.swift' },
  { fil: 'Shared/GlimtInk.swift' },
  { fil: 'SharedUI/MotionTimeline.swift' },
  { fil: 'FinansHub/Sources/SmoothAnimations.swift' },
  { fil: 'FinansHub/Sources/DesignGlyphs.swift', utdrag: [[1, 330]], bytt: [
    ['// Generert fra SVG-banene i design/Vaer.dc.html (viewBox 24 × 24) og den offisielle Google-«G»-en i\n// design/Mobil Papir App.dc.html (viewBox 48 × 48).',
      '// Generert fra SVG-banene i design/Vaer.dc.html (viewBox 24 × 24).'],
  ] },
  { fil: 'FinansHub/Sources/CommonControls.swift', utdrag: [[1, 60], [225, 286]], bytt: [] },
  { fil: 'FinansHub/Sources/Haptics.swift', utdrag: [[1, 88]] },
  { fil: 'FinansHub/Sources/Tracking.swift', utdrag: [[1, 86]] },
  { fil: 'FinansHub/Sources/PlatformHost.swift', utdrag: [[23, 36]], før: 'import SwiftUI\nimport UIKit\n\n' },
  { fil: 'Shared/GlimtShared.swift', utdrag: [[1, 2], [11, 77]] },
  { fil: 'Shared/GlimtCarry.swift', utdrag: [[1, 25]] },
];

function bytt(tekst, liste, fil, kreves) {
  for (const [fra, til] of liste) {
    const treff = typeof fra === 'string' ? tekst.split(fra).length - 1 : (tekst.match(new RegExp(fra.source, fra.flags.includes('g') ? fra.flags : fra.flags + 'g')) || []).length;
    if (!treff) { if (kreves) throw new Error(`${fil}: fant ikke ${String(fra).slice(0, 90)}`); continue }
    tekst = typeof fra === 'string' ? tekst.split(fra).join(til) : tekst.replace(fra, til);
  }
  return tekst;
}

function kopier({ fil, bytt: egne = [], utdrag, før = '' }, vaer) {
  let tekst = fs.readFileSync(path.join(LAB, fil), 'utf8');
  if (utdrag) {
    const linjer = tekst.split('\n');
    tekst = utdrag.map(([a, b]) => linjer.slice(a - 1, b).join('\n')).join('\n\n// …\n\n') + '\n';
  }
  if (vaer) tekst = bytt(tekst, FELLES, fil, false);
  tekst = bytt(tekst, egne, fil, true);
  if (vaer) tekst = bytt(tekst, ETTER, fil, false);
  for (const f of FORBUDT) if (f.test(tekst)) throw new Error(`${fil}: ${f} står igjen`);
  const hode = `// Kopiert fra Skjoldlab: lab/apps/ios/${fil}${utdrag ? ' (utdrag, linje ' + utdrag.map(([a, b]) => `${a}–${b}`).join(', ') + ')' : ''}, commit ${commit}.\n`
    + '// Ikke rediger her. Endre lab-koden eller torden/apps/apple/kopier-vaer-fra-lab.mjs og kjør skriptet på nytt.\n';
  const navn = path.basename(fil).replace(/\.swift$/, '') + (vaer ? '' : 'Lab') + '.swift';
  fs.writeFileSync(path.join(UT, navn), hode + før + tekst);
  return navn;
}

fs.rmSync(UT, { recursive: true, force: true });
fs.mkdirSync(UT, { recursive: true });
const laget = [...VAER.map(x => kopier(x, true)), ...HJELPERE.map(x => kopier(x, false))];
console.log(`Kopierte ${laget.length} filer fra lab/apps/ios (commit ${commit}) til ${path.relative(ROT, UT)}:\n  ` + laget.join('\n  '));

// Glimt-figuren «Blekksprut» bruker et bilde eieren har laget (lab/apps/ios/FinansHub/Resources/Assets.xcassets).
const BILDE = 'Glimt52Blekk.imageset';
const bildeUt = path.join(ROT, 'torden/apps/apple/Torden/Resources/TordenAssets.xcassets', BILDE);
fs.rmSync(bildeUt, { recursive: true, force: true });
fs.cpSync(path.join(LAB, 'FinansHub/Resources/Assets.xcassets', BILDE), bildeUt, { recursive: true });
console.log(`  + ${BILDE} (bildet til Glimt-figuren)`);
