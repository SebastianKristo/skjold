// Låser innloggingsfunksjonene mot Skjold-OS/Studio/INNLOGGING.md, uavhengig av utseendet.
// Kjør: npm test (Node 22.18 eller nyere).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  Avbrutt,
  KONTRAKT,
  InnloggingFeil,
  funksjoner,
  lagInnlogging,
} from "../Innlogging.ts";
import { feiltekst } from "../InnloggingTekst.ts";

const les = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const proof = "a".repeat(64);
const ref = "b".repeat(32);
const token = "skm_" + "c".repeat(64);
function miljo(ruter, lagret = {}, delt = {}, sikker = {}) {
  const kall = [];
  let tid = 0;
  const lager = new Map(Object.entries(lagret));
  const felles = new Map(Object.entries(delt));
  const trygg = new Map(Object.entries(sikker));
  const som = (map) => ({
    hent: async (k) => map.get(k) ?? null,
    sett: async (k, v) => void map.set(k, v),
    slett: async (k) => void map.delete(k),
  });
  return {
    kall,
    lager,
    felles,
    trygg,
    m: {
      fetch: async (url, init = {}) => {
        kall.push({ url, ...init });
        const r = ruter[new URL(url).pathname];
        if (!r) throw TypeError("nett");
        const v = typeof r === "function" ? r(init, kall.length) : r;
        const status = v.status ?? 200;
        return new Response(
          status === 202 ? null : JSON.stringify(v.json ?? {}),
          { status },
        );
      },
      lager: som(lager),
      delt: som(felles),
      sikker: som(trygg),
      aktiv: () => true,
      vent: async (ms) => void (tid += ms),
      naa: () => tid,
    },
  };
}
const feil = (kode) => (e) => e instanceof InnloggingFeil && e.kode === kode;
const start = { "/api/pair-start": { json: { code: "042917", proof, ref } } };
const ny = (...a) => lagInnlogging(miljo(...a).m);

test("følger kontraktversjon 0.4", () => assert.equal(KONTRAKT, "0.4"));

test("tabellen dekker F1–F9 og V1–V3", () => {
  const plass = Object.fromEntries(
    Object.entries(funksjoner).map(([k, v]) => [k, v.plass]),
  );
  assert.deepEqual(plass, {
    F1: "nettleser",
    F2: "mangler",
    F3: "mangler",
    F4: "mangler",
    F5: "appen",
    F6: "mangler",
    F7: "mangler",
    F8: "appen",
    F9: "appen",
    V1: "nettleser",
    V2: "gjelder-ikke",
    V3: "appen",
  });
});

test("hver feil har sin egen melding", () => {
  for (const k of [
    "avslatt",
    "utlopt",
    "feil-kode",
    "ingen-kontakt",
    "ingen-tilgang",
    "for-mange",
    "ugyldig-adresse",
    "ugyldig-svar",
    "lagring-feilet",
  ])
    assert.ok(feiltekst[k], k);
  assert.equal(Object.keys(feiltekst).length, 9);
  const t = Object.values(feiltekst).filter(Boolean);
  assert.equal(new Set(t).size, t.length);
});

test("laget har ingen farger, skjermkode eller logging", () => {
  const s = les("Innlogging.ts");
  assert.doesNotMatch(s, /#[0-9a-f]{3,8}\b|from "react|console\./i);
  assert.deepEqual(s.match(/^import [^;]*;/gm).length, 1);
  assert.match(s, /^import \{[^}]*\} from "\.\/InnloggingPlassholder\.ts";/m);
});

test("adresseregler, porter og Skjold-ruter ligger bare i plassholderfilen", () => {
  assert.match(les("InnloggingPlassholder.ts"), /^\/\/ PLASSHOLDER/);
  for (const f of readdirSync(new URL("..", import.meta.url)))
    if (/\.tsx?$/.test(f) && f !== "InnloggingPlassholder.ts")
      assert.doesNotMatch(
        les(f),
        /pair-start|pair-claim|\/session\/|\/mobil\/|studio\/logout|18686|8443|hjem\./,
        f,
      );
});

test("tom plassholder gir funksjonen som mangler", async () => {
  const { ruter } = await import("../InnloggingPlassholder.ts");
  for (const f of ["F2", "F3", "F4", "F6", "F7"])
    assert.equal(funksjoner[f].plass, ruter[f] ? "appen" : "mangler", f);
});

