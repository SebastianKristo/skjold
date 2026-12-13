// Skjold Post: kalender-e-post fra en koblet kalenderserver (POST /api/cloud/epost/kalender), MIME med text/calendar og
// invite.ics, rensing av iCalendar-fila og kalendermalen. En liten falsk SMTP-server på 127.0.0.1 tar imot.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { lagMiniflare, B } from "./hjelp.mjs";
import { lagMelding, rensIcs, MALER } from "../src/post.js";

const ICS = (metode = "REQUEST") => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Skjold Lab//Skjold Kalender//NO", "METHOD:" + metode, "BEGIN:VEVENT",
  "UID:loc-abc@nordlys", "SEQUENCE:0", "DTSTAMP:20261210T120000Z", "DTSTART;TZID=Europe/Oslo:20261217T180000", "DTEND;TZID=Europe/Oslo:20261217T220000",
  "SUMMARY:Julebord", "ORGANIZER;CN=Kari:mailto:kari@eksempel.no",
  "ATTENDEE;CN=Ola;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:ola@eksempel.no", "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";

// ---------- enhetstester (src/post.js) ----------
test("rensIcs: godtar en enkel VCALENDAR med riktig METHOD og normaliserer til CRLF", () => {
  assert.equal(rensIcs(ICS(), "REQUEST"), ICS());
  assert.equal(rensIcs(ICS().replace(/\r\n/g, "\n"), "REQUEST"), ICS());
  assert.equal(rensIcs(ICS("CANCEL"), "CANCEL"), ICS("CANCEL"));
  assert.equal(rensIcs(ICS(), "CANCEL"), null);                                   // feil metode
  assert.equal(rensIcs(ICS("PUBLISH"), "PUBLISH"), null);                         // ukjent metode
  assert.equal(rensIcs(ICS().replace("BEGIN:VEVENT\r\n", ""), "REQUEST"), null);  // ingen VEVENT
  assert.equal(rensIcs("Hei\r\n" + ICS(), "REQUEST"), null);                      // noe foran
  assert.equal(rensIcs(ICS().replace("SUMMARY:Julebord", "SUMMARY:Jule\u0007bord"), "REQUEST"), null);
  assert.equal(rensIcs(ICS().replace("METHOD:REQUEST", "METHOD:REQUEST\r\nMETHOD:CANCEL"), "REQUEST"), null);
  assert.equal(rensIcs(ICS().replace("SUMMARY:Julebord", "SUMMARY:" + "x".repeat(70 * 1024)), "REQUEST"), null);
  assert.equal(rensIcs(42, "REQUEST"), null);
});

test("lagMelding med kalender: multipart/mixed med alternativ (tekst, HTML, text/calendar) og invite.ics som vedlegg", () => {
  const data = lagMelding({ fra: { navn: "Kari via Skjold", adresse: "ikke-svar@skjold-lab.com" }, til: ["ola@eksempel.no"], emne: "Invitasjon: Julebord",
    tekst: "Hei", html: "<p>Hei</p>", kalender: { metode: "REQUEST", ics: ICS().replace(/\r\n/g, "\n") } });
  const ytre = /^Content-Type: multipart\/mixed; boundary="([^"]+)"$/m.exec(data)[1];
  const indre = /Content-Type: multipart\/alternative; boundary="([^"]+)"/.exec(data)[1];
  assert.ok(!/(^|[^\r])\n/.test(data), "bare CRLF");
  const deler = data.split("--" + indre).slice(1, -1);
  assert.equal(deler.length, 3);
  assert.match(deler[0], /Content-Type: text\/plain; charset=utf-8/);
  assert.match(deler[1], /Content-Type: text\/html; charset=utf-8/);
  assert.match(deler[2], /Content-Type: text\/calendar; method=REQUEST; charset=UTF-8/);
  const kal = Buffer.from(deler[2].split("\r\n\r\n")[1].replace(/\s+/g, ""), "base64").toString("utf8");
  assert.equal(kal, ICS());
  const vedlegg = data.split("--" + ytre)[2];
  assert.match(vedlegg, /Content-Type: application\/ics; name="invite\.ics"/);
  assert.match(vedlegg, /Content-Disposition: attachment; filename="invite\.ics"/);
  assert.equal(Buffer.from(vedlegg.split("\r\n\r\n")[1].replace(/\s+/g, ""), "base64").toString("utf8"), ICS());
  assert.ok(data.trimEnd().endsWith("--" + ytre + "--"));
  // ugyldig ics eller uten HTML stopper
  assert.throws(() => lagMelding({ fra: { adresse: "a@skjold-lab.com" }, til: ["b@eksempel.no"], emne: "x", tekst: "x", html: "<p>x</p>", kalender: { metode: "REQUEST", ics: ICS("CANCEL") } }));
  assert.throws(() => lagMelding({ fra: { adresse: "a@skjold-lab.com" }, til: ["b@eksempel.no"], emne: "x", tekst: "x", kalender: { metode: "REQUEST", ics: ICS() } }));
});

