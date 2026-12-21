import { test } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";
const eier = "ola@test.no", ny = "ny@test.no", sti = "/api/valhalla/soknader";
const sok = (mf, epost, origin = B) => mf.dispatchFetch(B + "/api/inn/soknad", {method:"POST", headers:{origin,"content-type":"application/json"}, body:JSON.stringify({epost,admin:true})});
test("Søknad gir ingen tilgang før eieren velger rolle og tjenester", async t => {
  const mf = lagMiniflare({bindings:{KONTOSOKNADER:"1", OWNER_EMAILS:eier}});
  t.after(() => mf.dispose());
  const side = await (await mf.dispatchFetch(B+"/inn?soknad=1")).text();
  assert.match(side, /data-start="soknad"/);
  for (const id of ["start", "metode", "meny", "qr", "passord"]) {
    const del = side.split('<div id="' + id + '"')[1].split(/<(?:form|div) id="(?:metode|qr|pf|hjelp|soknad)"/)[0];
    assert.match(del, /Har du ikke konto.*data-side="soknad"/);
  }
  assert.match(side, /Skyv for å sende/);
  assert.match(side, /type="submit" id="sendSoknad"/);
  const meny = side.split('<div id="meny"')[1].split('<div id="qr"')[0];
  assert.doesNotMatch(meny, /Jeg har ikke fått koden|Slik får du nytt passord/);
  const les = async () => (await api(mf,"GET",sti,eier)).data.liste;
  assert.equal((await sok(mf,ny,"https://andre.test")).status,403);
  assert.equal((await sok(mf,ny)).status,200);
  assert.equal((await sok(mf,ny)).status,200);
  assert.equal((await api(mf,"GET","/api/hjem/meg",ny)).status,401);
  const liste = await les();
  assert.equal(liste.length,1);
  const id = liste[0].id;
  const svar = { id, valg:"bruker" };
  assert.equal((await api(mf,"POST",sti,ny,svar)).status,401);
  assert.equal((await api(mf,"POST",sti,eier,{...svar,servere:["ukjent"]})).status,403);
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", eier, { navn:"Test" })).data;
  const server = await (await mf.dispatchFetch(B+"/api/cloud/pair/auto",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+nokkel},body:JSON.stringify({kind:"skjold-drive",name:"Drive",version:"1.0",redirect_uris:[],remote:{enabled:false},urls:{remote:"",local:[]}})})).json();
  const ok = await api(mf,"POST",sti,eier,{...svar,servere:[server.server_id]});
  assert.equal(ok.status,200,JSON.stringify(ok.data));
  assert.equal((await api(mf,"POST",sti,eier,svar)).status,409);
  const token = ok.data.lenke.split("/inviter/")[1];
  const bruk = () => mf.dispatchFetch(B+"/api/inn/invitasjon",{method:"POST",headers:{origin:B,"content-type":"application/json"},body:JSON.stringify({token})});
  assert.ok((await bruk()).headers.get("set-cookie"));
  assert.equal((await bruk()).status,410);
  assert.equal((await api(mf,"GET","/api/hjem/meg",ny)).data.valhalla,false);
  assert.equal((await api(mf,"GET",sti,ny)).status,403);
  assert.deepEqual(await les(),[]);
  await sok(mf,"leder@test.no");
  assert.equal((await api(mf,"POST",sti,eier,{id:(await les())[0].id,valg:"admin"})).status,200);
  await sok(mf,"andre@test.no");
  const andre = (await les())[0].id;
  assert.equal((await api(mf,"POST",sti,"leder@test.no",{id:andre,valg:"admin"})).status,403);
  assert.equal((await api(mf,"POST",sti,"leder@test.no",{id:andre,valg:"avvis"})).status,200);
  assert.equal((await api(mf,"GET","/api/hjem/meg","andre@test.no")).status,401);
});

import {oppsett} from '../egen-installasjon.mjs';
import {readFileSync} from 'node:fs';
test('Selvhosting bruker bare eget domene og krever godkjenning', () => {
  const mal = readFileSync(new URL('../wrangler.toml', import.meta.url),'utf8');
  const {sky,tjenester} = oppsett(mal,'eksempel.no','ola@example.org');
  assert.doesNotMatch(sky+tjenester,/skjold-lab\.com/);
  assert.doesNotMatch(sky,/BEVAR_TIDLIGERE_KONTOER/);
  assert.equal(sky.match(/KONTOSOKNADER/g).length,1);
  assert.match(sky,/KONTOSOKNADER = "1"/);
  assert.match(tjenester,/SKJOLD_CLOUD_URL=https:\/\/hjem.eksempel.no/);
  for (const d of ['http://test.no','test.no/path','-test.no','a.no@b.no','a.no"']) assert.throws(()=>oppsett(mal,d,'a@b.no'));
});

import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test("Overgang viderefører verifiserte kontoer, men ikke sperrede eller bare inviterte", async t => {
  const dir = mkdtempSync(join(tmpdir(), "sky-overgang-"));
  const start = bindings => lagMiniflare({durableObjectsPersist:dir,bindings:{OWNER_EMAILS:eier,...bindings}});
  let mf = start({});
  t.after(async () => { await mf.dispose(); rmSync(dir,{recursive:true,force:true}); });
  const intern = async (sti,data) => {
    const ns = await mf.getDurableObjectNamespace("REGISTER");
    const res = await ns.get(ns.idFromName("register")).fetch("https://do/i/"+sti,{method:"POST",body:JSON.stringify(data)});
    assert.equal(res.status,200);
    return res.json();
  };
  const meg = async e => (await api(mf,"GET","/api/hjem/meg",e)).status;
  const gammel = "gammel@test.no", blokk = "stengt@test.no", inv = "inv@test.no", tilfeldig = "ukjent@test.no";
  for (const e of [gammel,blokk]) assert.equal(await meg(e),200);
  await intern("bruker-sett",{epost:blokk,sperret:true});
  await intern("steder",{steder:[{id:"sted",eier,medlemmer:[inv]}]});
  await intern("bruker",{epost:tilfeldig});
  await mf.dispose();
  mf = start({KONTOSOKNADER:"1",BEVAR_TIDLIGERE_KONTOER:"1"});
  await sok(mf,gammel);
  assert.equal(await meg(gammel),200);
  assert.equal((await intern("bruker-les",{epost:gammel})).admin,false);
  assert.equal(await meg(eier),200);
  for (const e of [blokk,inv,tilfeldig,ny]) assert.equal(await meg(e),401,e);
  await sok(mf,ny);
  assert.deepEqual((await api(mf,"GET",sti,eier)).data.liste.map(x=>x.epost),[ny]);
  assert.equal(await meg(ny),401);
});
