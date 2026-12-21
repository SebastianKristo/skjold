// Prompt 57: TestFlight-opplasting fra GitHub Actions (lab-testflight.yml i skjold, docs/testflight.md).
// Arbeidsflytene ligger i skjold-repoets .github/workflows/ (én mappe over lab/) etter flyttingen fra torskenes-verden.
// Kildetest: workflowen bruker App Store Connect-nøkkelen uten å skrive den ut, sletter nøkkelfila uansett utfall,
// hopper pent over uten hemmeligheter, og begge appene har ITSAppUsesNonExemptEncryption i Info.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = (p) => readFileSync(join(ROOT, p), 'utf8');
const WF = raw('../.github/workflows/lab-testflight.yml');
const HEMMELIGHETER = ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_P8', 'APPLE_TEAM_ID'];

/** Stegene i workflowen som tekstblokker (fra «- name:» til neste). */
function steg(wf) {
  return wf.split(/\n(?=\s+- name: )/).filter((b) => /^\s+- name: /.test(b));
}

test('workflowen kan startes manuelt med valg av app, og kjører av seg selv når iOS-koden på main endres', () => {
  assert.match(WF, /workflow_dispatch:/);
  assert.match(WF, /options:\s*\[\s*alle,\s*homelab,\s*kalender,\s*kalender-mac,\s*huske,\s*huske-mac\s*\]/);
  // I skjold lastes hvert nytt iOS-bygg på main opp. Release (lab-release.yml) starter ikke en ekstra opplasting.
  assert.match(WF, /push:\s*\n\s*branches: \[main\]\s*\n\s*paths:\s*\n\s*- 'lab\/apps\/ios\/\*\*'/);
  assert.doesNotMatch(WF, /tags:\s*\[/, 'ingen opplasting ved tag-push');
  // Nøkkelen kan ligge som hel .p8 (ASC_KEY_P8) eller base64 (ASC_KEY_P8_BASE64).
  assert.match(WF, /secrets\.ASC_KEY_P8 != '' \|\| secrets\.ASC_KEY_P8_BASE64 != ''/);
  // Begge appene med riktige skjema og bundle-id.
  assert.match(WF, /"scheme":\s*"FinansHub"/);
  assert.match(WF, /"scheme":\s*"Kalender"/);
});

test('bruker alle fire hemmelighetene, men skriver dem aldri ut', () => {
  for (const h of HEMMELIGHETER) assert.match(WF, new RegExp(`secrets\\.${h}\\b`), h);
  // Ingen echo/printf/cat av hemmelighetene eller nøkkelfila til loggen. Dekodingen går rett til fil.
  for (const linje of WF.split('\n')) {
    if (/^\s*#/.test(linje)) continue;
    assert.doesNotMatch(linje, /echo[^|>]*\$\{?\{?\s*(secrets\.|ASC_KEY_P8|ASC_KEY_ID|ASC_ISSUER_ID|TEAM_ID)/, linje);
    assert.doesNotMatch(linje, /\bcat\b[^|]*AuthKey/, linje);
    assert.doesNotMatch(linje, /set -x|ACTIONS_STEP_DEBUG/, linje);
  }
  // secrets.* brukes bare i env-blokker (ikke rett i run-skript eller if-uttrykk).
  for (const b of steg(WF)) {
    const run = b.split(/\n\s+run: \|/)[1] || '';
    assert.doesNotMatch(run, /secrets\./, `secrets direkte i run: ${b.split('\n')[0].trim()}`);
  }
  assert.doesNotMatch(WF, /if:[^\n]*secrets\./);
  // Nøkkelfila dekodes med streng umask til RUNNER_TEMP.
  assert.match(WF, /umask 077/);
  assert.match(WF, /base64 --decode > "\$RUNNER_TEMP\/AuthKey_/);
});

test('hopper pent over når hemmelighetene mangler', () => {
  assert.match(WF, /Mangler TestFlight-hemmeligheter/);
  assert.match(WF, /needs\.hemmeligheter\.outputs\.klar == 'true'/);
});

test('nøkkelfila og nøkkelringen slettes i et if: always()-steg', () => {
  const rydd = steg(WF).find((b) => /if:\s*always\(\)/.test(b) && /rm -f[^\n]*AuthKey_/.test(b));
  assert.ok(rydd, 'mangler ryddesteg med if: always() som sletter AuthKey_*.p8');
  assert.match(rydd, /security delete-keychain/);
});

test('signerer automatisk med API-nøkkelen (ingen profiler i hemmeligheter; .p12 bare som valgfritt fast sertifikat)', () => {
  for (const flagg of ['-allowProvisioningUpdates', '-authenticationKeyPath', '-authenticationKeyID', '-authenticationKeyIssuerID']) {
    assert.ok(WF.split(flagg).length - 1 >= 2, `${flagg} både i archive og -exportArchive`);
  }
  assert.match(WF, /-exportArchive/);
  assert.match(WF, /CODE_SIGN_STYLE=Automatic/);
  const kode = WF.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.doesNotMatch(kode, /mobileprovision/);
});

test('fast sertifikat: valgfri .p12 importeres i den midlertidige nøkkelringen, slettes, og appene bygges én om gangen', () => {
  // Uten fast sertifikat lager Xcode et nytt på hver kjøring, og kontoen når taket («maximum number of certificates»).
  assert.match(WF, /max-parallel: 1/);
  assert.match(WF, /CERT_B64: \$\{\{ secrets\.IOS_CERT_P12_BASE64 \}\}/);
  assert.match(WF, /CERT_PASSWORD: \$\{\{ secrets\.IOS_CERT_PASSWORD \}\}/);
  assert.match(WF, /if \[ -n "\$CERT_B64" \]; then/);
  assert.match(WF, /security import "\$RUNNER_TEMP\/signering\.p12" -k "\$KC"/);
  assert.match(WF, /rm -f "\$RUNNER_TEMP\/signering\.p12"/);
  assert.match(WF, /maximum number of certificates/);
  // Ryddesteget fjerner også .p12-fila.
  assert.match(WF, /if: always\(\)[\s\S]*"\$RUNNER_TEMP\/signering\.p12"/);
});

test('build-nummer fra tidspunktet og marketing-versjon fra øverste ## [x.y.z] i CHANGELOG.md', () => {
  assert.match(WF, /CURRENT_PROJECT_VERSION="\$BUILD"/);
  assert.match(WF, /BUILD=\$\(TZ=Europe\/Oslo date \+%y%m%d\.%H%M\)/);
  assert.match(WF, /MARKETING_VERSION="\$V"/);
  assert.match(WF, /CHANGELOG\.md/);
});

test('ExportOptions for TestFlight: app-store-connect, upload, automatisk, team fra hemmeligheten', () => {
  // I skjold skrives eksportvalgene i jobben (ingen .github/ios-ExportOptions-testflight.plist).
  const verdi = (k) => WF.match(new RegExp(`<key>${k}</key><string>([^<]*)</string>`))?.[1];
  assert.equal(verdi('method'), 'app-store-connect');
  assert.equal(verdi('destination'), 'upload');
  assert.equal(verdi('signingStyle'), 'automatic');
  assert.equal(verdi('teamID'), '$TEAM_ID');
  assert.match(WF, /ExportOptions-testflight\.plist/);
  // Den signerte IPA-en i lab-release.yml bruker fortsatt manuell signering (valgfri, med .p12 og profil).
  assert.match(raw('../.github/workflows/lab-release.yml'), /<key>signingStyle<\/key><string>manual<\/string>/);
});

test('ITSAppUsesNonExemptEncryption = NO for Homelab og Kalender i project.yml', () => {
  const y = raw('apps/ios/project.yml');
  for (const [target, plist] of [['FinansHub', 'FinansHub/Info.plist'], ['Kalender', 'Kalender/Info.plist']]) {
    const start = y.indexOf(`\n  ${target}:\n`);
    assert.ok(start >= 0, target);
    const slutt = y.slice(start + 1).search(/\n {2}[A-Za-z]+:\n/);
    const blokk = y.slice(start, start + 1 + slutt);
    const info = blokk.slice(blokk.indexOf(`path: ${plist}`));
    assert.match(info, /\n\s+ITSAppUsesNonExemptEncryption: false\n/, target);
  }
});

test('App Group og HealthKit står i entitlements for de riktige targetene', () => {
  const y = raw('apps/ios/project.yml');
  const blokk = (t) => { const s = y.indexOf(`\n  ${t}:\n`); return y.slice(s, s + 1 + y.slice(s + 1).search(/\n {2}[A-Za-z]+:\n/)); };
  for (const t of ['FinansHub', 'FinansHubWidgets', 'Kalender', 'KalenderWidgets']) {
    assert.match(blokk(t), /com\.apple\.security\.application-groups:\s*\n\s+- group\.no\.kristo\.finanshub/, t);
  }
  assert.match(blokk('FinansHub'), /com\.apple\.developer\.healthkit: true/);
  for (const t of ['FinansHubWidgets', 'Kalender', 'KalenderWidgets']) assert.doesNotMatch(blokk(t), /healthkit/, t);
});

test('ingen App Store Connect-nøkkel (.p8) i repoet', () => {
  const hits = [];
  const gå = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', 'build', '.gradle', 'dist', 'data'].includes(e.name)) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) gå(p); else if (/\.p8$/i.test(e.name) || /^AuthKey_/.test(e.name)) hits.push(relative(ROOT, p));
    }
  };
  gå(ROOT);
  assert.deepEqual(hits, []);
});

test('dokumentasjonen finnes og er lenket fra README og CLAUDE.md', () => {
  assert.ok(existsSync(join(ROOT, 'docs/testflight.md')));
  const d = raw('docs/testflight.md');
  for (const h of HEMMELIGHETER) assert.match(d, new RegExp(h), h);
  assert.match(d, /group\.no\.kristo\.finanshub/);
  assert.match(d, /Admin/);
  assert.match(raw('README.md'), /docs\/testflight\.md/);
  assert.match(raw('CLAUDE.md'), /docs\/testflight\.md/);
});

test('Push i TestFlight-bygget: aps-environment bare for Homelab, bare i TestFlight-jobben, og sjekket i signaturen', () => {
  const wf = readFileSync(join(ROOT, '../.github/workflows/lab-testflight.yml'), 'utf8');
  // Legges inn etter xcodegen, bare for hovedappen (Live Activities og varsler), og sjekkes etter arkiveringen.
  assert.match(wf, /PlistBuddy -c "Add :aps-environment string development" FinansHub\/FinansHub\.entitlements/);
  assert.match(wf, /if \[ "\$SCHEME" = FinansHub \]/);
  assert.match(wf, /grep -q aps-environment/);
  // De usignerte byggene (lab-release.yml, lab-android.yml) og project.yml får ikke push, så sideloading virker som før.
  for (const f of ['../.github/workflows/lab-release.yml', '../.github/workflows/lab-android.yml', 'apps/ios/project.yml']) {
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /aps-environment:|Add :aps-environment/, f);
  }
  const doc = readFileSync(join(ROOT, 'docs/testflight.md'), 'utf8');
  assert.match(doc, /Push Notifications/);
  assert.match(doc, /apns_env|Miljø.*produksjon/);
});

test('Kalender for Mac i TestFlight: egen app i matrisen, sandkassen uten unntak, oppdatereren av og App Group med team', () => {
  const wf = readFileSync(join(ROOT, '../.github/workflows/lab-testflight.yml'), 'utf8');
  assert.match(wf, /options: \[alle, homelab, kalender, kalender-mac, huske, huske-mac\]/);
  assert.match(wf, /"scheme": "KalenderMac", "bundle": "no\.kristo\.kalender", "widget": "KalenderMacWidgets", "mal": "generic\/platform=macOS"/);
  // Universelt kjøp: samme bundle-id-er som iPhone-appen i TestFlight-bygget.
  assert.ok(wf.includes(String.raw`PRODUCT_BUNDLE_IDENTIFIER = no\.kristo\.kalender\.mac\.widgets;/PRODUCT_BUNDLE_IDENTIFIER = no.kristo.kalender.widgets;`));
  assert.ok(wf.includes(String.raw`PRODUCT_BUNDLE_IDENTIFIER = no\.kristo\.kalender\.mac;/PRODUCT_BUNDLE_IDENTIFIER = no.kristo.kalender;`));
  assert.match(wf, /"plugins": "Contents\/PlugIns", "mac": true/);
  assert.match(wf, /Delete :com\.apple\.security\.temporary-exception\.files\.absolute-path\.read-write/);
  assert.match(wf, /Delete :com\.apple\.security\.temporary-exception\.files\.absolute-path\.read-only/);
  assert.match(wf, /group\.no\.kristo\.kalender/);
  assert.match(wf, /EKSTRA=\(KAL_APP_STORE=YES "CODE_SIGN_IDENTITY=Apple Development"\)/);
  assert.match(wf, /"\$\{EKSTRA\[@\]\}"/);
  // project.yml: flagget er NO som standard (DMG-en fra lab-release.yml har oppdatereren), Info-nøkkelen leses av appen.
  const y = readFileSync(join(ROOT, 'apps/ios/project.yml'), 'utf8');
  const mac = y.slice(y.indexOf('\n  KalenderMac:\n'), y.indexOf('\n  KalenderMacWidgets:\n'));
  assert.match(mac, /KAL_APP_STORE: "NO"/);
  assert.match(mac, /KalAppStore: "\$\(KAL_APP_STORE\)"/);
  assert.match(mac, /ITSAppUsesNonExemptEncryption: false/);
  assert.match(mac, /temporary-exception/, 'DMG-bygget beholder unntakene for sin egen oppdaterer');
  const upd = readFileSync(join(ROOT, 'apps/ios/KalenderMac/Sources/MacUpdater.swift'), 'utf8');
  assert.match(upd, /static let appStore: Bool = \(Bundle\.main\.object\(forInfoDictionaryKey: "KalAppStore"\) as\? String\) == "YES"/);
  assert.match(upd, /if MacUpdater43\.appStore \{ return \}/);
  assert.match(upd, /guard !MacUpdater43\.appStore, autoDl/);
});

test('Apple Watch i TestFlight: klokka bygges inn i Homelab-appen bare i TestFlight-bygget', () => {
  const wf = readFileSync(join(ROOT, '../.github/workflows/lab-testflight.yml'), 'utf8');
  // Før xcodegen: FinansHub får HomelabWatch som innebygd avhengighet (Watch/FinansHubWatch.app), bare for Homelab.
  const i = wf.indexOf('Klokka i Homelab-appen'), x = wf.indexOf('xcodegen generate');
  assert.ok(i > 0 && i < x, 'innbyggingen skjer før xcodegen');
  assert.match(wf, /- target: HomelabWatch\\n {8}embed: true/);
  assert.match(wf, /"\$SCHEME" = FinansHub/);
  // Etter arkiveringen: klokka ligger i appen.
  assert.match(wf, /\$APP\/Watch\/FinansHubWatch\.app/);
  // project.yml er uendret: klokka er eget target, og de usignerte byggene legger den ikke i FinansHub.app.
  const y = readFileSync(join(ROOT, 'apps/ios/project.yml'), 'utf8');
  const fh = y.slice(y.indexOf('\n  FinansHub:\n'), y.indexOf('\n  FinansHubWidgets:\n'));
  assert.doesNotMatch(fh, /target: HomelabWatch/);
  assert.match(y, /PRODUCT_BUNDLE_IDENTIFIER: no\.kristo\.finanshub\.watchkitapp/);
  assert.match(y, /INFOPLIST_KEY_WKCompanionAppBundleIdentifier: no\.kristo\.finanshub/);
  const doc = readFileSync(join(ROOT, 'docs/testflight.md'), 'utf8');
  assert.match(doc, /no\.kristo\.finanshub\.watchkitapp/);
});

test('HealthKit sjekkes i signaturen til TestFlight-bygget (automatisk signering krever HealthKit på App ID-en)', () => {
  assert.match(WF, /grep -q com\.apple\.developer\.healthkit/);
  assert.match(WF, /HealthKit for no\.kristo\.finanshub/);
});

test('Skjold Huske i TestFlight: iPhone/iPad og Mac i matrisen, sjekker App Store Connect først og laster ikke opp uten appen', () => {
  const wf = readFileSync(join(ROOT, '../.github/workflows/lab-testflight.yml'), 'utf8');
  assert.match(wf, /"scheme": "Huske", "bundle": "no\.kristo\.skjold\.huske", "widget": "HuskeWidgets"/);
  assert.match(wf, /"scheme": "HuskeMac", "bundle": "no\.kristo\.skjold\.huske", "widget": "",[^\n]*"gruppe": false, "forbered": true/);
  assert.match(wf, /huske\) APPER="\[\$HUSKE\]"/);
  assert.match(wf, /APPER="\[\$HOMELAB, \$KALENDER, \$KALMAC, \$HUSKEMAC\]"/);
  // Universelt kjøp: Mac-bygget får iPhone-appens bundle-id i TestFlight.
  assert.ok(wf.includes(String.raw`PRODUCT_BUNDLE_IDENTIFIER = no\.kristo\.skjold\.huske\.mac;/PRODUCT_BUNDLE_IDENTIFIER = no.kristo.skjold.huske;`));
  // Kalender-stegene gjelder bare Kalender.
  assert.match(wf, /if: matrix\.scheme == 'KalenderMac'/);
  // Finnes ikke appen (forbered-app.mjs avslutter med 2), arkiveres den likevel, men eksport og opplasting hoppes over.
  assert.match(wf, /node scripts\/testflight\/forbered-app\.mjs/);
  assert.match(wf, /if \[ \$r -eq 2 \]; then echo "last_opp=false"/);
  assert.equal(wf.split("if: steps.forbered.outputs.last_opp != 'false'").length - 1, 2);
  assert.match(wf, /mac-plattform\.mjs/);
  // Widget- og App Group-sjekken hoppes over for Mac-appen uten widgets.
  assert.match(wf, /if \[ -n "\$\{\{ matrix\.widget \}\}" \]; then/);
  assert.ok(wf.includes('if [ "${{ matrix.gruppe }}" = "true" ] || { [ "${{ matrix.gruppe }}" = "huske" ] && [ "${{ vars.HUSKE_APP_GROUP }}" = "ja" ]; }; then'));
  // project.yml: tre mål, eksportfri kryptering, URL-skjemaet huske:// og bakgrunnsoppgaven for planen.
  const y = readFileSync(join(ROOT, 'apps/ios/project.yml'), 'utf8');
  const ios = y.slice(y.indexOf('\n  Huske:\n'), y.indexOf('\n  HuskeWidgets:\n'));
  const mac = y.slice(y.indexOf('\n  HuskeMac:\n'));
  assert.match(ios, /PRODUCT_BUNDLE_IDENTIFIER: no\.kristo\.skjold\.huske\n/);
  assert.match(ios, /ITSAppUsesNonExemptEncryption: false/);
  assert.match(ios, /CFBundleURLSchemes: \[huske\]/);
  assert.match(ios, /BGTaskSchedulerPermittedIdentifiers: \[no\.kristo\.skjold\.huske\.plan\]/);
  assert.match(ios, /- target: HuskeWidgets/);
  assert.match(mac, /PRODUCT_BUNDLE_IDENTIFIER: no\.kristo\.skjold\.huske\.mac/);
  assert.match(mac, /ITSAppUsesNonExemptEncryption: false/);
  assert.match(mac, /com\.apple\.security\.app-sandbox: true/);
});
