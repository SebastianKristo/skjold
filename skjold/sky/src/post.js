// Skjold Post: e-post fra skjold-lab.com via Proton Mail (SMTP-innsending med token, smtp.protonmail.ch:587, STARTTLS).
// Modulen har ingen avhengigheter til Workers-miljøet: `connect` (fra cloudflare:sockets) sendes inn, så protokollen og
// MIME kan testes i Node med en falsk forbindelse. Innhold og token logges aldri – bare mal, mottaker (maskert) og utfall.

const enc = new TextEncoder();
const dek = () => new TextDecoder();

export class SmtpFeil extends Error {
  /** @param {string} melding @param {number} kode SMTP-kode (0 = nett/tidsavbrudd) @param {boolean} midlertidig verdt å prøve igjen */
  constructor(melding, kode = 0, midlertidig = true) {
    super(melding);
    this.name = "SmtpFeil";
    this.kode = kode;
    this.midlertidig = midlertidig;
  }
}

// ---------- hjelpere ----------
export const gyldigAdresse = (e) => typeof e === "string" && e.length <= 254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(e)
  && !e.includes("..");
/** «kari@eksempel.no» → «k***@eksempel.no» (til logger). */
export const maskert = (e) => { const [l, d] = String(e || "").split("@"); return d ? (l || "").slice(0, 1) + "***@" + d : "***"; };
const utenLinjeskift = (s) => String(s ?? "").replace(/[\r\n\t\0]+/g, " ").trim();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const b64tekst = (t) => b64(enc.encode(t));
/** Base64 i linjer på 76 tegn (RFC 2045). */
const b64linjer = (t) => b64tekst(t).replace(/.{1,76}/g, (x) => x + "\r\n").replace(/\r\n$/, "");

