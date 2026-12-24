// Stegene i innloggingen (src/Auth.jsx og src/Velkomst.jsx) skal følge Studio i Skjold OS (Innlogging.html):
// «Velg innlogging» uten egne valg, og alt som gjelder appens egen server bak «Bruk lokal server».
// Testene leser kildefilene, siden skjermene er React (ingen nettleser i testene).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const les = fil => readFileSync(new URL('../src/' + fil, import.meta.url), 'utf8');
const auth = les('Auth.jsx'), velkomst = les('Velkomst.jsx');
const mellom = (tekst, fra, til) => { const a = tekst.indexOf(fra), b = tekst.indexOf(til, a + 1); assert.ok(a >= 0 && b > a, 'fant ikke ' + fra); return tekst.slice(a, b); };
const knapper = del => [...del.matchAll(/>([^<>{}]+)<\/ChoiceButton>/g)].map(m => m[1]);

test('«Velg innlogging» har nøyaktig valgene fra Studio, i samme rekkefølge', () => {
  const valg = mellom(auth, "if (skjerm === 'valg')", "if (skjerm === 'metoder')");
  assert.match(valg, /title="Velg innlogging" subtitle="Velg hvordan du vil koble til Skjold Notater\."/);
  assert.deepEqual(knapper(valg), ['Logg inn med Skjold', 'Finn eller bytt server', 'Opprett konto', 'Glemt passordet?', 'Fortsett lokalt']);
  // Ingen felt, lenker eller ekstra tekst for egen server på denne siden.
  assert.ok(!/FieldRow|PasswordRow|onb-link|ServerChip|ScanBox|onb__hint/.test(valg));
});

test('«Logg inn med Skjold» går til «Hvordan vil du logge inn?» med metodene', () => {
  const metoder = mellom(auth, "if (skjerm === 'metoder')", '// Herfra: «Bruk lokal server»');
  assert.match(metoder, /title="Hvordan vil du logge inn\?"/);
  assert.deepEqual(knapper(metoder), ['Bruk passnøkkel', 'Skann QR-kode']);
  assert.match(metoder, /skjold\('passkey'\)[\s\S]*skjold\('qr'\)[\s\S]*skjold\('passord'\)/);
  assert.match(metoder, />Bruk passord og kode</);
});

test('alt som gjelder appens egen server ligger etter «Bruk lokal server»', () => {
  const før = auth.slice(auth.indexOf('if (skjerm === \'valg\')'), auth.indexOf('// Herfra: «Bruk lokal server»'));
  const lokal = auth.slice(auth.indexOf('// Herfra: «Bruk lokal server»'));
  for (const bare of ['innlogging.lagAdministrator(', 'innlogging.loggInn(', 'innlogging.loggInnMedSso(', 'innlogging.kobleTilEgenServer(', 'ScanBox', 'Lokal adresse (hjemme)', 'Ekstern adresse (ute)', 'Kode fra autentiseringsappen', 'Lag administratoren', 'AdvancedToggle']) {
    assert.ok(lokal.includes(bare), 'mangler: ' + bare);
    assert.ok(!før.includes(bare), 'ligger for tidlig: ' + bare);
  }
  assert.match(lokal, /title=\{reg \? 'Opprett konto' : 'Bruk lokal server'\}/);
  assert.match(lokal, /Koble rett til Notat-serveren din, uten Skjold-konto\./);
  for (const tekst of ['Koble til', 'Finn server automatisk', 'Tilbake til Skjold Cloud']) assert.ok(lokal.includes(tekst), tekst);
});

test('«Finn eller bytt server» åpner «Finn din Skjold Cloud», med «Bruk lokal server» under «Fortsett»', () => {
  assert.match(auth, /inngang\.åpneSky\?\.\(\)\} disabled=\{venter\}>Finn eller bytt server</);
  const sky = velkomst.slice(velkomst.indexOf('title="Finn din Skjold Cloud"'));
  assert.match(sky, /label="Skjold-domene" prefiks="https:\/\/"/);
  assert.ok(sky.indexOf('>Fortsett<') < sky.indexOf('>Bruk lokal server<'));
  assert.match(velkomst, /const lokal = \(\) => \{ innlogging\.merkSett\(\); ferdig\('lokal'\); \};/);
  assert.match(auth, /useState\(inngang\.start === 'lokal' \? 'lokal' : 'valg'\)/);
});

test('funksjonene bak skjermene finnes fortsatt', () => {
  for (const f of ['innlogging.finnMedSkjold(', 'innlogging.loggInnMedSkjold(base, metode, sync)', "skjold('reset')", 'innlogging.beOmKonto()',
    'skjoldRetur(location.search)', 'innlogging.byttSkjoldKode(', 'innlogging.søkPåHjemmenett(', 'setNeed({ totp: true })', "setMode(reg ? 'login' : 'register')"]) assert.ok(auth.includes(f), f);
});

test('«Prøv demo» står på velkomsten, og ikke i innloggingen der appen har velkomsten', () => {
  assert.match(velkomst, /const åpneDemo = \(\) => location\.replace\(location\.pathname \+ '\?demo=1'\);/);
  assert.ok(!auth.includes('demo=1') && !/Prøv demo/.test(auth));
  assert.match(les('DemoMeny.jsx'), /if \(!demo\) return null;/);
  assert.match(velkomst, /const harVelkomst = \(iAppen \|\| smal\) && !demo;/);
  // Fra «Velg innlogging» går «Tilbake» til velkomsten, så demoen alltid kan nås.
  assert.match(auth, /key="valg" back=\{inngang\.åpneVelkomst \? <BackButton onClick=\{inngang\.åpneVelkomst\} \/> : null\}/);
});
