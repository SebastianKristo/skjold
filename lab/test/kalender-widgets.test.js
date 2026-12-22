// Prompt 70 (KAL70): Kalender-appene – NÅ-kortet fjernet, widgets etter Kalender Widgets.dc.html (iOS, Material You, One UI),
// Innstillinger → Widgets og «Kalender på hjemskjermen». Swift/Kotlin bygges ikke her (Kotlin typesjekkes med stubber utenfor
// npm test); dette er kildesjekker av det som er lett å ødelegge igjen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
/** Kode uten kommentarer. */
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
const IOS = 'apps/ios';
const AND = 'apps/android/kalender/src/main';
const KT = `${AND}/java/no/kristo/kalender`;

test('NÅ/NESTE-kortet øverst er borte på Mac, iPad og web', () => {
  const mac = code(`${IOS}/KalenderMac/Sources/MacRoot.swift`);
  assert.doesNotMatch(mac, /MacNextBanner/);
  assert.match(mac, /MacToolbar\(win: win\)\s*Rectangle\(\)\.fill\(t\.line\)\.frame\(height: 1\)/, 'rutenettet rett under verktøylinjen');
  assert.doesNotMatch(code(`${IOS}/Kalender/Sources/KalPad.swift`), /KalPad42Next/);
  const web = code('public/js/kalender.js');
  assert.doesNotMatch(web, /nextBanner\(\)/);
  assert.match(web, /k39\.toolbar\(k38\.appMode\(\)\)\}<div class="k39-line">/);
  assert.doesNotMatch(code('public/js/kalender-oppsett.js'), /export function nextBanner|k39-nx/);
  assert.doesNotMatch(read('public/css/pages/kalender.css'), /\.k39-nx/);
});

