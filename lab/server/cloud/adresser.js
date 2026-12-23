// Skjold Cloud: adressene Skjoldlab og Skjold Kalender melder til Skjold Cloud (urls.remote og urls.local).
//
//   offentlig  PUBLIC_URL (eller standarddomenet), samme som appene bruker som ekstern adresse (serverUrls47)
//   lokal      LOCAL_URL, ellers LAN-adressen serveren finner selv. Aldri en Docker- eller loopback-adresse.
//   Tailscale  SKJOLD_TAILSCALE_URL, ellers MagicDNS-navnet til denne maskinen fra tailscaled (LocalAPI), med porten fra den
//              lokale adressen. Bare når Tailscale-kilden er LocalAPI (API-et vet ikke hvilken enhet som er denne).
// Skjold Kalender får de samme adressene med /kalender/ til slutt, så flisen i Skjold Cloud åpner Kalender-siden.
// Adressene er ikke hemmelige (Konto og sikkerhet viser dem), men de sendes bare til Skjold Cloud når serveren er koblet.
//
// Kalender på eget vertsnavn (KALENDER_HOST): en tunnel kan ikke peke på en sti, så kalender.<domene> lander på roten av Skjoldlab.
// Da sender «/» videre til /kalender/ (server/index.js). Host settes av klienten, men det gjør ikke noe her: det er bare en
// omdirigering til en side alle kan åpne, og innlogging og tilgang avgjøres som før. Host brukes aldri til noe sikkerhetsrelatert.
import { config } from '../config.js';
import { serverUrls47 } from '../system/server-urls.js';
import { cleanUrl46, isInternalIp46 } from '../auth/server-address.js';
import { chooseSource, getTailnet } from '../tailscale/kilde.js';

export const KALENDER_STI = '/kalender/';
export const KALENDER_LAB_STI = '/kalender/lab/';
const MAKS_LOKALE = 5; // Skjold Cloud tar høyst fem lokale adresser

const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };
const portOf = (u) => { try { return new URL(u).port; } catch { return ''; } };
const brukbar = (u) => !!u && /^https?:\/\//i.test(u) && !isInternalIp46(hostOf(u));

/** Tailscale-adressen: SKJOLD_TAILSCALE_URL, ellers MagicDNS-navnet til denne maskinen. → url eller null */
export async function tailscaleUrl({ env = process.env, lokal = null } = {}) {
  const egen = cleanUrl46(env.SKJOLD_TAILSCALE_URL);
  if (egen) return brukbar(egen) ? egen : null;
  if (chooseSource() !== 'localapi') return null;
  try {
    const t = await getTailnet();
    const self = (t?.devices ?? []).find((d) => d.self);
    const navn = self?.dns || self?.ip;
    if (!navn) return null;
    const port = (lokal && portOf(lokal)) || String(config.port);
    return `http://${navn}${port && port !== '80' ? `:${port}` : ''}`;
  } catch { return null; }
}

/** Adressene til Skjoldlab. → {remote, local:[…]} */
export async function labAdresser({ env = process.env } = {}) {
  const u = serverUrls47();
  const remote = brukbar(u.publicUrl) ? u.publicUrl : '';
  const lokal = brukbar(u.localUrl) ? u.localUrl : null;
  const ts = await tailscaleUrl({ env, lokal });
  const local = [...new Set([lokal, ts].filter(Boolean))].slice(0, MAKS_LOKALE);
  return { remote, local };
}

/** Samme adresser med /kalender/ til slutt (Skjold Kalender på samme server). */
export function medKalenderSti(a) {
  const k = (u) => (u ? `${String(u).replace(/\/+$/, '')}${KALENDER_STI}` : '');
  return { remote: k(a.remote), local: a.local.map(k) };
}

/** Begge settene. → {lab, kalender} */
export async function alleAdresser(opts) {
  const lab = await labAdresser(opts);
  return { lab, kalender: medKalenderSti(lab) };
}

let tunnelVerter = [];
/** Vertsnavnet til Skjold-adressen for Kalender (kalender.skjold-lab.com), satt av kobling.js. */
export function settTunnelKalenderVerter(liste) { tunnelVerter = (liste ?? []).map((h) => String(h).trim().toLowerCase()).filter(Boolean); }
/** Vertsnavnene som åpner Skjold Kalender på «/» (KALENDER_HOST, kommaliste, og Skjold-adressen til Kalender). Små bokstaver, uten port. */
export function kalenderVerter(env = process.env) {
  const fraMiljo = String(env.KALENDER_HOST ?? '').split(',').map((h) => h.trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, ''));
  return [...new Set([...fraMiljo, ...tunnelVerter])].filter((h) => /^[a-z0-9.-]{1,253}$/.test(h));
}
/** Skal «/» sendes til /kalender/ for denne Host-headeren? */
export function erKalenderVert(host, env = process.env) {
  const verter = kalenderVerter(env);
  if (!verter.length || !host) return false;
  const h = String(host).trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  return verter.includes(h);
}
