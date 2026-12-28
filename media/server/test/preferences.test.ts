// Avspillingsvalg i brukerens innstillinger: «Hopp over» (intro, sammendrag, rulletekst, reklame), «Er du fortsatt
// der?» og «Spol tilbake når du fortsetter» – standardverdier, sjekk av verdier og flytting av «autoSkipIntro».
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-prefs-'));

let app: FastifyInstance;
let token = '';
let adminToken = '';
let userId = '';
let db: typeof import('../src/db.js');
let prefs: typeof import('../src/preferences.js');

const req = async (method: string, url: string, body?: unknown, as = token) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: { authorization: `Bearer ${as}` } });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};

before(async () => {
  db = await import('../src/db.js');
  prefs = await import('../src/preferences.js');
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  userId = createUser('kari', 'passord', false);
  token = issueToken(userId, 'Chrome', 'web');
  adminToken = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
  const t = '2026-01-01T00:00:00Z';
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lt', 'TV-opptak', 'movies', '[]', ?)", t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, added_at, updated_at) VALUES ('rec', 'lt', 'movie', 'Opptak', 'opptak', ?, ?)", t, t);
  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (!u) throw new HttpError(401, 'Ikke innlogget');
    r.user = u;
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register((await import('../src/routes/auth.js')).default);
  await app.register((await import('../src/routes/playback.js')).default);
  await app.register((await import('../src/routes/subtitles.js')).default);
  await app.register((await import('../src/routes/devicesLive.js')).default);
  await app.register((await import('../src/admin/automation.js')).automationRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
});

test('standardverdier: spør om intro/sammendrag/rulletekst/reklame, spør etter 3 episoder, spol 5 s tilbake', () => {
  const p = prefs.readPreferences({});
  assert.equal(p.skipIntro, 'ask');
  assert.equal(p.skipRecap, 'ask');
  assert.equal(p.skipCredits, 'ask');
  assert.equal(p.skipCommercials, 'ask');
  assert.equal(p.stillWatchingAfter, 3);
  assert.equal(p.resumeRewind, 5);
  assert.equal(p.autoSkipIntro, false);
  assert.equal(p.autoPlayNext, true);
  assert.deepEqual(prefs.readPreferences(null), p);
});

test('den gamle «Hopp over intro automatisk» flyttes til intro og sammendrag', () => {
  const p = prefs.readPreferences({ autoSkipIntro: true });
  assert.equal(p.skipIntro, 'auto');
  assert.equal(p.skipRecap, 'auto');
  assert.equal(p.skipCredits, 'ask');
  assert.equal(p.autoSkipIntro, true);
  // de nye nøklene vinner over den gamle bryteren
  const q = prefs.readPreferences({ autoSkipIntro: true, skipIntro: 'off', skipRecap: 'ask' });
  assert.equal(q.skipIntro, 'off');
  assert.equal(q.skipRecap, 'ask');
  assert.equal(q.autoSkipIntro, false);
});

test('ugyldige lagrede verdier blir standard', () => {
  const p = prefs.readPreferences({ skipIntro: 'ja', stillWatchingAfter: 7, resumeRewind: '10', skipCommercials: null });
  assert.equal(p.skipIntro, 'ask');
  assert.equal(p.stillWatchingAfter, 3);
  assert.equal(p.resumeRewind, 5);
  assert.equal(p.skipCommercials, 'ask');
});

test('/api/me har de nye nøklene, også for en eldre bruker med autoSkipIntro lagret', async () => {
  db.run('UPDATE users SET preferences = ? WHERE id = ?', JSON.stringify({ autoSkipIntro: true, autoPlayNext: false }), userId);
  const me = await req('GET', '/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.preferences.skipIntro, 'auto');
  assert.equal(me.body.preferences.skipRecap, 'auto');
  assert.equal(me.body.preferences.autoSkipIntro, true);
  assert.equal(me.body.preferences.autoPlayNext, false);
  assert.equal(me.body.preferences.resumeRewind, 5);
});

test('PATCH lagrer gyldige verdier og avviser ugyldige med norsk melding', async () => {
  const ok = await req('PATCH', '/api/me/preferences', { skipIntro: 'off', skipCredits: 'auto', skipCommercials: 'auto', stillWatchingAfter: 0, resumeRewind: 30, ukjent: 1 });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.preferences.skipIntro, 'off');
  assert.equal(ok.body.preferences.skipRecap, 'auto'); // urørt (flyttet fra autoSkipIntro)
  assert.equal(ok.body.preferences.skipCredits, 'auto');
  assert.equal(ok.body.preferences.skipCommercials, 'auto');
  assert.equal(ok.body.preferences.stillWatchingAfter, 0);
  assert.equal(ok.body.preferences.resumeRewind, 30);
  assert.equal(ok.body.preferences.autoSkipIntro, false);
  assert.equal('ukjent' in ok.body.preferences, false);

  for (const bad of [{ skipIntro: 'alltid' }, { skipCredits: true }, { stillWatchingAfter: 6 }, { stillWatchingAfter: '3' }, { resumeRewind: 7 }, { autoSkipIntro: 'ja' }]) {
    const r = await req('PATCH', '/api/me/preferences', bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.match(r.body.error, /Ugyldig verdi|må være/);
  }
  // ingenting ble endret av de avviste forsøkene
  const me = await req('GET', '/api/me');
  assert.equal(me.body.preferences.skipCredits, 'auto');
  assert.equal(me.body.preferences.stillWatchingAfter, 0);
});

test('eldre klienter som sender autoSkipIntro styrer intro og sammendrag', async () => {
  let r = await req('PATCH', '/api/me/preferences', { autoSkipIntro: true });
  assert.equal(r.body.preferences.skipIntro, 'auto');
  assert.equal(r.body.preferences.skipRecap, 'auto');
  r = await req('PATCH', '/api/me/preferences', { autoSkipIntro: false });
  assert.equal(r.body.preferences.skipIntro, 'ask');
  assert.equal(r.body.preferences.skipRecap, 'ask');
  await req('PATCH', '/api/me/preferences', { skipIntro: 'off' });
  r = await req('PATCH', '/api/me/preferences', { autoSkipIntro: false });
  assert.equal(r.body.preferences.skipIntro, 'off'); // «Av» blir stående
  r = await req('PATCH', '/api/me/preferences', { autoSkipIntro: true, skipIntro: 'ask' });
  assert.equal(r.body.preferences.skipIntro, 'ask'); // den nye nøkkelen vinner
  assert.equal(r.body.preferences.skipRecap, 'auto');
});

test('nye brukere får de nye standardverdiene lagret', async () => {
  const { createUser } = await import('../src/auth.js');
  const id = createUser('nora', 'passord', false);
  const stored = JSON.parse(db.get<{ preferences: string }>('SELECT preferences FROM users WHERE id = ?', id)!.preferences);
  assert.equal(stored.skipIntro, 'ask');
  assert.equal(stored.stillWatchingAfter, 3);
  assert.equal(stored.resumeRewind, 5);
});

test('reklamepauser kan lagres som segmenter (flere per tittel)', async () => {
  const segments = [
    { type: 'intro', start: 0, end: 30 },
    { type: 'commercial', start: 600, end: 780 },
    { type: 'commercial', start: 1500, end: 1680 },
    { type: 'ukjent', start: 10, end: 20 },
  ];
  const r = await req('PUT', '/api/items/rec/segments', { segments }, adminToken);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.map((s: any) => s.type), ['intro', 'commercial', 'commercial']);
});

test('sidepanelet: bibliotek som er tatt ut og rekkefølgen lagres per bruker', async () => {
  const before = await req('GET', '/api/me');
  assert.deepEqual(before.body.preferences.sidebarHidden, []);
  assert.deepEqual(before.body.preferences.sidebarOrder, []);
  const ok = await req('PATCH', '/api/me/preferences', { sidebarHidden: ['lt'], sidebarOrder: ['ls', 'lm'] });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.preferences.sidebarHidden, ['lt']);
  assert.deepEqual(ok.body.preferences.sidebarOrder, ['ls', 'lm']);
  for (const bad of [{ sidebarHidden: 'lt' }, { sidebarOrder: ['a', 'a'] }, { sidebarHidden: [1] }]) {
    const r = await req('PATCH', '/api/me/preferences', bad);
    assert.equal(r.status, 400);
    assert.match(r.body.error, /Ugyldig verdi for sidebar/);
  }
  // en annen bruker påvirkes ikke
  const other = await req('GET', '/api/me', undefined, adminToken);
  assert.deepEqual(other.body.preferences.sidebarHidden, []);
  // ugyldige lagrede verdier leses som tomme lister
  assert.deepEqual(prefs.readPreferences({ sidebarHidden: 'x', sidebarOrder: null }).sidebarHidden, []);
});

