import { test } from "node:test";
import assert from "node:assert/strict";
import { oppdaterProfiler, people } from "./profiler.ts";

const [meg, annen] = people;
const lagret = (navn) => ({
  user: navn,
  names: ["Hytta"],
  defaults: { [navn]: "Hytta", [annen]: "Alle" },
  personal: { [navn]: { read: true } },
  hiddenHomes: { [navn]: ["Hytta"] },
  receiptTopics: { [navn]: { names: ["Mat"] } },
  themes: { [navn]: "system" },
  homePhotos: { Hytta: "bilde" },
  shared: [{ name: "Hytta", members: [navn, annen] }],
  entries: [{ id: 1, unassignedUser: navn }, { id: 2 }],
  queue: [{ id: 3, unassignedUser: annen }],
});

test("data lagret under det gamle profilnavnet følger med", () => {
  assert.deepEqual(oppdaterProfiler(lagret("Tidligere")), lagret(meg));
});

test("data med dagens navn er uendret, og eldre data uten feltene leses", () => {
  assert.deepEqual(oppdaterProfiler(lagret(meg)), lagret(meg));
  assert.deepEqual(oppdaterProfiler({ user: annen }), { user: annen });
});

test("verdien under dagens navn går foran en gammel", () => {
  for (const themes of [{ Tidligere: true, [meg]: false }, { [meg]: false, Tidligere: true }])
    assert.deepEqual(oppdaterProfiler({ user: meg, themes }).themes, { [meg]: false });
});
