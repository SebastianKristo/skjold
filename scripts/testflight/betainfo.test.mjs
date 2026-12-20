import test from 'node:test';
import assert from 'node:assert/strict';
import { apper, oppdater } from './betainfo.mjs';

test('Fyller ut og leser tilbake, bevarer konto og sender aldri inn', async () => {
  const kontakt = {
    contactFirstName: 'A',
    contactLastName: 'B',
    contactPhone: '+4700000000',
    contactEmail: 'a@example.org',
  };
  const detaljer = new Map(apper.map(([id]) => [id, { id, attributes: {} }]));
  const lok = new Map(apper.map(([id]) => [id, []]));
  const id = apper[0][0];
  detaljer.get(id).attributes = { ...kontakt, notes: 'Behold' };
  detaljer.get(apper[1][0]).attributes = { demoAccountRequired: true, demoAccountPassword: 'test', notes: 'Les' };
  lok.get(id).push({ id: 'test', attributes: { locale: 'no', feedbackEmail: 'test@example.org' } });
  let antall = 0;
  async function asc(path, init) {
    if (!init) {
      const [, , , app, type] = path.split('/');
      assert.ok(['betaAppReviewDetail', 'betaAppLocalizations'].includes(type));
      return structuredClone({ data: type === 'betaAppReviewDetail' ? detaljer.get(app) : lok.get(app) });
    }
    antall++;
    const { data } = JSON.parse(init.body);
    assert.match(path, /^\/v1\/betaApp(ReviewDetails|Localizations)/);
    assert.ok(!Object.keys(data.attributes).some((k) => k.startsWith('demoAccount')));
    if (init.method === 'POST') lok.get(data.relationships.app.data.id).push({ ...data, id: String(antall) });
    else {
      assert.equal(init.method, 'PATCH');
      const res = detaljer.get(data.id) || [...lok.values()].flat().find((r) => r.id === data.id);
      Object.assign(res.attributes, data.attributes);
    }
  }
  assert.equal(await oppdater(asc, () => {}), 0);
  assert.equal(detaljer.get(id).attributes.notes, 'Behold');
  assert.equal(detaljer.get(apper[1][0]).attributes.notes, 'Les');
  for (const [app] of apper) {
    assert.equal(lok.get(app).length, 2);
    assert.equal(detaljer.get(app).attributes.contactEmail, kontakt.contactEmail);
  }
  antall = 0;
  assert.equal(await oppdater(asc, () => {}), 0);
  assert.equal(antall, 0);
});
