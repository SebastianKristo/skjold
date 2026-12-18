import test from 'node:test';
import assert from 'node:assert/strict';
import { lagSynk, tilServer, USYNKET } from '../src/synk.mjs';

// En liten server som den ekte (server/index.js): versjon, 409 ved feil baseVersion. Svarene kan holdes igjen (treg nett).
function lagOppsett({ lagret = null, versjon = 1, lokal, auth = { token: 't', version: 1 }, flagg = '' } = {}) {
  const srv = { versjon, data: lagret, puts: [], holdt: [], treg: false };
  const svar = (status, json) => ({ status, ok: status < 300, json: async () => json });
  const behandle = (path, opt = {}) => {
    if (opt.method === 'PUT') {
      const { baseVersion, data } = JSON.parse(opt.body);
      if (srv.data && baseVersion !== srv.versjon) return svar(409, { version: srv.versjon, data: srv.data });
      srv.data = data; srv.versjon++; srv.puts.push(data); return svar(200, { version: srv.versjon });
    }
    return svar(200, { version: srv.versjon, data: srv.data });
  };
  const api = (path, opt) => srv.treg ? new Promise(ok => srv.holdt.push(() => ok(behandle(path, opt)))) : Promise.resolve(behandle(path, opt));
  srv.slipp = async () => { while (srv.holdt.length) { srv.holdt.shift()(); await rolig(); } };
  const app = { data: { server: 'http://x', ...lokal }, auth, status: '', lager: new Map(flagg ? [[USYNKET, flagg]] : []) };
  const timere = [];
  const tid = { setTimeout: (f, ms) => { const t = { f, ms }; timere.push(t); return t; }, clearTimeout: t => { const i = timere.indexOf(t); if (i >= 0) timere.splice(i, 1); } };
  app.kjorTimere = async () => { while (timere.length) { timere.shift().f(); await rolig(); } };
  const s = lagSynk({
    api, tid, vent: 1200,
    data: () => app.data, settData: f => { app.data = f(app.data); s.endring(app.data); },
    auth: () => app.auth, settAuth: a => { app.auth = a; }, status: x => { app.status = x; },
    lager: { les: k => app.lager.get(k) || null, skriv: (k, v) => v ? app.lager.set(k, v) : app.lager.delete(k) }
  });
  // Som når du skriver i en blokk: updBlock → setData → useEffect → endring
  app.skriv = tekst => { const p = app.data.pages.side1; app.data = { ...app.data, pages: { ...app.data.pages, side1: { ...p, blocks: [{ ...p.blocks[0], text: tekst }], t: Date.now() } } }; s.endring(app.data); };
  app.tekst = d => d?.pages?.side1?.blocks?.[0]?.text;
  return { srv, app, s };
}
const rolig = () => new Promise(r => setImmediate(r));
const side = (text, t = 1) => ({ pages: { side1: { id: 'side1', title: 'Test', t, blocks: [{ id: 'b1', type: 'p', text }] } } });

test('det du skriver mens en lagring er på vei, blir også lagret (ble hoppet over før)', async () => {
  const { srv, app, s } = lagOppsett({ lagret: side('Hei'), lokal: side('Hei') });
  srv.treg = true;
  app.skriv('Hei verden');
  await app.kjorTimere();            // første PUT går, men svarer ikke ennå
  app.skriv('Hei verden, mer');      // skrevet mens PUT-en er på vei
  await app.kjorTimere();            // tidtakeren går av mens PUT-en fortsatt er på vei
  await srv.slipp(); await app.kjorTimere(); await srv.slipp(); await app.kjorTimere();
  assert.equal(app.tekst(srv.data), 'Hei verden, mer');
  assert.equal(s.usendt(), false);
  assert.equal(app.lager.has(USYNKET), false);
  assert.equal(app.status, 'synket');
});

test('henting fra serveren mens du skriver, tar ikke bort det du skrev', async () => {
  const { srv, app, s } = lagOppsett({ lagret: side('Fra Mac', 5), versjon: 3, lokal: side('Hei', 1) });
  srv.treg = true;
  const p = s.pull();                // henter (treg)
  app.skriv('Hei, skrevet på iPhone');
  await srv.slipp(); await p; await app.kjorTimere(); await srv.slipp(); await app.kjorTimere();
  assert.equal(app.tekst(app.data), 'Hei, skrevet på iPhone');
  assert.equal(app.tekst(srv.data), 'Hei, skrevet på iPhone');
});

