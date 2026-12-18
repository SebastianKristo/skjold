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
