// Navnebyttet på Android: produktet heter Skjoldlab, og modulen «Skjold Lab» heter Verksted i synlig tekst.
// Kildetest over apps/android (app, kalender, wear, felles): strengliteraler i Kotlin og synlige XML-verdier
// (strings, android:label/text/description, snarveier) skal ikke si «Homelab», «HOMELAB» eller «Skjold Lab».
// Kommentarer, testkode og tekniske id-er (klasser, pakker, applicationId, alias-navn, URL-skjema, nøkler) teller ikke.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ANDROID = join(ROOT, 'apps/android');
const APP = join(ANDROID, 'app/src/main/java/no/kristo/finanshub');
const read = (p) => readFileSync(p, 'utf8');

function filer(dir, ut = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'build' || e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'test') filer(p, ut); } else if (/\.(kt|xml)$/.test(e.name)) ut.push(p);
  }
  return ut;
}

/** Strengliteralene i en Kotlin-fil (uten kommentarer). `${…}` og `$navn` fjernes: der står kode, ikke tekst. */
function kotlinStrenger(src) {
  const ut = [];
  let i = 0, linje = 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { linje++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') linje++; i++; }
      i += 2; continue;
    }
    if (c === "'") { i++; while (i < n && src[i] !== "'") { if (src[i] === '\\') i++; i++; } i++; continue; }
    if (c === '"') {
      const raw = src.startsWith('"""', i);
      const start = linje;
      let s = '';
      i += raw ? 3 : 1;
      while (i < n) {
        if (raw ? src.startsWith('"""', i) : src[i] === '"') break;
        if (!raw && src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; continue; }
        if (src[i] === '$' && src[i + 1] === '{') {
          let dybde = 1; i += 2;
          while (i < n && dybde) { if (src[i] === '{') dybde++; else if (src[i] === '}') dybde--; if (src[i] === '\n') linje++; i++; }
          s += '\u2026'; continue;
        }
        if (src[i] === '$' && /[A-Za-z_]/.test(src[i + 1] ?? '')) { i++; while (i < n && /\w/.test(src[i])) i++; s += '\u2026'; continue; }
        if (src[i] === '\n') linje++;
        s += src[i]; i++;
      }
      i += raw ? 3 : 1;
      ut.push({ linje: start, s });
      continue;
    }
    i++;
  }
  return ut;
}

/** Synlige verdier i en XML-ressurs: tekstinnhold og attributtene brukeren ser. */
function xmlTekster(src) {
  const ren = src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  const ut = [];
  const ATTR = /android:(label|text|hint|description|title|contentDescription|shortcutShortLabel|shortcutLongLabel|shortcutDisabledMessage)="([^"]*)"/g;
  ren.split('\n').forEach((l, k) => {
    for (const m of l.matchAll(ATTR)) ut.push({ linje: k + 1, s: m[2] });
    for (const m of l.matchAll(/>([^<]+)</g)) ut.push({ linje: k + 1, s: m[1] });
  });
  return ut;
}

const GAMMELT = /Homelab|HOMELAB|Skjold Lab|SKJOLD LAB|[Oo]ppdater homelab\b|homelab-server/;

/**
 * Tillatt-lista: strenger som skal stå som de er, med begrunnelse. Nøkkelen er filen (relativt til apps/android),
 * verdien er hele strengliteralen.
 */
const TILLATT = [
  // Feilkoden serveren sender ved 401 (kontrakten i shared/schemas), ikke tekst brukeren ser.
  ['app/src/main/java/no/kristo/finanshub/domene/Media.kt', 'HOMELAB_AUTH', 'feilkode i API-kontrakten'],
  ['felles/src/main/kotlin/no/kristo/felles/nett/Feilsvar.kt', 'HOMELAB_AUTH', 'feilkode i API-kontrakten'],
  // User-Agent mot eksterne tjenester (Kartverket, Nominatim): teknisk klient-id som ET-Client-Name, ikke UI.
  ['kalender/src/main/java/no/kristo/kalender/FagOgSted.kt', 'Kalender-Android/4 (Homelab; kristo.no)', 'User-Agent (teknisk klient-id)'],
  ['kalender/src/main/java/no/kristo/kalender/OktOgHendelser.kt', 'Kalender (Homelab)', 'User-Agent (teknisk klient-id)'],
  // Logg-tagg i logcat, ikke synlig i appen.
  ['app/src/main/java/no/kristo/finanshub/ui/ChatTenking.kt', 'Homelab', 'logg-tagg (Log.w)'],
  // Gammelt standardnavn som lagret verdi: oversettes til «Skjoldlab» (eldre installasjoner og serverens gamle standard).
  ['app/src/main/java/no/kristo/finanshub/AppIkon.kt', 'Homelab', 'gammelt lagret appnavn og alias-suffikset i manifestet'],
];

function treff() {
  const ut = [];
  for (const f of filer(ANDROID)) {
    const rel = relative(ANDROID, f).split('\\').join('/');
    const src = read(f);
    const biter = f.endsWith('.xml') ? xmlTekster(src) : kotlinStrenger(src);
    for (const { linje, s } of biter) {
      if (!GAMMELT.test(s)) continue;
      if (TILLATT.some(([fil, str]) => fil === rel && str === s)) continue;
      ut.push(`${rel}:${linje}: ${s.slice(0, 140)}`);
    }
  }
  return ut;
}

