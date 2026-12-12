'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { oppstart, medAdmin } = require('./hjelp');

const tekstAv = h => h.filter(x => x.t === 'tekst').map(x => x.d).join('');
const tenkAv = h => h.filter(x => x.t === 'tenk').map(x => x.d).join('');

test('oppsett, innlogging og utlogging', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = o.klient();
  assert.equal((await k.get('/api/oppstart')).data.oppsett, true);
  assert.equal((await k.get('/api/samtaler')).status, 401);
  assert.equal((await k.post('/api/oppsett', { brukernavn: 'admin', passord: 'kort' })).status, 400);
  const r = await k.post('/api/oppsett', { brukernavn: 'admin', passord: 'hemmelig-passord' });
  assert.equal(r.status, 200);
  assert.equal(r.data.bruker.rolle, 'admin');
  // Oppsettet kan bare gjøres én gang.
  assert.equal((await o.klient().post('/api/oppsett', { brukernavn: 'tyv', passord: 'hemmelig-passord' })).status, 409);
  assert.equal((await k.get('/api/samtaler')).status, 200);
  assert.equal((await k.post('/api/logg-ut')).status, 200);
  assert.equal((await k.get('/api/samtaler')).status, 401);
  assert.equal((await k.post('/api/logg-inn', { brukernavn: 'admin', passord: 'feil-passord' })).status, 401);
  assert.equal((await k.post('/api/logg-inn', { brukernavn: 'ADMIN', passord: 'hemmelig-passord' })).status, 200);
  // Endringer må være JSON fra samme opprinnelse.
  const ikkeJson = await fetch(o.base + '/api/samtaler', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
  assert.equal(ikkeJson.status, 415);
  const fremmed = await k.post('/api/samtaler', {}, { origin: 'https://ond.eksempel.no' });
  assert.equal(fremmed.status, 403);
});

test('for mange feil passord gir pause', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  await medAdmin(o);
  const k = o.klient();
  for (let i = 0; i < 10; i++) await k.post('/api/logg-inn', { brukernavn: 'admin', passord: 'feil' + i });
  assert.equal((await k.post('/api/logg-inn', { brukernavn: 'admin', passord: 'hemmelig-passord' })).status, 429);
});

test('en ny cf-connecting-ip per forsøk gir ikke fri gjetting', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  await medAdmin(o);
  const k = o.klient();
  for (let i = 0; i < 50; i++) await k.post('/api/logg-inn', { brukernavn: 'admin', passord: 'feil' + i }, { 'cf-connecting-ip': '203.0.113.' + i });
  assert.equal((await k.post('/api/logg-inn', { brukernavn: 'admin', passord: 'hemmelig-passord' }, { 'cf-connecting-ip': '198.51.100.7' })).status, 429);
});

test('modellene fra Ollama med størrelse og standardmodell', async t => {
  const o = await oppstart({ env: { OLLAMA_MODELL: 'qwen3:8b' } });
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const r = await k.get('/api/modeller');
  assert.equal(r.status, 200);
  assert.equal(r.data.standard, 'qwen3:8b');
  const l = r.data.modeller.find(m => m.navn === 'llama3.2:3b');
  assert.equal(l.storrelse, 2019393189);
  assert.equal(l.parametre, '3.2B');
  assert.equal(r.data.modeller.find(m => m.navn.startsWith('nomic')).innbygging, true);
  assert.deepEqual(r.data.servere.map(s => s.ok), [true]);
  assert.ok((await k.get('/api/modeller/gemma3%3A12b/evner')).data.evner.includes('vision'));
});

