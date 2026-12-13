// Ny bekreftelse for viktige endringer: passord, totrinn, passkeys, koblingsnøkler og egne apper krever at økten er
// bekreftet de siste minuttene (her FERSK_SEK=1 sekund, i drift 10 minutter). Ellers 403 bekreft_igjen.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { lagMiniflare, B } from "./hjelp.mjs";

let mf;
before(() => { mf = lagMiniflare({ bindings: { FERSK_SEK: "1" } }); });
after(async () => { await mf.dispose(); });

const vent = (ms) => new Promise((r) => setTimeout(r, ms));
function totp(h32, steg = Math.floor(Date.now() / 30000)) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0; const b = [];
  for (const c of h32) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { b.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  const buf = Buffer.alloc(8); buf.writeUInt32BE(Math.floor(steg / 2 ** 32), 0); buf.writeUInt32BE(steg >>> 0, 4);
  const h = createHmac("sha1", Buffer.from(b)).update(buf).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, "0");
}

/** Én nettleser: samme økt-cookie på alle kallene. */
async function nettleser(bruker, ip) {
  let cookie = "";
  const kall = async (metode, sti, kropp) => {
    const r = await mf.dispatchFetch(B + sti, { method: metode, headers: { "x-skjold-user": bruker, "cf-connecting-ip": ip, ...(cookie ? { cookie } : {}),
      ...(kropp ? { "content-type": "application/json" } : {}) }, body: kropp ? JSON.stringify(kropp) : undefined });
    const sc = r.headers.get("set-cookie") || "";
    const m = /skjold_okt=[^;]+/.exec(sc);
    if (m) cookie = m[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  await kall("GET", "/api/hjem/meg");
  return kall;
}

test("uten passord, passkey eller totrinn er det ingenting å bekrefte med: endringen går gjennom", async () => {
  const k = await nettleser("ingen@test.no", "203.0.113.41");
  await vent(2100);
  assert.equal((await k("POST", "/api/hjem/konto/passord", { passord: "Lang-og-trygg-frase-2027" })).status, 200);
});

test("med passord: gammel økt må bekrefte med passordet før passordet fjernes eller koblingsnøkler lages", async () => {
  const k = await nettleser("pass@test.no", "203.0.113.42");
  assert.equal((await k("POST", "/api/hjem/konto/passord", { passord: "Lang-og-trygg-frase-2027" })).status, 200);   // fersk økt
  await vent(2100);
  const nei = await k("DELETE", "/api/hjem/konto/passord");
  assert.equal(nei.status, 403);
  assert.equal(nei.data.error, "bekreft_igjen");
  assert.deepEqual(nei.data.metoder, ["passord"]);
  assert.equal((await k("POST", "/api/hjem/konto/autokobling", { navn: "Ny" })).data.error, "bekreft_igjen");
  assert.equal((await k("POST", "/api/hjem/konto/apper", { navn: "App", redirects: ["https://app.eksempel.no/cb"] })).data.error, "bekreft_igjen");
  // vanlige ting virker som før
  assert.equal((await k("GET", "/api/hjem/konto")).status, 200);
  assert.equal((await k("PATCH", "/api/hjem/konto", { navn: "Per" })).status, 200);
  // feil passord, så riktig
  assert.equal((await k("POST", "/api/hjem/konto/bekreft/passord", { passord: "feil-feil-feil" })).status, 401);
  assert.equal((await k("POST", "/api/hjem/konto/bekreft/passord", { passord: "Lang-og-trygg-frase-2027" })).status, 200);
  assert.equal((await k("DELETE", "/api/hjem/konto/passord")).status, 200);
  // aktiviteten viser bekreftelsen
  const a = (await k("GET", "/api/hjem/konto/aktivitet")).data;
  assert.ok((a.hendelser || a).some((h) => h.type === "bekreftet" && h.tekst === "passord"));
});

test("med totrinn: passord holder ikke, kode eller passkey kreves", async () => {
  const k = await nettleser("tofa@test.no", "203.0.113.43");
  assert.equal((await k("POST", "/api/hjem/konto/passord", { passord: "Lang-og-trygg-frase-2027" })).status, 200);
  const st = await k("POST", "/api/hjem/konto/2fa/start", {});
  const akt = await k("POST", "/api/hjem/konto/2fa/aktiver", { kode: totp(st.data.hemmelighet) });
  assert.equal(akt.status, 200);
  await vent(2100);
  const nei = await k("POST", "/api/hjem/konto/autokobling", { navn: "Ny" });
  assert.equal(nei.status, 403);
  assert.deepEqual(nei.data.metoder, ["kode"]);
  assert.equal((await k("POST", "/api/hjem/konto/passkey/start", { type: "passkey" })).data.error, "bekreft_igjen");
  assert.equal((await k("POST", "/api/hjem/konto/bekreft/passord", { passord: "Lang-og-trygg-frase-2027" })).status, 400);
  assert.equal((await k("POST", "/api/hjem/konto/2fa/bekreft", { kode: akt.data.reservekoder[0] })).status, 200);
  const ja = await k("POST", "/api/hjem/konto/autokobling", { navn: "Ny" });
  assert.equal(ja.status, 200, JSON.stringify(ja.data));
  // og etter en stund må det bekreftes igjen
  await vent(2100);
  assert.equal((await k("DELETE", "/api/hjem/konto/passord")).data.error, "bekreft_igjen");
  // å slå av kodeappen krever en gyldig kode i seg selv, og den gjør økten fersk
  const av = await k("POST", "/api/hjem/konto/2fa/av", { kode: akt.data.reservekoder[1] });
  assert.equal(av.status, 200, JSON.stringify(av.data));
  assert.equal((await k("DELETE", "/api/hjem/konto/passord")).status, 200);
});

test("en ny økt (nettopp logget inn) er fersk", async () => {
  const k = await nettleser("ny@test.no", "203.0.113.44");
  assert.equal((await k("POST", "/api/hjem/konto/passord", { passord: "Lang-og-trygg-frase-2027" })).status, 200);
  const k2 = await nettleser("ny@test.no", "203.0.113.44");   // ny innlogging i en annen nettleser
  assert.equal((await k2("DELETE", "/api/hjem/konto/passord")).status, 200);
});
