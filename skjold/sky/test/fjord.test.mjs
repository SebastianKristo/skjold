import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare({ cf: false }); });
after(async () => { await mf.dispose(); });

const kall = (sti, data, headers = {}) => mf.dispatchFetch(B + "/api/inn/" + sti, {
  method: "POST", headers: { origin: B, "content-type": "application/json", ...headers }, body: JSON.stringify(data),
});
const start = async () => (await kall("qr/start", {})).json();
const cookies = r => r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");

test("QR trenger en innlogget telefon, kontrollkode og den opprinnelige nettleseren", async () => {
  const bruker = "mobil@test.no";
  const mobil = await api(mf, "GET", "/api/hjem/meg", bruker);
  const h = { "x-skjold-user": bruker, cookie: cookies(mobil) };
  const { id, hemmelig, kode, bilde } = await start();
  assert.ok(bilde.d.startsWith("M"));
  const gammel = await mf.dispatchFetch(B + "/inn?qr=" + id, { headers: h });
  assert.match(await gammel.text(), /Godkjenn innlogging/);
  const side = await mf.dispatchFetch(B + "/inn/qr?qr=" + id, { headers: h });
  const visning = await side.text();
  assert.match(visning, /Godkjenn innlogging/);
  assert.match(visning, /class="bekreft"/);
  assert.match(visning, /inputmode="numeric"/);
  assert.match(visning, /id="nei">Avvis/);
  assert.ok(!visning.includes(hemmelig));
  const css = await mf.dispatchFetch(B + "/api/inn/bekreft.css");
  assert.match(css.headers.get("content-type"), /text\/css/);
  assert.match(await css.text(), /fjord\.jpg/);
  assert.equal((await kall("qr/svar", { id, kode })).status, 401);
  assert.equal((await kall("qr/svar", { id, kode }, { ...h, origin: "https://annet.test" })).status, 403);
  assert.equal((await kall("qr/fullfor", { id, hemmelig })).status, 410);
  assert.equal((await kall("qr/svar", { id, kode }, h)).status, 200);
  assert.equal((await kall("qr/fullfor", { id, hemmelig: "x".repeat(43) })).status, 410);
  const status = await (await kall("qr/status", { id, hemmelig })).json();
  assert.ok(status.konto);
  const svar = await Promise.all([1, 2].map(() => kall("qr/fullfor", { id, hemmelig })));
  assert.deepEqual(svar.map(r => r.status).sort(), [200, 410]);
  const cookie = cookies(svar.find(r => r.ok));
  const meg = await (await mf.dispatchFetch(B + "/api/hjem/meg", { headers: { cookie } })).json();
  assert.equal(meg.epost, bruker);
});

test("avvist QR, utlogging på telefonen og tre feil koder avbryter innloggingen", async () => {
  for (const valg of ["avvis", "ut", "feil"]) {
    const bruker = valg + "@test.no";
    const mobil = await api(mf, "GET", "/api/hjem/meg", bruker);
    const h = { "x-skjold-user": bruker, cookie: cookies(mobil) };
    const { id, hemmelig, kode } = await start();
    if (valg === "feil") {
      for (let n = 0; n < 3; n++) await kall("qr/svar", { id, kode: kode === "111111" ? "222222" : "111111" }, h);
      assert.equal((await kall("qr/svar", { id, kode }, h)).status, 410);
    } else {
      assert.equal((await kall("qr/svar", { id, kode, avvis: valg === "avvis" }, h)).status, 200);
      if (valg === "ut") await api(mf, "POST", "/api/hjem/konto/logg-ut-overalt", bruker, {});
    }
    assert.equal((await kall("qr/fullfor", { id, hemmelig })).status, 410);
  }
});
