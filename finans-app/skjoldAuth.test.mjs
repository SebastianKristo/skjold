import { test } from "node:test";
import assert from "node:assert/strict";
import * as lag from "./SkjoldAuth.ts";
import { feiltekst } from "./innloggingTekster.ts";
import * as plassholder from "./SkjoldPlassholder.ts";
import { readFileSync } from "node:fs";

const proof = "a".repeat(64), ref = "b".repeat(32), token = "skm_" + "c".repeat(64);
const svar = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function enhet(svarliste, mer = {}) {
  const kall = [], koblet = [], tilstander = [];
  let tid = 0;
  return {
    kall, koblet, tilstander,
    hent: async (url, valg) => {
      kall.push({ url, valg });
      const neste = svarliste.shift();
      if (neste instanceof Error) throw neste;
      return neste;
    },
    na: () => tid,
    vent: async (ms) => { tid += ms; },
    aktiv: () => true,
    visKode: async () => true,
    apne: async (url) => { kall.push({ url, apnet: true }); },
    koble: async (...a) => { koblet.push(a); },
    tilstand: (t) => tilstander.push(t),
    ...mer,
  };
}
const start = () => svar(200, { code: "123456", proof, ref });
const feil = (kode) => (e) => e instanceof lag.InnloggingFeil && e.kode === kode;
const signal = () => new AbortController().signal;

test("kontrakten: versjon og alle funksjoner er kartlagt", () => {
  assert.equal(lag.kontrakt, "0.4");
  assert.deepEqual(Object.keys(lag.funksjoner), ["F1","F2","F3","F4","F5","F6","F7","F8","F9","V1","V2","V3"]);
  for (const f of Object.values(lag.funksjoner))
    assert.ok(["app", "systemvindu", "mangler", "gjelder-ikke"].includes(f.plass));
  for (const id of ["F1", "F5", "F8", "F9", "V1", "V3"]) assert.ok(lag.funksjoner[id].rute, id);
});

test("hver feil har sin egen melding", () => {
  assert.deepEqual(Object.keys(feiltekst).sort(), [...lag.feilkoder].sort());
  assert.equal(new Set(Object.values(feiltekst)).size, lag.feilkoder.length);
  for (const k of ["avslatt","utlopt","feil-kode","ingen-kontakt","ingen-tilgang","for-mange","ugyldig-adresse","ugyldig-svar","lagring-feilet"]) assert.ok(feiltekst[k]);
});

test("F5: Skjold-domenet kommer fra brukeren, bare HTTPS", () => {
  assert.equal(lag.skjoldDomene(" sky.eksempel.no "), "https://sky.eksempel.no");
  assert.equal(lag.skjoldDomene("https://192.168.1.20:8443/"), "https://192.168.1.20:8443");
  for (const d of ["", "http://sky.eksempel.no", "sky.eksempel.no/sti", "bruker@sky.eksempel.no", "sky.eksempel.no:0", "ikke gyldig!"])
    assert.throws(() => lag.skjoldDomene(d), feil("ugyldig-adresse"), d);
});

test("ingen fast Skjold-adresse i innloggingslaget eller skjermen", () => {
  for (const fil of ["SkjoldAuth.ts", "SkjoldAuthEnhet.ts", "SkjoldEntry.tsx", "innloggingTekster.ts"]) {
    const adresser = readFileSync(new URL(fil, import.meta.url), "utf8").match(/https?:\/\/[a-z0-9.-]+/gi) ?? [];
    assert.deepEqual(adresser.filter((a) => !/eksempel\.no$|skjold\.local$/.test(a)), [], fil);
  }
});

