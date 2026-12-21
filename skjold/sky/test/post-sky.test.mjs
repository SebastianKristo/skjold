// Skjold Post i Workeren: delings-e-post fra servere, «Ny innlogging», avmelding og «Send e-post».
// En liten falsk SMTP-server på 127.0.0.1 tar imot (ukryptert, bare tillatt med DEV_INSECURE=1 og SMTP_SIKKERHET=av).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { createHmac } from "node:crypto";
import { lagMiniflare, api, B } from "./hjelp.mjs";

const post = [];   // mottatte e-poster: {fra, til[], data}
let smtp, mf, mfAv;

function falskSmtp() {
  return net.createServer((c) => {
    let buf = "", iData = false, cur = { til: [] };
    c.on("error", () => {});   // Workeren lukkes mens en bakgrunnssending pågår
    c.write("220 falsk ESMTP\r\n");
    c.on("data", (d) => {
      buf += d.toString("utf8");
      for (;;) {
        if (iData) {
          const i = buf.indexOf("\r\n.\r\n");
          if (i < 0) return;
          cur.data = buf.slice(0, i + 2).replace(/\r\n\.\./g, "\r\n."); buf = buf.slice(i + 5); iData = false;
          post.push(cur); cur = { til: [] };
          c.write("250 ok\r\n"); continue;
        }
        const i = buf.indexOf("\r\n");
        if (i < 0) return;
        const l = buf.slice(0, i); buf = buf.slice(i + 2);
        if (/^EHLO/i.test(l)) c.write("250-falsk\r\n250 8BITMIME\r\n");
        else if (/^MAIL FROM:<(.+)>/i.test(l)) { cur.fra = /<(.+)>/.exec(l)[1]; c.write("250 ok\r\n"); }
        else if (/^RCPT TO:<(.+)>/i.test(l)) { cur.til.push(/<(.+)>/.exec(l)[1]); c.write("250 ok\r\n"); }
        else if (/^DATA/i.test(l)) { iData = true; c.write("354 send\r\n"); }
        else if (/^QUIT/i.test(l)) { c.end("221 ha det\r\n"); }
        else c.write("500 ukjent\r\n");
      }
    });
  });
}

const vent = (ms) => new Promise((r) => setTimeout(r, ms));
// «Ny innlogging» sendes i bakgrunnen for hver ny økt, så e-postene finnes etter mottaker, ikke etter rekkefølge.
const til = (adr) => post.filter((e) => e.til.includes(adr));
async function ventPa(adr, n = 1, ms = 3000) {
  const slutt = Date.now() + ms;
  while (til(adr).length < n && Date.now() < slutt) await vent(20);
  return til(adr)[n - 1];
}
const tekstdel = (data) => {
  const g = /boundary="([^"]+)"/.exec(data)[1];
  return Buffer.from(data.split("--" + g)[1].split("\r\n\r\n")[1].replace(/\s+/g, ""), "base64").toString("utf8");
};

before(async () => {
  smtp = falskSmtp().listen(0, "127.0.0.1");
  await new Promise((r) => smtp.on("listening", r));
  mf = lagMiniflare({ bindings: { OWNER_EMAILS: "sjef@skjold.no", SMTP_VERT: "127.0.0.1", SMTP_PORT: String(smtp.address().port), SMTP_SIKKERHET: "av", OIDC_ISSUER: "https://sky.test",
    SMTP_BRUKER: "ikke-svar@skjold-lab.com", SMTP_TOKEN: "test-token", SMTP_TOKENS: '{"hei@skjold-lab.com":"test-token-2"}' } });
  mfAv = lagMiniflare({ bindings: { OWNER_EMAILS: "sjef@skjold.no" } });   // uten Skjold Post
});
after(async () => { await mf.dispose(); await mfAv.dispose(); smtp.close(); });

