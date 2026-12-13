// «Uten hjem», kobl-ny og flytting av enheter (docs/HJEM-FAMILIE-KONTRAKT.md, del 1–3).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, FalskEnhet, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });

const EIER = "uten@test.no";

/** Kobl en falsk enhet med en kode fra kobl-ny (som appen gir til enheten). */
async function koblMedKode(enhet, kode) {
  const r = await mf.dispatchFetch(B + "/enhet/kobl", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kode, id: enhet.id, navn: "Enhet " + enhet.id, produkt: "core" }),
  });
  const svar = await r.json();
  assert.equal(r.status, 200, JSON.stringify(svar));
  enhet.noekkel = svar.noekkel;
  return svar;
}

test("kobl-ny uten sted: enheten havner i «Uten hjem», som vises bare når det har enheter", async () => {
  const tom = await api(mf, "GET", "/api/hjem/steder", EIER);
  assert.equal(tom.status, 200);
  assert.equal(tom.data.length, 0);

  const k = await api(mf, "POST", "/api/hjem/kobl-ny", EIER, {});
  assert.equal(k.status, 201);
  assert.match(k.data.kode, /^[A-Z0-9]{6}$/);
  assert.equal(k.data.egen, true);
  assert.equal(k.data.stedNavn, "Uten hjem");
  assert.match(k.data.sted, /^st_/);
  assert.ok(k.data.utloper);

  // stedet finnes nå, men er tomt: ikke med i lista
  assert.equal((await api(mf, "GET", "/api/hjem/steder", EIER)).data.length, 0);
  const u0 = await api(mf, "GET", "/api/hjem/uten-hjem", EIER);
  assert.equal(u0.status, 200);
  assert.equal(u0.data.id, k.data.sted);
  assert.deepEqual(u0.data.enheter, []);

  const e = new FalskEnhet(mf, "uh-1");
  const svar = await koblMedKode(e, k.data.kode);
  assert.equal(svar.sted, k.data.sted);

  const l = await api(mf, "GET", "/api/hjem/steder", EIER);
  assert.equal(l.data.length, 1);
  assert.equal(l.data[0].egen, true);
  assert.equal(l.data[0].familie, false);
  assert.equal(l.data[0].enheter, 1);
  assert.equal(l.data[0].autoLegg, false);

  const u = await api(mf, "GET", "/api/hjem/uten-hjem", EIER);
  assert.equal(u.data.enheter.length, 1);
  const x = u.data.enheter[0];
  assert.deepEqual([x.id, x.navn, x.produkt, x.online], ["uh-1", "Enhet uh-1", "core", false]);
  assert.ok(x.lagtTil > 0);

  // samme sted neste gang (også med sted: "uten-hjem")
  const k2 = await api(mf, "POST", "/api/hjem/kobl-ny", EIER, { sted: "uten-hjem" });
  assert.equal(k2.data.sted, k.data.sted);
});

test("«Uten hjem» kan ikke deles, slettes eller gis nytt navn", async () => {
  const id = (await api(mf, "GET", "/api/hjem/uten-hjem", EIER)).data.id;
  assert.equal((await api(mf, "PATCH", `/api/hjem/steder/${id}`, EIER, { navn: "Nytt" })).status, 400);
  assert.equal((await api(mf, "PATCH", `/api/hjem/steder/${id}`, EIER, { autoLegg: true })).status, 400);
  assert.equal((await api(mf, "DELETE", `/api/hjem/steder/${id}`, EIER)).status, 400);
  assert.equal((await api(mf, "POST", `/api/hjem/steder/${id}/medlemmer`, EIER, { epost: "noen@test.no" })).status, 400);
  assert.equal((await api(mf, "POST", `/api/hjem/steder/${id}/eier`, EIER, { epost: "noen@test.no" })).status, 400);
  // andre kontoer ser det ikke
  assert.equal((await api(mf, "GET", `/api/hjem/steder/${id}/enheter`, "fremmed@test.no")).status, 403);
});