test('strømming, lagring og tittel fra modellen', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const s = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  const r = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Hei på deg' });
  assert.equal(r.status, 200);
  const typer = r.hendelser.map(h => h.t);
  assert.deepEqual([typer[0], typer[1]], ['bruker', 'start']);
  assert.ok(typer.filter(x => x === 'tekst').length > 1, 'svaret kommer i flere biter');
  assert.equal(tekstAv(r.hendelser), 'Du skrev: Hei på deg');
  const ferdig = r.hendelser.find(h => h.t === 'ferdig');
  assert.equal(ferdig.melding.innhold, 'Du skrev: Hei på deg');
  assert.ok(ferdig.melding.info.tokensUt > 0);
  assert.equal(r.hendelser.find(h => h.t === 'tittel').tittel, 'Hilsen og prat');   // anførselstegn og punktum fjernet
  const full = (await k.get('/api/samtaler/' + s.id)).data;
  assert.equal(full.samtale.tittel, 'Hilsen og prat');
  assert.deepEqual(full.meldinger.map(m => m.rolle), ['bruker', 'assistent']);
  // Tittelen lages bare én gang; et navn brukeren har gitt, beholdes.
  await k.patch('/api/samtaler/' + s.id, { tittel: 'Mitt navn' });
  const r2 = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Mer' });
  assert.equal(r2.hendelser.some(h => h.t === 'tittel'), false);
  assert.equal((await k.get('/api/samtaler/' + s.id)).data.samtale.tittel, 'Mitt navn');
  // Historikken sendes med til Ollama.
  const chat = o.falsk.forespørsler.filter(f => f.sti === '/api/chat' && f.kropp.stream !== false && !f.kropp.messages.some(m => /titler/.test(m.content || ''))).pop();
  assert.deepEqual(chat.kropp.messages.map(m => m.role), ['user', 'assistant', 'user']);
});

test('modellen lastes inn: «ko» med kald første gang (fra /api/ps), ikke når den allerede er i minnet', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const s = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  const r = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Hei' });
  const ko = r.hendelser.filter(h => h.t === 'ko');
  assert.deepEqual(ko.map(h => [h.status, h.kald]), [['i_gang', true]]);
  assert.ok(r.hendelser.indexOf(ko[0]) < r.hendelser.findIndex(h => h.t === 'tekst'), 'beskjeden kommer før teksten');
  const r2 = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Igjen' });
  assert.equal(r2.hendelser.some(h => h.t === 'ko'), false);
});

