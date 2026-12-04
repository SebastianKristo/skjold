// Glimt i Skjoldlab: for brukere som kobler seg, er samtalene, minnet og personligheten i Skjoldlab (én kopi).
// Testene går mot en falsk Skjoldlab (test/falsk-skjoldlab.js) som sjekker nøkkelen, lenken og samtykket som den ekte.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { oppstart, medAdmin } = require('./hjelp');
const falskSkjoldlab = require('./falsk-skjoldlab');
const { skjoldlabFraOllama } = require('../src/skjoldlab');

const tekstAv = h => h.filter(x => x.t === 'tekst').map(x => x.d).join('');

async function koblet(t, { rett = true } = {}) {
  const sl = await falskSkjoldlab.start({ rett });
  const o = await oppstart({ env: { SKJOLDLAB_URL: sl.url, SKJOLDLAB_NOKKEL: sl.nokkel } });
  t.after(async () => { await o.lukk(); await sl.lukk() });
  return { sl, o, k: await medAdmin(o) };
}

test('adressen: samme Skjoldlab som Ollama-inngangen, ellers ingen', () => {
  assert.equal(skjoldlabFraOllama(['http://192.168.1.20:3000/api/ai/ollama']), 'http://192.168.1.20:3000');
  assert.equal(skjoldlabFraOllama(['http://192.168.1.20:11434']), '');
  assert.equal(skjoldlabFraOllama(['http://192.168.1.20:11434', 'https://lab.eksempel.no/api/ai/ollama/']), 'https://lab.eksempel.no');
});

test('uten kobling: alt er som før, og minnet sier at brukeren må koble seg', async t => {
  const { k } = await koblet(t);
  const st = await k.get('/api/skjoldlab');
  assert.equal(st.data.tilgjengelig, true);
  assert.equal(st.data.koblet, false);
  assert.equal((await k.get('/api/minne')).status, 409);
  const s = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  assert.ok(!s.id.startsWith('sl-'), 'nye samtaler er lokale');
  assert.equal((await k.get('/api/samtaler/sl-c1')).status, 409);
});

test('koble: uten Skjold-konto og kode avvises det; med feil kode 409, med riktig kode virker det. Nøkkel og lenke når aldri nettleseren', async t => {
  const { sl, k } = await koblet(t);
  assert.equal((await k.post('/api/skjoldlab/koble', {})).status, 400);
  const feil = await k.post('/api/skjoldlab/koble', { kode: 'FEIL-KODE' });
  assert.equal(feil.status, 409);
  assert.match(feil.data.feil, /Koden er feil/);
  const r = await k.post('/api/skjoldlab/koble', { kode: 'abcd-efgh' });
  assert.equal(r.status, 200);
  assert.equal(r.data.koblet, true);
  assert.equal(r.data.aktiv, true);
  assert.equal(r.data.navn, 'Kari');
  assert.equal(r.data.glimt.navn, 'Glimt');
  const alt = JSON.stringify([r.data, (await k.get('/api/admin/innstillinger')).data]);
  assert.ok(!alt.includes('sgl_'), 'lenken sendes aldri til nettleseren');
  assert.ok(!alt.includes(sl.nokkel), 'nøkkelen sendes aldri til nettleseren');
  assert.ok(sl.forespørsler.every(x => x.nokkel === `Bearer ${sl.nokkel}`));
});

test('koble med Skjold-kontoen (sub fra «Logg inn med Skjold»)', async t => {
  const { o, k } = await koblet(t);
  const meg = (await k.get('/api/meg')).data.bruker;
  o.app.store.brukere.endre(meg.id, { skjold_sub: 'sub_kari_123456' });
  const r = await k.post('/api/skjoldlab/koble', {});
  assert.equal(r.status, 200);
  assert.equal(r.data.via, 'skjold');
});