test("skjermen gjør ingen nettverkskall selv", () => {
  assert.doesNotMatch(
    les("Server.tsx"),
    /\bfetch\(|XMLHttpRequest|async-storage/,
  );
});

test("ingen fast adresse i klientens innlogging", () => {
  for (const f of ["Innlogging.ts", "InnloggingApp.ts", "Server.tsx"])
    assert.doesNotMatch(les(f), /https:\/\/[a-z0-9-]+\.[a-z]/i, f);
});

test("F5: domenet kommer fra brukeren og må være uten sti", () => {
  const inn = ny({});
  assert.equal(inn.tilstand(), "ingen-server");
  assert.equal(inn.domene(" https://Sky.Example.org/ "), "sky.example.org");
  for (const d of [
    "",
    "sky",
    "sky.example.org/sti",
    "http://sky.example.org",
    "a b.no",
  ])
    assert.throws(() => inn.domene(d), feil("ugyldig-adresse"), d);
});

test("F1: paring gir venter og så innlogget, bare mot valgt domene", async () => {
  const { m, kall, lager, felles, trygg } = miljo({
    ...start,
    "/api/pair-claim": (_, n) =>
      n < 4 ? { status: 202 } : { json: { app: "glimt", token } },
  });
  const inn = lagInnlogging(m);
  const p = await inn.startSkjold("sky.example.org:8443");
  assert.equal(inn.tilstand(), "venter");
  assert.equal(lager.get("glimt.skjold"), "sky.example.org:8443");
  assert.equal(felles.get("skjold.installasjon.v1"), "sky.example.org:8443");
  assert.equal(p.deadline, 180000);
  assert.equal(
    inn.godkjenningslenke(p),
    "https://sky.example.org:8443/mobil/glimt#pair-" + ref,
  );
  const t = await inn.ventSkjold(p);
  assert.equal(inn.tilstand(), "innlogget");
  assert.deepEqual(t, {
    base: "https://sky.example.org:18686",
    token,
    os: "https://sky.example.org:8443",
    kilde: "skjold",
  });
  // Tilgangen ligger bare i det sikre lageret, aldri i vanlig eller delt lager.
  assert.ok(trygg.get("glimt.tilgang.v1").includes(token));
  for (const l of [lager, felles])
    assert.ok(![...l.values()].some((v) => v.includes("skm_")));
  for (const k of kall) {
    assert.equal(new URL(k.url).hostname, "sky.example.org");
    assert.equal(k.credentials, "omit");
    assert.equal(k.redirect, "error");
  }
  assert.deepEqual(JSON.parse(kall[0].body), { app: "glimt" });
  assert.deepEqual(JSON.parse(kall[1].body), { ref, proof });
});

test("feil ved start av paring", async () => {
  for (const [status, kode] of [
    [400, "ingen-tilgang"],
    [403, "ingen-tilgang"],
    [429, "for-mange"],
    [500, "ingen-kontakt"],
  ]) {
    const inn = ny({ "/api/pair-start": { status } });
    await assert.rejects(inn.startSkjold("sky.example.org"), feil(kode));
    assert.equal(inn.tilstand(), "klar");
  }
  await assert.rejects(
    ny({}).startSkjold("sky.example.org"),
    feil("ingen-kontakt"),
  );
  await assert.rejects(
    ny({ "/api/pair-start": { json: { code: "1", proof, ref } } }).startSkjold(
      "sky.example.org",
    ),
    feil("ugyldig-svar"),
  );
});

test("feil mens paringen venter", async () => {
  for (const [status, kode] of [
    [401, "utlopt"],
    [404, "avslatt"],
    [403, "ingen-tilgang"],
    [429, "for-mange"],
  ]) {
    const inn = ny({ ...start, "/api/pair-claim": { status } });
    await assert.rejects(
      inn.ventSkjold(await inn.startSkjold("sky.example.org")),
      feil(kode),
    );
    assert.equal(inn.tilstand(), "klar");
  }
  const sen = ny({ ...start, "/api/pair-claim": { status: 202 } });
  await assert.rejects(
    sen.ventSkjold(await sen.startSkjold("sky.example.org")),
    feil("utlopt"),
  );
  const annen = ny({
    ...start,
    "/api/pair-claim": { json: { app: "drive", token } },
  });
  await assert.rejects(
    annen.ventSkjold(await annen.startSkjold("sky.example.org")),
    feil("ugyldig-svar"),
  );
  const ac = new AbortController();
  const stopp = ny({ ...start, "/api/pair-claim": { status: 202 } });
  const p = await stopp.startSkjold("sky.example.org");
  ac.abort();
  // Avbrutt er ikke en feil. Laget går stille tilbake til klar.
  await assert.rejects(
    stopp.ventSkjold(p, ac.signal),
    (e) => e instanceof Avbrutt && !(e instanceof InnloggingFeil),
  );
  assert.equal(stopp.tilstand(), "klar");
});

test("F8: Skjold-domene og egen server lagres hver for seg", async () => {
  const inn = ny(
    { "/api/health": { json: { app: "glimt" } } },
    { "glimt.skjold": "sky.example.org" },
  );
  assert.deepEqual(await inn.lagret(), {
    skjold: "sky.example.org",
    lokal: "",
  });
  assert.equal(inn.tilstand(), "klar");
  await inn.startLokal("glimt.example.org");
  assert.deepEqual(await inn.lagret(), {
    skjold: "sky.example.org",
    lokal: "glimt.example.org",
  });
  const egen = ny({}, { "glimt.host": "glimt.example.org", "glimt.own": "1" });
  assert.deepEqual(await egen.lagret(), {
    skjold: "",
    lokal: "glimt.example.org",
  });
  assert.equal(egen.tilstand(), "ingen-server");
  assert.deepEqual(
    await ny({}, { "glimt.host": "sky.example.org" }).lagret(),
    { skjold: "sky.example.org", lokal: "" },
  );
});

test("V1: egen server gir lenke til nettleser og bytter engangskode", async () => {
  const { m, kall } = miljo({
    "/api/health": { json: { app: "glimt" } },
    "/api/enhet/bytt": { json: { token: "enhet" } },
  });
  const inn = lagInnlogging(m);
  const l = await inn.startLokal("glimt.example.org");
  assert.equal(
    l.lenke,
    "https://glimt.example.org/api/auth/skjold/start?til=/enhet.html",
  );
  assert.deepEqual(await inn.byttLokal(l.base, " ABC123 "), {
    base: "https://glimt.example.org",
    token: "enhet",
    os: "",
    kilde: "lokal",
  });
  assert.deepEqual(JSON.parse(kall[1].body), { code: "abc123" });
  assert.equal(inn.tilstand(), "innlogget");
  const kode = ny({ "/api/health": { json: { app: "glimt" } } });
  await kode.startLokal("glimt.example.org");
  assert.equal(kode.tilstand(), "krever-engangskode");
  await assert.rejects(
    ny({ "/api/health": { json: { app: "drive" } } }).startLokal(
      "glimt.example.org",
    ),
    feil("ingen-kontakt"),
  );
  for (const [status, kode] of [
    [401, "feil-kode"],
    [403, "ingen-tilgang"],
    [429, "for-mange"],
  ])
    await assert.rejects(
      ny({ "/api/enhet/bytt": { status } }).byttLokal(
        "https://glimt.example.org",
        "x",
      ),
      feil(kode),
    );
});

test("F5: domenet skrives én gang og deles mellom Skjold-appene", async () => {
  const delt = ny({}, {}, { "skjold.installasjon.v1": "sky.example.org" });
  assert.deepEqual(await delt.lagret(), { skjold: "sky.example.org", lokal: "" });
  assert.equal(delt.tilstand(), "klar");
  const begge = ny(
    {},
    { "glimt.skjold": "gammel.example.org" },
    { "skjold.installasjon.v1": "sky.example.org" },
  );
  assert.equal((await begge.lagret()).skjold, "sky.example.org");
  assert.equal((await ny({}).lagret()).skjold, "");
});

test("adressene regnes ut fra det ene domenet", async () => {
  for (const [d, os] of [
    ["example.org", "https://example.org"],
    ["sky.example.org:8443", "https://sky.example.org:8443"],
    ["sky.example.org:18686", "https://sky.example.org:8443"],
  ]) {
    const { m, kall } = miljo({
      ...start,
      "/api/pair-claim": { json: { app: "glimt", token } },
    });
    const inn = lagInnlogging(m);
    const t = await inn.ventSkjold(await inn.startSkjold(d));
    assert.equal(kall[0].url, os + "/api/pair-start");
    assert.equal(t.os, os);
    assert.equal(t.base, "https://" + d.replace(/:\d+$/, "") + ":18686");
  }
});

test("lagring som feiler gir egen feil", async () => {
  const a = miljo(start);
  a.m.delt.sett = async () => {
    throw Error("full");
  };
  await assert.rejects(
    lagInnlogging(a.m).startSkjold("sky.example.org"),
    feil("lagring-feilet"),
  );
  const b = miljo({ ...start, "/api/pair-claim": { json: { app: "glimt", token } } });
  b.m.sikker.sett = async () => {
    throw Error("låst");
  };
  const inn = lagInnlogging(b.m);
  await assert.rejects(
    inn.ventSkjold(await inn.startSkjold("sky.example.org")),
    feil("lagring-feilet"),
  );
});

test("F8: gjenopptar bare gyldig tilgang fra sikkert lager", async () => {
  const t = {
    base: "https://sky.example.org:18686",
    token,
    os: "https://sky.example.org",
    kilde: "skjold",
  };
  const lagret = { "glimt.tilgang.v1": JSON.stringify(t) };
  const ok = miljo({ "/session/glimt": {} }, {}, {}, lagret);
  const inn = lagInnlogging(ok.m);
  assert.deepEqual(await inn.gjenoppta(), t);
  assert.equal(inn.tilstand(), "innlogget");
  assert.equal(ok.kall[0].url, "https://sky.example.org/session/glimt");
  assert.equal(ok.kall[0].headers.Authorization, "Bearer " + token);
  const ut = miljo({ "/session/glimt": { status: 401 } }, {}, {}, lagret);
  assert.equal(await lagInnlogging(ut.m).gjenoppta(), null);
  assert.equal(ut.trygg.size, 0);
  assert.equal(await ny({}).gjenoppta(), null);
  assert.equal(await ny({}, {}, {}, { "glimt.tilgang.v1": "{" }).gjenoppta(), null);
  const uten = miljo({});
  delete uten.m.sikker;
  assert.equal(await lagInnlogging(uten.m).gjenoppta(), null);
});

test("demo har inngang bare utenfor Android", () => {
  const s = les("Server.tsx");
  assert.equal(s.match(/Prøv demo/g).length, 1);
  assert.equal(s.match(/setDemo\(true\)/g).length, 1);
  assert.match(s, /Platform\.OS !== "android" &&[\s\S]{0,120}setDemo\(true\)/);
});

test("F9: utlogging trekker tilgangen tilbake der den kom fra", async () => {
  const { m, kall, trygg } = miljo(
    { "/session/glimt": {}, "/studio/logout": {}, "/api/enhet/ut": {} },
    {},
    {},
    { "glimt.tilgang.v1": "x" },
  );
  const inn = lagInnlogging(m);
  await inn.loggUt({
    base: "https://sky.example.org:18686",
    token,
    os: "https://sky.example.org:8443",
    kilde: "skjold",
  });
  assert.equal(inn.tilstand(), "utlogget");
  assert.equal(trygg.size, 0);
  await inn.loggUt({
    base: "https://glimt.example.org",
    token: "enhet",
    os: "",
    kilde: "lokal",
  });
  assert.deepEqual(
    kall.map((k) => k.url),
    [
      "https://sky.example.org:8443/session/glimt",
      "https://sky.example.org:18686/studio/logout",
      "https://glimt.example.org/api/enhet/ut",
    ],
  );
  assert.equal(kall[0].method, "DELETE");
  assert.equal(kall[0].headers.Authorization, "Bearer " + token);
  assert.ok(!("Origin" in kall[0].headers) && !("Cookie" in kall[0].headers));
  // Uten kontakt glemmer enheten tilgangen likevel.
  await ny({}).loggUt({
    base: "https://glimt.example.org",
    token: "x",
    os: "",
    kilde: "lokal",
  });
});