test('tenking: både «thinking»-feltet og <think> i teksten', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const a = (await k.post('/api/samtaler', { modell: 'qwen3:8b' })).data.samtale;
  const r = await k.strøm(`/api/samtaler/${a.id}/svar`, { innhold: 'Vis meg kode' });
  assert.match(tenkAv(r.hendelser), /Brukeren vil ha kode/);
  assert.match(tekstAv(r.hendelser), /```python/);
  const chat = o.falsk.forespørsler.find(f => f.sti === '/api/chat' && f.kropp.model === 'qwen3:8b');
  assert.equal(chat.kropp.think, true);

  const b = (await k.post('/api/samtaler', { modell: 'deepseek-r1:7b' })).data.samtale;
  const r2 = await k.strøm(`/api/samtaler/${b.id}/svar`, { innhold: 'Vis meg kode' });
  assert.match(tenkAv(r2.hendelser), /Brukeren vil ha kode/);
  assert.doesNotMatch(tekstAv(r2.hendelser), /think>/);
  assert.match(tekstAv(r2.hendelser), /^Her er en enkel funksjon/);
  const m = (await k.get('/api/samtaler/' + b.id)).data.meldinger[1];
  assert.match(m.tenking, /Brukeren vil ha kode/);

  // Tenking av for samtalen: think: false sendes.
  await k.patch('/api/samtaler/' + a.id, { valg: { tenk: false } });
  await k.strøm(`/api/samtaler/${a.id}/svar`, { innhold: 'Igjen' });
  const sist = o.falsk.forespørsler.filter(f => f.sti === '/api/chat' && f.kropp.model === 'qwen3:8b' && f.kropp.stream !== false).pop();
  assert.equal(sist.kropp.think, false);
});

test('stopp, generer på nytt og rediger', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const s = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;

  // Stopp med knappen (egen forespørsel), mens svaret strømmer.
  let stoppet = false;
  const r = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'skriv sakte' }, {
    påHendelse: h => { if (h.t === 'tekst' && !stoppet) { stoppet = true; k.post(`/api/samtaler/${s.id}/stopp`) } } });
  const ferdig = r.hendelser.find(h => h.t === 'ferdig');
  assert.equal(ferdig.melding.info.stoppet, true);
  assert.ok(ferdig.melding.innhold.length < 1400, 'svaret ble kuttet');
  assert.ok(ferdig.melding.innhold.length > 0, 'det som kom, er lagret');

  // Stopp ved å avbryte forbindelsen.
  const s2 = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  const ac = new AbortController();
  await k.strøm(`/api/samtaler/${s2.id}/svar`, { innhold: 'sakte igjen' }, { signal: ac.signal, påHendelse: h => { if (h.t === 'tekst') ac.abort() } });
  let m2;
  for (let i = 0; i < 50; i++) { m2 = (await k.get('/api/samtaler/' + s2.id)).data; if (!m2.skriver) break; await new Promise(r => setTimeout(r, 20)) }
  assert.equal(m2.meldinger[1].info.stoppet, true);

  // Generer på nytt: det gamle svaret byttes ut.
  const før = (await k.get('/api/samtaler/' + s.id)).data.meldinger;
  const r3 = await k.strøm(`/api/samtaler/${s.id}/svar`, { handling: 'pa-nytt' });
  assert.equal(r3.hendelser.some(h => h.t === 'bruker'), false);
  const etter = (await k.get('/api/samtaler/' + s.id)).data.meldinger;
  assert.equal(etter.length, 2);
  assert.notEqual(etter[1].id, før[1].id);
  assert.equal(etter[1].info.stoppet, undefined);

  // Rediger: alt etter meldingen forsvinner, og nytt svar kommer.
  await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Andre spørsmål' });
  const fire = (await k.get('/api/samtaler/' + s.id)).data.meldinger;
  assert.equal(fire.length, 4);
  const r4 = await k.strøm(`/api/samtaler/${s.id}/svar`, { handling: 'rediger', meldingId: fire[0].id, innhold: 'Endret spørsmål' });
  assert.equal(tekstAv(r4.hendelser), 'Du skrev: Endret spørsmål');
  const to = (await k.get('/api/samtaler/' + s.id)).data.meldinger;
  assert.deepEqual(to.map(m => m.innhold), ['Endret spørsmål', 'Du skrev: Endret spørsmål']);
  // Svar fra assistenten kan ikke redigeres som brukermelding.
  assert.equal((await k.strøm(`/api/samtaler/${s.id}/svar`, { handling: 'rediger', meldingId: to[1].id, innhold: 'x' })).status, 400);
});

test('tilgang: brukerne ser bare sine egne samtaler og vedlegg', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const admin = await medAdmin(o);
  assert.equal((await admin.post('/api/admin/brukere', { brukernavn: 'kari', passord: 'karis-passord' })).status, 201);
  assert.equal((await admin.post('/api/admin/brukere', { brukernavn: 'kari', passord: 'karis-passord' })).status, 409);
  const kari = o.klient();
  assert.equal((await kari.post('/api/logg-inn', { brukernavn: 'kari', passord: 'karis-passord' })).status, 200);

  const s = (await admin.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  await admin.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Hemmelig plan' });
  const v = (await admin.post('/api/vedlegg', { navn: 'notat.txt', mime: 'text/plain', data: Buffer.from('hemmelig').toString('base64') })).data.vedlegg;

  assert.equal((await kari.get('/api/samtaler')).data.samtaler.length, 0);
  assert.equal((await kari.get('/api/samtaler?q=Hemmelig')).data.samtaler.length, 0);
  assert.equal((await kari.get('/api/samtaler/' + s.id)).status, 404);
  assert.equal((await kari.patch('/api/samtaler/' + s.id, { tittel: 'tatt' })).status, 404);
  assert.equal((await kari.del('/api/samtaler/' + s.id)).status, 404);
  assert.equal((await kari.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'hei' })).status, 404);
  assert.equal((await kari.get('/api/vedlegg/' + v.id)).status, 404);
  // Vedlegg fra en annen bruker kan ikke brukes i egne meldinger.
  const ks = (await kari.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  assert.equal((await kari.strøm(`/api/samtaler/${ks.id}/svar`, { innhold: 'les', vedlegg: [v.id] })).status, 400);
  // Vanlige brukere kommer ikke til administrasjonen.
  assert.equal((await kari.get('/api/admin/brukere')).status, 403);
  assert.equal((await kari.put('/api/admin/innstillinger', { ollamaUrler: 'http://192.168.1.20:11434' })).status, 403);
  assert.equal((await kari.get('/api/cloud')).status, 403);
  // Admin ser fortsatt sin egen samtale, og søk finner den på innholdet.
  assert.equal((await admin.get('/api/samtaler?q=hemmelig')).data.samtaler.length, 1);
  // Sletter admin kari, forsvinner samtalene hennes og hun blir logget ut.
  const id = (await admin.get('/api/admin/brukere')).data.brukere.find(b => b.brukernavn === 'kari').id;
  assert.equal((await admin.del('/api/admin/brukere/' + id)).status, 200);
  assert.equal((await kari.get('/api/samtaler')).status, 401);
  assert.equal(o.app.store.db.prepare('SELECT count(*) n FROM samtaler WHERE id = ?').get(ks.id).n, 0);
  // Den siste administratoren kan ikke slettes eller degraderes.
  const meg = (await admin.get('/api/meg')).data.bruker;
  assert.equal((await admin.patch('/api/admin/brukere/' + meg.id, { rolle: 'bruker' })).status, 409);
});

test('samtaler: fest, gi nytt navn, søk og slett', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const a = (await k.post('/api/samtaler', {})).data.samtale;
  const b = (await k.post('/api/samtaler', {})).data.samtale;
  await k.patch('/api/samtaler/' + a.id, { tittel: 'Oppskrift på boller', festet: true });
  await k.patch('/api/samtaler/' + b.id, { tittel: 'Reiseplan' });
  const l = (await k.get('/api/samtaler')).data.samtaler;
  assert.equal(l[0].id, a.id);
  assert.equal(l[0].festet, true);
  assert.deepEqual((await k.get('/api/samtaler?q=reise')).data.samtaler.map(s => s.id), [b.id]);
  assert.deepEqual((await k.get('/api/samtaler?q=%25')).data.samtaler, []);   // % er ikke et jokertegn
  assert.equal((await k.del('/api/samtaler/' + b.id)).status, 200);
  assert.equal((await k.get('/api/samtaler')).data.samtaler.length, 1);
});

test('instruksjoner, personligheter og avanserte valg sendes til Ollama', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  await k.patch('/api/meg', { instruksjoner: 'Svar alltid på nynorsk.', valg: { temperatur: 0.3 } });
  const p = (await k.post('/api/personligheter', { navn: 'Kokk', prompt: 'Du er en kokk.' })).data.personlighet;
  const s = (await k.post('/api/samtaler', { modell: 'llama3.2:3b', personlighetId: p.id, system: 'Hold det kort.', valg: { kontekst: 8192 } })).data.samtale;
  const r = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Hva er godt?' });
  assert.match(tekstAv(r.hendelser), /med instruksjoner/);
  const chat = o.falsk.forespørsler.find(f => f.sti === '/api/chat' && f.kropp.stream !== false);
  assert.equal(chat.kropp.messages[0].role, 'system');
  assert.equal(chat.kropp.messages[0].content, 'Svar alltid på nynorsk.\n\nDu er en kokk.\n\nHold det kort.');
  assert.deepEqual(chat.kropp.options, { temperature: 0.3, num_ctx: 8192 });
  // Personligheten tilhører brukeren; slettes den, mister samtalen koblingen.
  assert.equal((await k.del('/api/personligheter/' + p.id)).status, 200);
  assert.equal((await k.get('/api/samtaler/' + s.id)).data.samtale.personlighetId, null);
});

test('vedlegg: tekst, PDF og bilder (bare til modeller med syn)', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const txt = (await k.post('/api/vedlegg', { navn: 'handleliste.md', mime: 'text/markdown', data: Buffer.from('# Melk\n- egg').toString('base64') })).data.vedlegg;
  assert.equal(txt.type, 'tekst');
  const s = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  const r = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Se vedlegget', vedlegg: [txt.id] });
  assert.equal(tekstAv(r.hendelser), 'Vedlegget handler om: handleliste.md');
  const chat = o.falsk.forespørsler.find(f => f.sti === '/api/chat');
  assert.match(chat.kropp.messages.at(-1).content, /# Melk\n- egg/);

  // PDF med komprimert innholdsstrøm.
  const innhold = zlib.deflateSync(Buffer.from('BT /F1 12 Tf 72 712 Td (Kvartalsrapport for Skjold) Tj 0 -20 Td [(Inntekter ) -300 (steg)] TJ ET'));
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length ' + innhold.length + ' /Filter /FlateDecode >>\nstream\n'), innhold, Buffer.from('\nendstream\nendobj\n%%EOF')]);
  const pv = (await k.post('/api/vedlegg', { navn: 'rapport.pdf', mime: 'application/pdf', data: pdf.toString('base64') })).data.vedlegg;
  assert.equal(pv.type, 'tekst');
  const lest = (await k.get('/api/vedlegg/' + pv.id)).data.tekst;
  assert.match(lest, /Kvartalsrapport for Skjold/);
  assert.match(lest, /Inntekter\s+steg/);
  // Skannet PDF uten tekst gir en forklaring.
  const tom = (await k.post('/api/vedlegg', { navn: 'skann.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1.4\n%%EOF').toString('base64') }));
  assert.equal(tom.status, 422);
  // Binærfiler avvises.
  assert.equal((await k.post('/api/vedlegg', { navn: 'program.exe', mime: 'application/octet-stream', data: Buffer.from([0, 1, 2]).toString('base64') })).status, 415);

  // Bilde: avvist for modell uten syn, sendt med for modell med syn.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const bilde = (await k.post('/api/vedlegg', { navn: 'skjold.png', mime: 'image/png', data: png.toString('base64') })).data.vedlegg;
  assert.equal(bilde.type, 'bilde');
  const uten = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Hva er dette?', vedlegg: [bilde.id] });
  assert.equal(uten.status, 400);
  assert.match(uten.data.feil, /kan ikke lese bilder/);
  const sv = (await k.post('/api/samtaler', { modell: 'gemma3:12b' })).data.samtale;
  const med = await k.strøm(`/api/samtaler/${sv.id}/svar`, { innhold: 'Hva er dette?', vedlegg: [bilde.id] });
  assert.match(tekstAv(med.hendelser), /Jeg ser 1 bilde/);
  const hentet = await fetch(o.base + '/api/vedlegg/' + bilde.id, { headers: { cookie: '' } });
  assert.equal(hentet.status, 401);
});

test('tydelig feil når Ollama ikke svarer, og status i innstillingene', async t => {
  const o = await oppstart({ ollama: false, env: { OLLAMA_URL: 'http://127.0.0.1:9' } });
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const m = await k.get('/api/modeller');
  assert.equal(m.data.servere[0].ok, false);
  assert.match(m.data.servere[0].feil, /Får ikke kontakt med Ollama på http:\/\/127\.0\.0\.1:9/);
  const s = (await k.post('/api/samtaler', { modell: 'llama3.2:3b' })).data.samtale;
  const r = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Hei' });
  const f = r.hendelser.find(h => h.t === 'feil');
  assert.match(f.feil, /Får ikke kontakt med Ollama på http:\/\/127\.0\.0\.1:9/);
  assert.equal(f.kode, 'ingen-kontakt');
  // Feilen lagres på meldingen, så den vises igjen etter omlasting.
  assert.match((await k.get('/api/samtaler/' + s.id)).data.meldinger[1].feil, /Får ikke kontakt/);
  const st = await k.get('/api/admin/status');
  assert.equal(st.data.servere[0].ok, false);
});

test('admin: Ollama-adresser, reserve og ukjent modell', async t => {
  const o = await oppstart({ env: { OLLAMA_URL: 'http://127.0.0.1:9' } });
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const i = (await k.get('/api/admin/innstillinger')).data;
  assert.deepEqual(i.ollamaUrlerIBruk, ['http://127.0.0.1:9']);
  assert.equal((await k.put('/api/admin/innstillinger', { ollamaUrler: 'ftp://x' })).status, 400);
  // To adresser: den første er nede, den andre (den falske Ollamaen) svarer.
  const r = await k.put('/api/admin/innstillinger', { ollamaUrler: `http://127.0.0.1:9, ${o.falsk.url}`, standardModell: 'llama3.2:3b' });
  assert.deepEqual(r.data.ollamaUrlerIBruk, ['http://127.0.0.1:9', o.falsk.url]);
  const st = (await k.get('/api/admin/status')).data;
  assert.deepEqual(st.servere.map(s => s.ok), [false, true]);
  assert.equal(st.servere[1].versjon, '0.13.1');
  // Uten valgt modell brukes standardmodellen, og svaret kommer fra serveren som har den.
  const s = (await k.post('/api/samtaler', {})).data.samtale;
  const svar = await k.strøm(`/api/samtaler/${s.id}/svar`, { innhold: 'Hei' });
  assert.equal(svar.hendelser.find(h => h.t === 'ferdig').melding.modell, 'llama3.2:3b');
  assert.equal(svar.hendelser.find(h => h.t === 'ferdig').melding.info.server, o.falsk.url);
  // Ukjent modell gir en forklaring med «ollama pull».
  const s2 = (await k.post('/api/samtaler', { modell: 'finnes-ikke:1b' })).data.samtale;
  const f = (await k.strøm(`/api/samtaler/${s2.id}/svar`, { innhold: 'Hei' })).hendelser.find(h => h.t === 'feil');
  assert.match(f.feil, /ollama pull finnes-ikke:1b/);
});

