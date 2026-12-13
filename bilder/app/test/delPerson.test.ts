// «Del med en person»: forslag mens du skriver, sjekk av e-posten og teksten etterpå.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { epostFeil, filtrerForslag, finnBruker, hjelpTekst, hvaDeles, resultat, slaSammen, utlopDato } from '../src/delPerson.ts';

const liste = slaSammen(
  [
    { id: 'u1', name: 'Kari Nordmann', email: 'Kari@eksempel.no', avatar_url: null, skjold: true },
    { id: 'u2', name: 'Åse Berg', email: 'ase@eksempel.no' },
  ],
  [
    { email: 'nina@eksempel.no', navn: null },
    { email: 'kari@eksempel.no', navn: 'Kari' },
  ],
);

test('brukere og tidligere mottakere slås sammen, én rad per e-post', () => {
  assert.equal(liste.length, 3);
  const kari = liste.find((f) => f.email === 'kari@eksempel.no')!;
  assert.equal(kari.bruker, true);
  assert.equal(kari.tidligere, true);
  assert.equal(kari.navn, 'Kari Nordmann');
  assert.equal(liste.find((f) => f.email === 'nina@eksempel.no')!.bruker, false);
});

test('forslag mens du skriver', () => {
  // Tomt felt: tidligere mottakere først.
  assert.deepEqual(filtrerForslag(liste, '').map((f) => f.email).slice(0, 2).sort(), ['kari@eksempel.no', 'nina@eksempel.no']);
  assert.deepEqual(filtrerForslag(liste, 'ka').map((f) => f.email), ['kari@eksempel.no']);
  assert.deepEqual(filtrerForslag(liste, 'nord').map((f) => f.email), ['kari@eksempel.no']);
  // Uten aksenter: «ase» finner Åse.
  assert.deepEqual(filtrerForslag(liste, 'åse').map((f) => f.email), ['ase@eksempel.no']);
  assert.deepEqual(filtrerForslag(liste, 'berg').map((f) => f.email), ['ase@eksempel.no']);
  // Hele adressen skrevet: ikke som forslag.
  assert.deepEqual(filtrerForslag(liste, 'nina@eksempel.no'), []);
  assert.deepEqual(filtrerForslag(liste, 'zzz'), []);
});

test('brukeren finnes på e-posten', () => {
  assert.equal(finnBruker(liste, ' KARI@eksempel.no ')?.id, 'u1');
  assert.equal(finnBruker(liste, 'nina@eksempel.no'), undefined);
});

test('e-posten sjekkes', () => {
  assert.match(epostFeil('')!, /Skriv inn/);
  assert.match(epostFeil('kari')!, /@ og et domene/);
  assert.match(epostFeil('kari@eksempel')!, /@ og et domene/);
  assert.match(epostFeil('Meg@eksempel.no', 'meg@eksempel.no')!, /din egen/);
  assert.equal(epostFeil('kari@eksempel.no', 'meg@eksempel.no'), null);
});

test('utløp, hva som deles og hjelpeteksten', () => {
  const naa = Date.parse('2026-12-13T12:00:00Z');
  assert.equal(utlopDato(0, naa), null);
  assert.equal(utlopDato(7, naa), '2026-12-20T12:00:00.000Z');
  assert.equal(hvaDeles(1), 'Ett bilde');
  assert.equal(hvaDeles(3), '3 bilder');
  assert.equal(hvaDeles(0, 'Hytta'), '«Hytta»');
  assert.match(hjelpTekst(finnBruker(liste, 'kari@eksempel.no'), 'smtp', false), /«Delt med Kari Nordmann»/);
  assert.match(hjelpTekst(undefined, 'smtp', false), /lenke på e-post/);
  assert.match(hjelpTekst(undefined, null, false), /ikke satt opp/);
});

test('teksten etter deling', () => {
  const b = resultat({ type: 'bruker', bruker: { id: 'u1', name: 'Kari', email: 'kari@eksempel.no' }, album: { id: 'a', name: 'Delt med Kari' }, nytt_album: true, lagt_til: 2, rolle: 'editor', email: { sent: true, via: 'smtp' } }, 'kari@eksempel.no');
  assert.equal(b.tekst, 'Delt med Kari i det nye albumet «Delt med Kari». Personen kan også legge til bilder. Kari har fått e-post.');
  assert.equal(b.visLenke, false);
  const lenke = { type: 'lenke' as const, url: 'https://bilder.eksempel.no/s/abc', lenke: { key: 'abc', has_password: false, expires_at: null } };
  assert.deepEqual(resultat({ ...lenke, email: { sent: true } }, 'nina@eksempel.no'), { tekst: 'Lenken er sendt til nina@eksempel.no.', visLenke: false });
  assert.equal(resultat({ ...lenke, email: { sent: false, reason: 'ikke_satt_opp' } }, 'nina@eksempel.no').visLenke, true);
});
