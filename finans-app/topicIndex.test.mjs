import { test } from "node:test";
import assert from "node:assert/strict";
import { topicIndex } from "./topicIndex.ts";
const data = {
  names: ["Mat", "Skole", "Møbler"],
  items: [
    { id: "1", name: "Mat", merchant: "ICA", date: "2026-12-02" },
    {
      id: "2",
      name: "Mat",
      merchant: "Kiwi",
      date: "2026-11-03",
      amountOre: 5000,
      currency: "SEK",
    },
    { id: "device:B", name: "Skole", date: "2026-12-05" },
    { id: "3", name: "", date: null, products: ["Pæretre"] },
  ],
};
const view = {
  period: "2026-12",
  entries: [
    {
      id: "server:1",
      receiptId: "1",
      bankTotal: 12550,
      items: [{ name: "Melk", price: 3000 }],
    },
    {
      id: "B",
      merchant: "Akademika",
      items: [{ name: "Tabeller", price: 13500 }],
    },
  ],
};
test("Søk finner norske mappenavn, varelinjer og kombinasjoner i valgt periode", () => {
  const search = (q) => topicIndex(data, view, q, "");
  assert.equal(search("mobler").folders[0].name, "Møbler");
  assert.equal(search("ica mel").hits[0].amount, 12550);
  assert.equal(search("tabell").hits[0].merchant, "Akademika");
  assert.equal(search("kiwi").hits.length, 0);
  assert.equal(search("mat").folders[0].amount, 12550);
  assert.equal(topicIndex(data, view, "melk", "Skole").hits.length, 0);
});
test("Alle perioder inkluderer udaterte bilag uten å blande valutaer eller boliger", () => {
  const all = { ...view, period: "" };
  assert.equal(topicIndex(data, all, "", "").folders[0].amount, null);
  assert.equal(topicIndex(data, all, "paere", "Usortert").hits.length, 1);
  assert.equal(
    topicIndex(data, { ...all, restricted: true }, "", "").rows.length,
    2,
  );
});
