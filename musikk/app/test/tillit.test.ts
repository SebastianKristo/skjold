import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const les = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const api = les('src/api.ts');
const flyt = les('src/innlogging/index.ts');

test('lokale adresser låses før første kall, ved endring og når serveren glemmes', () => {
  const start = api.indexOf('await getItem(KEY_UTSTEDER)');
  assert.ok(start > 0 && api.indexOf('this.laasLokale();', start) > start);
  assert.match(api.slice(api.indexOf('async setAddresses('), api.indexOf('async setAddresses(') + 900), /laasLokale\(\)/);
  assert.match(api.slice(api.indexOf('private async settOs(')), /this\.utsteder = url \? utsteder \?\? null : null;\s+this\.laasLokale\(\)/);
});

test('bare https-adresser på hjemmenettet sendes til låsen', () => {
  const linje = api.split('\n').find((l) => l.includes('settTillit(adresser'))!;
  assert.match(linje, /filter\(skalLaases\)/);
  const m = linje.match(/a\.match\((\/.+?\/i)\)/)![1];
  const vert = (a: string) => a.match(new RegExp(m.slice(1, -2), 'i'))?.[1];
  assert.equal(vert('https://192.168.1.20:14747'), '192.168.1.20');
  assert.equal(vert('https://192.168.1.20/musikk'), '192.168.1.20');
  assert.equal(vert('http://192.168.1.20:4747'), undefined);
});

test('paringen låser før tilgangen sendes, og rydder opp etterpå', () => {
  const laas = flyt.indexOf('api.laasLokale({ adresser: urls, utsteder })');
  assert.ok(laas > 0 && laas < flyt.indexOf('for (const url of urls)', laas));
  assert.match(flyt, /finally \{\s+venter = false;[^}]*api\.laasLokale\(\);/);
});

test('modulen kan ikke slå av sertifikatkontrollen', () => {
  const kode = ['ios/SkjoldTillit.m', 'android/src/main/java/no/kristo/skjold/tillit/Tillit.kt'].map((f) => les(`modules/skjold-tillit/${f}`)).join('\n');
  assert.doesNotMatch(kode, /SecTrustSetExceptions|hostnameVerifier|kSecTrustOptionAllow|SecPolicyCreateBasic/i);
  assert.match(kode, /SecTrustSetAnchorCertificatesOnly\(trust, true\)/);
  assert.match(kode, /SecTrustEvaluateWithError/);
});
