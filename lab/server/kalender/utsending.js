// Utsending av kalender-e-post (invitasjon, endring, avlysning og påminnelse) med utboks, nye forsøk og svarlenker.
//
// Veien e-posten går, i denne rekkefølgen:
//   smtp         brukerens egen SMTP (Innstillinger → Tilkoblinger → E-post). Avsender er brukerens egen adresse.
//   server-smtp  SMTP for hele serveren: SKJOLD_EPOST_SMTP_URL, SKJOLD_EPOST_FRA og SKJOLD_EPOST_SVAR_TIL, de samme variablene
//                som Skjold Bilder og Drive bruker (docs/epost.md i skjold). Avsender er serverens adresse, svar går til arrangøren.
//   cloud        Skjold Post via Skjold Cloud (POST /api/cloud/epost/kalender, Basic server_id:server_secret). Skyen bygger
//                e-posten fra sin kalendermal; serveren sender tekstene, svarlenkene og iCalendar-fila.
//   mock         MOCK_DATA=1 uten noe av det over: ingenting sendes, men utboksen fører det.
//   Uten noen av dem: «E-post er ikke satt opp på serveren: …» med hva eieren kan gjøre (ingen krasj). Invitasjonen lagres
//   likevel, og eieren får lenken og .ics-fila til hver gjest for å dele selv (invites.js).
//
// Feil forklares med hva som er galt og hva eieren kan gjøre (forklarFeil), f.eks. feil app-passord eller at Skjold Post
// ikke er satt opp i Skjold Cloud.
//
// Utboksen er tabellen mail44_outbox (laget i prompt 44, utvidet her med kind, event_id, attempts, next_at og payload).
// Hver e-post føres der. Midlertidige feil (nett, tidsavbrudd, 4xx, 429, 502) prøves igjen av bakgrunnsjobben
// «kalender-utboks» etter 1, 5, 15 og 60 minutter, høyst 5 forsøk. Permanente feil (avvist, ugyldig) prøves ikke igjen.
// Innholdet (payload) slettes når e-posten er sendt eller har feilet for godt.
//
// Svarlenkene (Ja / Kanskje / Nei) bærer et signert token per gjest: HMAC-SHA256 med serverhemmeligheten over
// [arrangør, hendelse, gjestens nonce]. Nonce lagres hos gjesten i hendelsen; fjernes gjesten, virker ikke tokenet lenger.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { connect as netConnect } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { db, q } from '../db.js';
import { userCfg } from '../settings.js';
import { userInfo } from '../auth/session.js';
import { sessionSecret86 } from '../auth/server-secret.js';
import { skjoldKontoFor } from '../cloud/konto.js';
import { postSomServer, postKobling, offentligAdresse } from '../cloud/kobling.js';
import { varsleKalenderEpost } from '../cloud/drift.js';
import { serverUrls47 } from '../system/server-urls.js';
import { registerJob } from '../jobs/index.js';
import { kalenderEpost } from './invitasjon-epost.js';

const MOCK = () => process.env.MOCK_DATA === '1';
const EMAIL = /^[^\s@<>()",;]{1,64}@[^\s@<>()",;]{1,190}\.[a-z]{2,24}$/i;
/** ORGANIZER når brukeren ikke har en kjent e-postadresse (samme avsender som Skjold Post bruker). */
export const RESERVE_ARRANGOR = 'ikke-svar@skjold-lab.com';
export const MAKS_FORSOK = 5;
const VENT_MIN = [1, 5, 15, 60];
export const IKKE_KLAR = 'E-post er ikke satt opp på serveren: legg inn SMTP under Innstillinger → Tilkoblinger → E-post, sett SKJOLD_EPOST_SMTP_URL og SKJOLD_EPOST_FRA på serveren, eller koble Skjoldlab til Skjold Cloud.';
/** Hvor eieren retter oppsettet, per vei. */
const HVOR = {
  smtp: 'Rett det under Innstillinger → Tilkoblinger → E-post.',
  'server-smtp': 'Rett SKJOLD_EPOST_SMTP_URL i Unraid-malen eller .env og start containeren på nytt.',
};

db.exec(`CREATE TABLE IF NOT EXISTS mail44_outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, to_addr TEXT NOT NULL, subject TEXT NOT NULL, via TEXT NOT NULL, status TEXT NOT NULL, error TEXT, ics TEXT, created INTEGER NOT NULL);`);
{
  const cols = new Set(db.prepare('PRAGMA table_info(mail44_outbox)').all().map((c) => c.name));
  for (const [c, t] of [['kind', 'TEXT'], ['event_id', 'TEXT'], ['attempts', 'INTEGER NOT NULL DEFAULT 0'], ['next_at', 'INTEGER'], ['payload', 'TEXT'], ['sent_at', 'INTEGER']]) {
    if (!cols.has(c)) db.exec(`ALTER TABLE mail44_outbox ADD COLUMN ${c} ${t}`);
  }
  db.exec('CREATE INDEX IF NOT EXISTS mail44_outbox_queue ON mail44_outbox(status, next_at)');
}

