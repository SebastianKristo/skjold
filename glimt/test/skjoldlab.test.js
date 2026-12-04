// Glimt via Skjoldlab: Ollama-adressen er Ollama-inngangen i Skjoldlab (/api/ai/ollama), med en tjenestenøkkel (OLLAMA_NOKKEL
// eller satt av admin). Nøkkelen sendes som Bearer og aldri til nettleseren, og køstatusen («Venter på tur hos Skjoldlab …») når appen.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { oppstart, medAdmin } = require('./hjelp');
const falsk = require('./falsk-ollama');

const NOKKEL = 'skl_testnokkel-som-er-lang-nok-1234';
const tekstAv = h => h.filter(x => x.t === 'tekst').map(x => x.d).join('');

async function viaSkjoldlab(t, { env = {}, ko = 0 } = {}) {
  const f = await falsk.start({ delayMs: 1, skjoldlab: true, nokkel: NOKKEL, ko });
  const o = await oppstart({ ollama: false, env: { OLLAMA_URL: f.url + '/api/ai/ollama', ...env } });
  t.after(async () => { await o.lukk(); await f.lukk() });
  return { f, o, k: await medAdmin(o) };
}

test('nøkkel fra miljøet: sendes som Bearer til Skjoldlab, aldri til nettleseren; status sier «via Skjoldlab»', async t => {
  const { f, k } = await viaSkjoldlab(t, { env: { OLLAMA_NOKKEL: NOKKEL } });
  const m = await k.get('/api/modeller');
  assert.equal(m.status, 200);
  assert.ok(m.data.modeller.some(x => x.navn === 'llama3.2:3b'));
  assert.ok(f.forespørsler.every(x => x.nokkel === `Bearer ${NOKKEL}`), 'alle kallene har nøkkelen');

  const i = await k.get('/api/admin/innstillinger');
  assert.equal(i.data.ollamaNokkelMiljo, true);
  assert.equal(i.data.ollamaNokkelSatt, false);
  assert.equal(i.data.viaSkjoldlab, true);
  assert.ok(!JSON.stringify(i.data).includes(NOKKEL), 'nøkkelen sendes aldri til nettleseren');
  const st = await k.get('/api/admin/status');
  assert.equal(st.data.servere[0].ok, true);
  assert.equal(st.data.servere[0].via, 'skjoldlab');
  assert.equal(st.data.nokkel, true);
  assert.ok(!JSON.stringify(st.data).includes(NOKKEL));

  const s = { data: (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale };
  const r = await k.strøm(`/api/samtaler/${s.data.id}/svar`, { innhold: 'Hei' });
  assert.equal(tekstAv(r.hendelser), 'Du skrev: Hei');
  assert.equal(r.hendelser.at(-1).t === 'ferdig' || r.hendelser.some(x => x.t === 'ferdig'), true);
});

test('nøkkel i admin-innstillingene: uten nøkkel avviser Skjoldlab, med nøkkel virker det; fjerne den virker også', async t => {
  const { f, k } = await viaSkjoldlab(t);
  const st0 = await k.get('/api/admin/status');
  assert.equal(st0.data.servere[0].ok, false);
  assert.match(st0.data.servere[0].feil, /krever en nøkkel/);
  assert.equal(st0.data.servere[0].via, 'skjoldlab');

  assert.equal((await k.put('/api/admin/innstillinger', { ollamaNokkel: 'kort' })).status, 400);
  const lagret = await k.put('/api/admin/innstillinger', { ollamaNokkel: NOKKEL });
  assert.equal(lagret.status, 200);
  assert.equal(lagret.data.ollamaNokkelSatt, true);
  assert.ok(!JSON.stringify(lagret.data).includes(NOKKEL));
  const st = await k.get('/api/admin/status');
  assert.equal(st.data.servere[0].ok, true);
  assert.equal(f.forespørsler.at(-1).nokkel, `Bearer ${NOKKEL}`);

  // En annen nøkkel enn Skjoldlab kjenner: tydelig melding.
  await k.put('/api/admin/innstillinger', { ollamaNokkel: 'skl_feil-nokkel-12345' });
  assert.match((await k.get('/api/admin/status')).data.servere[0].feil, /avviste nøkkelen/);
  const fjernet = await k.put('/api/admin/innstillinger', { ollamaNokkel: '' });
  assert.equal(fjernet.data.ollamaNokkelSatt, false);
});

test('rett mot Ollama: ingen nøkkel sendes, og status sier «rett til Ollama»', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const st = await k.get('/api/admin/status');
  assert.equal(st.data.servere[0].via, 'ollama');
  assert.equal((await k.get('/api/admin/innstillinger')).data.viaSkjoldlab, false);
  assert.ok(o.falsk.forespørsler.every(x => !x.nokkel));
});

test('køstatus: mens Skjoldlab bruker modellen, får appen «venter» og så svaret; tjeneste-API-et får ikke køstatusen', async t => {
  const { o, k } = await viaSkjoldlab(t, { env: { OLLAMA_NOKKEL: NOKKEL }, ko: 3 });
  const s = { data: (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale };
  const r = await k.strøm(`/api/samtaler/${s.data.id}/svar`, { innhold: 'Hei' });
  const ko = r.hendelser.filter(x => x.t === 'ko');
  assert.ok(ko.length >= 3, JSON.stringify(r.hendelser.map(x => x.t)));
  assert.equal(ko[0].status, 'venter');
  assert.equal(ko[0].plass, 4);
  assert.equal(ko.at(-1).status, 'i_gang');
  const iKo = r.hendelser.findIndex(x => x.t === 'ko'), tekst = r.hendelser.findIndex(x => x.t === 'tekst');
  assert.ok(iKo < tekst, 'køstatusen kommer før svaret');
  assert.equal(tekstAv(r.hendelser), 'Du skrev: Hei');
  // Køstatusen lagres ikke i meldingen.
  const meld = await k.get(`/api/samtaler/${s.data.id}`);
  assert.equal(JSON.stringify(meld.data).includes('venter'), false);

  // Tjeneste-API-et (Ollama-format, strømming): køstatusen er ikke en del av svaret.
  const ny = (await k.post('/api/admin/nokler', { navn: 'Skjold Notat' })).data;
  const v1 = await fetch(o.base + '/api/v1/chat', { method: 'POST', headers: { authorization: 'Bearer ' + ny.nøkkel, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'llama3.2:3b', stream: true, messages: [{ role: 'user', content: 'Hei' }] }) });
  const linjer = (await v1.text()).split('\n').filter(Boolean).map(l => JSON.parse(l));
  assert.ok(linjer.every(l => !l.skjoldlab && !l.ko));
  assert.equal(linjer.map(l => l.message.content).join(''), 'Du skrev: Hei');
});
