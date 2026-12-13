// Varslingssenteret: varsler fra servere (Basic), Web Push med VAPID (dekrypteres her), webhook, innstillinger,
// takstgrenser, varsler fra statussjekken og e-postsammendraget (falsk SMTP-server på 127.0.0.1).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import net from "node:net";
import { lagMiniflare, api, B, vent } from "./hjelp.mjs";
import { MALER } from "../src/post.js";

const OLA = "ola@test.no", KARI = "kari@test.no", PER = "per@test.no";
const b64u = (b) => Buffer.from(b).toString("base64url");

// VAPID-nøklene til Workeren (lages for testen, aldri lagret)
const vapid = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const vj = vapid.privateKey.export({ format: "jwk" });
const VAPID_PUBLIC_KEY = b64u(Buffer.concat([Buffer.from([4]), Buffer.from(vj.x, "base64url"), Buffer.from(vj.y, "base64url")]));

// «Nettleseren»: et push-abonnement med egne nøkler
function lagAbo(sti) {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  return { ecdh, auth, abo: { endpoint: "https://push.eksempel.no/" + sti, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } } };
}
function dekrypter(nett, kropp) {
  const salt = kropp.subarray(0, 16), idlen = kropp[20], asPub = kropp.subarray(21, 21 + idlen), data = kropp.subarray(21 + idlen);
  const delt = nett.ecdh.computeSecret(asPub);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", delt, nett.auth, Buffer.concat([Buffer.from("WebPush: info\0"), nett.ecdh.getPublicKey(), asPub]), 32));
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(data.subarray(data.length - 16));
  const ren = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
  let i = ren.length - 1;
  while (ren[i] === 0) i--;
  assert.equal(ren[i], 2, "siste post slutter med 0x02");
  return JSON.parse(ren.subarray(0, i).toString("utf8"));
}
function sjekkVapid(hode, endpoint) {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(hode);
  assert.ok(m, hode);
  assert.equal(m[2], VAPID_PUBLIC_KEY);
  const [h, p, s] = m[1].split(".");
  assert.ok(crypto.verify("sha256", Buffer.from(h + "." + p), { key: vapid.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")));
  const claims = JSON.parse(Buffer.from(p, "base64url"));
  assert.equal(claims.aud, new URL(endpoint).origin);
  assert.ok(claims.exp > Date.now() / 1000 && claims.sub);
}

// Falsk SMTP (som i post-sky.test.mjs)
const post = [];
function falskSmtp() {
  return net.createServer((c) => {
    let buf = "", iData = false, cur = { til: [] };
    c.on("error", () => {});
    c.write("220 falsk ESMTP\r\n");
    c.on("data", (d) => {
      buf += d.toString("utf8");
      for (;;) {
        if (iData) {
          const i = buf.indexOf("\r\n.\r\n");
          if (i < 0) return;
          cur.data = buf.slice(0, i + 2); buf = buf.slice(i + 5); iData = false;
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
const emne = (e) => { const m = /^Subject: (.+)$/m.exec(e.data); return m ? m[1] : ""; };

const pushInn = [], webhookInn = [];
const pushSvar = new Map();
let mf, smtp, drive, backup;
const ola = lagAbo("ola-mac"), ola2 = lagAbo("ola-iphone"), kari = lagAbo("kari");

before(async () => {
  smtp = falskSmtp().listen(0, "127.0.0.1");
  await new Promise((r) => smtp.on("listening", r));
  mf = lagMiniflare({
    bindings: { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: vj.d, VAPID_SUBJECT: "https://eksempel.no", OIDC_ISSUER: "https://sky.test",
      SMTP_VERT: "127.0.0.1", SMTP_PORT: String(smtp.address().port), SMTP_SIKKERHET: "av", SMTP_BRUKER: "ikke-svar@skjold-lab.com", SMTP_TOKEN: "test-token" },
    outboundService: async (req) => {
      const u = new URL(req.url);
      if (u.host === "push.eksempel.no") {
        pushInn.push({ sti: u.pathname, hode: Object.fromEntries(req.headers), kropp: Buffer.from(await req.arrayBuffer()) });
        return new Response("", { status: pushSvar.get(u.pathname) || 201 });
      }
      if (u.host === "webhook.eksempel.no") { webhookInn.push({ url: req.url, kropp: await req.json() }); return new Response("ok"); }
      return new Response("", { status: 404 });
    },
  });
  drive = await kobl({ kind: "skjold-drive", name: "Drive", urls: { remote: "https://drive.eksempel.no", local: [] } });
  backup = await kobl({ kind: "skjold-backup", name: "Hytte-backup", urls: { remote: "", local: ["http://192.168.1.30:8090"] } });
  assert.equal((await api(mf, "POST", `/api/hjem/konto/servere/${drive.server_id}/medlemmer`, OLA, { epost: KARI })).status, 200);
});
after(async () => { await mf.dispose(); smtp.close(); });

async function kobl(kropp) {
  const { nokkel } = (await api(mf, "POST", "/api/hjem/konto/autokobling", OLA, { navn: "Test" })).data;
  const r = await mf.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ version: "1.0", redirect_uris: [], remote: { enabled: false }, ...kropp }) });
  assert.equal(r.status, 200);
  return r.json();
}
const basic = (srv) => "Basic " + Buffer.from(srv.server_id + ":" + srv.server_secret).toString("base64");
async function varsel(srv, kropp, id = srv.server_id) {
  const r = await mf.dispatchFetch(B + `/api/cloud/servers/${id}/varsel`, { method: "POST", headers: { "content-type": "application/json", authorization: basic(srv) }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
}
const cron = async (sekFrem = 0) => (await mf.getWorker()).scheduled({ cron: "*/5 * * * *", scheduledTime: new Date(Date.now() + sekFrem * 1000) });

test("push: abonnement registreres; ugyldige avvises; nøkkelen vises i konto-appen", async () => {
  const g = await api(mf, "GET", "/api/hjem/konto/varsler", OLA);
  assert.equal(g.status, 200);
  assert.deepEqual(g.data.push, { mulig: true, offentligNokkel: VAPID_PUBLIC_KEY });
  assert.equal(g.data.innstillinger.epost, "sammendrag");
  for (const [epost, n] of [[OLA, ola], [OLA, ola2], [KARI, kari]]) {
    assert.equal((await api(mf, "POST", "/api/hjem/konto/varsler/push", epost, { ...n.abo, navn: "Test" })).status, 200);
  }
  // Samme endpoint igjen erstatter det gamle
  assert.equal((await api(mf, "POST", "/api/hjem/konto/varsler/push", OLA, { ...ola.abo, navn: "Mac" })).status, 200);
  for (const feil of [{ ...ola.abo, endpoint: "http://push.eksempel.no/x" }, { ...ola.abo, endpoint: "https://192.168.1.20/x" }, { ...ola.abo, keys: { p256dh: "kort", auth: ola.abo.keys.auth } }, {}]) {
    assert.equal((await api(mf, "POST", "/api/hjem/konto/varsler/push", OLA, feil)).status, 400, JSON.stringify(feil));
  }
  const l = await api(mf, "GET", "/api/hjem/konto/varsler", OLA);
  assert.equal(l.data.abonnementer.length, 2);
  assert.deepEqual(l.data.abonnementer.map((a) => a.navn).sort(), ["Mac", "Test"]);
  assert.doesNotMatch(JSON.stringify(l.data.abonnementer), /p256dh|auth/);
});

test("server sender varsel: lagres, push er kryptert og signert med VAPID", async () => {
  pushInn.length = 0;
  const r = await varsel(drive, { nivå: "advarsel", tittel: "Disken er nesten full", tekst: "92 % brukt", lenke: "https://drive.eksempel.no/innstillinger" });
  assert.equal(r.status, 202, JSON.stringify(r.data));
  assert.deepEqual(r.data.levert, { mottakere: 1, push: 2, webhook: 0, epost: 1 });
  assert.equal(pushInn.length, 2);
  const p = pushInn.find((x) => x.sti === "/ola-mac");
  assert.equal(p.hode["content-encoding"], "aes128gcm");
  assert.equal(p.hode.urgency, "normal");
  sjekkVapid(p.hode.authorization, ola.abo.endpoint);
  const innhold = dekrypter(ola, p.kropp);
  assert.equal(innhold.tittel, "Disken er nesten full");
  assert.equal(innhold.tjeneste, "Skjold Drive");
  assert.equal(innhold.lenke, "https://drive.eksempel.no/innstillinger");
  const l = await api(mf, "GET", "/api/hjem/konto/varsler", OLA);
  // sikkerhetsvarslene «Ny server koblet til» (fra koblingen over) står også i kontoen
  const fraKonto = l.data.varsler.filter((x) => x.tjeneste === "Skjold-konto");
  assert.ok(fraKonto.every((x) => x.tittel === "Ny server koblet til Skjold-kontoen"));
  assert.equal(l.data.ulest - fraKonto.filter((x) => !x.lest).length, 1);
  assert.equal(l.data.varsler[0].nivå, "advarsel");
  assert.equal(l.data.varsler[0].server, drive.server_id);
  // Kari er medlem, men standard er bare kontoen (eieren)
  assert.equal((await api(mf, "GET", "/api/hjem/konto/varsler", KARI)).data.varsler.length, 0);
});

test("server: auth, gyldige felt, lenke til egne adresser og mottakere", async () => {
  assert.equal((await varsel(drive, { tittel: "x" }, backup.server_id)).status, 401);   // id i stien må høre til nøkkelen
  const r0 = await mf.dispatchFetch(B + `/api/cloud/servers/${drive.server_id}/varsel`, { method: "POST", headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(drive.server_id + ":feil").toString("base64") }, body: "{}" });
  assert.equal(r0.status, 401);
  assert.equal((await varsel(drive, { nivå: "panikk", tittel: "x" })).status, 400);
  assert.equal((await varsel(drive, { nivå: "info" })).status, 400);
  assert.equal((await varsel(drive, { tittel: "x", lenke: "https://ond.eksempel.no/" })).status, 400);
  assert.equal((await varsel(drive, { tittel: "x", til: [PER] })).status, 400);
  assert.equal((await varsel(drive, { tittel: "x", til: "alle" })).status, 400);
  // til: medlemmer → Ola og Kari; liste → bare de som er med
  pushInn.length = 0;
  const m = await varsel(drive, { nivå: "info", tittel: "Ny mappe delt", til: "medlemmer" });
  assert.equal(m.status, 202);
  assert.equal(m.data.levert.mottakere, 2);
  assert.equal(dekrypter(kari, pushInn.find((x) => x.sti === "/kari").kropp).tittel, "Ny mappe delt");
  const k = await varsel(drive, { nivå: "info", tittel: "Bare til Kari", til: [KARI, PER] });
  assert.equal(k.data.levert.mottakere, 1);
  assert.equal((await api(mf, "GET", "/api/hjem/konto/varsler", KARI)).data.varsler[0].tittel, "Bare til Kari");
});

test("innstillinger: nivå, dempede tjenester, stille timer og webhook (Homey)", async () => {
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { nivå: "panikk" })).status, 400);
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { stille: { fra: "25:00", til: "07:00" } })).status, 400);
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { webhook: { url: "http://192.168.1.20/hook" } })).status, 400);
  assert.equal((await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { tz: "Mars/Olympus" })).status, 400);
  // Minst advarsel: info slippes ikke gjennom
  let r = await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { nivå: "advarsel", webhook: { url: "https://webhook.eksempel.no/hjem/skjold", type: "homey" } });
  assert.equal(r.status, 200);
  assert.equal((await varsel(drive, { nivå: "info", tittel: "Uviktig" })).data.levert.mottakere, 0);
  webhookInn.length = 0;
  assert.equal((await varsel(drive, { nivå: "advarsel", tittel: "Viktig" })).data.levert.webhook, 1);
  const u = new URL(webhookInn[0].url);
  assert.equal(u.searchParams.get("tag"), "Viktig");
  assert.equal(webhookInn[0].kropp.tittel, "Viktig");
  // Dempet tjeneste (server-id): ingenting
  await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { tjenester: { [drive.server_id]: false } });
  assert.equal((await varsel(drive, { nivå: "kritisk", tittel: "Dempet" })).data.levert.mottakere, 0);
  await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { tjenester: { [drive.server_id]: true } });
  // Stille timer hele døgnet (00:00–23:59): ingen push eller webhook, men lagret; kritisk går gjennom
  await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { stille: { fra: "00:00", til: "23:59" }, tz: "UTC" });
  pushInn.length = 0; webhookInn.length = 0;
  const s = await varsel(drive, { nivå: "advarsel", tittel: "Om natta" });
  assert.deepEqual([s.data.levert.mottakere, s.data.levert.push, s.data.levert.webhook], [1, 0, 0]);
  const kr = await varsel(drive, { nivå: "kritisk", tittel: "Brann" });
  assert.equal(kr.data.levert.push, 2);
  assert.equal(pushInn[0].hode.urgency, "high");
  assert.equal(webhookInn[0].url.includes("tag=Kritisk"), true);
  const v = (await api(mf, "GET", "/api/hjem/konto/varsler", OLA)).data;
  assert.equal(v.innstillinger.stille.fra, "00:00");
  assert.ok(v.varsler.some((x) => x.tittel === "Om natta"));
  await api(mf, "PUT", "/api/hjem/konto/varsler/innstillinger", OLA, { stille: null, nivå: "info", webhook: null, tz: "Europe/Oslo" });
});