test("kobl-ny til et vanlig hjem krever medlemskap", async () => {
  const hytta = (await api(mf, "POST", "/api/hjem/steder", EIER, { navn: "Hytta" })).data.id;
  const k = await api(mf, "POST", "/api/hjem/kobl-ny", EIER, { sted: hytta });
  assert.equal(k.status, 201);
  assert.equal(k.data.egen, false);
  assert.equal(k.data.stedNavn, "Hytta");
  assert.equal((await api(mf, "POST", "/api/hjem/kobl-ny", "fremmed@test.no", { sted: hytta })).status, 403);
});

test("flytt: enhet på nett får «flytt» med kode og kobler seg til målet; av nett gir 409", async () => {
  const uten = (await api(mf, "GET", "/api/hjem/uten-hjem", EIER)).data.id;
  const hytta = (await api(mf, "GET", "/api/hjem/steder", EIER)).data.find((s) => s.navn === "Hytta").id;
  const e = new FalskEnhet(mf, "uh-1");
  // ny nøkkel til uh-1 (fra første test) via en ny kode i «Uten hjem»
  await koblMedKode(e, (await api(mf, "POST", "/api/hjem/kobl-ny", EIER, {})).data.kode);

  // av nett
  const av = await api(mf, "POST", `/api/hjem/steder/${uten}/enheter/uh-1/flytt`, EIER, { til: hytta });
  assert.equal(av.status, 409);

  // fremmede og ukjente mål
  assert.equal((await api(mf, "POST", `/api/hjem/steder/${uten}/enheter/uh-1/flytt`, "fremmed@test.no", { til: hytta })).status, 403);
  const annen = (await api(mf, "POST", "/api/hjem/steder", "fremmed@test.no", { navn: "Annet" })).data.id;
  assert.equal((await api(mf, "POST", `/api/hjem/steder/${uten}/enheter/uh-1/flytt`, EIER, { til: annen })).status, 403);

  await e.koblTil();
  await e.ventRolle("uh-1");
  const r = await api(mf, "POST", `/api/hjem/steder/${uten}/enheter/uh-1/flytt`, EIER, { til: hytta });
  assert.equal(r.status, 202, JSON.stringify(r.data));
  assert.deepEqual(r.data, { ok: true, til: hytta, tilNavn: "Hytta" });
  const m = await e.vent((x) => x.t === "flytt");
  assert.equal(m.stedNavn, "Hytta");
  assert.match(m.kode, /^[A-Z0-9]{6}$/);

  // kildestedet har fjernet enheten: «Uten hjem» er tomt og borte fra lista
  assert.deepEqual((await api(mf, "GET", "/api/hjem/uten-hjem", EIER)).data.enheter, []);
  assert.ok(!(await api(mf, "GET", "/api/hjem/steder", EIER)).data.some((s) => s.egen));

  // enheten kobler seg til målet med koden
  const svar = await koblMedKode(e, m.kode);
  assert.equal(svar.sted, hytta);
  assert.equal(svar.stedNavn, "Hytta");
  const liste = await api(mf, "GET", `/api/hjem/steder/${hytta}/enheter`, EIER);
  assert.deepEqual(liste.data.map((x) => x.id), ["uh-1"]);

  // og tilbake til «Uten hjem»
  const ny = new FalskEnhet(mf, "uh-1");
  ny.noekkel = svar.noekkel;
  await ny.koblTil();
  await ny.ventRolle("uh-1");
  const t = await api(mf, "POST", `/api/hjem/steder/${hytta}/enheter/uh-1/flytt`, EIER, { til: "uten-hjem" });
  assert.equal(t.status, 202);
  assert.equal(t.data.til, uten);
  assert.equal(t.data.tilNavn, "Uten hjem");
  const m2 = await ny.vent((x) => x.t === "flytt");
  assert.equal(m2.stedNavn, "Uten hjem");
  try { ny.lukk(); } catch {}
  try { e.lukk(); } catch {}
});
