#!/usr/bin/env node
// Skjold Torden · kopierer værsiden fra Skjoldlab-appen (lab/apps/ios) inn i Torden-appen (Torden/Sources/Vaer/Lab).
//
// Værsiden i Torden er den samme koden som i Skjoldlab. Filene kopieres som de er, med disse endringene:
// - Navn og logoer fra andre værtjenester er byttet ut: kildene heter «MET Norway» og «ECMWF», og sammenligningen heter
//   «MET mot ECMWF». Ingen lenker til andre værtjenesters nettsider.
// - Værkartet (en innebygd nettside i Skjoldlab) er byttet med Apple Kart og Tordens egne værlag (TordenVaerkart).
// - Hjelperne værsiden trenger fra resten av Skjoldlab-appen tas med som utdrag (bare de delene som trengs).
// - Glasset (materiale, fyll, kanter og skygger) blir Apples Liquid Glass på iOS 26, med materialet som reserve
//   (Vaer/Tilpasning/TordenGlass.swift). Kortene med data er innhold og endres ikke.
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

// Ekte Liquid Glass på iOS 26 (Vaer/Tilpasning/TordenGlass.swift). Skjoldlab tegner glasset med materiale, egne fyll,
// kanter og skygger, så det virker fra iOS 17. I Torden blir kontroll- og navigasjonslaget Apples glass (glassEffect,
// GlassEffectContainer, glassEffectID), og materialet fra Skjoldlab står igjen som reserve på eldre systemer.
// Kortene med data er innhold og endres ikke (Apple anbefaler ikke glass på innholdslaget).
// Rykker inn en kodeblokk (linjene som flyttes inn i reserve-lukkingen).
const inn = (tekst, n = 4) => tekst.split('\n').map(l => (l ? ' '.repeat(n) + l : l)).join('\n');

const GLASS_KNAPPER = [
  // ✕: interaktiv glassirkel bak krysset.
  ['                Circle().fill(.ultraThinMaterial)\n                Circle().fill(dark ? Color(red: 10 / 255, green: 20 / 255, blue: 35 / 255).opacity(0.62) : Color.white.opacity(0.22))\n',
    '                Color.clear.tordenGlass(Circle(), interaktiv: true) { _ in\n                    ZStack {\n                        Circle().fill(.ultraThinMaterial)\n                        Circle().fill(dark ? Color(red: 10 / 255, green: 20 / 255, blue: 35 / 255).opacity(0.62) : Color.white.opacity(0.22))\n                    }\n                }\n'],
];
const GLASS_KNAPPER_NEDERST = [
  // Kart og ☰ nederst: interaktive glassirkler i én glassgruppe, uten egne fyll, kanter eller skygger på iOS 26.
  [/(                \.frame\(width: 52, height: 52\)\n)(                \.background\(\.ultraThinMaterial, in: Circle\(\)\)\n[\s\S]*?\.shadow\(color: Color\.black\.opacity\(0\.45\), radius: 12, x: 0, y: 8\)\n)/,
    (_, a, b) => a + '                .tordenGlass(Circle(), interaktiv: true) { v in\n                    v\n' + inn(b) + '                }\n'],
  ['            .padding(.horizontal, 18)\n            .padding(.bottom, Swift.max(10, sb - 22))\n',
    '            .tordenGlassGruppe(avstand: 10)\n            .padding(.horizontal, 18)\n            .padding(.bottom, Swift.max(10, sb - 22))\n'],
];
const GLASS_SEG46 = [
  // Temperatur / Nedbør / Vind: valgt ikon er en interaktiv glasspille som flyter mellom ikonene.
  ['    @State private var pop: CGFloat = 1\n', '    @State private var pop: CGFloat = 1\n    @Namespace private var tordenGlassNS\n'],
  ['        .frame(width: trackW, height: trackH)\n        .frame(width: Swift.max(44, trackW), height: 44)\n',
    '        .frame(width: trackW, height: trackH)\n        .tordenGlassGruppe(avstand: Self.gap)\n        .frame(width: Swift.max(44, trackW), height: 44)\n'],
  [/(    private var pill: some View \{\n)(        Capsule\(\)\n[\s\S]*?\.shadow\(color: Color\.black\.opacity\(0\.22\), radius: 6, y: 2\)\n)/,
    (_, a, b) => a + '        TordenGlassPille(id: "wxseg46", navnerom: tordenGlassNS) {\n' + inn(b) + '        }\n'],
];
const GLASS_52 = [
  // Faktisk / Føles som og kartlagene: samme glasspille.
  ['    @State private var ready: Bool = false\n', '    @State private var ready: Bool = false\n    @Namespace private var tordenGlassNS\n'],
  ['        .frame(width: total, height: height)\n        .contentShape(Capsule())\n',
    '        .frame(width: total, height: height)\n        .tordenGlassGruppe(avstand: 0)\n        .contentShape(Capsule())\n'],
  [/(        return )(Capsule\(\)\n[\s\S]*?\.shadow\(color: Color\.black\.opacity\(0\.22\), radius: 6, y: 2\)\n)/,
    (_, a, b) => a + 'TordenGlassPille(id: "wxglass52", navnerom: tordenGlassNS) {\n' + inn('        ' + b) + '        }\n'],
];

// Værkartet: Apple Kart i stedet for den innebygde nettsiden.
const KART_FULL = [
  ['import WebKit\n', ''],
  ['WxWebView22(url: url).ignoresSafeArea()', 'TordenVaerkart(lat: lat, lon: lon, lag: layer).ignoresSafeArea()'],
  [/\n    private var url: URL\? \{[\s\S]*?\n    \}\n/, '\n'],
  [/\/\/\/ WKWebView i SwiftUI[\s\S]*?\n\}\n/, ''],
];

