import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const les = (fil: string) => readFileSync(new URL('../' + fil, import.meta.url), 'utf8');
const B = 'app/(main)/(home,new,library,podcasts,search)/';

test('sletting som ikke kan angres, spør først', () => {
  for (const [fil, kall] of [[B + 'users.tsx', 'api.deleteUser('], [B + 'settings.tsx', 'api.deleteSource('], [B + 'settings.tsx', 'api.removePasskey('], [B + 'settings.tsx', 'api.removePodme('], [B + 'steder.tsx', 'api.deletePlace('], ['src/components/Opptak.tsx', 'api.radioSlettPlan('], ['src/components/Radio.tsx', 'api.radioSlettKanal(']] as const) {
    const linjer = les(fil).split('\n').filter((l) => l.includes(kall));
    assert.ok(linjer.length, `${fil}: fant ikke ${kall}`);
    for (const l of linjer) assert.match(l, /bekreft\(/, `${fil}: ${kall} uten spørsmål`);
  }
});

test('en feil i én side tar ikke ned hele appen', () => {
  for (const f of [B + '_layout.tsx', 'app/(main)/(skjold)/_layout.tsx']) assert.match(les(f), /screenLayout=.*<Sidevern>/);
});

test('oppsettet beholdes når appen bytter adresse', () => {
  assert.match(les('app/_layout.tsx'), /<MusicSetup key=\{api\.user\.id\}/);
});

test('DLNA: må spilleren stoppes for å pause, regnes ikke sangen som ferdig', () => {
  const k = les('src/cast/dlnaLan.ts');
  const pause = k.slice(k.indexOf("case 'pause':"), k.indexOf("case 'toggle':"));
  assert.ok(pause.indexOf('sp.egenStopp = true') > 0 && pause.indexOf('sp.egenStopp = true') < pause.indexOf("'Stop'"));
});

test('svar fra en gammel økt overskriver ikke den nye', () => {
  const k = les('src/api.ts');
  assert.equal(k.match(/if \(this\.token !== token\) return u;/g)?.length, 2);
  assert.match(k, /if \(sett\(\) !== for_\) return;/);
});