test('409 slås sammen med det siste du har skrevet, ikke med kopien som ble sendt', async () => {
  const { srv, app } = lagOppsett({ lagret: side('Hei'), lokal: side('Hei') });
  srv.versjon = 7;                   // en annen enhet har lagret
  srv.treg = true;
  app.skriv('A');
  await app.kjorTimere();
  app.skriv('AB');                   // skrevet mens PUT-en (som får 409) er på vei
  await srv.slipp(); await app.kjorTimere(); await srv.slipp(); await app.kjorTimere(); await srv.slipp();
  assert.equal(app.tekst(app.data), 'AB');
  assert.equal(app.tekst(srv.data), 'AB');
});

test('usendt huskes til appen starter igjen, og sendes da', async () => {
  const { app, s } = lagOppsett({ lagret: side('Hei'), lokal: side('Hei') });
  app.auth = {};                     // f.eks. ingen kontakt / appen lukket før tidtakeren gikk
  app.skriv('Ikke sendt');
  assert.equal(app.lager.get(USYNKET), '1');
  assert.equal(s.usendt(), true);
  // Ny start: samme lagring på enheten
  const ny = lagOppsett({ lagret: side('Hei'), versjon: 1, lokal: app.data, flagg: '1' });
  await ny.s.pull(); await ny.app.kjorTimere();
  assert.equal(ny.app.tekst(ny.srv.data), 'Ikke sendt');
  assert.equal(ny.app.lager.has(USYNKET), false);
});

test('send() når appen legges bort sender med en gang, uten å vente på tidtakeren', async () => {
  const { srv, app, s } = lagOppsett({ lagret: side('Hei'), lokal: side('Hei') });
  app.skriv('Skrevet rett før appen ble lagt bort');
  await s.send();
  assert.equal(app.tekst(srv.data), 'Skrevet rett før appen ble lagt bort');
});

test('uten nett: det usendte blir liggende og sendes ved neste tikk', async () => {
  let nede = true, status = '', sendt = null;
  const s = lagSynk({
    api: async (p, o) => { if (nede) throw new Error('nett'); sendt = JSON.parse(o.body).data; return { status: 200, ok: true, json: async () => ({ version: 2 }) }; },
    data: () => side('Uten nett'), settData: () => {}, auth: () => ({ token: 't', version: 1 }), settAuth: () => {}, status: x => { status = x; },
    lager: { les: () => null, skriv: () => {} }, tid: { setTimeout: () => 0, clearTimeout: () => {} }
  });
  s.endring({});
  await s.push();
  assert.equal(status, 'frakoblet');
  assert.equal(s.usendt(), true);
  nede = false;
  await s.tikk();
  assert.equal(status, 'synket');
  assert.equal(s.usendt(), false);
  assert.equal(sendt.pages.side1.blocks[0].text, 'Uten nett');
});

test('data fra serveren uten noe usendt: en side du endret senere, beholdes', () => {
  const [d, n] = tilServer(side('Nyere på iPhone', 9), side('Eldre på serveren', 4));
  assert.equal(d.pages.side1.blocks[0].text, 'Nyere på iPhone');
  assert.equal(n, 1);
  const [d2, n2] = tilServer(side('Gammel', 2), side('Ny fra Mac', 4));
  assert.equal(d2.pages.side1.blocks[0].text, 'Ny fra Mac');
  assert.equal(n2, 0);
});

test('tekst en eldre app-versjon ikke fikk sendt, sendes ved oppstart (samme versjon på serveren)', async () => {
  const { srv, app, s } = lagOppsett({ lagret: side('Gammel', 4), versjon: 1, lokal: side('Skrevet, men aldri sendt', 9) });
  await s.pull(); await app.kjorTimere();
  assert.equal(app.tekst(srv.data), 'Skrevet, men aldri sendt');
  assert.equal(app.tekst(app.data), 'Skrevet, men aldri sendt');
});

