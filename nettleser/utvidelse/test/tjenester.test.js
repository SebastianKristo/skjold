import { test } from "node:test";
import assert from "node:assert/strict";
import { byggTjenester, adresseFor } from "../lib/tjenester.js";

test("tjenester: offentlig adresse foran lokal, Kontor gjennom Drive, Cloud og Konto fra Cloud", () => {
  const servere = [
    { kind: "skjold-musikk", urls: { remote: "", local: ["http://192.168.1.20:4747"] } },
    { kind: "skjold-musikk", urls: { remote: "https://musikk.eksempel.no/", local: [] } },
    { kind: "skjold-drive", urls: { remote: "", local: ["http://192.168.1.20:8484"] } },
  ];
  assert.equal(adresseFor(servere, "skjold-musikk"), "https://musikk.eksempel.no");
  const l = Object.fromEntries(byggTjenester("https://hjem.eksempel.no/", servere).map((a) => [a.id, a.url]));
  assert.equal(l.musikk, "https://musikk.eksempel.no");
  assert.equal(l.drive, "http://192.168.1.20:8484");
  assert.equal(l.kontor, "http://192.168.1.20:8484/kontor/ny");
  assert.equal(l.cloud, "https://hjem.eksempel.no/konto/?side=cloud");
  assert.equal(l.konto, "https://hjem.eksempel.no/konto/");
  assert.equal(l.media, null);
});

test("tjenester: uten servere er bare Cloud og Konto aktive", () => {
  const l = byggTjenester("https://hjem.eksempel.no", []);
  assert.deepEqual(l.filter((a) => a.url).map((a) => a.id), ["cloud", "konto"]);
  assert.equal(l.length, 12);
});