test('iOS-widgets: fasitens tekster, farger og lenker', () => {
  const w = code(`${IOS}/KalenderWidgets/Sources/KalWidgets.swift`);
  const t = code(`${IOS}/KalenderWidgets/Sources/KalWidgetText.swift`);
  assert.match(w, /#fffdf8/);
  assert.match(w, /#211e19/);
  assert.match(w, /Circle\(\).fill\(pal.acc\).widgetAccentable/);
  assert.match(w, /KalWData.dayURL\(KalD.key\(date\)\)/);
  assert.match(w, /KalWList70\(entry: entry, pal: pal, max: 4, spacing: 10\)/);
  assert.match(w, /KalWConditions\(entry: entry/);
  assert.match(w, /\.privacySensitive\(\)/);
  assert.match(t, /if KalWPrefs70.privateMode \{ return "" \}/);
  assert.match(t, /KalWPrefs70.privateMode \? "Opptatt" : KalBd41/);
  assert.match(w, /\.frame\(width: 88, alignment: \.leading\)/);
  assert.match(w, /KalWList70\(entry: entry, pal: pal, max: 3, spacing: 9\)/);
  assert.match(w, /KalWList70\(entry: entry, pal: pal, max: 2, spacing: 12\)/, 'stor: to neste under måneden');
  assert.match(w, /KalWPlus70\(pal: pal\)/);
  assert.match(w, /"Ingen flere i dag"/);
  assert.match(w, /\.accessoryRectangular, \.accessoryCircular, \.accessoryInline/);
  assert.match(w, /"  ▦ "/, 'inline: «Man 26.  ▦ 15:15 Tannlege»');
  assert.match(w, /\.widgetAccentable\(\)/);
  assert.match(w, /containerBackground\(\.fill\.tertiary, for: \.widget\)/, 'tonet modus / StandBy');
  assert.match(t, /"Frist " \+ KalD\.hm\(s\)/);
  assert.match(t, /"Hele dagen"/);
  assert.match(t, /return wd \+ " " \+ String\(KalD\.dayOfMonth\(d\)\) \+ "\."/, '«Tir 28.»');
  assert.match(w, /if start > now && start < limit \{ out\.append\(start\) \}/, 'tidslinje ved start og slutt');
  assert.match(w, /hidden\.formUnion\(KalWPrefs70\.off\)/, 'Innstillinger → Widgets');
});

test('iOS/Mac: Innstillinger → Widgets og kortet én gang etter oppdateringen', () => {
  const p = code(`${IOS}/SharedKal/Core/KalWidgetPrefs.swift`);
  assert.match(p, /"kal70\.w\.off"/);
  assert.match(p, /if KalGroup\.defaults\.object\(forKey: doneKey\) == nil \{ return true \}/, '«Skjul fullførte i dag» er på som standard');
  const s = code(`${IOS}/Kalender/Sources/KalSettings.swift`);
  assert.match(s, /page\("Widgeter"\) \{ KalWSettings70\(\)[\s\S]*?Label\("Widgeter", systemImage:/);
  const k = code(`${IOS}/Kalender/Sources/KalWidgetSettings.swift`);
  assert.match(k, /"Kalender på hjemskjermen"/);
  assert.match(k, /"Hold inne på hjemskjermen og legg til Kalender-widgeten\."/);
  assert.match(k, /"Senere"/);
  assert.match(k, /"Legg til widget"/);
  assert.match(k, /!seen && s\.loggedIn && m\.whatsNew == nil/);
  assert.match(code(`${IOS}/Kalender/Sources/KalApp.swift`), /\.overlay \{ KalWIntro70Host\(\) \}/);
  assert.match(code(`${IOS}/KalenderMac/Sources/MacSettings.swift`), /section\("WIDGETS"\) \{ MacWidgets70Section\(\) \}/);
});

test('Android: Material You (Glance) og One UI med samme mottakere', () => {
  const w = code(`${KT}/widget/UkeOgManedWidgets.kt`);
  assert.match(w, /GlanceTheme\.colors/, 'dynamiske farger');
  assert.match(w, /Build\.MANUFACTURER\.equals\("samsung", ignoreCase = true\)/);
  assert.match(w, /0xFF1259C3/, 'One UI-blå');
  assert.match(w, /0xC7FFFFFF/, 'hvit 78 %');
  assert.match(w, /cornerRadius\(28\.dp\)/);
  assert.match(w, /LazyColumn\(/, 'agendaen kan scrolles');
  assert.match(w, /actionRunCallback<KalMonthNav70>/, '‹ › uten å åpne appen');
  assert.match(w, /"Ingen flere i dag"/);
  assert.match(w, /hendelser igjen i dag/);
  assert.match(w, /requestPinAppWidget/);
  const old = code(`${KT}/widget/KalWidgets.kt`);
  assert.match(old, /SizeMode\.Responsive\(AGENDA_SIZES\)/);
  assert.match(old, /KalWeek70Widget\(\), KalMonth70Widget\(\)/);
  assert.match(old, /KalSync\.scheduleEdges\(ctx\)/);
  const m = read(`${AND}/AndroidManifest.xml`);
  assert.match(m, /\.widget\.KalWeek70Receiver/);
  assert.match(m, /\.widget\.KalMonth70Receiver/);
  for (const f of ['xml/kal_widget_week70.xml', 'xml/kal_widget_month70.xml', 'layout/kal_prev_week70.xml', 'layout/kal_prev_month70.xml']) {
    assert.ok(existsSync(join(ROOT, AND, 'res', f)), f);
  }
  assert.match(read(`${AND}/res/xml/kal_widget_month70.xml`), /android:targetCellHeight="4"/);
  assert.match(read(`${AND}/res/values/strings.xml`), /kal_widget_week70_desc/);
});

test('Android: Innstillinger → Widgets og introkortet', () => {
  const s = code(`${KT}/ui/Innstillinger.kt`);
  assert.match(s, /group\("Widgeter", [^\n]*\) \{\s*Widgets70Section\(vm\)/);
  assert.doesNotMatch(s, /LinkRow35\("Widgets"/, 'den gamle toast-raden er borte');
  const u = code(`${KT}/ui/WidgetInnstillinger.kt`);
  assert.match(u, /"Skjul fullførte i dag"/);
  assert.match(u, /"Kalender på hjemskjermen"/);
  assert.match(u, /if \(seen \|\| vm\.k51\.news != null\) return/);
  assert.match(code(`${KT}/ui/KalRoot.kt`), /Intro70Host\(vm\)/);
});

test('versjonsnumre er ikke endret for hånd (CHANGELOG.md, CI og releasene setter dem)', () => {
  // Uten -PversionName fra CI brukes den øverste versjonen i CHANGELOG.md (test/app-versjon.test.js).
  assert.match(read('apps/android/kalender/build.gradle.kts'), /\?: rootProject\.extra\["appVersjon"\]/);
  assert.doesNotMatch(read(`${IOS}/project.yml`), /MARKETING_VERSION: "1\.1/);
});

test('Kalender: begge Android-stilene kan velges og oppdateres uansett produsent', () => {
  for (const style of ['Pixel', 'Galaxy']) {
    assert.ok(read(AND + '/AndroidManifest.xml').includes('.widget.' + style + 'CalendarReceiver'));
    assert.ok(code(KT + '/widget/KalWidgets.kt').includes(style + 'CalendarWidget()'));
    const xml = read(AND + '/res/xml/kal_widget_' + style.toLowerCase() + '.xml');
    assert.match(xml, /horizontal\|vertical/);
    assert.match(xml, /updatePeriodMillis="0"/);
  }
});
