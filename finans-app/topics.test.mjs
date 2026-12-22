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
