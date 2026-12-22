// Skjold Cloud: koblingen for Skjoldlab og Skjold Kalender (protokollen i skjold/sky, som Skjold Drive og Skjold Glimt).
//
// To servere i Skjold Cloud, koblet samlet:
//   lab       kind «skjold-lab», adressene til Skjoldlab
//   kalender  kind «skjold-kalender», de samme adressene med /kalender/ (kan slås av; på som standard)
// Hver får sin egen instans-id (32 tegn, laget én gang), så Skjold Cloud kjenner igjen serveren ved ny kobling med nøkkel.
//
// To måter å koble på:
//   1. Koblingsnøkkel (skk_…): SKJOLD_CLOUD_KEY i .env eller lagt inn i Innstillinger. Ett klikk kobler begge (POST /api/cloud/pair/auto
//      med `servers: [...]`, ett kall for begge).
//   2. Kode: POST /api/cloud/pair/start med `servers: [...]` gir én kode for begge. Eieren godkjenner den én gang på <Cloud>/koble
//      (QR i Innstillinger). Serveren spør POST /api/cloud/pair/poll til koden er godkjent, utløpt eller avvist, og får da
//      id og hemmelighet per server.
//   En eldre Skjold Cloud kjenner ikke `servers` og svarer uten. Da gjelder svaret (koden) bare den første, og resten kobles
//   hver for seg som før (to koder, eller ett kall til per tjeneste med nøkkel).
// Etterpå sender planleggeren (server/jobs/) et hjerteslag hvert 2. minutt: PUT /api/cloud/servers/<id> (Basic server_id:server_secret)
// med adressene, versjonen og helsen (disk og siste backup), så statussiden i Skjold Cloud ser at serveren er nede etter 10 min.
// Oppdateringsfeltene, kommandoene i svaret og varslene står i server/cloud/drift.js (koblet på med settPulsHooks).
//
// OIDC-klienten: Skjoldlab sender redirect_uris for lab, så Skjold Cloud lager en OIDC-klient. Klienthemmeligheten lagres kryptert som
// server_secret. To tilbake-adresser per adresse Skjoldlab har:
//   - …/api/me/skjold-konto/callback (server/cloud/konto.js): en innlogget bruker kobler Skjold-kontoen sin (hvem er `sub`).
//   - …/api/auth/skjold/callback (server/auth/skjold-innlogging.js): «Logg inn med Skjold». Bare en Skjold-konto som allerede er koblet
//     til en bruker kan logge inn. Skjold-kontoen erstatter passordet, men fra internett kreves alltid Skjoldlab-tofaktor i tillegg.
// Listen sendes ved kobling og i hvert hjerteslag (info), og Skjold Cloud oppdaterer OIDC-klienten fra hjerteslaget. En server som
// var koblet før innloggings-adressen fantes, får den derfor uten å koble på nytt.
//
// Skjold-adressen (lab.skjold-lab.com og kalender.skjold-lab.com) er valgfri: Innstillinger → Skjold Cloud, eller SKJOLD_ADRESSE=1.
// Er den på, ber koblingen om remote.enabled=true, og tokenet hentes med PUT /api/cloud/servers/<id>/remote. cloudflared kjøres i
// containeren (server/cloud/tunnel.js), én per tjeneste. Kalender sender remote.path=/kalender/, og «/» på Kalender-vertsnavnet sendes
// videre til /kalender/ (adresser.js). Er den av, sier Skjoldlab nei som før (har sin egen adresse bak Cloudflare Tunnel), og en tunnel
// Skjold Cloud likevel lager, slås av igjen.
//
// Hemmeligheter: server_secret og koblingsnøkkelen lagres kryptert (sealSecret, «enc1:», samme nøkkel som integrasjonsinnstillingene).
// De sendes aldri til nettleseren, står aldri i en feilmelding og logges aldri.
import { createHash, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { kv, OWNER } from '../db.js';
import { config } from '../config.js';
import { sealSecret, openSecret } from '../settings.js';
import { jobsAllowed } from '../jobs/index.js';
import { alleAdresser, KALENDER_STI, settTunnelKalenderVerter } from './adresser.js';
import { originOf46 } from '../auth/server-address.js';
import { settTunnel, tunnelStatus, stoppAlle } from './tunnel.js';

export const STANDARD_CLOUD_URL = '';
export const TJENESTER = {
  lab: { kind: 'skjold-lab', navn: 'Skjoldlab' },
  kalender: { kind: 'skjold-kalender', navn: 'Skjold Kalender' },
};
const KV = 'skjold_cloud';
const NOKKEL_RE = /^skk_[A-Za-z0-9_-]{8,200}$/;
const MIN = 60_000;
/** Hjerteslaget: planleggeren kjører hvert 2. minutt, og et hjerteslag sendes når det har gått minst så lenge siden forrige.
 *  Skjold Cloud regner serveren som overvåket når den melder seg minst hvert 10. minutt, og som nede etter 10 min uten. */
export const PULS_MS = 2 * MIN;
export const MELD_MINST_MS = PULS_MS - 15_000;

const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const trim = (u) => String(u ?? '').trim().replace(/\/+$/, '');
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const nyInstans = () => Array.from({ length: 32 }, () => ABC[randomInt(ABC.length)]).join('');
/** Ventetid før nytt forsøk med nøkkelen: 30 s, 1 min, 2 min … høyst 30 min (som Skjold Drive). */
export const ventetid = (forsok) => Math.min(30_000 * 2 ** forsok, 30 * MIN);

let cloudFetch = (...a) => globalThis.fetch(...a);
/** Tester: bytt ut fetch (falsk Skjold Cloud). */
export const _setCloudFetch = (fn) => { cloudFetch = fn ?? ((...a) => globalThis.fetch(...a)); };
/** Samme fetch for koblingen av Skjold-kontoen (konto.js), så testene bytter begge med _setCloudFetch. */
export const hentFraCloud = (...a) => cloudFetch(...a);

let versjon = null;
function egenVersjon() {
  if (versjon !== null) return versjon;
  try { versjon = /^## \[(\d+\.\d+\.\d+)\]/m.exec(readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8'))?.[1] ?? ''; } catch { versjon = ''; }
  return versjon;
}

/* ---------------- Lagring (kv hos eieren) ---------------- */
// {instanser:{lab, kalender}, kalender:bool, cloudUrl?, servere:{lab?, kalender?}, nokkel?:enc1, nokkelFeil?:hash, nokkelAv?:hash, meldt:{hvem:{at, ok, status, fp}},
//  appLenker?:{at, verdi:{teamId, androidSha256}|null}}
// server = {serverId, hemmelighet:enc1, konto:{email, name}, kobletAt, auto, skjoldAdresseAv?, tunnel?:{hostname, url, token:enc1}}
// skjoldAdresse:bool (Skjold-adressen på; SKJOLD_ADRESSE=1 i miljøet slår den på uansett)
function les() {
  const v = kv.get(OWNER, KV, null);
  const s = v && typeof v === 'object' ? v : {};
  s.instanser ??= {}; s.servere ??= {}; s.meldt ??= {};
  if (typeof s.kalender !== 'boolean') s.kalender = true;
  return s;
}
const lagre = (s) => kv.set(OWNER, KV, s);
/** Instans-id-en til tjenesten (lages én gang). Leser og lagrer selv, så en eldre kopi av tilstanden aldri skrives tilbake. */
function instans(hvem) {
  const s = les();
  if (!/^[A-Za-z0-9]{32}$/.test(s.instanser[hvem] ?? '')) { s.instanser[hvem] = nyInstans(); lagre(s); }
  return s.instanser[hvem];
}
/** Koblingen med hemmeligheten åpnet, eller null (ikke koblet, eller serverhemmeligheten er byttet). */
function kobling(s, hvem) {
  const k = s.servere[hvem];
  if (!k?.serverId) return null;
  const hemmelighet = openSecret(k.hemmelighet);
  return hemmelighet ? { ...k, hemmelighet } : null;
}
const ulesbar = (s, hvem) => !!s.servere[hvem]?.serverId && !kobling(s, hvem);

// Eldre kodekoblinger lagret utstederen fra paringen, men ikke et eget cloudUrl-felt.
// Bruk bare en entydig HTTPS-origin fra eksisterende paring. Aldri gjett ut fra Lab-adressen.
function paretAdresse(servere) {
  const lab = servere?.lab;
  if (!lab?.serverId || !lab.oidc?.clientId || !lab.oidc.issuer) return '';
  const adresse = trim(lab.oidc.issuer);
  try {
    const u = new URL(adresse);
    if (u.protocol !== 'https:' || u.origin !== adresse) return '';
    for (const s of Object.values(servere)) {
      if (s?.oidc?.issuer && trim(s.oidc.issuer) !== adresse) return '';
    }
    return adresse;
  } catch { return ''; }
}

export const cloudUrl = (s = les(), env = process.env) =>
  trim(env.SKJOLD_CLOUD_URL) || trim(s.cloudUrl) || paretAdresse(s.servere) || STANDARD_CLOUD_URL;
const miljoNokkel = (env = process.env) => String(env.SKJOLD_CLOUD_KEY ?? '').trim();
/** Nøkkelen som gjelder: den fra Innstillinger, ellers SKJOLD_CLOUD_KEY. */
const aktivNokkel = (s, env = process.env) => openSecret(s.nokkel ?? '') || miljoNokkel(env) || '';
/** Tjenestene som skal være koblet nå. */
const onsket = (s) => (s.kalender ? ['lab', 'kalender'] : ['lab']);
const miljoAdresse = (env = process.env) => /^(1|true|ja|on)$/i.test(String(env.SKJOLD_ADRESSE ?? '').trim());
/** Skal Skjoldlab bruke Skjold-adressen (tunnel fra Skjold Cloud)? */
const adressePa = (s, env = process.env) => miljoAdresse(env) || s.skjoldAdresse === true;

/* ---------------- Tilstand i minnet ---------------- */
const M = {
  koder: {}, // første tjeneste → {tjenester:[hvem…], device_code, user_code, verification_uri, verification_uri_complete, expires_at, interval, state, nesteAt, feil}
  auto: 'av', // av | kobler | venter | ugyldig | feil | koblet
  melding: '',
  forsok: 0,
  nesteForsok: 0,
  timer: null,
  opptatt: null,
};
/** Tester: glem det som ligger i minnet. */
export function _nullstillCloud() {
  if (M.timer) clearTimeout(M.timer);
  Object.assign(M, { koder: {}, auto: 'av', melding: '', forsok: 0, nesteForsok: 0, timer: null, opptatt: null });
  versjon = null;
}

/* ---------------- HTTP mot Skjold Cloud ---------------- */
async function kall(s, method, sti, body, headers = {}) {
  if (!cloudUrl(s)) return { status: 503, data: { error: 'cloud_missing', error_description: 'Velg adressen til din egen Skjold Cloud først.' } };
  const h = { accept: 'application/json', ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  let r;
  try {
    r = await cloudFetch(cloudUrl(s) + sti, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    return { status: 0, data: { error: 'network', error_description: `Fikk ikke kontakt med Skjold Cloud (${String(e?.cause?.code ?? e?.name ?? 'nettfeil')})` } };
  }
  let data = {};
  try { data = (await r.json()) ?? {}; } catch { /* tomt svar */ }
  return { status: r.status, data };
}
const basic = (k) => ({ authorization: `Basic ${Buffer.from(`${k.serverId}:${k.hemmelighet}`).toString('base64')}` });
/** Feilteksten fra Skjold Cloud (aldri en hemmelighet: svarene inneholder ingen). */
const feiltekst = (res, reserve) => String(res.data?.error_description || res.data?.error || `${reserve} (HTTP ${res.status})`).slice(0, 200);

/** Stien Skjold Cloud sender brukeren tilbake til når hen kobler Skjold-kontoen sin (server/cloud/konto.js). */
export const KONTO_CALLBACK = '/api/me/skjold-konto/callback';
/** Samme regel som Skjold Cloud (gyldigRedirect i skjold/sky): https, eller http til en lokal adresse. Ellers avviser Skjold Cloud hele koblingen. */
export function gyldigRedirect(u) {
  let x;
  try { x = new URL(String(u ?? '')); } catch { return false; }
  if (x.hash || x.username || x.password) return false;
  if (x.protocol === 'https:') return true;
  if (x.protocol !== 'http:') return false;
  const h = x.hostname.replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || /\.(local|lan|home\.arpa|internal|ts\.net)$/i.test(h) || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) || !h.includes('.');
}
/** Stien Skjold Cloud sender brukeren tilbake til etter «Logg inn med Skjold» (server/auth/skjold-innlogging.js). */
export const INNLOGGING_CALLBACK = '/api/auth/skjold/callback';
const tilbake = (a, sti) => [...new Set([a?.remote, a?.tunnel, ...(a?.local ?? [])].filter(Boolean).map((u) => `${trim(u)}${sti}`).filter(gyldigRedirect))].slice(0, 10);
/** Tilbake-adressene for Skjold-kontoen: én per adresse Skjoldlab har (offentlig og lokale), bare de Skjold Cloud godtar. */
export const kontoRedirects = (a) => tilbake(a, KONTO_CALLBACK);
/** Tilbake-adressene for «Logg inn med Skjold»: samme adresser som kontoRedirects, med INNLOGGING_CALLBACK. */
export const innloggingRedirects = (a) => tilbake(a, INNLOGGING_CALLBACK);
/** Alle tilbake-adressene Skjoldlab melder (Skjold Cloud tar høyst 32). */
export const alleRedirects = (a) => [...kontoRedirects(a), ...innloggingRedirects(a)];

// Cloudflare kan sende HTTP videre med opprinnelig Host uten X-Forwarded-Host.
// Prøv HTTPS på samme vert, men velg bare en fullstendig adresse fra registreringen.
export function velgReturadresse(c, lov, sti) {
  const u = new URL(c.req.url);
  const host = (c.req.header('host') || u.host).toLowerCase();
  const kandidater = [`${u.protocol}//${host}`, `https://${host.replace(/:443$/, '')}`, originOf46(c, { preferPublic: false })];
  return kandidater.map((base) => base + sti).find((r) => lov.includes(r));
}

/** Det Skjoldlab melder om seg selv. Skjoldlab (ikke Kalender) sender redirect_uris for koblingen av Skjold-kontoen og for «Logg inn med Skjold». */
async function info(hvem, adresser) {
  const a0 = adresser ?? (await alleAdresser())[hvem];
  // Uten egen offentlig adresse (PUBLIC_URL) er Skjold-adressen den offentlige, når den er på.
  const st = les(), tun = adressePa(st) ? st.servere[hvem]?.tunnel?.url : '';
  const a = !a0.remote && tun ? { ...a0, remote: hvem === 'kalender' ? trim(tun).replace(/\/kalender$/, '') + KALENDER_STI : trim(tun) } : a0;
  const t = TJENESTER[hvem];
  const redirects = hvem === 'lab' ? alleRedirects({ ...a, tunnel: tun }) : [];
  return { kind: t.kind, name: t.navn, version: egenVersjon(), port: config.port, upstream: '127.0.0.1', urls: { remote: a.remote, local: a.local }, ...(redirects.length ? { redirect_uris: redirects } : {}) };
}

/** Det som sendes ved kobling (start og auto): info, instans-id og nei til Skjold-adresse. Kalender oppgir stien sin. */
async function parInfo(hvem, adresser) {
  return { ...(await info(hvem, adresser)), instance_id: instans(hvem), remote: { enabled: adressePa(les()), ...(hvem === 'kalender' ? { path: KALENDER_STI } : {}) } };
}
/** Kroppen til pair/start og pair/auto: `servers` for flere, med den første også øverst (en eldre Skjold Cloud leser bare den). */
async function parKropp(hvemListe, adresser) {
  const liste = [];
  for (const hvem of hvemListe) liste.push(await parInfo(hvem, adresser[hvem]));
  return liste.length > 1 ? { ...liste[0], servers: liste } : liste[0];
}
/** Forsto Skjold Cloud `servers`? Da har svaret en lik liste (samme typer i samme rekkefølge). */
const forstoListe = (d, hvemListe) => hvemListe.length > 1 && Array.isArray(d?.servers) && d.servers.length === hvemListe.length
  && d.servers.every((x, i) => x?.kind === TJENESTER[hvemListe[i]].kind);
const hvemForKind = (kind) => Object.keys(TJENESTER).find((h) => TJENESTER[h].kind === kind);

/* ---------------- Lagre en kobling ---------------- */
async function lagreKobling(hvem, d, auto) {
  const s = les();
  s.servere[hvem] = {
    serverId: String(d.server_id),
    hemmelighet: sealSecret(String(d.server_secret)),
    konto: d.account ? { email: String(d.account.email ?? ''), name: String(d.account.name ?? '') } : null,
    kobletAt: Date.now(),
    auto,
    // OIDC-klienten for koblingen av Skjold-kontoen per bruker (bare Skjoldlab). Klienthemmeligheten kryptert, som server_secret.
    ...(d.oidc?.client_id && d.oidc?.client_secret ? { oidc: { issuer: trim(d.oidc.issuer), clientId: String(d.oidc.client_id), hemmelighet: sealSecret(String(d.oidc.client_secret)) } } : {}),
  };
  delete s.meldt[hvem];
  lagre(s);
  console.info(`[skjold-cloud] ${TJENESTER[hvem].navn} er koblet til${auto ? ' med nøkkel' : ' med kode'}`);
  // Skjold-adressen: tokenet fra koblingen brukes når den er på. Er den av, og Skjold Cloud likevel ga en tunnel, slås den av igjen.
  if (d.remote?.enabled && adressePa(s) && d.remote.tunnel_token) {
    s.servere[hvem].tunnel = { hostname: String(d.remote.hostname ?? ''), url: String(d.remote.url ?? ''), token: sealSecret(String(d.remote.tunnel_token)) };
    lagre(s);
  }
  await synkAdresse(hvem);
  await meld(hvem, { tving: true });
}

/* ---------------- Skjold-adressen ---------------- */
const adresseFeil = {}; // hvem → feiltekst fra Skjold Cloud (i minnet)
/**
 * Sørger for at Skjold-adressen er slik innstillingen sier for en koblet tjeneste: på → hent token (PUT …/remote {enabled:true}) når det
 * mangler, og kjør cloudflared. Av → slå den av i Skjold Cloud og stopp cloudflared.
 */
export async function synkAdresse(hvem, { env = process.env } = {}) {
  const s = les(), k = kobling(s, hvem);
  if (!k) { settTunnel(hvem, null); return; }
  const pa = adressePa(s, env);
  let t = s.servere[hvem].tunnel;
  if (pa && !openSecret(t?.token ?? '')) {
    const res = await kall(s, 'PUT', `/api/cloud/servers/${encodeURIComponent(k.serverId)}/remote`, { enabled: true }, basic(k));
    if (res.status === 200 && res.data?.enabled && res.data.tunnel_token) {
      const n = les();
      t = n.servere[hvem].tunnel = { hostname: String(res.data.hostname ?? ''), url: String(res.data.url ?? ''), token: sealSecret(String(res.data.tunnel_token)) };
      delete n.servere[hvem].skjoldAdresseAv;
      lagre(n);
      delete adresseFeil[hvem];
    } else {
      adresseFeil[hvem] = feiltekst(res, 'Skjold Cloud ga ingen Skjold-adresse');
      console.warn(`[skjold-cloud] fikk ikke slått på Skjold-adressen for ${TJENESTER[hvem].navn} (${res.status || 'nettfeil'})`);
    }
  } else if (!pa && (t || s.servere[hvem].skjoldAdresseAv === undefined)) {
    // Av: si nei i Skjold Cloud (også når en eldre kobling kan ha fått en tunnel), og glem tokenet.
    const res = await kall(s, 'PUT', `/api/cloud/servers/${encodeURIComponent(k.serverId)}/remote`, { enabled: false }, basic(k));
    const n = les();
    if (n.servere[hvem]) {
      n.servere[hvem].skjoldAdresseAv = res.status === 200 ? 'av' : 'feil';
      if (res.status === 200) delete n.servere[hvem].tunnel;
      lagre(n);
    }
    t = res.status === 200 ? null : t;
    delete adresseFeil[hvem];
  }
  settTunnel(hvem, pa ? openSecret(les().servere[hvem]?.tunnel?.token ?? '') || null : null);
  oppdaterKalenderVert();
}
function oppdaterKalenderVert() {
  const s = les();
  settTunnelKalenderVerter(adressePa(s) ? [s.servere.kalender?.tunnel?.hostname].filter(Boolean) : []);
}

/* ---------------- Kobling med nøkkel ---------------- */
/** Kobler de tjenestene som mangler, med nøkkelen. Feiler det midlertidig, prøver planleggeren igjen senere. */
export function kobleMedNokkel({ env = process.env } = {}) {
  if (!M.opptatt) M.opptatt = autoKobling(env).finally(() => { M.opptatt = null; });
  return M.opptatt;
}
async function autoKobling(env) {
  const s = les();
  const mangler = onsket(s).filter((h) => !kobling(s, h));
  if (!mangler.length) { M.auto = 'koblet'; return status(); }
  const nokkel = aktivNokkel(s, env);
  if (!nokkel) { M.auto = 'av'; return status(); }
  const h = sha(nokkel);
  if (s.nokkelAv === h) { M.auto = 'av'; return status(); }
  if (s.nokkelFeil === h) { M.auto = 'ugyldig'; M.melding = 'Nøkkelen er ugyldig. Lag en ny koblingsnøkkel i Skjold Cloud og legg den inn her.'; return status(); }
  M.auto = 'kobler'; M.melding = '';
  const adresser = await alleAdresser({ env });
  // Alle som mangler i ett kall. Svarer Skjold Cloud uten `servers` (eldre versjon), gjaldt det bare den første, og resten tas ett og ett.
  let igjen = [...mangler];
  while (igjen.length) {
    const gruppe = igjen;
    const res = await kall(s, 'POST', '/api/cloud/pair/auto', await parKropp(gruppe, adresser), { authorization: `Bearer ${nokkel}` });
    if (res.status === 200 && forstoListe(res.data, gruppe)) {
      for (const [i, d] of res.data.servers.entries()) if (d?.server_id && d?.server_secret) await lagreKobling(gruppe[i], d, true);
      igjen = [];
      continue;
    }
    if (res.status === 200 && res.data?.server_id && res.data?.server_secret) { await lagreKobling(gruppe[0], res.data, true); igjen = gruppe.slice(1); continue; }
    if (res.status === 401) {
      const n = les(); n.nokkelFeil = h; lagre(n);
      M.auto = 'ugyldig'; M.melding = 'Nøkkelen er ugyldig. Lag en ny koblingsnøkkel i Skjold Cloud og legg den inn her.';
      console.warn('[skjold-cloud] koblingsnøkkelen ble avvist (401). Prøver ikke igjen før nøkkelen er byttet.');
      return status();
    }
    if (res.status === 0 || res.status === 429 || res.status >= 500) {
      const ms = ventetid(M.forsok); M.forsok++;
      M.auto = 'venter'; M.nesteForsok = Date.now() + ms;
      M.melding = `${feiltekst(res, 'Skjold Cloud svarte ikke')}. Prøver igjen om ${ms >= MIN ? `${Math.round(ms / MIN)} min` : `${Math.round(ms / 1000)} s`}.`;
      console.warn(`[skjold-cloud] kobling med nøkkel feilet (${res.status || 'nettfeil'}), prøver igjen om ${Math.round(ms / 1000)} s`);
      return status();
    }
    M.auto = 'feil'; M.melding = `Skjold Cloud avviste koblingen: ${feiltekst(res, 'ukjent feil')}`;
    console.warn(`[skjold-cloud] kobling med nøkkel avvist (${res.status})`);
    return status();
  }
  M.auto = 'koblet'; M.forsok = 0; M.nesteForsok = 0; M.melding = '';
  return status();
}

/** Admin legger inn (eller bytter) nøkkelen. Den lagres kryptert og vises aldri igjen. */
export async function settNokkel(nokkel) {
  const k = String(nokkel ?? '').trim();
  if (!NOKKEL_RE.test(k)) throw Object.assign(new Error('Nøkkelen skal starte med skk_. Kopier den på nytt fra Skjold Cloud.'), { status: 400 });
  const s = les();
  s.nokkel = sealSecret(k);
  delete s.nokkelFeil; delete s.nokkelAv;
  lagre(s);
  M.forsok = 0; M.nesteForsok = 0;
  return kobleMedNokkel();
}

/* ---------------- Kobling med kode ---------------- */
/** Ber om én kode for tjenestene som mangler (`servers`). En eldre Skjold Cloud gir koden bare til den første, og da
 *  bes det om en egen kode for hver av de andre, som før. → status med kodene */
export async function startKode({ bare = null } = {}) {
  const s = les();
  const mangler = (bare ? [bare] : onsket(s)).filter((h) => !kobling(s, h));
  if (!mangler.length) return status();
  const adresser = await alleAdresser();
  let igjen = [...mangler];
  while (igjen.length) {
    const gruppe = igjen;
    const res = await kall(s, 'POST', '/api/cloud/pair/start', await parKropp(gruppe, adresser));
    const d = res.data ?? {};
    if (res.status !== 200 || !d.device_code) throw Object.assign(new Error(feiltekst(res, 'Skjold Cloud ga ingen kode')), { status: 502 });
    const tjenester = forstoListe(d, gruppe) ? gruppe : [gruppe[0]];
    const interval = Math.max(1, Number(d.interval) || 3);
    for (const [id, gml] of Object.entries(M.koder)) if (gml.tjenester.some((h) => tjenester.includes(h))) delete M.koder[id];
    M.koder[tjenester[0]] = {
      tjenester, device_code: String(d.device_code), user_code: String(d.user_code ?? ''), verification_uri: String(d.verification_uri ?? ''),
      verification_uri_complete: String(d.verification_uri_complete ?? ''), expires_at: Date.now() + (Number(d.expires_in) || 600) * 1000,
      interval, state: 'venter', nesteAt: Date.now() + interval * 1000, feil: '',
    };
    igjen = gruppe.slice(tjenester.length);
  }
  planleggPoll();
  return status();
}
/** Avbryt kodene som venter. */
export function avbrytKode() {
  M.koder = {};
  if (M.timer) clearTimeout(M.timer);
  M.timer = null;
  return status();
}

/** Spør Skjold Cloud én gang for hver kode som venter. force: ikke vent på intervallet (tester og «Sjekk nå»). */
export async function pollKoder({ force = false } = {}) {
  const naa = Date.now();
  for (const k of Object.values(M.koder)) {
    if (k.state !== 'venter') continue;
    if (naa > k.expires_at) { k.state = 'utlopt'; continue; }
    if (!force && naa < k.nesteAt) continue;
    const res = await kall(les(), 'POST', '/api/cloud/pair/poll', { device_code: k.device_code });
    const d = res.data ?? {};
    k.nesteAt = Date.now() + k.interval * 1000;
    if (res.status === 200 && Array.isArray(d.servers)) {
      // Én kode for flere: id og hemmelighet per server, kjent igjen på typen.
      k.state = 'koblet';
      for (const x of d.servers) { const h = hvemForKind(x?.kind); if (h && k.tjenester.includes(h) && x.server_id && x.server_secret) await lagreKobling(h, x, false); }
      continue;
    }
    if (res.status === 200 && d.server_id && d.server_secret) { k.state = 'koblet'; await lagreKobling(k.tjenester[0], d, false); continue; }
    if (res.status === 428) continue;
    if (res.status === 429) { k.interval += 2; k.nesteAt = Date.now() + k.interval * 1000; continue; }
    if (res.status === 0) { k.nesteAt = Date.now() + (k.interval + 3) * 1000; continue; }
    if (d.error === 'expired_token') k.state = 'utlopt';
    else if (d.error === 'access_denied') k.state = 'avvist';
    else { k.state = 'feil'; k.feil = feiltekst(res, 'Skjold Cloud svarte uventet'); }
  }
  // Kodene som er ferdige (koblet) trenger ikke vises lenger; utløpt/avvist/feil vises til admin starter på nytt.
  for (const [hvem, k] of Object.entries(M.koder)) if (k.state === 'koblet') delete M.koder[hvem];
  planleggPoll();
  return status();
}
/** Med planleggeren tillatt spør serveren selv, også når Innstillinger er lukket. I test/sandkasse driver API-kallene pollingen. */
function planleggPoll() {
  if (M.timer) clearTimeout(M.timer);
  M.timer = null;
  const venter = Object.values(M.koder).filter((k) => k.state === 'venter');
  if (!venter.length || !jobsAllowed()) return;
  const ms = Math.max(1000, Math.min(...venter.map((k) => k.nesteAt)) - Date.now());
  M.timer = setTimeout(() => { M.timer = null; pollKoder().catch(() => {}); }, ms);
  M.timer.unref?.();
}

/* ---------------- Hjerteslaget ---------------- */
// drift.js legger til helse og oppdatering i hjerteslaget, og tar imot kommandoene i svaret. Uten den er hjerteslaget som før.
let pulsTillegg = null, pulsSvar = null;
/** drift.js: tillegg(hvem) → ekstra felt i hjerteslaget; svar(hvem, data) → kalles med svaret når hjerteslaget gikk bra. */
export function settPulsHooks({ tillegg = null, svar = null } = {}) { pulsTillegg = tillegg; pulsSvar = svar; }

/**
 * Hjerteslaget for én tjeneste (PUT /api/cloud/servers/<id>): navn, versjon, adresser og det drift.js legger til. Sendes når adressene
 * har endret seg, når siste hjerteslag feilet, eller når det har gått MELD_MINST_MS. tving: send uansett.
 * → {ok, status} eller null (ikke koblet / ikke nødvendig).
 */
export async function meld(hvem, { tving = false, adresser = null } = {}) {
  const s = les(), k = kobling(s, hvem);
  if (!k) return null;
  const i = await info(hvem, adresser?.[hvem]);
  const fp = sha(JSON.stringify(i));
  const sist = s.meldt[hvem];
  if (!tving && sist?.ok && sist.fp === fp && Date.now() - sist.at < MELD_MINST_MS) return null;
  const { kind, ...uten } = i; // typen kan ikke byttes etter kobling
  let ekstra = {};
  try { ekstra = (pulsTillegg && (await pulsTillegg(hvem))) || {}; } catch (e) { console.warn(`[skjold-cloud] helse/oppdatering: ${e?.message ?? e}`); }
  const res = await kall(s, 'PUT', `/api/cloud/servers/${encodeURIComponent(k.serverId)}`, { ...uten, ...ekstra }, basic(k));
  const ok = res.status === 200;
  if (ok && pulsSvar) { try { pulsSvar(hvem, res.data ?? {}); } catch (e) { console.warn(`[skjold-cloud] svaret på hjerteslaget: ${e?.message ?? e}`); } }
  const n = les();
  n.meldt[hvem] = { at: Date.now(), ok, status: res.status, fp, feil: ok ? '' : res.status === 401 ? 'Skjold Cloud kjenner ikke igjen serveren lenger. Koble fra og koble til på nytt.' : feiltekst(res, 'Skjold Cloud svarte ikke') };
  lagre(n);
  if (!ok) console.warn(`[skjold-cloud] fikk ikke meldt adressene for ${TJENESTER[hvem].navn} (${res.status || 'nettfeil'})`);
  return { ok, status: res.status };
}
/** Alle koblede tjenester. → {lab?, kalender?} */
export async function meldAlle({ tving = false } = {}) {
  const adresser = await alleAdresser();
  const ut = {};
  for (const hvem of Object.keys(TJENESTER)) { const r = await meld(hvem, { tving, adresser }); if (r) ut[hvem] = r; }
  return ut;
}

/** Jobben i planleggeren: koble med nøkkelen når det er på tide, og hold adressene oppdatert. */
export async function jobb({ env = process.env } = {}) {
  const s = les();
  const mangler = onsket(s).some((h) => !kobling(s, h) && !ulesbar(s, h));
  if (mangler && aktivNokkel(s, env) && Date.now() >= M.nesteForsok && !['ugyldig', 'feil'].includes(M.auto)) await kobleMedNokkel({ env });
  for (const hvem of Object.keys(TJENESTER)) await synkAdresse(hvem, { env });
  await meldAlle();
  await hentAppLenker().catch(() => null);
}

/* ---------------- App-lenker fra Skjold Cloud ---------------- */
// Apple Team ID og Android-fingeravtrykk til /.well-known/apple-app-site-association og assetlinks.json (server/auth/qr-login.js),
// så universal links og App Links virker uten APPLE_TEAM_ID og ANDROID_CERT_SHA256 i env. Eieren av Skjold Cloud setter dem i
// Valhalla › Tjenesten › App-lenker. Verdiene er ikke hemmelige (filene er offentlige), men hentes bare når Skjoldlab er koblet
// (Basic server_id:server_secret). Env vinner alltid. Lagres i kv sammen med koblingen og glemmes når Skjoldlab kobles fra.
export const APP_LENKER_MS = 60 * MIN;
const TEAM_RE = /^[A-Z0-9]{10}$/;
const SHA_RE = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;
/** Svaret fra Skjold Cloud → {teamId, androidSha256:[…]}. Ugyldige verdier forkastes. */
export function renAppLenker(d = {}) {
  const team = String(d?.apple_team_id ?? '').trim().toUpperCase();
  const sha = Array.isArray(d?.android_sha256_cert_fingerprints) ? d.android_sha256_cert_fingerprints : [];
  return { teamId: TEAM_RE.test(team) ? team : '', androidSha256: [...new Set(sha.map((x) => String(x).trim().toUpperCase()).filter((x) => SHA_RE.test(x)))].slice(0, 10) };
}
/**
 * Henter app-lenkene fra Skjold Cloud når Skjoldlab er koblet, høyst én gang i timen (tving: nå). Feiler kallet, beholdes de
 * forrige verdiene til neste forsøk. → verdiene eller null (ikke koblet).
 */
export async function hentAppLenker({ tving = false } = {}) {
  const s = les(), k = kobling(s, 'lab');
  if (!k) return null;
  if (!tving && s.appLenker?.at && Date.now() - s.appLenker.at < APP_LENKER_MS) return s.appLenker.verdi ?? null;
  const res = await kall(s, 'GET', `/api/cloud/servers/${encodeURIComponent(k.serverId)}/app-lenker`, undefined, basic(k));
  const n = les();
  // 404: en eldre Skjold Cloud uten app-lenker. Da finnes ingen verdier der.
  const verdi = res.status === 200 ? renAppLenker(res.data) : res.status === 404 ? null : (n.appLenker?.verdi ?? null);
  n.appLenker = { at: Date.now(), verdi };
  lagre(n);
  return verdi;
}
/** Verdiene sist hentet fra Skjold Cloud ({teamId, androidSha256}), eller null når Skjoldlab ikke er koblet. Leser bare lagringen. */
export function appLenkerFraCloud() {
  const s = les();
  return s.servere.lab?.serverId ? (s.appLenker?.verdi ?? null) : null;
}

/* ---------------- Skjold Post (kalenderinvitasjoner) ---------------- */
/** Hvilken kobling kalender-e-post sendes med: Skjold Kalender når den er koblet, ellers Skjoldlab. → 'kalender' | 'lab' | null */
export function postKobling() {
  const s = les();
  return kobling(s, 'kalender') ? 'kalender' : kobling(s, 'lab') ? 'lab' : null;
}
/**
 * Den offentlige adressen Skjold Cloud kjenner for Skjoldlab eller Skjold Kalender (`hvem`; urls.remote: PUBLIC_URL, ellers
 * Skjold-adressen når den er på).
 * Lenker i e-post fra Skjold Post må peke dit. → url uten / til slutt, eller ''
 */
export async function offentligAdresse(hvem = 'lab') {
  try { return trim((await info(hvem)).urls.remote); } catch { return ''; }
}
/**
 * POST til Skjold Cloud som serveren (Basic server_id:server_secret), f.eks. /api/cloud/epost/kalender.
 * → {status, data} (status 0 ved nettfeil), eller null når verken Skjold Kalender eller Skjoldlab er koblet.
 */
export async function postSomServer(sti, body) {
  const s = les(), hvem = postKobling(), k = hvem ? kobling(s, hvem) : null;
  if (!k) return null;
  return kall(s, 'POST', sti, body, basic(k));
}

/* ---------------- Kall som serveren (drift.js: kommandoer og varsler) ---------------- */
/** Er tjenesten koblet (og kan hemmeligheten leses)? */
export const erKoblet = (hvem) => !!kobling(les(), hvem);
/**
 * Kall til Skjold Cloud for serveren selv: `sti` er det som kommer etter /api/cloud/servers/<id>, f.eks. /varsel.
 * → {status, data} (status 0 ved nettfeil), eller null når tjenesten ikke er koblet.
 */
export async function kallSomServer(hvem, method, sti, body) {
  const s = les(), k = kobling(s, hvem);
  if (!k) return null;
  return kall(s, method, `/api/cloud/servers/${encodeURIComponent(k.serverId)}${sti}`, body, basic(k));
}
/** Adressen lenker i varsler bygges fra: den offentlige når den finnes, ellers den første lokale (de er meldt til Skjold Cloud). → '' uten */
export async function meldtAdresse(hvem) {
  try { const a = (await info(hvem)).urls; return trim(a.remote || a.local?.[0] || ''); } catch { return ''; }
}

/* ---------------- Koble fra og innstillinger ---------------- */
async function fjern(hvem) {
  const s = les(), k = kobling(s, hvem);
  let feil = '';
  if (k) {
    const res = await kall(s, 'DELETE', `/api/cloud/servers/${encodeURIComponent(k.serverId)}`, undefined, basic(k));
    if (![200, 204, 401, 404].includes(res.status)) feil = feiltekst(res, 'Skjold Cloud svarte ikke');
  }
  const n = les();
  delete n.servere[hvem]; delete n.meldt[hvem];
  if (hvem === 'lab') delete n.appLenker;
  lagre(n);
  settTunnel(hvem, null);
  oppdaterKalenderVert();
  for (const [id, kode] of Object.entries(M.koder)) if (kode.tjenester.includes(hvem)) delete M.koder[id];
  return feil;
}
/** Koble fra begge. Serverne fjernes i Skjold Cloud (går ikke det, glemmes de likevel her). SKJOLD_CLOUD_KEY brukes ikke igjen før den byttes. */
export async function kobleFra({ env = process.env } = {}) {
  const feil = [];
  for (const hvem of Object.keys(TJENESTER)) { const f = await fjern(hvem); if (f) feil.push(`${TJENESTER[hvem].navn}: ${f}`); }
  const s = les();
  delete s.nokkel; delete s.nokkelFeil;
  if (miljoNokkel(env)) s.nokkelAv = sha(miljoNokkel(env));
  lagre(s);
  stoppAlle();
  avbrytKode();
  M.auto = 'av'; M.forsok = 0; M.nesteForsok = 0;
  M.melding = feil.length ? `Koblet fra her, men Skjold Cloud svarte ikke for ${feil.join('; ')}. Fjern serverne i Skjold Cloud.` : miljoNokkel(env) ? 'Koblet fra. SKJOLD_CLOUD_KEY brukes ikke igjen før du bytter nøkkelen eller legger den inn her.' : '';
  console.info('[skjold-cloud] koblet fra');
  return status();
}

/** Innstillinger: Kalender av/på og adressen til Skjold Cloud (bare når ingenting er koblet). */
export async function endreInnstillinger(b = {}) {
  const s = les();
  if (b.cloudUrl !== undefined) {
    if (Object.keys(s.servere).length) throw Object.assign(new Error('Koble fra før du bytter adresse til Skjold Cloud.'), { status: 409 });
    const u = trim(b.cloudUrl);
    if (u && !/^https:\/\/[^\s/?#]+$/i.test(u)) throw Object.assign(new Error('Adressen til Skjold Cloud må starte med https:// og være uten sti.'), { status: 400 });
    if (u && u !== STANDARD_CLOUD_URL) s.cloudUrl = u; else delete s.cloudUrl;
    lagre(s);
  }
  if (typeof b.skjoldAdresse === 'boolean' && b.skjoldAdresse !== (s.skjoldAdresse === true)) {
    s.skjoldAdresse = b.skjoldAdresse;
    lagre(s);
    for (const hvem of Object.keys(TJENESTER)) await synkAdresse(hvem);
    await meldAlle({ tving: true });
  }
  if (typeof b.kalender === 'boolean' && b.kalender !== s.kalender) {
    s.kalender = b.kalender;
    lagre(s);
    if (!b.kalender) await fjern('kalender');
    else if (kobling(s, 'lab')) {
      // Skjoldlab er koblet: Kalender kobles med nøkkelen hvis den finnes, ellers med en egen kode.
      if (aktivNokkel(s)) await kobleMedNokkel();
      else await startKode({ bare: 'kalender' });
    }
  }
  return status();
}

/** OIDC-klienten til Skjoldlab (koblingen av Skjold-kontoen og «Logg inn med Skjold») med hemmeligheten åpnet, eller null. Aldri til frontend. */
export function egenInnlogging() {
  const fil = (process.env.DATA_DIR || './data') + '/innlogging.json';
  let o;
  try { o = JSON.parse(readFileSync(fil, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (o.rolle !== process.env.SKJOLD_APP || !o.clientId || !o.hemmelighet ||
      !o.issuer.startsWith('https://') || new URL(o.issuer).origin !== o.issuer ||
      !/^https?:/.test(o.origin) || new URL(o.origin).origin !== o.origin) throw Error('Ugyldig innloggingsoppsett');
  return o;
}
export function oidcKlient() {
  if (process.env.SKJOLD_APP) {
    const o = egenInnlogging();
    return o && {issuer:o.issuer, clientId:o.clientId, hemmelighet:o.hemmelighet};
  }
  const s = les(), k = kobling(s, 'lab');
  const o = k?.oidc;
  if (!o?.clientId) return null;
  const hemmelighet = openSecret(o.hemmelighet);
  return hemmelighet ? { issuer: o.issuer || cloudUrl(s), clientId: o.clientId, hemmelighet } : null;
}
/** Tilbake-adressene som er registrert nå (de samme som meldes til Skjold Cloud). */
export async function registrerteKontoRedirects() { return (await info('lab')).redirect_uris?.filter((u) => u.endsWith(KONTO_CALLBACK)) ?? []; }
/** Tilbake-adressene for «Logg inn med Skjold» slik de meldes nå (også når Skjold-adressen kommer i tillegg til PUBLIC_URL). */
export async function registrerteInnloggingRedirects() {
  if (process.env.SKJOLD_APP) {
    const o = egenInnlogging();
    if (!o) return [];
    return (await import('../../deploy/tjenester/cloud.mjs')).returer(o);
  }
  const r = (await info('lab')).redirect_uris ?? [];
  return r.filter((u) => u.endsWith(INNLOGGING_CALLBACK));
}
/** Kan brukerne logge inn med Skjold nå? Skjoldlab er koblet til Skjold Cloud og har OIDC-klienten. Ingen hemmeligheter. */
export const skjoldInnloggingMulig = () => { try { return !!oidcKlient(); } catch { return false; } };

/* ---------------- Status til Innstillinger (ingen hemmeligheter) ---------------- */
const KODE_UT = (hvem, k) => ({ hvem, tjenester: k.tjenester, navn: k.tjenester.map((h) => TJENESTER[h].navn).join(' og '), kode: k.user_code, adresse: k.verification_uri, lenke: k.verification_uri_complete, utloper: new Date(k.expires_at).toISOString(), tilstand: k.state, feil: k.feil || '' });

export async function status({ env = process.env } = {}) {
  const s = les();
  const adresser = await alleAdresser({ env });
  const servere = Object.keys(TJENESTER).map((hvem) => {
    const k = s.servere[hvem], m = s.meldt[hvem];
    return {
      hvem, kind: TJENESTER[hvem].kind, navn: TJENESTER[hvem].navn,
      onsket: onsket(s).includes(hvem),
      koblet: !!kobling(s, hvem),
      ulesbar: ulesbar(s, hvem),
      serverId: k?.serverId ?? null,
      kobletAt: k?.kobletAt ? new Date(k.kobletAt).toISOString() : null,
      med: k ? (k.auto ? 'nøkkel' : 'kode') : null,
      konto: k?.konto ?? null,
      skjoldKonto: hvem === 'lab' ? !!k?.oidc?.clientId : undefined, // brukerne kan koble Skjold-kontoen og logge inn med Skjold (OIDC-klienten finnes)
      skjoldAdresseAv: k?.skjoldAdresseAv ?? null,
      skjoldAdresse: k?.tunnel?.hostname ? { hostname: k.tunnel.hostname, url: k.tunnel.url, ...tunnelStatus(hvem) } : null,
      skjoldAdresseFeil: adresseFeil[hvem] ?? '',
      adresser: adresser[hvem],
      sistMeldt: m ? { at: new Date(m.at).toISOString(), ok: !!m.ok, feil: m.feil || '' } : null,
    };
  });
  const lab = servere[0];
  return {
    koblet: lab.koblet,
    kalender: s.kalender,
    skjoldAdresse: adressePa(s, env),
    skjoldAdresseFraMiljo: miljoAdresse(env),
    cloudUrl: cloudUrl(s, env),
    cloudUrlFraMiljo: !!trim(env.SKJOLD_CLOUD_URL),
    standardCloudUrl: STANDARD_CLOUD_URL,
    servere,
    koder: Object.entries(M.koder).map(([h, k]) => KODE_UT(h, k)),
    nokkel: {
      lagret: !!openSecret(s.nokkel ?? ''),
      fraMiljo: !!miljoNokkel(env),
      tilstand: servere.every((x) => !x.onsket || x.koblet) && lab.koblet ? 'koblet' : M.auto,
      nesteForsok: M.nesteForsok ? new Date(M.nesteForsok).toISOString() : null,
    },
    melding: servere.some((x) => x.ulesbar) ? 'Koblingen kan ikke leses fordi serverhemmeligheten er endret. Koble fra og koble til på nytt.' : M.melding,
  };
}