/* ---------------- Avsender og adresser ---------------- */

const smtpConf = (u) => ({ host: userCfg(u, 'smtp_host'), port: +(userCfg(u, 'smtp_port') || 587), user: userCfg(u, 'smtp_user'), pass: userCfg(u, 'smtp_pass'), from: userCfg(u, 'smtp_from') });
export const smtpReady = (u) => { const c = smtpConf(u); return !!(c.host && c.user && c.pass); };
/** Hva som mangler i brukerens egen SMTP når noe er fylt inn. → tekst eller '' */
function smtpMangler(u) {
  const c = smtpConf(u);
  if (!c.host && !c.user && !c.pass) return '';
  const m = [!c.host && 'SMTP-server', !c.user && 'brukernavn', !c.pass && 'app-passord'].filter(Boolean);
  return m.length ? `E-post (SMTP) under Innstillinger → Tilkoblinger → E-post mangler ${m.join(' og ')}.` : '';
}

/**
 * SMTP for hele serveren fra miljøet, som i Bilder og Drive: SKJOLD_EPOST_SMTP_URL (smtps://bruker:passord@vert:465 eller
 * smtp://…:587 med STARTTLS; @ i brukernavnet skrives %40), SKJOLD_EPOST_FRA («Skjold <ikke-svar@eksempel.no>», ellers
 * brukernavnet) og SKJOLD_EPOST_SVAR_TIL. → {oppsett, feil}: oppsett er null når variabelen mangler eller er ugyldig, og feil
 * sier da hva som er galt (tom når variabelen ikke er satt).
 */
export function serverSmtp(env = process.env) {
  const raw = String(env.SKJOLD_EPOST_SMTP_URL ?? '').trim();
  if (!raw) return { oppsett: null, feil: '' };
  let u;
  try { u = new URL(raw); } catch { return { oppsett: null, feil: 'SKJOLD_EPOST_SMTP_URL er ikke en gyldig adresse. Skriv smtps://bruker:passord@smtp.eksempel.no:465, og @ i brukernavnet som %40.' }; }
  if (!['smtps:', 'smtp:'].includes(u.protocol) || !u.hostname) return { oppsett: null, feil: 'SKJOLD_EPOST_SMTP_URL må starte med smtps:// (TLS, port 465) eller smtp:// (STARTTLS, port 587).' };
  const dek = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
  const tls = u.protocol === 'smtps:';
  const user = u.username ? dek(u.username) : '', pass = u.password ? dek(u.password) : '';
  const fraEnv = String(env.SKJOLD_EPOST_FRA ?? '').trim();
  const fra = fraEnv || (EMAIL.test(user) ? `Skjold <${user}>` : '');
  const m = fra.match(/^\s*"?(.*?)"?\s*<([^<>\s]+)>\s*$/), adr = (m?.[2] ?? fra).trim();
  if (!fra) return { oppsett: null, feil: 'SKJOLD_EPOST_FRA mangler, og brukernavnet i SKJOLD_EPOST_SMTP_URL er ikke en e-postadresse. Sett SKJOLD_EPOST_FRA, f.eks. Skjold <ikke-svar@eksempel.no>.' };
  if (/[\r\n]/.test(fra) || !EMAIL.test(adr)) return { oppsett: null, feil: `SKJOLD_EPOST_FRA er ikke en gyldig avsender («${fra.slice(0, 80)}»). Skriv f.eks. Skjold <ikke-svar@eksempel.no>.` };
  const svarTil = String(env.SKJOLD_EPOST_SVAR_TIL ?? '').trim();
  return { oppsett: { host: u.hostname.replace(/^\[|\]$/g, ''), port: u.port ? +u.port : tls ? 465 : 587, tls, user, pass, from: adr.toLowerCase(), fromName: m?.[1] || 'Skjold',
    replyTo: EMAIL.test(svarTil) ? svarTil : '' }, feil: '' };
}
let fakeSmtp = null, fakeServerSmtp = null;
/** Bare for tester: (msg) → {ok} | kaster. */
export const _setSmtp = (fn) => { fakeSmtp = fn; };
/** Bare for tester: SMTP på serveren (SKJOLD_EPOST_SMTP_URL må fortsatt være satt). */
export const _setServerSmtp = (fn) => { fakeServerSmtp = fn; };

