// Familie og enklere deling (docs/HJEM-FAMILIE-KONTRAKT.md, del 4–5).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });

const ANNA = "anna@test.no", BJORN = "bjorn@test.no", CARL = "carl@test.no";
const steder = async (hvem) => (await api(mf, "GET", "/api/hjem/steder", hvem)).data;
const nytt = async (hvem, navn) => (await api(mf, "POST", "/api/hjem/steder", hvem, { navn })).data.id;
const ider = { };

test("inviter: true på medlemmer deler hjemmet og lager invitasjon", async () => {
  ider.hytta = await nytt(ANNA, "Hytta");
  ider.kontor = await nytt(ANNA, "Kontoret");
  ider.leil = await nytt(BJORN, "Leiligheten");
  // Kontoret deles for hånd med Bjørn før familien finnes
  const r = await api(mf, "POST", `/api/hjem/steder/${ider.kontor}/medlemmer`, ANNA, { epost: BJORN, inviter: true });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.medlemmer.includes(BJORN));
  assert.equal(r.data.invitasjon.sendt, false);   // Skjold Post er ikke satt opp i testene
  assert.match(r.data.invitasjon.lenke, /\/inviter\//);
  // uten inviter: som før
  const u = await api(mf, "POST", `/api/hjem/steder/${ider.hytta}/medlemmer`, ANNA, { epost: "dina@test.no" });
  assert.equal(u.status, 200);
  assert.equal(u.data.invitasjon, undefined);
  await api(mf, "DELETE", `/api/hjem/steder/${ider.hytta}/medlemmer/dina@test.no`, ANNA);
  assert.ok((await steder(BJORN)).some((s) => s.id === ider.kontor && !s.familie));
});

test("familie: lag, og bare én familie per konto", async () => {
  assert.deepEqual((await api(mf, "GET", "/api/hjem/familie", ANNA)).data, { familie: null });
  const r = await api(mf, "POST", "/api/hjem/familie", ANNA, { navn: "Familien Nord" });
  assert.equal(r.status, 201);
  assert.equal(r.data.familie.navn, "Familien Nord");
  assert.equal(r.data.familie.eier, ANNA);
  assert.equal(r.data.familie.rolle, "eier");
  assert.deepEqual(r.data.familie.medlemmer.map((m) => [m.epost, m.rolle]), [[ANNA, "eier"]]);
  assert.deepEqual(r.data.familie.hjem.map((h) => h.id).sort(), [ider.hytta, ider.kontor].sort());
  assert.equal((await api(mf, "POST", "/api/hjem/familie", ANNA, { navn: "To" })).status, 409);
  const p = await api(mf, "PATCH", "/api/hjem/familie", ANNA, { navn: "Nord" });
  assert.equal(p.status, 200);
  assert.equal(p.data.familie.navn, "Nord");
});