test('Smarte søk følger bare egen bruker', async()=>{
  const url='/api/me/preferences';
  assert.equal((await req('PATCH',url,{favoriteChannels:['one']})).status,200);
  assert.deepEqual((await req('GET','/api/me')).body.preferences.favoriteChannels,['one']);
  assert.deepEqual((await req('GET','/api/me',undefined,adminToken)).body.preferences.favoriteChannels,[]);
  assert.equal((await req('PATCH',url,{favoriteChannels:[1]})).status,400);
  assert.equal((await req('GET','/api/admin/transcription')).status,403);
  assert.equal((await req('PATCH',url,{smartLists:['Actionfilmer fra 90-tallet']})).status,200);
  assert.deepEqual((await req('GET','/api/me')).body.preferences.smartLists,['Actionfilmer fra 90-tallet']);
  assert.deepEqual((await req('GET','/api/me',undefined,adminToken)).body.preferences.smartLists,[]);
  assert.equal((await req('PATCH',url,{smartLists:['x'.repeat(181)]})).status,400);
});
test('Nattjobb er frivillig og krever admin og samsvar med hele filmen',async()=>{
  const {exact}=await import('../src/subtitles/night.js');
  const hit={id:'1',language:'nor',hashMatch:true,forced:false,provider:'jellyfin',release:'Film',fileName:'a.srt',downloads:2,rating:6,hearingImpaired:false,fps:null};
  assert.equal(exact([{...hit,hashMatch:false},{...hit,forced:true},{...hit,language:'eng'}],'nor'),undefined);
  assert.equal(exact([hit,{...hit,rating:9,id:'2'}],'nor')?.id,'2');
  const url='/api/admin/subtitle-night';
  const plan={enabled:true,language:'nor'};
  assert.equal((await req('PUT',url,plan)).status,403);
  assert.equal((await req('GET',url,undefined,adminToken)).body.enabled,false);
  assert.equal((await req('PUT',url,plan,adminToken)).body.enabled,true);
  assert.equal((await req('PUT',url,{...plan,enabled:false},adminToken)).body.enabled,false);
});