/** Brukerens e-postadresse: SMTP-avsenderen, ellers Skjold-kontoen. → adresse eller null */
export function brukerEpost(u) {
  const from = String(userCfg(u, 'smtp_from') ?? ''), m = from.match(/<([^>]+)>/);
  const kandidater = [m?.[1], from, userCfg(u, 'smtp_user'), skjoldKontoFor(u)?.email];
  const hit = kandidater.find((x) => EMAIL.test(String(x ?? '').trim()));
  return hit ? String(hit).trim().toLowerCase() : null;
}
/** Arrangøren (ORGANIZER og visningsnavn). */
export function arrangor(u) {
  const m = String(userCfg(u, 'smtp_from') ?? '').match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  const navn = m?.[1] || userInfo(u)?.displayName || userInfo(u)?.name || 'Skjold Kalender';
  return { email: brukerEpost(u) ?? RESERVE_ARRANGOR, name: navn, kjent: !!brukerEpost(u) };
}

/** Hvordan e-post sendes for brukeren nå. → 'smtp' | 'server-smtp' | 'cloud' | 'mock' | null */
export function transport(u) {
  if (fakeSmtp || smtpReady(u)) return 'smtp';
  if (serverSmtp().oppsett) return 'server-smtp';
  if (postKobling()) return 'cloud';
  if (MOCK()) return 'mock';
  return null;
}
/** Til UI: kan invitasjoner sendes på e-post, og hvordan. */
export function utsendingStatus(u) {
  const via = transport(u);
  if (via === 'smtp') return { klar: true, via, melding: `Sendes fra ${brukerEpost(u) ?? 'e-postadressen din'} (egen SMTP).` };
  if (via === 'server-smtp') return { klar: true, via, melding: `Sendes fra ${serverSmtp().oppsett.from} (SMTP på serveren).` };
  if (via === 'cloud') return { klar: true, via, melding: 'Sendes med Skjold Post via Skjold Cloud.' };
  if (via === 'mock') return { klar: true, via, melding: 'Demodata: e-post sendes ikke.' };
  return { klar: false, via: null, melding: ikkeKlarTekst(u) };
}
/** Hvorfor e-post ikke kan sendes, og hva eieren kan gjøre. Nevner det som er halvveis satt opp først. */
export function ikkeKlarTekst(u) {
  const env = serverSmtp().feil, egen = smtpMangler(u);
  if (env) return `E-post er ikke satt opp på serveren: ${env}`;
  if (egen) return `E-post er ikke satt opp: ${egen} Du kan også sette SKJOLD_EPOST_SMTP_URL på serveren, eller koble Skjoldlab til Skjold Cloud.`;
  return IKKE_KLAR;
}
/**
 * Adressen svarlenkene peker på. Skjold Post godtar bare adresser Skjold Cloud kjenner for koblingen som sender (Skjold Kalender
 * eller Skjoldlab), så adressen hentes fra den samme koblingen. Bare opphavet brukes: svarsiden ligger på /kalender/svar/ uansett.
 * → url uten / til slutt, eller ''
 */
export async function lenkeBase(via) {
  if (via === 'cloud') {
    const a = await offentligAdresse(postKobling() ?? 'lab');
    try { return a ? new URL(a).origin : ''; } catch { return ''; }
  }
  return String(serverUrls47().publicUrl ?? '').replace(/\/+$/, '');
}

/* ---------------- Svartoken ---------------- */

const svarNokkel = () => createHmac('sha256', sessionSecret86('homelab-kalender-svar')).update('skjold-kalender-svar-v1').digest();
const sign = (p) => createHmac('sha256', svarNokkel()).update(p).digest('base64url').slice(0, 32);
export const nyNonce = () => randomBytes(12).toString('base64url');
/** Signert token for én gjest i én hendelse. */
export function lagSvarToken(org, eid, nonce) {
  const p = Buffer.from(JSON.stringify([String(org), String(eid), String(nonce)])).toString('base64url');
  return `${p}.${sign(p)}`;
}
/** → {org, eid, nonce} når signaturen stemmer, ellers null. Om gjesten fortsatt finnes, avgjør den som kaller. */
export function lesSvarToken(t) {
  const m = /^([A-Za-z0-9_-]{8,700})\.([A-Za-z0-9_-]{32})$/.exec(String(t ?? ''));
  if (!m) return null;
  const a = Buffer.from(m[2]), b = Buffer.from(sign(m[1]));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const [org, eid, nonce] = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return [org, eid, nonce].every((x) => typeof x === 'string' && x.length > 0 && x.length < 200) ? { org, eid, nonce } : null;
  } catch { return null; }
}
export const svarLenker = (base, token) => (base ? {
  ja: `${base}/kalender/svar/${token}?s=ja`, kanskje: `${base}/kalender/svar/${token}?s=kanskje`, nei: `${base}/kalender/svar/${token}?s=nei`,
  legg_til: `${base}/kalender/svar/${token}/invite.ics`,
} : {});