async function lagServer(m, eier = "ola@test.no", kind = "skjold-drive") {
  const { nokkel } = (await api(m, "POST", "/api/hjem/konto/autokobling", eier, { navn: "Drive" })).data;
  const r = await m.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ kind, name: "Drive hjemme", version: "1.0", port: 8484, urls: { remote: "https://drive.eksempel.no", local: ["http://192.168.1.20:8484"] }, redirect_uris: [] }) });
  return r.json();
}
const del = async (m, srv, kropp, hemmelighet = srv.server_secret) => {
  const r = await m.dispatchFetch(B + "/api/cloud/epost/del", { method: "POST",
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(srv.server_id + ":" + hemmelighet).toString("base64") }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const deling = { til: "gjest@eksempel.no", fra_navn: "Ola Nordmann", tjeneste: "noe annet", tittel: "Ferie 2027", lenke: "https://drive.eksempel.no/s/abc123", melding: "Her er bildene!" };

test("deling: serveren ber Skjold Cloud sende «Du har fått tilgang», bygd fra malen", async () => {
  const srv = await lagServer(mf);
  const r = await del(mf, srv, deling);
  assert.equal(r.status, 200); assert.deepEqual(r.data, { sendt: true });
  const e = await ventPa("gjest@eksempel.no");
  assert.equal(e.fra, "ikke-svar@skjold-lab.com"); assert.deepEqual(e.til, ["gjest@eksempel.no"]);
  assert.match(e.data, /^From: "Ola Nordmann via Skjold" <ikke-svar@skjold-lab\.com>$/m);
  assert.match(e.data, /^List-Unsubscribe: <https:\/\/sky\.test\/api\/post\/avmeld\?a=gjest%40eksempel\.no&s=[A-Za-z0-9_-]+>$/m);
  const t = tekstdel(e.data);
  assert.match(t, /Ola Nordmann har delt «Ferie 2027» med deg i Skjold Drive/);   // tjenesten kommer fra serverens type
  assert.match(t, /https:\/\/drive\.eksempel\.no\/s\/abc123/);
  assert.match(t, /Her er bildene!/);
  // Valhalla-loggen har hendelsen, uten innhold og med maskert mottaker
  const akt = (await api(mf, "GET", "/api/hjem/konto/aktivitet", "ola@test.no")).data;
  const h = akt.find((x) => x.type === "post_deling");
  assert.ok(h); assert.match(h.tekst, /g\*\*\*@eksempel\.no: sendt/); assert.ok(!h.tekst.includes("Ferie"));
});

test("deling: feil nøkkel, lenke til en annen adresse og ugyldig mottaker avvises", async () => {
  const srv = await lagServer(mf);
  assert.equal((await del(mf, srv, deling, "sks_feil")).status, 401);
  assert.equal((await del(mf, srv, { ...deling, lenke: "https://ond.eksempel.no/s/abc" })).status, 400);
  assert.equal((await del(mf, srv, { ...deling, lenke: "https://drive.eksempel.no.ond.no/s/abc" })).status, 400);
  assert.equal((await del(mf, srv, { ...deling, til: "a@b.no, c@d.no" })).status, 400);
  assert.equal((await del(mf, srv, { ...deling, til: "x@eksempel.no>\r\nRCPT TO:<y@eksempel.no" })).status, 400);
  assert.equal((await del(mf, srv, { ...deling, tittel: "" })).status, 400);
  // lenke til hjemmenettet er tillatt (meldt inn som lokal adresse)
  assert.equal((await del(mf, srv, { ...deling, til: "lokal@eksempel.no", lenke: "http://192.168.1.20:8484/s/abc" })).data.sendt, true);
});

test("deling: grense per mottaker per time", async () => {
  const srv = await lagServer(mf, "kari@test.no");
  let siste;
  for (let i = 0; i < 6; i++) siste = await del(mf, srv, { ...deling, til: "mye@eksempel.no" });
  assert.equal(siste.status, 429);
  assert.equal((await del(mf, srv, { ...deling, til: "annen@eksempel.no" })).status, 200);
});

test("avmelding: GET viser bekreftelse, POST melder av, og nye delinger sendes ikke", async () => {
  const srv = await lagServer(mf, "per@test.no");
  await del(mf, srv, { ...deling, til: "avmeld@eksempel.no" });
  const e = await ventPa("avmeld@eksempel.no");
  const lenke = /^List-Unsubscribe: <([^>]+)>/m.exec(e.data)[1].replace("https://sky.test", B);
  const g = await mf.dispatchFetch(lenke);
  assert.equal(g.status, 200); assert.match(await g.text(), /Meld meg av/);
  assert.equal((await mf.dispatchFetch(lenke.replace(/s=[^&]+/, "s=feil"), { method: "POST" })).status, 400);
  const p = await mf.dispatchFetch(lenke, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
  assert.equal(p.status, 200);
  assert.deepEqual((await del(mf, srv, { ...deling, til: "avmeld@eksempel.no" })).data, { sendt: false, grunn: "avmeldt" });
});

test("uten SMTP_TOKEN: delingen svarer sendt:false, og innlogging virker som før", async () => {
  const srv = await lagServer(mfAv);
  assert.deepEqual((await del(mfAv, srv, deling)).data, { sendt: false, grunn: "ikke_satt_opp" });
  for (let i = 0; i < 2; i++) assert.equal((await api(mfAv, "GET", "/api/hjem/meg", "ny@test.no")).status, 200);
  const s = (await api(mfAv, "GET", "/api/hjem/post", "sjef@skjold.no")).data;
  assert.equal(s.aktiv, false);
  assert.equal((await api(mfAv, "POST", "/api/hjem/post/send", "sjef@skjold.no", { til: "a@eksempel.no", emne: "x", tekst: "y" })).status, 503);
});

test("ny innlogging: ingen e-post for den første økten, så én per ny enhet – og den kan slås av", async () => {
  await api(mf, "GET", "/api/hjem/meg", "varsel@test.no");   // første gang: kontoen er ny
  await vent(300);
  assert.equal(til("varsel@test.no").length, 0);
  await api(mf, "GET", "/api/hjem/meg", "varsel@test.no");   // ny økt (ingen cookie) = ny enhet
  const e = await ventPa("varsel@test.no");
  assert.deepEqual(e.til, ["varsel@test.no"]);
  assert.match(e.data, /^Subject: =\?UTF-8\?B\?/m);
  assert.match(tekstdel(e.data), /Skjold-kontoen din ble nettopp brukt fra en ny nettleser/);
  assert.match(tekstdel(e.data), /\/konto\/\?side=sikkerhet/);
  assert.equal((await api(mf, "GET", "/api/hjem/konto", "varsel@test.no")).data.varselInnlogging, true);
  // slå av
  assert.equal((await api(mf, "PATCH", "/api/hjem/konto", "varsel@test.no", { varselInnlogging: false })).data.varselInnlogging, false);
  await vent(300);
  const n = til("varsel@test.no").length;
  await api(mf, "GET", "/api/hjem/meg", "varsel@test.no");
  await vent(300);
  assert.equal(til("varsel@test.no").length, n);
});

test("send e-post: bare tjenesteeieren, med avsenderne som har token", async () => {
  assert.deepEqual((await api(mf, "GET", "/api/hjem/post", "ola@test.no")).data.avsendere, []);
  assert.equal((await api(mf, "POST", "/api/hjem/post/send", "ola@test.no", { til: "a@eksempel.no", emne: "x", tekst: "y" })).status, 403);
  const s = (await api(mf, "GET", "/api/hjem/post", "sjef@skjold.no")).data;
  assert.equal(s.aktiv, true); assert.equal(s.kanSende, true);
  assert.deepEqual(s.avsendere, ["ikke-svar@skjold-lab.com", "hei@skjold-lab.com"]);
  assert.equal((await api(mf, "POST", "/api/hjem/post/send", "sjef@skjold.no", { fra: "annen@skjold-lab.com", til: "a@eksempel.no", emne: "x", tekst: "y" })).status, 400);
  assert.equal((await api(mf, "POST", "/api/hjem/post/send", "sjef@skjold.no", { til: "ugyldig", emne: "x", tekst: "y" })).status, 400);
  const r = await api(mf, "POST", "/api/hjem/post/send", "sjef@skjold.no", { fra: "hei@skjold-lab.com", fraNavn: "Skjold Lab", til: "a@eksempel.no, b@eksempel.no",
    emne: "Velkommen", tekst: "Hei!\n\n.Punktum først\n\nHilsen Skjold Lab", svarTil: "jemtlands@proton.me" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const e = await ventPa("b@eksempel.no");
  assert.equal(e.fra, "hei@skjold-lab.com"); assert.deepEqual(e.til, ["a@eksempel.no", "b@eksempel.no"]);
  assert.match(e.data, /^Reply-To: jemtlands@proton\.me$/m);
  assert.ok(!/^Auto-Submitted/m.test(e.data));
  assert.match(tekstdel(e.data), /\.Punktum først/);
  // forhåndsvisning av malene
  const mal = await mf.dispatchFetch(B + "/api/hjem/post/mal/del", { headers: { "x-skjold-user": "sjef@skjold.no" } });
  assert.equal(mal.status, 200); assert.match(await mal.text(), /Du har fått tilgang til/);
});

// ---------- «Glemt passordet?» for brukerne på en server ----------
const tilbake = async (m, srv, kropp, hemmelighet = srv.server_secret) => {
  const r = await m.dispatchFetch(B + "/api/cloud/epost/tilbakestill", { method: "POST",
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(srv.server_id + ":" + hemmelighet).toString("base64") }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const nullstill = { til: "glemt@eksempel.no", navn: "Kari", lenke: "https://drive.eksempel.no/tilbakestill?t=abc123", utloper_min: 30 };

test("tilbakestill: serveren ber Skjold Cloud sende lenken, bygd fra malen med tjenestenavnet", async () => {
  const srv = await lagServer(mf, "glemt-eier@test.no");
  const r = await tilbake(mf, srv, nullstill);
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.deepEqual(r.data, { sendt: true });
  const e = await ventPa("glemt@eksempel.no");
  assert.equal(e.fra, "ikke-svar@skjold-lab.com");
  assert.match(e.data, /^From: "Skjold Drive" <ikke-svar@skjold-lab\.com>$/m);
  assert.match(e.data, /^Auto-Submitted: auto-generated$/m);
  assert.ok(!/^List-Unsubscribe/m.test(e.data));   // sikkerhets-e-post, ikke en deling
  const t = tekstdel(e.data);
  assert.match(t, /Hei, Kari\./);
  assert.match(t, /tilbakestille passordet for brukeren din i Skjold Drive på serveren «Drive hjemme»/);
  assert.match(t, /https:\/\/drive\.eksempel\.no\/tilbakestill\?t=abc123/);
  assert.match(t, /30 minutter og kan brukes én gang/);
  const akt = (await api(mf, "GET", "/api/hjem/konto/aktivitet", "glemt-eier@test.no")).data;
  const h = akt.find((x) => x.type === "post_passord");
  assert.ok(h); assert.match(h.tekst, /Skjold Drive \(tilbakestill\) → g\*\*\*@eksempel\.no: sendt/); assert.ok(!h.tekst.includes("abc123"));
});

test("tilbakestill: tjenestenavnet kommer fra serverens type, og kvitteringen «Passordet ditt er endret»", async () => {
  const srv = await lagServer(mf, "bilder-eier@test.no", "skjold-bilder");
  assert.equal((await tilbake(mf, srv, { ...nullstill, til: "bilde@eksempel.no", utloper_min: 99999 })).data.sendt, true);
  const t = tekstdel((await ventPa("bilde@eksempel.no")).data);
  assert.match(t, /Skjold Bilder/); assert.match(t, /30 minutter/);   // ugyldig utløp → 30
  const r = await tilbake(mf, srv, { til: "bilde@eksempel.no", navn: "Ola", hva: "endret", lenke: "https://drive.eksempel.no/" });
  assert.deepEqual(r.data, { sendt: true });
  const e = await ventPa("bilde@eksempel.no", 2);
  assert.match(tekstdel(e.data), /Passordet ditt er endret/); assert.match(tekstdel(e.data), /Alle enheter er logget ut/); assert.match(tekstdel(e.data), /må settes opp på nytt med nye app-passord/);
  // kvitteringen trenger ingen lenke
  assert.equal((await tilbake(mf, srv, { til: "bilde2@eksempel.no", hva: "endret" })).data.sendt, true);
});

test("tilbakestill: feil nøkkel, fremmed lenke, manglende lenke og ugyldig mottaker avvises", async () => {
  const srv = await lagServer(mf, "glemt-feil@test.no");
  assert.equal((await tilbake(mf, srv, nullstill, "sks_feil")).status, 401);
  assert.equal((await tilbake(mf, srv, { ...nullstill, lenke: "https://ond.eksempel.no/tilbakestill?t=x" })).status, 400);
  assert.equal((await tilbake(mf, srv, { ...nullstill, lenke: "https://drive.eksempel.no.ond.no/tilbakestill" })).status, 400);
  assert.equal((await tilbake(mf, srv, { ...nullstill, lenke: "" })).status, 400);
  assert.equal((await tilbake(mf, srv, { ...nullstill, hva: "endret", lenke: "https://ond.eksempel.no/" })).status, 400);
  assert.equal((await tilbake(mf, srv, { ...nullstill, til: "a@b.no, c@d.no" })).status, 400);
  // lenke til hjemmenettet er tillatt (meldt inn som lokal adresse)
  assert.equal((await tilbake(mf, srv, { ...nullstill, til: "lan@eksempel.no", lenke: "http://192.168.1.20:8484/tilbakestill?t=x" })).data.sendt, true);
});

test("tilbakestill: 5 per mottaker og 30 per server i timen", async () => {
  const srv = await lagServer(mf, "glemt-grense@test.no");
  const svar = [];
  for (let i = 0; i < 6; i++) svar.push((await tilbake(mf, srv, { ...nullstill, til: "mange@eksempel.no" })).status);
  assert.deepEqual(svar, [200, 200, 200, 200, 200, 429]);
  const srv2 = await lagServer(mf, "glemt-grense2@test.no");
  let siste;
  for (let i = 0; i < 31; i++) siste = await tilbake(mf, srv2, { ...nullstill, til: `m${i}@eksempel.no` });
  assert.equal(siste.status, 429);
});

test("tilbakestill uten SMTP_TOKEN: sendt:false med grunn", async () => {
  const srv = await lagServer(mfAv, "glemt-av@test.no");
  assert.deepEqual((await tilbake(mfAv, srv, nullstill)).data, { sendt: false, grunn: "ikke_satt_opp" });
});

test("Valhalla: testsending til deg selv, e-post til en konto og status under Helse", async () => {
  const t = await api(mf, "POST", "/api/valhalla/post/test", "sjef@skjold.no", {});
  assert.equal(t.status, 200); assert.equal(t.data.sendt, true);
  const slutt = Date.now() + 3000;
  while (!til("sjef@skjold.no").some((x) => /Test fra Skjold Cloud/.test(x.data)) && Date.now() < slutt) await vent(20);
  const e = til("sjef@skjold.no").find((x) => /Test fra Skjold Cloud/.test(x.data));
  assert.ok(e, "testen kom ikke fram"); assert.equal(e.fra, "ikke-svar@skjold-lab.com");
  await api(mf, "GET", "/api/hjem/meg", "kunde@eksempel.no");
  const s = await api(mf, "POST", "/api/valhalla/kontoer/kunde%40eksempel.no", "sjef@skjold.no", { send: { emne: "Om kontoen din", tekst: "Hei! Vi har flyttet hjemmet ditt." } });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  assert.match(tekstdel((await ventPa("kunde@eksempel.no")).data), /flyttet hjemmet ditt/);
  assert.equal((await api(mf, "POST", "/api/valhalla/kontoer/ukjent%40eksempel.no", "sjef@skjold.no", { send: { emne: "x", tekst: "y" } })).status, 404);
  const h = (await api(mf, "GET", "/api/valhalla/helse", "sjef@skjold.no")).data;
  assert.equal(h.post.aktiv, true); assert.deepEqual(h.post.avsendere, ["ikke-svar@skjold-lab.com", "hei@skjold-lab.com"]);
  assert.ok(h.post.siste.some((x) => x.type === "admin_epost" && x.epost === "kunde@eksempel.no"));
  assert.ok(!JSON.stringify(h).includes("test-token"), "SMTP-tokenet lekker");
  assert.equal(h.innstillinger.find((x) => x.navn === "SMTP_TOKEN").satt, true);
});

function totp(h32, steg = Math.floor(Date.now() / 30000)) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0; const b = [];
  for (const c of h32) { v = (v << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { b.push((v >>> (bits - 8)) & 255); bits -= 8; } }
  const buf = Buffer.alloc(8); buf.writeUInt32BE(Math.floor(steg / 2 ** 32), 0); buf.writeUInt32BE(steg >>> 0, 4);
  const h = createHmac("sha1", Buffer.from(b)).update(buf).digest(); const o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, "0");
}
const emner = (adr) => til(adr).map((e) => tekstdel(e.data));

test("sikkerhetsvarsler: e-post og varsel i kontoen ved passord, totrinn, ny server og når en administrator slår av totrinn", async () => {
  const u = "trygg@test.no", ip = { "cf-connecting-ip": "203.0.113.31" };
  const kall = async (metode, sti, bruker, kropp) => {
    const r = await mf.dispatchFetch(B + sti, { method: metode, headers: { "x-skjold-user": bruker, "content-type": "application/json", ...ip }, body: kropp ? JSON.stringify(kropp) : undefined });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  // Innloggingsvarselet kan leveres både før og etter passordvarselet.
  async function ventPaVarsel(tittel) {
    const slutt = Date.now() + 3000;
    do {
      const melding = emner(u).find(tekst => tekst.includes(tittel));
      if (melding) return melding;
      await vent(20);
    } while (Date.now() < slutt);
    assert.fail("Mangler e-post om «" + tittel + "»");
  }
  await kall("GET", "/api/hjem/meg", u);
  // passord satt og fjernet
  assert.equal((await kall("POST", "/api/hjem/konto/passord", u, { passord: "Lang-og-trygg-frase-2027" })).status, 200);
  await ventPaVarsel("Passordet på Skjold-kontoen er endret");
  assert.equal((await kall("DELETE", "/api/hjem/konto/passord", u)).status, 200);
  await ventPaVarsel("Passordet på Skjold-kontoen er fjernet");
  // totrinn på
  const st = await kall("POST", "/api/hjem/konto/2fa/start", u, {});
  assert.equal((await kall("POST", "/api/hjem/konto/2fa/aktiver", u, { kode: totp(st.data.hemmelighet) })).status, 200);
  await ventPaVarsel("Totrinnsbekreftelse med kodeapp er slått på");
  // en administrator slår av totrinn (mistet telefonen)
  assert.equal((await kall("POST", "/api/valhalla/kontoer/" + encodeURIComponent(u), "sjef@skjold.no", { tofaAv: true })).status, 200);
  const admin = await ventPaVarsel("En administrator har slått av totrinnsbekreftelsen");
  assert.match(admin, /\/konto\/\?side=sikkerhet/);
  // ny server
  const srv = await lagServer(mf, u);
  assert.ok(srv.server_id);
  assert.match(await ventPaVarsel("Ny server koblet til Skjold-kontoen"), /Drive hjemme/);
  // varslene står i kontoen, også om varslene er skrudd ned til «kritisk»
  await kall("PUT", "/api/hjem/konto/varsler/innstillinger", u, { nivaa: "kritisk" });
  await kall("POST", "/api/hjem/konto/passord", u, { passord: "Enda-en-lang-frase-2028" });
  const v = (await kall("GET", "/api/hjem/konto/varsler", u)).data;
  const titler = v.varsler.map((x) => x.tittel);
  for (const t of ["Passordet på Skjold-kontoen er endret", "Passordet på Skjold-kontoen er fjernet", "Totrinnsbekreftelse med kodeapp er slått på",
    "En administrator har slått av totrinnsbekreftelsen", "Ny server koblet til Skjold-kontoen"]) assert.ok(titler.includes(t), t + " mangler i " + titler.join(", "));
  assert.equal(titler.filter((t) => t === "Passordet på Skjold-kontoen er endret").length, 2, "også med nivået skrudd ned");
  assert.ok(v.varsler.every((x) => x.tjeneste === "Skjold-konto" && x.lenke.endsWith("/konto/?side=sikkerhet")));
});

test("sikkerhetsvarsler uten Skjold Post: varselet i kontoen kommer, og endringen virker", async () => {
  const u = "utenpost@test.no";
  assert.equal((await api(mfAv, "POST", "/api/hjem/konto/passord", u, { passord: "Lang-og-trygg-frase-2027" })).status, 200);
  const v = (await api(mfAv, "GET", "/api/hjem/konto/varsler", u)).data;
  assert.ok(v.varsler.some((x) => x.tittel === "Passordet på Skjold-kontoen er endret"));
});

test("Cloud: e-postkode, engangsbillett, nytt passord og innlogging", async () => {
  const epost = "bytt@test.no", gammelt = "Langt gammelt 123", passord = "Langt nytt 123";
  const kall = (sti, data = {}) => mf.dispatchFetch(B + "/api/inn/" + sti, {
    method: "POST", headers: { origin: B, "content-type": "application/json" }, body: JSON.stringify({ epost, ...data }),
  });
  assert.equal((await api(mf, "POST", "/api/hjem/konto/passord", epost, { passord: gammelt })).status, 200);
  assert.equal((await kall("reset/send", { epost: "ukjent@test.no" })).status, 200);
  assert.equal((await kall("reset/send")).status, 200);
  for (let i = 0; i < 100 && !til(epost).some(m => /^\d{6}$/m.test(tekstdel(m.data))); i++) await vent(30);
  const kode = til(epost).map(m => tekstdel(m.data)).join("\n").match(/^\d{6}$/m)?.[0];
  assert.ok(kode);
  assert.equal(til("ukjent@test.no").length, 0);
  assert.equal((await kall("reset/kode", { kode: kode === "111111" ? "222222" : "111111" })).status, 400);
  const { billett } = await (await kall("reset/kode", { kode })).json();
  assert.ok(billett);
  assert.equal((await kall("reset/kode", { kode })).status, 400);
  assert.equal((await kall("reset/lagre", { billett, passord: "kort" })).status, 400);
  const svar = await Promise.all([1, 2].map(() => kall("reset/lagre", { billett, passord })));
  assert.deepEqual(svar.map(r => r.status).sort(), [200, 400]);
  assert.equal((await kall("passord", { bruker: epost, passord: gammelt })).status, 401);
  assert.equal((await kall("passord", { bruker: epost, passord })).status, 200);
});
