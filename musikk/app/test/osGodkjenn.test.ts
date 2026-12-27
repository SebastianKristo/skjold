import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { lesSporsmal, lesUtfall, sekunderIgjen, skalVises, tidTekst, ventetid } from '../src/osGodkjenn.ts';

const les = (fil: string) => readFileSync(new URL('../' + fil, import.meta.url), 'utf8');
const q = (over = {}) => ({ question: { id: 'abc_DEF-123', kind: 'number', choices: ['12', '34', '56'], place: 'Chrome på Mac', t: 1, seconds: 90, ...over } });

test('leser de tre måtene, og tiden følger sekundene fra Skjold OS', () => {
  const tall = lesSporsmal(q(), 1000)!;
  assert.deepEqual(tall, { id: 'abc_DEF-123', slag: 'number', valg: ['12', '34', '56'], sted: 'Chrome på Mac', til: 91_000, login: false });
  assert.equal(sekunderIgjen(tall, 1000), 90);
  assert.equal(sekunderIgjen(tall, 200_000), 0);
  assert.equal(lesSporsmal(q({ kind: 'approve', choices: [] }))!.slag, 'approve');
  assert.equal(lesSporsmal(q({ kind: 'word', choices: [] }))!.slag, 'word');
  assert.equal(tidTekst(65), '1:05');
});

test('ingen eller ugyldig forespørsel vises ikke', () => {
  for (const x of [null, undefined, {}, { question: null }, 'x']) assert.equal(lesSporsmal(x), null);
  for (const feil of [{ id: '' }, { id: 'a b' }, { id: 7 }, { kind: 'annet' }, { choices: ['12', '34'] }, { choices: ['12', '12', '34'] },
    { choices: [12, 34, 56] }, { seconds: 0 }, { seconds: -4 }, { seconds: 'x' }]) assert.equal(lesSporsmal(q(feil)), null, JSON.stringify(feil));
});

test('et ukjent svar regnes aldri som godkjent', () => {
  for (const s of ['approved', 'denied', 'wrong', 'expired'] as const) assert.equal(lesUtfall({ state: s }), s);
  for (const x of [null, {}, { state: 'ok' }, { state: true }]) assert.equal(lesUtfall(x), 'expired');
});

test('innlogging vises alltid, prøven bare når den er slått på, og eldre servere er som før', () => {
  const inn = lesSporsmal(q({ login: true })), prove = lesSporsmal(q({ login: false })), eldre = lesSporsmal(q());
  assert.equal(inn!.login, true);
  // Bare et ekte «true» er en innlogging.
  for (const x of ['true', 1, null]) assert.equal(lesSporsmal(q({ login: x }))!.login, false);
  assert.deepEqual([inn, prove, eldre, null].map((x) => skalVises(x, false)), [true, false, false, false]);
  assert.deepEqual([inn, prove, eldre, null].map((x) => skalVises(x, true)), [true, true, true, false]);
});

test('spør skånsomt: 5 sekunder, og sjeldnere når Skjold OS ikke svarer', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(ventetid), [5000, 10_000, 20_000, 40_000, 60_000, 60_000]);
});

test('prøven er av fra start, spør bare når appen er framme, og har alltid et nei', () => {
  assert.match(les('src/osGodkjennValg.ts'), /let paa = false/);
  const skjerm = les('src/components/OsGodkjenning.tsx');
  assert.match(skjerm, /AppState/);
  assert.match(skjerm, /Nei, avvis/);
  assert.match(skjerm, /reduceMotion|useReduceMotion/);
  // Adresse og tilgang hører hjemme i innloggingslaget.
  assert.doesNotMatch(skjerm, /app-approve|Bearer|fetch\(/);
  assert.doesNotMatch(les('src/osGodkjenn.ts') + skjerm, /logg\(|console\./);
});