test('henting og lagring går ikke samtidig (versjonen går aldri bakover, ingen 409 fra egen lagring)', async () => {
  const { srv, app, s } = lagOppsett({ lagret: side('Hei'), lokal: side('Hei') });
  srv.versjon = 1; app.auth = { token: 't', version: 1 };
  srv.treg = true;
  const p = s.pull();                // henting på vei (svarer med versjon 1)
  app.skriv('Hei, mer');             // tidtakeren for lagring settes
  await app.kjorTimere();            // lagringen venter til hentingen er ferdig
  assert.equal(srv.holdt.length, 1, 'bare hentingen er på vei');
  await srv.slipp(); await p; await app.kjorTimere(); await srv.slipp(); await app.kjorTimere(); await srv.slipp();
  assert.equal(app.tekst(srv.data), 'Hei, mer');
  assert.equal(app.tekst(app.data), 'Hei, mer');
  assert.equal(app.auth.version, srv.versjon);
  assert.equal(s.usendt(), false);
});

test('utlogging stopper ventende lagring og sene svar fra den gamle økten', async () => {
  const { srv, app, s } = lagOppsett({ lokal: side('Lokal'), lagret: side('Server'), versjon: 2 });
  srv.treg = true;
  const henting = s.pull();
  app.skriv('Ikke sendt');
  s.stopp();
  await srv.slipp();
  await henting;
  await app.kjorTimere();
  await s.tikk();
  assert.equal(app.tekst(app.data), 'Ikke sendt');
  assert.equal(app.auth.version, 1);
  assert.equal(app.lager.get(USYNKET), '1');
  assert.equal(srv.puts.length, 0);
});

test('sen kvittering etter utlogging endrer ikke ny økt eller usendt-merket', async () => {
  const { srv, app, s } = lagOppsett({ lokal: side('Lokal'), lagret: side('Server') });
  app.skriv('Kladd');
  srv.treg = true;
  const sending = s.send();
  s.stopp();
  app.auth = { token: 'ny', version: 0 };
  await srv.slipp();
  await sending;
  assert.equal(app.auth.version, 0);
  assert.equal(app.lager.get(USYNKET), '1');
});

test('åpen Mac henter endringer ved fokus selv om en eldre henting pågår', async () => {
  const { srv, app, s } = lagOppsett({ lokal: side('Før'), lagret: side('Før') });
  srv.treg = true;
  const gammel = s.pull();
  const ny = s.oppdater();
  assert.equal(ny, s.oppdater());
  assert.equal(srv.holdt.length, 1);
  srv.holdt.shift()();
  await gammel;
  srv.versjon = 2;
  srv.data = side('Fra mobil', 2);
  await srv.slipp();
  assert.ok(await ny);
  assert.equal(app.tekst(app.data), 'Fra mobil');
  assert.equal(srv.puts.length, 0);
});

test('dra ned mens iPad lagrer venter på kvittering før ny henting', async () => {
  const { srv, app, s } = lagOppsett({ lokal: side('Før'), lagret: side('Før') });
  app.skriv('Fra iPad');
  srv.treg = true;
  const lagring = s.send();
  const oppdatering = s.oppdater();
  assert.equal(srv.holdt.length, 1);
  await srv.slipp();
  await lagring;
  assert.ok(await oppdatering);
  assert.equal(app.tekst(srv.data), 'Fra iPad');
  assert.equal(srv.puts.length, 1);
});

test('manuell oppdatering beholder usendt tekst og viser feil uten nett', async () => {
  const lager = new Map();
  let nett = false;
  const lokal = side('Uten nett', 3);
  const s = lagSynk({
    api: async () => { if (!nett) throw new Error('Frakoblet'); return { ok: true, json: async () => ({ version: 1, data: lokal }) }; },
    data: () => lokal, settData() {}, auth: () => ({ token: 't', version: 1 }), settAuth() {},
    lager: { les: k => lager.get(k), skriv: (k, v) => lager.set(k, v) }
  });
  s.endring(lokal);
  assert.equal(await s.oppdater(), false);
  assert.equal(lager.get(USYNKET), '1');
  nett = true;
  assert.equal(await s.oppdater(), true);
  assert.equal(s.usendt(), false);
});

test('bakgrunnssending regner UTF-8-byte før keepalive brukes', async () => {
  const data = side('ø'.repeat(35000));
  let valg;
  const s = lagSynk({ api: async (_, v) => { valg = v; return { ok: true, json: async () => ({ version: 2 }) }; },
    data: () => data, settData() {}, auth: () => ({ token: 't', version: 1 }), settAuth() {} });
  s.endring(data);
  await s.send();
  assert.equal(valg.keepalive, undefined);
  assert.equal(JSON.parse(valg.body).data.pages.side1.blocks[0].text.length, 35000);
});
