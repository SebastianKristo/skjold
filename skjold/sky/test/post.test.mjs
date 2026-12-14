// Skjold Post (src/post.js): SMTP-protokollen mot en falsk server (TCP er byttet ut med web-strømmer), MIME og malene.
import { test } from "node:test";
import assert from "node:assert/strict";
import { smtpSend, send, lagMelding, kodHode, navnOgAdresse, rfcDato, MALER, postOppsett, maskert, gyldigAdresse, SmtpFeil } from "../src/post.js";

/**
 * Falsk SMTP-server bak et socket-lignende objekt (readable/writable/startTls/close), slik cloudflare:sockets gir.
 * `svar(linje, tilstand)` gir svaret på en kommando. Alt klienten skriver samles i `logg`.
 */
function falskServer({ ehlo = ["skjold.test", "STARTTLS", "AUTH PLAIN LOGIN", "8BITMIME"], ehloTls, svar = {}, hilsen = "220 smtp.test ESMTP" } = {}) {
  const s = { logg: [], tls: false, startTlsKalt: 0, data: "", auth: null, mailFra: null, rcpt: [], lukket: false, tilkoblinger: [] };
  const lag = (tls) => {
    let ctl;
    const readable = new ReadableStream({ start(c) { ctl = c; } });
    const ut = (t) => ctl.enqueue(new TextEncoder().encode(t));
    let buf = "", iData = false, venterLogin = 0;
    const svarPa = (linje) => {
      s.logg.push(linje);
      const kmd = linje.split(" ")[0].toUpperCase();
      if (svar[kmd]) { const r = svar[kmd](linje, s); if (r) return ut(r); }
      if (venterLogin === 1) { s.auth = { bruker: atob(linje) }; venterLogin = 2; return ut("334 UGFzc3dvcmQ6\r\n"); }
      if (venterLogin === 2) { s.auth.token = atob(linje); s.auth.metode = "LOGIN"; venterLogin = 0; return ut("235 ok\r\n"); }
      if (kmd === "EHLO") { const l = tls && ehloTls ? ehloTls : ehlo; return ut(l.map((x, i) => "250" + (i === l.length - 1 ? " " : "-") + x).join("\r\n") + "\r\n"); }
      if (kmd === "STARTTLS") return ut("220 klar for TLS\r\n");
      if (kmd === "AUTH") {
        const [, metode, arg] = linje.split(" ");
        if (metode === "PLAIN") { const [, b, t] = atob(arg).split("\0"); s.auth = { metode, bruker: b, token: t }; return ut(t === "riktig" ? "235 2.7.0 ok\r\n" : "535 5.7.8 feil\r\n"); }
        venterLogin = 1; return ut("334 VXNlcm5hbWU6\r\n");
      }
      if (kmd === "MAIL") { s.mailFra = linje; return ut("250 ok\r\n"); }
      if (kmd === "RCPT") { s.rcpt.push(linje); return ut("250 ok\r\n"); }
      if (kmd === "DATA") { iData = true; return ut("354 send\r\n"); }
      if (kmd === "QUIT") { ut("221 ha det\r\n"); return; }
      return ut("500 ukjent\r\n");
    };
    const writable = new WritableStream({
      write(chunk) {
        buf += new TextDecoder().decode(chunk);
        for (;;) {
          if (iData) {
            const slutt = buf.indexOf("\r\n.\r\n");
            if (slutt < 0) return;
            s.data = buf.slice(0, slutt + 2); buf = buf.slice(slutt + 5); iData = false;
            const r = svar.SLUTT ? svar.SLUTT(s) : "250 2.0.0 ok\r\n";
            ut(r);
            continue;
          }
          const i = buf.indexOf("\r\n");
          if (i < 0) return;
          const linje = buf.slice(0, i); buf = buf.slice(i + 2);
          svarPa(linje);
        }
      },
    });
    return {
      readable, writable,
      startTls() { s.startTlsKalt++; s.tls = true; const n = lag(true); return n; },
      async close() { s.lukket = true; },
      start() { ut(hilsen + "\r\n"); },
    };
  };
  s.connect = (adr, opts) => { s.tilkoblinger.push({ adr, opts }); const k = lag(false); k.start(); return k; };
  return s;
}

