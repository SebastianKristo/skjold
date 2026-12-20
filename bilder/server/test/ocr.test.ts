import { it, expect } from 'vitest';
import { lesOrd } from '../src/ocr.js';
import { makeApp, setupAdmin } from './helpers.js';
import sharp from 'sharp';

it('markerer tekst på riktig sted etter rotasjon og fjerner usikre treff', () => {
  const tsv = ['1 1 0 0 0 0 0 0 100 200 -1','5 1 1 1 1 1 10 40 30 10 96 blåbær','5 1 1 1 1 2 20 20 20 10 4 feil'].join('\n').replaceAll(' ','\t');
  expect(lesOrd(tsv,0)).toMatchObject([{tekst:'blåbær',x:0.1,y:0.2,w:0.3,h:0.05}]);
  expect(lesOrd(tsv,90)[0].y).toBeCloseTo(0.6);
  expect(lesOrd(tsv,270)[0].x).toBeCloseTo(0.75);
  expect(lesOrd(tsv,180)[0].x).toBeCloseTo(0.6);
});

it('tekst kan søkes opp av eieren og følger tilgangen til bildet', async () => {
  const t=await makeApp();
  try {
    await setupAdmin(t);
    const jpg=await sharp({create:{width:120,height:100,channels:3,background:'white'}}).jpeg().toBuffer();
    const {id}=(await t.upload(jpg,'test.jpg')).json;
    await t.ctx.sql.query("INSERT INTO asset_ocr (asset_id,tekst,ord) VALUES ($1,$2,'[]')",[id,'Postnummer\n75234']);
    const url='/api/assets/'+id+'/ocr';
    const sok='/api/search?q=postnummer%2075234';
    expect((await t.api('GET',url)).json.tekst).toContain('75234');
    expect((await t.api('GET',sok)).json.map((a:{id:string})=>a.id)).toEqual([id]);
    await t.api('POST','/api/admin/users',{email:'test@eksempel.no',name:'Test',password:'test-passord'});
    const token=(await t.api('POST','/api/auth/login',{email:'test@eksempel.no',password:'test-passord'},'')).json.token;
    expect((await t.api('GET',url,undefined,token)).status).toBe(404);
    expect((await t.api('GET',sok,undefined,token)).json).toEqual([]);
  } finally {await t.stop();}
});