test('tjeneste-API: Ollama-format og OpenAI-format med tjenestenøkkel', async t => {
  const o = await oppstart({ env: { GLIMT_TJENESTENOKKEL: 'en-lang-nokkel-fra-miljoet' } });
  t.after(() => o.lukk());
  const k = await medAdmin(o);
  const ny = (await k.post('/api/admin/nokler', { navn: 'Skjold Notat' })).data;
  assert.match(ny.nøkkel, /^glk_/);
  assert.equal((await k.get('/api/admin/nokler')).data.nokler[0].navn, 'Skjold Notat');
  const auth = { authorization: 'Bearer ' + ny.nøkkel, 'content-type': 'application/json' };

  // Uten nøkkel: 401. Med økt-informasjonskapsel: fortsatt 401 (bare nøkler).
  assert.equal((await fetch(o.base + '/api/v1/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
  assert.equal((await fetch(o.base + '/v1/models', { headers: { authorization: 'Bearer glk_feil-feil-feil-feil-feil' } })).status, 401);

  const modeller = await (await fetch(o.base + '/v1/models', { headers: auth })).json();
  assert.ok(modeller.data.some(m => m.id === 'llama3.2:3b'));
  assert.ok(!modeller.data.some(m => m.id.startsWith('nomic')));

  // Ollama-formatet, uten strømming.
  const a = await (await fetch(o.base + '/api/v1/chat', { method: 'POST', headers: auth, body: JSON.stringify({ model: 'llama3.2:3b', messages: [{ role: 'user', content: 'Oppsummer' }] }) })).json();
  assert.equal(a.message.content, 'Du skrev: Oppsummer');
  assert.equal(a.done, true);
  // Ollama-formatet med strømming (NDJSON).
  const rs = await fetch(o.base + '/api/v1/chat', { method: 'POST', headers: auth, body: JSON.stringify({ model: 'llama3.2:3b', stream: true, messages: [{ role: 'user', content: 'Strøm' }] }) });
  const linjer = (await rs.text()).trim().split('\n').map(l => JSON.parse(l));
  assert.equal(linjer.map(l => l.message.content).join(''), 'Du skrev: Strøm');
  assert.equal(linjer.at(-1).done, true);

  // OpenAI-formatet med miljønøkkelen.
  const oa = { authorization: 'Bearer en-lang-nokkel-fra-miljoet', 'content-type': 'application/json' };
  const c = await (await fetch(o.base + '/v1/chat/completions', { method: 'POST', headers: oa, body: JSON.stringify({ model: 'llama3.2:3b', temperature: 0.1, messages: [{ role: 'system', content: 'Vær kort' }, { role: 'user', content: [{ type: 'text', text: 'Hei' }] }] }) })).json();
  assert.equal(c.object, 'chat.completion');
  assert.equal(c.choices[0].message.content, 'Du skrev: Hei (med instruksjoner)');
  assert.ok(c.usage.total_tokens > 0);
  const sse = await (await fetch(o.base + '/v1/chat/completions', { method: 'POST', headers: oa, body: JSON.stringify({ model: 'llama3.2:3b', stream: true, messages: [{ role: 'user', content: 'Hei' }] }) })).text();
  const biter = sse.split('\n\n').filter(Boolean);
  assert.equal(biter.at(-1), 'data: [DONE]');
  const tekst = biter.slice(0, -1).map(b => JSON.parse(b.slice(6))).map(j => j.choices[0].delta.content || '').join('');
  assert.equal(tekst, 'Du skrev: Hei');
  const feil = await fetch(o.base + '/v1/chat/completions', { method: 'POST', headers: oa, body: JSON.stringify({ messages: [] }) });
  assert.equal(feil.status, 400);
  assert.match((await feil.json()).error.message, /messages/);
  // Samtalene fra API-et lagres ikke.
  assert.equal((await k.get('/api/samtaler')).data.samtaler.length, 0);
  // Slettet nøkkel virker ikke lenger.
  await k.del('/api/admin/nokler/' + ny.id);
  assert.equal((await fetch(o.base + '/v1/models', { headers: auth })).status, 401);
});

test('statiske filer og appens adresser', async t => {
  const o = await oppstart();
  t.after(() => o.lukk());
  const r = await fetch(o.base + '/s/noe');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(o.base + '/../server.js')).status !== 200 || !(await (await fetch(o.base + '/../server.js')).text()).includes('lagApp'), true);
  assert.equal((await fetch(o.base + '/%2e%2e/server.js')).status, 404);
  const h = await (await fetch(o.base + '/api/health')).json();
  assert.equal(h.app, 'glimt');
});