const melding = () => lagMelding({ fra: { navn: "Skjold", adresse: "ikke-svar@skjold-lab.com" }, til: ["ola@eksempel.no"], emne: "Hei", tekst: "Hei\n.punktum først\n", html: "<p>Hei</p>" });

test("SMTP: STARTTLS, ny EHLO, AUTH PLAIN, konvolutt og DATA med punktum-dobling", async () => {
  const f = falskServer();
  const r = await smtpSend({ connect: f.connect, vert: "smtp.protonmail.ch", port: 587, bruker: "ikke-svar@skjold-lab.com", token: "riktig",
    fra: "ikke-svar@skjold-lab.com", til: ["ola@eksempel.no", "kari@eksempel.no"], data: "Subject: x\r\n\r\nlinje\r\n.start\r\n" });
  assert.equal(r.ok, true);
  assert.deepEqual(f.tilkoblinger[0], { adr: { hostname: "smtp.protonmail.ch", port: 587 }, opts: { secureTransport: "starttls", allowHalfOpen: false } });
  assert.equal(f.startTlsKalt, 1);
  assert.deepEqual(f.logg.filter((l) => /^(EHLO|STARTTLS)/.test(l)), ["EHLO skjold-lab.com", "STARTTLS", "EHLO skjold-lab.com"]);
  assert.deepEqual(f.auth, { metode: "PLAIN", bruker: "ikke-svar@skjold-lab.com", token: "riktig" });
  assert.equal(f.mailFra, "MAIL FROM:<ikke-svar@skjold-lab.com>");
  assert.deepEqual(f.rcpt, ["RCPT TO:<ola@eksempel.no>", "RCPT TO:<kari@eksempel.no>"]);
  assert.equal(f.data, "Subject: x\r\n\r\nlinje\r\n..start\r\n");
  assert.ok(f.logg.includes("QUIT"));
  assert.equal(f.lukket, true);
  // AUTH sendes aldri før TLS
  assert.ok(f.logg.indexOf("STARTTLS") < f.logg.findIndex((l) => l.startsWith("AUTH")));
});

test("SMTP: AUTH LOGIN når serveren bare tilbyr LOGIN", async () => {
  const f = falskServer({ ehloTls: ["skjold.test", "AUTH LOGIN"] });
  await smtpSend({ connect: f.connect, vert: "smtp.test", port: 587, bruker: "a@skjold-lab.com", token: "tøkn", fra: "a@skjold-lab.com", til: ["b@eksempel.no"], data: "x" });
  assert.equal(f.auth.metode, "LOGIN"); assert.equal(f.auth.bruker, "a@skjold-lab.com");
  assert.equal(f.auth.token, String.fromCharCode(...new TextEncoder().encode("tøkn")));   // UTF-8-byte
});

test("SMTP: uten STARTTLS i EHLO stopper klienten før innlogging", async () => {
  const f = falskServer({ ehlo: ["skjold.test", "AUTH PLAIN"] });
  await assert.rejects(smtpSend({ connect: f.connect, vert: "smtp.test", port: 587, bruker: "a@skjold-lab.com", token: "riktig", fra: "a@skjold-lab.com", til: ["b@eksempel.no"], data: "x" }),
    (e) => e instanceof SmtpFeil && !e.midlertidig && /STARTTLS/.test(e.message));
  assert.ok(!f.logg.some((l) => l.startsWith("AUTH")));
});

test("SMTP: feil token gir permanent feil (535), og send() prøver ikke igjen", async () => {
  const f = falskServer();
  const env = { SMTP_BRUKER: "ikke-svar@skjold-lab.com", SMTP_TOKEN: "galt" };
  const r = await send(env, f.connect, { til: "ola@eksempel.no", emne: "Hei", tekst: "x", vent: 1 });
  assert.equal(r.sendt, false); assert.equal(r.grunn, "avvist"); assert.match(r.melding, /535/);
  assert.equal(f.tilkoblinger.length, 1);
  assert.ok(!r.melding.includes("galt"));
});