test("familie: nytt medlem får alle eksisterende og nye hjem, og deler sine egne", async () => {
  const r = await api(mf, "POST", "/api/hjem/familie/medlemmer", ANNA, { epost: BJORN });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.deepEqual(r.data.familie.medlemmer.map((m) => m.epost), [ANNA, BJORN]);

  const b = await steder(BJORN);
  assert.ok(b.find((s) => s.id === ider.hytta).familie, "Hytta via familien");
  assert.equal(b.find((s) => s.id === ider.kontor).familie, false, "Kontoret er delt for hånd");
  const a = await steder(ANNA);
  assert.ok(a.find((s) => s.id === ider.leil).familie, "Anna får Bjørns hjem");

  const ml = await api(mf, "GET", `/api/hjem/steder/${ider.hytta}/medlemmer`, ANNA);
  assert.deepEqual(ml.data.medlemmer.find((m) => m.epost === BJORN), { epost: BJORN, rolle: "medlem", familie: true });
  assert.equal(ml.data.medlemmer.find((m) => m.epost === ANNA).familie, undefined);
  assert.equal((await api(mf, "GET", `/api/hjem/steder/${ider.kontor}/medlemmer`, ANNA)).data.medlemmer.find((m) => m.epost === BJORN).familie, undefined);

  // nytt hjem deles straks
  ider.ny = await nytt(BJORN, "Sjøboden");
  assert.ok((await steder(ANNA)).find((s) => s.id === ider.ny).familie);

  const g = await api(mf, "GET", "/api/hjem/familie", BJORN);
  assert.equal(g.data.familie.rolle, "medlem");
  assert.deepEqual(g.data.familie.hjem.map((h) => h.id).sort(), [ider.hytta, ider.kontor, ider.leil, ider.ny].sort());

  // bare eieren kan legge til; personer i en annen familie gir 409
  assert.equal((await api(mf, "POST", "/api/hjem/familie/medlemmer", BJORN, { epost: CARL })).status, 403);
  assert.equal((await api(mf, "POST", "/api/hjem/familie", CARL, { navn: "Carls" })).status, 201);
  assert.equal((await api(mf, "POST", "/api/hjem/familie/medlemmer", ANNA, { epost: CARL })).status, 409);
  assert.equal((await api(mf, "PATCH", "/api/hjem/familie", BJORN, { navn: "X" })).status, 403);
  assert.equal((await api(mf, "DELETE", "/api/hjem/familie", BJORN)).status, 403);

  // «Uten hjem» deles aldri
  await api(mf, "POST", "/api/hjem/kobl-ny", BJORN, {});
  const uten = (await api(mf, "GET", "/api/hjem/uten-hjem", BJORN)).data.id;
  assert.equal((await api(mf, "GET", `/api/hjem/steder/${uten}/enheter`, ANNA)).status, 403);
});

test("familie: den som går ut mister bare familie-tilgangen; manuell deling beholdes", async () => {
  assert.equal((await api(mf, "DELETE", `/api/hjem/familie/medlemmer/${ANNA}`, ANNA)).status, 400);   // eieren oppløser i stedet
  const r = await api(mf, "DELETE", `/api/hjem/familie/medlemmer/${BJORN}`, BJORN);
  assert.equal(r.status, 200);
  assert.equal(r.data.familie, null);
  assert.deepEqual((await api(mf, "GET", "/api/hjem/familie", BJORN)).data, { familie: null });

  const b = (await steder(BJORN)).map((s) => s.id);
  assert.ok(!b.includes(ider.hytta), "Hytta var bare via familien");
  assert.ok(b.includes(ider.kontor), "Kontoret var delt for hånd");
  assert.ok(b.includes(ider.leil) && b.includes(ider.ny), "egne hjem beholdes");
  const a = (await steder(ANNA)).map((s) => s.id);
  assert.ok(!a.includes(ider.leil) && !a.includes(ider.ny), "Anna mister Bjørns hjem");
  assert.ok(a.includes(ider.hytta) && a.includes(ider.kontor));
  assert.equal((await api(mf, "GET", `/api/hjem/steder/${ider.leil}/enheter`, ANNA)).status, 403);
});

test("familie: oppløs fjerner familie-tilgangene", async () => {
  assert.equal((await api(mf, "POST", "/api/hjem/familie/medlemmer", ANNA, { epost: BJORN })).status, 201);
  assert.ok((await steder(BJORN)).some((s) => s.id === ider.hytta));
  assert.equal((await api(mf, "DELETE", "/api/hjem/familie", ANNA)).status, 200);
  assert.deepEqual((await api(mf, "GET", "/api/hjem/familie", ANNA)).data, { familie: null });
  const b = (await steder(BJORN)).map((s) => s.id);
  assert.ok(!b.includes(ider.hytta) && b.includes(ider.kontor));
  // nye hjem deles ikke lenger
  const id = await nytt(ANNA, "Garasjen");
  assert.ok(!(await steder(BJORN)).some((s) => s.id === id));
});
