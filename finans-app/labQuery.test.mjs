import { test } from "node:test";
import assert from "node:assert/strict";
import { labQuery } from "./labQuery.ts";
const opts = {
  account: "Alle kontoer",
  folder: "Alle eiendommer",
  info: { folders: [{ name: "Hjem", id: 22 }], summary: "privat" },
  web: true,
  model: "auto",
  requestId: "samme-id",
  history: "privat",
};
test("Bare aktiv offentlig melding", () => {
  const q =
    "Hvem er statsminister i Norge og hvem ble nylig ny landbruksminister i Norge?";
  assert.deepEqual(labQuery("Offentlig", q, opts).body, {
    messages: [{ role: "user", content: q }],
    myData: false,
    webSearch: "auto",
    model: "auto",
  });
  const next = labQuery("Offentlig", "Hva med i fjor?", {
    ...opts,
    chatId: "123",
    web: false,
  });
  assert.equal(next.body.webSearch, false);
  assert.equal(next.body.messages.length, 1);
  assert.equal(next.body.chatId, "123");
  assert.ok(!JSON.stringify(next).includes("privat"));
  assert.throws(() =>
    labQuery("Offentlig", "Hva har jeg i kalenderen i morgen?", opts),
  );
});
test("Bilag utvider aldri avgrensningen", () => {
  const search = (extra = {}, q = "Når kjøpte jeg sist skruer på Biltema?") =>
    labQuery("Bilag", q, { ...opts, ...extra }).body;
  assert.equal(search().scope, null);
  assert.deepEqual(search({ folder: "Hjem" }).scope, {
    module: "boliger",
    home_id: 22,
  });
  assert.throws(() => search({ folder: "Ukjent" }));
  assert.throws(() => search({ account: "Jobb" }));
  assert.throws(() => search({}, "a".repeat(301)));
});
test("Kalender bruker samme ID, ingen skriving", () => {
  const q = "Hva har jeg i kalenderen i morgen?";
  assert.deepEqual(labQuery("Kalender", q, opts).body, {
    text: q,
    requestId: opts.requestId,
    module: "calendar",
    webSearch: false,
  });
  assert.throws(() => labQuery("Kalender", "Opprett møte", opts));
});
test("Oppfølging bruker bare siste entydige bilag i samme søk", () => {
  const previous={receiptId:"bilag-42"};
  const next=(q,folder="Alle eiendommer")=>labQuery("Bilag",q,{...opts,folder,previous}).body;
  assert.deepEqual(next("Hva kostet det?").previous,previous);
  assert.equal(next("Vis alle kjøp").previous,undefined);
  assert.equal(next("Hva kostet det?","Hjem").previous,undefined);
});
