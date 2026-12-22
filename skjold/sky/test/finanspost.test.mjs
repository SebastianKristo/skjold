import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const HEMMELIG = "test-okt-hemmelighet";

/** Kontoens OIDC-sub, slik «Logg inn med Skjold» gir den til tjenestene (oidcSub i src/index.js). */
const subFor = (epost) => createHmac("sha256", HEMMELIG).update("oidc-sub|" + epost).digest("base64").replace(/=+$/, "").replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
const CB = "https://lab.eksempel.no/api/me/skjold-konto/callback";
const lab = (navn) => ({ kind: "skjold-lab", name: navn, version: "5.10.0", port: 3000, urls: { remote: "https://lab.eksempel.no", local: ["http://192.168.1.20:3000"] }, redirect_uris: [CB] });
async function kobleLab(epost, instans, navn = "Skjoldlab") {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", epost, { navn: "Lab" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel }, body: JSON.stringify({ ...lab(navn), redirect_uris: [], instance_id: instans }) });
  const d = await r.json();
  assert.equal(r.status,200,d.error_description);
  return { id: d.server_id, client_id: d.oidc?.client_id, auth: "Basic " + Buffer.from(d.server_id + ":" + d.server_secret).toString("base64") };
}
let mf;
before(() => { mf = lagMiniflare({ bindings: { SESSION_SECRET: HEMMELIG } }); });
after(async () => { await mf.dispose(); });

test("Finans krever egen Lab, samtykke, riktig subjekt og gyldig lesernøkkel", async () => {
  const a = "ola@example.org", b = "eva@example.org", sti = "/api/hjem/konto/oppsett";
  const labA = await kobleLab(a, "a".repeat(32)), labB = await kobleLab(b, "b".repeat(32));
  const sub = subFor(a), kinds = ["receipt"], provider = "proton";
  const valg = { server: labA.id, provider, kinds, samtykke: true };
  assert.equal((await api(mf, "POST", sti, b, valg)).status, 403);
  assert.equal((await api(mf, "POST", sti, a, { ...valg, samtykke: false })).status, 400);
  const r = await api(mf, "POST", sti, a, valg);
  assert.equal(r.status, 200);
  const auth = "Bearer " + r.data.kode.split(".")[1];
  const post = async (op, data, authorization, id = labA.id) => {
    const x = await mf.dispatchFetch(B + "/api/cloud/servers/" + id + "/mail/finance/" + op, {
      method:"POST", headers: { authorization, "content-type":"application/json" }, body: JSON.stringify(data)
    });
    return { status: x.status, ...await x.json() };
  };
  const pull = (cursor = null, subject = sub, server = labA) =>
    post("pull", { cursor, kinds, sub: subject, limit: 5 }, server.auth, server.id);
  const inn = data => post("inn", { provider, ...data }, auth);
  assert.equal((await pull(null, subFor(b))).status, 403);
  assert.equal((await pull(null, sub, labB)).status, 403);
  assert.equal((await post("pull", {}, labB.auth)).status, 401);
  assert.equal((await post("inn", {provider}, auth, labB.id)).status, 401);
  assert.equal((await inn({probe:true})).status,200);
  assert.equal((await api(mf, "GET", sti, a)).data.post[0].sist, null);
  const status = await inn({});
  assert.equal(status.status, 200);
  const cursor = status.cursor;
  const eml = Buffer.from("Message-ID: <test@example.org>\r\n\r\n" + "a".repeat(160000)).toString("base64");
  assert.equal((await inn({ kind:"order", eml, cursor })).status, 400);
  const sent = await inn({ kind:"receipt", eml, cursor });
  assert.equal(sent.status, 200);
  assert.equal((await inn({ kind:"receipt", eml, cursor })).status, 409);
  const side = await pull(cursor);
  assert.equal(side.messages[0].eml === eml, true);
  assert.equal((await pull(cursor)).next, side.next);
  assert.equal((await pull("abc")).status, 410);
  assert.equal((await pull(side.next)).messages.length, 0);
  assert.equal((await pull(cursor)).status, 410);
  const liste = (await api(mf, "GET", sti, b)).data;
  assert.deepEqual(liste.post, []);
  assert.deepEqual(liste.servere.map(s => s.id), [labB.id]);
  assert.equal((await api(mf,"DELETE",sti+"?server="+labA.id,a)).status,200);
  assert.equal((await pull()).status,403);
  assert.equal((await inn({})).status,401);
});

test("Selvstendig Finans kontrollerer samtykke uten Lab og uten tilgang til meldinger", async () => {
  const email = "lokal@example.org", path = "/api/hjem/konto/oppsett", server = "srv_lokal";
  const r = await api(mf, "POST", path, email, { server, provider: "proton", kinds: ["receipt"], samtykke: true });
  assert.equal(r.status, 200);
  const headers = { authorization: "Bearer " + r.data.kode.split(".")[1], "x-skjold-provider": "proton" };
  const run = (konto, op="inn") => mf.dispatchFetch(B + "/api/cloud/servers/srv_lokal/mail/finance/" + op,
    { method:"POST", headers:{...headers, "x-skjold-konto":konto}, body:"{}" });
  assert.equal((await run("annen@example.org")).status, 401);
  assert.equal((await run(email,"pull")).status, 401);
  assert.deepEqual((await (await run(email)).json()).kinds, ["receipt"]);
  await api(mf,"DELETE",path+"?server="+server,email);
  assert.equal((await run(email)).status,401);
});
