// «Inviter person»: del servere og hjem og lag en engangslenke som logger inn en ny konto.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf, drive, hjem;
before(async () => {
  mf = lagMiniflare();
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "ola@test.no", { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ kind: "skjold-drive", name: "Drive", version: "1.0", redirect_uris: [], remote: { enabled: false }, urls: { remote: "", local: ["http://192.168.1.20:8484"] } }) });
  drive = await r.json();
  hjem = (await api(mf, "POST", "/api/hjem/steder", "ola@test.no", { navn: "Hytta" })).data;
});
after(async () => { await mf.dispose(); });

const brukLenke = async (lenke, hode = {}) => {
  const token = lenke.split("/inviter/")[1];
  const r = await mf.dispatchFetch(B + "/api/inn/invitasjon", { method: "POST", headers: { "content-type": "application/json", origin: B, ...hode }, body: JSON.stringify({ token }) });
  return { r, data: await r.json() };
};

test("inviter: deler server og hjem i ett steg og gir en engangslenke", async () => {
  const r = await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "Kari@Test.no", servere: [{ id: drive.server_id, admin: false }], steder: [hjem.id], melding: "Velkommen!" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.sendt, false); assert.equal(r.data.grunn, "ikke_satt_opp");
  assert.match(r.data.lenke, /\/inviter\/[A-Za-z0-9_-]{43}$/);
  const l = await api(mf, "GET", "/api/hjem/konto/personer", "ola@test.no");
  const kari = l.data.personer.find((x) => x.epost === "kari@test.no");
  assert.ok(kari, JSON.stringify(l.data));
  assert.equal(kari.servere[0].id, drive.server_id); assert.equal(kari.steder[0].id, hjem.id); assert.ok(kari.invitert);

  // Siden viser invitasjonen uten å bruke den opp
  const side = await mf.dispatchFetch(B + new URL(r.data.lenke).pathname);
  assert.equal(side.status, 200); assert.match(await side.text(), /kari@test\.no/);
  const ut = await brukLenke(r.data.lenke);
  assert.equal(ut.r.status, 200, JSON.stringify(ut.data));
  assert.equal(ut.data.inn, undefined); assert.match(ut.data.neste, /invitert=1/);
  const cookies = ut.r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  assert.match(cookies, /__Host-skjold_id=/);
  const meg = await mf.dispatchFetch(B + "/api/hjem/meg", { headers: { cookie: cookies } });
  assert.equal((await meg.json()).epost, "kari@test.no");
  // Kari ser hjemmet
  const s = await mf.dispatchFetch(B + "/api/hjem/steder", { headers: { cookie: cookies } });
  assert.ok((await s.json()).some((x) => x.id === hjem.id));
  // engangs
  const igjen = await brukLenke(r.data.lenke);
  assert.equal(igjen.r.status, 410);
});

test("inviter: en konto som er i bruk får vanlig innlogging, ikke en snarvei", async () => {
  await api(mf, "GET", "/api/hjem/meg", "per@test.no");   // Per har logget inn før
  const r = await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "per@test.no", servere: [{ id: drive.server_id, admin: true }] });
  assert.equal(r.status, 200);
  const ut = await brukLenke(r.data.lenke);
  assert.equal(ut.r.status, 200); assert.equal(ut.data.inn, true);
  assert.equal(ut.r.headers.getSetCookie().length, 0);
});

test("inviter: bare egne servere og hjem, ny lenke erstatter den gamle, og fjern tar alt", async () => {
  const fremmedHjem = (await api(mf, "POST", "/api/hjem/steder", "eva@test.no", { navn: "Evas" })).data;
  assert.equal((await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "x@test.no", steder: [fremmedHjem.id] })).status, 404);
  assert.equal((await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "x@test.no", servere: [{ id: "srv_finnesikke" }] })).status, 404);
  assert.equal((await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "ola@test.no" })).status, 400);
  const a = await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "lise@test.no", steder: [hjem.id] });
  const b = await api(mf, "POST", "/api/hjem/konto/personer/lise%40test.no/invitasjon", "ola@test.no");
  assert.equal(b.status, 200);
  assert.equal((await brukLenke(a.data.lenke)).r.status, 410);
  const d = await api(mf, "DELETE", "/api/hjem/konto/personer/lise%40test.no", "ola@test.no");
  assert.equal(d.status, 200);
  assert.equal((await brukLenke(b.data.lenke)).r.status, 410);
  const l = await api(mf, "GET", "/api/hjem/konto/personer", "ola@test.no");
  assert.ok(!l.data.personer.some((x) => x.epost === "lise@test.no"));
  const s = await api(mf, "GET", "/api/hjem/steder", "lise@test.no");
  assert.ok(!s.data.some((x) => x.id === hjem.id));
});

test("inviter: lenken krever riktig opphav", async () => {
  const r = await mf.dispatchFetch(B + "/api/inn/invitasjon", { method: "POST", headers: { "content-type": "application/json", origin: "https://ond.eksempel.no" }, body: "{}" });
  assert.equal(r.status, 403);
});

