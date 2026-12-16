// Hjerteslaget lagrer bare serveren når noe annet enn tidspunktene er endret (gratiskvoten for Durable Objects).
import { test } from "node:test";
import assert from "node:assert/strict";
import { hjerteslagEndret } from "../src/hjerteslag.js";

test("bare nye tidspunkter teller ikke som en endring", () => {
  const a = { id: "srv_1", name: "Drive", sist: 100, intervall: 120, helse: { disk: 5, t: 100 }, bolig: { id: "b", ipSett: 100 } };
  const b = { ...a, sist: 220, intervall: 120, helse: { disk: 5, t: 220 }, bolig: { id: "b", ipSett: 220 } };
  assert.equal(hjerteslagEndret(a, b), false);
});

test("nytt navn, ny versjon eller ny helse teller som en endring", () => {
  const a = { id: "srv_1", name: "Drive", version: "1.0", sist: 100, helse: { disk: 5, t: 100 } };
  assert.equal(hjerteslagEndret(a, { ...a, name: "Filer" }), true);
  assert.equal(hjerteslagEndret(a, { ...a, version: "1.1" }), true);
  assert.equal(hjerteslagEndret(a, { ...a, helse: { disk: 6, t: 220 } }), true);
});
