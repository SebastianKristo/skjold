const ts = require("typescript"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
require.extensions[".ts"] = (m, name) =>
  m._compile(
    ts.transpileModule(fs.readFileSync(name, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    name,
  );
const { parsePosten, applyPosten } = require("./posten.ts");
const { history, status } = require("./data.ts");
const row = (title, time, place) =>
  '<li><div class="hds-styled-html">' +
  title +
  "</div><button>Les mer</button><p>11. november 2026 kl. " +
  time +
  " · " +
  place +
  "</p></li>";
const rows =
  row("På terminal", "12:00", "5003 BERGEN") +
  row("Underveis", "11:00", "") +
  row("På terminal", "10:00", "0024 OSLO");
const html =
  '<main><h2 data-testid="parcel-status-heading">Underveis</h2><div data-testid="parcel-history"><ol>' +
  rows +
  "</ol><ol>" +
  rows +
  "</ol></div></main>";
const p = applyPosten({ id: "DEMO123", seen: true }, parsePosten(html));
assert.equal(history(p).length, 3);
assert.equal(status(p), "Underveis");
assert.equal(p.posten.scans[0].place, "5003 Bergen");
assert.equal(p.posten.scans[1].point, undefined);
assert.ok(p.posten.scans[2].point);
assert.equal(
  applyPosten(p, parsePosten(html.replace("Underveis", "Levert"))).seen,
  false,
);
assert.throws(() => parsePosten("error"));
assert.throws(
  () =>
    parsePosten('<main data-testid="multiple-consignments-in-result"></main>'),
  /Flere/,
);
if (process.argv[2]) {
  const sample = parsePosten(fs.readFileSync(process.argv[2], "utf8"));
  console.log(
    sample.heading,
    sample.scans.length,
    sample.scans.map((s) => s.point),
  );
  assert.equal(sample.scans.length, 1);
  assert.equal(sample.scans[0].point, undefined);
}
console.log("OK");
module.exports = { html };
const { parseNord } = require("./posten.ts");
const table = [
  { _1: 2, _15: 16, _17: 18 },
  "eventSet",
  [3, 4],
  { _5: 6, _7: 8 },
  { _5: 9, _7: 10, _11: 12, _13: 14 },
  "description",
  "Utlevert",
  "dateIso",
  "2026-11-25T13:20:00+01:00",
  "Sortert",
  "2026-11-24T12:10:00+01:00",
  "postalCode",
  "0024",
  "city",
  "OSLO",
  "senderName",
  "Butikk AS",
  "recipientAddress",
  { _11: 12, _13: 14 },
];
const collapsed =
  html
    .replace(rows + "</ol><ol>" + rows, row("Utlevert", "13:20", ""))
    .replace("Underveis", "Pakken er utlevert") +
  "<script>window.__reactRouterContext.streamController.enqueue(" +
  JSON.stringify(JSON.stringify(table)) +
  ");</script>";
const result = applyPosten({}, parsePosten(collapsed));
assert.equal(result.posten.addresses.sender.person, "Butikk AS");
assert.equal(result.posten.addresses.recipient.zip, "0024");
assert.equal(result.stage, 3);
assert.equal(result.posten.scans.length, 2);
assert.ok(result.posten.scans[1].point);
const nord = (obj) =>
  '<script data-page="app" type="application/json">' +
  JSON.stringify(obj) +
  "</script>";
assert.throws(
  () => parseNord(nord({ component: "Errors/ShipmentNotFound" }), "12345"),
  /PostNord finner/,
);
const sampleNord = nord({
  props: {
    shipment: {
      sender_name: "Eksempel AS",
      recipient: {
        name: "A***",
        address: { postal_code: "0550", city: "Oslo" },
      },
      delivery_address: {
        street: "Testgata 8B",
        postal_code: "0123",
        city: "Oslo",
      },
      status: { title: "Levert" },
      parcels: [
        {
          events: [
            {
              status: "delivered_light",
              text: "Utlevert",
              location_name: "Oslo",
              created_at: "2026-10-21T08:30:00",
            },
          ],
        },
      ],
    },
  },
});
assert.ok(parseNord(sampleNord, "12345").scans[0].point);

const contacts = parseNord(sampleNord, "12345").addresses;
assert.deepEqual(contacts.sender, { person: "Eksempel AS" });
assert.deepEqual(contacts.recipient, { zip: "0550", town: "Oslo" });
assert.equal(contacts.delivery.street, "Testgata 8B");
assert.equal(parsePosten(html).addresses, undefined);
