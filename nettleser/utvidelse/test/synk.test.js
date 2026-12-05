// Ende-til-ende-test av bakgrunn.js med to falske nettlesere (A og B) og en falsk Skjold Cloud.
// Hver enhet får sin egen kopi av modulen (?enhet=a / ?enhet=b). `browser` byttes før hvert steg,
// så stegene må kjøres ett og ett.
import { test } from "node:test";
import assert from "node:assert/strict";
import { utledNokkel, importerNokkel, kodBlokk, dekodBlokk } from "../lib/kjerne.js";

const BASE = "https://hjem.eksempel.no";
const EPOST = "ola@eksempel.no";
const FRASE = "riktig hest batteri stift";

// ---------- falsk Skjold Cloud ----------

function lagSky() {
  const blokker = {};
  const tokens = new Map();
  const koder = new Map();
  let klokke = 1000;
  const sky = { blokker, tokens, koder, foerPut: null, puts: [] };
  const svar = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

  sky.fetch = async (url, init = {}) => {
    const sti = url.replace(BASE, "");
    const metode = init.method || "GET";
    const kropp = init.body ? JSON.parse(init.body) : null;
    if (metode === "POST" && sti === "/api/nettleser/koble/start") {
      const kode = "ABCD-EFGH";
      koder.set(kode, { hemmelig: "h".repeat(48), godkjent: false, navn: kropp.navn });
      return svar(200, { kode, hemmelig: "h".repeat(48), utloper: Date.now() + 600000 });
    }
    if (metode === "POST" && sti === "/api/nettleser/koble/token") {
      const k = koder.get(kropp.kode);
      if (!k || k.hemmelig !== kropp.hemmelig) return svar(410, {});
      if (!k.godkjent) return svar(202, { venter: true });
      koder.delete(kropp.kode);
      tokens.set("skn_a", { enhet: "a" });
      return svar(200, { token: "skn_a", epost: EPOST, enhet: "a" });
    }
    const auth = (init.headers && init.headers.Authorization) || "";
    const eier = tokens.get(auth.replace("Bearer ", ""));
    if (!eier) return svar(401, {});
    if (metode === "GET" && sti.startsWith("/api/nettleser/data")) {
      const bare = sti.includes("bare=meta");
      const ut = {};
      for (const [n, b] of Object.entries(blokker)) ut[n] = bare ? { t: b.t, enhet: b.enhet } : { ...b };
      return svar(200, { blokker: ut });
    }
    if (metode === "PUT" && sti.startsWith("/api/nettleser/data/")) {
      const navn = decodeURIComponent(sti.slice("/api/nettleser/data/".length));
      if (sky.foerPut) { const f = sky.foerPut; sky.foerPut = null; await f(navn); }
      sky.puts.push(navn);
      const har = blokker[navn];
      if (har && kropp.forrige !== undefined && kropp.forrige < har.t) return svar(409, { t: har.t });
      assert.ok(kropp.data.length <= 400000);
      blokker[navn] = { data: kropp.data, t: ++klokke, enhet: eier.enhet };
      return svar(200, { ok: true, t: klokke });
    }
    if (metode === "DELETE" && sti === "/api/nettleser/token") {
      tokens.delete(auth.replace("Bearer ", ""));
      return svar(200, { ok: true });
    }
    return svar(404, {});
  };
  sky.settInn = (navn, data) => { blokker[navn] = { data, t: ++klokke, enhet: "x" }; };
  return sky;
}

// ---------- falsk nettleser ----------

const hendelse = () => ({ addListener() {}, removeListener() {} });