test("send(): midlertidig feil (451) gir ett nytt forsøk", async () => {
  let n = 0;
  const f = falskServer({ svar: { SLUTT: () => (++n === 1 ? "451 4.3.0 prøv senere\r\n" : "250 ok\r\n") } });
  const env = { SMTP_BRUKER: "ikke-svar@skjold-lab.com", SMTP_TOKEN: "riktig" };
  const r = await send(env, f.connect, { til: "ola@eksempel.no", emne: "Hei", tekst: "x", vent: 1 });
  assert.deepEqual(r, { sendt: true });
  assert.equal(f.tilkoblinger.length, 2);
});

test("send(): uten SMTP_TOKEN hoppes e-posten over", async () => {
  const f = falskServer();
  assert.deepEqual(await send({}, f.connect, { til: "ola@eksempel.no", emne: "Hei", tekst: "x" }), { sendt: false, grunn: "ikke_satt_opp" });
  assert.equal(f.tilkoblinger.length, 0);
});

test("oppsett: flere avsendere med egne tokens, standardverdier og at ukryptert bare går i testmodus", () => {
  const o = postOppsett({ SMTP_BRUKER: "Ikke-Svar@skjold-lab.com", SMTP_TOKEN: "t1", SMTP_TOKENS: '{"hei@skjold-lab.com":"t2","ugyldig":"x"}', SMTP_SIKKERHET: "av" });
  assert.deepEqual(o.avsendere.map((x) => x.adresse), ["ikke-svar@skjold-lab.com", "hei@skjold-lab.com"]);
  assert.equal(o.vert, "smtp.protonmail.ch"); assert.equal(o.port, 587); assert.equal(o.sikkerhet, "starttls");
  assert.equal(postOppsett({ SMTP_SIKKERHET: "av", DEV_INSECURE: "1" }).sikkerhet, "av");
  assert.equal(postOppsett({}).aktiv, false);
});

test("MIME: overskrifter, koding, multipart og avmelding", () => {
  const m = lagMelding({ fra: { navn: "Kari Nordmann via Skjold", adresse: "ikke-svar@skjold-lab.com" }, til: ["ola@eksempel.no"],
    emne: "Kari har delt «Ferieplaner» med deg – æøå", tekst: "Hei Ola\nLinje to", html: "<p>Hei Ola</p>",
    avmeld: { https: "https://hjem.skjold-lab.com/api/post/avmeld?a=x&s=y" }, auto: true, dato: new Date(Date.UTC(2026, 10, 30, 12, 5, 9)) });
  const [hode, kropp] = [m.split("\r\n\r\n")[0], m.slice(m.indexOf("\r\n\r\n") + 4)];
  assert.match(hode, /^From: "Kari Nordmann via Skjold" <ikke-svar@skjold-lab\.com>$/m);
  assert.match(hode, /^To: ola@eksempel\.no$/m);
  assert.match(hode, /^Subject: =\?UTF-8\?B\?/m);
  assert.match(hode, /^Date: Mon, 30 Nov 2026 12:05:09 \+0000$/m);
  assert.match(hode, /^Message-ID: <[a-z0-9]+\.[0-9a-f]{16}@skjold-lab\.com>$/m);
  assert.match(hode, /^MIME-Version: 1\.0$/m);
  assert.match(hode, /^Auto-Submitted: auto-generated$/m);
  assert.match(hode, /^List-Unsubscribe: <https:\/\/hjem\.skjold-lab\.com\/api\/post\/avmeld\?a=x&s=y>$/m);
  assert.match(hode, /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m);
  const g = /boundary="([^"]+)"/.exec(hode)[1];
  assert.ok(kropp.includes(`--${g}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64`));
  assert.ok(kropp.includes(`--${g}\r\nContent-Type: text/html; charset=utf-8`));
  assert.ok(kropp.trimEnd().endsWith(`--${g}--`));
  // emnet dekodes tilbake til originalen
  const emne = /^Subject: ((?:.*\r\n )*.*)$/m.exec(m)[1].split("\r\n ").map((o) => new TextDecoder().decode(Uint8Array.from(atob(/=\?UTF-8\?B\?(.*)\?=/.exec(o)[1]), (c) => c.charCodeAt(0)))).join("");
  assert.equal(emne, "Kari har delt «Ferieplaner» med deg – æøå");
  // tekstdelen er base64 av teksten med CRLF, i linjer på høyst 76 tegn
  const deler = kropp.split(`--${g}`);
  const b64 = deler[1].split("\r\n\r\n")[1].trim();
  assert.ok(b64.split("\r\n").every((l) => l.length <= 76));
  assert.equal(Buffer.from(b64.replace(/\r\n/g, ""), "base64").toString("utf8"), "Hei Ola\r\nLinje to");
  // ingen linjer over 998 tegn
  assert.ok(m.split("\r\n").every((l) => l.length <= 998));
});