test("skjermen gjør ingen nettverkskall selv", () => {
  const skjerm = readFileSync(new URL("SkjoldEntry.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(skjerm, /\bfetch\(|XMLHttpRequest|from "\.\/Pair"|request\(/);
});

test("F1: paring venter på godkjenning og lagrer tilgangen", async () => {
  const d = enhet([start(), svar(202), svar(200, { app: "finans", token }), svar(200, { id: "konto-1" })]);
  assert.equal(await lag.parMedSkjold("sky.eksempel.no:8443", d, signal()), "innlogget");
  assert.deepEqual(d.kall.map((k) => k.url), [
    "https://sky.eksempel.no:8443/api/pair-start",
    "https://sky.eksempel.no:8443/mobil/Finans#pair-" + ref,
    "https://sky.eksempel.no:8443/api/pair-claim",
    "https://sky.eksempel.no:8443/api/pair-claim",
    "https://sky.eksempel.no:18586/api/me",
  ]);
  assert.deepEqual(d.koblet, [["https://sky.eksempel.no:18586", token, "konto-1", null]]);
  assert.deepEqual(d.tilstander, ["venter", "innlogget"]);
  for (const k of d.kall.filter((k) => k.valg)) {
    assert.equal(k.valg.credentials, "omit");
    assert.equal(k.valg.redirect, "error");
  }
  assert.equal(d.kall[0].valg.body, JSON.stringify({ app: "finans" }));
});

test("F1: tilgangen sendes bare til adressen Skjold OS oppgir", async () => {
  const local = "https://192.168.1.20:18586/", external = "https://finans.eksempel.no/";
  const lokalt = "192.168.1.20:8443", ute = "sky.eksempel.no";
  for (const [domene, addresses, ventet] of [
    [ute, { local, external }, "https://finans.eksempel.no"],
    [ute, { local: "", external }, "https://finans.eksempel.no"],
    [ute, { local, external: "" }, "https://192.168.1.20:18586"],
    [lokalt, { local, external }, "https://192.168.1.20:18586"],
    [lokalt, { local: "", external }, "https://finans.eksempel.no"],
    [ute, null, "https://sky.eksempel.no:18586"],
  ]) {
    const d = enhet([...(domene === lokalt ? [svar(404)] : []), start(), svar(200, { app: "finans", token, addresses }), svar(200, { id: "k" })]);
    assert.equal(await lag.parMedSkjold(domene, d, signal()), "innlogget");
    const medTilgang = d.kall.filter((k) => JSON.stringify(k.valg ?? {}).includes(token));
    assert.deepEqual(medTilgang.map((k) => k.url), [ventet + "/api/me"]);
    assert.deepEqual(d.koblet, [[ventet, token, "k", null]]);
  }
});

test("F1: ingen eller ugyldig adresse stopper før tilgangen sendes", async () => {
  for (const [addresses, kode] of [
    [{ local: "", external: "" }, "ingen-tjeneste"],
    [{}, "ingen-tjeneste"],
    [{ local: "", external: "http://finans.eksempel.no/" }, "ugyldig-svar"],
    [{ local: "", external: "finans.eksempel.no" }, "ugyldig-svar"],
    [{ local: "", external: "https://a@finans.eksempel.no/" }, "ugyldig-svar"],
    [{ local: "", external: "https://finans.eksempel.no/sti" }, "ugyldig-svar"],
    [{ local: "", external: 7 }, "ugyldig-svar"],
  ]) {
    const d = enhet([start(), svar(200, { app: "finans", token, addresses })]);
    await assert.rejects(lag.parMedSkjold("sky.eksempel.no", d, signal()), feil(kode), JSON.stringify(addresses));
    assert.ok(!JSON.stringify(d.kall).includes(token));
    assert.deepEqual(d.koblet, []);
  }
});

test("F1: eldre server uten adressefelt bruker fast port på Skjold-domenet", async () => {
  const d = enhet([start(), svar(200, { app: "finans", token }), svar(200, { id: "k" })]);
  await lag.parMedSkjold("sky.eksempel.no", d, signal());
  const medTilgang = d.kall.filter((k) => JSON.stringify(k.valg ?? {}).includes(token));
  assert.deepEqual(medTilgang.map((k) => k.url), ["https://sky.eksempel.no:18586/api/me"]);
});

test("F1: egne feil for hvert utfall", async () => {
  const tilfeller = [
    [[Error("nett")], "ingen-kontakt"],
    [[svar(403)], "ingen-tilgang"],
    [[svar(400)], "ingen-tilgang"],
    [[svar(429)], "for-mange"],
    [[svar(500)], "avslatt"],
    [[svar(200, { code: "12", proof, ref })], "ugyldig-svar"],
    [[start(), svar(401)], "utlopt"],
    [[start(), svar(404)], "avslatt"],
    [[start(), svar(429)], "for-mange"],
    [[start(), svar(200, { app: "kalender", token })], "ugyldig-svar"],
    [[start(), svar(200, { app: "finans", token: "skm_kort" })], "ugyldig-svar"],
    [[start(), svar(200, { app: "finans", token }), svar(403)], "ingen-tilgang"],
    [[start(), svar(200, { app: "finans", token }), svar(200, {})], "ingen-tilgang"],
  ];
  for (const [svarliste, kode] of tilfeller) {
    const d = enhet(svarliste);
    await assert.rejects(lag.parMedSkjold("sky.eksempel.no", d, signal()), feil(kode), kode);
    assert.deepEqual(d.koblet, [], kode);
  }
  await assert.rejects(lag.parMedSkjold("http://sky.eksempel.no", enhet([]), signal()), feil("ugyldig-adresse"));
});

test("F1: lagring som feiler gir egen feil", async () => {
  const d = enhet([start(), svar(200, { app: "finans", token }), svar(200, { id: "k" })], { koble: async () => { throw Error(); } });
  await assert.rejects(lag.parMedSkjold("sky.eksempel.no", d, signal()), feil("lagring-feilet"));
});

test("F5: ett lagret Skjold-domene, slik brukeren skrev det", async () => {
  const lager = (start = {}) => { const v = { ...start }; return { v, les: async (k) => v[k] ?? null, skriv: async (k, x) => { v[k] = x; } }; };
  const tomt = lager();
  assert.equal(await lag.lesDomene(tomt), "");
  assert.equal(await lag.lagreDomene(tomt, "Sky.Eksempel.no:8443"), "https://sky.eksempel.no:8443");
  assert.deepEqual(tomt.v, { "skjold.installasjon.v1": "sky.eksempel.no:8443" });
  assert.equal(await lag.lesDomene(tomt), "https://sky.eksempel.no:8443");
  // Et domene en annen Skjold-app har lagret, brukes som det står.
  assert.equal(await lag.lesDomene(lager({ "skjold.installasjon.v1": "eksempel.no" })), "https://eksempel.no");
  assert.equal(await lag.lesDomene(lager({ "skjold.installasjon.v1": "ikke gyldig!" })), "");
  assert.equal(await lag.lesDomene({ les: async () => { throw Error(); } }), "");
  await assert.rejects(lag.lagreDomene(tomt, "http://sky.eksempel.no"), feil("ugyldig-adresse"));
  await assert.rejects(lag.lagreDomene({ skriv: async () => { throw Error(); } }, "sky.eksempel.no"), feil("lagring-feilet"));
  // Paringen går mot nøyaktig det lagrede domenet.
  const d = enhet([start(), svar(200, { app: "finans", token }), svar(200, { id: "k" })]);
  await lag.parMedSkjold(await lag.lesDomene(tomt), d, signal());
  assert.equal(d.kall[0].url, "https://sky.eksempel.no:8443/api/pair-start");
});

test("plassholderen: adresseregler, porter og Skjold-ruter står bare i én fil", () => {
  const plass = readFileSync(new URL("SkjoldPlassholder.ts", import.meta.url), "utf8");
  assert.match(plass, /^\/\/ PLASSHOLDER\n/);
  for (const fil of ["SkjoldAuth.ts", "SkjoldAuthEnhet.ts", "SkjoldEntry.tsx", "innloggingTekster.ts", "App.tsx", "FamilyLaunch.tsx", "LaunchLogo.tsx", "studioAccount.ts"]) {
    const tekst = readFileSync(new URL(fil, import.meta.url), "utf8");
    assert.doesNotMatch(tekst, /18586|\/api\/pair|\/api\/me\b|\/mobil\/|\/session\/|["'`]hjem\.|skjold\.installasjon/, fil);
  }
  // Tom plassholder betyr at funksjonen står som mangler.
  for (const id of ["F2", "F3", "F4", "F6", "F7"]) {
    assert.equal(plassholder.ruter[id], "", id);
    assert.equal(lag.funksjoner[id].plass, "mangler", id);
  }
  assert.equal(plassholder.ruter.F9, "/session/finans");
  assert.equal(plassholder.tjeneste("https://sky.eksempel.no:8443"), "https://sky.eksempel.no:18586");
  assert.equal(plassholder.skjoldOS("https://sky.eksempel.no"), "https://sky.eksempel.no");
});

test("appen bruker ikke lenger nettvisningen for oppstart og innlogging", () => {
  for (const fil of ["FirstRun.tsx", "StudioEntry.json", "Pair.ts"])
    assert.throws(() => readFileSync(new URL(fil, import.meta.url)), fil);
});

test("V3: demo har én inngang, og ingen på Android", () => {
  const skjerm = readFileSync(new URL("SkjoldEntry.tsx", import.meta.url), "utf8");
  assert.equal(skjerm.match(/Prøv demo\n/g)?.length, 1);
  assert.match(skjerm, /Platform\.OS !== "android" && \(\s*<Button on=\{demo\}>/);
});

test("F1: koden utløper etter 180 sekunder", async () => {
  const d = enhet(Array.from({ length: 200 }, () => svar(202)));
  d.hent = (() => { let forste = true; return async (url, valg) => { d.kall.push({ url, valg }); if (forste) { forste = false; return start(); } return svar(202); }; })();
  await assert.rejects(lag.parMedSkjold("sky.eksempel.no", d, signal()), feil("utlopt"));
  assert.equal(d.kall.filter((k) => k.url.endsWith("pair-claim")).length, 100);
});

test("F1: avbrutt av brukeren gir ingen feil og ingen lagring", async () => {
  const nei = enhet([start()], { visKode: async () => false });
  assert.equal(await lag.parMedSkjold("sky.eksempel.no", nei, signal()), "avbrutt");
  assert.equal(nei.kall.length, 1);
  const stopp = new AbortController();
  const d = enhet([start(), svar(202), svar(202)], { vent: async () => stopp.abort() });
  assert.equal(await lag.parMedSkjold("sky.eksempel.no", d, stopp.signal), "avbrutt");
  assert.deepEqual(d.koblet, []);
});

test("F1: spør ikke mens appen er i bakgrunnen", async () => {
  let aktiv = false, runder = 0;
  const d = enhet([start(), svar(200, { app: "finans", token }), svar(200, { id: "k" })], {
    aktiv: () => aktiv,
  });
  const vent = d.vent;
  d.vent = async (ms) => { await vent(ms); if (++runder === 3) aktiv = true; };
  assert.equal(await lag.parMedSkjold("sky.eksempel.no", d, signal()), "innlogget");
  assert.equal(d.kall.filter((k) => k.url.endsWith("pair-claim")).length, 1);
});

test("V1, F8 og F9 går gjennom modulen og gir kontraktens tilstander", async () => {
  const kall = [];
  const modul = (svar) => async (handling, felt) => { kall.push([handling, felt]); return svar; };
  assert.equal(await lag.finnEgenServer(modul("ready"), "finans.eksempel.no"), "klar");
  assert.equal(await lag.finnEgenServer(modul("unsupported"), "finans.eksempel.no"), "ikke-stottet");
  assert.equal(await lag.finnEgenServer(modul("disabled"), "finans.eksempel.no"), "slatt-av");
  assert.equal(await lag.finnEgenServer(async () => { throw Error(); }, "finans.eksempel.no"), "ingen-kontakt");
  assert.equal(await lag.finnEgenServer(modul("ready"), ""), "ingen-server");
  assert.equal(await lag.finnEgenServer(modul("ready"), "http://finans.eksempel.no"), "ugyldig-adresse");
  assert.equal(await lag.loggInnEgen(modul("connected"), "finans.eksempel.no"), "innlogget");
  assert.equal(await lag.loggInnEgen(modul("cancelled"), "finans.eksempel.no"), "avbrutt");
  assert.equal(await lag.loggInnEgen(modul("forbidden"), "finans.eksempel.no"), "ingen-tilgang");
  assert.equal(await lag.fortsett(modul("connected")), "innlogget");
  assert.equal(await lag.fortsett(modul("expired")), "utlopt");
  assert.equal(await lag.fortsett(modul("none")), "utlogget");
  assert.equal(await lag.loggUt(modul("none")), "utlogget");
  assert.equal(await lag.loggUt(modul("revocation")), "utlogget-lokalt");
  assert.equal(await lag.loggUt(modul("offline")), "feilet");
  assert.deepEqual(kall.find((k) => k[0] === "skjold"), ["skjold", { origin: "https://finans.eksempel.no" }]);
  assert.deepEqual(kall.filter((k) => k[0] === "discover").map((k) => k[1].origin), Array(3).fill("https://finans.eksempel.no"));
  assert.equal(lag.fraModul("noe-ukjent"), "ugyldig-svar");
});
