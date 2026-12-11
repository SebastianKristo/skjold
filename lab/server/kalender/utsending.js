// Utsending av kalender-e-post (invitasjon, endring, avlysning og påminnelse) med utboks, nye forsøk og svarlenker.
//
// Veien e-posten går, i denne rekkefølgen:
//   smtp   brukerens egen SMTP (Innstillinger → Tilkoblinger → E-post). Avsender er brukerens egen adresse.
//   cloud  Skjold Post via Skjold Cloud (POST /api/cloud/epost/kalender, Basic server_id:server_secret). Skyen bygger
//          e-posten fra sin kalendermal; serveren sender tekstene, svarlenkene og iCalendar-fila.
//   mock   MOCK_DATA=1 uten noe av det over: ingenting sendes, men utboksen fører det.
//   Uten noen av dem: «Koble til Skjold Cloud for å sende invitasjoner» (ingen krasj).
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
export const IKKE_KLAR = 'Koble til Skjold Cloud for å sende invitasjoner.';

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
let fakeSmtp = null;
/** Bare for tester: (msg) → {ok} | kaster. */
export const _setSmtp = (fn) => { fakeSmtp = fn; };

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

/** Hvordan e-post sendes for brukeren nå. → 'smtp' | 'cloud' | 'mock' | null */
export function transport(u) {
  if (fakeSmtp || smtpReady(u)) return 'smtp';
  if (postKobling()) return 'cloud';
  if (MOCK()) return 'mock';
  return null;
}
/** Til UI: kan invitasjoner sendes på e-post, og hvordan. */
export function utsendingStatus(u) {
  const via = transport(u);
  if (via === 'smtp') return { klar: true, via, melding: `Sendes fra ${brukerEpost(u) ?? 'e-postadressen din'} (egen SMTP).` };
  if (via === 'cloud') return { klar: true, via, melding: 'Sendes med Skjold Post via Skjold Cloud.' };
  if (via === 'mock') return { klar: true, via, melding: 'Demodata: e-post sendes ikke.' };
  return { klar: false, via: null, melding: IKKE_KLAR };
}
/** Adressen svarlenkene peker på. Skjold Post godtar bare adresser Skjold Cloud kjenner. → url uten / til slutt, eller '' */
export async function lenkeBase(via) {
  if (via === 'cloud') return offentligAdresse();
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

/** Én SMTP-økt: svar leses linje for linje (flerlinjesvar «250-…» til «250 …»). STARTTLS på 587, TLS direkte på 465. */
async function smtpSend(conf, { from, to, raw }) {
  let sock = conf.port === 465 ? tlsConnect({ host: conf.host, port: conf.port, servername: conf.host }) : netConnect({ host: conf.host, port: conf.port });
  let buf = '', waiter = null, err = null;
  const onData = (d) => { buf += d.toString('utf8'); pump(); };
  const pump = () => { if (!waiter) return; const lines = buf.split('\r\n'); for (let i = 0; i < lines.length - 1; i++) if (/^\d{3} /.test(lines[i])) { const text = lines.slice(0, i + 1).join('\n'); buf = lines.slice(i + 1).join('\r\n'); const w = waiter; waiter = null; w.resolve({ code: +lines[i].slice(0, 3), text }); return; } };
  const onErr = (e) => { err = e; if (waiter) { const w = waiter; waiter = null; w.reject(e); } };
  const attach = (s) => { s.on('data', onData); s.on('error', onErr); s.setTimeout(20_000, () => s.destroy(new Error('SMTP svarte ikke i tide'))); };
  attach(sock);
  const read = () => new Promise((resolve, reject) => { if (err) return reject(err); waiter = { resolve, reject }; pump(); });
  const cmd = async (line, ok, msg) => { if (line != null) sock.write(`${line}\r\n`); const r = await read(); if (!ok.includes(r.code)) throw Object.assign(new Error(`${msg} (SMTP ${r.code})`), { smtp: r.code }); return r; };
  try {
    await cmd(null, [220], 'SMTP-serveren svarte ikke riktig');
    const host = process.env.HOSTNAME || 'skjold.local';
    const r = await cmd(`EHLO ${host}`, [250], 'EHLO feilet');
    if (conf.port !== 465 && /STARTTLS/i.test(r.text)) {
      await cmd('STARTTLS', [220], 'STARTTLS feilet');
      sock.removeListener('data', onData);
      sock = await new Promise((resolve, reject) => { const t = tlsConnect({ socket: sock, servername: conf.host }, () => resolve(t)); t.once('error', reject); });
      attach(sock);
      await cmd(`EHLO ${host}`, [250], 'EHLO etter TLS feilet');
    }
    await cmd('AUTH LOGIN', [334], 'SMTP godtok ikke innlogging');
    await cmd(Buffer.from(conf.user).toString('base64'), [334], 'Brukernavnet ble avvist');
    await cmd(Buffer.from(conf.pass).toString('base64'), [235], 'Feil brukernavn eller app-passord');
    await cmd(`MAIL FROM:<${from}>`, [250], 'Avsenderen ble avvist');
    await cmd(`RCPT TO:<${to}>`, [250, 251], 'Mottakeren ble avvist');
    await cmd('DATA', [354], 'SMTP DATA feilet');
    await cmd(`${raw.replace(/\r?\n\./g, '\r\n..')}\r\n.`, [250], 'Meldingen ble ikke godtatt');
    sock.write('QUIT\r\n');
    return { ok: true };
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

/* ---------------- Utboksen ---------------- */

let leveringHook = null;
/** invites.js melder seg på: (userId, eventId, to, status) når en e-post er levert eller har feilet for godt. */
export const setLeveringHook = (fn) => { leveringHook = typeof fn === 'function' ? fn : null; };
const midlertidig = (e) => e?.midlertidig ?? !(e?.smtp >= 500);

async function forsok(row) {
  const p = JSON.parse(row.payload ?? '{}');
  if (p.via === 'smtp') {
    if (fakeSmtp) await fakeSmtp({ ...p.msg, raw: p.raw });
    else {
      if (!smtpReady(row.user_id)) throw Object.assign(new Error('SMTP er ikke satt opp lenger'), { midlertidig: false });
      await smtpSend(smtpConf(row.user_id), { from: p.msg.from, to: row.to_addr, raw: p.raw });
    }
    return;
  }
  if (p.via === 'cloud') {
    const r = await postSomServer('/api/cloud/epost/kalender', p.body);
    if (!r) throw Object.assign(new Error('Skjoldlab er ikke koblet til Skjold Cloud lenger'), { midlertidig: false });
    if (r.status === 200 && r.data?.sendt) return;
    if (r.status === 200 && r.data?.grunn === 'ikke_satt_opp') throw Object.assign(new Error('Skjold Post er ikke satt opp i Skjold Cloud'), { midlertidig: false });
    const tmp = r.status === 0 || r.status === 429 || r.status >= 500 || r.data?.grunn === 'midlertidig_feil';
    throw Object.assign(new Error(String(r.data?.error_description || r.data?.grunn || r.data?.error || `Skjold Cloud svarte ${r.status}`).slice(0, 200)), { midlertidig: tmp });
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
  if (!via) throw Object.assign(new Error(IKKE_KLAR), { status: 409, code: 'CLOUD_MANGLER' });
  const epost = kalenderEpost({ ...data, type });
  let payload = { via };
  if (via === 'smtp') {
    const c = smtpConf(u), m = String(c.from ?? '').match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
    const from = m?.[2] ?? (EMAIL.test(c.from ?? '') ? c.from : EMAIL.test(c.user ?? '') ? c.user : brukerEpost(u) ?? `${userInfo(u)?.username ?? 'kalender'}@${process.env.MAIL_DOMAIN || 'localhost'}`);
    const fromName = m?.[1] || data.fraNavn || from;
    const msg = { to, subject: epost.emne, text: epost.tekst, html: epost.html, ics, method, from };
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