test("MIME: linjeskift i navn og emne kan ikke lage nye overskrifter, og ugyldige adresser avvises", () => {
  const m = lagMelding({ fra: { navn: "Ond\r\nBcc: alle@eksempel.no", adresse: "ikke-svar@skjold-lab.com" }, til: ["ola@eksempel.no"], emne: "Hei\r\nBcc: x@eksempel.no", tekst: "x" });
  assert.ok(!/^Bcc:/m.test(m));
  assert.throws(() => lagMelding({ fra: { adresse: "ikke-svar@skjold-lab.com" }, til: ["ola@eksempel.no>\r\nRCPT TO:<x@y.no"], emne: "x", tekst: "x" }));
  assert.throws(() => lagMelding({ fra: { adresse: "ugyldig" }, til: ["ola@eksempel.no"], emne: "x", tekst: "x" }));
  assert.equal(gyldigAdresse("a..b@eksempel.no"), false);
  assert.equal(gyldigAdresse("kari.nordmann+drive@eksempel.no"), true);
  assert.equal(maskert("kari@eksempel.no"), "k***@eksempel.no");
});

test("koding: lange emner brettes i ord på høyst 75 tegn, ASCII står urørt, navn siteres", () => {
  const k = kodHode("Ærlig talt ".repeat(12));
  assert.ok(k.split("\r\n ").length > 1);
  assert.ok(k.split("\r\n ").every((o) => o.length <= 75));
  assert.equal(kodHode("Hei fra Skjold"), "Hei fra Skjold");
  assert.equal(navnOgAdresse('Kari "K" Nordmann', "k@eksempel.no"), '"Kari \\"K\\" Nordmann" <k@eksempel.no>');
  assert.match(navnOgAdresse("Åse", "a@eksempel.no"), /^=\?UTF-8\?B\?.+\?= <a@eksempel\.no>$/);
  assert.equal(rfcDato(new Date(Date.UTC(2027, 0, 3, 4, 5, 6))), "Sun, 03 Jan 2027 04:05:06 +0000");
});

