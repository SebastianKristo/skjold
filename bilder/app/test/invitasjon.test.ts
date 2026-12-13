// Invitasjoner til album med e-post: tekstene i «Del med e-post» og «Delt med».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { epostMelding, gyldigEpost, normInvitasjon, sidenTekst, statusTekst } from '../src/invitasjon.ts';

const naa = Date.parse('2026-12-12T12:00:00Z');

test('svaret fra serveren gjøres om', () => {
  const i = normInvitasjon({ id: 'a', email: 'nina@eksempel.no', navn: 'Nina', rolle: 'contributor', allow_download: false, status: 'apnet', sendt_antall: 2, sist_sett: '2026-12-12T11:55:00Z', utloper: '2027-01-11T12:00:00Z' });
  assert.equal(i.rolle, 'contributor');
  assert.equal(i.nedlasting, false);
  assert.equal(i.sendtAntall, 2);
  assert.equal(statusTekst(i, naa), 'Kan legge til · åpnet · sist sett for 5 min siden');
});

test('ukjente verdier blir trygge standarder', () => {
  const i = normInvitasjon({ id: 'b', email: 'x@eksempel.no', rolle: 'admin', status: 'noe' });
  assert.equal(i.rolle, 'viewer');
  assert.equal(i.status, 'invitert');
  assert.equal(i.nedlasting, true);
  assert.equal(statusTekst(i, naa), 'Kan se · invitert');
  assert.equal(statusTekst({ ...i, status: 'utlopt' }, naa), 'Kan se · utløpt');
});

test('e-postadresser', () => {
  assert.ok(gyldigEpost('nina@eksempel.no'));
  assert.ok(!gyldigEpost('nina@eksempel'));
  assert.ok(!gyldigEpost('nina eksempel.no'));
  assert.ok(!gyldigEpost('<a>@eksempel.no'));
});

test('tid siden', () => {
  assert.equal(sidenTekst(null, naa), '');
  assert.equal(sidenTekst('2026-12-12T11:59:40Z', naa), 'nå nettopp');
  assert.equal(sidenTekst('2026-12-12T09:00:00Z', naa), 'for 3 t siden');
  assert.equal(sidenTekst('2026-12-11T12:00:00Z', naa), 'i går');
  assert.equal(sidenTekst('2026-12-08T12:00:00Z', naa), 'for 4 dager siden');
});

test('uten e-postoppsett får eieren lenken', () => {
  assert.deepEqual(epostMelding({ sent: true, via: 'smtp' }, 'nina@eksempel.no'), { tekst: 'Invitasjonen er sendt til nina@eksempel.no.', lenke: false });
  assert.equal(epostMelding({ sent: false, reason: 'ikke_satt_opp' }, 'x').lenke, true);
  assert.equal(epostMelding({ sent: false, reason: 'smtp_feil' }, 'x').lenke, true);
});