test("kalendermalen: escaper tekst, viser gjester, kart og svarknapper, og avlysning har ingen svar", () => {
  const d = { fraNavn: "Kari <b>", tittel: "Julebord <script>", naar: "torsdag 17. desember 2026 kl. 18.00–22.00", dato: "2026-12-17", sted: "Storgata 1, Oslo",
    gjester: [{ navn: "Ola", status: "accepted" }, { navn: "Per", status: "" }], svar: { ja: "https://k.eksempel.no/svar/t?s=ja", nei: "https://k.eksempel.no/svar/t?s=nei" },
    leggTil: "https://k.eksempel.no/svar/t/invite.ics", til: "ola@eksempel.no" };
  const m = MALER.kalender(d);
  assert.equal(m.emne, "Invitasjon: Julebord <script> · torsdag 17. desember 2026 kl. 18.00–22.00");
  assert.ok(!m.html.includes("<script>") && m.html.includes("Julebord &lt;script&gt;"));
  assert.ok(!m.html.includes("Kari <b>"));
  assert.match(m.html, />DES</); assert.match(m.html, />17</);   // datoflisen
  assert.match(m.html, /Kommer du\?/);
  assert.match(m.html, /https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Storgata%201%2C%20Oslo/);
  assert.ok(!/<img/i.test(m.html), "ingen bilder eller sporingspiksler");
  assert.ok(!/fonts\.googleapis/.test(m.html), "ingen eksterne stilark");
  assert.match(m.tekst, /Ola \(Ja\)/); assert.match(m.tekst, /Per \(Venter\)/); assert.match(m.tekst, /Ja: https:\/\/k\.eksempel\.no\/svar\/t\?s=ja/);
  const a = MALER.kalender({ ...d, type: "avlysning" });
  assert.match(a.emne, /^Avlyst: /); assert.ok(!/Kommer du/.test(a.html)); assert.ok(!a.tekst.includes("Legg til i kalender"));
  const p = MALER.kalender({ ...d, type: "paminnelse", om: "om 1 time" });
  assert.equal(p.emne, "Påminnelse: Julebord <script> om 1 time");
  assert.ok(!/Kommer du/.test(p.html));
});

// ---------- endepunktet i Workeren ----------
const post = [];
let smtp, mf, mfAv;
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
const til = (adr) => post.filter((e) => e.til.includes(adr));

before(async () => {
  smtp = falskSmtp().listen(0, "127.0.0.1");
  await new Promise((r) => smtp.on("listening", r));
  mf = lagMiniflare({ bindings: { OWNER_EMAILS: "sjef@skjold.no", SMTP_VERT: "127.0.0.1", SMTP_PORT: String(smtp.address().port), SMTP_SIKKERHET: "av", OIDC_ISSUER: "https://sky.test",
    SMTP_BRUKER: "ikke-svar@skjold-lab.com", SMTP_TOKEN: "test-token" } });
  mfAv = lagMiniflare({ bindings: { OWNER_EMAILS: "sjef@skjold.no" } });
});
after(async () => { await mf.dispose(); await mfAv.dispose(); smtp.close(); });

async function lagServer(m, eier = "ola@test.no", kind = "skjold-kalender") {
  const r0 = await m.dispatchFetch(B + "/api/hjem/konto/autokobling", { method: "POST", headers: { "x-skjold-user": eier, "content-type": "application/json" }, body: JSON.stringify({ navn: "Kalender" }) });
  const { nokkel } = await r0.json();
  const r = await m.dispatchFetch(B + "/api/cloud/pair/auto", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + nokkel },
    body: JSON.stringify({ kind, name: "Kalender hjemme", version: "1.0", port: 8080, urls: { remote: "https://lab.eksempel.no/kalender/", local: ["http://192.168.1.20:8080/kalender/"] }, redirect_uris: [] }) });
  return r.json();
}
const kal = async (m, srv, kropp, hemmelighet = srv.server_secret) => {
  const r = await m.dispatchFetch(B + "/api/cloud/epost/kalender", { method: "POST",
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(srv.server_id + ":" + hemmelighet).toString("base64") }, body: JSON.stringify(kropp) });
  return { status: r.status, data: await r.json() };
};
const invitasjon = (adr = "gjest@eksempel.no") => ({ type: "invitasjon", til: [adr], fra_navn: "Kari Nordmann", svar_til: "kari@eksempel.no", ics: ICS(),
  hendelse: { tittel: "Julebord", naar: "torsdag 17. desember 2026 kl. 18.00–22.00", dato: "2026-12-17", sted: "Storgata 1", gjester: [{ navn: "Ola", status: "accepted" }] },
  lenker: { ja: "https://lab.eksempel.no/kalender/svar/tok?s=ja", kanskje: "https://lab.eksempel.no/kalender/svar/tok?s=kanskje", nei: "https://lab.eksempel.no/kalender/svar/tok?s=nei",
    legg_til: "https://lab.eksempel.no/kalender/svar/tok/invite.ics" } });