/* ---------------- SMTP (uten avhengigheter) ---------------- */

const LOKAL = new Set(['127.0.0.1', '::1', 'localhost']);
/**
 * Én SMTP-økt: svar leses linje for linje (flerlinjesvar «250-…» til «250 …»). TLS direkte på 465 (eller tls:true), ellers
 * STARTTLS når serveren tilbyr det. Med kreverTls sendes ingenting uten STARTTLS (unntatt til en lokal videresender).
 * AUTH LOGIN, eller AUTH PLAIN når serveren bare tilbyr den. Uten brukernavn hoppes innloggingen over.
 * Feil har `steg` (koble, tls, auth, fra, til, data) og `smtp` (svarkoden), som forklarFeil bruker.
 */
async function smtpSend(conf, { from, to, raw }) {
  const direkteTls = conf.tls ?? conf.port === 465;
  let sock = direkteTls ? tlsConnect({ host: conf.host, port: conf.port, servername: conf.host }) : netConnect({ host: conf.host, port: conf.port });
  let buf = '', waiter = null, err = null;
  const onData = (d) => { buf += d.toString('utf8'); pump(); };
  const pump = () => { if (!waiter) return; const lines = buf.split('\r\n'); for (let i = 0; i < lines.length - 1; i++) if (/^\d{3} /.test(lines[i])) { const text = lines.slice(0, i + 1).join('\n'); buf = lines.slice(i + 1).join('\r\n'); const w = waiter; waiter = null; w.resolve({ code: +lines[i].slice(0, 3), text }); return; } };
  const onErr = (e) => { err = e; if (waiter) { const w = waiter; waiter = null; w.reject(e); } };
  const attach = (s) => { s.on('data', onData); s.on('error', onErr); s.setTimeout(20_000, () => s.destroy(new Error('SMTP svarte ikke i tide'))); };
  attach(sock);
  const read = () => new Promise((resolve, reject) => { if (err) return reject(err); waiter = { resolve, reject }; pump(); });
  let steg = 'koble';
  const cmd = async (line, ok, msg) => { if (line != null) sock.write(`${line}\r\n`); const r = await read(); if (!ok.includes(r.code)) throw Object.assign(new Error(`${msg} (SMTP ${r.code}: ${r.text.split('\n').pop().slice(4, 160)})`), { smtp: r.code, steg }); return r; };
  try {
    await cmd(null, [220], 'SMTP-serveren svarte ikke riktig');
    const host = process.env.HOSTNAME || 'skjold.local';
    let r = await cmd(`EHLO ${host}`, [250], 'EHLO feilet');
    if (!direkteTls && /STARTTLS/i.test(r.text)) {
      steg = 'tls';
      await cmd('STARTTLS', [220], 'STARTTLS feilet');
      sock.removeListener('data', onData);
      sock = await new Promise((resolve, reject) => { const t = tlsConnect({ socket: sock, servername: conf.host }, () => resolve(t)); t.once('error', reject); });
      attach(sock);
      r = await cmd(`EHLO ${host}`, [250], 'EHLO etter TLS feilet');
    } else if (!direkteTls && conf.kreverTls && !LOKAL.has(conf.host)) {
      throw Object.assign(new Error('SMTP-serveren tilbyr ikke STARTTLS'), { steg: 'tls', utenTls: true, midlertidig: false });
    }
    if (conf.user) {
      steg = 'auth';
      const kanLogin = /AUTH[ =][^\n]*\bLOGIN\b/i.test(r.text), kanPlain = /AUTH[ =][^\n]*\bPLAIN\b/i.test(r.text);
      if (kanPlain && !kanLogin) {
        await cmd(`AUTH PLAIN ${Buffer.from(`\0${conf.user}\0${conf.pass ?? ''}`).toString('base64')}`, [235], 'Feil brukernavn eller app-passord');
      } else {
        await cmd('AUTH LOGIN', [334], 'SMTP godtok ikke innlogging');
        await cmd(Buffer.from(conf.user).toString('base64'), [334], 'Brukernavnet ble avvist');
        await cmd(Buffer.from(conf.pass ?? '').toString('base64'), [235], 'Feil brukernavn eller app-passord');
      }
    }
    steg = 'fra';
    await cmd(`MAIL FROM:<${from}>`, [250], 'Avsenderen ble avvist');
    steg = 'til';
    await cmd(`RCPT TO:<${to}>`, [250, 251], 'Mottakeren ble avvist');
    steg = 'data';
    await cmd('DATA', [354], 'SMTP DATA feilet');
    await cmd(`${raw.replace(/\r?\n\./g, '\r\n..')}\r\n.`, [250], 'Meldingen ble ikke godtatt');
    sock.write('QUIT\r\n');
    return { ok: true };
  } catch (e) {
    if (e && typeof e === 'object' && !e.steg) e.steg = steg;
    throw e;
  } finally { setTimeout(() => { try { sock.destroy(); } catch { /* */ } }, 200).unref?.(); }
}

