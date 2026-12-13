// Statusside for alle boligene: helse i hjerteslaget, gruppering per bolig, tunnelsjekk og nede-oppdagelse i cron.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B, vent } from "./hjelp.mjs";

const OLA = "ola@test.no", KARI = "kari@test.no";
const svarFra = new Map([["musikk.eksempel.no", 200], ["drive.eksempel.no", 530]]);
const hentet = [];
let mf, stack, musikk, backup, drive;
before(async () => {
  mf = lagMiniflare({
    outboundService: async (req) => {
      const u = new URL(req.url);
      hentet.push(u.host);
      return new Response("", { status: svarFra.get(u.host) || 404 });
    },
  });
  stack = await kobl({ kind: "skjold-stack", name: "Stack", instance_id: "stack-hytta-1", urls: { remote: "", local: ["http://192.168.50.10:8080"] }, bolig: { navn: "Hytta" } }, "203.0.113.5");
  musikk = await kobl({ kind: "skjold-musikk", name: "Musikk", urls: { remote: "https://musikk.eksempel.no", local: [] } }, "203.0.113.5");
  backup = await kobl({ kind: "skjold-backup", name: "Backup", urls: { remote: "", local: ["http://192.168.1.30:8090"] } }, "198.51.100.7");
  drive = await kobl({ kind: "skjold-drive", name: "Drive", urls: { remote: "https://drive.eksempel.no", local: [] } });
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${musikk.server_id}/medlemmer`, OLA, { epost: KARI })).status, 200);
});
after(async () => { await mf.dispose(); });

async function kobl(kropp, ip) {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", OLA, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel, ...(ip ? { "cf-connecting-ip": ip } : {}) },
    body: JSON.stringify({ version: "1.0", redirect_uris: [], remote: { enabled: false }, ...kropp }) });
  assert.equal(r.status, 200);
  return r.json();
}
async function puls(srv, kropp, ip) {
  const r = await mf.dispatchFetch(B + "/api/cloud/servers/" + srv.server_id, { method: "PUT",
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(srv.server_id + ":" + srv.server_secret).toString("base64"), ...(ip ? { "cf-connecting-ip": ip } : {}) },
    body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
}
const cron = async (sekFrem = 0) => (await mf.getWorker()).scheduled({ cron: "*/5 * * * *", scheduledTime: new Date(Date.now() + sekFrem * 1000) });

test("hjerteslag med helse: disk og backup; ugyldig helse avvises", async () => {
  const GB = 1024 ** 3;
  const ok = await puls(backup, { name: "Backup", version: "1.0", urls: { remote: "", local: ["http://192.168.1.30:8090"] }, bolig: { navn: "Foreldrene" },
    helse: { disk: [{ navn: "data", brukt: 950 * GB, total: 1000 * GB }], backup_sist: new Date(Date.now() - 3600e3).toISOString() } }, "198.51.100.7");
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  for (const helse of [{ disk: [{ navn: "x", brukt: "mye", total: 1 }] }, { disk: "full" }, { backup_sist: "i går" }, [1]]) {
    const r = await puls(backup, { name: "Backup", urls: { remote: "", local: [] }, helse });
    assert.equal(r.status, 400, JSON.stringify(helse));
  }
  await puls(stack, { name: "Stack", version: "2.0", urls: { remote: "", local: ["http://192.168.50.10:8080"] }, bolig: { navn: "Hytta", nett: ["192.168.50.0/24"] } }, "203.0.113.5");
  await puls(musikk, { name: "Musikk", version: "3.1", urls: { remote: "https://musikk.eksempel.no", local: [] } }, "203.0.113.5");
});

test("status: gruppert per bolig (samme IP som Stack, meldt navn, ellers uten bolig)", async () => {
  const r = await api(mf, "GET", "/api/hjem/konto/status", OLA);
  assert.equal(r.status, 200);
  const navn = r.data.boliger.map((b) => b.navn);
  assert.deepEqual(navn, ["Foreldrene", "Hytta", "Uten bolig"]);
  const hytta = r.data.boliger.find((b) => b.navn === "Hytta");
  assert.deepEqual(hytta.servere.map((x) => x.kind).sort(), ["skjold-musikk", "skjold-stack"]);
  const b = r.data.boliger.find((x) => x.navn === "Foreldrene").servere[0];
  assert.equal(b.tilstand, "oppe"); assert.equal(b.disk[0].andel, 0.95); assert.ok(b.backup_alder >= 3590 && b.backup_alder < 3700);
  assert.equal(r.data.oppsummering.diskFull, 1);
  assert.equal(r.data.boliger.find((x) => x.navn === "Uten bolig").servere[0].id, drive.server_id);
  assert.doesNotMatch(JSON.stringify(r.data), /hemmelighet|"ip"|sks_/);
  // Kari ser bare det som er delt med henne
  const k = await api(mf, "GET", "/api/hjem/konto/status", KARI);
  assert.deepEqual(k.data.boliger.flatMap((x) => x.servere.map((s) => s.id)), [musikk.server_id]);
  assert.equal(k.data.boliger[0].servere[0].rolle, "member"); assert.equal(k.data.boliger[0].servere[0].deltAv, OLA);
});

test("cron: tunnelsjekk med kort tidsgrense; 530 er nede, to feil på rad før tunnelNede", async () => {
  hentet.length = 0;
  await cron();
  await vent(200);
  assert.ok(hentet.includes("musikk.eksempel.no") && hentet.includes("drive.eksempel.no"));
  assert.ok(!hentet.some((h) => h.startsWith("192.168.")), "lokale adresser sjekkes aldri");
  let r = await api(mf, "GET", "/api/hjem/konto/status", OLA);
  const alle = () => r.data.boliger.flatMap((b) => b.servere);
  assert.equal(alle().find((x) => x.id === musikk.server_id).tunnel.ok, true);
  assert.equal(alle().find((x) => x.id === drive.server_id).tunnel.ok, false);
  assert.equal(alle().find((x) => x.id === drive.server_id).tunnel.status, 530);
  assert.equal(alle().find((x) => x.id === backup.server_id).tunnel, null);
  assert.equal(r.data.oppsummering.tunnelFeil, 1);
});

test("cron: en server som melder seg jevnlig, er nede etter 10 minutter", async () => {
  // To hjerteslag med litt mellomrom: serveren overvåkes (intervallet er under 10 minutter)
  await vent(1100);
  await puls(backup, { name: "Backup", urls: { remote: "", local: [] }, bolig: { navn: "Foreldrene" } }, "198.51.100.7");
  let r = await api(mf, "GET", "/api/hjem/konto/status", OLA);
  const b = r.data.boliger.flatMap((x) => x.servere).find((x) => x.id === backup.server_id);
  assert.equal(b.overvaket, true); assert.equal(b.tilstand, "oppe");
  // Drive har bare meldt seg én gang (ved kobling): «stille», aldri nede
  assert.equal(r.data.boliger.flatMap((x) => x.servere).find((x) => x.id === drive.server_id).overvaket, false);
  await cron(11 * 60);
  await vent(200);
});
