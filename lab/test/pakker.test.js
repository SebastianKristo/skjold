import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Hono } from "hono";
import { synk, trekkUt, mapper } from "../server/cloud/pakkepost.js";
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "pakker-"));
process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-12";
process.env.APP_PASSWORD_HASH = (
  await import("../server/auth/password.js")
).hashPassword("testpassord1");
process.env.SKJOLD_PAKKEPOST = "1";
delete process.env.MOCK_DATA;
const { OWNER, q } = await import("../server/db.js");
await import("../server/finans/routes.js");
const { lagreSkjoldKonto } = await import("../server/cloud/konto.js");
const { skjoldAppKode, skjoldAppForesporsel, mountAppLogin } =
  await import("../server/auth/app-login.js");
const { importer, default: api } = await import("../server/sporing/pakker.js");
const { detect, fetchStatus, trackUrl } =
  await import("../server/sporing/carriers.js");
const app = new Hono();
mountAppLogin(app);
app.route("/api/pakker", api);
const info = {
  client: "skjoldpakker",
  redirect: "parcelpocket://auth",
  state: "test123456",
  cc: createHash("sha256").update("v".repeat(50)).digest("base64url"),
};
const post = (path, b) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(b),
  });
test("Pakker får bare pakkesesjon. Eierskap, engangskode, arkiv og utlogging", async () => {
  lagreSkjoldKonto(OWNER, { sub: "testkonto1" });
  assert.ok(
    skjoldAppForesporsel({ ...info, redirect: "parcelpocket://annen" }).error,
  );
  const { code } = skjoldAppKode(OWNER, skjoldAppForesporsel(info));
  const body = { ...info, code, code_verifier: "v".repeat(50) };
  const login = await post("/api/auth/token", body);
  assert.equal(login.status, 200);
  const { token, scopes } = await login.json();
  assert.deepEqual(scopes, ["pakker"]);
  assert.equal((await post("/api/auth/token", body)).status, 400);
  assert.equal((await app.request("/api/pakker")).status, 401);
  const call = (path = "", method = "GET", b) =>
    app.request("/api/pakker" + path, {
      method,
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify(b),
    });
  const p = { trackingNo: "RR123456789NL" };
  assert.equal((await (await call("", "POST", p)).json()).created, true);
  assert.equal((await (await call("", "POST", p)).json()).created, false);
  const { items } = await (await call()).json();
  assert.equal(items.length, 1);
  assert.equal(items[0].carrier, "PostNL");
  assert.equal(
    (await call("/" + items[0].id, "PUT", { archived: true })).status,
    200,
  );
  assert.equal((await (await call()).json()).items[0].archived, true);
  q("UPDATE hl_shipments SET user_id=? WHERE id=?").run("test2", items[0].id);
  assert.equal(
    (await call("/" + items[0].id, "PUT", { archived: false })).status,
    404,
  );
  assert.deepEqual((await (await call()).json()).items, []);
  await call("/logout", "POST");
  assert.equal((await call()).status, 401);
});
test("Gratis oppslag bruker ikke betalte reserver", async () => {
  for (const c of ["amazon", "dhl", "ups", "postnl", "other"])
    await assert.rejects(
      fetchStatus(c, "1234567890", { gratis: true, allowParcelsapp: true }),
      /e-post/,
    );
  for (const [land, id] of Object.entries({
    NL: "postnl",
    DE: "deutschepost",
    ES: "correos",
    GB: "royalmail",
    US: "usps",
    FI: "posti",
    CN: "aliexpress",
  }))
    assert.equal(detect("RR123456789" + land), id);
  assert.equal(
    trackUrl("postnl", "RR123456789NL"),
    "https://tracking.postnl.nl/track-and-trace/?lang=en",
  );
});
test("E-post fra utlandet, viderelevering og ny levering av samme melding", () => {
  const [x, ...andre] = trekkUt({
    messageId: "melding1",
    subject: "Pakken er på vei",
    text: "Tracking number: LP12345678901234\nLocal tracking number: RR123456789NO",
  });
  assert.equal(andre.length, 0);
  assert.equal(x.localCarrier, "posten");
  assert.equal(x.status, "in_transit");
  assert.equal(importer(OWNER, x), true);
  assert.equal(importer(OWNER, x), false);
  const [y] = trekkUt({
    messageId: "melding2",
    subject: "Pakken din er levert",
    text: "Sporingsnummer: RR123456789NO",
  });
  assert.equal(importer(OWNER, y), true);
  assert.equal(
    q("SELECT status FROM hl_shipments WHERE user_id=?").get(OWNER).status,
    "delivered",
  );
  assert.equal(
    q("SELECT COUNT(*) n FROM hl_shipments WHERE user_id=?").get(OWNER).n,
    1,
  );
  assert.deepEqual(
    trekkUt({ subject: "Ordre", text: "Ordrenummer 123456789" }),
    [],
  );
  assert.equal(
    trekkUt({ subject: "Versandt", text: "Sendungsnummer: RR123456789DE" })[0]
      .carrier,
    "deutschepost",
  );
  assert.equal(
    trekkUt({
      subject: "En camino",
      text: "Número de seguimiento: RR123456789ES",
    })[0].carrier,
    "correos",
  );
});
test("Ingen innboks, ingen lesing uten samtykke, ingen fremdrift ved full kø", async () => {
  const folders = [
    { path: "INBOX" },
    { path: "Sent", specialUse: "\\Sent" },
    { path: "Folders/Pakker" },
  ];
  assert.deepEqual(mapper(folders), ["Folders/Pakker"]);
  const calls = [];
  const client = {
    list: async () => folders,
    mailboxOpen: async (path, opts) => {
      calls.push([path, opts]);
      return { exists: 1, uidValidity: 2 };
    },
    search: async () => [4],
    fetchOne: async () => ({
      size: Buffer.byteLength(
        "Subject: Shipped\r\n\r\nTracking number: TBA123456789012",
      ),
      source: Buffer.from(
        "Subject: Shipped\r\n\r\nTracking number: TBA123456789012",
      ),
    }),
  };
  const pos = {},
    save = async (x) => Object.assign(pos, x);
  const run = (enabled, folder, ok) =>
    synk(
      client,
      async (path, b) =>
        path === "config" ? { provider: "gmail", enabled, folder } : { ok },
      pos,
      save,
      "gmail",
    );
  await run(false, null);
  await assert.rejects(run(true, "INBOX"));
  assert.deepEqual(calls, []);
  await assert.rejects(run(true, "Folders/Pakker", false));
  assert.deepEqual(pos, {});
  await run(true, "Folders/Pakker", true);
  assert.deepEqual(calls[0], ["Folders/Pakker", { readOnly: true }]);
  assert.deepEqual(Object.values(pos), [4]);
});
test("Strukturert ParcelDelivery gir bare sporingsfelt", () => {
  const [x] = trekkUt({
    messageId: "en",
    html: '<script type="application/ld+json">{"@type":"Order","orderDelivery":{"@type":"ParcelDelivery","trackingNumber":"TBA123456789012","address":"privat"}}</script>',
  });
  assert.equal(x.carrier, "amazon");
  assert.equal(JSON.stringify(x).includes("privat"), false);
});
test("Cloud henter kun for koblet konto, kvitterer etter lagring og følger lokalt nummer", async (t) => {
  const { kv } = await import("../server/db.js");
  const { sealSecret } = await import("../server/settings.js");
  const { hentPost } = await import("../server/sporing/pakker.js");
  const { trk42 } = await import("../server/sporing/shipments.js");
  kv.set(OWNER, "skjold_cloud", {
    cloudUrl: "https://cloud.example.org",
    servere: { lab: { serverId: "lab-test", hemmelighet: sealSecret("test") } },
  });
  const [item] = trekkUt({
    subject: "Shipped",
    text: "Tracking number: RR123456789ES\nLast mile tracking number: RR987654321NO",
    messageId: "test3",
  });
  const svar = await hentPost(OWNER, async (url, opts) => {
    assert.match(url, /\/mail\/packages\/pull$/);
    const body = JSON.parse(opts.body);
    assert.equal(body.sub, "testkonto1");
    if (body.ack) {
      assert.equal(body.ack, item.id);
      assert.ok(q("SELECT * FROM pakker_import WHERE hendelse=?").get(item.id));
    }
    return Response.json({ enabled: true, item: body.ack ? null : item });
  });
  assert.equal(svar.found, 1);
  const r = q("SELECT * FROM hl_shipments WHERE tracking_no=?").get(
    item.trackingNo,
  );
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return Response.json({
      consignmentSet: [
        {
          packageSet: [
            {
              eventSet: [
                { status: "DELIVERED", dateIso: "2026-12-20T12:00:00Z" },
              ],
            },
          ],
        },
      ],
    });
  });
  assert.ok(await trk42.refresh(r));
  assert.equal(calls.length, 1);
  assert.match(calls[0], /RR987654321NO/);
  assert.equal(trk42.byId(r.id).status, "delivered");
});
test("Mappenavn sendes uendret innenfor Clouds felt- og bytegrenser", async () => {
  const liste = [
    "INBOX",
    " %",
    "Test%",
    "*",
    "/test",
    "test//foo",
    "..",
    "test/.",
    "x ",
    "\n",
    "å".repeat(181),
    "Folders/A",
  ].map((path) => ({ path }));
  assert.deepEqual(mapper(liste), ["Folders/A"]);
  const navn = Array.from({ length: 220 }, (_, i) => ({
    path: "å".repeat(175) + i,
  }));
  let sendt;
  await synk(
    { list: async () => navn },
    async (path, data) => {
      sendt = data.folders;
      return { provider: "gmail", enabled: false };
    },
    {},
    null,
    "gmail",
  );
  assert.ok(sendt.length > 0 && sendt.length < 200);
  assert.ok(Buffer.byteLength(JSON.stringify(sendt)) <= 40000);
  assert.equal(sendt[0], navn[0].path);
});