/* ---------------- MIME ---------------- */

const b64lines = (s) => Buffer.from(s).toString('base64').replace(/.{76}/g, '$&\r\n').replace(/\r\n$/, '');
/** RFC 2047: ord på høyst 45 byte UTF-8, brettet med CRLF + mellomrom. ASCII står som det er. */
export function encWord(s) {
  const t = String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  if (/^[\x20-\x7e]*$/.test(t) && !t.includes('=?')) return t;
  const ord = [];
  let cur = '';
  for (const ch of t) { if (Buffer.byteLength(cur + ch) > 45) { ord.push(cur); cur = ''; } cur += ch; }
  if (cur) ord.push(cur);
  return ord.map((o) => `=?UTF-8?B?${Buffer.from(o).toString('base64')}?=`).join('\r\n ');
}
/**
 * Ferdig e-post (CRLF). Med ics: multipart/mixed med multipart/alternative (tekst, HTML og text/calendar; method=…) og
 * invite.ics som vedlegg. Uten: multipart/alternative med tekst og HTML.
 */
export function mime({ from, fromName, to, subject, text, html, ics, method, replyTo }) {
  const b = `skjold_${randomBytes(8).toString('hex')}`, alt = `alt_${b}`;
  const domain = String(from).split('@')[1] || 'skjold.local';
  const head = [`From: ${fromName ? `${encWord(fromName.replace(/["\\]/g, ''))} ` : ''}<${from}>`, `To: <${to}>`, `Subject: ${encWord(subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(12).toString('hex')}@${domain}>`, 'MIME-Version: 1.0', ...(replyTo ? [`Reply-To: <${replyTo}>`] : [])];
  const part = (bd, type, body) => [`--${bd}`, `Content-Type: ${type}`, 'Content-Transfer-Encoding: base64', '', b64lines(body)];
  const altParts = [...part(alt, 'text/plain; charset=utf-8', text), ...part(alt, 'text/html; charset=utf-8', html),
    ...(ics ? part(alt, `text/calendar; method=${method}; charset=UTF-8`, ics) : []), `--${alt}--`];
  if (!ics) return [...head, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...altParts, ''].join('\r\n');
  return [...head, `Content-Type: multipart/mixed; boundary="${b}"`, '', `--${b}`, `Content-Type: multipart/alternative; boundary="${alt}"`, '', ...altParts,
    `--${b}`, 'Content-Type: application/ics; name="invite.ics"', 'Content-Disposition: attachment; filename="invite.ics"', 'Content-Transfer-Encoding: base64', '', b64lines(ics), `--${b}--`, ''].join('\r\n');
}

/* ---------------- Feilene forklart ---------------- */

const NETTKODER = { ENOTFOUND: 'fant ikke vertsnavnet', EAI_AGAIN: 'fant ikke vertsnavnet (DNS svarte ikke)', ECONNREFUSED: 'tilkoblingen ble nektet',
  ETIMEDOUT: 'svarte ikke i tide', ECONNRESET: 'brøt tilkoblingen', EHOSTUNREACH: 'kan ikke nås fra serveren', ENETUNREACH: 'kan ikke nås fra serveren' };
/**
 * En SMTP-feil som en setning om hva som er galt og hva eieren kan gjøre.
 * @param {Error & {steg?:string, smtp?:number, code?:string}} e
 * @param {'smtp'|'server-smtp'} via
 * @param {{host?:string, port?:number, from?:string}} conf
 */
export function forklarSmtpFeil(e, via, conf = {}, to = '') {
  const hvor = HVOR[via] ?? HVOR.smtp, vert = `${conf.host ?? 'SMTP-serveren'}${conf.port ? `:${conf.port}` : ''}`;
  const kode = String(e?.code ?? ''), smtp = e?.smtp, msg = String(e?.message ?? e ?? '').slice(0, 200);
  const navn = via === 'server-smtp' ? 'SMTP-serveren på serveren' : 'SMTP-serveren din';
  if (NETTKODER[kode]) return `Fikk ikke kontakt med ${navn} ${vert}: ${NETTKODER[kode]} (${kode}). Sjekk vertsnavn og port (465 for TLS, 587 for STARTTLS). ${hvor}`;
  if (/svarte ikke i tide/i.test(msg)) return `${navn[0].toUpperCase()}${navn.slice(1)} ${vert} svarte ikke i tide. Sjekk vertsnavn og port (465 for TLS, 587 for STARTTLS). ${hvor}`;
  if (e?.utenTls) return `${navn[0].toUpperCase()}${navn.slice(1)} ${vert} tilbyr ikke STARTTLS, så passordet sendes ikke. Bruk smtps:// og port 465, eller en server med STARTTLS. ${hvor}`;
  if (e?.steg === 'tls' || /^ERR_SSL|^ERR_TLS|CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(kode)) return `TLS feilet mot ${vert} (${kode || msg}). Bruk port 465 for TLS eller 587 for STARTTLS, og sjekk at sertifikatet er gyldig. ${hvor}`;
  if (e?.steg === 'auth') return `${navn[0].toUpperCase()}${navn.slice(1)} ${vert} godtok ikke brukernavnet eller passordet${smtp ? ` (SMTP ${smtp})` : ''}. Gmail, iCloud og Outlook krever et app-passord. ${hvor}`;
  if (e?.steg === 'fra') return `${navn[0].toUpperCase()}${navn.slice(1)} godtok ikke avsenderen ${conf.from ?? ''}${smtp ? ` (SMTP ${smtp})` : ''}. Avsenderen må være en adresse kontoen får sende fra. ${via === 'server-smtp' ? 'Rett SKJOLD_EPOST_FRA.' : 'Rett «Avsender» under Innstillinger → Tilkoblinger → E-post.'}`;
  if (e?.steg === 'til') return `Mottakeren ${to} ble avvist av ${navn}${smtp ? ` (SMTP ${smtp})` : ''}. Sjekk adressen.`;
  if (e?.steg === 'data') return `${navn[0].toUpperCase()}${navn.slice(1)} godtok ikke e-posten${smtp ? ` (SMTP ${smtp})` : ''}: ${msg}`;
  return `E-posten ble ikke sendt fra ${vert}: ${msg}. ${hvor}`;
}
/**
 * Svaret fra Skjold Cloud som en setning. r = {status, data} fra postSomServer, eller null når ingenting er koblet.
 * → {tekst, midlertidig}
 */
export function forklarCloudFeil(r) {
  const annen = 'Sett opp e-post på serveren i stedet: SKJOLD_EPOST_SMTP_URL og SKJOLD_EPOST_FRA, eller egen SMTP under Innstillinger → Tilkoblinger → E-post.';
  if (!r) return { tekst: `Skjoldlab er ikke koblet til Skjold Cloud lenger. Koble til igjen under Innstillinger → Skjold Cloud. ${annen}`, midlertidig: false };
  const d = r.data ?? {}, beskr = String(d.error_description || d.error || '').slice(0, 160);
  if (r.status === 200 && d.grunn === 'ikke_satt_opp') return { tekst: `Skjold Post er ikke satt opp i Skjold Cloud, så Skjold Cloud kan ikke sende e-posten. ${annen}`, midlertidig: false };
  if (r.status === 200 && d.grunn === 'avmeldt') return { tekst: 'Mottakeren har meldt seg av e-post fra Skjold Post.', midlertidig: false };
  if (r.status === 0) return { tekst: `Fikk ikke kontakt med Skjold Cloud (${beskr || 'nettfeil'}). Prøver igjen om litt.`, midlertidig: true };
  if (r.status === 401) return { tekst: 'Skjold Cloud kjente ikke igjen serveren. Koble Skjoldlab fra og til igjen under Innstillinger → Skjold Cloud.', midlertidig: false };
  if (r.status === 403) return { tekst: `Skjold Cloud avviste e-posten: ${beskr || 'ingen tilgang'}. ${annen}`, midlertidig: false };
  if (r.status === 429) return { tekst: 'For mange e-poster fra serveren akkurat nå (Skjold Post: høyst 60 i timen og 10 per mottaker). Prøver igjen senere.', midlertidig: true };
  if (r.status === 400 && /lenke/i.test(beskr)) return { tekst: `Skjold Cloud godtok ikke svarlenkene (${beskr}). Sett PUBLIC_URL til adressen Skjoldlab har på internett, eller slå på Skjold-adressen under Innstillinger → Skjold Cloud.`, midlertidig: false };
  if (r.status === 400) return { tekst: `Skjold Cloud godtok ikke e-posten: ${beskr || 'ugyldig forespørsel'}.`, midlertidig: false };
  if (r.status >= 500 || d.grunn === 'midlertidig_feil') return { tekst: `Skjold Post fikk ikke sendt e-posten akkurat nå (${d.grunn || `HTTP ${r.status}`}). Prøver igjen om litt.`, midlertidig: true };
  return { tekst: `Skjold Cloud svarte ${r.status}${beskr ? `: ${beskr}` : d.grunn ? `: ${d.grunn}` : ''}.`, midlertidig: false };
}

/* ---------------- Utboksen ---------------- */

let leveringHook = null;
/** invites.js melder seg på: (userId, eventId, to, status) når en e-post er levert eller har feilet for godt. */
export const setLeveringHook = (fn) => { leveringHook = typeof fn === 'function' ? fn : null; };
const midlertidig = (e) => e?.midlertidig ?? !(e?.smtp >= 500);

/** Nettfeil og 4xx-svar på SMTP prøves igjen; 5xx, feil innlogging og avvist avsender/mottaker er permanente. */
const smtpMidlertidig = (e) => !(e?.smtp >= 500) && e?.steg !== 'auth' && !e?.utenTls && e?.midlertidig !== false && !/^ERR_SSL|CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(String(e?.code ?? ''));
async function forsok(row) {
  const p = JSON.parse(row.payload ?? '{}');
  if (p.via === 'smtp') {
    if (fakeSmtp) await fakeSmtp({ ...p.msg, raw: p.raw, via: 'smtp' });
    else {
      if (!smtpReady(row.user_id)) throw Object.assign(new Error(`SMTP er ikke satt opp lenger. ${smtpMangler(row.user_id) || HVOR.smtp}`), { midlertidig: false });
      const c = smtpConf(row.user_id);
      try { await smtpSend(c, { from: p.msg.from, to: row.to_addr, raw: p.raw }); } catch (e) {
        throw Object.assign(new Error(forklarSmtpFeil(e, 'smtp', { ...c, from: p.msg.from }, row.to_addr)), { midlertidig: smtpMidlertidig(e) });
      }
    }
    return;
  }
  if (p.via === 'server-smtp') {
    const { oppsett: c, feil } = serverSmtp();
    if (!c) throw Object.assign(new Error(`SMTP på serveren er ikke satt opp lenger. ${feil || 'Sett SKJOLD_EPOST_SMTP_URL og SKJOLD_EPOST_FRA.'}`), { midlertidig: false });
    if (fakeServerSmtp) { await fakeServerSmtp({ ...p.msg, raw: p.raw, via: 'server-smtp', conf: c }); return; }
    try { await smtpSend({ ...c, kreverTls: true }, { from: c.from, to: row.to_addr, raw: p.raw }); } catch (e) {
      throw Object.assign(new Error(forklarSmtpFeil(e, 'server-smtp', c, row.to_addr)), { midlertidig: smtpMidlertidig(e) });
    }
    return;
  }
  if (p.via === 'cloud') {
    const r = await postSomServer('/api/cloud/epost/kalender', p.body);
    if (r && r.status === 200 && r.data?.sendt) return;
    const f = forklarCloudFeil(r);
    throw Object.assign(new Error(f.tekst), { midlertidig: f.midlertidig });
  }
  // mock: ingenting sendes
}

async function kjor(row, now = Date.now()) {
  const attempts = (row.attempts ?? 0) + 1;
  try {
    await forsok(row);
    q("UPDATE mail44_outbox SET status='sent', attempts=?, error=NULL, payload=NULL, next_at=NULL, sent_at=? WHERE id=?").run(attempts, now, row.id);
    console.log(`kalender.post id=${row.id} via=${row.via} status=sent forsok=${attempts}`);
    leveringHook?.(row.user_id, row.event_id, row.to_addr, 'sent');
    return { status: 'sent', via: row.via };
  } catch (e) {
    const msg = String(e?.message ?? e).slice(0, 300);
    if (midlertidig(e) && attempts < MAKS_FORSOK) {
      q("UPDATE mail44_outbox SET status='queued', attempts=?, error=?, next_at=? WHERE id=?").run(attempts, msg, now + VENT_MIN[Math.min(attempts - 1, VENT_MIN.length - 1)] * 60_000, row.id);
      console.log(`kalender.post id=${row.id} via=${row.via} status=queued forsok=${attempts}`);
      return { status: 'queued', via: row.via, error: msg };
    }
    q("UPDATE mail44_outbox SET status='failed', attempts=?, error=?, payload=NULL, next_at=NULL WHERE id=?").run(attempts, msg, row.id);
    console.log(`kalender.post id=${row.id} via=${row.via} status=failed forsok=${attempts}`);
    leveringHook?.(row.user_id, row.event_id, row.to_addr, 'failed');
    // Eieren får et varsel i Skjold Cloud (gruppert: høyst ett i timen per slag), uten mottakerens adresse.
    void varsleKalenderEpost(row.kind, msg);
    return { status: 'failed', via: row.via, error: msg };
  }
}

/**
 * Legg én kalender-e-post i utboksen og prøv å sende den med en gang.
 * @param {string} u avsenderen (brukeren som eier hendelsen)
 * @param {{type:'invitasjon'|'endring'|'avlysning'|'paminnelse'|'plan', to:string, eventId:string, data:object, ics?:string, method?:string}} m
 *   data = feltene til malen: {fraNavn, tittel, naar, dato?, om?, sted?, beskrivelse?, melding?, arrangor?, gjester?, svar?, leggTil?, apne?}
 * → {status:'sent'|'queued'|'failed', via, error?}
 */
export async function sendKalenderEpost(u, { type, to, eventId, data, ics = null, method = null }) {
  const via = transport(u);
  if (!via) throw Object.assign(new Error(ikkeKlarTekst(u)), { status: 409, code: 'CLOUD_MANGLER' });
  const epost = kalenderEpost({ ...data, type });
  let payload = { via };
  if (via === 'smtp') {
    const c = smtpConf(u), m = String(c.from ?? '').match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
    const from = m?.[2] ?? (EMAIL.test(c.from ?? '') ? c.from : EMAIL.test(c.user ?? '') ? c.user : brukerEpost(u) ?? `${userInfo(u)?.username ?? 'kalender'}@${process.env.MAIL_DOMAIN || 'localhost'}`);
    const fromName = m?.[1] || data.fraNavn || from;
    const msg = { to, subject: epost.emne, text: epost.tekst, html: epost.html, ics, method, from };
    payload = { via, msg: { ...msg, html: undefined, text: undefined }, raw: mime({ ...msg, fromName }) };
  } else if (via === 'server-smtp') {
    // «Kari via Skjold <ikke-svar@…>»: mottakeren ser hvem som inviterer, men adressen er serverens. Svar går til arrangøren.
    const c = serverSmtp().oppsett;
    const fromName = data.fraNavn ? `${String(data.fraNavn).replace(/[\r\n<>"]/g, '').trim()} via ${c.fromName}` : c.fromName;
    const msg = { to, subject: epost.emne, text: epost.tekst, html: epost.html, ics, method, from: c.from, replyTo: data.svarTil || c.replyTo || undefined };
    payload = { via, msg: { ...msg, html: undefined, text: undefined }, raw: mime({ ...msg, fromName }) };
  } else if (via === 'cloud') {
    const sv = data.svar ?? {};
    payload = { via, body: {
      // Skjold Post kjenner ikke Familieplanen ennå: den sendes som en påminnelse med teksten i beskrivelsen.
      type: type === 'plan' ? 'paminnelse' : type, til: [to], fra_navn: data.fraNavn, ...(data.svarTil ? { svar_til: data.svarTil } : {}),
      hendelse: { tittel: data.tittel, naar: data.naar, ...(data.dato ? { dato: data.dato } : {}), ...(data.om ? { om: data.om } : {}), ...(data.sted ? { sted: data.sted } : {}),
        ...(data.beskrivelse ? { beskrivelse: data.beskrivelse } : {}), ...(data.arrangor ? { arrangor: data.arrangor } : {}), gjester: data.gjester ?? [] },
      ...(data.melding ? { melding: data.melding } : {}), ...(ics ? { ics } : {}),
      lenker: Object.fromEntries(Object.entries({ ja: sv.ja, kanskje: sv.kanskje, nei: sv.nei, legg_til: data.leggTil, apne: data.apne }).filter(([, v]) => v)),
    } };
  }
  const id = q('INSERT INTO mail44_outbox(user_id, to_addr, subject, via, status, ics, created, kind, event_id, attempts, payload) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(u, to, epost.emne, via, 'queued', ics, Date.now(), type, eventId ?? null, 0, JSON.stringify(payload)).lastInsertRowid;
  return kjor(q('SELECT * FROM mail44_outbox WHERE id=?').get(id));
}

/** Bakgrunnsjobben: prøver e-postene som venter (høyst 20 per runde). → antall forsøkt */
export async function provUtboksen(now = Date.now()) {
  const rows = q("SELECT * FROM mail44_outbox WHERE status='queued' AND payload IS NOT NULL AND next_at IS NOT NULL AND next_at<=? ORDER BY next_at LIMIT 20").all(now);
  for (const r of rows) await kjor(r, now);
  return rows.length;
}
/** Utboksen for brukeren (siste 50), uten innhold. */
export const utboks = (u) => q('SELECT id, to_addr AS "to", subject, via, status, error, created, kind, event_id AS "eventId", attempts, next_at AS "nextAt", sent_at AS "sentAt" FROM mail44_outbox WHERE user_id=? ORDER BY id DESC LIMIT 50').all(u);

registerJob('kalender-utboks', 60_000, () => provUtboksen(), { note: 'Kalender-e-post som venter: nye forsøk (1, 5, 15 og 60 min, høyst 5)' });