function lagNettleser({ os, bokmerker = [], historikk = [], faner = [] }) {
  const lager = {};
  const lytt = [];
  let nesteId = 1;
  const noder = new Map();
  const rot = { id: "root________", children: [] };
  noder.set(rot.id, rot);
  for (const id of ["menu________", "toolbar_____", "unfiled_____", "mobile______"]) {
    const n = { id, parentId: rot.id, title: id, type: "folder", children: [] };
    rot.children.push(n);
    noder.set(id, n);
  }
  const lagNode = ({ parentId, title, url }) => {
    const n = { id: "n" + nesteId++, parentId, title: title || "", type: url ? "bookmark" : "folder", dateAdded: Date.now() };
    if (url) n.url = url; else n.children = [];
    noder.get(parentId).children.push(n);
    noder.set(n.id, n);
    return n;
  };
  const kopi = (x) => JSON.parse(JSON.stringify(x));
  let onMessage = null;
  const hist = new Map(historikk.map((h) => [h.url, { ...h }]));
  const aapnet = [];

  const browser = {
    storage: {
      local: {
        async get(n) {
          if (n === null) return kopi(lager);
          const navn = Array.isArray(n) ? n : [n];
          const ut = {};
          for (const k of navn) if (k in lager) ut[k] = kopi(lager[k]);
          return ut;
        },
        async set(o) { Object.assign(lager, kopi(o)); },
        async remove(n) { for (const k of [].concat(n)) delete lager[k]; },
      },
      onChanged: { addListener: (f) => lytt.push(f) },
    },
    bookmarks: {
      async getTree() { return [kopi(rot)]; },
      async getChildren(id) { return kopi(noder.get(id).children); },
      async create(o) { return kopi(lagNode(o)); },
      async remove(id) {
        const n = noder.get(id);
        if (!n) throw new Error("finnes ikke");
        if (n.children && n.children.length) throw new Error("ikke tom");
        const f = noder.get(n.parentId);
        f.children = f.children.filter((b) => b.id !== id);
        noder.delete(id);
      },
      async update(id, { title }) { noder.get(id).title = title; },
      onCreated: hendelse(), onRemoved: hendelse(), onChanged: hendelse(), onMoved: hendelse(),
    },
    history: {
      async search() { return [...hist.values()].sort((a, b) => b.lastVisitTime - a.lastVisitTime).map(kopi); },
      async addUrl({ url, title, visitTime }) { hist.set(url, { url, title, lastVisitTime: visitTime }); },
    },
    tabs: {
      async query() { return kopi(faner); },
      async create({ url }) { aapnet.push(url); return { id: 99, url }; },
      onCreated: hendelse(), onRemoved: hendelse(), onUpdated: hendelse(),
    },
    alarms: { create() {}, onAlarm: hendelse() },
    runtime: {
      async getPlatformInfo() { return { os }; },
      onMessage: { addListener: (f) => { onMessage = f; } },
    },
  };
  for (const b of bokmerker) {
    let forelder = b.rot;
    for (const mappe of b.mapper || []) {
      const har = noder.get(forelder).children.find((c) => c.type === "folder" && c.title === mappe);
      forelder = har ? har.id : lagNode({ parentId: forelder, title: mappe }).id;
    }
    lagNode({ parentId: forelder, title: b.tittel, url: b.url });
  }
  return {
    browser, lager, hist, aapnet, faner,
    melding: (m) => onMessage(m),
    flate: () => {
      const ut = [];
      const gaa = (n, sti) => { for (const c of n.children) c.url ? ut.push(sti.concat(c.title, c.url).join("|")) : gaa(c, sti.concat(c.title)); };
      for (const r of rot.children) gaa(r, [r.id]);
      return ut.sort();
    },
    noder,
  };
}

// ---------- testen ----------

let aktiv = null;
async function som(enhet, f) {
  aktiv = enhet;
  globalThis.browser = enhet.browser;
  return f();
}

