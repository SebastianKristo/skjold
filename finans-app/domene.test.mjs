import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hentDomene, lagreDomene } from "./SkjoldAuth.ts";
import { kanDeles } from "./SkjoldPlassholder.ts";

const nokkel = "skjold.installasjon.v1";
const eget = (verdi) => {
  const v = verdi ? { [nokkel]: verdi } : {};
  return { v, les: async (k) => v[k] ?? null, skriv: async (k, x) => { v[k] = x; } };
};
const felles = (verdi = "", mer = {}) => {
  const d = { verdi, skrevet: [], lagtInn: [], les: async () => d.verdi, skriv: async (x) => { d.skrevet.push(x); d.verdi = x; return true; },
    leggInn: async (x) => { d.lagtInn.push(x); d.verdi ||= x; return true; }, ...mer };
  return d;
};
const aldri = () => new Promise(() => {});

test("bare rene domenenavn kan deles", () => {
  for (const d of ["eksempel.no", "https://sky.eksempel.no", "skjold.local"]) assert.ok(kanDeles(d), d);
  for (const d of ["", "eksempel", "sky.eksempel.no:8443", "192.168.1.20", "https://192.168.1.20:8443", "-a.eksempel.no", "eksempel.no/sti", "a".repeat(250) + ".no"])
    assert.ok(!kanDeles(d), d);
});

test("domenet fra en annen app brukes uten å spørre, og lagres i appen", async () => {
  const e = eget(), d = felles("sky.eksempel.no");
  assert.equal(await hentDomene(e, d), "https://sky.eksempel.no");
  assert.deepEqual(e.v, { [nokkel]: "sky.eksempel.no" });
  assert.deepEqual(d.skrevet, []);
});

test("byttes domenet i en annen app, gjelder det nye ved neste innlogging", async () => {
  const e = eget("gammel.eksempel.no");
  assert.equal(await hentDomene(e, felles("ny.eksempel.no")), "https://ny.eksempel.no");
  assert.deepEqual(e.v, { [nokkel]: "ny.eksempel.no" });
});

test("tomt delt lager får domenet appen har fra før", async () => {
  const d = felles();
  assert.equal(await hentDomene(eget("sky.eksempel.no"), d), "https://sky.eksempel.no");
  // Lagt inn, ikke skrevet: ellers får et gammelt domene nytt tidspunkt.
  assert.deepEqual([d.lagtInn, d.skrevet], [["sky.eksempel.no"], []]);
  const ingen = felles();
  assert.equal(await hentDomene(eget(), ingen), "");
  assert.deepEqual([ingen.lagtInn, ingen.skrevet], [[], []]);
});

test("adresse med port eller IP blir i appen", async () => {
  for (const a of ["sky.eksempel.no:8443", "192.168.1.20:8443"]) {
    for (const d of [felles(), felles("annet.eksempel.no")]) {
      const e = eget(a);
      assert.equal(await hentDomene(e, d), "https://" + a);
      assert.deepEqual([e.v[nokkel], d.skrevet, d.lagtInn], [a, [], []]);
    }
    const e = eget(), d = felles();
    assert.equal(await lagreDomene(e, a, d), "https://" + a);
    assert.deepEqual([e.v[nokkel], d.skrevet, d.lagtInn], [a, [], []]);
  }
});

test("ugyldig verdi i det delte lageret brukes ikke og overskrives ikke", async () => {
  for (const verdi of ["ikke gyldig!", "http://sky.eksempel.no", "192.168.1.20"]) {
    const d = felles(verdi);
    assert.equal(await hentDomene(eget("sky.eksempel.no"), d), "https://sky.eksempel.no");
    assert.equal(await hentDomene(eget(), d), "");
    assert.deepEqual(d.skrevet, []);
  }
});

test("delt lager som feiler eller ikke svarer, regnes som ukjent", async () => {
  for (const les of [aldri, async () => { throw Error(); }, () => { throw Error(); }]) {
    const d = felles("", { les });
    assert.equal(await hentDomene(eget("sky.eksempel.no"), d, 20), "https://sky.eksempel.no");
    assert.equal(await hentDomene(eget(), d, 20), "");
    assert.deepEqual([d.skrevet, d.lagtInn], [[], []]);
  }
});

test("gammelt domene vinner ikke når en annen app svarer for sent", async () => {
  // Lageret svarer tomt, men kjenner et nyere domene når verdien legges inn.
  const d = felles("ny.eksempel.no", { les: async () => "" });
  const e = eget("gammel.eksempel.no");
  assert.equal(await hentDomene(e, d), "https://gammel.eksempel.no");
  assert.deepEqual([d.verdi, d.skrevet], ["ny.eksempel.no", []]);
  d.les = async () => d.verdi;
  assert.equal(await hentDomene(e, d), "https://ny.eksempel.no");
});

test("Android: appens gamle domene legges inn, bare brukerens tekst lagres", () => {
  const kode = readFileSync(new URL("SkjoldAuthEnhet.ts", import.meta.url), "utf8");
  assert.match(kode, /leggInn: async \(domene\) => NativeModules\.SkjoldPasskey\.leggInnDomene\(domene\)/);
  assert.match(kode, /skriv: async \(domene\) => NativeModules\.SkjoldPasskey\.lagreDomene\(domene\)/);
});

test("domenet brukeren skriver, lagres begge steder, og feil i det delte vises ikke", async () => {
  const d = felles("gammel.eksempel.no");
  assert.equal(await lagreDomene(eget(), "Sky.Eksempel.no", d), "https://sky.eksempel.no");
  assert.deepEqual(d.skrevet, ["sky.eksempel.no"]);
  for (const skriv of [aldri, async () => false, async () => { throw Error(); }]) {
    const e = eget();
    assert.equal(await lagreDomene(e, "sky.eksempel.no", felles("", { skriv }), 20), "https://sky.eksempel.no");
    assert.equal(e.v[nokkel], "sky.eksempel.no");
  }
});

test("iOS: appens egen nøkkelringgruppe står først, og gruppen er den samme overalt", () => {
  const les = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
  const grupper = [...les("ios/SkjoldFinans/SkjoldFinans.entitlements").matchAll(/<string>\$\(AppIdentifierPrefix\)(.*?)<\/string>/g)].map((m) => m[1]);
  assert.deepEqual(grupper, ["$(CFBundleIdentifier)", "com.skjold.finans.widgetdata", "no.kristo.skjold.installasjon"]);
  const { extra, plugins } = JSON.parse(les("app.json")).expo;
  assert.ok(extra.domeneGruppe.endsWith("." + grupper[2]));
  assert.ok(les("modules/finans-controls/ios/SharedDomain.swift").includes(`"${extra.domeneGruppe}"`));
  assert.ok(plugins.includes("../sdk/android-login/withPasskey.js"));
});
