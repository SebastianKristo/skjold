// Q26 og Q34 i appene: den gamle kalenderen i Homelab-appen er erstattet av den delte Kalender-koden (Kalender/, SharedKal/),
// og alt den kunne, finnes der. Kildetester – ingen Swift-kompilator her; CI-jobben «Mobilapper» bygger alle mål.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const IOS = join(import.meta.dirname, '..', 'apps', 'ios');
const raw = (p) => readFileSync(join(IOS, p), 'utf8');
// Uten kommentarer (// og /* */), så forklaringer ikke teller.
const code = (p) => raw(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"])\/\/.*$/gm, '$1');
const swiftFiles = (dir = IOS) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return n.endsWith('.xcassets') ? [] : swiftFiles(p);
  return n.endsWith('.swift') ? [p] : [];
});

test('Q26: hendelsene har lærer, fag, type, MazeMap, gjentakelse og nedtelling fra serveren (valgfrie felt, gamle buffere kan leses)', () => {
  const core = code('SharedKal/Core/KalCore.swift');
  for (const f of ['teacher', 'subject', 'serverType', 'mazemap', 'repeatRule']) assert.match(core, new RegExp(`var ${f}: String\\? = nil`), f);
  assert.match(core, /var daysLeft: Int\? = nil/);
  assert.match(core, /KalSchool\.decorate\(&ev, o\)\n\s+return ev/);
  const s = code('SharedKal/Core/KalSchoolCore.swift');
  for (const k of ['"teacher"', '"subject"', '"type"', '"mazemap"', '"recurrence"', '"daysLeft"']) assert.ok(s.includes(`KalParse.${k === '"daysLeft"' ? 'int' : 'str'}(o, ${k})`), k);
  // Ingen UIKit/SwiftUI i kjernen (widgetene og Mac har den også).
  assert.doesNotMatch(s, /import (UIKit|SwiftUI)/);
});

test('Q26: detaljarket viser lærer, fag, merknad, gjentakelse og typen (Prøve/Innlevering)', () => {
  const d = code('Kalender/Sources/KalSheets.swift');
  assert.match(d, /KalInfoRow\(label: "Lærer", value: te\)/);
  assert.match(d, /KalInfoRow\(label: "Fag", value: subjectText\)/);
  assert.match(d, /detailRow\("text\.alignleft", "Merknad", noteText\)/);
  assert.match(d, /detailRow\("repeat", "Gjentas", KalSchool\.repeatName\(e\.repeatRule\)\)/);
  assert.match(d, /Text\(calLabel\(c\)\)/);
  assert.match(code('SharedKal/Core/KalSchoolCore.swift'), /case "prove": return "Prøve"\n\s+case "innl": return "Innlevering"/);
  assert.match(d, /KalDetailExtras\(e: e\)/);
});