test('Android: ingen «Homelab», «HOMELAB» eller «Skjold Lab» i synlig tekst (app, Kalender, Wear, felles)', () => {
  const t = treff();
  assert.deepEqual(t, [], `Gamle navn i synlig tekst:\n${t.join('\n')}`);
});

test('Android: tillatt-lista peker på strenger som finnes (ingen døde unntak)', () => {
  for (const [fil, str, grunn] of TILLATT) {
    const src = read(join(ANDROID, fil));
    assert.ok(kotlinStrenger(src).some(({ s }) => s === str), `${fil}: «${str}» (${grunn}) finnes ikke lenger`);
  }
});

test('Appnavn: kort «Lab» under ikonet på telefonen og klokka, Kalender heter fortsatt Kalender', () => {
  const navn = (p) => read(join(ANDROID, p)).match(/<string name="app_name">([^<]*)<\/string>/)?.[1];
  // Kort navn under ikonet (2026-12-11). «Skjoldlab» kan fortsatt velges i Innstillinger → Navn på appen (APP_LABELS).
  assert.equal(navn('app/src/main/res/values/strings52a.xml'), 'Lab');
  assert.equal(navn('wear/src/main/res/values/strings.xml'), 'Lab');
  assert.equal(navn('kalender/src/main/res/values/strings.xml'), 'Kalender');
  assert.match(read(join(ANDROID, 'app/src/main/res/values/strings51plat.xml')), /<string name="car51_name">Skjoldlab<\/string>/, 'Android Auto');
});

test('Tekniske id-er er uendret: applicationId, alias-navn og URL-skjema', () => {
  assert.match(read(join(ANDROID, 'app/build.gradle.kts')), /applicationId = "no\.kristo\.finanshub"/);
  assert.match(read(join(ANDROID, 'kalender/build.gradle.kts')), /applicationId = "no\.kristo\.kalender"/);
  assert.match(read(join(ANDROID, 'wear/build.gradle.kts')), /applicationId = "no\.kristo\.finanshub\.wear"/);
  const man = read(join(ANDROID, 'app/src/main/AndroidManifest.xml'));
  assert.match(man, /<data android:scheme="homelab" \/>/);
  // Aliaset for det ferdige navnet heter fortsatt «…_Homelab» (påslåtte alias overlever oppdateringen), men etiketten er Skjoldlab.
  for (const ikon of ['IconHus', 'IconMonogram', 'IconRom']) {
    assert.match(man, new RegExp(`android:name="\\.${ikon}_Homelab"[\\s\\S]*?android:label="Skjoldlab"`));
  }
  const ik = read(join(APP, 'AppIkon.kt'));
  assert.match(ik, /val APP_LABELS = listOf\("Skjoldlab", "Hjem", "Familie", "Finans", "Papir"\)/);
  assert.match(ik, /if \(label == "Skjoldlab"\) "Homelab" else label/, 'Skjoldlab bruker aliaset …_Homelab');
});

test('Gammelt lagret appnavn «Homelab» vises som Skjoldlab', () => {
  const ik = read(join(APP, 'AppIkon.kt'));
  assert.match(ik, /fun nyttAppnavn\(n: String\): String = if \(n == "Homelab"\) "Skjoldlab" else n/);
  const vm = read(join(APP, 'AppViewModel.kt'));
  assert.match(vm, /prefs\.str\("app_label24", ""\)\.let\(::nyttAppnavn\)\.takeIf \{ it in APP_LABELS \}/);
  assert.match(vm, /val local = nyttAppnavn\(prefs\.str\("app_name24", ""\)\)/);
  assert.match(read(join(APP, 'Innstillinger.kt')), /AppInfo\(o\.optStr\("name"\)\?\.take\(40\)\?\.let\(::nyttAppnavn\) \?: "Skjoldlab"/);
});

test('Kalender: raden «Skjoldlab» i menyen og «Logg inn med Skjoldlab-appen»', () => {
  const k = join(ANDROID, 'kalender/src/main/java/no/kristo/kalender');
  const meny = read(join(k, 'ui/Sidemeny.kt'));
  assert.match(meny, /Tx\("Skjoldlab", man\(KType\.callout, FontWeight\.Bold, k\.ink\)\)/);
  assert.match(meny, /tap\("Tilbake til Skjoldlab", onClick = onClick\)/);
  assert.match(read(join(k, 'ui/Innloggingsskjerm.kt')), /"Logg inn med Skjoldlab-appen"/);
});

test('Verksted: modulen heter Verksted i synlig tekst, og Glimt forstår fortsatt «Skjold Lab»', () => {
  assert.match(read(join(APP, 'ui/InnstillingerMeny.kt')), /Moduler\.navn\("skjold", "Verksted"\)/);
  assert.match(read(join(APP, 'ui/SkjoldPage.kt')), /"Søk i Verksted"/);
  const glimt = read(join(APP, 'Glimt.kt'));
  const m = glimt.match(/Triple\(Regex\("([^"]*)"\), "skjold", "Verksted"\)/);
  assert.ok(m, 'Glimt-snarveien til Verksted');
  const re = new RegExp(m[1]);
  for (const q of ['åpne skjold lab', 'gå til verksted', 'vis skuffeskap']) assert.match(q, re, q);
});