test("maler: alle gir emne, tekst og HTML i Skjold-design, og brukertekst escapes", () => {
  const d = MALER.del({ fraNavn: "Kari <script>", tjeneste: "Skjold Drive", tittel: "Plan & budsjett", lenke: "https://drive.eksempel.no/s/abc", melding: "Se <b>dette</b>", til: "ola@eksempel.no", passord: true });
  assert.equal(d.emne, "Kari <script> har delt «Plan & budsjett» med deg");
  assert.ok(!d.html.includes("<script>")); assert.ok(d.html.includes("Kari &lt;script&gt;")); assert.ok(d.html.includes("Se &lt;b&gt;dette&lt;/b&gt;"));
  assert.ok(d.html.includes('href="https://drive.eksempel.no/s/abc"'));
  assert.ok(d.html.includes("#0B0B0C") && d.html.includes("#F0C46A") && d.html.includes("#D9A441") && d.html.includes("Sora") && d.html.includes("IBM Plex Mono"));
  assert.match(d.tekst, /https:\/\/drive\.eksempel\.no\/s\/abc/);
  assert.match(d.tekst, /beskyttet med passord/);
  for (const [navn, data] of Object.entries({ kode: { kode: "482 913" }, tilbakestill: { lenke: "https://hjem.skjold-lab.com/x" }, ny_innlogging: { enhet: "Safari på iPhone", sted: "Bergen, NO", lenke: "https://hjem.skjold-lab.com/konto/" },
    bekreft: { lenke: "https://hjem.skjold-lab.com/y" }, brev: { emne: "Hei", tekst: "Avsnitt én\n\nAvsnitt to" } })) {
    const m = MALER[navn](data);
    assert.ok(m.emne && m.tekst && m.html.startsWith("<!doctype html>"), navn);
  }
  assert.match(MALER.kode({ kode: "482 913" }).emne, /482 913/);
  assert.match(MALER.ny_innlogging({ enhet: "Safari på iPhone", lenke: "https://x.no" }).tekst, /Safari på iPhone/);
  const sik = MALER.sikkerhet({ tittel: "Ny passkey på Skjold-kontoen", tekst: "Navn: <b>iPhone</b>\r\nBcc: x@y.no", enhet: "Safari på iPhone", lenke: "https://x.no/konto/?side=sikkerhet" });
  assert.equal(sik.emne, "Ny passkey på Skjold-kontoen");
  assert.match(sik.tekst, /Safari på iPhone/); assert.match(sik.tekst, /kan ikke slås av/);
  assert.ok(!sik.html.includes("<b>iPhone</b>")); assert.ok(!/\r\nBcc:/.test(sik.tekst));
});

test("maler: rammen tåler mørk modus (Outlook, Apple Mail, Gmail)", () => {
  const d = MALER.del({ fraNavn: "Kari", tjeneste: "Skjold Bilder", tittel: "Et bilde", lenke: "https://bilder.eksempel.no/s/abc123", til: "ola@eksempel.no" });
  // Både lys og mørk modus er støttet, og programmet får vite det.
  assert.match(d.html, /<meta name="color-scheme" content="light dark">/);
  assert.match(d.html, /<meta name="supported-color-schemes" content="light dark">/);
  // Mørk modus med egne, faste farger.
  assert.match(d.html, /@media \(prefers-color-scheme:dark\)\{.*\.sk-kort\{background:#151517!important/);
  // Outlook setter data-ogsc/data-ogsb når den farger om; da settes Skjold-fargene tilbake.
  assert.match(d.html, /\[data-ogsc\] \.sk-tekst\{color:#F2F2F0!important\}/);
  assert.match(d.html, /\[data-ogsb\] \.sk-kort\{background:#151517!important/);
  assert.match(d.html, /\[data-ogsb\] \.sk-knapp\{background:#D9A441!important/);
  assert.match(d.html, /\[data-ogsc\] \.sk-knapptekst\{color:#0B0B0C!important\}/);
  // Knappen: gull med nesten svart tekst, med bgcolor for Outlook, og riktig lenke.
  assert.match(d.html, /<td bgcolor="#D9A441" class="sk-knapp"/);
  assert.match(d.html, /href="https:\/\/bilder\.eksempel\.no\/s\/abc123" class="sk-knapptekst" style="[^"]*color:#0B0B0C/);
  // Kortet og bakgrunnen har bgcolor i tillegg til CSS, og merket har en klasse som bytter farge i mørk modus.
  assert.match(d.html, /bgcolor="#FFFFFF" class="sk-kort"/);
  assert.match(d.html, /class="sk-stolpe"/);
});

test("maler: kontrasten i rammen holder WCAG AA i både lys og mørk utgave", async () => {
  const { EPOST_FARGER: F } = await import("../src/post.js");
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const m of [F.lys, F.mork]) {
    for (const farge of [m.tekst, m.brod, m.dempet, m.gull]) assert.ok(kontrast(farge, m.kort) >= 4.5, `${farge} på ${m.kort}`);
    assert.ok(kontrast(m.svak, m.bg) >= 4.5, `${m.svak} på ${m.bg}`);
    assert.ok(kontrast(m.notisTekst, m.notisBg) >= 4.5);
  }
  assert.ok(kontrast(F.knappTekst, F.knapp) >= 7);
});
