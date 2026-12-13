import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NYHETER, settVedInstallasjon } from "../felles/nyheter.js";

const ark = readFileSync(new URL("../start/hva-er-nytt.js", import.meta.url), "utf8");

test("nyheter: 2–6, unike id-er, korte tekster og en tegning til hver", () => {
  assert.ok(NYHETER.length >= 2 && NYHETER.length <= 6);
  assert.equal(new Set(NYHETER.map((n) => n.id)).size, NYHETER.length);
  for (const n of NYHETER) {
    assert.match(n.id, /^[a-z0-9-]+$/);
    assert.ok(n.tittel.length <= 40, n.id);
    assert.ok(n.tekst.length <= 220, n.id);
    assert.ok(new RegExp(`^\\s+'?${n.illustrasjon}'?: \``, "m").test(ark), `tegningen finnes: ${n.illustrasjon}`);
  }
});

test("nyheter: ny installasjon = alt sett, oppdatering = ingenting sett, lagret valg endres ikke", () => {
  assert.deepEqual(settVedInstallasjon("install", undefined), NYHETER.map((n) => n.id));
  assert.deepEqual(settVedInstallasjon("update", undefined), []);
  assert.equal(settVedInstallasjon("update", ["kontoboks"]), null);
  assert.equal(settVedInstallasjon("install", []), null);
  assert.equal(settVedInstallasjon("browser_update", undefined), null);
});
