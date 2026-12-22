import { test } from "node:test";
import assert from "node:assert/strict";
import { localTopic, defaultNames } from "./topics.ts";
test("lokal sortering bruker kontekst og bevarer bolig og kategori", () => {
  const row = {
    merchant: "Byggfirma",
    folder: "Hytte",
    items: [{ name: "Grunnarbeid basseng" }],
    category: "Bolig",
  };
  assert.equal(localTopic(row, defaultNames), "Basseng");
  assert.equal(row.folder, "Hytte");
  assert.equal(
    localTopic({ ...row, items: [], merchant: "ICA Maxi" }, defaultNames),
    "Mat",
  );
  assert.equal(
    localTopic({ ...row, project: "Utestue" }, [...defaultNames, "Utestue"]),
    "Utestue",
  );
  assert.equal(localTopic({ ...row, items: [] }, defaultNames), "");
});
import { learnedTopic } from "./topics.ts";
test("bare nye og lignende bilag lærer av flytting på enheten", () => {
  const first = {
    id: "a",
    merchant: "Butikk",
    items: [{ name: "Filterpumpe" }],
  };
  const next = { ...first, id: "b" };
  const state = {
    seen: { "device:a": 1, "device:b": 2 },
    learnedAt: { "device:a": 1 },
    choices: { "device:a": "Basseng" },
  };
  const classify = (row) =>
    learnedTopic(row, [first, next], state, defaultNames);
  assert.equal(classify(next), "Basseng");
  assert.equal(classify(first), undefined);
  assert.equal(
    classify({ ...next, items: [{ name: "Plantejord" }] }),
    undefined,
  );
  delete state.choices["device:a"];
  assert.equal(classify(next), undefined);
});
test("Bygg og verktøy viker for et konkret prosjekt", () => {
  const row = { merchant: "Bauhaus", items: [{ name: "Varekjøp" }] };
  const names = [...defaultNames, "Bygg og verktøy"];
  assert.equal(localTopic(row, names), "Bygg og verktøy");
  assert.equal(localTopic({ ...row, project: "Basseng" }, names), "Basseng");
});
