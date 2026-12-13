// Brukernavn og passord på Skjold-kontoen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { lagMiniflare, api, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare(); });
after(async () => { await mf.dispose(); });

const inn = (bruker, passord) => mf.dispatchFetch(B + "/api/inn/passord", { method: "POST", headers: { "content-type": "application/json", origin: B }, body: JSON.stringify({ bruker, passord }) });

test("passord: sett brukernavn og passord, og logg inn med begge", async () => {
  assert.equal((await api(mf, "POST", "/api/hjem/konto/passord", "kari@test.no", { brukernavn: "Kari", passord: "kort" })).status, 400);
  assert.equal((await api(mf, "POST", "/api/hjem/konto/passord", "kari@test.no", { brukernavn: "kari", passord: "kari" + "x".repeat(0) })).status, 400);
  const r = await api(mf, "POST", "/api/hjem/konto/passord", "kari@test.no", { brukernavn: "kari", passord: "lang og trygg 2027" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual((await api(mf, "GET", "/api/hjem/konto/passord", "kari@test.no")).data.brukernavn, "kari");
  // brukernavnet er unikt
  assert.equal((await api(mf, "POST", "/api/hjem/konto/passord", "ola@test.no", { brukernavn: "kari" })).status, 409);

  assert.equal((await inn("kari", "feil passord!!")).status, 401);
  assert.equal((await inn("ukjent", "lang og trygg 2027")).status, 401);
  for (const hvem of ["kari", "Kari@Test.no"]) {
    const ok = await inn(hvem, "lang og trygg 2027");
    assert.equal(ok.status, 200);
    const j = await ok.json(); assert.equal(j.epost, "kari@test.no"); assert.equal(j.tofa, false);
    const cookies = ok.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const meg = await (await mf.dispatchFetch(B + "/api/hjem/meg", { headers: { cookie: cookies } })).json();
    assert.equal(meg.epost, "kari@test.no"); assert.equal(meg.tofaOk, true);
  }
  // nytt passord krever det gamle
  assert.equal((await api(mf, "POST", "/api/hjem/konto/passord", "kari@test.no", { passord: "enda lengre passord 1", gammelt: "feil" })).status, 401);
  assert.equal((await api(mf, "POST", "/api/hjem/konto/passord", "kari@test.no", { passord: "enda lengre passord 1", gammelt: "lang og trygg 2027" })).status, 200);
  assert.equal((await inn("kari", "lang og trygg 2027")).status, 401);
  assert.equal((await inn("kari", "enda lengre passord 1")).status, 200);
  // fjernet: virker ikke lenger
  await api(mf, "DELETE", "/api/hjem/konto/passord", "kari@test.no");
  assert.equal((await inn("kari", "enda lengre passord 1")).status, 401);
});

test("passord: feil opphav avvises", async () => {
  const r = await mf.dispatchFetch(B + "/api/inn/passord", { method: "POST", headers: { "content-type": "application/json", origin: "https://ond.eksempel.no" }, body: "{}" });
  assert.equal(r.status, 403);
});

test("passord: passord fra kjente datalekkasjer avvises (bare fem tegn av SHA-1 sendes), og sjekken stenger aldri ute", async () => {
  const { createHash } = await import("node:crypto");
  const LEKKET = "sommer2024sommer";
  const h = createHash("sha1").update(LEKKET).digest("hex").toUpperCase();
  const kall = [];
  let nede = false;
  const hibp = async (req) => {
    const u = new URL(req.url);
    kall.push({ url: u.toString(), padding: req.headers.get("add-padding") });
    if (nede) return new Response("feil", { status: 503 });
    if (u.origin !== "https://api.pwnedpasswords.com" || !u.pathname.startsWith("/range/")) return new Response("ukjent", { status: 404 });
    const pre = u.pathname.slice(7);
    const linjer = ["0000000000000000000000000000000000A:0", "1111111111111111111111111111111111B:3"];
    if (pre === h.slice(0, 5)) linjer.push(h.slice(5) + ":12345");
    return new Response(linjer.join("\r\n"), { headers: { "content-type": "text/plain" } });
  };
  const mf2 = lagMiniflare({ bindings: { PASSORD_LEKKASJESJEKK: "" }, outboundService: hibp });
  try {
    const r = await api(mf2, "POST", "/api/hjem/konto/passord", "lekk@test.no", { brukernavn: "lekk", passord: LEKKET });
    assert.equal(r.status, 400);
    assert.match(r.data.feil, /datalekkasjer/);
    assert.equal(kall.length, 1);
    assert.equal(kall[0].url, "https://api.pwnedpasswords.com/range/" + h.slice(0, 5), "bare prefikset sendes");
    assert.equal(kall[0].padding, "true");
    assert.ok(!kall[0].url.includes(LEKKET));
    // et passord som ikke finnes i lekkasjene, godtas
    assert.equal((await api(mf2, "POST", "/api/hjem/konto/passord", "lekk@test.no", { brukernavn: "lekk", passord: "et helt eget passord 77" })).status, 200);
    // tjenesten svarer ikke: passordet godtas (sjekken skal aldri stenge noen ute)
    nede = true;
    assert.equal((await api(mf2, "POST", "/api/hjem/konto/passord", "lekk2@test.no", { passord: LEKKET })).status, 200);
  } finally { await mf2.dispose(); }
});