test("push-tjenesten svarer 410: abonnementet fjernes", async () => {
  pushSvar.set("/ola-iphone", 410);
  const r = await varsel(drive, { nivå: "advarsel", tittel: "Borte" });
  assert.equal(r.data.levert.push, 1);
  const l = await api(mf, "GET", "/api/hjem/konto/varsler", OLA);
  assert.equal(l.data.abonnementer.length, 1);
  assert.equal(l.data.abonnementer[0].vert, "push.eksempel.no");
  pushSvar.delete("/ola-iphone");
});

test("lese, slette og testvarsel", async () => {
  let l = await api(mf, "GET", "/api/hjem/konto/varsler", OLA);
  const id = l.data.varsler[0].id;
  assert.equal((await api(mf, "POST", "/api/hjem/konto/varsler/les", OLA, { ider: [id] })).data.ulest, l.data.ulest - 1);
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/varsler/" + id, OLA)).status, 200);
  assert.equal((await api(mf, "DELETE", "/api/hjem/konto/varsler/" + id, OLA)).status, 404);
  assert.equal((await api(mf, "POST", "/api/hjem/konto/varsler/les", OLA, { alle: true })).data.ulest, 0);
  const t = await api(mf, "POST", "/api/hjem/konto/varsler/test", OLA, {});
  assert.equal(t.status, 200);
  assert.equal(t.data.levert.push, 1);
  // Andre kan ikke se Olas varsler
  assert.ok(!(await api(mf, "GET", "/api/hjem/konto/varsler", PER)).data.varsler.length);
});