test('samtalene: listen viser Skjoldlabs samtaler, nye havner i Skjoldlab, og svaret strømmer derfra med køstatus', async t => {
  const { sl, k } = await koblet(t);
  const lokal = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  await k.post('/api/skjoldlab/koble', { kode: 'ABCD-EFGH' });
  const liste = (await k.get('/api/samtaler')).data.samtaler;
  assert.ok(liste.some(s => s.id === 'sl-c1' && s.tittel === 'Turplan' && s.skjoldlab));
  assert.ok(liste.some(s => s.id === lokal.id), 'de lokale samtalene er fortsatt der');
  assert.deepEqual((await k.get('/api/samtaler?q=tur')).data.samtaler.map(s => s.id), ['sl-c1']);

  const gammel = await k.get('/api/samtaler/sl-c1');
  assert.deepEqual(gammel.data.meldinger.map(m => [m.rolle, m.innhold]), [['bruker', 'Hvor skal vi gå på tur?'], ['assistent', 'Prøv Vettakollen.']]);

  const ny = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  assert.match(ny.id, /^sl-c1\d\d$/);
  const r = await k.strøm(`/api/samtaler/${ny.id}/svar`, { innhold: 'Hei fra Glimt' });
  assert.equal(r.status, 200);
  assert.deepEqual([...new Set(r.hendelser.map(x => x.t))], ['bruker', 'start', 'ko', 'tekst', 'ferdig', 'tittel']);
  assert.equal(tekstAv(r.hendelser), 'Glimt fra Skjoldlab: Hei fra Glimt');
  assert.equal(r.hendelser.find(x => x.t === 'ko').plass, 2);
  assert.equal(r.hendelser.find(x => x.t === 'ferdig').melding.vedlegg.length, 0);
  // Samtalen ligger i Skjoldlab, ikke her.
  assert.equal(sl.T.brukere.kari.samtaler.at(-1).meldinger.length, 2);
  assert.ok(!(await k.get('/api/samtaler')).data.samtaler.some(s => !s.skjoldlab && s.id !== lokal.id));

  // Gi nytt navn, på nytt, stopp, slett.
  assert.equal((await k.patch(`/api/samtaler/${ny.id}`, { tittel: 'Hilsen' })).data.samtale.tittel, 'Hilsen');
  const p = await k.strøm(`/api/samtaler/${ny.id}/svar`, { handling: 'pa-nytt' });
  assert.ok(p.hendelser.some(x => x.t === 'ferdig'));
  assert.equal((await k.post(`/api/samtaler/${ny.id}/svar`, { handling: 'rediger', meldingId: 'm0', innhold: 'x' })).status, 400);
  assert.equal((await k.post(`/api/samtaler/${ny.id}/stopp`, {})).status, 200);
  assert.equal((await k.del(`/api/samtaler/${ny.id}`)).status, 200);
  assert.equal((await k.get(`/api/samtaler/${ny.id}`)).status, 404);
});

test('minnet begge veier, og sensitivt minne vises ikke tilbake', async t => {
  const { sl, k } = await koblet(t);
  await k.post('/api/skjoldlab/koble', { kode: 'ABCD-EFGH' });
  const m = (await k.get('/api/minne')).data;
  assert.deepEqual(m.punkter.map(p => p.tekst), ['Kari liker kanelboller']);
  assert.equal(m.holdtTilbake, 2);
  const ny = await k.post('/api/minne', { tekst: 'Hunden heter Bamse' });
  assert.equal(ny.status, 201);
  assert.ok(sl.T.brukere.kari.minne.some(p => p.tekst === 'Hunden heter Bamse' && p.kilde === 'Skjold Glimt'));
  assert.equal((await k.post('/api/minne', { tekst: 'Lønna mi er høy' })).data.holdtTilbake, true);
  assert.equal((await k.patch(`/api/minne/${ny.data.punkt.id}`, { tekst: 'Hunden heter Bamse og er en beagle' })).status, 200);
  assert.equal((await k.del(`/api/minne/${ny.data.punkt.id}`)).status, 200);
  assert.equal((await k.del('/api/minne/m999')).status, 404);
});