test("to enheter synker bokmerker, historikk og faner via Skjold Cloud", { timeout: 60000 }, async () => {
  const sky = lagSky();
  globalThis.fetch = sky.fetch;

  const A = lagNettleser({
    os: "mac",
    bokmerker: [
      { rot: "toolbar_____", tittel: "Skjold", url: "https://skjold-lab.com/" },
      { rot: "toolbar_____", mapper: ["Mappe"], tittel: "Y", url: "https://y.eksempel.no/" },
    ],
    historikk: [{ url: "https://h1.eksempel.no/", title: "H1", lastVisitTime: 5000 }],
    faner: [
      { title: "Fane A", url: "https://fane-a.eksempel.no/" },
      { title: "Privat", url: "https://privat.eksempel.no/", incognito: true },
      { title: "Innstillinger", url: "about:preferences" },
    ],
  });
  const B = lagNettleser({
    os: "linux",
    bokmerker: [{ rot: "menu________", tittel: "Z", url: "https://z.eksempel.no/" }],
    faner: [{ title: "Fane B", url: "https://fane-b.eksempel.no/" }],
  });

  // Modulen må lastes med riktig `browser` på plass.
  A.lager.skyBase = BASE;
  B.lager.skyBase = BASE;
  await som(A, () => import("../bakgrunn.js?enhet=a"));
  await som(B, () => import("../bakgrunn.js?enhet=b"));

  // 1. A kobler til: kode, godkjenningsfane, spør etter token.
  await som(A, async () => {
    const r = await A.melding({ type: "koble" });
    assert.equal(r.kode, "ABCD-EFGH");
    assert.equal(A.aapnet[0], BASE + "/nettleser/koble?kode=ABCD-EFGH");
    assert.equal(A.lager.kobling.kode, "ABCD-EFGH");
    assert.ok(!("hemmelig" in A.lager.kobling), "hemmeligheten lagres ikke");
    sky.koder.get("ABCD-EFGH").godkjent = true;
    for (let i = 0; i < 40 && !A.lager.token; i++) await new Promise((r) => setTimeout(r, 200));
    assert.equal(A.lager.token, "skn_a");
    assert.equal(A.lager.enhetNavn, "Skjold Nettleser på Mac");
    assert.equal(A.lager.forsteEnhet, true);

    await assert.rejects(A.melding({ type: "frase", frase: "kort" }), /minst 8/);
    await A.melding({ type: "frase", frase: FRASE });
    assert.ok(A.lager.nokkel);
    assert.ok(!JSON.stringify(A.lager).includes(FRASE), "synkfrasen lagres aldri");
    const status = await A.melding({ type: "synk" });
    assert.equal(status.feil, null);
  });

  assert.deepEqual(Object.keys(sky.blokker).sort(), ["bokmerker", "faner-a", "historikk"]);
  const nokkel = await importerNokkel(await utledNokkel(FRASE, EPOST));
  const fanerA = await dekodBlokk(sky.blokker["faner-a"].data, nokkel);
  assert.deepEqual(fanerA.faner, [{ tittel: "Fane A", url: "https://fane-a.eksempel.no/" }]);
  assert.equal(fanerA.navn, "Skjold Nettleser på Mac");
  const bmA = await dekodBlokk(sky.blokker.bokmerker.data, nokkel);
  assert.deepEqual(bmA.poster.map((p) => p.sti.join("/") + " " + p.url).sort(), [
    "Verktøylinje https://skjold-lab.com/",
    "Verktøylinje/Mappe https://y.eksempel.no/",
  ]);

  // 2. B kobles til (token rett inn) og skriver synkfrasen.
  sky.tokens.set("skn_b", { enhet: "b" });
  Object.assign(B.lager, { token: "skn_b", epost: EPOST, enhet: "b", enhetNavn: "Skjold Nettleser på Linux", forsteEnhet: false });
  await som(B, async () => {
    await assert.rejects(B.melding({ type: "frase", frase: "feil frase her" }), /Feil synkfrase/);
    assert.ok(!B.lager.nokkel);
    await B.melding({ type: "frase", frase: FRASE });
    const status = await B.melding({ type: "synk" });
    assert.equal(status.feil, null);
  });
  assert.deepEqual(B.flate(), [
    "menu________|Z|https://z.eksempel.no/",
    "toolbar_____|Mappe|Y|https://y.eksempel.no/",
    "toolbar_____|Skjold|https://skjold-lab.com/",
  ]);
  assert.ok(B.hist.has("https://h1.eksempel.no/"));
  assert.deepEqual(B.lager.andreFaner.map((e) => [e.enhet, e.navn, e.faner.length]), [["a", "Skjold Nettleser på Mac", 1]]);

  // 3. A får Z og fanene til B.
  await som(A, () => A.melding({ type: "synk" }));
  assert.ok(A.flate().includes("menu________|Z|https://z.eksempel.no/"));
  assert.deepEqual(A.lager.andreFaner.map((e) => e.faner[0].url), ["https://fane-b.eksempel.no/"]);

  // 4. A sletter Y (mappen blir tom), B legger til W. Begge veier.
  const y = [...A.noder.values()].find((n) => n.url === "https://y.eksempel.no/");
  await som(A, async () => {
    await A.browser.bookmarks.remove(y.id);
    await A.melding({ type: "synk" });
  });
  await som(B, async () => {
    await B.browser.bookmarks.create({ parentId: "unfiled_____", title: "W", url: "https://w.eksempel.no/" });
    await B.melding({ type: "synk" });
  });
  assert.ok(!B.flate().some((l) => l.includes("y.eksempel.no")), "slettingen kom fram");
  assert.ok(![...B.noder.values()].some((n) => n.title === "Mappe"), "tom mappe ryddet bort");
  await som(A, () => A.melding({ type: "synk" }));
  assert.ok(A.flate().includes("unfiled_____|W|https://w.eksempel.no/"));

  // 5. Konflikt: noen andre lagrer bokmerker mellom GET og PUT. B får 409, henter, fletter og prøver igjen.
  await som(B, async () => {
    await B.browser.bookmarks.create({ parentId: "toolbar_____", title: "R", url: "https://r.eksempel.no/" });
    sky.foerPut = async function annenSkriver(navn) {
      if (navn !== "bokmerker") { sky.foerPut = annenSkriver; return; }
      const naa = await dekodBlokk(sky.blokker.bokmerker.data, nokkel);
      naa.poster.push({ sti: ["Meny"], tittel: "Q", url: "https://q.eksempel.no/", lagt: 1 });
      sky.settInn("bokmerker", await kodBlokk(naa, nokkel));
    };
    const putsFoer = sky.puts.length;
    const status = await B.melding({ type: "synk" });
    assert.equal(status.feil, null);
    assert.equal(sky.puts.slice(putsFoer).filter((n) => n === "bokmerker").length, 2, "prøvde én gang til");
  });
  const etter = (await dekodBlokk(sky.blokker.bokmerker.data, nokkel)).poster.map((p) => p.url);
  assert.ok(etter.includes("https://q.eksempel.no/") && etter.includes("https://r.eksempel.no/"));
  assert.ok(B.flate().includes("menu________|Q|https://q.eksempel.no/"));

  // 6. Koble fra: tokenet slettes i Cloud, nøkkelen lokalt. Bokmerkene blir liggende.
  await som(B, () => B.melding({ type: "koble-fra" }));
  assert.ok(!sky.tokens.has("skn_b"));
  assert.ok(!B.lager.token && !B.lager.nokkel);
  assert.ok(B.flate().length > 0);
});
