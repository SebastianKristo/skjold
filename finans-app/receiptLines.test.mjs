import test from "node:test";
import assert from "node:assert/strict";
import { receiptLines, receiptCategory } from "./receiptLines.ts";
test("Norwegian receipt with tax suffix, split price and tender", () => {
  const { items, total } = receiptLines([
    "KIWI",
    "BRØD 42,90 A",
    "KYLLINGFILET 229 , 90",
    "GRØNNSAKER",
    "114,70",
    "SUM 387,50",
    "VISA 387,50",
  ]);
  assert.deepEqual(items, [
    { name: "BRØD", price: 4290 },
    { name: "KYLLINGFILET", price: 22990 },
    { name: "GRØNNSAKER", price: 11470 },
  ]);
  assert.equal(total, 38750);
  assert.equal(receiptCategory("", items), "Dagligvarer");
});
test("quantity and payment lines", () => {
  const { items, total } = receiptLines([
    "SKRUER",
    "2 stk x 49,00 98,00",
    "MVA 19,60",
    "Å betale 98,00",
  ]);
  assert.deepEqual(items, [{ name: "SKRUER", price: 9800 }]);
  assert.equal(total, 9800);
  assert.equal(receiptCategory("Biltema", items), "Vedlikehold");
  assert.equal(receiptCategory("", []), "Annet");
});
import { mergeReceiptPages } from "./receiptLines.ts";
test("long receipt preserves repeated purchases and joins overlapping pages", () => {
  const text = mergeReceiptPages([
    "KIWI\nMELK 20,00\nMELK 20,00\nRIS 30,00",
    "melk 20.00\nRIS   30,00\nOST 45,00",
    "OST 45,00\nSUM 115,00",
  ]);
  const { items, total } = receiptLines(text.split("\n"));
  assert.deepEqual(
    items.map((i) => i.name),
    ["MELK", "MELK", "RIS", "OST"],
  );
  assert.equal(total, 11500);
  assert.equal(mergeReceiptPages(["KIWI", "BRØD 30,00"]), "KIWI\nBRØD 30,00");
});