test('personligheten og av/på: tonen endres i Skjoldlab, og av gir lokale samtaler igjen', async t => {
  const { sl, k } = await koblet(t);
  await k.post('/api/skjoldlab/koble', { kode: 'ABCD-EFGH' });
  const r = await k.patch('/api/skjoldlab', { tone: 'full', figur: 'ugle' });
  assert.equal(r.data.glimt.tone, 'full');
  assert.equal(r.data.glimt.navn, 'Ugle');
  assert.equal(sl.T.brukere.kari.glimt.tone, 'full');
  const av = await k.patch('/api/skjoldlab', { aktiv: false });
  assert.equal(av.data.aktiv, false);
  assert.ok(!(await k.get('/api/samtaler')).data.samtaler.some(s => s.skjoldlab));
  assert.ok(!(await k.post('/api/samtaler', {})).data.samtale.id.startsWith('sl-'));
  await k.patch('/api/skjoldlab', { aktiv: true });
  assert.ok((await k.get('/api/samtaler')).data.samtaler.some(s => s.skjoldlab));
});

test('Skjoldlab sier nei: samtykke av, nøkkel uten rettighet og ukjent lenke gir tydelige meldinger, aldri «logg inn på nytt»', async t => {
  const { sl, k } = await koblet(t);
  await k.post('/api/skjoldlab/koble', { kode: 'ABCD-EFGH' });
  sl.T.samtykke = false;
  const st = await k.get('/api/skjoldlab');
  assert.equal(st.data.samtykke, false);
  assert.match(st.data.feil, /slått av/);
  const m = await k.get('/api/minne');
  assert.equal(m.status, 409, 'ikke 401, så appen ikke logger brukeren ut');
  assert.equal(m.data.kode, 'skjoldlab-samtykke');
  // Listen virker fortsatt med de lokale samtalene.
  const l = await k.get('/api/samtaler');
  assert.equal(l.status, 200);
  assert.match(l.data.skjoldlab.feil, /slått av/);
  sl.T.samtykke = true;
  sl.T.lenker.clear();
  assert.equal((await k.get('/api/minne')).data.kode, 'skjoldlab-kobling');
  sl.T.rett = false;
  const r = await k.get('/api/minne');
  assert.equal(r.data.kode, 'skjoldlab-rett');
  assert.match(r.data.feil, /Glimt for brukere/);
});

test('koble fra: lenken fjernes i Skjoldlab også', async t => {
  const { sl, k } = await koblet(t);
  await k.post('/api/skjoldlab/koble', { kode: 'ABCD-EFGH' });
  assert.equal(sl.T.lenker.size, 1);
  const r = await k.del('/api/skjoldlab');
  assert.equal(r.data.koblet, false);
  assert.equal(sl.T.lenker.size, 0);
});

test('vedlegg: tekst sendes med, bilder avvises med en forklaring', async t => {
  const { sl, k } = await koblet(t);
  await k.post('/api/skjoldlab/koble', { kode: 'ABCD-EFGH' });
  const s = (await k.post('/api/samtaler', {})).data.samtale;
  const v = (await k.post('/api/vedlegg', { navn: 'notat.txt', mime: 'text/plain', data: Buffer.from('Handleliste: melk').toString('base64') })).data.vedlegg;
  const r = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Se vedlegget', vedlegg: [v.id] });
  assert.equal(r.status, 200);
  assert.match(sl.forespørsler.find(x => /\/svar$/.test(x.sti)).kropp.innhold, /\[Vedlegg: notat.txt\][\s\S]*Handleliste: melk/);
  const b = (await k.post('/api/vedlegg', { navn: 'bilde.png', mime: 'image/png', data: Buffer.from('ikke et ekte bilde').toString('base64') })).data.vedlegg;
  const nei = await k.post(`/api/samtaler/${s.id}/svar`, { innhold: 'Se', vedlegg: [b.id] });
  assert.equal(nei.status, 400);
  assert.match(nei.data.feil, /Bilder/);
});
