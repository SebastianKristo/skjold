import test from "node:test";
import assert from "node:assert/strict";
import { widgetData, widgetRoute } from "./widget.ts";
const days = [
  "2026-11-28",
  "2026-11-29",
  "2026-11-30",
  "2026-12-01",
  "2026-12-02",
  "2026-12-03",
  "2026-12-04",
];
const row = (date, id) => ({
  date,
  id,
  name: "Butikk",
  price: 12345,
  folder: "Hemmelig",
  account: "Privat",
});
const rows = [
  row(days[6], "server:5"),
  row(days[3], "a/b"),
  row(days[1], "3"),
  row("2026-11-25", "4"),
];
const plans = [
  row("2026-12-25", "6"),
  row("2026-12-07", "5"),
  row(days[2], "4"),
];
const data = (hide = false, offline = false) =>
  JSON.parse(widgetData(days, rows, plans, 2, hide, offline, "12.30"));
test("Uke over månedsskifte, riktig neste trekk og begrenset innhold", () => {
  const d = data();
  assert.equal(d.month, "246,90 kr");
  assert.equal(d.week, "370,35 kr");
  assert.equal(d.buys.length, 3);
  assert.equal(d.plans[0].id, "5");
  assert.deepEqual(d.bars, [0, 12345, 0, 12345, 0, 0, 12345]);
  assert.doesNotMatch(JSON.stringify(d), /Hemmelig|Privat/);
});
test("Skjulte og frakoblede widgeter får ingen butikker eller beløp", () => {
  for (const d of [data(true), data(false, true)]) {
    assert.equal(d.checks, 0);
    assert.doesNotMatch(JSON.stringify(d), /Butikk|12345|server|123,45/);
    assert.deepEqual(d.buys, []);
    assert.deepEqual(d.plans, []);
  }
  assert.ok(JSON.parse(widgetData(days, [], [], 0, false, false, "")).empty);
});
test("Lenker fra appen bevarer kjøps-ID og ignorerer Cloud-innlogging og andre handlinger", () => {
  for (const [i, b] of data().buys.entries())
    assert.equal(
      widgetRoute("com.skjold.finans://widget/buy/" + b.id).id,
      rows[i].id,
    );
  for (const s of [
    "com.skjold.finans:/skjold-login",
    "com.skjold.finans://widget/delete",
    "com.skjold.finans://widget/buy/%zz",
  ])
    assert.equal(widgetRoute(s), null);
});