const VAER = [
  { fil: 'FinansHub/Sources/PaperWeather.swift', bytt: [
    // iOS 26: arkene får systemets glass (ingen egen bakgrunn). Eldre: fargen som før.
    ['.presentationBackground(Color(hex: "#17191e"))', '.tordenArkBakgrunn(Color(hex: "#17191e"))'],
    ['"Værappen finnes ikke på serveren ennå. Oppdater Skjoldlab."', '"Værappen finnes ikke på serveren ennå. Oppdater Torden-serveren."'],
    ['Text("Data: MET Norge · Se også yr.no ↗")', 'Text("Data: MET Norway (CC BY 4.0) · ECMWF via Open-Meteo ↗")'],
  ] },
  { fil: 'FinansHub/Sources/WeatherStore.swift' },
  { fil: 'FinansHub/Sources/WeatherButtons.swift', bytt: GLASS_KNAPPER },
  { fil: 'FinansHub/Sources/WeatherCards.swift', bytt: [
    ['"MET Norway · yr.no · "', '"MET Norway · "'],
    // Værsiden er hele appen i Torden: ingen ✕ som lukker den. Plassen står, så topplinja er lik.
    ['VaerCloseButton { store.weatherOpen = false }', 'Color.clear.frame(width: 42, height: 42)'],
    ['Text("Henter Storm …")', 'Text("Henter ECMWF …")'],
    // Kortene fra Skjoldlab (MET og ECMWF, Glimt · ukas vær) får samme mørke flate som resten av værsiden.
    ['            .background(Color.white.opacity(0.16), in: RoundedRectangle(cornerRadius: radius, style: .continuous))\n            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Color.white.opacity(0.16), lineWidth: 1))\n',
      '            .tvKort(radius)\n'],
  ] },
  { fil: 'FinansHub/Sources/WeatherChart.swift' },
  { fil: 'FinansHub/Sources/WeatherCompare.swift', bytt: [
    ['Text("Yr: MET Norway. Storm: ECMWF via Open-Meteo (Storm har ikke åpent API).")', 'Text("MET: MET Norway (api.met.no). ECMWF: ECMWF IFS 0,25° via Open-Meteo.")'],
  ] },
  { fil: 'FinansHub/Sources/WeatherEffects.swift', bytt: [
    // Torden: bakgrunnen tegnes med 30 bilder i sekundet (20 i Strømsparing), i Metal (drawingGroup), og står stille
    // under ark og fullskjerm (tordenAnimasjonPause). Da får rullingen og sveipingen resten av maskinen.
    ['    /// Bakgrunnen trenger ikke 120 bilder i sekundet: 60 (30 i Strømsparing) gir jevn bevegelse og lar scrollingen\n    /// av kortene over få resten av tiden.\n    private var interval: Double { lowPower ? 1.0 / 30.0 : 1.0 / 60.0 }\n',
      '    /// Bakgrunnen trenger ikke 120 bilder i sekundet: 30 (20 i Strømsparing) gir jevn bevegelse og lar rullingen\n    /// av kortene over få resten av tiden.\n    private var interval: Double { lowPower ? 1.0 / 20.0 : 1.0 / 30.0 }\n'],
    ['    @Environment(\\.scenePhase) private var phase\n    @State private var sim: WxSim28 = WxSim28()\n',
      '    @Environment(\\.scenePhase) private var phase\n    /// Står stille under ark og fullskjerm i Torden.\n    @Environment(\\.tordenAnimasjonPause) private var tordenPause\n    @State private var sim: WxSim28 = WxSim28()\n'],
    ['        let paused: Bool = reduceMotion || phase != .active || !visible\n        TimelineView(.animation(minimumInterval: interval, paused: paused)) { tl in\n            WxFxCanvas28(sim: sim, date: tl.date, cfg: cfg, still: reduceMotion, sunF: sunF(tl.date))\n        }\n        .allowsHitTesting(false)\n',
      '        let paused: Bool = reduceMotion || phase != .active || !visible || tordenPause\n        TimelineView(.animation(minimumInterval: interval, paused: paused)) { tl in\n            WxFxCanvas28(sim: sim, date: tl.date, cfg: cfg, still: reduceMotion, sunF: sunF(tl.date))\n        }\n        .drawingGroup()\n        .allowsHitTesting(false)\n'],
    ['        .onChange(of: phase) { _, p in WxMotion28.shared.set(on: !reduceMotion && p == .active && visible) }\n',
      '        .onChange(of: phase) { _, p in WxMotion28.shared.set(on: !reduceMotion && p == .active && visible && !tordenPause) }\n        .onChange(of: tordenPause) { _, s in WxMotion28.shared.set(on: !reduceMotion && phase == .active && visible && !s) }\n'],
  ] },
  { fil: 'FinansHub/Sources/WeatherFormat.swift', bytt: [['if c <= 57 { return "Yr" }', 'if c <= 57 { return "Duskregn" }']] },
  { fil: 'FinansHub/Sources/WeatherGlassBar.swift', bytt: GLASS_52 },
  { fil: 'FinansHub/Sources/WeatherLocation.swift' },
  { fil: 'FinansHub/Sources/WeatherPlaces.swift', bytt: [
    ...KART_FULL,
    // Lagvelgeren over kartet er en flytende kontroll: glasskapsel på iOS 26.
    [/(        \.padding\(1\)\n)(        \.background\(\.ultraThinMaterial, in: Capsule\(\)\)\n[\s\S]*?\.overlay\(Capsule\(\)\.stroke\(Color\.white\.opacity\(0\.14\), lineWidth: 1\)\)\n)/,
      (_, a, b) => a + '        .tordenGlass(Capsule()) { v in\n            v\n' + inn(b) + '        }\n'],
    // Steder-arket (☰): systemets glass på iOS 26.
    ['        .environment(\\.defaultMinListRowHeight, 1)\n        .foregroundStyle(.white)\n        .background(Color(hex: "#17191e").ignoresSafeArea())\n',
      '        .environment(\\.defaultMinListRowHeight, 1)\n        .foregroundStyle(.white)\n        .tordenArkFlate(Color(hex: "#17191e"))\n'],
    ['Text("Værdata fra Meteorologisk institutt (yr.no, api.met.no). Stedssøk via Open-Meteo og OpenStreetMap.")',
      'Text("Værdata fra MET Norway (api.met.no, CC BY 4.0) og Open-Meteo (CC BY 4.0). Stedssøk via Kartverket og Open-Meteo. Kart: Apple.")'],
    // Tordens egne valg (profil, tjenestene, server, 21 dager, Forhold …) står i ☰ over hjelpeteksten.
    ['            Section {\n                Text("Hold inne for å flytte', '            TordenMenySeksjon()\n            Section {\n                Text("Hold inne for å flytte'],
  ] },
  { fil: 'FinansHub/Sources/WeatherRainWind.swift' },
  { fil: 'FinansHub/Sources/WeatherSegments.swift', bytt: [
    ...GLASS_SEG46,
    ['(iOS 26-glassEffect brukes ikke – bygget skal gå med både Xcode 16 og 26.)', '(I Torden: ekte Liquid Glass på iOS 26, se TordenGlass.swift.)'],
  ] },
  { fil: 'FinansHub/Sources/WeatherSheets.swift', bytt: [
    // Detaljarkene: systemets glass på iOS 26, men fargen beholdes i sidepanelet på iPad.
    ['        .scrollIndicators(.hidden)\n        .foregroundStyle(.white)\n        .background(Color(hex: "#17191e").ignoresSafeArea())\n',
      '        .scrollIndicators(.hidden)\n        .foregroundStyle(.white)\n        .tordenArkFlate(Color(hex: "#17191e"), iPanel: inPanel)\n'],
    ['link("Åpne yr.no ↗", w.kildeUrl)', 'link("Åpne api.met.no ↗", w.kildeUrl)'],
    ['link("Åpne storm.no ↗", "https://www.storm.no/")', 'link("Om ECMWF ↗", "https://www.ecmwf.int/")'],
    ['Text("Yr er MET Norway (api.met.no). Storm (StormGeo) har ikke et åpent API, så Storm-kolonnen viser ECMWF-modellen fra Open-Meteo, som er nærmeste åpne kilde. Avvik er forskjellen i makstemperatur.")',
      'Text("MET er MET Norway (api.met.no). ECMWF er den europeiske modellen ECMWF IFS (0,25°) fra Open-Meteo. Avvik er forskjellen i makstemperatur.")'],
    ['Text("Søyler viser nedbør per time. Yr til venstre, Storm til høyre.")', 'Text("Søyler viser nedbør per time. MET til venstre, ECMWF til høyre.")'],
  ] },
  { fil: 'FinansHub/Sources/WeatherSimulation.swift' },
  { fil: 'FinansHub/Sources/WeatherSki.swift', bytt: [
    // «Rediger Vær»-arket: systemets glass på iOS 26.
    ['        .padding(18)\n        .background(Color(hex: "#17191e").ignoresSafeArea())\n', '        .padding(18)\n        .tordenArkFlate(Color(hex: "#17191e"))\n'],
  ] },
  { fil: 'FinansHub/Sources/WeatherTiles.swift' },
  { fil: 'FinansHub/Sources/WeatherVideo.swift' },
  { fil: 'FinansHub/Sources/WeatherWeek.swift', bytt: [
    // Glimt · ukas vær får samme mørke flate som resten av kortene på værsiden.
    ['        .background(Color.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 24, style: .continuous))\n        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(Color.white.opacity(0.07), lineWidth: 1))\n',
      '        .tvKort(24)\n'],
  ] },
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
  { fil: 'FinansHub/Sources/CommonControls.swift', utdrag: [[1, 60], [225, 286]], bytt: GLASS_KNAPPER_NEDERST },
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
