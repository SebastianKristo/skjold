import { test } from "node:test";
import assert from "node:assert/strict";
import { purchases, SessionExpired } from "./finance.ts";

const tx = {
  id: 1,
  date: "2026-12-19",
  merchant: "Butikk",
  amountOre: -2190,
  folder: "Hjemme",
  receiptId: 4,
};
const page = (items, count = items.length, nextCursor = null) =>
  JSON.stringify({ items, count, nextCursor });
test("Følger cursor, bruker øre og beholder bare kjøp", async () => {
  const result = await purchases(async (action, fields) => {
    assert.equal(action, "transactions");
    if (!fields.cursor) return page([tx], 3, "abc");
    assert.equal(fields.cursor, "abc");
    return page(
      [
        { ...tx, id: 2, amountOre: 100 },
        {
          ...tx,
          id: 3,
          amountOre: -300,
          lines: [{ description: "Brød", amount: 3 }],
        },
      ],
      3,
    );
  });
  assert.deepEqual(
    result.map((e) => e.id),
    ["server:1", "server:3"],
  );
  assert.equal(result[0].items[0].price, 2190);
  assert.equal(result[0].receipt, true);
  assert.equal(result[0].folder, "Hjemme");
  assert.equal(result[1].items[0].name, "Brød");
});
test("Avviser ufullstendig oppdatering, duplikater, feil og utløpt sesjon", async () => {
  for (const bad of [
    page([tx], 2),
    page([tx, tx]),
    page([{ ...tx, amountOre: 0.5 }]),
    "<html>",
  ]) {
    await assert.rejects(purchases(async () => bad));
  }
  await assert.rejects(
    purchases(async (_, fields) =>
      fields.cursor ? "expired" : page([tx], 2, "a"),
    ),
    SessionExpired,
  );
});
test("Ny henting erstatter tidligere data også når serverlisten er tom", async () => {
  let response = page([tx]);
  const fetchPage = async () => response;
  assert.equal((await purchases(fetchPage)).length, 1);
  response = page([]);
  assert.deepEqual(await purchases(fetchPage), []);
});
test("Rabatt eller manglende linje skjuler ikke lesbare varer", async () => {
  const [row] = await purchases(async () =>
    page([
      {
        ...tx,
        lines: [
          { description: "Sukkererter", amount: 22.9 },
          { description: "Rabatt", amount: -1 },
          { description: "Uleselig", amount: null },
        ],
      },
    ]),
  );
  assert.deepEqual(row.items, [{ name: "Sukkererter", price: 2290 }]);
  assert.equal(row.bankTotal, 2190);
});
test("Beholder hele Glimt-teksten, bilags-ID, rabatter og linjer uten pris", async () => {
  const aiLong = "Fullt sammendrag. ".repeat(35).trim();
  const [row] = await purchases(async () =>
    page([
      {
        ...tx,
        aiLong,
        aiShort: "Kort",
        lines: [
          { description: "Møbelhjul", amount: 25 },
          { description: "Rabatt", amount: -3.1 },
          { description: "Koblingslist", amount: null },
        ],
      },
    ]),
  );
  assert.equal(row.aiLong, aiLong);
  assert.equal(row.aiShort, "Kort");
  assert.equal(row.receiptId, "4");
  assert.deepEqual(
    row.receiptLines.map((l) => l.price),
    [2500, -310, null],
  );
  assert.equal(row.bankTotal, 2190);
});
