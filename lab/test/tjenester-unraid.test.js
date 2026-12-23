import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { Hono } from 'hono';
import { flytt } from '../deploy/tjenester/flytt.mjs';
import { tjenesteRuter } from '../server/tjenester.js';

test('To selvstendige databaser bevarer eier og utelater delte hemmeligheter', t=>{
  const dir = mkdtempSync(tmpdir()+'/flytt-');
  t.after(()=>rmSync(dir,{recursive:true}));
  const d = new Database(dir+'/homelab.db');
  d.exec(`CREATE TABLE users(id text,totp_enabled integer,pw_hash text,recovery_hashes text,totp_secret_enc text);
    INSERT INTO users VALUES ('u',0,'hash','[]',null);
    CREATE TABLE kv(user text,key text,value text);
    INSERT INTO kv VALUES ('u','kal_local_events','a'),('u','fh_settings','b'),('u','skjold_cloud','c');
    CREATE TABLE fh_transactions(id integer,user text);
    INSERT INTO fh_transactions VALUES (1,'u');
    CREATE TABLE sessions(id text); CREATE TABLE fh_app_codes(code_hash text);`);
  d.close();
  mkdirSync(dir+'/receipts');
  writeFileSync(dir+'/receipts/test','test');
  for (const app of ['finans','kalender']) {
    const dest = dir+'/'+app;
    mkdirSync(dest);
    const r = flytt(app,dir,dest);
    assert.equal(r.files,app==='finans'?1:0);
    assert.throws(()=>flytt(app,dir,dest));
    const b = new Database(dest+'/homelab.db');
    assert.deepEqual(b.prepare('SELECT user,value FROM kv').all(),[{user:'u',value:app==='finans'?'b':'a'}]);
    assert.throws(()=>b.prepare('SELECT * FROM sessions'));
    assert.equal(r.fh_app_codes,undefined);
    assert.equal(r.fh_transactions,app==='finans'?1:undefined);
    b.close();
  }
});
test('Gamle adresser flyttes uten å videresende POST eller spørringsdata', async()=>{
  const a = new Hono();
  a.use('*',tjenesteRuter('',{finans:'https://f.example'}));
  assert.equal((await a.request('/finans/?kode=x')).headers.get('location'),'https://f.example/finans/');
  assert.equal((await a.request('/finans/lab?next=https://other.example')).headers.get('location'),'https://f.example/finans/lab');
  assert.equal((await a.request('/finans/api/test',{method:'POST'})).status,410);
  const b = new Hono();
  b.use('*',tjenesteRuter('kalender'));
  b.get('*',c=>c.text('ok'));
  assert.equal((await b.request('/finans/api/test')).status,404);
  assert.equal((await b.request('/api/kalender/events')).status,200);
});
test('Kalender slipper gjennom oppstartsdata uten å åpne resten av Lab', async()=>{
  const a = new Hono();
  a.use('*',tjenesteRuter('kalender'));
  a.get('*',c=>c.text('ok'));
  for(const path of ['/api/discovery','/api/state','/api/ui','/api/auth/skjold/start','/api/auth/skjold/callback'])
    assert.equal((await a.request(path)).status,200);
  assert.equal((await a.request('/api/discovery',{method:'POST'})).status,404);
  assert.equal((await a.request('/api/states')).status,404);
});

test('Delt Lab viser bare valgte tjenester som brukeren har tilgang til', async()=>{
  const {labMeny} = await import('../server/tjenester.js');
  const moduler = ['oversikt','rom','familie','mat','reise','nyheter','skjold','gjoremal','sporing','finans','kalender','bibel','media'].map(id=>({id}));
  const liste = {moduler,grupper:[]};
  assert.equal(labMeny(liste,{}),liste);
  const delt = {kalender:'https://k.example',finans:'https://f.example'};
  const m = labMeny(liste,delt);
  assert.deepEqual(m.toppmeny,['oversikt','skjold','nyheter','media','bibel','sporing','gjoremal','kalender','finans']);
  assert.deepEqual(m.bunnmeny,['oversikt','kalender','finans']);
  assert.equal(m.moduler.find(x=>x.id==='bibel').rute,'#/bibel');
  assert.deepEqual(labMeny({...liste,moduler:moduler.slice(0,-2)},delt).toppmeny,['oversikt','skjold','nyheter','sporing','gjoremal','kalender','finans']);
});

test('Ingen gamle faner før menyen er lastet', async()=>{
  const {labSkall} = await import('../server/tjenester.js');
  const {readFileSync} = await import('node:fs');
  const side = readFileSync(new URL('../public/app.html',import.meta.url),'utf8');
  assert.equal(labSkall(side,{}),side);
  const html = labSkall(side,{kalender:'https://k.example',finans:'https://f.example'});
  assert.doesNotMatch(html,/data-r="(rom|familie|studie|reise)"/);
  assert.match(html,/Til Oversikt/);
  assert.match(html,/class="bottomnav"/);
});

test('Cloud bruker appens egen returadresse, også når gammel tunnel har en sti', async t=>{
  const {puls,returer} = await import('../deploy/tjenester/cloud.mjs');
  const o = {rolle:'kalender', origin:'http://localhost:3010', issuer:'https://cloud.example.org',
    offentlig:'https://kalender.example.org', serverId:'id',serverSecret:'test',
    remote:{enabled:true,url:'https://kalender.example.org/kalender/',tunnel_token:'demo'}};
  assert.deepEqual(returer(o),[o.origin,o.offentlig].map(a=>a+'/api/auth/skjold/callback'));
  assert.throws(()=>returer({...o,offentlig:'https://annen.example.org'}));
  let status = 200;
  t.mock.method(globalThis,'fetch', async (u,opts)=>{
    assert.equal(u,o.issuer+'/api/cloud/servers/id');
    assert.deepEqual(JSON.parse(opts.body).redirect_uris,returer(o));
    return new Response('',{status});
  });
  const tunnel = t.mock.fn();
  await puls(o,tunnel);
  assert.deepEqual(tunnel.mock.calls[0].arguments,['kalender','demo']);
  status=401;
  await assert.rejects(puls(o,tunnel));
  assert.deepEqual(tunnel.mock.calls[1].arguments,['kalender',null]);
});

test('Finans-appen kan finne egen server uten å åpne Kalender', async()=>{
  const a = new Hono();
  a.use('*',tjenesteRuter('finans'));
  a.get('*',c=>c.text('ok'));
  assert.equal((await a.request('/api/discovery')).status,200);
  assert.equal((await a.request('/api/kalender/events')).status,404);
});

test('Delt Lab beholder Chat med opprinnelig adresse og tilgang', async () => {
  const { labMeny } = await import('../server/tjenester.js');
  const { readFileSync } = await import('node:fs');
  const liste = JSON.parse(readFileSync(new URL('../shared/schemas/moduler.json', import.meta.url)));
  const delt = { kalender: 'https://k.example', finans: 'https://f.example' };
  const m = labMeny(liste, delt);
  assert.equal(m.moduler.find(x => x.id === 'chat')?.rute, '#/chat');
  assert.equal(m.toppmeny.at(-1), 'chat');
  assert.equal(m.toppmeny[0], 'oversikt');
  assert.ok(!labMeny({...liste, moduler: liste.moduler.filter(x => x.id !== 'chat')}, delt).toppmeny.includes('chat'));
});
