import test from 'node:test';
import assert from 'node:assert/strict';
import {browse,lanFetch} from './demo.mjs';

const les=async (id,path,body)=>(await lanFetch('http://'+id+'.example.org:8765/api/'+path,{body:JSON.stringify(body)})).json();
test('rom, samme nett og en spiller som ikke er satt opp',async()=>{
  assert.equal((await browse()).length,4);
  assert.equal((await les('core','settings')).settings.setupDone,false);
  assert.equal((await les('touch','status')).product,'touch');
});
test('volum og innstillinger holdes adskilt og respekterer maksvolum',async()=>{
  await les('s1','settings',{vmax:3});
  await les('s1','volume',{volume:80});
  assert.equal((await les('s1','status')).volume,70);
  assert.equal((await les('touch','status')).volume,24);
});
test('ingen virkelige nettverkskall til adressen du taster',async()=>{
  const svar=await lanFetch('https://example.org/api/status');
  assert.equal((await svar.json()).product,'core');
});
test('to soner kan slås sammen og deles uten å endre volumet i rommene', async () => {
  const synk = async (id, mål) => {
    const body = JSON.stringify({params:[id,['sync',mål]]});
    const res = await lanFetch('http://musikk.example.org/jsonrpc.js',{body});
    return (await res.json()).result.syncgroups_loop.map(g => g.sync_members);
  };
  assert.deepEqual(await synk('node','core'), ['s1,touch','node,core']);
  await synk('node','-');
  await synk('s1','node');
  assert.deepEqual(await synk('s1','core'), ['s1,touch,node,core']);
  await les('s1','transport',{action:'playpause'});
  assert.equal((await les('core','status')).playing,false);
  assert.equal((await les('node','status')).volume,19);
  await synk('core','-');
  assert.deepEqual(await synk('node','-'), ['s1,touch']);
});
test('kabel og lokal prøvekode påvirker bare valgt enhet', async () => {
  assert.equal((await les('core','oppsett')).ethernet.state, 'connected');
  assert.equal((await les('core','sky',{kode:'FEIL00'})).koblet, false);
  assert.equal((await les('core','sky',{kode:'DEMO01'})).koblet, true);
  assert.equal((await les('core','sky')).stedNavn, 'Prøvehjem');
  assert.equal((await les('s1','sky')).koblet, false);
});
test('prøveoppdateringen viser fremdrift og ny versjon bare på valgt spiller', async () => {
  const sjekk = async method => (await lanFetch('http://core.example.org/api/update',{method})).json();
  assert.equal((await sjekk('GET')).available, true);
  assert.equal((await sjekk('POST')).running, true);
  assert.equal((await sjekk('GET')).running, true);
  const klar = await sjekk('GET');
  assert.equal(klar.available, false);
  assert.equal(klar.current, klar.latest);
  assert.equal((await les('s1','update')).available, true);
});

test('hytteradioen gjengir Lyrion pause, fortsett, spoling og volum',async()=>{
  const send=async (...cmd)=>(await (await lanFetch('http://lyrion.local:9000/jsonrpc.js',
    {body:JSON.stringify({params:['radio-demo',cmd]})})).json()).result;
  assert.equal((await send('pause',1)).mode,'pause');
  assert.equal((await send('pause',0)).mode,'play');
  assert.equal((await send('time',19)).time,19);
  assert.equal((await send('mixer','volume',0))['mixer volume'],0);
  await send('mixer','volume',32);
  await send('time',60);
});