test('Q26: «Kopier til Personlig» kaller POST /api/kalender/events/:id/copy, og «Finn rommet i MazeMap» bruker serverens lenke', () => {
  const x = code('Kalender/Sources/KalDetailExtras.swift');
  assert.match(x, /KalNet\.send\("POST", "\/api\/kalender\/events\/" \+ KalNet\.enc\(id\) \+ "\/copy"/);
  assert.match(x, /Text\("Kopier til Personlig"\)/);
  assert.match(x, /!e\.editable && !e\.pending/);
  assert.match(x, /KalSchool\.mapURL\(e\)/);
  assert.match(code('SharedKal/Core/KalSchoolCore.swift'), /if let m = e\.mazemap \{ return URL\(string: m\) \}/);
});

test('Q26 (Mac): detaljarket i Kalender for Mac har lærer, fag, gjentakelse, typen, MazeMap og «Kopier til Personlig» som iPhone', () => {
  const sheet = code('KalenderMac/Sources/MacSheets.swift');
  assert.match(sheet, /MacSchoolRows\(e: e\)/);
  assert.match(sheet, /MacDetailExtras\(e: e, win: win\)/);
  assert.match(sheet, /MacDetailSchool\.calLabel\(/);
  const x = code('KalenderMac/Sources/MacDetailExtras.swift');
  assert.match(x, /MacInfoRow\(label: "Lærer", value: te, top: true\)/);
  assert.match(x, /MacInfoRow\(label: "Fag", value: subject, top: true\)/);
  assert.match(x, /MacInfoRow\(label: "Gjentas", value: rep, top: true\)/);
  // Samme delte regler (KalSchool) og samme endepunkt som iPhone.
  assert.match(x, /KalSchool\.typeName\(e\)/);
  assert.match(x, /KalSchool\.repeatName\(e\.repeatRule\)/);
  assert.match(x, /KalSchool\.mapURL\(e\)/);
  assert.match(x, /KalNet\.send\("POST", "\/api\/kalender\/events\/" \+ KalNet\.enc\(id\) \+ "\/copy"/);
  assert.match(x, /MacPill\(title: "Kopier til Personlig"/);
  assert.match(x, /!e\.editable && !e\.pending/);
  // KalSchoolCore er med i Mac-målet (SharedKal/Core).
  const yml = raw('project.yml');
  const mac = yml.slice(yml.indexOf('\n  KalenderMac:\n'), yml.indexOf('\n  KalenderMac:\n') + 900);
  assert.match(mac, /- SharedKal\/Core\n/);
});

test('Q26: «Lær Glimt hva dette er…» finnes i den delte Kalenderen (Glimt husker, per bruker på serveren)', () => {
  const l = code('Kalender/Sources/KalLearn.swift');
  assert.match(l, /KalNet\.send\("POST", "\/api\/glimt\/memory", json: body/);
  assert.match(l, /"\/api\/glimt\/memory\/" \+ String\(id\) \+ "\/apply"/);
  assert.match(l, /"\/api\/kalender\/events\/" \+ KalNet\.enc\(id\)/);
  assert.match(code('Kalender/Sources/KalEdit.swift'), /KalLearnModel\.shared\.suggest\(o\["suggestMemory"\] as\? \[String: Any\]\)/);
  assert.match(code('Kalender/Sources/KalApp.swift'), /KalLearnSheet\(\)/);
  assert.match(code('Kalender/Sources/KalDetailExtras.swift'), /KalLearnModel\.shared\.open\(e\)/);
});

test('Q26: Ny hendelse har Gjenta, Merknad og «✦ Beskriv med Glimt» (POST /api/kalender/describe), og et utfylt skjema fra lenke', () => {
  const st = code('Kalender/Sources/KalStore.swift');
  assert.match(st, /var note: String = ""\n\s+var repeatRule: String = "none"\n\s+var error: String = ""/);
  assert.match(st, /if let r = ev\.repeatRule, r != "none" \{ body\["repeat"\] = r \}/);
  // Notatet (f.eks. en innlimt melding) vinner over «Lagt til av Glimt».
  assert.match(st, /if !ev\.note\.isEmpty \{ body\["note"\] = ev\.note \} else if !ev\.src\.isEmpty/);
  const x = code('Kalender/Sources/KalNewExtras.swift');
  assert.match(x, /Picker\("Gjenta", selection: \$f\.repeatRule\)/);
  assert.match(x, /TextField\("Merknad", text: \$f\.note/);
  assert.match(x, /KalNet\.send\("POST", "\/api\/kalender\/describe", json: \["text": text, "today": KalD\.todayKey\(\)\]/);
  const sh = code('Kalender/Sources/KalSheets.swift');
  assert.match(sh, /if !editing \{ KalDescribeBox\(f: \$f\) \}/);
  assert.match(sh, /KalNewMore\(f: \$f\)/);
  // Rediger: merknad og gjentakelse sendes bare når de er endret.
  const ed = code('Kalender/Sources/KalEdit.swift');
  assert.match(ed, /if noteChanged \{ body\["note"\] = f\.note \}/);
  assert.match(ed, /if repeatChanged \{ body\["repeat"\] = f\.repeatRule \}/);
  // kalender://ny?title=… åpner skjemaet utfylt (lagrer ingenting).
  const l = code('Kalender/Sources/KalLinks.swift');
  assert.match(l, /if let t = q\("title"\) \{\n\s+s\.openPrefilled\(title: t, date: q\("date"\)/);
  assert.match(x, /presentNew46\(f\)/);
});

test('Q26: Homelabs egne kalenderdata (Oversikt, Mer, brief, Glimt, Chat, widgetbufferen) er en tynn fasade, KalenderData', () => {
  const d = code('FinansHub/Sources/KalenderData.swift');
  assert.match(d, /final class KalenderData \{/);
  assert.match(d, /"\/kalender\?from=\\\(from\)&to=\\\(to\)"/);
  assert.match(d, /WidgetShared\.defaults\.set\(d, forKey: Cal26\.cacheKey\)/);
  assert.match(d, /static let prefix: String = "kal26-"/, 'samme prefiks, så planlagte påminnelser byttes ut');
  // Ingen andre filer bruker den gamle kalendermodellen.
  const users = swiftFiles(join(IOS, 'FinansHub', 'Sources')).map((f) => relative(IOS, f))
    .filter((f) => !/\/HomelabKalender[^/]*\.swift$/.test(f) && /\bCal26Model\b/.test(code(f)));
  assert.deepEqual(users, []);
  // Oversikt-kortet og widget-forhåndsvisningene.
  assert.match(code('FinansHub/Sources/PaperPages.swift'), /AnyView\(KalenderHjemkort\(\)\)/);
  assert.match(code('FinansHub/Sources/KalenderInApp.swift'), /e\.widgetPreview = \{ AnyView\(KalenderWidgetVisning\(\)\) \}/);
  assert.match(code('Kalender/Sources/KalOverview.swift'), /if let preview = KalEmbed84\.shared\.widgetPreview/);
});

test('Q26: den gamle kalenderen (HomelabKalender*.swift) er fjernet, og ingen kode bruker modellene dens', () => {
  const src = join(IOS, 'FinansHub', 'Sources');
  assert.deepEqual(readdirSync(src).filter((n) => n.startsWith('HomelabKalender')), []);
  const gamle = /\b(Cal26Model|Cal27Model|Cal27Form|Cal27Calendar|Cal26Page|Cal27Page|Cal32b|Cal32bSearch|Cal27Choice|Cal27CloseButton|Cal29NowCard|Memory33LearnSheet|stayInHomelab)\b/;
  const treff = swiftFiles().map((f) => relative(IOS, f)).filter((f) => gamle.test(code(f)));
  assert.deepEqual(treff, []);
  // Innganger: kalenderfanen, Mer, Oversikt-kortet, Chat, briefen og widget-lenkene går til Kalender (KalLink33).
  const link = code('FinansHub/Sources/KalenderLink.swift');
  assert.match(link, /if Kal84\.on \|\| !installed \{\n\s+Kal84Host\.shared\.show\(e\)/);
  assert.match(code('FinansHub/Sources/PaperStore.swift'), /if t == "kalender" && KalLink33\.today\(\) \{ return \}/);
  assert.doesNotMatch(code('FinansHub/Sources/Paper.swift'), /case "kalender":/);
  // Hurtigregistreringen åpner det utfylte skjemaet i Kalender.
  const q = code('FinansHub/Sources/QuickAddModel.swift');
  assert.match(q, /KalLink33\.open\(Quick29Model\.formLink\(f, text: text, error: error\)\)/);
  assert.match(q, /c\.host = "ny"/);
  // Chat beholder fullskjerm og ‹ tilbake.
  assert.match(raw('FinansHub/Sources/ChatPage.swift'), /\nenum Nav27 \{/);
});

test('Q34 (E-B12): appene viser «Slå sammen kalenderne: N → 4?» med ja/nei når serveren sender migration.proposed (iPhone, iPad, Mac)', () => {
  const core = code('SharedKal/Core/KalCalendarsCore.swift');
  assert.match(core, /out\.proposed = KalParse\.bool\(m, "proposed"\) \?\? false/);
  assert.match(core, /out\.moved = KalParse\.int\(m, "moved"\) \?\? 0/);
  assert.match(core, /"Slå sammen kalenderne: " \+ String\(m\.from\) \+ " → " \+ String\(m\.to\) \+ "\?"/);
  assert.match(core, /guard m\.proposed, !m\.done else \{ return nil \}/);
  // Ja = POST …/migration (samme som web). Ingenting kjøres uten ja.
  assert.match(core, /KalNet\.send\("POST", "\/api\/kalender\/calendars\/migration", json: \[:\]/);
  const web = readFileSync(join(import.meta.dirname, '..', 'public', 'js', 'kalender-oppsett.js'), 'utf8');
  assert.match(web, /fetch\('\/api\/kalender\/calendars\/migration', \{ method: 'POST'/);
  // iPhone/iPad (og Homelab, KAL_EMBED): over kalenderen og i Kalendere.
  const st = code('Kalender/Sources/KalStore.swift');
  assert.match(st, /mergeProposal = KalMergeOffer\.pending\(KalCals39\.migration, seenKey: KalStore\.mergeSeenKey\)/);
  const k = code('Kalender/Sources/KalMerge.swift');
  assert.match(k, /KalPill\(title: s\.merging \? "Slår sammen …" : "Slå sammen"/);
  assert.match(k, /KalPill\(title: "Ikke nå"/);
  assert.match(k, /KalCalAPI39\.acceptMigration\(\)/);
  assert.match(code('Kalender/Sources/KalApp.swift'), /KalMergeBanner\(\)/);
  assert.match(code('Kalender/Sources/KalCalendars.swift'), /KalMergeBanner\(floating: false\)/);
  // Mac.
  assert.match(code('KalenderMac/Sources/MacStore.swift'), /mergeProposal = KalMergeOffer\.pending\(KalCals39\.migration, seenKey: MacStore\.mergeSeenKey\)/);
  const mac = code('KalenderMac/Sources/MacMerge.swift');
  assert.match(mac, /KalCalAPI39\.acceptMigration\(\)/);
  assert.match(mac, /MacPill\(title: "Ikke nå"/);
  assert.match(code('KalenderMac/Sources/MacRoot.swift'), /MacMergeBanner\(\)/);
});

test('Q26: Oversikt har kortene A–E fra den gamle kalendersiden, som kan flyttes og skjules (kalOrder/kalHidden i /api/me/layout)', () => {
  const o = code('Kalender/Sources/KalOverview.swift');
  assert.match(o, /static let cardKeys: \[String\] = \["A", "B", "C", "D", "E"\]/);
  // Samme kortnøkler som serveren godtar (KAL_CARDS i server/mobile.js).
  const srv = readFileSync(join(import.meta.dirname, '..', 'server', 'mobile.js'), 'utf8');
  assert.match(srv, /const KAL_CARDS = \['A', 'B', 'C', 'D', 'E'\]/);
  assert.match(o, /KalNet\.get\("\/api\/me\/layout"/);
  assert.match(o, /let body: \[String: Any\] = \["kalOrder": order, "kalHidden": Array\(hidden\)\.sorted\(\)\]/);
  assert.match(o, /KalNet\.send\("PUT", "\/api\/me\/layout", json: body/);
  for (const f of ['func move(', 'func hide(', 'func show(', 'func reset(']) assert.ok(o.includes(f), f);
  assert.match(o, /if visible\.count <= 1 \{ return \}/, 'minst ett kort synlig');
  for (const c of ['KalNowCard(now: now)', 'KalTestsCard()', 'KalCalsCard()', 'KalViewsCard()', 'KalWidgetsCard()']) assert.ok(o.includes(c), c);
  // Prøver og frister: nedtellingen er serverens daysLeft (Oslo-tid); appen regner ikke selv, og uten feltet vises ingen.
  const sc = code('SharedKal/Core/KalSchoolCore.swift');
  assert.match(sc, /static func daysLeft\(_ e: KalEvent\) -> Int\? \{\s*e\.daysLeft\s*\}/);
  assert.doesNotMatch(sc, /KalD\.daysBetween\(today, e\.day\)/);
  assert.match(sc, /static func urgent\(_ n: Int\) -> Bool \{ n <= 7 \}/);
  assert.match(o, /let n: Int\? = KalSchool\.daysLeft\(e\)/);
  assert.match(o, /KalSchool\.inText\(x\)/);
  assert.match(o, /if !when\.isEmpty \{/);
  // Innganger: sidemenyen (iPhone), sidepanelet (iPad) og kalender://oversikt.
  assert.doesNotMatch(code('Kalender/Sources/KalDrawer.swift'), /overviewRow|s\.overviewOpen = true/);
  assert.doesNotMatch(code('Kalender/Sources/KalPad.swift'), /overviewRow|s\.overviewOpen = true/);
  assert.match(code('Kalender/Sources/KalLinks.swift'), /case "oversikt", "prover":\n\s+s\.overviewOpen = true/);
  assert.match(code('Kalender/Sources/KalApp.swift'), /if s\.overviewOpen \{\n\s+KalOverviewView\(\)/);
});

test('Hendelser har samme høyde og faste knapper over feltene i Ny og Rediger', () => {
  const sh = code('Kalender/Sources/KalSheets.swift');
  assert.match(sh, /KalSheetFrame\(maxFraction: 1\) \{ content \}/);
  assert.match(sh, /private var content: some View \{\s+header\s+ScrollView/);
  assert.match(sh, /KalSheetFrame\(maxFraction: 1, behindKeyboard: true\) \{\s+KalNewTop44\([^\n]+\)\s+ScrollView/);
  assert.match(sh, /accessibilityLabel\(editing \? "Lagre" : "Legg til"\)\s+\.disabled\(!ok\)/);
  assert.match(sh, /Picker\("Varsel", selection: \$rem\)/);
  assert.match(sh, /if let back \{ s\.detId = back \}/);
});

test('Måned viser planen for valgt dag og bruker samme dato for nye hendelser', () => {
  const month = code('Kalender/Sources/KalMonth.swift');
  assert.match(month, /let key = pageAnchor \?\? s\.anchor/);
  assert.match(month, /KalSelectedDay\(key: key\)/);
  assert.match(month, /KalAgendaRows\(key: key\)/);
  assert.match(month, /s\.go\(view: "uke", day: key\)/);
  assert.match(month, /s\.newOn44\(day: key\)/);
  assert.match(code('Kalender/Sources/KalNewEvent.swift'), /if view == "mnd" \{ return KalD\.valid\(anchor\) \? anchor : tk \}/);
  for (const file of ['KalHeader', 'KalMonth', 'KalSettings']) {
    assert.match(code('Kalender/Sources/' + file + '.swift'), /@AppStorage\("kal\.monthAgenda"\) private var agenda = false/);
  }
});

test('iPad gir måneden plass før sidepanelet og lar brukeren velge dagsliste eller tidslinje', () => {
  const pad = code('Kalender/Sources/KalPad.swift');
  assert.match(pad, /let available = geo\.size\.width - \(dayPane \? paneW \+ 1 : 0\)/);
  assert.match(pad, /let canInline = available >= sideW \+ 472/);
  const wide = code('Kalender/Sources/KalWideLayout.swift');
  assert.match(wide, /if showList \{\s+KalAgendaRows\(key: key\)\s+\} else \{[\s\S]*?timeline/);
});

test('iPad beholder sidepanelet når kalender og hendelse deler arbeidsflaten', () => {
  const pad = code('Kalender/Sources/KalPad.swift');
  const root = code('Kalender/Sources/KalApp.swift');
  const bar = code('Kalender/Sources/KalTopBar.swift');
  assert.match(root, /pad && g.size.width >= 780/);
  assert.match(root, /if !splitDetail, let id = s.detId/);
  assert.match(pad, /if let detail[\s\S]*KalDetailSheet\(e: detail, embedded: true\)/);
  assert.match(pad, /let inline = canInline && m.sideOpen/);
  assert.match(pad, /KalCloudProfile\(\)/);
  assert.doesNotMatch(bar, /KalCloudProfile/);
});

test('Skjold-tjenestene har logoer, lokale favoritter og Cloud-adresser i Kalender', () => {
  const menu = code('Kalender/Sources/KalServiceMenu.swift');
  assert.match(menu, /@AppStorage\("kal.serviceFavorites"\)/);
  assert.match(menu, /KalNet.get\("\/api\/apps\?her=kalender"/);
  assert.match(code('Kalender/Sources/KalHeader.swift'), /popover\(isPresented: \$apps\) \{ KalServiceMenu\(\) \}/);
  const catalog = readFileSync(join(IOS, '../../server/cloud/tjenester.js'), 'utf8');
  const ids = [...catalog.matchAll(/\{ id: '([a-z]+)', name:/g)].map(m => m[1]);
  assert.ok(ids.length >= 16);
  for (const id of ids) {
    assert.ok(menu.includes('"' + id + '"'), id);
    assert.ok(existsSync(join(IOS, 'Kalender/Sources/ServiceIcons/KalService-' + id + '.png')), id);
  }
  assert.match(code('Kalender/Sources/KalTopBar.swift'), /anchor == KalD.key\(context.date\)/);
});
