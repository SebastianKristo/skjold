// Skjold Cloud: statussiden, «Oppdater» og «Rull tilbake» med ett trykk, og varslingssenteret (skjold/sky/README.md, avsnittene
// «Statusside for alle boligene», «Oppdateringer med ett trykk» og «Varslingssenter»). Koblingen selv står i kobling.js.
//
//   helse        i hvert hjerteslag (Skjoldlab og Skjold Kalender): disken til data-mappen (og backupmappen når den ligger på en
//                egen disk), og siste vellykkede backup (systembackupen eller restic).
//   oppdatering  i hjerteslaget til Skjoldlab: siste versjon sjekken hver 6. time fant, og om Skjold Oppdaterer kan oppdatere eller
//                rulle tilbake (server/system/update.js). Kalender er samme server og oppdateres sammen med Skjoldlab.
//   kommandoer   «Oppdater» og «Rull tilbake» kommer i svaret på hjerteslaget. Hver id huskes i kv før noe startes, så den kjøres
//                bare én gang, også etter en omstart. «startet» meldes med en gang. Serveren starter på nytt under jobben, så «ok»
//                eller «feil» meldes når updaterens status.json sier at jobben er ferdig (sjekkes ved hvert hjerteslag).
//   varsle()     POST /api/cloud/servers/<id>/varsel. Gjør ingenting uten kobling. Hver hendelse (nøkkel) sendes høyst én gang per
//                vindu, og det som holdes tilbake telles og nevnes i neste varsel. Høyst 20 i timen til sammen (Skjold Cloud: 30).
//                Hendelsene: kalenderinvitasjon og påminnelser som ikke kunne sendes, backup som feilet, disk nesten full og
//                AI-maskinen (Ollama) som ikke svarer.
//
// «Logg inn med Skjold» (server/auth/skjold-innlogging.js) trenger bare tilbake-adressen i redirect_uris, som kobling.js sender i
// hvert hjerteslag. Hjerteslaget har ingen oidc-felt: Skjoldlab-økten er sin egen (egne regler for tofaktor og pålitelig enhet), så
// utlogging i Skjold Cloud logger ikke ut av Skjoldlab, og det er ingen back-channel-utlogging.
// Ingen hemmeligheter og ingen e-postadresser i varslene.
import { existsSync, statfsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { config } from '../config.js';
import { db, kv, OWNER } from '../db.js';
import { settPulsHooks, kallSomServer, erKoblet, meldtAdresse } from './kobling.js';
import { cloudOppdatering, startFraCloud, readStatus } from '../system/update.js';

const MIN = 60_000, TIME = 60 * MIN;
const VERSJON_RE = /^[0-9A-Za-z.+_-]{1,40}$/;
const ren = (v) => (VERSJON_RE.test(String(v ?? '')) ? String(v) : undefined);

/* ---------------- Helse ---------------- */

function disk(navn, dir) {
  try {
    const s = statfsSync(dir);
    const total = Number(s.blocks) * Number(s.bsize), brukt = total - Number(s.bfree) * Number(s.bsize);
    return total > 0 ? { navn, brukt: Math.max(0, brukt), total } : null;
  } catch { return null; }
}
/** Siste vellykkede backup (systembackupen eller restic, minst ett mål ok). → ISO-tid, eller null når ingen er tatt ennå. */
export function sisteBackup() {
  let t = 0;
  for (const sql of ["SELECT MAX(finished) FROM backup_jobs WHERE state='done' AND kind NOT IN ('safety','upload')",
    "SELECT MAX(finished) FROM ops51_backup_runs WHERE state IN ('ok','partial')"]) {
    try { t = Math.max(t, Number(db.prepare(sql).pluck().get()) || 0); } catch { /* tabellen finnes ikke ennå */ }
  }
  return t ? new Date(t).toISOString() : null;
}
/** helse i hjerteslaget: {disk: [{navn, brukt, total}], backup_sist}. */
export function helse({ dataDir = config.dataDir, backupDir = process.env.BACKUP_DIR } = {}) {
  const data = resolve(dataDir), bdir = resolve(backupDir || join(data, 'system-backups'));
  const disker = [disk('data', data)];
  // Backupmappen er ofte en egen disk (NAS eller USB). Samme disk som data-mappen tas ikke med to ganger.
  try { if (existsSync(bdir) && statSync(bdir).dev !== statSync(data).dev) disker.push(disk('backup', bdir)); } catch { /* ukjent */ }
  return { disk: disker.filter(Boolean).slice(0, 10), backup_sist: sisteBackup() };
}

/** Feltene drift.js legger i hjerteslaget. Oppdatering bare for Skjoldlab (Kalender er samme server). */
async function tillegg(hvem) {
  const ut = { helse: helse() };
  if (hvem === 'lab') {
    const o = cloudOppdatering();
    ut.oppdatering = { ...(ren(o.siste_versjon) ? { siste_versjon: ren(o.siste_versjon) } : {}), kan_oppdatere: !!o.kan_oppdatere,
      kan_rulle_tilbake: !!o.kan_rulle_tilbake && !!ren(o.forrige_versjon), ...(ren(o.forrige_versjon) ? { forrige_versjon: ren(o.forrige_versjon) } : {}) };
  }
  return ut;
}

/* ---------------- Kommandoer ---------------- */
// kv: {sett: [{id, at}] (de siste 100 id-ene som er sett), aktiv: {id, hvem, type, jobb, at} | null (sendt til updateren, ikke meldt ferdig)}
const KV_KOMMANDO = 'skjold_cloud_kommandoer';
const lesK = () => { const v = kv.get(OWNER, KV_KOMMANDO, null); return { sett: Array.isArray(v?.sett) ? v.sett : [], aktiv: v?.aktiv?.id ? v.aktiv : null }; };
const lagreK = (s) => kv.set(OWNER, KV_KOMMANDO, { sett: s.sett.slice(-100), aktiv: s.aktiv ?? null });
const meldKommando = (hvem, id, status, ekstra = {}) => kallSomServer(hvem, 'POST', `/kommando/${encodeURIComponent(id)}`, { status, ...ekstra });
/** Skjold Cloud har tatt imot svaret (eller vil aldri gjøre det): ikke prøv igjen. Nettfeil, 429 og 5xx prøves ved neste hjerteslag. */
const besvart = (r) => !!r && r.status !== 0 && r.status !== 429 && r.status < 500;
/** Uten svar fra updateren så lenge meldes «feil» (Skjold Cloud gir selv opp etter en time). */
export const KOMMANDO_MAKS_MS = 60 * MIN;

/** Kjører kommandoene i svaret på hjerteslaget. Hver id bare én gang. → antall startet */
export async function handterKommandoer(hvem, liste) {
  let n = 0;
  for (const k of Array.isArray(liste) ? liste : []) {
    const id = String(k?.id ?? '');
    if (!/^[\w-]{1,100}$/.test(id)) continue;
    const s = lesK();
    if (s.sett.some((x) => x.id === id) || s.aktiv?.id === id) continue;
    s.sett.push({ id, at: Date.now() });
    lagreK(s); // huskes før noe startes
    n++;
    console.info(`[skjold-cloud] kommando ${id} (${String(k.type).slice(0, 20)}) fra Skjold Cloud`);
    await meldKommando(hvem, id, 'startet');
    try {
      if (hvem !== 'lab') throw new Error('Oppdater Skjoldlab. Skjold Kalender oppdateres sammen med den.');
      const r = await startFraCloud(k.type);
      const n2 = lesK();
      n2.aktiv = { id, hvem, type: k.type, jobb: r.id, at: Date.now() };
      lagreK(n2);
    } catch (e) {
      const melding = String(e?.message ?? e).slice(0, 300);
      console.warn(`[skjold-cloud] kommando ${id} feilet: ${melding}`);
      await meldKommando(hvem, id, 'feil', { melding });
    }
  }
  return n;
}

/** Melder «ok» eller «feil» for kommandoen updateren jobber med, når status.json sier at den er ferdig. → status som ble meldt, eller null */
export async function sjekkAktiv(now = Date.now()) {
  const s = lesK(), a = s.aktiv;
  if (!a) return null;
  const st = readStatus();
  let svar = null;
  if (st.id === a.jobb && st.state === 'done') {
    svar = { status: 'ok', ...(ren(st.version) ? { versjon: ren(st.version) } : {}), melding: a.type === 'rull-tilbake' ? 'Rullet tilbake' : 'Oppdatert' };
  } else if (st.id === a.jobb && st.state === 'failed') {
    svar = { status: 'feil', melding: String(st.error || st.step || 'Oppdateringen feilet').slice(0, 300) };
  } else if (now - a.at > KOMMANDO_MAKS_MS) {
    svar = { status: 'feil', melding: 'Fikk ikke svar fra Skjold Oppdaterer innen en time.' };
  }
  if (!svar) return null;
  const r = await meldKommando(a.hvem, a.id, svar.status, { versjon: svar.versjon, melding: svar.melding });
  if (r === null || besvart(r)) { const n = lesK(); if (n.aktiv?.id === a.id) { n.aktiv = null; lagreK(n); } }
  return svar.status;
}

// Kommandoene kjøres etter hverandre i bakgrunnen, så hjerteslaget (og «Send adressene nå») ikke venter på backupen før oppdateringen.
let koe = Promise.resolve();
function svar(hvem, data) {
  koe = koe.then(() => sjekkAktiv()).then(() => handterKommandoer(hvem, data?.kommandoer)).catch((e) => console.warn(`[skjold-cloud] kommandoene: ${e?.message ?? e}`));
}
/** Tester: vent til kommandoene som kjører, er ferdige. */
export const kommandoerFerdig = () => koe;

settPulsHooks({ tillegg, svar });

/* ---------------- Varsler ---------------- */
// kv: {nøkkel: {at, holdt}}. I minnet: når varslene siste time ble sendt.
const KV_VARSEL = 'skjold_cloud_varsler';
export const MAKS_PER_TIME = 20;
let sendtSiste = [];
/** Tester: glem grensene. */
export function _nullstillDrift() { sendtSiste = []; kv.del(OWNER, KV_VARSEL); kv.del(OWNER, KV_KOMMANDO); ollamaRunder = 0; koe = Promise.resolve(); }

/** E-postadresser tas aldri med i et varsel (feilmeldinger fra SMTP kan inneholde dem). */
export const utenAdresser = (t) => String(t ?? '').replace(/<?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?/g, 'adressen');

/**
 * Sender et varsel til Skjold Cloud. Gjør ingenting når tjenesten ikke er koblet (Kalender bruker Skjoldlab når Kalender ikke er koblet).
 * @param {{nokkel:string, nivå?:'info'|'advarsel'|'kritisk', tittel:string, tekst?:string, sti?:string, hvem?:'lab'|'kalender', vindu?:number}} v
 *   sti: lenken til siden i tjenesten (f.eks. /#/innstillinger/backup), lagt til adressen som er meldt til Skjold Cloud.
 * → {sendt, grunn?, status?}
 */
export async function varsle({ nokkel, nivå = 'info', tittel, tekst = '', sti = '', hvem = 'lab', vindu = 6 * TIME }, { now = Date.now() } = {}) {
  const h = erKoblet(hvem) ? hvem : erKoblet('lab') ? 'lab' : null;
  if (!h || !nokkel || !tittel) return { sendt: false, grunn: 'ikke-koblet' };
  const alle = kv.get(OWNER, KV_VARSEL, {}) ?? {};
  const f = alle[nokkel];
  if (f && now - f.at < vindu) {
    f.holdt = (f.holdt ?? 0) + 1;
    kv.set(OWNER, KV_VARSEL, alle);
    return { sendt: false, grunn: 'gruppert' };
  }
  sendtSiste = sendtSiste.filter((t) => now - t < TIME);
  if (sendtSiste.length >= MAKS_PER_TIME) return { sendt: false, grunn: 'grense' };
  const holdt = f?.holdt ?? 0;
  const tillegg = holdt ? ` Det har skjedd ${holdt === 1 ? 'én gang' : `${holdt} ganger`} til siden forrige varsel.` : '';
  sendtSiste.push(now);
  alle[nokkel] = { at: now, holdt: 0 };
  for (const [k, v] of Object.entries(alle)) if (now - (v?.at ?? 0) > 30 * 24 * TIME) delete alle[k];
  kv.set(OWNER, KV_VARSEL, alle);
  const base = await meldtAdresse(h);
  const lenke = base ? `${base}${h === 'kalender' ? '/' : sti}` : '';
  const r = await kallSomServer(h, 'POST', '/varsel', {
    nivå, tittel: utenAdresser(tittel).slice(0, 120), tekst: utenAdresser(`${tekst}${tillegg}`.trim()).slice(0, 500), ...(lenke ? { lenke } : {}),
  });
  const ok = r?.status === 202 || r?.status === 200;
  if (!ok) console.warn(`[skjold-cloud] varselet «${String(tittel).slice(0, 60)}» ble ikke levert (${r?.status || 'nettfeil'})`);
  return { sendt: ok, status: r?.status ?? 0 };
}
const stille = (p) => p.catch((e) => { console.warn(`[skjold-cloud] varsel: ${e?.message ?? e}`); return { sendt: false }; });

/** Kalender-e-post som ikke kunne sendes etter alle forsøkene (server/kalender/utsending.js). kind: invitasjon | endring | avlysning | paminnelse | plan */
export function varsleKalenderEpost(kind, feil) {
  const paminnelse = kind === 'paminnelse' || kind === 'plan';
  return stille(varsle({
    nokkel: paminnelse ? 'kalender:paminnelse' : 'kalender:invitasjon', hvem: 'kalender', nivå: 'advarsel', vindu: TIME,
    tittel: paminnelse ? 'Påminnelser kunne ikke sendes' : 'En kalenderinvitasjon kunne ikke sendes',
    tekst: `E-posten ble ikke sendt etter flere forsøk: ${String(feil ?? 'ukjent feil').slice(0, 200)}. Se utboksen i Kalender.`,
  }));
}
/** En planlagt backup feilet (systembackupen eller restic). delvis: minst ett mål gikk bra. */
export function varsleBackup(hva, feil, { delvis = false } = {}) {
  return stille(varsle({
    nokkel: `backup:${hva}`, nivå: delvis ? 'advarsel' : 'kritisk', vindu: 12 * TIME, sti: '/#/innstillinger/backup',
    tittel: delvis ? 'Backupen gikk bare delvis' : 'Backupen feilet',
    tekst: `${hva === 'restic' ? 'Restic-backupen' : 'Systembackupen'}: ${String(feil ?? 'ukjent feil').slice(0, 300)}`,
  }));
}

/** Runder på rad der Ollama ikke svarte. Ett enkelt utfall varsles ikke. */
let ollamaRunder = 0;
/**
 * Driftsvarslene (server/system/observability, hvert 15. min): disk nesten full og AI-maskinen (Ollama) som ikke svarer.
 * ollamaBrukes: en Ollama-adresse er satt (ellers betyr «svarer ikke» bare at AI ikke er i bruk).
 */
export async function varsleDrift(alerts = [], { ollamaBrukes = false } = {}) {
  const ut = [];
  for (const a of alerts) {
    if (!String(a?.key ?? '').startsWith('disk:')) continue;
    ut.push(await stille(varsle({ nokkel: `drift:${a.key}`, nivå: a.level === 'crit' ? 'kritisk' : 'advarsel', vindu: 12 * TIME, sti: '/#/innstillinger/system',
      tittel: a.level === 'crit' ? 'Disken er snart full' : 'Disken er nesten full', tekst: String(a.text || a.title || '') })));
  }
  const ollamaNede = ollamaBrukes && alerts.some((a) => a?.key === 'ollama');
  ollamaRunder = ollamaNede ? ollamaRunder + 1 : 0;
  if (ollamaRunder >= 2) {
    ut.push(await stille(varsle({ nokkel: 'drift:ollama', nivå: 'advarsel', vindu: 12 * TIME, sti: '/#/innstillinger/ai',
      tittel: 'AI-maskinen svarer ikke', tekst: 'Ollama har ikke svart på over 15 minutter. Glimt og de andre AI-funksjonene venter til den er tilbake.' })));
  }
  return ut;
}
