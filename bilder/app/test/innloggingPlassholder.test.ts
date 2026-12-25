import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { APP, APPNAVN, HINT, RUTER, TJENESTEPORT, finnTjenesteUrl, skjoldCloud, skjoldOs, skjoldOsFraTjeneste, tjeneste } from '../src/innloggingPlassholder.ts';

// Plassholderfila (kontraktens punkt 11): alt som venter på servertråden står der, og ingen andre steder.

const ROT = fileURLToPath(new URL('..', import.meta.url));
const FIL = 'src/innloggingPlassholder.ts';

test('Plassholderfila er merket, og dette er verdiene i dag', () => {
  assert.match(readFileSync(join(ROT, FIL), 'utf8'), /^\/\/ PLASSHOLDER/);
  assert.equal(APP, 'bilder');
  assert.equal(APPNAVN, 'Bilder');
  assert.equal(TJENESTEPORT, 12283);
  assert.equal(skjoldOs('eksempel.no'), 'https://eksempel.no');
  assert.equal(skjoldCloud('eksempel.no'), 'https://hjem.eksempel.no');
  assert.equal(skjoldCloud('hjem.eksempel.no'), 'https://hjem.eksempel.no');
  assert.equal(tjeneste('eksempel.no'), 'https://eksempel.no:12283');
  assert.deepEqual({ ...RUTER, godkjenning: RUTER.godkjenning('abc') }, {
    parStart: '/api/pair-start', parClaim: '/api/pair-claim', godkjenning: '/mobil/Bilder#pair-abc', meg: '/api/me',
    finnTjeneste: '/finn-tjeneste', opprettKonto: '/inn?soknad=1', session: '/session/bilder',
    trust: '/api/trust', utsteder: '/skjold-ca.crt',
  });
  assert.deepEqual(HINT, { F2: 'passkey', F3: 'qr', F4: 'passord', F7: 'reset' });
});

test('Utloggingen går til Skjold OS for tjenesten appen er paret med, og ingen andre steder', () => {
  assert.equal(skjoldOsFraTjeneste('https://eksempel.no:12283'), 'https://eksempel.no');
  assert.equal(skjoldOsFraTjeneste('https://bilder.eksempel.no'), null);
  assert.equal(skjoldOsFraTjeneste('http://192.168.1.20:12283'), null);
  assert.equal(skjoldOsFraTjeneste('https://eksempel.no:2283'), null);
});

test('Adressen for passnøkkel, QR-kode, passord og glemt passord', () => {
  assert.equal(finnTjenesteUrl({ domene: 'eksempel.no', redirectUri: 'skjoldbilder://finn', state: 's1', hint: 'qr' }),
    'https://hjem.eksempel.no/finn-tjeneste?tjeneste=bilder&redirect_uri=skjoldbilder%3A%2F%2Ffinn&state=s1&login_hint=qr');
});

function filer(mappe: string): string[] {
  return readdirSync(mappe).flatMap((navn) => {
    const sti = join(mappe, navn);
    if (statSync(sti).isDirectory()) return filer(sti);
    return /\.(ts|tsx)$/.test(navn) ? [sti] : [];
  });
}

test('Ingen annen fil har adresseregler, porter eller Skjold-ruter', () => {
  // src/finnTjeneste.ts er en delt kopi (lik i Drive og Kontor) og endres ikke her. Bilder bruker bare tolkingen av
  // svaret derfra; adressen bygges i plassholderfila.
  const unntak = new Set([FIL, 'src/finnTjeneste.ts']);
  const forbudt: [RegExp, string][] = [
    [/12283/, 'tjenesteporten'], [/hjem\./, 'regelen for Skjold Cloud'], [/\/api\/pair-/, 'paringsrutene'],
    [/\/session\//, 'ruten for utlogging'], [/\/finn-tjeneste/, 'ruten for innlogging hos Skjold'],
    [/\/inn\?soknad/, 'ruten for konto'], [/\/mobil\//, 'siden for godkjenning'],
    [/\/api\/trust/, 'ruten for kjennemerket'], [/skjold-ca\.crt/, 'utstedersertifikatet'],
  ];
  for (const sti of [...filer(join(ROT, 'src')), ...filer(join(ROT, 'app'))]) {
    const navn = relative(ROT, sti).replace(/\\/g, '/');
    if (unntak.has(navn)) continue;
    const kode = readFileSync(sti, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    for (const [m, hva] of forbudt) assert.doesNotMatch(kode, m, `${navn} har ${hva}`);
  }
});

test('Skjermene leser ikke plassholderfila selv', () => {
  for (const sti of ['app/login.tsx', 'app/tilbakestill.tsx', 'src/components/FirstRun.tsx', 'src/components/StudioInnlogging.tsx'])
    assert.doesNotMatch(readFileSync(join(ROT, sti), 'utf8'), /innloggingPlassholder/, sti);
});