test("takstgrense per server: 30 i timen", async () => {
  let sist = 0;
  for (let i = 0; i < 30; i++) sist = (await varsel(backup, { nivå: "info", tittel: "Backup ferdig " + i })).status;
  assert.equal(sist, 202);
  assert.equal((await varsel(backup, { nivå: "info", tittel: "En for mye" })).status, 429);
  assert.equal((await varsel(drive, { nivå: "info", tittel: "Andre servere går fint" })).status, 202);
});

test("cron: server nede gir kritisk varsel, og e-postsammendraget kommer etter en stund", async () => {
  const puls = (srv) => mf.dispatchFetch(B + "/api/cloud/servers/" + srv.server_id, { method: "PUT", headers: { "content-type": "application/json", authorization: basic(srv) },
    body: JSON.stringify({ name: "Drive", urls: { remote: "https://drive.eksempel.no", local: [] } }) });
  await puls(drive); await vent(1100); await puls(drive);
  pushInn.length = 0;
  await cron(11 * 60);
  await vent(300);
  const l = await api(mf, "GET", "/api/hjem/konto/varsler", OLA);
  const nede = l.data.varsler.find((x) => x.tittel === "Drive svarer ikke");
  assert.ok(nede, JSON.stringify(l.data.varsler.slice(0, 3)));
  assert.equal(nede.nivå, "kritisk");
  assert.equal(nede.lenke, "https://sky.test/konto/?side=status");
  assert.ok(pushInn.length >= 1);
  // Kari er medlem, men statusvarsler går bare til eieren
  assert.ok(!(await api(mf, "GET", "/api/hjem/konto/varsler", KARI)).data.varsler.some((x) => x.tittel === "Drive svarer ikke"));
  // Sammendraget: varsler som er eldre enn et kvarter og ulest
  post.length = 0;
  await cron(40 * 60);
  const slutt = Date.now() + 3000;
  while (!post.some((e) => e.til.includes(OLA) && /varsel/i.test(emne(e))) && Date.now() < slutt) await vent(30);
  const e = post.find((x) => x.til.includes(OLA) && /varsel/i.test(emne(x)));
  assert.ok(e, "sammendrag sendt");
  const g = /boundary="([^"]+)"/.exec(e.data)[1];
  const tekst = Buffer.from(e.data.split("--" + g)[1].split("\r\n\r\n")[1].replace(/\s+/g, ""), "base64").toString("utf8");
  assert.match(tekst, /Kritisk · Skjold Cloud · .*Drive svarer ikke/);
  assert.match(tekst, /https:\/\/sky\.test\/konto\/\?side=varsler/);
  // Ikke en gang til i neste runde (høyst hver 6. time)
  const n = post.length;
  await cron(45 * 60);
  await vent(300);
  assert.equal(post.filter((x) => /varsel/i.test(emne(x))).length, post.slice(0, n).filter((x) => /varsel/i.test(emne(x))).length);
});

test("e-postmalen for sammendraget", () => {
  const m = MALER.varsler({ varsler: [{ nivå: "kritisk", tittel: "Hytta svarer ikke", tekst: "Ti minutter", tjeneste: "Skjold Cloud", t: 1797000000 },
    { nivå: "advarsel", tittel: "Disk", tjeneste: "Skjold Bilder", t: 1796990000 }], lenke: "https://hjem.eksempel.no/konto/?side=varsler" });
  assert.equal(m.emne, "Skjold: 2 nye varsler (1 kritisk)");
  assert.match(m.tekst, /Kritisk · Skjold Cloud · .*Hytta svarer ikke – Ti minutter/);
  assert.match(m.html, /Se alle varslene/);
  assert.match(m.html, /hjem\.eksempel\.no\/konto\/\?side=varsler/);
});
