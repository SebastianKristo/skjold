import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const b64u = (b) => Buffer.from(b).toString("base64url");
const VERIFIER = "en-lang-og-tilfeldig-pkce-verifier-for-sso-testen-1234567890";
const CHALLENGE = b64u(createHash("sha256").update(VERIFIER).digest());
const REDIR = "https://musikk.eksempel.no/api/auth/skjold/callback";
const OLA = "ola@test.no", KARI = "kari@test.no";

let mf, srv;
before(async () => {
  mf = lagMiniflare();
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", OLA, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ kind: "skjold-musikk", name: "Musikk hjemme", version: "1.0", urls: { remote: "https://musikk.eksempel.no", local: ["http://192.168.1.20:7979"] },
      redirect_uris: [REDIR], remote: { enabled: false },
      oidc: { backchannel_logout_uri: "https://musikk.eksempel.no/api/auth/skjold/backchannel", frontchannel_logout_uri: "https://musikk.eksempel.no/api/auth/skjold/frontchannel",
        initiate_login_uri: "https://musikk.eksempel.no/api/auth/skjold/start" } }) });
  assert.equal(r.status, 200);
  srv = await r.json();
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${srv.server_id}/medlemmer`, OLA, { epost: KARI })).status, 200);
});
after(async () => { await mf.dispose(); });

async function hent(sti, { bruker, metode = "GET", kropp, cookie = "", headers = {} } = {}) {
  const h = { ...(bruker ? { "x-skjold-user": bruker } : {}), ...(cookie ? { cookie } : {}), ...headers };
  return mf.dispatchFetch(B + sti, { method: metode, headers: h, body: kropp, redirect: "manual" });
}
const qs = (ekstra = {}) => new URLSearchParams({ response_type: "code", client_id: srv.oidc.client_id, redirect_uri: REDIR, scope: "openid profile email",
  state: "s1", nonce: "n1", code_challenge: CHALLENGE, code_challenge_method: "S256", ...ekstra });
const tilbake = (r) => new URL(r.headers.get("location"));
const tok = async (kode) => (await hent("/oauth/token", { metode: "POST", headers: { "content-type": "application/x-www-form-urlencoded",
  authorization: "Basic " + Buffer.from(srv.oidc.client_id + ":" + srv.oidc.client_secret).toString("base64") },
  kropp: new URLSearchParams({ grant_type: "authorization_code", code: kode, redirect_uri: REDIR, code_verifier: VERIFIER }).toString() })).json();
const del = (t) => t.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url").toString()));

async function login(svar) {
  const r = await hent('/oauth/authorize?' + qs({scope:'openid profile email skjold.oppsett'}), {bruker:KARI});
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Bare logg inn/);
  const felt = Object.fromEntries([...html.matchAll(/name="([^"]+)" value="([^"]*)"/g)].map(([,k,v])=>[k,v.replace(/&amp;/g,'&')]));
  const a = await hent('/oauth/authorize', {bruker:KARI, metode:'POST', cookie:r.headers.get('set-cookie').split(';')[0],
    headers:{origin:B,'content-type':'application/x-www-form-urlencoded'}, kropp:new URLSearchParams({...felt,svar}).toString()});
  assert.equal(a.status,302);
  const [,c] = del((await tok(tilbake(a).searchParams.get('code'))).id_token);
  return {sub:c.sub,ss:createHash('sha256').update(c.sid).digest('base64url').slice(0,22)};
}
const oppsett = kropp => hent('/api/cloud/servers/'+srv.server_id+'/enhetsoppsett',{
  metode:'POST',headers:{authorization:'Basic '+Buffer.from(srv.server_id+':'+srv.server_secret).toString('base64'),'content-type':'application/json'},
  kropp:JSON.stringify(kropp)
});

test('Musikk krever samtykke og kan bare opprette kode for eget hjem i aktiv brukerøkt',async()=>{
  const stille = await hent('/oauth/authorize?' + qs({scope:'openid profile email skjold.oppsett',prompt:'none'}), {bruker:KARI});
  assert.ok(tilbake(stille).searchParams.has('code'));
  const uten = await login('uten-oppsett');
  assert.equal((await oppsett(uten)).status,403);
  const konto = await login('ja');
  assert.equal((await oppsett(uten)).status,403);
  assert.equal((await oppsett({...konto,ss:'x'.repeat(22)})).status,403);
  assert.equal((await oppsett({...konto,sub:'feil'})).status,403);
  const eier = (await api(mf,'POST','/api/hjem/steder',OLA,{navn:'Privat'})).data.id;
  assert.deepEqual((await (await oppsett(konto)).json()).hjem,[{id:'uten-hjem',navn:'Uten hjem'}]);
  const hjem = (await api(mf,'POST','/api/hjem/steder',KARI,{navn:'Hytta'})).data.id;
  assert.deepEqual((await (await oppsett({...konto,epost:OLA})).json()).hjem,[{id:hjem,navn:'Hytta'}]);
  assert.equal((await oppsett({...konto,sted:eier})).status,403);
  assert.match((await (await oppsett({...konto,sted:hjem})).json()).kode,/^[A-Z0-9]{6}$/);
  await api(mf,'DELETE','/api/hjem/konto/apper/samtykke/'+srv.oidc.client_id,KARI);
  assert.equal((await oppsett(konto)).status,403);
});