test("kalender: invitasjon sendes med text/calendar og invite.ics, bygd fra malen", async () => {
  const srv = await lagServer(mf);
  const r = await kal(mf, srv, invitasjon());
  assert.equal(r.status, 200); assert.deepEqual(r.data, { sendt: true });
  const e = til("gjest@eksempel.no")[0];
  assert.ok(e);
  assert.match(e.data, /^From: "Kari Nordmann via Skjold" <ikke-svar@skjold-lab\.com>$/m);
  assert.match(e.data, /^Reply-To: kari@eksempel\.no$/m);
  assert.match(e.data, /^Content-Type: multipart\/mixed;/m);
  assert.match(e.data, /Content-Type: text\/calendar; method=REQUEST; charset=UTF-8/);
  assert.match(e.data, /filename="invite\.ics"/);
  assert.ok(!/^List-Unsubscribe/m.test(e.data));
});

test("kalender: avlysning med METHOD:CANCEL og flere mottakere i én melding", async () => {
  const srv = await lagServer(mf, "per@test.no");
  const r = await kal(mf, srv, { ...invitasjon(), type: "avlysning", til: ["a1@eksempel.no", "a2@eksempel.no"], ics: ICS("CANCEL"), lenker: {} });
  assert.equal(r.status, 200);
  const e = til("a1@eksempel.no")[0];
  assert.deepEqual(e.til, ["a1@eksempel.no", "a2@eksempel.no"]);
  assert.match(e.data, /text\/calendar; method=CANCEL/);
});

test("kalender: påminnelse uten ics er vanlig e-post", async () => {
  const srv = await lagServer(mf, "liv@test.no");
  const r = await kal(mf, srv, { type: "paminnelse", til: ["p@eksempel.no"], fra_navn: "Kari", hendelse: { tittel: "Tannlege", naar: "i morgen kl. 09.00", om: "om 1 dag" } });
  assert.equal(r.status, 200);
  const e = til("p@eksempel.no")[0];
  assert.match(e.data, /^Content-Type: multipart\/alternative;/m);
  assert.ok(!/text\/calendar/.test(e.data));
  assert.match(e.data, /^Auto-Submitted: auto-generated$/m);
});

test("kalender: avviser feil nøkkel, feil servertype, fremmede lenker, ugyldig ics og for mange mottakere", async () => {
  const srv = await lagServer(mf, "kim@test.no");
  assert.equal((await kal(mf, srv, invitasjon(), "sks_feil")).status, 401);
  const drive = await lagServer(mf, "kim@test.no", "skjold-drive");
  assert.equal((await kal(mf, drive, invitasjon())).status, 403);
  assert.equal((await kal(mf, srv, { ...invitasjon(), lenker: { ja: "https://ond.eksempel.no/svar" } })).status, 400);
  assert.equal((await kal(mf, srv, { ...invitasjon(), ics: ICS("CANCEL") })).status, 400);
  assert.equal((await kal(mf, srv, { ...invitasjon(), ics: undefined })).status, 400);
  assert.equal((await kal(mf, srv, { ...invitasjon(), type: "noe" })).status, 400);
  assert.equal((await kal(mf, srv, { ...invitasjon(), til: Array.from({ length: 11 }, (_, i) => `m${i}@eksempel.no`) })).status, 400);
  assert.equal((await kal(mf, srv, { ...invitasjon(), til: ["x@eksempel.no>\r\nRCPT TO:<y@eksempel.no"] })).status, 400);
  assert.equal((await kal(mf, srv, { ...invitasjon(), hendelse: { naar: "i dag" } })).status, 400);
  // lenke til hjemmenettet er tillatt (meldt inn som lokal adresse)
  assert.equal((await kal(mf, srv, { ...invitasjon("lokal@eksempel.no"), lenker: { ja: "http://192.168.1.20:8080/kalender/svar/tok?s=ja" } })).data.sendt, true);
});

test("kalender: grense per mottaker i timen og per server", async () => {
  const srv = await lagServer(mf, "mye@test.no");
  let siste;
  for (let i = 0; i < 11; i++) siste = await kal(mf, srv, invitasjon("mange@eksempel.no"));
  assert.equal(siste.status, 429);
  // 60 per server i timen: 10 mottakere per melding gjør at grensen nås på den sjuende
  const srv2 = await lagServer(mf, "mye2@test.no");
  let s2;
  for (let i = 0; i < 7; i++) s2 = await kal(mf, srv2, { ...invitasjon(), til: Array.from({ length: 10 }, (_, j) => `g${i}-${j}@eksempel.no`) });
  assert.equal(s2.status, 429);
});

test("kalender: uten Skjold Post svarer skyen sendt:false (ikke_satt_opp)", async () => {
  const srv = await lagServer(mfAv, "uten@test.no");
  const r = await kal(mfAv, srv, invitasjon());
  assert.equal(r.status, 200); assert.deepEqual(r.data, { sendt: false, grunn: "ikke_satt_opp" });
});
