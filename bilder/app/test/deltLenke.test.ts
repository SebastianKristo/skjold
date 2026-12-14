// Delte lenker (/s/<nøkkel>): tolking av svaret, adressene og feilmeldingene (src/deltLenkeLogikk.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { antallTekst, deltAdresse, filAdresse, kolonner, lesDelt, rensNokkel, tolkFeil, utloperTekst } from '../src/deltLenkeLogikk.ts';

test('nøkkelen fra adressen godtas bare med tegnene serveren lager', () => {
  assert.equal(rensNokkel('aB3_x-9kLmNoPq'), 'aB3_x-9kLmNoPq');
  assert.equal(rensNokkel(['aB3_x-9kLmNoPq']), 'aB3_x-9kLmNoPq');
  assert.equal(rensNokkel('../api/admin'), null);
  assert.equal(rensNokkel(''), null);
  assert.equal(rensNokkel(undefined), null);
});

test('et album gir albumnavnet som tittel, eieren og bildene', () => {
  const d = lesDelt({
    key: 'k', description: '', allow_download: false, expires_at: '2027-01-01T00:00:00.000Z', owner_name: 'Kari',
    album: { id: 'a', name: 'Hytta 2026', description: 'Påsken' }, access: 'sig',
    assets: [{ id: '1', type: 'image', original_name: 'IMG_1.HEIC', width: 4032, height: 3024 }, { id: '2', type: 'video' }, { nei: true }],
  });
  assert.equal(d.tittel, 'Hytta 2026');
  assert.equal(d.beskrivelse, 'Påsken');
  assert.equal(d.eier, 'Kari');
  assert.equal(d.nedlasting, false);
  assert.equal(d.access, 'sig');
  assert.equal(d.bilder.length, 2);
  assert.deepEqual(d.bilder[0], { id: '1', type: 'image', navn: 'IMG_1.HEIC', bredde: 4032, hoyde: 3024, tatt: null });
  assert.equal(d.bilder[1].type, 'video');
});

test('enkeltbilder uten album får en tittel ut fra antallet', () => {
  assert.equal(lesDelt({ assets: [{ id: '1', type: 'image' }] }).tittel, 'Et bilde');
  assert.equal(lesDelt({ assets: [{ id: '1' }, { id: '2' }, { id: '3' }] }).tittel, '3 bilder');
  assert.equal(antallTekst([{ type: 'image' }, { type: 'image' }, { type: 'video' }]), '2 bilder og 1 video');
  assert.equal(antallTekst([{ type: 'video' }]), 'En video');
  assert.equal(antallTekst([]), 'Ingen bilder');
  assert.equal(lesDelt(null).nedlasting, true);
});

test('adressene går til det offentlige delings-API-et, med access når lenken har passord', () => {
  assert.equal(deltAdresse('https://bilder.eksempel.no', 'abc123'), 'https://bilder.eksempel.no/api/shared/abc123');
  assert.equal(deltAdresse('https://bilder.eksempel.no', 'abc123', 'hemmelig ord'), 'https://bilder.eksempel.no/api/shared/abc123?password=hemmelig%20ord');
  assert.equal(filAdresse('', 'abc123', 'id-1', 'thumb', ''), '/api/shared/abc123/assets/id-1/thumb');
  assert.equal(filAdresse('https://bilder.eksempel.no', 'abc123', 'id-1', 'original', 'a+b'), 'https://bilder.eksempel.no/api/shared/abc123/assets/id-1/original?access=a%2Bb');
});

test('feilsvarene blir norske meldinger, og 401 ber om passord', () => {
  assert.deepEqual(tolkFeil(401, { error: 'Lenken er beskyttet med passord', password_required: true }), { slag: 'passord', melding: 'Lenken er beskyttet med passord' });
  assert.equal(tolkFeil(401, { error: 'Feil passord' }).melding, 'Feil passord');
  assert.equal(tolkFeil(429, { error: 'Vent litt', password_required: true }).slag, 'passord');
  assert.equal(tolkFeil(404, {}).slag, 'borte');
  assert.equal(tolkFeil(410, {}).slag, 'utlopt');
  assert.equal(tolkFeil(0, null).slag, 'nett');
  assert.equal(tolkFeil(500, null).melding, 'Serveren svarte 500. Prøv igjen om litt.');
});

test('utløpsdato og kolonner', () => {
  assert.equal(utloperTekst(null), '');
  assert.equal(utloperTekst('tull'), '');
  assert.match(utloperTekst('2027-01-01T12:00:00.000Z'), /^Lenken virker til 1\. januar 2027\.$/);
  assert.equal(kolonner(375 - 32), 3);
  assert.ok(kolonner(1168) >= 5);
  assert.equal(kolonner(0), 3);
});
