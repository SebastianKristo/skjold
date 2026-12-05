// Android-appen (nettleser/android) har sin egen Kotlin-utgave av kryptering og fletting.
// Testvektorene i nettleser/android/kjerne/src/test/resources/testvektorer.json er laget med denne utvidelsens
// lib/kjerne.js (lag-testvektorer.mjs), og «fraKotlin» er blokker laget av Kotlin-koden.
// Her sjekker vi begge veier: at vektorene fortsatt stemmer med kjerne.js, og at Node kan lese det Android skriver.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { utledNokkel, importerNokkel, dekodBlokk, flettBokmerker, flettHistorikk } from "../lib/kjerne.js";

const vektorer = JSON.parse(
  readFileSync(new URL("../../android/kjerne/src/test/resources/testvektorer.json", import.meta.url), "utf8"),
);
const hex = (b) => Buffer.from(b).toString("hex");
const nokkel = (h) => importerNokkel(Buffer.from(h, "hex"));

test("Android: nøklene i testvektorene stemmer med kjerne.js", async () => {
  for (const v of vektorer.nokler) {
    assert.equal(hex(await utledNokkel(v.frase, v.epost, v.runder)), v.nokkel, v.frase);
  }
});

test("Android: Node kan lese blokker laget av Kotlin-koden", async () => {
  assert.ok(vektorer.fraKotlin.length > 0);
  for (const v of vektorer.fraKotlin) {
    assert.deepEqual(await dekodBlokk(v.data, await nokkel(v.nokkel)), v.innhold);
  }
});

test("Android: blokkene og flettingen i testvektorene stemmer med kjerne.js", async () => {
  for (const v of vektorer.blokker) {
    assert.deepEqual(await dekodBlokk(v.data, await nokkel(v.nokkel)), v.innhold);
  }
  for (const t of vektorer.flett.bokmerker) assert.deepEqual(flettBokmerker(t.lokal, t.sky, t.base), t.ut, t.navn);
  for (const t of vektorer.flett.historikk) assert.deepEqual(flettHistorikk(t.lokal, t.sky, t.maks), t.ut, t.navn);
});
