import test from "node:test";
import assert from "node:assert/strict";
import { purchaseSummary } from "./purchaseSummary.ts";

test("Oppsummerer en lang svensk kvittering uten å gjette på koder", () => {
  const lines = ["H15", "Baguette vete", "Citron 3st", "Klassisk Kebab", "Prosciutto Cotto", "Tandkräm 3f65kr", "Tacosås", "3f33k"];
  const answer = purchaseSummary(lines);
  assert.equal(answer, "Du kjøpte blant annet brødvarer, sitron, kebab, pålegg og tannkrem. Noen varelinjer er uklare.");
  assert.equal(lines.length, 8);
});
test("Korte lister beholder varenavn uten gjentakelser", () => {
  assert.equal(purchaseSummary(["Brød", "Brød", "Kyllingfilet"]), "Du kjøpte Brød og Kyllingfilet.");
  assert.equal(purchaseSummary(["Tabeller"]), "Du kjøpte Tabeller.");
});
test("Mangler varenavn", () => {
  assert.match(purchaseSummary([]), /ingen varelinjer/);
  assert.match(purchaseSummary(["H15", "3f33k", "Uten varenavn"]), /ikke lese/);
});
