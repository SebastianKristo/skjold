// Minner og deling: skjermspareren, regler for automatisk deling og fotoboka (tolking og valg).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fotobokFeil, fotobokFilnavn, fotobokQuery, listeTekst, normRegel, normSkjermsparer, normSkjermsparerBilder, regelUndertekst, skjermsparerAdresse,
} from '../src/minnerLogikk.ts';

test('skjermsparer: svaret fra serveren', () => {
  const s = normSkjermsparer({ id: 'e1', name: 'Stua', album_ids: ['a1'], person_ids: null, skjul_private: false, intervall_s: 30, token: 'nøkkel', side: '/skjermsparer?enhet=e1&token=n' });
  assert.deepEqual(s, { id: 'e1', navn: 'Stua', albumIds: ['a1'], personIds: [], skjulPrivate: false, intervallS: 30, sistSett: null, token: 'nøkkel', side: '/skjermsparer?enhet=e1&token=n' });
  const uten = normSkjermsparer({ id: 'e2' });
  assert.equal(uten.navn, 'Skjermsparer');
  assert.equal(uten.skjulPrivate, true);
  assert.equal(uten.intervallS, 15);
  assert.equal('token' in uten, false);
  assert.deepEqual(normSkjermsparerBilder({ bilder: [{ id: 'b1', tekst: 'For 3 år siden · Hytta', kilde: 'dagen' }, { id: 'b2', kilde: 'nylig' }, { tekst: 'uten id' }] }), [
    { id: 'b1', tekst: 'For 3 år siden · Hytta', kilde: 'dagen' },
    { id: 'b2', tekst: '', kilde: 'nylig' },
  ]);
  assert.equal(skjermsparerAdresse('https://bilder.eksempel.no/', '/skjermsparer?enhet=e1&token=n'), 'https://bilder.eksempel.no/skjermsparer?enhet=e1&token=n');
});

test('automatisk deling: regelen og teksten under', () => {
  const r = normRegel({
    id: 'r1', name: 'Bilder av Emma, Noah', person_ids: ['p1', 'p2'], personer: [{ id: 'p1', name: 'Emma' }, { id: 'p2', name: null }],
    krav: 'alle', album: { id: 'a1', name: 'Barna' }, mottakere: [{ user_id: 'u1', name: 'Mormor' }, { user_id: 'u2', name: '', email: 'morfar@eksempel.no' }],
    pauset: true, delt: 12, sist_kjort: null, lagt_til: 3,
  });
  assert.deepEqual(r.personer, [{ id: 'p1', navn: 'Emma' }, { id: 'p2', navn: 'Uten navn' }]);
  assert.equal(r.krav, 'alle');
  assert.equal(r.lagtTil, 3);
  assert.equal(regelUndertekst(r), 'Deles med Mormor og morfar@eksempel.no · 12 bilder · på pause');
  assert.equal(regelUndertekst({ ...r, mottakere: [], delt: 1, pauset: false }), 'I «Barna» · 1 bilde');
  assert.equal(regelUndertekst({ ...r, mottakere: [], album: null, delt: 0, pauset: false }), 'Albumet er slettet · 0 bilder');
  assert.equal(listeTekst(['A', 'B', 'C']), 'A, B og C');
  assert.equal(listeTekst([]), '');
});

test('fotobok: valgene', () => {
  const v = { kilde: 'album' as const, albumId: null, mal: 'kollasj' as const, format: 'a4' as const };
  assert.equal(fotobokFeil(v), 'Velg et album.');
  assert.equal(fotobokFeil({ ...v, albumId: 'a1' }), null);
  assert.deepEqual(fotobokQuery({ ...v, albumId: 'a1', tittel: '  Sommer ' }), { mal: 'kollasj', format: 'a4', album_id: 'a1', tittel: 'Sommer' });
  const t = { kilde: 'tidsrom' as const, mal: 'enkel' as const, format: 'kvadrat' as const };
  assert.equal(fotobokFeil({ ...t, fra: '2024-1-1', til: '2024-12-31' }), 'Skriv datoene som ÅÅÅÅ-MM-DD.');
  assert.equal(fotobokFeil({ ...t, fra: '2024-12-31', til: '2024-01-01' }), 'Fra-datoen må være før til-datoen.');
  assert.equal(fotobokFeil({ ...t, fra: '2024-01-01', til: '2024-12-31' }), null);
  assert.deepEqual(fotobokQuery({ ...t, fra: ' 2024-01-01', til: '2024-12-31', albumId: 'ignoreres' }), { mal: 'enkel', format: 'kvadrat', fra: '2024-01-01', til: '2024-12-31' });
  assert.equal(fotobokFilnavn('Hytta: 2024/25'), 'Hytta 2024 25.pdf');
  assert.equal(fotobokFilnavn('  '), 'Fotobok.pdf');
});