test('Flytting er privat og pauser først når mottakeren spiller riktig film',async()=>{
 const route='/api/me/remote',source='aaaaaaaaaaaaaaaa',target='bbbbbbbbbbbbbbbb'
 const state={id:source,itemId:'rec',title:'Opptak',name:'Mac',position:31.5,paused:false}
 const other={...state,id:target,itemId:'',paused:true}
 const pulse=async(v:typeof state)=>(await req('POST',route,v)).body
 await pulse(state)
 assert.equal((await pulse(other)).devices.length,2)
 const move={target,action:'move',source}
 assert.equal((await req('POST',route+'/control',move,adminToken)).status,404)
 assert.equal((await req('POST',route+'/control',move)).status,200)
 assert.deepEqual((await pulse(other)).command,{action:'open',itemId:'rec',position:31.5})
 assert.equal((await pulse(state)).command,null)
 await pulse({...state,id:target})
 assert.equal((await pulse(state)).command.action,'pause')
 assert.equal((await pulse(state)).command,null)
 assert.equal((await req('POST',route+'/control',{target,action:'seek',position:-1})).status,400)
})
test('Seriepreferanse følger bruker, språk og type',async()=>{
 const {seriesTrack}=await import('../src/subtitles/series.js')
 const pick={series:'ser1',language:'nor',forced:false,hearingImpaired:true}
 const list=[{language:'nor',forced:0,hearing_impaired:0},{language:'nor',forced:0,hearing_impaired:1}]
 assert.equal((await req('PUT','/api/me/series-subtitles',pick)).status,200)
 assert.equal(seriesTrack(userId,'ser1',list),list[1])
 assert.equal(seriesTrack(userId,'ser2',list),null)
 assert.equal((await req('PUT','/api/me/series-subtitles',{...pick,language:''})).status,200)
 assert.equal(seriesTrack(userId,'ser1',list),null)
})
test('Analyse, import og vedlikehold er for administratorer',async()=>{
 assert.equal((await req('POST','/api/subtitles/demo/analyze',{})).status,403)
 assert.equal((await req('GET','/api/admin/automation')).status,403)
 assert.equal((await req('PUT','/api/admin/automation',{})).status,403)
 assert.equal((await req('PUT','/api/admin/automation',{inspect:true},adminToken)).status,400)
})
test('Tekstanalysen varsler om språk, raske linjer og kampanjelenker',async()=>{
 const {analyze}=await import('../src/subtitles/analysis.js')
 const r=analyze(['I know that you have the time and this is what we can do with your help','www.opensubtitles.org','Vi har en vanlig replikk.'].map((text,index)=>({text,index,start:index,end:index+1})),'nor')
 assert.equal(r.language,'eng')
 assert.equal(r.mismatch,true)
 assert.deepEqual(r.ads,[1])
 assert.ok(r.score<100)
})
test('Lydsynk finner kjent to sekunders avvik og avstår ved stillhet',async()=>{
 const {alignment}=await import('../src/subtitles/analysis.js')
 const cues=[20,25,33,37,49,64,66,73,82,95].map((start,index)=>({text:'Hei',index,start,end:start+1.5}))
 const audio=Array(1200).fill(0)
 assert.equal(alignment(cues,audio),null)
 for(const c of cues)audio.fill(5,c.start*10+20,c.end*10+20)
 assert.equal(alignment(cues,audio),2000)
})
test('GPU-statistikk tåler manglende temperatur og flere kort',async()=>{
 const {parseNvidia}=await import('../src/admin/automation.js')
 assert.deepEqual(parseNvidia('A, 31, 55\nB, 0, N/A'),[{name:'A',load:31,temp:55},{name:'B',load:0,temp:null}])
})
test('Bildekopi har egne filer og følger rotasjonen',async()=>{
 const {copyPosters}=await import('../src/admin/automation.js')
 const {paths}=await import('../src/config.js')
 const {rotateBackups}=await import('../src/admin/maintenance.js')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'skjold-images-'))
 const src=path.join(paths.images,'aa')
 fs.mkdirSync(src,{recursive:true})
 fs.writeFileSync(path.join(src,'aabb'),'bilde')
 const file=path.join(dir,'skjold-20261201-000000.db')
 fs.writeFileSync(file,'')
 assert.equal(await copyPosters(file),1)
 assert.equal(fs.readFileSync(file+'.images/aa/aabb','utf8'),'bilde')
 fs.writeFileSync(path.join(dir,'skjold-20261202-000000.db'),'')
 rotateBackups(dir,1)
 assert.ok(!fs.existsSync(file+'.images'))
 assert.ok(fs.existsSync(path.join(src,'aabb')))
 fs.rmSync(dir,{recursive:true})
})
