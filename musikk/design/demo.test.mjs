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
