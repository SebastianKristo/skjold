import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
const require = createRequire(import.meta.url);
require.extensions[".ts"] = (mod, path) =>
  mod._compile(
    ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    path,
  );
const { trialDate, parseDocument, parsePlan } = require("./schedule.ts");
test("Prøvetid fra i dag, inkludert månedsskifte", () => {
  assert.equal(trialDate("14 dager gratis", "2026-12-21"), "2027-01-04");
  assert.equal(trialDate("1 måned gratis", "2026-01-31"), "2026-02-28");
  assert.equal(trialDate("3 uker gratis", "2026-12-21"), "2027-01-11");
});
test("Forslag fra skjermbilde og PDF", () => {
  const plan = parseDocument(
    "App Store\nNetflix\n149,00 kr monthly\nRenews 2027-01-21",
    "2026-12-21",
  );
  assert.equal(plan.name, "Netflix");
  assert.equal(plan.price, 14900);
  assert.equal(plan.date, "2027-01-21");
  const receipt = parseDocument(
    "Spotify\nÅrlig\nTotal NOK 999,00\n21.01.2027",
    "2026-12-21",
  );
  assert.equal(receipt.price, 99900);
  assert.equal(receipt.interval, "Årlig");
  assert.equal(parseDocument("Netflix\n149 kr").date, "");
});