/** Overskrift med RFC 2047 B-koding når det trengs. Ord på høyst 45 byte UTF-8, brettet med CRLF + mellomrom. */
export function kodHode(tekst) {
  const t = utenLinjeskift(tekst);
  if (/^[\x20-\x7e]*$/.test(t) && !/=\?/.test(t) && t.length <= 900) return t;
  const ord = [];
  let biter = [], n = 0;
  for (const tegn of t) {
    const l = enc.encode(tegn).length;
    if (n + l > 45 && biter.length) { ord.push(biter.join("")); biter = []; n = 0; }
    biter.push(tegn); n += l;
  }
  if (biter.length) ord.push(biter.join(""));
  return ord.map((o) => "=?UTF-8?B?" + b64tekst(o) + "?=").join("\r\n ");
}
/** «Navn» <adresse> med trygg koding av navnet. */
export function navnOgAdresse(navn, adresse) {
  const n = utenLinjeskift(navn);
  if (!n) return "<" + adresse + ">";
  if (/^[A-Za-z0-9 !#$%&'*+\-/=?^_`{|}~.]+$/.test(n)) return '"' + n + '" <' + adresse + ">";
  if (/^[\x20-\x7e]+$/.test(n)) return '"' + n.replace(/["\\]/g, "\\$&") + '" <' + adresse + ">";
  return kodHode(n) + " <" + adresse + ">";
}
const MND = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAG = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** RFC 5322-dato i UTC: «Mon, 30 Nov 2026 12:00:00 +0000». */
export function rfcDato(d = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${DAG[d.getUTCDay()]}, ${p(d.getUTCDate())} ${MND[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
}
const tilfeldigHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Metodene i en kalenderinvitasjon (iTIP, RFC 5546) som Skjold Post sender. */
export const KALENDER_METODER = ["REQUEST", "CANCEL"];
const ICS_MAKS = 64 * 1024;
/**
 * Sjekk og normaliser en iCalendar-fil fra en koblet server. Gir teksten med CRLF, eller null når den ikke er en enkel
 * VCALENDAR med METHOD som oppgitt og minst én VEVENT. Ingen kontrolltegn (utenom CRLF og tabulator), høyst 64 KiB.
 */
export function rensIcs(ics, metode) {
  if (typeof ics !== "string" || !KALENDER_METODER.includes(metode)) return null;
  const t = ics.replace(/\r?\n/g, "\r\n").replace(/(\r\n)+$/, "") + "\r\n";
  if (enc.encode(t).length > ICS_MAKS || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(t)) return null;
  const linjer = t.slice(0, -2).split("\r\n");
  if (linjer[0] !== "BEGIN:VCALENDAR" || linjer[linjer.length - 1] !== "END:VCALENDAR") return null;
  const metoder = linjer.filter((l) => /^METHOD:/i.test(l));
  if (metoder.length !== 1 || metoder[0].toUpperCase() !== "METHOD:" + metode) return null;
  if (!linjer.includes("BEGIN:VEVENT") || !linjer.includes("END:VEVENT")) return null;
  if (linjer.filter((l) => l === "BEGIN:VCALENDAR").length !== 1) return null;
  return t;
}

/**
 * Bygg en ferdig e-post (CRLF): multipart/alternative med tekst og HTML, UTF-8 og base64.
 * Med `kalender` ({metode, ics}): multipart/mixed med multipart/alternative (tekst, HTML og text/calendar; method=…) og
 * invite.ics som vedlegg. Da viser Gmail, Outlook og Apple Mail «Ja / Kanskje / Nei».
 * @param {{fra:{navn?:string,adresse:string}, til:string[], emne:string, tekst:string, html?:string, svarTil?:string,
 *          avmeld?:{https?:string,mailto?:string}, auto?:boolean, dato?:Date, id?:string, kalender?:{metode:string, ics:string}}} m
 */
export function lagMelding(m) {
  if (!gyldigAdresse(m.fra?.adresse)) throw new Error("ugyldig avsender");
  if (!Array.isArray(m.til) || !m.til.length || !m.til.every(gyldigAdresse)) throw new Error("ugyldig mottaker");
  const domene = m.fra.adresse.split("@")[1];
  const id = m.id || `<${Date.now().toString(36)}.${tilfeldigHex(8)}@${domene}>`;
  const h = [
    "From: " + navnOgAdresse(m.fra.navn, m.fra.adresse),
    "To: " + m.til.join(", "),
    "Subject: " + kodHode(m.emne),
    "Date: " + rfcDato(m.dato),
    "Message-ID: " + id,
    "MIME-Version: 1.0",
  ];
  if (m.svarTil && gyldigAdresse(m.svarTil)) h.push("Reply-To: " + m.svarTil);
  if (m.auto) h.push("Auto-Submitted: auto-generated");
  const av = [];
  if (m.avmeld?.https && /^https:\/\/[^\s<>]+$/.test(m.avmeld.https)) av.push("<" + m.avmeld.https + ">");
  if (m.avmeld?.mailto && /^mailto:[^\s<>]+$/.test(m.avmeld.mailto)) av.push("<" + m.avmeld.mailto + ">");
  if (av.length) {
    h.push("List-Unsubscribe: " + av.join(", "));
    if (m.avmeld.https) h.push("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  }
  const tekst = String(m.tekst || "").replace(/\r?\n/g, "\r\n");
  if (m.kalender) {
    const metode = m.kalender.metode, ics = rensIcs(m.kalender.ics, metode);
    if (!ics || !m.html) throw new Error("ugyldig kalenderinvitasjon");
    const ytre = "skjold-" + tilfeldigHex(12), indre = "skjold-alt-" + tilfeldigHex(12);
    h.push(`Content-Type: multipart/mixed; boundary="${ytre}"`);
    const del = (type, innhold) => `--${indre}\r\nContent-Type: ${type}\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64linjer(innhold)}\r\n`;
    return h.join("\r\n") + "\r\n\r\n"
      + `--${ytre}\r\nContent-Type: multipart/alternative; boundary="${indre}"\r\n\r\n`
      + del("text/plain; charset=utf-8", tekst) + del("text/html; charset=utf-8", m.html)
      + del(`text/calendar; method=${metode}; charset=UTF-8`, ics) + `--${indre}--\r\n`
      + `--${ytre}\r\nContent-Type: application/ics; name="invite.ics"\r\nContent-Disposition: attachment; filename="invite.ics"\r\n`
      + `Content-Transfer-Encoding: base64\r\n\r\n${b64linjer(ics)}\r\n--${ytre}--\r\n`;
  }
  if (!m.html) {
    h.push("Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64");
    return h.join("\r\n") + "\r\n\r\n" + b64linjer(tekst) + "\r\n";
  }
  const grense = "skjold-" + tilfeldigHex(12);
  h.push(`Content-Type: multipart/alternative; boundary="${grense}"`);
  const del = (type, innhold) => `--${grense}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64linjer(innhold)}\r\n`;
  return h.join("\r\n") + "\r\n\r\n" + del("text/plain", tekst) + del("text/html", m.html) + `--${grense}--\r\n`;
}

// ---------- SMTP ----------
function medTid(p, ms, hva) {
  let t;
  return Promise.race([p, new Promise((_, nei) => { t = setTimeout(() => nei(new SmtpFeil("tidsavbrudd: " + hva)), ms); })]).finally(() => clearTimeout(t));
}

function forbindelse(sock, ms) {
  const leser = sock.readable.getReader(), skriver = sock.writable.getWriter(), d = dek();
  let buf = "";
  return {
    sock,
    tomBuffer: () => buf === "",
    async svar(hva) {
      const linjer = [];
      for (;;) {
        let i;
        while ((i = buf.indexOf("\n")) < 0) {
          const { value, done } = await medTid(leser.read(), ms, hva);
          if (done) throw new SmtpFeil("serveren lukket forbindelsen (" + hva + ")");
          buf += d.decode(value, { stream: true });
          if (buf.length > 64 * 1024) throw new SmtpFeil("for langt svar fra serveren", 0, false);
        }
        const linje = buf.slice(0, i).replace(/\r$/, "");
        buf = buf.slice(i + 1);
        const m = /^(\d{3})([ -]?)(.*)$/.exec(linje);
        if (!m) throw new SmtpFeil("ugyldig svar fra serveren (" + hva + ")");
        linjer.push(m[3]);
        if (m[2] !== "-") return { kode: Number(m[1]), linjer };
      }
    },
    skriv: (s) => medTid(skriver.write(enc.encode(s)), ms, "skriving"),
    slipp() { try { leser.releaseLock(); } catch {} try { skriver.releaseLock(); } catch {} },
  };
}

/** Forvent en SMTP-kode; 4xx er midlertidig, 5xx permanent. Svarteksten tas med (uten hemmeligheter, de sendes aldri tilbake). */
async function forvent(f, koder, hva) {
  const s = await f.svar(hva);
  if (!koder.includes(s.kode)) throw new SmtpFeil(`${hva}: ${s.kode} ${s.linjer.join(" ").slice(0, 200)}`, s.kode, s.kode < 500);
  return s;
}

/**
 * Send én ferdig melding over SMTP-innsending.
 * @param {{connect:Function, vert:string, port:number, sikkerhet?:"starttls"|"tls"|"av", bruker:string, token:string,
 *          fra:string, til:string[], data:string, ehlo?:string, ms?:number}} o
 * `sikkerhet: "av"` (ukryptert) er bare for tester mot en lokal falsk server; da sendes ikke AUTH med mindre `token` er tomt.
 */
export async function smtpSend(o) {
  const ms = o.ms || 15000, sikkerhet = o.sikkerhet || "starttls", ehlo = o.ehlo || "skjold-lab.com";
  let sock = o.connect({ hostname: o.vert, port: o.port }, { secureTransport: sikkerhet === "tls" ? "on" : sikkerhet === "starttls" ? "starttls" : "off", allowHalfOpen: false });
  let f = forbindelse(sock, ms);
  try {
    await forvent(f, [220], "hilsen");
    await f.skriv(`EHLO ${ehlo}\r\n`);
    let e = await forvent(f, [250], "EHLO");
    if (sikkerhet === "starttls") {
      if (!e.linjer.some((l) => /^STARTTLS\b/i.test(l))) throw new SmtpFeil("serveren tilbyr ikke STARTTLS", 0, false);
      await f.skriv("STARTTLS\r\n");
      await forvent(f, [220], "STARTTLS");
      if (!f.tomBuffer()) throw new SmtpFeil("uventede data før TLS", 0, false);   // STARTTLS-injeksjon
      f.slipp();
      sock = sock.startTls({ expectedServerHostname: o.vert });
      f = forbindelse(sock, ms);
      await f.skriv(`EHLO ${ehlo}\r\n`);
      e = await forvent(f, [250], "EHLO etter TLS");
    }
    if (o.token) {
      if (sikkerhet === "av") throw new SmtpFeil("innlogging uten TLS er ikke tillatt", 0, false);
      const auth = (e.linjer.find((l) => /^AUTH[ =]/i.test(l)) || "").toUpperCase().split(/[ =]+/).slice(1);
      if (auth.includes("PLAIN") || !auth.includes("LOGIN")) {
        await f.skriv("AUTH PLAIN " + b64tekst("\0" + o.bruker + "\0" + o.token) + "\r\n");
        await forvent(f, [235], "AUTH");
      } else {
        await f.skriv("AUTH LOGIN\r\n");
        await forvent(f, [334], "AUTH");
        await f.skriv(b64tekst(o.bruker) + "\r\n");
        await forvent(f, [334], "AUTH");
        await f.skriv(b64tekst(o.token) + "\r\n");
        await forvent(f, [235], "AUTH");
      }
    }
    await f.skriv(`MAIL FROM:<${o.fra}>\r\n`);
    await forvent(f, [250], "MAIL FROM");
    for (const t of o.til) {
      await f.skriv(`RCPT TO:<${t}>\r\n`);
      await forvent(f, [250, 251], "RCPT TO");
    }
    await f.skriv("DATA\r\n");
    await forvent(f, [354], "DATA");
    const kropp = String(o.data).replace(/\r?\n/g, "\r\n").replace(/(^|\r\n)\./g, "$1..");
    await f.skriv(kropp.endsWith("\r\n") ? kropp + ".\r\n" : kropp + "\r\n.\r\n");
    const ok = await forvent(f, [250], "innsending");
    try { await f.skriv("QUIT\r\n"); await f.svar("QUIT"); } catch { /* ikke viktig */ }
    return { ok: true, svar: ok.linjer.join(" ").slice(0, 200) };
  } finally {
    f.slipp();
    try { await sock.close(); } catch {}
  }
}

// ---------- oppsett ----------
/**
 * Innstillingene for Skjold Post fra miljøet. Avsenderadresser: SMTP_BRUKER (med SMTP_TOKEN) og eventuelt flere i
 * SMTP_TOKENS (JSON {"adresse":"token"}) – Proton lager ett token per adresse.
 */
export function postOppsett(env) {
  const avsendere = [];
  const bruker = String(env.SMTP_BRUKER || "").trim().toLowerCase();
  if (gyldigAdresse(bruker) && env.SMTP_TOKEN) avsendere.push({ adresse: bruker, token: String(env.SMTP_TOKEN) });
  if (env.SMTP_TOKENS) {
    try {
      for (const [a, t] of Object.entries(JSON.parse(String(env.SMTP_TOKENS)))) {
        const adr = a.trim().toLowerCase();
        if (gyldigAdresse(adr) && t && !avsendere.some((x) => x.adresse === adr)) avsendere.push({ adresse: adr, token: String(t) });
      }
    } catch { console.log("Skjold Post: SMTP_TOKENS er ikke gyldig JSON – ignoreres"); }
  }
  const test = String(env.DEV_INSECURE || "") === "1";
  const sikkerhet = test && /^(av|off)$/i.test(String(env.SMTP_SIKKERHET || "")) ? "av" : /^tls$/i.test(String(env.SMTP_SIKKERHET || "")) ? "tls" : "starttls";
  return {
    aktiv: avsendere.length > 0,
    vert: String(env.SMTP_VERT || "smtp.protonmail.ch"),
    port: Number(env.SMTP_PORT || 587),
    sikkerhet,
    navn: String(env.POST_NAVN || "Skjold"),
    avsendere,
    standard: avsendere[0] || null,
  };
}

/**
 * Send en e-post med ett nytt forsøk ved midlertidige feil. Gir {sendt:true} eller {sendt:false, grunn}.
 * Uten oppsett (ingen token) hoppes sendingen over og det logges.
 */
export async function send(env, connect, { fra, fraNavn, til, emne, tekst, html, svarTil, avmeld, auto = true, kalender, mal = "fritt", vent = 1500 }) {
  const o = postOppsett(env);
  const mottakere = (Array.isArray(til) ? til : [til]).map((x) => String(x).trim().toLowerCase());
  if (!o.aktiv) { console.log(`Skjold Post: ikke satt opp – hopper over «${mal}» til ${mottakere.map(maskert).join(", ")}`); return { sendt: false, grunn: "ikke_satt_opp" }; }
  const avs = (fra && o.avsendere.find((x) => x.adresse === String(fra).toLowerCase())) || (fra ? null : o.standard);
  if (!avs) return { sendt: false, grunn: "ukjent_avsender" };
  let data;
  try { data = lagMelding({ fra: { navn: fraNavn || o.navn, adresse: avs.adresse }, til: mottakere, emne, tekst, html, svarTil, avmeld, auto, kalender }); }
  catch (e) { return { sendt: false, grunn: "ugyldig", melding: String(e.message || e) }; }
  const t0 = Date.now();
  for (let forsok = 1; forsok <= 2; forsok++) {
    try {
      await smtpSend({ connect, vert: o.vert, port: o.port, sikkerhet: o.sikkerhet, bruker: avs.adresse, token: o.sikkerhet === "av" ? "" : avs.token,
        fra: avs.adresse, til: mottakere, data });
      console.log(`Skjold Post: sendt «${mal}» til ${mottakere.map(maskert).join(", ")} (${Date.now() - t0} ms, forsøk ${forsok})`);
      return { sendt: true };
    } catch (e) {
      const midl = !(e instanceof SmtpFeil) || e.midlertidig;
      console.log(`Skjold Post: feil ved «${mal}» til ${mottakere.map(maskert).join(", ")} (forsøk ${forsok}): ${String(e.message || e).slice(0, 200)}`);
      if (!midl || forsok === 2) return { sendt: false, grunn: midl ? "midlertidig_feil" : "avvist", melding: String(e.message || e).slice(0, 200) };
      await new Promise((r) => setTimeout(r, vent));
    }
  }
  return { sendt: false, grunn: "midlertidig_feil" };
}

// ---------- maler (Skjold-design: mørkt, Sora og IBM Plex Mono med reservefonter) ----------
const SANS = "Sora,'Helvetica Neue',Helvetica,Arial,sans-serif";
const MONO = "'IBM Plex Mono',Menlo,Consolas,'Courier New',monospace";
/**
 * Skjold-merket: fem stolper, den midterste i gull. Laget som tabell, så det vises i alle e-postprogrammer.
 * `farge` er de fire andre stolpene, `klasse` lar mørk modus bytte fargen (se FARGER_CSS).
 */
const merkeTabell = (farge = "#F2F2F0", klasse = "") => {
  const h = [15, 22, 28, 22, 15];
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>${h.map((x, i) =>
    `${i ? '<td width="3" style="width:3px;font-size:0;line-height:0">&nbsp;</td>' : ""}<td width="5" valign="top" style="width:5px;vertical-align:top;font-size:0;line-height:0"><div${i !== 2 && klasse ? ` class="${klasse}"` : ""} style="width:5px;height:${x}px;border-radius:3px;background:${i === 2 ? "#D9A441" : farge};background-color:${i === 2 ? "#D9A441" : farge};font-size:0;line-height:0">&nbsp;</div></td>`).join("")}</tr></table>`;
};
/** Merket på mørk bakgrunn (kalenderinvitasjonene). */
const MERKE = merkeTabell("#F2F2F0");

/**
 * Fargene i rammen. Lys utgave som standard, mørk Skjold-utgave i mørk modus.
 * Hvorfor lys som standard: Outlook (iOS, Android, outlook.com) og Gmail-appene snur fargene selv i mørk modus. En lys
 * e-post tåler det (mørk tekst blir lys, hvit bakgrunn blir mørk), mens en mørk e-post ble grå med grå tekst og en
 * brun knapp. Programmer som forstår `prefers-color-scheme` (Apple Mail, iOS Mail, Outlook for Mac) får den mørke
 * utgaven fra FARGER_CSS. Outlook merker elementene den har farget om med data-ogsc (tekst) og data-ogsb (bakgrunn);
 * reglene med de merkene setter de mørke Skjold-fargene tilbake.
 */
export const EPOST_FARGER = {
  lys: { bg: "#F4F3EF", kort: "#FFFFFF", kant: "#E4E2DC", tekst: "#161617", brod: "#33332F", dempet: "#5E5E58", svak: "#66665F", gull: "#7A5A12", flate: "#F7F5EF", notisBg: "#FBF3E2", notisKant: "#E8D3A4", notisTekst: "#4A3A14", merke: "#161617" },
  mork: { bg: "#0B0B0C", kort: "#151517", kant: "#2A2A2E", tekst: "#F2F2F0", brod: "#D6D6D2", dempet: "#A8A8A3", svak: "#8A8A85", gull: "#F0C46A", flate: "#101011", notisBg: "#1C170D", notisKant: "#5A4420", notisTekst: "#E8D9B5", merke: "#F2F2F0" },
  /** Knappen er lik i begge moduser: Skjold-gull med nesten svart tekst (kontrast over 8:1). */
  knapp: "#D9A441", knappTekst: "#0B0B0C",
};

/** Reglene for mørk modus, felles for rammen. To <style>-blokker: Gmail kaster en hel blokk den ikke forstår. */
const FARGER_CSS = (() => {
  const m = EPOST_FARGER.mork, K = EPOST_FARGER;
  const regler = (pre) => [
    `${pre}.sk-bg{background:${m.bg}!important;background-color:${m.bg}!important}`,
    `${pre}.sk-kort{background:${m.kort}!important;background-color:${m.kort}!important;border-color:${m.kant}!important}`,
    `${pre}.sk-flate{background:${m.flate}!important;background-color:${m.flate}!important;border-color:${m.kant}!important}`,
    `${pre}.sk-notis{background:${m.notisBg}!important;background-color:${m.notisBg}!important;border-color:${m.notisKant}!important}`,
    `${pre}.sk-notistekst{color:${m.notisTekst}!important}`,
    `${pre}.sk-tekst{color:${m.tekst}!important}`, `${pre}.sk-brod{color:${m.brod}!important}`,
    `${pre}.sk-dempet{color:${m.dempet}!important}`, `${pre}.sk-svak{color:${m.svak}!important}`,
    `${pre}.sk-gull{color:${m.gull}!important}`, `${pre}.sk-lenke{color:${m.gull}!important}`,
    `${pre}.sk-stolpe{background:${m.merke}!important;background-color:${m.merke}!important}`,
    `${pre}.sk-knapp{background:${K.knapp}!important;background-color:${K.knapp}!important}`,
    `${pre}.sk-knapptekst{color:${K.knappTekst}!important}`,
  ].join("");
  return `<style>:root{color-scheme:light dark;supported-color-schemes:light dark}body{margin:0;padding:0}`
    + `@media (prefers-color-scheme:dark){${regler("")}}</style>`
    + `<style>${regler("[data-ogsc] ").replace(/\[data-ogsc\] (\.sk-(?:bg|kort|flate|notis|stolpe|knapp)\{)/g, "[data-ogsb] $1")}</style>`;
})();

/**
 * Felles ramme. `avsnitt` er ren tekst (escapes her). Gir {html, tekst}.
 * Tabeller med bgcolor og innebygd stil (Outlook og Gmail), og klasser for mørk modus (FARGER_CSS).
 * @param {{merkelapp:string, tittel:string, forhånd?:string, avsnitt:string[], sitat?:string, kode?:string,
 *          knapp?:{tekst:string,url:string}, notis?:string, bunn:string[]}} d
 */
function ramme(d) {
  const L = EPOST_FARGER.lys, K = EPOST_FARGER;
  const p = (t) => `<p class="sk-brod" style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.6;color:${L.brod}">${esc(t)}</p>`;
  const html = `<!doctype html><html lang="nb" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(d.tittel)}</title>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700&amp;family=IBM+Plex+Mono:wght@400;500&amp;display=swap" rel="stylesheet">
${FARGER_CSS}
</head><body class="sk-bg" style="margin:0;padding:0;background:${L.bg};background-color:${L.bg};color:${L.tekst}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px">${esc(d.forhånd || d.tittel)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${L.bg}" class="sk-bg" style="background:${L.bg};background-color:${L.bg}"><tr><td align="center" class="sk-bg" bgcolor="${L.bg}" style="padding:32px 14px;background-color:${L.bg}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:0 6px 22px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle">${merkeTabell(L.merke, "sk-stolpe")}</td>
<td valign="middle" class="sk-tekst" style="padding-left:12px;font-family:${SANS};font-size:17px;font-weight:600;letter-spacing:.14em;color:${L.tekst}">SKJOLD</td></tr></table></td></tr>
<tr><td bgcolor="${L.kort}" class="sk-kort" style="background:${L.kort};background-color:${L.kort};border:1px solid ${L.kant};border-radius:20px;padding:30px 28px">
<div class="sk-gull" style="font-family:${MONO};font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:${L.gull};margin:0 0 10px">${esc(d.merkelapp)}</div>
<h1 class="sk-tekst" style="margin:0 0 18px;font-family:${SANS};font-size:24px;line-height:1.3;font-weight:700;color:${L.tekst}">${esc(d.tittel)}</h1>
${d.avsnitt.map(p).join("\n")}
${d.sitat ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px;border-collapse:separate"><tr><td bgcolor="${L.flate}" class="sk-flate sk-tekst" style="padding:12px 16px;border-left:3px solid ${K.knapp};background:${L.flate};background-color:${L.flate};border-radius:0 12px 12px 0;font-family:${SANS};font-size:15px;line-height:1.6;color:${L.tekst};white-space:pre-wrap">${esc(d.sitat)}</td></tr></table>` : ""}
${d.kode ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;border-collapse:separate"><tr><td bgcolor="${L.flate}" align="center" class="sk-flate sk-gull" style="padding:16px;border-radius:14px;background:${L.flate};background-color:${L.flate};border:1px solid ${L.kant};text-align:center;font-family:${MONO};font-size:30px;letter-spacing:.28em;color:${L.gull}">${esc(d.kode)}</td></tr></table>` : ""}
${d.knapp ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 18px"><tr><td bgcolor="${K.knapp}" class="sk-knapp" style="border-radius:22px;background:${K.knapp};background-color:${K.knapp}">
<a href="${esc(d.knapp.url)}" class="sk-knapptekst" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:15px;font-weight:700;color:${K.knappTekst};text-decoration:none;border-radius:22px"><span class="sk-knapptekst" style="color:${K.knappTekst}">${esc(d.knapp.tekst)}</span></a></td></tr></table>
<p class="sk-dempet" style="margin:0 0 14px;font-family:${SANS};font-size:12.5px;line-height:1.5;color:${L.dempet}">Virker ikke knappen? Kopier denne adressen:<br><a href="${esc(d.knapp.url)}" class="sk-lenke" style="font-family:${MONO};color:${L.gull};text-decoration:underline;word-break:break-all"><span class="sk-lenke" style="color:${L.gull}">${esc(d.knapp.url)}</span></a></p>` : ""}
${d.notis ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr><td bgcolor="${L.notisBg}" class="sk-notis sk-notistekst" style="padding:12px 14px;border-radius:12px;background:${L.notisBg};background-color:${L.notisBg};border:1px solid ${L.notisKant};font-family:${SANS};font-size:13px;line-height:1.5;color:${L.notisTekst}">${esc(d.notis)}</td></tr></table>` : ""}
</td></tr>
<tr><td class="sk-svak" style="padding:20px 8px 0;font-family:${SANS};font-size:12px;line-height:1.6;color:${L.svak}">${d.bunn.map(esc).join("<br>")}</td></tr>
</table></td></tr></table></body></html>`;
  const tekst = [d.tittel, "", ...d.avsnitt.flatMap((x) => [x, ""]), ...(d.sitat ? ["«" + d.sitat + "»", ""] : []), ...(d.kode ? [d.kode, ""] : []),
    ...(d.knapp ? [d.knapp.tekst + ": " + d.knapp.url, ""] : []), ...(d.notis ? [d.notis, ""] : []), "--", ...d.bunn].join("\n");
  return { html, tekst };
}

const BUNN_KONTO = "Skjold Lab · hjem.skjold-lab.com";
const fmtTid = (t) => {
  const d = new Date(t || Date.now());
  try { return d.toLocaleString("nb-NO", { timeZone: "Europe/Oslo", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  catch { return d.toISOString().replace("T", " ").slice(0, 16) + " UTC"; }
};

// ---------- kalender (invitasjon, endring, avlysning og påminnelse) ----------
const MND_KORT = ["JAN", "FEB", "MAR", "APR", "MAI", "JUN", "JUL", "AUG", "SEP", "OKT", "NOV", "DES"];
const GJEST_STATUS = { accepted: "Ja", tentative: "Kanskje", declined: "Nei" };
const KAL_TYPER = {
  invitasjon: { merke: "Invitasjon", emne: (f, t) => `Invitasjon: ${t}`, inn: (f) => `${f} inviterer deg.` },
  endring: { merke: "Endret", emne: (f, t) => `Endret: ${t}`, inn: (f) => `${f} har endret avtalen. Sjekk tid og sted.` },
  avlysning: { merke: "Avlyst", emne: (f, t) => `Avlyst: ${t}`, inn: (f) => `${f} har avlyst avtalen.` },
  paminnelse: { merke: "Påminnelse", emne: (f, t, om) => `Påminnelse: ${t}${om ? " " + om : ""}`, inn: () => "" },
};

/**
 * Kalender-e-posten. Alt er ren tekst fra serveren og escapes her; lenkene er sjekket av den som kaller.
 * @param {{type?:"invitasjon"|"endring"|"avlysning"|"paminnelse", fraNavn?:string, tittel:string, naar:string, dato?:string,
 *          om?:string, sted?:string, beskrivelse?:string, melding?:string, arrangor?:string, gjester?:{navn:string,status?:string}[],
 *          svar?:{ja?:string,kanskje?:string,nei?:string}, leggTil?:string, apne?:string, tjeneste?:string, til?:string}} d
 */
function kalenderMal(d) {
  const type = KAL_TYPER[d.type] ? d.type : "invitasjon", T = KAL_TYPER[type];
  const fra = utenLinjeskift(d.fraNavn).slice(0, 60) || "Noen";
  const tittel = utenLinjeskift(d.tittel).slice(0, 200) || "Avtale";
  const naar = utenLinjeskift(d.naar).slice(0, 120);
  const sted = utenLinjeskift(d.sted).slice(0, 200);
  const om = utenLinjeskift(d.om).slice(0, 40);
  const tjeneste = utenLinjeskift(d.tjeneste).slice(0, 40) || "Skjold Kalender";
  const arrangor = utenLinjeskift(d.arrangor).slice(0, 80) || fra;
  const beskrivelse = String(d.beskrivelse || "").replace(/\r\n/g, "\n").slice(0, 2000).trim();
  const melding = String(d.melding || "").replace(/\r\n/g, "\n").slice(0, 1000).trim();
  const gjester = (Array.isArray(d.gjester) ? d.gjester : []).slice(0, 30)
    .map((g) => ({ navn: utenLinjeskift(g?.navn).slice(0, 80), status: GJEST_STATUS[g?.status] || "Venter" })).filter((g) => g.navn);
  const avlyst = type === "avlysning";
  const svar = !avlyst && type !== "paminnelse" && d.svar ? d.svar : null;
  const kart = sted ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(sted) : "";
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d.dato || ""));
  const emne = T.emne(fra, tittel, om) + (naar && type !== "paminnelse" ? " · " + naar : "");
  const inn = type === "paminnelse" ? (om ? `«${tittel}» starter ${om}.` : `«${tittel}» starter snart.`) : T.inn(fra);

  // ---- HTML (tabeller og innebygd CSS, så det virker i e-postprogrammer) ----
  const L = "font-family:" + SANS + ";";
  const rad = (etikett, innhold) => `<tr><td valign="top" style="padding:10px 0;border-top:1px solid #26262A;width:92px;${L}font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8E8E8A;font-family:${MONO}">${esc(etikett)}</td>
<td valign="top" style="padding:10px 0 10px 12px;border-top:1px solid #26262A;${L}font-size:15px;line-height:1.5;color:#F2F2F0">${innhold}</td></tr>`;
  const pille = (t) => `<span style="display:inline-block;padding:2px 9px;border-radius:999px;border:1px solid ${t === "Ja" ? "#3E6B4A" : t === "Nei" ? "#6B3A35" : t === "Kanskje" ? "#5A4420" : "#33333A"};font-family:${MONO};font-size:11px;color:${t === "Ja" ? "#9FD3AE" : t === "Nei" ? "#E7A69E" : t === "Kanskje" ? "#E8D9B5" : "#A8A8A4"}">${esc(t)}</span>`;
  const knapp = (tekst, url, hoved) => `<td style="padding:0 8px 8px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${hoved ? "#F0C46A" : "#151517"}" style="border-radius:22px;background:${hoved ? "#F0C46A" : "#151517"};border:1px solid ${hoved ? "#F0C46A" : "#3A3A40"}">
<a href="${esc(url)}" style="display:inline-block;padding:10px 20px;${L}font-size:14px;font-weight:600;color:${hoved ? "#0B0B0C" : "#F2F2F0"};text-decoration:none;border-radius:22px">${esc(tekst)}</a></td></tr></table></td>`;
  const flis = dm ? `<td valign="top" width="64" style="width:64px;padding-right:16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="64" style="border-collapse:separate;border:1px solid #3A3A40;border-radius:14px;background:#101011">
<tr><td align="center" style="padding:7px 0 0;font-family:${MONO};font-size:11px;letter-spacing:.16em;color:#D9A441">${MND_KORT[Number(dm[2]) - 1]}</td></tr>
<tr><td align="center" style="padding:0 0 8px;${L}font-size:26px;font-weight:700;line-height:1.15;color:#F2F2F0">${Number(dm[3])}</td></tr></table></td>` : "";
  const rader = [
    naar ? rad("Når", esc(naar)) : "",
    sted ? rad("Hvor", `${esc(sted)}<br><a href="${esc(kart)}" style="font-family:${MONO};font-size:12.5px;color:#D9A441;text-decoration:none">Vis i kart ›</a>`) : "",
    rad("Arrangør", esc(arrangor)),
    gjester.length ? rad("Gjester", gjester.map((g) => `<div style="padding:2px 0">${esc(g.navn)} ${pille(g.status)}</div>`).join("")) : "",
  ].join("");
  const lenker = [svar?.ja && ["Ja", svar.ja, true], svar?.kanskje && ["Kanskje", svar.kanskje, false], svar?.nei && ["Nei", svar.nei, false]].filter(Boolean);
  const andre = [!avlyst && d.leggTil && ["Legg til i kalender", d.leggTil], d.apne && ["Åpne i " + tjeneste, d.apne]].filter(Boolean);
  const html = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"><title>${esc(tittel)}</title></head>
<body style="margin:0;padding:0;background:#0B0B0C;color:#F2F2F0">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#0B0B0C">${esc([inn, naar, sted].filter(Boolean).join(" · "))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0B0B0C" style="background:#0B0B0C"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:0 6px 22px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle">${MERKE}</td>
<td valign="middle" style="padding-left:12px;${L}font-size:17px;font-weight:600;letter-spacing:.14em;color:#F2F2F0">SKJOLD</td></tr></table></td></tr>
<tr><td bgcolor="#151517" style="background:#151517;border:1px solid #26262A;border-radius:20px;padding:28px 26px">
<div style="font-family:${MONO};font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:${avlyst ? "#E7A69E" : "#D9A441"};margin:0 0 14px">${esc(T.merke)} · ${esc(tjeneste)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>${flis}<td valign="top">
<h1 style="margin:0 0 6px;${L}font-size:23px;line-height:1.3;font-weight:700;color:#F2F2F0${avlyst ? ";text-decoration:line-through" : ""}">${esc(tittel)}</h1>
${inn ? `<p style="margin:0;${L}font-size:14.5px;line-height:1.5;color:#B9B9B4">${esc(inn)}</p>` : ""}</td></tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:20px 0 4px;border-collapse:collapse">${rader}</table>
${beskrivelse ? `<div style="margin:12px 0 0;padding:14px 16px;border-radius:14px;background:#101011;border:1px solid #26262A;${L}font-size:14.5px;line-height:1.6;color:#D6D6D2;white-space:pre-wrap">${esc(beskrivelse)}</div>` : ""}
${melding ? `<div style="margin:14px 0 0;padding:12px 16px;border-left:3px solid #D9A441;background:#101011;border-radius:0 12px 12px 0;${L}font-size:14.5px;line-height:1.6;color:#F2F2F0;white-space:pre-wrap">${esc(melding)}</div>` : ""}
${lenker.length ? `<p style="margin:22px 0 10px;${L}font-size:15px;font-weight:600;color:#F2F2F0">Kommer du?</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${lenker.map(([t, u, h]) => knapp(t, u, h)).join("")}</tr></table>` : ""}
${andre.length ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:${lenker.length ? 6 : 22}px"><tr>${andre.map(([t, u]) => knapp(t, u, !lenker.length && t === andre[0][0])).join("")}</tr></table>` : ""}
${avlyst ? `<p style="margin:18px 0 0;padding:12px 14px;border-radius:12px;background:#1F1212;border:1px solid #5A2A25;${L}font-size:13px;line-height:1.5;color:#F1C9C3">Avtalen er fjernet. Kalenderen din oppdateres når du åpner vedlegget eller svaret fra kalenderprogrammet.</p>` : ""}
</td></tr>
<tr><td style="padding:20px 8px 0;${L}font-size:12px;line-height:1.6;color:#7A7A76">${[
    type === "paminnelse" ? "Du får denne påminnelsen fordi du har sagt ja til avtalen, eller fordi du har slått på påminnelse på e-post."
      : `Du får denne e-posten fordi ${esc(fra)} la deg til som gjest${d.til ? " (" + esc(utenLinjeskift(d.til).slice(0, 120)) + ")" : ""}.`,
    svar ? "Svarknappene virker uten innlogging. Du kan også svare fra kalenderprogrammet ditt." : "",
    `Sendt med Skjold Post fra ${esc(tjeneste)} · skjold-lab.com`].filter(Boolean).join("<br>")}</td></tr>
</table></td></tr></table></body></html>`;

  // ---- ren tekst ----
  const tekst = [
    `${T.merke.toUpperCase()}: ${tittel}`, "", ...(inn ? [inn, ""] : []),
    ...(naar ? [`Når: ${naar}`] : []), ...(sted ? [`Hvor: ${sted}`, `Kart: ${kart}`] : []), `Arrangør: ${arrangor}`,
    ...(gjester.length ? ["Gjester:", ...gjester.map((g) => `  - ${g.navn} (${g.status})`)] : []), "",
    ...(beskrivelse ? [beskrivelse, ""] : []), ...(melding ? [`Melding fra ${fra}:`, melding, ""] : []),
    ...(lenker.length ? ["Kommer du?", ...lenker.map(([t, u]) => `  ${t}: ${u}`), ""] : []),
    ...andre.map(([t, u]) => `${t}: ${u}`), ...(andre.length ? [""] : []),
    "--", `Sendt med Skjold Post fra ${tjeneste} · skjold-lab.com`,
  ].join("\n");
  return { emne, tekst, html };
}

/** Malene. Hver gir {emne, tekst, html}. All tekst fra brukere escapes i HTML. */
export const MALER = {
  /** Deling fra en tjeneste (Drive, Notat, Skriv, Bilder): {fraNavn, tjeneste, tittel, lenke, melding?, til, passord?, utloper?} */
  del(d) {
    const fra = utenLinjeskift(d.fraNavn) || "Noen";
    const tittel = utenLinjeskift(d.tittel) || "en fil";
    const r = ramme({
      merkelapp: d.tjeneste || "Skjold",
      tittel: `Du har fått tilgang til «${tittel}»`,
      forhånd: `${fra} har delt «${tittel}» med deg i ${d.tjeneste || "Skjold"}.`,
      avsnitt: [`${fra} har delt «${tittel}» med deg i ${d.tjeneste || "Skjold"}.`, ...(d.melding ? [`Melding fra ${fra}:`] : [])],
      sitat: d.melding ? String(d.melding).slice(0, 500) : "",
      knapp: { tekst: "Åpne «" + (tittel.length > 40 ? tittel.slice(0, 38) + "…" : tittel) + "»", url: d.lenke },
      notis: [d.passord ? `Lenken er beskyttet med passord. Du får passordet av ${fra}.` : "", d.utloper ? `Lenken virker til ${fmtTid(d.utloper)}.` : ""].filter(Boolean).join(" "),
      bunn: [`Du får denne e-posten fordi ${fra} delte noe med ${d.til}. Du trenger ikke en Skjold-konto for å åpne lenken.`,
        "Svar ikke på denne e-posten – den blir ikke lest. Vil du ikke få flere slike e-poster, bruk lenken for å melde deg av.", "Skjold Lab · skjold-lab.com"],
    });
    return { emne: `${fra} har delt «${tittel}» med deg`, ...r };
  },
  /** «Inviter person» fra Skjold-kontoen: {fraNavn, til, ting?: string[], lenke, melding?, dager?} */
  invitasjon(d) {
    const fra = utenLinjeskift(d.fraNavn).slice(0, 60) || "Noen";
    const ting = (d.ting || []).map((x) => utenLinjeskift(x).slice(0, 60)).filter(Boolean).slice(0, 12);
    const r = ramme({
      merkelapp: "Skjold-konto",
      tittel: `${fra} har invitert deg til Skjold`,
      forhånd: ting.length ? `Du har fått tilgang til ${ting.join(", ")}.` : `${fra} har laget en Skjold-konto til deg.`,
      avsnitt: [
        ting.length ? `${fra} har gitt deg tilgang til ${ting.join(", ")}.` : `${fra} har laget en Skjold-konto til deg.`,
        "Trykk på knappen for å komme i gang. Etterpå lager du en passkey. Da logger du inn med Face ID, Touch ID, fingeren eller PIN i alle Skjold-appene, uten passord.",
        ...(d.melding ? [`Melding fra ${fra}:`] : []),
      ],
      sitat: d.melding ? String(d.melding).slice(0, 500) : "",
      knapp: { tekst: "Kom i gang", url: d.lenke },
      notis: `Lenken virker i ${d.dager || 7} dager og kan brukes én gang. Del den ikke med andre: den logger deg inn.`,
      bunn: [`Du får denne e-posten fordi ${fra} inviterte ${d.til} til Skjold. Kjenner du ikke avsenderen, kan du se bort fra den.`,
        "Svar ikke på denne e-posten – den blir ikke lest.", BUNN_KONTO],
    });
    return { emne: `${fra} har invitert deg til Skjold`, ...r };
  },
  /** {kode, minutter?} */
  nytt_passord({ kode }) {
    return { emne: "Koden for nytt passord på Skjold", ...ramme({
      merkelapp: "Skjold-konto", tittel: "Velg nytt passord", forhånd: "Koden gjelder i 10 minutter.",
      avsnitt: ["Skriv inn denne koden i Skjold for å velge et nytt passord."], kode,
      notis: "Koden gjelder i 10 minutter. Ikke del den med noen.",
      bunn: ["Hvis du ikke ba om nytt passord, kan du se bort fra denne e-posten.", BUNN_KONTO],
    }) };
  },
  kode(d) {
    const r = ramme({ merkelapp: "Skjold-konto", tittel: "Kode for innlogging", forhånd: `Koden din er ${d.kode}`,
      avsnitt: ["Skriv inn denne koden for å logge inn på Skjold-kontoen din."], kode: d.kode,
      notis: `Koden virker i ${d.minutter || 10} minutter. Del den aldri med noen – Skjold Lab spør deg aldri om den.`,
      bunn: ["Har du ikke prøvd å logge inn? Da kan du se bort fra denne e-posten. Noen kan ha skrevet adressen din ved en feil.", BUNN_KONTO] });
    return { emne: `${d.kode} er koden din for Skjold`, ...r };
  },
  /**
   * «Glemt passordet?» i en tjeneste (Drive, Bilder …) eller Skjold-kontoen: {lenke, minutter?, tjeneste?, navn?, server?}.
   * `tjeneste` er navnet brukeren ser («Skjold Drive»), `server` navnet på serveren («Drive hjemme»).
   */
  tilbakestill(d) {
    const tj = utenLinjeskift(d.tjeneste) || "", hvor = tj ? `brukeren din i ${tj}` : "Skjold-kontoen din";
    const hei = utenLinjeskift(d.navn) ? `Hei, ${utenLinjeskift(d.navn).slice(0, 60)}.` : "";
    const srv = utenLinjeskift(d.server) ? ` på serveren «${utenLinjeskift(d.server).slice(0, 60)}»` : "";
    const r = ramme({ merkelapp: tj || "Skjold-konto", tittel: "Tilbakestill passordet", forhånd: `Lag et nytt passord for ${hvor}.`,
      avsnitt: [...(hei ? [hei] : []), `Noen (forhåpentligvis du) ba om å tilbakestille passordet for ${hvor}${srv}.`, "Trykk på knappen for å lage et nytt passord."],
      knapp: { tekst: "Lag nytt passord", url: d.lenke }, notis: `Lenken virker i ${d.minutter || 30} minutter og kan brukes én gang.`,
      bunn: ["Ba du ikke om dette? Da kan du se bort fra e-posten. Passordet ditt er ikke endret.", "Svar ikke på denne e-posten – den blir ikke lest.",
        tj ? "Skjold Lab · skjold-lab.com" : BUNN_KONTO] });
    return { emne: `Tilbakestill passordet for ${tj || "Skjold"}`, ...r };
  },
  /** Kvittering etter nytt passord: {tjeneste?, navn?, server?, lenke?, tid?} – lenke = innloggingssiden. */
  passord_endret(d) {
    const tj = utenLinjeskift(d.tjeneste) || "", hvor = tj ? `brukeren din i ${tj}` : "Skjold-kontoen din";
    const hei = utenLinjeskift(d.navn) ? `Hei, ${utenLinjeskift(d.navn).slice(0, 60)}.` : "";
    const srv = utenLinjeskift(d.server) ? ` på serveren «${utenLinjeskift(d.server).slice(0, 60)}»` : "";
    const r = ramme({ merkelapp: (tj || "Skjold-konto") + " · sikkerhet", tittel: "Passordet ditt er endret", forhånd: `Passordet for ${hvor} ble nettopp endret.`,
      avsnitt: [...(hei ? [hei] : []), `Passordet for ${hvor}${srv} ble endret ${fmtTid(d.tid)}.`, "Alle enheter er logget ut, og app-passord (for eksempel for WebDAV og synk) er slettet.",
        "Logg inn igjen med det nye passordet. Apper og enheter som synker, må settes opp på nytt med nye app-passord."],
      ...(d.lenke ? { knapp: { tekst: "Logg inn", url: d.lenke } } : {}),
      notis: "Var det ikke deg? Kontakt administratoren av serveren med en gang. Noen kan ha tilgang til e-posten din.",
      bunn: ["Du får denne e-posten fordi passordet ble endret. Den kan ikke slås av.", "Svar ikke på denne e-posten – den blir ikke lest.", "Skjold Lab · skjold-lab.com"] });
    return { emne: `Passordet ditt for ${tj || "Skjold"} er endret`, ...r };
  },
  /** {enhet, sted?, tid?, lenke, venter?} */
  ny_innlogging(d) {
    const linjer = [`Enhet: ${d.enhet || "ukjent"}`, ...(d.sted ? [`Sted (omtrent): ${d.sted}`] : []), `Tid: ${fmtTid(d.tid)}`];
    const r = ramme({ merkelapp: "Skjold-konto · sikkerhet", tittel: "Ny innlogging på kontoen", forhånd: `${d.enhet || "En ny enhet"} logget inn på Skjold-kontoen din.`,
      avsnitt: ["Skjold-kontoen din ble nettopp brukt fra en ny nettleser eller telefon.", ...linjer,
        d.venter ? "Innloggingen venter på totrinnsbekreftelse. Uten passkey, kode eller godkjenning slipper den ikke inn." : "Var dette deg, trenger du ikke gjøre noe."],
      knapp: { tekst: "Se påloggede enheter", url: d.lenke },
      notis: "Var det ikke deg? Logg ut av enheten under Sikkerhet, eller velg «Logg ut overalt». Slå på totrinnsbekreftelse hvis du ikke har gjort det.",
      bunn: ["Du får denne e-posten fordi noen logget inn på Skjold-kontoen din. Varselet kan slås av under Sikkerhet på kontosiden.", BUNN_KONTO] });
    return { emne: "Ny innlogging på Skjold-kontoen din", ...r };
  },
  /**
   * Sikkerhetsendring på kontoen (passkey, passord, totrinn, ny server): {tittel, tekst?, enhet?, sted?, tid?, lenke, notis?}.
   * Kan ikke slås av.
   */
  sikkerhet(d) {
    const tittel = utenLinjeskift(d.tittel).slice(0, 120) || "Sikkerheten på kontoen er endret";
    const linjer = [...(d.tekst ? [utenLinjeskift(d.tekst).slice(0, 300)] : []), ...(d.enhet ? [`Enhet: ${utenLinjeskift(d.enhet).slice(0, 80)}`] : []),
      ...(d.sted ? [`Sted (omtrent): ${utenLinjeskift(d.sted).slice(0, 80)}`] : []), `Tid: ${fmtTid(d.tid)}`];
    const r = ramme({ merkelapp: "Skjold-konto · sikkerhet", tittel, forhånd: tittel + ".",
      avsnitt: ["Sikkerheten på Skjold-kontoen din er endret.", ...linjer, "Var dette deg, trenger du ikke gjøre noe."],
      knapp: { tekst: "Se sikkerhet", url: d.lenke },
      notis: d.notis || "Var det ikke deg? Gå til Sikkerhet med en gang: bytt passord, fjern ukjente passkeys og servere, og velg «Logg ut overalt».",
      bunn: ["Du får denne e-posten fordi sikkerheten på Skjold-kontoen din ble endret. Slike varsler kan ikke slås av.", BUNN_KONTO] });
    return { emne: tittel, ...r };
  },
  /** {lenke, minutter?} */
  bekreft(d) {
    const r = ramme({ merkelapp: "Skjold-konto", tittel: "Bekreft e-postadressen", forhånd: "Ett trykk, så er du i gang.",
      avsnitt: ["Bekreft at dette er e-postadressen din, så kan vi sende deg varsler og koder for Skjold-kontoen."],
      knapp: { tekst: "Bekreft e-postadressen", url: d.lenke }, notis: `Lenken virker i ${d.minutter || 60} minutter.`,
      bunn: ["Har du ikke laget en Skjold-konto? Da kan du se bort fra denne e-posten.", BUNN_KONTO] });
    return { emne: "Bekreft e-postadressen din for Skjold", ...r };
  },
  /**
   * Sammendrag fra varslingssenteret (høyst hver 6. time, kritiske etter en time):
   * {varsler: [{nivå, tittel, tekst?, tjeneste?, t (sekunder)}], lenke, antall?}. Viser de 20 nyeste.
   */
  varsler(d) {
    const alle = Array.isArray(d.varsler) ? d.varsler : [];
    const antall = Math.max(Number(d.antall) || 0, alle.length);
    const NIVA = { kritisk: "Kritisk", advarsel: "Advarsel", info: "Info" };
    const kritiske = alle.filter((v) => v.nivå === "kritisk").length;
    const linje = (v) => `${NIVA[v.nivå] || "Info"} · ${utenLinjeskift(v.tjeneste).slice(0, 40) || "Skjold"} · ${fmtTid((v.t || 0) * 1000)}: ${utenLinjeskift(v.tittel).slice(0, 120)}${v.tekst ? " – " + utenLinjeskift(v.tekst).slice(0, 300) : ""}`;
    const tittel = antall === 1 ? "1 nytt varsel" : `${antall} nye varsler`;
    const r = ramme({
      merkelapp: "Skjold Cloud · varsler",
      tittel,
      forhånd: kritiske ? `${kritiske} kritisk${kritiske === 1 ? "" : "e"}: ${utenLinjeskift(alle.find((v) => v.nivå === "kritisk").tittel).slice(0, 80)}` : utenLinjeskift(alle[0]?.tittel || tittel),
      avsnitt: [`Siden forrige sammendrag har tjenestene dine sendt ${antall === 1 ? "ett varsel" : antall + " varsler"}${antall > 20 ? " (de 20 nyeste står her)" : ""}.`, ...alle.slice(0, 20).map(linje)],
      knapp: { tekst: "Se alle varslene", url: d.lenke },
      notis: "Du får høyst ett sammendrag hver 6. time, og kritiske varsler etter en time. Push og stille timer stiller du inn under Varsler på kontosiden.",
      bunn: ["Du får denne e-posten fordi e-postsammendrag er på for Skjold-kontoen din. Slå det av under Varsler på kontosiden.", BUNN_KONTO],
    });
    return { emne: kritiske ? `Skjold: ${tittel} (${kritiske} kritisk${kritiske === 1 ? "" : "e"})` : `Skjold: ${tittel}`, ...r };
  },
  /** Kalenderinvitasjon, endring, avlysning eller påminnelse fra Skjold Kalender / Skjoldlab (se kalenderMal). */
  kalender: kalenderMal,
  /** Vanlig brev fra «Send e-post»: {emne, tekst, fraNavn?} – teksten vises som avsnitt. */
  brev(d) {
    const avsnitt = String(d.tekst || "").replace(/\r\n/g, "\n").split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
    const p = (t) => `<p style="margin:0 0 14px;font-family:${SANS};font-size:15px;line-height:1.6;color:#1F1F1D;white-space:pre-wrap">${esc(t)}</p>`;
    // Et brev skal se ut som et brev: lyst og enkelt, med Skjold-merket nederst.
    const html = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.emne)}</title></head>
<body style="margin:0;padding:24px 16px;background:#ffffff"><div style="max-width:620px">${avsnitt.map(p).join("\n")}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px"><tr><td valign="middle">${MERKE.replace(/#F2F2F0/g, "#1F1F1D")}</td>
<td valign="middle" style="padding-left:10px;font-family:${SANS};font-size:12px;letter-spacing:.14em;color:#5A5A56">SKJOLD LAB</td></tr></table></div></body></html>`;
    return { emne: utenLinjeskift(d.emne), tekst: avsnitt.join("\n\n"), html };
  },
};