test("personer: endre tilgang og lagringsgrense; grensen følger medlemslisten til serveren", async () => {
  const bilder = await (async () => {
    const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", "ola@test.no", { navn: "B" })).data;
    const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
      body: JSON.stringify({ kind: "skjold-bilder", name: "Bilder", version: "1.0", redirect_uris: [], remote: { enabled: false }, urls: { remote: "", local: ["http://192.168.1.20:2283"] } }) });
    return r.json();
  })();
  const medl = async (srv) => {
    const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + srv.server_id + "/members", { headers: { authorization: "Basic " + Buffer.from(srv.server_id + ":" + srv.server_secret).toString("base64") } });
    const j = await r.json(); return Array.isArray(j) ? j : j.members;
  };
  await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "mia@test.no", servere: [{ id: drive.server_id }] });
  assert.ok(!("quota_bytes" in (await medl(drive)).find((x) => x.email === "mia@test.no")));   // ikke styrt fra Cloud
  // for lav grense avvises
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/personer/mia%40test.no", "ola@test.no", { servere: [{ id: drive.server_id, kvote: 1000 }] })).status, 400);
  const GB = 1024 ** 3;
  const r = await api(mf, "PUT", "/api/hjem/konto/personer/mia%40test.no", "ola@test.no", { servere: [{ id: drive.server_id, rolle: "admin", kvote: 50 * GB }, { id: bilder.server_id, kvote: 20 * GB }], steder: [hjem.id] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const md = (await medl(drive)).find((x) => x.email === "mia@test.no"), mb = (await medl(bilder)).find((x) => x.email === "mia@test.no");
  assert.equal(md.role, "admin"); assert.equal(md.quota_bytes, 50 * GB); assert.equal(mb.quota_bytes, 20 * GB);
  assert.ok(!("quota_bytes" in (await medl(drive)).find((x) => x.role === "owner")));
  const l = (await api(mf, "GET", "/api/hjem/konto/personer", "ola@test.no")).data;
  const mia = l.personer.find((x) => x.epost === "mia@test.no");
  assert.equal(mia.servere.length, 2); assert.equal(mia.steder.length, 1);
  assert.ok(l.servere.find((s) => s.id === bilder.server_id).kvote);
  // ingen grense, og Bilder og hjemmet tas bort
  await api(mf, "PUT", "/api/hjem/konto/personer/mia%40test.no", "ola@test.no", { servere: [{ id: drive.server_id, rolle: "member", kvote: null }], steder: [] });
  const md2 = (await medl(drive)).find((x) => x.email === "mia@test.no");
  assert.equal(md2.quota_bytes, null); assert.equal(md2.role, "member");
  assert.ok(!(await medl(bilder)).some((x) => x.email === "mia@test.no"));
  const mia2 = (await api(mf, "GET", "/api/hjem/konto/personer", "ola@test.no")).data.personer.find((x) => x.epost === "mia@test.no");
  assert.equal(mia2.servere.length, 1); assert.equal(mia2.steder.length, 0);
});

test("personer: «Grense i tjenesten» tar bort grensen fra Cloud, og en vipp i tabellen rører den ikke", async () => {
  const GB = 1024 ** 3;
  const medl = async () => {
    const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + drive.server_id + "/members", { headers: { authorization: "Basic " + Buffer.from(drive.server_id + ":" + drive.server_secret).toString("base64") } });
    const j = await r.json(); return (Array.isArray(j) ? j : j.members).find((x) => x.email === "tor@test.no");
  };
  await api(mf, "POST", "/api/hjem/konto/personer", "ola@test.no", { epost: "tor@test.no", servere: [{ id: drive.server_id }] });
  // Tabellen sender bare rolle (uten kvote): ingen grense fra Cloud
  await api(mf, "PUT", "/api/hjem/konto/personer/tor%40test.no", "ola@test.no", { servere: [{ id: drive.server_id, rolle: "member" }] });
  assert.ok(!("quota_bytes" in (await medl())));
  await api(mf, "PUT", "/api/hjem/konto/personer/tor%40test.no", "ola@test.no", { servere: [{ id: drive.server_id, rolle: "member", kvote: 100 * GB }] });
  assert.equal((await medl()).quota_bytes, 100 * GB);
  // en vipp uten kvote beholder grensen
  await api(mf, "PUT", "/api/hjem/konto/personer/tor%40test.no", "ola@test.no", { servere: [{ id: drive.server_id, rolle: "admin" }] });
  assert.equal((await medl()).quota_bytes, 100 * GB);
  await api(mf, "PUT", "/api/hjem/konto/personer/tor%40test.no", "ola@test.no", { servere: [{ id: drive.server_id, rolle: "admin", kvote: "tjeneste" }] });
  assert.ok(!("quota_bytes" in (await medl())));
  const p = (await api(mf, "GET", "/api/hjem/konto/personer", "ola@test.no")).data.personer.find((x) => x.epost === "tor@test.no");
  assert.ok(!("kvote" in p.servere[0]));
});
